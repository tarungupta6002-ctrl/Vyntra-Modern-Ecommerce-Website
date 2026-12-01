import type { ProductReviewStatus } from '@prisma/client';

/**
 * Listing review: a seller's product goes live only after an admin approves it.
 *
 * - Seller asks to publish a product that was never approved -> PENDING, stays hidden.
 * - Seller asks to publish an APPROVED product (e.g. after taking it offline) -> live again.
 * - Seller saves as draft / takes it offline -> hidden; a PENDING request is withdrawn.
 * - Admin approves -> APPROVED and live. Admin rejects or takes it down -> REJECTED with a note,
 *   so the seller has to fix it and send it for review again.
 * Once live, a listing's title, brand and category are already locked for sellers.
 */
export function sellerPublishChange(
  current: { reviewStatus: ProductReviewStatus } | null,
  wantsLive: boolean
): { isPublished: boolean; reviewStatus?: ProductReviewStatus; reviewSubmittedAt?: Date; reviewNote?: null } {
  const status = current?.reviewStatus ?? 'NOT_SUBMITTED';
  if (wantsLive) {
    if (status === 'APPROVED') return { isPublished: true };
    return { isPublished: false, reviewStatus: 'PENDING', reviewSubmittedAt: new Date(), reviewNote: null };
  }
  return status === 'PENDING' ? { isPublished: false, reviewStatus: 'NOT_SUBMITTED' } : { isPublished: false };
}

/** Message for the seller after saving. */
export function sellerPublishMessage(wantsLive: boolean, result: { isPublished: boolean }): string {
  if (!wantsLive) return 'Draft saved.';
  return result.isPublished ? 'Product published.' : 'Sent for review. Your product goes live once Vyntra approves it, usually within a day.';
}

/** Seller-visible content parts compared after an approved listing is edited. */
function descriptionParts(raw: string | null | undefined) {
  const text = (raw || '').trim();
  if (text.startsWith('{')) {
    try {
      const d = JSON.parse(text);
      return {
        description: String(d.plainDescription || '').trim(),
        specifications: JSON.stringify(d.specs || []),
        highlights: JSON.stringify(d.highlights || []),
        'brand content': JSON.stringify(d.aplus || null),
        'size chart': JSON.stringify(d.sizeChart || null),
      };
    } catch {
      /* fall through: treat as plain text */
    }
  }
  return { description: text, specifications: '[]', highlights: '[]', 'brand content': 'null', 'size chart': 'null' };
}

/**
 * What an edit changed on an approved listing that an admin should look at again
 * (e.g. ["photos", "description"]). Price, stock and options are not included.
 */
export function contentChanges(
  before: { subtitle: string | null; description: string | null; imageUrls: string[] },
  after: { subtitle: string | null; description: string | null; imageUrls: string[] | null }
): string[] {
  const changed: string[] = [];
  if ((before.subtitle || '').trim() !== (after.subtitle || '').trim()) changed.push('subtitle');
  if (after.imageUrls && after.imageUrls.join('\n') !== before.imageUrls.join('\n')) changed.push('photos');
  const a = descriptionParts(before.description);
  const b = descriptionParts(after.description);
  for (const key of Object.keys(a) as (keyof typeof a)[]) {
    if (a[key] !== b[key]) changed.push(key);
  }
  return changed;
}
