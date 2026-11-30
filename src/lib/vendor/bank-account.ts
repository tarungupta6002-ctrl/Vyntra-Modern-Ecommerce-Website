import { prisma } from '@/lib/prisma';
import { BANK_ACCOUNT_PATTERN, IFSC_PATTERN } from '@/lib/seller/kyc-formats';

export interface BankAccountInput {
  accountHolderName: string;
  accountNumber: string;
  ifsc: string;
  bankName: string;
}

/** Checks a seller's bank account form. Returns cleaned values or the first problem. */
export function parseBankAccountInput(body: any): { ok: true; data: BankAccountInput } | { ok: false; error: string } {
  const accountHolderName = String(body?.accountHolderName ?? '').trim().replace(/\s+/g, ' ');
  const accountNumber = String(body?.accountNumber ?? '').replace(/\s+/g, '');
  const confirmAccountNumber = String(body?.confirmAccountNumber ?? '').replace(/\s+/g, '');
  const ifsc = String(body?.ifsc ?? '').trim().toUpperCase();
  const bankName = String(body?.bankName ?? '').trim().replace(/\s+/g, ' ');

  if (accountHolderName.length < 2 || accountHolderName.length > 100) {
    return { ok: false, error: 'Enter the account holder name exactly as it appears in the bank records.' };
  }
  if (!BANK_ACCOUNT_PATTERN.test(accountNumber)) {
    return { ok: false, error: 'Account number should be 9 to 18 digits.' };
  }
  if (accountNumber !== confirmAccountNumber) {
    return { ok: false, error: 'The two account numbers do not match.' };
  }
  if (!IFSC_PATTERN.test(ifsc)) {
    return { ok: false, error: 'IFSC should be 11 characters, like HDFC0001234.' };
  }
  if (bankName.length < 2 || bankName.length > 80) {
    return { ok: false, error: 'Enter the bank name.' };
  }
  return { ok: true, data: { accountHolderName, accountNumber, ifsc, bankName } };
}

export const last4 = (accountNumber: string) => accountNumber.slice(-4);

/** Masked view of a request, safe to show to the seller. */
export function maskedRequest(r: {
  id: string;
  accountHolderName: string;
  accountNumber: string;
  ifsc: string;
  bankName: string;
  status: string;
  reviewNote: string | null;
  createdAt: Date;
  reviewedAt: Date | null;
}) {
  return {
    id: r.id,
    accountHolderName: r.accountHolderName,
    last4: last4(r.accountNumber),
    ifsc: r.ifsc,
    bankName: r.bankName,
    status: r.status,
    reviewNote: r.reviewNote,
    createdAt: r.createdAt.toISOString(),
    reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
  };
}

/**
 * Full payout account for admins making a bank transfer: the latest approved request,
 * or, for sellers approved before requests existed, the account from their seller application.
 */
export async function getPayoutBankForAdmin(vendorId: string) {
  const approved = await prisma.vendorBankAccountRequest.findFirst({
    where: { vendorId, status: 'APPROVED' },
    orderBy: { reviewedAt: 'desc' },
  });
  if (approved) {
    return {
      source: 'request' as const,
      accountHolderName: approved.accountHolderName,
      accountNumber: approved.accountNumber,
      ifsc: approved.ifsc,
      bankName: approved.bankName,
      approvedAt: approved.reviewedAt ? approved.reviewedAt.toISOString() : null,
    };
  }

  const vendor = await prisma.vendorProfile.findUnique({
    where: { id: vendorId },
    select: { userId: true, bankAccountLast4: true },
  });
  if (!vendor?.bankAccountLast4) return null;

  const app = await prisma.vendorApplication.findFirst({
    where: { userId: vendor.userId, status: 'APPROVED' },
    orderBy: { reviewedAt: 'desc' },
    select: { documents: true, reviewedAt: true },
  });
  const bank = (app?.documents as any)?.bank;
  if (!bank?.accountNumber || last4(String(bank.accountNumber)) !== vendor.bankAccountLast4) return null;
  return {
    source: 'application' as const,
    accountHolderName: String(bank.accountHolder || ''),
    accountNumber: String(bank.accountNumber),
    ifsc: String(bank.ifsc || ''),
    bankName: String(bank.bankName || ''),
    approvedAt: app?.reviewedAt ? app.reviewedAt.toISOString() : null,
  };
}
