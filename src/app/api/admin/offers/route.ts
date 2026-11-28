import { NextResponse } from 'next/server';
import { requireAdmin, handleAuthError } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { getVendorRatings, NEUTRAL_RANKING_RATING } from '@/lib/vendor-ratings';
import { apiSuccess, handleApiError } from '@/lib/api-response';

export const dynamic = 'force-dynamic';

const VALID_OFFER_STATUSES = ['ACTIVE', 'INACTIVE', 'SUSPENDED', 'REJECTED'] as const;

/**
 * GET /api/admin/offers
 * Retrieves all SellerOffers across the marketplace with product, vendor, pricing, and stock details.
 * Strictly protected by requireAdmin().
 */
export async function GET(request: Request) {
  try {
    await requireAdmin();

    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get('status')?.toUpperCase();
    const vendorId = searchParams.get('vendorId') || undefined;
    const productId = searchParams.get('productId') || undefined;
    const limit = Math.min(100, parseInt(searchParams.get('limit') || '50', 10));

    try {
      const where: any = {};
      if (statusParam && statusParam !== 'ALL' && VALID_OFFER_STATUSES.includes(statusParam as any)) {
        where.status = statusParam;
      }
      if (vendorId) where.vendorId = vendorId;
      if (productId) where.productId = productId;

      const offers = await prisma.sellerOffer.findMany({
        where,
        include: {
          product: { select: { id: true, title: true, slug: true, isPublished: true } },
          vendor: { select: { id: true, storeName: true, isVerified: true, status: true, rating: true } },
          offerVariants: {
            include: {
              inventories: true,
              productVariant: { select: { id: true, size: true, color: true } },
            },
          },
        },
        orderBy: { updatedAt: 'desc' },
        take: limit,
      });

      const ratings = await getVendorRatings(offers.map((off: any) => off.vendorId));
      const formatted = offers.map((off: any) => {
        const primaryVariant = off.offerVariants[0];
        const totalStock = off.offerVariants.reduce(
          (sum: number, ov: any) =>
            sum + (ov.inventories?.reduce((iSum: number, inv: any) => iSum + inv.quantity, 0) || 0),
          0
        );
        return {
          id: off.id,
          productId: off.productId,
          productTitle: off.product?.title || 'Unknown Product',
          productSlug: off.product?.slug || '',
          vendorId: off.vendorId,
          vendorStoreName: off.vendor?.storeName || 'Unknown Vendor',
          // Real average from approved reviews; null when the seller has none yet.
          vendorRating: ratings.get(off.vendorId)?.average ?? null,
          vendorRatingCount: ratings.get(off.vendorId)?.count ?? 0,
          isVendorVerified: off.vendor?.isVerified || false,
          status: off.status,
          condition: off.condition,
          fulfillmentType: off.fulfillmentType,
          handlingDays: off.handlingDays,
          isBuyBoxWinner: off.isBuyBoxWinner,
          sellingPrice: primaryVariant ? Number(primaryVariant.sellingPrice) : 0,
          mrpPrice: primaryVariant?.mrpPrice ? Number(primaryVariant.mrpPrice) : null,
          totalStock,
          variantsCount: off.offerVariants.length,
          createdAt: off.createdAt.toISOString(),
          updatedAt: off.updatedAt.toISOString(),
        };
      });

      return apiSuccess({ offers: formatted, total: formatted.length });
    } catch (dbError) {
      // No invented fallback data: let the request fail visibly.
      throw dbError;
    }
  } catch (err: any) {
    const authErr = handleAuthError(err);
    if (authErr) return authErr;
    return handleApiError(err);
  }
}
