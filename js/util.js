// Small helpers shared across the app: money, dates, ids, escaping.

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

/** Format integer cents as USD, e.g. 123456 -> "$1,234.56". */
export const money = (cents) => usd.format((cents || 0) / 100);

/**
 * Parse a user-typed dollar amount into integer cents.
 * Accepts "12", "12.5", "$1,234.56". Returns NaN when invalid.
 */
export function parseMoney(value) {
  const s = String(value ?? '').replace(/[$,\s]/g, '');
  if (!/^\d+(\.\d{0,2})?$|^\.\d{1,2}$/.test(s)) return NaN;
  return Math.round(parseFloat(s) * 100);
}

/** Cents -> plain input text, e.g. 1500 -> "15.00". Empty for 0/undefined when blankZero. */
export function centsToInput(cents, blankZero = false) {
  if (!cents && blankZero) return '';
  return ((cents || 0) / 100).toFixed(2);
}

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

export function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export const isHexColor = (c) => typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c);

/* ---------- Dates (all local time, stored as strings) ---------- */

export const pad = (n) => String(n).padStart(2, '0');

/** Today as "YYYY-MM-DD" in local time. */
export function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Current month as "YYYY-MM". */
export const currentMonth = () => todayStr().slice(0, 7);

export function addMonths(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

/** Number of months from a to b ("YYYY-MM"). */
export function monthDiff(a, b) {
  const [ay, am] = a.split('-').map(Number);
  const [by, bm] = b.split('-').map(Number);
  return (by - ay) * 12 + (bm - am);
}

export function monthLabel(ym, short = false) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', {
    month: short ? 'short' : 'long', year: 'numeric',
  });
}

export function daysInMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

/** "YYYY-MM-DD" -> "Mon, Dec 7" (adds year when not in the current year). */
export function dateLabel(ds) {
  const [y, m, d] = ds.split('-').map(Number);
  const opts = { weekday: 'short', month: 'short', day: 'numeric' };
  if (y !== new Date().getFullYear()) opts.year = 'numeric';
  return new Date(y, m - 1, d).toLocaleDateString('en-US', opts);
}

export const isDateStr = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
export const isMonthStr = (s) => typeof s === 'string' && /^\d{4}-\d{2}$/.test(s);
