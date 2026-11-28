'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Check, Copy, ImageOff, MapPin, Package } from 'lucide-react';
import { formatINR } from '@/lib/utils';
import { PACKAGING_FEE } from '@/hooks/use-cart-totals';
import { CometSpinner } from '@/components/ui/loading-spinner';

interface OrderItem {
  id: string;
  slug?: string | null;
  title: string;
  brand: string;
  vendorName: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  selectedSize?: string | null;
  selectedColor?: string | null;
  image: string;
}

interface OrderData {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  subtotal: number;
  discount: number;
  totalAmount: number;
  createdAt: string;
  shippingAddress?: {
    fullName: string;
    phone: string;
    streetAddress: string;
    locality?: string | null;
    landmark?: string | null;
    city: string;
    state: string;
    postalCode: string;
  } | null;
  items: OrderItem[];
}

/** "N/A" is the order API's placeholder for a missing size or colour. */
const real = (v?: string | null) => (v && v !== 'N/A' ? v : '');

function OrderConfirmationContent() {
  const searchParams = useSearchParams();
  const orderId = searchParams.get('orderId') || searchParams.get('orderNumber');
  const orderNumberParam = searchParams.get('orderNumber');

  const [order, setOrder] = useState<OrderData | null>(null);
  const [loading, setLoading] = useState(Boolean(orderId));
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!orderId) return;
    (async () => {
      try {
        const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`);
        const json = await res.json();
        if (json.success && json.data) setOrder(json.data);
        else setError(json.error?.message || 'Could not load the order details.');
      } catch {
        setError('Could not load the order details. Check your connection and refresh.');
      } finally {
        setLoading(false);
      }
    })();
  }, [orderId]);

  const sellers = useMemo(() => {
    const map = new Map<string, OrderItem[]>();
    for (const item of order?.items || []) {
      const key = item.vendorName || 'Seller';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(item);
    }
    return Array.from(map.entries());
  }, [order]);

  if (loading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3" aria-live="polite">
        <CometSpinner className="h-12 w-12" decorative />
        <p className="text-sm text-[#565959]">Loading your order…</p>
      </div>
    );
  }

  const orderNumber = order?.orderNumber || orderNumberParam || '';
  const isCod = (order?.paymentMethod || '').toUpperCase() === 'COD';
  const isPaid = (order?.paymentStatus || '').toUpperCase() === 'PAID';
  const firstName = (order?.shippingAddress?.fullName || '').trim().split(/\s+/)[0];

  // Fees aren't stored separately: whatever the total adds on top of the items is packaging, plus COD.
  const itemsAfterCoupon = Math.max(0, (order?.subtotal || 0) - (order?.discount || 0));
  const extra = Math.max(0, (order?.totalAmount || 0) - itemsAfterCoupon);
  const packaging = Math.min(PACKAGING_FEE, extra);
  const codFee = isCod ? Math.max(0, extra - packaging) : 0;

  const trackHref = order?.id ? `/account?tab=tracking&orderId=${encodeURIComponent(order.id)}` : '/account?tab=orders';
  const addr = order?.shippingAddress;

  const copyNumber = () => {
    if (!orderNumber) return;
    navigator.clipboard?.writeText(orderNumber).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div className="min-h-screen bg-[#FCFAFE] text-[#0F1111]">
      <div className="mx-auto max-w-[1000px] px-4 py-10 sm:px-6">
        {/* Header */}
        <header className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-[#067D62]">
            <Check className="h-7 w-7 text-white" strokeWidth={3} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="text-3xl font-semibold tracking-tight">{firstName ? `Thanks, ${firstName}. Your order is placed.` : 'Your order is placed.'}</h1>
            <p className="mt-1.5 text-[15px] text-[#565959]">
              {order
                ? isCod
                  ? `Pay ${formatINR(order.totalAmount)} in cash when it’s delivered.`
                  : isPaid
                  ? `We’ve received your payment of ${formatINR(order.totalAmount)}.`
                  : 'Your payment is being confirmed. You’ll see the status in Your orders.'
                : error || 'You can find it in Your orders.'}
            </p>
          </div>
        </header>

        {orderNumber && (
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl bg-[#F7F8F8] px-5 py-3.5 text-sm">
            <span>
              <span className="text-[#565959]">Order number </span>
              <span className="font-semibold tracking-wide">{orderNumber}</span>
            </span>
            <button type="button" onClick={copyNumber} className="inline-flex items-center gap-1.5 font-medium text-[#007185] hover:underline">
              {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            {order && (
              <span className="text-[#565959]">
                {isCod ? 'Cash on Delivery' : `Paid online${order.paymentMethod ? ` (${order.paymentMethod.toUpperCase()})` : ''}`}
              </span>
            )}
          </div>
        )}

        <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="space-y-10 lg:col-span-7">
            {/* What happens next: a real sequence */}
            <section aria-labelledby="next-heading">
              <h2 id="next-heading" className="text-xl font-semibold tracking-tight">
                What happens next
              </h2>
              <ol className="mt-4 space-y-4">
                {[
                  sellers.length > 1
                    ? `The ${sellers.length} sellers pack your items and ship them as separate packages.`
                    : 'The seller packs your items and ships them.',
                  'Once it ships, the tracking number appears in Your orders.',
                  isCod ? 'When it’s delivered, pay the delivery agent in cash.' : 'It’s delivered to the address below.',
                ].map((text, i) => (
                  <li key={i} className="flex gap-4">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#0F1111] text-xs font-semibold text-white" aria-hidden="true">
                      {i + 1}
                    </span>
                    <p className="pt-0.5 text-[15px] leading-relaxed text-[#333838]">{text}</p>
                  </li>
                ))}
              </ol>
              <p className="mt-4 text-sm text-[#565959]">You can cancel from Your orders until it ships.</p>
            </section>

            {/* Items */}
            {sellers.length > 0 && (
              <section aria-labelledby="items-heading" className="space-y-4">
                <h2 id="items-heading" className="text-xl font-semibold tracking-tight">
                  Items
                </h2>
                {sellers.map(([seller, items]) => (
                  <div key={seller} className="rounded-3xl border border-[#E3E6E6]">
                    <p className="flex items-center gap-2 border-b border-[#E3E6E6] px-5 py-3 text-sm font-semibold">
                      <Package className="h-4 w-4 text-[#565959]" aria-hidden="true" />
                      Sold by {seller}
                    </p>
                    <ul className="divide-y divide-[#E3E6E6]">
                      {items.map((item) => {
                        const opts = [real(item.selectedSize) && `Size ${real(item.selectedSize)}`, real(item.selectedColor), `Qty ${item.quantity}`]
                          .filter(Boolean)
                          .join(' · ');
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
                              {item.slug ? (
                                <Link href={`/products/${item.slug}`} className="line-clamp-1 font-medium hover:text-[#007185] hover:underline">
                                  {item.title}
                                </Link>
                              ) : (
                                <span className="line-clamp-1 font-medium">{item.title}</span>
                              )}
                              <span className="block text-xs text-[#565959]">{opts}</span>
                            </span>
                            <span className="shrink-0 text-sm font-semibold tabular-nums">{formatINR(item.totalPrice)}</span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </section>
            )}
          </div>

          <aside className="space-y-6 lg:col-span-5">
            {addr && (
              <section className="rounded-3xl border border-[#E3E6E6] p-6" aria-labelledby="addr-heading">
                <h2 id="addr-heading" className="flex items-center gap-2 text-base font-semibold">
                  <MapPin className="h-4 w-4 text-[#565959]" aria-hidden="true" />
                  Delivering to
                </h2>
                <p className="mt-3 text-sm font-medium">{addr.fullName}</p>
                <p className="mt-1 text-sm leading-relaxed text-[#333838]">
                  {[addr.streetAddress, addr.locality, addr.landmark && `near ${addr.landmark}`, addr.city].filter(Boolean).join(', ')}, {addr.state}{' '}
                  {addr.postalCode}
                </p>
                {addr.phone && <p className="mt-1 text-sm text-[#565959]">Phone {addr.phone}</p>}
              </section>
            )}

            {order && (
              <section className="rounded-3xl border border-[#E3E6E6] p-6" aria-labelledby="pay-heading">
                <h2 id="pay-heading" className="text-base font-semibold">
                  Payment
                </h2>
                <dl className="mt-4 space-y-2.5 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-[#565959]">Items</dt>
                    <dd className="tabular-nums">{formatINR(order.subtotal)}</dd>
                  </div>
                  {order.discount > 0 && (
                    <div className="flex justify-between text-[#067D62]">
                      <dt>Coupon</dt>
                      <dd className="tabular-nums">−{formatINR(order.discount)}</dd>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <dt className="text-[#565959]">Delivery</dt>
                    <dd>Free</dd>
                  </div>
                  {packaging > 0 && (
                    <div className="flex justify-between">
                      <dt className="text-[#565959]">Packaging</dt>
                      <dd className="tabular-nums">{formatINR(packaging)}</dd>
                    </div>
                  )}
                  {codFee > 0 && (
                    <div className="flex justify-between">
                      <dt className="text-[#565959]">Cash on Delivery fee</dt>
                      <dd className="tabular-nums">{formatINR(codFee)}</dd>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-[#E3E6E6] pt-3 text-lg font-semibold">
                    <dt>{isCod ? 'To pay on delivery' : isPaid ? 'Paid' : 'Total'}</dt>
                    <dd className="tabular-nums">{formatINR(order.totalAmount)}</dd>
                  </div>
                </dl>
              </section>
            )}

            <div className="flex flex-col gap-3">
              <Link href={trackHref} className="inline-flex h-12 items-center justify-center rounded-full bg-[#FFD814] text-sm font-semibold hover:bg-[#F7CA00]">
                View or track order
              </Link>
              <Link href="/products" className="inline-flex h-12 items-center justify-center rounded-full text-sm font-semibold ring-1 ring-[#D5D9D9] hover:bg-[#F7F8F8]">
                Continue shopping
              </Link>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

export default function OrderConfirmationPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3">
          <CometSpinner className="h-12 w-12" decorative />
          <p className="text-sm text-[#565959]">Loading your order…</p>
        </div>
      }
    >
      <OrderConfirmationContent />
    </Suspense>
  );
}
