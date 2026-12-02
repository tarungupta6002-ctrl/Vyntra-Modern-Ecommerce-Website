import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { Prisma, ReviewStatus } from '@prisma/client';
import { DetailedProduct, ProductColor, ProductSize, ProductSummary } from '@/data/products';
import { APlusData } from '@/types/aplus';
import { SellerOfferItem, BuyBoxResult } from '@/types/multiseller';
import { categoryHref } from '@/lib/category-routes';
import { footwearFitFor, sanitizeSizeChart, sizeChartKindFor, type SizeChart } from '@/lib/catalog/size-chart';

function getColorHex(colorName: string): string {
  const lower = (colorName || '').toLowerCase();
  if (lower.includes('blue') || lower.includes('navy') || lower.includes('indigo') || lower.includes('sapphire')) return '#00288e';
  if (lower.includes('red') || lower.includes('crimson') || lower.includes('maroon') || lower.includes('ruby')) return '#800020';
  if (lower.includes('green') || lower.includes('emerald') || lower.includes('forest') || lower.includes('olive')) return '#005a36';
  if (lower.includes('gold') || lower.includes('yellow') || lower.includes('mustard') || lower.includes('haldi')) return '#FFD814';
  if (lower.includes('black') || lower.includes('onyx') || lower.includes('charcoal')) return '#111111';
  if (lower.includes('white') || lower.includes('ivory') || lower.includes('cream')) return '#FFFFF0';
  if (lower.includes('pink') || lower.includes('rose') || lower.includes('blush') || lower.includes('rani')) return '#E07A5F';
  if (lower.includes('purple') || lower.includes('violet') || lower.includes('plum')) return '#4A154B';
  if (lower.includes('orange') || lower.includes('saffron') || lower.includes('rust') || lower.includes('terracotta')) return '#DD6B20';
  if (lower.includes('grey') || lower.includes('gray') || lower.includes('silver')) return '#718096';
  return '#2D3748';
}

export interface FormattedCatalogProduct {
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
  vendor: {
    name: string;
    slug: string;
    rating: number;
    isVerified: boolean;
  };
}

export interface CatalogQueryOptions {
  search?: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  rating?: number;
  sort?: string;
  limit?: number;
  page?: number;
}

/**
 * Strips sensitive vendor metadata and formats a Prisma product for public listing.
 */
export function formatCatalogProduct(product: any): FormattedCatalogProduct {
  const sellingPrice = Number(product.discountPrice ?? product.basePrice);
  const originalPrice = Number(product.basePrice);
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
    rating: product.rating,
    reviewCount: product.reviewCount,
    // A real bestseller needs many reviews, not just a high average from a few.
    badge: (product.reviewCount ?? 0) >= 100 && (product.rating ?? 0) >= 4.5 ? 'Bestseller' : undefined,
    badgeVariant: 'secondary',
    isExpress: false, // no real express-delivery data yet
    image: imageUrl,
    sizes,
    colors,
    stockCount: totalStock,
    inStock: totalStock > 0,
    vendor: {
      name: product.vendor?.storeName || 'Seller',
      slug: product.vendor?.storeSlug || '',
      rating: Number(product.vendor?.rating || 0),
      isVerified: Boolean(product.vendor?.isVerified),
    },
  };
}

/**
 * Formats a Prisma product into the DetailedProduct structure for PDP.
 */
/** The product's category and its ancestors, root first. */
function categoryChain(category: any): Array<{ name: string; slug: string }> {
  const chain: Array<{ name: string; slug: string }> = [];
  let node = category;
  while (node && chain.length < 6) {
    if (node.slug) chain.unshift({ name: node.name, slug: node.slug });
    node = node.parent;
  }
  return chain;
}

/** Breadcrumb items from the root category down to the product's category. */
function categoryTrail(category: any): Array<{ label: string; href: string }> {
  const chain = categoryChain(category);
  const slugs = chain.map((c) => c.slug);
  return chain.map((c, i) => ({ label: c.name, href: categoryHref(slugs, i) }));
}

/** Units on hand minus units held for unpaid orders. */
function availableStock(inventories: any[] | undefined): number {
  return (inventories || []).reduce(
    (acc: number, inv: any) => acc + Math.max(0, (inv.quantity || 0) - (inv.reservedQuantity || 0)),
    0
  );
}

/** Extras the detail query can attach: the full star breakdown and other products from the same category. */
export interface DetailedProductExtras {
  /** Approved review count per star (1–5), across all reviews, not only the ones loaded. */
  ratingCounts?: Partial<Record<number, number>>;
  related?: ProductSummary[];
}

/**
 * Formats a Prisma product for the product page. Everything shown comes from the listing, its
 * variants, offers and reviews: nothing is invented when the seller left a field empty.
 */
export function formatDetailedProduct(product: any, extras: DetailedProductExtras = {}): DetailedProduct {
  const categorySlugs = categoryChain(product.category).map((c) => c.slug);
  const chartKind = sizeChartKindFor(categorySlugs);
  const p1 = Number(product.basePrice || 0);
  const p2 = product.discountPrice ? Number(product.discountPrice) : null;

  // The customer pays the lower of the two prices; the higher one is the M.R.P.
  let sellingPrice = p1;
  let originalPrice = p1;
  if (p2 !== null && p2 > 0) {
    sellingPrice = Math.min(p1, p2);
    originalPrice = Math.max(p1, p2);
  }
  const discountStr =
    originalPrice > sellingPrice
      ? `${Math.round(((originalPrice - sellingPrice) / originalPrice) * 100)}% off`
      : '';

  const totalStock = availableStock(product.inventories);

  const images = (product.images || [])
    .filter((img: any) => img?.url)
    .map((img: any, idx: number) => ({
      id: img.id || idx,
      title: img.altText || product.title,
      alt: img.altText || `${product.title}, photo ${idx + 1}`,
      src: img.url,
    }));

  // "Classic" / "Standard" were filled in automatically for single-option listings; they are not real choices.
  const realValue = (value: unknown, placeholders: string[]) => {
    const text = typeof value === 'string' ? value.trim() : '';
    return text && !placeholders.includes(text.toLowerCase()) ? text : null;
  };
  const variants = (product.variants || []).map((v: any) => ({
    id: v.id,
    sku: v.sku,
    size: (product.variants || []).length === 1 ? realValue(v.size, ['standard', 'default']) : v.size || null,
    color: realValue(v.color, ['classic', 'default', 'standard']),
    price: Number(v.price),
    originalPrice: v.originalPrice ? Number(v.originalPrice) : null,
    stock: availableStock(v.inventories),
    imageUrl: v.imageUrl || null,
  }));

  // Sizes and colours exactly as the seller's variants define them.
  const sizeMap = new Map<string, ProductSize>();
  for (const v of variants) {
    if (!v.size) continue;
    const existing = sizeMap.get(v.size);
    if (!existing) sizeMap.set(v.size, { size: v.size, disabled: v.stock <= 0 });
    else if (v.stock > 0) existing.disabled = false;
  }
  const colorMap = new Map<string, ProductColor>();
  for (const v of variants) {
    if (v.color && !colorMap.has(v.color)) {
      colorMap.set(v.color, { name: v.color, hex: getColorHex(v.color), imageUrl: v.imageUrl || undefined });
    }
  }

  // The description field holds either plain text or the seller form's JSON.
  let aplusData: APlusData | undefined;
  let customSpecs: Array<{ label: string; value: string }> | undefined;
  let highlights: string[] = [];
  let sellerSizeChart: SizeChart | null = null;
  let plainDescription = '';
  const rawDesc = (product.description || '').trim();
  if (rawDesc.startsWith('{')) {
    try {
      const parsed = JSON.parse(rawDesc);
      if (typeof parsed?.plainDescription === 'string') plainDescription = parsed.plainDescription.trim();
      if (Array.isArray(parsed?.specs)) {
        customSpecs = parsed.specs.filter(
          (s: any) => typeof s?.label === 'string' && typeof s?.value === 'string' && s.label.trim() && s.value.trim()
        );
      }
      if (Array.isArray(parsed?.highlights)) {
        highlights = parsed.highlights.filter((h: any) => typeof h === 'string' && h.trim().length > 0);
      }
      if (parsed?.aplus && Array.isArray(parsed.aplus.modules)) aplusData = parsed.aplus;
      if (parsed?.sizeChart) sellerSizeChart = sanitizeSizeChart(parsed.sizeChart);
    } catch {
      plainDescription = rawDesc;
    }
  } else {
    plainDescription = rawDesc;
  }

  const rawSubtitle = (product.subtitle || '').trim();
  const subtitle = rawSubtitle && !rawSubtitle.startsWith('{') ? rawSubtitle : '';

  const reviewsList = (product.reviews || []).map((r: any) => {
    const name = (r.user?.name || '').trim() || 'Customer';
    return {
      id: r.id,
      author: name,
      initials: name
        .split(/\s+/)
        .map((s: string) => s[0])
        .join('')
        .slice(0, 2)
        .toUpperCase(),
      // Reviews are only accepted for delivered orders, so a linked order item means a real purchase.
      verified: Boolean(r.isVerified || r.orderItemId),
      location: '',
      rating: r.rating,
      date: new Date(r.createdAt).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }),
      title: r.title || '',
      text: r.comment || '',
      helpfulCount: 0,
    };
  });

  // Seller offers: the listing's own seller first, then other sellers of the same product.
  const offers: SellerOfferItem[] = (product.sellerOffers || []).map((so: any) => {
    const offerVariants = (so.offerVariants || []).map((ov: any) => ({
      id: ov.id,
      productVariantId: ov.productVariantId,
      sellerSku: ov.sellerSku,
      sellingPrice: Number(ov.sellingPrice),
      mrpPrice: Number(ov.mrpPrice),
      stock: availableStock(ov.inventories),
    }));
    const offerStock = offerVariants.reduce((sum: number, ov: any) => sum + ov.stock, 0);
    const minPrice = offerVariants.length > 0 ? Math.min(...offerVariants.map((ov: any) => ov.sellingPrice)) : sellingPrice;
    const maxMrp = offerVariants.length > 0 ? Math.max(...offerVariants.map((ov: any) => ov.mrpPrice)) : originalPrice;
    return {
      id: so.id,
      productId: so.productId,
      vendorId: so.vendorId,
      vendor: {
        id: so.vendor?.id || so.vendorId,
        storeName: so.vendor?.storeName || 'Seller',
        storeSlug: so.vendor?.storeSlug || '',
        rating: Number(so.vendor?.rating || 0),
        isVerified: Boolean(so.vendor?.isVerified),
        city: so.vendor?.city || undefined,
        state: so.vendor?.state || undefined,
      },
      condition: (so.condition as any) || 'NEW',
      sellingPrice: minPrice,
      originalPrice: maxMrp > minPrice ? maxMrp : minPrice,
      discountPercent: maxMrp > minPrice ? Math.round(((maxMrp - minPrice) / maxMrp) * 100) : 0,
      stock: offerStock,
      handlingDays: so.handlingDays || 0,
      estimatedDeliveryDays: 0, // no courier estimate yet
      fulfillmentType: (so.fulfillmentType as any) || 'SELLER_FULFILLED',
      shipsFrom: so.warehouse?.city ? `${so.warehouse.city}, ${so.warehouse.state}` : '',
      isBuyBoxWinner: false,
      offerVariants,
    };
  });

  const primaryWarehouse = product.vendor?.warehouses?.[0];
  const vendorId = product.vendor?.id || 'primary';
  const existingPrimary = offers.find((o) => o.vendorId === product.vendor?.id);
  if (existingPrimary) {
    existingPrimary.isOriginalCreator = true;
  } else {
    offers.unshift({
      id: `offer-${product.id}-${vendorId}`,
      productId: product.id,
      vendorId,
      vendor: {
        id: vendorId,
        storeName: product.vendor?.storeName || 'Seller',
        storeSlug: product.vendor?.storeSlug || '',
        rating: Number(product.vendor?.rating || 0),
        isVerified: Boolean(product.vendor?.isVerified),
        city: primaryWarehouse?.city || undefined,
        state: primaryWarehouse?.state || undefined,
      },
      condition: 'NEW',
      sellingPrice,
      originalPrice,
      discountPercent: originalPrice > sellingPrice ? Math.round(((originalPrice - sellingPrice) / originalPrice) * 100) : 0,
      stock: totalStock,
      handlingDays: product.dispatchDays ?? 0, // the seller's own ship-within promise; 0 = none stated
      estimatedDeliveryDays: 0,
      fulfillmentType: 'SELLER_FULFILLED',
      shipsFrom: primaryWarehouse ? `${primaryWarehouse.city}, ${primaryWarehouse.state}` : '',
      isBuyBoxWinner: false,
      isOriginalCreator: true,
    });
  }
  const winner = offers.find((o) => o.isOriginalCreator) || offers[0];
  winner.isBuyBoxWinner = true;
  const buyBox: BuyBoxResult = {
    winner,
    otherOffers: offers.filter((o) => o.id !== winner.id),
    totalOffersCount: offers.length,
    lowestPrice: Math.min(...offers.map((o) => o.sellingPrice)),
    highestPrice: Math.max(...offers.map((o) => o.sellingPrice)),
  };

  // Star breakdown over every approved review (falls back to the loaded ones).
  const counts = extras.ratingCounts;
  const countFor = (stars: number) =>
    counts ? counts[stars] || 0 : reviewsList.filter((r: any) => r.rating === stars).length;
  const breakdownTotal = [1, 2, 3, 4, 5].reduce((sum, s) => sum + countFor(s), 0);

  const reviewCount = Number(product.reviewCount ?? reviewsList.length);
  const rating = Number(product.rating ?? 0);

  return {
    id: product.id,
    slug: product.slug,
    sku: variants[0]?.sku || '',
    title: product.title,
    subtitle,
    description: plainDescription,
    brand: product.brand,
    vendorName: product.vendor?.storeName || 'Seller',
    originalVendorId: product.vendor?.id,
    originalVendorName: product.vendor?.storeName || 'Seller',
    category: product.category?.slug || '',
    subCategory: product.category?.name || '',
    categoryPath: categorySlugs,
    breadcrumb: [{ label: 'Home', href: '/' }, ...categoryTrail(product.category)],
    sizeChartKind: chartKind,
    // A stored chart only counts when it matches the product's current category.
    sizeChart: sellerSizeChart && sellerSizeChart.kind === chartKind ? sellerSizeChart : null,
    footwearFit: chartKind === 'footwear' ? footwearFitFor(categorySlugs) : undefined,
    price: sellingPrice,
    originalPrice,
    discount: discountStr,
    rating,
    reviewCount,
    // Same rule as listings: a real bestseller needs many reviews, not just a high average from a few.
    badge: reviewCount >= 100 && rating >= 4.5 ? 'Bestseller' : undefined,
    badgeVariant: 'secondary',
    isExpress: false, // no real express-delivery data yet
    isCustomized: Boolean(product.isCustomized),
    stockCount: totalStock,
    rawVariants: variants,
    highlights,
    customSpecs,
    legalInfo: [
      ['Generic name', product.genericName],
      ['Net quantity', product.netQuantity],
      ['Country of origin', product.countryOfOrigin],
      ['Manufacturer', product.manufacturerDetails],
      ['Packer', product.packerDetails],
      ['Importer', product.importerDetails],
    ]
      .filter(([, v]) => typeof v === 'string' && v.trim())
      .map(([label, value]) => ({ label: label as string, value: (value as string).trim() })),
    images,
    colors: Array.from(colorMap.values()),
    sizeLabel: chartKind ? 'Size' : 'Option',
    sizes: Array.from(sizeMap.values()),
    tabs: {},
    aplusContent: aplusData,
    reviews: {
      average: rating,
      total: reviewCount,
      breakdown: [5, 4, 3, 2, 1].map((stars) => ({
        stars,
        pct: breakdownTotal > 0 ? Math.round((countFor(stars) / breakdownTotal) * 100) : 0,
      })),
      customerPhotos: [],
      list: reviewsList,
    },
    buyBox,
    sellerOffers: offers,
    relatedProducts: extras.related || [],
    recentlyViewed: [],
  };
}

/**
 * Loads one listing for the product page. NO try/catch inside so DB errors throw and fallbacks are
 * never cached by the callers that cache it.
 */
async function fetchDetailedProduct(where: Prisma.ProductWhereInput): Promise<DetailedProduct | null> {
      const productFromDb = await prisma.product.findFirst({
        where,
        include: {
          category: {
            select: {
              id: true,
              name: true,
              slug: true,
              // Ancestors for the breadcrumb (Home › Fashion › Women › Clothing › Western wear › …); five levels covers the deepest branch
              parent: { select: { name: true, slug: true, parent: { select: { name: true, slug: true, parent: { select: { name: true, slug: true, parent: { select: { name: true, slug: true, parent: { select: { name: true, slug: true } } } } } } } } } },
            },
          },
          vendor: {
            select: {
              id: true,
              storeName: true,
              storeSlug: true,
              rating: true,
              isVerified: true,
              // Default warehouse: the real "ships from" location.
              warehouses: { where: { isDefault: true }, take: 1, select: { city: true, state: true } },
            },
          },
          images: {
            orderBy: { sortOrder: 'asc' },
          },
          variants: {
            include: {
              inventories: true,
            },
          },
          inventories: true,
          sellerOffers: {
            where: { status: 'ACTIVE' },
            include: {
              vendor: {
                select: {
                  id: true,
                  storeName: true,
                  storeSlug: true,
                  rating: true,
                  isVerified: true,
                },
              },
              offerVariants: {
                include: {
                  inventories: true,
                },
              },
            },
          },
          reviews: {
            where: { status: ReviewStatus.APPROVED },
            take: 10,
            orderBy: { createdAt: 'desc' },
            include: {
              user: {
                select: { name: true, avatar: true },
              },
            },
          },
        },
      });

      if (!productFromDb) return null;

      // Full star breakdown, and a few more products from the same category.
      const [ratingGroups, relatedRows] = await Promise.all([
        prisma.review.groupBy({
          by: ['rating'],
          where: { productId: productFromDb.id, status: ReviewStatus.APPROVED },
          _count: { _all: true },
        }),
        productFromDb.categoryId
          ? prisma.product.findMany({
              where: {
                categoryId: productFromDb.categoryId,
                id: { not: productFromDb.id },
                isPublished: true,
                vendor: { status: 'APPROVED' },
              },
              orderBy: [{ reviewCount: 'desc' }, { createdAt: 'desc' }],
              take: 8,
              select: {
                id: true,
                slug: true,
                title: true,
                brand: true,
                basePrice: true,
                discountPrice: true,
                rating: true,
                reviewCount: true,
                images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true } },
              },
            })
          : Promise.resolve([]),
      ]);

      const ratingCounts: Record<number, number> = {};
      for (const g of ratingGroups) ratingCounts[g.rating] = g._count._all;

      const related: ProductSummary[] = relatedRows
        .filter((r) => r.images[0]?.url)
        .map((r) => {
          const base = Number(r.basePrice);
          const offer = r.discountPrice ? Number(r.discountPrice) : null;
          const price = offer !== null && offer > 0 ? Math.min(base, offer) : base;
          const mrp = offer !== null && offer > 0 ? Math.max(base, offer) : base;
          return {
            id: r.id,
            slug: r.slug,
            title: r.title,
            brand: r.brand,
            price,
            originalPrice: mrp,
            discount: mrp > price ? `${Math.round(((mrp - price) / mrp) * 100)}% off` : '',
            rating: Number(r.rating ?? 0),
            reviewCount: r.reviewCount ?? 0,
            image: r.images[0].url,
          };
        });

      const formatted = formatDetailedProduct(productFromDb, { ratingCounts, related });
      return JSON.parse(JSON.stringify(formatted));
}

/** The live listing for a slug (or id): published, from an approved seller. Cached for 5 minutes. */
function getCachedProduct(slug: string): Promise<DetailedProduct | null> {
  return unstable_cache(
    () => fetchDetailedProduct({ OR: [{ slug }, { id: slug }], isPublished: true, vendor: { status: 'APPROVED' } }),
    // v4: honest formatter (no invented fallbacks), full star breakdown, related products
    ['detailed-product-v4', slug],
    {
      tags: ['products', `product-${slug}`],
      revalidate: 300,
    }
  )();
}

/**
 * A listing as shoppers will see it, whether or not it is live yet (draft, in review, not approved).
 * Never cached. The caller must have checked that the viewer owns the listing or is an admin.
 */
export function getDetailedProductForPreview(productId: string): Promise<DetailedProduct | null> {
  return fetchDetailedProduct({ id: productId });
}

/**
 * The product for a slug (or id), or null when there is no published listing.
 * Wrapped with React cache() so generateMetadata and the page share one lookup per request.
 */
export const getDetailedProductBySlug = cache(
  async (slug: string): Promise<{ product: DetailedProduct | null; isFallback: boolean }> => {
    const product = await getCachedProduct(slug);
    return { product, isFallback: false };
  }
);
