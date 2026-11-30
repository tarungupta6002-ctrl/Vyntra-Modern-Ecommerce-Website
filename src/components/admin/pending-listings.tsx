'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { PackageCheck } from 'lucide-react';

/** "N products waiting for review" on the admin overview. Renders nothing when the queue is empty. */
export function PendingListings() {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let alive = true;
    fetch('/api/admin/products?status=pending&limit=1', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => alive && j?.success && setCount(j.data.meta?.pendingReviewCount || 0))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  if (count === 0) return null;

  return (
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
  );
}
