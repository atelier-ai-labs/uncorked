export type DrinkingWindowStatus =
  | 'in_window' // currently inside the window
  | 'opening_soon' // window opens within ENTERING_YEARS
  | 'aging' // window opens further out: meant for long aging
  | 'past' // window has closed
  | 'unknown';

export const ENTERING_YEARS = 1;

/** Words that mean the window is already open and only its end year is given. */
const ALREADY_OPEN = /\b(now|by|until|till|before|through|thru|to)\b/i;

/** Parses free-text windows like "2024-2029", "2030–2040", "2026+" or "after 2028". */
export function parseDrinkingWindow(
  text: string | null | undefined
): { start: number; end: number | null } | null {
  if (!text) return null;
  const years = (text.match(/\b(?:19|20|21)\d{2}\b/g) || []).map(Number);
  if (years.length === 0) return null;
  if (years.length === 1 && ALREADY_OPEN.test(text)) {
    // "Now - 2030", "Drink by 2030", "Until 2030": already open, closes that year.
    return { start: -Infinity, end: years[0] };
  }
  const start = Math.min(...years);
  const end = years.length > 1 ? Math.max(...years) : null;
  return { start, end };
}

export function getDrinkingWindowStatus(
  text: string | null | undefined,
  now: Date = new Date()
): DrinkingWindowStatus {
  const win = parseDrinkingWindow(text);
  if (!win) return 'unknown';
  const year = now.getFullYear();
  if (year < win.start) {
    return win.start - year <= ENTERING_YEARS ? 'opening_soon' : 'aging';
  }
  if (win.end != null && year > win.end) return 'past';
  return 'in_window';
}
