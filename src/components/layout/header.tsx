'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronDown, Heart, Menu, MapPin, Moon, Search, ShoppingBag, Sun, User, X } from 'lucide-react';
import { useTheme } from './theme';
import { isHeaderlessPath } from '@/components/layout/main-content';
import { BrandLogo } from './brand-logo';
import { useCartStore } from '@/store/cart-store';
import { useWishlistStore } from '@/store/wishlist-store';
import { useAddressStore } from '@/store/address-store';
import { useUserProfileStore } from '@/store/user-profile-store';
import { createClient } from '@/lib/supabase/client';
import { formatINR } from '@/lib/utils';
import { useEscapeKey } from '@/hooks/use-escape-key';
import { SearchSuggestionsPanel, saveRecentSearch, useSearchAutocomplete } from './search-suggestions';

// Palette shared with the footer: deep plum bar, soft lavender category strip, yellow for the cart.
const PLUM = '#3B1F5C';

const CATEGORIES = [
  // Only departments that have products.
  { name: 'All products', href: '/products' },
  { name: 'Fashion', href: '/fashion' },
  { name: 'Mobiles', href: '/mobiles' },
  { name: 'Electronics', href: '/electronics' },
  { name: 'Appliances', href: '/appliances' },
  { name: 'Books', href: '/books' },
  { name: 'New arrivals', href: '/products?sort=newest' },
];

interface HeaderProps {
  initialUser?: { fullName?: string; email?: string; isVendor?: boolean } | null;
  wishlistCount?: number;
}

/** Routes a search to the department it names (e.g. "laptop" → Electronics), else all products. */
function searchHref(q: string): string {
  const enc = encodeURIComponent(q);
  const s = q.toLowerCase();
  if (!q) return '/products';
  if (/\b(book|books|novel|paperback|hardcover|author|biography|manga|comic|ncert|upsc)\b/.test(s)) return `/books?q=${enc}`;
  if (/refrigerator|fridge|washing\s*machine|washer|dryer|air\s*conditioner|\bac\b|split\s*ac|microwave|chimney|dishwasher|geyser|water\s*purifier|vacuum|air\s*fryer|appliance/.test(s)) return `/appliances?q=${enc}`;
  if (/laptop|macbook|notebook|\bpc\b|computer|camera|dslr|headphone|earphone|earbud|soundbar|speaker|tablet|ipad/.test(s)) return `/electronics?q=${enc}`;
  if (/phone|mobile|smartphone|iphone|galaxy|oneplus|redmi|realme|vivo|oppo|pixel/.test(s)) return `/mobiles?q=${enc}`;
  if (/shoe|sneaker|footwear|sandal|boot|heel|loafer/.test(s)) return `/category/shoes?q=${enc}`;
  if (/watch|chronograph/.test(s)) return `/category/watches?q=${enc}`;
  return `/products?search=${enc}`;
}

export function Header({ initialUser = null, wishlistCount = 0 }: HeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [compact, setCompact] = useState(false);
  const headerRef = useRef<HTMLElement | null>(null);
  const { isDark, toggle: toggleTheme } = useTheme();
  const accountRef = useRef<HTMLDivElement | null>(null);

  const { toggleCart, getTotalItems, getSubtotal } = useCartStore();
  const { getTotalItems: getWishlistTotal } = useWishlistStore();
  const { addresses, getDefaultAddress, getSelectedAddress, setSelectedAddressId, fetchAddresses } = useAddressStore();
  const { fullName, email } = useUserProfileStore();
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(Boolean(initialUser));
  const [isVendor, setIsVendor] = useState<boolean>(Boolean(initialUser?.isVendor));
  const [isAdmin, setIsAdmin] = useState(false);

  // Location picker
  const [locationOpen, setLocationOpen] = useState(false);
  const [pincodeInput, setPincodeInput] = useState('');
  const [pincodeMessage, setPincodeMessage] = useState('');
  useEscapeKey(locationOpen, () => setLocationOpen(false));
  useEscapeKey(menuOpen, () => setMenuOpen(false));
  useEscapeKey(accountOpen, () => setAccountOpen(false));

  const activeAddress = mounted ? getSelectedAddress() || getDefaultAddress() : undefined;
  const isUserLoggedIn = mounted ? isAuthenticated : Boolean(initialUser);
  const displayName = fullName || initialUser?.fullName || '';
  const firstName = displayName.split(' ')[0];
  const displayEmail = email || initialUser?.email || '';

  // Session, profile and seller/admin status.
  useEffect(() => {
    setMounted(true);
    fetchAddresses();
    useWishlistStore.getState().syncWithDatabase();
    if (initialUser?.fullName) {
      useUserProfileStore.getState().updateProfile({ fullName: initialUser.fullName, email: initialUser.email });
    }
    try {
      const hasCookie = document.cookie.split(';').some((c) => c.trim().startsWith('sb-') && c.includes('-auth-token'));
      if (hasCookie) setIsAuthenticated(true);
    } catch {
      /* ignore */
    }

    const syncSessionToDb = async (accessToken?: string) => {
      try {
        await fetch('/api/auth/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
          credentials: 'include',
        });
      } catch (e) {
        console.warn('[Sync Listener Error]:', e);
      }
    };
    const checkRoles = async () => {
      try {
        const res = await fetch('/api/vendor/me', { cache: 'no-store' });
        if (!res.ok) {
          setIsVendor(false);
          setIsAdmin(false);
          return;
        }
        const json = await res.json();
        setIsVendor(Boolean(json?.data?.isVendor && json?.data?.vendorProfile?.status === 'APPROVED'));
        setIsAdmin(json?.data?.role === 'ADMIN' || json?.data?.role === 'SUPER_ADMIN');
      } catch {
        /* keep previous */
      }
    };

    try {
      const supabase = createClient();
      checkRoles();
      supabase.auth.getSession().then(async ({ data }) => {
        if (data.session?.user) {
          setIsAuthenticated(true);
          await syncSessionToDb(data.session.access_token);
          checkRoles();
          useCartStore.getState().syncWithDatabase();
          useWishlistStore.getState().syncWithDatabase();
          useUserProfileStore.getState().updateProfile({
            fullName: data.session.user.user_metadata?.full_name || data.session.user.email?.split('@')[0],
            email: data.session.user.email,
          });
        } else {
          setIsAuthenticated(false);
          setIsVendor(false);
          setIsAdmin(false);
        }
      });
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange(async (_event, session) => {
        setIsAuthenticated(!!session?.user);
        if (session?.user) {
          await syncSessionToDb(session.access_token);
          checkRoles();
          useUserProfileStore.getState().updateProfile({
            fullName: session.user.user_metadata?.full_name || session.user.email?.split('@')[0],
            email: session.user.email,
          });
        } else {
          setIsVendor(false);
          setIsAdmin(false);
        }
      });
      return () => subscription.unsubscribe();
    } catch {
      /* Supabase not configured */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Scrolling down tucks the category strip away; scrolling up (or reaching the top) brings it back.
  useEffect(() => {
    let lastY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (y < 80) setCompact(false);
      else if (y > lastY + 6) setCompact(true);
      else if (y < lastY - 6) setCompact(false);
      lastY = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Publish the header's visible height so sticky page elements can sit right below it.
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const publish = () => {
      const strip = el.querySelector<HTMLElement>('[data-category-strip]');
      const h = el.offsetHeight - (compact && strip ? strip.offsetHeight : 0);
      document.documentElement.style.setProperty('--header-h', `${h}px`);
    };
    publish();
    const ro = new ResizeObserver(publish);
    ro.observe(el);
    return () => ro.disconnect();
  }, [compact, mounted]);

  // Close the account menu on outside click and on navigation.
  useEffect(() => {
    if (!accountOpen) return;
    const onDown = (e: MouseEvent) => {
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) setAccountOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [accountOpen]);
  useEffect(() => {
    setAccountOpen(false);
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    document.body.style.overflow = locationOpen ? 'hidden' : '';
  }, [locationOpen]);

  const totalItems = mounted ? getTotalItems() : 0;
  const subtotal = mounted ? getSubtotal() : 0;
  const wishCount = mounted ? getWishlistTotal() : wishlistCount ?? 0;

  const runSearch = (raw: string) => {
    desktopSearch.close();
    mobileSearch.close();
    const q = raw.trim();
    saveRecentSearch(q);
    router.push(searchHref(q));
  };
  const autocomplete = {
    query: searchQuery,
    onNavigate: (href: string) => router.push(href),
    onSearch: (q: string) => {
      setSearchQuery(q);
      runSearch(q);
    },
  };
  const desktopSearch = useSearchAutocomplete(autocomplete);
  const mobileSearch = useSearchAutocomplete(autocomplete);

  if (isHeaderlessPath(pathname)) return null;

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runSearch(searchQuery);
  };

  const handlePincodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = pincodeInput.replace(/\D/g, '');
    if (clean.length !== 6) {
      setPincodeMessage('Enter a 6-digit pincode.');
      return;
    }
    let city = 'India';
    let state = 'India';
    try {
      const data = await fetch(`https://api.postalpincode.in/pincode/${clean}`).then((r) => r.json());
      const po = data?.[0]?.Status === 'Success' ? data[0].PostOffice?.[0] : null;
      if (po) {
        city = po.District || po.Name;
        state = po.State || 'India';
      }
    } catch {
      /* keep the pincode alone */
    }
    useAddressStore.getState().setDeliveryPincode(clean, city, state);
    setPincodeMessage(city !== 'India' ? `Showing delivery to ${city} ${clean}` : `Showing delivery to ${clean}`);
    setTimeout(() => setLocationOpen(false), 800);
  };

  const signOut = async () => {
    try {
      await createClient().auth.signOut();
      await fetch('/api/auth/logout', { method: 'POST' });
      setIsAuthenticated(false);
      setIsVendor(false);
      setIsAdmin(false);
      useUserProfileStore.getState().resetToDefault();
      router.push('/');
      router.refresh();
    } catch (e) {
      console.warn('Logout error', e);
    }
  };

  const isActive = (href: string) => {
    const [path, query] = href.split('?');
    if (query) return false;
    return path === '/products' ? pathname === '/products' : pathname === path || pathname.startsWith(`${path}/`);
  };

  const locationLabel = mounted && activeAddress ? `${activeAddress.city} ${activeAddress.pincode}`.trim() : 'Choose location';

  const searchForm = (variant: 'desktop' | 'mobile') => {
    const ac = variant === 'desktop' ? desktopSearch : mobileSearch;
    return (
      <form onSubmit={handleSearchSubmit} role="search" className="flex h-11 w-full items-center rounded-full bg-white pl-4 pr-1 ring-2 ring-transparent focus-within:ring-[#FFD814]">
        <Search className="h-4 w-4 shrink-0 text-[#8A8F8F]" aria-hidden="true" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={variant === 'desktop' ? 'Search for products, brands and more' : 'Search Vyntra'}
          aria-label="Search Vyntra"
          {...ac.inputProps}
          className="h-full min-w-0 flex-1 bg-transparent px-3 text-sm text-[#0F1111] outline-none placeholder:text-[#8A8F8F] [&::-webkit-search-cancel-button]:hidden"
        />
        <button type="submit" className="h-9 shrink-0 rounded-full bg-[#FFD814] px-4 text-sm font-semibold text-[#0F1111] hover:bg-[#F7CA00]">
          Search
        </button>
      </form>
    );
  };

  return (
    <header ref={headerRef} className="fixed left-0 top-0 z-50 w-full print:hidden">
      {/* Main bar */}
      <div className="text-white shadow-[0_1px_0_rgba(255,255,255,0.06)]" style={{ backgroundColor: PLUM }}>
        <div className="mx-auto flex h-14 max-w-[1400px] items-center gap-2 px-3 sm:gap-4 sm:px-5 md:h-16 lg:px-8">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full hover:bg-white/10 lg:hidden"
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={menuOpen}
            aria-controls="mobile-menu"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          <div className="shrink-0">
            <BrandLogo className="h-8 w-auto md:h-9" variant="light" showTagline={false} />
          </div>

          <button
            type="button"
            onClick={() => setLocationOpen(true)}
            className="hidden shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-left hover:bg-white/10 lg:flex"
            title="Choose delivery location"
          >
            <MapPin className="h-4 w-4 text-[#FFD814]" aria-hidden="true" />
            <span className="leading-tight">
              <span className="block text-[11px] text-white/70">Deliver to</span>
              <span suppressHydrationWarning className="block max-w-[130px] truncate text-[13px] font-semibold">
                {locationLabel}
              </span>
            </span>
          </button>

          <div ref={desktopSearch.containerRef} className="relative mx-auto hidden max-w-2xl flex-1 md:block">
            {searchForm('desktop')}
            <SearchSuggestionsPanel {...desktopSearch.panelProps} />
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-2 md:ml-0">
            {/* Light / dark */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDark ? 'Light mode' : 'Dark mode'}
              className="grid h-10 w-10 place-items-center rounded-full hover:bg-white/10 max-[389px]:hidden"
            >
              {isDark ? <Sun className="h-5 w-5" aria-hidden="true" /> : <Moon className="h-5 w-5" aria-hidden="true" />}
            </button>

            {/* Account */}
            <div ref={accountRef} className="relative">
              <button
                type="button"
                onClick={() => setAccountOpen((v) => !v)}
                aria-expanded={accountOpen}
                aria-haspopup="menu"
                className="flex h-10 items-center gap-2 rounded-full px-2 hover:bg-white/10 sm:px-3"
              >
                <User className="h-5 w-5" aria-hidden="true" />
                <span suppressHydrationWarning className="hidden max-w-[110px] truncate text-sm font-medium sm:inline">
                  {isUserLoggedIn ? (firstName ? `Hi, ${firstName}` : 'Account') : 'Sign in'}
                </span>
                <ChevronDown className="hidden h-3.5 w-3.5 opacity-70 sm:block" aria-hidden="true" />
                <span className="sr-only">Account menu</span>
              </button>
              {accountOpen && (
                <div role="menu" className="absolute right-0 top-full z-50 mt-2 w-72 rounded-2xl bg-white p-2 text-[#0F1111] shadow-2xl ring-1 ring-black/5">
                  <div className="px-3 pb-3 pt-2">
                    {isUserLoggedIn ? (
                      <>
                        <p className="truncate text-sm font-semibold">{displayName || 'Your account'}</p>
                        {displayEmail && <p className="truncate text-xs text-[#565959]">{displayEmail}</p>}
                      </>
                    ) : (
                      <>
                        <Link href="/login" className="flex h-10 items-center justify-center rounded-full bg-[#FFD814] text-sm font-semibold hover:bg-[#F7CA00]">
                          Sign in
                        </Link>
                        <p className="mt-2 text-center text-xs text-[#565959]">
                          New here?{' '}
                          <Link href="/login?mode=signup" className="font-medium text-[#007185] hover:underline">
                            Create an account
                          </Link>
                        </p>
                      </>
                    )}
                  </div>
                  <div className="border-t border-[#EEE8F4] py-1 text-sm">
                    {[
                      { label: 'Your account', href: '/account' },
                      { label: 'Orders and tracking', href: '/account?tab=orders' },
                      { label: 'Returns', href: '/account?tab=returns' },
                      { label: `Wishlist${wishCount ? ` (${wishCount})` : ''}`, href: '/account?tab=wishlist' },
                      { label: 'Saved addresses', href: '/account?tab=addresses' },
                      { label: 'Help and support', href: '/support' },
                    ].map((l) => (
                      <Link key={l.href} href={l.href} role="menuitem" className="block rounded-lg px-3 py-2 hover:bg-[#F6F4F9]">
                        {l.label}
                      </Link>
                    ))}
                  </div>
                  <div className="border-t border-[#EEE8F4] py-1 text-sm">
                    <Link
                      href={isVendor ? '/vendor' : '/become-seller'}
                      role="menuitem"
                      className="block rounded-lg px-3 py-2 font-medium hover:bg-[#F6F4F9]"
                      style={{ color: PLUM }}
                    >
                      {isVendor ? 'Seller Central' : 'Sell on Vyntra'}
                    </Link>
                    {isAdmin && (
                      <Link href="/admin" role="menuitem" className="block rounded-lg px-3 py-2 font-medium hover:bg-[#F6F4F9]" style={{ color: PLUM }}>
                        Admin
                      </Link>
                    )}
                    {isUserLoggedIn && (
                      <button type="button" role="menuitem" onClick={signOut} className="block w-full rounded-lg px-3 py-2 text-left text-[#B12704] hover:bg-[#F6F4F9]">
                        Sign out
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Wishlist */}
            <Link
              href="/account?tab=wishlist"
              aria-label={`Wishlist, ${wishCount} items`}
              className="relative grid h-10 w-10 place-items-center rounded-full hover:bg-white/10 max-[359px]:hidden"
            >
              <Heart className="h-5 w-5" aria-hidden="true" />
              {wishCount > 0 && (
                <span suppressHydrationWarning className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-[#FFD814] px-1 text-[10px] font-bold text-[#0F1111]">
                  {wishCount}
                </span>
              )}
            </Link>

            {/* Cart */}
            <button
              type="button"
              onClick={toggleCart}
              id="header-cart-btn"
              aria-label={`Cart, ${totalItems} items`}
              className="flex h-10 items-center gap-2 rounded-full bg-[#FFD814] pl-3 pr-3.5 text-sm font-semibold text-[#0F1111] transition hover:bg-[#F7CA00]"
            >
              <ShoppingBag className="h-[18px] w-[18px]" aria-hidden="true" />
              <span id="header-cart-count" suppressHydrationWarning className="tabular-nums">
                {totalItems}
              </span>
              <span suppressHydrationWarning className="hidden tabular-nums xl:inline">
                · {formatINR(subtotal)}
              </span>
            </button>
          </div>
        </div>

        {/* Phone search */}
        <div ref={mobileSearch.containerRef} className="relative px-3 pb-2.5 md:hidden">
          {searchForm('mobile')}
          <SearchSuggestionsPanel {...mobileSearch.panelProps} />
        </div>
      </div>

      {/* Category strip: tucks away while scrolling down */}
      <div
        data-category-strip
        className={`overflow-hidden bg-[#E6DEF0] transition-[max-height,opacity] duration-200 motion-reduce:transition-none ${compact ? 'max-h-0 opacity-0' : 'max-h-12 opacity-100'}`}
        style={{ color: PLUM }}
      >
        <div className="mx-auto flex h-10 max-w-[1400px] items-center justify-between gap-4 px-3 sm:px-5 md:h-11 lg:px-8">
          <nav aria-label="Departments" className="no-scrollbar -mx-1 flex items-center gap-1 overflow-x-auto">
            {CATEGORIES.map((c) => {
              const active = isActive(c.href);
              return (
                <Link
                  key={c.name}
                  href={c.href}
                  aria-current={active ? 'page' : undefined}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-sm transition ${active ? 'bg-white font-semibold shadow-sm' : 'font-medium hover:bg-white/60'}`}
                >
                  {c.name}
                </Link>
              );
            })}
          </nav>
          <div className="hidden shrink-0 items-center gap-1 text-sm font-medium lg:flex">
            <Link href="/become-seller" className="rounded-full px-3 py-1.5 hover:bg-white/60">
              Sell on Vyntra
            </Link>
            <Link href="/support" className="rounded-full px-3 py-1.5 hover:bg-white/60">
              Help
            </Link>
          </div>
        </div>
      </div>

      {/* Phone menu */}
      {menuOpen && (
        <div id="mobile-menu" className="max-h-[calc(100vh-110px)] overflow-y-auto border-t border-white/10 bg-white px-4 py-4 text-[#0F1111] shadow-xl lg:hidden">
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              setLocationOpen(true);
            }}
            className="flex w-full items-center gap-2 rounded-2xl bg-[#F6F4F9] px-4 py-3 text-left text-sm"
          >
            <MapPin className="h-4 w-4" style={{ color: PLUM }} aria-hidden="true" />
            <span suppressHydrationWarning>
              Deliver to <span className="font-semibold">{locationLabel}</span>
            </span>
          </button>
          <p className="mt-5 px-1 text-xs font-semibold text-[#565959]">Shop</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {CATEGORIES.map((c) => (
              <Link key={c.name} href={c.href} className="rounded-xl bg-[#F6F4F9] px-3 py-3 text-sm font-medium" style={{ color: PLUM }}>
                {c.name}
              </Link>
            ))}
          </div>
          <div className="mt-5 grid grid-cols-2 gap-2 text-sm">
            <Link href={isUserLoggedIn ? '/account' : '/login'} className="rounded-xl px-3 py-3 ring-1 ring-[#E3DDEA]">
              {isUserLoggedIn ? 'Your account' : 'Sign in'}
            </Link>
            <Link href="/account?tab=orders" className="rounded-xl px-3 py-3 ring-1 ring-[#E3DDEA]">
              Orders
            </Link>
            <Link href="/support" className="rounded-xl px-3 py-3 ring-1 ring-[#E3DDEA]">
              Help and support
            </Link>
            <Link href={isVendor ? '/vendor' : '/become-seller'} className="rounded-xl px-3 py-3 ring-1 ring-[#E3DDEA]">
              {isVendor ? 'Seller Central' : 'Sell on Vyntra'}
            </Link>
            <button type="button" onClick={toggleTheme} className="col-span-2 flex items-center gap-2 rounded-xl px-3 py-3 text-left ring-1 ring-[#E3DDEA]">
              {isDark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
              {isDark ? 'Light mode' : 'Dark mode'}
            </button>
          </div>
        </div>
      )}

      {/* Delivery location picker */}
      {locationOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="location-heading"
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
          onClick={() => setLocationOpen(false)}
        >
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-3xl bg-white p-6 text-[#0F1111] shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 id="location-heading" className="text-lg font-semibold">
                Where should we deliver?
              </h2>
              <button type="button" onClick={() => setLocationOpen(false)} aria-label="Close" autoFocus className="grid h-9 w-9 place-items-center rounded-full hover:bg-[#F6F4F9]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 text-sm text-[#565959]">Used to show where your order goes. You choose the exact address at checkout.</p>

            {isUserLoggedIn && addresses.filter((a) => !a.id.startsWith('pin-')).length > 0 && (
              <div className="mt-5 space-y-2" role="radiogroup" aria-label="Saved addresses">
                {addresses
                  .filter((a) => !a.id.startsWith('pin-'))
                  .map((addr) => {
                    const selected = activeAddress?.id === addr.id;
                    return (
                      <button
                        key={addr.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => {
                          setSelectedAddressId(addr.id);
                          setLocationOpen(false);
                        }}
                        className={`flex w-full items-start gap-3 rounded-2xl border p-3 text-left text-sm ${selected ? 'border-[#3B1F5C] ring-1 ring-[#3B1F5C]' : 'border-[#E3DDEA] hover:border-[#8A7AA3]'}`}
                      >
                        <span className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full ${selected ? 'bg-[#3B1F5C]' : 'ring-1 ring-[#8A8F8F]'}`}>
                          {selected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                        </span>
                        <span className="min-w-0">
                          <span className="font-medium">{addr.name}</span>
                          <span className="block truncate text-[#565959]">
                            {addr.city}, {addr.state} {addr.pincode}
                          </span>
                        </span>
                      </button>
                    );
                  })}
              </div>
            )}
            {!isUserLoggedIn && (
              <div className="mt-5 flex items-center justify-between gap-3 rounded-2xl bg-[#F6F4F9] p-4 text-sm">
                <span>Sign in to use your saved addresses.</span>
                <Link href="/login" onClick={() => setLocationOpen(false)} className="shrink-0 rounded-full bg-[#FFD814] px-4 py-2 font-semibold hover:bg-[#F7CA00]">
                  Sign in
                </Link>
              </div>
            )}

            <form onSubmit={handlePincodeSubmit} className="mt-5">
              <label htmlFor="header-pincode" className="text-sm font-medium">
                Or enter a pincode
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  id="header-pincode"
                  inputMode="numeric"
                  maxLength={6}
                  value={pincodeInput}
                  onChange={(e) => {
                    setPincodeInput(e.target.value.replace(/\D/g, ''));
                    setPincodeMessage('');
                  }}
                  className="h-11 min-w-0 flex-1 rounded-xl px-3.5 text-sm outline-none ring-1 ring-[#D5D9D9] focus:ring-2 focus:ring-[#3B1F5C]"
                />
                <button type="submit" className="h-11 rounded-full px-5 text-sm font-semibold text-white" style={{ backgroundColor: PLUM }}>
                  Apply
                </button>
              </div>
              {pincodeMessage && <p className="mt-2 text-sm text-[#067D62]">{pincodeMessage}</p>}
            </form>
          </div>
        </div>
      )}
    </header>
  );
}
