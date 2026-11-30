import { prisma } from '@/lib/prisma';
import { requireAdmin, handleAuthError } from '@/lib/auth';
import { apiError, apiSuccess, handleApiError } from '@/lib/api-response';
import { logAdminAction } from '@/lib/audit';
import { getPayoutBankForAdmin, last4 } from '@/lib/vendor/bank-account';
import { sendBankAccountReviewEmail } from '@/lib/email/bank-account-notifications';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: { id: string };
}

async function state(vendorId: string) {
  const [current, pending] = await Promise.all([
    getPayoutBankForAdmin(vendorId),
    prisma.vendorBankAccountRequest.findFirst({ where: { vendorId, status: 'PENDING' }, orderBy: { createdAt: 'desc' } }),
  ]);
  return {
    current,
    pending: pending
      ? {
          id: pending.id,
          accountHolderName: pending.accountHolderName,
          accountNumber: pending.accountNumber,
          ifsc: pending.ifsc,
          bankName: pending.bankName,
          createdAt: pending.createdAt.toISOString(),
        }
      : null,
  };
}

/** Full payout account (for making the transfer) and any change waiting for review. Admin only. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    await requireAdmin();
    return apiSuccess(await state(context.params.id));
  } catch (err) {
    const authErr = handleAuthError(err);
    if (authErr) return authErr;
    return handleApiError(err);
  }
}

/** Approves or rejects the waiting change. Body: { requestId, action: 'approve' | 'reject', note? } */
export async function POST(request: Request, context: RouteContext) {
  try {
    const admin = await requireAdmin();
    const vendorId = context.params.id;
    const body = await request.json().catch(() => ({}));
    const action = body.action;
    const note = String(body.note ?? '').trim().slice(0, 300);
    if (action !== 'approve' && action !== 'reject') return apiError('Choose approve or reject.', 400);
    if (action === 'reject' && note.length < 3) return apiError('Tell the seller why the account was not accepted.', 400);

    const req = await prisma.vendorBankAccountRequest.findFirst({
      where: { id: String(body.requestId || ''), vendorId, status: 'PENDING' },
    });
    if (!req) return apiError('This request was already reviewed or withdrawn. Refresh the page.', 409);

    const now = new Date();
    if (action === 'approve') {
      await prisma.$transaction([
        prisma.vendorBankAccountRequest.update({
          where: { id: req.id },
          data: { status: 'APPROVED', reviewedAt: now, reviewedById: admin.userId, reviewNote: note || null },
        }),
        prisma.vendorProfile.update({
          where: { id: vendorId },
          data: { bankName: req.bankName, bankAccountLast4: last4(req.accountNumber), ifscCode: req.ifsc, payoutsEnabled: true },
        }),
      ]);
    } else {
      await prisma.vendorBankAccountRequest.update({
        where: { id: req.id },
        data: { status: 'REJECTED', reviewedAt: now, reviewedById: admin.userId, reviewNote: note },
      });
    }

    await logAdminAction({
      adminId: admin.userId,
      adminEmail: admin.email,
      entity: 'VENDOR',
      entityId: vendorId,
      action: action === 'approve' ? 'BANK_ACCOUNT_APPROVED' : 'BANK_ACCOUNT_REJECTED',
      details: { requestId: req.id, bankName: req.bankName, last4: last4(req.accountNumber), ifsc: req.ifsc, note: note || null },
    });

    // Tell the seller; email problems never undo the review.
    await sendBankAccountReviewEmail(req.id);

    return apiSuccess(await state(vendorId));
  } catch (err) {
    const authErr = handleAuthError(err);
    if (authErr) return authErr;
    return handleApiError(err);
  }
}
