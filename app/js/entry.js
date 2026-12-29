/* entry.js: every voucher and order: sale, purchase, notes, receipt, payment, contra,
 * journal, staff advance, purchase order, sales order and challan.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
(function () {
  'use strict';
  const PE = window.PE, U = PE.UI, { html, raw, el, set, $, $$, icon, toast, ask, tell, combo, field, options, numIn, table, chip, seg } = U;
  const { num, r2, r3, inr, D, L } = PE;
  const clone = o => JSON.parse(JSON.stringify(o));
  const isOrder = t => !!PE.OT[t];
  const info = t => PE.VT[t] || PE.OT[t];
  const outSide = t => t === 'sale' || t === 'cn' || t === 'so' || t === 'ch';
  const accounts = () => PE.list('ledger').filter(l => l.group === 'cash' || l.group === 'bank').sort((a, b) => a.group === b.group ? PE.byName(a, b) : a.group === 'cash' ? -1 : 1);
  const acctOpts = () => accounts().map(l => [l.id, l.name]);
  const lastAcct = () => { try { const a = localStorage.getItem('acct'); if (PE.get('ledger', a)) return a; } catch (e) { /* no storage */ } return L.CASH; };
  const keepAcct = a => { try { localStorage.setItem('acct', a); } catch (e) { /* no storage */ } };

  /** Tax settings of a bill: which side charges GST, and whether it crosses a state line. */
  function taxOpts(type, v) {
    const co = PE.company(), p = PE.get('ledger', v.party) || {};
    if (outSide(type)) return { tax: PE.gstOn(), inter: !!(v.pos && co.state && v.pos !== co.state) };
    return { tax: true, inter: !!(!v.cash && p.state && co.state && p.state !== co.state) };
  }
  /** The newest rate used with this party for an item. */
  function lastRate(type, party, item) {
    const kinds = outSide(type) ? ['sale'] : ['purchase'], a = PE.sorted();
    for (let k = a.length - 1; k >= 0; k--) if (a[k].party === party && kinds.indexOf(a[k].type) >= 0) { const l = a[k].lines.find(x => x.item === item); if (l) return { rate: l.rate, disc: l.disc, incl: a[k].incl, date: a[k].date }; }
    return null;
  }
  const datesOk = date => { const co = PE.company(); return !date ? 'Fill in the date.' : co.from && date < co.from ? 'Books start on ' + D.nice(co.from) + '. Use a date on or after it.' : ''; };

  function frame(root, type, id, title) {
    const n = info(type);
    PE.App.head(root, title || (id ? 'Alter ' : 'New ') + n.name.toLowerCase(), '', id ? html`${!isOrder(type) && ['journal', 'contra', 'advance'].indexOf(type) >= 0 ? '' : html`<button class="btn" data-print>${icon('print')}Print</button>`}<button class="btn danger ghost" data-del>${icon('trash')}Delete</button>` : '', isOrder(type) ? 'o/' + type : 'v/' + type);
    const box = el(html`<div class="entry"></div>`); root.append(box);
    if (id) {
      const kind = isOrder(type) ? 'order' : 'voucher', p = $('[data-print]', root);
      if (p) p.onclick = () => PE.App.go('print/' + kind + '/' + id);
      $('[data-del]', root).onclick = async () => {
        const v = PE.get(kind, id), why = PE.usedBy(kind, id); if (why) return tell('Cannot delete ' + v.no, why);
        const back = type === 'sale' && (v.challans || []).length ? ' Its challans will go back to pending for billing.' : '';
        if (!await ask('Delete ' + n.name.toLowerCase() + ' ' + v.no + '?', 'It will leave your books and the figures will change.' + back + ' This cannot be undone.', 'Delete', { danger: 1 })) return;
        await PE.DB.save([], [[kind, id]]); PE.App.guard = null; toast('Deleted ' + v.no); PE.App.go((isOrder(type) ? 'o/' : 'v/') + type, true);
      };
    }
    return box;
  }
  function actions(box, o) {
    const bar = el(html`<div class="actionbar skip-enter"><div class="ab-total"></div><p class="err" role="alert" hidden></p><div class="ab-btns">${o.print ? html`<button class="btn" data-s="print"><span class="pc">Save and print</span><span class="phone">Save, print</span></button>` : ''}${o.again ? html`<button class="btn" data-s="again"><span class="pc">Save and add another</span><span class="phone">Save, next</span></button>` : ''}</div></div>`);
    // The main button takes part in Enter-to-move, so the last Enter lands on Save.
    const main = el(html`<button class="btn primary go" data-s="done">Save</button>`); $('.ab-btns', bar).appendChild(main); bar.classList.remove('skip-enter');
    let busy = false;
    $$('[data-s]', bar).forEach(b => { b.onclick = async () => { if (busy) return; busy = true; try { await o.save(b.dataset.s); } catch (e) { bar.fail('Not saved. ' + (e && e.message || e)); } busy = false; }; });
    bar.fail = t => { const p = $('.err', bar); p.hidden = !t; p.textContent = t || ''; if (t) p.scrollIntoView({ block: 'nearest' }); return false; };
    box.appendChild(bar); PE.App.saveKey = () => main.click(); return bar;
  }

  /* ================= bills, notes, orders, challans ================= */
  function docForm(root, type, id, preset) {
    const co = PE.company(), out = outSide(type), order = isOrder(type), kind = order ? 'order' : 'voucher';
    const old = id ? PE.get(kind, id) : null; if (id && !old) return PE.App.missing(root);
    const f = old ? clone(old) : Object.assign({ date: PE.App.day || D.today(), party: '', lines: [], freight: '', roundOff: true, incl: false, due: '', note: '', challans: [], order: '', goodsBack: type === 'cn' || type === 'dn' }, preset || {});
    if (!old) f.no = PE.nextNo(type, f.date);
    if (!f.lines.length) f.lines.push({});
    const box = frame(root, type, id);
    const side = out ? 'debtors' : 'creditors', who = out ? 'Customer' : 'Supplier';
    const cashOk = !order;
    let dirty = false, dueByHand = !!old, noByHand = !!old;
    PE.App.guard = () => dirty;
    const touch = () => { dirty = true; };

    const top = el(html`<section class="sheet pad grid4"></section>`); box.appendChild(top);
    const pf = el(html`<div class="f w2"><span>${who}<i>*</i></span></div>`);
    const partyBox = combo({
      label: who, placeholder: 'Type a name', value: f.cash ? '$cash' : f.party, required: true,
      items: () => (cashOk ? [{ id: '$cash', label: out ? 'Cash sale' : 'Cash purchase', sub: 'No credit' }] : []).concat(PE.Masters.records(side).map(l => ({ id: l.id, label: l.name, sub: l.phone || l.gstin || '', search: l.gstin }))),
      create: { text: 'Create ' + PE.Masters.M[side].one, run: t => PE.Masters.form(side, null, { name: t }) }, onpick: v => { touch(); setParty(v); }
    });
    pf.appendChild(partyBox); const owes = el(html`<small class="hint"></small>`); pf.appendChild(owes); top.appendChild(pf);
    const F = {};
    const add = (k, node) => { F[k] = $('input,select', node); node.dataset.k = k; top.appendChild(node); };
    add('date', el(field('Date', html`<input type="date" value="${f.date}">`, { req: 1 })));
    add('no', el(field(info(type).name + ' number', html`<input type="text" value="${f.no}" maxlength="24">`, { req: 1 })));
    if (cashOk) { add('partyName', el(field(who + ' name on bill', html`<input type="text" value="${f.partyName || ''}" placeholder="Optional">`))); add('acct', el(field(out === (type !== 'cn') ? 'Money received in' : 'Money paid from', html`<select>${options(acctOpts(), f.cash ? f.party : lastAcct())}</select>`))); }
    if (type === 'purchase' || type === 'dn') { add('ref', el(field(type === 'dn' ? 'Supplier note number' : 'Supplier bill number', html`<input type="text" value="${f.ref || ''}">`))); add('refDate', el(field(type === 'dn' ? 'Supplier note date' : 'Supplier bill date', html`<input type="date" value="${f.refDate || ''}">`))); }
    if (type === 'sale' || type === 'purchase') add('due', el(field('Payment due on', html`<input type="date" value="${f.due || ''}">`)));
    if (type === 'so' || type === 'po') add('due', el(field('Goods needed by', html`<input type="date" value="${f.due || ''}">`)));
    if (out && PE.gstOn()) add('pos', el(field('Place of supply', html`<select>${options(PE.STATES.map(s => [s[0], s[1] + ' (' + s[0] + ')']), f.pos || co.state)}</select>`)));
    if (type === 'cn' || type === 'dn') {
      add('against', el(field(type === 'cn' ? 'Against sale bill' : 'Against purchase bill', html`<select></select>`)));
      add('reason', el(field('Reason', html`<select>${options([['Goods returned', 'Goods returned'], ['Rate difference', 'Rate difference'], ['Discount after sale', 'Discount after sale'], ['Short or damaged goods', 'Short or damaged goods'], ['Other', 'Other']], f.reason || 'Goods returned')}</select>`)));
    }
    const linkBox = el(html`<div class="links w4" hidden></div>`); top.appendChild(linkBox);

    /* ---- item lines ---- */
    const showGst = !out || PE.gstOn();
    const lineSheet = el(html`<section class="sheet lines ${showGst ? '' : 'nogst'}"><div class="lh"><span>Item</span><span class="n">Quantity</span><span class="n">Rate</span><span class="n">Disc %</span>${showGst ? html`<span class="n">GST</span>` : ''}<span class="n">Amount</span><span></span></div><div class="lb"></div><div class="lf"><button type="button" class="btn small" data-add>${icon('plus')}Add item</button>${showGst ? html`<label class="chk"><input type="checkbox" data-incl ${f.incl ? raw('checked') : ''}><span>Rates include GST</span></label>` : ''}${type === 'cn' || type === 'dn' ? html`<label class="chk"><input type="checkbox" data-back ${f.goodsBack ? raw('checked') : ''}><span>${type === 'cn' ? 'Goods came back, add to stock' : 'Goods sent back, take out of stock'}</span></label>` : ''}</div></section>`);
    box.appendChild(lineSheet); const lb = $('.lb', lineSheet);
    const stockNote = l => {
      const it = PE.get('item', l.item); if (!it) return '';
      const bits = []; if (it.service) return 'Service';
      if (type !== 'cn') bits.push('In stock ' + PE.fmtQty(avail(l), it));
      const lr = f.party && !f.cash && lastRate(type, f.party, l.item); if (lr) bits.push('last rate ' + inr(lr.rate) + (lr.incl ? ' with GST' : '') + ' on ' + D.show(lr.date));
      return bits.join(', ');
    };
    /* stock before this entry took any */
    const avail = l => {
      let q = PE.qtyOf(l.item);
      if (old && (type === 'sale' || type === 'ch' || (type === 'dn' && old.goodsBack)) && !(type === 'ch' && PE.challanSale().has(id))) old.lines.forEach(x => { if (x.item === l.item) q += x.qty; });
      if (type === 'sale') (f.challans || []).forEach(c => { const o = PE.get('order', c), s = PE.challanSale().get(c); if (o && (!s || s.id === id) && !(old && (old.challans || []).indexOf(c) >= 0)) o.lines.forEach(x => { if (x.item === l.item) q += x.qty; }); });
      return r3(q);
    };
    function lineRow(l) {
      const row = el(html`<div class="ln"><div class="c-item"></div><label class="c-qty"><span>Quantity</span>${numIn('qty', l.qty, { al: 'Quantity' })}<em></em></label><label class="c-rate"><span>Rate</span>${numIn('rate', l.rate, { al: 'Rate' })}</label><label class="c-disc"><span>Disc %</span>${numIn('disc', l.disc || '', { al: 'Discount percent' })}</label>${showGst ? html`<label class="c-gst"><span>GST</span><select name="gst" aria-label="GST rate">${options(PE.GST_RATES.concat(l.gst != null && PE.GST_RATES.indexOf(num(l.gst)) < 0 ? [num(l.gst)] : []).map(r => [r, r + '%']), num(l.gst))}</select></label>` : ''}<output class="c-amt"></output><button type="button" class="btn icon c-x" aria-label="Remove item">${icon('x')}</button></div>`);
      const note = el(html`<small class="hint"></small>`);
      const paint = () => { const it = PE.get('item', l.item), u = PE.get('unit', it && it.unit); $('em', row).textContent = u ? u.symbol : ''; note.textContent = stockNote(l); };
      const cb = combo({
        label: 'Item', placeholder: 'Type an item or SKU code', value: l.item, onblank: () => f.lines.some(x => x.item) && ($('[name=note]', foot).focus(), true), items: () => PE.list('item').sort(PE.byName).map(i => ({ id: i.id, label: i.name, sub: [i.sku, i.service ? '' : PE.fmtQty(PE.qtyOf(i.id), i)].filter(Boolean).join(', '), search: i.hsn })),
        create: { text: 'Create item', run: t => PE.Masters.form('items', null, { name: t }) },
        onpick: v => {
          touch(); l.item = v; const it = PE.get('item', v) || {}, lr = f.party && !f.cash && lastRate(type, f.party, v);
          l.hsn = it.hsn || ''; const sup = PE.get('ledger', f.party);
          l.gst = !out && sup && !f.cash && !sup.gstin ? 0 : num(it.gst);
          l.rate = lr ? lr.rate : num(out ? it.rate : it.buyRate) || ''; l.disc = lr ? lr.disc || '' : l.disc || '';
          if (lr && !!lr.incl !== !!f.incl) { const k = 1 + num(l.gst) / 100; l.rate = r2(lr.incl ? lr.rate / k : lr.rate * k); }
          else if (!lr && f.incl && l.rate) l.rate = r2(l.rate * (1 + num(l.gst) / 100));
          $('[name=rate]', row).value = l.rate; $('[name=disc]', row).value = l.disc; if (showGst) $('[name=gst]', row).value = l.gst;
          paint(); total();
        }
      });
      $('.c-item', row).append(cb, note);
      row.addEventListener('input', e => { const k = e.target.name; if (!k) return; touch(); l[k] = num(e.target.value); if (k === 'qty') { const u = PE.get('unit', (PE.get('item', l.item) || {}).unit); if (u && !num(u.dec) && l.qty % 1) e.target.classList.add('odd'); else e.target.classList.remove('odd'); } total(); });
      $('.c-x', row).onclick = () => { touch(); f.lines.splice(f.lines.indexOf(l), 1); if (!f.lines.length) f.lines.push({}); drawLines(); };
      row.addEventListener('keydown', e => {
        const last = showGst ? 'gst' : 'disc';
        if (e.key === 'Enter' && e.target.name === last && f.lines[f.lines.length - 1] === l && l.item && num(l.qty)) { e.preventDefault(); addLine(); }
      });
      paint(); row.paint = paint; row.cb = cb; return row;
    }
    const drawLines = () => { lb.innerHTML = ''; f.lines.forEach(l => lb.appendChild(lineRow(l))); total(); };
    const addLine = () => { const l = {}; f.lines.push(l); const r = lineRow(l); lb.appendChild(r); r.cb.input.focus(); total(); };
    $('[data-add]', lineSheet).onclick = addLine;
    const inc = $('[data-incl]', lineSheet); if (inc) inc.onchange = () => { f.incl = inc.checked; touch(); total(); };
    const gb = $('[data-back]', lineSheet); if (gb) gb.onchange = () => { f.goodsBack = gb.checked; touch(); };

    /* ---- foot ---- */
    const foot = el(html`<section class="sheet pad docfoot"><div class="df-l">${field('Note', html`<textarea name="note" rows="2" placeholder="Printed on the ${info(type).name.toLowerCase()}">${f.note || ''}</textarea>`)}
      ${type === 'journal' ? '' : html`<details class="more" ${f.vehicle || f.transport || f.eway || f.buyerRef ? raw('open') : ''}><summary>Transport and reference</summary><div class="grid2">${field('Transporter', html`<input name="transport" value="${f.transport || ''}">`)}${field('Vehicle number', html`<input name="vehicle" value="${f.vehicle || ''}" style="text-transform:uppercase">`)}${field('E-way bill or LR number', html`<input name="eway" value="${f.eway || ''}">`)}${field(out ? 'Buyer’s order number' : 'Our reference', html`<input name="buyerRef" value="${f.buyerRef || ''}">`)}</div></details>`}</div>
      <div class="df-r"><dl class="sum"></dl><div class="charges">${field('Freight and charges', numIn('freight', f.freight || ''))}${showGst ? field('GST on it', html`<select name="freightGst">${options(PE.GST_RATES.map(r => [r, r + '%']), num(f.freightGst))}</select>`) : ''}</div><label class="chk"><input type="checkbox" name="roundOff" ${f.roundOff !== false ? raw('checked') : ''}><span>Round off to the nearest rupee</span></label></div></section>`);
    box.appendChild(foot);
    foot.addEventListener('input', e => { const k = e.target.name; if (!k) return; touch(); f[k] = e.target.type === 'checkbox' ? e.target.checked : k === 'freight' || k === 'freightGst' ? num(e.target.value) : e.target.value; if (k === 'freight' || k === 'freightGst' || k === 'roundOff') total(); });

    const bar = actions(box, { print: true, again: !id, save });
    function calc() { return PE.calcDoc(Object.assign({}, f, { lines: f.lines.filter(l => l.item) }), taxOpts(type, f)); }
    function total() {
      const all = PE.calcDoc(f, taxOpts(type, f));
      $$('.ln', lb).forEach((r, i) => { $('.c-amt', r).textContent = all.lines[i].amt ? inr(all.lines[i].amt) : ''; });
      const t = calc().t;
      set($('.sum', foot), html`<div><dt>Goods</dt><dd>${inr(t.goods)}</dd></div>${t.freight ? html`<div><dt>Freight and charges</dt><dd>${inr(t.freight)}</dd></div>` : ''}${t.i ? html`<div><dt>IGST</dt><dd>${inr(t.i)}</dd></div>` : ''}${t.c ? html`<div><dt>CGST</dt><dd>${inr(t.c)}</dd></div><div><dt>SGST</dt><dd>${inr(t.s)}</dd></div>` : ''}${t.round ? html`<div><dt>Round off</dt><dd>${inr(t.round)}</dd></div>` : ''}<div class="tot"><dt>Total</dt><dd>₹${inr(t.total)}</dd></div>`);
      set($('.ab-total', bar), html`<b>₹${inr(t.total)}</b> <span>${f.lines.filter(l => l.item).length} item${f.lines.filter(l => l.item).length === 1 ? '' : 's'}</span>`);
    }

    /* ---- customer, linked challans and orders ---- */
    function setParty(v, first) {
      f.cash = v === '$cash'; f.party = f.cash ? F.acct.value : v;
      const p = f.cash ? {} : PE.get('ledger', f.party) || {};
      if (F.partyName) { F.partyName.closest('.f').hidden = !f.cash; F.acct.closest('.f').hidden = !f.cash; }
      if (F.due && !order) F.due.closest('.f').hidden = f.cash;
      if (F.pos && !first) { f.pos = p.state || co.state; F.pos.value = f.pos; } else if (F.pos && !f.pos) f.pos = F.pos.value;
      if (!first) { f.challans = []; if (f.order) f.order = ''; f.lines = f.lines.filter(l => !l.src); if (!f.lines.length) f.lines.push({}); drawLines(); }
      if (!dueByHand) setDue();
      owes.textContent = ''; if (!f.cash && f.party) {
        const b = PE.bills(f.party, null, id), late = b.open.filter(x => x.due < D.today()).reduce((a, x) => a + x.left, 0);
        owes.textContent = b.total > 0 ? (out ? 'Owes ₹' : 'We owe ₹') + inr(b.total, 0) + (late ? ', ₹' + inr(late, 0) + ' overdue' : '') : b.total < 0 ? 'Advance ₹' + inr(-b.total, 0) : 'Nothing due';
        owes.classList.toggle('red', !!(out && late));
      }
      drawLinks(); drawAgainst(); total(); $$('.ln', lb).forEach(r => r.paint && r.paint());
    }
    function setDue() { if (!F.due || order) return; const p = PE.get('ledger', f.party) || {}; f.due = f.cash ? '' : D.add(f.date, num(p.days)); F.due.value = f.due; }
    function drawLinks() {
      const chs = type === 'sale' && f.party && !f.cash ? PE.challansToBill(f.party).concat((old && old.challans || []).map(c => PE.get('order', c)).filter(Boolean)) : [];
      const want = type === 'sale' || type === 'ch' ? 'so' : type === 'purchase' ? 'po' : '';
      const ords = want && f.party && !f.cash ? PE.list('order').filter(o => o.kind === want && o.party === f.party && !o.closed && (o.id === f.order || PE.pending(o, id).left.length)) : [];
      linkBox.hidden = !chs.length && !ords.length;
      set(linkBox, html`${chs.length ? html`<div class="lk"><b>Challans pending for billing</b>${chs.map(c => html`<label class="tagc"><input type="checkbox" value="${c.id}" ${(f.challans || []).indexOf(c.id) >= 0 ? raw('checked') : ''}><span>${c.no}<small>${D.show(c.date)}, ₹${inr(c.t.total, 0)}</small></span></label>`)}</div>` : ''}${ords.length ? html`<div class="lk"><b>Pending ${want === 'so' ? 'sales' : 'purchase'} orders</b>${ords.map(o => html`<label class="tagc"><input type="checkbox" data-ord value="${o.id}" ${f.order === o.id ? raw('checked') : ''}><span>${o.no}<small>${PE.pending(o, id).left.length} items to ${want === 'so' ? 'send' : 'come'}</small></span></label>`)}</div>` : ''}`);
      $$('input', linkBox).forEach(i => { i.onchange = () => { touch(); i.dataset.ord != null ? pickOrder(i.checked ? i.value : '') : pickChallan(i.value, i.checked); }; });
    }
    const bring = (doc, lines, ship) => {
      f.lines = f.lines.filter(l => l.item); lines.forEach(l => f.lines.push({ item: l.item, qty: l.left != null ? l.left : l.qty, rate: l.rate, disc: l.disc, gst: l.gst, hsn: l.hsn, src: doc.id }));
      if (f.lines.length === lines.length) { f.incl = !!doc.incl; if (inc) inc.checked = f.incl; }
      if (ship) ['vehicle', 'transport', 'eway'].forEach(k => { if (doc[k] && !f[k]) { f[k] = doc[k]; $('[name=' + k + ']', foot).value = doc[k]; } });
      if (!f.freight && doc.freight) { f.freight = doc.freight; f.freightGst = doc.freightGst; $('[name=freight]', foot).value = doc.freight; const g = $('[name=freightGst]', foot); if (g) g.value = num(doc.freightGst); }
    };
    function pickChallan(c, on) {
      f.challans = (f.challans || []).filter(x => x !== c); f.lines = f.lines.filter(l => l.src !== c && !(old && !l.src && on === false && (PE.get('order', c) || { lines: [] }).lines.some(x => x.item === l.item)));
      if (on) { const o = PE.get('order', c); f.challans.push(c); if (f.order) { f.lines = f.lines.filter(l => l.src !== f.order); f.order = ''; } bring(o, o.lines, true); }
      if (!f.lines.length) f.lines.push({}); drawLinks(); drawLines();
    }
    function pickOrder(o) {
      f.lines = f.lines.filter(l => l.src !== f.order); f.order = o;
      if (o) { const d = PE.get('order', o); if ((f.challans || []).length) { f.lines = f.lines.filter(l => f.challans.indexOf(l.src) < 0); f.challans = []; } bring(d, PE.pending(d, id).left); if (F.pos && d.pos) { f.pos = d.pos; F.pos.value = d.pos; } }
      if (!f.lines.length) f.lines.push({}); drawLinks(); drawLines();
    }
    function drawAgainst() {
      if (!F.against) return; const want = type === 'cn' ? 'sale' : 'purchase';
      const bs = PE.sorted().filter(v => v.type === want && v.party === f.party && (!f.cash || v.cash)).reverse().slice(0, 200);
      set(F.against, options([['', bs.length ? 'Not against one bill' : 'No bills for this party']].concat(bs.map(b => [b.id, (b.ref || b.no) + ', ' + D.show(b.date) + ', ₹' + inr(b.t.total, 0)])), f.against));
    }
    if (F.against) F.against.onchange = () => {
      touch(); f.against = F.against.value; const b = PE.get('voucher', f.against);
      if (b && !f.lines.some(l => l.item)) { f.incl = !!b.incl; if (inc) inc.checked = f.incl; f.lines = b.lines.map(l => ({ item: l.item, qty: l.qty, rate: l.rate, disc: l.disc, gst: l.gst, hsn: l.hsn })); if (F.pos && b.pos) { f.pos = b.pos; F.pos.value = b.pos; } drawLines(); toast('Items copied from the bill. Change the quantities to what came back.'); }
    };
    if (F.reason) F.reason.onchange = () => { f.reason = F.reason.value; f.goodsBack = f.reason === 'Goods returned'; gb.checked = f.goodsBack; touch(); };
    F.date.onchange = () => { touch(); f.date = F.date.value; if (!f.date) return; if (!noByHand) { f.no = PE.nextNo(type, f.date); F.no.value = f.no; } if (!dueByHand) setDue(); };
    F.no.oninput = () => { touch(); noByHand = true; f.no = F.no.value.trim(); };
    if (F.due) F.due.onchange = () => { touch(); dueByHand = true; f.due = F.due.value; };
    if (F.acct) F.acct.onchange = () => { touch(); if (f.cash) { f.party = F.acct.value; keepAcct(f.party); } };
    ['partyName', 'ref', 'refDate'].forEach(k => { if (F[k]) F[k].oninput = () => { touch(); f[k] = F[k].value.trim(); }; });
    if (F.pos) F.pos.onchange = () => { touch(); f.pos = F.pos.value; total(); };

    async function save(then) {
      bar.fail('');
      if (!f.party) { partyBox.input.focus(); return bar.fail('Choose the ' + who.toLowerCase() + '.'); }
      const bad = datesOk(f.date); if (bad) { F.date.focus(); return bar.fail(bad); }
      if (!f.no) { F.no.focus(); return bar.fail('Fill in the number.'); }
      if (PE.noTaken(type, f.no, id)) { F.no.focus(); return bar.fail('Number ' + f.no + ' is already used. The next free one is ' + PE.nextNo(type, f.date) + '.'); }
      const use = f.lines.filter(l => l.item);
      if (!use.length) return bar.fail('Add at least one item.');
      const noQty = use.find(l => num(l.qty) <= 0); if (noQty) return bar.fail('Fill in the quantity of ' + PE.get('item', noQty.item).name + '.');
      if (type === 'purchase' && f.ref && !f.cash) { const dup = PE.list('voucher').find(v => v.type === 'purchase' && v.id !== id && v.party === f.party && (v.ref || '').toLowerCase() === f.ref.toLowerCase() && D.fy(v.date) === D.fy(f.date)); if (dup && !await ask('Same supplier bill twice?', 'Bill ' + f.ref + ' of this supplier is already entered as ' + dup.no + '.', 'Save anyway')) return; }
      if (type === 'sale' || type === 'ch') {
        const need = {}; use.forEach(l => { need[l.item] = r3((need[l.item] || 0) + num(l.qty)); });
        const short = Object.keys(need).filter(k => { const it = PE.get('item', k); return !it.service && need[k] > avail({ item: k }); });
        if (short.length && !await ask('Not enough stock', short.map(k => { const it = PE.get('item', k); return it.name + ': you have ' + PE.fmtQty(avail({ item: k }), it) + ', this needs ' + PE.fmtQty(need[k], it); }).join('. ') + '.', 'Save anyway')) return;
      }
      const noRate = use.find(l => !num(l.rate)); if (noRate && !order && !await ask('Rate is zero', PE.get('item', noRate.item).name + ' has no rate.', 'Save anyway')) return;
      const to = taxOpts(type, f), c = PE.calcDoc(Object.assign({}, f, { lines: use }), to);
      const d = Object.assign({}, f, { _: kind, id: id || PE.uid(type), lines: c.lines, t: c.t, inter: !!to.inter, at: old ? old.at : Date.now() });
      if (order) d.kind = type; else d.type = type;
      if (!out) d.noItc = !PE.gstOn();
      if (!f.cash) { delete d.partyName; delete d.cash; }
      ['vehicle'].forEach(k => { if (d[k]) d[k] = d[k].toUpperCase(); });
      await PE.DB.save(d); dirty = false; PE.App.guard = null; PE.App.day = f.date;
      toast('Saved ' + info(type).name.toLowerCase() + ' ' + d.no);
      if (then === 'print') return PE.App.go('print/' + kind + '/' + d.id);
      if (then === 'again') return PE.App.render();
      PE.App.go((order ? 'o/' : 'v/') + type);
    }
    setParty(f.cash ? '$cash' : f.party, true); drawLines();
    if (!id && preset && preset.challans) { const cs = preset.challans; f.challans = []; f.lines = []; cs.forEach(c => pickChallan(c, true)); setDue(); }
    if (!id && preset && preset.order) { const o = preset.order; f.order = ''; f.lines = []; pickOrder(o); setDue(); }
    if (!id && preset && (preset.challans || preset.order) && F.pos) { const s = PE.get('order', preset.order || preset.challans[0]); f.pos = s.pos || co.state; F.pos.value = f.pos; total(); }
    if (!id && !f.party && innerWidth > 800) partyBox.input.focus();
  }

  /* ================= receipt, payment, contra ================= */
  function moneyForm(root, type, id, preset) {
    const old = id ? PE.get('voucher', id) : null; if (id && !old) return PE.App.missing(root);
    const f = old ? clone(old) : Object.assign({ date: PE.App.day || D.today(), party: '', acct: lastAcct(), to: '', amount: '', mode: '', ref: '', note: '', alloc: {} }, preset || {});
    if (!old) f.no = PE.nextNo(type, f.date);
    if (!f.mode) f.mode = f.acct === L.CASH ? 'Cash' : 'Bank transfer';
    const box = frame(root, type, id); let dirty = false, hand = !!old, noByHand = !!old; const touch = () => { dirty = true; };
    PE.App.guard = () => dirty;
    const rec = type === 'receipt', contra = type === 'contra';
    const sh = el(html`<section class="sheet pad grid4"></section>`); box.appendChild(sh);
    let pb = null; const hint = el(html`<small class="hint"></small>`);
    if (!contra) {
      const pf = el(html`<div class="f w2"><span>${rec ? 'Received from' : 'Paid to'}<i>*</i></span></div>`);
      const order = rec ? ['debtors', 'income', 'capital', 'loans', 'creditors', 'advances'] : ['creditors', 'indirect', 'direct', 'payable', 'debtors', 'loans', 'capital', 'fixed', 'tax', 'advances'];
      pb = combo({
        label: rec ? 'Received from' : 'Paid to', placeholder: rec ? 'Customer or head' : 'Supplier, rent, salary...', value: f.party, required: true,
        items: () => PE.list('ledger').filter(l => ['cash', 'bank', 'sales', 'purchase'].indexOf(l.group) < 0 && l.id !== L.STAFFADV).sort((a, b) => { const x = order.indexOf(a.group), y = order.indexOf(b.group); return (x < 0 ? 99 : x) - (y < 0 ? 99 : y) || PE.byName(a, b); }).map(l => ({ id: l.id, label: l.name, sub: PE.GROUPS[l.group].name })),
        create: { text: 'Create ' + (rec ? 'debtor' : 'head or creditor'), run: async t => rec ? PE.Masters.form('debtors', null, { name: t }) : (await ask('What are you creating?', 'A creditor is a supplier you owe. A head is an expense such as rent.', 'Creditor', { no: 'Head' })) ? PE.Masters.form('creditors', null, { name: t }) : PE.Masters.form('heads', null, { name: t }) },
        onpick: v => { touch(); f.party = v; hand = false; f.alloc = {}; draw(); }
      });
      pf.append(pb, hint); sh.appendChild(pf);
    }
    const F = {}; const add = (k, n) => { F[k] = $('input,select,textarea', n); sh.appendChild(n); };
    if (contra) { add('acct', el(field('Take money from', html`<select>${options(acctOpts(), f.acct)}</select>`))); if (!f.to) f.to = (accounts().find(a => a.id !== f.acct) || {}).id || ''; add('to', el(field('Put money into', html`<select>${options(acctOpts(), f.to)}</select>`))); }
    add('amount', el(field('Amount', numIn('amount', f.amount), { req: 1, cls: 'big' })));
    if (!contra) { add('acct', el(field(rec ? 'Money received in' : 'Money paid from', html`<select>${options(acctOpts(), f.acct)}</select>`))); add('mode', el(field('How', html`<select>${options(['Cash', 'UPI', 'Bank transfer', 'Cheque', 'Card'].map(x => [x, x]), f.mode)}</select>`))); }
    add('ref', el(field('Cheque or UPI reference', html`<input value="${f.ref || ''}">`)));
    add('date', el(field('Date', html`<input type="date" value="${f.date}">`, { req: 1 }))); add('no', el(field(info(type).name + ' number', html`<input value="${f.no}" maxlength="24">`, { req: 1 })));
    add('note', el(field('Note', html`<input value="${f.note || ''}">`, { cls: 'w2' })));
    const bl = el(html`<section class="sheet" hidden></section>`); box.appendChild(bl);
    const bar = actions(box, { print: !contra, again: !id, save });
    const balHint = () => { if (contra) return; const l = PE.get('ledger', f.party); if (!l) { hint.textContent = ''; return; } const b = PE.bills(l.id, null, id); hint.textContent = l.group === 'debtors' ? (b.total >= 0 ? 'Owes ₹' + inr(b.total) : 'Has paid ₹' + inr(-b.total) + ' in advance') : l.group === 'creditors' ? (b.total >= 0 ? 'We owe ₹' + inr(b.total) : 'We have paid ₹' + inr(-b.total) + ' in advance') : 'Balance ' + U.drcr(PE.bal(l.id)); };
    let open = [];
    function draw() {
      balHint(); const l = PE.get('ledger', f.party);
      const fits = l && ((rec && l.group === 'debtors') || (!rec && l.group === 'creditors'));
      open = fits ? PE.bills(l.id, null, id).open : []; bl.hidden = !open.length;
      if (open.length) {
        set(bl, html`<div class="sh-h"><h3>Set against bills</h3><p>Oldest due first. Change any figure if the money is for a particular bill.</p></div><div class="allocs">${open.map(b => { const late = D.diff(f.date || D.today(), b.due); return html`<label class="al"><span><b>${b.no}</b><small>${D.show(b.date)}, due ${D.show(b.due)}${late > 0 ? html` <i class="red">${late} days late</i>` : ''}</small></span><span class="n">₹${inr(b.left)}</span>${numIn('a', '', { al: 'Set against ' + b.no })}</label>`; })}</div><p class="al-rest"></p>`);
        $$('.al input', bl).forEach((i, k) => { i.dataset.b = open[k].id; i.oninput = () => { touch(); hand = true; const v = num(i.value); if (v) f.alloc[open[k].id] = Math.min(v, open[k].left); else delete f.alloc[open[k].id]; rest(); }; });
      }
      spread();
    }
    function spread() {
      if (!hand) { f.alloc = {}; let left = num(f.amount); const first = preset && preset.alloc ? Object.keys(preset.alloc)[0] : ''; open.slice().sort((x, y) => (y.id === first) - (x.id === first)).forEach(b => { const u = Math.min(left, b.left); if (u > 0) { f.alloc[b.id] = r2(u); left = r2(left - u); } }); }
      else { let over = r2(Object.values(f.alloc).reduce((a, x) => a + num(x), 0) - num(f.amount)); open.slice().reverse().forEach(b => { if (over > 0 && f.alloc[b.id]) { const cut = Math.min(over, f.alloc[b.id]); f.alloc[b.id] = r2(f.alloc[b.id] - cut); if (!f.alloc[b.id]) delete f.alloc[b.id]; over = r2(over - cut); } }); }
      $$('.al input', bl).forEach(i => { if (document.activeElement !== i) i.value = f.alloc[i.dataset.b] || ''; }); rest();
    }
    function rest() {
      const used = r2(Object.values(f.alloc || {}).reduce((a, x) => a + num(x), 0)), left = r2(num(f.amount) - used), p = $('.al-rest', bl);
      if (p) { p.textContent = left > 0 ? '₹' + inr(left) + ' is not set against any bill. It stays as an advance and clears the next oldest bill.' : left < 0 ? 'Set against bills: ₹' + inr(used) + ', which is more than the amount.' : ''; p.classList.toggle('red', left < 0); }
      set($('.ab-total', bar), html`<b>₹${inr(f.amount || 0)}</b>`);
    }
    F.amount.oninput = () => { touch(); f.amount = num(F.amount.value); spread(); };
    F.acct.onchange = () => { touch(); f.acct = F.acct.value; keepAcct(f.acct); if (F.mode) { f.mode = f.acct === L.CASH ? 'Cash' : f.mode === 'Cash' ? 'Bank transfer' : f.mode; F.mode.value = f.mode; } };
    if (F.to) F.to.onchange = () => { touch(); f.to = F.to.value; };
    if (F.mode) F.mode.onchange = () => { touch(); f.mode = F.mode.value; };
    F.date.onchange = () => { touch(); f.date = F.date.value; if (f.date && !noByHand) { f.no = PE.nextNo(type, f.date); F.no.value = f.no; } };
    F.no.oninput = () => { touch(); noByHand = true; f.no = F.no.value.trim(); };
    ['ref', 'note'].forEach(k => { F[k].oninput = () => { touch(); f[k] = F[k].value; }; });
    async function save(then) {
      bar.fail('');
      if (!contra && !f.party) { pb.input.focus(); return bar.fail(rec ? 'Choose who the money came from.' : 'Choose who the money went to.'); }
      if (contra && f.acct === f.to) return bar.fail('Choose two different accounts.');
      if (num(f.amount) <= 0) { F.amount.focus(); return bar.fail('Fill in the amount.'); }
      const bad = datesOk(f.date); if (bad) return bar.fail(bad);
      if (!f.no || PE.noTaken(type, f.no, id)) { F.no.focus(); return bar.fail('Number ' + f.no + ' is already used. The next free one is ' + PE.nextNo(type, f.date) + '.'); }
      const used = Object.values(f.alloc || {}).reduce((a, x) => a + num(x), 0); if (r2(used) > r2(f.amount)) return bar.fail('More is set against bills than the amount.');
      if (type !== 'receipt' && f.acct === L.CASH) { let c = PE.bal(L.CASH); if (old) PE.postings(old).forEach(p => { if (p.l === L.CASH) c -= p.a; }); if (r2(c - f.amount) < 0 && !await ask('Cash will go below zero', 'Cash in hand is ₹' + inr(c) + ' and this takes out ₹' + inr(f.amount) + '.', 'Save anyway')) return; }
      const d = Object.assign({}, f, { _: 'voucher', id: id || PE.uid(type), type, amount: r2(f.amount), at: old ? old.at : Date.now() });
      if (contra) { delete d.party; delete d.alloc; delete d.mode; } else delete d.to;
      await PE.DB.save(d); dirty = false; PE.App.guard = null; PE.App.day = f.date; toast('Saved ' + info(type).name.toLowerCase() + ' ' + d.no);
      if (then === 'print') return PE.App.go('print/voucher/' + d.id);
      if (then === 'again') return PE.App.render();
      PE.App.go('v/' + type);
    }
    if (old) hand = true; draw(); 
    if (!id && !f.party && pb && innerWidth > 800) pb.input.focus();
  }

  /* ================= journal ================= */
  function journalForm(root, id) {
    const old = id ? PE.get('voucher', id) : null; if (id && !old) return PE.App.missing(root);
    const f = old ? clone(old) : { date: PE.App.day || D.today(), rows: [{}, {}], note: '' }; if (!old) f.no = PE.nextNo('journal', f.date);
    const box = frame(root, 'journal', id); let dirty = false, noByHand = !!old; const touch = () => { dirty = true; }; PE.App.guard = () => dirty;
    const top = el(html`<section class="sheet pad grid4">${field('Date', html`<input type="date" name="date" value="${f.date}">`, { req: 1 })}${field('Journal number', html`<input name="no" value="${f.no}" maxlength="24">`, { req: 1 })}${field('Note', html`<input name="note" value="${f.note || ''}" placeholder="What this entry is for">`, { cls: 'w2' })}</section>`); box.appendChild(top);
    const sh = el(html`<section class="sheet jn"><div class="jh"><span>Head</span><span class="n">Debit</span><span class="n">Credit</span><span></span></div><div class="jb"></div><div class="lf"><button type="button" class="btn small" data-add>${icon('plus')}Add line</button><span class="jt"></span></div></section>`); box.appendChild(sh);
    const jb = $('.jb', sh), bar = actions(box, { again: !id, save });
    const rowOf = r => {
      const n = el(html`<div class="jr"><div class="c-item"></div><label><span>Debit</span>${numIn('dr', r.dr || '', { al: 'Debit' })}</label><label><span>Credit</span>${numIn('cr', r.cr || '', { al: 'Credit' })}</label><button type="button" class="btn icon" aria-label="Remove line">${icon('x')}</button></div>`);
      const note = el(html`<small class="hint"></small>`), paint = () => { note.textContent = r.l ? 'Balance ' + U.drcr(PE.bal(r.l)) : ''; };
      const cb = combo({ label: 'Head', placeholder: 'Type a head or party', value: r.l, items: () => PE.list('ledger').sort(PE.byName).map(l => ({ id: l.id, label: l.name, sub: PE.GROUPS[l.group].name })), create: { text: 'Create head', run: t => PE.Masters.form('heads', null, { name: t }) }, onpick: v => { touch(); r.l = v; const d = diff(); if (!num(r.dr) && !num(r.cr) && d) { const k = d > 0 ? 'cr' : 'dr'; r[k] = Math.abs(d); $('[name=' + k + ']', n).value = Math.abs(d); } paint(); tot(); } });
      $('.c-item', n).append(cb, note); paint();
      n.addEventListener('input', e => { const k = e.target.name; if (!k) return; touch(); r[k] = num(e.target.value); if (r[k]) { const o = k === 'dr' ? 'cr' : 'dr'; r[o] = 0; $('[name=' + o + ']', n).value = ''; } tot(); });
      $('.btn', n).onclick = () => { touch(); f.rows.splice(f.rows.indexOf(r), 1); while (f.rows.length < 2) f.rows.push({}); draw(); };
      return n;
    };
    const sum = k => r2(f.rows.reduce((a, r) => a + num(r[k]), 0)), diff = () => r2(sum('dr') - sum('cr'));
    const tot = () => { const d = diff(); set($('.jt', sh), html`Debit <b>${inr(sum('dr'))}</b> Credit <b>${inr(sum('cr'))}</b>${d ? html` <i class="red">Difference ${inr(Math.abs(d))}</i>` : ''}`); set($('.ab-total', bar), html`<b>₹${inr(sum('dr'))}</b>`); };
    const draw = () => { jb.innerHTML = ''; f.rows.forEach(r => jb.appendChild(rowOf(r))); tot(); };
    $('[data-add]', sh).onclick = () => { const r = {}; f.rows.push(r); const n = rowOf(r); jb.appendChild(n); $('input', n).focus(); };
    top.addEventListener('input', e => { touch(); f[e.target.name] = e.target.value; if (e.target.name === 'no') noByHand = true; if (e.target.name === 'date' && f.date && !noByHand) { f.no = PE.nextNo('journal', f.date); $('[name=no]', top).value = f.no; } });
    async function save(then) {
      bar.fail(''); const rows = f.rows.filter(r => r.l && (num(r.dr) || num(r.cr)));
      if (f.rows.some(r => !r.l && (num(r.dr) || num(r.cr)))) return bar.fail('One line has an amount but no head.');
      if (rows.length < 2) return bar.fail('A journal needs at least one debit and one credit.');
      if (diff()) return bar.fail('Debit and credit differ by ₹' + inr(Math.abs(diff())) + '. They must be equal.');
      const bad = datesOk(f.date); if (bad) return bar.fail(bad);
      if (!f.no || PE.noTaken('journal', f.no, id)) return bar.fail('Number ' + f.no + ' is already used. The next free one is ' + PE.nextNo('journal', f.date) + '.');
      const d = Object.assign({}, f, { _: 'voucher', id: id || PE.uid('journal'), type: 'journal', rows: rows.map(r => ({ l: r.l, dr: r2(num(r.dr)), cr: r2(num(r.cr)) })), at: old ? old.at : Date.now() });
      await PE.DB.save(d); dirty = false; PE.App.guard = null; PE.App.day = f.date; toast('Saved journal ' + d.no);
      then === 'again' ? PE.App.render() : PE.App.go('v/journal');
    }
    draw();
  }

  /* ================= staff advance ================= */
  function advanceForm(root, id, preset) {
    const old = id ? PE.get('voucher', id) : null; if (id && !old) return PE.App.missing(root);
    const f = old ? clone(old) : Object.assign({ date: PE.App.day || D.today(), emp: '', back: false, amount: '', acct: lastAcct(), note: '' }, preset || {}); if (!old) f.no = PE.nextNo('advance', f.date);
    const box = frame(root, 'advance', id); let dirty = false; const touch = () => { dirty = true; }; PE.App.guard = () => dirty;
    const sh = el(html`<section class="sheet pad grid4"><div class="f w2"><span>Employee<i>*</i></span></div><div class="f w2"><span>Entry is for</span>${seg('back', [['0', 'Advance given'], ['1', 'Advance returned in cash']], f.back ? '1' : '0')}</div>${field('Amount', numIn('amount', f.amount), { req: 1, cls: 'big' })}${field('Cash or bank', html`<select name="acct">${options(acctOpts(), f.acct)}</select>`)}${field('Date', html`<input type="date" name="date" value="${f.date}">`, { req: 1 })}${field('Entry number', html`<input name="no" value="${f.no}" maxlength="24">`, { req: 1 })}${field('Note', html`<input name="note" value="${f.note || ''}">`, { cls: 'w2' })}</section>`); box.appendChild(sh);
    const hint = el(html`<small class="hint"></small>`), paint = () => { hint.textContent = f.emp ? 'Advance still to recover: ₹' + inr(PE.advanceBalance(f.emp, null, id)) : ''; };
    const cb = combo({ label: 'Employee', placeholder: 'Type a name', value: f.emp, required: true, items: () => PE.list('emp').filter(e => !e.left || e.id === f.emp).sort(PE.byName).map(e => ({ id: e.id, label: e.name, sub: e.post || e.code })), create: { text: 'Create employee', run: t => PE.Masters.form('emps', null, { name: t }) }, onpick: v => { touch(); f.emp = v; paint(); } });
    $('.f', sh).append(cb, hint); paint();
    const bar = actions(box, { again: !id, save }), tot = () => set($('.ab-total', bar), html`<b>₹${inr(f.amount || 0)}</b>`); tot();
    sh.addEventListener('input', e => { const k = e.target.name; if (!k) return; touch(); f[k] = k === 'back' ? e.target.value === '1' : k === 'amount' ? num(e.target.value) : e.target.value; tot(); });
    async function save(then) {
      bar.fail(''); if (!f.emp) { cb.input.focus(); return bar.fail('Choose the employee.'); }
      if (num(f.amount) <= 0) return bar.fail('Fill in the amount.');
      const bad = datesOk(f.date); if (bad) return bar.fail(bad);
      if (!f.no || PE.noTaken('advance', f.no, id)) return bar.fail('Number ' + f.no + ' is already used. The next free one is ' + PE.nextNo('advance', f.date) + '.');
      const d = Object.assign({}, f, { _: 'voucher', id: id || PE.uid('advance'), type: 'advance', amount: r2(f.amount), at: old ? old.at : Date.now() });
      await PE.DB.save(d); keepAcct(f.acct); dirty = false; PE.App.guard = null; PE.App.day = f.date; toast('Saved advance ' + d.no);
      then === 'again' ? PE.App.render() : PE.App.go('v/advance');
    }
  }

  /* ================= books (lists of entries) ================= */
  const newWord = t => ({ ch: 'Create challan', po: 'New purchase order', so: 'New sales order', advance: 'New advance' })[t] || 'New ' + info(t).name.toLowerCase();
  function book(root, type) {
    const order = isOrder(type), n = info(type);
    PE.App.head(root, n.book, '', type === 'wages' ? '' : html`<button class="btn primary" data-new>${icon('plus')}${newWord(type)}</button>`);
    const nb = $('[data-new]', root); if (nb) nb.onclick = () => PE.App.go((order ? 'o/' : 'v/') + type + '/new');
    if (type === 'ch') challanBand(root);
    let mode = 'all'; const out = el(html`<div class="sheet"></div>`);
    const tools = el(html`<div class="tools"><label class="find">${icon('search')}<input type="search" placeholder="Find by name or number" aria-label="Find"></label>${order ? seg('st', [['open', type === 'ch' ? 'To bill' : 'Pending'], ['all', 'All']], 'open') : ''}</div>`);
    if (order) mode = 'open';
    const per = PE.App.period(() => draw()); tools.appendChild(per); root.append(tools, out);
    const status = o => o.kind === 'ch' ? (PE.challanSale().has(o.id) ? 'Billed' : o.closed ? 'Closed' : 'Pending for billing') : PE.pending(o).status;
    const cols = order ? [{ h: 'Date', v: v => D.show(v.date), p: 'sub' }, { h: 'Number', v: v => v.no, p: 'sub2' }, { h: PE.Entry.outSide(type) ? 'Customer' : 'Supplier', v: v => PE.lname(v.party), p: 'main' }, { h: type === 'ch' ? 'Vehicle' : 'Needed by', v: v => type === 'ch' ? v.vehicle || '' : D.show(v.due) }, { h: 'Status', v: v => { const s = status(v); return chip(s, s === 'Billed' || s === 'Completed' ? 'ok' : s === 'Closed' ? '' : 'wait'); }, p: 'side' }, { h: 'Amount', n: 1, v: v => inr(v.t.total), p: 'amt' }]
      : [{ h: 'Date', v: v => D.show(v.date), p: 'sub' }, { h: 'Number', v: v => v.no, p: 'sub2' }, { h: type === 'contra' || type === 'journal' ? 'Entry' : 'Name', v: v => PE.vParty(v) + (type === 'advance' && v.back ? ' (returned)' : ''), p: 'main' }].concat(type === 'purchase' ? [{ h: 'Supplier bill', v: v => v.ref || '' }] : type === 'sale' ? [{ h: 'Payment', v: v => payState(v), p: 'side' }] : ['receipt', 'payment', 'advance'].indexOf(type) >= 0 ? [{ h: 'Cash or bank', v: v => PE.lname(v.acct), p: 'side' }] : type === 'journal' || type === 'contra' ? [{ h: 'Note', v: v => v.note || '' }] : [], [{ h: 'Amount', n: 1, v: v => inr(PE.vAmount(v)), p: 'amt' }]);
    function draw() {
      const q = $('input[type=search]', tools).value.trim().toLowerCase(), [a, b] = PE.App.range();
      per.hidden = order && mode === 'open';
      let rows = (order ? PE.list('order').filter(o => o.kind === type) : PE.list('voucher').filter(v => v.type === type));
      rows = order && mode === 'open' ? rows.filter(o => type === 'ch' ? status(o) === 'Pending for billing' : /Pending|Part/.test(status(o))) : rows.filter(v => v.date >= a && v.date <= b);
      rows = rows.filter(v => !q || [v.no, v.ref, v.note, order ? PE.lname(v.party) : PE.vParty(v)].join(' ').toLowerCase().indexOf(q) >= 0).sort((x, y) => x.date < y.date ? 1 : x.date > y.date ? -1 : (y.at || 0) - (x.at || 0));
      const sum = rows.reduce((s, v) => s + (order ? v.t.total : PE.vAmount(v)), 0), foot = cols.map(() => ''); foot[cols.findIndex(c => c.p === 'main')] = rows.length + (rows.length === 1 ? ' entry' : ' entries'); foot[cols.length - 1] = inr(sum);
      const shown = rows.slice(0, 400);
      set(out, html`${table(cols, shown, { link: v => type === 'wages' ? 'ot/' + v.month : (order ? 'o/' : 'v/') + type + '/' + v.id, foot, empty: order && mode === 'open' ? (type === 'ch' ? 'No challan is waiting for a bill.' : 'No order is pending.') : 'No ' + n.book.toLowerCase() + ' in this period.' })}${rows.length > 400 ? html`<p class="empty">Showing the newest 400. Choose a shorter period to see others.</p>` : ''}`);
    }
    $$('[name=st]', tools).forEach(r => { r.onchange = () => { mode = r.value; draw(); }; });
    $('input[type=search]', tools).oninput = draw; draw();
  }
  function payState(v) {
    if (v.cash) return chip('Cash', 'ok');
    const b = PE.bills(v.party).open.find(x => x.id === v.id); if (!b) return chip('Paid', 'ok');
    const late = D.diff(D.today(), v.due || v.date); return late > 0 ? chip(late + ' days late', 'bad') : chip(b.left < b.amt ? 'Part paid' : 'Due ' + D.show(v.due), 'wait');
  }
  /** Customers who have challans waiting, with one button to bill them all together. */
  function challanBand(root) {
    const by = {}; PE.challansToBill().forEach(c => { (by[c.party] = by[c.party] || []).push(c); }); const ks = Object.keys(by); if (!ks.length) return;
    const s = el(html`<section class="sheet band"><div class="sh-h"><h3>Pending for billing</h3><p>${PE.challansToBill().length} challans, ₹${inr(PE.challansToBill().reduce((a, c) => a + c.t.total, 0), 0)}</p></div>${ks.map(k => html`<div class="bandrow"><span><b>${PE.lname(k)}</b><small>${by[k].map(c => c.no).join(', ')}</small></span><span class="n">₹${inr(by[k].reduce((a, c) => a + c.t.total, 0), 0)}</span><button class="btn small" data-bill="${k}">Make bill</button></div>`)}</section>`);
    $$('[data-bill]', s).forEach(b => { b.onclick = () => PE.App.go('v/sale/new?party=' + b.dataset.bill + '&challans=' + by[b.dataset.bill].map(c => c.id).join(',')); });
    root.appendChild(s);
  }
  /** Extra buttons shown while looking at an order or challan. */
  function orderBar(root, o) {
    const p = PE.pending(o), billed = o.kind === 'ch' && PE.challanSale().get(o.id), done = o.kind !== 'ch' && !p.left.length;
    const b = el(html`<div class="orderbar">${chip(o.kind === 'ch' ? (billed ? 'Billed in ' + billed.no : o.closed ? 'Closed' : 'Pending for billing') : p.status, billed || done ? 'ok' : 'wait')}${!billed && !o.closed && !done ? (o.kind === 'po' ? html`<button class="btn small" data-n="v/purchase/new?party=${o.party}&order=${o.id}">Enter purchase</button>` : o.kind === 'so' ? html`<button class="btn small" data-n="o/ch/new?party=${o.party}&order=${o.id}">Make challan</button><button class="btn small" data-n="v/sale/new?party=${o.party}&order=${o.id}">Make bill</button>` : html`<button class="btn small" data-n="v/sale/new?party=${o.party}&challans=${o.id}">Make bill</button>`) : ''}${!billed && !done ? html`<button class="btn small" data-close>${o.closed ? 'Open again' : o.kind === 'ch' ? 'Close without billing' : 'Close order'}</button>` : ''}${billed ? html`<button class="btn small" data-n="v/sale/${billed.id}">Open bill</button>` : ''}</div>`);
    if (o.kind !== 'ch' && p.lines.some(l => l.done)) b.appendChild(el(html`<p class="hint">${p.lines.map(l => { const it = PE.get('item', l.item); return it.name + ': ' + PE.fmtQty(l.done, it) + ' of ' + PE.fmtQty(l.qty, it); }).join('. ')}</p>`));
    $$('[data-n]', b).forEach(x => { x.onclick = () => PE.App.go(x.dataset.n); });
    const c = $('[data-close]', b); if (c) c.onclick = async () => { if (!o.closed && !await ask('Close ' + o.no + '?', o.kind === 'ch' ? 'It leaves the pending list without a bill. The goods stay out of stock, so use this for samples or goods that will not be billed.' : 'What is still pending will be dropped.', 'Close it')) return; await PE.DB.save(Object.assign({}, o, { closed: !o.closed })); PE.App.guard = null; PE.App.render(); };
    return b;
  }

  function open(root, type, id, q) {
    const preset = {}; if (q) { if (q.party) preset.party = q.party; if (q.order) preset.order = q.order; if (q.challans) preset.challans = q.challans.split(','); if (q.amount) preset.amount = num(q.amount); if (q.emp) preset.emp = q.emp; if (q.bill) preset.alloc = { [q.bill]: num(q.amount) }; }
    if (type === 'receipt' || type === 'payment' || type === 'contra') return moneyForm(root, type, id, preset);
    if (type === 'journal') return journalForm(root, id);
    if (type === 'advance') return advanceForm(root, id, preset);
    docForm(root, type, id, preset);
    if (id && isOrder(type)) { const o = PE.get('order', id); if (o) $('.entry', root).before(orderBar(root, o)); }
  }
  PE.Entry = { open, book, outSide, accounts, taxOpts, newWord, info, isOrder };
})();
