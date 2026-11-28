'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { BadgeCheck, Star } from 'lucide-react';
import { DetailedProduct } from '@/data/products';

interface ProductReviewsSectionProps {
  product: DetailedProduct;
  /** Clothing / footwear: mentions fit and size in the call to review. */
  isFashion?: boolean;
}

function Stars({ value, size = 'h-4 w-4' }: { value: number; size?: string }) {
  return (
    <span className="flex" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((s) => (
        <Star key={s} className={`${size} ${s <= Math.round(value) ? 'fill-[#FFA41C] text-[#FFA41C]' : 'fill-[#E3E6E6] text-[#E3E6E6]'}`} />
      ))}
    </span>
  );
}

/**
 * Approved reviews for a product. Reviews are written from the customer's delivered orders
 * (one per purchased item) and appear here after moderation.
 */
export function ProductReviewsSection({ product, isFashion }: ProductReviewsSectionProps) {
  const list = product.reviews?.list || [];
  const total = product.reviewCount || 0;
  const average = product.rating || 0;
  const breakdown = product.reviews?.breakdown || [];
  const [starFilter, setStarFilter] = useState<number | null>(null);
  const shown = starFilter ? list.filter((r) => Math.round(r.rating) === starFilter) : list;

  return (
    <section id="customer-reviews" className="scroll-mt-[calc(var(--header-h,108px)+64px)] space-y-6">
      <h2 className="text-2xl font-semibold tracking-tight">Customer reviews</h2>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        {/* Summary */}
        <div className="space-y-6 lg:col-span-4">
          {total > 0 ? (
            <div className="space-y-4">
              <div className="flex items-end gap-3">
                <span className="text-5xl font-semibold leading-none tabular-nums">{average.toFixed(1)}</span>
                <div className="pb-1">
                  <Stars value={average} />
                  <p className="mt-1 text-sm text-[#565959]">
                    {total.toLocaleString('en-IN')} {total === 1 ? 'rating' : 'ratings'}
                  </p>
                </div>
              </div>
              <ul className="space-y-1.5">
                {breakdown.map((row) => {
                  const active = starFilter === row.stars;
                  return (
                    <li key={row.stars}>
                      <button
                        type="button"
                        onClick={() => setStarFilter(active ? null : row.stars)}
                        aria-pressed={active}
                        className={`flex w-full items-center gap-3 rounded-lg px-2 py-1 text-sm transition hover:bg-[#F7F8F8] ${active ? 'bg-[#F7F8F8]' : ''}`}
                      >
                        <span className="w-12 text-left text-[#565959]">{row.stars} star</span>
                        <span className="h-2 flex-1 overflow-hidden rounded-full bg-[#EEF0F0]">
                          <span className="block h-full rounded-full bg-[#FFA41C]" style={{ width: `${row.pct}%` }} />
                        </span>
                        <span className="w-10 text-right tabular-nums text-[#565959]">{row.pct}%</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : (
            <p className="text-sm text-[#565959]">No ratings yet.</p>
          )}

          <div className="rounded-3xl bg-[#F7F8F8] p-5">
            <h3 className="text-sm font-semibold">Bought this?</h3>
            <p className="mt-1 text-sm leading-relaxed text-[#565959]">
              {isFashion
                ? 'Once it is delivered, review it from your orders and tell others how the size and fit felt.'
                : 'Once it is delivered, you can review it from your orders.'}
            </p>
            <Link
              href="/account?tab=orders"
              className="mt-4 inline-flex h-10 items-center rounded-full bg-white px-5 text-sm font-semibold ring-1 ring-[#D5D9D9] hover:bg-[#EEF0F0]"
            >
              Go to your orders
            </Link>
          </div>
        </div>

        {/* Reviews */}
        <div className="space-y-4 lg:col-span-8">
          {starFilter && (
            <div className="flex items-center justify-between rounded-full bg-[#F7F8F8] px-4 py-2 text-sm">
              <span>
                Showing {starFilter}-star reviews ({shown.length})
              </span>
              <button type="button" onClick={() => setStarFilter(null)} className="font-semibold text-[#007185] hover:underline">
                Show all
              </button>
            </div>
          )}

          {shown.length > 0 ? (
            <ul className="divide-y divide-[#E3E6E6]">
              {shown.map((rev) => (
                <li key={rev.id} className="space-y-2 py-5 first:pt-0">
                  <div className="flex items-center gap-3">
                    <span className="grid h-9 w-9 place-items-center rounded-full bg-[#007185]/10 text-xs font-semibold text-[#007185]" aria-hidden="true">
                      {rev.initials || rev.author.slice(0, 1).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{rev.author}</p>
                      <p className="text-xs text-[#565959]">{rev.date}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="sr-only">{rev.rating} out of 5 stars</span>
                    <Stars value={rev.rating} size="h-3.5 w-3.5" />
                    {rev.title && <span className="text-sm font-semibold">{rev.title}</span>}
                    {rev.verified && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#067D62]">
                        <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        Verified purchase
                      </span>
                    )}
                  </div>
                  {rev.text && <p className="whitespace-pre-line text-sm leading-relaxed text-[#333838]">{rev.text}</p>}
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-3xl border border-dashed border-[#D5D9D9] p-10 text-center">
              <p className="text-sm text-[#565959]">
                {starFilter ? `No ${starFilter}-star reviews among the latest ones.` : 'No written reviews yet.'}
              </p>
            </div>
          )}

          {!starFilter && total > list.length && list.length > 0 && (
            <p className="text-xs text-[#565959]">Showing the {list.length} most recent reviews.</p>
          )}
        </div>
      </div>
    </section>
  );
}
