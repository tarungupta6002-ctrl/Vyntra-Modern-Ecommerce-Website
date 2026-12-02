'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Image from '@/components/ui/safe-image';
import { X, ShoppingCart } from 'lucide-react';
import { useCartStore } from '@/store/cart-store';
import { formatINR } from '@/lib/utils';
import { DetailedProduct } from '@/data/products';
import { CometSpinner } from '@/components/ui/loading-spinner';

const same = (a?: string | null, b?: string | null) => (a || '').trim().toLowerCase() === (b || '').trim().toLowerCase();

interface QuickAddDialogProps {
  /** The listing the shopper tapped Add to Cart on (needs a size or colour choice). */
  slug: string;
  title: string;
  fallbackImage?: string;
  onClose: () => void;
  /** Called after the item went into the cart. */
  onAdded: (productId: string) => void;
}

/**
 * "Add to Cart" for a listing that comes in several sizes or colours: pick the option here instead of
 * opening the product page. Loads the product's real options, price and stock, and adds the same cart
 * line the product page would.
 */
export function QuickAddDialog({ slug, title, fallbackImage, onClose, onAdded }: QuickAddDialogProps) {
  const { addItem } = useCartStore();
  const [product, setProduct] = useState<DetailedProduct | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [color, setColor] = useState<string>('');
  const [size, setSize] = useState<string>('');
  const dialogRef = useRef<HTMLDivElement>(null);

  // Load the product's options.
  useEffect(() => {
    let alive = true;
    fetch(`/api/products/${encodeURIComponent(slug)}`)
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!alive) return;
        if (!res.ok || !json.success || !json.data) {
          setError('Could not load the options. Open the product page to choose them.');
          return;
        }
        const p = json.data as DetailedProduct;
        setProduct(p);
        const variants = p.rawVariants || [];
        // Start on the first colour/size that is in stock.
        const first = variants.find((v) => v.stock > 0) || variants[0];
        setColor(first?.color || p.colors?.[0]?.name || '');
        setSize(first?.size || p.sizes?.[0]?.size || '');
      })
      .catch(() => alive && setError('Could not load the options. Check your connection and try again.'));
    return () => {
      alive = false;
    };
  }, [slug]);

  // Escape closes; the page behind does not scroll.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const variants = useMemo(() => product?.rawVariants || [], [product]);
  const colors = useMemo(() => product?.colors || [], [product]);
  const colorNames = useMemo(
    () => (colors.length > 0 ? colors.map((c) => c.name) : Array.from(new Set(variants.map((v) => v.color).filter(Boolean) as string[]))),
    [colors, variants]
  );
  // Sizes in the order the product lists them; with a colour chosen, only that colour's sizes can be picked.
  const sizeList = useMemo(() => {
    const listed = (product?.sizes || []).map((s) => s.size);
    return listed.length > 0 ? listed : Array.from(new Set(variants.map((v) => v.size).filter(Boolean) as string[]));
  }, [product?.sizes, variants]);

  const variantFor = (s: string, c: string) =>
    variants.find((v) => (!v.size || same(v.size, s)) && (!v.color || same(v.color, c)));
  const selected = variants.length === 1 ? variants[0] : variantFor(size, color);
  const comboMissing = variants.length > 1 && !selected;

  const pickColor = (name: string) => {
    setColor(name);
    // Keep the size if this colour has it in stock, otherwise move to the first size it does have.
    const forColor = variants.filter((v) => !v.color || same(v.color, name));
    if (forColor.length && !forColor.some((v) => same(v.size, size) && v.stock > 0)) {
      const next = forColor.find((v) => v.size && v.stock > 0) || forColor.find((v) => v.size);
      if (next?.size) setSize(next.size);
    }
  };

  const price = selected && selected.price > 0 ? selected.price : product?.price || 0;
  const listedMrp = selected?.originalPrice || product?.originalPrice || 0;
  const mrp = Math.max(price, listedMrp);
  const discountPct = mrp > price ? Math.round(((mrp - price) / mrp) * 100) : 0;
  const stock = comboMissing ? 0 : selected ? selected.stock : product?.stockCount ?? 0;
  const colorObj = colors.find((c) => same(c.name, color));
  const image = selected?.imageUrl || colorObj?.imageUrl || product?.images?.[0]?.src || fallbackImage || '';

  const addToCart = () => {
    if (!product || comboMissing || stock <= 0) return;
    // Same seller rule as the product page: the seller who listed it first, else the buy box winner.
    const offers = product.sellerOffers || [];
    const listingOffer =
      offers.find((o) => o.isOriginalCreator || o.vendorId === product.originalVendorId) || product.buyBox?.winner || offers[0];
    addItem({
      id: `cart-${product.id}-listing-${selected?.id || 'default'}`,
      productId: product.id,
      title: product.title,
      brand: product.brand,
      variantId: selected?.id || '',
      size: selected?.size || size || undefined,
      color: selected?.color || color || undefined,
      price,
      originalPrice: mrp,
      quantity: 1,
      image,
      vendorName: listingOffer?.vendor?.storeName || product.vendorName,
      vendorId: listingOffer?.vendorId,
      handlingDays: listingOffer?.handlingDays || undefined,
    });
    onAdded(product.id);
  };

  // "Size" for clothing and shoe sizes (S, M, XL, 42, UK 8...), "Option" for anything else (storage, pack, format).
  const looksLikeSize = (v: string) => /^(x{0,3}[sml]|[2-5]xl|free size|(uk|us|eu)?\s?\d{1,2}(\.5)?)$/i.test(v.trim());
  const sizeLabel =
    (product?.sizeChartKind && product.sizeChartKind !== 'none') || (sizeList.length > 0 && sizeList.every(looksLikeSize)) ? 'Size' : 'Option';
  const onlyPlaceholderSize =
    sizeList.length === 1 && ['standard', 'default', 'one size', 'free size'].includes(sizeList[0].trim().toLowerCase());

  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/55 p-0 sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={`Choose options for ${title}`}
        className="relative w-full sm:max-w-md max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white shadow-xl outline-none"
      >
        <div className="flex items-center justify-between border-b border-[#E7E7E7] px-4 py-3">
          <h2 className="text-sm font-bold text-[#0F1111]">Choose your options</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1.5 text-[#565959] hover:bg-stone-100">
            <X className="h-5 w-5" />
          </button>
        </div>

        {error ? (
          <div className="p-6 text-center text-sm text-[#B12704]">{error}</div>
        ) : !product ? (
          <div className="flex flex-col items-center gap-2 p-10 text-sm text-[#565959]">
            <CometSpinner className="h-10 w-10 text-[#6A35A8]" decorative />
            Loading options…
          </div>
        ) : (
          <div className="space-y-4 p-4">
            <div className="flex gap-3">
              <div className="relative h-24 w-20 shrink-0 overflow-hidden rounded-lg bg-[#F7F7F7]">
                {image && <Image src={image} alt={product.title} fill unoptimized className="object-cover object-top" sizes="80px" />}
              </div>
              <div className="min-w-0">
                <p className="line-clamp-3 text-sm font-medium leading-snug text-[#0F1111]">{product.title}</p>
                {color && colorNames.length > 0 && (
                  <p className="mt-1 text-sm text-[#565959]">
                    Colour: <span className="font-semibold text-[#0F1111]">{color}</span>
                  </p>
                )}
              </div>
            </div>

            {colorNames.length > 1 && (
              <div>
                <p className="mb-1.5 text-xs font-semibold text-[#565959]">Colour</p>
                <div className="flex flex-wrap gap-2">
                  {colorNames.map((name) => {
                    const c = colors.find((x) => same(x.name, name));
                    const active = same(name, color);
                    return (
                      <button
                        key={name}
                        type="button"
                        onClick={() => pickColor(name)}
                        aria-pressed={active}
                        title={name}
                        className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                          active ? 'border-[#6A35A8] bg-[#F6F3F9] text-[#0F1111] ring-1 ring-[#6A35A8]' : 'border-[#D5D9D9] bg-white text-[#0F1111] hover:border-[#6A35A8]'
                        }`}
                      >
                        {c?.imageUrl ? (
                          <span className="relative h-6 w-6 overflow-hidden rounded">
                            <Image src={c.imageUrl} alt="" fill unoptimized className="object-cover" sizes="24px" />
                          </span>
                        ) : c?.hex ? (
                          <span className="h-4 w-4 rounded-full border border-stone-300" style={{ backgroundColor: c.hex }} />
                        ) : null}
                        {name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {sizeList.length > 0 && !onlyPlaceholderSize && (
              <div>
                <p className="mb-1.5 text-xs font-semibold text-[#565959]">{sizeLabel}</p>
                <div className="flex flex-wrap gap-2">
                  {sizeList.map((s) => {
                    const v = variantFor(s, color);
                    const unavailable = variants.length > 0 && (!v || v.stock <= 0);
                    const active = same(s, size);
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSize(s)}
                        aria-pressed={active}
                        className={`min-w-[2.75rem] rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
                          active
                            ? 'border-[#6A35A8] bg-[#F6F3F9] text-[#0F1111] ring-1 ring-[#6A35A8]'
                            : unavailable
                            ? 'border-dashed border-stone-300 bg-stone-50 text-stone-400 line-through'
                            : 'border-[#D5D9D9] bg-white text-[#0F1111] hover:border-[#6A35A8]'
                        }`}
                        title={unavailable ? 'Not available in this colour' : undefined}
                      >
                        {s}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              {comboMissing ? (
                <p className="text-sm font-semibold text-[#B12704]">Not available in this combination</p>
              ) : (
                <>
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-2xl font-bold tabular-nums text-[#0F1111]">{formatINR(price)}</span>
                    {mrp > price && (
                      <>
                        <span className="text-xs text-[#565959]">
                          M.R.P: <span className="line-through">{formatINR(mrp)}</span>
                        </span>
                        <span className="text-xs font-bold text-[#CC0C39]">({discountPct}% off)</span>
                      </>
                    )}
                  </div>
                  {stock <= 0 ? (
                    <p className="mt-1 text-sm font-semibold text-[#B12704]">Out of stock</p>
                  ) : stock <= 5 ? (
                    <p className="mt-1 text-sm font-semibold text-[#B12704]">Only {stock} left</p>
                  ) : (
                    <p className="mt-1 text-sm font-semibold text-[#067D62]">In stock</p>
                  )}
                </>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={onClose} className="rounded-full border border-[#D5D9D9] bg-white px-4 py-2 text-sm font-semibold text-[#0F1111] hover:bg-stone-50">
                Cancel
              </button>
              <button
                type="button"
                onClick={addToCart}
                disabled={comboMissing || stock <= 0}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#FCD200] bg-[#FFD814] px-5 py-2 text-sm font-bold text-[#0F1111] hover:bg-[#F7CA00] disabled:cursor-not-allowed disabled:border-stone-200 disabled:bg-stone-100 disabled:text-stone-500"
              >
                <ShoppingCart className="h-4 w-4" />
                Add to cart
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
