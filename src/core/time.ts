import { DAY_CUTOFF_HOUR } from './xp.ts';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Today in local time, respecting the 04:00 cutoff. */
export function todayKey(now = new Date(), cutoffHour = DAY_CUTOFF_HOUR): string {
  const shifted = new Date(now.getTime() - cutoffHour * 3_600_000);
  const year = shifted.getFullYear();
  const month = String(shifted.getMonth() + 1).padStart(2, '0');
  const day = String(shifted.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isDayKey(value: string): boolean {
  return DAY_RE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
}

export function addDays(day: string, offset: number): string {
  if (!isDayKey(day)) throw new Error(`Invalid day key: ${day}`);
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

/** Inclusive range of day keys. */
export function dayRange(start: string, end: string): string[] {
  const days: string[] = [];
  let cursor = start;
  let guard = 0;
  while (cursor <= end) {
    days.push(cursor);
    cursor = addDays(cursor, 1);
    if (++guard > 10_000) throw new Error('dayRange is too large');
  }
  return days;
}

/** Monday-based week start for a day key. */
export function startOfWeek(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid day key: ${day}`);
  const offset = (date.getUTCDay() + 6) % 7;
  return addDays(day, -offset);
}

/** ISO timestamp with the local offset, e.g. 2026-11-30T19:30:00+05:00 */
export function localIso(now = new Date()): string {
  const offsetMinutes = -now.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absolute = Math.abs(offsetMinutes);
  const hours = String(Math.floor(absolute / 60)).padStart(2, '0');
  const minutes = String(absolute % 60).padStart(2, '0');
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return `${local.toISOString().slice(0, 19)}${sign}${hours}:${minutes}`;
}
