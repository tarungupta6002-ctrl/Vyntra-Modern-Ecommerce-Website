import { RefundStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getRazorpayClient } from '@/lib/razorpay';
import { applyRefundWebhook } from '@/lib/payments/cancellation-refund';
import { applyPackageRefundWebhook } from '@/lib/payments/package-refund';

export interface RefundCheckResult {
  checked: number;
  refunded: number;
  failed: number;
  stillPending: number;
  errors: string[];
}

/**
 * Asks Razorpay directly how an order's waiting refunds (package and cancellation) stand, and records
 * the answer the same way the refund.processed / refund.failed webhook would. Useful when the webhook
 * cannot reach the server (local development) or was missed.
 */
export async function checkOrderRefundStatuses(orderId: string): Promise<RefundCheckResult> {
  const waiting = { status: { in: [RefundStatus.GATEWAY_PENDING, RefundStatus.INITIATED] }, razorpayRefundId: { not: null } };
  const [packageRows, cancellationRow] = await Promise.all([
    prisma.packageRefund.findMany({ where: { orderId, ...waiting }, select: { razorpayRefundId: true, razorpayPaymentId: true } }),
    prisma.cancellationRefund.findFirst({ where: { orderId, ...waiting }, select: { razorpayRefundId: true, razorpayPaymentId: true } }),
  ]);

  const jobs = [
    ...packageRows.map((r) => ({ ...r, apply: applyPackageRefundWebhook })),
    ...(cancellationRow ? [{ ...cancellationRow, apply: applyRefundWebhook }] : []),
  ];
  const result: RefundCheckResult = { checked: jobs.length, refunded: 0, failed: 0, stillPending: 0, errors: [] };
  if (jobs.length === 0) return result;

  const razorpay = getRazorpayClient();
  for (const job of jobs) {
    try {
      const refund: any = await razorpay.refunds.fetch(job.razorpayRefundId!, job.razorpayPaymentId ? { payment_id: job.razorpayPaymentId } : undefined);
      if (refund?.status === 'processed') {
        await job.apply(refund, 'refund.processed');
        result.refunded += 1;
      } else if (refund?.status === 'failed') {
        await job.apply(refund, 'refund.failed');
        result.failed += 1;
      } else {
        result.stillPending += 1;
      }
    } catch (err: any) {
      result.errors.push(`${job.razorpayRefundId}: ${err?.error?.description || err?.message || 'Razorpay did not answer'}`);
    }
  }
  return result;
}
