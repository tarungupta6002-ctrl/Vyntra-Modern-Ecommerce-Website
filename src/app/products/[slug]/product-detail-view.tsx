'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  ImageOff,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  Ruler,
  Share2,
  ShoppingCart,
  Star,
  Store,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { useCartStore } from '@/store/cart-store';
import { useWishlistStore, WishlistAuthError } from '@/store/wishlist-store';
import { useAddressStore } from '@/store/address-store';
import { formatINR } from '@/lib/utils';
import { APlusContentDisplay } from '@/components/products/aplus-content-display';
import { SizeChartTable, hasSizeGuide } from '@/components/products/size-chart-table';
import { ProductReviewsSection } from '@/components/products/product-reviews-section';
import { SellerOfferItem } from '@/types/multiseller';
import { DetailedProduct, ProductColor } from '@/data/products';
import { DEFAULT_RETURN_WINDOW_DAYS, NON_RETURNABLE_CATEGORY_SLUGS } from '@/lib/policy-constants';
import { ImageLightbox } from '@/components/products/image-lightbox';

interface ProductDetailViewProps {
  product: DetailedProduct;
  /** Seller/admin preview of a listing that may not be live: nothing can be bought or saved. */
  preview?: boolean;
}

const same = (a?: string | null, b?: string | null) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();
const MAX_QTY = 5;

export default function ProductDetailView({ product, preview = false }: ProductDetailViewProps) {
  const router = useRouter();
  const { addItem, openCart } = useCartStore();
  const { getDefaultAddress, getSelectedAddress } = useAddressStore();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const activeAddress = mounted ? getSelectedAddress() || getDefaultAddress() : undefined;

  const images = product.images || [];
  const variants = product.rawVariants || [];
  const colors = product.colors || [];

  // ---- Sellers: the seller who listed the product first, then others by price ----
  const offers = product.sellerOffers || [];
  const listingOffer =
    offers.find((o) => o.isOriginalCreator || o.vendorId === product.originalVendorId) || product.buyBox?.winner || offers[0];
  const otherOffers = offers.filter((o) => o.id !== listingOffer?.id).sort((a, b) => a.sellingPrice - b.sellingPrice);
  const [selectedOffer, setSelectedOffer] = useState<SellerOfferItem | undefined>(listingOffer);
  useEffect(() => setSelectedOffer(listingOffer), [product.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const isListingSeller = !selectedOffer || selectedOffer.id === listingOffer?.id;

  // ---- Options ----
  const [selectedColor, setSelectedColor] = useState<ProductColor | undefined>(colors[0]);
  const sizeOptions = useMemo(
    () =>
      (product.sizes || []).map((s) => {
        // With colours, a size is available only if that colour comes in it and has stock.
        if (selectedColor && variants.length > 0) {
          const v = variants.find((x) => same(x.size, s.size) && (!x.color || same(x.color, selectedColor.name)));
          return { size: s.size, disabled: !v || v.stock <= 0 };
        }
        return { size: s.size, disabled: Boolean(s.disabled) };
      }),
    [product.sizes, variants, selectedColor]
  );
  const [selectedSize, setSelectedSize] = useState<string>(
    () => sizeOptions.find((s) => !s.disabled)?.size || sizeOptions[0]?.size || ''
  );

  const selectedVariant = useMemo(() => {
    if (variants.length === 0) return undefined;
    if (variants.length === 1) return variants[0];
    return variants.find(
      (v) => (!v.size || same(v.size, selectedSize)) && (!v.color || same(v.color, selectedColor?.name))
    );
  }, [variants, selectedSize, selectedColor]);
  const comboMissing = variants.length > 1 && !selectedVariant;

  const handleSelectColor = (color: ProductColor) => {
    setSelectedColor(color);
    if (color.imageUrl) {
      const idx = images.findIndex((img) => img.src === color.imageUrl);
      if (idx !== -1) setActiveImage(idx);
    }
    // Keep the size if this colour has it in stock, otherwise move to the first size it does.
    const forColor = variants.filter((v) => !v.color || same(v.color, color.name));
    if (forColor.length && !forColor.some((v) => same(v.size, selectedSize) && v.stock > 0)) {
      const next = forColor.find((v) => v.size && v.stock > 0) || forColor.find((v) => v.size);
      if (next?.size) setSelectedSize(next.size);
    }
  };

  // ---- Price and stock for the chosen seller and option ----
  const offerVariant = !isListingSeller
    ? selectedOffer?.offerVariants?.find((ov) => ov.productVariantId === selectedVariant?.id) ||
      (selectedOffer?.offerVariants?.length === 1 ? selectedOffer.offerVariants[0] : undefined)
    : undefined;
  const currentPrice =
    offerVariant?.sellingPrice ??
    (!isListingSeller && selectedOffer ? selectedOffer.sellingPrice : selectedVariant?.price && selectedVariant.price > 0 ? selectedVariant.price : product.price);
  const listedMrp =
    offerVariant?.mrpPrice ??
    (!isListingSeller && selectedOffer ? selectedOffer.originalPrice : selectedVariant?.originalPrice || product.originalPrice);
  const currentMrp = Math.max(currentPrice, listedMrp || 0);
  const discountPct = currentMrp > currentPrice ? Math.round(((currentMrp - currentPrice) / currentMrp) * 100) : 0;
  const currentStock = comboMissing
    ? 0
    : offerVariant
    ? offerVariant.stock
    : !isListingSeller && selectedOffer
    ? selectedOffer.stock
    : selectedVariant
    ? selectedVariant.stock
    : product.stockCount ?? 0;
  const isOutOfStock = currentStock <= 0;
  const isLowStock = currentStock > 0 && currentStock <= 5;

  const [quantity, setQuantity] = useState(1);
  const maxQty = Math.max(1, Math.min(MAX_QTY, currentStock));
  useEffect(() => setQuantity((q) => Math.min(q, maxQty)), [maxQty]);

  // ---- Policy facts ----
  const nonReturnable =
    Boolean(product.isCustomized) || (product.categoryPath || []).some((s) => NON_RETURNABLE_CATEGORY_SLUGS.has(s));
  const isBook = (product.categoryPath || [])[0] === 'books';
  const brandStoreHref = `/products?brand=${encodeURIComponent(product.brand)}`;
  const showSizeGuide = hasSizeGuide({
    chart: product.sizeChart,
    kind: product.sizeChartKind,
    fit: product.footwearFit,
    offered: product.sizes || [],
  });
  const wearable = Boolean(product.sizeChartKind && product.sizeChartKind !== 'none' && product.sizeChartKind !== 'free-size');
  const optionLabel = isBook ? 'Format' : wearable || product.sizeChartKind === 'free-size' ? 'Size' : 'Option';
  const onlyPlaceholderSizes =
    sizeOptions.length === 1 && ['standard', 'default', 'one size', 'free size'].includes(sizeOptions[0].size.trim().toLowerCase());

  const specs = (product.customSpecs || []).filter((s) => s.label?.trim() && s.value?.trim());
  const specRows = [
    ...(specs.some((s) => same(s.label, 'brand') || same(s.label, 'author'))
      ? []
      : [{ label: isBook ? 'Author' : 'Brand', value: product.brand }]),
    ...specs,
    ...(product.isCustomized ? [{ label: 'Made to order', value: 'Yes, made after you order' }] : []),
  ].filter((r) => r.value);
  const descriptionParas = (product.description || '')
    .split(/\n{2,}|\r\n\r\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const hasAplus = Boolean(product.aplusContent?.modules?.length);
  const related = (product.relatedProducts || []).filter((r) => r.image);

  // ---- Gallery ----
  const [activeImage, setActiveImage] = useState(0);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const [viewerAt, setViewerAt] = useState<number | null>(null);
  const current = images[activeImage] || images[0];
  // Side strip: up to 6 tiles. With more photos, the 6th tile becomes "+N" and opens the viewer.
  const MAX_THUMBS = 6;
  const thumbs = images.length > MAX_THUMBS ? images.slice(0, MAX_THUMBS - 1) : images;
  const hiddenCount = images.length - thumbs.length;
  const stepImage = (dir: 1 | -1) => setActiveImage((i) => (i + dir + images.length) % images.length);

  // ---- Feedback ----
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>();
  const showToast = (message: string) => {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  };

  // ---- Wishlist ----
  const isWishlisted = useWishlistStore((s) =>
    s.items.some((i) => i.id === product.id || i.productId === product.id || i.slug === product.slug)
  );
  const [wishlistBusy, setWishlistBusy] = useState(false);
  const toggleWishlist = async () => {
    if (preview) return showToast('This is a preview. Shoppers can save it once it is live.');
    if (wishlistBusy) return;
    setWishlistBusy(true);
    try {
      const result = await useWishlistStore.getState().toggleItemResult({
        id: product.id,
        productId: product.id,
        slug: product.slug,
        title: product.title,
        subtitle: product.subtitle,
        brand: product.brand,
        category: product.category,
        price: currentPrice,
        originalPrice: currentMrp,
        discount: discountPct ? `${discountPct}% off` : '',
        rating: product.rating,
        reviewCount: product.reviewCount,
        image: current?.src || '',
        inStock: !isOutOfStock,
        boardIds: ['all'],
      });
      showToast(result === 'added' ? 'Saved to your wishlist' : 'Removed from your wishlist');
    } catch (err: any) {
      // Sign-in errors open the sign-in dialog from the store; toast anything else.
      if (!(err instanceof WishlistAuthError)) showToast(err?.message || 'Could not update your wishlist.');
    } finally {
      setWishlistBusy(false);
    }
  };

  const handleShare = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: product.title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      showToast('Link copied');
    } catch {
      /* share sheet dismissed */
    }
  };

  // ---- Cart ----
  const addOfferToCart = (offer: SellerOfferItem | undefined, qty: number): boolean => {
    if (preview) {
      showToast('This is a preview. Shoppers can buy it once it is live.');
      return false;
    }
    if (comboMissing) {
      showToast(`This ${optionLabel.toLowerCase()} and colour combination isn't available.`);
      return false;
    }
    const fromListing = !offer || offer.id === listingOffer?.id;
    const ov = fromListing
      ? undefined
      : offer?.offerVariants?.find((x) => x.productVariantId === selectedVariant?.id) ||
        (offer?.offerVariants?.length === 1 ? offer.offerVariants[0] : undefined);
    const stock = ov ? ov.stock : fromListing ? currentStock : offer?.stock ?? 0;
    if (stock <= 0) {
      showToast('This option is out of stock.');
      return false;
    }
    addItem({
      id: `cart-${product.id}-${offer?.id || 'listing'}-${selectedVariant?.id || 'default'}`,
      productId: product.id,
      title: product.title,
      brand: product.brand,
      variantId: selectedVariant?.id || '',
      size: selectedVariant?.size || selectedSize || undefined,
      color: selectedVariant?.color || selectedColor?.name || undefined,
      price: ov?.sellingPrice ?? (fromListing ? currentPrice : offer!.sellingPrice),
      originalPrice: ov?.mrpPrice ?? (fromListing ? currentMrp : offer!.originalPrice),
      quantity: qty,
      image: current?.src || '',
      vendorName: offer?.vendor?.storeName || product.vendorName,
      vendorId: offer?.vendorId,
      sellerOfferId: fromListing ? undefined : offer?.id,
      offerVariantId: fromListing ? undefined : ov?.id,
      handlingDays: offer?.handlingDays || undefined,
    });
    return true;
  };

  const previewNote = 'This is a preview. Shoppers can buy it once it is live.';
  const handleAddToCart = () => {
    if (preview) return showToast(previewNote);
    if (addOfferToCart(selectedOffer, quantity)) showToast('Added to cart');
  };
  const handleBuyNow = () => {
    if (preview) return showToast(previewNote);
    if (addOfferToCart(selectedOffer, quantity)) router.push('/checkout');
  };

  // ---- Other sellers drawer ----
  const [drawerOpen, setDrawerOpen] = useState(false);
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawerOpen(false);
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [drawerOpen]);

  // ---- Sticky bar: appears once the main buttons scroll out of view ----
  const buyRef = useRef<HTMLDivElement>(null);
  const [showSticky, setShowSticky] = useState(false);
  useEffect(() => {
    const el = buyRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setShowSticky(!entry.isIntersecting && entry.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const sections = [
    { id: 'overview', label: 'Overview', show: descriptionParas.length > 0 || hasAplus },
    { id: 'specifications', label: 'Specifications', show: specRows.length > 0 },
    { id: 'size-chart', label: 'Size chart', show: showSizeGuide },
    { id: 'customer-reviews', label: 'Reviews', show: true },
    { id: 'similar', label: 'Similar products', show: related.length > 0 },
  ].filter((s) => s.show);

  const sellerName = selectedOffer?.vendor?.storeName || product.vendorName;

  return (
    <div className="min-h-screen w-full bg-[#FCFAFE] text-[#0F1111] antialiased">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="mx-auto max-w-[1400px] px-4 pt-4 sm:px-6">
        <ol className="flex flex-wrap items-center gap-1.5 text-xs text-[#565959]">
          {product.breadcrumb.map((crumb) => (
            <li key={crumb.href + crumb.label} className="flex items-center gap-1.5">
              <Link href={crumb.href} className="hover:text-[#6A35A8] hover:underline">
                {crumb.label}
              </Link>
              <ChevronRight className="h-3 w-3 text-[#8A8F8F]" aria-hidden="true" />
            </li>
          ))}
          <li className="max-w-[16rem] truncate text-[#0F1111]" aria-current="page">
            {product.title}
          </li>
        </ol>
      </nav>

      <section className="mx-auto grid max-w-[1400px] grid-cols-1 gap-8 px-4 pb-12 pt-5 sm:px-6 lg:grid-cols-12 lg:gap-12">
        {/* ============ Gallery ============ */}
        <div className="lg:col-span-7">
          <div className="lg:sticky" style={{ top: `calc(var(--header-h,108px) + ${preview ? 60 : 16}px)` }}>
            <div className="flex flex-col-reverse gap-3 md:flex-row">
              {images.length > 1 && (
                <div className="hidden gap-2 md:flex md:flex-col" role="tablist" aria-label="Product photos">
                  {thumbs.map((img, idx) => (
                    <button
                      key={img.id}
                      type="button"
                      role="tab"
                      aria-selected={idx === activeImage}
                      aria-label={`Photo ${idx + 1} of ${images.length}`}
                      onClick={() => setActiveImage(idx)}
                      onMouseEnter={() => setActiveImage(idx)}
                      className={`relative h-20 w-16 shrink-0 overflow-hidden rounded-xl bg-[#F7F8F8] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6A35A8] ${
                        idx === activeImage ? 'ring-2 ring-[#0F1111]' : 'opacity-70 hover:opacity-100'
                      }`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={img.src} alt="" className="h-full w-full object-contain p-1.5 mix-blend-multiply" />
                    </button>
                  ))}
                  {hiddenCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setViewerAt(thumbs.length)}
                      aria-label={`See all ${images.length} photos`}
                      className="relative h-20 w-16 shrink-0 overflow-hidden rounded-xl bg-[#F7F8F8] transition hover:ring-2 hover:ring-[#6A35A8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6A35A8]"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={images[thumbs.length].src} alt="" className="h-full w-full object-contain p-1.5 opacity-40 mix-blend-multiply" />
                      <span className="absolute inset-0 grid place-items-center text-base font-semibold text-[#0F1111]">{hiddenCount}+</span>
                    </button>
                  )}
                </div>
              )}

              <div className="relative flex-1 overflow-hidden rounded-3xl bg-[#F7F8F8]">
                {current ? (
                  <div
                    className="relative flex aspect-square w-full cursor-pointer items-center justify-center overflow-hidden md:cursor-zoom-in lg:aspect-auto lg:h-[min(680px,calc(100vh-150px))]"
                    role="button"
                    tabIndex={0}
                    aria-label="Open photo viewer"
                    onClick={() => setViewerAt(activeImage)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setViewerAt(activeImage);
                      }
                    }}
                    onMouseMove={(e) => {
                      if (window.matchMedia('(hover: none)').matches) return;
                      const r = e.currentTarget.getBoundingClientRect();
                      setZoom({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
                    }}
                    onMouseLeave={() => setZoom(null)}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      key={current.src}
                      src={current.src}
                      alt={current.alt}
                      fetchPriority="high"
                      className="h-full w-full select-none object-contain p-6 mix-blend-multiply transition-transform duration-150 ease-out motion-reduce:transition-none"
                      style={zoom ? { transformOrigin: `${zoom.x}% ${zoom.y}%`, transform: 'scale(1.9)' } : undefined}
                      draggable={false}
                    />
                  </div>
                ) : (
                  <div className="flex aspect-square w-full flex-col items-center justify-center gap-2 text-[#565959]">
                    <ImageOff className="h-8 w-8" aria-hidden="true" />
                    <span className="text-sm">No photos yet</span>
                  </div>
                )}

                {/* Labels the data supports */}
                <div className="pointer-events-none absolute left-4 top-4 flex flex-col items-start gap-1.5">
                  {product.badge && (
                    <span className="rounded-full bg-[#0F1111] px-3 py-1 text-xs font-semibold text-white">{product.badge}</span>
                  )}
                  {product.isCustomized && (
                    <span className="rounded-full bg-[#FFD814] px-3 py-1 text-xs font-semibold text-[#0F1111]">Made to order</span>
                  )}
                </div>

                <div className="absolute right-4 top-4 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={toggleWishlist}
                    disabled={wishlistBusy}
                    aria-pressed={isWishlisted}
                    aria-label={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
                    className="grid h-10 w-10 place-items-center rounded-full bg-white shadow-sm ring-1 ring-black/5 transition hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6A35A8]"
                  >
                    <Heart className={`h-[18px] w-[18px] ${isWishlisted ? 'fill-[#CC0C39] text-[#CC0C39]' : 'text-[#0F1111]'}`} />
                  </button>
                  <button
                    type="button"
                    onClick={handleShare}
                    aria-label="Share this product"
                    className="grid h-10 w-10 place-items-center rounded-full bg-white shadow-sm ring-1 ring-black/5 transition hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6A35A8]"
                  >
                    <Share2 className="h-[18px] w-[18px]" />
                  </button>
                </div>

                {images.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => stepImage(-1)}
                      aria-label="Previous photo"
                      className="absolute left-3 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-white/90 shadow-sm ring-1 ring-black/5 md:hidden"
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => stepImage(1)}
                      aria-label="Next photo"
                      className="absolute right-3 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full bg-white/90 shadow-sm ring-1 ring-black/5 md:hidden"
                    >
                      <ChevronRight className="h-5 w-5" />
                    </button>
                    <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-1.5 md:hidden" aria-hidden="true">
                      {images.map((img, idx) => (
                        <span key={img.id} className={`h-1.5 rounded-full transition-all ${idx === activeImage ? 'w-5 bg-[#0F1111]' : 'w-1.5 bg-[#0F1111]/25'}`} />
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {viewerAt !== null && images.length > 0 && (
          <ImageLightbox
            images={images.map((img) => ({ id: String(img.id), src: img.src, alt: img.alt }))}
            startIndex={viewerAt}
            title={product.title}
            onClose={() => setViewerAt(null)}
          />
        )}

        {/* ============ Details and purchase ============ */}
        <div className="flex flex-col gap-6 lg:col-span-5">
          <header className="space-y-2">
            <Link href={brandStoreHref} className="text-sm font-semibold text-[#6A35A8] hover:underline">
              {isBook ? `by ${product.brand}` : product.brand}
            </Link>
            <h1 className="text-2xl font-semibold leading-tight tracking-tight sm:text-[28px]">{product.title}</h1>
            {product.subtitle && <p className="text-sm leading-relaxed text-[#565959]">{product.subtitle}</p>}
            <a href="#customer-reviews" className="inline-flex items-center gap-2 text-sm hover:underline">
              {product.reviewCount > 0 ? (
                <>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#F7F8F8] px-2.5 py-1 font-semibold">
                    {product.rating.toFixed(1)}
                    <Star className="h-3.5 w-3.5 fill-[#FFA41C] text-[#FFA41C]" aria-hidden="true" />
                  </span>
                  <span className="text-[#6A35A8]">
                    {product.reviewCount.toLocaleString('en-IN')} {product.reviewCount === 1 ? 'review' : 'reviews'}
                  </span>
                </>
              ) : (
                <span className="text-[#565959]">No reviews yet</span>
              )}
            </a>
          </header>

          {/* Price */}
          <div className="space-y-1">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="text-[32px] font-semibold leading-none tabular-nums">{formatINR(currentPrice)}</span>
              {discountPct > 0 && (
                <>
                  <span className="text-sm text-[#565959]">
                    M.R.P. <span className="line-through tabular-nums">{formatINR(currentMrp)}</span>
                  </span>
                  <span className="rounded-full bg-[#CC0C39]/10 px-2.5 py-0.5 text-sm font-semibold text-[#CC0C39]">{discountPct}% off</span>
                </>
              )}
            </div>
            <p className="text-xs text-[#565959]">Inclusive of all taxes</p>
          </div>

          {/* Colour */}
          {colors.length > 0 && !(colors.length === 1 && variants.every((v) => !v.color)) && (
            <fieldset className="space-y-3">
              <legend className="text-sm">
                <span className="text-[#565959]">Colour: </span>
                <span className="font-semibold">{selectedColor?.name}</span>
              </legend>
              <div className="flex flex-wrap gap-2.5">
                {colors.map((color) => {
                  const selected = selectedColor?.name === color.name;
                  const soldOut = variants.length > 0 && !variants.some((v) => same(v.color, color.name) && v.stock > 0);
                  return (
                    <button
                      key={color.name}
                      type="button"
                      onClick={() => handleSelectColor(color)}
                      aria-pressed={selected}
                      aria-label={`${color.name}${soldOut ? ', out of stock' : ''}`}
                      title={color.name}
                      className={`relative h-16 w-14 overflow-hidden rounded-xl bg-[#F7F8F8] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6A35A8] focus-visible:ring-offset-2 ${
                        selected ? 'ring-2 ring-[#0F1111] ring-offset-2' : 'ring-1 ring-[#D5D9D9] hover:ring-[#565959]'
                      } ${soldOut ? 'opacity-50' : ''}`}
                    >
                      {color.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={color.imageUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <span className="absolute inset-2 rounded-lg" style={{ backgroundColor: color.hex }} />
                      )}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          {/* Size / option */}
          {sizeOptions.length > 0 && !onlyPlaceholderSizes && (
            <fieldset className="space-y-3">
              <div className="flex items-center justify-between">
                <legend className="text-sm">
                  <span className="text-[#565959]">{optionLabel}: </span>
                  <span className="font-semibold">{selectedSize || 'Choose one'}</span>
                </legend>
                {showSizeGuide && (
                  <a href="#size-chart" className="inline-flex items-center gap-1 text-sm font-semibold text-[#6A35A8] hover:underline">
                    <Ruler className="h-4 w-4" aria-hidden="true" />
                    Size chart
                  </a>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {sizeOptions.map((s) => {
                  const selected = same(selectedSize, s.size);
                  return (
                    <button
                      key={s.size}
                      type="button"
                      disabled={s.disabled}
                      onClick={() => setSelectedSize(s.size)}
                      aria-pressed={selected}
                      aria-label={`${optionLabel} ${s.size}${s.disabled ? ', out of stock' : ''}`}
                      className={`min-w-[3.25rem] rounded-full px-4 py-2 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6A35A8] focus-visible:ring-offset-2 ${
                        selected
                          ? 'bg-[#0F1111] text-white'
                          : s.disabled
                          ? 'cursor-not-allowed bg-[#F7F8F8] text-[#8A8F8F] line-through'
                          : 'bg-white ring-1 ring-[#D5D9D9] hover:ring-[#0F1111]'
                      }`}
                    >
                      {s.size}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          {/* Purchase card */}
          <div className="rounded-3xl border border-[#E3E6E6] p-5 sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                {comboMissing ? (
                  <p className="font-semibold text-[#B12704]">Not available in this combination</p>
                ) : isOutOfStock ? (
                  <p className="font-semibold text-[#B12704]">Out of stock</p>
                ) : isLowStock ? (
                  <p className="font-semibold text-[#B12704]">Only {currentStock} left</p>
                ) : (
                  <p className="font-semibold text-[#067D62]">In stock</p>
                )}
                <p className="mt-0.5 text-sm text-[#565959]">
                  {product.isCustomized
                    ? 'Made after you order, so dispatch takes longer.'
                    : selectedOffer && selectedOffer.handlingDays > 0
                    ? `Usually dispatched within ${selectedOffer.handlingDays} business ${selectedOffer.handlingDays === 1 ? 'day' : 'days'}.`
                    : 'Ships from the seller after you order.'}
                </p>
              </div>
              {!isOutOfStock && (
                <div className="flex shrink-0 items-center rounded-full ring-1 ring-[#D5D9D9]" role="group" aria-label="Quantity">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    disabled={quantity <= 1}
                    aria-label="Decrease quantity"
                    className="grid h-10 w-10 place-items-center rounded-full disabled:text-[#C7C9C9]"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-6 text-center text-sm font-semibold tabular-nums" aria-live="polite">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                    disabled={quantity >= maxQty}
                    aria-label="Increase quantity"
                    className="grid h-10 w-10 place-items-center rounded-full disabled:text-[#C7C9C9]"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>

            <div ref={buyRef} className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={handleAddToCart}
                disabled={isOutOfStock}
                className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-[#FFD814] px-6 text-sm font-semibold text-[#0F1111] transition hover:bg-[#F7CA00] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6A35A8] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-[#F0F2F2] disabled:text-[#8A8F8F]"
              >
                <ShoppingCart className="h-[18px] w-[18px]" aria-hidden="true" />
                Add to cart
              </button>
              <button
                type="button"
                onClick={handleBuyNow}
                disabled={isOutOfStock}
                className="inline-flex h-12 items-center justify-center rounded-full bg-[#0F1111] px-6 text-sm font-semibold text-white transition hover:bg-[#2A2F2F] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6A35A8] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-[#F0F2F2] disabled:text-[#8A8F8F]"
              >
                Buy now
              </button>
            </div>
            {isOutOfStock && (
              <button
                type="button"
                onClick={toggleWishlist}
                className="mt-2.5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold ring-1 ring-[#D5D9D9] hover:bg-[#F7F8F8]"
              >
                <Heart className={`h-4 w-4 ${isWishlisted ? 'fill-[#CC0C39] text-[#CC0C39]' : ''}`} aria-hidden="true" />
                {isWishlisted ? 'Saved to wishlist' : 'Save to wishlist'}
              </button>
            )}

            <dl className="mt-6 space-y-3.5 border-t border-[#E3E6E6] pt-5 text-sm">
              <Fact icon={Truck} label="Delivery">
                Free delivery · ₹49 packaging fee per order
                {activeAddress && (
                  <span className="mt-0.5 flex items-center gap-1 text-[#565959]">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    To {activeAddress.city} {activeAddress.pincode}
                  </span>
                )}
              </Fact>
              <Fact icon={RotateCcw} label="Returns">
                {nonReturnable
                  ? 'Not returnable. You can still report a damaged, defective or wrong item.'
                  : `${DEFAULT_RETURN_WINDOW_DAYS}-day return or exchange after delivery`}
              </Fact>
              <Fact icon={Wallet} label="Payment">
                UPI, cards or net banking, or Cash on Delivery
              </Fact>
              <Fact icon={Store} label="Sold by">
                <span className="font-medium">{sellerName}</span>
                {selectedOffer?.shipsFrom && <span className="text-[#565959]"> · ships from {selectedOffer.shipsFrom}</span>}
                {!isListingSeller && (
                  <button type="button" onClick={() => setSelectedOffer(listingOffer)} className="ml-2 text-[#6A35A8] hover:underline">
                    Back to original seller
                  </button>
                )}
              </Fact>
            </dl>

            {otherOffers.length > 0 && (
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="mt-5 flex w-full items-center justify-between rounded-2xl bg-[#F7F8F8] px-4 py-3 text-left text-sm transition hover:bg-[#EEF0F0]"
              >
                <span>
                  <span className="font-semibold">
                    {otherOffers.length} other {otherOffers.length === 1 ? 'seller' : 'sellers'}
                  </span>{' '}
                  <span className="text-[#565959]">from {formatINR(Math.min(...otherOffers.map((o) => o.sellingPrice)))}</span>
                </span>
                <ChevronRight className="h-4 w-4 text-[#565959]" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* About this item: the seller's own points */}
          {product.highlights && product.highlights.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-base font-semibold">About this item</h2>
              <ul className="space-y-2.5 text-sm leading-relaxed">
                {product.highlights.map((hl, i) => (
                  <li key={i} className="flex gap-3">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#6A35A8]" aria-hidden="true" />
                    <span>{hl}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>

      {/* ============ Section tabs ============ */}
      {sections.length > 1 && (
        <nav
          aria-label="Product sections"
          className="sticky z-20 border-y border-[#E9E3F0] bg-[#FCFAFE] transition-[top] duration-200"
          style={{ top: `calc(var(--header-h,108px) + ${preview ? 44 : 0}px)` }}
        >
          <div className="mx-auto flex max-w-[1400px] gap-1 overflow-x-auto px-4 py-2 no-scrollbar sm:px-6">
            <button
              type="button"
              onClick={() =>
                window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
              }
              className="mr-1 inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold text-[#0F1111] transition hover:bg-[#F7F8F8]"
            >
              <ArrowUp className="h-4 w-4" aria-hidden="true" />
              Top
            </button>
            {sections.map((s) => (
              <a key={s.id} href={`#${s.id}`} className="shrink-0 rounded-full px-4 py-2 text-sm font-medium text-[#565959] transition hover:bg-[#F7F8F8] hover:text-[#0F1111]">
                {s.label}
              </a>
            ))}
          </div>
        </nav>
      )}

      <div className="mx-auto max-w-[1400px] space-y-16 px-4 py-12 sm:px-6">
        {(descriptionParas.length > 0 || hasAplus) && (
          <section id="overview" className="scroll-mt-[calc(var(--header-h,108px)+64px)] space-y-8">
            {descriptionParas.length > 0 && (
              <div className="max-w-3xl space-y-4">
                <h2 className="text-2xl font-semibold tracking-tight">Overview</h2>
                {descriptionParas.map((p, i) => (
                  <p key={i} className="whitespace-pre-line text-[15px] leading-7 text-[#333838]">
                    {p}
                  </p>
                ))}
              </div>
            )}
            {hasAplus && product.aplusContent && (
              <APlusContentDisplay aplus={product.aplusContent} brandName={product.brand} brandStoreHref={brandStoreHref} />
            )}
          </section>
        )}

        {specRows.length > 0 && (
          <section id="specifications" className="scroll-mt-[calc(var(--header-h,108px)+64px)] space-y-5">
            <h2 className="text-2xl font-semibold tracking-tight">Specifications</h2>
            <dl className="grid max-w-5xl grid-cols-1 overflow-hidden rounded-3xl border border-[#E3E6E6] sm:grid-cols-2">
              {specRows.map((row, i) => (
                <div key={`${row.label}-${i}`} className="flex gap-4 border-b border-[#E3E6E6] px-5 py-4 sm:[&:nth-last-child(-n+2)]:border-b-0 last:border-b-0">
                  <dt className="w-2/5 shrink-0 text-sm text-[#565959]">{row.label}</dt>
                  <dd className="text-sm font-medium">{row.value}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {(product.legalInfo?.length ?? 0) > 0 && (
          <section aria-labelledby="legal-info-title" className="space-y-4">
            <h2 id="legal-info-title" className="text-lg font-semibold tracking-tight">
              Legal &amp; manufacturer information
            </h2>
            <dl className="grid max-w-5xl grid-cols-1 overflow-hidden rounded-3xl border border-[#E3E6E6] sm:grid-cols-2">
              {product.legalInfo!.map((row) => (
                <div key={row.label} className="flex gap-4 border-b border-[#E3E6E6] px-5 py-3.5 last:border-b-0 sm:[&:nth-last-child(-n+2)]:border-b-0">
                  <dt className="w-2/5 shrink-0 text-sm text-[#565959]">{row.label}</dt>
                  <dd className="whitespace-pre-line text-sm">{row.value}</dd>
                </div>
              ))}
            </dl>
            <p className="text-xs text-[#565959]">Provided by the seller. Sold by {product.vendorName || 'the seller'}.</p>
          </section>
        )}

        {showSizeGuide && (
          <section id="size-chart" className="scroll-mt-[calc(var(--header-h,108px)+64px)]">
            <SizeChartTable
              chart={product.sizeChart}
              kind={product.sizeChartKind}
              fit={product.footwearFit}
              offered={product.sizes || []}
              selectedSize={selectedSize}
            />
          </section>
        )}

        <ProductReviewsSection product={product} isFashion={wearable} />

        {related.length > 0 && (
          <section id="similar" className="scroll-mt-[calc(var(--header-h,108px)+64px)] space-y-5">
            <h2 className="text-2xl font-semibold tracking-tight">Similar products</h2>
            <ul className="-mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 no-scrollbar sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-4">
              {related.slice(0, 8).map((item) => (
                <li key={item.id} className="w-44 shrink-0 snap-start sm:w-auto">
                  <Link href={`/products/${item.slug}`} className="group block">
                    <div className="aspect-square overflow-hidden rounded-2xl bg-[#F7F8F8]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={item.image} alt="" loading="lazy" className="h-full w-full object-contain p-4 mix-blend-multiply transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none" />
                    </div>
                    <p className="mt-3 text-xs text-[#565959]">{item.brand}</p>
                    <p className="line-clamp-2 text-sm font-medium group-hover:text-[#6A35A8]">{item.title}</p>
                    <p className="mt-1 text-sm">
                      <span className="font-semibold tabular-nums">{formatINR(item.price)}</span>
                      {item.originalPrice > item.price && (
                        <span className="ml-2 text-xs text-[#565959] line-through">{formatINR(item.originalPrice)}</span>
                      )}
                    </p>
                    {item.reviewCount > 0 && (
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-[#565959]">
                        <Star className="h-3 w-3 fill-[#FFA41C] text-[#FFA41C]" aria-hidden="true" />
                        {item.rating.toFixed(1)} ({item.reviewCount})
                      </p>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {/* ============ Other sellers drawer ============ */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="sellers-title">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDrawerOpen(false)} aria-hidden="true" />
          <div className="relative flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E3E6E6] px-5 py-4">
              <div>
                <h2 id="sellers-title" className="text-base font-semibold">
                  All sellers
                </h2>
                <p className="line-clamp-1 text-xs text-[#565959]">{product.title}</p>
              </div>
              <button type="button" onClick={() => setDrawerOpen(false)} aria-label="Close" autoFocus className="grid h-9 w-9 place-items-center rounded-full hover:bg-[#F7F8F8]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <ul className="flex-1 space-y-3 overflow-y-auto p-5">
              {[listingOffer, ...otherOffers].filter(Boolean).map((offer) => {
                const o = offer as SellerOfferItem;
                const selected = selectedOffer?.id === o.id;
                const soldOut = o.stock <= 0;
                return (
                  <li key={o.id} className={`rounded-2xl border p-4 ${selected ? 'border-[#0F1111]' : 'border-[#E3E6E6]'}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-lg font-semibold tabular-nums">
                          {formatINR(o.sellingPrice)}
                          {o.originalPrice > o.sellingPrice && (
                            <span className="ml-2 text-xs font-normal text-[#565959] line-through">{formatINR(o.originalPrice)}</span>
                          )}
                        </p>
                        <p className="mt-1 truncate text-sm">
                          {o.vendor.storeName}
                          {o.id === listingOffer?.id && <span className="ml-2 rounded-full bg-[#F7F8F8] px-2 py-0.5 text-xs text-[#565959]">Listed this product</span>}
                        </p>
                        <p className="mt-0.5 text-xs text-[#565959]">
                          {o.condition === 'NEW' ? 'New' : o.condition}
                          {o.shipsFrom ? ` · ships from ${o.shipsFrom}` : ''}
                          {o.handlingDays > 0 ? ` · dispatch in ${o.handlingDays} ${o.handlingDays === 1 ? 'day' : 'days'}` : ''}
                        </p>
                        <p className={`mt-0.5 text-xs font-medium ${soldOut ? 'text-[#B12704]' : 'text-[#067D62]'}`}>{soldOut ? 'Out of stock' : 'In stock'}</p>
                      </div>
                      <button
                        type="button"
                        disabled={soldOut}
                        onClick={() => {
                          if (addOfferToCart(o, 1)) {
                            setDrawerOpen(false);
                            openCart();
                          }
                        }}
                        className="shrink-0 rounded-full bg-[#FFD814] px-4 py-2 text-sm font-semibold hover:bg-[#F7CA00] disabled:cursor-not-allowed disabled:bg-[#F0F2F2] disabled:text-[#8A8F8F]"
                      >
                        Add to cart
                      </button>
                    </div>
                    {!selected && !soldOut && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedOffer(o);
                          setDrawerOpen(false);
                        }}
                        className="mt-3 text-sm font-medium text-[#6A35A8] hover:underline"
                      >
                        Buy from this seller
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}

      {/* ============ Sticky buy bar ============ */}
      <div
        className={`fixed inset-x-0 bottom-0 z-40 border-t border-[#E3E6E6] bg-white/95 px-4 py-3 backdrop-blur transition-transform duration-200 motion-reduce:transition-none ${
          showSticky ? 'translate-y-0' : 'pointer-events-none translate-y-full'
        }`}
        aria-hidden={!showSticky}
      >
        <div className="mx-auto flex max-w-[1400px] items-center gap-3">
          {current && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={current.src} alt="" className="hidden h-11 w-11 shrink-0 rounded-lg bg-[#F7F8F8] object-contain p-1 sm:block" />
          )}
          <div className="min-w-0 flex-1">
            <p className="hidden truncate text-sm font-medium sm:block">{product.title}</p>
            <p className="text-sm">
              <span className="font-semibold tabular-nums">{formatINR(currentPrice)}</span>
              {selectedSize && !onlyPlaceholderSizes && <span className="text-[#565959]"> · {selectedSize}</span>}
            </p>
          </div>
          <button
            type="button"
            tabIndex={showSticky ? 0 : -1}
            onClick={handleAddToCart}
            disabled={isOutOfStock}
            className="h-11 shrink-0 rounded-full bg-[#FFD814] px-5 text-sm font-semibold hover:bg-[#F7CA00] disabled:bg-[#F0F2F2] disabled:text-[#8A8F8F]"
          >
            {isOutOfStock ? 'Out of stock' : 'Add to cart'}
          </button>
          <button
            type="button"
            tabIndex={showSticky ? 0 : -1}
            onClick={handleBuyNow}
            disabled={isOutOfStock}
            className="hidden h-11 shrink-0 rounded-full bg-[#0F1111] px-5 text-sm font-semibold text-white hover:bg-[#2A2F2F] disabled:hidden sm:block"
          >
            Buy now
          </button>
        </div>
      </div>

      {toast && (
        <div role="status" className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#0F1111] px-5 py-2.5 text-sm font-medium text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}

function Fact({ icon: Icon, label, children }: { icon: React.ElementType; label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <Icon className="mt-0.5 h-[18px] w-[18px] shrink-0 text-[#565959]" aria-hidden="true" />
      <div className="min-w-0">
        <dt className="sr-only">{label}</dt>
        <dd className="leading-snug">{children}</dd>
      </div>
    </div>
  );
}
