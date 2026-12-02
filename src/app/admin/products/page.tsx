'use client';

export const dynamic = 'force-dynamic';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import Image from '@/components/ui/safe-image';
import { useSearchParams } from 'next/navigation';
import {
  Package,
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  Eye,
  EyeOff,
  AlertTriangle,
  ExternalLink,
  ChevronRight,
  ShieldAlert,
  X,
  Store,
  Layers,
  Sparkles,
} from 'lucide-react';
import { formatINR } from '@/lib/utils';
import { PageHeader, StatRow, consoleButton } from '@/components/console/console-ui';

import { CometSpinner } from '@/components/ui/loading-spinner';
import { useEscapeKey } from '@/hooks/use-escape-key';
import { notify } from '@/components/ui/notify';
interface SellerOfferSummary {
  id: string;
  vendorId: string;
  vendorName: string;
  vendorSlug: string;
  vendorStatus: string;
  status: string;
  condition: string;
  isBuyBoxWinner: boolean;
  minOfferPrice: number | null;
  totalStock: number;
}

interface AdminProduct {
  id: string;
  title: string;
  subtitle: string | null;
  slug: string;
  brand: string;
  basePrice: number;
  discountPrice: number | null;
  isPublished: boolean;
  status: 'PUBLISHED' | 'DRAFT';
  reviewStatus: 'NOT_SUBMITTED' | 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewNote: string | null;
  reviewSubmittedAt: string | null;
  changedAfterReviewAt?: string | null;
  changedFields?: string[];
  listingDetails?: {
    genericName: string | null;
    netQuantity: string | null;
    countryOfOrigin: string | null;
    manufacturerDetails: string | null;
    importerDetails: string | null;
    hsnCode: string | null;
    gstRatePercent: number | null;
    packageWeightGrams: number | null;
    dispatchDays?: number | null;
  };
  rating: number;
  reviewCount: number;
  category: { id: string; name: string; slug: string };
  vendor: { id: string; storeName: string; storeSlug: string; status: string };
  image: string;
  variantsCount: number;
  totalStock: number;
  sellerOffers?: SellerOfferSummary[];
  createdAt: string;
}

export default function AdminProductModerationPage() {
  const searchParams = useSearchParams();
  const initialVendor = searchParams?.get('vendorId') || searchParams?.get('vendor') || 'all';

  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);
  const [vendors, setVendors] = useState<Array<{ id: string; storeName: string; status?: string }>>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  // Filters
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'changed' | 'published' | 'draft'>(
    searchParams?.get('status') === 'pending' ? 'pending' : searchParams?.get('status') === 'changed' ? 'changed' : 'all'
  );
  const [pendingReviewCount, setPendingReviewCount] = useState(0);
  const [changedCount, setChangedCount] = useState(0);
  const [vendorFilter, setVendorFilter] = useState(initialVendor);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Moderation Modal
  const [selectedProduct, setSelectedProduct] = useState<AdminProduct | null>(null);
  const [moderationReason, setModerationReason] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  useEscapeKey(Boolean(modalOpen), () => setModalOpen(false));
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const fetchProducts = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (vendorFilter !== 'all') params.set('vendorId', vendorFilter);
      if (categoryFilter !== 'all') params.set('categoryId', categoryFilter);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());
      params.set('page', String(currentPage));

      const res = await fetch(`/api/admin/products?${params.toString()}`);
      const json = await res.json();
      if (json.success && json.data) {
        setProducts(json.data.products);
        setCategories(json.data.meta?.categories || []);
        setVendors(json.data.meta?.vendors || []);
        setPendingReviewCount(json.data.meta?.pendingReviewCount || 0);
        setChangedCount(json.data.meta?.changedCount || 0);
        setTotalCount(json.data.pagination.totalCount);
        setTotalPages(json.data.pagination.totalPages);
      } else {
        setError(json.error?.message || 'Failed to load catalog products.');
      }
    } catch {
      setError('Unable to load product moderation data.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchProducts();
  }, [statusFilter, vendorFilter, categoryFilter, currentPage]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCurrentPage(1);
    fetchProducts();
  };

  const handleMarkChecked = async (product: AdminProduct) => {
    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/admin/products/${product.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markChangesChecked: true }),
      });
      const json = await res.json();
      if (json.success) {
        notify(json.data?.message || 'Marked as checked.', 'success');
        fetchProducts();
      } else {
        notify(json.error?.message || 'Could not mark the changes as checked.');
      }
    } catch {
      notify('Network error. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (product: AdminProduct, targetPublished: boolean, reason?: string) => {
    setIsSubmitting(true);
    try {
      const res = await fetch(`/api/admin/products/${product.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          isPublished: targetPublished,
          moderationReason: reason || null,
        }),
      });
      const json = await res.json();
      if (json.success) {
        const successMsg = json.data?.message || json.message || 'Product moderation status updated successfully.';
        setToastMessage({ text: successMsg, type: 'success' });
        setTimeout(() => setToastMessage(null), 5000);
        setModalOpen(false);
        setModerationReason('');
        fetchProducts();
      } else {
        notify(json.error?.message || 'Moderation action failed.');
      }
    } catch {
      notify('Network error while applying product moderation action.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Toast Feedback */}
      {toastMessage && Boolean(toastMessage.text) && (
        <div
          className={`p-4 rounded-xl flex items-center justify-between text-xs font-semibold shadow-sm ${
            toastMessage.type === 'success'
              ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
              : 'bg-rose-50 text-rose-900 border border-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <span>{toastMessage.text}</span>
          </div>
          <button onClick={() => setToastMessage(null)} className="p-1 hover:opacity-70">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <PageHeader
        title="Products"
        description="Every listing on Vyntra. Check details and publish or unpublish them."
      />

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-[#E3DDEA] shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Status Tabs */}
          <div className="flex items-center gap-2">
            {[
              { id: 'pending', label: `Waiting for review${pendingReviewCount ? ` (${pendingReviewCount})` : ''}` },
              { id: 'changed', label: `Changed after approval${changedCount ? ` (${changedCount})` : ''}` },
              { id: 'all', label: 'All' },
              { id: 'published', label: 'Live' },
              { id: 'draft', label: 'Unpublished' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.id as any);
                  setCurrentPage(1);
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  statusFilter === tab.id
                    ? 'bg-[#6A35A8] text-white shadow-sm'
                    : 'bg-[#F8F6FB] text-[#565959] hover:bg-[#F1EDF6] hover:text-[#0F1111]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search */}
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-64">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#565959]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search product, brand or seller"
                className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-[#E3DDEA] focus:outline-none focus:border-[#6A35A8] bg-white"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-[#6A35A8] text-white text-xs font-bold hover:bg-[#4F2585] whitespace-nowrap"
            >
              Search
            </button>
          </form>
        </div>

        {/* Category & Vendor dropdown filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#E3DDEA]/50 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-[#565959] font-semibold whitespace-nowrap">Category:</span>
            <select
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full p-1.5 rounded-lg border border-[#E3DDEA] bg-white text-xs font-medium focus:outline-none focus:border-[#6A35A8]"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[#565959] font-semibold whitespace-nowrap">Seller:</span>
            <select
              value={vendorFilter}
              onChange={(e) => {
                setVendorFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full p-1.5 rounded-lg border border-[#E3DDEA] bg-white text-xs font-medium focus:outline-none focus:border-[#6A35A8]"
            >
              <option value="all">All Vendors</option>
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.storeName} ({v.status})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Products Table */}
      <div className="bg-white rounded-xl border border-[#E3DDEA] shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-12" aria-live="polite">
            <CometSpinner className="h-12 w-12" decorative />
            <p className="text-sm text-[#565959]">Loading…</p>
          </div>
        ) : error ? (
          <div className="p-10 text-center space-y-3">
            <AlertTriangle className="h-8 w-8 text-rose-600 mx-auto" />
            <p className="text-xs text-rose-700 font-semibold">{error}</p>
            <button
              onClick={fetchProducts}
              className="px-4 py-2 bg-[#6A35A8] text-white text-xs font-bold rounded-lg"
            >
              Retry
            </button>
          </div>
        ) : products.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Package className="h-10 w-10 text-[#565959]/50 mx-auto" />
            <h3 className="font-headline font-bold text-sm text-[#0F1111]">
              No products found for selected criteria
            </h3>
            <p className="text-xs text-[#565959]">
              Try adjusting category or vendor filters.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8F6FB] border-b border-[#E3DDEA] text-[#565959] text-[10px]">
                <tr>
                  <th className="py-3 px-4 font-bold">Product</th>
                  <th className="py-3 px-4 font-bold">Seller</th>
                  <th className="py-3 px-4 font-bold">Category</th>
                  <th className="py-3 px-4 font-bold">Price &amp; Stock</th>
                  <th className="py-3 px-4 font-bold">Status</th>
                  <th className="py-3 px-4 font-bold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3DDEA]/60">
                {products.map((prod) => (
                  <tr key={prod.id} className="hover:bg-[#F8F6FB]/50 transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <div className="relative w-12 h-14 rounded-lg bg-[#F8F6FB] overflow-hidden shrink-0 border border-[#E3DDEA]">
                          {prod.image ? (
                          <Image
                            src={prod.image}
                            alt={prod.title}
                            fill
                            className="object-cover"
                          />
                          ) : null}
                        </div>
                        <div className="min-w-0">
                          <Link
                            href={prod.isPublished ? `/products/${prod.slug}` : `/preview/products/${prod.id}`}
                            target="_blank"
                            title={prod.isPublished ? 'View on storefront' : 'Preview how shoppers will see it'}
                            className="font-bold text-[#0F1111] hover:text-[#6A35A8] transition-colors truncate block max-w-xs"
                          >
                            {prod.title}
                          </Link>
                          <span className="text-[11px] text-[#565959]">{prod.brand}</span>
                          {prod.listingDetails && (
                            <p className="mt-1 max-w-xs text-[11px] text-[#565959]" title={prod.listingDetails.manufacturerDetails || undefined}>
                              {prod.listingDetails.hsnCode || prod.listingDetails.gstRatePercent !== null || prod.listingDetails.countryOfOrigin ? (
                                [
                                  prod.listingDetails.hsnCode && `HSN ${prod.listingDetails.hsnCode}`,
                                  prod.listingDetails.gstRatePercent !== null && `GST ${prod.listingDetails.gstRatePercent}%`,
                                  prod.listingDetails.countryOfOrigin && `Made in ${prod.listingDetails.countryOfOrigin}`,
                                  prod.listingDetails.packageWeightGrams && `${(prod.listingDetails.packageWeightGrams / 1000).toLocaleString('en-IN')} kg`,
                                  prod.listingDetails.dispatchDays && `ships in ${prod.listingDetails.dispatchDays} working days`,
                                ]
                                  .filter(Boolean)
                                  .join(' · ')
                              ) : (
                                <span className="font-semibold text-amber-700">Legal and tax details not given</span>
                              )}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#0F1111] flex items-center gap-1">
                        <Store className="h-3 w-3 text-[#6A35A8]" />
                        <span>{prod.vendor.storeName}</span>
                        <span className="text-[10px] text-[#565959] font-normal">(Creator)</span>
                      </div>
                      <span
                        className={`inline-block mt-0.5 text-[9px] font-bold px-1.5 py-0.2 rounded ${
                          prod.vendor.status === 'APPROVED'
                            ? 'bg-emerald-50 text-emerald-800'
                            : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        Vendor {prod.vendor.status}
                      </span>

                      {/* Multi-Seller Offers (Sell Existing) */}
                      {prod.sellerOffers && prod.sellerOffers.length > 0 && (
                        <div className="mt-2 pt-1.5 border-t border-dashed border-[#E3DDEA] space-y-1">
                          <span className="text-[10px] font-bold text-[#6A35A8] block">
                            +{prod.sellerOffers.length} Other Seller{prod.sellerOffers.length > 1 ? 's' : ''}:
                          </span>
                          <div className="space-y-1">
                            {prod.sellerOffers.map((so) => (
                              <div
                                key={so.id}
                                className="flex items-center gap-1.5 bg-[#F8F6FB] border border-[#E3DDEA] px-2 py-0.5 rounded text-[10px]"
                              >
                                <span className="font-bold text-[#0F1111] truncate max-w-[110px]">{so.vendorName}</span>
                                {so.minOfferPrice != null && (
                                  <span className="font-bold text-emerald-700 tabular-nums">₹{so.minOfferPrice}</span>
                                )}
                                <span className="text-[9px] text-[#565959]">({so.totalStock} units)</span>
                                {so.isBuyBoxWinner && (
                                  <span className="text-[9px] bg-amber-100 text-amber-800 font-bold px-1 rounded">Buy Box</span>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-4 text-[#565959]">
                      <span className="px-2 py-0.5 rounded bg-[#F8F6FB] border border-[#E3DDEA] font-medium">
                        {prod.category?.name || 'Unassigned'}
                      </span>
                    </td>

                    <td className="py-3 px-4">
                      <div className="font-bold text-[#0F1111]">{formatINR(prod.basePrice)}</div>
                      <div className="text-[11px] text-[#565959] mt-0.5">
                        {prod.totalStock > 0 ? (
                          <span className="text-emerald-700 font-semibold">{prod.totalStock} in stock</span>
                        ) : (
                          <span className="text-rose-700 font-semibold">Out of stock</span>
                        )}
                        <span> • {prod.variantsCount} var</span>
                      </div>
                    </td>

                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1 whitespace-nowrap px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          prod.isPublished
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-[#F1EDF6] text-[#333333]'
                        }`}
                      >
                        {prod.isPublished ? (
                          <>
                            <Eye className="h-2.5 w-2.5" />
                            <span>Live</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="h-2.5 w-2.5" />
                            <span>{prod.reviewStatus === 'PENDING' ? 'In review' : prod.reviewStatus === 'REJECTED' ? 'Not approved' : 'Draft'}</span>
                          </>
                        )}
                      </span>
                      {prod.reviewStatus === 'PENDING' && prod.reviewSubmittedAt && (
                        <p className="mt-1 text-[10px] text-[#565959]">
                          Sent {new Date(prod.reviewSubmittedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                        </p>
                      )}
                      {prod.changedFields && prod.changedFields.length > 0 && (
                        <p className="mt-1 max-w-[220px] text-[10px] font-semibold text-amber-700">
                          Changed after approval: {prod.changedFields.join(', ')}
                          {prod.changedAfterReviewAt
                            ? ` (${new Date(prod.changedAfterReviewAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })})`
                            : ''}
                        </p>
                      )}
                      {prod.reviewStatus === 'REJECTED' && prod.reviewNote && (
                        <p className="mt-1 max-w-[200px] text-[10px] text-[#B12704]" title={prod.reviewNote}>
                          {prod.reviewNote}
                        </p>
                      )}
                    </td>

                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {prod.changedFields && prod.changedFields.length > 0 && (
                          <button
                            type="button"
                            onClick={() => handleMarkChecked(prod)}
                            disabled={isSubmitting}
                            className="px-3 py-1.5 rounded-full border border-[#D9D2E3] bg-white text-[#3B1F5C] hover:bg-[#F6F3F9] text-xs font-bold transition-all shadow-sm whitespace-nowrap"
                          >
                            Looks fine
                          </button>
                        )}
                        {prod.isPublished ? (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedProduct(prod);
                              setModerationReason('');
                              setModalOpen(true);
                            }}
                            disabled={isSubmitting}
                            className="px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-300 text-rose-700 hover:bg-rose-100 text-xs font-bold transition-all shadow-sm flex items-center gap-1 whitespace-nowrap"
                          >
                            <ShieldAlert className="h-3 w-3" />
                            <span>Take down</span>
                          </button>
                        ) : (
                          <>
                            {prod.reviewStatus === 'PENDING' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedProduct(prod);
                                  setModerationReason('');
                                  setModalOpen(true);
                                }}
                                disabled={isSubmitting}
                                className="px-3 py-1.5 rounded-full border border-[#D9D2E3] bg-white text-[#B12704] hover:bg-rose-50 text-xs font-bold transition-all shadow-sm whitespace-nowrap"
                              >
                                Reject
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(prod, true)}
                              disabled={isSubmitting}
                              className="px-3 py-1.5 rounded-full bg-[#3B1F5C] hover:bg-[#2C1745] text-white text-xs font-bold transition-all shadow-sm flex items-center gap-1 whitespace-nowrap"
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              <span>{prod.reviewStatus === 'PENDING' ? 'Approve' : 'Publish'}</span>
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pagination Controls */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-[#565959]">
          <span>
            Showing page <strong>{currentPage}</strong> of <strong>{totalPages}</strong> ({totalCount} total pieces)
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className="px-3 py-1.5 rounded-lg bg-white border border-[#E3DDEA] disabled:opacity-50 font-bold"
            >
              Previous
            </button>
            <button
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className="px-3 py-1.5 rounded-lg bg-white border border-[#E3DDEA] disabled:opacity-50 font-bold"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {/* MODAL: TAKE DOWN / MODERATION REASON MODAL */}
      {modalOpen && selectedProduct && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 animate-in fade-in">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-2xl border border-[#E3DDEA] space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-[#E3DDEA]">
              <div className="flex items-center gap-2 text-rose-700">
                <ShieldAlert className="h-5 w-5" />
                <h3 className="font-headline font-bold text-base text-[#0F1111]">
                  {selectedProduct.isPublished ? 'Take down product' : 'Reject listing'}
                </h3>
              </div>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg hover:bg-[#F8F6FB] text-[#565959]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs text-[#565959]">
              {selectedProduct.isPublished ? 'Taking down' : 'Rejecting'} <strong className="text-[#0F1111]">&quot;{selectedProduct.title}&quot;</strong> from {selectedProduct.vendor.storeName}. Shoppers won&apos;t see it, and the seller gets your note by email. They can fix the listing and send it for review again.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleToggleStatus(selectedProduct, false, moderationReason);
              }}
              className="space-y-4"
            >
              <div>
                <label className="text-[11px] font-bold text-[#565959] block mb-1">
                  What should the seller fix? (required)
                </label>
                <textarea
                  rows={3}
                  required
                  minLength={5}
                  maxLength={500}
                  value={moderationReason}
                  onChange={(e) => setModerationReason(e.target.value)}
                  placeholder="e.g. Photos show another brand's logo. Upload your own product photos."
                  className="w-full text-xs p-3 rounded-xl border border-[#E3DDEA] focus:outline-none focus:border-rose-600"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E3DDEA]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-[#F8F6FB] text-[#565959] text-xs font-bold hover:bg-[#F1EDF6] whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-full bg-[#B12704] hover:bg-[#8F1F03] disabled:opacity-50 text-white text-xs font-bold shadow-sm whitespace-nowrap"
                >
                  {isSubmitting ? 'Saving…' : selectedProduct.isPublished ? 'Take down' : 'Reject'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
