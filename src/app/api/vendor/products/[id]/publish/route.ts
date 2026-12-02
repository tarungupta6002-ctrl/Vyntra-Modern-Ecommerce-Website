import { NextResponse } from 'next/server';
import { requireVendor, verifyVendorOwnership, handleAuthError } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { findDefaultPickupAddress, PICKUP_ADDRESS_REQUIRED, warehouseLabel } from '@/lib/vendor/pickup-address';
import { apiSuccess, apiError, handleApiError } from '@/lib/api-response';
import { invalidateProduct } from '@/lib/cache-invalidation';
import { validateListingAttributes } from '@/lib/catalog/category-path';
import { sellerPublishChange, sellerPublishMessage } from '@/lib/catalog/product-review';
import { parseCompliance } from '@/lib/catalog/compliance';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: {
    id: string;
  };
}

/**
 * PATCH /api/vendor/products/[id]/publish
 * Quick toggles between Published and Draft states.
 */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const auth = await requireVendor();
    const { id } = context.params;

    const product = await verifyVendorOwnership(id, auth.vendorProfileId);
    const body = await request.json().catch(() => ({}));

    // If explicit isPublished provided, use it; otherwise toggle current value
    const currentState = await prisma.product.findUnique({ where: { id }, select: { isPublished: true, reviewStatus: true } });
    const nextPublished = typeof body.isPublished === 'boolean' ? body.isPublished : !currentState?.isPublished;

    // A listing can't go live without a pickup address (couriers collect from it; invoices print it).
    if (nextPublished && !(await findDefaultPickupAddress(auth.vendorProfileId))) {
      return apiError(PICKUP_ADDRESS_REQUIRED, 400, null, 'PICKUP_ADDRESS_REQUIRED');
    }

    // A listing can't go live without the required category attributes (they power filters).
    if (nextPublished) {
      const current = await prisma.product.findUnique({
        where: { id },
        select: { categoryId: true, attributes: true, variants: { select: { attributes: true } } },
      });
      if (current) {
        const check = await validateListingAttributes(
          current.categoryId,
          current.attributes,
          current.variants.map((v) => v.attributes),
          true
        );
        if (check.errors.length > 0) {
          return apiError(
            `Add the missing product details before publishing: ${check.errors[0]}`,
            400,
            { errors: check.errors },
            'INVALID_ATTRIBUTES'
          );
        }
      }
    }

    const change = sellerPublishChange(currentState, nextPublished);
    // Sending for review needs the legal, tax and package details.
    if (change.reviewStatus === 'PENDING') {
      const stored = await prisma.product.findUnique({ where: { id } });
      const check = parseCompliance(
        {
          ...stored,
          gstRatePercent: stored?.gstRatePercent != null ? Number(stored.gstRatePercent) : null,
          packageLengthCm: stored?.packageLengthCm != null ? Number(stored.packageLengthCm) : null,
          packageWidthCm: stored?.packageWidthCm != null ? Number(stored.packageWidthCm) : null,
          packageHeightCm: stored?.packageHeightCm != null ? Number(stored.packageHeightCm) : null,
          dispatchDays: stored?.dispatchDays ?? null,
        },
        true
      );
      if (check.error) return apiError(`${check.error} Open the product to add them.`, 400, null, 'LISTING_DETAILS_REQUIRED');
    }
    const updated = await prisma.product.update({
      where: { id },
      data: change,
      select: { id: true, title: true, isPublished: true, reviewStatus: true, slug: true },
    });

    invalidateProduct(updated.slug, updated.id);

    return apiSuccess({
      message: updated.isPublished
        ? `"${updated.title}" is live.`
        : nextPublished
        ? `"${updated.title}" was sent for review. It goes live once Vyntra approves it.`
        : `"${updated.title}" is now a draft and hidden from shoppers.`,
      product: updated,
    });
  } catch (err: any) {
    if (err.name === 'AuthError') {
      return handleAuthError(err);
    }
    return handleApiError(err);
  }
}
