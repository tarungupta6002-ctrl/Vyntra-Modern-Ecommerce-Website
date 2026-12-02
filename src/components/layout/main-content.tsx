'use client';

import React from 'react';
import { usePathname } from 'next/navigation';

/** Pages that hide the site header (sign-in and the seller/admin consoles) need no room for it. */
export function isHeaderlessPath(pathname: string | null): boolean {
  return (
    pathname === '/login' ||
    pathname === '/signup' ||
    pathname === '/two-step' ||
    Boolean(pathname?.startsWith('/admin')) ||
    Boolean(pathname?.startsWith('/vendor'))
  );
}

/** <main>, padded below the fixed header (150px tall on phones, 108px from md up) where it shows. */
export function MainContent({ children }: { children: React.ReactNode }) {
  const bare = isHeaderlessPath(usePathname());
  return (
    <main className={`flex-1 w-full print:p-0 ${bare ? '' : 'bg-[#FCFAFE] pt-[150px] md:pt-[108px] print:bg-white print:pt-0'}`}>{children}</main>
  );
}
