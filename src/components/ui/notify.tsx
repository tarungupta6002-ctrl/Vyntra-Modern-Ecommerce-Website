'use client';

import React, { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { useEscapeKey } from '@/hooks/use-escape-key';

/*
 * In-page replacements for the browser's alert() and confirm() popups:
 *   notify('Saved.', 'success')            -> a small message at the bottom of the screen
 *   if (!(await askConfirm({ ... }))) return; -> a dialog inside the page
 * <NotifyHost /> is mounted once in the root layout.
 */

type Tone = 'error' | 'success' | 'info';

interface Toast {
  id: number;
  message: string;
  tone: Tone;
}

interface ConfirmRequest {
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel: string;
  danger: boolean;
  resolve: (ok: boolean) => void;
}

interface NotifyState {
  toasts: Toast[];
  confirm: ConfirmRequest | null;
}

const useNotifyStore = create<NotifyState>(() => ({ toasts: [], confirm: null }));

let nextId = 1;

/** Shows a short message. Errors stay longer than other messages. */
export function notify(message: string, tone: Tone = 'error') {
  const id = nextId++;
  useNotifyStore.setState((s) => ({ toasts: [...s.toasts.slice(-2), { id, message, tone }] }));
  setTimeout(() => dismissToast(id), tone === 'error' ? 7000 : 4000);
}

function dismissToast(id: number) {
  useNotifyStore.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
}

/** Asks the person to confirm inside the page. Resolves true when they confirm. */
export function askConfirm(opts: {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}): Promise<boolean> {
  return new Promise((resolve) => {
    // A second request replaces an open one; the open one counts as cancelled.
    useNotifyStore.getState().confirm?.resolve(false);
    useNotifyStore.setState({
      confirm: {
        title: opts.title,
        message: opts.message,
        confirmLabel: opts.confirmLabel || 'Confirm',
        cancelLabel: opts.cancelLabel || 'Cancel',
        danger: !!opts.danger,
        resolve,
      },
    });
  });
}

function closeConfirm(ok: boolean) {
  const current = useNotifyStore.getState().confirm;
  if (!current) return;
  useNotifyStore.setState({ confirm: null });
  current.resolve(ok);
}

const toneStyle: Record<Tone, string> = {
  error: 'border-rose-200 bg-rose-50 text-rose-950',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-950',
  info: 'border-[#D5D9D9] bg-white text-[#0F1111]',
};

export function NotifyHost() {
  const toasts = useNotifyStore((s) => s.toasts);
  const confirm = useNotifyStore((s) => s.confirm);
  const confirmButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);

  useEscapeKey(!!confirm, () => closeConfirm(false));

  useEffect(() => {
    if (confirm) {
      returnFocus.current = document.activeElement as HTMLElement | null;
      confirmButton.current?.focus();
    } else if (returnFocus.current) {
      returnFocus.current.focus?.();
      returnFocus.current = null;
    }
  }, [confirm]);

  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[200] flex flex-col items-center gap-2 px-4 print:hidden" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto flex w-full max-w-md items-start gap-2 rounded-xl border px-4 py-3 text-sm shadow-lg ${toneStyle[t.tone]}`}
          >
            {t.tone === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <p className="flex-1 leading-relaxed">{t.message}</p>
            <button type="button" onClick={() => dismissToast(t.id)} aria-label="Dismiss" className="rounded p-0.5 opacity-70 hover:opacity-100">
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>

      {confirm && (
        <div className="fixed inset-0 z-[210] flex items-center justify-center bg-black/40 p-4 print:hidden" onMouseDown={(e) => e.target === e.currentTarget && closeConfirm(false)}>
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="notify-confirm-title"
            aria-describedby={confirm.message ? 'notify-confirm-message' : undefined}
            className="w-full max-w-sm rounded-2xl bg-white p-5 text-[#0F1111] shadow-xl"
          >
            <h2 id="notify-confirm-title" className="text-base font-bold">
              {confirm.title}
            </h2>
            {confirm.message && (
              <p id="notify-confirm-message" className="mt-1.5 text-sm leading-relaxed text-[#565959]">
                {confirm.message}
              </p>
            )}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => closeConfirm(false)}
                className="rounded-full border border-[#D5D9D9] bg-white px-4 py-2 text-sm font-semibold hover:bg-[#F7F8F8]"
              >
                {confirm.cancelLabel}
              </button>
              <button
                ref={confirmButton}
                type="button"
                onClick={() => closeConfirm(true)}
                className={
                  confirm.danger
                    ? 'rounded-full bg-[#B12704] px-4 py-2 text-sm font-semibold text-white hover:bg-[#8F1F03]'
                    : 'rounded-full border border-[#FCD200] bg-[#FFD814] px-4 py-2 text-sm font-semibold text-[#0F1111] hover:bg-[#F7CA00]'
                }
              >
                {confirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
