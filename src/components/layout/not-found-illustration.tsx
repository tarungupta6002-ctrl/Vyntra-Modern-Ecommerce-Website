/**
 * Decorative 404 illustration: an open, empty parcel, a magnifying glass with a question mark and a
 * "404" price tag with the brand's yellow tag hole. Original artwork, drawn in the Vyntra palette.
 */
export function NotFoundIllustration({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 440 380" className={className} role="presentation" aria-hidden="true" focusable="false">
      {/* Soft background shapes */}
      <circle cx="232" cy="190" r="150" className="fill-[#EEE6F7] dark:fill-[#241C31]" />
      <circle cx="96" cy="96" r="34" className="fill-[#E2D5F1] dark:fill-[#2E2440]" />
      <circle cx="380" cy="292" r="26" className="fill-[#E2D5F1] dark:fill-[#2E2440]" />
      <circle cx="372" cy="78" r="7" fill="#FFD814" />
      <circle cx="58" cy="250" r="5" fill="#FFD814" />
      <circle cx="404" cy="168" r="4" className="fill-[#C9B3E6] dark:fill-[#4A3A66]" />

      {/* Floor shadow */}
      <ellipse cx="226" cy="326" rx="150" ry="14" className="fill-[#DCCDEE] dark:fill-[#1A1424]" />

      {/* Open parcel: back flaps */}
      <path d="M150 196 L120 150 L214 150 L226 196 Z" fill="#C79A63" />
      <path d="M226 196 L238 150 L330 150 L302 196 Z" fill="#B9894F" />
      {/* Inside of the box (empty) */}
      <path d="M150 196 L226 176 L302 196 L226 216 Z" fill="#7C5630" />
      {/* Front faces */}
      <path d="M150 196 L226 216 L226 318 L150 296 Z" fill="#D9AE77" />
      <path d="M226 216 L302 196 L302 296 L226 318 Z" fill="#C79A63" />
      {/* Front flaps folded open */}
      <path d="M150 196 L226 216 L196 246 L118 224 Z" fill="#E4BD8A" />
      <path d="M226 216 L302 196 L336 222 L258 246 Z" fill="#D2A56C" />
      {/* Tape and label */}
      <path d="M180 230 L196 234 L196 302 L180 298 Z" fill="#EFD3A8" opacity="0.8" />
      <rect x="244" y="250" width="40" height="24" rx="3" transform="rotate(-15 264 262)" fill="#FFFFFF" opacity="0.9" />
      <path d="M250 262 L278 255 M251 268 L272 263" stroke="#C9B3E6" strokeWidth="3" strokeLinecap="round" transform="rotate(-15 264 262)" />

      {/* Price tag hanging from the open flap */}
      <path d="M122 150 C108 170 104 190 112 214" fill="none" strokeWidth="2" strokeDasharray="4 4" className="stroke-[#3B1F5C] dark:stroke-[#B28AE6]" />
      <g transform="rotate(-14 96 252)">
        <path d="M70 222 L118 222 L132 252 L118 282 L70 282 Z" className="fill-[#3B1F5C] dark:fill-[#6A35A8]" />
        <circle cx="116" cy="252" r="5.5" fill="#FFD814" />
        <text x="90" y="260" textAnchor="middle" fontFamily="var(--font-anek), Arial, sans-serif" fontWeight="700" fontSize="21" fill="#FFFFFF" className="dark:fill-[#2C1745]">
          404
        </text>
      </g>

      {/* Magnifying glass with a question mark */}
      <g transform="rotate(18 352 214)">
        <rect x="344" y="248" width="16" height="70" rx="8" className="fill-[#3B1F5C] dark:fill-[#B28AE6]" />
        <circle cx="352" cy="214" r="44" strokeWidth="10" className="fill-white stroke-[#3B1F5C] dark:fill-[#1D1726] dark:stroke-[#B28AE6]" />
        <path
          d="M340 202 C340 190 364 188 364 203 C364 213 352 213 352 224"
          fill="none"
          strokeWidth="7"
          className="stroke-[#6A35A8] dark:stroke-[#D9C8F0]"
          strokeLinecap="round"
        />
        <circle cx="352" cy="238" r="4.5" className="fill-[#6A35A8] dark:fill-[#D9C8F0]" />
      </g>

      {/* A little sparkle above the empty box */}
      <path d="M226 118 L230 132 L244 136 L230 140 L226 154 L222 140 L208 136 L222 132 Z" fill="#FFD814" />
    </svg>
  );
}
