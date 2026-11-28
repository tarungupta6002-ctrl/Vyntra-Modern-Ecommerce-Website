import React from 'react';
import Link from 'next/link';
import { RotateCcw } from 'lucide-react';
import { DEFAULT_RETURN_WINDOW_DAYS } from '@/lib/policy-constants';

/** The return policy in brief, as the Terms state it. */
export function CheckoutTrustBanner() {
  return (
    <div className="flex items-start gap-3 rounded-3xl bg-[#F7F8F8] p-5 text-[#0F1111]">
      <RotateCcw className="mt-0.5 h-5 w-5 shrink-0 text-[#565959]" aria-hidden="true" />
      <div className="text-sm leading-relaxed">
        <p className="font-semibold">{DEFAULT_RETURN_WINDOW_DAYS}-day returns on eligible items</p>
        <p className="mt-1 text-[#565959]">
          Refund or replacement for damaged, defective or wrong items; exchange for size or fit. Innerwear, made-to-order and
          some other items can&apos;t be returned for a change of mind.{' '}
          <Link href="/terms" className="text-[#007185] underline">
            Return policy
          </Link>
        </p>
      </div>
    </div>
  );
}
