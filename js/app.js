// App shell: routing, views and forms.

import {
  money, parseMoney, centsToInput, esc, todayStr, currentMonth, addMonths, monthDiff,
  monthLabel, dateLabel, daysInMonth, isHexColor,
} from './util.js';
import * as store from './store.js';
import { S, catById } from './store.js';
import { openSheet, confirmDialog, toast, formError } from './ui.js';

const TABS = {
  dashboard: 'Dashboard', transactions: 'Transactions', recurring: 'Recurring', goals: 'Goals', settings: 'Settings',
};
const MONTH_TABS = new Set(['dashboard', 'transactions', 'recurring']);

const state = {
  tab: 'dashboard',
  month: currentMonth(),
  realMonth: currentMonth(), // to follow the calendar when the app stays open across a month change
  txMode: 'expense',         // 'expense' | 'income'
  txCat: '',                 // category filter on Transactions ('' = all)
};

const $ = (sel, root = document) => root.querySelector(sel);

/* ================= Rendering ================= */

function render() {
  $('#title').textContent = TABS[state.tab];
  $('#month-switch').hidden = !MONTH_TABS.has(state.tab);
  $('#month-label').textContent = monthLabel(state.month);
  $('#month-label').classList.toggle('is-other', state.month !== currentMonth());
  for (const a of document.querySelectorAll('.tabbar a')) {
    const on = a.dataset.tab === state.tab;
    a.classList.toggle('active', on);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  $('#fab').hidden = state.tab === 'settings';
  $('#fab').setAttribute('aria-label', {
    recurring: 'Add recurring item', goals: 'Add savings goal',
  }[state.tab] || (state.tab === 'transactions' && state.txMode === 'income' ? 'Add income' : 'Add transaction'));
  $('#view').innerHTML = VIEWS[state.tab]();
}

const dot = (color) => `<i class="dot" style="--c:${isHexColor(color) ? color : '#6b7280'}"></i>`;

function bar(value, max, color, over) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0; // no budget: nothing to measure against
  return `<div class="bar ${over ? 'over' : ''}"><span style="width:${pct.toFixed(1)}%;--c:${color}"></span></div>`;
}

function emptyState(text, action, label) {
  return `<div class="empty"><p>${esc(text)}</p>${action ? `<button class="btn btn-primary" data-action="${action}">${esc(label)}</button>` : ''}</div>`;
}

/* ---------- Dashboard ---------- */

function viewDashboard() {
  const s = store.monthSummary(state.month);
  const unassigned = s.income - s.planned;
  const bills = store.recurringForMonth(state.month);
  const unpaid = bills.filter((b) => !b.paid);
  const overall = s.planned > 0 ? bar(s.spent, s.planned, 'var(--accent)', s.spent > s.planned) : '';
  const noBudgets = S.categories.length && S.categories.every((c) => !c.budget);

  const rows = s.rows.map(({ cat, spent, budget }) => {
    const over = budget > 0 ? spent > budget : false;
    const status = budget > 0
      ? (over ? `<span class="neg">${money(spent - budget)} over</span>` : `${money(budget - spent)} left`)
      : '<span class="muted">No budget</span>';
    return `
      <button class="budget-row" data-action="filter-cat" data-id="${cat.id ?? ''}">
        <div class="row-top">
          <span class="row-name">${dot(cat.color)}${esc(cat.name)}</span>
          <span class="row-amt">${money(spent)}${budget > 0 ? `<span class="muted"> / ${money(budget)}</span>` : ''}</span>
        </div>
        ${bar(spent, budget, cat.color, over)}
        <div class="row-sub">${status}</div>
      </button>`;
  }).join('');

  return `
    <section class="stats">
      <div class="stat">
        <span class="stat-label">Income</span>
        <span class="stat-value">${money(s.income)}</span>
      </div>
      <div class="stat">
        <span class="stat-label">Planned</span>
        <span class="stat-value">${money(s.planned)}</span>
        <span class="stat-sub ${unassigned < 0 ? 'neg' : ''}">${unassigned < 0 ? `${money(-unassigned)} over income` : `${money(unassigned)} unplanned`}</span>
      </div>
      <div class="stat">
        <span class="stat-label">Spent</span>
        <span class="stat-value">${money(s.spent)}</span>
        ${overall}
      </div>
      <div class="stat">
        <span class="stat-label">Left</span>
        <span class="stat-value ${s.left < 0 ? 'neg' : 'pos'}">${money(s.left)}</span>
        <span class="stat-sub">income − spent</span>
      </div>
    </section>

    ${bills.length ? `
      <a class="card link-card" href="#recurring">
        <span>
          <strong>Recurring: ${bills.length - unpaid.length} of ${bills.length} paid</strong>
          <span class="muted block">${unpaid.length ? `${money(unpaid.reduce((t, b) => t + b.v.amount, 0))} still to pay` : 'All paid this month'}</span>
        </span>
        <span class="chev" aria-hidden="true">›</span>
      </a>` : ''}

    ${noBudgets ? `
      <div class="card hint">
        <p>Give each category a monthly budget to track your spending against it.</p>
        <a class="btn btn-small" href="#settings">Set budgets</a>
      </div>` : ''}

    <div class="section-head">
      <h2>Budgets</h2>
      <a class="text-btn" href="#settings">Edit</a>
    </div>
    <div class="card list">${rows || emptyState('No categories yet.', 'add-category', 'Add category')}</div>`;
}

/* ---------- Transactions & income ---------- */

function viewTransactions() {
  const seg = `
    <div class="segmented" role="tablist">
      <button role="tab" data-action="tx-mode" data-mode="expense" aria-selected="${state.txMode === 'expense'}">Spending</button>
      <button role="tab" data-action="tx-mode" data-mode="income" aria-selected="${state.txMode === 'income'}">Income</button>
    </div>`;

  if (state.txMode === 'income') {
    const list = store.monthIncome(state.month);
    const total = list.reduce((s, t) => s + t.amount, 0);
    return `${seg}
      <div class="total-line"><span>Income in ${esc(monthLabel(state.month, true))}</span><strong class="pos">${money(total)}</strong></div>
      ${list.length ? `<div class="card list">${list.map((t) => `
        <button class="item" data-action="edit-income" data-id="${t.id}">
          <span class="item-main">
            <span class="item-title">${esc(t.source || 'Income')}</span>
            <span class="item-sub">${esc(dateLabel(t.date))}${t.note ? ` · ${esc(t.note)}` : ''}</span>
          </span>
          <span class="item-amt pos">+${money(t.amount)}</span>
        </button>`).join('')}</div>`
        : emptyState('No income logged this month.', 'add-income', 'Add income')}`;
  }

  let list = store.monthTransactions(state.month);
  if (state.txCat) list = list.filter((t) => (t.categoryId ?? 'none') === state.txCat);
  const total = list.reduce((s, t) => s + t.amount, 0);
  const options = [['', 'All categories'], ...S.categories.map((c) => [c.id, c.name])];
  if (S.transactions.some((t) => !S.categories.some((c) => c.id === t.categoryId))) options.push(['none', 'Uncategorized']);

  const groups = [];
  for (const t of list) {
    if (!groups.length || groups[groups.length - 1].date !== t.date) groups.push({ date: t.date, items: [] });
    groups[groups.length - 1].items.push(t);
  }

  return `${seg}
    <div class="filter-row">
      <select data-action="tx-filter" aria-label="Filter by category">
        ${options.map(([v, l]) => `<option value="${esc(v)}" ${v === state.txCat ? 'selected' : ''}>${esc(l)}</option>`).join('')}
      </select>
      <strong>${money(total)}</strong>
    </div>
    ${groups.length ? groups.map((g) => `
      <h3 class="group-head">${esc(dateLabel(g.date))}</h3>
      <div class="card list">${g.items.map((t) => {
        const c = catById(t.categoryId);
        return `
          <button class="item" data-action="edit-tx" data-id="${t.id}">
            ${dot(c.color)}
            <span class="item-main">
              <span class="item-title">${esc(t.note || c.name)}</span>
              <span class="item-sub">${esc(c.name)}${t.recurringId ? ' · Recurring' : ''}</span>
            </span>
            <span class="item-amt">${money(t.amount)}</span>
          </button>`;
      }).join('')}</div>`).join('')
    : emptyState(state.txCat ? 'No transactions in this category this month.' : 'No transactions this month.', 'add-tx', 'Add transaction')}`;
}

/* ---------- Recurring ---------- */

function viewRecurring() {
  const items = store.recurringForMonth(state.month);
  if (!items.length) {
    return emptyState('Set up fixed monthly amounts like rent, bills and savings. They show up here every month.', 'add-recurring', 'Add recurring item');
  }
  const total = items.reduce((s, b) => s + b.v.amount, 0);
  const paid = items.filter((b) => b.paid).reduce((s, b) => s + b.v.amount, 0);
  const [y, m] = state.month.split('-').map(Number);
  const dim = daysInMonth(state.month);

  return `
    <section class="stats stats-3">
      <div class="stat"><span class="stat-label">Total</span><span class="stat-value">${money(total)}</span></div>
      <div class="stat"><span class="stat-label">Paid</span><span class="stat-value pos">${money(paid)}</span></div>
      <div class="stat"><span class="stat-label">To pay</span><span class="stat-value">${money(total - paid)}</span></div>
    </section>
    <div class="card list">${items.map(({ item, v, paid: tx }) => {
      const c = catById(v.categoryId);
      const due = new Date(y, m - 1, Math.min(v.day, dim)).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      return `
        <div class="item rec-item ${tx ? 'is-paid' : ''}">
          <button class="item-tap" data-action="edit-recurring" data-id="${item.id}">
            ${dot(c.color)}
            <span class="item-main">
              <span class="item-title">${esc(v.name)}</span>
              <span class="item-sub">Due ${esc(due)} · ${esc(c.name)}</span>
            </span>
            <span class="item-amt">${money(v.amount)}</span>
          </button>
          <button class="pay-btn ${tx ? 'paid' : ''}" data-action="toggle-paid" data-id="${item.id}" aria-label="${tx ? `Mark ${esc(v.name)} unpaid` : `Mark ${esc(v.name)} paid`}">
            ${tx ? '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>Paid' : 'Mark paid'}
          </button>
        </div>`;
    }).join('')}</div>
    <p class="footnote">Marking an item paid logs it as a transaction for ${esc(monthLabel(state.month))}.</p>`;
}

/* ---------- Goals ---------- */

function goalEta(g) {
  const remaining = g.target - g.saved;
  if (remaining <= 0) return '<span class="pos">Goal reached 🎉</span>';
  if (!(g.monthly > 0)) return '<span class="muted">Set a monthly amount to see a finish date</span>';
  const months = Math.ceil(remaining / g.monthly);
  const finish = monthLabel(addMonths(currentMonth(), months), true);
  return `Est. finish <strong>${esc(finish)}</strong> · ${months} month${months === 1 ? '' : 's'}`;
}

function viewGoals() {
  if (!S.goals.length) return emptyState('Save toward something: an emergency fund, a trip, a new car.', 'add-goal', 'Add savings goal');
  return S.goals
    .slice()
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
    .map((g) => {
      const pct = g.target > 0 ? Math.min(100, Math.floor((g.saved / g.target) * 100)) : 0;
      return `
        <div class="card goal">
          <div class="row-top">
            <span class="row-name">${esc(g.name)}</span>
            <span class="row-amt">${pct}%</span>
          </div>
          <div class="goal-amts"><strong>${money(g.saved)}</strong> <span class="muted">of ${money(g.target)}</span></div>
          ${bar(g.saved, g.target, 'var(--accent)', false)}
          <div class="row-sub">${money(g.monthly)}/month · ${goalEta(g)}</div>
          <div class="btn-row">
            <button class="btn" data-action="edit-goal" data-id="${g.id}">Edit</button>
            <button class="btn btn-primary" data-action="contribute" data-id="${g.id}">Add money</button>
          </div>
        </div>`;
    }).join('');
}

/* ---------- Settings ---------- */

function viewSettings() {
  return `
    <div class="section-head"><h2>Categories</h2></div>
    <div class="card list">
      ${S.categories.map((c) => `
        <button class="item" data-action="edit-category" data-id="${c.id}">
          ${dot(c.color)}
          <span class="item-main"><span class="item-title">${esc(c.name)}</span></span>
          <span class="item-amt">${c.budget ? `${money(c.budget)}<span class="muted">/mo</span>` : '<span class="muted">No budget</span>'}</span>
          <span class="chev" aria-hidden="true">›</span>
        </button>`).join('')}
      <button class="item add-item" data-action="add-category"><span class="plus" aria-hidden="true">+</span> Add category</button>
    </div>

    <div class="section-head"><h2>Backup</h2></div>
    <div class="card list">
      <button class="item" data-action="export-json"><span class="item-main"><span class="item-title">Export backup</span><span class="item-sub">All data as a JSON file</span></span></button>
      <button class="item" data-action="import-json"><span class="item-main"><span class="item-title">Import backup</span><span class="item-sub">Replace all data with a JSON backup</span></span></button>
      <button class="item" data-action="export-csv"><span class="item-main"><span class="item-title">Export transactions (CSV)</span><span class="item-sub">For spreadsheets</span></span></button>
    </div>
    <input type="file" id="import-file" accept="application/json,.json" hidden>

    <div class="section-head"><h2>Storage</h2></div>
    <div class="card">
      <p class="sheet-text" id="storage-status">Checking…</p>
      <p class="footnote">Your data is stored only on this device. Export a backup now and then.</p>
    </div>

    <div class="section-head"><h2>Danger zone</h2></div>
    <div class="card list">
      <button class="item danger" data-action="wipe"><span class="item-main"><span class="item-title">Erase all data</span><span class="item-sub">Deletes everything on this device</span></span></button>
    </div>

    <p class="footnote center" id="app-version">Budget</p>`;
}

const VIEWS = {
  dashboard: viewDashboard,
  transactions: viewTransactions,
  recurring: viewRecurring,
  goals: viewGoals,
  settings: viewSettings,
};

async function afterSettingsRender() {
  if (state.tab !== 'settings') return;
  const el = $('#storage-status');
  let text = 'Storage persistence is not supported by this browser.';
  if (navigator.storage?.persisted) {
    const persisted = await navigator.storage.persisted();
    text = persisted
      ? '✓ Persistent storage is on. The browser will not clear your data to save space.'
      : 'Storage is "best effort". Add the app to your home screen so the browser keeps your data.';
    if (navigator.storage.estimate) {
      const { usage } = await navigator.storage.estimate();
      if (usage != null) text += ` Using ${(usage / 1024).toFixed(0)} KB.`;
    }
  }
  if (el) el.textContent = text;
  const keys = 'caches' in window ? await caches.keys() : [];
  const v = keys.find((k) => k.startsWith('budget-v'));
  const vEl = $('#app-version');
  if (vEl) vEl.textContent = `Budget ${v ? `· version ${v.slice(8)}` : ''}`;
}

/* ================= Forms ================= */

function catPicker(selected) {
  if (!S.categories.length) return '<p class="muted">Add a category in Settings first.</p>';
  if (!selected && selected !== null) selected = S.categories[0].id;
  return `<div class="chips">${S.categories.map((c) => `
    <label class="chip">
      <input type="radio" name="categoryId" value="${c.id}" ${c.id === selected ? 'checked' : ''}>
      <span>${dot(c.color)}${esc(c.name)}</span>
    </label>`).join('')}</div>`;
}

/** Default date for a new entry: today when viewing this month, else the 1st of the viewed month. */
const defaultDate = () => (state.month === currentMonth() ? todayStr() : `${state.month}-01`);

const amountField = (value) => `
  <label class="field">
    <span>Amount</span>
    <div class="amount-input"><span>$</span><input name="amount" inputmode="decimal" autocomplete="off" placeholder="0.00" value="${esc(value)}" required></div>
  </label>`;

function readAmount(form, { allowZero = false } = {}) {
  const cents = parseMoney(form.elements.amount.value);
  if (Number.isNaN(cents) || (!allowZero && cents <= 0)) {
    formError(form, allowZero ? 'Enter a valid amount.' : 'Enter an amount greater than $0.');
    return null;
  }
  return cents;
}

/** Add or edit a transaction or income entry in one sheet. */
function openEntrySheet({ kind = 'expense', record = null } = {}) {
  const isNew = !record;
  const title = isNew ? 'Add' : (kind === 'income' ? 'Edit income' : 'Edit transaction');

  const formHtml = (k, amount = '') => {
    const r = record || {};
    const amt = isNew ? amount : centsToInput(r.amount);
    return `
      <form class="form" novalidate>
        ${amountField(amt)}
        ${k === 'income' ? `
          <label class="field"><span>Source</span><input name="source" placeholder="Paycheck, side job…" maxlength="80" value="${esc(r.source || '')}"></label>
        ` : `
          <div class="field"><span>Category</span>${catPicker(isNew ? undefined : r.categoryId)}</div>
        `}
        <label class="field"><span>Date</span><input type="date" name="date" value="${esc(r.date || defaultDate())}" required></label>
        <label class="field"><span>Note <em>(optional)</em></span><input name="note" maxlength="200" value="${esc(r.note || '')}" placeholder="${k === 'income' ? '' : 'What was it for?'}"></label>
        ${r.recurringId ? '<p class="footnote">Logged from a recurring item. Deleting it marks that item unpaid.</p>' : ''}
        <p class="form-error" hidden></p>
        <div class="btn-row">
          ${isNew ? '' : '<button type="button" class="btn btn-danger" data-delete>Delete</button>'}
          <button type="submit" class="btn btn-primary">${isNew ? `Add ${k === 'income' ? 'income' : 'expense'}` : 'Save'}</button>
        </div>
      </form>`;
  };

  const seg = (k) => `
    <div class="segmented" role="tablist">
      <button type="button" role="tab" data-kind="expense" aria-selected="${k === 'expense'}">Expense</button>
      <button type="button" role="tab" data-kind="income" aria-selected="${k === 'income'}">Income</button>
    </div>`;

  openSheet({
    title,
    body: `${isNew ? `<div data-seg>${seg(kind)}</div>` : ''}<div data-form>${formHtml(kind)}</div>`,
    onMount(el, sheet) {
      let k = kind;
      const mount = (amount) => {
        $('[data-form]', el).innerHTML = formHtml(k, amount);
        const form = $('form', el);
        form.addEventListener('submit', (e) => { e.preventDefault(); submit(form); });
        $('[data-delete]', form)?.addEventListener('click', remove);
      };

      const submit = async (form) => {
        const amount = readAmount(form);
        if (amount == null) return;
        const date = form.elements.date.value;
        if (!date) return formError(form, 'Pick a date.');
        const note = form.elements.note.value.trim();
        if (k === 'income') {
          await store.saveIncome({ amount, date, note, source: form.elements.source.value.trim() }, record?.id);
        } else {
          const categoryId = form.querySelector('[name=categoryId]:checked')?.value || null;
          if (!categoryId && isNew && S.categories.length) return formError(form, 'Pick a category.');
          await store.saveTransaction({ amount, date, note, categoryId }, record?.id);
        }
        sheet.close();
        if (isNew && !date.startsWith(state.month)) {
          toast(`Saved to ${monthLabel(date.slice(0, 7))}`, {
            action: 'View', duration: 5000, onAction: () => { state.month = date.slice(0, 7); render(); },
          });
        } else if (isNew) {
          toast(k === 'income' ? 'Income added' : 'Expense added');
        }
        render();
      };

      const remove = async () => {
        const ok = await confirmDialog({
          title: kind === 'income' ? 'Delete income?' : 'Delete transaction?',
          message: `${money(record.amount)} on ${dateLabel(record.date)} will be deleted.`,
          ok: 'Delete', danger: true,
        });
        if (!ok) return;
        await (kind === 'income' ? store.deleteIncome(record.id) : store.deleteTransaction(record.id));
        sheet.close();
        toast('Deleted');
        render();
      };

      if (isNew) {
        $('[data-seg]', el).addEventListener('click', (e) => {
          const b = e.target.closest('[data-kind]');
          if (!b || b.dataset.kind === k) return;
          const amount = $('[name=amount]', el).value;
          k = b.dataset.kind;
          $('[data-seg]', el).innerHTML = seg(k);
          mount(amount);
        });
      }
      mount('');
      if (isNew) $('[name=amount]', el).focus();
    },
  });
}

function openRecurringSheet(item = null) {
  const v = item ? store.recurringVersion(item, state.month) : {};
  const from = state.month;
  openSheet({
    title: item ? 'Edit recurring item' : 'New recurring item',
    body: `
      <form class="form" novalidate>
        <label class="field"><span>Name</span><input name="name" maxlength="80" placeholder="Rent, Internet, Savings…" value="${esc(v.name || '')}" required></label>
        ${amountField(item ? centsToInput(v.amount) : '')}
        <div class="field"><span>Category</span>${catPicker(item ? v.categoryId : undefined)}</div>
        <label class="field"><span>Day of the month</span><input name="day" type="number" inputmode="numeric" min="1" max="31" value="${esc(v.day || '1')}" required></label>
        <p class="footnote">${item
          ? `Changes apply from ${esc(monthLabel(from))} onward. Earlier months keep their old values.`
          : `Starts in ${esc(monthLabel(from))} and repeats every month.`} Days past the end of a short month fall on its last day.</p>
        <p class="form-error" hidden></p>
        <div class="btn-row">
          ${item ? '<button type="button" class="btn btn-danger" data-delete>Delete</button>' : ''}
          <button type="submit" class="btn btn-primary">${item ? 'Save' : 'Add'}</button>
        </div>
      </form>`,
    onMount(el, sheet) {
      const form = $('form', el);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = form.elements.name.value.trim();
        if (!name) return formError(form, 'Enter a name.');
        const amount = readAmount(form);
        if (amount == null) return;
        const day = Number(form.elements.day.value);
        if (!Number.isInteger(day) || day < 1 || day > 31) return formError(form, 'Day must be between 1 and 31.');
        const categoryId = form.querySelector('[name=categoryId]:checked')?.value || null;
        const fields = { name, amount, categoryId, day };
        if (item) await store.editRecurring(item.id, fields, from);
        else await store.addRecurring(fields, from);
        sheet.close();
        toast(item ? `Updated from ${monthLabel(from, true)} on` : 'Recurring item added');
        render();
      });
      $('[data-delete]', form)?.addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: `Delete “${v.name}”?`,
          message: `It will be removed from ${monthLabel(from)} onward. Earlier months and payments already logged are kept.`,
          ok: 'Delete', danger: true,
        });
        if (!ok) return;
        await store.stopRecurring(item.id, from);
        sheet.close();
        toast('Recurring item removed');
        render();
      });
    },
  });
}

async function togglePaid(id) {
  const entry = store.recurringForMonth(state.month).find((b) => b.item.id === id);
  if (!entry) return;
  if (entry.paid) {
    const ok = await confirmDialog({
      title: 'Mark as unpaid?',
      message: `This deletes the ${money(entry.paid.amount)} transaction logged for “${entry.v.name}” in ${monthLabel(state.month)}.`,
      ok: 'Mark unpaid', danger: true,
    });
    if (!ok) return;
    await store.deleteTransaction(entry.paid.id);
  } else {
    await store.markRecurringPaid(entry.item, entry.v, state.month);
    toast(`${entry.v.name} logged as paid`);
  }
  render();
}

function openGoalSheet(goal = null) {
  const g = goal || {};
  openSheet({
    title: goal ? 'Edit goal' : 'New savings goal',
    body: `
      <form class="form" novalidate>
        <label class="field"><span>Name</span><input name="name" maxlength="80" placeholder="Emergency fund" value="${esc(g.name || '')}" required></label>
        <label class="field"><span>Target amount</span><div class="amount-input"><span>$</span><input name="target" inputmode="decimal" placeholder="0.00" value="${goal ? centsToInput(g.target) : ''}"></div></label>
        <label class="field"><span>Monthly contribution</span><div class="amount-input"><span>$</span><input name="monthly" inputmode="decimal" placeholder="0.00" value="${goal ? centsToInput(g.monthly) : ''}"></div></label>
        <label class="field"><span>Saved so far</span><div class="amount-input"><span>$</span><input name="saved" inputmode="decimal" placeholder="0.00" value="${goal ? centsToInput(g.saved) : ''}"></div></label>
        <p class="form-error" hidden></p>
        <div class="btn-row">
          ${goal ? '<button type="button" class="btn btn-danger" data-delete>Delete</button>' : ''}
          <button type="submit" class="btn btn-primary">${goal ? 'Save' : 'Add goal'}</button>
        </div>
      </form>`,
    onMount(el, sheet) {
      const form = $('form', el);
      if (!goal) form.elements.name.focus();
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = form.elements.name.value.trim();
        const target = parseMoney(form.elements.target.value);
        const monthly = form.elements.monthly.value.trim() ? parseMoney(form.elements.monthly.value) : 0;
        const saved = form.elements.saved.value.trim() ? parseMoney(form.elements.saved.value) : 0;
        if (!name) return formError(form, 'Enter a name.');
        if (!(target > 0)) return formError(form, 'Enter a target greater than $0.');
        if (Number.isNaN(monthly) || Number.isNaN(saved)) return formError(form, 'Check the amounts.');
        await store.saveGoal({ name, target, monthly, saved }, goal?.id);
        sheet.close();
        render();
      });
      $('[data-delete]', form)?.addEventListener('click', async () => {
        const ok = await confirmDialog({ title: `Delete “${g.name}”?`, message: 'This goal and its progress will be deleted.', ok: 'Delete', danger: true });
        if (!ok) return;
        await store.deleteGoal(goal.id);
        sheet.close();
        render();
      });
    },
  });
}

function openContributeSheet(goal) {
  openSheet({
    title: `Add to ${goal.name}`,
    body: `
      <form class="form" novalidate>
        ${amountField(goal.monthly ? centsToInput(goal.monthly) : '')}
        <p class="footnote">${money(goal.saved)} saved of ${money(goal.target)}.</p>
        <p class="form-error" hidden></p>
        <div class="btn-row"><button type="submit" class="btn btn-primary">Add</button></div>
      </form>`,
    onMount(el, sheet) {
      const form = $('form', el);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const amount = readAmount(form);
        if (amount == null) return;
        await store.saveGoal({ saved: goal.saved + amount }, goal.id);
        sheet.close();
        toast(`${money(amount)} added`);
        render();
      });
    },
  });
}

function openCategorySheet(cat = null) {
  const c = cat || { color: store.PALETTE[S.categories.length % store.PALETTE.length] };
  const swatches = [...new Set([...store.PALETTE, c.color])];
  openSheet({
    title: cat ? 'Edit category' : 'New category',
    body: `
      <form class="form" novalidate>
        <label class="field"><span>Name</span><input name="name" maxlength="60" value="${esc(c.name || '')}" required></label>
        ${amountField(cat ? centsToInput(c.budget, true) : '').replace('<span>Amount</span>', '<span>Monthly budget</span>').replace(' required', '')}
        <div class="field"><span>Color</span>
          <div class="swatches">${swatches.map((col) => `
            <label class="swatch"><input type="radio" name="color" value="${col}" ${col === c.color ? 'checked' : ''}><span style="--c:${col}" aria-label="${col}"></span></label>`).join('')}
          </div>
        </div>
        <p class="form-error" hidden></p>
        <div class="btn-row">
          ${cat ? '<button type="button" class="btn btn-danger" data-delete>Delete</button>' : ''}
          <button type="submit" class="btn btn-primary">${cat ? 'Save' : 'Add category'}</button>
        </div>
      </form>`,
    onMount(el, sheet) {
      const form = $('form', el);
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = form.elements.name.value.trim();
        if (!name) return formError(form, 'Enter a name.');
        const raw = form.elements.amount.value.trim();
        const budget = raw ? parseMoney(raw) : 0;
        if (Number.isNaN(budget)) return formError(form, 'Enter a valid budget, or leave it blank.');
        const color = form.querySelector('[name=color]:checked')?.value;
        if (!isHexColor(color)) return formError(form, 'Pick a color.');
        await store.saveCategory({ name, budget, color }, cat?.id);
        sheet.close();
        render();
      });
      $('[data-delete]', form)?.addEventListener('click', async () => {
        const use = store.categoryUsage(cat.id);
        const parts = [];
        if (use.transactions) parts.push(`${use.transactions} transaction${use.transactions === 1 ? '' : 's'}`);
        if (use.recurring) parts.push(`${use.recurring} recurring item${use.recurring === 1 ? '' : 's'}`);
        const ok = await confirmDialog({
          title: `Delete “${cat.name}”?`,
          message: parts.length ? `${parts.join(' and ')} will become Uncategorized.` : 'This category is not used anywhere.',
          ok: 'Delete', danger: true,
        });
        if (!ok) return;
        await store.deleteCategory(cat.id);
        sheet.close();
        render();
      });
    },
  });
}

/* ================= Backup ================= */

const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Save a file. On iPhone the share sheet is the dependable way out of a home-screen app. */
async function saveFile(name, type, content) {
  const blob = new Blob([content], { type });
  if (isIOS() && navigator.canShare) {
    const file = new File([blob], name, { type });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return;
      } catch (err) {
        if (err.name === 'AbortError') return;
      }
    }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function exportJson() {
  const data = await store.exportData();
  await saveFile(`budget-backup-${todayStr()}.json`, 'application/json', JSON.stringify(data, null, 2));
}

function csvCell(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`; // keep spreadsheets from running formulas
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function exportCsv() {
  const rows = [['Date', 'Category', 'Amount', 'Note', 'Recurring']];
  const txs = S.transactions.slice().sort((a, b) => a.date.localeCompare(b.date));
  for (const t of txs) {
    rows.push([t.date, catById(t.categoryId).name, (t.amount / 100).toFixed(2), t.note || '', t.recurringId ? 'Yes' : '']);
  }
  const csv = '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
  await saveFile(`transactions-${todayStr()}.csv`, 'text/csv', csv);
}

async function importJson(file) {
  let clean;
  try {
    clean = store.validateBackup(JSON.parse(await file.text()));
  } catch (err) {
    toast(err instanceof SyntaxError ? 'That file is not valid JSON.' : err.message, { duration: 5000 });
    return;
  }
  const ok = await confirmDialog({
    title: 'Replace all data?',
    message: `The backup has ${clean.transactions.length} transactions, ${clean.income.length} income entries, ${clean.categories.length} categories, ${clean.recurring.length} recurring items and ${clean.goals.length} goals. Everything currently in the app will be replaced.`,
    ok: 'Replace', danger: true,
  });
  if (!ok) return;
  await store.importData(clean);
  toast('Backup imported');
  render();
}

function openWipeSheet() {
  openSheet({
    title: 'Erase all data?',
    body: `
      <form class="form" novalidate>
        <p class="sheet-text">This permanently deletes every transaction, income entry, recurring item, goal and category on this device. Default categories are restored. It cannot be undone.</p>
        <p class="sheet-text">Consider exporting a backup first.</p>
        <label class="field"><span>Type <strong>ERASE</strong> to confirm</span><input name="confirm" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
        <div class="btn-row">
          <button type="button" class="btn" data-close>Cancel</button>
          <button type="submit" class="btn btn-danger" disabled>Erase everything</button>
        </div>
      </form>`,
    onMount(el, sheet) {
      const form = $('form', el);
      const btn = $('[type=submit]', form);
      form.elements.confirm.addEventListener('input', (e) => { btn.disabled = e.target.value.trim().toUpperCase() !== 'ERASE'; });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (btn.disabled) return;
        await store.wipeAll();
        sheet.close();
        state.txCat = '';
        toast('All data erased');
        render();
      });
    },
  });
}

/* ================= Events ================= */

function onFab() {
  if (state.tab === 'recurring') return openRecurringSheet();
  if (state.tab === 'goals') return openGoalSheet();
  openEntrySheet({ kind: state.tab === 'transactions' && state.txMode === 'income' ? 'income' : 'expense' });
}

const ACTIONS = {
  'prev-month': () => { state.month = addMonths(state.month, -1); render(); },
  'next-month': () => { state.month = addMonths(state.month, 1); render(); },
  'this-month': () => { state.month = currentMonth(); render(); },
  'tx-mode': (el) => { state.txMode = el.dataset.mode; render(); },
  'filter-cat': (el) => { state.txMode = 'expense'; state.txCat = el.dataset.id || 'none'; state.keepFilter = true; location.hash = '#transactions'; },
  'add-tx': () => openEntrySheet({ kind: 'expense' }),
  'add-income': () => openEntrySheet({ kind: 'income' }),
  'edit-tx': (el) => openEntrySheet({ kind: 'expense', record: S.transactions.find((t) => t.id === el.dataset.id) }),
  'edit-income': (el) => openEntrySheet({ kind: 'income', record: S.income.find((t) => t.id === el.dataset.id) }),
  'add-recurring': () => openRecurringSheet(),
  'edit-recurring': (el) => openRecurringSheet(S.recurring.find((r) => r.id === el.dataset.id)),
  'toggle-paid': (el) => togglePaid(el.dataset.id),
  'add-goal': () => openGoalSheet(),
  'edit-goal': (el) => openGoalSheet(S.goals.find((g) => g.id === el.dataset.id)),
  contribute: (el) => openContributeSheet(S.goals.find((g) => g.id === el.dataset.id)),
  'add-category': () => openCategorySheet(),
  'edit-category': (el) => openCategorySheet(S.categories.find((c) => c.id === el.dataset.id)),
  'export-json': exportJson,
  'export-csv': exportCsv,
  'import-json': () => $('#import-file').click(),
  wipe: openWipeSheet,
};

function runAction(el) {
  Promise.resolve(ACTIONS[el.dataset.action]?.(el)).catch((err) => {
    console.error(err);
    toast(`Something went wrong: ${err.message || err}`, { duration: 5000 });
  });
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (el && el.tagName !== 'SELECT') runAction(el);
});

document.addEventListener('change', (e) => {
  if (e.target.matches('[data-action="tx-filter"]')) { state.txCat = e.target.value; render(); }
  if (e.target.id === 'import-file' && e.target.files[0]) {
    const file = e.target.files[0];
    e.target.value = '';
    importJson(file);
  }
});

function route() {
  const tab = location.hash.slice(1);
  state.tab = TABS[tab] ? tab : 'dashboard';
  // A category filter is kept only when we arrived from a dashboard budget row.
  if (!state.keepFilter) state.txCat = '';
  state.keepFilter = false;
  window.scrollTo(0, 0);
  render();
  afterSettingsRender();
}

window.addEventListener('hashchange', route);

// If the app stays open across a month change, follow the calendar.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const now = currentMonth();
  if (now !== state.realMonth) {
    if (state.month === state.realMonth) state.month = now;
    state.realMonth = now;
    render();
  }
});

/* ================= Startup ================= */

async function start() {
  try {
    await store.init();
  } catch (err) {
    console.error(err);
    $('#view').innerHTML = `<div class="empty"><p>Could not open the on-device database. ${esc(err.message || '')}</p><p class="muted">Private browsing can block storage. Try a normal window.</p></div>`;
    return;
  }
  $('#fab').addEventListener('click', onFab);
  route();

  // Ask the browser to keep our data even when space runs low.
  if (navigator.storage?.persist) {
    navigator.storage.persisted().then((p) => p || navigator.storage.persist()).then(() => afterSettingsRender()).catch(() => {});
  }
}

/* ---------- Service worker & updates ---------- */

function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  });

  navigator.serviceWorker.register('./sw.js').then((reg) => {
    const offerUpdate = (worker) => toast('A new version is ready.', {
      action: 'Update', duration: 0, onAction: () => worker.postMessage('SKIP_WAITING'),
    });
    if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(worker);
      });
    });
    // Home-screen apps can stay open for days: check for updates when they come back.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch((err) => console.warn('Service worker registration failed', err));
}

start();
registerSW();
