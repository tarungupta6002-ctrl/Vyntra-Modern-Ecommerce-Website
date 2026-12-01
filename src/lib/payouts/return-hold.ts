import { ReturnStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { DEFAULT_RETURN_WINDOW_DAYS } from '@/lib/policy-constants';
import { computeIstReturnDeadline, isWithinDeadline } from '@/lib/date-utils';

/**
 * A delivered item is paid out to its seller only after the customer's return window has closed and
 * no return is still open on it, so returns never have to be clawed back from the seller later.
 * Used by the admin payouts list, the settlement itself, and the seller's payouts page.
 */

// A return in one of these states may still end in a refund.
export const OPEN_RETURN_STATUSES: ReturnStatus[] = [
  ReturnStatus.REQUESTED,
  ReturnStatus.APPROVED,
  ReturnStatus.PICKED_UP,
  ReturnStatus.RECEIVED_AT_WH,
  ReturnStatus.QC_PASSED,
  ReturnStatus.QC_DISPUTED,
  ReturnStatus.REFUND_OFFERED,
];

export async function getReturnWindowDays(): Promise<number> {
  const setting = await prisma.platformSetting.findUnique({ where: { key: 'return_window_days' } }).catch(() => null);
  return setting ? parseInt(setting.value, 10) || DEFAULT_RETURN_WINDOW_DAYS : DEFAULT_RETURN_WINDOW_DAYS;
}

/** Fields to select on an OrderItem so payoutHold() can decide. */
export const PAYOUT_HOLD_SELECT = {
  deliveredAt: true,
  vendorShipment: { select: { deliveredAt: true } },
  returnRequest: { select: { status: true } },
  order: { select: { updatedAt: true } },
} as const;

export interface PayoutHoldInput {
  deliveredAt: Date | null;
  vendorShipment?: { deliveredAt: Date | null } | null;
  returnRequest?: { status: ReturnStatus } | null;
  order?: { updatedAt: Date } | null;
}

export type PayoutHold =
  | { held: false; until: null; reason: null }
  | { held: true; until: Date | null; reason: 'RETURN_WINDOW' | 'RETURN_OPEN' };

export function payoutHold(item: PayoutHoldInput, windowDays: number, now = new Date()): PayoutHold {
  if (item.returnRequest && OPEN_RETURN_STATUSES.includes(item.returnRequest.status)) {
    return { held: true, until: null, reason: 'RETURN_OPEN' };
  }
  // Same fallback as the return request itself uses for items delivered before deliveredAt was stored.
  const deliveredAt = item.deliveredAt || item.vendorShipment?.deliveredAt || item.order?.updatedAt;
  if (!deliveredAt) return { held: false, until: null, reason: null };
  const deadline = computeIstReturnDeadline(deliveredAt, windowDays);
  if (isWithinDeadline(now, deadline)) return { held: true, until: deadline, reason: 'RETURN_WINDOW' };
  return { held: false, until: null, reason: null };
}
