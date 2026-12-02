'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import { CometSpinner } from '@/components/ui/loading-spinner';

/** Only paths on this site. */
const safeNext = (v: string | null) => (v && /^\/(?![/\\])[^\\:]*$/.test(v) ? v : '/admin');

type Step = { mode: 'verify'; factorId: string } | { mode: 'setup'; factorId: string; qr: string; secret: string };

/**
 * Two-step verification for admin accounts, with an authenticator app (Google Authenticator, Authy,
 * Microsoft Authenticator...). The first time it sets the app up with a QR code; after that it asks
 * for the current 6-digit code.
 */
function TwoStep() {
  const next = safeNext(useSearchParams().get('next'));
  const [step, setStep] = useState<Step | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // set up only once, even if React runs the effect twice
    started.current = true;
    (async () => {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        window.location.assign(`/login?redirect=${encodeURIComponent(`/two-step?next=${encodeURIComponent(next)}`)}`);
        return;
      }
      // Only admin accounts use this page; anyone else goes to their own account.
      const me = await fetch('/api/vendor/me', { cache: 'no-store' })
        .then((r) => r.json())
        .catch(() => null);
      if (!me?.success) {
        setError('Could not check your account. Reload the page.');
        return;
      }
      if (!me.data?.isAdminAccount) {
        window.location.replace('/account');
        return;
      }
      const { data: level } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (level?.currentLevel === 'aal2') {
        window.location.assign(next);
        return;
      }
      const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
      if (listError || !factors) {
        setError(listError?.message || 'Could not check two-step verification. Reload the page.');
        return;
      }
      if (factors.totp.length > 0) {
        setStep({ mode: 'verify', factorId: factors.totp[0].id });
        return;
      }
      // A setup that was started but never finished is removed before starting again.
      for (const f of factors.all.filter((x) => x.factor_type === 'totp' && x.status === 'unverified')) {
        await supabase.auth.mfa.unenroll({ factorId: f.id });
      }
      const { data, error: enrollError } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Vyntra admin ${Date.now()}` });
      if (enrollError || !data) {
        setError(enrollError?.message || 'Could not start the setup. Reload the page.');
        return;
      }
      setStep({ mode: 'setup', factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
    })();
  }, [next]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!step || busy) return;
    if (!/^\d{6}$/.test(code)) {
      setError('Enter the 6-digit code from your authenticator app.');
      return;
    }
    setBusy(true);
    setError(null);
    const { error: verifyError } = await createClient().auth.mfa.challengeAndVerify({ factorId: step.factorId, code });
    if (verifyError) {
      setError('That code did not work. Wait for the next code in the app and try again.');
      setCode('');
      setBusy(false);
      return;
    }
    window.location.assign(next);
  };

  const signOut = async () => {
    await createClient().auth.signOut();
    window.location.assign('/');
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F6F3F9] px-4 py-10 text-[#0F1111]">
      <div className="w-full max-w-md space-y-5 rounded-2xl border border-[#E3DDEA] bg-white p-6 shadow-sm sm:p-8">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-full bg-[#3B1F5C] text-white">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-xl font-semibold">Two-step verification</h1>
            <p className="text-sm text-[#565959]">Needed for the admin pages.</p>
          </div>
        </div>

        {!step && !error && (
          <div className="flex justify-center py-8">
            <CometSpinner className="h-10 w-10 text-[#6A35A8]" />
          </div>
        )}

        {step?.mode === 'setup' && (
          <div className="space-y-3 text-sm">
            <p className="font-semibold">Set it up once</p>
            <ol className="list-decimal space-y-1 pl-5 text-[#333838]">
              <li>Install an authenticator app on your phone, such as Google Authenticator.</li>
              <li>In the app, add an account and scan this QR code.</li>
              <li>Type the 6-digit code the app shows.</li>
            </ol>
            <div className="flex justify-center rounded-xl border border-[#E3DDEA] bg-white p-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- an inline SVG data URL from Supabase */}
              <img src={step.qr} alt="QR code to add Vyntra to your authenticator app" className="h-48 w-48" />
            </div>
            <p className="text-xs text-[#565959]">
              Cannot scan? Enter this key in the app instead: <span className="select-all break-all font-semibold text-[#0F1111]">{step.secret}</span>
            </p>
            <p className="text-xs text-[#B12704]">Keep this key private. Anyone who has it can produce your codes.</p>
          </div>
        )}

        {step?.mode === 'verify' && <p className="text-sm text-[#333838]">Open your authenticator app and enter the current code for Vyntra.</p>}

        {step && (
          <form onSubmit={submit} className="space-y-3">
            <label htmlFor="otp" className="block text-sm font-semibold">
              6-digit code
            </label>
            <input
              id="otp"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              placeholder="123456"
              className="h-12 w-full rounded-lg border border-[#888C8C] bg-white px-3 text-center text-xl tracking-[0.4em] tabular-nums focus:border-[#6A35A8] focus:outline-none focus:ring-2 focus:ring-[#6A35A8]/20"
            />
            <button
              type="submit"
              disabled={busy || code.length !== 6}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-[#3B1F5C] text-sm font-semibold text-white hover:bg-[#2C1745] disabled:opacity-60"
            >
              {busy && <CometSpinner className="h-4 w-4 text-current" decorative />}
              {step.mode === 'setup' ? 'Turn on and continue' : 'Verify'}
            </button>
          </form>
        )}

        {error && (
          <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-[#B12704]">
            {error}
          </p>
        )}

        <button type="button" onClick={signOut} className="w-full text-sm font-semibold text-[#6A35A8] hover:underline">
          Sign out
        </button>
      </div>
    </div>
  );
}

export default function TwoStepPage() {
  return (
    <Suspense fallback={null}>
      <TwoStep />
    </Suspense>
  );
}
