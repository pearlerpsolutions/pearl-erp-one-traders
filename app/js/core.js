/* Pearl ERP One, Traders Edition
 * core.js: accounts, GST, stock, orders and payroll rules. No screen code here,
 * so every figure the app shows can be tested on its own (see /test).
 *
 * Amounts are signed: debit is plus, credit is minus.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
(function (root) {
  'use strict';
  const PE = root.PE = root.PE || {};

  /* ---------- small helpers ---------- */
  const r2 = n => Math.round((Number(n) + (n < 0 ? -1e-9 : 1e-9)) * 100) / 100 || 0;
  const r3 = n => Math.round((Number(n) + (n < 0 ? -1e-9 : 1e-9)) * 1000) / 1000 || 0;
  const num = x => { const n = parseFloat(String(x == null ? '' : x).replace(/,/g, '')); return isFinite(n) ? n : 0; };
  const pad = (n, w) => String(n).padStart(w || 2, '0');
  const uid = p => (p || 'x') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  const D = {
    today() { const d = new Date(); return D.iso(d); },
    iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); },
    parse(s) { const p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); },
    add(s, days) { const d = D.parse(s); d.setDate(d.getDate() + days); return D.iso(d); },
    diff(a, b) { return Math.round((Date.UTC(...ymd(a)) - Date.UTC(...ymd(b))) / 864e5); },
    monthStart(s) { return s.slice(0, 7) + '-01'; },
    monthEnd(s) { const y = +s.slice(0, 4), m = +s.slice(5, 7); return s.slice(0, 7) + '-' + pad(new Date(y, m, 0).getDate()); },
    daysInMonth(ym) { return new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).getDate(); },
    addMonths(ym, n) { const d = new Date(+ym.slice(0, 4), +ym.slice(5, 7) - 1 + n, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); },
    fyStart(s) { const y = +s.slice(0, 4), m = +s.slice(5, 7); return (m >= 4 ? y : y - 1) + '-04-01'; },
    fyEnd(s) { return (+D.fyStart(s).slice(0, 4) + 1) + '-03-31'; },
    fy(s) { const y = +D.fyStart(s).slice(2, 4); return pad(y) + '-' + pad((y + 1) % 100); },
    show(s) { return s ? s.slice(8, 10) + '-' + s.slice(5, 7) + '-' + s.slice(0, 4) : ''; },
    nice(s) { return s ? +s.slice(8, 10) + ' ' + MON[+s.slice(5, 7) - 1] + ' ' + s.slice(0, 4) : ''; },
    month(ym) { return MON[+ym.slice(5, 7) - 1] + ' ' + ym.slice(0, 4); },
    dow(s) { return D.parse(s).getDay(); }
  };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function ymd(s) { const p = s.split('-'); return [+p[0], +p[1] - 1, +p[2]]; }

  /* ---------- fixed lists ---------- */
  const STATES = [['01', 'Jammu and Kashmir'], ['02', 'Himachal Pradesh'], ['03', 'Punjab'], ['04', 'Chandigarh'], ['05', 'Uttarakhand'], ['06', 'Haryana'], ['07', 'Delhi'], ['08', 'Rajasthan'], ['09', 'Uttar Pradesh'], ['10', 'Bihar'], ['11', 'Sikkim'], ['12', 'Arunachal Pradesh'], ['13', 'Nagaland'], ['14', 'Manipur'], ['15', 'Mizoram'], ['16', 'Tripura'], ['17', 'Meghalaya'], ['18', 'Assam'], ['19', 'West Bengal'], ['20', 'Jharkhand'], ['21', 'Odisha'], ['22', 'Chhattisgarh'], ['23', 'Madhya Pradesh'], ['24', 'Gujarat'], ['26', 'Dadra and Nagar Haveli and Daman and Diu'], ['27', 'Maharashtra'], ['29', 'Karnataka'], ['30', 'Goa'], ['31', 'Lakshadweep'], ['32', 'Kerala'], ['33', 'Tamil Nadu'], ['34', 'Puducherry'], ['35', 'Andaman and Nicobar Islands'], ['36', 'Telangana'], ['37', 'Andhra Pradesh'], ['38', 'Ladakh'], ['97', 'Other Territory']];
  const stateName = c => (STATES.find(s => s[0] === c) || ['', ''])[1];
  const GST_RATES = [0, 0.25, 3, 5, 12, 18, 28, 40];

  // nature: A asset, L liability, I income, E expense
  const GROUPS = {
    debtors: { name: 'Debtors', nature: 'A' },
    creditors: { name: 'Creditors', nature: 'L' },
    bank: { name: 'Bank accounts', nature: 'A' },
    cash: { name: 'Cash in hand', nature: 'A' },
    indirect: { name: 'Indirect expenses', nature: 'E' },
    direct: { name: 'Direct expenses', nature: 'E' },
    income: { name: 'Other income', nature: 'I' },
    capital: { name: 'Capital account', nature: 'L' },
    loans: { name: 'Loans taken', nature: 'L' },
    fixed: { name: 'Fixed assets', nature: 'A' },
    advances: { name: 'Advances and deposits given', nature: 'A' },
    tax: { name: 'Duties and taxes', nature: 'L' },
    payable: { name: 'Other payables', nature: 'L' },
    sales: { name: 'Sales', nature: 'I' },
    purchase: { name: 'Purchases', nature: 'E' }
  };
  const OTHER_GROUPS = ['indirect', 'direct', 'income', 'capital', 'loans', 'fixed', 'advances', 'tax', 'payable'];

  // Ledgers the app itself posts to. They can be renamed but not deleted.
  const SYS = {
    CASH: ['l_cash', 'Cash', 'cash'],
    SALES: ['l_sales', 'Sales', 'sales'], SRET: ['l_sret', 'Sales returns', 'sales'],
    PURCH: ['l_purch', 'Purchases', 'purchase'], PRET: ['l_pret', 'Purchase returns', 'purchase'],
    FOUT: ['l_fout', 'Freight and charges collected', 'income'], FIN: ['l_fin', 'Freight inward', 'direct'],
    OC: ['l_oc', 'Output CGST', 'tax'], OS: ['l_os', 'Output SGST', 'tax'], OI: ['l_oi', 'Output IGST', 'tax'],
    IC: ['l_ic', 'Input CGST', 'tax'], IS: ['l_is', 'Input SGST', 'tax'], II: ['l_ii', 'Input IGST', 'tax'],
    ROUND: ['l_round', 'Round off', 'indirect'],
    SALARY: ['l_salary', 'Salary and wages', 'indirect'], SALPAY: ['l_salpay', 'Salary payable', 'payable'],
    STAFFADV: ['l_staffadv', 'Staff advances', 'advances'],
    CAPITAL: ['l_capital', 'Capital', 'capital']
  };
  const L = {}; Object.keys(SYS).forEach(k => { L[k] = SYS[k][0]; });
  const STARTER = [['l_rent', 'Rent', 'indirect'], ['l_elec', 'Electricity', 'indirect'], ['l_phone', 'Phone and internet', 'indirect'], ['l_transport', 'Transport', 'indirect'], ['l_office', 'Shop and office expenses', 'indirect'], ['l_bankchg', 'Bank charges', 'indirect'], ['l_discall', 'Discount allowed', 'indirect'], ['l_discrec', 'Discount received', 'income'], ['l_drawings', 'Drawings', 'capital']];

  const VT = {
    sale: { name: 'Sale', prefix: 'INV', book: 'Sales' },
    purchase: { name: 'Purchase', prefix: 'PUR', book: 'Purchases' },
    receipt: { name: 'Receipt', prefix: 'RCT', book: 'Receipts' },
    payment: { name: 'Payment', prefix: 'PMT', book: 'Payments' },
    cn: { name: 'Credit note', prefix: 'CN', book: 'Credit notes' },
    dn: { name: 'Debit note', prefix: 'DN', book: 'Debit notes' },
    journal: { name: 'Journal', prefix: 'JV', book: 'Journals' },
    contra: { name: 'Contra', prefix: 'CTR', book: 'Contra entries' },
    advance: { name: 'Staff advance', prefix: 'ADV', book: 'Staff advances' },
    wages: { name: 'Wages', prefix: 'WAGE', book: 'Wages' }
  };
  const OT = {
    po: { name: 'Purchase order', prefix: 'PO', book: 'Purchase orders' },
    so: { name: 'Sales order', prefix: 'SO', book: 'Sales orders' },
    ch: { name: 'Challan', prefix: 'DC', book: 'Challans' }
  };

  /* ---------- store (in memory; db.js keeps it on disk) ---------- */
  const KINDS = ['ledger', 'item', 'unit', 'head', 'etype', 'emp', 'voucher', 'order', 'att', 'meta'];
  const S = { rev: 0 };
  function clear() { KINDS.forEach(k => { S[k] = new Map(); }); S.rev++; }
  clear();
  const load = docs => { clear(); docs.forEach(d => { if (S[d._]) S[d._].set(d.id, d); }); S.rev++; };
  const setLocal = d => { S[d._].set(d.id, d); S.rev++; };
  const delLocal = (kind, id) => { S[kind].delete(id); S.rev++; };
  const get = (kind, id) => S[kind].get(id);
  const list = kind => Array.from(S[kind].values());
  const byName = (a, b) => (a.name || '').localeCompare(b.name || '', 'en-IN', { numeric: true });
  const company = () => S.meta.get('company') || {};
  const lname = id => (S.ledger.get(id) || { name: 'Deleted' }).name;

  const cache = {};
  function memo(key, fn) {
    const c = cache[key];
    if (c && c.rev === S.rev) return c.val;
    const val = fn(); cache[key] = { rev: S.rev, val };
    return val;
  }
  const sorted = () => memo('sorted', () => list('voucher').sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : (a.at || 0) - (b.at || 0)));

  /** Records a new company starts with. */
  function seedDocs(co) {
    const out = [Object.assign({ _: 'meta', id: 'company' }, co)];
    Object.values(SYS).forEach(s => out.push({ _: 'ledger', id: s[0], name: s[1], group: s[2], sys: true, open: 0 }));
    STARTER.forEach(s => out.push({ _: 'ledger', id: s[0], name: s[1], group: s[2], open: 0 }));
    [['Pieces', 'Pcs', 0], ['Kilogram', 'Kg', 3], ['Box', 'Box', 0], ['Metre', 'Mtr', 2], ['Litre', 'Ltr', 3], ['Dozen', 'Doz', 0], ['Bag', 'Bag', 0]].forEach((u, i) => out.push({ _: 'unit', id: 'u_' + i, name: u[0], symbol: u[1], dec: u[2] }));
    out.push({ _: 'head', id: 'h_general', name: 'General' });
    out.push({ _: 'etype', id: 'et_perm', name: 'Permanent (monthly)', basis: 'monthly', std: 9, brk: 0, otMult: 1, otMin: 30, otRound: 30, off: '0', paidOff: true, divisor: 'actual' });
    out.push({ _: 'etype', id: 'et_daily', name: 'Daily wage', basis: 'daily', std: 8, brk: 0, otMult: 1, otMin: 30, otRound: 30, off: '0', paidOff: false, divisor: 'actual' });
    return out;
  }

  /* ---------- GST ---------- */
  const gstOn = () => company().gst === 'regular';
  const GCH = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  function gstinOk(g) {
    g = String(g || '').toUpperCase();
    if (!/^[0-9]{2}[A-Z0-9]{10}[A-Z0-9]{3}$/.test(g)) return false;
    let sum = 0;
    for (let i = 0; i < 14; i++) { const p = GCH.indexOf(g[i]) * (i % 2 ? 2 : 1); sum += Math.floor(p / 36) + p % 36; }
    return GCH[(36 - sum % 36) % 36] === g[14];
  }

  /**
   * Works out one bill, note, order or challan.
   * v: {lines:[{item,qty,rate,disc,gst,hsn}], freight, freightGst, incl, roundOff}
   * o: {inter: true for IGST, tax: false when no GST is charged}
   */
  function calcDoc(v, o) {
    o = o || {};
    const charge = o.tax !== false;
    const groups = new Map();
    const addGroup = (hsn, gst, taxable) => {
      const k = (hsn || '') + '|' + gst;
      const g = groups.get(k) || { hsn: hsn || '', gst, taxable: 0 };
      g.taxable = r2(g.taxable + taxable); groups.set(k, g);
    };
    let goods = 0, qty = 0;
    const lines = (v.lines || []).map(l => {
      const gst = charge ? num(l.gst) : 0;
      const gross = num(l.qty) * num(l.rate);
      let amt = gross - gross * num(l.disc) / 100;
      if (v.incl && charge) amt = amt / (1 + gst / 100);
      amt = r2(amt); goods += amt; qty += num(l.qty);
      addGroup(l.hsn, gst, amt);
      return Object.assign({}, l, { qty: r3(num(l.qty)), rate: num(l.rate), disc: num(l.disc), gst, amt });
    });
    goods = r2(goods);
    const freight = r2(num(v.freight)), freightGst = charge ? num(v.freightGst) : 0;
    if (freight) addGroup('', freightGst, freight);
    let c = 0, s = 0, i = 0;
    const gl = Array.from(groups.values()).map(g => {
      g.c = g.s = g.i = 0;
      if (o.inter) g.i = r2(g.taxable * g.gst / 100);
      else { g.c = r2(g.taxable * g.gst / 200); g.s = g.c; }
      c += g.c; s += g.s; i += g.i; return g;
    });
    c = r2(c); s = r2(s); i = r2(i);
    const raw = r2(goods + freight + c + s + i);
    const round = v.roundOff === false ? 0 : r2(Math.round(raw) - raw);
    return { lines, t: { goods, freight, c, s, i, tax: r2(c + s + i), taxable: r2(goods + freight), round, total: r2(raw + round), qty: r3(qty), groups: gl } };
  }

  /** The debit and credit lines a voucher makes. */
  function postings(v) {
    const t = v.t || {}, p = [];
    const add = (l, a) => { a = r2(a); if (a) p.push({ l, a }); };
    switch (v.type) {
      case 'sale':
        add(v.party, t.total); add(L.SALES, -t.goods); add(L.FOUT, -t.freight);
        add(L.OC, -t.c); add(L.OS, -t.s); add(L.OI, -t.i); add(L.ROUND, -t.round); break;
      case 'cn':
        add(v.party, -t.total); add(L.SRET, t.goods); add(L.FOUT, t.freight);
        add(L.OC, t.c); add(L.OS, t.s); add(L.OI, t.i); add(L.ROUND, t.round); break;
      case 'purchase':
        add(v.party, -t.total); add(L.FIN, t.freight); add(L.ROUND, t.round);
        if (v.noItc) add(L.PURCH, t.goods + t.tax);
        else { add(L.PURCH, t.goods); add(L.IC, t.c); add(L.IS, t.s); add(L.II, t.i); } break;
      case 'dn':
        add(v.party, t.total); add(L.FIN, -t.freight); add(L.ROUND, -t.round);
        if (v.noItc) add(L.PRET, -(t.goods + t.tax));
        else { add(L.PRET, -t.goods); add(L.IC, -t.c); add(L.IS, -t.s); add(L.II, -t.i); } break;
      case 'receipt': add(v.acct, v.amount); add(v.party, -v.amount); break;
      case 'payment': add(v.party, v.amount); add(v.acct, -v.amount); break;
      case 'contra': add(v.to, v.amount); add(v.acct, -v.amount); break;
      case 'journal': (v.rows || []).forEach(r => add(r.l, num(r.dr) - num(r.cr))); break;
      case 'advance': {
        const k = v.back ? -1 : 1;
        add(L.STAFFADV, k * v.amount); add(v.acct, -k * v.amount); break;
      }
      case 'wages': add(L.SALARY, t.gross); add(L.STAFFADV, -t.recover); add(L.SALPAY, -t.net); break;
    }
    return p;
  }
  /** The figure shown for a voucher in lists. */
  function vAmount(v) {
    if (v.type === 'journal') return r2((v.rows || []).reduce((a, r) => a + num(r.dr), 0));
    if (v.type === 'wages') return v.t.gross;
    return v.t ? v.t.total : v.amount;
  }
  function vParty(v) {
    if (v.type === 'journal') { const f = (v.rows || [])[0]; return f ? lname(f.l) : ''; }
    if (v.type === 'contra') return lname(v.acct) + ' to ' + lname(v.to);
    if (v.type === 'advance') return (S.emp.get(v.emp) || {}).name || '';
    if (v.type === 'wages') return 'Wages for ' + D.month(v.month);
    if (v.partyName) return v.partyName;
    return lname(v.party);
  }

  /** Balance of every ledger up to a date (debit plus). `from` leaves out openings and earlier entries. */
  function balances(upto, from) {
    return memo('bal' + (upto || '') + '|' + (from || ''), () => {
      const m = new Map();
      if (!from) S.ledger.forEach(l => { if (l.open) m.set(l.id, r2(num(l.open))); });
      if (!from) S.emp.forEach(e => { if (num(e.advOpen)) m.set(L.STAFFADV, r2((m.get(L.STAFFADV) || 0) + num(e.advOpen))); });
      for (const v of sorted()) {
        if (upto && v.date > upto) break;
        if (from && v.date < from) continue;
        for (const p of postings(v)) m.set(p.l, r2((m.get(p.l) || 0) + p.a));
      }
      return m;
    });
  }
  const bal = (id, upto) => balances(upto).get(id) || 0;

  /** Ledger statement with a running balance. */
  function statement(id, from, to) {
    const led = S.ledger.get(id); let open = num(led && led.open);
    if (id === L.STAFFADV) S.emp.forEach(e => { open += num(e.advOpen); });
    const rows = []; let run = r2(open);
    for (const v of sorted()) {
      if (to && v.date > to) break;
      const ps = postings(v); let a = 0; ps.forEach(p => { if (p.l === id) a = r2(a + p.a); });
      if (!a) continue;
      if (from && v.date < from) { run = r2(run + a); continue; }
      if (!rows.length) open = run;
      run = r2(run + a);
      const other = ps.filter(p => p.l !== id).sort((x, y) => Math.abs(y.a) - Math.abs(x.a))[0];
      rows.push({ v, a, run, other: v.type === 'advance' ? vParty(v) : other ? lname(other.l) : '' });
    }
    if (!rows.length) open = run;
    return { open: r2(open), rows, close: run };
  }

  /* ---------- bill-wise dues ---------- */
  /**
   * Bills still open for a customer or supplier. Money set against a bill by hand
   * is used there first; whatever is left clears the oldest bills, so the total
   * always equals the ledger balance.
   */
  function bills(partyId, upto, skipVoucher) {
    if (!upto && !skipVoucher) return memo('bills' + partyId, () => workBills(partyId));
    return workBills(partyId, upto, skipVoucher);
  }
  function workBills(partyId, upto, skipVoucher) {
    const led = S.ledger.get(partyId); if (!led) return { open: [], advance: 0, total: 0 };
    const dir = led.group === 'creditors' ? -1 : 1;
    const bl = [], credits = [];
    const o = num(led.open) * dir;
    if (o > 0) bl.push({ id: 'open', no: 'Opening balance', date: led.openDate || company().from || '2000-04-01', due: led.openDue || led.openDate || company().from || '2000-04-01', amt: r2(o), left: r2(o) });
    if (o < 0) credits.push({ amt: -o });
    for (const v of partyVouchers(partyId)) {
      if (upto && v.date > upto) break;
      if (v.id === skipVoucher) continue;
      let a = 0; postings(v).forEach(p => { if (p.l === partyId) a += p.a; }); a = r2(a * dir);
      if (a > 0) bl.push({ id: v.id, no: v.type === 'purchase' && v.ref ? v.ref : v.no, type: v.type, date: v.date, due: v.due || v.date, amt: a, left: a });
      else if (a < 0) credits.push({ amt: -a, alloc: v.alloc || (v.against ? { [v.against]: -a } : null) });
    }
    const ix = {}; bl.forEach(b => { ix[b.id] = b; });
    let pool = 0;
    credits.forEach(c => {
      let left = c.amt;
      if (c.alloc) Object.keys(c.alloc).forEach(k => {
        const b = ix[k]; if (!b) return;
        const use = Math.min(num(c.alloc[k]), b.left, left);
        if (use > 0) { b.left = r2(b.left - use); left = r2(left - use); }
      });
      pool = r2(pool + left);
    });
    bl.sort((a, b) => a.due < b.due ? -1 : a.due > b.due ? 1 : a.date < b.date ? -1 : 1);
    for (const b of bl) { if (pool <= 0) break; const use = Math.min(pool, b.left); b.left = r2(b.left - use); pool = r2(pool - use); }
    const open = bl.filter(b => b.left > 0.004);
    return { open, advance: pool, total: r2(open.reduce((a, b) => a + b.left, 0) - pool) };
  }
  function partyVouchers(id) {
    const ix = memo('byparty', () => {
      const m = new Map();
      for (const v of sorted()) { const seen = {}; for (const p of postings(v)) { if (seen[p.l]) continue; seen[p.l] = 1; if (!m.has(p.l)) m.set(p.l, []); m.get(p.l).push(v); } }
      return m;
    });
    return ix.get(id) || [];
  }
  /** Every open bill of a group ('debtors' or 'creditors'), oldest due first. */
  function dues(group, today) {
    today = today || D.today();
    return memo('dues' + group + today, () => {
      const out = [], adv = []; let total = 0, advance = 0, overdue = 0;
      list('ledger').forEach(l => {
        if (l.group !== group) return;
        const b = bills(l.id);
        b.open.forEach(x => { const late = D.diff(today, x.due); out.push(Object.assign({ party: l.id, name: l.name, late }, x)); total += x.left; if (late > 0) overdue += x.left; });
        if (b.advance > 0) { adv.push({ party: l.id, name: l.name, amt: b.advance }); advance += b.advance; }
      });
      out.sort((a, b) => a.due < b.due ? -1 : a.due > b.due ? 1 : 0);
      return { bills: out, total: r2(total), overdue: r2(overdue), advances: adv, advance: r2(advance) };
    });
  }

  /* ---------- stock ---------- */
  const challanSale = () => memo('chsale', () => { const m = new Map(); S.voucher.forEach(v => { if (v.type === 'sale') (v.challans || []).forEach(c => m.set(c, v)); }); return m; });
  /** Every movement of goods. qty is plus for in and minus for out; val only on goods bought. */
  function moves(upto) {
    return memo('moves' + (upto || ''), () => {
      const out = [], cs = challanSale();
      S.item.forEach(i => { if (!i.service && num(i.openQty)) out.push({ item: i.id, date: '', qty: num(i.openQty), val: r2(num(i.openQty) * num(i.openRate)), what: 'Opening stock', no: '' }); });
      for (const v of sorted()) {
        if (upto && v.date > upto) break;
        const sign = v.type === 'purchase' ? 1 : v.type === 'sale' ? -1 : v.type === 'cn' && v.goodsBack ? 1 : v.type === 'dn' && v.goodsBack ? -1 : 0;
        if (!sign) continue;
        v.lines.forEach(l => {
          const it = S.item.get(l.item); if (!it || it.service || !l.qty) return;
          const m = { item: l.item, date: v.date, qty: sign * l.qty, what: VT[v.type].name, no: v.no, who: vParty(v), ref: v };
          if (v.type === 'purchase') m.val = v.noItc ? r2(l.amt * (1 + l.gst / 100)) : l.amt;
          out.push(m);
        });
      }
      S.order.forEach(o => {
        if (o.kind !== 'ch' || (upto && o.date > upto)) return;
        const s = cs.get(o.id); if (s && (!upto || s.date <= upto)) return;
        o.lines.forEach(l => { const it = S.item.get(l.item); if (it && !it.service && l.qty) out.push({ item: l.item, date: o.date, qty: -l.qty, what: 'Challan', no: o.no, who: lname(o.party), ref: o }); });
      });
      return out;
    });
  }
  /** Quantity, average cost and value of each item on a date. */
  function stock(upto) {
    return memo('stock' + (upto || ''), () => {
      const m = new Map();
      S.item.forEach(i => { if (!i.service) m.set(i.id, { item: i, open: 0, inq: 0, outq: 0, buyQty: 0, buyVal: 0, qty: 0 }); });
      moves(upto).forEach(x => {
        const s = m.get(x.item); if (!s) return;
        s.qty = r3(s.qty + x.qty);
        if (x.date === '') s.open = r3(s.open + x.qty); else if (x.qty > 0) s.inq = r3(s.inq + x.qty); else s.outq = r3(s.outq - x.qty);
        if (x.val != null) { s.buyQty += x.qty; s.buyVal += x.val; }
      });
      m.forEach(s => { s.avg = s.buyQty > 0 ? s.buyVal / s.buyQty : num(s.item.buyRate); s.value = r2(Math.max(0, s.qty) * s.avg); });
      return m;
    });
  }
  const stockValue = upto => { let t = 0; stock(upto).forEach(s => { t += s.value; }); return r2(t); };
  const openingStock = () => r2(list('item').reduce((a, i) => a + (i.service ? 0 : num(i.openQty) * num(i.openRate)), 0));
  const qtyOf = id => { const s = stock().get(id); return s ? s.qty : 0; };
  function itemRegister(id) {
    let run = 0;
    return moves().filter(x => x.item === id).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0).map(x => { run = r3(run + x.qty); return Object.assign({ run }, x); });
  }

  /* ---------- orders and challans ---------- */
  function linked(o) {
    const out = [];
    if (o.kind === 'po') S.voucher.forEach(v => { if (v.type === 'purchase' && v.order === o.id) out.push(v); });
    if (o.kind === 'so') {
      S.order.forEach(c => { if (c.kind === 'ch' && c.order === o.id) out.push(c); });
      S.voucher.forEach(v => { if (v.type === 'sale' && v.order === o.id && !(v.challans || []).length) out.push(v); });
    }
    if (o.kind === 'ch') { const s = challanSale().get(o.id); if (s) out.push(s); }
    return out;
  }
  /** What is still to come or go against an order. */
  function pending(o, skip) {
    const done = {};
    linked(o).forEach(v => { if (v.id !== skip) v.lines.forEach(l => { done[l.item] = r3((done[l.item] || 0) + l.qty); }); });
    const lines = o.lines.map(l => { const d = Math.min(l.qty, done[l.item] || 0); done[l.item] = r3((done[l.item] || 0) - d); return Object.assign({}, l, { done: d, left: r3(l.qty - d) }); });
    const left = lines.filter(l => l.left > 0);
    const any = lines.some(l => l.done > 0);
    return { lines, left, status: o.closed ? 'Closed' : !left.length ? 'Completed' : any ? 'Part done' : 'Pending' };
  }
  const challansToBill = party => list('order').filter(o => o.kind === 'ch' && !o.closed && !challanSale().has(o.id) && (!party || o.party === party)).sort((a, b) => a.date < b.date ? -1 : 1);

  /* ---------- numbering ---------- */
  const prefixOf = kind => ((company().prefix || {})[kind]) || (VT[kind] || OT[kind]).prefix;
  function parseNo(kind, no, date) {
    const m = String(no).match(/^(.*)\/(\d+)\/(\d\d-\d\d)$/);
    return m && m[1] === prefixOf(kind) && m[3] === D.fy(date) ? +m[2] : 0;
  }
  function nextNo(kind, date) {
    let max = 0; const isOrder = !!OT[kind];
    (isOrder ? S.order : S.voucher).forEach(v => { if ((isOrder ? v.kind : v.type) === kind) max = Math.max(max, parseNo(kind, v.no, date)); });
    return prefixOf(kind) + '/' + (max + 1) + '/' + D.fy(date);
  }
  const noTaken = (kind, no, id) => (OT[kind] ? list('order') : list('voucher')).some(v => (v.kind || v.type) === kind && v.id !== id && String(v.no).toLowerCase() === String(no).toLowerCase());

  /* ---------- reports ---------- */
  function netSales(from, to) {
    let n = 0; for (const v of sorted()) { if (v.date < from) continue; if (v.date > to) break; if (v.type === 'sale') n += v.t.taxable; else if (v.type === 'cn') n -= v.t.taxable; } return r2(n);
  }
  function salesByMonth(today) {
    const st = D.fyStart(today), out = [];
    for (let k = 0; k < 12; k++) { const ym = D.addMonths(st.slice(0, 7), k); out.push({ ym, amt: netSales(ym + '-01', D.monthEnd(ym + '-01')), future: ym > today.slice(0, 7) }); }
    return out;
  }
  function trial(upto) {
    const b = balances(upto), rows = [];
    list('ledger').sort(byName).forEach(l => { const a = b.get(l.id) || 0; if (a) rows.push({ l, a }); });
    const os = openingStock(); if (os) rows.push({ l: { name: 'Opening stock', group: 'stock' }, a: os });
    const diff = r2(rows.reduce((s, r) => s + r.a, 0));
    if (diff) rows.push({ l: { name: 'Difference in opening balances', group: 'diff' }, a: r2(-diff) });
    return rows;
  }
  function profit(from, to) {
    const co = company().from || from, first = from <= co;
    // A head can carry an opening figure when books start in the middle of a year.
    const b = balances(to, from), val = l => r2((b.get(l.id) || 0) + (first ? num(l.open) : 0));
    const sum = g => list('ledger').sort(byName).filter(l => l.group === g && val(l)).map(l => ({ l, a: val(l) }));
    const tot = rows => r2(rows.reduce((s, r) => s + r.a, 0));
    const before = first ? openingStock() : stockValue(D.add(from, -1));
    const r = { sales: sum('sales'), purchase: sum('purchase'), direct: sum('direct'), indirect: sum('indirect'), income: sum('income'), openStock: before, closeStock: stockValue(to) };
    r.salesT = -tot(r.sales); r.purchaseT = tot(r.purchase); r.directT = tot(r.direct); r.indirectT = tot(r.indirect); r.incomeT = -tot(r.income);
    r.gross = r2(r.salesT + r.closeStock - r.openStock - r.purchaseT - r.directT);
    r.net = r2(r.gross + r.incomeT - r.indirectT);
    return r;
  }
  function balanceSheet(upto) {
    const b = balances(upto), co = company().from || '2000-04-01';
    const g = {}; list('ledger').forEach(l => { const a = b.get(l.id); if (!a) return; (g[l.group] = g[l.group] || []).push({ l, a }); });
    const tot = k => r2((g[k] || []).reduce((s, r) => s + r.a, 0));
    const stockV = stockValue(upto), pl = profit(co, upto).net;
    const assets = [], liab = [];
    ['fixed', 'debtors', 'advances', 'bank', 'cash'].forEach(k => { const t = tot(k); if (t) (t > 0 ? assets : liab).push({ name: GROUPS[k].name, a: Math.abs(t), group: k }); });
    assets.splice(1, 0, { name: 'Stock in hand', a: stockV, group: 'stock' });
    ['capital', 'loans', 'creditors', 'tax', 'payable'].forEach(k => { const t = -tot(k); if (t) (t > 0 ? liab : assets).push({ name: GROUPS[k].name, a: Math.abs(t), group: k }); });
    (pl >= 0 ? liab : assets).push({ name: pl >= 0 ? 'Net profit' : 'Net loss', a: Math.abs(pl), group: 'pl' });
    const diffRow = trial(upto).find(r => r.l.group === 'diff');
    if (diffRow) (diffRow.a < 0 ? liab : assets).push({ name: 'Difference in opening balances', a: Math.abs(diffRow.a), group: 'diff' });
    const s = x => r2(x.reduce((q, r) => q + r.a, 0));
    return { assets, liab, at: s(assets), lt: s(liab) };
  }
  function gstSummary(from, to) {
    const out = {}, inn = {};
    for (const v of sorted()) {
      if (v.date < from) continue; if (v.date > to) break;
      const side = v.type === 'sale' || v.type === 'cn' ? out : v.type === 'purchase' || v.type === 'dn' ? inn : null;
      if (!side || (side === inn && v.noItc)) continue;
      const k = v.type === 'cn' || v.type === 'dn' ? -1 : 1;
      v.t.groups.forEach(g => { const r = side[g.gst] = side[g.gst] || { gst: g.gst, taxable: 0, c: 0, s: 0, i: 0 };['taxable', 'c', 's', 'i'].forEach(f => { r[f] = r2(r[f] + k * g[f]); }); });
    }
    const rows = o => Object.values(o).sort((a, b) => a.gst - b.gst);
    const tot = rs => rs.reduce((a, r) => { ['taxable', 'c', 's', 'i'].forEach(f => { a[f] = r2(a[f] + r[f]); }); return a; }, { taxable: 0, c: 0, s: 0, i: 0 });
    const o = rows(out), n = rows(inn);
    return { out: o, inn: n, outT: tot(o), innT: tot(n) };
  }

  /* ---------- payroll ---------- */
  const mins = t => { const m = /^(\d{1,2}):(\d{2})$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : null; };
  const attId = (date, emp) => date + '|' + emp;
  /** Hours worked and overtime hours for one attendance entry. Out earlier than In means a night shift. */
  function hours(a, et) {
    const i = mins(a && a.in), o = mins(a && a.out);
    if (i == null || o == null) return { worked: 0, ot: a && a.ot !== '' && a.ot != null ? num(a.ot) : 0, done: false };
    let m = o - i; if (m <= 0) m += 1440;
    m = Math.max(0, m - num(et && et.brk));
    const std = num(et && et.std) * 60;
    let ot = 0;
    if (a.st === 'P') ot = m - std; else if (a.st === 'W' || a.st === 'L') ot = m;
    if (ot < num(et && et.otMin)) ot = 0;
    const rd = num(et && et.otRound); if (rd && ot) ot = Math.floor(ot / rd) * rd;
    if (ot < 0) ot = 0;
    if (a.ot !== '' && a.ot != null) ot = num(a.ot) * 60;
    return { worked: r2(m / 60), ot: r2(ot / 60), done: true };
  }
  function advanceBalance(emp, upto, skip) {
    const e = S.emp.get(emp); let b = num(e && e.advOpen);
    for (const v of sorted()) {
      if (upto && v.date > upto) break; if (v.id === skip) continue;
      if (v.type === 'advance' && v.emp === emp) b += (v.back ? -1 : 1) * v.amount;
      if (v.type === 'wages') v.rows.forEach(r => { if (r.emp === emp) b -= r.recover; });
    }
    return r2(b);
  }
  /** Pay for one employee for one month (ym = '2026-12'). */
  function wage(emp, ym, today) {
    const e = S.emp.get(emp), t = S.etype.get(e.etype) || { basis: 'monthly', std: 8, otMult: 1, divisor: 'actual' };
    today = today || D.today();
    const dim = D.daysInMonth(ym), rate = num(e.rate), std = num(t.std) || 8;
    const div = t.divisor === 'actual' || !t.divisor ? dim : num(t.divisor);
    const dayRate = t.basis === 'monthly' ? rate / div : t.basis === 'hourly' ? rate * std : rate;
    const c = { P: 0, H: 0, A: 0, L: 0, W: 0, blank: 0 }; let paid = 0, otH = 0, normal = 0;
    for (let d = 1; d <= dim; d++) {
      const date = ym + '-' + pad(d), a = S.att.get(attId(date, emp));
      const inJob = (!e.joined || date >= e.joined) && date <= today && (!e.left || date <= e.left);
      let st = a && a.st;
      if (!st && inJob && String(t.off) === String(D.dow(date))) st = 'W';
      if (!st) { c.blank++; continue; }
      c[st]++;
      const h = hours(a, t); otH += h.ot;
      const offPaid = t.basis === 'monthly' || t.paidOff;
      const val = st === 'P' || st === 'L' ? 1 : st === 'H' ? 0.5 : st === 'W' && offPaid ? 1 : 0;
      paid += val;
      if (t.basis === 'hourly') normal += st === 'P' && h.done ? Math.min(h.worked, std) : st === 'H' && h.done ? Math.min(h.worked, std) : val * std;
    }
    let wages;
    if (t.basis === 'monthly') wages = Math.max(0, rate - dayRate * (dim - paid));
    else if (t.basis === 'hourly') wages = rate * normal;
    else wages = dayRate * paid;
    const hourRate = t.basis === 'hourly' ? rate : dayRate / std, otRate = hourRate * (num(t.otMult) || 1);
    otH = r2(otH);
    const otAmt = r2(otH * otRate);
    wages = r2(wages);
    return { emp, e, t, count: c, paid, otH, otRate: r2(otRate), otAmt, wages, gross: Math.round(wages + otAmt) };
  }

  /* ---------- text ---------- */
  function inr(n, dec) {
    n = Number(n) || 0; const neg = n < 0; n = Math.abs(n);
    const s = n.toFixed(dec == null ? 2 : dec), p = s.split('.'); let i = p[0], last = i.slice(-3), rest = i.slice(0, -3);
    if (rest) last = rest.replace(/\B(?=(\d\d)+(?!\d))/g, ',') + ',' + last;
    return (neg ? '-' : '') + last + (p[1] ? '.' + p[1] : '');
  }
  function short(n) {
    const a = Math.abs(n), s = n < 0 ? '-' : '';
    const f = (x, u) => s + '₹' + (x >= 100 ? x.toFixed(0) : x.toFixed(x >= 10 ? 1 : 2)).replace(/\.0+$|(\.\d*[1-9])0+$/, '$1') + u;
    if (a >= 1e7) return f(a / 1e7, ' Cr'); if (a >= 1e5) return f(a / 1e5, ' L'); if (a >= 1e4) return f(a / 1e3, 'K');
    return s + '₹' + inr(a, 0);
  }
  const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  function wordsInt(n) {
    const two = x => x < 20 ? ONES[x] : TENS[Math.floor(x / 10)] + (x % 10 ? ' ' + ONES[x % 10] : '');
    const three = x => (x > 99 ? ONES[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' ' : '') : '') + (x % 100 ? two(x % 100) : '');
    if (n === 0) return 'Zero';
    const out = [], cr = Math.floor(n / 1e7); n %= 1e7;
    if (cr) out.push(wordsInt(cr) + ' Crore');
    const lk = Math.floor(n / 1e5); n %= 1e5; if (lk) out.push(two(lk) + ' Lakh');
    const th = Math.floor(n / 1e3); n %= 1e3; if (th) out.push(two(th) + ' Thousand');
    if (n) out.push(three(n));
    return out.join(' ');
  }
  function words(a) {
    a = Math.abs(r2(a)); const rs = Math.floor(a + 1e-6), ps = Math.round((a - rs) * 100);
    return 'INR ' + wordsInt(rs) + (ps ? ' and ' + wordsInt(ps) + ' Paise' : '') + ' Only';
  }

  /* ---------- what stops a record being deleted ---------- */
  function usedBy(kind, id) {
    const V = list('voucher'), O = list('order');
    if (kind === 'ledger') {
      const l = S.ledger.get(id); if (l && l.sys) return 'The app posts to this head, so it stays.';
      if (V.some(v => postings(v).some(p => p.l === id)) || O.some(o => o.party === id)) return 'It has entries. Delete those first.';
    }
    if (kind === 'item' && (V.some(v => (v.lines || []).some(l => l.item === id)) || O.some(o => o.lines.some(l => l.item === id)))) return 'It is used in entries. Delete those first.';
    if (kind === 'unit' && list('item').some(i => i.unit === id)) return 'Some items use this unit.';
    if (kind === 'head' && list('item').some(i => i.head === id)) return 'Some items are under this head.';
    if (kind === 'etype' && list('emp').some(e => e.etype === id)) return 'Some employees have this type.';
    if (kind === 'emp' && (list('att').some(a => a.emp === id) || V.some(v => v.emp === id || (v.type === 'wages' && v.rows.some(r => r.emp === id))))) return 'There is attendance or money entered for this person. Mark them as left instead.';
    if (kind === 'order') { const o = S.order.get(id); if (o && linked(o).length) return o.kind === 'ch' ? 'This challan is already billed. Delete the bill first.' : 'Goods have moved against this order. Close it instead.'; }
    return '';
  }

  Object.assign(PE, { S, KINDS, D, MON, DAYS, STATES, stateName, GST_RATES, GROUPS, OTHER_GROUPS, SYS, L, VT, OT, r2, r3, num, pad, uid, load, clear, setLocal, delLocal, get, list, byName, company, lname, seedDocs, gstOn, gstinOk, calcDoc, postings, vAmount, vParty, balances, bal, statement, bills, dues, moves, stock, stockValue, openingStock, qtyOf, itemRegister, linked, pending, challansToBill, challanSale, prefixOf, nextNo, parseNo, noTaken, netSales, salesByMonth, trial, profit, balanceSheet, gstSummary, attId, hours, advanceBalance, wage, inr, short, words, usedBy, sorted });
  if (typeof module !== 'undefined' && module.exports) module.exports = PE;
})(typeof window !== 'undefined' ? window : globalThis);
