import { prisma } from '@/lib/prisma';
import { requireAdmin, handleAuthError } from '@/lib/auth';
import { apiError, apiSuccess, handleApiError } from '@/lib/api-response';
import { logAdminAction } from '@/lib/audit';
import { OrderItemStatus, ShipmentStatus } from '@prisma/client';
import { syncOrderStatusFromItems } from '@/lib/orders/order-status-from-items';
import { sendOrderEmail } from '@/lib/email/order-notifications';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: { id: string };
}

const SHIPPED_STATES: ShipmentStatus[] = [ShipmentStatus.PICKED_UP, ShipmentStatus.IN_TRANSIT, ShipmentStatus.OUT_FOR_DELIVERY];

/**
 * PATCH /api/admin/shipments/[id]
 * Moves ONE seller's package forward: SHIPPED (needs courier + tracking) -> OUT_FOR_DELIVERY -> DELIVERED.
 * Only that package's items change; the order's overall status follows from all its items.
 * Body: { status: 'SHIPPED' | 'OUT_FOR_DELIVERY' | 'DELIVERED', courierPartner?, trackingNumber? }
 */
export async function PATCH(request: Request, { params }: RouteContext) {
  try {
    const admin = await requireAdmin();
    const body = await request.json().catch(() => ({}));
    const target = String(body.status || '');
    if (!['SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(target)) {
      return apiError('Choose shipped, out for delivery or delivered. To cancel, cancel the order.', 400, null, 'INVALID_STATUS');
    }

    const shipment = await prisma.vendorShipment.findUnique({
      where: { id: params.id },
      select: {
        id: true,
        orderId: true,
        status: true,
        courierPartner: true,
        trackingNumber: true,
        vendor: { select: { storeName: true } },
        order: { select: { orderNumber: true, status: true } },
      },
    });
    if (!shipment) return apiError('Package not found.', 404, null, 'SHIPMENT_NOT_FOUND');
    if (shipment.status === ShipmentStatus.CANCELLED || shipment.order.status === 'CANCELLED') {
      return apiError('This package was cancelled.', 400, null, 'SHIPMENT_CANCELLED');
    }
    if (shipment.status === ShipmentStatus.DELIVERED) {
      return apiError('This package is already delivered.', 400, null, 'ALREADY_DELIVERED');
    }

    const shipped = SHIPPED_STATES.includes(shipment.status);
    const courier = body.courierPartner !== undefined ? String(body.courierPartner || '').trim() : shipment.courierPartner || '';
    const tracking = body.trackingNumber !== undefined ? String(body.trackingNumber || '').trim() : shipment.trackingNumber || '';

    if (target === 'SHIPPED') {
      if (shipped) return apiError('This package is already shipped.', 400, null, 'ALREADY_SHIPPED');
      if (!courier || !tracking) {
        return apiError('Add the courier and tracking (AWB) number to mark it as shipped.', 400, null, 'TRACKING_REQUIRED');
      }
    } else if (!shipped) {
      return apiError(
        'This package has not been shipped yet. Mark it as shipped first (with the courier and tracking number).',
        400,
        null,
        'NOT_SHIPPED_YET'
      );
    }
    if (target === 'OUT_FOR_DELIVERY' && shipment.status === ShipmentStatus.OUT_FOR_DELIVERY) {
      return apiError('This package is already out for delivery.', 400, null, 'NO_CHANGE');
    }

    const now = new Date();
    const result = await prisma.$transaction(async (tx) => {
      if (target === 'SHIPPED') {
        await tx.vendorShipment.update({
          where: { id: shipment.id },
          data: { status: ShipmentStatus.IN_TRANSIT, courierPartner: courier, trackingNumber: tracking, dispatchedAt: now },
        });
        await tx.orderItem.updateMany({
          where: { vendorShipmentId: shipment.id, status: { in: [OrderItemStatus.PENDING, OrderItemStatus.PROCESSING] } },
          data: { status: OrderItemStatus.SHIPPED },
        });
      } else if (target === 'OUT_FOR_DELIVERY') {
        await tx.vendorShipment.update({
          where: { id: shipment.id },
          data: { status: ShipmentStatus.OUT_FOR_DELIVERY, courierPartner: courier || undefined, trackingNumber: tracking || undefined },
        });
      } else {
        await tx.vendorShipment.update({
          where: { id: shipment.id },
          data: { status: ShipmentStatus.DELIVERED, deliveredAt: now },
        });
        await tx.orderItem.updateMany({
          where: { vendorShipmentId: shipment.id, status: OrderItemStatus.SHIPPED },
          data: { status: OrderItemStatus.DELIVERED, deliveredAt: now },
        });
      }

      // Single-seller orders also keep the courier and tracking on the order itself.
      const sellers = await tx.vendorShipment.count({ where: { orderId: shipment.orderId, status: { not: ShipmentStatus.CANCELLED } } });
      if (sellers <= 1 && target === 'SHIPPED') {
        await tx.order.update({ where: { id: shipment.orderId }, data: { courierPartner: courier, trackingNumber: tracking } });
      }
      return syncOrderStatusFromItems(tx, shipment.orderId);
    });

    await logAdminAction({
      adminId: admin.userId,
      adminEmail: admin.email,
      entity: 'ORDER',
      entityId: shipment.orderId,
      action: `PACKAGE_${target}`,
      details: {
        orderNumber: shipment.order.orderNumber,
        storeName: shipment.vendor?.storeName,
        shipmentId: shipment.id,
        from: shipment.status,
        courierPartner: courier || null,
        trackingNumber: tracking || null,
        orderStatus: { from: result.previous, to: result.next },
      },
    });

    // Customer email about this package only. Never throws.
    if (target === 'SHIPPED') await sendOrderEmail(shipment.orderId, 'shipped', { shipmentId: shipment.id });
    if (target === 'DELIVERED') await sendOrderEmail(shipment.orderId, 'delivered', { shipmentId: shipment.id });

    return apiSuccess({
      message:
        target === 'SHIPPED'
          ? `${shipment.vendor?.storeName || 'Seller'}'s package is marked as shipped.`
          : target === 'OUT_FOR_DELIVERY'
          ? 'Package marked as out for delivery.'
          : `${shipment.vendor?.storeName || 'Seller'}'s package is marked as delivered.`,
      orderStatus: result.next,
    });
  } catch (err) {
    const authErr = handleAuthError(err);
    if (authErr) return authErr;
    return handleApiError(err);
  }
}
