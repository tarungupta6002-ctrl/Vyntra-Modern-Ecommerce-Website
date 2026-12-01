import { prisma } from '@/lib/prisma';
import { requireAdmin, handleAuthError } from '@/lib/auth';
import { apiError, apiSuccess, handleApiError } from '@/lib/api-response';
import { logAdminAction } from '@/lib/audit';
import { OrderItemStatus, ShipmentStatus } from '@prisma/client';
import { syncOrderStatusFromItems } from '@/lib/orders/order-status-from-items';
import { sendOrderEmail } from '@/lib/email/order-notifications';
import { restockOrderItem } from '@/lib/orders/restock';
import { refundCancelledOrder } from '@/lib/payments/cancellation-refund';
import { sendPackageReturnedEmail } from '@/lib/email/package-returned-notification';
import { refundReturnedPackage } from '@/lib/payments/package-refund';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: { id: string };
}

const RETURN_REASONS = ['refused', 'unreachable', 'wrong_address', 'other'];
const SHIPPED_STATES: ShipmentStatus[] = [ShipmentStatus.PICKED_UP, ShipmentStatus.IN_TRANSIT, ShipmentStatus.OUT_FOR_DELIVERY];

/**
 * PATCH /api/admin/shipments/[id]
 * Moves ONE seller's package forward: SHIPPED (needs courier + tracking) -> OUT_FOR_DELIVERY -> DELIVERED,
 * or RETURNED_TO_SELLER when the courier brings a shipped package back (RTO).
 * Only that package's items change; the order's overall status follows from all its items.
 * Body: { status, courierPartner?, trackingNumber?, returnReason?, damaged? }
 */
export async function PATCH(request: Request, { params }: RouteContext) {
  try {
    const admin = await requireAdmin();
    const body = await request.json().catch(() => ({}));
    const target = String(body.status || '');
    if (!['SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'RETURNED_TO_SELLER'].includes(target)) {
      return apiError('Choose shipped, out for delivery, delivered or returned to seller. To cancel, cancel the order.', 400, null, 'INVALID_STATUS');
    }
    const returnReason = String(body.returnReason || '');
    if (target === 'RETURNED_TO_SELLER' && !RETURN_REASONS.includes(returnReason)) {
      return apiError('Choose why the courier brought it back.', 400, null, 'REASON_REQUIRED');
    }
    const damaged = body.damaged === true;

    const shipment = await prisma.vendorShipment.findUnique({
      where: { id: params.id },
      select: {
        id: true,
        orderId: true,
        status: true,
        courierPartner: true,
        trackingNumber: true,
        vendor: { select: { storeName: true } },
        order: { select: { orderNumber: true, status: true, paymentMethod: true, paymentStatus: true } },
      },
    });
    if (!shipment) return apiError('Package not found.', 404, null, 'SHIPMENT_NOT_FOUND');
    if (shipment.status === ShipmentStatus.CANCELLED || shipment.order.status === 'CANCELLED') {
      return apiError('This package was cancelled.', 400, null, 'SHIPMENT_CANCELLED');
    }
    if (shipment.status === ShipmentStatus.DELIVERED) {
      return apiError('This package is already delivered.', 400, null, 'ALREADY_DELIVERED');
    }
    if (shipment.status === ShipmentStatus.RETURNED_TO_ORIGIN) {
      return apiError('This package has already come back to the seller.', 400, null, 'ALREADY_RETURNED');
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
    let returnedValue = 0;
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
      } else if (target === 'RETURNED_TO_SELLER') {
        // Not delivered: the items are cancelled (no earnings for the seller) and, unless damaged,
        // go back into the stock they were sold from.
        await tx.vendorShipment.update({
          where: { id: shipment.id },
          data: { status: ShipmentStatus.RETURNED_TO_ORIGIN, returnedToSellerAt: now, returnReason },
        });
        const items = await tx.orderItem.findMany({
          where: { vendorShipmentId: shipment.id, status: OrderItemStatus.SHIPPED },
          select: { id: true, quantity: true, offerVariantId: true, variantId: true, productId: true, vendorId: true, totalPrice: true },
        });
        await tx.orderItem.updateMany({
          where: { id: { in: items.map((i) => i.id) } },
          data: { status: OrderItemStatus.CANCELLED },
        });
        if (!damaged) {
          for (const it of items) await restockOrderItem(tx, it, it.quantity);
        }
        returnedValue = items.reduce((sum, i) => sum + Number(i.totalPrice), 0);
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
        ...(target === 'RETURNED_TO_SELLER' ? { returnReason, damaged, itemsValue: returnedValue } : {}),
        orderStatus: { from: result.previous, to: result.next },
      },
    });

    // Customer email about this package only. Never throws.
    if (target === 'SHIPPED') await sendOrderEmail(shipment.orderId, 'shipped', { shipmentId: shipment.id });
    if (target === 'DELIVERED') await sendOrderEmail(shipment.orderId, 'delivered', { shipmentId: shipment.id });

    // RTO money: Cash on Delivery collected nothing. A prepaid order that is now fully cancelled gets
    // everything still unrefunded back; otherwise only this package's items are refunded (the order's
    // packaging fee stays, since the other packages are still being delivered).
    let refundNote = '';
    if (target === 'RETURNED_TO_SELLER') {
      const prepaid = shipment.order.paymentMethod !== 'COD';
      const paid = shipment.order.paymentStatus === 'PAID' || shipment.order.paymentStatus === 'PARTIALLY_REFUNDED';
      if (!prepaid || !paid) {
        await sendPackageReturnedEmail(shipment.id, { kind: 'cod' });
      } else if (result.next === 'CANCELLED') {
        const refund = await refundCancelledOrder(shipment.orderId, 'ADMIN');
        const started = refund.status === 'initiated' || refund.status === 'already_handled';
        await sendPackageReturnedEmail(
          shipment.id,
          refund.status === 'initiated' ? { kind: 'refund_started', amount: refund.amount } : { kind: 'refund_pending' }
        );
        refundNote = started
          ? ' The customer has been refunded.'
          : ' The automatic refund did not go through: retry it from this order’s page in Admin → Orders.';
      } else {
        const refund = await refundReturnedPackage(shipment.id, 'ADMIN');
        await sendPackageReturnedEmail(
          shipment.id,
          refund.status === 'initiated' ? { kind: 'refund_started', amount: refund.amount } : { kind: 'refund_pending' }
        );
        const inr = (n: number) => n.toLocaleString('en-IN', { style: 'currency', currency: 'INR' });
        refundNote =
          refund.status === 'initiated'
            ? ` Refund of ${inr(refund.amount)} started for these items.`
            : refund.status === 'already_handled'
            ? ` A refund of ${inr(refund.amount)} for this package already exists.`
            : refund.status === 'failed'
            ? ` The refund did not go through (${refund.reason}): use "Retry refund" on this package.`
            : '';
      }
    }

    return apiSuccess({
      message:
        target === 'SHIPPED'
          ? `${shipment.vendor?.storeName || 'Seller'}'s package is marked as shipped.`
          : target === 'OUT_FOR_DELIVERY'
          ? 'Package marked as out for delivery.'
          : target === 'RETURNED_TO_SELLER'
          ? `Package marked as returned to ${shipment.vendor?.storeName || 'the seller'}${damaged ? ' (damaged, not restocked)' : '; stock added back'}.${refundNote}`
          : `${shipment.vendor?.storeName || 'Seller'}'s package is marked as delivered.`,
      orderStatus: result.next,
    });
  } catch (err) {
    const authErr = handleAuthError(err);
    if (authErr) return authErr;
    return handleApiError(err);
  }
}
