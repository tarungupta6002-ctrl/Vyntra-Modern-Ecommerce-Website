'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  Package,
  Plus,
  Search,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Edit,
  Trash2,
  Eye,
  RefreshCw,
  Store,
  Layers,
  ArrowRight,
  X,
  Image as ImageIcon,
  Check,
  Sparkles,
  Clock,
  ShieldCheck,
  ShieldAlert,
} from 'lucide-react';
import { VendorPageHeader, VendorStats, vendorButton } from '@/components/vendor/vendor-ui';

import { CometSpinner } from '@/components/ui/loading-spinner';
import { useEscapeKey } from '@/hooks/use-escape-key';
interface VendorProduct {
  id: string;
  title: string;
  subtitle?: string | null;
  slug: string;
  brand: string;
  price: number;
  originalPrice: number;
  isPublished: boolean;
  status: 'PUBLISHED' | 'DRAFT';
  reviewStatus?: 'NOT_SUBMITTED' | 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewNote?: string | null;
  category: { id: string; name: string; slug: string };
  image: string;
  images: Array<{ id: string; url: string; isPrimary: boolean }>;
  totalStock: number;
  /** Sold, not shipped yet: still in hand but no longer available. */
  waitingToShip?: number;
  variantsCount: number;
  rating: number;
  reviewCount: number;
  isOriginalCreator?: boolean;
  listingType?: string;
  isBuyBoxWinner?: boolean;
  offerId?: string;
  createdAt: string;
  updatedAt: string;
}

interface CategoryOption {
  id: string;
  name: string;
  slug: string;
}

interface VendorSession {
  userId: string;
  email: string;
  name?: string;
  role: string;
  isVendor: boolean;
  vendorProfile: {
    id: string;
    storeName: string;
    storeSlug: string;
    status: string;
    isVerified: boolean;
  } | null;
  vendorApplication?: {
    id: string;
    storeName: string;
    storeSlug: string;
    status: 'SUBMITTED' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED';
    rejectionReason: string | null;
    documents?: any;
    createdAt: string;
  } | null;
}

function VendorProductsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editParam = searchParams.get('edit');

  const [session, setSession] = useState<VendorSession | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [products, setProducts] = useState<VendorProduct[]>([]);
  const [summary, setSummary] = useState<{ listings: number; live: number; drafts: number; inReview?: number; unitsInStock: number; waitingToShip?: number } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'published' | 'draft'>('all');

  // Modal State
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  useEscapeKey(Boolean(deleteConfirmId), () => setDeleteConfirmId(null));

  // Form Fields
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Onboarding Store State
  const [storeNameInput, setStoreNameInput] = useState('');
  const [isOnboarding, setIsOnboarding] = useState(false);

  // Show Toast
  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 4000);
  };

  // 1. Fetch Vendor Session
  const fetchSession = async () => {
    try {
      setSessionLoading(true);
      const res = await fetch('/api/vendor/me');
      const json = await res.json();
      if (json.success && json.data) {
        setSession(json.data);
      } else {
        setSession(null);
      }
    } catch (err) {
      setSession(null);
    } finally {
      setSessionLoading(false);
    }
  };

  // 2. Fetch Products
  const fetchProducts = async () => {
    try {
      setIsLoading(true);
      const params = new URLSearchParams();
      if (searchQuery) params.append('search', searchQuery);
      if (statusFilter !== 'all') params.append('status', statusFilter);

      const res = await fetch(`/api/vendor/products?${params.toString()}`);
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setProducts(json.data);
        if (json.meta?.summary) setSummary(json.meta.summary);
      } else {
        setProducts([]);
      }
    } catch (err) {
      setProducts([]);
    } finally {
      setIsLoading(false);
    }
  };

  // 3. Fetch Categories

  useEffect(() => {
    fetchSession();
  }, []);

  useEffect(() => {
    if (session?.isVendor && session.vendorProfile) {
      fetchProducts();
    }
  }, [session, statusFilter]);

  // Old links with ?edit=<id> open the product's edit page.
  useEffect(() => {
    if (editParam) router.replace(`/vendor/products/${encodeURIComponent(String(editParam))}/edit`);
  }, [editParam, router]);

  // Handle Search Debounce
  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchProducts();
  };

  const handleTogglePublish = async (prod: VendorProduct) => {
    try {
      const res = await fetch(`/api/vendor/products/${prod.id}/publish`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isPublished: !prod.isPublished }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        showToast(json.data?.message || (prod.isPublished ? `"${prod.title}" is now a draft.` : `"${prod.title}" is live.`));
        fetchProducts();
      } else {
        showToast(json.error?.message || 'Action failed', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'Network error', 'error');
    }
  };

  // Handle Delete
  const handleDeleteProduct = async (id: string) => {
    try {
      const res = await fetch(`/api/vendor/products/${id}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (res.ok && json.success) {
        showToast('Product listing deleted successfully.');
        setDeleteConfirmId(null);
        fetchProducts();
      } else {
        showToast(json.error?.message || 'Failed to delete product', 'error');
      }
    } catch (err: any) {
      showToast(err.message || 'Network error', 'error');
    }
  };

  // Handle Merchant Onboarding Application Submission
  const handleOnboardVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsOnboarding(true);
    try {
      const res = await fetch('/api/vendor/onboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeName: storeNameInput.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        showToast('Application submitted! Your merchant profile is now pending administrator review.');
        await fetchSession();
      } else {
        showToast(json.error?.message || 'Failed to submit application', 'error');
        await fetchSession();
      }
    } catch (err: any) {
      showToast(err.message || 'Error onboarding vendor', 'error');
    } finally {
      setIsOnboarding(false);
    }
  };

  const handleCheckStatus = async () => {
    setIsCheckingStatus(true);
    try {
      await fetchSession();
      showToast('Merchant profile status refreshed.');
    } catch (err) {
      showToast('Failed to refresh status', 'error');
    } finally {
      setIsCheckingStatus(false);
    }
  };

  // RENDER: Loading session state
  if (sessionLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <CometSpinner className="h-12 w-12 mb-4" />
        <p className="text-sm text-[#565959]">Checking your seller account…</p>
      </div>
    );
  }

  // RENDER: Unauthenticated State
  if (!session) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-[#E3DDEA] p-8 max-w-xl mx-auto text-center mt-8">
        <Store className="h-12 w-12 text-[#6A35A8] mx-auto mb-4" />
        <h2 className="text-2xl font-bold text-[#0F1111] mb-2">Merchant Sign-In Required</h2>
        <p className="text-sm text-[#565959] mb-6">
          You must be signed in to access the Vyntra Vendor Partner Center and manage your catalog.
        </p>
        <Link
          href="/login?redirect=/vendor/products"
          className="inline-flex items-center justify-center px-6 py-2.5 rounded-full bg-[#3B1F5C] hover:bg-[#2C1745] text-white font-bold text-sm shadow-sm transition-all"
        >
          Sign In as Merchant
        </Link>
      </div>
    );
  }

  // RENDER: Suspended / Revoked License State
  if (session.vendorProfile?.status === 'SUSPENDED') {
    return (
      <div className="bg-white rounded-2xl shadow-sm border border-rose-300 p-8 max-w-2xl mx-auto mt-8 text-center space-y-5">
        <div className="w-16 h-16 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto border border-rose-200">
          <ShieldAlert className="h-8 w-8" />
        </div>
        <div className="space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-rose-100 text-rose-800 border border-rose-300 font-mono">
            Account suspended
          </span>
          <h2 className="text-2xl font-bold text-[#0F1111] pt-2">
            Your seller account is suspended
          </h2>
          <p className="text-xs text-[#565959]">Store: <strong className="text-[#0F1111]">{session.vendorProfile.storeName}</strong> ({session.email})</p>
        </div>

        <div className="p-4 rounded-xl bg-rose-50/70 border border-rose-200 text-xs text-rose-900 leading-relaxed text-left space-y-1.5">
          <span className="font-bold block text-rose-950">What this means</span>
          <ul className="list-disc list-inside space-y-0.5 text-[11px] text-rose-800 pt-1">
            <li>Your products are hidden from shoppers.</li>
            <li>You can&apos;t add or edit products while the account is suspended.</li>
            <li>Your payouts are on hold while the account is suspended. Contact Vyntra support about money owed to you.</li>
          </ul>
        </div>

        <div className="pt-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-full bg-[#3B1F5C] text-white text-xs font-bold hover:bg-[#2C1745] transition-all"
          >
            <span>Go to the store</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    );
  }

  // RENDER: Application Pending Administrator Review
  const isPending =
    session.vendorProfile?.status === 'PENDING' ||
    session.vendorApplication?.status === 'SUBMITTED' ||
    session.vendorApplication?.status === 'UNDER_REVIEW';

  if (isPending && !session.isVendor) {
    const storeName =
      session.vendorApplication?.storeName ||
      session.vendorProfile?.storeName ||
      'Your store';
    const appDate = session.vendorApplication?.createdAt
      ? new Date(session.vendorApplication.createdAt).toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : 'Recently submitted';

    return (
      <div className="bg-white rounded-2xl shadow-sm border border-[#E3DDEA] p-8 max-w-2xl mx-auto mt-8">
        <div className="flex items-start justify-between pb-6 border-b border-[#E3DDEA] gap-4">
          <div className="flex items-center gap-3.5">
            <div className="p-3 bg-amber-50 rounded-2xl text-amber-600 border border-amber-200/60 shadow-inner">
              <Clock className="h-7 w-7 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                  Review in Progress
                </span>
                {session.vendorApplication?.id && (
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#F8F6FB] border border-[#E3DDEA] text-[#565959] font-bold">
                    Application Ref:{' '}
                    <span className="text-[#0F1111]">
                      {session.vendorApplication.documents?.applicationRef ||
                        `APP-VND-${session.vendorApplication.id.slice(-6).toUpperCase()}`}
                    </span>
                  </span>
                )}
              </div>
              <h2 className="text-2xl font-bold text-[#0F1111]">{storeName} — Seller Central</h2>
              <p className="text-xs text-[#565959]">Signed in as: <strong className="text-[#0F1111]">{session.email}</strong></p>
            </div>
          </div>
          <button
            onClick={handleCheckStatus}
            disabled={isCheckingStatus}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E3DDEA] hover:bg-[#F8F6FB] text-xs font-semibold text-[#0F1111] shadow-sm transition-all shrink-0"
          >
            {isCheckingStatus ? <CometSpinner className="h-4 w-4 text-current" decorative /> : <RefreshCw className="h-3.5 w-3.5" />}
            <span>{isCheckingStatus ? 'Checking...' : 'Refresh Status'}</span>
          </button>
        </div>

        <div className="py-6 space-y-4">
          <div className="bg-[#F8F6FB] rounded-xl p-4 border border-[#E3DDEA] text-xs text-[#0F1111] space-y-2">
            <div className="flex justify-between items-center text-xs">
              <span className="text-[#565959]">Submission Date:</span>
              <span className="font-semibold">{appDate}</span>
            </div>
            <div className="flex justify-between items-center text-xs">
              <span className="text-[#565959]">Curation Status:</span>
              <span className="font-bold text-amber-700">Awaiting Administrator Review</span>
            </div>
            <div className="flex justify-between items-center text-xs">
              <span className="text-[#565959]">Catalog Permissions:</span>
              <span className="font-medium text-[#565959]">Unlocks automatically upon approval</span>
            </div>
          </div>

          <div className="text-sm text-[#565959] leading-relaxed space-y-2">
            <p>
              We have your application for <strong>{storeName}</strong>. Every seller is checked by the Vyntra team before they can list products.
            </p>
            <p className="text-xs text-[#767676]">
              Once it is approved, you can add products and receive orders here. You don&apos;t need to do anything else.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200/60 text-xs text-blue-900 flex items-start gap-2.5">
            <ShieldCheck className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
            <div>
              <strong className="font-semibold block mb-0.5">Administrator Approval Flow</strong>
              <span>
                Testing as platform admin? Sign in with an administrator account and visit{' '}
                <Link href="/admin/vendors" className="underline font-bold text-blue-700 hover:text-blue-900">
                  Admin Central / Vendor Applications
                </Link>{' '}
                to approve or manage this merchant dossier.
              </span>
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-[#E3DDEA] flex flex-col sm:flex-row items-center justify-between gap-3">
          <Link
            href="/"
            className="w-full sm:w-auto px-5 py-2.5 rounded-lg bg-[#F8F6FB] border border-[#E3DDEA] hover:bg-[#F1EDF6] text-xs font-semibold text-[#0F1111] text-center"
          >
            &larr; Return to Storefront
          </Link>
          <button
            onClick={handleCheckStatus}
            disabled={isCheckingStatus}
            className="w-full sm:w-auto px-6 py-2.5 rounded-full bg-[#3B1F5C] hover:bg-[#2C1745] text-white font-bold text-xs shadow-sm transition-all flex items-center justify-center gap-2"
          >
            {isCheckingStatus ? <CometSpinner className="h-4 w-4 text-current" decorative /> : <RefreshCw className="h-3.5 w-3.5" />}
            <span>Check Application Status</span>
          </button>
        </div>
      </div>
    );
  }

  // RENDER: Application Rejected -> Provide Reason & Resubmit Form
  const isRejected =
    session.vendorApplication?.status === 'REJECTED' ||
    session.vendorProfile?.status === 'REJECTED';

  if (isRejected && !session.isVendor) {
    const storeName =
      session.vendorApplication?.storeName ||
      session.vendorProfile?.storeName ||
      'Your store';
    return (
      <div className="bg-white rounded-2xl shadow-sm border border-rose-200 p-8 max-w-2xl mx-auto mt-8">
        <div className="flex items-center gap-3.5 pb-6 border-b border-[#E3DDEA]">
          <div className="p-3 bg-rose-50 rounded-2xl text-rose-600 border border-rose-200">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200">
                Application Needs Revision
              </span>
            </div>
            <h2 className="text-2xl font-bold text-[#0F1111]">{storeName}</h2>
            <p className="text-xs text-[#565959]">Logged in as: {session.email}</p>
          </div>
        </div>

        <div className="py-6 space-y-4">
          <div className="bg-rose-50/60 rounded-xl p-4 border border-rose-200/60 text-xs text-rose-900 space-y-1">
            <span className="font-bold block text-rose-950">Administrator Feedback / Rejection Reason:</span>
            <p className="text-xs leading-relaxed">
              {session.vendorApplication?.rejectionReason ||
                'Your application did not satisfy marketplace seller guidelines.'}
            </p>
          </div>

          <p className="text-sm text-[#565959] leading-relaxed">
            Please update your business details, compliance tax documents, and bank settlement account in the Seller Onboarding portal.
          </p>

          <div className="pt-2">
            <Link
              href="/become-seller"
              className="w-full py-3.5 rounded-full bg-[#3B1F5C] hover:bg-[#2C1745] text-white font-bold text-sm shadow-sm transition-all flex items-center justify-center gap-2"
            >
              <span>Update details and send again</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // RENDER: Not Yet a Vendor (Customer Account) -> Direct to Seller Onboarding Page
  if (!session.isVendor || !session.vendorProfile) {
    if (typeof window !== 'undefined') {
      router.replace('/become-seller');
    }
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <CometSpinner className="h-12 w-12 mb-4" />
        <p className="text-sm font-semibold text-[#0F1111]">Redirecting to Seller Onboarding...</p>
        <p className="text-xs text-[#565959] mt-1">Please complete your merchant setup to access Seller Central.</p>
      </div>
    );
  }

  // Catalogue totals (all listings, not just the filtered list); counted locally until the API answers.
  const totalListings = summary?.listings ?? products.length;
  const publishedCount = summary?.live ?? products.filter((p) => p.isPublished).length;
  const draftCount = summary?.drafts ?? products.filter((p) => !p.isPublished).length;
  const totalStockUnits = summary?.unitsInStock ?? products.reduce((sum, p) => sum + p.totalStock, 0);

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMessage && (
        <div
          className={`fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl shadow-xl flex items-center gap-2.5 text-sm font-semibold transition-all animate-in slide-in-from-bottom-5 ${
            toastMessage.type === 'success'
              ? 'bg-[#067D62] text-white'
              : 'bg-[#B12704] text-white'
          }`}
        >
          {toastMessage.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{toastMessage.text}</span>
        </div>
      )}

      <VendorPageHeader
        title="Products"
        description="Your listings, their stock and whether customers can see them."
        actions={
          <>
            <Link href="/vendor/products/new?mode=sell-existing" className={vendorButton.secondary}>
              <Search className="h-4 w-4 text-[#6A35A8]" />
              Sell an existing product
            </Link>
            <Link href="/vendor/products/new?mode=request-new" className={vendorButton.primary}>
              <Plus className="h-4 w-4" />
              Add a new product
            </Link>
          </>
        }
      />

      <VendorStats
        items={[
          { label: 'Listings', value: totalListings },
          { label: 'Live', value: publishedCount, tone: 'good' },
          { label: 'In review', value: summary?.inReview ?? products.filter((p) => p.reviewStatus === 'PENDING').length },
          { label: 'Drafts', value: draftCount, tone: draftCount > 0 ? 'warn' : 'neutral' },
          { label: 'Units available', value: totalStockUnits, hint: 'Shoppers can buy these' },
          {
            label: 'Waiting to ship',
            value: summary?.waitingToShip ?? products.reduce((sum, p) => sum + (p.waitingToShip || 0), 0),
            hint: 'Sold, still with you',
          },
        ]}
      />

      {/* Search & Filter Toolbar */}
      <div className="bg-white p-4 rounded-xl border border-[#E3DDEA] shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
        {/* Status Filter Tabs */}
        <div className="flex items-center gap-1 bg-[#F1EDF6] p-1 rounded-lg w-full sm:w-auto">
          <button
            onClick={() => setStatusFilter('all')}
            className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all flex-1 sm:flex-none ${
              statusFilter === 'all'
                ? 'bg-white text-[#0F1111] shadow-sm'
                : 'text-[#565959] hover:text-[#0F1111]'
            }`}
          >
            All ({totalListings})
          </button>
          <button
            onClick={() => setStatusFilter('published')}
            className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all flex-1 sm:flex-none ${
              statusFilter === 'published'
                ? 'bg-white text-[#067D62] shadow-sm'
                : 'text-[#565959] hover:text-[#067D62]'
            }`}
          >
            Published ({publishedCount})
          </button>
          <button
            onClick={() => setStatusFilter('draft')}
            className={`px-3 py-1.5 text-xs font-bold rounded-md transition-all flex-1 sm:flex-none ${
              statusFilter === 'draft'
                ? 'bg-white text-amber-700 shadow-sm'
                : 'text-[#565959] hover:text-amber-700]'
            }`}
          >
            Drafts ({draftCount})
          </button>
        </div>

        {/* Search Bar */}
        <form onSubmit={handleSearchSubmit} className="relative w-full sm:w-72 flex items-center">
          <Search className="h-4 w-4 text-[#565959] absolute left-3 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by title or SKU..."
            className="w-full pl-9 pr-8 py-2 text-xs rounded-lg border border-[#E3DDEA] focus:outline-none focus:ring-1 focus:ring-[#6A35A8] focus:border-[#6A35A8]"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                fetchProducts();
              }}
              className="absolute right-2.5 text-[#565959] hover:text-[#0F1111]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </form>
      </div>

      {/* Products Table */}
      <div className="bg-white rounded-xl border border-[#E3DDEA] shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="py-16 text-center">
            <CometSpinner className="h-12 w-12 mx-auto mb-2 block" />
            <p className="text-xs text-[#565959]">Loading vendor catalog from Prisma database...</p>
          </div>
        ) : products.length === 0 ? (
          <div className="py-16 px-4 text-center">
            <Package className="h-12 w-12 text-[#888C8C] mx-auto mb-3 stroke-[1.5]" />
            <h3 className="text-base font-bold text-[#0F1111]">No products found</h3>
            <p className="text-xs text-[#565959] max-w-sm mx-auto mt-1 mb-4">
              {searchQuery || statusFilter !== 'all'
                ? 'No listings matched your active search or status filter. Try clearing filters.'
                : 'You have not added any products to your boutique yet. Add your first listing now.'}
            </p>
            <div className="flex items-center justify-center gap-3 flex-wrap">
              <Link
                href="/vendor/products/new?mode=sell-existing"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white hover:bg-[#F8F6FB] text-[#0F1111] font-bold text-xs border border-[#E3DDEA] shadow-sm transition-all"
              >
                <Search className="h-3.5 w-3.5 text-[#6A35A8]" />
                <span>Sell Existing Product</span>
              </Link>
              <Link
                href="/vendor/products/new?mode=request-new"
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[#3B1F5C] hover:bg-[#2C1745] text-white font-bold text-xs shadow-sm transition-all border border-[#3B1F5C]"
              >
                <Plus className="h-3.5 w-3.5 stroke-[3]" />
                <span>Request New Listing</span>
              </Link>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#F8F6FB] text-[#565959] font-semibold border-b border-[#E3DDEA]">
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Price</th>
                  <th className="py-3 px-4">Stock</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E7E7]">
                {products.map((prod) => (
                  <tr key={prod.id} className="hover:bg-[#F8F6FB] transition-colors">
                    {/* Details Column */}
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-12 h-14 rounded-md overflow-hidden bg-[#F1EDF6] shrink-0 border border-[#E3DDEA] relative">
                          {prod.image ? (
                            <img src={prod.image} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <span className="absolute inset-0 grid place-items-center text-xs text-[#565959]">No photo</span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <Link
                            href={`/products/${prod.slug}`}
                            target="_blank"
                            className="font-bold text-sm text-[#0F1111] hover:text-[#6A35A8] line-clamp-1 transition-colors"
                          >
                            {prod.title}
                          </Link>
                          <div className="flex items-center gap-2 text-[11px] text-[#565959] mt-0.5 flex-wrap">
                            <span>{prod.brand}</span>
                            <span
                              className="rounded border border-[#E3DDEA] px-1.5 text-[10px] font-semibold text-[#565959]"
                              title={prod.isOriginalCreator ? 'You created this product page' : 'You sell on a product page another seller created'}
                            >
                              {prod.isOriginalCreator ? 'Your listing' : 'Your offer'}
                            </span>
                            {prod.isBuyBoxWinner && (
                              <span className="px-1.5 py-0.2 rounded text-[10px] font-extrabold bg-rose-50 text-[#800020] border border-rose-200 flex items-center gap-0.5">
                                <Sparkles className="h-2.5 w-2.5 text-[#6A35A8]" />
                                Buy Box Winner
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Category Column */}
                    <td className="py-3 px-4 text-[12px] text-[#565959] max-w-[160px]">{prod.category?.name || '—'}</td>

                    {/* Price Column */}
                    <td className="py-3 px-4">
                      <span className="font-bold text-[#0F1111] text-sm font-sans">
                        ₹{prod.price.toLocaleString('en-IN')}
                      </span>
                      {prod.originalPrice > prod.price && (
                        <span className="block text-[11px] text-[#565959] line-through font-sans">
                          ₹{prod.originalPrice.toLocaleString('en-IN')}
                        </span>
                      )}
                    </td>

                    {/* Stock Column */}
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center whitespace-nowrap px-2 py-0.5 rounded text-[11px] font-bold ${
                          prod.totalStock > 10
                            ? 'bg-emerald-50 text-[#067D62]'
                            : prod.totalStock > 0
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-red-50 text-[#B12704]'
                        }`}
                      >
                        {prod.totalStock > 0 ? `${prod.totalStock} available` : 'Out of stock'}
                      </span>
                      {(prod.waitingToShip || 0) > 0 && (
                        <p className="mt-1 whitespace-nowrap text-[11px] text-[#565959]">
                          {prod.waitingToShip} waiting to ship · {prod.totalStock + (prod.waitingToShip || 0)} in hand
                        </p>
                      )}
                    </td>

                    {/* Status Column */}
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => handleTogglePublish(prod)}
                        title={
                          prod.isPublished
                            ? 'Take it offline (save as draft)'
                            : prod.reviewStatus === 'PENDING'
                            ? 'Withdraw from review'
                            : prod.reviewStatus === 'APPROVED'
                            ? 'Publish'
                            : 'Send for review'
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer transition-all ${
                          prod.isPublished
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                            : prod.reviewStatus === 'PENDING'
                            ? 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                            : prod.reviewStatus === 'REJECTED'
                            ? 'bg-rose-100 text-rose-800 hover:bg-rose-200'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            prod.isPublished
                              ? 'bg-emerald-600'
                              : prod.reviewStatus === 'PENDING'
                              ? 'bg-amber-500'
                              : prod.reviewStatus === 'REJECTED'
                              ? 'bg-rose-500'
                              : 'bg-slate-400'
                          }`}
                        />
                        <span>
                          {prod.isPublished
                            ? 'Live'
                            : prod.reviewStatus === 'PENDING'
                            ? 'In review'
                            : prod.reviewStatus === 'REJECTED'
                            ? 'Not approved'
                            : 'Draft'}
                        </span>
                      </button>
                      {prod.reviewStatus === 'REJECTED' && prod.reviewNote && (
                        <p className="mt-1 max-w-[220px] text-[11px] text-[#B12704]">{prod.reviewNote}</p>
                      )}
                    </td>

                    {/* Actions Column */}
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Link
                          href={prod.isPublished ? `/products/${prod.slug}` : `/preview/products/${prod.id}`}
                          target="_blank"
                          title={prod.isPublished ? 'View on Storefront' : 'Preview how shoppers will see it'}
                          className="p-1.5 rounded text-[#565959] hover:text-[#6A35A8] hover:bg-[#F1EDF6] transition-colors"
                        >
                          <Eye className="h-4 w-4" />
                        </Link>
                        <Link
                          href={`/vendor/products/${prod.id}/edit`}
                          title="Edit Product"
                          className="p-1.5 rounded text-[#565959] hover:text-[#0F1111] hover:bg-[#F1EDF6] transition-colors"
                        >
                          <Edit className="h-4 w-4" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmId(prod.id)}
                          title="Delete Product"
                          className="p-1.5 rounded text-[#565959] hover:text-[#B12704] hover:bg-red-50 transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Delete Confirmation Modal */}
      {deleteConfirmId && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-sm w-full p-6 shadow-2xl border border-[#E3DDEA]">
            <h3 className="text-base font-bold text-[#0F1111] mb-2">Delete Product Listing?</h3>
            <p className="text-xs text-[#565959] mb-5 leading-relaxed">
              This action will remove the product, associated variants, and warehouse inventory records from Vyntra. This action cannot be undone.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteConfirmId(null)}
                className="px-4 py-2 rounded-md border border-[#E3DDEA] text-xs font-semibold text-[#0F1111] hover:bg-[#F8F6FB]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDeleteProduct(deleteConfirmId)}
                className="px-4 py-2 rounded-md bg-[#B12704] hover:bg-[#911f03] text-white text-xs font-bold shadow-sm"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

export default function VendorProductsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <CometSpinner className="h-12 w-12 mb-4 text-[#6A35A8]" />
          <p className="text-sm text-[#565959]">Loading products…</p>
        </div>
      }
    >
      <VendorProductsContent />
    </Suspense>
  );
}
