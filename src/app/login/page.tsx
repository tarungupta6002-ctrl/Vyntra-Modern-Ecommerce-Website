'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, Eye, EyeOff, MailCheck, RotateCcw, Truck, Wallet } from 'lucide-react';
import { BrandLogo } from '@/components/layout/brand-logo';
import { createClient } from '@/lib/supabase/client';
import { PASSWORD_HINT, passwordProblem } from '@/lib/password-rules';
import { useUserProfileStore } from '@/store/user-profile-store';
import { useCartStore } from '@/store/cart-store';
import { CometSpinner } from '@/components/ui/loading-spinner';
import { DEFAULT_RETURN_WINDOW_DAYS } from '@/lib/policy-constants';

type Mode = 'signin' | 'signup' | 'check-email';
type Notice = { text: string; tone: 'error' | 'info' | 'success' } | null;

/** Only same-site paths are allowed as the place to go after signing in. */
function getSafeRedirect(url: string | null): string {
  if (!url || !url.startsWith('/') || url.startsWith('//') || url.startsWith('/\\') || url.includes(':') || url.includes('//')) {
    return '/account';
  }
  return url;
}

/** Links the signed-in Supabase user to the store's user record. */
async function syncUser(accessToken: string | undefined, body: Record<string, unknown>) {
  try {
    await fetch('/api/auth/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) },
      credentials: 'include',
      body: JSON.stringify(body),
    });
  } catch (err) {
    console.warn('[Sync Error]:', err);
  }
}

function LoginContent() {
  const searchParams = useSearchParams();
  const redirectParam = searchParams.get('redirect');
  const target = getSafeRedirect(redirectParam);

  const [mode, setMode] = useState<Mode>(searchParams.get('mode') === 'signup' ? 'signup' : 'signin');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const firstField = useRef<HTMLInputElement>(null);

  // /auth/callback sends people here when an email link has expired or was already used.
  useEffect(() => {
    if (searchParams.get('error') === 'confirmation_failed') {
      setNotice({ text: 'That email link has expired or was already used. Request a new one below.', tone: 'error' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchMode = (next: Mode) => {
    setMode(next);
    setErrors({});
    setNotice(null);
    setTimeout(() => firstField.current?.focus(), 0);
  };

  const finishSignIn = async () => {
    await useCartStore.getState().mergeGuestCart();
    await useCartStore.getState().syncWithDatabase();
    // A full load, not router.push: signing in changes what the server renders, and a client
    // navigation could leave the address on /login (so the header stayed hidden) with stale cached pages.
    window.location.assign(target);
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!email.includes('@')) next.email = 'Enter the email address you signed up with.';
    if (!password) next.password = 'Enter your password.';
    setErrors(next);
    if (Object.keys(next).length) return;

    setBusy(true);
    setNotice(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        const msg = error.message.toLowerCase();
        setNotice({
          tone: msg.includes('email not confirmed') ? 'info' : 'error',
          text: msg.includes('email not confirmed')
            ? 'Confirm your email first: open the link we sent when you signed up.'
            : msg.includes('invalid login credentials')
            ? 'That email and password don’t match. Check them, or reset your password.'
            : error.message,
        });
        setBusy(false);
        return;
      }
      if (data.user) {
        await syncUser(data.session?.access_token, {
          name: data.user.user_metadata?.full_name || email.split('@')[0],
          phone: data.user.user_metadata?.phone,
        });
        useUserProfileStore.getState().updateProfile({
          email: data.user.email || email,
          fullName: data.user.user_metadata?.full_name || email.split('@')[0],
        });
        await finishSignIn();
      }
    } catch (err: any) {
      setNotice({ text: err?.message || 'Could not sign you in. Try again.', tone: 'error' });
      setBusy(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!fullName.trim()) next.fullName = 'Enter your name.';
    if (phone.length !== 10) next.phone = 'Enter a 10-digit mobile number.';
    if (!email.includes('@')) next.email = 'Enter a valid email address.';
    const pw = passwordProblem(password);
    if (pw) next.password = pw;
    setErrors(next);
    if (Object.keys(next).length) return;

    setBusy(true);
    setNotice(null);
    try {
      const supabase = createClient();
      const formattedPhone = `+91 ${phone}`;
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: { full_name: fullName.trim(), phone: formattedPhone },
          emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(target)}`,
        },
      });
      if (error) {
        if (error.message.toLowerCase().includes('already registered')) {
          setMode('signin');
          setNotice({ text: 'An account with this email already exists. Sign in instead.', tone: 'info' });
        } else {
          setNotice({ text: error.message, tone: 'error' });
        }
        setBusy(false);
        return;
      }
      if (data.session) {
        // Email confirmation is off in Supabase: the account is ready now.
        await syncUser(data.session.access_token, { name: fullName.trim(), phone: formattedPhone });
        useUserProfileStore.getState().updateProfile({ fullName: fullName.trim(), email: email.trim(), phone: formattedPhone });
        await finishSignIn();
      } else {
        setMode('check-email');
        setBusy(false);
      }
    } catch (err: any) {
      setNotice({ text: err?.message || 'Could not create the account. Try again.', tone: 'error' });
      setBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    if (!email.includes('@')) {
      setErrors({ email: 'Enter your email above, then tap “Forgot password?” again.' });
      firstField.current?.focus();
      return;
    }
    setBusy(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent('/reset-password')}`,
      });
      setNotice(
        error
          ? { text: error.message, tone: 'error' }
          : { text: `If an account exists for ${email.trim()}, we’ve emailed a link to reset the password. Open it in this browser.`, tone: 'success' }
      );
    } catch (err: any) {
      setNotice({ text: err?.message || 'Could not send the reset link.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const resendConfirmation = async () => {
    setBusy(true);
    try {
      const { error } = await createClient().auth.resend({ type: 'signup', email: email.trim() });
      setNotice(error ? { text: error.message, tone: 'error' } : { text: 'Sent again. It can take a minute to arrive.', tone: 'success' });
    } finally {
      setBusy(false);
    }
  };

  const input = (hasError: boolean) =>
    `h-12 w-full rounded-xl bg-white px-4 text-[15px] text-[#0F1111] outline-none ring-1 placeholder:text-[#8A8F8F] focus:ring-2 ${
      hasError ? 'ring-[#B12704] focus:ring-[#B12704]' : 'ring-[#D5D9D9] focus:ring-[#6A35A8]'
    }`;

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#0F1111]">
      <header className="mx-auto flex w-full max-w-[1100px] items-center justify-between px-4 py-5 sm:px-6">
        <BrandLogo className="h-8 w-auto" variant="dark" showTagline={false} />
        <Link href={redirectParam && target !== '/account' ? target : '/'} className="inline-flex items-center gap-1.5 text-sm font-medium text-[#565959] hover:text-[#6A35A8]">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to store
        </Link>
      </header>

      <main className="mx-auto grid w-full max-w-[1100px] flex-1 grid-cols-1 items-start gap-10 px-4 pb-16 pt-4 sm:px-6 lg:grid-cols-2 lg:items-center lg:gap-16">
        {/* Form */}
        <section className="mx-auto w-full max-w-md lg:order-2">
          {mode === 'check-email' ? (
            <div className="space-y-5">
              <span className="grid h-14 w-14 place-items-center rounded-full bg-[#067D62]/10">
                <MailCheck className="h-7 w-7 text-[#067D62]" aria-hidden="true" />
              </span>
              <h1 className="text-3xl font-semibold tracking-tight">Check your inbox</h1>
              <p className="text-[15px] leading-relaxed text-[#333838]">
                We sent a link to <span className="font-semibold">{email.trim()}</span>. Open it to confirm your email, and you’ll be signed in.
              </p>
              <p className="text-sm text-[#565959]">Not there? Look in spam or promotions, or send it again.</p>
              {notice && <NoticeBox notice={notice} />}
              <div className="flex flex-wrap gap-3">
                <button type="button" onClick={resendConfirmation} disabled={busy} className="h-11 rounded-full px-5 text-sm font-semibold ring-1 ring-[#D5D9D9] hover:bg-[#F7F8F8] disabled:opacity-60">
                  Send the link again
                </button>
                <button type="button" onClick={() => switchMode('signin')} className="h-11 rounded-full px-5 text-sm font-semibold text-[#6A35A8] hover:underline">
                  Back to sign in
                </button>
              </div>
            </div>
          ) : (
            <>
              <h1 className="text-3xl font-semibold tracking-tight">{mode === 'signin' ? 'Sign in' : 'Create your account'}</h1>
              <p className="mt-2 text-[15px] text-[#565959]">
                {mode === 'signin' ? 'Use the email and password you signed up with.' : 'To place orders, track deliveries and keep a wishlist.'}
              </p>

              <div className="mt-6 grid grid-cols-2 rounded-full bg-[#F7F8F8] p-1 text-sm font-semibold" role="tablist" aria-label="Sign in or create an account">
                {(['signin', 'signup'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="tab"
                    aria-selected={mode === m}
                    onClick={() => switchMode(m)}
                    className={`h-10 rounded-full transition ${mode === m ? 'bg-white shadow-sm ring-1 ring-black/5' : 'text-[#565959] hover:text-[#0F1111]'}`}
                  >
                    {m === 'signin' ? 'Sign in' : 'Create account'}
                  </button>
                ))}
              </div>

              {notice && (
                <div className="mt-5">
                  <NoticeBox notice={notice} />
                </div>
              )}

              <form onSubmit={mode === 'signin' ? handleSignIn : handleSignUp} noValidate className="mt-6 space-y-4">
                {mode === 'signup' && (
                  <>
                    <Field id="name" label="Full name" error={errors.fullName}>
                      <input
                        id="name"
                        ref={firstField}
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        aria-invalid={Boolean(errors.fullName)}
                        className={input(Boolean(errors.fullName))}
                      />
                    </Field>
                    <Field id="phone" label="Mobile number" error={errors.phone} hint="For delivery updates from the courier">
                      <div className={`flex items-center ${input(Boolean(errors.phone))} px-0`}>
                        <span className="pl-4 pr-2 text-[15px] text-[#565959]">+91</span>
                        <input
                          id="phone"
                          type="tel"
                          inputMode="numeric"
                          autoComplete="tel-national"
                          maxLength={10}
                          value={phone}
                          onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                          aria-invalid={Boolean(errors.phone)}
                          className="h-full min-w-0 flex-1 rounded-r-xl bg-transparent pr-4 text-[15px] outline-none"
                        />
                      </div>
                    </Field>
                  </>
                )}

                <Field id="email" label="Email" error={errors.email}>
                  <input
                    id="email"
                    ref={mode === 'signin' ? firstField : undefined}
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    aria-invalid={Boolean(errors.email)}
                    className={input(Boolean(errors.email))}
                  />
                </Field>

                <Field
                  id="password"
                  label={mode === 'signin' ? 'Password' : 'Create a password'}
                  error={errors.password}
                  hint={mode === 'signup' ? PASSWORD_HINT : undefined}
                  action={
                    mode === 'signin' ? (
                      <button type="button" onClick={handleForgotPassword} disabled={busy} className="text-sm font-medium text-[#6A35A8] hover:underline">
                        Forgot password?
                      </button>
                    ) : undefined
                  }
                >
                  <div className="relative">
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      aria-invalid={Boolean(errors.password)}
                      className={`${input(Boolean(errors.password))} pr-12`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full text-[#565959] hover:bg-[#F7F8F8]"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </Field>

                <button
                  type="submit"
                  disabled={busy}
                  className="mt-2 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#FFD814] text-[15px] font-semibold transition hover:bg-[#F7CA00] active:scale-[0.99] disabled:opacity-70"
                >
                  {busy && <CometSpinner className="h-4 w-4 text-current" decorative />}
                  {mode === 'signin' ? (busy ? 'Signing in…' : 'Sign in') : busy ? 'Creating account…' : 'Create account'}
                </button>
              </form>

              <p className="mt-6 text-xs leading-relaxed text-[#565959]">
                By continuing you agree to Vyntra’s{' '}
                <Link href="/terms" className="text-[#6A35A8] underline">
                  Terms of Use
                </Link>{' '}
                and{' '}
                <Link href="/privacy" className="text-[#6A35A8] underline">
                  Privacy Policy
                </Link>
                .
              </p>
            </>
          )}
        </section>

        {/* What shopping here involves: facts only */}
        <aside className="mx-auto w-full max-w-md rounded-3xl bg-[#F7F8F8] p-7 lg:order-1 lg:max-w-none lg:p-10">
          <h2 className="text-2xl font-semibold tracking-tight lg:text-3xl">Fashion, phones, appliances and books from sellers across India.</h2>
          <ul className="mt-8 space-y-5 text-[15px]">
            <li className="flex gap-3">
              <Truck className="mt-0.5 h-5 w-5 shrink-0 text-[#6A35A8]" aria-hidden="true" />
              <span>Free delivery, with a ₹49 packaging fee per order</span>
            </li>
            <li className="flex gap-3">
              <RotateCcw className="mt-0.5 h-5 w-5 shrink-0 text-[#6A35A8]" aria-hidden="true" />
              <span>{DEFAULT_RETURN_WINDOW_DAYS}-day returns on eligible items</span>
            </li>
            <li className="flex gap-3">
              <Wallet className="mt-0.5 h-5 w-5 shrink-0 text-[#6A35A8]" aria-hidden="true" />
              <span>Pay by UPI, card or net banking through Razorpay, or Cash on Delivery</span>
            </li>
          </ul>
          <p className="mt-8 text-sm text-[#565959]">
            Selling on Vyntra?{' '}
            <Link href="/become-seller" className="font-medium text-[#6A35A8] hover:underline">
              Apply to become a seller
            </Link>
          </p>
        </aside>
      </main>
    </div>
  );
}

function Field({
  id,
  label,
  error,
  hint,
  action,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        {action}
      </div>
      {children}
      {error ? (
        <p className="mt-1.5 text-sm text-[#B12704]" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-[#565959]">{hint}</p>
      ) : null}
    </div>
  );
}

function NoticeBox({ notice }: { notice: NonNullable<Notice> }) {
  const tone =
    notice.tone === 'error' ? 'bg-[#B12704]/10 text-[#8C1D03]' : notice.tone === 'success' ? 'bg-[#067D62]/10 text-[#05614C]' : 'bg-[#6A35A8]/10 text-[#00525F]';
  return (
    <p role={notice.tone === 'error' ? 'alert' : 'status'} className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${tone}`}>
      {notice.text}
    </p>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center">
          <CometSpinner className="h-12 w-12" decorative />
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
