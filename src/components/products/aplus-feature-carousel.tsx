'use client';

import React, { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { APlusModule, cleanAplusText } from '@/types/aplus';

/**
 * Feature carousel (brand content): a row of tabs, and for each tab a large photo with a heading and
 * short text. Changes only when the shopper picks a tab, uses the arrows, swipes or presses ← →.
 */
export function AplusFeatureCarousel({ mod }: { mod: APlusModule }) {
  const slides = (mod.cards || [])
    .filter((c) => Boolean(c.imageUrl?.trim()))
    .map((c) => ({
      id: c.id,
      tab: cleanAplusText(c.label) || cleanAplusText(c.title) || 'Feature',
      heading: cleanAplusText(c.title),
      text: cleanAplusText(c.description),
      imageUrl: c.imageUrl!.trim(),
      alt: c.altText || cleanAplusText(c.title) || cleanAplusText(c.label) || 'Product feature',
    }));
  const [active, setActive] = useState(0);
  const touchX = useRef<number | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const heading = cleanAplusText(mod.title);

  if (slides.length === 0) return null;
  const current = slides[Math.min(active, slides.length - 1)];
  const go = (i: number) => setActive((i + slides.length) % slides.length);
  const focusTab = (i: number) => {
    const next = (i + slides.length) % slides.length;
    go(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <section className="space-y-3" aria-label={heading || 'Features'}>
      {heading && <h3 className="text-xl font-semibold tracking-tight text-[#0F1111]">{heading}</h3>}
      <div className="overflow-hidden rounded-2xl bg-[#1C1626] text-white shadow-sm">
        {slides.length > 1 && (
          <div role="tablist" aria-label={heading || 'Features'} className="flex overflow-x-auto no-scrollbar">
            {slides.map((s, i) => (
              <button
                key={s.id}
                ref={(el) => {
                  tabRefs.current[i] = el;
                }}
                type="button"
                role="tab"
                id={`${mod.id}-tab-${i}`}
                aria-selected={i === active}
                aria-controls={`${mod.id}-panel`}
                tabIndex={i === active ? 0 : -1}
                onClick={() => go(i)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight') focusTab(i + 1);
                  else if (e.key === 'ArrowLeft') focusTab(i - 1);
                }}
                className={`relative shrink-0 flex-1 whitespace-nowrap px-5 py-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white ${
                  i === active ? 'text-white' : 'text-white/60 hover:text-white'
                }`}
              >
                {s.tab}
                {i === active && <span className="absolute inset-x-5 bottom-2 h-0.5 rounded-full bg-white" aria-hidden="true" />}
              </button>
            ))}
          </div>
        )}

        <div
          id={`${mod.id}-panel`}
          role={slides.length > 1 ? 'tabpanel' : undefined}
          aria-labelledby={slides.length > 1 ? `${mod.id}-tab-${active}` : undefined}
          className="relative"
          onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
          onTouchEnd={(e) => {
            if (touchX.current === null) return;
            const dx = e.changedTouches[0].clientX - touchX.current;
            touchX.current = null;
            if (Math.abs(dx) > 40) go(active + (dx < 0 ? 1 : -1));
          }}
        >
          <div className="relative aspect-[4/3] w-full sm:aspect-[16/7]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img key={current.imageUrl} src={current.imageUrl} alt={current.alt} loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
            {(current.heading || current.text) && (
              <div className="absolute inset-0 hidden bg-gradient-to-r from-black/65 via-black/35 to-transparent sm:block" aria-hidden="true" />
            )}
            {(current.heading || current.text) && (
              <div className="absolute inset-y-0 left-0 hidden max-w-md flex-col justify-center gap-3 p-10 sm:flex lg:p-14">
                {current.heading && <p className="text-3xl font-semibold leading-tight lg:text-4xl">{current.heading}</p>}
                {current.text && <p className="text-base leading-relaxed text-white/90 lg:text-lg">{current.text}</p>}
              </div>
            )}
            {slides.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => go(active - 1)}
                  aria-label="Previous feature"
                  className="absolute left-3 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-black/40 text-white backdrop-blur-sm hover:bg-black/60"
                >
                  <ChevronLeft className="h-6 w-6" />
                </button>
                <button
                  type="button"
                  onClick={() => go(active + 1)}
                  aria-label="Next feature"
                  className="absolute right-3 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-black/40 text-white backdrop-blur-sm hover:bg-black/60"
                >
                  <ChevronRight className="h-6 w-6" />
                </button>
              </>
            )}
          </div>
          {/* Small screens: text under the photo */}
          {(current.heading || current.text) && (
            <div className="space-y-1.5 p-5 sm:hidden">
              {current.heading && <p className="text-xl font-semibold leading-tight">{current.heading}</p>}
              {current.text && <p className="text-sm leading-relaxed text-white/85">{current.text}</p>}
            </div>
          )}
          {slides.length > 1 && (
            <p className="sr-only" aria-live="polite">
              Feature {active + 1} of {slides.length}: {current.tab}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
