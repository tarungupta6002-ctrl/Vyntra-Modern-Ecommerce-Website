'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useEscapeKey } from '@/hooks/use-escape-key';

export interface LightboxImage {
  id: string;
  src: string;
  alt: string;
}

const ZOOM_STEPS = [1, 1.5, 2, 3, 4];

/**
 * Full-screen photo viewer: large photo, zoom in / out (buttons, double-click, mouse wheel),
 * drag to look around a zoomed photo, arrow keys and thumbnails to switch photos, Esc to close.
 */
export function ImageLightbox({
  images,
  startIndex,
  title,
  onClose,
}: {
  images: LightboxImage[];
  startIndex: number;
  title: string;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(Math.min(Math.max(startIndex, 0), images.length - 1));
  const [zoomStep, setZoomStep] = useState(0);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const drag = useRef<{ startX: number; startY: number; baseX: number; baseY: number } | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const lastWheel = useRef(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const zoom = ZOOM_STEPS[zoomStep];
  const current = images[index];

  useEscapeKey(true, onClose);

  // Lock page scroll and keep focus inside the viewer while it is open.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();
    return () => {
      document.body.style.overflow = overflow;
      before?.focus?.();
    };
  }, []);

  const resetView = () => {
    setZoomStep(0);
    setOffset({ x: 0, y: 0 });
  };

  const go = useCallback(
    (dir: 1 | -1) => {
      setIndex((i) => (i + dir + images.length) % images.length);
      setZoomStep(0);
      setOffset({ x: 0, y: 0 });
    },
    [images.length]
  );

  // Functional update so quick repeated clicks each count.
  const zoomBy = (delta: number) => {
    setZoomStep((s) => {
      const next = Math.min(Math.max(s + delta, 0), ZOOM_STEPS.length - 1);
      if (next === 0) setOffset({ x: 0, y: 0 });
      return next;
    });
  };

  // Keep a dragged photo from sliding fully out of view.
  const clampOffset = (x: number, y: number, z = zoom) => {
    const el = stageRef.current;
    if (!el || z <= 1) return { x: 0, y: 0 };
    const maxX = ((z - 1) * el.clientWidth) / 2;
    const maxY = ((z - 1) * el.clientHeight) / 2;
    return { x: Math.min(maxX, Math.max(-maxX, x)), y: Math.min(maxY, Math.max(-maxY, y)) };
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === '+' || e.key === '=') zoomBy(1);
      else if (e.key === '-') zoomBy(-1);
      else if (e.key === 'Tab') {
        // Keep keyboard focus inside the dialog.
        const root = stageRef.current?.closest('[role="dialog"]');
        const items = root ? Array.from(root.querySelectorAll<HTMLElement>('button:not([disabled])')) : [];
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  if (!current) return null;

  return (
    <div
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`Photos of ${title}`}
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/60 p-0 outline-none sm:p-6"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flex h-full w-full max-w-[1400px] flex-col overflow-hidden bg-white text-[#0F1111] shadow-2xl sm:h-[90vh] sm:rounded-2xl lg:flex-row">
        {/* Stage */}
        <div className="relative flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-[#E3DDEA] px-4 py-3 lg:hidden">
            <p className="truncate text-sm font-semibold">{title}</p>
            <button type="button" onClick={onClose} aria-label="Close photos" className="rounded-full p-2 hover:bg-[#F6F3F9]">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div
            ref={stageRef}
            className={`relative min-h-0 flex-1 touch-none select-none overflow-hidden bg-white ${zoom > 1 ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'}`}
            onDoubleClick={() => (zoom > 1 ? resetView() : zoomBy(2))}
            onWheel={(e) => {
              // Trackpads send many small wheel events: one zoom step per gesture.
              const now = Date.now();
              if (now - lastWheel.current < 180) return;
              lastWheel.current = now;
              if (e.deltaY < 0) zoomBy(1);
              else if (e.deltaY > 0) zoomBy(-1);
            }}
            onPointerDown={(e) => {
              if (zoom <= 1) return;
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              drag.current = { startX: e.clientX, startY: e.clientY, baseX: offset.x, baseY: offset.y };
            }}
            onPointerMove={(e) => {
              if (!drag.current) return;
              setOffset(clampOffset(drag.current.baseX + e.clientX - drag.current.startX, drag.current.baseY + e.clientY - drag.current.startY));
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
          >
            <div className="flex h-full w-full items-center justify-center p-4 sm:p-8">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                key={current.src}
                src={current.src}
                alt={current.alt}
                draggable={false}
                className="max-h-full max-w-full object-contain transition-transform duration-150 ease-out motion-reduce:transition-none"
                style={{ transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})` }}
              />
            </div>

            {images.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => go(-1)}
                  onDoubleClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => e.stopPropagation()}
                  aria-label="Previous photo"
                  className="absolute left-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/95 shadow-md ring-1 ring-black/10 hover:bg-white"
                >
                  <ChevronLeft className="h-6 w-6" />
                </button>
                <button
                  type="button"
                  onClick={() => go(1)}
                  onDoubleClick={(e) => e.stopPropagation()}
                  onPointerDown={(e) => e.stopPropagation()}
                  aria-label="Next photo"
                  className="absolute right-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/95 shadow-md ring-1 ring-black/10 hover:bg-white"
                >
                  <ChevronRight className="h-6 w-6" />
                </button>
              </>
            )}

            <div
              className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-white/95 p-1 shadow-md ring-1 ring-black/10"
              onDoubleClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => zoomBy(-1)}
                disabled={zoomStep === 0}
                aria-label="Zoom out"
                className="grid h-9 w-9 place-items-center rounded-full hover:bg-[#F6F3F9] disabled:opacity-40"
              >
                <ZoomOut className="h-5 w-5" />
              </button>
              <span className="min-w-[3.25rem] text-center text-xs font-semibold tabular-nums" aria-live="polite">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => zoomBy(1)}
                disabled={zoomStep === ZOOM_STEPS.length - 1}
                aria-label="Zoom in"
                className="grid h-9 w-9 place-items-center rounded-full hover:bg-[#F6F3F9] disabled:opacity-40"
              >
                <ZoomIn className="h-5 w-5" />
              </button>
            </div>

            <span className="absolute left-3 top-3 rounded-full bg-white/95 px-2.5 py-1 text-xs font-semibold tabular-nums shadow-sm ring-1 ring-black/10">
              {index + 1} / {images.length}
            </span>
          </div>
        </div>

        {/* Side panel: title and every photo */}
        <aside className="shrink-0 border-t border-[#E3DDEA] p-4 lg:w-[340px] lg:border-l lg:border-t-0 lg:p-6">
          <div className="hidden items-start justify-between gap-3 lg:flex">
            <p className="line-clamp-4 text-base font-medium leading-snug">{title}</p>
            <button type="button" onClick={onClose} aria-label="Close photos" className="-mr-2 -mt-1 shrink-0 rounded-full p-2 hover:bg-[#F6F3F9]">
              <X className="h-5 w-5" />
            </button>
          </div>
          <ul className="flex gap-2 overflow-x-auto lg:mt-5 lg:grid lg:grid-cols-4 lg:overflow-visible" aria-label="All photos">
            {images.map((img, i) => (
              <li key={img.id} className="shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setIndex(i);
                    resetView();
                  }}
                  aria-label={`Photo ${i + 1} of ${images.length}`}
                  aria-current={i === index ? 'true' : undefined}
                  className={`block h-16 w-16 overflow-hidden rounded-lg bg-white ring-1 transition lg:h-auto lg:w-full lg:aspect-square ${
                    i === index ? 'ring-2 ring-[#6A35A8]' : 'ring-[#E3DDEA] opacity-80 hover:opacity-100'
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img.src} alt="" className="h-full w-full object-contain p-1" />
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-4 hidden text-xs text-[#565959] lg:block">
            Double-click or scroll to zoom. Drag to look around a zoomed photo. Use the arrow keys to change photos.
          </p>
        </aside>
      </div>
    </div>
  );
}
