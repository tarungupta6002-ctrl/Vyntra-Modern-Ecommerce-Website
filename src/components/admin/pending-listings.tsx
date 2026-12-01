'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { PackageCheck } from 'lucide-react';

/** Listings waiting for review, and approved listings changed since, on the admin overview. */
export function PendingListings() {
  const [count, setCount] = useState(0);
  const [changed, setChanged] = useState(0);

  useEffect(() => {
    let alive = true;
    fetch('/api/admin/products?status=pending&limit=1', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => {
        if (!alive || !j?.success) return;
        setCount(j.data.meta?.pendingReviewCount || 0);
        setChanged(j.data.meta?.changedCount || 0);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  if (count === 0 && changed === 0) return null;

  return (
    <div className="space-y-3">
      {count > 0 && (
        <Link
          href="/admin/products?status=pending"
          className="flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 hover:bg-amber-100"
        >
          <span className="flex items-center gap-2 font-bold">
            <PackageCheck className="h-4 w-4" />
            {count === 1 ? '1 new product is waiting for review' : `${count} new products are waiting for review`}
          </span>
          <span className="font-semibold text-[#6A35A8]">Review</span>
        </Link>
      )}
      {changed > 0 && (
        <Link
          href="/admin/products?status=changed"
          className="flex items-center justify-between gap-3 rounded-xl border border-[#E3DDEA] bg-white p-4 text-sm text-[#0F1111] hover:bg-[#F6F3F9]"
        >
          <span className="flex items-center gap-2 font-bold">
            <PackageCheck className="h-4 w-4 text-[#6A35A8]" />
            {changed === 1 ? '1 approved product was changed by its seller' : `${changed} approved products were changed by their sellers`}
          </span>
          <span className="font-semibold text-[#6A35A8]">Check</span>
        </Link>
      )}
    </div>
  );
}
