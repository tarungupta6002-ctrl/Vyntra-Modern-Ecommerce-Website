'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Banknote,
  Building,
  Check,
  CreditCard,
  ImageOff,
  Lock,
  Package,
  Plus,
  ShoppingBag,
  Smartphone,
  Tag,
  X,
} from 'lucide-react';
import { useCartStore } from '@/store/cart-store';
import { useAddressStore, Address as SavedAddress, PINCODE_DIRECTORY } from '@/store/address-store';
import { createClient } from '@/lib/supabase/client';
import { CartItem } from '@/types';
import { formatINR } from '@/lib/utils';
import { CheckoutTrustBanner } from '@/components/cart/checkout-trust-banner';
import { COD_FEE, FIRST_ORDER_COUPON, PACKAGING_FEE, firstOrderDiscount } from '@/hooks/use-cart-totals';

import { CometSpinner } from '@/components/ui/loading-spinner';
// Shared singleton promise to prevent concurrent duplicate Razorpay script injections
let razorpayLoadingPromise: Promise<boolean> | null = null;

export default function CheckoutPage() {
  const router = useRouter();
  const checkoutAttempt = React.useRef<{ fingerprint: string; key: string } | null>(null);
  const [mounted, setMounted] = useState(false);

  const {
    items,
    getSubtotal,
    getTotalSavings,
    getTotalItems,
    couponCode,
    isCouponApplied,
    removeCoupon,
    applyCoupon,
    syncWithDatabase,
  } = useCartStore();

  // Saved Addresses State from Central Store
  const {
    addresses: allAddresses,
    selectedAddressId,
    setSelectedAddressId,
    addAddress,
    fetchAddresses,
  } = useAddressStore();
  // A pincode picked in the header ("pin-…") is only a location, not an address to deliver to.
  const savedAddresses = allAddresses.filter((a) => !a.id.startsWith('pin-'));
  const [addressDrawerOpen, setAddressDrawerOpen] = useState(false);
  const [isAddingNewAddress, setIsAddingNewAddress] = useState(false);
  const [isFirstOrder, setIsFirstOrder] = useState<boolean | null>(null);
  // False while the first-order check is still running: the coupon offer waits for it instead of flashing.
  const [eligibilityKnown, setEligibilityKnown] = useState(false);

  useEffect(() => {
    async function checkEligibility() {
      try {
        const res = await fetch('/api/coupons/validate');
        const json = await res.json();
        if (json.success && json.data) {
          setIsFirstOrder(json.data.isFirstOrder);
          if (!json.data.isFirstOrder && isCouponApplied) {
            removeCoupon();
          }
        }
      } catch (e) {
      // Unknown: the server still checks the coupon when the order is placed.
      } finally {
        setEligibilityKnown(true);
      }
    }
    checkEligibility();
  }, [isCouponApplied, removeCoupon]);

  // New Address Form State
  const [newAddressForm, setNewAddressForm] = useState({
    name: '',
    phone: '',
    pincode: '',
    city: '',
    state: '',
    flat: '',
    area: '',
    landmark: '',
    type: 'Home' as 'Home' | 'Work',
    isDefault: false,
  });


  // Payment Method: 'upi' | 'card' | 'netbanking' | 'cod'
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'card' | 'netbanking' | 'cod'>('upi');


  // Payment Form Sub-states
  const [userEmail, setUserEmail] = useState('');
  const [userPhone, setUserPhone] = useState('');


  // Razorpay Gateway & Order Submission States
  const [isProcessing, setIsProcessing] = useState(false);
  // Where an online payment is: the Razorpay window opening, us checking it, or us creating the order.
  const [payStage, setPayStage] = useState<'opening' | 'verifying' | 'placing'>('opening');
  // Shown on the page after a payment attempt that did not go through (the Razorpay window may be closed by then).
  const [paymentNotice, setPaymentNotice] = useState<{ reason: string; tip: string | null } | null>(null);
  const [isOrderPlaced, setIsOrderPlaced] = useState(false);
  const isOrderPlacedRef = React.useRef(false);

  // Toast State
  const [toast, setToast] = useState<{ show: boolean; message: string; type?: 'success' | 'error' | 'info' }>({
    show: false,
    message: '',
  });

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => {
      setToast((prev) => ({ ...prev, show: false }));
    }, 3000);
  };

  useEffect(() => {
    setMounted(true);
    syncWithDatabase();
    fetchAddresses();

    try {
      const supabase = createClient();
      supabase.auth.getSession().then(({ data: { session } }) => {
        if (!session?.user) {
          router.replace('/login?redirect=/checkout');
          return;
        }
        const u = session.user;
        const fullName = u.user_metadata?.full_name || u.email?.split('@')[0] || '';
        const phone = u.user_metadata?.phone || '';
        if (u.email) setUserEmail(u.email);
        if (phone) setUserPhone(phone);
        setNewAddressForm((prev) => ({
          ...prev,
          name: prev.name || fullName,
          phone: prev.phone || phone,
        }));
      });
    } catch (e) {}
  }, [syncWithDatabase, fetchAddresses]);

  // Multi-Seller / Multi-Vendor Shipment Grouping
  const sellerShipments = useMemo(() => {
    const groups: Record<
      string,
      {
        sellerName: string;
        items: CartItem[];
        itemCount: number;
        subtotal: number;
      }
    > = {};

    items.forEach((item) => {
      const seller = item.vendorName || 'Seller';
      if (!groups[seller]) {
        groups[seller] = { sellerName: seller, items: [], itemCount: 0, subtotal: 0 };
      }
      groups[seller].items.push(item);
      groups[seller].itemCount += item.quantity;
      groups[seller].subtotal += item.price * item.quantity;
    });

    return Object.values(groups);
  }, [items]);

  // Selected Active Address
  const activeAddress: SavedAddress | undefined =
    savedAddresses.find((a) => a.id === selectedAddressId) ||
    savedAddresses.find((a) => a.isDefault) ||
    savedAddresses[0];

  // Dynamic Financial Calculations from Cart Store
  const totalItems = mounted ? getTotalItems() : 0;
  const subtotal = mounted ? getSubtotal() : 0;
  const rawSavings = mounted ? getTotalSavings() : 0;
  const totalMRP = subtotal + rawSavings;

  // Coupon: only the first-order code exists (rules in hooks/use-cart-totals.ts)
  const couponDiscount = useMemo(() => {
    if (!isCouponApplied || !couponCode) return 0;
    if (isFirstOrder === false) return 0;
    return couponCode.toUpperCase() === FIRST_ORDER_COUPON.code ? firstOrderDiscount(subtotal) : 0;
  }, [isCouponApplied, couponCode, subtotal, isFirstOrder]);
  const packagingFee = totalItems > 0 ? PACKAGING_FEE : 0;
  const codFee = paymentMethod === 'cod' ? COD_FEE : 0;
  const rawPayable = Math.max(0, subtotal - couponDiscount + packagingFee + codFee);
  const finalPayable = Math.max(0, rawPayable);
  const totalSavings = rawSavings + couponDiscount;

  const handlePincodeChangeInCheckout = async (pinVal: string) => {
    const clean = pinVal.replace(/\D/g, '');
    setNewAddressForm((prev) => ({ ...prev, pincode: clean }));

    if (clean.length === 6) {
      if (PINCODE_DIRECTORY[clean]) {
        const info = PINCODE_DIRECTORY[clean];
        setNewAddressForm((prev) => ({
          ...prev,
          city: info.city,
          state: info.state,
          area: prev.area || info.areaHint || '',
        }));
        showToast(`Detected location: ${info.city}, ${info.state}`, 'info');
        return;
      }

      try {
        const res = await fetch(`https://api.postalpincode.in/pincode/${clean}`);
        const data = await res.json();
        if (Array.isArray(data) && data[0]?.Status === 'Success' && Array.isArray(data[0]?.PostOffice) && data[0].PostOffice.length > 0) {
          const po = data[0].PostOffice[0];
          const detectedCity = po.District || po.Block || po.Circle || po.Name;
          const detectedState = po.State;
          const detectedArea = po.Name;
          setNewAddressForm((prev) => ({
            ...prev,
            city: detectedCity,
            state: detectedState,
            area: prev.area || detectedArea || '',
          }));
          showToast(`Detected location: ${detectedCity}, ${detectedState}`, 'info');
        }
      } catch (err) {
        console.warn('[Checkout Pincode Lookup]:', err);
      }
    }
  };

  // Add / Save Address Handler
  const handleAddNewAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAddressForm.name || !newAddressForm.phone || !newAddressForm.pincode || !newAddressForm.flat || !newAddressForm.city || !newAddressForm.state) {
      showToast('Please fill all required address fields (*)', 'error');
      return;
    }

    try {
      const created = await addAddress({
        name: newAddressForm.name.trim(),
        phone: newAddressForm.phone.trim(),
        pincode: newAddressForm.pincode.trim(),
        flat: newAddressForm.flat.trim(),
        area: newAddressForm.area.trim(),
        landmark: newAddressForm.landmark.trim(),
        city: newAddressForm.city.trim(),
        state: newAddressForm.state.trim(),
        type: newAddressForm.type,
        isDefault: newAddressForm.isDefault || savedAddresses.length === 0,
      });

      setSelectedAddressId(created.id);
      setIsAddingNewAddress(false);
      setAddressDrawerOpen(false);
      showToast('New delivery address saved and selected!', 'success');
    } catch (err) {
      showToast('Failed to save address. Please try again.', 'error');
    }
  };

  // Real Checkout Execution for Phase 3 COD & Test Orders
  // Helper to load Razorpay Checkout script dynamically with singleton promise & DOM cleanup
  const loadRazorpayScript = (): Promise<boolean> => {
    if (typeof window === 'undefined') return Promise.resolve(false);
    if ((window as any).Razorpay) return Promise.resolve(true);
    if (razorpayLoadingPromise) return razorpayLoadingPromise;

    razorpayLoadingPromise = new Promise((resolve) => {
      const SCRIPT_ID = 'razorpay-checkout-sdk';
      const existingScript = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;

      if (existingScript) {
        if ((window as any).Razorpay) {
          return resolve(true);
        }
        existingScript.addEventListener('load', () => resolve(true), { once: true });
        existingScript.addEventListener('error', () => {
          existingScript.remove();
          razorpayLoadingPromise = null;
          resolve(false);
        }, { once: true });
        return;
      }

      const script = document.createElement('script');
      script.id = SCRIPT_ID;
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve(true);
      script.onerror = () => {
        script.remove();
        razorpayLoadingPromise = null;
        resolve(false);
      };
      document.body.appendChild(script);
    });

    return razorpayLoadingPromise;
  };

  const executeCheckout = async (
    chosenMethod: 'COD' | 'UPI' | 'CARD' | 'NETBANKING' = 'COD',
    razorpayData?: {
      razorpayOrderId: string;
      razorpayPaymentId: string;
      razorpaySignature: string;
    }
  ) => {
    // Prevent duplicate clicks/submissions
    if (isProcessing || isOrderPlacedRef.current) return;

    if (items.length === 0) {
      showToast('Your cart is empty. Please add items before checkout.', 'error');
      return;
    }

    if (!activeAddress) {
      showToast('Please add or select a delivery address before checkout.', 'error');
      setAddressDrawerOpen(true);
      setIsAddingNewAddress(true);
      return;
    }

    try {
      setIsProcessing(true);

      const shippingAddressPayload = {
        fullName: activeAddress.name,
        phone: activeAddress.phone,
        streetAddress: activeAddress.flat,
        locality: activeAddress.area || undefined,
        landmark: activeAddress.landmark || undefined,
        city: activeAddress.city,
        state: activeAddress.state,
        postalCode: activeAddress.pincode,
        addressType: (activeAddress.type === 'Work' ? 'WORK' : 'HOME') as 'HOME' | 'WORK' | 'OTHER',
      };

      const clientItems = items.map((i) => {
        return {
          productId: i.productId,
          variantId: i.variantId?.startsWith('var-') ? undefined : i.variantId,
          sellerOfferId: i.sellerOfferId,
          offerVariantId: i.offerVariantId,
          quantity: i.quantity,
          size: i.size || undefined,
          color: i.color || undefined,
        };
      });

      // Keep the key when retrying an uncertain network result; a changed basket is a new intent.
      const fingerprint = JSON.stringify({ clientItems, shippingAddressPayload, chosenMethod,
        coupon: isCouponApplied ? couponCode : '', paymentId: razorpayData?.razorpayPaymentId });
      if (checkoutAttempt.current?.fingerprint !== fingerprint) {
        checkoutAttempt.current = { fingerprint, key: crypto.randomUUID() };
      }
      const idempotencyKey = checkoutAttempt.current.key;

      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          paymentMethod: chosenMethod,
          addressId: activeAddress.id.startsWith('addr-') ? undefined : activeAddress.id,
          shippingAddress: shippingAddressPayload,
          couponCode: isCouponApplied ? couponCode : undefined,
          idempotencyKey,
          clientItems,
          razorpayOrderId: razorpayData?.razorpayOrderId,
          razorpayPaymentId: razorpayData?.razorpayPaymentId,
          razorpaySignature: razorpayData?.razorpaySignature,
        }),
      });

      const json = await res.json();

      if (json.success && json.data) {
        // Mark order as successfully placed BEFORE clearing cart to prevent "Your Bag is Empty" flash
        isOrderPlacedRef.current = true;
        setIsOrderPlaced(true);
        showToast('Order confirmed successfully!', 'success');

        // Clear local Zustand cart only after setting order success state
        await useCartStore.getState().clearCart();

        // Redirect directly to Order Confirmation page using router.replace
        const confirmationUrl = `/orders/confirmation?orderId=${encodeURIComponent(json.data.orderId)}&orderNumber=${encodeURIComponent(json.data.orderNumber)}`;
        router.replace(confirmationUrl);
      } else {
        const errorMsg = json.error?.message || 'Failed to place order. Please review your bag and try again.';
        showToast(errorMsg, 'error');
        // Refresh cart in case of out of stock or price changes
        syncWithDatabase();
      }
    } catch (err: any) {
      showToast('Network error during checkout. Please try again.', 'error');
    } finally {
      if (!isOrderPlacedRef.current) {
        setIsProcessing(false);
      }
    }
  };

  // Place Order / Razorpay Standard Web Checkout
  const handlePlaceOrder = async () => {
    if (isProcessing || isOrderPlacedRef.current) return;
    setPaymentNotice(null);

    if (items.length === 0) {
      showToast('Your cart is empty. Please add items before checkout.', 'error');
      return;
    }

    if (!activeAddress) {
      showToast('Please add or select a delivery address before checkout.', 'error');
      setAddressDrawerOpen(true);
      setIsAddingNewAddress(true);
      return;
    }

    // 1. Cash on Delivery (COD) Flow
    if (paymentMethod === 'cod') {
      executeCheckout('COD');
      return;
    }

    // 2. Online Payment via Razorpay Standard Checkout
    try {
      setPayStage('opening');
      setIsProcessing(true);
      showToast('Opening the payment window…', 'info');

      // Ensure SDK script is ready
      const isScriptLoaded = await loadRazorpayScript();
      if (!isScriptLoaded || !(window as any).Razorpay) {
        throw new Error('Could not load Razorpay payment window. Please check your internet connection.');
      }

      // Step 1: Create Razorpay Order via Backend API (Server authoritatively calculates amount)
      const chosenMethod: 'UPI' | 'CARD' | 'NETBANKING' =
        paymentMethod === 'upi' ? 'UPI' : paymentMethod === 'card' ? 'CARD' : 'NETBANKING';

      const clientItems = items.map((i) => {
        return {
          productId: i.productId,
          variantId: i.variantId?.startsWith('var-') ? undefined : i.variantId,
          sellerOfferId: i.sellerOfferId,
          offerVariantId: i.offerVariantId,
          quantity: i.quantity,
          size: i.size || undefined,
          color: i.color || undefined,
        };
      });

      const orderRes = await fetch('/api/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientItems,
          couponCode: isCouponApplied ? couponCode : undefined,
          notes: {
            customerName: activeAddress.name,
            customerPhone: activeAddress.phone,
            deliveryCity: activeAddress.city,
            pincode: activeAddress.pincode,
            method: chosenMethod,
          },
        }),
      });

      const orderData = await orderRes.json();
      if (!orderRes.ok || !orderData.success || !orderData.order_id) {
        throw new Error(orderData.error || 'Failed to initialize payment gateway order.');
      }

      const razorpayKey =
        orderData.key_id ||
        process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;

      if (!razorpayKey) {
        throw new Error('Razorpay public Key ID is missing from environment. Please configure NEXT_PUBLIC_RAZORPAY_KEY_ID.');
      }

      // Step 2: Open Official Razorpay Checkout Modal
      const rawPhone = activeAddress.phone || userPhone || '';
      const cleanPhone = rawPhone.replace(/\D/g, '').slice(-10);
      const customerEmail = userEmail || undefined;

      const prefillData: any = {
        name: activeAddress.name || undefined,
        contact: cleanPhone ? cleanPhone : undefined,
        email: customerEmail,
      };

      if (chosenMethod === 'UPI') {
        prefillData.method = 'upi';
      } else if (chosenMethod === 'CARD') {
        prefillData.method = 'card';
      } else if (chosenMethod === 'NETBANKING') {
        prefillData.method = 'netbanking';
      }

      const options = {
        key: razorpayKey,
        amount: orderData.amount,
        currency: orderData.currency || 'INR',
        name: 'VYNTRA',
        description: 'Vyntra order',
        order_id: orderData.order_id,
        prefill: prefillData,
        notes: {
          pincode: activeAddress.pincode,
          city: activeAddress.city,
          method: chosenMethod,
        },
        theme: {
          color: '#6A35A8',
        },
        modal: {
          confirm_close: true,
          ondismiss: function () {
            showToast('Payment window closed. Your bag is preserved.', 'info');
            setIsProcessing(false);
          },
        },
        handler: async function (response: any) {
          try {
            setPayStage('verifying');
            setIsProcessing(true);
            showToast('Verifying your payment…', 'info');

            // Step 3: Verify Payment Signature via Backend
            const verifyRes = await fetch('/api/verify-payment', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }),
            });

            const verifyData = await verifyRes.json();
            if (!verifyRes.ok || !verifyData.success) {
              throw new Error(verifyData.error || 'Payment signature verification failed.');
            }

            // Step 4: Finalize verified order in Prisma database
            setPayStage('placing');
            showToast('Payment verified. Placing your order…', 'success');
            await executeCheckout(chosenMethod, {
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            });
          } catch (verifyErr: any) {
            console.error('[Verification / Checkout error]:', verifyErr);
            showToast(verifyErr.message || 'Error confirming verified payment. Please contact support.', 'error');
            setIsProcessing(false);
          }
        },
      };

      const razorpayInstance = new (window as any).Razorpay(options);

      razorpayInstance.on('payment.failed', function (failedResponse: any) {
        console.error('[Razorpay payment failed]:', failedResponse.error);
        const reason = failedResponse.error?.description || 'Payment was declined by bank or UPI app.';
        // A limit on the amount is the one failure the shopper can work around right away.
        const tip = /maximum|exceed|limit/i.test(reason)
          ? 'This amount is above what the payment method allows in one payment. Try a different payment method, or order some of the items separately.'
          : null;
        setPaymentNotice({ reason, tip });
        showToast(`Payment failed: ${reason}`, 'error');
        setIsProcessing(false);
      });

      razorpayInstance.open();
    } catch (err: any) {
      console.error('[Razorpay checkout initiation error]:', err);
      showToast(err.message || 'Failed to open Razorpay payment gateway. Please try again.', 'error');
      setIsProcessing(false);
    }
  };

  // One-tap first-order coupon, checked by the server first (same rules as the cart).
  const applyFirstOrderCoupon = async () => {
    try {
      const res = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ couponCode: FIRST_ORDER_COUPON.code, subtotal }),
      });
      const json = await res.json().catch(() => null);
      if (!json?.success) {
        showToast(json?.error?.message || 'This coupon can’t be used on this order.', 'error');
        return;
      }
      applyCoupon(FIRST_ORDER_COUPON.code);
      showToast(`${FIRST_ORDER_COUPON.code} applied`, 'success');
    } catch {
      showToast('Could not check the coupon. Try again.', 'error');
    }
  };

  // Order placed: show progress while we move to the confirmation page (never the empty cart).
  if (isOrderPlaced) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-4 text-center text-[#0F1111]" aria-live="polite">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-[#067D62]/10">
          <Check className="h-7 w-7 text-[#067D62]" aria-hidden="true" />
        </span>
        <h1 className="text-xl font-semibold">Order placed</h1>
        <p className="text-sm text-[#565959]">Taking you to your order details…</p>
        <CometSpinner className="mt-2 h-12 w-12" decorative />
      </div>
    );
  }

  if (!mounted) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3" aria-live="polite">
        <CometSpinner className="h-12 w-12" decorative />
        <p className="text-sm text-[#565959]">Loading checkout…</p>
      </div>
    );
  }

  if (items.length === 0 && !isProcessing) {
    return (
      <div className="mx-auto flex min-h-[55vh] max-w-md flex-col items-center justify-center gap-3 px-6 text-center text-[#0F1111]">
        <span className="grid h-16 w-16 place-items-center rounded-full bg-[#F7F8F8]">
          <ShoppingBag className="h-7 w-7 text-[#565959]" aria-hidden="true" />
        </span>
        <h1 className="text-2xl font-semibold">Your cart is empty</h1>
        <p className="text-sm text-[#565959]">Add products to your cart, then come back here to place the order.</p>
        <Link href="/products" className="mt-3 inline-flex h-11 items-center rounded-full bg-[#FFD814] px-6 text-sm font-semibold hover:bg-[#F7CA00]">
          Start shopping
        </Link>
      </div>
    );
  }

  const soldOut = items.filter((i) => i.availableStock === 0 || i.inStock === false);
  const payLabel = isOrderPlaced
    ? 'Confirming order…'
    : isProcessing
    ? paymentMethod === 'cod' || payStage === 'placing'
      ? 'Placing your order…'
      : payStage === 'verifying'
      ? 'Verifying payment…'
      : 'Opening payment…'
    : paymentMethod === 'cod'
    ? `Place order · ${formatINR(finalPayable)}`
    : `Pay ${formatINR(finalPayable)}`;
  const payDisabled = isProcessing || isOrderPlaced || soldOut.length > 0;
  const field =
    'h-11 w-full rounded-xl bg-white px-3.5 text-sm text-[#0F1111] ring-1 ring-[#D5D9D9] outline-none placeholder:text-[#8A8F8F] focus:ring-2 focus:ring-[#6A35A8]';
  const showAddressForm = isAddingNewAddress || savedAddresses.length === 0;

  const PAYMENT_OPTIONS: Array<{ id: 'upi' | 'card' | 'netbanking' | 'cod'; title: string; note: string; icon: React.ElementType }> = [
    { id: 'upi', title: 'UPI', note: 'Google Pay, PhonePe, Paytm or any UPI app', icon: Smartphone },
    { id: 'card', title: 'Debit or credit card', note: 'Card details go to Razorpay, never to Vyntra', icon: CreditCard },
    { id: 'netbanking', title: 'Net banking', note: 'Pick your bank in the payment window', icon: Building },
    { id: 'cod', title: 'Cash on Delivery', note: `Pay in cash when it arrives · +${formatINR(COD_FEE)} fee`, icon: Banknote },
  ];

  return (
    <div className="min-h-screen bg-[#FCFAFE] pb-28 text-[#0F1111] lg:pb-0">
      <div className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <Link href="/cart" className="inline-flex items-center gap-1 text-sm text-[#565959] hover:text-[#6A35A8]">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back to cart
            </Link>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Checkout</h1>
          </div>
          <p className="flex items-center gap-1.5 text-xs text-[#565959]">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            Online payments are handled by Razorpay
          </p>
        </div>

        {paymentNotice && (
          <div role="alert" className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-[#0F1111]">
            <div className="flex items-start justify-between gap-3">
              <p className="font-semibold text-[#B12704]">Your payment did not go through: {paymentNotice.reason}</p>
              <button
                type="button"
                onClick={() => setPaymentNotice(null)}
                aria-label="Dismiss"
                className="shrink-0 rounded-full p-1 text-[#565959] hover:bg-rose-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-[#333838]">
              <li>No order was placed, and your bag is exactly as you left it.</li>
              <li>If your bank shows a deduction, it comes back to you automatically, usually within 5 to 7 working days.</li>
              {paymentNotice.tip && <li>{paymentNotice.tip}</li>}
            </ul>
          </div>
        )}

        <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-12">
          {/* ============ Steps ============ */}
          <div className="space-y-10 lg:col-span-7">
            {/* 1. Address */}
            <section aria-labelledby="step-address">
              <StepTitle n={1} id="step-address" done={Boolean(activeAddress) && !addressDrawerOpen && !showAddressForm}>
                Delivery address
              </StepTitle>

              {activeAddress && !addressDrawerOpen && !showAddressForm ? (
                <div className="mt-4 flex items-start justify-between gap-4 rounded-3xl border border-[#E3E6E6] p-5">
                  <div className="min-w-0 text-sm">
                    <p className="font-semibold">
                      {activeAddress.name}
                      <span className="ml-2 rounded-full bg-[#F7F8F8] px-2 py-0.5 text-xs font-normal text-[#565959]">{activeAddress.type}</span>
                    </p>
                    <p className="mt-1 leading-relaxed text-[#333838]">
                      {activeAddress.flat}
                      {activeAddress.area ? `, ${activeAddress.area}` : ''}
                      {activeAddress.landmark ? `, near ${activeAddress.landmark}` : ''}, {activeAddress.city}, {activeAddress.state} {activeAddress.pincode}
                    </p>
                    <p className="mt-1 text-[#565959]">Phone {activeAddress.phone}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAddressDrawerOpen(true);
                      setIsAddingNewAddress(false);
                    }}
                    className="shrink-0 rounded-full px-4 py-2 text-sm font-semibold text-[#6A35A8] ring-1 ring-[#D5D9D9] hover:bg-[#F7F8F8]"
                  >
                    Change
                  </button>
                </div>
              ) : showAddressForm ? (
                <form onSubmit={handleAddNewAddress} className="mt-4 space-y-4 rounded-3xl border border-[#E3E6E6] p-5 sm:p-6">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-semibold">Add a new address</h3>
                    {savedAddresses.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsAddingNewAddress(false);
                          setAddressDrawerOpen(true);
                        }}
                        className="text-sm font-medium text-[#565959] hover:underline"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label="Full name" htmlFor="addr-name">
                      <input id="addr-name" required autoComplete="name" value={newAddressForm.name} onChange={(e) => setNewAddressForm({ ...newAddressForm, name: e.target.value })} className={field} />
                    </Field>
                    <Field label="Mobile number" htmlFor="addr-phone" hint="10 digits">
                      <input
                        id="addr-phone"
                        type="tel"
                        inputMode="numeric"
                        required
                        maxLength={10}
                        autoComplete="tel-national"
                        value={newAddressForm.phone}
                        onChange={(e) => setNewAddressForm({ ...newAddressForm, phone: e.target.value.replace(/\D/g, '') })}
                        className={field}
                      />
                    </Field>
                    <Field label="Pincode" htmlFor="addr-pin" hint="Fills in city and state">
                      <input
                        id="addr-pin"
                        inputMode="numeric"
                        required
                        maxLength={6}
                        autoComplete="postal-code"
                        value={newAddressForm.pincode}
                        onChange={(e) => handlePincodeChangeInCheckout(e.target.value)}
                        className={field}
                      />
                    </Field>
                    <Field label="City or town" htmlFor="addr-city">
                      <input id="addr-city" required autoComplete="address-level2" value={newAddressForm.city} onChange={(e) => setNewAddressForm({ ...newAddressForm, city: e.target.value })} className={field} />
                    </Field>
                    <Field label="State" htmlFor="addr-state">
                      <input id="addr-state" required autoComplete="address-level1" value={newAddressForm.state} onChange={(e) => setNewAddressForm({ ...newAddressForm, state: e.target.value })} className={field} />
                    </Field>
                    <Field label="Landmark" htmlFor="addr-landmark" optional>
                      <input id="addr-landmark" value={newAddressForm.landmark} onChange={(e) => setNewAddressForm({ ...newAddressForm, landmark: e.target.value })} className={field} />
                    </Field>
                    <div className="sm:col-span-2">
                      <Field label="Flat, house no., building" htmlFor="addr-flat">
                        <input id="addr-flat" required autoComplete="address-line1" value={newAddressForm.flat} onChange={(e) => setNewAddressForm({ ...newAddressForm, flat: e.target.value })} className={field} />
                      </Field>
                    </div>
                    <div className="sm:col-span-2">
                      <Field label="Area, street, village" htmlFor="addr-area" optional>
                        <input id="addr-area" autoComplete="address-line2" value={newAddressForm.area} onChange={(e) => setNewAddressForm({ ...newAddressForm, area: e.target.value })} className={field} />
                      </Field>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                    <div className="flex items-center gap-4 text-sm">
                      <fieldset className="flex items-center gap-2">
                        <legend className="sr-only">Address type</legend>
                        {(['Home', 'Work'] as const).map((tp) => (
                          <button
                            key={tp}
                            type="button"
                            aria-pressed={newAddressForm.type === tp}
                            onClick={() => setNewAddressForm({ ...newAddressForm, type: tp })}
                            className={`rounded-full px-4 py-1.5 font-medium ${newAddressForm.type === tp ? 'bg-[#0F1111] text-white' : 'ring-1 ring-[#D5D9D9] hover:bg-[#F7F8F8]'}`}
                          >
                            {tp}
                          </button>
                        ))}
                      </fieldset>
                      {savedAddresses.length > 0 && (
                        <label className="inline-flex cursor-pointer items-center gap-2">
                          <input
                            type="checkbox"
                            checked={newAddressForm.isDefault}
                            onChange={(e) => setNewAddressForm({ ...newAddressForm, isDefault: e.target.checked })}
                            className="h-4 w-4 accent-[#6A35A8]"
                          />
                          Make default
                        </label>
                      )}
                    </div>
                    <button type="submit" className="h-11 rounded-full bg-[#0F1111] px-6 text-sm font-semibold text-white hover:bg-[#2A2F2F]">
                      Save and deliver here
                    </button>
                  </div>
                </form>
              ) : (
                <div className="mt-4 space-y-3" role="radiogroup" aria-label="Saved addresses">
                  {savedAddresses.map((addr) => {
                    const selected = addr.id === activeAddress?.id;
                    return (
                      <button
                        key={addr.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => setSelectedAddressId(addr.id)}
                        className={`flex w-full items-start gap-3 rounded-3xl border p-4 text-left text-sm transition ${
                          selected ? 'border-[#0F1111] ring-1 ring-[#0F1111]' : 'border-[#E3E6E6] hover:border-[#8A8F8F]'
                        }`}
                      >
                        <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${selected ? 'bg-[#0F1111]' : 'ring-1 ring-[#8A8F8F]'}`}>
                          {selected && <span className="h-2 w-2 rounded-full bg-white" />}
                        </span>
                        <span className="min-w-0">
                          <span className="font-semibold">{addr.name}</span>
                          <span className="ml-2 text-xs text-[#565959]">
                            {addr.type}
                            {addr.isDefault ? ' · Default' : ''}
                          </span>
                          <span className="mt-1 block text-[#333838]">
                            {addr.flat}
                            {addr.area ? `, ${addr.area}` : ''}, {addr.city}, {addr.state} {addr.pincode}
                          </span>
                          <span className="mt-0.5 block text-[#565959]">Phone {addr.phone}</span>
                        </span>
                      </button>
                    );
                  })}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <button type="button" onClick={() => setIsAddingNewAddress(true)} className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#6A35A8] hover:underline">
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Add a new address
                    </button>
                    <button
                      type="button"
                      onClick={() => setAddressDrawerOpen(false)}
                      disabled={!activeAddress}
                      className="h-11 rounded-full bg-[#0F1111] px-6 text-sm font-semibold text-white hover:bg-[#2A2F2F] disabled:opacity-40"
                    >
                      Deliver here
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* 2. Packages */}
            <section aria-labelledby="step-items">
              <StepTitle n={2} id="step-items">
                Items and delivery
              </StepTitle>
              <p className="mt-2 text-sm text-[#565959]">
                Delivery is free.{' '}
                {sellerShipments.length > 1
                  ? `${sellerShipments.length} sellers ship their items separately, each with its own tracking.`
                  : 'You’ll get tracking once it ships.'}
              </p>
              {soldOut.length > 0 && (
                <p className="mt-3 rounded-2xl bg-[#B12704]/10 px-4 py-3 text-sm text-[#B12704]">
                  {soldOut.length === 1 ? '1 item is' : `${soldOut.length} items are`} out of stock.{' '}
                  <Link href="/cart" className="font-semibold underline">
                    Update your cart
                  </Link>{' '}
                  to continue.
                </p>
              )}
              <div className="mt-4 space-y-4">
                {sellerShipments.map((shipment, idx) => (
                  <div key={shipment.sellerName} className="rounded-3xl border border-[#E3E6E6]">
                    <div className="flex items-center justify-between gap-3 border-b border-[#E3E6E6] px-5 py-3 text-sm">
                      <span className="flex items-center gap-2 font-semibold">
                        <Package className="h-4 w-4 text-[#565959]" aria-hidden="true" />
                        {sellerShipments.length > 1 ? `Package ${idx + 1} · ` : ''}Sold by {shipment.sellerName}
                      </span>
                      <span className="text-xs text-[#565959]">
                        {shipment.itemCount} {shipment.itemCount === 1 ? 'item' : 'items'}
                      </span>
                    </div>
                    <ul className="divide-y divide-[#E3E6E6]">
                      {shipment.items.map((item) => {
                        const out = item.availableStock === 0 || item.inStock === false;
                        return (
                          <li key={item.id} className="flex items-center gap-4 px-5 py-4">
                            <span className="relative h-16 w-14 shrink-0 overflow-hidden rounded-xl bg-[#F7F8F8]">
                              {item.image ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={item.image} alt="" className="h-full w-full object-contain p-1 mix-blend-multiply" />
                              ) : (
                                <ImageOff className="absolute inset-0 m-auto h-4 w-4 text-[#8A8F8F]" aria-hidden="true" />
                              )}
                            </span>
                            <span className="min-w-0 flex-1 text-sm">
                              <span className="line-clamp-1 font-medium">{item.title}</span>
                              <span className="block text-xs text-[#565959]">
                                {[item.size && `Size ${item.size}`, item.color, `Qty ${item.quantity}`].filter(Boolean).join(' · ')}
                              </span>
                              {out && <span className="block text-xs font-medium text-[#B12704]">Out of stock</span>}
                            </span>
                            <span className="shrink-0 text-sm font-semibold tabular-nums">{formatINR(item.price * item.quantity)}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </section>

            {/* 3. Payment */}
            <section aria-labelledby="step-payment">
              <StepTitle n={3} id="step-payment">
                Payment
              </StepTitle>
              <div className="mt-4 space-y-3" role="radiogroup" aria-label="Payment method">
                {PAYMENT_OPTIONS.map((opt) => {
                  const selected = paymentMethod === opt.id;
                  const Icon = opt.icon;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setPaymentMethod(opt.id)}
                      className={`flex w-full items-center gap-4 rounded-3xl border p-4 text-left transition ${
                        selected ? 'border-[#0F1111] ring-1 ring-[#0F1111]' : 'border-[#E3E6E6] hover:border-[#8A8F8F]'
                      }`}
                    >
                      <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full ${selected ? 'bg-[#0F1111]' : 'ring-1 ring-[#8A8F8F]'}`}>
                        {selected && <span className="h-2 w-2 rounded-full bg-white" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold">{opt.title}</span>
                        <span className="block text-xs text-[#565959]">{opt.note}</span>
                      </span>
                      <Icon className="h-5 w-5 shrink-0 text-[#565959]" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
              {paymentMethod !== 'cod' && (
                <p className="mt-3 text-xs text-[#565959]">After you tap Pay, Razorpay’s window opens to finish the payment. Your order is placed once the payment goes through.</p>
              )}
            </section>

            <CheckoutTrustBanner />
          </div>

          {/* ============ Summary ============ */}
          <aside className="lg:col-span-5">
            <div className="space-y-5 rounded-3xl border border-[#E3E6E6] p-6 lg:sticky lg:top-[calc(var(--header-h,108px)+16px)]">
              <h2 className="text-lg font-semibold">Order summary</h2>

              {isCouponApplied && couponCode ? (
                <div className="flex items-center justify-between rounded-2xl bg-[#067D62]/10 px-4 py-3 text-sm">
                  <span className="flex items-center gap-2">
                    <Tag className="h-4 w-4 text-[#067D62]" aria-hidden="true" />
                    <span>
                      <span className="font-semibold">{couponCode}</span>{' '}
                      {couponDiscount > 0 ? `saves ${formatINR(couponDiscount)}` : `applies from ${formatINR(FIRST_ORDER_COUPON.minSubtotal)}`}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      removeCoupon();
                      showToast('Coupon removed', 'info');
                    }}
                    className="text-xs font-semibold text-[#565959] hover:underline"
                  >
                    Remove
                  </button>
                </div>
              ) : eligibilityKnown && isFirstOrder !== false && subtotal >= FIRST_ORDER_COUPON.minSubtotal ? (
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#F7F8F8] px-4 py-3 text-sm">
                  <span className="flex items-center gap-2">
                    <Tag className="h-4 w-4 shrink-0 text-[#565959]" aria-hidden="true" />
                    <span>
                      First order? <span className="font-semibold">{FIRST_ORDER_COUPON.code}</span> gives {FIRST_ORDER_COUPON.percent}% off
                    </span>
                  </span>
                  <button type="button" onClick={applyFirstOrderCoupon} className="shrink-0 font-semibold text-[#6A35A8] hover:underline">
                    Apply
                  </button>
                </div>
              ) : null}

              <dl className="space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-[#565959]">Items ({totalItems})</dt>
                  <dd className="tabular-nums">{formatINR(subtotal)}</dd>
                </div>
                {couponDiscount > 0 && (
                  <div className="flex justify-between text-[#067D62]">
                    <dt>Coupon ({couponCode})</dt>
                    <dd className="tabular-nums">−{formatINR(couponDiscount)}</dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt className="text-[#565959]">Delivery</dt>
                  <dd>Free</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#565959]">Packaging (once per order)</dt>
                  <dd className="tabular-nums">{formatINR(packagingFee)}</dd>
                </div>
                {codFee > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-[#565959]">Cash on Delivery fee</dt>
                    <dd className="tabular-nums">{formatINR(codFee)}</dd>
                  </div>
                )}
                <div className="flex justify-between border-t border-[#E3E6E6] pt-3 text-lg font-semibold">
                  <dt>Total</dt>
                  <dd className="tabular-nums">{formatINR(finalPayable)}</dd>
                </div>
              </dl>
              <p className="-mt-2 text-xs text-[#565959]">Inclusive of all taxes</p>
              {totalSavings > 0 && (
                <p className="text-sm text-[#067D62]">
                  You save {formatINR(totalSavings)} ({formatINR(totalMRP)} M.R.P.{couponDiscount > 0 ? ' plus coupon' : ''})
                </p>
              )}

              <button
                type="button"
                disabled={payDisabled}
                onClick={handlePlaceOrder}
                className="hidden h-12 w-full items-center justify-center gap-2 rounded-full bg-[#FFD814] text-sm font-semibold transition hover:bg-[#F7CA00] active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-[#F0F2F2] disabled:text-[#8A8F8F] lg:flex"
              >
                {isProcessing && <CometSpinner className="h-4 w-4 text-current" decorative />}
                {payLabel}
              </button>
              {!activeAddress && <p className="text-xs text-[#B12704]">Add a delivery address to continue.</p>}
              <p className="text-xs leading-relaxed text-[#565959]">
                By placing the order you agree to Vyntra’s{' '}
                <Link href="/terms" className="text-[#6A35A8] underline">
                  Terms of Use
                </Link>{' '}
                and{' '}
                <Link href="/privacy" className="text-[#6A35A8] underline">
                  Privacy Policy
                </Link>
                .
              </p>
            </div>
          </aside>
        </div>
      </div>

      {/* Mobile pay bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[#E3E6E6] bg-white px-4 py-3 lg:hidden">
        <div className="mx-auto flex max-w-[1200px] items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-[#565959]">Total</p>
            <p className="text-lg font-semibold tabular-nums">{formatINR(finalPayable)}</p>
          </div>
          <button
            type="button"
            disabled={payDisabled}
            onClick={handlePlaceOrder}
            className="inline-flex h-12 shrink-0 items-center gap-2 rounded-full bg-[#FFD814] px-6 text-sm font-semibold hover:bg-[#F7CA00] disabled:bg-[#F0F2F2] disabled:text-[#8A8F8F]"
          >
            {isProcessing && <CometSpinner className="h-4 w-4 text-current" decorative />}
            {paymentMethod === 'cod' ? 'Place order' : 'Pay now'}
          </button>
        </div>
      </div>

      {toast.show && (
        <div
          role="status"
          className={`fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full px-5 py-2.5 text-sm font-medium text-white shadow-lg lg:bottom-8 ${
            toast.type === 'error' ? 'bg-[#B12704]' : 'bg-[#0F1111]'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}

function StepTitle({ n, id, done, children }: { n: number; id: string; done?: boolean; children: React.ReactNode }) {
  return (
    <h2 id={id} className="flex items-center gap-3 text-xl font-semibold tracking-tight">
      <span
        className={`grid h-8 w-8 place-items-center rounded-full text-sm font-semibold ${done ? 'bg-[#067D62] text-white' : 'bg-[#0F1111] text-white'}`}
        aria-hidden="true"
      >
        {done ? <Check className="h-4 w-4" /> : n}
      </span>
      {children}
    </h2>
  );
}

function Field({
  label,
  htmlFor,
  hint,
  optional,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  optional?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 flex items-baseline justify-between text-sm font-medium">
        <span>
          {label}
          {optional && <span className="ml-1 font-normal text-[#8A8F8F]">(optional)</span>}
        </span>
        {hint && <span className="text-xs font-normal text-[#8A8F8F]">{hint}</span>}
      </label>
      {children}
    </div>
  );
}
