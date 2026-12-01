'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Image from '@/components/ui/safe-image';
import Link from 'next/link';
import { Heart, Package, ShoppingCart, Star, Trash2 } from 'lucide-react';
import { WishlistItem, useWishlistStore } from '@/store/wishlist-store';
import { useCartStore } from '@/store/cart-store';
import { formatINR } from '@/lib/utils';
import { CometSpinner } from '@/components/ui/loading-spinner';

interface WishlistManagementViewProps {
  embeddedInAccount?: boolean;
}

type Variant = NonNullable<WishlistItem['variants']>[number];
const variantLabel = (v: Variant) => [v.size, v.color].filter(Boolean).join(' · ') || 'Standard';

/** Saved products: see price and stock, pick a size, add to cart or remove. */
export function WishlistManagementView({ embeddedInAccount = false }: WishlistManagementViewProps) {
  const [mounted, setMounted] = useState(false);
  const { items, removeItem, isLoading } = useWishlistStore() as ReturnType<typeof useWishlistStore.getState>;
  const { addItem, openCart } = useCartStore();
  const [inStockOnly, setInStockOnly] = useState(false);
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<{ message: string; error?: boolean } | null>(null);

  useEffect(() => {
    setMounted(true);
    useWishlistStore.getState().syncWithDatabase();
  }, []);

  const notify = (message: string, error = false) => {
    setToast({ message, error });
    setTimeout(() => setToast(null), 3000);
  };

  const shown = useMemo(() => (inStockOnly ? items.filter((i) => i.inStock) : items), [items, inStockOnly]);
  const inStockCount = items.filter((i) => i.inStock).length;

  const addToCart = (item: WishlistItem) => {
    const variants = item.variants || [];
    const variant = variants.find((v) => v.id === chosen[item.id]) || (variants.length === 1 ? variants[0] : undefined);
    if (variants.length > 1 && !variant) {
      notify('Choose a size or option first.', true);
      return;
    }
    if (variant && !variant.inStock) {
      notify('That option is out of stock.', true);
      return;
    }
    addItem({
      id: `cart-${item.productId}-${variant?.id || 'default'}`,
      productId: item.productId || item.id,
      title: item.title,
      brand: item.brand,
      variantId: variant?.id || '',
      size: variant?.size || 'Standard',
      color: variant?.color || '',
      price: variant?.price ?? item.price,
      originalPrice: variant?.originalPrice ?? item.originalPrice,
      image: item.image,
      vendorName: item.sellerName || item.brand,
      quantity: 1,
    });
    openCart();
  };

  const remove = async (item: WishlistItem) => {
    try {
      await removeItem(item.id);
      notify(`Removed ${item.title}`);
    } catch (err: any) {
      notify(err?.message || 'Could not remove it. Please try again.', true);
    }
  };

  if (!mounted) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3" aria-live="polite">
        <CometSpinner className="h-12 w-12" decorative />
        <p className="text-sm text-[#565959]">Loading your wishlist…</p>
      </div>
    );
  }

  return (
    <div className={`flex w-full flex-col gap-5 text-[#0F1111] ${embeddedInAccount ? '' : 'mx-auto max-w-6xl px-4 py-6'}`}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Wishlist</h1>
          <p className="mt-1 text-sm text-[#565959]">
            {items.length === 0
              ? 'Save products with the heart button to find them here.'
              : `${items.length} saved · ${inStockCount} in stock`}
          </p>
        </div>
        {items.length > 0 && (
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={inStockOnly} onChange={(e) => setInStockOnly(e.target.checked)} className="h-4 w-4 accent-[#6A35A8]" />
            In stock only
          </label>
        )}
      </div>

      {isLoading && items.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-[#D5D9D9] bg-white py-16" aria-live="polite">
          <CometSpinner className="h-12 w-12" decorative />
          <p className="text-sm text-[#565959]">Loading your wishlist…</p>
        </div>
      ) : shown.length === 0 ? (
        <div className="space-y-3 rounded-xl border border-dashed border-[#D5D9D9] bg-white p-10 text-center">
          <Heart className="mx-auto h-8 w-8 text-[#8A8F8F]" aria-hidden="true" />
          <h2 className="text-base font-semibold">{items.length === 0 ? 'Your wishlist is empty' : 'Nothing in stock right now'}</h2>
          <p className="mx-auto max-w-sm text-sm text-[#565959]">
            {items.length === 0 ? 'Tap the heart on any product to save it for later.' : 'Turn off "In stock only" to see everything you saved.'}
          </p>
          {items.length === 0 && (
            <Link href="/products" className="inline-flex rounded-full border border-[#FCD200] bg-[#FFD814] px-4 py-2 text-sm font-semibold hover:bg-[#F7CA00]">
              Start shopping
            </Link>
          )}
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" role="list">
          {shown.map((item) => {
            const variants = item.variants || [];
            const pick = variants.find((v) => v.id === chosen[item.id]);
            const price = pick?.price ?? item.price;
            const mrp = pick?.originalPrice ?? item.originalPrice;
            return (
              <li key={item.id} className="flex flex-col overflow-hidden rounded-xl border border-[#D5D9D9] bg-white">
                <Link href={item.slug ? `/products/${item.slug}` : '#'} className="relative block aspect-square bg-[#F7F8F8]">
                  {item.image ? (
                    <Image src={item.image} alt="" fill sizes="(min-width: 1280px) 33vw, (min-width: 640px) 50vw, 100vw" className={`object-contain p-4 ${item.inStock ? '' : 'opacity-60'}`} />
                  ) : (
                    <Package className="absolute inset-0 m-auto h-8 w-8 text-[#8A8F8F]" aria-hidden="true" />
                  )}
                </Link>
                <div className="flex flex-1 flex-col gap-2 p-4">
                  {item.brand && <p className="text-xs text-[#565959]">{item.brand}</p>}
                  <Link href={item.slug ? `/products/${item.slug}` : '#'} className="line-clamp-2 text-sm font-semibold leading-snug hover:text-[#6A35A8] hover:underline">
                    {item.title}
                  </Link>
                  {(item.reviewCount || 0) > 0 && (
                    <p className="flex items-center gap-1 text-xs text-[#565959]">
                      <Star className="h-3.5 w-3.5 fill-[#FFA41C] text-[#FFA41C]" aria-hidden="true" />
                      {Number(item.rating).toFixed(1)} ({item.reviewCount})
                    </p>
                  )}
                  <p className="text-sm">
                    <span className="text-base font-semibold tabular-nums">{formatINR(price)}</span>
                    {mrp > price && (
                      <>
                        <span className="ml-2 text-xs text-[#565959] line-through">{formatINR(mrp)}</span>
                        <span className="ml-1 text-xs font-medium text-[#B12704]">{Math.round(((mrp - price) / mrp) * 100)}% off</span>
                      </>
                    )}
                  </p>
                  <p className={`text-xs font-medium ${item.inStock ? 'text-[#067D62]' : 'text-[#B12704]'}`}>{item.inStock ? 'In stock' : 'Out of stock'}</p>

                  {variants.length > 1 && item.inStock && (
                    <div>
                      <label htmlFor={`wl-variant-${item.id}`} className="sr-only">
                        Choose an option for {item.title}
                      </label>
                      <select
                        id={`wl-variant-${item.id}`}
                        value={chosen[item.id] || ''}
                        onChange={(e) => setChosen((prev) => ({ ...prev, [item.id]: e.target.value }))}
                        className="w-full rounded-lg border border-[#D5D9D9] bg-white px-3 py-2 text-sm focus:border-[#6A35A8] focus:outline-none focus:ring-1 focus:ring-[#6A35A8]"
                      >
                        <option value="">Choose size or option</option>
                        {variants.map((v) => (
                          <option key={v.id} value={v.id} disabled={!v.inStock}>
                            {variantLabel(v)}
                            {v.inStock ? '' : ' (out of stock)'}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="mt-auto flex items-center gap-2 pt-2">
                    {item.inStock ? (
                      <button
                        type="button"
                        onClick={() => addToCart(item)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-[#FCD200] bg-[#FFD814] px-4 py-2 text-sm font-semibold hover:bg-[#F7CA00]"
                      >
                        <ShoppingCart className="h-4 w-4" aria-hidden="true" />
                        Add to cart
                      </button>
                    ) : (
                      <Link
                        href={item.slug ? `/products/${item.slug}` : '/products'}
                        className="inline-flex flex-1 items-center justify-center rounded-full border border-[#D5D9D9] bg-white px-4 py-2 text-sm font-semibold hover:bg-[#F7F8F8]"
                      >
                        View product
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => remove(item)}
                      className="grid h-9 w-9 place-items-center rounded-full border border-[#D5D9D9] text-[#565959] hover:text-[#B12704]"
                      aria-label={`Remove ${item.title} from wishlist`}
                      title="Remove"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {toast && (
        <div
          role="status"
          className={`fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full px-4 py-2.5 text-sm font-medium text-white shadow-lg ${toast.error ? 'bg-rose-700' : 'bg-[#0F1111]'}`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
