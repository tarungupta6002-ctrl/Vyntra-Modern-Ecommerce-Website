'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Truck,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Search,
  RefreshCw,
  ExternalLink,
  Package,
  ShieldAlert,
  Send,
  X,
  Check,
  Edit2,
  Eye,
} from 'lucide-react';
import { formatINR } from '@/lib/utils';
import { PageHeader, StatRow, consoleButton, humanize } from '@/components/console/console-ui';

import { CometSpinner } from '@/components/ui/loading-spinner';
import { useEscapeKey } from '@/hooks/use-escape-key';
import { notify } from '@/components/ui/notify';
import { ShipByBadge } from '@/components/vendor/ship-by-badge';
export const dynamic = 'force-dynamic';

interface ShipmentItem {
  id: string;
  orderId: string;
  orderNumber: string;
  vendorId: string;
  vendorStoreName: string;
  status: string;
  carrierName: string;
  trackingNumber: string | null;
  trackingUrl: string | null;
  shippingFee: number;
  customerName: string;
  customerCity: string;
  orderCreatedAt: string;
  dispatchedAt: string | null;
  deliveredAt: string | null;
  isDelayed: boolean;
  delayHours: number;
  shipBy?: string;
  waitingToShip?: boolean;
  dispatchTiming?: 'late' | 'due-today' | 'on-time' | null;
  shippedLateByHours?: number;
  returnReason?: string | null;
  refund?: { state: string; amount: number | null; reason: string | null } | null;
  itemsCount: number;
  items: Array<{ id: string; title: string; quantity: number; price: number }>;
}

export default function AdminShipmentsPage() {
  const [shipments, setShipments] = useState<ShipmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [delayedOnly, setDelayedOnly] = useState(false);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [noticesMap, setNoticesMap] = useState<Record<string, { id: string; status: string; acknowledgedAt: string | null }>>({});

  // Notice Modal State
  const [noticeShipment, setNoticeShipment] = useState<ShipmentItem | null>(null);
  useEscapeKey(Boolean(noticeShipment), () => setNoticeShipment(null));
  const [noticeReason, setNoticeReason] = useState('SLA_DISPATCH_BREACH');
  const [noticeSeverity, setNoticeSeverity] = useState<'WARNING' | 'CRITICAL'>('WARNING');
  const [noticeDeadline, setNoticeDeadline] = useState(24);
  const [noticeMessage, setNoticeMessage] = useState('');
  const [isSubmittingNotice, setIsSubmittingNotice] = useState(false);
  const [noticeSuccess, setNoticeSuccess] = useState<string | null>(null);

  // Status & Courier Manage Modal State
  const [editingShipment, setEditingShipment] = useState<ShipmentItem | null>(null);
  useEscapeKey(Boolean(editingShipment), () => setEditingShipment(null));
  const [targetStatus, setTargetStatus] = useState<string>('');
  const [returnReason, setReturnReason] = useState('refused');
  const [returnDamaged, setReturnDamaged] = useState(false);
  const [courierPartnerInput, setCourierPartnerInput] = useState('');
  const [trackingNumberInput, setTrackingNumberInput] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const openManageModal = (shipment: ShipmentItem) => {
    if (shipment.status === 'DELIVERED' || shipment.status === 'CANCELLED') {
      notify(`Consignment #${shipment.orderNumber} is already finalized (${shipment.status}) and cannot be altered.`);
      return;
    }
    setEditingShipment(shipment);
    // Map internal shipment status to Order status
    let mapped = shipment.status;
    if (mapped === 'IN_TRANSIT') mapped = 'SHIPPED';
    if (mapped === 'PENDING' || mapped === 'LABEL_CREATED') mapped = 'SHIPPED';
    else if (mapped === 'SHIPPED' || mapped === 'PICKED_UP') mapped = 'OUT_FOR_DELIVERY';
    else if (mapped === 'OUT_FOR_DELIVERY') mapped = 'DELIVERED';
    setTargetStatus(mapped);
    setCourierPartnerInput(
      shipment.carrierName && shipment.carrierName !== 'Awaiting Logistics Pickup'
        ? shipment.carrierName
        : 'Delhivery'
    );
    setTrackingNumberInput(shipment.trackingNumber || '');
    setReturnReason('refused');
    setReturnDamaged(false);
    setActionSuccess(null);
  };

  const handleUpdateShipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingShipment) return;

    setIsUpdating(true);
    setActionSuccess(null);
    try {
      // Shipping steps change only this seller's package; cancelling cancels the whole order.
      const cancelling = targetStatus === 'CANCELLED';
      const res = await fetch(
        cancelling ? `/api/admin/orders/${editingShipment.orderId}/status` : `/api/admin/shipments/${editingShipment.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            status: targetStatus,
            courierPartner: courierPartnerInput.trim() || null,
            trackingNumber: trackingNumberInput.trim() || null,
            ...(targetStatus === 'RETURNED_TO_SELLER' ? { returnReason, damaged: returnDamaged } : {}),
          }),
        }
      );

      const json = await res.json();
      if (json.success) {
        setActionSuccess(json.data?.message || `Order #${editingShipment.orderNumber} updated.`);
        setTimeout(() => {
          setEditingShipment(null);
          fetchShipments();
        }, 1200);
      } else {
        notify(json.error?.message || 'Failed to update shipment status');
      }
    } catch (e: any) {
      notify(e.message || 'Error updating shipment status');
    } finally {
      setIsUpdating(false);
    }
  };

  const [refundingId, setRefundingId] = useState<string | null>(null);
  const refundPackage = async (s: ShipmentItem) => {
    setRefundingId(s.id);
    try {
      const res = await fetch(`/api/admin/shipments/${s.id}/refund`, { method: 'POST' });
      const json = await res.json();
      notify(json.success ? json.data?.message || 'Refund started.' : json.error?.message || 'Refund failed.');
      await fetchShipments();
    } catch (e: any) {
      notify(e.message || 'Refund failed.');
    } finally {
      setRefundingId(null);
    }
  };

  useEffect(() => {
    fetchShipments();
  }, [delayedOnly, statusFilter]);

  async function fetchShipments() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL') params.append('status', statusFilter);
      if (delayedOnly) params.append('delayed', 'true');
      params.append('limit', '50');

      // Parallelize shipments and notices fetches to eliminate client-side network waterfall
      const [shipmentsRes, noticesRes] = await Promise.all([
        fetch(`/api/admin/shipments?${params.toString()}`),
        fetch('/api/admin/notices').catch(() => null),
      ]);

      const json = await shipmentsRes.json();
      if (shipmentsRes.ok && json.success && json.data) {
        setShipments(json.data.shipments || []);
      }

      // Process notices map
      if (noticesRes && noticesRes.ok) {
        try {
          const noticesJson = await noticesRes.json();
          if (noticesJson.success && noticesJson.data?.notices) {
            const map: Record<string, any> = {};
            for (const n of noticesJson.data.notices) {
              if (n.orderNumber) {
                map[n.orderNumber] = {
                  id: n.id,
                  status: n.status,
                  acknowledgedAt: n.acknowledgedAt,
                };
              }
            }
            setNoticesMap(map);
          }
        } catch {
          // ignore
        }
      }
    } catch {
      // Offline fallback
    } finally {
      setLoading(false);
    }
  }

  const handleOpenNoticeModal = (shipment: ShipmentItem) => {
    setNoticeShipment(shipment);
    setNoticeReason('SLA_DISPATCH_BREACH');
    setNoticeSeverity(shipment.isDelayed ? 'CRITICAL' : 'WARNING');
    setNoticeDeadline(24);
    setNoticeSuccess(null);

    const defaultMsg = shipment.isDelayed
      ? `This order has exceeded the 48-hour handling SLA by ${shipment.delayHours} hours. Please dispatch the package and update valid AWB tracking immediately within 24 hours to prevent seller account penalties.`
      : `Please ensure order #${shipment.orderNumber} is packed and handed over to the courier partner within the 48-hour fulfillment window.`;
    setNoticeMessage(defaultMsg);
  };

  const handleSendNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noticeShipment) return;

    setIsSubmittingNotice(true);
    setNoticeSuccess(null);

    try {
      const res = await fetch('/api/admin/notices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vendorId: noticeShipment.vendorId,
          storeName: noticeShipment.vendorStoreName,
          orderNumber: noticeShipment.orderNumber,
          shipmentId: noticeShipment.id,
          reason: noticeReason,
          severity: noticeSeverity,
          deadlineHours: noticeDeadline,
          message: noticeMessage,
          title:
            noticeReason === 'SLA_DISPATCH_BREACH'
              ? `SLA Dispatch Breach Warning - Order #${noticeShipment.orderNumber}`
              : `Notice about order #${noticeShipment.orderNumber}`,
        }),
      });

      const json = await res.json();
      if (res.ok && json.success) {
        setNoticeSuccess(`Notice sent to ${noticeShipment.vendorStoreName}.`);
        await fetchShipments();
        setTimeout(() => {
          setNoticeShipment(null);
          setNoticeSuccess(null);
        }, 1500);
      } else {
        notify(json.error?.message || 'Failed to issue notice');
      }
    } catch (err: any) {
      notify(err.message || 'Network error issuing notice');
    } finally {
      setIsSubmittingNotice(false);
    }
  };

  const filtered = shipments.filter((s) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      s.orderNumber.toLowerCase().includes(q) ||
      s.vendorStoreName.toLowerCase().includes(q) ||
      (s.trackingNumber && s.trackingNumber.toLowerCase().includes(q)) ||
      s.customerName.toLowerCase().includes(q)
    );
  });

  const delayedCount = shipments.filter((s) => s.isDelayed).length;

  return (
    <div className="space-y-6 pb-12 animate-in fade-in duration-200">
      <PageHeader
        title="Shipments"
        description="Each seller’s packages and tracking, and sellers who are late to ship."
        actions={
          <>
          <button type="button" onClick={fetchShipments} className={consoleButton.secondary}>
            <RefreshCw className={`h-4 w-4`} />
            Refresh
          </button>
          </>
        }
      />

      {/* Delayed SLA Alert Banner */}
      {delayedCount > 0 && (
        <div className="p-4 bg-rose-50 border border-rose-300 rounded-xl text-xs text-rose-900 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-sm">{delayedCount} Vendor Shipment(s) Exceeding Handling SLA</p>
              <p className="mt-0.5 text-rose-800">
                These consignments have remained in PENDING or CONFIRMED state for more than 48 hours without courier dispatch.
              </p>
            </div>
          </div>
          <button
            onClick={() => setDelayedOnly((prev) => !prev)}
            className={`px-3 py-1.5 rounded-lg font-bold text-xs shrink-0 transition-colors ${
              delayedOnly ? 'bg-rose-700 text-white' : 'bg-white border border-rose-300 text-rose-700 hover:bg-rose-100'
            }`}
          >
            {delayedOnly ? 'Show All Shipments' : 'Filter Delayed Only'}
          </button>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div className="bg-white border border-[#E3DDEA] rounded-xl p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div className="flex min-w-0 max-w-full items-center gap-1.5 overflow-x-auto [&>button]:shrink-0 [&>button]:whitespace-nowrap">
          {['ALL', 'PENDING', 'CONFIRMED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED'].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap ${
                statusFilter === st
                  ? 'bg-[#6A35A8] text-white'
                  : 'bg-[#F8F6FB] text-[#565959] hover:bg-[#E3E6E6] hover:text-[#0F1111]'
              }`}
            >
              {st === 'ALL' ? 'All' : humanize(st)}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-[#565959]" />
          <input
            type="text"
            placeholder="Search order #, vendor, AWB or customer..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#E3DDEA] rounded-lg bg-white focus:outline-none focus:border-[#6A35A8]"
          />
        </div>
      </div>

      {/* Shipments Table */}
      <div className="bg-white border border-[#E3DDEA] rounded-xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-24 text-center space-y-2">
            <CometSpinner className="h-12 w-12 mx-auto block text-[#6A35A8]" />
            <p className="text-xs text-[#565959]">Loading vendor shipments...</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-20 text-center space-y-2">
            <Truck className="w-10 h-10 text-[#D5D9D9] mx-auto" />
            <p className="text-sm font-bold text-[#0F1111]">No shipments found</p>
            <p className="text-xs text-[#565959]">No multi-vendor shipments match your current criteria.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-left text-xs border-collapse">
              <thead className="bg-[#F8F6FB] text-[#565959] border-b border-[#E3DDEA] font-bold">
                <tr>
                  <th className="py-3 px-4">Order</th>
                  <th className="py-3 px-4">Seller</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Courier &amp; tracking</th>
                  <th className="py-3 px-4">Shipped on time?</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="relative py-3 px-4 text-center"><span className="sr-only">Manage</span></th>
                  <th className="py-3 px-4 text-right">Notice</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E3DDEA]">
                {filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F8F6FB]/80 transition-colors">
                    {/* Order */}
                    <td className="py-3 px-4">
                      <Link
                        href={`/admin/orders/${s.orderId}`}
                        className="font-bold text-[#0F1111] hover:text-[#6A35A8] hover:underline inline-flex items-center gap-1 group"
                        title="View Full Order Details"
                      >
                        <span>{s.orderNumber}</span>
                        <Eye className="w-3 h-3 text-[#565959] group-hover:text-[#6A35A8]" />
                      </Link>
                      <p className="text-[10px] text-[#565959] mt-0.5">{s.itemsCount} item{s.itemsCount === 1 ? '' : 's'}</p>
                    </td>

                    {/* Vendor */}
                    <td className="py-3 px-4">
                      <p className="font-bold text-[#0F1111]">{s.vendorStoreName}</p>
                      <p className="text-[10px] text-[#565959]">Fee: {formatINR(s.shippingFee)}</p>
                    </td>

                    {/* Customer */}
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#0F1111]">{s.customerName}</p>
                      <p className="text-[10px] text-[#565959]">{s.customerCity}</p>
                    </td>

                    {/* Logistics */}
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#0F1111]">{s.carrierName}</p>
                      {s.trackingNumber ? (
                        <p className="tabular-nums text-[10px] text-[#6A35A8] font-bold">{s.trackingNumber}</p>
                      ) : (
                        <span className="text-[10px] text-[#8A8F8F]">No AWB yet</span>
                      )}
                    </td>

                    {/* SLA Performance */}
                    <td className="py-3 px-4">
                      {s.status === 'CANCELLED' ? (
                        <span className="text-[#8A8F8F]">—</span>
                      ) : s.waitingToShip ? (
                        // Not shipped yet: when it is due, or how late it is.
                        s.isDelayed ? (
                          <span className="inline-flex items-center gap-1 text-rose-700 font-bold bg-rose-50 px-2 py-0.5 rounded border border-rose-200 text-[10px]">
                            <AlertTriangle className="w-3 h-3 text-rose-600" />
                            <span>Not shipped · late by {s.delayHours}h</span>
                          </span>
                        ) : (
                          <ShipByBadge shipBy={s.shipBy} state={s.dispatchTiming} />
                        )
                      ) : (s.shippedLateByHours || 0) > 0 ? (
                        <span className="inline-flex items-center gap-1 text-amber-800 font-semibold text-[10px]">
                          <AlertTriangle className="w-3 h-3" />
                          <span>Shipped {s.shippedLateByHours}h late</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold text-[10px]">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          <span>Shipped on time</span>
                        </span>
                      )}
                    </td>

                    {/* Status */}
                    <td className="py-3 px-4">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                          s.status === 'DELIVERED'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : s.status === 'RETURNED_TO_ORIGIN'
                            ? 'bg-rose-50 text-rose-700 border border-rose-200'
                            : s.status === 'SHIPPED'
                            ? 'bg-blue-50 text-blue-700 border border-blue-200'
                            : s.status === 'CANCELLED'
                            ? 'bg-[#F1EDF6] text-[#333333] border border-[#E3DDEA]'
                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                        }`}
                      >
                        {s.status === 'RETURNED_TO_ORIGIN' ? 'Returned to seller' : humanize(s.status)}
                      </span>
                      {s.status === 'RETURNED_TO_ORIGIN' && s.returnReason && (
                        <p className="mt-1 text-[10px] text-[#565959]">
                          {({ refused: 'Customer refused', unreachable: 'Customer not reachable', wrong_address: 'Wrong address', other: 'Other' } as Record<string, string>)[s.returnReason] || 'Other'}
                        </p>
                      )}
                      {s.refund && (
                        <p
                          className={`mt-1 text-[10px] font-semibold ${
                            s.refund.state === 'FAILED' || s.refund.state === 'RECONCILIATION_REQUIRED' || s.refund.state === 'NONE'
                              ? 'text-[#B12704]'
                              : 'text-emerald-700'
                          }`}
                          title={s.refund.reason || undefined}
                        >
                          {s.refund.state === 'WITH_ORDER'
                            ? 'Refunded with the order'
                            : s.refund.state === 'NONE'
                            ? 'Prepaid: not refunded yet'
                            : s.refund.state === 'CONFIRMED'
                            ? `${formatINR(s.refund.amount || 0)} refunded`
                            : s.refund.state === 'FAILED'
                            ? `Refund of ${formatINR(s.refund.amount || 0)} failed`
                            : s.refund.state === 'RECONCILIATION_REQUIRED'
                            ? `Refund of ${formatINR(s.refund.amount || 0)}: check Razorpay`
                            : `Refund of ${formatINR(s.refund.amount || 0)} started`}
                        </p>
                      )}
                    </td>

                    {/* Manage Button */}
                    <td className="py-3 px-4 text-center">
                      {s.refund && ['NONE', 'FAILED', 'RECONCILIATION_REQUIRED'].includes(s.refund.state) ? (
                        <button
                          type="button"
                          disabled={refundingId === s.id}
                          onClick={() => refundPackage(s)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B1F5C] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#2C1745] disabled:opacity-60"
                        >
                          {refundingId === s.id ? 'Refunding…' : s.refund.state === 'NONE' ? 'Refund customer' : 'Retry refund'}
                        </button>
                      ) : s.status === 'DELIVERED' || s.status === 'CANCELLED' || s.status === 'RETURNED_TO_ORIGIN' ? null : (
                        <button
                          type="button"
                          onClick={() => openManageModal(s)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-lg border border-[#E3DDEA] bg-white hover:bg-[#F8F6FB] text-[#6A35A8] shadow-2xs transition-all hover:border-[#6A35A8]"
                        >
                          <Edit2 className="w-3.5 h-3.5 text-[#6A35A8]" />
                          <span>Manage</span>
                        </button>
                      )}
                    </td>

                    {/* Action */}
                    <td className="py-3 px-4 text-right">
                      {noticesMap[s.orderNumber] ? (
                        <div className="flex flex-col items-end gap-1">
                          {noticesMap[s.orderNumber].status === 'ACKNOWLEDGED' ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-300">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              <span>Notice seen</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-300">
                              <Clock className="w-3 h-3 text-amber-600" />
                              <span>Notice not seen</span>
                            </span>
                          )}
                          <button
                            onClick={() => handleOpenNoticeModal(s)}
                            className="text-[10px] text-[#6A35A8] hover:underline font-semibold"
                          >
                            Re-issue
                          </button>
                        </div>
                      ) : s.isDelayed ? (
                        <button
                          onClick={() => handleOpenNoticeModal(s)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold rounded-lg border bg-rose-50 border-rose-300 text-rose-700 hover:bg-rose-100 shadow-xs transition-all"
                          title="Fulfillment overdue: Issue official SLA breach notice"
                        >
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                          <span>Send late notice</span>
                        </button>
                      ) : (
                        <span className="text-[#8A8F8F]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Issue SLA / Compliance Notice Modal */}
      {noticeShipment && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 shadow-2xl border border-[#E3DDEA] animate-in fade-in zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between pb-4 border-b border-[#F0F2F2]">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-rose-50 border border-rose-200 rounded-xl text-rose-600">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-[#0F1111]">Send a notice to the seller</h3>
                  <p className="text-xs text-[#565959]">
                    To: <span className="font-semibold text-[#0F1111]">{noticeShipment.vendorStoreName}</span> (Order #{noticeShipment.orderNumber})
                  </p>
                </div>
              </div>
              <button
                onClick={() => setNoticeShipment(null)}
                className="text-[#8A8F8F] hover:text-[#565959] p-1 rounded-lg hover:bg-[#F1EDF6]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {noticeSuccess ? (
              <div className="py-8 text-center space-y-2">
                <div className="w-10 h-10 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
                  <Check className="w-5 h-5" />
                </div>
                <p className="text-sm font-bold text-emerald-800">{noticeSuccess}</p>
                <p className="text-xs text-[#565959]">Notice has been delivered to seller dashboard banner.</p>
              </div>
            ) : (
              <form onSubmit={handleSendNotice} className="space-y-4 pt-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-[#565959] mb-1">
                      Notice Category
                    </label>
                    <select
                      value={noticeReason}
                      onChange={(e) => setNoticeReason(e.target.value)}
                      className="w-full text-xs border border-[#E3DDEA] rounded-lg p-2 bg-white focus:outline-none focus:border-[#6A35A8]"
                    >
                      <option value="SLA_DISPATCH_BREACH">SLA Dispatch Breach (&gt;48h Delay)</option>
                      <option value="INVENTORY_STOCKOUT">Inventory Stockout / Unfulfilled</option>
                      <option value="PACKAGING_QUALITY">Packaging & Label Quality</option>
                      <option value="POLICY_VIOLATION">Marketplace Policy Breach</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#565959] mb-1">
                      Severity Level
                    </label>
                    <select
                      value={noticeSeverity}
                      onChange={(e) => setNoticeSeverity(e.target.value as any)}
                      className="w-full text-xs border border-[#E3DDEA] rounded-lg p-2 bg-white focus:outline-none focus:border-[#6A35A8]"
                    >
                      <option value="WARNING">Level 1: Warning Notice</option>
                      <option value="CRITICAL">Level 2: Critical (Suspension Risk)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#565959] mb-1">
                    Action Deadline Window
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[12, 24, 48].map((hours) => (
                      <button
                        type="button"
                        key={hours}
                        onClick={() => setNoticeDeadline(hours)}
                        className={`py-1.5 text-xs font-bold rounded-lg border text-center transition-colors ${
                          noticeDeadline === hours
                            ? 'bg-[#6A35A8] text-white border-[#6A35A8]'
                            : 'bg-white border-[#E3DDEA] text-[#565959] hover:bg-[#F8F6FB]'
                        }`}
                      >
                        {hours} Hours
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#565959] mb-1">
                    Message
                  </label>
                  <textarea
                    rows={4}
                    value={noticeMessage}
                    onChange={(e) => setNoticeMessage(e.target.value)}
                    placeholder="Enter explicit instructions and requirements for the vendor..."
                    className="w-full text-xs border border-[#E3DDEA] rounded-lg p-2.5 bg-white focus:outline-none focus:border-[#6A35A8] resize-none"
                    required
                  />
                  <p className="text-[10px] text-[#565959] mt-1">
                    This warning will immediately appear as a high-priority banner in {noticeShipment.vendorStoreName}&apos;s Seller Portal.
                  </p>
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#F0F2F2]">
                  <button
                    type="button"
                    onClick={() => setNoticeShipment(null)}
                    className="px-3.5 py-2 text-xs font-semibold text-[#565959] hover:text-[#0F1111]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingNotice}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#B12704] hover:bg-[#8F1F03] text-white text-xs font-bold rounded-full shadow-sm transition-all disabled:opacity-50"
                  >
                    {isSubmittingNotice ? (
                      <>
                        <CometSpinner className="h-4 w-4 text-current" decorative />
                        <span>Dispatching...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        <span>Send notice</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Status & Shipment Management Modal */}
      {editingShipment && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-2xl border border-[#E3DDEA] space-y-4 animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#E3DDEA]">
              <div>
                <span className="text-[10px] font-bold text-[#6A35A8]">
                  Logistics &amp; Consignment Control
                </span>
                <h3 className="font-bold text-base text-[#0F1111]">
                  Manage Consignment #{editingShipment.orderNumber}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingShipment(null)}
                className="p-1 rounded-lg hover:bg-[#F1EDF6] text-[#565959]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {actionSuccess && (
              <div className="p-3 rounded-lg bg-emerald-50 text-emerald-800 text-xs font-semibold flex items-center gap-2">
                <Check className="h-4 w-4" />
                <span>{actionSuccess}</span>
              </div>
            )}

            <div className="bg-[#F8F6FB] p-3 rounded-xl border border-[#E3DDEA] text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-[#565959]">Vendor:</span>
                <span className="font-bold text-[#0F1111]">{editingShipment.vendorStoreName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#565959]">Customer:</span>
                <span className="font-semibold text-[#0F1111]">
                  {editingShipment.customerName} ({editingShipment.customerCity})
                </span>
              </div>
            </div>

            <form onSubmit={handleUpdateShipment} className="space-y-4 text-xs">
              <div>
                <label className="font-bold text-[#0F1111] block mb-1.5">
                  Consignment / Order Status
                </label>
                <select
                  value={targetStatus}
                  onChange={(e) => setTargetStatus(e.target.value)}
                  className="w-full py-2.5 px-3 rounded-lg border border-[#E3DDEA] text-[#0F1111] font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-[#6A35A8]/30"
                >
                  {(() => {
                    const shipped = !editingShipment.waitingToShip;
                    const atOrAfterOut = editingShipment.status === 'OUT_FOR_DELIVERY';
                    return (
                      <>
                        {!shipped && <option value="SHIPPED">Shipped (needs courier and tracking number)</option>}
                        {!atOrAfterOut && (
                          <option value="OUT_FOR_DELIVERY" disabled={!shipped}>
                            Out for delivery{!shipped ? ' (ship it first)' : ''}
                          </option>
                        )}
                        <option value="DELIVERED" disabled={!shipped}>
                          Delivered{!shipped ? ' (ship it first)' : ''}
                        </option>
                        <option value="RETURNED_TO_SELLER" disabled={!shipped}>
                          Returned to seller by courier (RTO){!shipped ? ' (ship it first)' : ''}
                        </option>
                        <option value="CANCELLED">Cancel the whole order</option>
                      </>
                    );
                  })()}
                </select>
                <p className="text-[11px] text-[#565959] mt-1">
                  {editingShipment.waitingToShip
                    ? 'Not shipped yet. It can be marked delivered only after it is shipped with a courier and tracking number.'
                    : 'Changes apply to this seller’s package only; the customer gets an email about it.'}{' '}
                  Cancelling cancels every seller’s items in the order.
                </p>
                {targetStatus === 'RETURNED_TO_SELLER' && (
                  <div className="mt-3 space-y-2 rounded-lg border border-rose-200 bg-rose-50 p-3">
                    <label className="block font-bold text-[#0F1111]">
                      Why did it come back?
                      <select
                        value={returnReason}
                        onChange={(e) => setReturnReason(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-[#E3DDEA] bg-white px-3 py-2 font-normal"
                      >
                        <option value="refused">Customer refused the package</option>
                        <option value="unreachable">Customer not reachable</option>
                        <option value="wrong_address">Wrong or incomplete address</option>
                        <option value="other">Other</option>
                      </select>
                    </label>
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={returnDamaged} onChange={(e) => setReturnDamaged(e.target.checked)} />
                      Item came back damaged: don&apos;t add it back to stock
                    </label>
                    <p className="text-[11px] text-[#565959]">
                      These items are cancelled (no seller earnings) and the customer is emailed. Cash on Delivery: nothing to refund.
                      Prepaid: these items are refunded automatically (after their share of any coupon). The packaging fee is refunded
                      only if the whole order comes back.
                    </p>
                  </div>
                )}
              </div>

              <div>
                <label className="font-bold text-[#0F1111] block mb-1.5">
                  Courier Logistics Partner
                </label>
                <input
                  type="text"
                  value={courierPartnerInput}
                  onChange={(e) => setCourierPartnerInput(e.target.value)}
                  placeholder="e.g. Delhivery, Blue Dart, Ekart, DTDC, Shadowfax"
                  className="w-full py-2.5 px-3 rounded-lg border border-[#E3DDEA] text-[#0F1111] focus:outline-none focus:ring-2 focus:ring-[#6A35A8]/30"
                />
              </div>

              <div>
                <label className="font-bold text-[#0F1111] block mb-1.5">
                  Tracking / AWB Number
                </label>
                <input
                  type="text"
                  value={trackingNumberInput}
                  onChange={(e) => setTrackingNumberInput(e.target.value)}
                  placeholder="e.g. DEL-7729183921"
                  className="w-full py-2.5 px-3 rounded-lg border border-[#E3DDEA] text-[#0F1111] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#6A35A8]/30"
                />
              </div>

              <div className="pt-3 border-t border-[#E3DDEA] flex items-center justify-between">
                <Link
                  href={`/admin/orders/${editingShipment.orderId}`}
                  className="text-xs text-[#6A35A8] hover:underline font-bold inline-flex items-center gap-1"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Full Order Details</span>
                </Link>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingShipment(null)}
                    className="px-4 py-2 rounded-lg bg-[#F8F6FB] border border-[#E3DDEA] font-bold text-[#0F1111] hover:bg-[#F1EDF6]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isUpdating}
                    className="px-5 py-2 rounded-full bg-[#3B1F5C] hover:bg-[#2C1745] text-white font-bold border border-[#3B1F5C] shadow-sm disabled:opacity-50"
                  >
                    {isUpdating ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
