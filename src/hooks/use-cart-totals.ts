'use client';

import { useCallback, useEffect, useState } from 'react';
import { useCartStore } from '@/store/cart-store';

/** Checkout money rules. The server (lib/checkout-calculator.ts) applies the same numbers. */
export const PACKAGING_FEE = 49;
export const COD_FEE = 49;
export const FIRST_ORDER_COUPON = {
  code: 'VYNTRAFIRST',
  percent: 10,
  maxDiscount: 1000,
  minSubtotal: 1499,
} as const;

/** 10% of the subtotal, at most ₹1,000, only from ₹1,499. */
export function firstOrderDiscount(subtotal: number): number {
  if (subtotal < FIRST_ORDER_COUPON.minSubtotal) return 0;
  return Math.min(Math.round((subtotal * FIRST_ORDER_COUPON.percent) / 100), FIRST_ORDER_COUPON.maxDiscount);
}

let eligibilityCache: Promise<boolean | null> | null = null;
/** Whether the signed-in shopper has no earlier (non-cancelled) orders. Null when unknown. */
function fetchFirstOrder(): Promise<boolean | null> {
  if (!eligibilityCache) {
    eligibilityCache = fetch('/api/coupons/validate')
      .then((r) => r.json())
      .then((j) => (j?.success ? Boolean(j.data?.isFirstOrder) : null))
      .catch(() => null)
      .finally(() => setTimeout(() => (eligibilityCache = null), 30_000));
  }
  return eligibilityCache;
}

/**
 * Cart money in one place for the cart drawer and the cart page: subtotal, M.R.P. savings, the
 * first-order coupon and the packaging fee (the COD fee is added on the checkout page).
 */
export function useCartTotals() {
  const { items, couponCode, isCouponApplied, applyCoupon, removeCoupon } = useCartStore();
  const [isFirstOrder, setIsFirstOrder] = useState<boolean | null>(null);
  // False while the first-order check is still running: the coupon box waits for it instead of flashing.
  const [eligibilityKnown, setEligibilityKnown] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchFirstOrder().then((v) => {
      if (!alive) return;
      setIsFirstOrder(v);
      setEligibilityKnown(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  // A shopper with earlier orders can't keep the first-order coupon.
  useEffect(() => {
    if (isFirstOrder === false && isCouponApplied) removeCoupon();
  }, [isFirstOrder, isCouponApplied, removeCoupon]);

  const itemCount = items.reduce((n, i) => n + i.quantity, 0);
  const subtotal = items.reduce((n, i) => n + i.price * i.quantity, 0);
  const mrpTotal = items.reduce((n, i) => n + Math.max(i.originalPrice || 0, i.price) * i.quantity, 0);
  const mrpSavings = Math.max(0, mrpTotal - subtotal);

  const couponActive = isCouponApplied && couponCode === FIRST_ORDER_COUPON.code && isFirstOrder !== false;
  const couponDiscount = couponActive ? firstOrderDiscount(subtotal) : 0;
  const packagingFee = items.length > 0 ? PACKAGING_FEE : 0;
  const total = Math.max(0, subtotal - couponDiscount + packagingFee);
  const shortOfCoupon = Math.max(0, FIRST_ORDER_COUPON.minSubtotal - subtotal);

  const [couponError, setCouponError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);

  /** Checks the code with the server, then applies it. Returns true when applied. */
  const applyCode = useCallback(
    async (raw: string): Promise<boolean> => {
      const code = raw.trim().toUpperCase();
      setCouponError(null);
      if (!code) {
        setCouponError('Enter a coupon code.');
        return false;
      }
      if (code !== FIRST_ORDER_COUPON.code) {
        setCouponError(`"${code}" isn't a valid code.`);
        return false;
      }
      setApplying(true);
      try {
        const res = await fetch('/api/coupons/validate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ couponCode: code, subtotal }),
        });
        const json = await res.json().catch(() => null);
        if (!json?.success) {
          setCouponError(json?.error?.message || 'This coupon can’t be used on this order.');
          return false;
        }
        applyCoupon(code);
        return true;
      } catch {
        setCouponError('Could not check the coupon. Try again.');
        return false;
      } finally {
        setApplying(false);
      }
    },
    [subtotal, applyCoupon]
  );

  return {
    items,
    itemCount,
    subtotal,
    mrpTotal,
    mrpSavings,
    couponCode: couponActive ? couponCode : null,
    couponDiscount,
    /** Applied but the subtotal is now under ₹1,499, so it gives nothing yet. */
    couponIdle: couponActive && couponDiscount === 0,
    packagingFee,
    total,
    isFirstOrder,
    eligibilityKnown,
    shortOfCoupon,
    applyCode,
    removeCoupon: () => {
      setCouponError(null);
      removeCoupon();
    },
    couponError,
    applying,
  };
}
