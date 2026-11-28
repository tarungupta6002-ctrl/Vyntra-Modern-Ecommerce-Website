'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Dark mode for the storefront. The choice is stored in localStorage ("light" | "dark"); with no
 * stored choice the device setting is followed. Seller Central and Admin always stay light.
 */
export const THEME_STORAGE_KEY = 'vyntra-theme';
type Choice = 'light' | 'dark';

const LIGHT_ONLY = /^\/(admin|vendor)(\/|$)/;

function wantsDark(pathname: string): boolean {
  if (LIGHT_ONLY.test(pathname)) return false;
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    /* storage blocked */
  }
  if (stored === 'dark') return true;
  if (stored === 'light') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function apply(pathname: string) {
  document.documentElement.classList.toggle('dark', wantsDark(pathname));
}

/** Runs before the page paints, so a dark-mode visitor never sees a white flash. */
export const themeBootScript = `(function(){try{var p=location.pathname;if(/^\\/(admin|vendor)(\\/|$)/.test(p))return;var s=localStorage.getItem('${THEME_STORAGE_KEY}');var d=s==='dark'||(s!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;

/** Keeps the class right on client-side navigation (into or out of Seller Central/Admin) and when the device setting changes. */
export function ThemeSync() {
  const pathname = usePathname() || '/';
  useEffect(() => {
    apply(pathname);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => apply(pathname);
    mq.addEventListener('change', onChange);
    window.addEventListener('vyntra-theme-change', onChange);
    return () => {
      mq.removeEventListener('change', onChange);
      window.removeEventListener('vyntra-theme-change', onChange);
    };
  }, [pathname]);
  return null;
}

/** Current mode and a toggle that remembers the visitor's choice. */
export function useTheme() {
  const pathname = usePathname() || '/';
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const sync = () => setIsDark(document.documentElement.classList.contains('dark'));
    sync();
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => obs.disconnect();
  }, []);

  const toggle = useCallback(() => {
    const next: Choice = document.documentElement.classList.contains('dark') ? 'light' : 'dark';
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      /* storage blocked: still switch for this page view */
    }
    document.documentElement.classList.toggle('dark', next === 'dark' && !LIGHT_ONLY.test(pathname));
    window.dispatchEvent(new Event('vyntra-theme-change'));
  }, [pathname]);

  return { isDark, toggle };
}
