'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Wallet,
  Settings,
  TrendingUp,
  Clock,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Building2,
  FileText,
  Search,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  X,
  ShieldCheck,
  History,
  CreditCard,
  ArrowDownLeft,
  Package,
} from 'lucide-react';
import { PageHeader, StatRow, consoleButton } from '@/components/console/console-ui';

import { CometSpinner } from '@/components/ui/loading-spinner';
import { useEscapeKey } from '@/hooks/use-escape-key';
import { notify } from '@/components/ui/notify';
import { PendingBankAccounts } from '@/components/admin/pending-bank-accounts';

export interface SettledProductItem {
  id: string;
  orderId: string;
  orderNumber: string;
  orderDate: string;
  paymentMethod: string;
  productTitle: string;
  brand: string;
  image?: string | null;
  sku: string;
  size: string;
  color: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  commissionRate: number;
  commissionAmount: number;
  netEarnings: number;
  payoutReference: string;
  payoutDate: string | null;
  settlementType: string;
}

interface VendorSummary {
  vendorId: string;
  storeName: string;
  storeSlug: string;
  vendorStatus: string;
  contactEmail: string;
  contactName: string;
  bankName?: string | null;
  bankAccountLast4?: string | null;
  ifscCode?: string | null;
  eligibleItemCount: number;
  pendingGross: number;
  pendingCommission: number;
  pendingNetPayout: number;
  outstandingAdjustments?: number;
  projectedNetPayout?: number;
  totalPaidOut: number;
  lastPayoutDate: string | null;
  suspendedAt?: string | null;
  eligibleItems: Array<{
    id: string;
    orderNumber: string;
    orderDate: string;
    paymentMethod: string;
    productTitle: string;
    brand: string;
    sku: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    commissionRate: number;
    commissionAmount: number;
    netEarnings: number;
    isLegacy: boolean;
  }>;
  upcomingItems?: Array<{
    id: string;
    orderNumber: string;
    orderDate: string;
    paymentMethod: string;
    productTitle: string;
    quantity: number;
    totalPrice: number;
    netEarnings: number;
    stage: 'NOT_SHIPPED' | 'IN_TRANSIT' | 'COD_CASH_PENDING' | 'RETURN_WINDOW' | 'RETURN_OPEN';
    shippedAt: string | null;
    payableFrom?: string | null;
  }>;
  upcomingNet?: number;
  adjustments?: Array<{
    id: string;
    amount: number;
    type: string;
    description: string;
    totalAllocated: number;
    outstandingBalance: number;
    createdAt: string;
  }>;
  settledItems?: SettledProductItem[];
  recentPayouts: Array<{
    id: string;
    amount: number;
    settlementType?: string;
    payoutMethod: string;
    payoutReference: string;
    paidAt: string;
  }>;
}

interface AdminPayoutsData {
  platformCommissionRate: number;
  returnWindowDays?: number;
  taxPolicy: {
    status: string;
    label: string;
  };
  summary: {
    totalPendingPayouts: number;
    totalPendingCommission: number;
    totalCompletedPayouts: number;
    totalEligibleItems: number;
    totalUpcoming?: number;
    totalUpcomingItems?: number;
    totalVendors: number;
  };
  vendors: VendorSummary[];
}

const UPCOMING_STAGE: Record<string, { label: string; tone: string }> = {
  NOT_SHIPPED: { label: 'Seller has not shipped it yet', tone: 'bg-amber-50 text-amber-800 border-amber-200' },
  IN_TRANSIT: { label: 'On the way to the customer', tone: 'bg-sky-50 text-sky-800 border-sky-200' },
  COD_CASH_PENDING: { label: 'Delivered; courier has not sent the COD cash yet', tone: 'bg-violet-50 text-violet-800 border-violet-200' },
  RETURN_WINDOW: { label: 'Delivered; customer can still return it', tone: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  RETURN_OPEN: { label: 'Customer has asked to return it', tone: 'bg-rose-50 text-rose-800 border-rose-200' },
};

const rupees = (n: number) => '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function AdminPayoutsPage() {
  const [data, setData] = useState<AdminPayoutsData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedVendorId, setExpandedVendorId] = useState<string | null>(null);

  // Commission Edit Modal State
  const [isCommissionModalOpen, setIsCommissionModalOpen] = useState(false);
  useEscapeKey(Boolean(isCommissionModalOpen), () => setIsCommissionModalOpen(false));
  const [newCommissionRate, setNewCommissionRate] = useState<string>('10.00');
  const [isUpdatingCommission, setIsUpdatingCommission] = useState(false);
  const [commissionSuccessMsg, setCommissionSuccessMsg] = useState<string | null>(null);

  // Settlement Processing Modal State
  const [settlementVendor, setSettlementVendor] = useState<VendorSummary | null>(null);
  useEscapeKey(Boolean(settlementVendor), () => setSettlementVendor(null));
  const [payoutReference, setPayoutReference] = useState('');
  const [payoutMethod, setPayoutMethod] = useState('BANK_TRANSFER');
  const [releaseHold, setReleaseHold] = useState(false);
  const [holdReleaseReason, setHoldReleaseReason] = useState('');
  const [isProcessingSettlement, setIsProcessingSettlement] = useState(false);
  const [settlementError, setSettlementError] = useState<string | null>(null);

  // Modals for Product-Level Payout History, Adjustments, and All-Vendor Ledger
  const [activeHistoryModalVendor, setActiveHistoryModalVendor] = useState<VendorSummary | null>(null);
  useEscapeKey(Boolean(activeHistoryModalVendor), () => setActiveHistoryModalVendor(null));
  const [activeAdjustmentsModalVendor, setActiveAdjustmentsModalVendor] = useState<VendorSummary | null>(null);
  useEscapeKey(Boolean(activeAdjustmentsModalVendor), () => setActiveAdjustmentsModalVendor(null));
  const [allVendorsLedgerOpen, setAllVendorsLedgerOpen] = useState(false);
  useEscapeKey(Boolean(allVendorsLedgerOpen), () => setAllVendorsLedgerOpen(false));
  const [ledgerSearch, setLedgerSearch] = useState('');

  const fetchAdminPayouts = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/payouts');
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || 'Failed to fetch admin payouts summary.');
      }
      setData(json.data);
      setNewCommissionRate(json.data.platformCommissionRate.toFixed(2));
    } catch (err: any) {
      setError(err.message || 'Error loading platform payouts.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchAdminPayouts();
  }, []);

  const handleUpdateCommission = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsUpdatingCommission(true);
    setCommissionSuccessMsg(null);
    try {
      const rateNum = parseFloat(newCommissionRate);
      if (isNaN(rateNum) || rateNum < 0 || rateNum > 100) {
        throw new Error('Please enter a valid commission percentage between 0 and 100.');
      }

      const res = await fetch('/api/admin/settings/commission', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rate: rateNum }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || 'Failed to update commission rate.');
      }

      setCommissionSuccessMsg(`Platform commission updated to ${rateNum.toFixed(2)}%`);
      setTimeout(() => {
        setIsCommissionModalOpen(false);
        setCommissionSuccessMsg(null);
        fetchAdminPayouts();
      }, 1200);
    } catch (err: any) {
      notify(err.message);
    } finally {
      setIsUpdatingCommission(false);
    }
  };

  const handleProcessSettlement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settlementVendor) return;

    setIsProcessingSettlement(true);
    setSettlementError(null);

    try {
      const cleanRef = payoutReference.trim();
      const netToPay = settlementVendor.projectedNetPayout ?? settlementVendor.pendingNetPayout;
      // Same rule as the server: a real bank transfer needs its UTR; an internal offset has none.
      if (netToPay > 0 && (cleanRef.length < 6 || cleanRef.length > 60)) {
        throw new Error('Enter the bank UTR or reference of the transfer (6 to 60 characters).');
      }
      const suspended = settlementVendor.vendorStatus === 'SUSPENDED';
      if (suspended && !releaseHold) {
        throw new Error('This seller is suspended, so their payouts are on hold. Tick "Pay anyway" to release it.');
      }
      if (suspended && holdReleaseReason.trim().length < 5) {
        throw new Error('Give a reason for paying a suspended seller.');
      }

      const res = await fetch('/api/admin/payouts/process', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vendorId: settlementVendor.vendorId,
          payoutReference: cleanRef,
          payoutMethod,
          releaseHold: settlementVendor.vendorStatus === 'SUSPENDED' ? releaseHold : undefined,
          holdReleaseReason: settlementVendor.vendorStatus === 'SUSPENDED' ? holdReleaseReason.trim() : undefined,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || 'Failed to execute settlement.');
      }

      // Close modal and refresh
      setSettlementVendor(null);
      setPayoutReference('');
      await fetchAdminPayouts();
    } catch (err: any) {
      setSettlementError(err.message || 'Settlement failed. Transaction rolled back safely.');
    } finally {
      setIsProcessingSettlement(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payouts"
        description="What each seller is owed for delivered, paid orders, and the payouts you have sent."
        actions={
          <>
          <button onClick={() => setIsCommissionModalOpen(true)} className={consoleButton.secondary}>
            <Settings className="h-4 w-4" />
            Commission {data ? `${data.platformCommissionRate}%` : ''}
          </button>
          <button type="button" onClick={fetchAdminPayouts} disabled={isLoading} className={consoleButton.secondary}>
            {isLoading ? <CometSpinner className="h-4 w-4 text-current" decorative /> : <RefreshCw className="h-4 w-4" />}
            Refresh
          </button>
          </>
        }
      />

      <PendingBankAccounts />

      <p className="text-xs text-[#565959]">
        An item becomes payable once its own package is delivered, the money is in (Cash on Delivery: after the courier sends
        the cash) and the customer&apos;s {data?.returnWindowDays ?? 7}-day return window has closed with no return open. Tax on commission: <span className="font-semibold text-[#B7791F]">pending CA confirmation</span>.
      </p>

      {data && (
        <StatRow
          items={[
            {
              label: 'Owed to sellers',
              value: '₹' + data.summary.totalPendingPayouts.toLocaleString('en-IN', { minimumFractionDigits: 2 }),
              tone: 'warn',
              hint: `${data.summary.totalEligibleItems} delivered, paid items`,
            },
            {
              label: 'Commission on those',
              value: '₹' + data.summary.totalPendingCommission.toLocaleString('en-IN', { minimumFractionDigits: 2 }),
              tone: 'good',
            },
            {
              label: 'Coming up',
              value: rupees(data.summary.totalUpcoming ?? 0),
              hint: `${data.summary.totalUpcomingItems ?? 0} items on the way, in the return window or waiting for COD cash`,
            },
            {
              label: 'Paid to sellers',
              value: '₹' + data.summary.totalCompletedPayouts.toLocaleString('en-IN', { minimumFractionDigits: 2 }),
              hint: `${data.summary.totalVendors} sellers`,
            },
          ]}
        />
      )}

      {/* Vendors Payout Table */}
      <div className="bg-white rounded-xl shadow-sm border border-[#E3DDEA] overflow-hidden">
        <div className="p-4 border-b border-[#E3DDEA] flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-[#0F1111] flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[#6A35A8]" />
            Sellers
          </h2>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setAllVendorsLedgerOpen(true)}
              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-[#F8F6FB] hover:bg-[#F1EDF6] text-[#0F1111] border border-[#E3DDEA] transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5 text-[#6A35A8]" />
              <span>All paid items</span>
            </button>
            <span className="text-xs text-[#565959]">
              {data?.vendors.length || 0} sellers
            </span>
          </div>
        </div>

        {isLoading ? (
          <div className="p-12 text-center text-xs text-[#565959]">
            <CometSpinner className="h-12 w-12 mx-auto mb-2 block text-[#6A35A8]" />
            Loading vendor payout balances...
          </div>
        ) : error ? (
          <div className="p-8 text-center text-xs text-rose-600 space-y-2">
            <AlertCircle className="h-6 w-6 mx-auto text-rose-500" />
            <p>{error}</p>
          </div>
        ) : !data || data.vendors.length === 0 ? (
          <div className="p-12 text-center text-xs text-[#565959]">
            No vendors found in the database.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F8F6FB] border-b border-[#E3DDEA] text-[#565959] font-bold text-[11px]">
                  <th className="py-3 px-4">Seller</th>
                  <th className="py-3 px-4 text-center">Items ready</th>
                  <th className="py-3 px-4 text-right">Sales</th>
                  <th className="py-3 px-4 text-right">Commission</th>
                  <th className="py-3 px-4 text-right">To pay</th>
                  <th className="py-3 px-4 text-right">Coming up</th>
                  <th className="py-3 px-4 text-right">Paid so far</th>
                  <th className="py-3 px-4 text-center">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3DDEA]">
                {data.vendors.map((v) => {
                  const isExpanded = expandedVendorId === v.vendorId;
                  const canSettle = v.pendingNetPayout > 0 && v.eligibleItemCount > 0;

                  return (
                    <React.Fragment key={v.vendorId}>
                      <tr className="hover:bg-[#F8F6FB] transition-colors">
                        <td className="py-3.5 px-4">
                          <span className="font-bold text-[#0F1111] block">{v.storeName}</span>
                          <span className="text-[11px] text-[#565959] block">{v.contactEmail}</span>
                          <span className={`text-[11px] block ${v.bankAccountLast4 ? 'text-[#565959]' : 'text-[#B12704] font-semibold'}`}>
                            {v.bankAccountLast4
                              ? `${v.bankName || 'Bank'} ••${v.bankAccountLast4}${v.ifscCode ? ` · ${v.ifscCode}` : ''}`
                              : 'No bank account on file'}
                          </span>

                          {/* Outstanding Return Refund Debit Badge */}
                          {(v.outstandingAdjustments ?? 0) > 0 && (
                            <button
                              type="button"
                              onClick={() => setActiveAdjustmentsModalVendor(v)}
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-300 px-2 py-0.5 rounded mt-1.5 transition-colors cursor-pointer"
                              title="Click to view itemized return refund debits"
                            >
                              <AlertCircle className="h-3 w-3 text-rose-600 shrink-0" />
                              <span>Return debit -₹{(v.outstandingAdjustments ?? 0).toFixed(2)}</span>
                            </button>
                          )}

                          <div className="flex flex-wrap items-center gap-2 mt-2">
                            <button
                              type="button"
                              onClick={() => setExpandedVendorId(isExpanded ? null : v.vendorId)}
                              className="text-[10px] font-bold text-[#6A35A8] hover:underline flex items-center gap-0.5 cursor-pointer"
                            >
                              {isExpanded ? (
                                <>
                                  Hide items <ChevronUp className="h-3 w-3" />
                                </>
                              ) : (
                                <>
                                  Items: {v.eligibleItemCount} ready · {v.upcomingItems?.length || 0} coming up <ChevronDown className="h-3 w-3" />
                                </>
                              )}
                            </button>

                            <span className="text-[#D5D9D9]">•</span>

                            <button
                              type="button"
                              onClick={() => setActiveHistoryModalVendor(v)}
                              className="text-[10px] font-bold text-indigo-700 hover:text-indigo-900 hover:underline flex items-center gap-1 cursor-pointer"
                            >
                              <History className="h-3 w-3" />
                              <span>Payouts ({v.settledItems?.length || 0})</span>
                            </button>

                            {v.adjustments && v.adjustments.length > 0 && (
                              <>
                                <span className="text-[#D5D9D9]">•</span>
                                <button
                                  type="button"
                                  onClick={() => setActiveAdjustmentsModalVendor(v)}
                                  className="text-[10px] font-bold text-rose-600 hover:text-rose-800 hover:underline flex items-center gap-1 cursor-pointer"
                                >
                                  <span>Return debits ({v.adjustments.length})</span>
                                </button>
                              </>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 text-center">
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold ${
                            v.eligibleItemCount > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-neutral-100 text-neutral-600'
                          }`}>
                            {v.eligibleItemCount}
                          </span>
                        </td>

                        <td className="py-3.5 px-4 text-right tabular-nums font-semibold text-[#0F1111]">
                          ₹{v.pendingGross.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>

                        <td className="py-3.5 px-4 text-right tabular-nums text-[#565959]">
                          ₹{v.pendingCommission.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>

                        <td className="py-3.5 px-4 text-right tabular-nums font-bold text-emerald-700 text-sm">
                          ₹{v.pendingNetPayout.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                        </td>

                        <td className="py-3.5 px-4 text-right tabular-nums text-[#565959]">
                          {rupees(v.upcomingNet ?? 0)}
                          {(v.upcomingItems?.length || 0) > 0 && (
                            <span className="block text-[10px]">{v.upcomingItems!.length} item{v.upcomingItems!.length === 1 ? '' : 's'}</span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-right tabular-nums text-[#6A35A8] font-semibold">
                          ₹{v.totalPaidOut.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                          {v.lastPayoutDate && (
                            <span className="block text-[10px] font-normal text-[#565959]">
                              last {new Date(v.lastPayoutDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4 text-center">
                          {canSettle ? (
                            <button
                              onClick={() => {
                                setSettlementVendor(v);
                                setPayoutReference('');
                                setReleaseHold(false);
                                setHoldReleaseReason('');
                                setSettlementError(null);
                              }}
                              className="px-3 py-1.5 rounded-full text-xs font-bold bg-[#3B1F5C] hover:bg-[#2C1745] text-white shadow-sm transition-all"
                            >
                              Process Settlement
                            </button>
                          ) : (
                            <span className="text-[11px] text-[#565959] italic">
                              {(v.upcomingItems?.length || 0) > 0 ? 'Nothing to pay yet' : 'Nothing to pay'}
                            </span>
                          )}
                        </td>
                      </tr>

                      {/* Expanded Items Drawer */}
                      {isExpanded && (
                        <tr className="bg-[#F8F6FB]">
                          <td colSpan={8} className="p-4 space-y-3">
                            <div className="bg-white rounded-xl border border-[#E3DDEA] p-4 space-y-3">
                              <h4 className="text-xs font-bold text-[#0F1111] flex items-center gap-1.5">
                                <FileText className="h-3.5 w-3.5 text-[#6A35A8]" />
                                Delivered &amp; Paid Items Ready for Settlement ({v.eligibleItems.length})
                              </h4>

                              {v.eligibleItems.length === 0 ? (
                                <p className="text-xs text-[#565959] italic">
                                  No eligible items ready for settlement at this time.
                                </p>
                              ) : (
                                <div className="overflow-x-auto">
                                  <table className="w-full text-left border-collapse text-[11px]">
                                    <thead>
                                      <tr className="border-b border-[#E3DDEA] text-[#565959] font-bold">
                                        <th className="py-2 px-3">Order #</th>
                                        <th className="py-2 px-3">Product</th>
                                        <th className="py-2 px-3">Payment</th>
                                        <th className="py-2 px-3 text-right">Selling Price</th>
                                        <th className="py-2 px-3 text-right">Commission ({v.eligibleItems[0]?.commissionRate}%)</th>
                                        <th className="py-2 px-3 text-right">Net Payout</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[#E3DDEA]">
                                      {v.eligibleItems.map((item) => (
                                        <tr key={item.id} className="hover:bg-[#F8F6FB]">
                                          <td className="py-2 px-3 tabular-nums font-bold text-[#0F1111]">
                                            #{item.orderNumber}
                                          </td>
                                          <td className="py-2 px-3 font-medium text-[#0F1111]">
                                            {item.productTitle} <span className="text-[#565959]">×{item.quantity}</span>
                                          </td>
                                          <td className="py-2 px-3 text-[#565959]">
                                            {item.paymentMethod}
                                          </td>
                                          <td className="py-2 px-3 text-right tabular-nums">
                                            ₹{item.totalPrice.toFixed(2)}
                                          </td>
                                          <td className="py-2 px-3 text-right tabular-nums text-[#565959]">
                                            ₹{item.commissionAmount.toFixed(2)}
                                          </td>
                                          <td className="py-2 px-3 text-right tabular-nums font-bold text-emerald-700">
                                            ₹{item.netEarnings.toFixed(2)}
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>

                            <div className="bg-white rounded-xl border border-[#E3DDEA] p-4 space-y-3">
                              <h4 className="text-xs font-bold text-[#0F1111] flex items-center gap-1.5">
                                <History className="h-3.5 w-3.5 text-[#6A35A8]" />
                                Coming up: not payable yet ({v.upcomingItems?.length || 0})
                              </h4>
                              {!v.upcomingItems || v.upcomingItems.length === 0 ? (
                                <p className="text-xs text-[#565959] italic">Nothing on the way for this seller.</p>
                              ) : (
                                <div className="overflow-x-auto">
                                  <table className="w-full text-left border-collapse text-[11px]">
                                    <thead>
                                      <tr className="border-b border-[#E3DDEA] text-[#565959] font-bold">
                                        <th className="py-2 px-3">Order #</th>
                                        <th className="py-2 px-3">Product</th>
                                        <th className="py-2 px-3">Payment</th>
                                        <th className="py-2 px-3">Why not yet</th>
                                        <th className="py-2 px-3 text-right">Selling price</th>
                                        <th className="py-2 px-3 text-right">Seller gets</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[#E3DDEA]">
                                      {v.upcomingItems.map((item) => (
                                        <tr key={item.id} className="hover:bg-[#F8F6FB]">
                                          <td className="py-2 px-3 tabular-nums font-bold text-[#0F1111]">
                                            #{item.orderNumber}
                                            <span className="block font-normal text-[10px] text-[#565959]">
                                              {new Date(item.orderDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                                            </span>
                                          </td>
                                          <td className="py-2 px-3 font-medium text-[#0F1111]">
                                            {item.productTitle} <span className="text-[#565959]">×{item.quantity}</span>
                                          </td>
                                          <td className="py-2 px-3 text-[#565959]">{item.paymentMethod === 'COD' ? 'Cash on Delivery' : item.paymentMethod}</td>
                                          <td className="py-2 px-3">
                                            <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-semibold ${UPCOMING_STAGE[item.stage]?.tone || ''}`}>
                                              {UPCOMING_STAGE[item.stage]?.label || item.stage}
                                            </span>
                                            {item.payableFrom && (
                                              <span className="block mt-0.5 text-[10px] text-[#565959]">
                                                Payable after{' '}
                                                {new Date(item.payableFrom).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                                              </span>
                                            )}
                                          </td>
                                          <td className="py-2 px-3 text-right tabular-nums">{rupees(item.totalPrice)}</td>
                                          <td className="py-2 px-3 text-right tabular-nums font-semibold text-[#0F1111]">{rupees(item.netEarnings)}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal 1: Configure Global Commission */}
      {isCommissionModalOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl border border-[#E3DDEA] max-w-md w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E3DDEA]">
              <h3 className="text-base font-bold text-[#0F1111] flex items-center gap-2">
                <Settings className="h-5 w-5 text-[#6A35A8]" />
                Marketplace Commission Setting
              </h3>
              <button
                onClick={() => setIsCommissionModalOpen(false)}
                className="text-[#8A8F8F] hover:text-[#565959]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleUpdateCommission} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-[#0F1111] mb-1">
                  Global Commission Percentage (%)
                </label>
                <div className="relative">
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="100"
                    required
                    value={newCommissionRate}
                    onChange={(e) => setNewCommissionRate(e.target.value)}
                    className="w-full px-3 py-2 border border-[#888C8C] rounded-lg text-sm tabular-nums font-bold text-[#0F1111] focus:ring-2 focus:ring-[#6A35A8] focus:outline-none"
                    placeholder="10.00"
                  />
                  <span className="absolute right-3 top-2.5 text-sm text-[#565959] font-bold">%</span>
                </div>
                <p className="text-[11px] text-[#565959] mt-1">
                  This rate is snapshot at checkout time on all future orders across all product categories and vendors.
                </p>
              </div>

              <div className="bg-[#F8F6FB] p-3 rounded-xl border border-[#E3DDEA] space-y-1 text-[11px] text-[#565959]">
                <p className="font-semibold text-[#0F1111]">Commission Tax Policy:</p>
                <p className="text-amber-800">
                  Commission GST/tax calculation is currently <strong>Not configured / Pending CA confirmation</strong>. No tax is deducted from vendor earnings until official tax policy is enacted.
                </p>
              </div>

              {commissionSuccessMsg && (
                <div className="p-2.5 bg-emerald-50 border border-emerald-300 text-emerald-800 rounded-lg text-xs font-bold text-center">
                  {commissionSuccessMsg}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCommissionModalOpen(false)}
                  className="px-4 py-2 border border-[#E3DDEA] rounded-lg text-xs font-bold text-[#0F1111] hover:bg-[#F8F6FB]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUpdatingCommission}
                  className="px-4 py-2 bg-[#3B1F5C] hover:bg-[#2C1745] text-white rounded-full text-xs font-bold shadow-sm disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isUpdatingCommission && <CometSpinner className="h-4 w-4 text-current" decorative />}
                  Save Commission Rate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Process Bank Settlement */}
      {settlementVendor && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl border border-[#E3DDEA] max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E3DDEA]">
              <h3 className="text-base font-bold text-[#0F1111] flex items-center gap-2">
                <Building2 className="h-5 w-5 text-[#6A35A8]" />
                Execute Vendor Bank Settlement
              </h3>
              <button
                onClick={() => setSettlementVendor(null)}
                className="text-[#8A8F8F] hover:text-[#565959]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="bg-[#F8F6FB] p-3.5 rounded-xl border border-[#E3DDEA] space-y-1.5">
                <div className="flex justify-between items-center">
                  <span className="text-[#565959]">Vendor Store:</span>
                  <span className="font-bold text-[#0F1111]">{settlementVendor.storeName}</span>
                </div>
                <PayToAccount vendorId={settlementVendor.vendorId} />
                <div className="flex justify-between items-center">
                  <span className="text-[#565959]">Eligible Delivered Items:</span>
                  <span className="font-bold text-[#6A35A8]">{settlementVendor.eligibleItemCount} items</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-[#565959]">Base Net Earnings:</span>
                  <span className="tabular-nums font-bold text-[#0F1111]">
                    ₹{settlementVendor.pendingNetPayout.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                {(settlementVendor.outstandingAdjustments ?? 0) > 0 && (
                  <div className="flex justify-between items-center text-rose-600">
                    <span>Less Adjustment Deductions:</span>
                    <span className="tabular-nums font-bold">
                      -₹{Math.min(settlementVendor.pendingNetPayout, settlementVendor.outstandingAdjustments || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-center pt-1 border-t border-[#E3DDEA]">
                  <span className="font-bold text-[#0F1111]">
                    {(settlementVendor.projectedNetPayout ?? settlementVendor.pendingNetPayout) === 0
                      ? 'Net Settlement Amount (Internal Offset):'
                      : 'Net Payable Bank Transfer:'}
                  </span>
                  <span className="tabular-nums font-bold text-lg text-emerald-700">
                    ₹{(settlementVendor.projectedNetPayout ?? settlementVendor.pendingNetPayout).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              {(settlementVendor.projectedNetPayout ?? settlementVendor.pendingNetPayout) === 0 && (
                <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl text-xs space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-amber-600 shrink-0" />
                    Zero-Net Internal Offset Settlement
                  </div>
                  <p className="text-[11px] text-amber-700">
                    Outstanding adjustments fully absorb this vendor&apos;s earnings. The payout will be settled internally without bank transfer. No UTR required.
                  </p>
                </div>
              )}

              <form onSubmit={handleProcessSettlement} className="space-y-4">
                {settlementVendor.vendorStatus === 'SUSPENDED' && (
                  <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-rose-950">
                    <p className="font-bold">
                      Payouts on hold: this seller is suspended
                      {settlementVendor.suspendedAt
                        ? ` (since ${new Date(settlementVendor.suspendedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })})`
                        : ''}
                      .
                    </p>
                    <p className="text-[11px]">
                      Customers can return items for 7 days after delivery. If a return comes in after you pay, the refund can&apos;t be taken back from this seller&apos;s next payout. Usually wait until the return window has passed, then pay the final settlement.
                    </p>
                    <label className="flex items-center gap-2 font-semibold">
                      <input type="checkbox" checked={releaseHold} onChange={(e) => setReleaseHold(e.target.checked)} />
                      Pay anyway
                    </label>
                    {releaseHold && (
                      <label className="block">
                        <span className="font-semibold">Reason</span> <span className="text-[#565959]">(saved in the admin log)</span>
                        <input
                          value={holdReleaseReason}
                          onChange={(e) => setHoldReleaseReason(e.target.value)}
                          maxLength={300}
                          placeholder="e.g. Final settlement, return window over"
                          className="mt-1 w-full rounded-lg border border-[#888C8C] bg-white px-3 py-2 text-xs"
                        />
                      </label>
                    )}
                  </div>
                )}
                {(settlementVendor.projectedNetPayout ?? settlementVendor.pendingNetPayout) > 0 ? (
                  <div>
                    <label className="block font-bold text-[#0F1111] mb-1">
                      Bank UTR / IMPS / NEFT Settlement Reference <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={payoutReference}
                      onChange={(e) => setPayoutReference(e.target.value)}
                      placeholder="e.g. HDFC2026110900019283"
                      className="w-full px-3 py-2 border border-[#888C8C] rounded-lg text-xs tabular-nums font-bold text-[#0F1111] focus:ring-2 focus:ring-[#6A35A8] focus:outline-none"
                    />
                    <p className="text-[10px] text-[#565959] mt-1">
                      Enter the real transaction reference or UTR provided by your bank after executing the electronic fund transfer.
                    </p>
                  </div>
                ) : (
                  <div className="text-[11px] text-[#565959] italic bg-[#F8F6FB] p-2.5 rounded-lg border border-[#E3DDEA]">
                    Settlement reference is not applicable for zero-net internal offset payouts.
                  </div>
                )}

                {(settlementVendor.projectedNetPayout ?? settlementVendor.pendingNetPayout) > 0 && (
                  <div>
                    <label className="block font-bold text-[#0F1111] mb-1">Payout Method</label>
                    <select
                      value={payoutMethod}
                      onChange={(e) => setPayoutMethod(e.target.value)}
                      className="w-full px-3 py-2 border border-[#888C8C] rounded-lg text-xs font-bold text-[#0F1111] focus:ring-2 focus:ring-[#6A35A8] focus:outline-none"
                    >
                      <option value="BANK_TRANSFER">Bank Transfer (NEFT/RTGS/IMPS)</option>
                      <option value="UPI">UPI transfer</option>
                      <option value="CHEQUE">Banker Cheque</option>
                    </select>
                  </div>
                )}

                {settlementError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-xs flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{settlementError}</span>
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setSettlementVendor(null)}
                    disabled={isProcessingSettlement}
                    className="px-4 py-2 border border-[#E3DDEA] rounded-lg text-xs font-bold text-[#0F1111] hover:bg-[#F8F6FB]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isProcessingSettlement}
                    className="px-4 py-2 bg-[#3B1F5C] hover:bg-[#2C1745] text-white rounded-full text-xs font-bold shadow-sm disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {isProcessingSettlement && <CometSpinner className="h-4 w-4 text-current" decorative />}
                    Confirm Settlement &amp; Lock Items
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Vendor Payout & Product Settlement History Modal */}
      {activeHistoryModalVendor && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl border border-[#E3DDEA] max-w-4xl w-full p-6 space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-[#E3DDEA] shrink-0">
              <div>
                <h3 className="text-base font-bold text-[#0F1111] flex items-center gap-2">
                  <History className="h-5 w-5 text-[#6A35A8]" />
                  Payout history: {activeHistoryModalVendor.storeName}
                </h3>
                <p className="text-xs text-[#565959] mt-0.5">
                  Itemized product breakdown of all historical settlements remitted with confirmed bank UTRs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveHistoryModalVendor(null)}
                className="text-[#8A8F8F] hover:text-[#565959] p-1 rounded-lg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Financial Overview Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#F8F6FB] p-3.5 rounded-xl border border-[#E3DDEA] shrink-0 text-xs">
              <div>
                <span className="text-[#565959] block">Total Settled to Bank</span>
                <span className="font-headline font-bold text-base text-[#6A35A8] tabular-nums">
                  ₹{activeHistoryModalVendor.totalPaidOut.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div>
                <span className="text-[#565959] block">Settled Products</span>
                <span className="font-headline font-bold text-base text-[#0F1111]">
                  {activeHistoryModalVendor.settledItems?.length || 0} items
                </span>
              </div>
              <div>
                <span className="text-[#565959] block">Completed Batches</span>
                <span className="font-headline font-bold text-base text-[#0F1111]">
                  {activeHistoryModalVendor.recentPayouts?.length || 0} batches
                </span>
              </div>
              <div>
                <span className="text-[#565959] block">Outstanding Debits</span>
                <span className={`font-headline font-bold text-base tabular-nums ${
                  (activeHistoryModalVendor.outstandingAdjustments ?? 0) > 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}>
                  -₹{(activeHistoryModalVendor.outstandingAdjustments ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            {/* Scrollable Products Table */}
            <div className="flex-1 overflow-y-auto border border-[#E3DDEA] rounded-xl">
              {!activeHistoryModalVendor.settledItems || activeHistoryModalVendor.settledItems.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#565959] italic">
                  No settled product history found for this vendor yet. Items appear here once a payout batch is confirmed.
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-[#F8F6FB] border-b border-[#E3DDEA] text-[#565959] font-bold text-[11px]">
                    <tr>
                      <th className="py-2.5 px-3">Order #</th>
                      <th className="py-2.5 px-3">Product</th>
                      <th className="py-2.5 px-3 text-right">Gross Sale</th>
                      <th className="py-2.5 px-3 text-right">Commission</th>
                      <th className="py-2.5 px-3 text-right">Net Payout</th>
                      <th className="py-2.5 px-3">Bank UTR / Reference</th>
                      <th className="py-2.5 px-3">Settlement Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3DDEA]">
                    {activeHistoryModalVendor.settledItems.map((item) => (
                      <tr key={item.id} className="hover:bg-[#F8F6FB] transition-colors">
                        <td className="py-3 px-3 tabular-nums font-bold text-[#0F1111]">
                          #{item.orderNumber}
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2.5">
                            {item.image && (
                              <img
                                src={item.image}
                                alt={item.productTitle}
                                className="w-9 h-9 object-cover rounded border border-[#E3DDEA] shrink-0"
                              />
                            )}
                            <div>
                              <p className="font-bold text-[#0F1111] line-clamp-1">{item.productTitle}</p>
                              <p className="text-[10px] text-[#565959]">
                                Size: {item.size} • Color: {item.color} • Qty: {item.quantity}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums font-semibold text-[#0F1111]">
                          ₹{item.totalPrice.toFixed(2)}
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums text-[#565959]">
                          <span className="block font-semibold">₹{item.commissionAmount.toFixed(2)}</span>
                          <span className="text-[10px] text-[#8A8F8F]">({item.commissionRate}%)</span>
                        </td>
                        <td className="py-3 px-3 text-right tabular-nums font-bold text-emerald-700">
                          ₹{item.netEarnings.toFixed(2)}
                        </td>
                        <td className="py-3 px-3">
                          <span className="inline-block px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 tabular-nums text-[10px] font-bold border border-emerald-200">
                            {item.payoutReference}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-[#565959] text-[11px]">
                          {item.payoutDate
                            ? new Date(item.payoutDate).toLocaleDateString('en-IN', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })
                            : 'Confirmed'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="flex justify-end pt-2 shrink-0">
              <button
                type="button"
                onClick={() => setActiveHistoryModalVendor(null)}
                className="px-4 py-2 bg-[#3B1F5C] hover:bg-[#2C1745] text-white rounded-full text-xs font-bold transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 4: Return Refund Debit Adjustments Modal */}
      {activeAdjustmentsModalVendor && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl border border-[#E3DDEA] max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E3DDEA]">
              <div>
                <h3 className="text-base font-bold text-[#0F1111] flex items-center gap-2">
                  <AlertCircle className="h-5 w-5 text-rose-600" />
                  Return Refund Debits &amp; Adjustments — {activeAdjustmentsModalVendor.storeName}
                </h3>
                <p className="text-xs text-[#565959] mt-0.5">
                  Tracks customer refunds debited from this vendor, to be recovered from upcoming delivered payouts.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveAdjustmentsModalVendor(null)}
                className="text-[#8A8F8F] hover:text-[#565959] p-1 rounded-lg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="bg-rose-50 border border-rose-200 p-4 rounded-xl flex items-center justify-between">
              <div>
                <span className="text-xs text-rose-800 font-bold block">Total Outstanding Debit Balance</span>
                <span className="text-[11px] text-rose-600">
                  This amount will be automatically offset when next orders are settled.
                </span>
              </div>
              <span className="text-xl font-bold tabular-nums text-rose-700">
                -₹{(activeAdjustmentsModalVendor.outstandingAdjustments ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div className="border border-[#E3DDEA] rounded-xl overflow-hidden">
              {!activeAdjustmentsModalVendor.adjustments || activeAdjustmentsModalVendor.adjustments.length === 0 ? (
                <div className="p-6 text-center text-xs text-[#565959] italic">
                  No return adjustments or debits recorded for this vendor.
                </div>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-[#F8F6FB] border-b border-[#E3DDEA] text-[#565959] font-bold text-[11px]">
                    <tr>
                      <th className="py-2.5 px-3">Type</th>
                      <th className="py-2.5 px-3">Description</th>
                      <th className="py-2.5 px-3 text-right">Debit Amount</th>
                      <th className="py-2.5 px-3 text-right">Remaining Balance</th>
                      <th className="py-2.5 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3DDEA]">
                    {activeAdjustmentsModalVendor.adjustments.map((adj) => (
                      <tr key={adj.id} className="hover:bg-[#F8F6FB]">
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 bg-rose-100 text-rose-800 font-bold text-[10px] rounded tabular-nums">
                            {adj.type}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-[#0F1111] font-medium text-[11px]">
                          {adj.description}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-bold text-rose-700">
                          -₹{adj.amount.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-bold text-[#0F1111]">
                          ₹{adj.outstandingBalance.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            adj.outstandingBalance > 0
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}>
                            {adj.outstandingBalance > 0 ? 'Deduction Pending' : 'Fully Recovered'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setActiveAdjustmentsModalVendor(null)}
                className="px-4 py-2 bg-[#3B1F5C] hover:bg-[#2C1745] text-white rounded-full text-xs font-bold transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 5: Marketplace All paid items Modal */}
      {allVendorsLedgerOpen && data && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 animate-fade-in">
          <div className="bg-white rounded-xl shadow-2xl border border-[#E3DDEA] max-w-5xl w-full p-6 space-y-4 max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-[#E3DDEA] shrink-0">
              <div>
                <h3 className="text-base font-bold text-[#0F1111] flex items-center gap-2">
                  <FileText className="h-5 w-5 text-[#6A35A8]" />
                  All paid-out items, all sellers
                </h3>
                <p className="text-xs text-[#565959] mt-0.5">
                  Universal cross-vendor audit ledger of all product payouts, sales values, platform commission, and bank UTRs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAllVendorsLedgerOpen(false)}
                className="text-[#8A8F8F] hover:text-[#565959] p-1 rounded-lg"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Search Filter Bar */}
            <div className="flex items-center justify-between gap-3 shrink-0">
              <div className="relative flex-1 max-w-sm">
                <Search className="h-4 w-4 text-[#8A8F8F] absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={ledgerSearch}
                  onChange={(e) => setLedgerSearch(e.target.value)}
                  placeholder="Filter by Order #, Vendor, or Product..."
                  className="w-full pl-9 pr-3 py-1.5 border border-[#888C8C] rounded-lg text-xs text-[#0F1111] focus:ring-2 focus:ring-[#6A35A8] focus:outline-none"
                />
              </div>
              <span className="text-xs font-bold text-[#565959]">
                Total Historical Settled: <strong className="text-[#6A35A8]">₹{data.summary.totalCompletedPayouts.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong>
              </span>
            </div>

            {/* Table */}
            <div className="flex-1 overflow-y-auto border border-[#E3DDEA] rounded-xl">
              {(() => {
                const allItems = data.vendors.flatMap((v) =>
                  (v.settledItems || []).map((item) => ({ ...item, vendorName: v.storeName }))
                );
                const filtered = allItems.filter((i) => {
                  if (!ledgerSearch.trim()) return true;
                  const q = ledgerSearch.toLowerCase();
                  return (
                    i.orderNumber.toLowerCase().includes(q) ||
                    i.productTitle.toLowerCase().includes(q) ||
                    i.vendorName.toLowerCase().includes(q) ||
                    i.payoutReference.toLowerCase().includes(q)
                  );
                });

                if (filtered.length === 0) {
                  return (
                    <div className="p-8 text-center text-xs text-[#565959] italic">
                      No settled product records match your search filter.
                    </div>
                  );
                }

                return (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-[#F8F6FB] border-b border-[#E3DDEA] text-[#565959] font-bold text-[11px]">
                      <tr>
                        <th className="py-2.5 px-3">Vendor</th>
                        <th className="py-2.5 px-3">Order #</th>
                        <th className="py-2.5 px-3">Product</th>
                        <th className="py-2.5 px-3 text-right">Gross Sale</th>
                        <th className="py-2.5 px-3 text-right">Commission</th>
                        <th className="py-2.5 px-3 text-right">Vendor Net</th>
                        <th className="py-2.5 px-3">Bank UTR / Ref</th>
                        <th className="py-2.5 px-3">Paid Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E3DDEA]">
                      {filtered.map((item) => (
                        <tr key={item.id} className="hover:bg-[#F8F6FB]">
                          <td className="py-3 px-3 font-bold text-[#0F1111]">
                            {item.vendorName}
                          </td>
                          <td className="py-3 px-3 tabular-nums font-bold text-[#0F1111]">
                            #{item.orderNumber}
                          </td>
                          <td className="py-3 px-3">
                            <div className="flex items-center gap-2">
                              {item.image && (
                                <img
                                  src={item.image}
                                  alt={item.productTitle}
                                  className="w-8 h-8 object-cover rounded border border-[#E3DDEA] shrink-0"
                                />
                              )}
                              <div>
                                <span className="font-semibold text-[#0F1111] line-clamp-1">{item.productTitle}</span>
                                <span className="text-[10px] text-[#565959] block">
                                  Size: {item.size} • Qty: {item.quantity}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums font-semibold text-[#0F1111]">
                            ₹{item.totalPrice.toFixed(2)}
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums text-[#565959]">
                            <span className="block font-semibold">₹{item.commissionAmount.toFixed(2)}</span>
                            <span className="text-[10px] text-[#8A8F8F]">({item.commissionRate}%)</span>
                          </td>
                          <td className="py-3 px-3 text-right tabular-nums font-bold text-emerald-700">
                            ₹{item.netEarnings.toFixed(2)}
                          </td>
                          <td className="py-3 px-3">
                            <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 tabular-nums text-[10px] font-bold border border-emerald-200">
                              {item.payoutReference}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-[#565959] text-[11px]">
                            {item.payoutDate
                              ? new Date(item.payoutDate).toLocaleDateString('en-IN', {
                                  day: 'numeric',
                                  month: 'short',
                                  year: 'numeric',
                                })
                              : 'Confirmed'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                );
              })()}
            </div>

            <div className="flex justify-end pt-2 shrink-0">
              <button
                type="button"
                onClick={() => setAllVendorsLedgerOpen(false)}
                className="px-4 py-2 bg-[#3B1F5C] hover:bg-[#2C1745] text-white rounded-full text-xs font-bold transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** The seller's full approved payout account, fetched only when the payout form is open. */
function PayToAccount({ vendorId }: { vendorId: string }) {
  const [state, setState] = useState<
    | { status: 'loading' }
    | { status: 'error'; message: string }
    | { status: 'ready'; current: { accountHolderName: string; accountNumber: string; ifsc: string; bankName: string } | null; pending: boolean }
  >({ status: 'loading' });

  useEffect(() => {
    let alive = true;
    fetch(`/api/admin/vendors/${vendorId}/bank-account`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => {
        if (!alive) return;
        if (!j?.success) throw new Error(j?.error?.message || 'Could not load the bank account.');
        setState({ status: 'ready', current: j.data.current, pending: !!j.data.pending });
      })
      .catch((e) => alive && setState({ status: 'error', message: e.message }));
    return () => {
      alive = false;
    };
  }, [vendorId]);

  return (
    <div className="space-y-1 pt-1 border-t border-[#E3DDEA]">
      <span className="text-[#565959]">Pay to:</span>
      {state.status === 'loading' && <p className="text-[#565959]">Loading bank account…</p>}
      {state.status === 'error' && <p className="font-bold text-rose-600">{state.message}</p>}
      {state.status === 'ready' && state.current && (
        <p className="font-bold text-[#0F1111] tabular-nums">
          {state.current.accountHolderName} · {state.current.accountNumber} · IFSC {state.current.ifsc} · {state.current.bankName}
        </p>
      )}
      {state.status === 'ready' && !state.current && (
        <p className="font-bold text-rose-600">
          No approved bank account.{' '}
          <Link href={`/admin/vendors/${vendorId}`} className="underline">
            {state.pending ? 'Review the account the seller sent' : 'Open seller page'}
          </Link>
        </p>
      )}
      {state.status === 'ready' && state.current && state.pending && (
        <p className="text-amber-700">
          The seller sent a new account that is not approved yet.{' '}
          <Link href={`/admin/vendors/${vendorId}`} className="underline">
            Review it
          </Link>
        </p>
      )}
    </div>
  );
}
