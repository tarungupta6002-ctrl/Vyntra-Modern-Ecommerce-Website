'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Landmark } from 'lucide-react';
import { VendorPageHeader, vendorButton } from '@/components/vendor/vendor-ui';
import { CometSpinner } from '@/components/ui/loading-spinner';

interface MaskedRequest {
  id: string;
  accountHolderName: string;
  last4: string;
  ifsc: string;
  bankName: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  reviewNote: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

interface BankState {
  current: { bankName: string | null; last4: string; ifsc: string | null } | null;
  pending: MaskedRequest | null;
  lastReviewed: MaskedRequest | null;
}

const EMPTY = { accountHolderName: '', accountNumber: '', confirmAccountNumber: '', ifsc: '', bankName: '' };

const inputClass =
  'mt-1 w-full rounded-lg border border-[#888C8C] bg-white px-3 py-2 text-sm focus:border-[#007185] focus:outline-none focus:ring-2 focus:ring-[#007185]/20';

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

async function readJson(res: Response) {
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.error?.message || 'Something went wrong. Please try again.');
  return json.data;
}

export default function VendorBankAccountPage() {
  const [data, setData] = useState<BankState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);

  const load = useCallback(async () => {
    try {
      const d: BankState = await readJson(await fetch('/api/vendor/bank-account', { cache: 'no-store' }));
      setData(d);
      if (!d.current && !d.pending) setEditing(true);
    } catch (e: any) {
      setLoadError(e.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      const d = await readJson(
        await fetch('/api/vendor/bank-account', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(form),
        })
      );
      setData(d);
      setEditing(false);
      setForm(EMPTY);
      setNotice('Sent for review. Payouts go to this account once Vyntra approves it.');
    } catch (err: any) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const withdraw = async () => {
    setSaving(true);
    setNotice(null);
    try {
      setData(await readJson(await fetch('/api/vendor/bank-account', { method: 'DELETE' })));
      setNotice('Change withdrawn.');
      setConfirmWithdraw(false);
    } catch (err: any) {
      setLoadError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const rejected = data?.lastReviewed?.status === 'REJECTED' && !data.pending ? data.lastReviewed : null;

  return (
    <div className="max-w-3xl space-y-6 text-[#0F1111]">
      <VendorPageHeader
        title="Payout bank account"
        description="Your earnings are sent to this account by bank transfer. A new or changed account is checked by Vyntra before any money is sent to it."
        actions={
          data && !editing ? (
            <button type="button" onClick={() => { setEditing(true); setNotice(null); setFormError(null); }} className={vendorButton.secondary}>
              {data.current || data.pending ? 'Change account' : 'Add account'}
            </button>
          ) : undefined
        }
      />

      {notice && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900" role="status">
          <CheckCircle2 className="h-4 w-4" /> {notice}
        </div>
      )}

      {loadError && <p className="rounded-xl border border-[#D5D9D9] bg-white p-5 text-sm text-[#B12704]">{loadError}</p>}

      {!data && !loadError && (
        <p className="flex items-center gap-2 text-sm text-[#565959]">
          <CometSpinner className="h-4 w-4 text-current" decorative /> Loading…
        </p>
      )}

      {data && (
        <section className="rounded-xl border border-[#D5D9D9] bg-white p-5">
          <h2 className="text-sm font-semibold text-[#565959]">Payouts are sent to</h2>
          {data.current ? (
            <div className="mt-2 flex items-start gap-3">
              <Landmark className="mt-0.5 h-5 w-5 shrink-0 text-[#565959]" />
              <div>
                <p className="font-bold">
                  {data.current.bankName || 'Bank account'} ending {data.current.last4}
                </p>
                {data.current.ifsc && <p className="text-sm text-[#565959]">IFSC {data.current.ifsc}</p>}
              </div>
            </div>
          ) : (
            <div className="mt-2 flex gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
              <p>No approved account yet. Your earnings stay with Vyntra until an account is added and approved.</p>
            </div>
          )}
        </section>
      )}

      {data?.pending && (
        <section className="rounded-xl border border-[#D5D9D9] bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <Clock className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div>
                <p className="font-bold">Waiting for review</p>
                <p className="mt-1 text-sm">
                  {data.pending.bankName} ending {data.pending.last4}, IFSC {data.pending.ifsc}
                </p>
                <p className="text-sm text-[#565959]">
                  In the name of {data.pending.accountHolderName}. Sent {fmtDate(data.pending.createdAt)}.
                </p>
              </div>
            </div>
            {confirmWithdraw ? (
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Confirm withdraw">
                <span className="text-sm font-semibold">Withdraw this change?</span>
                <button
                  type="button"
                  disabled={saving}
                  autoFocus
                  onClick={withdraw}
                  className="rounded-full border border-[#D5D9D9] px-3 py-1.5 text-sm font-semibold text-[#B12704] hover:bg-rose-50 disabled:opacity-60"
                >
                  {saving ? 'Withdrawing…' : 'Yes, withdraw'}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setConfirmWithdraw(false)}
                  className="rounded-full px-3 py-1.5 text-sm font-semibold hover:bg-[#F7F8F8] disabled:opacity-60"
                >
                  Keep
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={saving}
                onClick={() => setConfirmWithdraw(true)}
                className="rounded-full px-3 py-1.5 text-sm font-semibold text-[#B12704] hover:bg-rose-50 disabled:opacity-60"
              >
                Withdraw
              </button>
            )}
          </div>
        </section>
      )}

      {rejected && (
        <div className="flex gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-950">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>
            {rejected.bankName} ending {rejected.last4} was not accepted
            {rejected.reviewNote ? `: ${rejected.reviewNote}` : '.'} You can send the account again with the right details.
          </p>
        </div>
      )}

      {editing && (
        <form onSubmit={submit} noValidate className="space-y-4 rounded-xl border border-[#D5D9D9] bg-white p-5">
          <h2 className="text-base font-bold">{data?.current || data?.pending ? 'New payout account' : 'Add your payout account'}</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="ba-holder" className="text-sm font-semibold">Account holder name</label>
              <input id="ba-holder" value={form.accountHolderName} onChange={set('accountHolderName')} maxLength={100} autoComplete="name" placeholder="As printed on your passbook or cheque" className={inputClass} />
            </div>
            <div>
              <label htmlFor="ba-number" className="text-sm font-semibold">Account number</label>
              <input id="ba-number" value={form.accountNumber} onChange={set('accountNumber')} inputMode="numeric" maxLength={18} autoComplete="off" className={`${inputClass} tabular-nums`} />
            </div>
            <div>
              <label htmlFor="ba-confirm" className="text-sm font-semibold">Re-enter account number</label>
              <input
                id="ba-confirm"
                value={form.confirmAccountNumber}
                onChange={set('confirmAccountNumber')}
                onPaste={(e) => e.preventDefault()}
                inputMode="numeric"
                maxLength={18}
                autoComplete="off"
                className={`${inputClass} tabular-nums`}
              />
            </div>
            <div>
              <label htmlFor="ba-ifsc" className="text-sm font-semibold">IFSC</label>
              <input id="ba-ifsc" value={form.ifsc} onChange={(e) => setForm((f) => ({ ...f, ifsc: e.target.value.toUpperCase() }))} maxLength={11} placeholder="e.g. HDFC0001234" className={`${inputClass} uppercase`} />
            </div>
            <div>
              <label htmlFor="ba-bank" className="text-sm font-semibold">Bank name</label>
              <input id="ba-bank" value={form.bankName} onChange={set('bankName')} maxLength={80} placeholder="e.g. HDFC Bank" className={inputClass} />
            </div>
          </div>
          <p className="text-xs text-[#565959]">
            The account should be in your name or your business&apos;s name. Your current account stays in use until the new one is approved.
          </p>
          {formError && <p className="text-sm text-[#B12704]" role="alert">{formError}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={saving} className={vendorButton.primary}>
              {saving ? 'Sending…' : 'Send for review'}
            </button>
            {(data?.current || data?.pending) && (
              <button type="button" onClick={() => { setEditing(false); setForm(EMPTY); setFormError(null); }} className={vendorButton.secondary}>
                Cancel
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
