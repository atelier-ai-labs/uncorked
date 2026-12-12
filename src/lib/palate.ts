import { WineLog } from '../types/database';

/** Minimum logged (non-wishlist) bottles before the dashboard has something meaningful to show. */
export const MIN_BOTTLES_FOR_PALATE = 3;
export const MAX_RADAR_AXES = 6;
/** Bottles rated below this are never recommended as good value, however cheap. */
export const MIN_VALUE_RATING = 3.5;

export interface CountEntry {
  label: string;
  /** How many logged bottles carry this label. */
  bottles: number;
}

export interface ValueEntry {
  log: WineLog;
  rating: number;
  price: number;
  /** Rating points per 10 currency units. */
  score: number;
}

export interface PalateStats {
  bottleCount: number;
  hasEnoughData: boolean;
  topRegions: CountEntry[];
  varietals: CountEntry[];
  bestValue: ValueEntry[];
}

function tally(values: (string | null | undefined)[]): CountEntry[] {
  const counts = new Map<string, number>();
  for (const v of values) {
    const label = v?.trim();
    if (label) counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([label, bottles]) => ({ label, bottles }))
    .sort((a, b) => b.bottles - a.bottles || a.label.localeCompare(b.label));
}

export function computePalateStats(logs: WineLog[]): PalateStats {
  const tasted = logs.filter((l) => l.status !== 'wishlist' && l.wines);

  const topRegions = tally(tasted.map((l) => l.wines.region)).slice(0, 5);
  const varietals = tally(tasted.flatMap((l) => l.wines.varietals ?? [])).slice(
    0,
    MAX_RADAR_AXES
  );

  const bestValue: ValueEntry[] = [];
  for (const log of tasted) {
    const { rating, price_paid: price } = log;
    if (rating == null || price == null || !(price > 0) || !(rating >= MIN_VALUE_RATING)) continue;
    bestValue.push({ log, rating, price, score: (rating / price) * 10 });
  }
  bestValue.sort((a, b) => b.score - a.score || b.rating - a.rating);

  return {
    bottleCount: tasted.length,
    hasEnoughData: tasted.length >= MIN_BOTTLES_FOR_PALATE,
    topRegions,
    varietals,
    bestValue: bestValue.slice(0, 5),
  };
}
