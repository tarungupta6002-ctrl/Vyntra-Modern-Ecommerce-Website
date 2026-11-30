import { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { apiSuccess, apiError } from '@/lib/api-response';
import { Prisma } from '@prisma/client';
import { buildProductSearchWhere } from '@/lib/search';
import { readStoredAttributes } from '@/lib/catalog/attributes';
import { priceRange } from '@/lib/catalog/option-price';

export const dynamic = 'force-dynamic';

interface FormattedProductItem {
  /** Options cost different amounts: price is the lowest, shown as "From". */
  priceFrom?: boolean;
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  brand: string;
  category: string;
  subCategory: string;
  price: number;
  originalPrice: number;
  discount: string;
  rating: number;
  reviewCount: number;
  badge?: string;
  badgeVariant?: 'primary' | 'secondary' | 'accent' | 'neutral';
  isExpress: boolean;
  image: string;
  sizes: string[];
  colors: string[];
  stockCount: number;
  inStock: boolean;
  /** Category slugs from the root down to the product's category. */
  categoryPath?: string[];
  /** When the listing went up (ISO date), for "Newest first". */
  createdAt?: string | null;
  /** Structured category attributes (see src/lib/catalog/attributes.ts). */
  attributes?: Record<string, string | number>;
  /** Per-variant attribute values (e.g. each capacity an AC is sold in). */
  variantAttributes?: Array<Record<string, string | number>>;
  specs?: Record<string, string>;
  vendor: {
    name: string;
    slug: string;
    rating: number;
    isVerified: boolean;
  };
}

/**
 * Format a Prisma Product model into the standardized customer-facing product payload.
 * Strictly strips any private vendor details (GST, PAN, bank tokens, commission).
 */
function formatProduct(product: any): FormattedProductItem {
  const p1 = Number(product.basePrice || 0);
  const p2 = product.discountPrice ? Number(product.discountPrice) : null;

  let sellingPrice = p1;
  let originalPrice = p1;

  if (p2 !== null && p2 > 0) {
    sellingPrice = Math.min(p1, p2);
    originalPrice = Math.max(p1, p2);
  }

  // Options at different prices (e.g. 128 GB and 256 GB): the card shows "From" the lowest one.
  const range = priceRange((product.variants || []).map((v: any) => v.price));
  const priceFrom = Boolean(range && range.min < range.max);
  if (priceFrom && range) {
    sellingPrice = range.min;
    originalPrice = range.min;
  }

  const discountStr =
    originalPrice > sellingPrice
      ? `${Math.round(((originalPrice - sellingPrice) / originalPrice) * 100)}% off`
      : '';

  const primaryImage =
    product.images?.find((img: any) => img.isPrimary) || product.images?.[0];
  const imageUrl = primaryImage?.url || '';

  const totalStock = (product.inventories || []).reduce(
    (acc: number, inv: any) =>
      acc + Math.max(0, (inv.quantity || 0) - (inv.reservedQuantity || 0)),
    0
  );

  const sizes = Array.from(
    new Set((product.variants || []).map((v: any) => v.size).filter(Boolean))
  ) as string[];

  const colors = Array.from(
    new Set((product.variants || []).map((v: any) => v.color).filter(Boolean))
  ) as string[];

  const specs: Record<string, string> = {};
  if (product.description && typeof product.description === 'string' && product.description.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(product.description);
      if (Array.isArray(parsed.specs)) {
        parsed.specs.forEach((s: any) => {
          if (s.label && s.value) {
            specs[s.label.toLowerCase().trim()] = s.value;
          }
        });
      }
    } catch {}
  }

  const createdDate = product.createdAt ? new Date(product.createdAt).getTime() : 0;
  const isWithin30Days = createdDate > 0 && Date.now() - createdDate < 30 * 24 * 60 * 60 * 1000;

  let computedBadge: string | undefined = undefined;
  if (product.reviewCount >= 100 && product.rating >= 4.5) {
    computedBadge = 'Bestseller';
  } else if (isWithin30Days) {
    computedBadge = 'New Launch';
  }

  return {
    id: product.id,
    slug: product.slug,
    title: product.title,
    subtitle: product.subtitle || '',
    brand: product.brand,
    category: product.category?.slug || '',
    subCategory: product.category?.name || '',
    price: sellingPrice,
    originalPrice: originalPrice,
    discount: discountStr,
    priceFrom,
    rating: product.rating,
    reviewCount: product.reviewCount,
    badge: computedBadge,
    badgeVariant: computedBadge === 'Bestseller' ? 'primary' : 'secondary',
    // No real express-delivery data exists yet, so nothing is advertised as Express.
    isExpress: false,
    image: imageUrl,
    sizes,
    colors,
    stockCount: totalStock,
    inStock: totalStock > 0,
    specs: Object.keys(specs).length > 0 ? specs : undefined,
    categoryPath: categoryPathOf(product.category),
    createdAt: product.createdAt ? new Date(product.createdAt).toISOString() : null,
    attributes: readStoredAttributes(product.attributes),
    variantAttributes: (product.variants || [])
      .map((v: any) => readStoredAttributes(v.attributes))
      .filter((a: Record<string, unknown>) => Object.keys(a).length > 0),
    vendor: {
      name: product.vendor?.storeName || '',
      slug: product.vendor?.storeSlug || '',
      rating: Number(product.vendor?.rating || 0),
      isVerified: Boolean(product.vendor?.isVerified),
    },
  };
}

function categoryPathOf(category: any): string[] {
  const path: string[] = [];
  let node = category;
  while (node && path.length < 6) {
    if (node.slug) path.unshift(node.slug);
    node = node.parent;
  }
  return path;
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);

    const search = searchParams.get('search')?.trim() || '';
    const category = searchParams.get('category')?.trim() || '';
    const brand = searchParams.get('brand')?.trim() || '';
    const minPrice = searchParams.get('minPrice');
    const maxPrice = searchParams.get('maxPrice');
    const rating = searchParams.get('rating');
    const sort = searchParams.get('sort') || 'curated';
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '20', 10), 1), 100);
    const page = Math.max(parseInt(searchParams.get('page') || '1', 10), 1);
    const featured = searchParams.get('featured') === 'true';

    // Build Prisma Where Input:
    // Only published products from APPROVED vendors
    const andConditions: Prisma.ProductWhereInput[] = [
      { isPublished: true },
      { vendor: { status: 'APPROVED' } },
    ];

    // Category navigation: matches leaf category OR any level ancestor up to 6 levels deep
    if (category && category !== 'all') {
      const catLower = category.toLowerCase();
      if (catLower === 'fashion') {
        andConditions.push({
          OR: [
            { category: { slug: { equals: 'fashion', mode: 'insensitive' } } },
            { category: { parent: { slug: { equals: 'fashion', mode: 'insensitive' } } } },
            { category: { parent: { parent: { slug: { equals: 'fashion', mode: 'insensitive' } } } } },
            { category: { parent: { parent: { parent: { slug: { equals: 'fashion', mode: 'insensitive' } } } } } },
            { category: { parent: { parent: { parent: { parent: { slug: { equals: 'fashion', mode: 'insensitive' } } } } } } },
            { category: { parent: { parent: { parent: { parent: { parent: { slug: { equals: 'fashion', mode: 'insensitive' } } } } } } } },
          ],
          NOT: [
            { category: { slug: { in: ['electronics', 'appliances', 'books', 'laptops', 'mobiles', 'smartphones'] } } },
            { category: { parent: { slug: { in: ['electronics', 'appliances', 'books'] } } } },
            { category: { parent: { parent: { slug: { in: ['electronics', 'appliances', 'books'] } } } } },
          ],
        });
      } else {
        andConditions.push({
          OR: [
            { category: { slug: { equals: catLower, mode: 'insensitive' } } },
            { category: { parent: { slug: { equals: catLower, mode: 'insensitive' } } } },
            { category: { parent: { parent: { slug: { equals: catLower, mode: 'insensitive' } } } } },
            { category: { parent: { parent: { parent: { slug: { equals: catLower, mode: 'insensitive' } } } } } },
            { category: { parent: { parent: { parent: { parent: { slug: { equals: catLower, mode: 'insensitive' } } } } } } },
            { category: { parent: { parent: { parent: { parent: { parent: { slug: { equals: catLower, mode: 'insensitive' } } } } } } } },
          ],
        });
      }
    }

    // Brand filter (e.g. from brand store link "Visit the Brand Atelier Store")
    if (brand) {
      andConditions.push({
        brand: { contains: brand, mode: 'insensitive' },
      });
    }

    // Keyword search: every word must match title, brand, subtitle, category or description
    if (search) {
      const searchWhere = buildProductSearchWhere(search);
      if (searchWhere) andConditions.push(searchWhere);
    }

    const where: Prisma.ProductWhereInput = {
      AND: andConditions,
    };

    if (minPrice || maxPrice) {
      where.basePrice = {
        ...(minPrice ? { gte: parseFloat(minPrice) } : {}),
        ...(maxPrice ? { lte: parseFloat(maxPrice) } : {}),
      };
    }

    if (rating) {
      where.rating = { gte: parseFloat(rating) };
    }

    // Sorting logic
    let orderBy: Prisma.ProductOrderByWithRelationInput | Prisma.ProductOrderByWithRelationInput[] = {
      createdAt: 'desc',
    };

    if (sort === 'price-low' || sort === 'price_asc') {
      orderBy = { basePrice: 'asc' };
    } else if (sort === 'price-high' || sort === 'price_desc') {
      orderBy = { basePrice: 'desc' };
    } else if (sort === 'rating') {
      orderBy = { rating: 'desc' };
    } else if (sort === 'curated') {
      orderBy = [{ rating: 'desc' }, { createdAt: 'desc' }];
    }

    // Query database
    let totalCount = 0;
    let products: any[] = [];
    let isFallback = false;

    try {
      totalCount = await prisma.product.count({ where });

      if (totalCount > 0) {
        products = await prisma.product.findMany({
          where,
          include: {
            category: {
              select: {
                id: true,
                name: true,
                slug: true,
                // Ancestors (five levels covers the deepest branch), so listings can tell which department/type a product belongs to.
                parent: { select: { slug: true, parent: { select: { slug: true, parent: { select: { slug: true, parent: { select: { slug: true, parent: { select: { slug: true } } } } } } } } } },
              },
            },
            vendor: {
              select: {
                id: true,
                storeName: true,
                storeSlug: true,
                rating: true,
                isVerified: true,
              },
            },
            images: {
              orderBy: { sortOrder: 'asc' },
              select: { id: true, url: true, altText: true, isPrimary: true },
            },
            variants: {
              select: {
                id: true,
                sku: true,
                size: true,
                color: true,
                price: true,
                originalPrice: true,
                discountPercentage: true,
                imageUrl: true,
                attributes: true,
              },
            },
            inventories: {
              select: {
                id: true,
                variantId: true,
                sku: true,
                quantity: true,
                reservedQuantity: true,
                lowStockThreshold: true,
              },
            },
          },
          orderBy,
          skip: (page - 1) * limit,
          take: limit,
        });
      }
    } catch (dbErr) {
      console.warn('[Products API Database Warning]:', dbErr);
      // Handled by graceful fallback below
    }

    // Only genuine database products from approved vendors are returned (no demo products)
    const formatted = products.map(formatProduct);

    return apiSuccess(formatted, {
      total: totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit) || 1,
      isFallback: false,
      source: 'prisma_postgresql',
    });
  } catch (err: any) {
    console.error('[GET /api/products Error]:', err);
    return apiError(
      err.message || 'Failed to retrieve products catalog.',
      500,
      null,
      'CATALOG_FETCH_ERROR'
    );
  }
}
