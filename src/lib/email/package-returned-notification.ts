import { prisma } from '@/lib/prisma';
import { sendEmail, maskEmail, type SendResult } from './send';
import { escapeHtml, formatRupees } from './order-templates';

/**
 * Customer email when the courier could not deliver a package and took it back to the seller (RTO).
 * Says what the package had and what happens to the money. Never throws.
 */

const C = { plum: '#3B1F5C', ink: '#0F1111', muted: '#565959', border: '#E3E6E6', bg: '#F6F3F9', accent: '#FFD814', link: '#6A35A8' };

const REASON_TEXT: Record<string, string> = {
  refused: 'the package was refused at delivery',
  unreachable: 'the courier could not reach you',
  wrong_address: 'the courier could not find the address',
  other: 'the courier could not deliver it',
};

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/+$/, '');
}

export async function sendPackageReturnedEmail(
  shipmentId: string,
  money: { kind: 'cod' } | { kind: 'refund_started'; amount: number } | { kind: 'refund_pending' }
): Promise<SendResult | null> {
  try {
    const s = await prisma.vendorShipment.findUnique({
      where: { id: shipmentId },
      select: {
        returnReason: true,
        order: { select: { orderNumber: true, user: { select: { email: true, name: true } } } },
        orderItems: { select: { quantity: true, product: { select: { title: true } } } },
      },
    });
    const to = s?.order.user?.email;
    if (!s || !to) return { status: 'skipped', reason: 'shipment or customer email not found' };

    const name = (s.order.user?.name || '').trim().split(/\s+/)[0];
    const why = REASON_TEXT[s.returnReason || 'other'] || REASON_TEXT.other;
    const items = s.orderItems.map((i) => `${i.quantity} × ${i.product?.title || 'Item'}`);
    const subject = `We couldn't deliver part of order #${s.order.orderNumber}`;
    const intro = `We tried to deliver your package, but ${why}, so it has gone back to the seller.`;
    const moneyLine =
      money.kind === 'cod'
        ? 'You paid Cash on Delivery, so nothing was charged for these items.'
        : money.kind === 'refund_started'
        ? `We've started a refund of ${formatRupees(money.amount)} to your original payment method. Banks usually show it within 5–7 working days.`
        : "You'll get a refund for these items to your original payment method; we'll email you when it starts.";
    const help = 'If you still want these items, you can order them again. Questions? Contact Customer Service.';

    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:${C.bg};font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};"><tr><td align="center" style="padding:24px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border-radius:12px;overflow:hidden;border:1px solid ${C.border};">
      <tr><td style="background:${C.plum};padding:18px 32px;"><span style="font-size:22px;font-weight:bold;color:#fff;">vyntra</span><span style="color:${C.accent};font-size:22px;font-weight:bold;">.</span></td></tr>
      <tr><td style="padding:28px 32px 0;">
        <h1 style="margin:0 0 8px;font-size:22px;line-height:28px;color:${C.ink};">${escapeHtml(subject)}</h1>
        <p style="margin:0;font-size:15px;line-height:22px;color:${C.ink};">${name ? `Hi ${escapeHtml(name)}, ` : ''}${escapeHtml(intro)}</p>
        <ul style="margin:14px 0 0;padding-left:20px;font-size:14px;line-height:21px;color:${C.ink};">
          ${items.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}
        </ul>
        <p style="margin:14px 0 0;font-size:15px;line-height:22px;color:${C.ink};"><strong>${escapeHtml(moneyLine)}</strong></p>
      </td></tr>
      <tr><td style="padding:24px 32px 0;"><a href="${escapeHtml(siteUrl())}/account?tab=orders" style="display:inline-block;background:${C.accent};color:${C.ink};text-decoration:none;font-weight:bold;font-size:15px;padding:12px 24px;border-radius:999px;">View your orders</a></td></tr>
      <tr><td style="padding:24px 32px 28px;"><div style="border-top:1px solid ${C.border};padding-top:16px;font-size:12px;line-height:18px;color:${C.muted};">
        ${escapeHtml(help)} <a href="${escapeHtml(siteUrl())}/support" style="color:${C.link};">Customer Service</a>
      </div></td></tr>
    </table>
  </td></tr></table>
</body></html>`;

    const text = [subject, '', intro, '', ...items.map((i) => `- ${i}`), '', moneyLine, '', help, `${siteUrl()}/support`].join('\n');
    const result = await sendEmail({ to, subject, html, text, tag: 'package-returned' });
    if (result.status === 'sent') console.info(`[email] package returned for #${s.order.orderNumber} sent to ${maskEmail(to)}`);
    return result;
  } catch (err: any) {
    console.error(`[email] package returned email for ${shipmentId} failed:`, err?.message || err);
    return { status: 'failed', error: err?.message || 'unknown error' };
  }
}
