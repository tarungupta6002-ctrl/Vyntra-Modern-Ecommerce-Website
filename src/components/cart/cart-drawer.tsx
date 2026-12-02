'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ImageOff, Minus, Plus, ShoppingBag, Tag, Trash2, X } from 'lucide-react';
import { useCartStore } from '@/store/cart-store';
import { useCartTotals, FIRST_ORDER_COUPON, PACKAGING_FEE } from '@/hooks/use-cart-totals';
import { formatINR } from '@/lib/utils';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Slide-in cart: items, quantities, the first-order coupon and the amount to pay. */
export function CartDrawer() {
  const router = useRouter();
  const { isOpen, closeCart, updateQuantity, removeItem } = useCartStore();
  const t = useCartTotals();
  const [leaving, setLeaving] = useState(false);
  const panelRef = useRef<HTMLElement | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  const dismiss = () => {
    setLeaving(true);
    setTimeout(() => {
      setLeaving(false);
      closeCart();
    }, 220);
  };

  // Esc closes, Tab stays inside, focus returns to where it was.
  useEffect(() => {
    if (!isOpen) return;
    previousFocus.current = document.activeElement as HTMLElement | null;
    document.body.style.overflow = 'hidden';
    const timer = setTimeout(() => panelRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus(), 50);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        dismiss();
        return;
      }
      if (e.key !== 'Tab' || !panelRef.current) return;
      const els = panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE);
      if (els.length === 0) return e.preventDefault();
      const first = els[0];
      const last = els[els.length - 1];
      const inside = panelRef.current.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      previousFocus.current?.focus?.();
    };
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isOpen) return null;

  const go = (href: string) => {
    dismiss();
    router.push(href);
  };
  const canOfferCoupon = !t.couponCode && t.eligibilityKnown && t.isFirstOrder !== false && t.items.length > 0;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="cart-drawer-heading">
      <div
        aria-hidden="true"
        onClick={dismiss}
        className={`absolute inset-0 bg-black/40 transition-opacity duration-200 ${leaving ? 'opacity-0' : 'opacity-100'}`}
      />

      <aside
        ref={panelRef}
        className={`relative flex h-full w-full max-w-[440px] flex-col bg-white text-[#0F1111] shadow-2xl transition-transform duration-200 ease-out motion-reduce:transition-none ${
          leaving ? 'translate-x-full' : 'translate-x-0'
        }`}
      >
        <header className="flex items-center justify-between border-b border-[#E3E6E6] px-5 py-4">
          <h2 id="cart-drawer-heading" className="text-lg font-semibold">
            Cart{' '}
            {t.itemCount > 0 && (
              <span className="text-sm font-normal text-[#565959]">
                ({t.itemCount} {t.itemCount === 1 ? 'item' : 'items'})
              </span>
            )}
          </h2>
          <button type="button" onClick={dismiss} aria-label="Close cart" className="grid h-9 w-9 place-items-center rounded-full hover:bg-[#F7F8F8]">
            <X className="h-5 w-5" />
          </button>
        </header>

        {t.items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
            <span className="grid h-14 w-14 place-items-center rounded-full bg-[#F7F8F8]">
              <ShoppingBag className="h-6 w-6 text-[#565959]" aria-hidden="true" />
            </span>
            <p className="text-base font-semibold">Your cart is empty</p>
            <p className="text-sm text-[#565959]">Products you add will show up here.</p>
            <button
              type="button"
              onClick={() => go('/products')}
              className="mt-2 h-11 rounded-full bg-[#FFD814] px-6 text-sm font-semibold hover:bg-[#F7CA00]"
            >
              Start shopping
            </button>
          </div>
        ) : (
          <>
            <ul className="flex-1 divide-y divide-[#E3E6E6] overflow-y-auto px-5">
              {t.items.map((item) => {
                const mrp = Math.max(item.originalPrice || 0, item.price);
                const maxed = item.availableStock !== undefined && item.quantity >= item.availableStock;
                const soldOut = item.availableStock === 0 || item.inStock === false;
                const options = [item.size, item.color].filter(Boolean).join(' · ');
                return (
                  <li key={item.id} className="flex gap-4 py-4">
                    <Link
                      href={item.slug ? `/products/${item.slug}` : '#'}
                      onClick={dismiss}
                      className="relative h-24 w-20 shrink-0 overflow-hidden rounded-xl bg-[#F7F8F8]"
                    >
                      {item.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={item.image} alt="" className="h-full w-full object-contain p-1.5 mix-blend-multiply" />
                      ) : (
                        <ImageOff className="absolute inset-0 m-auto h-5 w-5 text-[#8A8F8F]" aria-hidden="true" />
                      )}
                    </Link>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          {item.brand && <p className="text-xs text-[#565959]">{item.brand}</p>}
                          <p className="line-clamp-2 text-sm font-medium leading-snug">{item.title}</p>
                          {options && <p className="mt-0.5 text-xs text-[#565959]">{options}</p>}
                          {soldOut && <p className="mt-0.5 text-xs font-medium text-[#B12704]">Out of stock, remove to check out</p>}
                        </div>
                        <button
                          type="button"
                          onClick={() => removeItem(item.id)}
                          aria-label={`Remove ${item.title}`}
                          className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[#565959] hover:bg-[#F7F8F8] hover:text-[#B12704]"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="mt-auto flex items-center justify-between pt-2">
                        <div className="flex items-center rounded-full ring-1 ring-[#D5D9D9]" role="group" aria-label={`Quantity of ${item.title}`}>
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.id, item.quantity - 1)}
                            aria-label={item.quantity === 1 ? 'Remove' : 'Decrease quantity'}
                            className="grid h-8 w-8 place-items-center rounded-full"
                          >
                            {item.quantity === 1 ? <Trash2 className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
                          </button>
                          <span className="w-6 text-center text-sm font-semibold tabular-nums">{item.quantity}</span>
                          <button
                            type="button"
                            onClick={() => updateQuantity(item.id, item.quantity + 1)}
                            disabled={maxed}
                            aria-label="Increase quantity"
                            title={maxed ? 'No more in stock' : undefined}
                            className="grid h-8 w-8 place-items-center rounded-full disabled:text-[#C7C9C9]"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-semibold tabular-nums">{formatINR(item.price * item.quantity)}</p>
                          {mrp > item.price && <p className="text-xs text-[#565959] line-through tabular-nums">{formatINR(mrp * item.quantity)}</p>}
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            <footer className="space-y-4 border-t border-[#E3E6E6] px-5 py-4">
              {/* First-order coupon */}
              {t.couponCode ? (
                <div className="flex items-center justify-between rounded-2xl bg-[#067D62]/10 px-4 py-2.5 text-sm">
                  <span className="flex items-center gap-2">
                    <Tag className="h-4 w-4 text-[#067D62]" aria-hidden="true" />
                    <span>
                      <span className="font-semibold">{t.couponCode}</span>{' '}
                      {t.couponIdle
                        ? `applies from ${formatINR(FIRST_ORDER_COUPON.minSubtotal)}`
                        : `saves ${formatINR(t.couponDiscount)}`}
                    </span>
                  </span>
                  <button type="button" onClick={t.removeCoupon} className="text-xs font-semibold text-[#565959] hover:underline">
                    Remove
                  </button>
                </div>
              ) : canOfferCoupon ? (
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#F7F8F8] px-4 py-2.5 text-sm">
                  <span className="flex items-center gap-2">
                    <Tag className="h-4 w-4 shrink-0 text-[#565959]" aria-hidden="true" />
                    {t.shortOfCoupon > 0 ? (
                      <span>
                        Add {formatINR(t.shortOfCoupon)} more for {FIRST_ORDER_COUPON.percent}% off your first order
                      </span>
                    ) : (
                      <span>
                        First order? <span className="font-semibold">{FIRST_ORDER_COUPON.code}</span> gives {FIRST_ORDER_COUPON.percent}% off
                      </span>
                    )}
                  </span>
                  {t.shortOfCoupon === 0 && (
                    <button
                      type="button"
                      disabled={t.applying}
                      onClick={() => t.applyCode(FIRST_ORDER_COUPON.code)}
                      className="shrink-0 text-sm font-semibold text-[#6A35A8] hover:underline"
                    >
                      Apply
                    </button>
                  )}
                </div>
              ) : null}
              {t.couponError && <p className="text-xs text-[#B12704]">{t.couponError}</p>}

              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-[#565959]">Items</dt>
                  <dd className="tabular-nums">{formatINR(t.subtotal)}</dd>
                </div>
                {t.couponDiscount > 0 && (
                  <div className="flex justify-between text-[#067D62]">
                    <dt>Coupon</dt>
                    <dd className="tabular-nums">−{formatINR(t.couponDiscount)}</dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt className="text-[#565959]">Delivery</dt>
                  <dd>Free</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#565959]">Packaging</dt>
                  <dd className="tabular-nums">{formatINR(PACKAGING_FEE)}</dd>
                </div>
                <div className="flex justify-between border-t border-[#E3E6E6] pt-2 text-base font-semibold">
                  <dt>Total</dt>
                  <dd className="tabular-nums">{formatINR(t.total)}</dd>
                </div>
              </dl>
              {t.mrpSavings + t.couponDiscount > 0 && (
                <p className="text-xs text-[#067D62]">You save {formatINR(t.mrpSavings + t.couponDiscount)} on M.R.P.{t.couponDiscount > 0 ? ' and coupon' : ''}</p>
              )}
              <p className="text-xs text-[#565959]">Cash on Delivery adds ₹49, chosen at checkout.</p>

              <button
                type="button"
                onClick={() => go('/checkout')}
                disabled={t.items.some((i) => i.availableStock === 0 || i.inStock === false)}
                className="h-12 w-full rounded-full bg-[#FFD814] text-sm font-semibold transition hover:bg-[#F7CA00] active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-[#F0F2F2] disabled:text-[#8A8F8F]"
              >
                Check out · {formatINR(t.total)}
              </button>
              <button type="button" onClick={() => go('/cart')} className="w-full text-center text-sm font-medium text-[#6A35A8] hover:underline">
                View full cart
              </button>
            </footer>
          </>
        )}
      </aside>
    </div>
  );
}
