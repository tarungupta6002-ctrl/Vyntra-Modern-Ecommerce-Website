/**
 * Dispatch deadline ("Ship by"): sellers ship within their promised working days of the order
 * (Sundays don't count), by the end of that day in India (IST, UTC+5:30).
 * The standard is DISPATCH_WORKING_DAYS; a seller can promise longer (up to MAX_DISPATCH_DAYS) for a
 * product that takes time to make or pack, such as furniture or made-to-order items.
 */
export const DISPATCH_WORKING_DAYS = 2;
export const MAX_DISPATCH_DAYS = 15;

/** A seller's promised working days, or the standard when none (or an invalid value) is stored. */
export function normalizeDispatchDays(days: number | null | undefined): number {
  const n = Number(days);
  return Number.isInteger(n) && n >= 1 && n <= MAX_DISPATCH_DAYS ? n : DISPATCH_WORKING_DAYS;
}

/**
 * Working days for a package: the longest promise among its items. Uses what was promised when the
 * item was ordered, falling back to the product's current setting for older orders.
 */
export function packageDispatchDays(
  items: Array<{ dispatchDaysSnapshot?: number | null; product?: { dispatchDays?: number | null } | null }>
): number {
  if (items.length === 0) return DISPATCH_WORKING_DAYS;
  return Math.max(...items.map((it) => normalizeDispatchDays(it.dispatchDaysSnapshot ?? it.product?.dispatchDays ?? null)));
}

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

/** End of the ship-by day (23:59:59 IST) for an order placed at `placedAt`. */
export function shipByDate(placedAt: Date | string, workingDays: number = DISPATCH_WORKING_DAYS): Date {
  // Work on the IST calendar date.
  const ist = new Date(new Date(placedAt).getTime() + IST_OFFSET_MS);
  let added = 0;
  while (added < workingDays) {
    ist.setUTCDate(ist.getUTCDate() + 1);
    if (ist.getUTCDay() !== 0) added += 1; // skip Sundays
  }
  ist.setUTCHours(23, 59, 59, 999);
  return new Date(ist.getTime() - IST_OFFSET_MS);
}

export type DispatchState = 'late' | 'due-today' | 'on-time';

/** Where an unshipped order stands against its ship-by date. */
export function dispatchState(
  placedAt: Date | string,
  now: Date = new Date(),
  workingDays: number = DISPATCH_WORKING_DAYS
): { shipBy: Date; state: DispatchState } {
  const shipBy = shipByDate(placedAt, workingDays);
  if (now.getTime() > shipBy.getTime()) return { shipBy, state: 'late' };
  const istDay = (d: Date) => new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
  return { shipBy, state: istDay(now) === istDay(shipBy) ? 'due-today' : 'on-time' };
}

/** "3 Dec" style date in IST. */
export function formatShipBy(d: Date): string {
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
}
