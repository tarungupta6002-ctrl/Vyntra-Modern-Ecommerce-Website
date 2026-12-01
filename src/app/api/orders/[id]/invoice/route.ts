import { requireAuth, handleAuthError } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { apiSuccess, apiError, handleApiError } from '@/lib/api-response';
import { OrderStatus, PaymentMethod } from '@prisma/client';
import { gstSplit, sameIndianState } from '@/lib/catalog/compliance';

export const dynamic = 'force-dynamic';

interface RouteContext {
  params: { id: string };
}

/** Fees the checkout adds on top of items (see checkout route): packaging per order, COD fee for COD. */
const PACKAGING_FEE = 49;
const COD_FEE = 49;

/**
 * GET /api/orders/[id]/invoice
 * Everything needed to print an order invoice, from stored data only: the buyer's address, each
 * seller's registered name, GSTIN and dispatch address, the items and the charges actually billed.
 * Readable by the order's owner and by admins.
 */
export async function GET(_request: Request, { params }: RouteContext) {
  try {
    const auth = await requireAuth();

    const order = await prisma.order.findFirst({
      where: { OR: [{ id: params.id }, { orderNumber: params.id }] },
      include: {
        shippingAddress: true,
        packageRefunds: {
          where: { status: { in: ['INITIATED', 'GATEWAY_PENDING', 'CONFIRMED'] } },
          select: { amount: true, status: true, shipment: { select: { vendor: { select: { storeName: true } } } } },
        },
        items: {
          include: {
            vendorShipment: { select: { status: true } },
            product: { select: { title: true, slug: true, hsnCode: true, gstRatePercent: true } },
            vendor: {
              select: {
                id: true,
                storeName: true,
                gstNumber: true,
                warehouses: {
                  where: { isDefault: true },
                  take: 1,
                  select: { facilityName: true, streetAddress: true, city: true, state: true, postalCode: true },
                },
              },
            },
          },
        },
      },
    });

    if (!order) return apiError('Order not found.', 404, null, 'ORDER_NOT_FOUND');

    const isAdmin = auth.role === 'ADMIN' || auth.role === 'SUPER_ADMIN';
    if (order.userId !== auth.userId && !isAdmin) {
      return apiError('You are not authorized to view this invoice.', 403);
    }
    if (order.status === OrderStatus.CANCELLED) {
      return apiError('No invoice is issued for a cancelled order.', 400, null, 'ORDER_CANCELLED');
    }

    const subtotal = Number(order.subtotal);
    const discount = Number(order.discount);
    const shippingFee = Number(order.shippingFee);
    const tax = Number(order.tax || 0);
    const total = Number(order.totalAmount);

    // The order stores items, discount, shipping and total; packaging (and COD) fees are the rest.
    const otherCharges = Math.max(0, Math.round((total - (subtotal - discount + shippingFee + tax)) * 100) / 100);
    const codFee = order.paymentMethod === PaymentMethod.COD ? Math.min(COD_FEE, otherCharges) : 0;
    const packagingFee = Math.round((otherCharges - codFee) * 100) / 100;
    const charges = [
      ...(packagingFee > 0 ? [{ label: packagingFee === PACKAGING_FEE ? 'Packaging fee' : 'Other charges', amount: packagingFee }] : []),
      ...(codFee > 0 ? [{ label: 'Cash on Delivery fee', amount: codFee }] : []),
      ...(shippingFee > 0 ? [{ label: 'Shipping', amount: shippingFee }] : []),
      ...(tax > 0 ? [{ label: 'Tax', amount: tax }] : []),
    ];

    const sellers = new Map<string, any>();
    for (const item of order.items) {
      const v = item.vendor;
      if (!v || sellers.has(v.id)) continue;
      const w = v.warehouses[0];
      sellers.set(v.id, {
        name: v.storeName,
        gstin: v.gstNumber || null,
        address: w ? [w.streetAddress, `${w.city}, ${w.state} ${w.postalCode}`].filter(Boolean).join(', ') : null,
      });
    }

    const a = order.shippingAddress;

    // GST inside each item's price, after its share of any order discount. HSN and rate come from the
    // order (as sold) or, for older orders, from the product today.
    const discountShare = (itemTotal: number) => (subtotal > 0 ? (discount * itemTotal) / subtotal : 0);
    const taxTotals = { cgst: 0, sgst: 0, igst: 0 };
    let itemsWithoutTax = 0;
    const items = order.items.map((item) => {
      const hsn = item.hsnCodeSnapshot || item.product?.hsnCode || null;
      const rateRaw = item.gstRateSnapshot ?? item.product?.gstRatePercent ?? null;
      const rate = rateRaw !== null ? Number(rateRaw) : null;
      const total = Number(item.totalPrice);
      const sellerState = item.vendor?.warehouses[0]?.state;
      let gst: null | { rate: number; taxable: number; tax: number; cgst: number; sgst: number; igst: number } = null;
      if (rate !== null) {
        const net = Math.round((total - discountShare(total)) * 100) / 100;
        const split = gstSplit(net, rate, sameIndianState(sellerState, a?.state));
        gst = { rate, ...split };
        taxTotals.cgst += split.cgst;
        taxTotals.sgst += split.sgst;
        taxTotals.igst += split.igst;
      } else {
        itemsWithoutTax += 1;
      }
      return {
        id: item.id,
        note:
          item.vendorShipment?.status === 'RETURNED_TO_ORIGIN'
            ? 'Not delivered: returned to the seller and refunded'
            : item.status === 'RETURNED'
            ? 'Returned'
            : null,
        title: item.product?.title || 'Item',
        seller: item.vendor?.storeName || null,
        size: item.selectedSize || null,
        color: item.selectedColor || null,
        quantity: item.quantity,
        unitPrice: Number(item.unitPrice),
        total,
        hsn,
        gst,
      };
    });
    const round = (n: number) => Math.round(n * 100) / 100;

    // Money sent back after the order was billed. The lines above stay as billed; refunds are listed
    // below the total, so the invoice still matches what was charged.
    const refunds: Array<{ label: string; amount: number; pending: boolean }> = order.packageRefunds.map((r) => ({
      label: `Refund: ${r.shipment?.vendor?.storeName || 'seller'} package not delivered`,
      amount: Number(r.amount),
      pending: r.status !== 'CONFIRMED',
    }));
    const refundedAmount = Number(order.refundedAmount || 0);
    const otherRefunds = round(refundedAmount - refunds.reduce((s, r) => s + r.amount, 0));
    if (otherRefunds > 0) refunds.push({ label: 'Refund: returned items', amount: otherRefunds, pending: false });

    return apiSuccess({
      orderNumber: order.orderNumber,
      orderDate: order.createdAt.toISOString(),
      status: order.status,
      paymentMethod: order.paymentMethod,
      paymentStatus: order.paymentStatus,
      buyer: a
        ? {
            name: a.fullName,
            phone: a.phone,
            address: [a.streetAddress, a.locality, a.landmark].filter(Boolean).join(', '),
            cityStatePin: `${a.city}, ${a.state} ${a.postalCode}`,
          }
        : null,
      sellers: Array.from(sellers.values()),
      items,
      gstIncluded: { cgst: round(taxTotals.cgst), sgst: round(taxTotals.sgst), igst: round(taxTotals.igst) },
      itemsWithoutTax,
      subtotal,
      discount,
      charges,
      total,
      refunds,
      refundedAmount,
      paidAfterRefunds: round(Math.max(0, total - refundedAmount)),
    });
  } catch (err: any) {
    if (err.name === 'AuthError') return handleAuthError(err);
    return handleApiError(err);
  }
}
