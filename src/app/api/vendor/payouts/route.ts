import { NextResponse } from 'next/server';
import { requireVendor, handleAuthError } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { apiSuccess, handleApiError } from '@/lib/api-response';
import { OrderItemStatus, OrderStatus, PaymentStatus, PayoutStatus } from '@prisma/client';
import { getReturnWindowDays, payoutHold } from '@/lib/payouts/return-hold';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const auth = await requireVendor();
    const vendorId = auth.vendorProfileId;
    const payoutBank = await prisma.vendorProfile.findUnique({
      where: { id: vendorId },
      select: { bankName: true, bankAccountLast4: true, ifscCode: true },
    });

    // 1. Fetch active global commission setting for context
    const commissionSetting = await prisma.platformSetting.findUnique({
      where: { key: 'marketplace_commission_rate' },
    });
    const platformCommissionRate = commissionSetting ? Number(commissionSetting.value) : 10.0;

    // 2. Fetch all OrderItems belonging to this vendor
    const items = await prisma.orderItem.findMany({
      where: { vendorId },
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            status: true,
            paymentStatus: true,
            paymentMethod: true,
            createdAt: true,
            updatedAt: true,
          },
        },
        vendorShipment: { select: { deliveredAt: true } },
        returnRequest: { select: { status: true } },
        product: {
          select: { id: true, title: true, brand: true },
        },
        variant: {
          select: { sku: true, size: true, color: true },
        },
        vendorPayout: {
          select: {
            id: true,
            referenceNumber: true,
            paidAt: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Return refunds on items that were already paid out are recovered from later payouts.
    const returnDebits = await prisma.vendorAdjustment.findMany({
      where: { vendorProfileId: vendorId, type: 'RETURN_REFUND_DEBIT', returnRequestId: { not: null } },
      select: {
        amount: true,
        returnRequest: { select: { orderItemId: true } },
        allocations: { where: { status: 'ACTIVE' }, select: { amount: true } },
      },
    });
    const debitByItem = new Map<string, { amount: number; recovered: number }>();
    for (const d of returnDebits) {
      const key = d.returnRequest?.orderItemId;
      if (!key) continue;
      const prev = debitByItem.get(key) || { amount: 0, recovered: 0 };
      debitByItem.set(key, {
        amount: prev.amount + Number(d.amount),
        recovered: prev.recovered + d.allocations.reduce((s, a) => s + Number(a.amount), 0),
      });
    }

    // 3. Categorize earnings and product-wise entries
    let pendingBalance = 0;
    let pendingCommission = 0;
    let awaitingDeliveryEarnings = 0;
    let totalLifetimeNetEarnings = 0;

    const returnWindowDays = await getReturnWindowDays();
    const now = new Date();
    const formattedItems = items.map((it) => {
      const gross = Number(it.totalPrice);
      const isLegacy = it.commissionRate === null;
      const rate = it.commissionRate !== null ? Number(it.commissionRate) : platformCommissionRate;
      const commAmt = it.commissionAmount !== null ? Number(it.commissionAmount) : Number(((gross * rate) / 100).toFixed(2));
      const net = it.netEarnings !== null ? Number(it.netEarnings) : Number((gross - commAmt).toFixed(2));

      // Per-package delivery: this item's package arrived, even if another seller's is still on the way.
      const isDelivered = it.status === OrderItemStatus.DELIVERED && it.order.status !== OrderStatus.CANCELLED && it.order.status !== OrderStatus.RETURNED;
      // Still paid for when another item of the order was refunded.
      const isPaid = it.order.paymentStatus === PaymentStatus.PAID || it.order.paymentStatus === PaymentStatus.PARTIALLY_REFUNDED;
      // Paid out only after the customer's return window closes (and no return is open on it).
      const hold = isDelivered ? payoutHold(it, returnWindowDays, now) : null;
      const isEligibleNow = isDelivered && isPaid && !hold?.held && it.payoutStatus === PayoutStatus.PENDING && !it.vendorPayoutId;

      // A cancelled or returned item earns the seller nothing. (If it was already paid out, the
      // money is recovered through a vendor adjustment instead, so a settled item stays as is.)
      const voidReason: 'CANCELLED' | 'RETURNED' | null =
        it.payoutStatus === PayoutStatus.COMPLETED
          ? null
          : it.status === OrderItemStatus.CANCELLED || it.order.status === OrderStatus.CANCELLED || it.payoutStatus === PayoutStatus.CANCELLED
          ? 'CANCELLED'
          : it.status === OrderItemStatus.RETURNED || it.order.status === OrderStatus.RETURNED
          ? 'RETURNED'
          : null;

      if (voidReason) {
        // Not counted in any total.
      } else if (it.payoutStatus === PayoutStatus.COMPLETED) {
        totalLifetimeNetEarnings += net;
      } else if (isEligibleNow) {
        pendingBalance += net;
        pendingCommission += commAmt;
        totalLifetimeNetEarnings += net;
      } else if (!isLegacy && it.payoutStatus === PayoutStatus.PENDING) {
        awaitingDeliveryEarnings += net;
      }

      return {
        id: it.id,
        orderId: it.orderId,
        orderNumber: it.order.orderNumber,
        orderDate: it.order.createdAt,
        deliveryStatus: it.status,
        orderStatus: it.order.status,
        paymentStatus: it.order.paymentStatus,
        paymentMethod: it.order.paymentMethod,
        productTitle: it.product.title,
        brand: it.product.brand,
        sku: it.variant?.sku || 'N/A',
        size: it.selectedSize || it.variant?.size || 'N/A',
        color: it.selectedColor || it.variant?.color || 'N/A',
        quantity: it.quantity,
        unitPrice: Number(it.unitPrice),
        totalPrice: gross,
        commissionRate: isLegacy ? null : rate,
        commissionAmount: isLegacy || voidReason ? null : commAmt,
        commissionTax: it.commissionTax !== null ? Number(it.commissionTax) : null,
        netEarnings: isLegacy ? null : voidReason ? 0 : net,
        payoutStatus: it.payoutStatus,
        isEligibleForPayout: isEligibleNow && !voidReason,
        // Delivered and paid, waiting for the return window to close (or an open return to finish).
        payoutHold:
          hold?.held && isPaid && !voidReason && it.payoutStatus === PayoutStatus.PENDING
            ? { reason: hold.reason, until: hold.until ? hold.until.toISOString() : null }
            : null,
        voidReason,
        // Set when the item was returned after its payout: this much is taken back from payouts.
        returnDebit: debitByItem.has(it.id)
          ? {
              amount: Number(debitByItem.get(it.id)!.amount.toFixed(2)),
              recovered: Number(debitByItem.get(it.id)!.recovered.toFixed(2)),
            }
          : null,
        isLegacy,
        payoutReference: it.vendorPayout?.referenceNumber || null,
        paidAt: it.vendorPayout?.paidAt || null,
      };
    });

    // 4. Fetch payout batches for this vendor
    const payouts = await prisma.vendorPayout.findMany({
      where: { vendorId },
      orderBy: { paidAt: 'desc' },
      include: {
        _count: {
          select: { orderItems: true },
        },
        adjustmentAllocations: {
          where: { status: 'ACTIVE' },
          select: {
            amount: true,
            allocationSequence: true,
            vendorAdjustmentId: true,
            notes: true,
          },
        },
      },
    });

    // 5. Phase 12 Part C: Fetch adjustments and active allocations for this vendor (Strict Isolation)
    const adjustments = await prisma.vendorAdjustment.findMany({
      where: { vendorProfileId: vendorId },
      include: {
        allocations: {
          select: {
            id: true,
            amount: true,
            status: true,
            allocationSequence: true,
            vendorPayoutId: true,
            createdAt: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    let totalOutstandingAdjustments = 0;
    const formattedAdjustments = adjustments.map((adj) => {
      const adjAmount = Number(adj.amount);
      const activeAllocations = adj.allocations.filter((a) => a.status === 'ACTIVE');
      const allocatedSum = activeAllocations.reduce((sum, a) => sum + Number(a.amount), 0);
      const outstandingBalance = Math.max(0, Math.round((adjAmount - allocatedSum) * 100) / 100);
      totalOutstandingAdjustments += outstandingBalance;

      return {
        id: adj.id,
        amount: adjAmount,
        type: adj.type,
        description: adj.description,
        totalAllocated: Number(allocatedSum.toFixed(2)),
        outstandingBalance,
        allocations: adj.allocations,
        createdAt: adj.createdAt,
      };
    });

    const pendingBaseNet = Number(pendingBalance.toFixed(2));
    totalOutstandingAdjustments = Number(totalOutstandingAdjustments.toFixed(2));
    const estimatedNextPayout = Math.max(0, Number((pendingBaseNet - totalOutstandingAdjustments).toFixed(2)));

    const totalPaidOut = payouts
      .filter((p) => p.status === PayoutStatus.COMPLETED)
      .reduce((acc, p) => acc + Number(p.netAmount), 0);

    return apiSuccess({
      storeName: auth.dbUser.vendorProfile?.storeName || 'My Store',
      payoutAccount: payoutBank?.bankAccountLast4
        ? { bankName: payoutBank.bankName || null, last4: payoutBank.bankAccountLast4, ifsc: payoutBank.ifscCode || null }
        : null,
      platformCommissionRate,
      taxPolicy: {
        status: 'PENDING_CONFIRMATION',
        label: 'Not configured / Pending CA confirmation',
      },
      metrics: {
        pendingBalance: pendingBaseNet,
        pendingCommission: Number(pendingCommission.toFixed(2)),
        outstandingAdjustments: totalOutstandingAdjustments,
        estimatedNextPayout,
        totalPaidOut: Number(totalPaidOut.toFixed(2)),
        awaitingDeliveryEarnings: Number(awaitingDeliveryEarnings.toFixed(2)),
        // Paid out plus ready, less what returns still have to take back.
        totalLifetimeNetEarnings: Number((totalPaidOut + pendingBaseNet - totalOutstandingAdjustments).toFixed(2)),
      },
      items: formattedItems,
      adjustments: formattedAdjustments,
      payouts: payouts.map((p) => ({
        id: p.id,
        amount: Number(p.netAmount),
        status: p.status,
        settlementType: p.settlementType,
        payoutMethod: p.settlementType === 'INTERNAL_OFFSET' ? 'INTERNAL_OFFSET' : 'BANK_TRANSFER',
        payoutReference: p.referenceNumber,
        periodStart: p.periodStart,
        periodEnd: p.periodEnd,
        paidAt: p.paidAt,
        itemCount: p._count.orderItems,
        deductionsApplied: p.adjustmentAllocations.reduce((sum, a) => sum + Number(a.amount), 0),
        allocations: p.adjustmentAllocations,
        createdAt: p.createdAt,
      })),
    });
  } catch (error) {
    const authErr = handleAuthError(error);
    if (authErr) return authErr;
    return handleApiError(error);
  }
}
