'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronDown, ExternalLink, HelpCircle, LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import { BrandLogo } from '@/components/layout/brand-logo';
import { createClient } from '@/lib/supabase/client';
import { useUserProfileStore } from '@/store/user-profile-store';
import { useTheme } from '@/components/layout/theme';

export interface ConsoleNavItem {
  name: string;
  href: string;
  icon: React.ElementType;
  /** Match only this exact path (for a section's home page). */
  exact?: boolean;
}

export interface ConsoleNavGroup {
  label?: string;
  items: ConsoleNavItem[];
}

export interface ConsoleShellProps {
  /** Shown next to the logo, e.g. "Seller Central". */
  title: string;
  homeHref: string;
  navGroups: ConsoleNavGroup[];
  /** Card at the top of the sidebar (store, role...). */
  sideBlock?: React.ReactNode;
  user: { name: string; email: string };
  /** Extra links in the account menu. */
  menuLinks?: { label: string; href: string }[];
  children: React.ReactNode;
}

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((n) => n[0]!.toUpperCase())
      .join('') || '?'
  );
}

function NavList({ groups, pathname, onNavigate }: { groups: ConsoleNavGroup[]; pathname: string; onNavigate?: () => void }) {
  return (
    <nav aria-label="Main" className="space-y-5">
      {groups.map((group, gi) => (
        <div key={group.label || gi}>
          {group.label && <p className="px-3 pb-1.5 text-xs font-semibold text-[#7A6E8A]">{group.label}</p>}
          <ul className="space-y-0.5">
            {group.items.map(({ name, href, icon: Icon, exact }) => {
              const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={onNavigate}
                    aria-current={active ? 'page' : undefined}
                    className={`relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#6A35A8] ${
                      active ? 'bg-[#EEE6F7] font-semibold text-[#3B1F5C]' : 'text-[#3A3346] hover:bg-[#F6F3F9]'
                    }`}
                  >
                    {active && <span className="absolute inset-y-1.5 left-0 w-1 rounded-r bg-[#6A35A8]" aria-hidden />}
                    <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? 'text-[#6A35A8]' : 'text-[#7A6E8A]'}`} />
                    {name}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/**
 * Frame shared by Seller Central and Admin: a slim top bar, a grouped sidebar on large screens
 * and a drawer on small ones. Pages render their own header with PageHeader.
 */
export function ConsoleShell({ title, homeHref, navGroups, sideBlock, user, menuLinks = [], children }: ConsoleShellProps) {
  const pathname = usePathname() || '';
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const { isDark, toggle: toggleTheme } = useTheme();

  useEffect(() => {
    setDrawerOpen(false);
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen && !drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setDrawerOpen(false);
      }
    };
    const onClick = (e: MouseEvent) => {
      if (menuOpen && menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [menuOpen, drawerOpen]);

  const signOut = async () => {
    setSigningOut(true);
    try {
      await createClient().auth.signOut();
      await fetch('/api/auth/logout', { method: 'POST' });
      useUserProfileStore.getState().resetToDefault();
      router.push('/');
      router.refresh();
    } catch {
      setSigningOut(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F6F3F9] font-sans text-[#0F1111] print:mt-0">
      <header className="sticky top-0 z-40 h-14 bg-[#3B1F5C] text-white shadow-[0_1px_0_rgba(0,0,0,0.15)] print:hidden" data-console-header>
        <div className="flex h-full items-center gap-3 px-3 sm:px-5">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="rounded-md p-2 text-white/90 hover:bg-white/10 lg:hidden"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <Link href={homeHref} className="flex items-center gap-2.5" aria-label={`${title} home`}>
            <BrandLogo asLink={false} variant="light" className="h-7 w-auto" />
            <span className="hidden border-l border-white/20 pl-2.5 text-sm font-semibold sm:inline">{title}</span>
          </Link>

          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <Link
              href="/"
              target="_blank"
              className="hidden items-center gap-1.5 rounded-md px-3 py-1.5 text-sm text-white/85 hover:bg-white/10 hover:text-white sm:flex"
            >
              View storefront <ExternalLink className="h-3.5 w-3.5" />
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-md p-2 text-white/85 hover:bg-white/10 hover:text-white"
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDark ? 'Light mode' : 'Dark mode'}
            >
              {isDark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>
            <Link href="/support" className="rounded-md p-2 text-white/85 hover:bg-white/10 hover:text-white" aria-label="Help">
              <HelpCircle className="h-5 w-5" />
            </Link>
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className="flex items-center gap-2 rounded-md py-1 pl-1 pr-2 hover:bg-white/10"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FFD814] text-xs font-bold text-[#3B1F5C]" data-avatar>
                  {initials(user.name)}
                </span>
                <span className="hidden max-w-[140px] truncate text-sm md:inline">{user.name}</span>
                <ChevronDown className="hidden h-4 w-4 text-white/70 md:block" />
              </button>
              {menuOpen && (
                <div role="menu" className="absolute right-0 mt-2 w-64 overflow-hidden rounded-xl border border-[#E3DDEA] bg-white text-[#0F1111] shadow-lg">
                  <div className="border-b border-[#E3DDEA] px-4 py-3">
                    <p className="truncate text-sm font-semibold">{user.name}</p>
                    <p className="truncate text-xs text-[#565959]">{user.email}</p>
                  </div>
                  {menuLinks.map((l) => (
                    <Link key={l.href} role="menuitem" href={l.href} className="block px-4 py-2.5 text-sm hover:bg-[#F8F6FB]">
                      {l.label}
                    </Link>
                  ))}
                  <button
                    role="menuitem"
                    type="button"
                    onClick={signOut}
                    disabled={signingOut}
                    className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-sm hover:bg-[#F8F6FB] disabled:opacity-60"
                  >
                    <LogOut className="h-4 w-4 text-[#565959]" /> Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <div className="flex flex-1">
        <aside className="sticky top-14 hidden h-[calc(100vh-3.5rem)] w-60 shrink-0 flex-col gap-5 overflow-y-auto border-r border-[#E3DDEA] bg-white px-3 py-5 lg:flex print:hidden">
          {sideBlock}
          <NavList groups={navGroups} pathname={pathname} />
        </aside>

        {drawerOpen && (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
            <button type="button" className="absolute inset-0 bg-black/40" onClick={() => setDrawerOpen(false)} aria-label="Close menu" />
            <div className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col gap-5 overflow-y-auto bg-white px-3 py-4 shadow-xl">
              <div className="flex items-center justify-between px-1">
                <span className="text-sm font-semibold">{title}</span>
                <button type="button" onClick={() => setDrawerOpen(false)} className="rounded-md p-2 hover:bg-[#F6F3F9]" aria-label="Close menu">
                  <X className="h-5 w-5" />
                </button>
              </div>
              {sideBlock}
              <NavList groups={navGroups} pathname={pathname} onNavigate={() => setDrawerOpen(false)} />
              <Link href="/" className="mt-auto flex items-center gap-2 px-3 py-2 text-sm text-[#6A35A8] hover:underline">
                View storefront <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        )}

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8 print:p-0">
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
