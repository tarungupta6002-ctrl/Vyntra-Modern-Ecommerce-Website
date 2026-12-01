import { NextResponse } from 'next/server';
import { parseStockInput } from '@/lib/catalog/stock-input';
import { requireVendor, handleAuthError } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { findDefaultPickupAddress, PICKUP_ADDRESS_REQUIRED, warehouseLabel } from '@/lib/vendor/pickup-address';
import { apiSuccess, apiError, handleApiError } from '@/lib/api-response';
import { invalidateProduct } from '@/lib/cache-invalidation';
import { Prisma } from '@prisma/client';
import { sellerPublishChange, sellerPublishMessage } from '@/lib/catalog/product-review';
import { optionMrp } from '@/lib/catalog/option-price';
import { parseCompliance } from '@/lib/catalog/compliance';
import { checkListingCategory, validateListingAttributes } from '@/lib/catalog/category-path';
import { sanitizeSizeChart, sizeChartKindFor } from '@/lib/catalog/size-chart';

export const dynamic = 'force-dynamic';

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function ensureUniqueVariantSku(tx: any, baseSku: string, excludeVariantId?: string): Promise<string> {
  let candidate = baseSku;
  let attempts = 0;
  while (attempts < 10) {
    const existing = await tx.productVariant.findUnique({
      where: { sku: candidate },
      select: { id: true },
    });
    if (!existing || (excludeVariantId && existing.id === excludeVariantId)) {
      return candidate;
    }
    attempts++;
    const salt = Math.random().toString(36).substring(2, 6).toUpperCase();
    candidate = `${baseSku}-${salt}`;
  }
  return `${baseSku}-${Date.now().toString().slice(-4)}`;
}

/**
 * GET /api/vendor/products
 * Retrieves all products owned by the authenticated, approved vendor.
 * Supports status filter ('all' | 'published' | 'draft') and search query.
 */
export async function GET(request: Request) {
  try {
    const auth = await requireVendor();
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search')?.trim();
    const status = searchParams.get('status')?.toLowerCase(); // 'all', 'published', 'draft'

    const baseConditions: any[] = [];
    if (status === 'published') {
      baseConditions.push({ isPublished: true });
    } else if (status === 'draft') {
      baseConditions.push({ isPublished: false });
    }

    if (search) {
      baseConditions.push({
        OR: [
          { title: { contains: search, mode: 'insensitive' } },
          { brand: { contains: search, mode: 'insensitive' } },
          { slug: { contains: search, mode: 'insensitive' } },
          { variants: { some: { sku: { contains: search, mode: 'insensitive' } } } },
        ],
      });
    }

    const whereClause: any = {
      AND: [
        {
          OR: [
            { vendorId: auth.vendorProfileId },
            { sellerOffers: { some: { vendorId: auth.vendorProfileId } } },
          ],
        },
        ...baseConditions,
      ],
    };

    const products = await prisma.product.findMany({
      where: whereClause,
      include: {
        category: {
          select: { id: true, name: true, slug: true },
        },
        images: {
          orderBy: { sortOrder: 'asc' },
          select: { id: true, url: true, altText: true, isPrimary: true },
        },
        variants: {
          include: {
            inventories: {
              where: { vendorId: auth.vendorProfileId },
              select: { quantity: true, reservedQuantity: true },
            },
          },
        },
        inventories: {
          where: { vendorId: auth.vendorProfileId },
          select: { quantity: true, reservedQuantity: true },
        },
        sellerOffers: {
          where: { vendorId: auth.vendorProfileId },
          include: {
            offerVariants: {
              include: {
                inventories: {
                  select: { quantity: true, reservedQuantity: true },
                },
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Units sold but not shipped yet: still in the seller's hands, no longer available to sell.
    // (Stock is reduced when an order is placed, so "in hand" = available + waiting to ship.)
    const waiting = await prisma.orderItem.groupBy({
      by: ['productId'],
      where: {
        vendorId: auth.vendorProfileId,
        productId: { in: products.map((p) => p.id) },
        status: { in: ['PENDING', 'PROCESSING'] },
        order: { status: { not: 'CANCELLED' }, paymentStatus: { not: 'FAILED' } },
      },
      _sum: { quantity: true },
    });
    const waitingByProduct = new Map(waiting.map((w) => [w.productId, w._sum.quantity || 0]));

    const formatted = products.map((prod) => {
      const isOriginalCreator = prod.vendorId === auth.vendorProfileId;
      const myOffer = prod.sellerOffers?.[0];

      let vendorPrice = Number(prod.basePrice);
      let vendorOriginalPrice = prod.discountPrice ? Number(prod.discountPrice) : Number(prod.basePrice);
      let totalStock = 0;
      let isBuyBoxWinner = false;

      if (isOriginalCreator) {
        totalStock = prod.inventories.reduce(
          (sum, inv) => sum + Math.max(0, inv.quantity - inv.reservedQuantity),
          0
        );
      } else if (myOffer) {
        isBuyBoxWinner = Boolean(myOffer.isBuyBoxWinner);
        const offerVariants = myOffer.offerVariants || [];
        if (offerVariants.length > 0) {
          const prices = offerVariants.map((ov: any) => Number(ov.sellingPrice));
          vendorPrice = Math.min(...prices);
          const mrps = offerVariants.map((ov: any) => Number(ov.mrpPrice || ov.sellingPrice));
          vendorOriginalPrice = Math.max(...mrps);
          totalStock = offerVariants.reduce((sum: number, ov: any) => {
            const vStock = (ov.inventories || []).reduce(
              (iSum: number, inv: any) => iSum + Math.max(0, inv.quantity - inv.reservedQuantity),
              0
            );
            return sum + vStock;
          }, 0);
        }
      }

      const primaryImage = prod.images.find((img) => img.isPrimary)?.url || prod.images[0]?.url || '';

      return {
        id: prod.id,
        title: prod.title,
        subtitle: prod.subtitle,
        slug: prod.slug,
        brand: prod.brand,
        price: vendorPrice,
        originalPrice: vendorOriginalPrice,
        isPublished: prod.isPublished,
        isCustomized: Boolean((prod as any).isCustomized),
        status: prod.isPublished ? 'PUBLISHED' : 'DRAFT',
        // Only the listing's owner sees its review state; offers on others' products are always approved ones.
        reviewStatus: prod.vendorId === auth.vendorProfileId ? prod.reviewStatus : 'APPROVED',
        reviewNote: prod.vendorId === auth.vendorProfileId ? prod.reviewNote : null,
        category: prod.category,
        image: primaryImage,
        images: prod.images,
        totalStock,
        waitingToShip: waitingByProduct.get(prod.id) || 0,
        variantsCount: prod.variants.length,
        rating: prod.rating,
        reviewCount: prod.reviewCount,
        isOriginalCreator,
        listingType: isOriginalCreator ? 'ORIGINAL_LISTING' : 'SELLER_OFFER',
        isBuyBoxWinner,
        offerId: myOffer?.id,
        createdAt: prod.createdAt.toISOString(),
        updatedAt: prod.updatedAt.toISOString(),
      };
    });

    // Catalogue totals for the page header: always over all of this seller's listings, whatever
    // filter or search is applied to the list itself.
    const summarySource =
      baseConditions.length === 0
        ? formatted
        : (
            await prisma.product.findMany({
              where: {
                OR: [{ vendorId: auth.vendorProfileId }, { sellerOffers: { some: { vendorId: auth.vendorProfileId } } }],
              },
              select: {
                vendorId: true,
                isPublished: true,
                reviewStatus: true,
                inventories: { where: { vendorId: auth.vendorProfileId }, select: { quantity: true, reservedQuantity: true } },
                sellerOffers: {
                  where: { vendorId: auth.vendorProfileId },
                  select: { offerVariants: { select: { inventories: { select: { quantity: true, reservedQuantity: true } } } } },
                },
              },
            })
          ).map((p) => {
            const own = p.vendorId === auth.vendorProfileId;
            const invs = own
              ? p.inventories
              : (p.sellerOffers[0]?.offerVariants || []).flatMap((ov) => ov.inventories);
            return {
              isPublished: p.isPublished,
              reviewStatus: own ? p.reviewStatus : 'APPROVED',
              totalStock: invs.reduce((sum, inv) => sum + Math.max(0, inv.quantity - inv.reservedQuantity), 0),
            };
          });
    const summary = {
      listings: summarySource.length,
      live: summarySource.filter((p) => p.isPublished).length,
      drafts: summarySource.filter((p) => !p.isPublished && p.reviewStatus !== 'PENDING').length,
      inReview: summarySource.filter((p) => !p.isPublished && p.reviewStatus === 'PENDING').length,
      unitsInStock: summarySource.reduce((sum, p) => sum + p.totalStock, 0),
      waitingToShip: formatted.reduce((sum, p) => sum + p.waitingToShip, 0),
    };

    return apiSuccess(formatted, { summary });
  } catch (err: any) {
    if (err.name === 'AuthError') {
      return handleAuthError(err);
    }
    return handleApiError(err);
  }
}

/**
 * POST /api/vendor/products
 * Creates a new product for the authenticated vendor inside a Prisma transaction.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireVendor();
    const body = await request.json();

    // 1. Validation
    const title = body.title?.trim();
    if (!title) {
      return apiError('Product title is required.', 400);
    }

    const brand = body.brand?.trim() || auth.dbUser.vendorProfile?.storeName || 'Vyntra Artisan';
    const categoryId = body.categoryId?.trim();
    if (!categoryId) {
      return apiError('Please select a valid category.', 400);
    }

    // The category must be a final, in-use category so the product shows on its listing page.
    const categoryCheck = await checkListingCategory(categoryId);
    if (categoryCheck.error) {
      return apiError(categoryCheck.error, 400, null, 'INVALID_CATEGORY');
    }
    const sizeChart = sizeChartKindFor(categoryCheck.path ?? []) === body.sizeChart?.kind ? sanitizeSizeChart(body.sizeChart) : null;

    const price = Number(body.price);
    if (isNaN(price) || price <= 0) {
      return apiError('Base price must be a positive number.', 400);
    }

    const originalPrice = body.originalPrice ? Number(body.originalPrice) : price;
    // "Publish" sends a seller's new listing for admin review; it goes live once approved.
    // The checks below (pickup address, photo, stock, details) still apply when it is sent.
    const wantsPublish = Boolean(body.isPublished);
    const isPublished = wantsPublish;
    const isAdminUser = auth.role === 'ADMIN' || auth.role === 'SUPER_ADMIN';
    const reviewState = isAdminUser && wantsPublish
      ? { isPublished: true, reviewStatus: 'APPROVED' as const, reviewedAt: new Date(), reviewedById: auth.userId }
      : sellerPublishChange(null, wantsPublish);

    // Legal, tax and package details: required when the listing is sent for review.
    const compliance = parseCompliance(body, wantsPublish);
    if (compliance.error) return apiError(compliance.error, 400, null, 'LISTING_DETAILS_REQUIRED');
    const isCustomized = Boolean(body.isCustomized);
    const description = body.description?.trim() || null;
    const subtitle = body.subtitle?.trim() || null;

    // Category-specific attributes (capacity, type, energy rating, ...) that power filters.
    const attributeCheck = await validateListingAttributes(
      categoryId,
      body.attributes,
      Array.isArray(body.variants) ? body.variants.map((v: any) => v?.attributes) : [],
      wantsPublish
    );
    if (attributeCheck.errors.length > 0) {
      return apiError(attributeCheck.errors[0], 400, { errors: attributeCheck.errors }, 'INVALID_ATTRIBUTES');
    }

    if (isPublished && !(await findDefaultPickupAddress(auth.vendorProfileId))) {
      return apiError(PICKUP_ADDRESS_REQUIRED, 400, null, 'PICKUP_ADDRESS_REQUIRED');
    }

    let finalDescription = description;
    if (body.aplus || body.specs || body.highlights || sizeChart) {
      finalDescription = JSON.stringify({
        plainDescription: description || '',
        specs: Array.isArray(body.specs) ? body.specs : [],
        highlights: Array.isArray(body.highlights) ? body.highlights : [],
        aplus: body.aplus || null,
        sizeChart,
      });
    }

    // Base SKU
    const rawSku = (body.sku?.trim() || `${slugify(brand).toUpperCase()}-${Date.now().toString().slice(-6)}`).toUpperCase();

    // Images
    const rawImages: string[] = Array.isArray(body.images)
      ? body.images.filter((img: any) => typeof img === 'string' && img.trim().length > 0)
      : [];
    if (rawImages.length === 0 && body.image) {
      rawImages.push(body.image.trim());
    }
    // Shoppers must see the seller's own photo, so a listing can't go live without one.
    if (rawImages.length === 0 && isPublished) {
      return apiError('Add at least one photo of the product before publishing.', 400, null, 'PHOTO_REQUIRED');
    }

    // Variants & stock
    // A missing stock count means none in stock (never an invented number).
    const stockQuantity = parseStockInput(body.stock) ?? 0;
    const variantsInput = Array.isArray(body.variants) && body.variants.length > 0 ? body.variants : null;
    // A live listing needs a real count for every option (0 is allowed and shows as out of stock).
    if (isPublished) {
      const blank = variantsInput
        ? variantsInput.findIndex((v: any) => parseStockInput(v?.stock) === null)
        : parseStockInput(body.stock) === null
        ? 0
        : -1;
      if (blank !== -1) {
        return apiError(
          variantsInput
            ? `Enter stock for option ${blank + 1} before publishing. Use 0 if it's sold out.`
            : 'Enter the stock before publishing. Use 0 if you have none.',
          400,
          null,
          'STOCK_REQUIRED'
        );
      }
    }

    // Generate unique slug
    const cleanBaseSlug = slugify(title);
    const uniqueSlug = `${cleanBaseSlug}-${Math.random().toString(36).substring(2, 7)}`;

    // 2. Transactional creation
    const created = await prisma.$transaction(async (tx) => {
      // Create Product
      const product = await tx.product.create({
        data: {
          title,
          subtitle,
          slug: uniqueSlug,
          description: finalDescription,
          brand,
          basePrice: price,
          discountPrice: originalPrice > price ? originalPrice : null,
          hasVariants: Boolean(variantsInput && variantsInput.length > 1),
          ...reviewState,
          ...compliance.data,
          isCustomized,
          categoryId,
          vendorId: auth.vendorProfileId,
          attributes: Object.keys(attributeCheck.attributes).length > 0 ? attributeCheck.attributes : Prisma.DbNull,
        },
      });

      // Create Images
      await tx.productImage.createMany({
        data: rawImages.map((url, idx) => ({
          productId: product.id,
          url,
          altText: `${title} - Image ${idx + 1}`,
          isPrimary: idx === 0,
          sortOrder: idx,
        })),
      });

      // Resolve Vendor's real registered warehouse location
      const defaultWarehouse = await tx.vendorWarehouse.findFirst({
        where: { vendorId: auth.vendorProfileId, isDefault: true },
      });
      const resolvedWarehouseLocation = defaultWarehouse ? warehouseLabel(defaultWarehouse) : null;

      // Create Variants & Inventories
      if (variantsInput && variantsInput.length > 0) {
        for (let i = 0; i < variantsInput.length; i++) {
          const v = variantsInput[i];
          const rawVariantSku = (v.sku?.trim() || `${rawSku}-V${i + 1}`).toUpperCase();
          const variantSku = await ensureUniqueVariantSku(tx, rawVariantSku);
          const vPrice = Number(v.price) || price;
          const vStock = parseStockInput(v.stock) ?? stockQuantity;

          const variant = await tx.productVariant.create({
            data: {
              productId: product.id,
              sku: variantSku,
              size: v.size?.trim() || null,
              color: v.color?.trim() || null,
              price: vPrice,
              originalPrice: optionMrp(v, originalPrice) > vPrice ? optionMrp(v, originalPrice) : null,
              imageUrl: v.imageUrl || rawImages[0],
              attributes:
                Object.keys(attributeCheck.variantAttributes[i] || {}).length > 0
                  ? attributeCheck.variantAttributes[i]
                  : Prisma.DbNull,
            },
          });

          await tx.productInventory.create({
            data: {
              productId: product.id,
              variantId: variant.id,
              vendorId: auth.vendorProfileId,
              sku: variantSku,
              quantity: vStock,
              reservedQuantity: 0,
              lowStockThreshold: 5,
              warehouseLocation: resolvedWarehouseLocation,
            },
          });
        }
      } else {
        // Default standard variant
        const uniqueDefaultSku = await ensureUniqueVariantSku(tx, rawSku);
        const defaultVariant = await tx.productVariant.create({
          data: {
            productId: product.id,
            sku: uniqueDefaultSku,
            // A single-option listing has no size or colour unless the seller gave one.
            size: body.size?.trim() || null,
            color: body.color?.trim() || null,
            price: price,
            originalPrice: originalPrice > price ? originalPrice : null,
            imageUrl: rawImages[0],
          },
        });

        await tx.productInventory.create({
          data: {
            productId: product.id,
            variantId: defaultVariant.id,
            vendorId: auth.vendorProfileId,
            sku: uniqueDefaultSku,
            quantity: stockQuantity,
            reservedQuantity: 0,
            lowStockThreshold: 5,
            warehouseLocation: resolvedWarehouseLocation,
          },
        });
      }

      return product;
    });

    invalidateProduct(created.slug, created.id);

    return apiSuccess({
      message: sellerPublishMessage(wantsPublish, created),
      productId: created.id,
      slug: created.slug,
      isPublished: created.isPublished,
      reviewStatus: created.reviewStatus,
    }, undefined, 201);
  } catch (err: any) {
    if (err.name === 'AuthError') {
      return handleAuthError(err);
    }
    return handleApiError(err);
  }
}
