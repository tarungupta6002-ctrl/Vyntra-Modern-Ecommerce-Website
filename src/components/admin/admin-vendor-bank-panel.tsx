'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Clock, CreditCard } from 'lucide-react';
import { CometSpinner } from '@/components/ui/loading-spinner';

interface FullAccount {
  accountHolderName: string;
  accountNumber: string;
  ifsc: string;
  bankName: string;
}

interface BankState {
  current: (FullAccount & { source: 'request' | 'application'; approvedAt: string | null }) | null;
  pending: (FullAccount & { id: string; createdAt: string }) | null;
}

async function readJson(res: Response) {
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) throw new Error(json?.error?.message || 'Something went wrong. Please try again.');
  return json.data;
}

function AccountLines({ a }: { a: FullAccount }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
      <dt className="text-[#565959]">Name</dt>
      <dd className="font-semibold">{a.accountHolderName || 'Not given'}</dd>
      <dt className="text-[#565959]">Account</dt>
      <dd className="font-semibold tabular-nums">{a.accountNumber}</dd>
      <dt className="text-[#565959]">IFSC</dt>
      <dd className="font-semibold tabular-nums">{a.ifsc}</dd>
      <dt className="text-[#565959]">Bank</dt>
      <dd className="font-semibold">{a.bankName}</dd>
    </dl>
  );
}

/** Admin view of a seller's payout account, with approve / reject for a waiting change. */
export function AdminVendorBankPanel({ vendorId }: { vendorId: string }) {
  const [data, setData] = useState<BankState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await readJson(await fetch(`/api/admin/vendors/${vendorId}/bank-account`, { cache: 'no-store' })));
    } catch (e: any) {
      setError(e.message);
    }
  }, [vendorId]);

  useEffect(() => {
    load();
  }, [load]);

  const review = async (action: 'approve' | 'reject') => {
    if (!data?.pending) return;
    setBusy(true);
    setError(null);
    try {
      const d = await readJson(
        await fetch(`/api/admin/vendors/${vendorId}/bank-account`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ requestId: data.pending.id, action, note }),
        })
      );
      setData(d);
      setNote('');
      setConfirming(false);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-[#E3DDEA] p-6 shadow-xs space-y-4 text-[#0F1111]">
      <div className="flex items-center gap-2 pb-3 border-b border-[#E3DDEA]">
        <CreditCard className="h-5 w-5 text-[#565959]" />
        <h2 className="text-base font-bold">Payout bank account</h2>
      </div>

      {!data && !error && (
        <p className="flex items-center gap-2 text-sm text-[#565959]">
          <CometSpinner className="h-4 w-4 text-current" decorative /> Loading…
        </p>
      )}

      {data && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-[#565959]">In use for payouts</h3>
          {data.current ? (
            <>
              <AccountLines a={data.current} />
              <p className="text-xs text-[#565959]">
                {data.current.source === 'application' ? 'From the seller application' : 'Approved change'}
                {data.current.approvedAt ? `, ${new Date(data.current.approvedAt).toLocaleDateString('en-IN')}` : ''}. Payouts are sent by hand: transfer from your bank, then record the UTR on the Payouts page.
              </p>
            </>
          ) : (
            <p className="flex items-center gap-2 text-sm text-[#B12704]">
              <AlertTriangle className="h-4 w-4" /> No approved account. Payouts to this seller are blocked until one is approved.
            </p>
          )}
        </div>
      )}

      {data?.pending && (
        <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4">
          <p className="flex items-center gap-2 text-sm font-bold text-amber-950">
            <Clock className="h-4 w-4" /> New account waiting for review (sent {new Date(data.pending.createdAt).toLocaleDateString('en-IN')})
          </p>
          <AccountLines a={data.pending} />
          <p className="text-xs text-amber-950">
            Check that the name matches the seller or their business (for example against a cancelled cheque or the PAN) before approving.
          </p>
          <label className="block text-sm">
            <span className="font-semibold">Note to seller</span> <span className="text-[#565959]">(required to reject)</span>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={300}
              className="mt-1 w-full rounded-lg border border-[#888C8C] bg-white px-3 py-2 text-sm"
            />
          </label>
          {confirming ? (
            <div className="space-y-2 rounded-lg border border-[#E3DDEA] bg-white p-3" role="group" aria-label="Confirm approval">
              <p className="text-sm font-semibold">Approve this account? Future payouts will be sent to it.</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  autoFocus
                  onClick={() => review('approve')}
                  className="rounded-full border border-[#3B1F5C] bg-[#3B1F5C] px-4 py-2 text-sm font-semibold hover:bg-[#2C1745] disabled:opacity-60 text-white"
                >
                  {busy ? 'Approving…' : 'Yes, approve'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirming(false)}
                  className="rounded-full border border-[#E3DDEA] bg-white px-4 py-2 text-sm font-semibold hover:bg-[#F8F6FB] disabled:opacity-60"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirming(true)}
                className="rounded-full border border-[#3B1F5C] bg-[#3B1F5C] px-4 py-2 text-sm font-semibold hover:bg-[#2C1745] disabled:opacity-60 text-white"
              >
                Approve
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => review('reject')}
                className="rounded-full border border-[#E3DDEA] bg-white px-4 py-2 text-sm font-semibold text-[#B12704] hover:bg-rose-50 disabled:opacity-60"
              >
                {busy ? 'Saving…' : 'Reject'}
              </button>
            </div>
          )}
        </div>
      )}

      {error && <p className="text-sm text-[#B12704]" role="alert">{error}</p>}
    </div>
  );
}
