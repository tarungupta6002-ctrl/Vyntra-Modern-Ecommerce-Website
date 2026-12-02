import { NextResponse } from 'next/server';
import { requireAdmin, handleAuthError } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { apiSuccess, apiError, handleApiError } from '@/lib/api-response';
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit';
import { invalidateProduct } from '@/lib/cache-invalidation';
import { logAdminAction } from '@/lib/audit';
import { sendProductReviewEmail } from '@/lib/email/product-review-notifications';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: {
    id: string;
  };
}

/**
 * PATCH /api/admin/products/[id]/status
 * Admin moderation route to take down / unpublish or reinstate any marketplace product.
 * Strictly protected by requireAdmin().
 */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const admin = await requireAdmin();
    const { id } = context.params;

    // Rate limiting: 60 admin moderation actions per minute per admin user
    const rateCheck = await checkRateLimit(`admin-prod-mod:${admin.userId}`, 60, 60);
    if (!rateCheck.allowed) {
      return rateLimitResponse(rateCheck.resetInSeconds, 'Admin moderation rate limit reached. Please slow down.');
    }

    if (!id || typeof id !== 'string' || id.trim().length === 0) {
      return apiError('Invalid product ID.', 400, null, 'INVALID_ID');
    }

    const product = await prisma.product.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        isPublished: true,
        reviewStatus: true,
        vendor: { select: { id: true, storeName: true, status: true } },
      },
    });

    if (!product) {
      return apiError('Product not found.', 404, null, 'PRODUCT_NOT_FOUND');
    }

    const body = await request.json().catch(() => ({}));

    // "Looks fine": the admin checked what the seller changed after approval.
    if (body.markChangesChecked === true) {
      const cleared = await prisma.product.update({
        where: { id },
        data: { changedAfterReviewAt: null, changedFields: [] },
        select: { id: true, title: true },
      });
      await logAdminAction({
        adminId: admin.userId,
        adminEmail: admin.email,
        entity: 'PRODUCT',
        entityId: id,
        action: 'PRODUCT_CHANGES_CHECKED',
        details: { title: product.title, storeName: product.vendor?.storeName },
      });
      return apiSuccess({ message: `Marked the changes to "${cleared.title}" as checked.`, product: cleared });
    }

    const nextPublished =
      typeof body.isPublished === 'boolean' ? body.isPublished : !product.isPublished;
    const moderationReason = body.moderationReason?.trim() || null;

    if (moderationReason && moderationReason.length > 500) {
      return apiError('Moderation reason cannot exceed 500 characters.', 400, null, 'INPUT_TOO_LONG');
    }
    // The seller sees this note and has to fix the listing, so it is required.
    if (!nextPublished && (!moderationReason || moderationReason.length < 5)) {
      return apiError('Tell the seller what to fix (at least 5 characters).', 400, null, 'REASON_REQUIRED');
    }

    // Critical Rule: If reinstating/publishing, the vendor MUST have an APPROVED status
    if (nextPublished && product.vendor?.status !== 'APPROVED') {
      return apiError(
        `Cannot publish product "${product.title}" because vendor "${product.vendor?.storeName || 'Unknown'}" has status ${
          product.vendor?.status || 'UNAPPROVED'
        }. The vendor must be approved first.`,
        400,
        { vendorStatus: product.vendor?.status },
        'VENDOR_NOT_APPROVED'
      );
    }

    const now = new Date();
    const updated = await prisma.product.update({
      where: { id },
      data: nextPublished
        ? { isPublished: true, reviewStatus: 'APPROVED', reviewNote: null, reviewedAt: now, reviewedById: admin.userId, changedAfterReviewAt: null, changedFields: [] }
        : {
            isPublished: false,
            reviewStatus: 'REJECTED',
            reviewNote: moderationReason,
            reviewedAt: now,
            reviewedById: admin.userId,
            changedAfterReviewAt: null,
            changedFields: [],
          },
      select: { id: true, title: true, isPublished: true, slug: true },
    });
    invalidateProduct(updated.slug, updated.id);

    await logAdminAction({
      adminId: admin.userId,
      adminEmail: admin.email,
      entity: 'PRODUCT',
      entityId: id,
      action: nextPublished ? 'PRODUCT_APPROVED' : product.isPublished ? 'PRODUCT_TAKEN_DOWN' : 'PRODUCT_REJECTED',
      details: { title: product.title, storeName: product.vendor?.storeName, before: product.reviewStatus, note: moderationReason },
    });
    // Tell the seller; email problems never undo the decision.
    await sendProductReviewEmail(id, product.isPublished);

    return apiSuccess({
      message: updated.isPublished
        ? `"${updated.title}" from ${product.vendor?.storeName || 'the seller'} is approved and live.`
        : product.isPublished
        ? `"${updated.title}" was taken down. The seller has been told what to fix.`
        : `"${updated.title}" was not approved. The seller has been told what to fix.`,
      product: updated,
    });
  } catch (err: any) {
    if (err.name === 'AuthError') {
      return handleAuthError(err);
    }
    return handleApiError(err);
  }
}
