import React from 'react';
import Link from 'next/link';

/** Title row used at the top of every Seller Central and Admin page. */
export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-[#3B1F5C]">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-[#565959]">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

type Tone = 'neutral' | 'good' | 'warn' | 'info';

const TONE: Record<Tone, string> = {
  neutral: 'text-[#0F1111]',
  good: 'text-[#067D62]',
  warn: 'text-[#B7791F]',
  info: 'text-[#6A35A8]',
};

/** A row of headline numbers. */
export function StatRow({
  items,
}: {
  items: { label: string; value: React.ReactNode; tone?: Tone; hint?: string; href?: string }[];
}) {
  return (
    <dl
      className={`grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-[#E3DDEA] bg-[#E3DDEA] shadow-sm [&>div:last-child:nth-child(odd)]:col-span-2 lg:[&>div:last-child:nth-child(odd)]:col-span-1 ${
        items.length === 3 ? 'lg:grid-cols-3' : items.length === 5 ? 'lg:grid-cols-5' : 'lg:grid-cols-4'
      }`}
    >
      {items.map((s) => {
        const body = (
          <>
            <dt className="text-xs font-medium text-[#565959]">{s.label}</dt>
            <dd className={`mt-1 text-2xl font-bold tabular-nums ${TONE[s.tone || 'neutral']}`}>{s.value}</dd>
            {s.hint && <p className="mt-0.5 text-xs text-[#6F7373]">{s.hint}</p>}
          </>
        );
        return s.href ? (
          <Link key={s.label} href={s.href} className="block bg-white px-5 py-4 transition-colors hover:bg-[#F6F3F9] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#6A35A8]">
            {body}
          </Link>
        ) : (
          <div key={s.label} className="bg-white px-5 py-4">
            {body}
          </div>
        );
      })}
    </dl>
  );
}

/**
 * The three button styles used across Seller Central and Admin.
 * primary: the main action on a page or dialog. secondary: everything else. danger: delete, reject, cancel.
 */
export const consoleButton = {
  primary:
    'inline-flex items-center justify-center gap-1.5 rounded-full border border-[#3B1F5C] bg-[#3B1F5C] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#2C1745] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A35A8] disabled:opacity-60',
  secondary:
    'inline-flex items-center justify-center gap-1.5 rounded-full border border-[#D9D2E3] bg-white px-4 py-2 text-sm font-semibold text-[#3B1F5C] shadow-sm transition-colors hover:bg-[#F6F3F9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6A35A8] disabled:opacity-60',
  danger:
    'inline-flex items-center justify-center gap-1.5 rounded-full border border-[#B12704] bg-[#B12704] px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#8F1F03] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B12704] disabled:opacity-60',
};

/** "OUT_FOR_DELIVERY" -> "Out for delivery"; keeps short codes such as UPI, COD or QC as they are. */
export function humanize(value: string | null | undefined): string {
  if (!value) return '';
  if (/^[A-Z]{2,4}$/.test(value)) return value;
  const words = value.replace(/_/g, ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
