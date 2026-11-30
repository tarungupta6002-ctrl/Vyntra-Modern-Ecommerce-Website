/** MRP for one option of a listing: the option's own MRP when the seller gave one, else the listing MRP. */
export function optionMrp(variant: { originalPrice?: unknown } | null | undefined, listingMrp: number): number {
  const own = Number(variant?.originalPrice);
  return Number.isFinite(own) && own > 0 ? own : listingMrp;
}

/** Lowest and highest selling price across a listing's options (ignores options without a price). */
export function priceRange(prices: Array<number | string | { toString(): string } | null | undefined>): { min: number; max: number } | null {
  const nums = prices.map((p) => Number(p)).filter((n) => Number.isFinite(n) && n > 0);
  if (nums.length === 0) return null;
  return { min: Math.min(...nums), max: Math.max(...nums) };
}
