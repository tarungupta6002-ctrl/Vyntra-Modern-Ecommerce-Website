import { prisma } from '@/lib/prisma';
import { requireAdmin, handleAuthError } from '@/lib/auth';
import { apiSuccess, handleApiError } from '@/lib/api-response';
import { DISPATCH_WORKING_DAYS, dispatchState } from '@/lib/orders/dispatch';

export const dynamic = 'force-dynamic';

/** Seller packages past their ship-by date and not yet shipped, oldest first. */
export async function GET() {
  try {
    await requireAdmin();
    const now = new Date();
    // Nothing placed in the last DISPATCH_WORKING_DAYS days can be late yet.
    const cutoff = new Date(now.getTime() - DISPATCH_WORKING_DAYS * 24 * 60 * 60 * 1000);

    const items = await prisma.orderItem.findMany({
      where: {
        status: { in: ['PENDING', 'PROCESSING'] },
        order: { status: { not: 'CANCELLED' }, paymentStatus: { not: 'FAILED' }, createdAt: { lt: cutoff } },
      },
      select: {
        quantity: true,
        vendorId: true,
        vendor: { select: { storeName: true } },
        order: { select: { id: true, orderNumber: true, createdAt: true } },
      },
      orderBy: { order: { createdAt: 'asc' } },
      take: 500,
    });

    const late = new Map<string, { orderId: string; orderNumber: string; storeName: string; shipBy: string; units: number }>();
    for (const it of items) {
      const d = dispatchState(it.order.createdAt, now);
      if (d.state !== 'late') continue;
      const key = `${it.order.id}:${it.vendorId}`;
      const row = late.get(key);
      if (row) row.units += it.quantity;
      else
        late.set(key, {
          orderId: it.order.id,
          orderNumber: it.order.orderNumber,
          storeName: it.vendor?.storeName || 'Seller',
          shipBy: d.shipBy.toISOString(),
          units: it.quantity,
        });
    }

    const rows = Array.from(late.values());
    return apiSuccess({ count: rows.length, packages: rows.slice(0, 20) });
  } catch (err) {
    const authErr = handleAuthError(err);
    if (authErr) return authErr;
    return handleApiError(err);
  }
}
