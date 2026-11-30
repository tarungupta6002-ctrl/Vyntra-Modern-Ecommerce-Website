import React from 'react';
import Link from 'next/link';

interface BrandLogoProps {
  className?: string;
  /** Kept for older callers; the logo no longer has a tagline. */
  showTagline?: boolean;
  /** "light" for dark backgrounds (white wordmark), "dark" for light backgrounds (plum wordmark). */
  variant?: 'light' | 'dark';
  asLink?: boolean;
  href?: string;
}

const PLUM = '#3B1F5C';
const YELLOW = '#FFD814';

/**
 * Vyntra logo: a round "v" monogram (the yellow dot is the hole of a shopping tag) and the
 * lowercase wordmark "vyntra" ending in the same dot.
 */
export function BrandLogo({ className = 'h-9 w-auto', variant = 'light', asLink = true, href = '/' }: BrandLogoProps) {
  const onDark = variant === 'light';
  const circle = onDark ? '#FFFFFF' : PLUM;
  const mark = onDark ? PLUM : '#FFFFFF';
  const word = onDark ? '#FFFFFF' : PLUM;

  const svg = (
    <svg viewBox="0 0 372 100" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} role="img" aria-label="Vyntra">
      {/* Monogram */}
      <circle cx="50" cy="50" r="46" fill={circle} />
      <path d="M31 33 L50 70 L69 33" stroke={mark} strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="72.5" cy="27.5" r="6.5" fill={YELLOW} />
      {/* Wordmark: fixed length so it looks the same whatever font the browser picks */}
      <text
        x="114"
        y="71"
        fontFamily="var(--font-anek), 'Segoe UI', Arial, sans-serif"
        fontWeight="700"
        fontSize="66"
        letterSpacing="-1"
        textLength="228"
        lengthAdjust="spacingAndGlyphs"
        fill={word}
        data-logo-word={variant}
      >
        vyntra
      </text>
      <circle cx="355" cy="64" r="7.5" fill={YELLOW} />
    </svg>
  );

  if (!asLink) return <span className="inline-flex select-none items-center">{svg}</span>;
  return (
    <Link href={href} className="inline-flex select-none items-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FFD814]">
      {svg}
    </Link>
  );
}
