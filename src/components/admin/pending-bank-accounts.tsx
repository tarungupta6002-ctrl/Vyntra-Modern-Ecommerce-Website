'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Landmark } from 'lucide-react';

interface PendingBankRequest {
  id: string;
  vendorId: string;
  storeName: string;
  bankName: string;
  last4: string;
  isChange: boolean;
  createdAt: string;
}

/** Bank accounts sellers sent for review. Renders nothing when there are none. */
export function PendingBankAccounts() {
  const [rows, setRows] = useState<PendingBankRequest[]>([]);

  useEffect(() => {
    let alive = true;
    fetch('/api/admin/bank-account-requests', { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => alive && j?.success && setRows(j.data.requests))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  if (rows.length === 0) return null;

  return (
    <section className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-[#0F1111]" aria-labelledby="pending-bank-title">
      <h2 id="pending-bank-title" className="flex items-center gap-2 text-sm font-bold text-amber-950">
        <Landmark className="h-4 w-4" />
        {rows.length === 1 ? '1 seller bank account is waiting for review' : `${rows.length} seller bank accounts are waiting for review`}
      </h2>
      <ul className="mt-2 divide-y divide-amber-200">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span>
              <span className="font-semibold">{r.storeName}</span>
              <span className="text-[#565959]">
                {' '}
                · {r.isChange ? 'change to' : 'new'} {r.bankName} ending {r.last4} · sent{' '}
                {new Date(r.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
              </span>
            </span>
            <Link href={`/admin/vendors/${r.vendorId}`} className="font-semibold text-[#6A35A8] hover:underline">
              Review
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
