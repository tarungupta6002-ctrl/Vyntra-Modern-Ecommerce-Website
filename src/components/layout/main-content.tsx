'use client';

import React from 'react';
import { usePathname } from 'next/navigation';

/** Pages that hide the site header (sign-in and the seller/admin consoles) need no room for it. */
export function isHeaderlessPath(pathname: string | null): boolean {
  return (
    pathname === '/login' ||
    pathname === '/signup' ||
    Boolean(pathname?.startsWith('/admin')) ||
    Boolean(pathname?.startsWith('/vendor'))
  );
}

/** <main>, padded below the fixed header (146px tall on phones, 100px from md up) where it shows. */
export function MainContent({ children }: { children: React.ReactNode }) {
  const bare = isHeaderlessPath(usePathname());
  return (
    <main className={`flex-1 w-full print:p-0 ${bare ? '' : 'pt-[146px] md:pt-[100px] print:pt-0'}`}>{children}</main>
  );
}
