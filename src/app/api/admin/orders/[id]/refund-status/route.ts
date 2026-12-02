import { prisma } from '@/lib/prisma';
import { requireAdmin, handleAuthError } from '@/lib/auth';
import { apiError, apiSuccess, handleApiError } from '@/lib/api-response';
import { checkRateLimit } from '@/lib/rate-limit';
import { checkOrderRefundStatuses } from '@/lib/payments/refund-status-check';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: { id: string };
}

/**
 * POST /api/admin/orders/[id]/refund-status
 * Checks the order's waiting refunds with Razorpay and records refunded / failed. Read-only towards
 * Razorpay: it never creates or retries a refund.
 */
export async function POST(_request: Request, { params }: RouteContext) {
  try {
    const admin = await requireAdmin();
    const limit = await checkRateLimit(`admin-refund-status:${admin.userId}`, 20, 60);
    if (!limit.allowed) return apiError('Too many checks. Wait a minute and try again.', 429, null, 'RATE_LIMITED');

    const order = await prisma.order.findUnique({ where: { id: params.id }, select: { id: true } });
    if (!order) return apiError('Order not found.', 404, null, 'ORDER_NOT_FOUND');

    const r = await checkOrderRefundStatuses(order.id);
    if (r.checked === 0) return apiSuccess({ ...r, message: 'No refunds are waiting for Razorpay on this order.' });
    if (r.errors.length === r.checked) {
      return apiError(`Could not reach Razorpay: ${r.errors[0]}`, 502, null, 'RAZORPAY_UNREACHABLE');
    }
    const parts = [
      r.refunded > 0 && `${r.refunded} refunded`,
      r.failed > 0 && `${r.failed} failed (retry it)`,
      r.stillPending > 0 && `${r.stillPending} still processing at Razorpay`,
      r.errors.length > 0 && `${r.errors.length} could not be checked`,
    ].filter(Boolean);
    return apiSuccess({ ...r, message: `Checked with Razorpay: ${parts.join(', ')}.` });
  } catch (err) {
    const authErr = handleAuthError(err);
    if (authErr) return authErr;
    return handleApiError(err);
  }
}
