import { prisma } from '@/lib/prisma';
import { sendEmail, maskEmail, type SendResult } from './send';
import { escapeHtml } from './order-templates';

/** Seller email when an admin approves, rejects or takes down a listing. Never throws. */

const C = { plum: '#3B1F5C', ink: '#0F1111', muted: '#565959', border: '#E3E6E6', bg: '#F6F3F9', accent: '#FFD814' };

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/+$/, '');
}

export async function sendProductReviewEmail(productId: string, wasLive: boolean): Promise<SendResult | null> {
  try {
    const p = await prisma.product.findUnique({
      where: { id: productId },
      select: {
        id: true,
        title: true,
        slug: true,
        reviewStatus: true,
        reviewNote: true,
        vendor: { select: { storeName: true, user: { select: { email: true, name: true } } } },
      },
    });
    const to = p?.vendor?.user?.email;
    if (!p || !to) return { status: 'skipped', reason: 'product or seller email not found' };
    if (p.reviewStatus !== 'APPROVED' && p.reviewStatus !== 'REJECTED') return { status: 'skipped', reason: 'not reviewed' };

    const approved = p.reviewStatus === 'APPROVED';
    const name = (p.vendor?.user?.name || '').trim().split(/\s+/)[0];
    const subject = approved
      ? `Your product is live: ${p.title}`
      : wasLive
      ? `Your product was taken down: ${p.title}`
      : `Your product needs changes: ${p.title}`;
    const intro = approved
      ? `"${p.title}" was approved and is now live on Vyntra.`
      : wasLive
      ? `"${p.title}" was taken down from Vyntra and is no longer visible to shoppers.`
      : `"${p.title}" was not approved yet.`;
    const reason = !approved && p.reviewNote ? `Reason: ${p.reviewNote}` : '';
    const next = approved ? '' : 'Fix the listing in Seller Central and publish it again to send it for review.';
    const cta = approved ? `${siteUrl()}/products/${p.slug}` : `${siteUrl()}/vendor/products/${p.id}/edit`;
    const ctaLabel = approved ? 'View your product' : 'Edit the listing';

    const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:${C.bg};font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};"><tr><td align="center" style="padding:24px 12px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border-radius:12px;overflow:hidden;border:1px solid ${C.border};">
      <tr><td style="background:${C.plum};padding:18px 32px;"><span style="font-size:22px;font-weight:bold;color:#fff;">vyntra</span><span style="color:${C.accent};font-size:22px;font-weight:bold;">.</span> <span style="color:#E6DEF0;font-size:14px;">Seller Central</span></td></tr>
      <tr><td style="padding:28px 32px 0;">
        <h1 style="margin:0 0 8px;font-size:22px;line-height:28px;color:${C.ink};">${escapeHtml(subject)}</h1>
        <p style="margin:0;font-size:15px;line-height:22px;color:${C.ink};">${name ? `Hi ${escapeHtml(name)}, ` : ''}${escapeHtml(intro)}</p>
        ${reason ? `<p style="margin:12px 0 0;font-size:15px;line-height:22px;color:${C.ink};"><strong>${escapeHtml(reason)}</strong></p>` : ''}
        ${next ? `<p style="margin:12px 0 0;font-size:14px;line-height:21px;color:${C.muted};">${escapeHtml(next)}</p>` : ''}
      </td></tr>
      <tr><td style="padding:24px 32px 28px;"><a href="${escapeHtml(cta)}" style="display:inline-block;background:${C.accent};color:${C.ink};text-decoration:none;font-weight:bold;font-size:15px;padding:12px 24px;border-radius:999px;">${ctaLabel}</a></td></tr>
    </table>
  </td></tr></table>
</body></html>`;

    const text = [subject, '', intro, reason, next, '', `${ctaLabel}: ${cta}`].filter((l) => l !== '').join('\n');
    const result = await sendEmail({ to, subject, html, text, tag: approved ? 'listing-approved' : 'listing-rejected' });
    if (result.status === 'sent') console.info(`[email] listing review sent to ${maskEmail(to)}`);
    return result;
  } catch (err: any) {
    console.error(`[email] listing review email for ${productId} failed:`, err?.message || err);
    return { status: 'failed', error: err?.message || 'unknown error' };
  }
}
