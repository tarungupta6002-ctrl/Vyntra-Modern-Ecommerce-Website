import { NextResponse } from 'next/server';
import { requireAdmin, handleAuthError } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { apiSuccess, apiError, handleApiError } from '@/lib/api-response';
import { OrderStatus, OrderItemStatus, PaymentStatus, ShipmentStatus } from '@prisma/client';
import { afterOrderStatusChange } from '@/lib/orders/after-status-change';
import { cancelOrderTx, OrderNotCancellableError, type CancelOrderResult } from '@/lib/orders/cancel-order';
import { logAdminAction } from '@/lib/audit';

/** Admins can cancel any order that hasn't been delivered, returned or already cancelled. */
const ADMIN_CANCELLABLE_FROM: OrderStatus[] = [
  OrderStatus.PENDING,
  OrderStatus.CONFIRMED,
  OrderStatus.PROCESSING,
  OrderStatus.SHIPPED,
  OrderStatus.OUT_FOR_DELIVERY,
];

export const dynamic = 'force-dynamic';

interface RouteParams {
  params: {
    id: string;
  };
}

export async function PATCH(request: Request, { params }: RouteParams) {
  try {
    const admin = await requireAdmin();

    const orderId = params.id;
    if (!orderId) {
      return apiError('Order ID is required', 400, null, 'MISSING_ORDER_ID');
    }

    const body = await request.json();
    const { status, courierPartner, trackingNumber } = body;

    if (!status && courierPartner === undefined && trackingNumber === undefined) {
      return apiError('At least one field (status, courierPartner, trackingNumber) must be provided', 400, null, 'EMPTY_UPDATE');
    }

    if (status && !Object.values(OrderStatus).includes(status)) {
      return apiError(
        `Invalid status '${status}'. Supported statuses: ${Object.values(OrderStatus).join(', ')}`,
        400,
        null,
        'INVALID_STATUS'
      );
    }

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: true,
      },
    });

    if (!order) {
      return apiError('Order not found', 404, null, 'ORDER_NOT_FOUND');
    }

    if (order.status === OrderStatus.DELIVERED && status && status !== OrderStatus.DELIVERED) {
      return apiError(
        'This order has already been DELIVERED to the customer and its delivery status cannot be reverted or changed.',
        400,
        null,
        'ORDER_ALREADY_DELIVERED'
      );
    }

    if (order.status === OrderStatus.CANCELLED && status && status !== OrderStatus.CANCELLED) {
      return apiError(
        'This order has already been CANCELLED and cannot be reactivated.',
        400,
        null,
        'ORDER_ALREADY_CANCELLED'
      );
    }

    // Orders move forward one way: confirmed -> packed -> shipped (with courier + tracking) ->
    // out for delivery -> delivered. Cancelling is the only way out. Returns go through Returns.
    const STEP: Partial<Record<OrderStatus, number>> = {
      [OrderStatus.PENDING]: 0,
      [OrderStatus.CONFIRMED]: 1,
      [OrderStatus.PROCESSING]: 2,
      [OrderStatus.SHIPPED]: 3,
      [OrderStatus.OUT_FOR_DELIVERY]: 4,
      [OrderStatus.DELIVERED]: 5,
    };
    if (status && status !== OrderStatus.CANCELLED && status !== order.status) {
      const from = STEP[order.status];
      const to = STEP[status as OrderStatus];
      if (to === undefined || from === undefined) {
        return apiError('Returns are handled from Returns & refunds, not here.', 400, null, 'INVALID_TRANSITION');
      }
      // Shipping steps on an order with several sellers' packages are done per package.
      if (to >= 3) {
        const packages = await prisma.vendorShipment.count({ where: { orderId: order.id, status: { not: 'CANCELLED' } } });
        if (packages > 1) {
          return apiError(
            "This order has packages from more than one seller. Update each package on its own from Shipments → Manage.",
            400,
            null,
            'PER_PACKAGE_REQUIRED'
          );
        }
      }
      if (to < from) {
        return apiError(`An order can't go back from ${order.status.toLowerCase().replace(/_/g, ' ')} to ${String(status).toLowerCase().replace(/_/g, ' ')}.`, 400, null, 'INVALID_TRANSITION');
      }
      const finalCourier = courierPartner !== undefined ? String(courierPartner || '').trim() : order.courierPartner || '';
      const finalTracking = trackingNumber !== undefined ? String(trackingNumber || '').trim() : order.trackingNumber || '';
      // Multi-seller orders keep tracking on each seller's shipment rather than on the order.
      const shipmentTracked =
        !finalTracking &&
        Boolean(await prisma.vendorShipment.findFirst({ where: { orderId: order.id, trackingNumber: { not: null } }, select: { id: true } }));
      if (to >= 3 && !shipmentTracked && (!finalCourier || !finalTracking)) {
        return apiError('Add the courier and tracking (AWB) number to mark it as shipped.', 400, null, 'TRACKING_REQUIRED');
      }
      if (to >= 4 && from < 3) {
        return apiError(
          'This order has not been shipped yet. Mark it as shipped first (with the courier and tracking number); delivery comes after that.',
          400,
          null,
          'NOT_SHIPPED_YET'
        );
      }
    }

    const isCancelling = status === OrderStatus.CANCELLED && order.status !== OrderStatus.CANCELLED;
    let cancelResult: CancelOrderResult | null = null;

    // Atomic update within transaction
    // Enforces canonical lock order L2 (Order) -> L3 (OrderItem) to prevent deadlocks
    const updated = await prisma.$transaction(async (tx) => {
      // Cancellation: order, items, shipments and stock, the same way a customer cancel does.
      if (isCancelling) {
        cancelResult = await cancelOrderTx(tx, order.id, ADMIN_CANCELLABLE_FROM);
      }

      const orderUpdateData: any = {};

      if (courierPartner !== undefined) {
        orderUpdateData.courierPartner = courierPartner ? String(courierPartner).trim() : null;
      }
      if (trackingNumber !== undefined) {
        orderUpdateData.trackingNumber = trackingNumber ? String(trackingNumber).trim() : null;
      }

      if (status && !isCancelling) {
        orderUpdateData.status = status;
      }

      // Step 1: Update/Lock Order first (L2 in canonical lock hierarchy)
      if (Object.keys(orderUpdateData).length > 0) {
        await tx.order.update({
          where: { id: order.id },
          data: orderUpdateData,
        });
      }

      // Step 2: Update OrderItems second (L3 in canonical lock hierarchy)
      if (status === OrderStatus.DELIVERED) {
        // If advancing to DELIVERED, advance all active non-cancelled items to DELIVERED
        // Phase 10.1: COD paymentStatus does NOT automatically become PAID.
        // It remains PENDING until explicit courier remittance confirmation via POST /api/admin/orders/[id]/remittance
        await tx.orderItem.updateMany({
          where: {
            orderId: order.id,
            status: { notIn: [OrderItemStatus.CANCELLED, OrderItemStatus.RETURNED] },
          },
          data: {
            status: OrderItemStatus.DELIVERED,
            deliveredAt: new Date(),
          },
        });
      } else if (status === OrderStatus.SHIPPED) {
        // If advancing to SHIPPED, ensure items that were PENDING/PROCESSING advance to SHIPPED
        await tx.orderItem.updateMany({
          where: {
            orderId: order.id,
            status: { in: [OrderItemStatus.PENDING, OrderItemStatus.PROCESSING] },
          },
          data: {
            status: OrderItemStatus.SHIPPED,
          },
        });
      }

      // Step 3: Synchronize VendorShipment records for this order
      const shipmentData: any = {};
      if (courierPartner !== undefined) shipmentData.courierPartner = courierPartner ? String(courierPartner).trim() : null;
      if (trackingNumber !== undefined) shipmentData.trackingNumber = trackingNumber ? String(trackingNumber).trim() : null;

      if (status === OrderStatus.SHIPPED) {
        shipmentData.status = ShipmentStatus.IN_TRANSIT;
        shipmentData.dispatchedAt = new Date();
      } else if (status === OrderStatus.OUT_FOR_DELIVERY) {
        shipmentData.status = ShipmentStatus.OUT_FOR_DELIVERY;
      } else if (status === OrderStatus.DELIVERED) {
        shipmentData.status = ShipmentStatus.DELIVERED;
        shipmentData.deliveredAt = new Date();
      }
      // (Cancellation already updated the shipments above.)

      if (Object.keys(shipmentData).length > 0) {
        await tx.vendorShipment.updateMany({
          where: { orderId: order.id },
          data: shipmentData,
        });
      }

      // Return fully hydrated order with items and shipping address
      return tx.order.findUniqueOrThrow({
        where: { id: order.id },
        include: {
          items: true,
          shippingAddress: true,
        },
      });
    });

    if (status && status !== order.status) {
      await logAdminAction({
        adminId: admin.userId,
        adminEmail: admin.email,
        entity: 'ORDER',
        entityId: order.id,
        action: `ORDER_STATUS_${status}`,
        details: { orderNumber: order.orderNumber, from: order.status, to: status, courierPartner, trackingNumber },
      });
    }

    // Refund (for cancelled online-paid orders) + customer email. Never throws.
    let responseOrder = updated;
    if (status) {
      await afterOrderStatusChange(order.id, order.status, status, 'ADMIN');
      // A cancellation refund changes paymentStatus/refundedAmount: return the fresh values.
      if (status === OrderStatus.CANCELLED && order.status !== OrderStatus.CANCELLED) {
        responseOrder = await prisma.order.findUniqueOrThrow({
          where: { id: order.id },
          include: { items: true, shippingAddress: true },
        });
      }
    }

    return apiSuccess({
      order: responseOrder,
      ...(cancelResult ? { cancellation: cancelResult } : {}),
      updatedBy: {
        adminId: admin.userId,
        role: admin.role,
      },
    });
  } catch (err: any) {
    if (err.name === 'AuthError') {
      return handleAuthError(err);
    }
    if (err instanceof OrderNotCancellableError) {
      return apiError(err.message, 400, { currentStatus: err.currentStatus }, 'ORDER_NOT_CANCELLABLE');
    }
    return handleApiError(err);
  }
}
