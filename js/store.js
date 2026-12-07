// In-memory copy of the data plus all the budgeting logic.
// Every change is written to IndexedDB first, then mirrored here.

import * as db from './db.js';
import {
  uid, pad, addMonths, daysInMonth, isHexColor, isDateStr, isMonthStr,
} from './util.js';

export const SCHEMA_VERSION = 1;

/** All data, loaded once at startup. Amounts are integer cents. */
export const S = {
  categories: [],   // {id, name, color, budget, order}
  transactions: [], // {id, amount, categoryId|null, date, note, recurringId?, recurringMonth?, createdAt}
  income: [],       // {id, amount, source, date, note, createdAt}
  recurring: [],    // {id, start, end|null, versions:[{from, name, amount, categoryId|null, day}], createdAt}
  goals: [],        // {id, name, target, monthly, saved, createdAt}
};

export const PALETTE = [
  '#5b8def', '#f2b84b', '#3ecf8e', '#f0784b', '#e25c9b', '#9b7bf2', '#2bc4c4',
  '#ef5350', '#8bc34a', '#ffca28', '#26a69a', '#7e57c2', '#78909c', '#ff8a65',
];

const DEFAULT_CATEGORIES = [
  ['Rent', '#5b8def'], ['Utilities', '#f2b84b'], ['Groceries', '#3ecf8e'], ['Gas', '#f0784b'],
  ['Eating Out', '#e25c9b'], ['Subscriptions', '#9b7bf2'], ['Savings', '#2bc4c4'],
];

const defaultCategories = () =>
  DEFAULT_CATEGORIES.map(([name, color], order) => ({ id: uid(), name, color, budget: 0, order }));

const sortCats = () => S.categories.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

export async function init() {
  if (!(await db.getMeta('seeded'))) {
    const existing = await db.getAll('categories');
    await db.write(['categories', 'meta'], (s) => {
      if (!existing.length) for (const c of defaultCategories()) s.categories.put(c);
      s.meta.put({ key: 'seeded', value: true });
    });
  }
  await reload();
}

async function reload() {
  for (const name of db.STORES) S[name] = await db.getAll(name);
  sortCats();
}

function upsert(list, obj) {
  const i = list.findIndex((x) => x.id === obj.id);
  if (i >= 0) list[i] = obj; else list.push(obj);
}

async function save(store, obj) {
  await db.put(store, obj);
  upsert(S[store], obj);
  if (store === 'categories') sortCats();
  return obj;
}

async function remove(store, id) {
  await db.del(store, id);
  S[store] = S[store].filter((x) => x.id !== id);
}

/* ---------- Categories ---------- */

export const UNCATEGORIZED = { id: null, name: 'Uncategorized', color: '#6b7280', budget: 0 };

export const catById = (id) => S.categories.find((c) => c.id === id) || UNCATEGORIZED;

export function saveCategory(fields, id) {
  const existing = id && S.categories.find((c) => c.id === id);
  const order = existing ? existing.order : Math.max(-1, ...S.categories.map((c) => c.order)) + 1;
  return save('categories', { ...existing, ...fields, id: id || uid(), order });
}

export function categoryUsage(id) {
  return {
    transactions: S.transactions.filter((t) => t.categoryId === id).length,
    recurring: S.recurring.filter((r) => r.versions.some((v) => v.categoryId === id)).length,
  };
}

/** Delete a category. Its transactions and recurring items become Uncategorized. */
export async function deleteCategory(id) {
  const txs = S.transactions.filter((t) => t.categoryId === id).map((t) => ({ ...t, categoryId: null }));
  const recs = S.recurring
    .filter((r) => r.versions.some((v) => v.categoryId === id))
    .map((r) => ({ ...r, versions: r.versions.map((v) => (v.categoryId === id ? { ...v, categoryId: null } : v)) }));
  await db.write(['categories', 'transactions', 'recurring'], (s) => {
    s.categories.delete(id);
    txs.forEach((t) => s.transactions.put(t));
    recs.forEach((r) => s.recurring.put(r));
  });
  S.categories = S.categories.filter((c) => c.id !== id);
  txs.forEach((t) => upsert(S.transactions, t));
  recs.forEach((r) => upsert(S.recurring, r));
}

/* ---------- Transactions & income ---------- */

export function saveTransaction(fields, id) {
  const existing = id && S.transactions.find((t) => t.id === id);
  return save('transactions', { createdAt: Date.now(), ...existing, ...fields, id: id || uid() });
}
export const deleteTransaction = (id) => remove('transactions', id);

export function saveIncome(fields, id) {
  const existing = id && S.income.find((t) => t.id === id);
  return save('income', { createdAt: Date.now(), ...existing, ...fields, id: id || uid() });
}
export const deleteIncome = (id) => remove('income', id);

const byDateDesc = (a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0);

export const monthTransactions = (ym) => S.transactions.filter((t) => t.date.startsWith(ym)).sort(byDateDesc);
export const monthIncome = (ym) => S.income.filter((t) => t.date.startsWith(ym)).sort(byDateDesc);

/* ---------- Recurring ---------- */
// A recurring item keeps a list of versions. Each version applies from its
// `from` month until the next version starts, so editing in one month never
// rewrites earlier months.

/** The version of a recurring item in effect for a month, or null if it isn't active then. */
export function recurringVersion(item, ym) {
  if (ym < item.start || (item.end && ym > item.end)) return null;
  let found = null;
  for (const v of item.versions) if (v.from <= ym && (!found || v.from > found.from)) found = v;
  return found;
}

export const recurringPayment = (id, ym) =>
  S.transactions.find((t) => t.recurringId === id && t.recurringMonth === ym);

/** Recurring items active in a month, sorted by day, with their paid transaction if any. */
export function recurringForMonth(ym) {
  return S.recurring
    .map((item) => {
      const v = recurringVersion(item, ym);
      return v && { item, v, paid: recurringPayment(item.id, ym) };
    })
    .filter(Boolean)
    .sort((a, b) => a.v.day - b.v.day || a.v.name.localeCompare(b.v.name));
}

export function addRecurring(fields, fromYm) {
  return save('recurring', {
    id: uid(), start: fromYm, end: null, createdAt: Date.now(), versions: [{ ...fields, from: fromYm }],
  });
}

/** Change a recurring item from `fromYm` onward. Earlier months keep their old values. */
export function editRecurring(id, fields, fromYm) {
  const item = S.recurring.find((r) => r.id === id);
  const versions = item.versions.filter((v) => v.from < fromYm);
  versions.push({ ...fields, from: fromYm });
  return save('recurring', { ...item, versions });
}

/** Stop a recurring item from `fromYm` onward. Earlier months and logged payments are kept. */
export async function stopRecurring(id, fromYm) {
  const item = S.recurring.find((r) => r.id === id);
  if (fromYm <= item.start) return remove('recurring', id);
  const end = addMonths(fromYm, -1);
  return save('recurring', { ...item, end, versions: item.versions.filter((v) => v.from <= end) });
}

/** Log a recurring item as paid for a month by creating a transaction. */
export function markRecurringPaid(item, v, ym) {
  const day = Math.min(v.day, daysInMonth(ym));
  return saveTransaction({
    amount: v.amount, categoryId: v.categoryId, date: `${ym}-${pad(day)}`, note: v.name,
    recurringId: item.id, recurringMonth: ym,
  });
}

/* ---------- Goals ---------- */

export function saveGoal(fields, id) {
  const existing = id && S.goals.find((g) => g.id === id);
  return save('goals', { createdAt: Date.now(), saved: 0, ...existing, ...fields, id: id || uid() });
}
export const deleteGoal = (id) => remove('goals', id);

/* ---------- Month summary ---------- */

export function monthSummary(ym) {
  const txs = monthTransactions(ym);
  const income = monthIncome(ym).reduce((s, t) => s + t.amount, 0);
  const spent = txs.reduce((s, t) => s + t.amount, 0);
  const planned = S.categories.reduce((s, c) => s + (c.budget || 0), 0);

  const spentBy = new Map();
  for (const t of txs) spentBy.set(t.categoryId, (spentBy.get(t.categoryId) || 0) + t.amount);

  const rows = S.categories.map((c) => ({ cat: c, spent: spentBy.get(c.id) || 0, budget: c.budget || 0 }));
  const known = new Set(S.categories.map((c) => c.id));
  const orphan = txs.filter((t) => !known.has(t.categoryId)).reduce((s, t) => s + t.amount, 0);
  if (orphan) rows.push({ cat: UNCATEGORIZED, spent: orphan, budget: 0 });

  return { income, spent, planned, left: income - spent, rows };
}

/* ---------- Backup ---------- */

export async function exportData() {
  return {
    app: 'budget-app',
    schema: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    categories: S.categories,
    transactions: S.transactions,
    income: S.income,
    recurring: S.recurring,
    goals: S.goals,
  };
}

const isCents = (n) => Number.isInteger(n) && Math.abs(n) < 1e13;
const str = (s, max = 200) => String(s ?? '').slice(0, max);

/** Check and clean a backup file. Throws with a readable message when it isn't valid. */
export function validateBackup(data) {
  if (!data || typeof data !== 'object' || data.app !== 'budget-app') {
    throw new Error('This file is not a Budget backup.');
  }
  if (data.schema > SCHEMA_VERSION) {
    throw new Error('This backup was made by a newer version of the app. Update the app first.');
  }
  const list = (k) => (Array.isArray(data[k]) ? data[k] : []);
  const idOk = (r) => r && typeof r.id === 'string' && r.id;
  const bad = (what) => { throw new Error(`The backup has an invalid ${what}.`); };

  const categories = list('categories').map((c, i) => {
    if (!idOk(c) || !isCents(c.budget ?? 0)) bad('category');
    return { id: c.id, name: str(c.name, 60) || 'Category', color: isHexColor(c.color) ? c.color : '#78909c', budget: c.budget || 0, order: Number.isFinite(c.order) ? c.order : i };
  });
  const transactions = list('transactions').map((t) => {
    if (!idOk(t) || !isCents(t.amount) || !isDateStr(t.date)) bad('transaction');
    const out = { id: t.id, amount: t.amount, categoryId: t.categoryId ?? null, date: t.date, note: str(t.note), createdAt: t.createdAt || 0 };
    if (t.recurringId && isMonthStr(t.recurringMonth)) Object.assign(out, { recurringId: t.recurringId, recurringMonth: t.recurringMonth });
    return out;
  });
  const income = list('income').map((t) => {
    if (!idOk(t) || !isCents(t.amount) || !isDateStr(t.date)) bad('income entry');
    return { id: t.id, amount: t.amount, source: str(t.source, 80), date: t.date, note: str(t.note), createdAt: t.createdAt || 0 };
  });
  const recurring = list('recurring').map((r) => {
    if (!idOk(r) || !isMonthStr(r.start) || !Array.isArray(r.versions) || !r.versions.length) bad('recurring item');
    const versions = r.versions.map((v) => {
      if (!isMonthStr(v.from) || !isCents(v.amount) || !(v.day >= 1 && v.day <= 31)) bad('recurring item');
      return { from: v.from, name: str(v.name, 80), amount: v.amount, categoryId: v.categoryId ?? null, day: Math.round(v.day) };
    });
    return { id: r.id, start: r.start, end: isMonthStr(r.end) ? r.end : null, versions, createdAt: r.createdAt || 0 };
  });
  const goals = list('goals').map((g) => {
    if (!idOk(g) || !isCents(g.target) || !isCents(g.monthly ?? 0) || !isCents(g.saved ?? 0)) bad('goal');
    return { id: g.id, name: str(g.name, 80), target: g.target, monthly: g.monthly || 0, saved: g.saved || 0, createdAt: g.createdAt || 0 };
  });
  return { categories, transactions, income, recurring, goals };
}

export async function importData(clean) {
  await db.replaceAll(clean, { seeded: true });
  await reload();
}

/** Erase everything and start fresh with the default categories. */
export async function wipeAll() {
  await db.replaceAll({ categories: defaultCategories() }, { seeded: true });
  await reload();
}
