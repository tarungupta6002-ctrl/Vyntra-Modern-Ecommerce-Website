import { NextResponse } from 'next/server';
import { requireAdmin, handleAuthError } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { apiSuccess, handleApiError } from '@/lib/api-response';
import { OrderStatus, PaymentStatus, PaymentMethod, OrderItemStatus, RefundStatus } from '@prisma/client';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireAdmin();

    const { searchParams } = new URL(request.url);
    const range = searchParams.get('range') || 'all'; // 'today' | '7d' | '30d' | 'all'

    // Determine date filter
    let dateFilter: Date | undefined;
    const now = new Date();
    if (range === 'today') {
      dateFilter = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    } else if (range === '7d') {
      dateFilter = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    } else if (range === '30d') {
      dateFilter = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    }

    const orderWhere: any = {
      status: { not: OrderStatus.CANCELLED },
    };

    if (dateFilter) {
      orderWhere.createdAt = { gte: dateFilter };
    }

    // Fetch active global commission setting
    const commissionSetting = await prisma.platformSetting.findUnique({
      where: { key: 'marketplace_commission_rate' },
    });
    const defaultCommissionRate = commissionSetting ? Number(commissionSetting.value) : 10.0;

    // Fetch orders with items, vendor, and refund transactions
    const orders = await prisma.order.findMany({
      where: orderWhere,
      include: {
        refundTransactions: true,
        items: {
          include: {
            vendor: {
              select: {
                id: true,
                storeName: true,
                storeSlug: true,
              },
            },
            product: {
              select: {
                title: true,
                brand: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    // Part refunds for packages the courier brought back (RTO) on prepaid orders.
    const packageRefunds = await prisma.packageRefund.aggregate({
      where: {
        status: { in: [RefundStatus.CONFIRMED, RefundStatus.GATEWAY_PENDING] },
        order: orderWhere,
      },
      _sum: { amount: true },
      _count: true,
    });

    let grossGMV = 0;
    let totalOrderRefunds = 0;
    let totalPackagingFees = 0;
    let totalCodFees = 0;
    let totalCommissionsEarned = 0;
    let totalVendorPayoutObligation = 0;
    let totalOnlineOrdersAmount = 0;
    let totalCodOrdersAmount = 0;

    const vendorMap = new Map<
      string,
      {
        vendorId: string;
        storeName: string;
        storeSlug: string;
        grossSales: number;
        commissionContributed: number;
        vendorNet: number;
        itemsSold: number;
        ordersCount: Set<string>;
      }
    >();

    // One money split per order, used for both the order rows and the totals, so they always agree:
    //   kept by the order = total − refunded − COD items never delivered (no cash collected)
    //   seller's share    = earnings on items not cancelled − what sellers gave back on return refunds
    //   Vyntra's share    = kept − seller's share  (commission + fees, less coupon discounts Vyntra pays for)
    const round2 = (n: number) => Math.round(n * 100) / 100;
    const COUNTED = new Set<string>([RefundStatus.CONFIRMED, RefundStatus.GATEWAY_PENDING]);
    let totalVyntraShare = 0;
    let totalSellerShare = 0;
    let totalCodNotCollected = 0;

    const orderRows = orders.map((o) => {
      const orderTotal = Number(o.totalAmount);
      const orderRefund = Number(o.refundedAmount || 0);
      const isCod = o.paymentMethod === PaymentMethod.COD;
      const fullyRefunded = orderRefund >= orderTotal && orderTotal > 0;

      const returnRefunds = o.refundTransactions.filter((r) => COUNTED.has(r.status));
      const platformBack = returnRefunds.reduce((s, r) => s + Number(r.platformShare || 0), 0);
      const sellerBack = returnRefunds.reduce((s, r) => s + Number(r.vendorShare || 0), 0);

      let commission = 0;
      let sellerEarnings = 0;
      let notCollected = 0;
      o.items.forEach((item) => {
        if (item.status === OrderItemStatus.CANCELLED) {
          if (isCod) notCollected += Number(item.totalPrice);
          return;
        }
        const itemGross = Number(item.totalPrice);
        const commRate = item.commissionRate !== null ? Number(item.commissionRate) : defaultCommissionRate;
        const commAmt = item.commissionAmount !== null ? Number(item.commissionAmount) : Number(((itemGross * commRate) / 100).toFixed(2));
        const vNet = item.netEarnings !== null ? Number(item.netEarnings) : Number((itemGross - commAmt).toFixed(2));
        commission += commAmt;
        sellerEarnings += vNet;

        const vId = item.vendorId;
        if (!vendorMap.has(vId)) {
          vendorMap.set(vId, {
            vendorId: vId,
            storeName: item.vendor?.storeName || 'Independent Vendor',
            storeSlug: item.vendor?.storeSlug || vId,
            grossSales: 0,
            commissionContributed: 0,
            vendorNet: 0,
            itemsSold: 0,
            ordersCount: new Set<string>(),
          });
        }
        const vData = vendorMap.get(vId)!;
        vData.grossSales += itemGross;
        vData.commissionContributed += commAmt;
        vData.vendorNet += vNet;
        vData.itemsSold += item.quantity;
        vData.ordersCount.add(o.id);
      });
      // A COD order that never collected anything (whole order cancelled) is excluded above; here only parts.
      if (fullyRefunded) notCollected = 0;

      const packagingFee = !fullyRefunded && o.items.length > 0 ? 49 : 0;
      const codFee = !fullyRefunded && isCod ? 49 : 0;
      const kept = Math.max(0, round2(orderTotal - orderRefund - notCollected));
      const sellerShare = Math.max(0, round2(sellerEarnings - sellerBack));
      const vyntraShare = round2(kept - sellerShare);

      grossGMV += orderTotal;
      totalOrderRefunds += orderRefund;
      totalCodNotCollected += notCollected;
      totalPackagingFees += packagingFee;
      totalCodFees += codFee;
      totalCommissionsEarned += commission - platformBack;
      totalVendorPayoutObligation += sellerShare;
      totalVyntraShare += vyntraShare;
      totalSellerShare += sellerShare;
      if (isCod) totalCodOrdersAmount += orderTotal;
      else totalOnlineOrdersAmount += orderTotal;

      return {
        orderId: o.id,
        orderNumber: o.orderNumber,
        createdAt: o.createdAt,
        totalAmount: orderTotal,
        refundedAmount: orderRefund,
        notCollected: round2(notCollected),
        kept,
        subtotal: Number(o.subtotal),
        discount: Number(o.discount),
        packagingFee,
        codFee,
        paymentMethod: o.paymentMethod,
        paymentStatus: o.paymentStatus,
        status: o.status,
        itemCount: o.items.length,
        orderCommission: round2(commission - platformBack),
        vendorNet: sellerShare,
        vyntraTake: vyntraShare,
      };
    });
    const recentOrderLedger = orderRows.slice(0, 30);

    // Sales after refunds and COD items that were never delivered
    const effectiveTotalRefunds = totalOrderRefunds;
    const netGMV = Math.max(0, round2(grossGMV - effectiveTotalRefunds - totalCodNotCollected));

    const netCommissionsEarned = Math.max(0, round2(totalCommissionsEarned));
    // Coupon discounts Vyntra pays for (and fees it refunded): what commission + fees would give, less what it actually kept.
    const couponAndOtherCosts = Math.max(0, round2(netCommissionsEarned + totalPackagingFees + totalCodFees - totalVyntraShare));

    // Gateway cost: Razorpay charges ~2% on online prepaid transactions
    const estimatedGatewayFees = Number((totalOnlineOrdersAmount * 0.02).toFixed(2));

    // Vyntra's revenue: exactly what it kept from the orders (sum of the order rows).
    const vyntraGrossRevenue = round2(totalVyntraShare);

    // Vyntra Net Profit = Revenue - Estimated Gateway Fees
    const vyntraNetProfit = Number(Math.max(0, vyntraGrossRevenue - estimatedGatewayFees).toFixed(2));

    const vendorContributions = Array.from(vendorMap.values())
      .map((v) => ({
        vendorId: v.vendorId,
        storeName: v.storeName,
        storeSlug: v.storeSlug,
        grossSales: Number(v.grossSales.toFixed(2)),
        commissionContributed: Number(v.commissionContributed.toFixed(2)),
        vendorNet: Number(v.vendorNet.toFixed(2)),
        itemsSold: v.itemsSold,
        ordersCount: v.ordersCount.size,
      }))
      .sort((a, b) => b.commissionContributed - a.commissionContributed);

    return apiSuccess({
      metrics: {
        grossGMV: Number(grossGMV.toFixed(2)),
        totalGMV: netGMV, // Net GMV after strictly excluding refunds
        totalRefunds: Number(effectiveTotalRefunds.toFixed(2)),
        totalPackageRefunds: Number(Number(packageRefunds._sum.amount || 0).toFixed(2)),
        packageRefundsCount: packageRefunds._count,
        totalCodNotCollected: Number(totalCodNotCollected.toFixed(2)),
        vyntraGrossRevenue,
        vyntraNetProfit,
        estimatedGatewayFees,
        totalCommissionsEarned: netCommissionsEarned,
        totalPackagingFees,
        totalCodFees,
        // What sellers keep: their earnings less their share of return refunds (sum of the order rows).
        totalVendorPayoutObligation: round2(totalSellerShare),
        couponAndOtherCosts,
        totalOnlineOrdersAmount: Number(totalOnlineOrdersAmount.toFixed(2)),
        totalCodOrdersAmount: Number(totalCodOrdersAmount.toFixed(2)),
        totalOrdersCount: orders.length,
        averageOrderValue: orders.length > 0 ? Number((netGMV / orders.length).toFixed(2)) : 0,
        platformCommissionRate: defaultCommissionRate,
      },
      vendorContributions,
      recentOrderLedger,
      activeRange: range,
    });
  } catch (error: any) {
    if (error.name === 'AuthError') {
      return handleAuthError(error);
    }
    return handleApiError(error);
  }
}
