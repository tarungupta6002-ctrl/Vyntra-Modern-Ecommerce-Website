'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  RotateCcw,
  Search,
  Filter,
  CheckCircle2,
  AlertTriangle,
  Clock,
  ArrowRight,
  ShieldCheck,
  Building2,
  User,
  CreditCard,
  RefreshCw,
  ExternalLink,
  ChevronRight,
  X,
  AlertCircle,
  FileText,
  DollarSign,
  Eye,
  ShieldAlert,
} from 'lucide-react';
import { formatINR } from '@/lib/utils';
import { calculateItemRefundShares, calculateRefundShares } from '@/lib/refund-math';
import { AdminReturnDetailsModal } from '@/components/admin/admin-return-details-modal';
import { AdminDisputeReviewModal } from '@/components/admin/admin-dispute-review-modal';
import { PageHeader, StatRow, consoleButton, humanize } from '@/components/console/console-ui';

import { CometSpinner } from '@/components/ui/loading-spinner';
import { useEscapeKey } from '@/hooks/use-escape-key';
import { notify, askConfirm } from '@/components/ui/notify';
interface AdminReturnItem {
  id: string;
  type: string;
  status: string;
  reason: string;
  detailedReason: string | null;
  customerNotes: string | null;
  adminNotes: string | null;
  vendorNotes: string | null;
  requestedQuantity: number;
  reverseTrackingNumber: string | null;
  reverseCourierPartner: string | null;
  replacementCourierPartner: string | null;
  replacementTrackingNumber: string | null;
  replacementDispatchedAt: string | null;
  replacementDeliveredAt: string | null;
  qcPassed: boolean | null;
  qcFailedReason: string | null;
  qcNotes: string | null;
  isDisputed: boolean;
  disputeResolution: string | null;
  disputeNotes?: string | null;
  disputedByRole?: string | null;
  disputeResolvedAt?: string | null;
  nextRefundSequence: number;
  createdAt: string;
  user: {
    id: string;
    name: string | null;
    email: string;
    phone: string | null;
  };
  vendor: {
    id: string;
    storeName: string;
    storeSlug: string;
  };
  order: {
    id: string;
    orderNumber: string;
    status: string;
    paymentStatus: string;
    paymentMethod: string;
    subtotal: number;
    discount: number;
    totalAmount: number;
    refundedAmount: number;
    createdAt: string;
  };
  orderItem: {
    id: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    commissionRate: number | null;
    commissionAmount: number | null;
    netEarnings: number | null;
    payoutStatus: string | null;
    vendorPayoutId: string | null;
    product: {
      id: string;
      title: string;
      images: string[];
    };
    variant: {
      id: string;
      size: string | null;
      color: string | null;
    } | null;
  };
  refundTransactions: Array<{
    id: string;
    amount: number;
    vendorShare: number;
    platformShare: number;
    status: string;
    mode: string;
    gatewayReference: string | null;
    processedAt: string | null;
    createdAt: string;
  }>;
}

export default function AdminReturnsManagementPage() {
  const [returnRequests, setReturnRequests] = useState<AdminReturnItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);

  // Active Refund Modal State
  const [activeReturn, setActiveReturn] = useState<AdminReturnItem | null>(null);
  useEscapeKey(Boolean(activeReturn), () => closeRefundModal());
  const [refundCalculation, setRefundCalculation] = useState<any>(null);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const [refundAmountInput, setRefundAmountInput] = useState<string>('');
  const [utrReferenceInput, setUtrReferenceInput] = useState<string>('');
  const [payoutDetail, setPayoutDetail] = useState<PayoutDetail | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [adminNotesInput, setAdminNotesInput] = useState<string>('');
  const [isConfirmedCheckbox, setIsConfirmedCheckbox] = useState(false);
  // Online payments are refunded through Razorpay; COD (or an online order with no Razorpay
  // payment ID, which the server reports) is paid back by the team and needs a reference.
  const [needsManualReference, setNeedsManualReference] = useState(false);
  const [reconcilingId, setReconcilingId] = useState<string | null>(null);
  const [isSubmittingRefund, setIsSubmittingRefund] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalSuccess, setModalSuccess] = useState<string | null>(null);

  // Full Amazon-Style Return Details Modal State
  const [detailsModalId, setDetailsModalId] = useState<string | null>(null);
  const [detailsData, setDetailsData] = useState<any | null>(null);
  const [isLoadingFullDetails, setIsLoadingFullDetails] = useState(false);

  // Active Dispute Review Modal State
  const [disputeReviewModal, setDisputeReviewModal] = useState<AdminReturnItem | null>(null);
  const [disputeSuccessToast, setDisputeSuccessToast] = useState<string | null>(null);

  const handleOpenDetailsModal = async (retId: string) => {
    setDetailsModalId(retId);
    setIsLoadingFullDetails(true);
    setDetailsData(null);
    try {
      const res = await fetch(`/api/admin/returns/${retId}`);
      const json = await res.json();
      if (json.success) {
        setDetailsData(json.data);
      }
    } catch (e) {
      console.error('Failed to load return details', e);
    } finally {
      setIsLoadingFullDetails(false);
    }
  };

  const fetchReturns = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (typeFilter !== 'ALL') params.set('type', typeFilter);
      if (searchQuery.trim()) params.set('search', searchQuery.trim());
      params.set('page', page.toString());
      params.set('limit', '15');

      const res = await fetch(`/api/admin/returns?${params.toString()}`);
      const json = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Failed to fetch returns');
      }

      setReturnRequests(json.data.returnRequests);
      setTotalPages(json.data.totalPages);
      setTotalCount(json.data.totalCount);
    } catch (err: any) {
      setError(err.message || 'Error loading returns');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchReturns();
  }, [statusFilter, typeFilter, page]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    fetchReturns();
  };

  const openRefundModal = async (ret: AdminReturnItem) => {
    setActiveReturn(ret);
    setPayoutDetail(null);
    setModalError(null);
    setModalSuccess(null);
    setIsConfirmedCheckbox(false);
    setNeedsManualReference(ret.order.paymentMethod === 'COD');
    setUtrReferenceInput('');
    setAdminNotesInput('');
    setIsLoadingDetails(true);

    try {
      const res = await fetch(`/api/admin/returns/${ret.id}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Failed to load return calculations');
      }
      setRefundCalculation(json.data.calculations);
      setRefundAmountInput(json.data.calculations.maxRefundable.toString());
      setPayoutDetail(json.data.returnRequest?.refundPayoutDetail || null);
    } catch (err: any) {
      setModalError(err.message || 'Failed to calculate allowable refund');
    } finally {
      setIsLoadingDetails(false);
    }
  };

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      /* clipboard blocked: the value is on screen to copy by hand */
    }
  };

  const closeRefundModal = () => {
    setActiveReturn(null);
    setRefundCalculation(null);
    setModalError(null);
    setModalSuccess(null);
  };

  // Live shares calculation
  const parsedRefundAmount = parseFloat(refundAmountInput) || 0;
  const commRate = Number(refundCalculation?.commissionRate || activeReturn?.orderItem?.commissionRate || 0);
  let liveShares = { platformShare: 0, vendorShare: 0 };
  if (parsedRefundAmount > 0) {
    try {
      liveShares = refundCalculation?.shareInput
        ? calculateItemRefundShares({ ...refundCalculation.shareInput, refundAmount: parsedRefundAmount })
        : calculateRefundShares(parsedRefundAmount, commRate);
    } catch {
      // Ignore intermediate typing errors
    }
  }

  const handleProcessRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeReturn) return;

    if (needsManualReference && (!utrReferenceInput.trim() || utrReferenceInput.trim().length < 4)) {
      setModalError('Enter the bank / UPI reference (UTR) of the money you sent (at least 4 characters).');
      return;
    }

    if (parsedRefundAmount <= 0) {
      setModalError('Refund amount must be strictly greater than ₹0.00.');
      return;
    }

    if (parsedRefundAmount > refundCalculation?.maxRefundable) {
      setModalError(`Refund amount cannot exceed allowable cap of ${formatINR(refundCalculation.maxRefundable)}.`);
      return;
    }

    if (!isConfirmedCheckbox) {
      setModalError(needsManualReference ? 'Confirm that you have sent the money.' : 'Confirm the refund amount.');
      return;
    }

    setIsSubmittingRefund(true);
    setModalError(null);
    setModalSuccess(null);

    try {
      const clientRequestId = `req_adm_ref_${activeReturn.id}_seq${activeReturn.nextRefundSequence}_${Date.now()}`;

      const res = await fetch(`/api/admin/returns/${activeReturn.id}/refund`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientRequestId,
          referenceNumber: needsManualReference ? utrReferenceInput.trim() : undefined,
          amount: parsedRefundAmount,
          adminNotes: adminNotesInput.trim() || undefined,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        if (json.error?.code === 'MANUAL_REFERENCE_REQUIRED') setNeedsManualReference(true);
        if (json.error?.code === 'REFUND_RECONCILIATION_REQUIRED' || json.error?.code === 'REFUND_GATEWAY_REJECTED') fetchReturns();
        throw new Error(json.error?.message || 'Refund processing failed');
      }

      setModalSuccess(
        json.data?.mode === 'ORIGINAL_PAYMENT'
          ? `Refund of ${formatINR(parsedRefundAmount)} sent to Razorpay (${json.data.razorpayRefundId}). ${
              json.data.status === 'CONFIRMED' ? 'Razorpay has processed it.' : 'Razorpay will confirm it shortly.'
            }`
          : `Refund of ${formatINR(parsedRefundAmount)} recorded. Ref: ${utrReferenceInput.trim()}`
      );
      // Refresh list in background
      fetchReturns();
      setTimeout(() => {
        closeRefundModal();
      }, 1500);
    } catch (err: any) {
      setModalError(err.message || 'Refund settlement failed');
    } finally {
      setIsSubmittingRefund(false);
    }
  };

  const handleReconcileRefund = async (ret: AdminReturnItem, refundId: string) => {
    setReconcilingId(refundId);
    try {
      const res = await fetch(`/api/admin/returns/${ret.id}/refund`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reconcileRefundId: refundId }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || 'Could not check the refund');
      const o = json.data.outcome;
      notify(
        o.status === 'initiated'
          ? `Razorpay has the refund (${o.razorpayRefundId}, ${o.gatewayStatus}). It is now recorded.`
          : o.needsReconciliation
          ? `Razorpay could not be reached again (${o.reason}). Try again in a few minutes.`
          : `Razorpay did not accept the refund: ${o.reason}. You can process the refund again.`,
        o.status === 'initiated' ? 'success' : 'error'
      );
      fetchReturns();
    } catch (err: any) {
      notify(err.message);
    } finally {
      setReconcilingId(null);
    }
  };

  const handleConfirmDelivery = async (ret: AdminReturnItem) => {
    const ok = await askConfirm({
      title: `Mark replacement order #${ret.order.orderNumber} as delivered?`,
      message: 'The return request will be marked as completed.',
      confirmLabel: 'Mark as delivered',
    });
    if (!ok) return;

    try {
      const res = await fetch(`/api/admin/returns/${ret.id}/delivery`, {
        method: 'POST',
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error?.message || 'Failed to confirm delivery');
      }
      notify('Replacement marked as delivered.', 'success');
      fetchReturns();
    } catch (err: any) {
      notify(err.message || 'Error confirming delivery');
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'QC_PASSED':
        return <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold px-2 py-0.5 rounded-full">QC Passed</span>;
      case 'QC_FAILED':
        return <span className="bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold px-2 py-0.5 rounded-full">QC Failed</span>;
      case 'QC_DISPUTED':
        return <span className="bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-bold px-2 py-0.5 rounded-full">Disputed</span>;
      case 'COMPLETED':
        return <span className="bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold px-2 py-0.5 rounded-full">Completed</span>;
      case 'APPROVED':
        return <span className="bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold px-2 py-0.5 rounded-full">Approved</span>;
      case 'REJECTED':
        return <span className="bg-[#F1EDF6] text-[#333333] border border-[#E3DDEA] text-[11px] font-bold px-2 py-0.5 rounded-full">Rejected</span>;
      case 'RECEIVED_AT_WH':
        return <span className="bg-purple-50 text-purple-700 border border-purple-200 text-[11px] font-bold px-2 py-0.5 rounded-full">At Warehouse</span>;
      default:
        return <span className="bg-[#F1EDF6] text-[#565959] text-[11px] font-bold px-2 py-0.5 rounded-full">{humanize(status)}</span>;
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Returns & refunds"
        description="Return requests, inspection results and refunds. Online payments are refunded through Razorpay."
        actions={
          <>
          <button type="button" onClick={fetchReturns} disabled={isLoading} className={consoleButton.secondary}>
            {isLoading ? <CometSpinner className="h-4 w-4 text-current" decorative /> : <RefreshCw className="h-4 w-4" />}
            Refresh
          </button>
          </>
        }
      />

      {/* Filter and Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-[#E3DDEA] shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
        <form onSubmit={handleSearchSubmit} className="relative w-full md:w-96">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#565959]" />
          <input
            type="text"
            placeholder="Search order #, customer, vendor, AWB..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-xs rounded-lg border border-[#E3DDEA] focus:outline-none focus:border-[#6A35A8] focus:ring-1 focus:ring-[#6A35A8]"
          />
        </form>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          <div className="flex items-center gap-1.5 text-xs text-[#565959]">
            <Filter className="h-3.5 w-3.5" />
            <span>Status:</span>
          </div>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="text-xs py-2 px-3 rounded-lg border border-[#E3DDEA] bg-white focus:outline-none focus:border-[#6A35A8]"
          >
            <option value="ALL">All Statuses ({totalCount})</option>
            <option value="QC_PASSED">QC Passed (Refund Eligible)</option>
            <option value="QC_DISPUTED">Disputed</option>
            <option value="RECEIVED_AT_WH">Received at Warehouse</option>
            <option value="APPROVED">Approved</option>
            <option value="REQUESTED">Requested</option>
            <option value="COMPLETED">Completed</option>
            <option value="REJECTED">Rejected</option>
          </select>

          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value);
              setPage(1);
            }}
            className="text-xs py-2 px-3 rounded-lg border border-[#E3DDEA] bg-white focus:outline-none focus:border-[#6A35A8]"
          >
            <option value="ALL">All Types</option>
            <option value="RETURN_REFUND">Return &amp; Refund</option>
            <option value="REPLACEMENT">Replacement</option>
          </select>
        </div>
      </div>

      {/* Main Table View */}
      <div className="bg-white rounded-xl border border-[#E3DDEA] shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="py-16 text-center text-[#565959] space-y-2">
            <CometSpinner className="h-12 w-12 mx-auto block text-[#6A35A8]" />
            <p className="text-xs font-semibold">Loading marketplace return requests...</p>
          </div>
        ) : error ? (
          <div className="py-12 text-center text-rose-600 space-y-2">
            <AlertCircle className="h-8 w-8 mx-auto" />
            <p className="text-xs font-bold">{error}</p>
          </div>
        ) : returnRequests.length === 0 ? (
          <div className="py-16 text-center text-[#565959] space-y-2">
            <RotateCcw className="h-8 w-8 mx-auto text-[#D5D9D9]" />
            <p className="text-sm font-bold text-[#0F1111]">No return requests found</p>
            <p className="text-xs">Adjust your search filters or status criteria.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F8F6FB] border-b border-[#E3DDEA] text-[#565959] font-semibold">
                  <th className="py-3 px-4">Request / Date</th>
                  <th className="py-3 px-4">Order &amp; Customer</th>
                  <th className="py-3 px-4">Product &amp; Vendor</th>
                  <th className="py-3 px-4">Status &amp; QC</th>
                  <th className="py-3 px-4 text-right">Order Fin. / Refunded</th>
                  <th className="py-3 px-4 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3DDEA]/60">
                {returnRequests.map((ret) => {
                  const isEligibleForRefund =
                    ret.status === 'QC_PASSED' ||
                    (ret.status === 'QC_DISPUTED' && ret.disputeResolution === 'REFUND_APPROVED');
                  const alreadyRefunded = ret.refundTransactions
                    .filter((t) => t.status === 'CONFIRMED' || t.status === 'GATEWAY_PENDING')
                    .reduce((sum, t) => sum + Number(t.amount), 0);
                  const pendingGateway = ret.refundTransactions.some((t) => t.status === 'GATEWAY_PENDING');
                  const stuckRefund = ret.refundTransactions.find(
                    (t) => t.status === 'INITIATED' || t.status === 'RECONCILIATION_REQUIRED'
                  );
                  const lastFailed = ret.refundTransactions[0]?.status === 'FAILED' ? ret.refundTransactions[0] : null;

                  return (
                    <tr key={ret.id} className="hover:bg-[#F8F6FB]/50 transition-colors">
                      {/* Request ID & Date */}
                      <td className="py-3 px-4 align-top">
                        <div>
                          <button
                            type="button"
                            onClick={() => handleOpenDetailsModal(ret.id)}
                            className="tabular-nums font-bold text-[#6A35A8] hover:underline text-left block"
                            title="Click to view comprehensive order ledger"
                          >
                            #{ret.id.slice(-8)}
                          </button>
                        </div>
                        <div className="text-[10px] text-[#565959]">
                          {new Date(ret.createdAt).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </div>
                        <div className="mt-1">
                          <span
                            className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded ${
                              ret.type === 'REPLACEMENT'
                                ? 'bg-purple-100 text-purple-700'
                                : 'bg-blue-100 text-blue-700'
                            }`}
                          >
                            {ret.type === 'REPLACEMENT' ? 'Replacement' : 'Return & Refund'}
                          </span>
                        </div>
                      </td>

                      {/* Order & Customer */}
                      <td className="py-3 px-4 align-top">
                        <div className="font-bold text-[#6A35A8] hover:underline">
                          <Link href={`/admin/orders`}>{ret.order.orderNumber}</Link>
                        </div>
                        <div className="text-[#0F1111] font-medium mt-0.5">
                          {ret.user.name || 'Customer'}
                        </div>
                        <div className="text-[10px] text-[#565959]">{ret.user.email}</div>
                        <div className="mt-1 text-[10px] text-[#565959] tabular-nums">
                          Payment: {ret.order.paymentMethod} ({humanize(ret.order.paymentStatus).toLowerCase()})
                        </div>
                      </td>

                      {/* Product & Vendor */}
                      <td className="py-3 px-4 align-top max-w-xs">
                        <div className="font-bold text-[#0F1111] line-clamp-1">
                          {ret.orderItem.product.title}
                        </div>
                        <div className="text-[11px] text-[#565959] flex items-center gap-1 mt-0.5">
                          <Building2 className="h-3 w-3 text-[#8A8F8F]" />
                          <span>{ret.vendor.storeName}</span>
                        </div>
                        <div className="text-[10px] text-[#565959] mt-1">
                          Qty: {ret.requestedQuantity} &bull; Price: {formatINR(ret.orderItem.unitPrice)}
                        </div>
                        <div className="text-[10px] text-[#6A35A8] font-semibold mt-0.5">
                          Reason: {humanize(ret.reason)}
                        </div>
                      </td>

                      {/* Status & QC */}
                      <td className="py-3 px-4 align-top">
                        <div>{getStatusBadge(ret.status)}</div>
                        {ret.qcPassed !== null && (
                          <div className="text-[10px] text-[#565959] mt-1">
                            Inspection: <strong className={ret.qcPassed ? 'text-emerald-700' : 'text-rose-700'}>
                              {ret.qcPassed ? 'Passed' : 'Failed'}
                            </strong>
                          </div>
                        )}
                        {ret.reverseTrackingNumber && (
                          <div className="text-[10px] text-[#565959] tabular-nums mt-0.5">
                            AWB: {ret.reverseTrackingNumber}
                          </div>
                        )}
                      </td>

                      {/* Order Financials & Refund History */}
                      <td className="py-3 px-4 align-top text-right">
                        <div className="font-bold text-[#0F1111]">
                          Item: {formatINR(ret.orderItem.totalPrice)}
                        </div>
                        <div className="text-[10px] text-[#565959]">
                          Order Total: {formatINR(ret.order.totalAmount)}
                        </div>
                        <div className="mt-1 text-[10px]">
                          Refunded: <span className="font-bold text-rose-700">{formatINR(alreadyRefunded)}</span>
                        </div>
                        {ret.refundTransactions.length > 0 && (
                          <div className="text-[9px] text-[#565959] tabular-nums mt-0.5">
                            {ret.refundTransactions.length} transaction(s)
                          </div>
                        )}
                        {pendingGateway && (
                          <div className="mt-1 text-[10px] font-semibold text-sky-700">Razorpay processing</div>
                        )}
                        {lastFailed && !stuckRefund && (
                          <div className="mt-1 text-[10px] font-semibold text-rose-700" title={(lastFailed as any).failureReason || ''}>
                            Last refund failed
                          </div>
                        )}
                        {stuckRefund && (
                          <button
                            type="button"
                            onClick={() => handleReconcileRefund(ret, stuckRefund.id)}
                            disabled={reconcilingId === stuckRefund.id}
                            className="mt-1.5 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
                            title="The last refund's outcome is unknown. Ask Razorpay before refunding again."
                          >
                            {reconcilingId === stuckRefund.id ? 'Checking…' : 'Check with Razorpay'}
                          </button>
                        )}
                      </td>

                      {/* Action */}
                      <td className="py-3 px-4 align-top text-center">
                        <div className="flex flex-col items-center gap-1.5 min-w-[110px]">
                          <button
                            type="button"
                            onClick={() => handleOpenDetailsModal(ret.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E3DDEA] bg-white hover:bg-[#F8F6FB] text-[#0F1111] text-xs font-semibold shadow-xs transition-colors w-full justify-center"
                            title="See the order, refunds and history for this return"
                          >
                            <Eye className="h-3 w-3 text-[#6A35A8]" />
                            <span>View Details</span>
                          </button>

                          {ret.status === 'QC_DISPUTED' && (
                            <button
                              type="button"
                              onClick={() => setDisputeReviewModal(ret)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#3B1F5C] hover:bg-[#2C1745] text-white text-xs font-bold shadow-sm transition-all w-full justify-center"
                              title="Review customer/vendor evidence and adjudicate dispute"
                            >
                              <ShieldAlert className="h-3.5 w-3.5" />
                              <span>Review Dispute</span>
                            </button>
                          )}
                          {ret.disputeResolution && (
                            <span className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded w-full justify-center text-center">
                              Dispute decision: {humanize(ret.disputeResolution)}
                            </span>
                          )}

                          {ret.type === 'REPLACEMENT' ? (
                            ret.status === 'QC_PASSED' ? (
                              ret.replacementDispatchedAt ? (
                                ret.replacementDeliveredAt ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-1 rounded w-full justify-center">
                                    <CheckCircle2 className="h-3 w-3" />
                                    <span>Delivered</span>
                                  </span>
                                ) : (
                                  <button
                                    onClick={() => handleConfirmDelivery(ret)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#3B1F5C] hover:bg-[#2C1745] text-white text-xs font-bold shadow-sm transition-all w-full justify-center"
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    <span>Confirm Delivery</span>
                                  </button>
                                )
                              ) : (
                                <span className="text-[10px] text-purple-700 font-semibold bg-purple-50 px-2 py-1 rounded w-full justify-center text-center">
                                  Awaiting Merchant Dispatch
                                </span>
                              )
                            ) : ret.status === 'COMPLETED' ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-1 rounded w-full justify-center">
                                <CheckCircle2 className="h-3 w-3" />
                                <span>Delivered &amp; Settled</span>
                              </span>
                            ) : (
                              <span className="text-[10px] text-[#8A8F8F] font-medium italic">
                                In Reverse Transit
                              </span>
                            )
                          ) : isEligibleForRefund ? (
                            <button
                              onClick={() => openRefundModal(ret)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#3B1F5C] hover:bg-[#2C1745] text-white text-xs font-bold shadow-sm transition-all w-full justify-center"
                            >
                              <DollarSign className="h-3.5 w-3.5" />
                              <span>Process Refund</span>
                            </button>
                          ) : ret.status === 'COMPLETED' ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-1 rounded w-full justify-center">
                              <CheckCircle2 className="h-3 w-3" />
                              <span>Settled</span>
                            </span>
                          ) : (
                            <span className="text-[10px] text-[#8A8F8F] font-medium italic">
                              Awaiting QC
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Admin Refund Settlement Modal */}
      {activeReturn && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 animate-in fade-in duration-150">
          <div className="bg-white rounded-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto border border-[#E3DDEA] shadow-2xl p-6 space-y-6">
            {/* Modal Header */}
            <div className="flex items-start justify-between border-b border-[#E3DDEA] pb-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-[#6A35A8] font-bold">
                  <ShieldCheck className="h-4 w-4" />
                  <span>Admin Manual Bank Settlement</span>
                </div>
                <h2 className="text-xl font-bold font-headline text-[#0F1111] mt-1">
                  Process Refund &bull; Order #{activeReturn.order.orderNumber}
                </h2>
                <p className="text-xs text-[#565959]">
                  Return Request #{activeReturn.id.slice(-8)} &bull; Customer: {activeReturn.user.name} ({activeReturn.user.email})
                </p>
              </div>
              <button
                onClick={closeRefundModal}
                disabled={isSubmittingRefund}
                className="text-[#8A8F8F] hover:text-[#333333] p-1 rounded-lg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {isLoadingDetails ? (
              <div className="py-12 text-center text-[#565959] space-y-2">
                <CometSpinner className="h-12 w-12 mx-auto block text-[#6A35A8]" />
                <p className="text-xs font-semibold">Calculating allowable refund ceilings and platform shares...</p>
              </div>
            ) : modalError && !refundCalculation ? (
              <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            ) : (
              <form onSubmit={handleProcessRefundSubmit} className="space-y-5">
                {modalError && (
                  <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>{modalError}</span>
                  </div>
                )}

                {modalSuccess && (
                  <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{modalSuccess}</span>
                  </div>
                )}

                {/* Financial Ceiling Breakdown Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#F8F6FB] p-4 rounded-xl border border-[#E3DDEA]">
                  <div>
                    <span className="text-[10px] text-[#565959] block">Item Gross</span>
                    <span className="text-xs font-bold text-[#0F1111]">
                      {formatINR(refundCalculation?.itemGrossTotal || 0)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#565959] block">Allocated Discount</span>
                    <span className="text-xs font-bold text-amber-700">
                      -{formatINR(refundCalculation?.itemAllocatedDiscount || 0)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#565959] block">Most you can refund</span>
                    <span className="text-xs font-bold text-[#0F1111]">
                      {formatINR(refundCalculation?.effectiveItemCeiling || 0)}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#565959] block">Max Refundable</span>
                    <span className="text-xs font-bold text-emerald-700">
                      {formatINR(refundCalculation?.maxRefundable || 0)}
                    </span>
                  </div>
                </div>

                {/* Live Share Allocation Preview */}
                <div className="bg-emerald-50/60 border border-emerald-200/80 p-4 rounded-xl space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-emerald-950">Target Refund Amount:</span>
                    <span className="tabular-nums font-bold text-emerald-900 text-sm">
                      {formatINR(parsedRefundAmount)}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-4 pt-2 border-t border-emerald-200/60 text-xs">
                    <div>
                      <span className="text-[10px] text-emerald-800 block">
                        Vyntra&apos;s share (commission, less any coupon it paid for):
                      </span>
                      <span className="tabular-nums font-bold text-emerald-900">
                        {formatINR(liveShares.platformShare)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-emerald-800 block">Taken back from the seller (their earnings on this item):</span>
                      <span className="tabular-nums font-bold text-emerald-900">
                        {formatINR(liveShares.vendorShare)}
                      </span>
                    </div>
                  </div>
                  <div className="text-[10px] text-emerald-700 pt-1 flex items-center justify-between">
                    <span>Paise-exact identity guarantee:</span>
                    <span className="font-bold">
                      {formatINR(liveShares.platformShare + liveShares.vendorShare)} = {formatINR(parsedRefundAmount)}
                    </span>
                  </div>
                </div>

                {/* Inputs */}
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-[#0F1111] mb-1">
                      Refund Amount (₹) <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      max={refundCalculation?.maxRefundable || 1}
                      value={refundAmountInput}
                      onChange={(e) => setRefundAmountInput(e.target.value)}
                      required
                      className="w-full px-3 py-2 text-xs tabular-nums font-bold rounded-lg border border-[#E3DDEA] focus:outline-none focus:border-[#6A35A8] focus:ring-1 focus:ring-[#6A35A8]"
                      placeholder="Enter refund amount"
                    />
                    <p className="text-[10px] text-[#565959] mt-0.5">
                      Maximum allowable ceiling for this item is {formatINR(refundCalculation?.maxRefundable || 0)}.
                    </p>
                  </div>

                  {needsManualReference && (
                    <PayoutDetailsPanel detail={payoutDetail} copiedKey={copiedKey} onCopy={copyText} />
                  )}

                  {needsManualReference ? (
                  <div>
                    <label className="block text-xs font-bold text-[#0F1111] mb-1">
                      Bank / UPI reference (UTR) <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      value={utrReferenceInput}
                      onChange={(e) => setUtrReferenceInput(e.target.value)}
                      required
                      minLength={4}
                      maxLength={60}
                      className="w-full px-3 py-2 text-xs tabular-nums rounded-lg border border-[#E3DDEA] focus:outline-none focus:border-[#6A35A8] focus:ring-1 focus:ring-[#6A35A8]"
                      placeholder="From your bank or UPI app after sending"
                    />
                    <p className="text-[10px] text-[#565959] mt-0.5">
                      Send the money to the customer by bank transfer or UPI first, then enter its reference here.
                    </p>
                  </div>
                  ) : (
                    <div className="rounded-lg border border-sky-200 bg-sky-50 px-3 py-2.5 text-xs text-sky-900">
                      This order was paid online. The refund goes back to the customer&apos;s original payment method through
                      Razorpay; banks usually show it in 5–7 business days.
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-[#0F1111] mb-1">
                      Notes for the record (optional)
                    </label>
                    <textarea
                      value={adminNotesInput}
                      onChange={(e) => setAdminNotesInput(e.target.value)}
                      rows={2}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-[#E3DDEA] focus:outline-none focus:border-[#6A35A8]"
                      placeholder="e.g. Customer bank account transfer approved per QC report."
                    />
                  </div>

                  <div className="pt-1">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isConfirmedCheckbox}
                        onChange={(e) => setIsConfirmedCheckbox(e.target.checked)}
                        className="mt-0.5 rounded border-[#E3DDEA] text-[#6A35A8] focus:ring-[#6A35A8]"
                      />
                      <span className="text-xs text-[#0F1111]">
                        {needsManualReference ? (
                          <>
                            I have sent <strong>{formatINR(parsedRefundAmount)}</strong> to the customer and the reference above is correct.
                          </>
                        ) : (
                          <>
                            Refund <strong>{formatINR(parsedRefundAmount)}</strong> to the customer through Razorpay.
                          </>
                        )}
                      </span>
                    </label>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#E3DDEA]">
                  <button
                    type="button"
                    onClick={closeRefundModal}
                    disabled={isSubmittingRefund}
                    className="px-4 py-2 text-xs font-bold rounded-lg border border-[#E3DDEA] text-[#0F1111] hover:bg-[#F8F6FB] transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingRefund || !isConfirmedCheckbox || parsedRefundAmount <= 0}
                    className="inline-flex items-center gap-2 px-5 py-2 text-xs font-bold rounded-full bg-[#3B1F5C] hover:bg-[#2C1745] text-white shadow-sm disabled:opacity-50 disabled:cursor-not-allowed transition-all"
                  >
                    {isSubmittingRefund ? (
                      <>
                        <CometSpinner className="h-4 w-4 text-current" decorative />
                        <span>{needsManualReference ? 'Recording…' : 'Refunding via Razorpay…'}</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{needsManualReference ? 'Record refund' : 'Refund via Razorpay'}</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Amazon-Style Order & Refund Details Modal */}
      <AdminReturnDetailsModal
        isOpen={!!detailsModalId}
        onClose={() => setDetailsModalId(null)}
        returnRequestId={detailsModalId || ''}
        data={detailsData}
        isLoading={isLoadingFullDetails}
        onOpenRefundAction={(ret) => {
          const matchingRet = returnRequests.find((r) => r.id === ret.id) || ret;
          openRefundModal(matchingRet);
        }}
        onConfirmDeliveryAction={(ret) => {
          const matchingRet = returnRequests.find((r) => r.id === ret.id) || ret;
          handleConfirmDelivery(matchingRet);
        }}
      />

      {/* Concierge Dispute Review & Arbitration Modal */}
      {disputeReviewModal && (
        <AdminDisputeReviewModal
          isOpen={true}
          returnRequest={disputeReviewModal}
          onClose={() => setDisputeReviewModal(null)}
          onSuccess={(msg) => {
            setDisputeSuccessToast(msg);
            setTimeout(() => setDisputeSuccessToast(null), 4000);
            fetchReturns();
          }}
        />
      )}

      {/* Toast Notification */}
      {disputeSuccessToast && (
        <div className="fixed bottom-6 right-6 bg-[#3B1F5C] text-white px-5 py-3 rounded-xl shadow-2xl text-xs z-50 flex items-center gap-2.5 border border-white/20 animate-in fade-in slide-in-from-bottom-2">
          <CheckCircle2 className="h-4 w-4 text-[#6A35A8] shrink-0" />
          <span className="font-semibold">{disputeSuccessToast}</span>
        </div>
      )}
    </div>
  );
}

interface PayoutDetail {
  method: 'UPI' | 'BANK_ACCOUNT';
  upiId: string | null;
  accountHolderName: string | null;
  accountNumber: string | null;
  ifsc: string | null;
  erasedAt: string | null;
  updatedAt: string;
}

/** Where to send a Cash on Delivery refund, as the customer gave it, with copy buttons. */
function PayoutDetailsPanel({
  detail,
  copiedKey,
  onCopy,
}: {
  detail: PayoutDetail | null;
  copiedKey: string | null;
  onCopy: (key: string, value: string) => void;
}) {
  if (!detail || detail.erasedAt) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
        {detail?.erasedAt
          ? "The refund for this return was already sent, so the customer's bank details have been removed."
          : "The customer hasn't added where to send the refund yet. They can add a UPI ID or bank account from Returns in their account; contact them before sending money."}
      </div>
    );
  }
  const rows: [string, string, string][] =
    detail.method === 'UPI'
      ? [['upi', 'UPI ID', detail.upiId || '']]
      : [
          ['name', 'Account holder', detail.accountHolderName || ''],
          ['acc', 'Account number', detail.accountNumber || ''],
          ['ifsc', 'IFSC', detail.ifsc || ''],
        ];
  return (
    <div className="rounded-lg border border-[#E3DDEA] bg-[#F8F6FB] p-3">
      <p className="text-xs font-semibold text-[#0F1111]">
        Send the refund to the customer&apos;s {detail.method === 'UPI' ? 'UPI ID' : 'bank account'}
      </p>
      <dl className="mt-2 space-y-1.5">
        {rows.map(([key, label, value]) => (
          <div key={key} className="flex items-center justify-between gap-3 text-xs">
            <dt className="text-[#565959]">{label}</dt>
            <dd className="flex items-center gap-2">
              <span className="tabular-nums font-semibold text-[#0F1111]">{value}</span>
              <button
                type="button"
                onClick={() => onCopy(key, value)}
                className="rounded border border-[#E3DDEA] bg-white px-1.5 py-0.5 text-[#6A35A8] hover:bg-[#F1EDF6]"
                aria-label={`Copy ${label}`}
              >
                {copiedKey === key ? 'Copied' : 'Copy'}
              </button>
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-[11px] text-[#565959]">
        Check the name your bank shows before you send. These details are deleted once the return is fully refunded.
      </p>
    </div>
  );
}
