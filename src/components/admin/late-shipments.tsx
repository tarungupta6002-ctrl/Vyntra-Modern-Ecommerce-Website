'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Clock } from 'lucide-react';

interface LatePackage {
  orderId: string;
  orderNumber: string;
  storeName: string;
  shipBy: string;
  units: number;
}

/** Seller packages past their ship-by date. Renders nothing when everything is on time. */
export function LateShipments() {
  const [data, setData] = useState<{ count: number; packages: LatePackage[] } | null>(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/admin/late-shipments', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => alive && j?.success && setData(j.data))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  if (!data || data.count === 0) return null;

  return (
    <section className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-[#0F1111]" aria-labelledby="late-shipments-title">
      <h2 id="late-shipments-title" className="flex items-center gap-2 text-sm font-bold text-[#B12704]">
        <Clock className="h-4 w-4" />
        {data.count === 1 ? '1 package is late to ship' : `${data.count} packages are late to ship`}
      </h2>
      <ul className="mt-2 divide-y divide-rose-200">
        {data.packages.map((p) => (
          <li key={`${p.orderId}-${p.storeName}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span>
              <span className="font-semibold">#{p.orderNumber}</span>
              <span className="text-[#565959]">
                {' '}
                · {p.storeName} · {p.units} {p.units === 1 ? 'unit' : 'units'} · ship by was{' '}
                {new Date(p.shipBy).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })}
              </span>
            </span>
            <Link href={`/admin/orders/${p.orderId}`} className="font-semibold text-[#6A35A8] hover:underline">
              Open order
            </Link>
          </li>
        ))}
      </ul>
      {data.count > data.packages.length && (
        <p className="mt-1 text-xs text-[#565959]">Showing the {data.packages.length} oldest.</p>
      )}
    </section>
  );
}
