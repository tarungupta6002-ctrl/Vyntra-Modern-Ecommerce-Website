/**
 * Reads a stock count from a form value. Returns null when nothing usable was sent (missing,
 * empty or not a number), so callers can tell "0 in stock" apart from "not provided".
 */
export function parseStockInput(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = typeof value === 'number' ? value : parseInt(String(value), 10);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.floor(n));
}
