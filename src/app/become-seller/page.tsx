'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, Check, Clock, Lock, MapPin, ShieldCheck } from 'lucide-react';
import { CometSpinner } from '@/components/ui/loading-spinner';
import {
  BANK_ACCOUNT_PATTERN,
  GSTIN_PATTERN,
  IFSC_PATTERN,
  INDIAN_MOBILE_PATTERN,
  PAN_PATTERN,
  PINCODE_PATTERN,
} from '@/lib/seller/kyc-formats';

// State from the first two pincode digits, used when the postal lookup is unavailable.
const PIN_STATE_MAP: Record<string, string> = {
  '11': 'Delhi', '12': 'Haryana', '13': 'Haryana', '14': 'Punjab', '15': 'Punjab', '16': 'Punjab',
  '17': 'Himachal Pradesh', '18': 'Jammu and Kashmir', '19': 'Jammu and Kashmir',
  '20': 'Uttar Pradesh', '21': 'Uttar Pradesh', '22': 'Uttar Pradesh', '23': 'Uttar Pradesh', '24': 'Uttar Pradesh',
  '25': 'Uttar Pradesh', '26': 'Uttar Pradesh', '27': 'Uttar Pradesh', '28': 'Uttar Pradesh',
  '30': 'Rajasthan', '31': 'Rajasthan', '32': 'Rajasthan', '33': 'Rajasthan', '34': 'Rajasthan',
  '36': 'Gujarat', '37': 'Gujarat', '38': 'Gujarat', '39': 'Gujarat',
  '40': 'Maharashtra', '41': 'Maharashtra', '42': 'Maharashtra', '43': 'Maharashtra', '44': 'Maharashtra',
  '45': 'Madhya Pradesh', '46': 'Madhya Pradesh', '47': 'Madhya Pradesh', '48': 'Madhya Pradesh', '49': 'Chhattisgarh',
  '50': 'Telangana', '51': 'Andhra Pradesh', '52': 'Andhra Pradesh', '53': 'Andhra Pradesh',
  '56': 'Karnataka', '57': 'Karnataka', '58': 'Karnataka', '59': 'Karnataka',
  '60': 'Tamil Nadu', '61': 'Tamil Nadu', '62': 'Tamil Nadu', '63': 'Tamil Nadu', '64': 'Tamil Nadu',
  '67': 'Kerala', '68': 'Kerala', '69': 'Kerala',
  '70': 'West Bengal', '71': 'West Bengal', '72': 'West Bengal', '73': 'West Bengal', '74': 'West Bengal',
  '75': 'Odisha', '76': 'Odisha', '77': 'Odisha', '78': 'Assam',
  '80': 'Bihar', '81': 'Bihar', '82': 'Bihar', '83': 'Jharkhand', '84': 'Bihar', '85': 'Bihar',
};

const STEPS = [
  { title: 'Apply', text: 'Tell us about your store, and add your PAN, bank account and pickup address.' },
  { title: 'Get approved', text: 'The Vyntra team checks your details. You’ll see the result on this page.' },
  { title: 'List products', text: 'Add photos, prices, stock and specifications in Seller Central.' },
  { title: 'Ship and get paid', text: 'Pack each order and hand it to your courier. Earnings for delivered orders are paid to your bank once the 7-day return window closes.' },
];

type Errors = Partial<Record<string, string>>;
type FormValues = Record<string, string>;

const FormCtx = createContext<{ form: FormValues; errors: Errors }>({ form: {}, errors: {} });

const fieldClass = (hasError: boolean) =>
  `h-11 w-full rounded-xl bg-white px-3.5 text-sm text-[#0F1111] outline-none ring-1 placeholder:text-[#8A8F8F] focus:ring-2 ${
    hasError ? 'ring-[#B12704] focus:ring-[#B12704]' : 'ring-[#D5D9D9] focus:ring-[#6A35A8]'
  }`;

/** A labelled text field of the application form; value and error come from the form context. */
function Input({
  k,
  label,
  hint,
  optional,
  className = '',
  ...rest
}: { k: string; label: string; hint?: string; optional?: boolean; className?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  const { form, errors } = useContext(FormCtx);
  return (
    <div className={className}>
      <label htmlFor={`f-${k}`} className="mb-1.5 block text-sm font-medium">
        {label}
        {optional && <span className="ml-1 font-normal text-[#8A8F8F]">(optional)</span>}
      </label>
      <input id={`f-${k}`} value={form[k] ?? ''} aria-invalid={Boolean(errors[k])} className={fieldClass(Boolean(errors[k]))} {...rest} />
      {errors[k] ? (
        <p className="mt-1.5 text-sm text-[#B12704]">{errors[k]}</p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-[#565959]">{hint}</p>
      ) : null}
    </div>
  );
}

function StatusCard({ tone, icon: Icon, title, children }: { tone: 'green' | 'amber' | 'red'; icon: React.ElementType; title: string; children: React.ReactNode }) {
  const ring = tone === 'green' ? 'bg-[#067D62]/10 text-[#067D62]' : tone === 'amber' ? 'bg-[#C45500]/10 text-[#C45500]' : 'bg-[#B12704]/10 text-[#B12704]';
  return (
    <div className="mx-auto max-w-xl px-4 py-16 text-[#0F1111] sm:px-6">
      <span className={`grid h-14 w-14 place-items-center rounded-full ${ring}`}>
        <Icon className="h-7 w-7" aria-hidden="true" />
      </span>
      <h1 className="mt-5 text-3xl font-semibold tracking-tight">{title}</h1>
      <div className="mt-3 space-y-4 text-[15px] leading-relaxed text-[#333838]">{children}</div>
    </div>
  );
}

const button = 'inline-flex h-11 items-center justify-center rounded-full px-6 text-sm font-semibold';

export default function BecomeSellerPage() {
  const [authLoading, setAuthLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [existingVendor, setExistingVendor] = useState<any>(null);
  const [existingApplication, setExistingApplication] = useState<any>(null);

  const [form, setForm] = useState({
    storeName: '',
    storeDescription: '',
    ownerName: '',
    businessEmail: '',
    businessPhone: '',
    panNumber: '',
    gstNumber: '',
    accountHolderName: '',
    bankName: '',
    bankAccountNumber: '',
    confirmAccountNumber: '',
    ifscCode: '',
    streetAddress: '',
    pincode: '',
    city: '',
    state: '',
  });
  const set = (key: keyof typeof form) => (value: string) => setForm((f) => ({ ...f, [key]: value }));
  const [agreed, setAgreed] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<any>(null);
  const [pinState, setPinState] = useState<'idle' | 'loading' | 'found'>('idle');

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/vendor/me');
        if (res.ok) {
          const json = await res.json();
          if (json?.data) {
            setCurrentUser(json.data);
            setForm((f) => ({ ...f, ownerName: json.data.name || '', businessEmail: json.data.email || '' }));
            if (json.data.isVendor && json.data.vendorProfile?.status === 'APPROVED') setExistingVendor(json.data.vendorProfile);
            else if (json.data.vendorApplication) setExistingApplication(json.data.vendorApplication);
          }
        }
      } catch (err) {
        console.warn('Failed to check seller status:', err);
      } finally {
        setAuthLoading(false);
      }
    })();
  }, []);

  const handlePincode = async (val: string) => {
    const pin = val.replace(/\D/g, '').slice(0, 6);
    set('pincode')(pin);
    setPinState('idle');
    if (pin.length !== 6) return;
    setPinState('loading');
    try {
      const data = await fetch(`https://api.postalpincode.in/pincode/${pin}`).then((r) => r.json());
      const po = data?.[0]?.Status === 'Success' ? data[0].PostOffice?.[0] : null;
      if (po) {
        setForm((f) => ({ ...f, city: po.District || f.city, state: po.State || f.state }));
        setPinState('found');
        return;
      }
    } catch {
      /* fall back to the prefix map */
    }
    const st = PIN_STATE_MAP[pin.slice(0, 2)];
    if (st) {
      setForm((f) => ({ ...f, state: st }));
      setPinState('found');
    } else {
      setPinState('idle');
    }
  };

  const validate = (): Errors => {
    const e: Errors = {};
    if (form.storeName.trim().length < 2) e.storeName = 'Enter your store name.';
    if (!form.ownerName.trim()) e.ownerName = 'Enter the owner’s name.';
    if (!form.businessEmail.includes('@')) e.businessEmail = 'Enter a valid email address.';
    if (!INDIAN_MOBILE_PATTERN.test(form.businessPhone)) e.businessPhone = 'Enter a 10-digit mobile number.';
    if (!PAN_PATTERN.test(form.panNumber)) e.panNumber = 'Enter a valid PAN, like ABCDE1234F.';
    if (form.gstNumber && !GSTIN_PATTERN.test(form.gstNumber)) e.gstNumber = 'Check the GSTIN: it has 15 characters, like 27ABCDE1234F1Z5.';
    if (!form.accountHolderName.trim()) e.accountHolderName = 'Enter the name on the bank account.';
    if (!form.bankName.trim()) e.bankName = 'Enter the bank’s name.';
    if (!BANK_ACCOUNT_PATTERN.test(form.bankAccountNumber)) e.bankAccountNumber = 'Enter 9 to 18 digits.';
    if (form.confirmAccountNumber !== form.bankAccountNumber) e.confirmAccountNumber = 'The account numbers don’t match.';
    if (!IFSC_PATTERN.test(form.ifscCode)) e.ifscCode = 'Enter a valid IFSC, like HDFC0001234.';
    if (!form.streetAddress.trim()) e.streetAddress = 'Enter the pickup address.';
    if (!PINCODE_PATTERN.test(form.pincode)) e.pincode = 'Enter a 6-digit pincode.';
    if (!form.city.trim()) e.city = 'Enter the city.';
    if (!form.state.trim()) e.state = 'Enter the state.';
    if (!agreed) e.agreed = 'Confirm the declaration to submit.';
    return e;
  };

  const handleSubmit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setFormError('');
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length > 0) {
      const first = Object.keys(e)[0];
      document.getElementById(`f-${first}`)?.focus();
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/vendor/onboard', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeName: form.storeName.trim(),
          storeDescription: form.storeDescription.trim(),
          ownerName: form.ownerName.trim(),
          businessEmail: form.businessEmail.trim(),
          businessPhone: form.businessPhone.trim(),
          gstNumber: form.gstNumber.trim() || undefined,
          panNumber: form.panNumber.trim(),
          accountHolderName: form.accountHolderName.trim(),
          bankName: form.bankName.trim(),
          bankAccountNumber: form.bankAccountNumber.trim(),
          ifscCode: form.ifscCode.trim(),
          streetAddress: form.streetAddress.trim(),
          city: form.city.trim(),
          state: form.state.trim(),
          pincode: form.pincode.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error?.message || json.error || 'Could not submit the application.');
      setSubmitted(json.data);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err: any) {
      setFormError(err.message || 'Could not submit the application. Try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (authLoading) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3" aria-live="polite">
        <CometSpinner className="h-12 w-12" decorative />
        <p className="text-sm text-[#565959]">Checking your seller status…</p>
      </div>
    );
  }

  if (currentUser?.vendorProfile?.status === 'SUSPENDED') {
    return (
      <StatusCard tone="red" icon={AlertCircle} title="Your seller account is suspended">
        <p>
          Selling for <span className="font-semibold">{currentUser.vendorProfile.storeName}</span> has been stopped, and its products are hidden from the store.
          New applications can’t be made from this account.
        </p>
        <p>
          To ask about it, write to us through{' '}
          <Link href="/support" className="text-[#6A35A8] underline">
            Help and support
          </Link>
          .
        </p>
      </StatusCard>
    );
  }

  if (existingVendor) {
    return (
      <StatusCard tone="green" icon={Check} title="You’re already a seller">
        <p>
          Your store <span className="font-semibold">{existingVendor.storeName}</span> is approved. Manage it in Seller Central.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <Link href="/vendor/products/new" className={`${button} bg-[#FFD814] hover:bg-[#F7CA00]`}>
            List a product
          </Link>
          <Link href="/vendor" className={`${button} ring-1 ring-[#D5D9D9] hover:bg-[#F7F8F8]`}>
            Open Seller Central
          </Link>
        </div>
      </StatusCard>
    );
  }

  const application = submitted?.application || (existingApplication?.status === 'SUBMITTED' ? existingApplication : null);
  if (application) {
    return (
      <StatusCard tone="amber" icon={Clock} title={submitted ? 'Application sent' : 'Your application is being reviewed'}>
        <p>
          We’re checking the details for <span className="font-semibold">{application.storeName || form.storeName}</span>. You’ll see the result here, and once
          approved, Seller Central opens for you.
        </p>
        <dl className="divide-y divide-[#E3E6E6] rounded-2xl border border-[#E3E6E6] text-sm">
          <div className="flex justify-between gap-4 px-4 py-3">
            <dt className="text-[#565959]">Application</dt>
            <dd className="font-medium">{application.documents?.applicationRef || application.id?.slice(-8).toUpperCase()}</dd>
          </div>
          {application.createdAt && (
            <div className="flex justify-between gap-4 px-4 py-3">
              <dt className="text-[#565959]">Sent on</dt>
              <dd>{new Date(application.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</dd>
            </div>
          )}
        </dl>
        <Link href="/" className={`${button} ring-1 ring-[#D5D9D9] hover:bg-[#F7F8F8]`}>
          Back to the store
        </Link>
      </StatusCard>
    );
  }

  return (
    <div className="bg-[#FCFAFE] text-[#0F1111]">
      {/* Intro */}
      <section className="mx-auto max-w-[1100px] px-4 pb-12 pt-10 sm:px-6">
        <h1 className="max-w-2xl text-4xl font-semibold tracking-tight sm:text-5xl">Sell on Vyntra</h1>
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-[#333838]">
          List your products for shoppers across India. You ship orders from your own pickup address; Vyntra runs the store, takes payments and handles
          customer support.
        </p>
        <ul className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-[#333838]">
          <li className="flex items-center gap-2">
            <Check className="h-4 w-4 text-[#067D62]" aria-hidden="true" /> No listing fee
          </li>
          <li className="flex items-center gap-2">
            <Check className="h-4 w-4 text-[#067D62]" aria-hidden="true" /> A commission on each sale, shown in Seller Central
          </li>
          <li className="flex items-center gap-2">
            <Check className="h-4 w-4 text-[#067D62]" aria-hidden="true" /> Paid to your bank for delivered orders
          </li>
        </ul>

        <ol className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="rounded-3xl bg-[#F7F8F8] p-5">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-[#0F1111] text-sm font-semibold text-white" aria-hidden="true">
                {i + 1}
              </span>
              <p className="mt-4 font-semibold">{s.title}</p>
              <p className="mt-1 text-sm leading-relaxed text-[#565959]">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Application */}
      <section className="border-t border-[#E9E3F0] bg-[#F6F3F9]">
        <div className="mx-auto max-w-[760px] px-4 py-12 sm:px-6">
          <h2 className="text-2xl font-semibold tracking-tight">Apply to sell</h2>

          {!currentUser ? (
            <div className="mt-6 rounded-3xl bg-white p-6 ring-1 ring-[#E3E6E6]">
              <p className="text-[15px] leading-relaxed">Sign in to your Vyntra account first. Your seller application is linked to it.</p>
              <div className="mt-4 flex flex-wrap gap-3">
                <Link href="/login?redirect=/become-seller" className={`${button} bg-[#FFD814] hover:bg-[#F7CA00]`}>
                  Sign in
                </Link>
                <Link href="/login?mode=signup&redirect=/become-seller" className={`${button} ring-1 ring-[#D5D9D9] hover:bg-white`}>
                  Create an account
                </Link>
              </div>
            </div>
          ) : (
            <FormCtx.Provider value={{ form, errors }}>
            <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-6">
              <p className="text-sm text-[#565959]">
                Have your PAN, bank details and pickup address ready. It takes about five minutes.
              </p>

              {existingApplication?.status === 'REJECTED' && (
                <div className="rounded-2xl bg-[#C45500]/10 p-4 text-sm text-[#7A3500]">
                  <p className="font-semibold">Your last application needs changes</p>
                  {existingApplication.rejectionReason && <p className="mt-1">Reviewer’s note: “{existingApplication.rejectionReason}”</p>}
                  <p className="mt-1">Update the details below and send it again.</p>
                </div>
              )}

              <Card n={1} title="Your store" note="The store name is shown to shoppers as “Sold by”.">
                <Input k="storeName" label="Store name" onChange={(e) => set('storeName')(e.target.value)} />
                <Input k="ownerName" label="Owner’s name" autoComplete="name" onChange={(e) => set('ownerName')(e.target.value)} />
                <Input k="businessEmail" label="Business email" type="email" autoComplete="email" onChange={(e) => set('businessEmail')(e.target.value)} />
                <Input
                  k="businessPhone"
                  label="Mobile number"
                  hint="For order and pickup questions"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  onChange={(e) => set('businessPhone')(e.target.value.replace(/\D/g, ''))}
                />
                <div className="sm:col-span-2">
                  <label htmlFor="f-storeDescription" className="mb-1.5 block text-sm font-medium">
                    About your store <span className="font-normal text-[#8A8F8F]">(optional)</span>
                  </label>
                  <textarea
                    id="f-storeDescription"
                    rows={3}
                    maxLength={1000}
                    value={form.storeDescription}
                    onChange={(e) => set('storeDescription')(e.target.value)}
                    placeholder="What you sell and what makes it yours"
                    className="w-full rounded-xl bg-white px-3.5 py-2.5 text-sm outline-none ring-1 ring-[#D5D9D9] placeholder:text-[#8A8F8F] focus:ring-2 focus:ring-[#6A35A8]"
                  />
                </div>
              </Card>

              <Card n={2} title="Tax details" note="Needed to pay you and for tax records.">
                <Input
                  k="panNumber"
                  label="PAN"
                  placeholder="ABCDE1234F"
                  maxLength={10}
                  className="[&_input]:uppercase [&_input]:tracking-wider"
                  onChange={(e) => set('panNumber')(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                />
                <Input
                  k="gstNumber"
                  label="GSTIN"
                  optional
                  hint="If your business is registered for GST"
                  maxLength={15}
                  className="[&_input]:uppercase [&_input]:tracking-wider"
                  onChange={(e) => set('gstNumber')(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                />
              </Card>

              <Card n={3} title="Bank account for payouts" note="Your earnings are paid into this account.">
                <Input k="accountHolderName" label="Account holder’s name" hint="As the bank has it" onChange={(e) => set('accountHolderName')(e.target.value)} />
                <Input k="bankName" label="Bank" onChange={(e) => set('bankName')(e.target.value)} />
                <Input
                  k="bankAccountNumber"
                  label="Account number"
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  onChange={(e) => set('bankAccountNumber')(e.target.value.replace(/\D/g, ''))}
                />
                <Input
                  k="confirmAccountNumber"
                  label="Account number again"
                  inputMode="numeric"
                  autoComplete="off"
                  onPaste={(e) => e.preventDefault()}
                  onChange={(e) => set('confirmAccountNumber')(e.target.value.replace(/\D/g, ''))}
                />
                <Input
                  k="ifscCode"
                  label="IFSC"
                  placeholder="HDFC0001234"
                  maxLength={11}
                  className="[&_input]:uppercase [&_input]:tracking-wider"
                  onChange={(e) => set('ifscCode')(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                />
              </Card>

              <Card n={4} title="Pickup address" note="Where your orders are packed and handed to the courier.">
                <Input k="streetAddress" label="Address" autoComplete="street-address" className="sm:col-span-2" onChange={(e) => set('streetAddress')(e.target.value)} />
                <div>
                  <label htmlFor="f-pincode" className="mb-1.5 flex items-center justify-between text-sm font-medium">
                    Pincode
                    {pinState === 'loading' && <CometSpinner className="h-4 w-4" decorative />}
                    {pinState === 'found' && (
                      <span className="flex items-center gap-1 text-xs font-normal text-[#067D62]">
                        <MapPin className="h-3.5 w-3.5" aria-hidden="true" /> City and state filled in
                      </span>
                    )}
                  </label>
                  <input
                    id="f-pincode"
                    inputMode="numeric"
                    maxLength={6}
                    autoComplete="postal-code"
                    value={form.pincode}
                    aria-invalid={Boolean(errors.pincode)}
                    onChange={(e) => handlePincode(e.target.value)}
                    className={fieldClass(Boolean(errors.pincode))}
                  />
                  {errors.pincode && <p className="mt-1.5 text-sm text-[#B12704]">{errors.pincode}</p>}
                </div>
                <Input k="city" label="City" autoComplete="address-level2" onChange={(e) => set('city')(e.target.value)} />
                <Input k="state" label="State" autoComplete="address-level1" onChange={(e) => set('state')(e.target.value)} />
              </Card>

              <div className="rounded-3xl bg-white p-6 ring-1 ring-[#E3E6E6]">
                <label className="flex cursor-pointer items-start gap-3 text-sm leading-relaxed">
                  <input
                    id="f-agreed"
                    type="checkbox"
                    checked={agreed}
                    onChange={(e) => setAgreed(e.target.checked)}
                    className="mt-0.5 h-5 w-5 shrink-0 accent-[#6A35A8]"
                  />
                  <span>
                    The PAN, GSTIN and bank details above belong to my business and are correct. I agree to the seller terms in Vyntra’s{' '}
                    <Link href="/terms" target="_blank" className="text-[#6A35A8] underline">
                      Terms of Use
                    </Link>
                    .
                  </span>
                </label>
                {errors.agreed && <p className="mt-2 pl-8 text-sm text-[#B12704]">{errors.agreed}</p>}

                {formError && (
                  <p role="alert" className="mt-4 rounded-2xl bg-[#B12704]/10 px-4 py-3 text-sm text-[#8C1D03]">
                    {formError}
                  </p>
                )}
                {Object.keys(errors).length > 0 && !formError && (
                  <p role="alert" className="mt-4 text-sm text-[#B12704]">
                    Fix the highlighted fields, then send the application.
                  </p>
                )}

                <div className="mt-5 flex flex-col-reverse items-start justify-between gap-4 sm:flex-row sm:items-center">
                  <p className="flex items-center gap-2 text-xs text-[#565959]">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    Only the Vyntra team sees your tax and bank details.
                  </p>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#FFD814] px-8 text-[15px] font-semibold hover:bg-[#F7CA00] disabled:opacity-70 sm:w-auto"
                  >
                    {isSubmitting && <CometSpinner className="h-4 w-4 text-current" decorative />}
                    {isSubmitting ? 'Sending…' : 'Send application'}
                  </button>
                </div>
              </div>
            </form>
            </FormCtx.Provider>
          )}

          <p className="mt-8 flex items-start gap-2 text-sm text-[#565959]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Questions before you apply? Ask us through{' '}
              <Link href="/support" className="text-[#6A35A8] underline">
                Help and support
              </Link>
              .
            </span>
          </p>
        </div>
      </section>
    </div>
  );
}

function Card({ n, title, note, children }: { n: number; title: string; note: string; children: React.ReactNode }) {
  return (
    <fieldset className="rounded-3xl bg-white p-6 ring-1 ring-[#E3E6E6]">
      <legend className="sr-only">{title}</legend>
      <div className="flex items-start gap-3">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#0F1111] text-xs font-semibold text-white" aria-hidden="true">
          {n}
        </span>
        <div>
          <p className="text-base font-semibold">{title}</p>
          <p className="text-sm text-[#565959]">{note}</p>
        </div>
      </div>
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}
