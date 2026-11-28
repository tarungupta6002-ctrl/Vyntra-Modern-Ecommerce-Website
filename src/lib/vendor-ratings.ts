import { ReviewStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';

export interface VendorRating {
  /** Average of approved review stars across the seller's products (1–5). */
  average: number;
  count: number;
}

/**
 * Real seller ratings, from approved product reviews. The stored VendorProfile.rating is a schema
 * default (5.0) that nothing updates, so it must not be shown or used for ranking.
 * Sellers without reviews are missing from the map.
 */
export async function getVendorRatings(vendorIds: string[]): Promise<Map<string, VendorRating>> {
  const ids = Array.from(new Set(vendorIds.filter(Boolean)));
  const out = new Map<string, VendorRating>();
  if (ids.length === 0) return out;

  const reviews = await prisma.review.findMany({
    where: { status: ReviewStatus.APPROVED, product: { vendorId: { in: ids } } },
    select: { rating: true, product: { select: { vendorId: true } } },
  });
  const sums = new Map<string, { total: number; count: number }>();
  for (const r of reviews) {
    const id = r.product.vendorId;
    const s = sums.get(id) || { total: 0, count: 0 };
    s.total += r.rating;
    s.count += 1;
    sums.set(id, s);
  }
  sums.forEach((s, id) => out.set(id, { average: Math.round((s.total / s.count) * 10) / 10, count: s.count }));
  return out;
}

/** The rating used to rank offers: a seller with no reviews yet is neither rewarded nor penalised. */
export const NEUTRAL_RANKING_RATING = 5.0;
