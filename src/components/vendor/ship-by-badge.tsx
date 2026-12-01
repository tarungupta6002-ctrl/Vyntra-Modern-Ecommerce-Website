import { Clock } from 'lucide-react';

/** "Ship by 3 Dec" for an order still to be sent; amber on the day, red once late. */
export function ShipByBadge({ shipBy, state }: { shipBy: string | null | undefined; state: string | null | undefined }) {
  if (!shipBy || !state) return null;
  const day = new Date(shipBy).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
  const tone =
    state === 'late'
      ? 'bg-rose-50 text-[#B12704] ring-rose-200'
      : state === 'due-today'
      ? 'bg-amber-50 text-amber-800 ring-amber-200'
      : 'bg-[#F4EEFA] text-[#3B1F5C] ring-[#E3DDEA]';
  const text = state === 'late' ? `Late: ship by was ${day}` : state === 'due-today' ? 'Ship today' : `Ship by ${day}`;
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${tone}`}>
      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
      {text}
    </span>
  );
}
