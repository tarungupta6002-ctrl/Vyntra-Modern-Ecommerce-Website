import { NextResponse } from 'next/server';
import { requireAuth, handleAuthError } from '@/lib/auth';
import { verifyRazorpaySignature } from '@/lib/razorpay';
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

/**
 * POST /api/verify-payment
 * Checks the Razorpay payment signature (HMAC-SHA256 of order_id + "|" + payment_id) for a signed-in
 * shopper, right after the payment window closes.
 *
 * It changes nothing in the database. An order is only ever marked paid by POST /api/checkout (which
 * checks the signature, the captured status and the exact amount with Razorpay) and by the signed
 * Razorpay webhook. A valid signature only proves that SOME payment happened, never which Vyntra order
 * it pays for, so no order id is accepted here.
 */
export async function POST(request: Request) {
  try {
    const auth = await requireAuth();
    const rate = await checkRateLimit(`verify-payment:${auth.userId}`, 20, 60);
    if (!rate.allowed) return rateLimitResponse(rate.resetInSeconds);

    const body = await request.json().catch(() => ({}));
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return NextResponse.json(
        {
          success: false,
          error: 'Missing required payment verification parameters (razorpay_order_id, razorpay_payment_id, razorpay_signature).',
        },
        { status: 400 }
      );
    }

    const isValid = verifyRazorpaySignature({
      orderId: String(razorpay_order_id),
      paymentId: String(razorpay_payment_id),
      signature: String(razorpay_signature),
    });

    if (!isValid) {
      console.warn('[Razorpay Verification Failed]: Signature mismatch for order', razorpay_order_id);
      return NextResponse.json(
        {
          success: false,
          error: 'Payment verification failed: Digital signature mismatch. Transaction may be compromised.',
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Payment signature verified.',
      payment_id: razorpay_payment_id,
      order_id: razorpay_order_id,
    });
  } catch (error: any) {
    if (error?.name === 'AuthError') return handleAuthError(error);
    console.error('[Razorpay verify-payment error]:', error);
    return NextResponse.json({ success: false, error: 'Could not verify the payment signature.' }, { status: 500 });
  }
}
