import { applyReturnRefundWebhook } from '@/lib/payments/return-refund';
import { applyPackageRefundWebhook } from '@/lib/payments/package-refund';
import { NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { getRazorpayClient, verifyRazorpayWebhookSignature } from '@/lib/razorpay';
import { prisma } from '@/lib/prisma';
import { PaymentStatus, OrderStatus } from '@prisma/client';
import { applyRefundWebhook } from '@/lib/payments/cancellation-refund';

export const dynamic = 'force-dynamic';

// ==============================================================================
// VYNTRA RAZORPAY WEBHOOK HANDLER (Database-Backed Idempotency & Replay Protection)
// Endpoints: POST /api/payment/razorpay/webhook
// - Validates raw body HMAC-SHA256 signature against RAZORPAY_WEBHOOK_SECRET
// - Database-backed event idempotency via PaymentWebhookEvent table
// - Handles frontend-callback vs webhook race conditions
// - Safely reconciles unmatched events without fabricating arbitrary orders
// ==============================================================================

export async function POST(request: Request) {
  let eventId: string | undefined;
  try {
    // 1. Extract raw body text and signature header
    const rawBody = await request.text();
    const signature = request.headers.get('x-razorpay-signature');

    if (!signature) {
      console.warn('[Razorpay Webhook Warning]: Request missing x-razorpay-signature header');
      return NextResponse.json(
        { success: false, error: 'Missing x-razorpay-signature header' },
        { status: 400 }
      );
    }

    // 2. Cryptographic signature verification against RAZORPAY_WEBHOOK_SECRET
    const isValidSignature = verifyRazorpayWebhookSignature({
      rawBody,
      signature,
    });

    if (!isValidSignature) {
      console.warn('[Razorpay Webhook Warning]: Invalid webhook signature. Request rejected.');
      return NextResponse.json(
        { success: false, error: 'Invalid webhook signature' },
        { status: 400 }
      );
    }

    // 3. Parse validated JSON payload
    let eventPayload: any = null;
    try {
      eventPayload = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { success: false, error: 'Invalid JSON payload' },
        { status: 400 }
      );
    }

    eventId =
      eventPayload.id ||
      request.headers.get('x-razorpay-event-id') ||
      `sha256_${createHash('sha256').update(rawBody).digest('hex')}`;
    const eventType = eventPayload.event;

    // 4. Database-level Event ID Uniqueness & Duplicate Webhook Protection
    const existingDbEvent = await prisma.paymentWebhookEvent.findUnique({
      where: { eventId },
    });

    if (existingDbEvent) {
      console.log(`[Razorpay Webhook]: Duplicate event ID ${eventId} safely ignored (DB idempotency verified).`);
      return NextResponse.json(
        { success: true, message: 'Duplicate webhook event safely suppressed (Database Idempotent)' },
        { status: 200 }
      );
    }

    // 5. Handle supported events
    if (eventType === 'payment.captured' || eventType === 'order.paid') {
      const paymentEntity = eventPayload.payload?.payment?.entity;
      const paymentId = paymentEntity?.id;
      const razorpayOrderId = paymentEntity?.order_id;
      if (typeof paymentId !== 'string' || typeof razorpayOrderId !== 'string' ||
          paymentEntity.status !== 'captured' || paymentEntity.currency !== 'INR' ||
          !Number.isSafeInteger(paymentEntity.amount) || paymentEntity.amount <= 0) {
        return NextResponse.json({ success: false, error: 'Invalid captured payment entity' }, { status: 400 });
      }

      // Gateway order notes bind the payment to the authenticated checkout owner.
      const gatewayOrder = await getRazorpayClient().orders.fetch(razorpayOrderId);
      await prisma.$transaction(async (tx) => {
        const matched = await tx.order.findFirst({ where: { razorpayOrderId } });
        let ledgerStatus = 'UNMATCHED_RECONCILED';
        if (matched) {
          await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${matched.id} FOR UPDATE`;
          const order = await tx.order.findUniqueOrThrow({ where: { id: matched.id } });
          const valid = order.paymentMethod !== 'COD' && gatewayOrder.notes?.userId === order.userId &&
            gatewayOrder.currency === 'INR' && Number(gatewayOrder.amount) === paymentEntity.amount &&
            Math.round(Number(order.totalAmount) * 100) === paymentEntity.amount &&
            (!order.razorpayPaymentId || order.razorpayPaymentId === paymentId);
          if (!valid) {
            ledgerStatus = 'FAILED';
          } else if (order.paymentStatus === PaymentStatus.PAID) {
            ledgerStatus = 'PROCESSED';
          } else if (order.paymentStatus === PaymentStatus.PENDING &&
              ([OrderStatus.PENDING, OrderStatus.CONFIRMED, OrderStatus.PROCESSING] as OrderStatus[]).includes(order.status)) {
            await tx.order.update({ where: { id: order.id }, data: {
              paymentStatus: PaymentStatus.PAID,
              status: order.status === OrderStatus.PENDING ? OrderStatus.CONFIRMED : order.status,
              razorpayPaymentId: paymentId, remittanceReference: paymentId,
            } });
            ledgerStatus = 'PROCESSED';
          } else {
            // Late captures on cancelled/refunded orders need merchant reconciliation, never revival.
            ledgerStatus = 'FAILED';
          }
        }
        // If either write fails, neither is committed, allowing gateway retries.
        await tx.paymentWebhookEvent.create({ data: {
          eventId: eventId!, eventType, paymentId, orderId: matched?.id,
          status: ledgerStatus, payload: eventPayload,
        } });
      });
      return NextResponse.json({ success: true, message: 'Payment event recorded.' }, { status: 200 });
    }

    if (eventType === 'payment.failed') {
      const paymentEntity = eventPayload.payload?.payment?.entity;
      await prisma.paymentWebhookEvent.create({
        data: {
          eventId: eventId!,
          eventType,
          paymentId: paymentEntity?.id || null,
          status: 'PAYMENT_FAILED_LOGGED',
          payload: eventPayload,
        },
      }).catch(() => {});

      console.log(`[Razorpay Webhook]: Payment ${paymentEntity?.id} failed (${paymentEntity?.error_description || 'Declined by bank'}).`);
      return NextResponse.json({ success: true, message: 'Payment failure logged in database ledger' }, { status: 200 });
    }

    // Automatic cancellation and return refunds: Razorpay reports the final refund outcome here.
    // Apply first (idempotent), then record the event, so a failure is retried by Razorpay
    // instead of being swallowed as a "duplicate" on the next delivery.
    if (eventType === 'refund.processed' || eventType === 'refund.failed') {
      const refundEntity = eventPayload.payload?.refund?.entity;
      const matched =
        (await applyRefundWebhook(refundEntity, eventType)) ||
        (await applyReturnRefundWebhook(refundEntity, eventType)) ||
        (await applyPackageRefundWebhook(refundEntity, eventType));
      await prisma.paymentWebhookEvent.create({
        data: {
          eventId: eventId!,
          eventType,
          paymentId: refundEntity?.payment_id || null,
          status: matched ? 'PROCESSED' : 'UNMATCHED_RECONCILED',
          payload: eventPayload,
        },
      }).catch(() => {});
      return NextResponse.json(
        { success: true, message: matched ? `Refund ${refundEntity?.id} updated` : 'Refund not linked to a cancellation or return; acknowledged' },
        { status: 200 }
      );
    }

    // Default acknowledgement for other unhandled events
    await prisma.paymentWebhookEvent.create({
      data: {
        eventId: eventId!,
        eventType,
        status: 'ACKNOWLEDGED',
        payload: eventPayload,
      },
    }).catch(() => {});

    return NextResponse.json({ success: true, message: `Event ${eventType} acknowledged` }, { status: 200 });
  } catch (error: any) {
    // Check if error is unique constraint violation (concurrent duplicate webhook event)
    if (error?.code === 'P2002' && eventId && await prisma.paymentWebhookEvent.findUnique({ where: { eventId } }).catch(() => null)) {
      console.log('[Razorpay Webhook]: Concurrent duplicate event caught by database unique constraint.');
      return NextResponse.json(
        { success: true, message: 'Concurrent duplicate event safely suppressed by database' },
        { status: 200 }
      );
    }

    console.error('[Razorpay Webhook Internal Error]:', error);
    return NextResponse.json(
      { success: false, error: 'Internal webhook processing error' },
      { status: 500 }
    );
  }
}
