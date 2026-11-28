'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Home,
  Briefcase,
  Users,
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
  Star,
  MapPin,
  Clock,
  Info,
  Check,
  X,
  ChevronRight,
  AlertTriangle,
  Sparkles,
  Phone,
  Building,
} from 'lucide-react';
import {
  Address,
  AddressType,
  useAddressStore,
  PINCODE_DIRECTORY,
} from '@/store/address-store';
import { useUserProfileStore } from '@/store/user-profile-store';

import { CometSpinner } from '@/components/ui/loading-spinner';
interface SavedAddressesViewProps {
  embeddedInAccount?: boolean;
}

const INDIAN_STATES = [
  'Karnataka',
  'Maharashtra',
  'Delhi NCR',
  'Rajasthan',
  'Tamil Nadu',
  'Telangana',
  'Gujarat',
  'Uttar Pradesh',
  'West Bengal',
  'Kerala',
  'Haryana',
  'Punjab',
];

export function SavedAddressesView({ embeddedInAccount = false }: SavedAddressesViewProps) {
  const [mounted, setMounted] = useState(false);
  const {
    addresses,
    fetchAddresses,
    addAddress,
    updateAddress,
    deleteAddress,
    setDefaultAddress,
  } = useAddressStore();
  const profileStore = useUserProfileStore();

  useEffect(() => {
    setMounted(true);
    fetchAddresses();
  }, [fetchAddresses]);

  // Drawer / Form state
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);

  // Form Fields
  const [pincode, setPincode] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [flat, setFlat] = useState('');
  const [area, setArea] = useState('');
  const [landmark, setLandmark] = useState('');
  const [city, setCity] = useState('');
  const [stateVal, setStateVal] = useState('');
  const [addressType, setAddressType] = useState<AddressType>('Home');
  const [isDefault, setIsDefault] = useState(false);

  // Form Validation Errors
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  // Delete Confirmation Modal
  const [addressToDelete, setAddressToDelete] = useState<Address | null>(null);

  // Toast Notification
  const [toast, setToast] = useState<{ show: boolean; message: string; type?: 'success' | 'info' | 'error' }>({
    show: false,
    message: '',
  });

  const showToast = (message: string, type: 'success' | 'info' | 'error' = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => {
      setToast((prev) => ({ ...prev, show: false }));
    }, 3500);
  };

  useEffect(() => {
    setMounted(true);
  }, []);

  const [isDetectingPin, setIsDetectingPin] = useState(false);

  // Handle PIN code auto-detect with Pan-India Postal API + Local Directory fallback
  const handleAutoDetectPincode = async (inputPin: string) => {
    const clean = inputPin.trim().replace(/\D/g, '');
    if (clean.length !== 6) {
      showToast('Please enter a valid 6-digit PIN code to auto-detect', 'error');
      return;
    }

    // 1. Instant local directory check
    if (PINCODE_DIRECTORY[clean]) {
      const info = PINCODE_DIRECTORY[clean];
      setCity(info.city);
      setStateVal(info.state);
      if (info.areaHint && !area) {
        setArea(info.areaHint);
      }
      showToast(`Detected location: ${info.city}, ${info.state}`, 'success');
      return;
    }

    // 2. Dynamic fetch from Pan-India Postal Pincode API
    setIsDetectingPin(true);
    try {
      const res = await fetch(`https://api.postalpincode.in/pincode/${clean}`);
      const data = await res.json();
      if (Array.isArray(data) && data[0]?.Status === 'Success' && Array.isArray(data[0]?.PostOffice) && data[0].PostOffice.length > 0) {
        const po = data[0].PostOffice[0];
        const detectedCity = po.District || po.Block || po.Circle || po.Name;
        const detectedState = po.State;
        const detectedArea = po.Name;

        setCity(detectedCity);
        setStateVal(detectedState);
        if (detectedArea && !area) {
          setArea(detectedArea);
        }
        showToast(`Detected location: ${detectedCity}, ${detectedState}`, 'success');
      } else {
        showToast("We couldn't find this PIN code. Check it, or enter the city and state yourself.", 'info');
      }
    } catch (e) {
      console.warn('[Pincode Lookup Error]:', e);
      showToast("Couldn't look up the PIN code. Enter the city and state yourself.", 'info');
    } finally {
      setIsDetectingPin(false);
    }
  };

  // Open Drawer for Add New
  const handleOpenAdd = () => {
    setEditingAddressId(null);
    setPincode('');
    setName(profileStore.fullName || '');
    setPhone(profileStore.phone || '');
    setFlat('');
    setArea('');
    setLandmark('');
    setCity('');
    setStateVal('');
    setAddressType('Home');
    setIsDefault(addresses.length === 0);
    setFormErrors({});
    setIsDrawerOpen(true);
  };

  // Open Drawer for Edit
  const handleOpenEdit = (addr: Address) => {
    setEditingAddressId(addr.id);
    setPincode(addr.pincode);
    setName(addr.name);
    setPhone(addr.phone);
    setFlat(addr.flat);
    setArea(addr.area);
    setLandmark(addr.landmark || '');
    setCity(addr.city);
    setStateVal(addr.state);
    setAddressType(addr.type);
    setIsDefault(addr.isDefault);
    setFormErrors({});
    setIsDrawerOpen(true);
  };

  // Validate and Save Address
  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};

    if (!pincode.trim() || !/^\d{6}$/.test(pincode.trim())) {
      errors.pincode = 'Enter a 6-digit PIN code.';
    }
    if (!name.trim()) {
      errors.name = 'Enter the name of the person receiving it.';
    }
    const cleanPhone = phone.trim().replace(/\D/g, '');
    if (!cleanPhone || cleanPhone.length !== 10) {
      errors.phone = 'Enter a 10-digit mobile number.';
    }
    if (!flat.trim()) {
      errors.flat = 'Enter the flat, house number or building.';
    }
    if (!area.trim()) {
      errors.area = 'Enter the area, street or village.';
    }
    if (!city.trim()) {
      errors.city = 'Enter the town or city.';
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setFormErrors({});

    if (editingAddressId) {
      // Update existing
      updateAddress(editingAddressId, {
        name: name.trim(),
        phone: cleanPhone,
        pincode: pincode.trim(),
        flat: flat.trim(),
        area: area.trim(),
        landmark: landmark.trim(),
        city: city.trim(),
        state: stateVal,
        type: addressType,
        isDefault,
      });
      showToast('Address saved.', 'success');
    } else {
      // Add new
      addAddress({
        name: name.trim(),
        phone: cleanPhone,
        pincode: pincode.trim(),
        flat: flat.trim(),
        area: area.trim(),
        landmark: landmark.trim(),
        city: city.trim(),
        state: stateVal,
        type: addressType,
        isDefault,
      });
      showToast('Address added.', 'success');
    }

    setIsDrawerOpen(false);
  };

  // Handle Set Default
  const handleSetDefault = (id: string, name: string) => {
    setDefaultAddress(id);
    showToast(`${name}'s address is now your default.`, 'success');
  };

  // Handle Confirm Delete
  const handleConfirmDelete = () => {
    if (!addressToDelete) return;
    deleteAddress(addressToDelete.id);
    showToast(`Address removed from your account.`, 'info');
    setAddressToDelete(null);
  };

  // Esc closes the open form or confirmation.
  useEffect(() => {
    if (!isDrawerOpen && !addressToDelete) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setIsDrawerOpen(false);
      setAddressToDelete(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isDrawerOpen, addressToDelete]);

  // Prevent SSR hydration mismatch
  if (!mounted) {
    return (
      <div className="w-full min-h-[400px] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <CometSpinner className="h-12 w-12" />
          <p className="text-sm text-[#565959]">Loading your addresses…</p>
        </div>
      </div>
    );
  }

  const input = (err?: string) =>
    `w-full rounded-lg border bg-white px-3 py-2 text-sm text-[#0F1111] focus:outline-none focus:ring-1 ${
      err ? 'border-rose-500 focus:ring-rose-500' : 'border-[#D5D9D9] focus:border-[#6A35A8] focus:ring-[#6A35A8]'
    }`;
  const fieldError = (key: string) =>
    formErrors[key] ? (
      <p id={`addr-${key}-error`} className="mt-1 text-xs text-[#B12704]">
        {formErrors[key]}
      </p>
    ) : null;

  return (
    <div className="flex w-full flex-col gap-5 text-[#0F1111]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Addresses</h1>
          <p className="mt-1 text-sm text-[#565959]">Where your orders are delivered. The default one is chosen at checkout.</p>
        </div>
        <button
          type="button"
          onClick={handleOpenAdd}
          className="inline-flex items-center gap-1.5 self-start rounded-full border border-[#FCD200] bg-[#FFD814] px-4 py-2 text-sm font-semibold hover:bg-[#F7CA00] sm:self-auto"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add an address
        </button>
      </div>

      {addresses.length === 0 ? (
        <div className="space-y-3 rounded-xl border border-dashed border-[#D5D9D9] bg-white p-10 text-center">
          <MapPin className="mx-auto h-8 w-8 text-[#8A8F8F]" aria-hidden="true" />
          <h2 className="text-base font-semibold">No addresses yet</h2>
          <p className="mx-auto max-w-sm text-sm text-[#565959]">Add one now and checkout will fill it in for you.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" role="list">
          {addresses.map((addr) => (
            <li
              key={addr.id}
              className={`flex flex-col justify-between rounded-xl border bg-white p-5 ${addr.isDefault ? 'border-[#6A35A8] ring-1 ring-[#6A35A8]' : 'border-[#D5D9D9]'}`}
            >
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#F0F2F2] px-2.5 py-0.5 text-xs font-medium">
                    {addr.type === 'Home' ? <Home className="h-3.5 w-3.5" aria-hidden="true" /> : addr.type === 'Work' ? <Briefcase className="h-3.5 w-3.5" aria-hidden="true" /> : <MapPin className="h-3.5 w-3.5" aria-hidden="true" />}
                    {addr.type}
                  </span>
                  {addr.isDefault && <span className="rounded-full bg-[#6A35A8]/10 px-2.5 py-0.5 text-xs font-semibold text-[#4F2585]">Default</span>}
                </div>
                <p className="font-semibold">{addr.name}</p>
                <p className="text-sm leading-relaxed text-[#565959]">
                  {addr.flat}
                  <br />
                  {addr.area}
                  {addr.landmark && (
                    <>
                      <br />
                      Near {addr.landmark}
                    </>
                  )}
                  <br />
                  {addr.city}, {addr.state} <span className="tabular-nums">{addr.pincode}</span>
                </p>
                <p className="flex items-center gap-1.5 text-sm">
                  <Phone className="h-3.5 w-3.5 text-[#565959]" aria-hidden="true" />
                  <span className="tabular-nums">+91 {addr.phone}</span>
                </p>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[#EAEDED] pt-3 text-sm">
                <button type="button" onClick={() => handleOpenEdit(addr)} className="font-medium text-[#6A35A8] hover:underline">
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => setAddressToDelete(addr)}
                  disabled={addr.isDefault && addresses.length > 1}
                  title={addr.isDefault && addresses.length > 1 ? 'Make another address the default first' : undefined}
                  className="font-medium text-[#6A35A8] hover:underline disabled:cursor-not-allowed disabled:text-[#8A8F8F] disabled:no-underline"
                >
                  Remove
                </button>
                {!addr.isDefault && (
                  <button type="button" onClick={() => handleSetDefault(addr.id, addr.name)} className="font-medium text-[#6A35A8] hover:underline">
                    Make default
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Add / edit */}
      {isDrawerOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50" onClick={() => setIsDrawerOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="address-form-title"
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-lg flex-col overflow-y-auto bg-white shadow-xl"
          >
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#EAEDED] bg-white px-5 py-4">
              <h2 id="address-form-title" className="text-lg font-semibold">
                {editingAddressId ? 'Edit address' : 'Add an address'}
              </h2>
              <button type="button" onClick={() => setIsDrawerOpen(false)} className="rounded-lg p-1 text-[#565959] hover:bg-[#F7F8F8]" aria-label="Close">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="flex flex-1 flex-col gap-4 p-5" noValidate>
              <div>
                <label htmlFor="addr-name" className="mb-1 block text-sm font-semibold">Full name</label>
                <input id="addr-name" type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className={input(formErrors.name)} aria-invalid={Boolean(formErrors.name)} aria-describedby={formErrors.name ? 'addr-name-error' : undefined} />
                {fieldError('name')}
              </div>
              <div>
                <label htmlFor="addr-phone" className="mb-1 block text-sm font-semibold">Mobile number</label>
                <div className="flex">
                  <span className="inline-flex items-center rounded-l-lg border border-r-0 border-[#D5D9D9] bg-[#F7F8F8] px-3 text-sm text-[#565959]">+91</span>
                  <input
                    id="addr-phone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    maxLength={10}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                    className={`${input(formErrors.phone)} rounded-l-none tabular-nums`}
                    aria-invalid={Boolean(formErrors.phone)}
                    aria-describedby={formErrors.phone ? 'addr-phone-error' : 'addr-phone-hint'}
                  />
                </div>
                {formErrors.phone ? fieldError('phone') : <p id="addr-phone-hint" className="mt-1 text-xs text-[#565959]">The courier may call this number.</p>}
              </div>
              <div>
                <label htmlFor="addr-pin" className="mb-1 block text-sm font-semibold">PIN code</label>
                <div className="flex gap-2">
                  <input
                    id="addr-pin"
                    type="text"
                    inputMode="numeric"
                    autoComplete="postal-code"
                    maxLength={6}
                    value={pincode}
                    onChange={(e) => {
                      const val = e.target.value.replace(/\D/g, '');
                      setPincode(val);
                      if (val.length === 6) handleAutoDetectPincode(val);
                    }}
                    className={`${input(formErrors.pincode)} tabular-nums`}
                    aria-invalid={Boolean(formErrors.pincode)}
                    aria-describedby={formErrors.pincode ? 'addr-pincode-error' : 'addr-pin-hint'}
                  />
                  {isDetectingPin && <CometSpinner className="mt-2.5 h-4 w-4" label="Looking up the PIN code" />}
                </div>
                {formErrors.pincode ? fieldError('pincode') : <p id="addr-pin-hint" className="mt-1 text-xs text-[#565959]">We fill in the city and state from it.</p>}
              </div>
              <div>
                <label htmlFor="addr-flat" className="mb-1 block text-sm font-semibold">Flat, house no., building</label>
                <input id="addr-flat" type="text" autoComplete="address-line1" value={flat} onChange={(e) => setFlat(e.target.value)} className={input(formErrors.flat)} aria-invalid={Boolean(formErrors.flat)} />
                {fieldError('flat')}
              </div>
              <div>
                <label htmlFor="addr-area" className="mb-1 block text-sm font-semibold">Area, street, village</label>
                <input id="addr-area" type="text" autoComplete="address-line2" value={area} onChange={(e) => setArea(e.target.value)} className={input(formErrors.area)} aria-invalid={Boolean(formErrors.area)} />
                {fieldError('area')}
              </div>
              <div>
                <label htmlFor="addr-landmark" className="mb-1 block text-sm font-semibold">
                  Landmark <span className="font-normal text-[#565959]">(optional)</span>
                </label>
                <input id="addr-landmark" type="text" value={landmark} onChange={(e) => setLandmark(e.target.value)} placeholder="For example: near the post office" className={input()} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="addr-city" className="mb-1 block text-sm font-semibold">Town or city</label>
                  <input id="addr-city" type="text" autoComplete="address-level2" value={city} onChange={(e) => setCity(e.target.value)} className={input(formErrors.city)} aria-invalid={Boolean(formErrors.city)} />
                  {fieldError('city')}
                </div>
                <div>
                  <label htmlFor="addr-state" className="mb-1 block text-sm font-semibold">State</label>
                  <select id="addr-state" value={stateVal} onChange={(e) => setStateVal(e.target.value)} className={input()}>
                    <option value="">Choose</option>
                    {INDIAN_STATES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <fieldset>
                <legend className="mb-1.5 text-sm font-semibold">Address type</legend>
                <div className="flex gap-2">
                  {(['Home', 'Work', 'Other'] as AddressType[]).map((type) => (
                    <label
                      key={type}
                      className={`flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm ${
                        addressType === type ? 'border-[#6A35A8] bg-[#6A35A8]/5 font-semibold' : 'border-[#D5D9D9] hover:bg-[#F7F8F8]'
                      }`}
                    >
                      <input type="radio" name="addr-type" checked={addressType === type} onChange={() => setAddressType(type)} className="sr-only" />
                      {type}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} className="h-4 w-4 accent-[#6A35A8]" />
                Make this my default address
              </label>

              <div className="mt-auto flex justify-end gap-2 border-t border-[#EAEDED] pt-4">
                <button type="button" onClick={() => setIsDrawerOpen(false)} className="rounded-full border border-[#D5D9D9] bg-white px-4 py-2 text-sm font-semibold hover:bg-[#F7F8F8]">
                  Cancel
                </button>
                <button type="submit" className="rounded-full border border-[#FCD200] bg-[#FFD814] px-5 py-2 text-sm font-semibold hover:bg-[#F7CA00]">
                  {editingAddressId ? 'Save changes' : 'Save address'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Remove */}
      {addressToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setAddressToDelete(null)}>
          <div role="dialog" aria-modal="true" aria-labelledby="remove-address-title" onClick={(e) => e.stopPropagation()} className="w-full max-w-sm space-y-4 rounded-xl border border-[#D5D9D9] bg-white p-5 shadow-xl">
            <h2 id="remove-address-title" className="text-lg font-semibold">Remove this address?</h2>
            <p className="text-sm text-[#565959]">
              {addressToDelete.name}, {addressToDelete.flat}, {addressToDelete.city} <span className="tabular-nums">{addressToDelete.pincode}</span>
            </p>
            <p className="text-sm text-[#565959]">Orders already placed to it are not affected.</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAddressToDelete(null)} className="rounded-full border border-[#D5D9D9] bg-white px-4 py-2 text-sm font-semibold hover:bg-[#F7F8F8]">
                Keep it
              </button>
              <button type="button" onClick={handleConfirmDelete} className="rounded-full bg-[#B12704] px-4 py-2 text-sm font-semibold text-white hover:bg-[#8F1F03]">
                Remove
              </button>
            </div>
          </div>
        </div>
      )}

      {toast.show && (
        <div
          role="status"
          className={`fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-full px-4 py-2.5 text-sm font-medium text-white shadow-lg ${toast.type === 'error' ? 'bg-rose-700' : 'bg-[#0F1111]'}`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
