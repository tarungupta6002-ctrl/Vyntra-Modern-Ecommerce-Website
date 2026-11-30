import { prisma } from '@/lib/prisma';
import { requireAdmin, handleAuthError } from '@/lib/auth';
import { apiSuccess, handleApiError } from '@/lib/api-response';

export const dynamic = 'force-dynamic';

/** Payout bank accounts sellers sent that are waiting for an admin, oldest first. */
export async function GET() {
  try {
    await requireAdmin();
    const rows = await prisma.vendorBankAccountRequest.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      take: 50,
      select: {
        id: true,
        vendorId: true,
        bankName: true,
        accountNumber: true,
        createdAt: true,
        vendor: { select: { storeName: true, bankAccountLast4: true } },
      },
    });
    return apiSuccess({
      requests: rows.map((r) => ({
        id: r.id,
        vendorId: r.vendorId,
        storeName: r.vendor.storeName,
        bankName: r.bankName,
        last4: r.accountNumber.slice(-4),
        isChange: !!r.vendor.bankAccountLast4,
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    const authErr = handleAuthError(err);
    if (authErr) return authErr;
    return handleApiError(err);
  }
}
