const KEY = 'mis-finanzas-v2';
const PALETTE = ['#3b6ef5','#e0533d','#1f9d6b','#e9a23b','#8b5cf6','#14b8a6','#ec4899','#64748b','#84cc16','#f97316','#0ea5e9','#a16207','#be185d','#4f46e5','#059669'];
const ACCOUNT_TYPES = { bank: 'Banco', cash: 'Efectivo', savings: 'Ahorro', credit: 'Tarjeta de crédito' };
const DEFAULT_CATEGORIES = {
  expense: ['Alquiler/Hipoteca','Supermercado','Restaurantes','Luz (Naturgy/ENSA)','Agua (IDAAN)','Internet/Celular',
    'Transporte','Corredores (Panapass)','Salud','Seguros','Educación','Ocio','Compras','Comisiones bancarias','Otros'],
  income: ['Salario','Décimo tercer mes','Freelance','Intereses','Otros ingresos']
};
const DECIMO_MONTHS = [4, 8, 12]; // el décimo se paga el 15 de abril, agosto y diciembre
const KIND_LABEL = { expense: 'Gasto', income: 'Ingreso', transfer: 'Transferencia' };

const defaultState = () => ({
  version: 2, setupDone: false, startDate: null,
  accounts: [], categories: JSON.parse(JSON.stringify(DEFAULT_CATEGORIES)),
  transactions: [], recurring: [], budgets: {}, envelopes: [],
  done: {},          // ocurrencias de fijos ya confirmadas u omitidas: "recId|fecha" -> 'done' | 'skipped'
  extraPending: [],  // propuestas sueltas, p. ej. "Ahorro del décimo"
  settings: { savingsRate: 20, decimoPct: 50, lastAccountId: null, lastBackup: null }
});

let state, viewMonth, view = 'inicio'; // se inicializan al final, cuando todas las utilidades existen

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch (e) { console.error(e); }
  return defaultState();
}
const isDate = v => typeof v === 'string' && /^\d{4,6}-\d{2}-\d{2}$/.test(v);
// Todo lo que entra (copia importada o datos del navegador) pasa por aquí: los id quedan solo con letras, números y guiones,
// y los números, fechas y tipos se comprueban. Un respaldo manipulado no puede colar código en la página.
function normalize(s) {
  const d = defaultState(), obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  s = obj(s);
  const sid = v => String(v ?? '').replace(/[^\w-]/g, ''), ref = v => v == null ? v : sid(v), txt = v => v == null ? v : String(v);
  const num = (v, def = 0) => v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : def;
  const pct = (v, def) => Math.min(100, Math.max(0, num(v, def)));
  const oneOf = (v, set, def) => typeof v === 'string' && Object.hasOwn(set, v) ? v : def;
  const list = v => Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : [];
  const ints = (v, max) => Array.isArray(v) ? v.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= max) : [];
  const names = (v, def) => { const l = Array.isArray(v) ? v.filter(c => typeof c === 'string') : []; return l.length ? l : def; };
  const move = x => ({ ...x, id: sid(x.id) || uid(), kind: oneOf(x.kind, KIND_LABEL, 'expense'), amount: num(x.amount),
    accountId: ref(x.accountId), toAccountId: ref(x.toAccountId), category: txt(x.category) });
  const dated = x => ({ ...move(x), date: isDate(x.date) ? x.date : today() });
  const set = obj(s.settings), cats = obj(s.categories);
  return { ...d, ...s, setupDone: !!s.setupDone,
    startDate: isDate(s.startDate) && s.startDate >= '2000' ? s.startDate : null,
    accounts: list(s.accounts).map(a => ({ ...a, id: sid(a.id) || uid(), name: String(a.name ?? ''), type: oneOf(a.type, ACCOUNT_TYPES, 'bank'), initial: num(a.initial) })),
    categories: { expense: names(cats.expense, d.categories.expense), income: names(cats.income, d.categories.income) },
    transactions: list(s.transactions).map(t => ({ ...dated(t), note: txt(t.note), recurringId: ref(t.recurringId) })),
    recurring: list(s.recurring).map(r => {
      const days = ints(r.days, 31), months = ints(r.months, 12);
      return { ...move(r), name: String(r.name ?? ''), role: ['salary', 'savings', 'decimo', 'card'].includes(r.role) ? r.role : null,
        days: days.length ? days : [15], months: months.length ? months : null };
    }),
    extraPending: list(s.extraPending).map(x => ({ ...dated(x), name: String(x.name ?? '') })),
    envelopes: list(s.envelopes).map(e => ({ ...e, id: sid(e.id) || uid(), name: String(e.name ?? ''), target: num(e.target), allocated: num(e.allocated) })),
    budgets: Object.fromEntries(Object.entries(obj(s.budgets)).map(([c, l]) => [c, num(l)]).filter(([, l]) => l > 0)),
    done: Object.fromEntries(Object.entries(obj(s.done)).map(([k, v]) => [k.replace(/[^\w|-]/g, ''), v === 'skipped' ? v : 'done'])),
    settings: { ...d.settings, ...set, savingsRate: pct(set.savingsRate, 20), decimoPct: pct(set.decimoPct, 50),
      lastAccountId: ref(set.lastAccountId) ?? null, lastBackup: isDate(set.lastBackup) ? set.lastBackup : null } };
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) { alert('No se pudieron guardar los datos: ' + e.message); }
}

/* ---------- Utilidades ---------- */
const $ = id => document.getElementById(id);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const round2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
const NUM = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = n => (n < -0.004 ? '−' : '') + 'B/. ' + NUM.format(Math.abs(n || 0));
function parseAmount(s) {
  s = String(s ?? '').trim().replace(/\s|B\/\.?|\$/g, '');
  s = s.includes(',') && s.includes('.') ? s.replace(/,/g, '') : s.replace(',', '.');
  const n = parseFloat(s);
  return isFinite(n) ? round2(n) : NaN;
}
const pad2 = n => String(n).padStart(2, '0');
const ymd = (y, m, d) => `${y}-${pad2(m)}-${pad2(d)}`;
const lastDay = (y, m) => new Date(y, m, 0).getDate();
function monthKey(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1); }
function shiftMonth(key, delta) {
  const [y, m] = key.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + delta, 1));
}
function monthEnd(key) { const [y, m] = key.split('-').map(Number); return ymd(y, m, lastDay(y, m)); }
function today() { const d = new Date(); return ymd(d.getFullYear(), d.getMonth() + 1, d.getDate()); }
function addDays(iso, n) { const d = new Date(iso + 'T00:00'); d.setDate(d.getDate() + n); return ymd(d.getFullYear(), d.getMonth() + 1, d.getDate()); }
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
function monthName(key, opts = { month: 'long', year: 'numeric' }) {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('es-PA', opts);
}
const fmtDate = (iso, opts = { day: 'numeric', month: 'short' }) => new Date(iso + 'T00:00').toLocaleDateString('es-PA', opts);
const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00') - new Date(a + 'T00:00')) / 864e5);
function colorFor(cat) {
  const all = [...state.categories.expense, ...state.categories.income];
  const i = all.indexOf(cat);
  return PALETTE[(i < 0 ? all.length : i) % PALETTE.length];
}
const options = (list, sel) => list.map(([v, l]) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(l)}</option>`).join('');
const catOptions = (kind, sel) => options(state.categories[kind].map(c => [c, c]), sel);

/* ---------- Cuentas y saldos ---------- */
const acc = id => state.accounts.find(a => a.id === id);
const accName = id => acc(id)?.name ?? '—';
const isSavings = id => acc(id)?.type === 'savings';
const accOptions = (sel, filter = () => true) => options(state.accounts.filter(filter).map(a => [a.id, a.name]), sel);
function txEffect(t, accId) {
  if (t.kind === 'income') return t.accountId === accId ? t.amount : 0;
  if (t.kind === 'expense') return t.accountId === accId ? -t.amount : 0;
  return (t.toAccountId === accId ? t.amount : 0) - (t.accountId === accId ? t.amount : 0);
}
function balance(accId, upTo = '9999-12-31') {
  const a = acc(accId); if (!a) return 0;
  return round2(state.transactions.reduce((s, t) => t.date <= upTo ? s + txEffect(t, accId) : s, a.initial));
}
const netWorth = upTo => round2(state.accounts.reduce((s, a) => s + balance(a.id, upTo), 0));
const savingsTotal = () => round2(state.accounts.filter(a => a.type === 'savings').reduce((s, a) => s + balance(a.id), 0));
const cardDebt = id => round2(Math.max(0, -balance(id)));

const txOfMonth = key => state.transactions.filter(t => t.date.startsWith(key));
const sum = (arr, kind) => round2(arr.filter(t => t.kind === kind).reduce((a, t) => a + t.amount, 0));
function spentByCategory(txs) {
  const r = {};
  txs.filter(t => t.kind === 'expense').forEach(t => r[t.category] = round2((r[t.category] || 0) + t.amount));
  return r;
}
// Ahorro = dinero que entra a cuentas de ahorro desde otras cuentas (menos lo que sale de ellas)
function savedInMonth(key) {
  return round2(txOfMonth(key).filter(t => t.kind === 'transfer').reduce((s, t) => {
    const toS = isSavings(t.toAccountId), fromS = isSavings(t.accountId);
    return s + (toS && !fromS ? t.amount : 0) - (fromS && !toS ? t.amount : 0);
  }, 0));
}

/* ---------- Fijos (recurrentes) ---------- */
const salaryRec = () => state.recurring.find(r => r.role === 'salary');
const monthlySalary = () => { const s = salaryRec(); return s ? round2(s.amount * s.days.length) : 0; };
const savingsTarget = () => round2(monthlySalary() * state.settings.savingsRate / 100);
const fixedMonthly = () => round2(state.recurring.filter(r => r.kind === 'expense' && !r.months)
  .reduce((s, r) => s + r.amount * r.days.length, 0));
function proposedAmount(rec) {
  if (rec.role === 'savings') { const s = salaryRec(); return s ? round2(s.amount * state.settings.savingsRate / 100) : 0; }
  if (rec.role === 'card') return cardDebt(rec.toAccountId);
  return rec.amount;
}
function occurrences(key) {
  const [y, m] = key.split('-').map(Number), ld = lastDay(y, m), out = [];
  for (const r of state.recurring) {
    if (r.months && !r.months.includes(m)) continue;
    for (const d of r.days) {
      const date = ymd(y, m, Math.min(d, ld));
      out.push({ key: r.id + '|' + date, rec: r, date });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
function pendingItems() {
  if (!state.startDate) return [];
  const t = today(), items = [];
  for (let k = state.startDate.slice(0, 7); k <= t.slice(0, 7); k = shiftMonth(k, 1)) {
    for (const o of occurrences(k)) {
      const r = o.rec;
      if (o.date < state.startDate || o.date > t || state.done[o.key]) continue;
      if (r.kind === 'transfer' && (!acc(r.toAccountId) || !acc(r.accountId))) continue;
      if (r.role === 'card' && cardDebt(r.toAccountId) < 0.01) continue;
      items.push({ key: o.key, rec: r, date: o.date, name: r.name, kind: r.kind, amount: proposedAmount(r),
        accountId: r.accountId, toAccountId: r.toAccountId, category: r.category });
    }
  }
  for (const x of state.extraPending) items.push({ ...x, key: 'x|' + x.id, extra: true });
  return items.sort((a, b) => a.date.localeCompare(b.date));
}
function describeSchedule(r) {
  if (r.months) return 'Abr, ago y dic (día 15)';
  if (r.days.length > 1) return 'Cada ' + r.days.join(' y ');
  if (r.role === 'card') return `Desde el día ${r.days[0]} de cada mes`;
  return r.days[0] <= 15 ? 'Quincena del 15' : 'Quincena del 30';
}
function quincenas(key) {
  const [y, m] = key.split('-').map(Number), mid = ymd(y, m, 15), occ = occurrences(key);
  return [1, 2].map(q => {
    const inQ = d => q === 1 ? d <= mid : d > mid;
    let income = 0, fixed = 0;
    for (const o of occ.filter(o => inQ(o.date))) {
      const r = o.rec;
      if (r.role === 'decimo') continue; // el décimo es extra: no cuenta para el presupuesto de la quincena
      if (r.kind === 'income') { income += r.amount; continue; }
      if (r.role === 'card') {
        const paid = state.transactions.find(t => t.recurringId === r.id && t.date === o.date);
        fixed += paid ? paid.amount : state.done[o.key] ? 0 : cardDebt(r.toAccountId);
        continue;
      }
      fixed += proposedAmount(r);
    }
    const spent = state.transactions.filter(t => t.kind === 'expense' && !t.recurringId && t.date.startsWith(key) && inQ(t.date))
      .reduce((s, t) => s + t.amount, 0);
    const free = round2(income - fixed);
    return { q, label: q === 1 ? 'Quincena del 15 (1–15)' : `Quincena del 30 (16–${lastDay(y, m)})`,
      income: round2(income), fixed: round2(fixed), free, spent: round2(spent), left: round2(free - spent) };
  });
}
function confirmPending(key, amount, envelopeId) {
  const it = pendingItems().find(i => i.key === key); if (!it) return;
  if (!(amount > 0)) return toast('Escribe un importe válido');
  const transfer = it.kind === 'transfer';
  state.transactions.push({ id: uid(), kind: it.kind, amount, date: it.date, accountId: it.accountId,
    toAccountId: transfer ? it.toAccountId : undefined, category: transfer ? undefined : it.category,
    note: it.name, recurringId: it.rec?.id });
  if (it.extra) state.extraPending = state.extraPending.filter(x => 'x|' + x.id !== key);
  else state.done[key] = 'done';
  if (envelopeId) allocate(envelopeId, amount);
  let msg = 'Confirmado: ' + it.name;
  if (it.rec?.role === 'decimo') {
    const sav = state.accounts.find(a => a.type === 'savings'), pct = state.settings.decimoPct;
    if (sav && pct > 0) {
      state.extraPending.push({ id: uid(), kind: 'transfer', name: 'Ahorro del décimo', amount: round2(amount * pct / 100),
        date: it.date, accountId: it.accountId, toAccountId: sav.id });
      msg = `Décimo registrado. Te propongo ahorrar el ${pct}%.`;
    }
  }
  if (it.rec?.role === 'card') {
    const left = cardDebt(it.toAccountId);
    if (left >= 0.01) msg = `Pago registrado. Quedan ${money(left)} en la tarjeta y generan intereses.`;
  }
  save(); render(); toast(msg);
}
function skipPending(key) {
  if (key.startsWith('x|')) state.extraPending = state.extraPending.filter(x => 'x|' + x.id !== key);
  else state.done[key] = 'skipped';
  save(); render();
}

/* ---------- Sobres ---------- */
const envAllocated = () => round2(state.envelopes.reduce((s, e) => s + e.allocated, 0));
function allocate(id, amount) {
  const e = state.envelopes.find(e => e.id === id);
  if (e) e.allocated = round2(Math.max(0, e.allocated + amount));
}
function avgMonthlyExpense() {
  const cur = monthKey(new Date()), start = (state.startDate || cur).slice(0, 7);
  const months = [1, 2, 3].map(i => shiftMonth(cur, -i)).filter(k => k >= start);
  if (!months.length) return null;
  return round2(months.reduce((s, k) => s + sum(txOfMonth(k), 'expense'), 0) / months.length);
}
const emergencySuggestion = () => round2(3 * (avgMonthlyExpense() ?? fixedMonthly()));

/* ---------- Entrada rápida ---------- */
function quickAdds() {
  const since = addDays(today(), -120), groups = {};
  const recent = state.transactions.filter(t => t.kind === 'expense' && !t.recurringId && t.note && t.date >= since)
    .sort((a, b) => b.date.localeCompare(a.date));
  for (const t of recent) {
    // se agrupa por nota y categoría; el acceso usa el importe y la cuenta más recientes
    const k = t.note.toLowerCase() + '|' + t.category;
    (groups[k] ||= { t, n: 0 }).n++;
  }
  return Object.values(groups).filter(g => g.n >= 2).sort((a, b) => b.n - a.n).slice(0, 6).map(g => g.t);
}
function suggestFromNote(note, kind) {
  const q = note.trim().toLowerCase(); if (q.length < 2) return null;
  const list = state.transactions.filter(t => t.kind === kind && t.note).sort((a, b) => b.date.localeCompare(a.date));
  return list.find(t => t.note.toLowerCase() === q) || (q.length >= 3 && list.find(t => t.note.toLowerCase().startsWith(q))) || null;
}

/* ---------- Navegación ---------- */
function setView(v) {
  view = v;
  document.querySelectorAll('#tabbar button').forEach(b => b.classList.toggle('active', b.dataset.view === v));
  document.querySelectorAll('main > section').forEach(s => s.hidden = s.id !== 'view-' + v);
  $('monthNav').hidden = !['inicio', 'movimientos', 'plan'].includes(v);
  moveNavPill();
  window.scrollTo({ top: 0 });
}
function moveNavPill() {
  const b = document.querySelector('#tabbar button.active'), p = $('navPill');
  if (!b) { p.style.opacity = 0; return; }
  Object.assign(p.style, { opacity: 1, left: b.offsetLeft + 'px', top: b.offsetTop + 'px',
    width: b.offsetWidth + 'px', height: b.offsetHeight + 'px' });
}
window.addEventListener('resize', moveNavPill);

/* ---------- Inicio ---------- */
function renderInicio() {
  const txs = txOfMonth(viewMonth), t = today();
  const inc = sum(txs, 'income'), exp = sum(txs, 'expense');
  const saved = savedInMonth(viewMonth), target = savingsTarget();
  const nwDate = monthEnd(viewMonth) < t ? monthEnd(viewMonth) : t;
  const spent = spentByCategory(txs);
  let html = '';

  // Aviso de copia de seguridad
  const ref = state.settings.lastBackup || state.startDate;
  if (ref && state.transactions.length && daysBetween(ref, t) > 7)
    html += `<div class="alert info"><span>${state.settings.lastBackup ? `Tu última copia es de hace ${daysBetween(ref, t)} días.` : 'Aún no has hecho ninguna copia de seguridad.'} Tus datos solo están en este dispositivo.</span>
      <button class="btn small" data-act="share">Hacer copia</button></div>`;

  const pend = pendingItems();
  if (pend.length) {
    html += `<div class="card"><div class="card-head"><h2>Por confirmar</h2><span class="tag">${pend.length}</span></div>
      ${pend.map(pendingHtml).join('')}</div>`;
  }

  const pct = target ? Math.min(100, saved / target * 100) : 0;
  html += `<div class="grid stats">
    <div class="card stat"><div class="label">Ingresos</div><div class="value pos">${money(inc)}</div></div>
    <div class="card stat"><div class="label">Gastos</div><div class="value neg">${money(exp)}</div></div>
    <div class="card stat"><div class="label">Ahorro (${state.settings.savingsRate}% del salario)</div>
      <div class="value">${money(saved)}${saved >= target && target ? ' ✓' : ''}</div>
      ${target ? `<div class="muted">de ${money(target)}</div><div class="progress ${saved >= target ? '' : 'warn'}"><div style="width:${pct}%"></div></div>`
        : '<div class="muted">Configura tu quincena en Plan</div>'}</div>
    <div class="card stat"><div class="label">Patrimonio</div><div class="value ${netWorth(nwDate) < 0 ? 'neg' : ''}">${money(netWorth(nwDate))}</div>
      <div class="muted">Cuentas − deudas</div></div>
  </div>`;

  if (state.recurring.length) {
    html += `<div class="card"><h2>Tus quincenas</h2><div class="q-grid">${quincenas(viewMonth).map(q => `<div class="q">
      <div class="muted" style="margin-bottom:6px">${q.label}</div>
      <div class="qline"><span>Cobro</span><b class="pos">${money(q.income)}</b></div>
      <div class="qline"><span>Fijos y ahorro</span><b>−${money(q.fixed)}</b></div>
      <div class="qline total"><span>Libre</span><b>${money(q.free)}</b></div>
      <div class="qline"><span>Gastado</span><b>−${money(q.spent)}</b></div>
      <div class="qline total"><span>Te queda</span><b class="${q.left < 0 ? 'neg' : 'pos'}">${money(q.left)}</b></div>
    </div>`).join('')}</div></div>`;
  }

  html += Object.entries(state.budgets).map(([cat, lim]) => {
    const s = spent[cat] || 0, p = s / lim * 100;
    if (p >= 100) return `<div class="alert over"><span>Te has pasado en <b>${esc(cat)}</b>: ${money(s)} de ${money(lim)} (${p.toFixed(0)}%)</span></div>`;
    if (p >= 80) return `<div class="alert"><span>Cerca del límite en <b>${esc(cat)}</b>: ${money(s)} de ${money(lim)} (${p.toFixed(0)}%)</span></div>`;
    return '';
  }).join('');

  html += `<div class="grid two">
    <div class="card"><h2>Gastos por categoría</h2>${donutHtml(spent)}</div>
    <div class="card"><h2>Últimos 6 meses</h2>${barsHtml()}</div>
  </div>
  <div class="card"><h2>Evolución del patrimonio</h2>${netWorthHtml()}</div>`;
  $('view-inicio').innerHTML = html;
}
function pendingHtml(it) {
  const toSavings = it.kind === 'transfer' && isSavings(it.toAccountId) && state.envelopes.length;
  const where = it.kind === 'transfer' ? `${accName(it.accountId)} → ${accName(it.toAccountId)}` : accName(it.accountId);
  const hint = it.rec?.role === 'card' ? ' · saldo total, puedes cambiarlo' : it.rec?.role === 'decimo' ? ' · importe estimado' : '';
  return `<div class="pend" data-key="${esc(it.key)}">
    <div class="grow"><span class="title">${esc(it.name)}</span><span class="sub">${fmtDate(it.date)} · ${esc(where)}${hint}</span></div>
    <span class="amt ${it.kind === 'income' ? 'pos' : ''}">${money(it.amount)}</span>
    <div class="ctrl">
      <input class="pend-amt" inputmode="decimal" value="${it.amount.toFixed(2)}" aria-label="Importe">
      ${toSavings ? `<select class="pend-env" aria-label="Sobre"><option value="">Sin sobre</option>${options(state.envelopes.map(e => [e.id, e.name]))}</select>` : ''}
      <button class="btn small" data-act="pend-ok">Confirmar</button>
      <button class="btn small ghost" data-act="pend-skip">Omitir</button>
    </div></div>`;
}
function donutHtml(spent) {
  const entries = Object.entries(spent).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((a, [, v]) => a + v, 0);
  if (!total) return '<div class="empty">Sin gastos este mes</div>';
  const r = 58, c = 2 * Math.PI * r;
  let offset = 0;
  const arcs = entries.map(([cat, v]) => {
    const len = v / total * c;
    const seg = `<circle r="${r}" cx="75" cy="75" fill="none" stroke="${colorFor(cat)}" stroke-width="24"
      stroke-dasharray="${len} ${c - len}" stroke-dashoffset="${-offset}" transform="rotate(-90 75 75)"><title>${esc(cat)}: ${money(v)}</title></circle>`;
    offset += len; return seg;
  }).join('');
  return `<div class="donut-wrap">
    <svg viewBox="0 0 150 150" width="150" height="150">${arcs}
      <text x="75" y="71" text-anchor="middle">Total</text>
      <text x="75" y="89" text-anchor="middle" style="fill:var(--text);font-size:12px;font-weight:700">${money(total)}</text></svg>
    <div class="legend">${entries.map(([cat, v]) => `<div><i style="background:${colorFor(cat)}"></i>${esc(cat)}
      <span class="amt">${money(v)} · ${(v / total * 100).toFixed(0)}%</span></div>`).join('')}</div></div>`;
}
function barsHtml() {
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(viewMonth, i - 5));
  const data = months.map(m => { const t = txOfMonth(m); return { m, inc: sum(t, 'income'), exp: sum(t, 'expense') }; });
  const max = Math.max(1, ...data.flatMap(d => [d.inc, d.exp]));
  const W = 360, H = 180, pad = 10, gw = (W - pad) / 6, bw = gw / 3.2, ch = H - 30;
  const bars = data.map((d, i) => {
    const x = pad + i * gw + gw / 2, hi = d.inc / max * ch, he = d.exp / max * ch;
    return `<rect x="${x - bw - 1}" y="${ch - hi + 4}" width="${bw}" height="${hi}" rx="3" fill="var(--income)"><title>Ingresos: ${money(d.inc)}</title></rect>
      <rect x="${x + 1}" y="${ch - he + 4}" width="${bw}" height="${he}" rx="3" fill="var(--expense)"><title>Gastos: ${money(d.exp)}</title></rect>
      <text x="${x}" y="${H - 6}" text-anchor="middle">${monthName(d.m, { month: 'short' })}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%">
    <line x1="${pad}" x2="${W}" y1="${ch + 4}" y2="${ch + 4}" stroke="var(--border)"/>${bars}</svg>
    <div class="legend" style="grid-auto-flow:column;justify-content:start;gap:16px;margin-top:8px">
      <div><i style="background:var(--income)"></i>Ingresos</div><div><i style="background:var(--expense)"></i>Gastos</div></div>`;
}
function netWorthHtml() {
  const t = today(), start = (state.startDate || t).slice(0, 7);
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(viewMonth, i - 5)).filter(m => m >= start && m <= t.slice(0, 7));
  if (months.length < 2) return `<div class="empty">Se irá dibujando mes a mes. Hoy: <b>${money(netWorth(t))}</b></div>`;
  const pts = months.map(m => ({ m, v: netWorth(monthEnd(m) < t ? monthEnd(m) : t) }));
  const vals = pts.map(p => p.v), min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
  const W = 600, H = 170, px = 30, top = 18, ch = H - 50;
  const xy = pts.map((p, i) => [px + i * (W - 2 * px) / (pts.length - 1), top + ch - (p.v - min) / span * ch]);
  const line = xy.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)).join(' ');
  return `<svg viewBox="0 0 ${W} ${H}" width="100%">
    <path d="${line} L${xy.at(-1)[0]} ${top + ch} L${xy[0][0]} ${top + ch} Z" fill="var(--accent)" opacity=".12"/>
    <path d="${line}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>
    ${xy.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="4" fill="var(--accent)"><title>${money(pts[i].v)}</title></circle>
      <text x="${x}" y="${H - 20}" text-anchor="middle">${monthName(pts[i].m, { month: 'short' })}</text>
      <text x="${x}" y="${H - 5}" text-anchor="middle" style="fill:var(--text)">${NUM.format(Math.round(pts[i].v))}</text>`).join('')}
  </svg>`;
}

/* ---------- Movimientos ---------- */
const movFilter = { q: '', kind: '', acc: '' };
function renderMovimientos() {
  const sec = $('view-movimientos');
  if (!sec.innerHTML) sec.innerHTML = `<div class="card">
      <div class="filters">
        <input id="fSearch" type="search" placeholder="Buscar nota o categoría…">
        <select id="fKind"><option value="">Todos</option><option value="income">Ingresos</option><option value="expense">Gastos</option><option value="transfer">Transferencias</option></select>
        <select id="fAcc"></select>
      </div>
      <div id="txList"></div></div>`;
  $('fAcc').innerHTML = `<option value="">Todas las cuentas</option>${accOptions(movFilter.acc)}`;
  const q = movFilter.q.toLowerCase();
  const txs = txOfMonth(viewMonth)
    .filter(t => (!movFilter.kind || t.kind === movFilter.kind)
      && (!movFilter.acc || t.accountId === movFilter.acc || t.toAccountId === movFilter.acc)
      && (!q || ((t.note || '') + ' ' + (t.category || '')).toLowerCase().includes(q)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  let html = '', lastDate = '';
  for (const t of txs) {
    if (t.date !== lastDate) { html += `<div class="day">${cap(fmtDate(t.date, { weekday: 'long', day: 'numeric', month: 'long' }))}</div>`; lastDate = t.date; }
    html += txRowHtml(t);
  }
  $('txList').innerHTML = html || `<div class="empty">No hay movimientos en ${monthName(viewMonth)}.<br>Pulsa <b>+</b> para añadir uno.</div>`;
}
function txRowHtml(t) {
  const isT = t.kind === 'transfer';
  const title = t.note || (isT ? 'Transferencia' : t.category);
  const sub = isT ? `${accName(t.accountId)} → ${accName(t.toAccountId)}` : `${t.category} · ${accName(t.accountId)}`;
  const [sign, cls] = t.kind === 'income' ? ['+', 'pos'] : isT ? ['', ''] : ['−', 'neg'];
  return `<button class="row-item" data-act="tx-edit" data-id="${esc(t.id)}">
    <i class="dot" style="background:${isT ? 'var(--accent)' : colorFor(t.category)}"></i>
    <span class="grow"><span class="title">${esc(title)}</span><span class="sub">${esc(sub)}</span></span>
    <span class="amt ${cls}">${sign}${money(t.amount)}</span></button>`;
}
document.addEventListener('input', e => {
  if (e.target.id === 'fSearch') { movFilter.q = e.target.value; renderMovimientos(); }
});
document.addEventListener('change', e => {
  if (e.target.id === 'fKind') { movFilter.kind = e.target.value; renderMovimientos(); }
  if (e.target.id === 'fAcc') { movFilter.acc = e.target.value; renderMovimientos(); }
});

/* ---------- Cuentas ---------- */
function renderCuentas() {
  const t = today();
  $('view-cuentas').innerHTML = `
    <div class="card stat"><div class="label">Patrimonio total</div><div class="value">${money(netWorth(t))}</div>
      <div class="muted">Lo que tienes menos lo que debes</div></div>
    <div class="card"><div class="card-head"><h2>Tus cuentas</h2><button class="btn small" data-act="acc-new">Añadir</button></div>
      ${state.accounts.map(a => {
        const b = balance(a.id), credit = a.type === 'credit';
        return `<button class="row-item" data-act="acc-edit" data-id="${esc(a.id)}">
          <span class="grow"><span class="title">${esc(a.name)}</span><span class="sub">${ACCOUNT_TYPES[a.type]}</span></span>
          <span class="amt ${b < 0 ? 'neg' : ''}">${credit ? (b < 0 ? 'Debes ' + money(-b) : 'Sin deuda') : money(b)}</span></button>`;
      }).join('') || '<div class="empty">Sin cuentas</div>'}
    </div>`;
}
function openAccountSheet(a) {
  const isNew = !a;
  a = a || { name: '', type: 'bank', initial: 0 };
  openSheet(`<h2>${isNew ? 'Nueva cuenta' : 'Editar cuenta'}</h2>
    <form id="accForm" class="fields" data-id="${esc(a.id || '')}">
      <label class="f full">Nombre<input id="accName" maxlength="30" required value="${esc(a.name)}" placeholder="Ej. Banco General"></label>
      <label class="f">Tipo<select id="accType">${options(Object.entries(ACCOUNT_TYPES), a.type)}</select></label>
      <label class="f"><span id="accInitLabel"></span><input id="accInit" inputmode="decimal" value="${Math.abs(a.initial).toFixed(2)}"></label>
      <p class="muted full" style="margin:0">El saldo inicial es el que tenía la cuenta al empezar a usar la app.</p>
      <div class="full actions">
        ${isNew ? '' : `<button type="button" class="btn ghost danger spacer" data-act="acc-del" data-id="${esc(a.id)}">Eliminar</button>`}
        <button type="button" class="btn ghost" data-act="close">Cancelar</button><button class="btn">Guardar</button></div>
    </form>`);
  const sync = () => $('accInitLabel').textContent = $('accType').value === 'credit' ? 'Deuda inicial' : 'Saldo inicial';
  $('accType').onchange = sync; sync();
}
function saveAccount(form) {
  const id = form.dataset.id, type = $('accType').value, amt = parseAmount($('accInit').value) || 0;
  const data = { name: $('accName').value.trim(), type, initial: type === 'credit' ? -Math.abs(amt) : amt };
  if (!data.name) return;
  if (id) Object.assign(acc(id), data); else state.accounts.push({ id: uid(), ...data });
  save(); closeSheet(); render(); toast('Cuenta guardada');
}
function deleteAccount(id) {
  const used = state.transactions.some(t => t.accountId === id || t.toAccountId === id)
    || state.recurring.some(r => r.accountId === id || r.toAccountId === id);
  if (used) return toast('No se puede eliminar: tiene movimientos o fijos asociados');
  if (!confirm('¿Eliminar esta cuenta?')) return;
  state.accounts = state.accounts.filter(a => a.id !== id);
  save(); closeSheet(); render();
}

/* ---------- Plan: fijos y presupuestos ---------- */
function renderPlan() {
  const spent = spentByCategory(txOfMonth(viewMonth));
  const recRows = state.recurring.map(r => {
    const amount = r.role === 'savings' ? `${state.settings.savingsRate}% · ${money(proposedAmount(r))}`
      : r.role === 'card' ? 'Saldo total' : (r.role === 'decimo' ? '≈ ' : '') + money(r.amount);
    const where = r.kind === 'transfer' ? `${accName(r.accountId)} → ${accName(r.toAccountId)}` : accName(r.accountId);
    return `<button class="row-item" data-act="rec-edit" data-id="${esc(r.id)}">
      <i class="dot" style="background:${r.kind === 'income' ? 'var(--income)' : r.kind === 'transfer' ? 'var(--accent)' : 'var(--expense)'}"></i>
      <span class="grow"><span class="title">${esc(r.name)}</span><span class="sub">${describeSchedule(r)} · ${esc(where)}</span></span>
      <span class="amt">${amount}</span></button>`;
  }).join('');
  const budgets = Object.entries(state.budgets);
  $('view-plan').innerHTML = `
    <div class="card"><div class="card-head"><h2>Fijos</h2><button class="btn small" data-act="rec-new">Añadir fijo</button></div>
      <p class="muted" style="margin:0 0 6px">Cada fijo aparece en Inicio para confirmarlo en su fecha.</p>
      ${recRows || '<div class="empty">Sin fijos</div>'}
      <div class="qline total"><span>Gastos fijos al mes</span><b>${money(fixedMonthly())}</b></div>
      <div class="qline"><span>Salario neto al mes</span><b class="pos">${money(monthlySalary())}</b></div>
    </div>
    <div class="card">
      <h2>Presupuestos mensuales</h2>
      <form id="budgetForm" class="row">
        <label class="f">Categoría<select id="bCategory">${catOptions('expense')}</select></label>
        <label class="f">Límite al mes<input id="bLimit" inputmode="decimal" required placeholder="0.00"></label>
        <button class="btn">Guardar</button>
      </form>
      <p class="muted">Pon 0 para quitar un presupuesto.</p>
      ${budgets.length ? budgets.map(([cat, lim]) => {
        const s = spent[cat] || 0, p = s / lim * 100, left = lim - s;
        return `<div class="item"><div class="top"><b>${esc(cat)}</b><span class="muted">${money(s)} / ${money(lim)}</span></div>
          <div class="progress ${p >= 100 ? 'over' : p >= 80 ? 'warn' : ''}"><div style="width:${Math.min(100, p)}%"></div></div>
          <div class="muted" style="margin-top:4px">${left >= 0 ? 'Quedan ' + money(left) : 'Excedido en ' + money(-left)}</div></div>`;
      }).join('') : '<div class="empty">Aún no tienes presupuestos.</div>'}
    </div>`;
}
function openRecSheet(r) {
  const isNew = !r;
  const defAcc = state.accounts.find(a => a.type === 'bank')?.id || state.accounts[0]?.id;
  r = r || { role: null, kind: 'expense', name: '', amount: 0, accountId: defAcc, category: state.categories.expense[0], days: [15], months: null };
  const role = r.role, transfer = r.kind === 'transfer';
  openSheet(`<h2>${isNew ? 'Nuevo fijo' : 'Editar fijo'}</h2>
    <form id="recForm" class="fields" data-id="${esc(r.id || '')}">
      ${role ? '' : `<div class="seg full" id="recKind">${['expense', 'income'].map(k => `<button type="button" data-kind="${k}">${KIND_LABEL[k]}</button>`).join('')}</div>`}
      <label class="f full">Nombre<input id="recName" maxlength="40" required value="${esc(r.name)}" placeholder="Ej. Alquiler"></label>
      ${['savings', 'card'].includes(role) ? '' : `<label class="f">${role === 'decimo' ? 'Importe estimado' : role === 'salary' ? 'Neto por quincena' : 'Importe'}
        <input id="recAmount" inputmode="decimal" required value="${r.amount ? r.amount.toFixed(2) : ''}" placeholder="0.00"></label>`}
      ${transfer ? '' : `<label class="f">Categoría<select id="recCat"></select></label>`}
      <label class="f">${transfer ? 'Desde' : 'Cuenta'}<select id="recAcc">${accOptions(r.accountId, a => a.type !== 'credit' || !transfer)}</select></label>
      ${role === null ? `<label class="f">Se paga con<select id="recDay">${options([['15', 'Quincena del 15'], ['30', 'Quincena del 30']], r.days[0] <= 15 ? '15' : '30')}</select></label>` : ''}
      ${role === 'card' ? `<label class="f">Día de pago (desde)<input id="recDay" type="number" min="1" max="28" value="${r.days[0]}"></label>` : ''}
      ${role === 'savings' ? `<p class="muted full" style="margin:0">Se propone el ${state.settings.savingsRate}% de cada quincena. El porcentaje se cambia en Ajustes.</p>` : ''}
      ${role === 'card' ? `<p class="muted full" style="margin:0">A partir de ese día se propone pagar el saldo total, y puedes cambiar el importe al confirmar.</p>` : ''}
      <div class="full actions">
        ${isNew || role === 'salary' ? '' : `<button type="button" class="btn ghost danger spacer" data-act="rec-del" data-id="${esc(r.id)}">Eliminar</button>`}
        <button type="button" class="btn ghost" data-act="close">Cancelar</button><button class="btn">Guardar</button></div>
    </form>`);
  let kind = r.kind;
  const setKind = k => {
    kind = k;
    document.querySelectorAll('#recKind button').forEach(b => b.className = b.dataset.kind === k ? 'on-' + k : '');
    if ($('recCat')) $('recCat').innerHTML = catOptions(k, r.category);
  };
  $('recKind')?.addEventListener('click', e => { if (e.target.dataset.kind) setKind(e.target.dataset.kind); });
  setKind(kind);
  $('recForm').getKind = () => kind;
}
function saveRec(form) {
  const id = form.dataset.id, existing = state.recurring.find(r => r.id === id);
  const r = existing || { id: uid(), role: null, months: null };
  r.name = $('recName').value.trim();
  if (!r.role) r.kind = form.getKind();
  if ($('recAmount')) { const a = parseAmount($('recAmount').value); if (!(a > 0)) return toast('Escribe un importe válido'); r.amount = a; }
  if ($('recCat')) r.category = $('recCat').value;
  r.accountId = $('recAcc').value;
  if (r.role === null) r.days = [Number($('recDay').value)];
  if (r.role === 'card') r.days = [Math.min(28, Math.max(1, Number($('recDay').value) || 14))];
  if (!existing) state.recurring.push(r);
  save(); closeSheet(); render(); toast('Fijo guardado');
}
function deleteRec(id) {
  if (!confirm('¿Eliminar este fijo? Los movimientos ya confirmados se conservan.')) return;
  state.recurring = state.recurring.filter(r => r.id !== id);
  save(); closeSheet(); render();
}

/* ---------- Metas (sobres) ---------- */
function renderMetas() {
  const total = savingsTotal(), inEnv = envAllocated(), free = round2(total - inEnv);
  const cur = monthKey(new Date()), saved = savedInMonth(cur), target = savingsTarget();
  const hasSavings = state.accounts.some(a => a.type === 'savings');
  const sugg = emergencySuggestion();
  $('view-metas').innerHTML = `
    <div class="card"><h2>Ahorro de ${monthName(cur, { month: 'long' })}</h2>
      ${target ? `<div class="qline"><span>Llevas</span><b>${money(saved)} de ${money(target)}</b></div>
        <div class="progress ${saved >= target ? '' : 'warn'}"><div style="width:${Math.min(100, saved / target * 100)}%"></div></div>
        <p class="muted" style="margin:6px 0 0">${saved >= target ? '¡Objetivo del ' + state.settings.savingsRate + '% cumplido!' : 'Te faltan ' + money(target - saved) + ' para llegar al ' + state.settings.savingsRate + '%.'}</p>`
        : '<p class="muted">Añade tu salario en Plan para calcular tu objetivo.</p>'}
    </div>
    <div class="card"><h2>Tus sobres</h2>
      ${hasSavings ? `<div class="qline"><span>En cuentas de ahorro</span><b>${money(total)}</b></div>
        <div class="qline"><span>Repartido en sobres</span><b>${money(inEnv)}</b></div>
        <div class="qline total"><span>Sin asignar</span><b class="${free < 0 ? 'neg' : ''}">${money(free)}</b></div>
        ${free < 0 ? '<div class="alert over" style="margin-top:8px"><span>Tus sobres suman más que tu ahorro. Quita dinero de algún sobre.</span></div>' : ''}`
        : '<p class="muted">Crea una cuenta de tipo Ahorro en Cuentas para repartirla en sobres.</p>'}
      ${state.envelopes.map(e => {
        const p = e.target ? Math.min(100, e.allocated / e.target * 100) : 0;
        return `<div class="item" data-env="${esc(e.id)}"><div class="top"><b>${esc(e.name)} ${e.allocated >= e.target ? '🎉' : ''}</b>
            <button class="icon" data-act="env-del" title="Eliminar">✕</button></div>
          <div class="progress"><div style="width:${p}%"></div></div>
          <div class="muted" style="margin:4px 0 8px">${money(e.allocated)} de ${money(e.target)} (${p.toFixed(0)}%)</div>
          <div style="display:flex;gap:6px"><input inputmode="decimal" placeholder="Cantidad" style="width:120px">
            <button class="btn small" data-act="env-add">Asignar</button>
            <button class="btn small ghost" data-act="env-sub">Quitar</button></div></div>`;
      }).join('')}
    </div>
    <div class="card"><h2>Nuevo sobre</h2>
      <form id="envForm" class="row">
        <label class="f">Nombre<input id="eName" maxlength="40" required placeholder="Ej. Fondo de emergencia"></label>
        <label class="f">Objetivo<input id="eTarget" inputmode="decimal" required placeholder="0.00"></label>
        <button class="btn">Crear</button>
      </form>
      ${sugg ? `<p class="muted">Fondo de emergencia sugerido: <b>${money(sugg)}</b>, que son 3 meses de ${avgMonthlyExpense() === null ? 'tus gastos fijos' : 'tu gasto medio'}.</p>` : ''}
    </div>`;
}
function envAction(act, id, input) {
  const e = state.envelopes.find(e => e.id === id); if (!e) return;
  if (act === 'env-del') {
    if (!confirm(`¿Eliminar el sobre "${e.name}"? El dinero vuelve a "sin asignar".`)) return;
    state.envelopes = state.envelopes.filter(x => x !== e);
  } else {
    const v = parseAmount(input.value); if (!(v > 0)) { input.focus(); return; }
    if (act === 'env-add') {
      const free = round2(savingsTotal() - envAllocated());
      if (v > free) return toast(`Solo tienes ${money(Math.max(0, free))} sin asignar`);
      allocate(id, v);
    } else allocate(id, -Math.min(v, e.allocated));
  }
  save(); render();
}

/* ---------- Ajustes ---------- */
function renderAjustes() {
  const lb = state.settings.lastBackup;
  $('view-ajustes').innerHTML = `
    <div class="card"><h2>Ahorro</h2>
      <form id="rateForm" class="row">
        <label class="f">% de tu salario a ahorrar<input id="sRate" type="number" min="0" max="100" value="${state.settings.savingsRate}"></label>
        <label class="f">% del décimo a ahorrar<input id="sDecimo" type="number" min="0" max="100" value="${state.settings.decimoPct}"></label>
        <button class="btn">Guardar</button>
      </form></div>
    <div class="card"><h2>Copia de seguridad</h2>
      <p class="muted">Tus datos solo están en este dispositivo. ${lb ? 'Última copia: ' + fmtDate(lb, { day: 'numeric', month: 'long', year: 'numeric' }) + '.' : 'Aún no has hecho ninguna copia.'}
        Envíatela por WhatsApp o guárdala en Drive. Para verla en el PC, abre la app allí y usa <b>Importar</b>.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn" data-act="share">Compartir copia</button>
        <button class="btn ghost" data-act="import">Importar copia</button>
        <button class="btn ghost" data-act="export-csv">Exportar CSV (Excel)</button>
      </div></div>
    <div class="card"><h2>Categorías</h2>
      <form id="catForm" class="row">
        <label class="f">Tipo<select id="catType"><option value="expense">Gasto</option><option value="income">Ingreso</option></select></label>
        <label class="f">Nombre<input id="catName" maxlength="30" required></label>
        <button class="btn">Añadir</button>
      </form>
      <div style="margin-top:12px">${['expense', 'income'].map(type => `<div style="margin-bottom:8px"><span class="muted">${type === 'expense' ? 'Gastos' : 'Ingresos'}:</span>
        ${state.categories[type].map(c => `<span class="tag" style="margin:2px">${esc(c)} <button class="icon" style="padding:0 2px" data-act="cat-del" data-type="${type}" data-cat="${esc(c)}" title="Quitar">×</button></span>`).join('')}</div>`).join('')}</div>
    </div>
    <div class="card"><h2>Instalar en el celular</h2>
      <p class="muted" style="margin:0"><b>Android (Chrome):</b> menú ⋮ → <i>Añadir a la pantalla de inicio</i> o <i>Instalar app</i>.<br>
        <b>iPhone (Safari):</b> botón Compartir → <i>Añadir a pantalla de inicio</i>.</p></div>
    <div class="card"><h2>Empezar de cero</h2>
      <p class="muted">Borra todos los datos de este dispositivo y abre de nuevo el asistente inicial.</p>
      <button class="btn ghost danger" data-act="reset">Borrar todo</button></div>`;
}
function download(name, content, mime) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type: mime }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
async function shareBackup() {
  // .txt porque los menús de compartir de Android no aceptan archivos .json
  const name = `finanzas-copia-${today()}.txt`, json = JSON.stringify(state);
  const file = new File([json], name, { type: 'text/plain' });
  try {
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'Copia de Mis Finanzas' });
    else download(name, json, 'text/plain');
    state.settings.lastBackup = today(); save(); render(); toast('Copia creada');
  } catch (e) { if (e.name !== 'AbortError') toast('No se pudo compartir: ' + e.message); }
}
function exportCsv() {
  const rows = [['fecha', 'tipo', 'cuenta', 'hacia', 'categoria', 'importe', 'nota'],
    ...[...state.transactions].sort((a, b) => a.date.localeCompare(b.date)).map(t =>
      [t.date, KIND_LABEL[t.kind], accName(t.accountId), t.toAccountId ? accName(t.toAccountId) : '', t.category || '', t.amount.toFixed(2), t.note || ''])];
  download(`movimientos-${today()}.csv`, '﻿' + rows.map(r => r.map(v => `"${String(v).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`).join(';')).join('\n'), 'text/csv');
}
$('importFile').onchange = async e => {
  const file = e.target.files[0]; if (!file) return;
  e.target.value = ''; // así se puede volver a elegir el mismo archivo aunque se cancele
  try {
    const data = JSON.parse(await file.text());
    if (data.version !== 2 || !Array.isArray(data.transactions) || !Array.isArray(data.accounts)) throw new Error('no es una copia de esta app');
    if (data.transactions.some(t => !isDate(t?.date) || !(Number(t.amount) > 0))) throw new Error('hay movimientos sin fecha o importe válido');
    if (state.setupDone && !confirm('Esto reemplazará los datos de este dispositivo. ¿Continuar?')) return;
    state = normalize(data); save();
    wiz = null; $('overlay').classList.remove('wizard');
    closeSheet(); render(); setView('inicio'); toast('Copia importada');
  } catch (err) { alert('No se pudo importar: ' + err.message); }
};

/* ---------- Hoja de movimiento ---------- */
function openTxSheet(t = null) {
  if (!state.accounts.length) return toast('Primero crea una cuenta');
  const quick = t ? [] : quickAdds();
  const lastAcc = acc(state.settings.lastAccountId) ? state.settings.lastAccountId : state.accounts[0].id;
  const notes = [...new Set(state.transactions.filter(x => x.note).sort((a, b) => b.date.localeCompare(a.date)).map(x => x.note))].slice(0, 40);
  openSheet(`<h2>${t ? 'Editar movimiento' : 'Nuevo movimiento'}</h2>
    ${quick.length ? `<div class="chips">${quick.map((q, i) => `<button class="chip" data-act="quick" data-i="${i}">${esc(q.note)} · ${money(q.amount)}</button>`).join('')}</div>` : ''}
    <form id="txForm" class="fields" data-id="${esc(t?.id || '')}">
      <div class="seg full" id="txKind">${['expense', 'income', 'transfer'].map(k => `<button type="button" data-kind="${k}">${KIND_LABEL[k]}</button>`).join('')}</div>
      <input id="txAmount" class="amount-input full" inputmode="decimal" placeholder="0.00" autocomplete="off" value="${t ? t.amount.toFixed(2) : ''}" aria-label="Importe">
      <label class="f full">Nota<input id="txNote" list="noteList" maxlength="60" autocomplete="off" value="${esc(t?.note || '')}" placeholder="Ej. Riba Smith"></label>
      <label class="f" id="catWrap">Categoría<select id="txCategory"></select></label>
      <label class="f"><span id="accLabel">Cuenta</span><select id="txAccount">${accOptions(t?.accountId || lastAcc)}</select></label>
      <label class="f" id="toWrap">Hacia<select id="txTo">${accOptions(t?.toAccountId || state.accounts.find(a => a.type === 'savings')?.id)}</select></label>
      <label class="f" id="envWrap">Sobre<select id="txEnv"><option value="">Sin sobre</option>${options(state.envelopes.map(e => [e.id, e.name]))}</select></label>
      <label class="f">Fecha<input id="txDate" type="date" value="${esc(t?.date || today())}" required></label>
      <div class="full actions">
        ${t ? `<button type="button" class="btn ghost danger spacer" data-act="tx-del" data-id="${esc(t.id)}">Eliminar</button>` : ''}
        <button type="button" class="btn ghost" data-act="close">Cancelar</button><button class="btn">Guardar</button></div>
    </form>
    <datalist id="noteList">${notes.map(n => `<option value="${esc(n)}">`).join('')}</datalist>`);
  let kind = t?.kind || 'expense', catTouched = !!t;
  const syncTransfer = () => {
    const tr = kind === 'transfer';
    $('catWrap').hidden = tr; $('toWrap').hidden = !tr;
    $('accLabel').textContent = tr ? 'Desde' : 'Cuenta';
    $('envWrap').hidden = !(tr && !t && isSavings($('txTo').value) && state.envelopes.length);
  };
  const setKind = k => {
    kind = k;
    document.querySelectorAll('#txKind button').forEach(b => b.className = b.dataset.kind === k ? 'on-' + k : '');
    if (k !== 'transfer') $('txCategory').innerHTML = catOptions(k, t?.kind === k ? t.category : undefined);
    if (t?.category && !state.categories[k].includes(t.category) && t.kind === k)
      $('txCategory').insertAdjacentHTML('beforeend', `<option selected>${esc(t.category)}</option>`);
    syncTransfer();
  };
  $('txKind').addEventListener('click', e => { if (e.target.dataset.kind) setKind(e.target.dataset.kind); });
  $('txTo').onchange = syncTransfer;
  $('txCategory').onchange = () => catTouched = true;
  $('txNote').addEventListener('input', () => {
    if (catTouched || kind === 'transfer') return;
    const s = suggestFromNote($('txNote').value, kind);
    if (s) { $('txCategory').value = s.category; if (acc(s.accountId)) $('txAccount').value = s.accountId; }
  });
  setKind(kind);
  $('txForm').getKind = () => kind;
  if (!t) $('txAmount').focus();
}
function saveTx(form) {
  const id = form.dataset.id, kind = form.getKind(), amount = parseAmount($('txAmount').value);
  if (!(amount > 0)) { $('txAmount').focus(); return toast('Escribe un importe válido'); }
  const tx = { id: id || uid(), kind, amount, date: $('txDate').value || today(), accountId: $('txAccount').value,
    note: $('txNote').value.trim() };
  if (kind === 'transfer') {
    tx.toAccountId = $('txTo').value;
    if (tx.toAccountId === tx.accountId) return toast('Elige dos cuentas distintas');
  } else tx.category = $('txCategory').value;
  const old = state.transactions.find(x => x.id === id);
  if (old) { tx.recurringId = old.recurringId; state.transactions = state.transactions.map(x => x.id === id ? tx : x); }
  else {
    state.transactions.push(tx);
    if (kind === 'transfer' && $('txEnv').value && isSavings(tx.toAccountId)) allocate($('txEnv').value, amount);
  }
  if (kind !== 'transfer') state.settings.lastAccountId = tx.accountId;
  save(); closeSheet(); render(); toast(old ? 'Movimiento actualizado' : 'Movimiento añadido');
}
function deleteTx(id) {
  const t = state.transactions.find(x => x.id === id); if (!t) return;
  if (!confirm('¿Eliminar este movimiento?')) return;
  state.transactions = state.transactions.filter(x => x !== t);
  if (t.recurringId) delete state.done[t.recurringId + '|' + t.date]; // el fijo vuelve a quedar pendiente
  save(); closeSheet(); render();
}
function quickAdd(i) {
  const q = quickAdds()[i]; if (!q) return;
  const tx = { id: uid(), kind: 'expense', amount: q.amount, date: today(), accountId: q.accountId, category: q.category, note: q.note };
  state.transactions.push(tx); save(); closeSheet(); render();
  toast(`${q.note} · ${money(q.amount)} añadido`, () => {
    state.transactions = state.transactions.filter(x => x.id !== tx.id); save(); render();
  });
}

/* ---------- Hojas modales y avisos ---------- */
function openSheet(html) {
  $('sheet').innerHTML = html; $('overlay').hidden = false;
  document.body.style.overflow = 'hidden';
}
function closeSheet() {
  if (wiz) return;
  $('overlay').hidden = true; $('sheet').innerHTML = ''; document.body.style.overflow = '';
}
$('overlay').addEventListener('click', e => { if (e.target.id === 'overlay') closeSheet(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
let toastTimer;
function toast(msg, undo) {
  const el = $('toast');
  el.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button class="btn small ghost" id="undoBtn">Deshacer</button>' : ''}`;
  el.classList.add('show');
  if (undo) $('undoBtn').onclick = () => { undo(); el.classList.remove('show'); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), undo ? 5000 : 3200);
}

/* ---------- Asistente inicial ---------- */
let wiz = null;
function startWizard() {
  wiz = {
    step: 0,
    accounts: [
      { use: true, name: 'Banco', type: 'bank', amount: '' },
      { use: true, name: 'Efectivo', type: 'cash', amount: '' },
      { use: true, name: 'Ahorro', type: 'savings', amount: '' },
      { use: false, name: 'Tarjeta de crédito', type: 'credit', amount: '' }],
    salary: '', salaryAcc: 0, decimo: true, rate: 20, decimoPct: 50,
    fixed: [
      { name: '', amount: '', category: 'Alquiler/Hipoteca', q: '15', acc: 0 },
      { name: '', amount: '', category: 'Internet/Celular', q: '30', acc: 0 }],
    cardDay: 14, cardFrom: 0, emergency: true, emergencyTarget: ''
  };
  $('overlay').classList.add('wizard');
  renderWizard();
  $('overlay').hidden = false; document.body.style.overflow = 'hidden';
}
const wizAccs = (filter = () => true) => wiz.accounts.map((a, i) => ({ ...a, i })).filter(a => a.use && a.name.trim() && filter(a));
const wizAccOptions = (sel, filter) => wizAccs(filter).map(a => `<option value="${a.i}"${a.i == sel ? ' selected' : ''}>${esc(a.name)}</option>`).join('');
const wizNum = v => parseAmount(v) || 0;
function wizFixedMonthly() { return round2(wiz.fixed.reduce((s, f) => s + (f.name.trim() ? wizNum(f.amount) : 0), 0)); }
function renderWizard() {
  const w = wiz, steps = 4;
  const bar = `<div class="steps">${Array.from({ length: steps }, (_, i) => `<i class="${i <= w.step ? 'on' : ''}"></i>`).join('')}</div>`;
  let body = '';
  if (w.step === 0) {
    body = `<h2>¡Bienvenido! Tus cuentas</h2>
      <p class="muted">Marca las cuentas que usas y escribe cuánto tienes hoy en cada una. Puedes cambiar los nombres, por ejemplo "Banco General".</p>
      ${w.accounts.map((a, i) => `<div class="wrow acc">
        <input type="checkbox" data-w="accounts.${i}.use" ${a.use ? 'checked' : ''} aria-label="Usar cuenta">
        <label class="f">${ACCOUNT_TYPES[a.type]}<input data-w="accounts.${i}.name" value="${esc(a.name)}" maxlength="30"></label>
        <label class="f">${a.type === 'credit' ? 'Deuda actual' : 'Saldo hoy'}<input data-w="accounts.${i}.amount" inputmode="decimal" placeholder="0.00" value="${esc(a.amount)}"></label>
      </div>`).join('')}
      <div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap">${Object.entries(ACCOUNT_TYPES).map(([t, l]) =>
        `<button class="chip" data-act="wiz-add-acc" data-type="${t}">+ ${l}</button>`).join('')}</div>`;
  } else if (w.step === 1) {
    body = `<h2>Tu quincena</h2>
      <p class="muted">Escribe lo que te llega al banco cada quincena, ya descontados la CSS, el Seguro Educativo y el ISR.</p>
      <div class="fields">
        <label class="f">Neto por quincena<input data-w="salary" inputmode="decimal" placeholder="0.00" value="${esc(w.salary)}"></label>
        <label class="f">Te pagan en<select data-w="salaryAcc">${wizAccOptions(w.salaryAcc, a => a.type !== 'credit')}</select></label>
        <label class="f">% a ahorrar<input data-w="rate" type="number" min="0" max="100" value="${w.rate}"></label>
        <label class="check full"><input type="checkbox" data-w="decimo" ${w.decimo ? 'checked' : ''}> Cobro décimo tercer mes (15 de abril, agosto y diciembre)</label>
        ${w.decimo ? `<label class="f">% del décimo a ahorrar<input data-w="decimoPct" type="number" min="0" max="100" value="${w.decimoPct}"></label>` : ''}
      </div>
      <div class="note" id="wizSummary"></div>`;
  } else if (w.step === 2) {
    const hasCard = wizAccs(a => a.type === 'credit').length > 0;
    body = `<h2>Gastos fijos</h2>
      <p class="muted">Gastos que pagas todos los meses por el mismo importe. Indica con qué quincena los pagas.</p>
      ${w.fixed.map((f, i) => `<div class="wrow fix">
        <label class="f">Nombre<input data-w="fixed.${i}.name" value="${esc(f.name)}" maxlength="40" placeholder="${i === 0 ? 'Ej. Alquiler' : i === 1 ? 'Ej. Teléfono' : 'Nombre'}"></label>
        <label class="f">Importe al mes<input data-w="fixed.${i}.amount" inputmode="decimal" placeholder="0.00" value="${esc(f.amount)}"></label>
        <button class="icon" data-act="wiz-del-fixed" data-i="${i}" aria-label="Quitar" style="align-self:end">✕</button>
        <label class="f">Categoría<select data-w="fixed.${i}.category">${catOptions('expense', f.category)}</select></label>
        <label class="f">Se paga con<select data-w="fixed.${i}.q">${options([['15', 'Quincena del 15'], ['30', 'Quincena del 30']], f.q)}</select></label>
      </div>`).join('')}
      <button class="chip" data-act="wiz-add-fixed" style="margin-top:10px">+ Añadir gasto fijo</button>
      ${hasCard ? `<h2 style="margin-top:18px">Tarjeta de crédito</h2><div class="fields">
        <label class="f">Pago a partir del día<input data-w="cardDay" type="number" min="1" max="28" value="${w.cardDay}"></label>
        <label class="f">Pagas desde<select data-w="cardFrom">${wizAccOptions(w.cardFrom, a => a.type !== 'credit')}</select></label></div>` : ''}
      <div class="note" id="wizSummary"></div>`;
  } else {
    if (!w.emergencyTarget) w.emergencyTarget = (3 * wizFixedMonthly()).toFixed(2);
    body = `<h2>Fondo de emergencia</h2>
      <p class="muted">Es tu primer sobre de ahorro: dinero apartado para imprevistos. Se recomienda tener entre 3 y 6 meses de gastos.</p>
      <div class="fields">
        <label class="check full"><input type="checkbox" data-w="emergency" ${w.emergency ? 'checked' : ''}> Crear el sobre "Fondo de emergencia"</label>
        ${w.emergency ? `<label class="f full">Objetivo<input data-w="emergencyTarget" inputmode="decimal" value="${esc(w.emergencyTarget)}"></label>` : ''}
      </div>
      <div class="note">Sugerido: 3 meses de tus gastos fijos (${money(3 * wizFixedMonthly())}). Cuando tengas historial, la app lo recalculará con tu gasto real.</div>`;
  }
  const last = w.step === steps - 1;
  $('sheet').innerHTML = `${bar}${body}
    <div class="actions" style="margin-top:16px">
      ${w.step ? '<button class="btn ghost spacer" data-act="wiz-back">Atrás</button>' : `<button class="btn ghost spacer" data-act="import">Tengo una copia</button>`}
      <button class="btn" data-act="${last ? 'wiz-finish' : 'wiz-next'}">${last ? 'Empezar' : 'Siguiente'}</button></div>`;
  updateWizSummary();
}
function updateWizSummary() {
  const el = $('wizSummary'); if (!el) return;
  const sal = wizNum(wiz.salary), rate = Number(wiz.rate) || 0, save = round2(sal * rate / 100);
  const hasSav = wizAccs(a => a.type === 'savings').length > 0;
  if (wiz.step === 1) {
    el.innerHTML = sal ? `Cobras <b>${money(sal * 2)}</b> al mes. Cada quincena te propondré pasar <b>${money(save)}</b> a ahorro, <b>${money(save * 2)}</b> al mes.`
      + (hasSav ? '' : '<br><span class="neg">Activa una cuenta de Ahorro en el paso 1 para las transferencias.</span>')
      : 'Escribe tu quincena neta para calcular tu ahorro.';
  } else {
    const q = ['15', '30'].map(qq => round2(sal - save - wiz.fixed.reduce((s, f) => s + (f.name.trim() && f.q === qq ? wizNum(f.amount) : 0), 0)));
    el.innerHTML = `Fijos al mes: <b>${money(wizFixedMonthly())}</b><br>Libre en la quincena del 15: <b class="${q[0] < 0 ? 'neg' : ''}">${money(q[0])}</b>
      · del 30: <b class="${q[1] < 0 ? 'neg' : ''}">${money(q[1])}</b><br><span class="muted">Ya descontado el ahorro.</span>`;
  }
}
function wizSet(path, value) {
  const keys = path.split('.'), last = keys.pop();
  keys.reduce((o, k) => o[k], wiz)[last] = value;
}
document.addEventListener('input', e => {
  const p = e.target.dataset?.w; if (!wiz || !p) return;
  wizSet(p, e.target.type === 'checkbox' ? e.target.checked : e.target.value);
  updateWizSummary();
});
document.addEventListener('change', e => {
  const p = e.target.dataset?.w; if (!wiz || !p) return;
  wizSet(p, e.target.type === 'checkbox' ? e.target.checked : e.target.value);
  if (e.target.type === 'checkbox') renderWizard(); else updateWizSummary();
});
function wizNext() {
  if (wiz.step === 0 && !wizAccs().length) return toast('Marca al menos una cuenta');
  if (wiz.step === 0) {
    const firstPay = wizAccs(a => a.type !== 'credit')[0];
    if (!firstPay) return toast('Necesitas al menos una cuenta que no sea tarjeta');
    for (const k of ['salaryAcc', 'cardFrom']) if (!wizAccs(a => a.type !== 'credit').some(a => a.i == wiz[k])) wiz[k] = firstPay.i;
    wiz.fixed.forEach(f => f.acc = wiz.salaryAcc);
  }
  wiz.step++; renderWizard(); $('sheet').scrollTop = 0;
}
function finishWizard() {
  const w = wiz, s = defaultState(), idMap = {};
  wizAccs().forEach(a => {
    const amt = wizNum(a.amount), id = uid(); idMap[a.i] = id;
    s.accounts.push({ id, name: a.name.trim(), type: a.type, initial: a.type === 'credit' ? -Math.abs(amt) : amt });
  });
  const payAcc = idMap[w.salaryAcc] || s.accounts.find(a => a.type !== 'credit').id;
  const sal = wizNum(w.salary);
  if (sal > 0) {
    s.recurring.push({ id: uid(), role: 'salary', kind: 'income', name: 'Quincena', amount: sal, accountId: payAcc, category: 'Salario', days: [15, 30], months: null });
    const sav = s.accounts.find(a => a.type === 'savings');
    if (sav) s.recurring.push({ id: uid(), role: 'savings', kind: 'transfer', name: 'Ahorro de la quincena', amount: 0, accountId: payAcc, toAccountId: sav.id, days: [15, 30], months: null });
    if (w.decimo) s.recurring.push({ id: uid(), role: 'decimo', kind: 'income', name: 'Décimo tercer mes', amount: round2(sal * 2 / 3), accountId: payAcc, category: 'Décimo tercer mes', days: [15], months: DECIMO_MONTHS });
  }
  for (const f of w.fixed) {
    const amt = wizNum(f.amount);
    if (f.name.trim() && amt > 0) s.recurring.push({ id: uid(), role: null, kind: 'expense', name: f.name.trim(), amount: amt, accountId: payAcc, category: f.category, days: [Number(f.q)], months: null });
  }
  for (const card of s.accounts.filter(a => a.type === 'credit')) {
    s.recurring.push({ id: uid(), role: 'card', kind: 'transfer', name: 'Pagar ' + card.name, amount: 0,
      accountId: idMap[w.cardFrom] || payAcc, toAccountId: card.id, days: [Math.min(28, Math.max(1, Number(w.cardDay) || 14))], months: null });
  }
  if (w.emergency && wizNum(w.emergencyTarget) > 0) s.envelopes.push({ id: uid(), name: 'Fondo de emergencia', target: wizNum(w.emergencyTarget), allocated: 0 });
  s.settings.savingsRate = Math.min(100, Math.max(0, Number(w.rate) || 0));
  s.settings.decimoPct = Math.min(100, Math.max(0, Number(w.decimoPct) || 0));
  s.settings.lastAccountId = payAcc;
  s.setupDone = true; s.startDate = today();
  state = s; wiz = null; save();
  navigator.storage?.persist?.(); // pide al navegador que no borre los datos por falta de espacio
  $('overlay').classList.remove('wizard'); closeSheet(); render(); setView('inicio');
  toast('¡Listo! Pulsa + para apuntar tu primer gasto');
}

/* ---------- Eventos globales ---------- */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const { act, id } = el.dataset;
  switch (act) {
    case 'tab': return setView(el.dataset.view);
    case 'settings': return setView('ajustes');
    case 'prev': viewMonth = shiftMonth(viewMonth, -1); return render();
    case 'next': viewMonth = shiftMonth(viewMonth, 1); return render();
    case 'fab': return openTxSheet();
    case 'close': return closeSheet();
    case 'quick': return quickAdd(Number(el.dataset.i));
    case 'tx-edit': return openTxSheet(state.transactions.find(t => t.id === id));
    case 'tx-del': return deleteTx(id);
    case 'pend-ok': {
      const box = el.closest('.pend');
      return confirmPending(box.dataset.key, parseAmount(box.querySelector('.pend-amt').value), box.querySelector('.pend-env')?.value);
    }
    case 'pend-skip': return skipPending(el.closest('.pend').dataset.key);
    case 'acc-new': return openAccountSheet();
    case 'acc-edit': return openAccountSheet(acc(id));
    case 'acc-del': return deleteAccount(id);
    case 'rec-new': return openRecSheet();
    case 'rec-edit': return openRecSheet(state.recurring.find(r => r.id === id));
    case 'rec-del': return deleteRec(id);
    case 'env-add': case 'env-sub': case 'env-del': {
      const box = el.closest('[data-env]');
      return envAction(act, box.dataset.env, box.querySelector('input'));
    }
    case 'cat-del': {
      const { type, cat } = el.dataset;
      if (state.categories[type].length <= 1) return toast('Debe quedar al menos una categoría');
      if (!confirm(`¿Quitar la categoría "${cat}"? Los movimientos existentes la conservan.`)) return;
      state.categories[type] = state.categories[type].filter(c => c !== cat);
      if (type === 'expense') delete state.budgets[cat];
      save(); return render();
    }
    case 'share': return shareBackup();
    case 'import': return $('importFile').click();
    case 'export-csv': return exportCsv();
    case 'reset':
      if (!confirm('¿Borrar TODOS los datos de este dispositivo? Esta acción no se puede deshacer.')) return;
      state = defaultState(); save(); render(); return startWizard();
    case 'wiz-next': return wizNext();
    case 'wiz-back': wiz.step--; return renderWizard();
    case 'wiz-finish': return finishWizard();
    case 'wiz-add-acc': {
      const type = el.dataset.type;
      wiz.accounts.push({ use: true, name: ACCOUNT_TYPES[type] + ' ' + (wiz.accounts.filter(a => a.type === type).length + 1), type, amount: '' });
      return renderWizard();
    }
    case 'wiz-add-fixed':
      wiz.fixed.push({ name: '', amount: '', category: state.categories.expense[0], q: '15', acc: wiz.salaryAcc });
      return renderWizard();
    case 'wiz-del-fixed': wiz.fixed.splice(Number(el.dataset.i), 1); return renderWizard();
  }
});
document.addEventListener('submit', e => {
  e.preventDefault();
  const f = e.target;
  switch (f.id) {
    case 'txForm': return saveTx(f);
    case 'accForm': return saveAccount(f);
    case 'recForm': return saveRec(f);
    case 'budgetForm': {
      const cat = $('bCategory').value, lim = parseAmount($('bLimit').value);
      if (lim > 0) state.budgets[cat] = lim; else delete state.budgets[cat];
      save(); return render();
    }
    case 'envForm': {
      const target = parseAmount($('eTarget').value);
      if (!(target > 0)) return toast('Escribe un objetivo válido');
      state.envelopes.push({ id: uid(), name: $('eName').value.trim(), target, allocated: 0 });
      save(); return render();
    }
    case 'rateForm':
      state.settings.savingsRate = Math.min(100, Math.max(0, Number($('sRate').value) || 0));
      state.settings.decimoPct = Math.min(100, Math.max(0, Number($('sDecimo').value) || 0));
      save(); render(); return toast('Ajustes guardados');
    case 'catForm': {
      const type = $('catType').value, name = $('catName').value.trim();
      if (name && !state.categories[type].includes(name)) state.categories[type].push(name);
      save(); return render();
    }
  }
});

/* ---------- Render ---------- */
function render() {
  $('monthLabel').textContent = cap(monthName(viewMonth, { month: 'long' })) + ' ' + viewMonth.slice(0, 4);
  renderInicio(); renderMovimientos(); renderCuentas(); renderPlan(); renderMetas(); renderAjustes();
}
state = load();
viewMonth = monthKey(new Date());
render();
setView('inicio');
if (!state.setupDone) startWizard();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js');
