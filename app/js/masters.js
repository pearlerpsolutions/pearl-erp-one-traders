/* masters.js: everything that is created once and altered later: customers, suppliers,
 * bank accounts, heads, items, units, employees. The same form creates and alters.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
(function () {
  'use strict';
  const PE = window.PE, { html, raw, el, $, $$, icon, toast, dialog, ask, tell, combo, field, options, numIn, table, drcr, chip } = PE.UI;
  const { num, r2, inr } = PE;

  const states = () => [['', 'Choose state']].concat(PE.STATES.map(s => [s[0], s[1] + ' (' + s[0] + ')']));
  const rates = () => PE.GST_RATES.map(r => [r, r + '%']);

  /* fields: k key, l label, t type, req, hint, w 2 = full width, show(state) */
  const party = (side) => [
    { k: 'name', l: 'Name', req: 1, w: 2 },
    { k: 'gstin', l: 'GSTIN', up: 1, hint: 'Leave empty if not registered' }, { k: 'phone', l: 'Phone', t: 'tel' },
    { k: 'address', l: 'Address', t: 'area', w: 2 },
    { k: 'state', l: 'State', t: 'sel', o: states }, { k: 'days', l: 'Credit days', t: 'num', hint: 'Sets the due date on bills' },
    { k: 'open', l: 'Opening balance', t: 'num' },
    { k: 'openSide', l: 'Opening balance is', t: 'sel', o: () => side === 'debtors' ? [['dr', 'Money they owe us'], ['cr', 'Advance they paid us']] : [['cr', 'Money we owe them'], ['dr', 'Advance we paid them']] },
    { k: 'openDue', l: 'Opening balance due on', t: 'date', hint: 'Optional' }
  ];
  const M = {
    debtors: { title: 'Debtors', one: 'debtor', kind: 'ledger', group: 'debtors', def: { openSide: 'dr' }, about: 'Customers who buy from you.', fields: party('debtors') },
    creditors: { title: 'Creditors', one: 'creditor', kind: 'ledger', group: 'creditors', def: { openSide: 'cr' }, about: 'Suppliers you buy from.', fields: party('creditors') },
    banks: {
      title: 'Bank accounts', one: 'bank account', kind: 'ledger', group: 'bank', def: { openSide: 'dr' }, about: 'Bank accounts, and the cash box.', fields: [
        { k: 'name', l: 'Name', req: 1, w: 2, hint: 'For example: State Bank current account' }, { k: 'acno', l: 'Account number' }, { k: 'ifsc', l: 'IFSC', up: 1 },
        { k: 'branch', l: 'Branch' }, { k: 'upi', l: 'UPI ID' }, { k: 'open', l: 'Opening balance', t: 'num' }, { k: 'openSide', l: 'Opening balance is', t: 'sel', o: () => [['dr', 'Money in the account'], ['cr', 'Overdrawn (OD or CC)']] },
        { k: 'onBill', l: 'Print this account on bills', t: 'chk', w: 2 }]
    },
    heads: {
      title: 'Other heads', one: 'head', kind: 'ledger', group: '*', def: { group: 'indirect', openSide: 'dr' }, about: 'Rent, electricity, capital, loans and every other head used in payments and journals.', fields: [
        { k: 'name', l: 'Name', req: 1, w: 2 }, { k: 'group', l: 'Kind of head', t: 'sel', w: 2, o: () => PE.OTHER_GROUPS.map(g => [g, PE.GROUPS[g].name]), lock: d => d.sys },
        { k: 'open', l: 'Opening balance', t: 'num' }, { k: 'openSide', l: 'Opening balance is', t: 'sel', o: () => [['dr', 'Debit'], ['cr', 'Credit']] }]
    },
    items: {
      title: 'Items (SKU)', one: 'item', kind: 'item', def: { gst: 18, head: 'h_general', unit: 'u_0' }, about: 'Everything you trade in.', fields: [
        { k: 'name', l: 'Item name', req: 1, w: 2 }, { k: 'sku', l: 'SKU code', hint: 'Your own short code' }, { k: 'head', l: 'Item head', t: 'ref', ref: 'itemheads' },
        { k: 'unit', l: 'Unit of measure', t: 'ref', ref: 'units', req: 1 }, { k: 'hsn', l: 'HSN or SAC code' },
        { k: 'gst', l: 'GST rate', t: 'sel', o: rates }, { k: 'low', l: 'Warn when stock falls to', t: 'num' },
        { k: 'rate', l: 'Selling rate', t: 'num', hint: 'Before GST' }, { k: 'buyRate', l: 'Buying rate', t: 'num', hint: 'Before GST' },
        { k: 'openQty', l: 'Opening stock', t: 'num' }, { k: 'openRate', l: 'Opening stock rate', t: 'num' },
        { k: 'service', l: 'This is a service, so keep no stock', t: 'chk', w: 2 }]
    },
    units: { title: 'Units of measure', one: 'unit', kind: 'unit', def: { dec: 0 }, about: 'Pieces, kilograms, boxes and so on.', fields: [{ k: 'name', l: 'Name', req: 1, hint: 'For example: Kilogram' }, { k: 'symbol', l: 'Short form', req: 1, hint: 'Printed on bills, for example: Kg' }, { k: 'dec', l: 'Decimal places', t: 'sel', o: () => [[0, '0 (whole numbers)'], [1, '1'], [2, '2'], [3, '3']] }] },
    itemheads: { title: 'Item heads', one: 'item head', kind: 'head', def: {}, about: 'Groups your items fall under.', fields: [{ k: 'name', l: 'Name', req: 1, w: 2 }] },
    emps: {
      title: 'Employees', one: 'employee', kind: 'emp', def: { etype: 'et_perm' }, about: 'Everyone whose attendance you keep.', fields: [
        { k: 'name', l: 'Name', req: 1, w: 2 }, { k: 'code', l: 'Employee code' }, { k: 'phone', l: 'Phone', t: 'tel' }, { k: 'post', l: 'Work or designation' }, { k: 'etype', l: 'Type of employment', t: 'ref', ref: 'etypes', req: 1 },
        { k: 'rate', l: 'Pay rate', t: 'num', req: 1, hint: 'Per month, day or hour, as the type says' }, { k: 'advOpen', l: 'Old advance still to recover', t: 'num' }, { k: 'joined', l: 'Joined on', t: 'date' }, { k: 'left', l: 'Left on', t: 'date', hint: 'Fill only when they leave' }]
    },
    etypes: {
      title: 'Types of employment', one: 'type of employment', kind: 'etype', def: { basis: 'monthly', std: 8, brk: 0, otMult: 1, otMin: 30, otRound: 30, off: '0', paidOff: true, divisor: 'actual' }, about: 'How each kind of staff is paid, and how overtime is counted.', fields: [
        { k: 'name', l: 'Name', req: 1, w: 2 }, { k: 'basis', l: 'Paid', t: 'sel', o: () => [['monthly', 'Per month'], ['daily', 'Per day'], ['hourly', 'Per hour']] }, { k: 'divisor', l: 'Days counted in a month', t: 'sel', o: () => [['actual', 'Actual days of the month'], ['30', '30 days'], ['26', '26 days']], show: s => s.basis === 'monthly' },
        { k: 'std', l: 'Hours in a normal day', t: 'num', req: 1 }, { k: 'brk', l: 'Break to leave out (minutes)', t: 'num' },
        { k: 'otMult', l: 'Overtime rate', t: 'sel', o: () => [[1, 'Same as normal hour'], [1.5, '1.5 times'], [2, 'Double']] }, { k: 'otMin', l: 'Ignore overtime under (minutes)', t: 'num' },
        { k: 'otRound', l: 'Count overtime in steps of', t: 'sel', o: () => [[0, 'Exact minutes'], [15, '15 minutes'], [30, '30 minutes'], [60, '1 hour']] }, { k: 'off', l: 'Weekly off', t: 'sel', o: () => [['', 'None']].concat(PE.DAYS.map((d, i) => [String(i), d])) },
        { k: 'paidOff', l: 'Weekly off is paid', t: 'chk', w: 2, show: s => s.basis !== 'monthly' }]
    }
  };
  const records = key => {
    const m = M[key];
    if (m.kind !== 'ledger') return PE.list(m.kind).sort(PE.byName);
    if (key === 'banks') return PE.list('ledger').filter(l => l.group === 'bank' || l.group === 'cash').sort(PE.byName);
    if (key === 'heads') return PE.list('ledger').filter(l => PE.OTHER_GROUPS.indexOf(l.group) >= 0 || l.group === 'sales' || l.group === 'purchase').sort(PE.byName);
    return PE.list('ledger').filter(l => l.group === m.group).sort(PE.byName);
  };
  const keyOf = l => l.group === 'debtors' ? 'debtors' : l.group === 'creditors' ? 'creditors' : l.group === 'bank' || l.group === 'cash' ? 'banks' : 'heads';

  /** Opens the create or alter form. Resolves to the record id, or null when closed. */
  function form(key, id, preset) {
    const m = M[key], old = id ? PE.get(m.kind, id) : null;
    const s = Object.assign({}, m.def, preset || {}, old || {});
    if (m.kind === 'ledger') { if (!old) s.group = m.group === '*' ? s.group : m.group; s.openSide = num(s.open) ? (s.open > 0 ? 'dr' : 'cr') : m.def.openSide; s.open = num(s.open) ? Math.abs(s.open) : ''; if (!old && !s.state && (key === 'debtors' || key === 'creditors')) s.state = PE.company().state || ''; }
    return new Promise(res => {
      const g = dialog((old ? 'Alter ' : 'Create ') + m.one, null, { done: res });
      const refs = {};
      const box = el(html`<div class="grid2"></div>`); g.body.appendChild(box);
      m.fields.forEach(f => {
        let n;
        const v = s[f.k];
        const lock = f.lock && f.lock(s);
        if (f.t === 'chk') n = el(html`<label class="f chk"><input type="checkbox" name="${f.k}" ${v ? raw('checked') : ''}><span>${f.l}</span></label>`);
        else if (f.t === 'sel') n = el(field(f.l, html`<select name="${f.k}" ${lock ? raw('disabled') : ''}>${options(f.o().concat(f.k === 'group' && lock && !f.o().some(x => x[0] === v) ? [[v, PE.GROUPS[v].name]] : []), v)}</select>`, f));
        else if (f.t === 'num') n = el(field(f.l, numIn(f.k, v), f));
        else if (f.t === 'date') n = el(field(f.l, html`<input type="date" name="${f.k}" value="${v || ''}">`, f));
        else if (f.t === 'area') n = el(field(f.l, html`<textarea name="${f.k}" rows="2">${v || ''}</textarea>`, f));
        else if (f.t === 'ref') {
          n = el(html`<div class="f"><span>${f.l}${f.req ? html`<i>*</i>` : ''}</span></div>`);
          refs[f.k] = combo({ label: f.l, value: v, items: () => records(f.ref).map(r => ({ id: r.id, label: r.name, sub: r.symbol })), create: { text: 'Create ' + M[f.ref].one, run: t => form(f.ref, null, { name: t }) } });
          n.appendChild(refs[f.k]);
        } else n = el(field(f.l, html`<input type="${f.t || 'text'}" name="${f.k}" value="${v == null ? '' : v}" ${f.up ? raw('style="text-transform:uppercase"') : ''} autocomplete="off">`, f));
        if (f.w === 2) n.classList.add('w2');
        n.dataset.k = f.k; box.appendChild(n);
      });
      const err = el(html`<p class="err" role="alert" hidden></p>`); g.body.appendChild(err);
      const read = () => {
        const o = {};
        m.fields.forEach(f => {
          const i = $('[name="' + f.k + '"]', box);
          if (f.t === 'ref') o[f.k] = refs[f.k].get();
          else if (f.t === 'chk') o[f.k] = i.checked;
          else if (f.t === 'num') o[f.k] = i.value.trim() === '' ? '' : num(i.value);
          else o[f.k] = f.up ? i.value.trim().toUpperCase() : i.value.trim();
        });
        return o;
      };
      const shows = () => { const o = read(); m.fields.forEach(f => { if (f.show) $('[data-k="' + f.k + '"]', box).hidden = !f.show(o); }); };
      box.addEventListener('change', e => {
        shows();
        if (e.target.name === 'gstin' && e.target.value) {
          const v = e.target.value.trim().toUpperCase(), st = $('[name=state]', box);
          if (PE.stateName(v.slice(0, 2))) st.value = v.slice(0, 2);
          warnGst(v);
        }
      });
      const warnGst = v => { err.hidden = !v || PE.gstinOk(v); err.textContent = 'This GSTIN does not pass the check digit. Look at it once more. You can still save it.'; };
      shows();
      g.foot.innerHTML = '';
      g.foot.appendChild(el(html`<span class="grow"></span>`));
      if (old && !old.sys && old.group !== 'cash') {
        const del = el(html`<button type="button" class="btn danger ghost">${icon('trash')}Delete</button>`); g.foot.insertBefore(del, g.foot.firstChild);
        del.onclick = async () => {
          const why = PE.usedBy(m.kind, id); if (why) return tell('Cannot delete ' + old.name, why);
          if (!await ask('Delete ' + old.name + '?', 'This cannot be undone.', 'Delete', { danger: 1 })) return;
          await PE.DB.save([], [[m.kind, id]]); toast('Deleted ' + old.name); g.close({ gone: true });
        };
      }
      g.foot.appendChild(el(html`<button type="submit" class="btn primary go">${old ? 'Save changes' : 'Create ' + m.one}</button>`));
      const fail = (t, k) => { err.hidden = false; err.textContent = t; const i = $('[name="' + k + '"]', box) || (refs[k] && refs[k].input); if (i) i.focus(); };
      let busy = false;
      g.form.onsubmit = async e => {
        e.preventDefault(); if (busy) return;
        const o = read();
        for (const f of m.fields) if (f.req && !o[f.k] && !(f.show && !f.show(o))) return fail('Fill in: ' + f.l, f.k);
        const same = PE.list(m.kind).find(r => r.id !== id && r.name.toLowerCase() === o.name.toLowerCase());
        if (same) return fail('"' + same.name + '" is already there' + (m.kind === 'ledger' ? ' under ' + M[keyOf(same)].title : '') + '. Use another name.', 'name');
        if (o.sku) { const x = PE.list('item').find(r => r.id !== id && (r.sku || '').toLowerCase() === o.sku.toLowerCase()); if (x) return fail('SKU code ' + o.sku + ' already belongs to ' + x.name + '.', 'sku'); }
        const d = Object.assign({ _: m.kind, id: id || PE.uid(m.kind[0]) }, old || {}, o);
        if (m.kind === 'ledger') { d.open = r2(num(o.open)) * (o.openSide === 'cr' ? -1 : 1) || 0; delete d.openSide; if (!old) d.group = o.group || (m.group === '*' ? 'indirect' : m.group); }
        if (key === 'items') d.gst = num(o.gst);
        if (key === 'units') d.dec = num(o.dec);
        const docs = [d];
        if (key === 'banks' && o.onBill) PE.list('ledger').forEach(l => { if (l.onBill && l.id !== d.id) docs.push(Object.assign({}, l, { onBill: false })); });
        busy = true;
        try { await PE.DB.save(docs); toast((old ? 'Saved ' : 'Created ') + d.name); g.close(d.id); } catch (x) { busy = false; fail('Not saved. ' + (x && x.message || ''), 'name'); }
      };
      const first = $('input', box); if (first && !('ontouchstart' in window && old)) { first.focus(); }
    });
  }

  /* ---------- list pages ---------- */
  const rowCols = {
    debtors: () => partyCols(1), creditors: () => partyCols(-1),
    banks: () => [{ h: 'Name', v: l => l.name, p: 'main' }, { h: 'Account number', v: l => l.acno || (l.group === 'cash' ? 'Cash in hand' : ''), p: 'sub' }, { h: 'IFSC', v: l => l.ifsc || '' }, { h: 'Balance', n: 1, v: l => drcr(PE.bal(l.id)), p: 'amt' }],
    heads: () => [{ h: 'Name', v: l => l.name, p: 'main' }, { h: 'Kind of head', v: l => PE.GROUPS[l.group].name, p: 'sub' }, { h: 'Balance', n: 1, v: l => drcr(PE.bal(l.id)), p: 'amt' }],
    items: () => [{ h: 'Item', v: i => i.name, p: 'main' }, { h: 'SKU code', v: i => i.sku || '', p: 'sub' }, { h: 'Head', v: i => (PE.get('head', i.head) || {}).name || '' }, { h: 'HSN', v: i => i.hsn || '' }, { h: 'GST', n: 1, v: i => num(i.gst) + '%' }, { h: 'Selling rate', n: 1, v: i => i.rate ? inr(i.rate) : '', p: 'side' }, { h: 'In stock', n: 1, v: i => i.service ? 'Service' : PE.fmtQty(PE.qtyOf(i.id), i), p: 'amt' }],
    units: () => [{ h: 'Name', v: u => u.name, p: 'main' }, { h: 'Short form', v: u => u.symbol, p: 'amt' }, { h: 'Decimal places', n: 1, v: u => u.dec }],
    itemheads: () => [{ h: 'Name', v: h => h.name, p: 'main' }, { h: 'Items', n: 1, v: h => PE.list('item').filter(i => i.head === h.id).length, p: 'amt' }],
    emps: () => [{ h: 'Name', v: e => html`${e.name}${e.left ? html` ${chip('Left')}` : ''}`, p: 'main' }, { h: 'Code', v: e => e.code || '' }, { h: 'Work', v: e => e.post || '', p: 'sub' }, { h: 'Type', v: e => (PE.get('etype', e.etype) || {}).name || '', p: 'sub2' }, { h: 'Pay rate', n: 1, v: e => inr(e.rate) + { monthly: ' a month', daily: ' a day', hourly: ' an hour' }[(PE.get('etype', e.etype) || {}).basis || 'monthly'], p: 'amt' }, { h: 'Advance due', n: 1, v: e => { const b = PE.advanceBalance(e.id); return b ? 'Advance ' + inr(b, 0) : ''; }, p: 'side' }],
    etypes: () => [{ h: 'Name', v: t => t.name, p: 'main' }, { h: 'Paid', v: t => ({ monthly: 'Per month', daily: 'Per day', hourly: 'Per hour' })[t.basis], p: 'sub' }, { h: 'Normal day', n: 1, v: t => t.std + ' hours', p: 'amt' }, { h: 'Overtime', n: 1, v: t => num(t.otMult) === 1 ? 'Normal rate' : t.otMult + ' times', p: 'side' }]
  };
  const partyCols = k => [{ h: 'Name', v: l => l.name, p: 'main' }, { h: 'Phone', v: l => l.phone || '', p: 'sub' }, { h: 'GSTIN', v: l => l.gstin || '' }, { h: 'State', v: l => PE.stateName(l.state) }, { h: 'Credit days', n: 1, v: l => l.days || '' }, { h: k > 0 ? 'They owe us' : 'We owe them', n: 1, v: l => { const b = r2(PE.bal(l.id) * k); return b < 0 ? html`${inr(-b)} <small>advance</small>` : inr(b); }, p: 'amt' }];

  PE.fmtQty = (q, item) => { const u = PE.get('unit', item && item.unit); return inr(q, u ? num(u.dec) : 2) + (u ? ' ' + u.symbol : ''); };

  function listPage(root, key) {
    const m = M[key];
    PE.App.head(root, m.title, m.about, html`<button class="btn primary" data-new>${icon('plus')}Create ${m.one}</button>`);
    const tools = el(html`<div class="tools"><label class="find">${icon('search')}<input type="search" placeholder="Find by name${key === 'items' ? ' or SKU code' : ''}" aria-label="Find"></label></div>`);
    const out = el(html`<div class="sheet"></div>`);
    root.append(tools, out);
    const draw = () => {
      const q = $('input', tools).value.trim().toLowerCase(), all = records(key);
      const rows = all.filter(r => !q || [r.name, r.sku, r.phone, r.gstin, r.code].join(' ').toLowerCase().indexOf(q) >= 0);
      PE.UI.set(out, table(rowCols[key](), rows, { empty: all.length ? 'No match for "' + q + '".' : 'No ' + m.title.toLowerCase() + ' yet. Create the first one.' }));
      $$('tbody tr', out).forEach((tr, i) => { tr.tabIndex = 0; tr.classList.add('tap'); tr.onclick = () => openOne(rows[i]); tr.onkeydown = e => { if (e.key === 'Enter') openOne(rows[i]); }; });
    };
    const openOne = r => {
      if (m.kind === 'ledger') return PE.App.go('ledger/' + r.id);
      if (key === 'items') return PE.App.go('item/' + r.id);
      form(key, r.id).then(x => x && draw());
    };
    $('[data-new]', root).onclick = () => form(key).then(x => x && draw());
    $('input', tools).oninput = draw;
    draw();
  }

  PE.Masters = { M, form, listPage, records, keyOf };
})();
