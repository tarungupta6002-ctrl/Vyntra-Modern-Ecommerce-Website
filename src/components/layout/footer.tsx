'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUp, Banknote, Landmark, Lock, RotateCcw, Store, Truck } from 'lucide-react';
import { BrandLogo } from './brand-logo';
import { isHeaderlessPath } from './main-content';
import { DEFAULT_RETURN_WINDOW_DAYS } from '@/lib/policy-constants';

// Footer palette: soft lavender band, near-white body, deep plum text.
const PLUM = '#3B1F5C';

const PROMISES = [
  { icon: Truck, line1: 'Free delivery', line2: 'across India' },
  { icon: RotateCcw, line1: `${DEFAULT_RETURN_WINDOW_DAYS}-day returns`, line2: 'on eligible items' },
  { icon: Lock, line1: 'Secure payments', line2: 'handled by Razorpay' },
  { icon: Store, line1: 'Every seller', line2: 'reviewed before listing' },
];

const COLUMNS: Array<{ title: string; links: Array<{ label: string; href: string }> }> = [
  {
    title: 'Shop',
    links: [
      { label: 'Fashion', href: '/fashion' },
      { label: 'Mobiles', href: '/mobiles' },
      { label: 'Laptops and electronics', href: '/electronics' },
      { label: 'Home appliances', href: '/appliances' },
      { label: 'Books', href: '/books' },
      { label: 'New arrivals', href: '/products?sort=newest' },
    ],
  },
  {
    title: 'Your account',
    links: [
      { label: 'Your orders', href: '/account?tab=orders' },
      { label: 'Returns', href: '/account?tab=returns' },
      { label: 'Wishlist', href: '/account?tab=wishlist' },
      { label: 'Saved addresses', href: '/account?tab=addresses' },
      { label: 'Login and security', href: '/account?tab=profile' },
    ],
  },
  {
    title: 'Vyntra',
    links: [
      { label: 'Help and support', href: '/support' },
      { label: 'Sell on Vyntra', href: '/become-seller' },
      { label: 'Terms of Use', href: '/terms' },
      { label: 'Privacy Policy', href: '/privacy' },
    ],
  },
];

// Card networks and UPI that Razorpay takes for Vyntra (Amex/Diners need separate activation, so not shown).
const PAY_LOGOS = [
  { src: '/payment/upi.svg', alt: 'UPI' },
  { src: '/payment/visa.svg', alt: 'Visa' },
  { src: '/payment/mastercard.svg', alt: 'Mastercard' },
  { src: '/payment/rupay.svg', alt: 'RuPay' },
];

export function Footer() {
  const pathname = usePathname();
  if (isHeaderlessPath(pathname)) return null;

  return (
    <footer className="mt-16 w-full print:hidden" style={{ color: PLUM }}>
      {/* Lavender band: one real call to action (no newsletter, there is none to sign up to) */}
      <div className="border-t-4 bg-[#E6DEF0]" style={{ borderColor: PLUM }}>
        <div className="mx-auto flex max-w-[1200px] flex-col gap-5 px-4 py-8 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-10">
          <div>
            <p className="text-xl font-semibold tracking-tight">Have something to sell?</p>
            <p className="mt-1 max-w-md text-sm leading-relaxed text-[#4A3A63]">
              List your products for shoppers across India. No listing fee; you ship from your own pickup address.
            </p>
          </div>
          <Link
            href="/become-seller"
            className="inline-flex h-12 shrink-0 items-center justify-center rounded-full px-7 text-sm font-semibold text-white transition hover:opacity-90"
            style={{ backgroundColor: PLUM }}
          >
            Start selling
          </Link>
        </div>
      </div>

      <div className="bg-[#F6F4F9]">
        {/* Logo and link columns */}
        <div className="mx-auto grid max-w-[1200px] grid-cols-2 gap-x-6 gap-y-10 px-4 py-12 sm:px-6 md:grid-cols-4 lg:px-10">
          <div className="col-span-2 md:col-span-1">
            <BrandLogo className="h-11 w-auto" variant="dark" />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-[#4A3A63]">
              Fashion, mobiles, laptops, home appliances and books from sellers across India.
            </p>
          </div>
          {COLUMNS.map((col) => (
            <nav key={col.title} aria-label={col.title}>
              <h2 className="text-[15px] font-semibold">{col.title}</h2>
              <ul className="mt-4 space-y-2.5 text-sm text-[#2E2440]">
                {col.links.map((l) => (
                  <li key={l.label}>
                    <Link href={l.href} className="hover:underline">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        {/* What every order gets */}
        <div className="mx-auto max-w-[1200px] px-4 sm:px-6 lg:px-10">
          <ul className="grid grid-cols-2 gap-6 border-y border-[#DCD3E8] py-7 lg:grid-cols-4">
            {PROMISES.map(({ icon: Icon, line1, line2 }) => (
              <li key={line1} className="flex items-center gap-3.5">
                <Icon className="h-8 w-8 shrink-0" strokeWidth={1.6} aria-hidden="true" />
                <p className="text-sm leading-tight">
                  <span className="block font-semibold">{line1}</span>
                  <span className="block text-[#4A3A63]">{line2}</span>
                </p>
              </li>
            ))}
          </ul>
        </div>

        {/* Bottom bar: copyright and how you can pay */}
        <div className="mx-auto flex max-w-[1200px] flex-col gap-5 px-4 py-6 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:px-10">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[#4A3A63]">
            <span>© {new Date().getFullYear()} Vyntra</span>
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="inline-flex items-center gap-1 hover:underline"
            >
              <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
              Back to top
            </button>
          </div>

          <ul className="flex flex-wrap items-center gap-2" aria-label="Ways to pay">
            {PAY_LOGOS.map((p) => (
              <li key={p.alt} className="flex h-9 w-[60px] items-center justify-center rounded-md bg-white px-2 ring-1 ring-[#DCD3E8]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.src} alt={p.alt} title={p.alt} className="max-h-5 w-auto max-w-full" loading="lazy" />
              </li>
            ))}
            <li className="flex h-9 items-center gap-1.5 rounded-md bg-white px-2.5 text-xs font-semibold ring-1 ring-[#DCD3E8]">
              <Landmark className="h-4 w-4" aria-hidden="true" />
              Net banking
            </li>
            <li className="flex h-9 items-center gap-1.5 rounded-md bg-white px-2.5 text-xs font-semibold ring-1 ring-[#DCD3E8]">
              <Banknote className="h-4 w-4" aria-hidden="true" />
              Cash on Delivery
            </li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
