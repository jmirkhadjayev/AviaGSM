// Kirish urinishlarini cheklash: 15 daqiqada 5 ta xato -> 15 daqiqa blok (bitta server jarayoni uchun xotirada)
const WINDOW = 15 * 60_000;
const MAX = 5;
const hits = new Map<string, number[]>();

export function isBlocked(key: string): number {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < WINDOW);
  hits.set(key, list);
  return list.length >= MAX ? Math.ceil((list[0] + WINDOW - now) / 60_000) : 0;
}

export const fail = (key: string) => hits.set(key, [...(hits.get(key) ?? []), Date.now()]);
export const reset = (key: string) => hits.delete(key);
