import { prisma } from '@/lib/prisma';
import { requireAdmin, handleAuthError } from '@/lib/auth';
import { apiError, apiSuccess, handleApiError } from '@/lib/api-response';
import { logAdminAction } from '@/lib/audit';
import { retryPackageRefund } from '@/lib/payments/package-refund';
import { sendPackageReturnedEmail } from '@/lib/email/package-returned-notification';
import { checkRateLimit } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: { id: string };
}

const inr = (n: number) => n.toLocaleString('en-IN', { style: 'currency', currency: 'INR' });

/**
 * POST /api/admin/shipments/[id]/refund
 * Refunds a prepaid package the courier brought back (RTO): starts the refund if none exists yet,
 * or retries one that failed. Never refunds twice (see lib/payments/package-refund).
 */
export async function POST(_request: Request, { params }: RouteContext) {
  try {
    const admin = await requireAdmin();
    const limit = await checkRateLimit(`admin-package-refund:${admin.userId}`, 10, 60);
    if (!limit.allowed) return apiError('Too many refund attempts. Wait a minute and try again.', 429, null, 'RATE_LIMITED');

    const shipment = await prisma.vendorShipment.findUnique({
      where: { id: params.id },
      select: { id: true, orderId: true, status: true, order: { select: { orderNumber: true } }, vendor: { select: { storeName: true } } },
    });
    if (!shipment) return apiError('Package not found.', 404, null, 'SHIPMENT_NOT_FOUND');
    if (shipment.status !== 'RETURNED_TO_ORIGIN') {
      return apiError('Only a package that came back to the seller can be refunded here.', 400, null, 'NOT_RETURNED');
    }

    const outcome = await retryPackageRefund(shipment.id);

    await logAdminAction({
      adminId: admin.userId,
      adminEmail: admin.email,
      entity: 'ORDER',
      entityId: shipment.orderId,
      action: 'PACKAGE_REFUND',
      details: { orderNumber: shipment.order.orderNumber, storeName: shipment.vendor?.storeName, shipmentId: shipment.id, outcome },
    });

    if (outcome.status === 'initiated') {
      await sendPackageReturnedEmail(shipment.id, { kind: 'refund_started', amount: outcome.amount });
      return apiSuccess({ message: `Refund of ${inr(outcome.amount)} started. The customer has been emailed.` });
    }
    if (outcome.status === 'already_handled') {
      return apiSuccess({ message: `A refund of ${inr(outcome.amount)} for this package is already ${outcome.refundStatus === 'CONFIRMED' ? 'done' : 'in progress'}.` });
    }
    if (outcome.status === 'not_needed') {
      return apiError(`No refund needed: ${outcome.reason}.`, 400, null, 'REFUND_NOT_NEEDED');
    }
    return apiError(
      outcome.needsReconciliation
        ? `Razorpay did not answer clearly (${outcome.reason}). Check the payment in the Razorpay dashboard before trying again.`
        : `Razorpay refused the refund: ${outcome.reason}`,
      502,
      null,
      'REFUND_FAILED'
    );
  } catch (err) {
    const authErr = handleAuthError(err);
    if (authErr) return authErr;
    return handleApiError(err);
  }
}
