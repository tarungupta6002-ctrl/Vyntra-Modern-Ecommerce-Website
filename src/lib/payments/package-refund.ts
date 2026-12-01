import { OrderItemStatus, PaymentMethod, PaymentStatus, Prisma, RefundStatus, ShipmentStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getRazorpayClient } from '@/lib/razorpay';
import { allocateOrderDiscount } from '@/lib/discounts';

/**
 * Part refunds for ONE seller's package that the courier brought back (RTO) while the rest of a
 * prepaid order goes on. The refund is the price of that package's items after their share of
 * any coupon discount. The order's packaging fee is not part of it: the order is still being
 * delivered. If the whole order later ends up cancelled, refundCancelledOrder refunds whatever
 * is still left (total minus refundedAmount), packaging fee included.
 *
 * Double-refund protection, same layers as cancellation refunds:
 * 1. One PackageRefund row per package (unique shipmentId), claimed BEFORE calling Razorpay.
 * 2. Every Razorpay refund carries notes.package_refund_id; a retry adopts an existing live refund.
 * 3. Network/unknown errors are RECONCILIATION_REQUIRED (Razorpay may have refunded); explicit
 *    gateway rejections are FAILED and safe to retry.
 * 4. Never more than the order's unrefunded balance (Razorpay also refuses above the captured amount).
 *
 * Never throws: callers run this after the package change has committed.
 */

export type PackageRefundOutcome =
  | { status: 'not_needed'; reason: string }
  | { status: 'already_handled'; refundStatus: RefundStatus; amount: number }
  | { status: 'initiated'; amount: number; razorpayRefundId: string; gatewayStatus: string }
  | { status: 'failed'; amount: number; reason: string; needsReconciliation: boolean };

const round2 = (n: number) => Math.round(n * 100) / 100;

/** What this returned package is worth to the customer: its items, less their share of the order discount. */
async function packageRefundAmount(shipmentId: string, orderId: string): Promise<number> {
  const order = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { subtotal: true, discount: true, items: { select: { id: true, totalPrice: true, vendorShipmentId: true, status: true } } },
  });
  const allocated = allocateOrderDiscount(
    Number(order.subtotal),
    Number(order.discount),
    order.items.map((it) => ({ id: it.id, totalPrice: Number(it.totalPrice) }))
  );
  const mine = order.items.filter((it) => it.vendorShipmentId === shipmentId && it.status === OrderItemStatus.CANCELLED);
  return round2(mine.reduce((sum, it) => sum + (allocated.find((a) => a.id === it.id)?.effectiveItemCeiling ?? Number(it.totalPrice)), 0));
}

/** Refunds a prepaid package that came back to the seller. Safe to call more than once. */
export async function refundReturnedPackage(shipmentId: string, initiatedBy: 'ADMIN' | 'SYSTEM'): Promise<PackageRefundOutcome> {
  try {
    const shipment = await prisma.vendorShipment.findUnique({
      where: { id: shipmentId },
      select: {
        id: true,
        status: true,
        order: {
          select: {
            id: true, orderNumber: true, paymentMethod: true, paymentStatus: true,
            totalAmount: true, refundedAmount: true, razorpayPaymentId: true, remittanceReference: true,
          },
        },
      },
    });
    if (!shipment) return { status: 'not_needed', reason: 'package not found' };
    if (shipment.status !== ShipmentStatus.RETURNED_TO_ORIGIN) return { status: 'not_needed', reason: 'package did not come back to the seller' };
    const order = shipment.order;
    if (order.paymentMethod === PaymentMethod.COD) return { status: 'not_needed', reason: 'cash on delivery: nothing was collected online' };
    if (order.paymentStatus !== PaymentStatus.PAID && order.paymentStatus !== PaymentStatus.PARTIALLY_REFUNDED) {
      return { status: 'not_needed', reason: `payment status is ${order.paymentStatus}` };
    }

    const existing = await prisma.packageRefund.findUnique({ where: { shipmentId } });
    if (existing) return { status: 'already_handled', refundStatus: existing.status, amount: Number(existing.amount) };

    const balance = round2(Number(order.totalAmount) - Number(order.refundedAmount || 0));
    const amount = Math.min(await packageRefundAmount(shipmentId, order.id), balance);
    if (amount <= 0) return { status: 'not_needed', reason: 'nothing left to refund on this order' };

    const paymentId = order.razorpayPaymentId || (order.remittanceReference?.startsWith('pay_') ? order.remittanceReference : null);

    let row;
    try {
      row = await prisma.packageRefund.create({
        data: { shipmentId, orderId: order.id, amount, initiatedBy, razorpayPaymentId: paymentId, status: RefundStatus.INITIATED },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const again = await prisma.packageRefund.findUnique({ where: { shipmentId } });
        return { status: 'already_handled', refundStatus: again?.status ?? RefundStatus.INITIATED, amount: Number(again?.amount ?? amount) };
      }
      throw err;
    }

    if (!paymentId) {
      await prisma.packageRefund.update({
        where: { id: row.id },
        data: { status: RefundStatus.FAILED, failureReason: 'Order has no Razorpay payment ID; refund must be issued manually.' },
      });
      return { status: 'failed', amount, reason: 'no Razorpay payment ID', needsReconciliation: false };
    }
    return executeGatewayRefund(row.id, order.orderNumber);
  } catch (err: any) {
    console.error(`[package-refund] package ${shipmentId}: unexpected error:`, err?.message || err);
    return { status: 'failed', amount: 0, reason: err?.message || 'unexpected error', needsReconciliation: true };
  }
}

/**
 * Admin "Refund" button: starts the refund if none exists yet (e.g. a package returned before this
 * existed), or retries a FAILED / RECONCILIATION_REQUIRED one.
 */
export async function retryPackageRefund(shipmentId: string): Promise<PackageRefundOutcome> {
  const row = await prisma.packageRefund.findUnique({
    where: { shipmentId },
    include: { order: { select: { orderNumber: true, totalAmount: true, refundedAmount: true } } },
  });
  if (!row) return refundReturnedPackage(shipmentId, 'ADMIN');
  if (row.status !== RefundStatus.FAILED && row.status !== RefundStatus.RECONCILIATION_REQUIRED) {
    return { status: 'already_handled', refundStatus: row.status, amount: Number(row.amount) };
  }
  // If the whole order was cancelled meanwhile, its refund already paid back everything left.
  const balance = round2(Number(row.order.totalAmount) - Number(row.order.refundedAmount || 0));
  if (balance < Number(row.amount)) {
    return { status: 'not_needed', reason: 'the order’s remaining balance was already refunded' };
  }
  if (!row.razorpayPaymentId) return { status: 'failed', amount: Number(row.amount), reason: 'no Razorpay payment ID', needsReconciliation: false };
  return executeGatewayRefund(row.id, row.order.orderNumber);
}

async function executeGatewayRefund(rowId: string, orderNumber: string): Promise<PackageRefundOutcome> {
  const row = await prisma.packageRefund.update({
    where: { id: rowId },
    data: { attempts: { increment: 1 }, status: RefundStatus.INITIATED, failureReason: null },
  });
  const amount = Number(row.amount);
  const paymentId = row.razorpayPaymentId!;
  const razorpay = getRazorpayClient();

  try {
    let refund: any = null;
    try {
      const existing = await razorpay.payments.fetchMultipleRefund(paymentId, { count: 100 });
      refund = (existing?.items || []).find((r: any) => r?.notes?.package_refund_id === row.id && r?.status !== 'failed') || null;
    } catch {
      // Best effort; Razorpay still refuses refunds above the captured amount.
    }

    if (!refund) {
      refund = await razorpay.payments.refund(paymentId, {
        amount: Math.round(amount * 100), // paise
        speed: 'normal',
        receipt: `rto_${orderNumber}_${row.id.slice(-6)}`.slice(0, 40),
        notes: { package_refund_id: row.id, order_number: orderNumber, reason: 'package_returned_to_seller' },
      });
    }

    const confirmed = refund.status === 'processed';
    await prisma.$transaction(async (tx) => {
      await tx.packageRefund.update({
        where: { id: row.id },
        data: {
          status: confirmed ? RefundStatus.CONFIRMED : RefundStatus.GATEWAY_PENDING,
          razorpayRefundId: refund.id,
          processedAt: confirmed ? new Date() : null,
          gatewayResponse: { id: refund.id, status: refund.status, amount: refund.amount, created_at: refund.created_at ?? null },
        },
      });
      const order = await tx.order.findUniqueOrThrow({ where: { id: row.orderId }, select: { totalAmount: true, refundedAmount: true } });
      const refunded = round2(Number(order.refundedAmount || 0) + amount);
      await tx.order.update({
        where: { id: row.orderId },
        data: {
          refundedAmount: refunded,
          paymentStatus: refunded >= Number(order.totalAmount) ? PaymentStatus.REFUNDED : PaymentStatus.PARTIALLY_REFUNDED,
        },
      });
    });

    console.info(`[package-refund] #${orderNumber}: Razorpay refund ${refund.id} (${refund.status}) for ₹${amount}`);
    return { status: 'initiated', amount, razorpayRefundId: refund.id, gatewayStatus: refund.status };
  } catch (err: any) {
    const isGatewayRejection = typeof err?.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 500;
    const reason = err?.error?.description || err?.message || 'unknown gateway error';
    const status = isGatewayRejection ? RefundStatus.FAILED : RefundStatus.RECONCILIATION_REQUIRED;
    await prisma.packageRefund.update({
      where: { id: row.id },
      data: { status, failureReason: String(reason).slice(0, 500), gatewayResponse: { statusCode: err?.statusCode ?? null, error: err?.error ?? null } },
    });
    console.error(`[package-refund] #${orderNumber}: ${status} - ${reason}`);
    return { status: 'failed', amount, reason, needsReconciliation: !isGatewayRejection };
  }
}

/** Applies a Razorpay refund.processed / refund.failed webhook to a package refund. Returns true if it matched. */
export async function applyPackageRefundWebhook(refundEntity: any, eventType: 'refund.processed' | 'refund.failed'): Promise<boolean> {
  const refundId = refundEntity?.id;
  const rowId = refundEntity?.notes?.package_refund_id;
  if (!refundId && !rowId) return false;
  const row = await prisma.packageRefund.findFirst({
    where: { OR: [...(refundId ? [{ razorpayRefundId: refundId }] : []), ...(rowId ? [{ id: String(rowId) }] : [])] },
  });
  if (!row) return false;

  if (eventType === 'refund.processed') {
    if (row.status !== RefundStatus.CONFIRMED) {
      await prisma.packageRefund.update({
        where: { id: row.id },
        data: { status: RefundStatus.CONFIRMED, processedAt: new Date(), razorpayRefundId: refundId ?? row.razorpayRefundId },
      });
    }
    return true;
  }

  // refund.failed: the money did not go back, so undo what we recorded on the order and flag it for retry.
  if (row.status === RefundStatus.FAILED) return true;
  await prisma.$transaction(async (tx) => {
    const wasCounted = row.status === RefundStatus.GATEWAY_PENDING || row.status === RefundStatus.CONFIRMED;
    await tx.packageRefund.update({
      where: { id: row.id },
      data: { status: RefundStatus.FAILED, failureReason: `Razorpay reported refund.failed (${refundId})` },
    });
    if (wasCounted) {
      const order = await tx.order.findUniqueOrThrow({ where: { id: row.orderId }, select: { refundedAmount: true } });
      const refunded = Math.max(0, round2(Number(order.refundedAmount || 0) - Number(row.amount)));
      await tx.order.update({
        where: { id: row.orderId },
        data: { refundedAmount: refunded, paymentStatus: refunded > 0 ? PaymentStatus.PARTIALLY_REFUNDED : PaymentStatus.PAID },
      });
    }
  });
  console.error(`[package-refund] Razorpay refund ${refundId} FAILED for order ${row.orderId}; marked for retry`);
  return true;
}
