import { NextResponse } from 'next/server';
import { requireAdmin, handleAuthError } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { apiSuccess, handleApiError } from '@/lib/api-response';
import { OrderItemStatus, OrderStatus, PaymentStatus, PayoutStatus } from '@prisma/client';
import { getReturnWindowDays, payoutHold } from '@/lib/payouts/return-hold';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireAdmin();

    const { searchParams } = new URL(request.url);
    const vendorId = searchParams.get('vendorId');

    // 1. Fetch active global commission setting
    const commissionSetting = await prisma.platformSetting.findUnique({
      where: { key: 'marketplace_commission_rate' },
    });
    const platformCommissionRate = commissionSetting ? Number(commissionSetting.value) : 10.0;

    const returnWindowDays = await getReturnWindowDays();
    const now = new Date();

    // 2. Fetch vendors
    const vendorWhere = vendorId ? { id: vendorId } : {};
    const vendors = await prisma.vendorProfile.findMany({
      where: vendorWhere,
      select: {
        id: true,
        storeName: true,
        storeSlug: true,
        status: true,
        isVerified: true,
        commissionRate: true,
        bankName: true,
        bankAccountLast4: true,
        ifscCode: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
      orderBy: { storeName: 'asc' },
    });

    // 3. For each vendor, fetch eligible order items and completed payouts
    const vendorSummaries = await Promise.all(
      vendors.map(async (v) => {
        // Delivered, paid items; those still inside the return window (or with an open return) wait.
        const deliveredPaid = await prisma.orderItem.findMany({
          where: {
            vendorId: v.id,
            status: OrderItemStatus.DELIVERED,
            payoutStatus: PayoutStatus.PENDING,
            vendorPayoutId: null,
            order: {
              // The item's own package was delivered; other sellers' packages in the order may still be on the way.
              status: { notIn: [OrderStatus.CANCELLED, OrderStatus.RETURNED] },
              // PARTIALLY_REFUNDED: another item of the order was refunded (e.g. a package the courier
              // brought back); this delivered item is still paid for and owed to its seller.
              paymentStatus: { in: [PaymentStatus.PAID, PaymentStatus.PARTIALLY_REFUNDED] },
            },
          },
          include: {
            order: {
              select: {
                id: true,
                orderNumber: true,
                paymentMethod: true,
                paymentStatus: true,
                status: true,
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
          },
          orderBy: { createdAt: 'desc' },
        });

        const eligibleItems = deliveredPaid.filter((it) => !payoutHold(it, returnWindowDays, now).held);

        // Sum pending values
        let pendingGross = 0;
        let pendingCommission = 0;
        let pendingNetEarnings = 0;

        const formattedEligibleItems = eligibleItems.map((item) => {
          const gross = Number(item.totalPrice);
          const commRate = item.commissionRate !== null ? Number(item.commissionRate) : platformCommissionRate;
          const commAmt = item.commissionAmount !== null ? Number(item.commissionAmount) : Number(((gross * commRate) / 100).toFixed(2));
          const net = item.netEarnings !== null ? Number(item.netEarnings) : Number((gross - commAmt).toFixed(2));

          pendingGross += gross;
          pendingCommission += commAmt;
          pendingNetEarnings += net;

          return {
            id: item.id,
            orderId: item.orderId,
            orderNumber: item.order.orderNumber,
            orderDate: item.order.createdAt,
            paymentMethod: item.order.paymentMethod,
            productTitle: item.product.title,
            brand: item.product.brand,
            sku: item.variant?.sku || 'N/A',
            size: item.selectedSize || item.variant?.size || 'N/A',
            color: item.selectedColor || item.variant?.color || 'N/A',
            quantity: item.quantity,
            unitPrice: Number(item.unitPrice),
            totalPrice: gross,
            commissionRate: commRate,
            commissionAmount: commAmt,
            commissionTax: item.commissionTax !== null ? Number(item.commissionTax) : null,
            netEarnings: net,
            payoutStatus: item.payoutStatus,
            isLegacy: item.commissionRate === null,
          };
        });

        // Sales that will become payable later, and why they are not payable yet. Only real sales:
        // Cash on Delivery orders, or online orders whose payment came in.
        const eligibleIds = new Set(eligibleItems.map((i) => i.id));
        const upcomingRaw = await prisma.orderItem.findMany({
          where: {
            vendorId: v.id,
            payoutStatus: PayoutStatus.PENDING,
            vendorPayoutId: null,
            status: { in: [OrderItemStatus.PENDING, OrderItemStatus.PROCESSING, OrderItemStatus.SHIPPED, OrderItemStatus.DELIVERED] },
            order: {
              status: { notIn: [OrderStatus.CANCELLED, OrderStatus.RETURNED] },
              OR: [
                { paymentMethod: 'COD' },
                { paymentStatus: { in: [PaymentStatus.PAID, PaymentStatus.PARTIALLY_REFUNDED] } },
              ],
            },
          },
          select: {
            id: true,
            status: true,
            quantity: true,
            totalPrice: true,
            commissionRate: true,
            commissionAmount: true,
            netEarnings: true,
            deliveredAt: true,
            order: { select: { orderNumber: true, createdAt: true, updatedAt: true, paymentMethod: true, paymentStatus: true } },
            product: { select: { title: true } },
            vendorShipment: { select: { status: true, dispatchedAt: true, deliveredAt: true } },
            returnRequest: { select: { status: true } },
          },
          orderBy: { createdAt: 'desc' },
        });
        let upcomingNet = 0;
        const upcomingItems = upcomingRaw
          .filter((it) => !eligibleIds.has(it.id))
          .map((it) => {
            const gross = Number(it.totalPrice);
            const commRate = it.commissionRate !== null ? Number(it.commissionRate) : platformCommissionRate;
            const commAmt = it.commissionAmount !== null ? Number(it.commissionAmount) : Number(((gross * commRate) / 100).toFixed(2));
            const net = it.netEarnings !== null ? Number(it.netEarnings) : Number((gross - commAmt).toFixed(2));
            upcomingNet += net;
            const paid = it.order.paymentStatus === PaymentStatus.PAID || it.order.paymentStatus === PaymentStatus.PARTIALLY_REFUNDED;
            const hold = it.status === OrderItemStatus.DELIVERED ? payoutHold(it, returnWindowDays, now) : null;
            const stage =
              it.status === OrderItemStatus.DELIVERED
                ? !paid
                  ? 'COD_CASH_PENDING'
                  : hold?.reason === 'RETURN_OPEN'
                  ? 'RETURN_OPEN'
                  : 'RETURN_WINDOW'
                : it.status === OrderItemStatus.SHIPPED
                ? 'IN_TRANSIT'
                : 'NOT_SHIPPED';
            return {
              id: it.id,
              orderNumber: it.order.orderNumber,
              orderDate: it.order.createdAt,
              paymentMethod: it.order.paymentMethod,
              productTitle: it.product?.title || 'Item',
              quantity: it.quantity,
              totalPrice: gross,
              netEarnings: net,
              stage,
              shippedAt: it.vendorShipment?.dispatchedAt || null,
              payableFrom: hold?.until ? hold.until.toISOString() : null,
            };
          });

        // Query historical completed payouts
        const completedPayouts = await prisma.vendorPayout.findMany({
          where: {
            vendorId: v.id,
            status: PayoutStatus.COMPLETED,
          },
          orderBy: { paidAt: 'desc' },
        });

        // Query all historical settled items for this vendor with full product & financial details
        const settledItems = await prisma.orderItem.findMany({
          where: {
            vendorId: v.id,
            payoutStatus: PayoutStatus.COMPLETED,
          },
          include: {
            order: {
              select: { id: true, orderNumber: true, paymentMethod: true, createdAt: true },
            },
            product: {
              select: { id: true, title: true, brand: true, images: { take: 1, orderBy: { sortOrder: 'asc' } } },
            },
            variant: {
              select: { sku: true, size: true, color: true },
            },
            vendorPayout: {
              select: { id: true, referenceNumber: true, paidAt: true, netAmount: true, settlementType: true },
            },
          },
          orderBy: { createdAt: 'desc' },
        });

        const formattedSettledItems = settledItems.map((item) => {
          const gross = Number(item.totalPrice);
          const commRate = item.commissionRate !== null ? Number(item.commissionRate) : platformCommissionRate;
          const commAmt = item.commissionAmount !== null ? Number(item.commissionAmount) : Number(((gross * commRate) / 100).toFixed(2));
          const net = item.netEarnings !== null ? Number(item.netEarnings) : Number((gross - commAmt).toFixed(2));

          return {
            id: item.id,
            orderId: item.orderId,
            orderNumber: item.order.orderNumber,
            orderDate: item.order.createdAt,
            paymentMethod: item.order.paymentMethod,
            productTitle: item.product?.title || 'Artisan Product',
            brand: item.product?.brand || v.storeName,
            image: item.product?.images?.[0]?.url || null,
            sku: item.variant?.sku || 'N/A',
            size: item.selectedSize || item.variant?.size || 'Standard',
            color: item.selectedColor || item.variant?.color || 'Classic',
            quantity: item.quantity,
            unitPrice: Number(item.unitPrice),
            totalPrice: gross,
            commissionRate: commRate,
            commissionAmount: commAmt,
            netEarnings: net,
            payoutReference: item.vendorPayout?.referenceNumber || 'N/A (Settled)',
            payoutDate: item.vendorPayout?.paidAt || null,
            settlementType: item.vendorPayout?.settlementType || 'BANK_TRANSFER',
          };
        });

        // Phase 12 Part C: Query vendor adjustments & active allocations
        const vendorAdjustments = await prisma.vendorAdjustment.findMany({
          where: { vendorProfileId: v.id },
          include: {
            allocations: {
              where: { status: 'ACTIVE' },
              select: { amount: true, allocationSequence: true, status: true },
            },
          },
          orderBy: { createdAt: 'desc' },
        });

        let totalOutstandingAdjustments = 0;
        const formattedAdjustments = vendorAdjustments.map((adj) => {
          const adjAmount = Number(adj.amount);
          const allocatedSum = adj.allocations.reduce((sum, a) => sum + Number(a.amount), 0);
          const remainingBalance = Math.max(0, Math.round((adjAmount - allocatedSum) * 100) / 100);
          totalOutstandingAdjustments += remainingBalance;

          return {
            id: adj.id,
            amount: adjAmount,
            type: adj.type,
            description: adj.description,
            totalAllocated: Number(allocatedSum.toFixed(2)),
            outstandingBalance: remainingBalance,
            createdAt: adj.createdAt,
          };
        });

        const pendingNet = Number(pendingNetEarnings.toFixed(2));
        totalOutstandingAdjustments = Number(totalOutstandingAdjustments.toFixed(2));
        const projectedNetPayout = Math.max(0, Number((pendingNet - totalOutstandingAdjustments).toFixed(2)));

        const totalPaidOut = completedPayouts.reduce((acc, p) => acc + Number(p.netAmount), 0);

        return {
          vendorId: v.id,
          storeName: v.storeName,
          storeSlug: v.storeSlug,
          vendorStatus: v.status,
          suspendedAt:
            v.status === 'SUSPENDED'
              ? (
                  await prisma.adminAuditLog.findFirst({
                    where: { entity: 'VENDOR', entityId: v.id, action: { in: ['VENDOR_LICENSE_REVOKED', 'VENDOR_STATUS_SUSPENDED'] } },
                    orderBy: { createdAt: 'desc' },
                    select: { createdAt: true },
                  })
                )?.createdAt.toISOString() || null
              : null,
          contactEmail: v.user?.email || 'N/A',
          contactName: v.user?.name || 'Seller',
          bankName: v.bankName || null,
          bankAccountLast4: v.bankAccountLast4 || null,
          ifscCode: v.ifscCode || null,
          eligibleItemCount: eligibleItems.length,
          pendingGross: Number(pendingGross.toFixed(2)),
          pendingCommission: Number(pendingCommission.toFixed(2)),
          pendingNetPayout: pendingNet,
          outstandingAdjustments: totalOutstandingAdjustments,
          projectedNetPayout,
          totalPaidOut: Number(totalPaidOut.toFixed(2)),
          lastPayoutDate: completedPayouts[0]?.paidAt || null,
          eligibleItems: formattedEligibleItems,
          upcomingItems,
          upcomingNet: Number(upcomingNet.toFixed(2)),
          settledItems: formattedSettledItems,
          adjustments: formattedAdjustments,
          recentPayouts: completedPayouts.slice(0, 5).map((p) => ({
            id: p.id,
            amount: Number(p.netAmount),
            settlementType: p.settlementType,
            payoutMethod: p.settlementType === 'INTERNAL_OFFSET' ? 'INTERNAL_OFFSET' : 'BANK_TRANSFER',
            payoutReference: p.referenceNumber,
            paidAt: p.paidAt,
            createdAt: p.createdAt,
          })),
        };
      })
    );

    // Platform-wide aggregation
    const platformTotals = vendorSummaries.reduce(
      (acc, v) => {
        acc.totalPendingPayouts += v.pendingNetPayout;
        acc.totalPendingCommission += v.pendingCommission;
        acc.totalCompletedPayouts += v.totalPaidOut;
        acc.totalEligibleItems += v.eligibleItemCount;
        acc.totalUpcoming += v.upcomingNet;
        acc.totalUpcomingItems += v.upcomingItems.length;
        return acc;
      },
      {
        totalPendingPayouts: 0,
        totalPendingCommission: 0,
        totalCompletedPayouts: 0,
        totalEligibleItems: 0,
        totalUpcoming: 0,
        totalUpcomingItems: 0,
      }
    );

    return apiSuccess({
      platformCommissionRate,
      returnWindowDays,
      taxPolicy: {
        status: 'PENDING_CONFIRMATION',
        label: 'Not configured / Pending CA confirmation',
      },
      summary: {
        totalPendingPayouts: Number(platformTotals.totalPendingPayouts.toFixed(2)),
        totalPendingCommission: Number(platformTotals.totalPendingCommission.toFixed(2)),
        totalCompletedPayouts: Number(platformTotals.totalCompletedPayouts.toFixed(2)),
        totalEligibleItems: platformTotals.totalEligibleItems,
        totalUpcoming: Number(platformTotals.totalUpcoming.toFixed(2)),
        totalUpcomingItems: platformTotals.totalUpcomingItems,
        totalVendors: vendors.length,
      },
      vendors: vendorSummaries,
    });
  } catch (error) {
    const authErr = handleAuthError(error);
    if (authErr) return authErr;
    return handleApiError(error);
  }
}
