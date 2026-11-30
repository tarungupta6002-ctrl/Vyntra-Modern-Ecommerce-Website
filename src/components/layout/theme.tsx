'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Dark mode for the whole site: storefront, Seller Central and Admin share one setting. The choice
 * is stored in localStorage ("light" | "dark"); with no stored choice the device setting is followed.
 */
export const THEME_STORAGE_KEY = 'vyntra-theme';
type Choice = 'light' | 'dark';

function wantsDark(): boolean {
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

function apply() {
  document.documentElement.classList.toggle('dark', wantsDark());
}

/** Runs before the page paints, so a dark-mode visitor never sees a white flash. */
export const themeBootScript = `(function(){try{var s=localStorage.getItem('${THEME_STORAGE_KEY}');var d=s==='dark'||(s!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;

/** Keeps the class right on client-side navigation and when the device setting changes. */
export function ThemeSync() {
  const pathname = usePathname() || '/';
  useEffect(() => {
    apply();
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => apply();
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
    document.documentElement.classList.toggle('dark', next === 'dark');
    window.dispatchEvent(new Event('vyntra-theme-change'));
  }, []);

  return { isDark, toggle };
}
