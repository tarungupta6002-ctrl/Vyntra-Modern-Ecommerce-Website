import { prisma } from '@/lib/prisma';
import { requireAdmin, handleAuthError } from '@/lib/auth';
import { apiSuccess, handleApiError } from '@/lib/api-response';
import { dispatchState, packageDispatchDays } from '@/lib/orders/dispatch';

export const dynamic = 'force-dynamic';

/** Seller packages past their ship-by date and not yet shipped, oldest first. */
export async function GET() {
  try {
    await requireAdmin();
    const now = new Date();
    // Even a seller who promised 1 working day is not late within the first 24 hours.
    const cutoff = new Date(now.getTime() - 24 * 60 * 60 * 1000);

    const items = await prisma.orderItem.findMany({
      where: {
        status: { in: ['PENDING', 'PROCESSING'] },
        order: { status: { not: 'CANCELLED' }, paymentStatus: { not: 'FAILED' }, createdAt: { lt: cutoff } },
      },
      select: {
        quantity: true,
        dispatchDaysSnapshot: true,
        product: { select: { dispatchDays: true } },
        vendorId: true,
        vendor: { select: { storeName: true } },
        order: { select: { id: true, orderNumber: true, createdAt: true } },
      },
      orderBy: { order: { createdAt: 'asc' } },
      take: 500,
    });

    // A package (one seller's items in an order) is due when its slowest item is.
    const packages = new Map<string, { orderId: string; orderNumber: string; storeName: string; placedAt: Date; units: number; items: typeof items }>();
    for (const it of items) {
      const key = `${it.order.id}:${it.vendorId}`;
      const pkg = packages.get(key);
      if (pkg) {
        pkg.units += it.quantity;
        pkg.items.push(it);
      } else {
        packages.set(key, {
          orderId: it.order.id,
          orderNumber: it.order.orderNumber,
          storeName: it.vendor?.storeName || 'Seller',
          placedAt: it.order.createdAt,
          units: it.quantity,
          items: [it],
        });
      }
    }
    const late: Array<{ orderId: string; orderNumber: string; storeName: string; shipBy: string; units: number }> = [];
    for (const pkg of Array.from(packages.values())) {
      const d = dispatchState(pkg.placedAt, now, packageDispatchDays(pkg.items));
      if (d.state !== 'late') continue;
      late.push({ orderId: pkg.orderId, orderNumber: pkg.orderNumber, storeName: pkg.storeName, shipBy: d.shipBy.toISOString(), units: pkg.units });
    }

    const rows = late;
    return apiSuccess({ count: rows.length, packages: rows.slice(0, 20) });
  } catch (err) {
    const authErr = handleAuthError(err);
    if (authErr) return authErr;
    return handleApiError(err);
  }
}
