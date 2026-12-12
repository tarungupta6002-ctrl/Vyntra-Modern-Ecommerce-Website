import { prisma } from '@/lib/prisma';

/** Validate all links, including carts saved before these checks were introduced. */
export function assertCheckoutOffer(item: {
  productId: string; variantId: string; sellerOfferId?: string | null; offerVariantId?: string | null;
  sellerOffer?: { id: string; productId: string; vendorId: string; status: string } | null;
  offerVariant?: { id: string; sellerOfferId: string; productVariantId: string; vendorId: string; status: string } | null;
}) {
  if (!item.sellerOfferId && !item.offerVariantId) return;
  const offer = item.sellerOffer;
  const variant = item.offerVariant;
  if (!offer || !variant || offer.id !== item.sellerOfferId || variant.id !== item.offerVariantId ||
      offer.productId !== item.productId || variant.productVariantId !== item.variantId ||
      variant.sellerOfferId !== offer.id || variant.vendorId !== offer.vendorId ||
      offer.status !== 'ACTIVE' || variant.status !== 'ACTIVE') {
    throw new Error('The selected seller offer is unavailable or does not match this product variant.');
  }
}

export async function resolveCheckoutOffer(productId: string, variantId: string, sellerOfferId?: string, offerVariantId?: string) {
  if (!sellerOfferId && !offerVariantId) return null;
  if (!sellerOfferId) throw new Error('A seller offer is required for this offer variant.');
  const offer = await prisma.sellerOffer.findFirst({
    where: { id: sellerOfferId, productId, status: 'ACTIVE', vendor: { status: 'APPROVED' } },
    include: { offerVariants: {
      where: { ...(offerVariantId ? { id: offerVariantId } : {}), productVariantId: variantId, status: 'ACTIVE' },
      include: { inventories: { orderBy: { createdAt: 'asc' } } },
    } },
  });
  const variant = offer?.offerVariants[0];
  assertCheckoutOffer({ productId, variantId, sellerOfferId, offerVariantId: variant?.id || offerVariantId,
    sellerOffer: offer, offerVariant: variant });
  return { offer: offer!, variant: variant! };
}
