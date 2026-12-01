/**
 * Dispatch deadline ("Ship by"): sellers ship within DISPATCH_WORKING_DAYS working days of the order
 * (Sundays don't count), by the end of that day in India (IST, UTC+5:30).
 */
export const DISPATCH_WORKING_DAYS = 2;

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

/** End of the ship-by day (23:59:59 IST) for an order placed at `placedAt`. */
export function shipByDate(placedAt: Date | string): Date {
  // Work on the IST calendar date.
  const ist = new Date(new Date(placedAt).getTime() + IST_OFFSET_MS);
  let added = 0;
  while (added < DISPATCH_WORKING_DAYS) {
    ist.setUTCDate(ist.getUTCDate() + 1);
    if (ist.getUTCDay() !== 0) added += 1; // skip Sundays
  }
  ist.setUTCHours(23, 59, 59, 999);
  return new Date(ist.getTime() - IST_OFFSET_MS);
}

export type DispatchState = 'late' | 'due-today' | 'on-time';

/** Where an unshipped order stands against its ship-by date. */
export function dispatchState(placedAt: Date | string, now: Date = new Date()): { shipBy: Date; state: DispatchState } {
  const shipBy = shipByDate(placedAt);
  if (now.getTime() > shipBy.getTime()) return { shipBy, state: 'late' };
  const istDay = (d: Date) => new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
  return { shipBy, state: istDay(now) === istDay(shipBy) ? 'due-today' : 'on-time' };
}

/** "3 Dec" style date in IST. */
export function formatShipBy(d: Date): string {
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
}
