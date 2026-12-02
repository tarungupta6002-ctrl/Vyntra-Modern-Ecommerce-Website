'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Heart, ImageOff, Minus, Package, Plus, ShoppingBag, Tag, Trash2 } from 'lucide-react';
import { useCartStore } from '@/store/cart-store';
import { useWishlistStore, WishlistAuthError } from '@/store/wishlist-store';
import { useCartTotals, FIRST_ORDER_COUPON, PACKAGING_FEE, COD_FEE } from '@/hooks/use-cart-totals';
import { formatINR } from '@/lib/utils';
import { CometSpinner } from '@/components/ui/loading-spinner';
import { DEFAULT_RETURN_WINDOW_DAYS } from '@/lib/policy-constants';
import type { CartItem } from '@/types';

/** Full cart: items by seller, quantities, save for later, coupon and the order total. */
export default function CartPage() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const { updateQuantity, removeItem, syncWithDatabase } = useCartStore();
  const addToWishlist = useWishlistStore((s) => s.addItem);
  const t = useCartTotals();
  const [codeInput, setCodeInput] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
    syncWithDatabase();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  // Each seller ships their items as a separate package.
  const groups = useMemo(() => {
    const map = new Map<string, { name: string; handlingDays: number; items: CartItem[] }>();
    for (const item of t.items) {
      const key = item.vendorId || item.vendorName || 'seller';
      if (!map.has(key)) map.set(key, { name: item.vendorName || 'Seller', handlingDays: 0, items: [] });
      const g = map.get(key)!;
      g.handlingDays = Math.max(g.handlingDays, item.handlingDays || 0);
      g.items.push(item);
    }
    return Array.from(map.values());
  }, [t.items]);

  const soldOutCount = t.items.filter((i) => i.availableStock === 0 || i.inStock === false).length;

  const saveForLater = async (item: CartItem) => {
    try {
      await addToWishlist({
        id: item.productId || item.id,
        productId: item.productId || item.id,
        slug: item.slug,
        title: item.title,
        subtitle: [item.size, item.color].filter(Boolean).join(' · '),
        brand: item.brand,
        price: item.price,
        originalPrice: item.originalPrice || item.price,
        image: item.image,
        inStock: item.availableStock !== 0 && item.inStock !== false,
        boardIds: ['all'],
        selectedSize: item.size || undefined,
      } as any);
      await removeItem(item.id);
      notify('Moved to your wishlist');
    } catch (err) {
      // Sign-in errors open the sign-in dialog from the store.
      if (!(err instanceof WishlistAuthError)) notify('Could not move it to your wishlist.');
    }
  };

  const applyTyped = async () => {
    if (await t.applyCode(codeInput)) {
      setCodeInput('');
      notify(`${FIRST_ORDER_COUPON.code} applied`);
    }
  };

  if (!mounted) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3" aria-live="polite">
        <CometSpinner className="h-12 w-12" decorative />
        <p className="text-sm text-[#565959]">Loading your cart…</p>
      </div>
    );
  }

  if (t.items.length === 0) {
    return (
      <div className="mx-auto flex min-h-[55vh] max-w-md flex-col items-center justify-center gap-3 px-6 text-center text-[#0F1111]">
        <span className="grid h-16 w-16 place-items-center rounded-full bg-[#F7F8F8]">
          <ShoppingBag className="h-7 w-7 text-[#565959]" aria-hidden="true" />
        </span>
        <h1 className="text-2xl font-semibold">Your cart is empty</h1>
        <p className="text-sm text-[#565959]">Add products from any section and they’ll show up here.</p>
        <div className="mt-3 flex gap-3">
          <Link href="/products" className="inline-flex h-11 items-center rounded-full bg-[#FFD814] px-6 text-sm font-semibold hover:bg-[#F7CA00]">
            Start shopping
          </Link>
          <Link href="/account?tab=wishlist" className="inline-flex h-11 items-center rounded-full px-6 text-sm font-semibold ring-1 ring-[#D5D9D9] hover:bg-[#F7F8F8]">
            Your wishlist
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FCFAFE] text-[#0F1111]">
      <div className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6">
        <h1 className="text-3xl font-semibold tracking-tight">Cart</h1>
        <p className="mt-1 text-sm text-[#565959]">
          {t.itemCount} {t.itemCount === 1 ? 'item' : 'items'}
          {groups.length > 1 && ` from ${groups.length} sellers, delivered in ${groups.length} packages`}
        </p>

        <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-12">
          {/* Items */}
          <div className="space-y-8 lg:col-span-8">
            {soldOutCount > 0 && (
              <p className="rounded-2xl bg-[#B12704]/10 px-4 py-3 text-sm text-[#B12704]">
                {soldOutCount === 1 ? '1 item is' : `${soldOutCount} items are`} out of stock. Remove {soldOutCount === 1 ? 'it' : 'them'} or save for later to check out.
              </p>
            )}

            {groups.map((g, gi) => (
              <section key={gi} aria-label={`Items sold by ${g.name}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#E3E6E6] pb-3">
                  <h2 className="flex items-center gap-2 text-sm font-semibold">
                    <Package className="h-4 w-4 text-[#565959]" aria-hidden="true" />
                    Sold by {g.name}
                  </h2>
                  <p className="text-xs text-[#565959]">
                    {g.handlingDays > 0
                      ? `Usually dispatched within ${g.handlingDays} business ${g.handlingDays === 1 ? 'day' : 'days'}`
                      : 'Free delivery'}
                  </p>
                </div>

                <ul className="divide-y divide-[#E3E6E6]">
                  {g.items.map((item) => {
                    const mrp = Math.max(item.originalPrice || 0, item.price);
                    const off = mrp > item.price ? Math.round(((mrp - item.price) / mrp) * 100) : 0;
                    const soldOut = item.availableStock === 0 || item.inStock === false;
                    const low = !soldOut && item.availableStock !== undefined && item.availableStock <= 5;
                    const maxed = item.availableStock !== undefined && item.quantity >= item.availableStock;
                    const href = item.slug ? `/products/${item.slug}` : '#';
                    return (
                      <li key={item.id} className="flex gap-4 py-5 sm:gap-6">
                        <Link href={href} className="relative h-32 w-28 shrink-0 overflow-hidden rounded-2xl bg-[#F7F8F8] sm:h-36 sm:w-32">
                          {item.image ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={item.image} alt="" className={`h-full w-full object-contain p-2 mix-blend-multiply ${soldOut ? 'opacity-50' : ''}`} />
                          ) : (
                            <ImageOff className="absolute inset-0 m-auto h-6 w-6 text-[#8A8F8F]" aria-hidden="true" />
                          )}
                        </Link>

                        <div className="flex min-w-0 flex-1 flex-col">
                          <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                            <div className="min-w-0">
                              {item.brand && <p className="text-xs text-[#565959]">{item.brand}</p>}
                              <Link href={href} className="line-clamp-2 text-[15px] font-medium leading-snug hover:text-[#6A35A8] hover:underline">
                                {item.title}
                              </Link>
                              <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-[#565959]">
                                {item.size && <span>Size: <span className="text-[#0F1111]">{item.size}</span></span>}
                                {item.color && <span>Colour: <span className="text-[#0F1111]">{item.color}</span></span>}
                              </p>
                              <p className={`mt-1 text-xs font-medium ${soldOut || low ? 'text-[#B12704]' : 'text-[#067D62]'}`}>
                                {soldOut ? 'Out of stock' : low ? `Only ${item.availableStock} left` : 'In stock'}
                              </p>
                            </div>
                            <div className="shrink-0 sm:text-right">
                              <p className="text-base font-semibold tabular-nums">{formatINR(item.price * item.quantity)}</p>
                              {off > 0 && (
                                <p className="text-xs text-[#565959]">
                                  <span className="line-through tabular-nums">{formatINR(mrp * item.quantity)}</span>{' '}
                                  <span className="font-medium text-[#CC0C39]">{off}% off</span>
                                </p>
                              )}
                              {item.quantity > 1 && <p className="text-xs text-[#565959]">{formatINR(item.price)} each</p>}
                            </div>
                          </div>

                          <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-2 pt-3 text-sm">
                            <div className="flex items-center rounded-full ring-1 ring-[#D5D9D9]" role="group" aria-label={`Quantity of ${item.title}`}>
                              <button
                                type="button"
                                onClick={() => updateQuantity(item.id, item.quantity - 1)}
                                aria-label={item.quantity === 1 ? 'Remove' : 'Decrease quantity'}
                                className="grid h-9 w-9 place-items-center rounded-full"
                              >
                                {item.quantity === 1 ? <Trash2 className="h-4 w-4" /> : <Minus className="h-4 w-4" />}
                              </button>
                              <span className="w-7 text-center font-semibold tabular-nums">{item.quantity}</span>
                              <button
                                type="button"
                                onClick={() => updateQuantity(item.id, item.quantity + 1)}
                                disabled={maxed || soldOut}
                                aria-label="Increase quantity"
                                title={maxed ? 'No more in stock' : undefined}
                                className="grid h-9 w-9 place-items-center rounded-full disabled:text-[#C7C9C9]"
                              >
                                <Plus className="h-4 w-4" />
                              </button>
                            </div>
                            <button type="button" onClick={() => saveForLater(item)} className="inline-flex items-center gap-1.5 font-medium text-[#6A35A8] hover:underline">
                              <Heart className="h-4 w-4" aria-hidden="true" />
                              Save for later
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                removeItem(item.id);
                                notify('Removed from cart');
                              }}
                              className="inline-flex items-center gap-1.5 font-medium text-[#565959] hover:text-[#B12704] hover:underline"
                            >
                              <Trash2 className="h-4 w-4" aria-hidden="true" />
                              Remove
                            </button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>

          {/* Summary */}
          <aside className="lg:col-span-4">
            <div className="space-y-5 rounded-3xl border border-[#E3E6E6] p-6 lg:sticky lg:top-[calc(var(--header-h,108px)+16px)]">
              <h2 className="text-lg font-semibold">Order summary</h2>

              {/* Coupon */}
              {t.couponCode ? (
                <div className="flex items-center justify-between rounded-2xl bg-[#067D62]/10 px-4 py-3 text-sm">
                  <span className="flex items-center gap-2">
                    <Tag className="h-4 w-4 text-[#067D62]" aria-hidden="true" />
                    <span>
                      <span className="font-semibold">{t.couponCode}</span>{' '}
                      {t.couponIdle ? `applies from ${formatINR(FIRST_ORDER_COUPON.minSubtotal)}` : `saves ${formatINR(t.couponDiscount)}`}
                    </span>
                  </span>
                  <button type="button" onClick={t.removeCoupon} className="text-xs font-semibold text-[#565959] hover:underline">
                    Remove
                  </button>
                </div>
              ) : t.eligibilityKnown && t.isFirstOrder !== false ? (
                <div className="space-y-2">
                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      applyTyped();
                    }}
                  >
                    <label htmlFor="coupon" className="sr-only">
                      Coupon code
                    </label>
                    <input
                      id="coupon"
                      value={codeInput}
                      onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                      placeholder="Coupon code"
                      autoComplete="off"
                      className="h-11 min-w-0 flex-1 rounded-full bg-[#F7F8F8] px-4 text-sm uppercase tracking-wide outline-none ring-1 ring-transparent focus:bg-white focus:ring-[#6A35A8]"
                    />
                    <button type="submit" disabled={t.applying} className="h-11 rounded-full px-5 text-sm font-semibold ring-1 ring-[#D5D9D9] hover:bg-[#F7F8F8] disabled:opacity-60">
                      Apply
                    </button>
                  </form>
                  {t.couponError && <p className="text-xs text-[#B12704]">{t.couponError}</p>}
                  <p className="text-xs text-[#565959]">
                    First order? Use <span className="font-semibold text-[#0F1111]">{FIRST_ORDER_COUPON.code}</span> for {FIRST_ORDER_COUPON.percent}% off
                    orders of {formatINR(FIRST_ORDER_COUPON.minSubtotal)} or more (up to {formatINR(FIRST_ORDER_COUPON.maxDiscount)}).
                    {t.shortOfCoupon > 0 && ` Add ${formatINR(t.shortOfCoupon)} more to use it.`}
                  </p>
                </div>
              ) : null}

              <dl className="space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-[#565959]">Items ({t.itemCount})</dt>
                  <dd className="tabular-nums">{formatINR(t.subtotal)}</dd>
                </div>
                {t.couponDiscount > 0 && (
                  <div className="flex justify-between text-[#067D62]">
                    <dt>Coupon ({t.couponCode})</dt>
                    <dd className="tabular-nums">−{formatINR(t.couponDiscount)}</dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt className="text-[#565959]">Delivery</dt>
                  <dd>Free</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#565959]">Packaging (once per order)</dt>
                  <dd className="tabular-nums">{formatINR(PACKAGING_FEE)}</dd>
                </div>
                <div className="flex justify-between border-t border-[#E3E6E6] pt-3 text-lg font-semibold">
                  <dt>Total</dt>
                  <dd className="tabular-nums">{formatINR(t.total)}</dd>
                </div>
              </dl>
              {t.mrpSavings + t.couponDiscount > 0 && (
                <p className="text-sm text-[#067D62]">
                  You save {formatINR(t.mrpSavings + t.couponDiscount)} ({formatINR(t.mrpTotal)} M.R.P.{t.couponDiscount > 0 ? ' plus coupon' : ''})
                </p>
              )}

              <button
                type="button"
                onClick={() => router.push('/checkout')}
                disabled={soldOutCount > 0}
                className="h-12 w-full rounded-full bg-[#FFD814] text-sm font-semibold transition hover:bg-[#F7CA00] active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-[#F0F2F2] disabled:text-[#8A8F8F]"
              >
                Check out
              </button>

              <ul className="space-y-1.5 border-t border-[#E3E6E6] pt-4 text-xs text-[#565959]">
                <li>Pay online with UPI, cards or net banking, or choose Cash on Delivery (+{formatINR(COD_FEE)}).</li>
                <li>{DEFAULT_RETURN_WINDOW_DAYS}-day returns on eligible items.</li>
              </ul>
              <Link href="/products" className="block text-center text-sm font-medium text-[#6A35A8] hover:underline">
                Continue shopping
              </Link>
            </div>
          </aside>
        </div>
      </div>

      {toast && (
        <div role="status" className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#0F1111] px-5 py-2.5 text-sm font-medium text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
