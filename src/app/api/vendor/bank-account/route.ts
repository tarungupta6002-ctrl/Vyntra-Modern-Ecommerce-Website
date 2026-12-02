import { prisma } from '@/lib/prisma';
import { requireVendor, handleAuthError, AuthError } from '@/lib/auth';
import { apiError, apiSuccess, handleApiError } from '@/lib/api-response';
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit';
import { maskedRequest, parseBankAccountInput } from '@/lib/vendor/bank-account';

export const dynamic = 'force-dynamic';

async function state(vendorId: string) {
  const [profile, pending, lastReviewed] = await Promise.all([
    prisma.vendorProfile.findUnique({
      where: { id: vendorId },
      select: { bankName: true, bankAccountLast4: true, ifscCode: true },
    }),
    prisma.vendorBankAccountRequest.findFirst({ where: { vendorId, status: 'PENDING' }, orderBy: { createdAt: 'desc' } }),
    prisma.vendorBankAccountRequest.findFirst({
      where: { vendorId, status: { in: ['APPROVED', 'REJECTED'] } },
      orderBy: { reviewedAt: 'desc' },
    }),
  ]);
  return {
    current: profile?.bankAccountLast4
      ? { bankName: profile.bankName, last4: profile.bankAccountLast4, ifsc: profile.ifscCode }
      : null,
    pending: pending ? maskedRequest(pending) : null,
    lastReviewed: lastReviewed ? maskedRequest(lastReviewed) : null,
  };
}

/** The seller's payout account (masked) and any change waiting for review. */
export async function GET() {
  try {
    const auth = await requireVendor();
    return apiSuccess(await state(auth.vendorProfileId));
  } catch (err) {
    if (err instanceof AuthError) return handleAuthError(err);
    return handleApiError(err);
  }
}

/** Sends a new payout account for admin review. Replaces a request still waiting. */
export async function POST(request: Request) {
  try {
    const auth = await requireVendor();
    const rate = await checkRateLimit(`vendor-bank:${auth.vendorProfileId}`, 5, 3600);
    if (!rate.allowed) return rateLimitResponse(rate.resetInSeconds, 'Too many changes. Please try again later.');

    const parsed = parseBankAccountInput(await request.json().catch(() => ({})));
    if (!parsed.ok) return apiError(parsed.error, 400);

    const vendorId = auth.vendorProfileId;
    await prisma.$transaction([
      prisma.vendorBankAccountRequest.updateMany({
        where: { vendorId, status: 'PENDING' },
        data: { status: 'WITHDRAWN' },
      }),
      prisma.vendorBankAccountRequest.create({ data: { vendorId, ...parsed.data } }),
    ]);
    return apiSuccess(await state(vendorId));
  } catch (err) {
    if (err instanceof AuthError) return handleAuthError(err);
    return handleApiError(err);
  }
}

/** Withdraws the request still waiting for review. */
export async function DELETE() {
  try {
    const auth = await requireVendor();
    await prisma.vendorBankAccountRequest.updateMany({
      where: { vendorId: auth.vendorProfileId, status: 'PENDING' },
      data: { status: 'WITHDRAWN' },
    });
    return apiSuccess(await state(auth.vendorProfileId));
  } catch (err) {
    if (err instanceof AuthError) return handleAuthError(err);
    return handleApiError(err);
  }
}
