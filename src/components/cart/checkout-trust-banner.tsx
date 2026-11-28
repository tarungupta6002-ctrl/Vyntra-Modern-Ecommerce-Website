import React from 'react';
import Link from 'next/link';
import { RotateCcw } from 'lucide-react';
import { DEFAULT_RETURN_WINDOW_DAYS } from '@/lib/policy-constants';

/** The return policy in brief, as the Terms state it. */
export function CheckoutTrustBanner() {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-surface-container bg-surface-container p-4">
      <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-primary-fixed text-primary-container">
        <RotateCcw className="h-5 w-5" aria-hidden="true" />
      </div>
      <div className="text-xs leading-relaxed">
        <span className="block font-headline font-bold text-on-surface">{DEFAULT_RETURN_WINDOW_DAYS}-day returns on eligible items</span>
        <span className="text-on-surface-variant">
          Refund or replacement for damaged, defective or wrong items; exchange for size or fit. Some items, like innerwear and
          made-to-order products, can&apos;t be returned for a change of mind.{' '}
          <Link href="/terms" className="text-[#007185] underline">
            Return policy
          </Link>
        </span>
      </div>
    </div>
  );
}
