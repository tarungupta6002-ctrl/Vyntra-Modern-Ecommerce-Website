import { prisma } from '@/lib/prisma';
import { sendEmail, maskEmail, type SendResult } from './send';
import { escapeHtml } from './order-templates';

/**
 * Seller email when an admin approves or rejects their payout bank account.
 * Shows only the last 4 digits of the account. Never throws.
 */

const C = { plum: '#3B1F5C', ink: '#0F1111', muted: '#565959', border: '#E3E6E6', bg: '#F6F3F9', accent: '#FFD814', link: '#6A35A8' };

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/+$/, '');
}

export async function sendBankAccountReviewEmail(requestId: string): Promise<SendResult | null> {
  try {
    const req = await prisma.vendorBankAccountRequest.findUnique({
      where: { id: requestId },
      select: {
        status: true,
        bankName: true,
        accountNumber: true,
        ifsc: true,
        reviewNote: true,
        vendor: { select: { storeName: true, user: { select: { email: true, name: true } } } },
      },
    });
    const to = req?.vendor.user?.email;
    if (!req || !to) return { status: 'skipped', reason: 'request or seller email not found' };
    if (req.status !== 'APPROVED' && req.status !== 'REJECTED') return { status: 'skipped', reason: 'not reviewed' };

    const approved = req.status === 'APPROVED';
    const account = `${req.bankName} ending ${req.accountNumber.slice(-4)} (IFSC ${req.ifsc})`;
    const name = (req.vendor.user?.name || '').trim().split(/\s+/)[0];
    const subject = approved ? 'Your payout bank account is approved' : 'Your payout bank account was not accepted';
    const intro = approved
      ? `${account} is now the payout account for ${req.vendor.storeName}. Your next payouts will be sent there.`
      : `We could not accept ${account} as the payout account for ${req.vendor.storeName}.`;
    const reason = !approved && req.reviewNote ? `Reason: ${req.reviewNote}` : '';
    const next = approved
      ? 'Each payout shows its bank reference (UTR) in Seller Central so you can match it in your bank statement.'
      : 'Please check the details and send the account again from Seller Central. Your earnings stay safe until then.';
    const cta = `${siteUrl()}/vendor/${approved ? 'payouts' : 'bank-account'}`;
    const ctaLabel = approved ? 'View payouts' : 'Update bank account';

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
        <p style="margin:12px 0 0;font-size:14px;line-height:21px;color:${C.muted};">${escapeHtml(next)}</p>
      </td></tr>
      <tr><td style="padding:24px 32px 28px;"><a href="${escapeHtml(cta)}" style="display:inline-block;background:${C.accent};color:${C.ink};text-decoration:none;font-weight:bold;font-size:15px;padding:12px 24px;border-radius:999px;">${ctaLabel}</a></td></tr>
    </table>
  </td></tr></table>
</body></html>`;

    const text = [subject, '', intro, reason, next, '', `${ctaLabel}: ${cta}`].filter((l) => l !== '').join('\n');
    const result = await sendEmail({ to, subject, html, text, tag: approved ? 'bank-account-approved' : 'bank-account-rejected' });
    if (result.status === 'sent') console.info(`[email] bank account review sent to ${maskEmail(to)}`);
    return result;
  } catch (err: any) {
    console.error(`[email] bank account email for ${requestId} failed:`, err?.message || err);
    return { status: 'failed', error: err?.message || 'unknown error' };
  }
}
