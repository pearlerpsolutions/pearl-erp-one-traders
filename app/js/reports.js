/* reports.js: books and statements, plus the printed bill.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
(function () {
  'use strict';
  const PE = window.PE, U = PE.UI, { html, raw, el, set, $, $$, icon, toast, table, drcr, chip, seg } = U;
  const { num, r2, inr, D, L } = PE;

  const LIST = [
    ['daybook', 'Day book', 'Every entry, day by day'], ['collect', 'Bills receivable', 'What customers owe, bill by bill'], ['pay', 'Bills payable', 'What you owe suppliers, with due dates'],
    ['stock', 'Stock statement', 'Opening, in, out, balance and value'], ['gst', 'GST summary', 'Output and input tax by rate'], ['pl', 'Profit and loss', 'Sales, cost of goods and expenses'],
    ['trial', 'Trial balance', 'Closing balance of every head'], ['bs', 'Balance sheet', 'What the business owns and owes']
  ];
  const vlink = v => v.type === 'wages' ? 'ot/' + v.month : 'v/' + v.type + '/' + v.id;
  const btns = html`<button class="btn" data-csv>${icon('save')}Excel (CSV)</button><button class="btn" data-pr>${icon('print')}Print</button>`;
  function wire(root, title, csv) { $('[data-pr]', root).onclick = () => PE.PF.print(title); $('[data-csv]', root).onclick = () => { const c = csv(); U.saveCsv(title, c[0], c[1]); }; }
  const printHead = (t, sub) => html`<div class="print-only ph-head"><b>${PE.company().name}</b><span>${t}</span><small>${sub || ''}</small></div>`;
  const rangeText = () => { const r = PE.App.range(); return D.show(r[0]) + ' to ' + D.show(r[1]); };

  function index(root) {
    PE.App.head(root, 'Reports', '');
    root.append(el(html`<div class="menu">${LIST.map(r => html`<a href="#r/${r[0]}"><b>${r[1]}</b><small>${r[2]}</small></a>`)}</div>`));
  }

  const R = {
    daybook(root) {
      PE.App.head(root, 'Day book', '', btns, 'reports'); const t = el(html`<div class="tools"></div>`), out = el(html`<div class="sheet"></div>`); t.append(PE.App.period(() => draw())); root.append(t, out); let rows = [];
      const draw = () => { const [a, b] = PE.App.range(); rows = PE.sorted().filter(v => v.date >= a && v.date <= b).reverse(); set(out, html`${printHead('Day book', rangeText())}${table([{ h: 'Date', p: 'sub', v: v => D.show(v.date) }, { h: 'Entry', p: 'side', v: v => PE.VT[v.type].name }, { h: 'Number', p: 'sub2', v: v => v.no }, { h: 'Name', p: 'main', v: v => PE.vParty(v) }, { h: 'Amount', n: 1, p: 'amt', v: v => inr(PE.vAmount(v)) }], rows.slice(0, 1000), { link: vlink, empty: 'No entries in this period.' })}`); };
      draw(); wire(root, 'Day book', () => [['Date', 'Entry', 'Number', 'Name', 'Amount', 'Note'], rows.map(v => [D.show(v.date), PE.VT[v.type].name, v.no, PE.vParty(v), PE.vAmount(v), v.note || ''])]);
    },
    collect(root) { dues(root, 'debtors'); }, pay(root) { dues(root, 'creditors'); },
    stock(root) {
      PE.App.head(root, 'Stock statement', '', btns, 'reports'); const t = el(html`<div class="tools"><label class="f inline"><span>As on</span><input type="date" value="${D.today()}"></label><label class="find">${icon('search')}<input type="search" placeholder="Find an item" aria-label="Find"></label>${seg('low', [['all', 'All'], ['low', 'Running low']], 'all')}</div>`), out = el(html`<div class="sheet"></div>`); root.append(t, out); let rows = [];
      const draw = () => {
        const on = $('input[type=date]', t).value || D.today(), q = $('input[type=search]', t).value.trim().toLowerCase(), low = $('[name=low]:checked', t).value === 'low';
        rows = Array.from(PE.stock(on >= D.today() ? '' : on).values()).filter(s => (!q || (s.item.name + ' ' + (s.item.sku || '')).toLowerCase().indexOf(q) >= 0) && (!low || isLow(s))).sort((a, b) => PE.byName(a.item, b.item)); const f = (x, s) => PE.fmtQty(x, s.item);
        set(out, html`${printHead('Stock statement', 'As on ' + D.show(on))}${table([{ h: 'Item', p: 'main', v: s => s.item.name }, { h: 'Head', p: 'sub', v: s => (PE.get('head', s.item.head) || {}).name || '' }, { h: 'Opening', n: 1, v: s => f(s.open, s) }, { h: 'In', n: 1, v: s => f(s.inq, s) }, { h: 'Out', n: 1, v: s => f(s.outq, s) }, { h: 'In stock', n: 1, p: 'amt', v: s => html`${f(s.qty, s)}${isLow(s) ? html` ${chip(s.qty <= 0 ? 'Out' : 'Low', 'bad')}` : ''}` }, { h: 'Average cost', n: 1, v: s => inr(s.avg) }, { h: 'Value', n: 1, p: 'side', v: s => inr(s.value) }], rows, { link: s => 'item/' + s.item.id, foot: ['Total', '', '', '', '', '', '', inr(rows.reduce((a, s) => a + s.value, 0))], empty: low ? 'Nothing is running low.' : 'No items found.' })}`);
      };
      t.addEventListener('input', draw); draw(); root.append(el(html`<p class="foot-note">Value is quantity at average buying cost before GST. Goods on a challan are already out of stock.</p>`));
      wire(root, 'Stock statement', () => [['Item', 'SKU code', 'Head', 'Opening', 'In', 'Out', 'In stock', 'Unit', 'Average cost', 'Value'], rows.map(s => [s.item.name, s.item.sku, (PE.get('head', s.item.head) || {}).name, s.open, s.inq, s.outq, s.qty, (PE.get('unit', s.item.unit) || {}).symbol, r2(s.avg), s.value])]);
    },
    gst(root) {
      PE.App.head(root, 'GST summary', '', btns, 'reports'); const t = el(html`<div class="tools"></div>`), out = el(html`<div></div>`); t.append(PE.App.period(() => draw())); root.append(t, out); let g;
      const part = (title, sub, rows, tot) => html`<section class="sheet scroll"><div class="sh-h"><h3>${title}</h3><p>${sub}</p></div>${rows.length ? html`<table class="tb wide"><thead><tr><th>GST rate</th><th class="n">Taxable</th><th class="n">CGST</th><th class="n">SGST</th><th class="n">IGST</th></tr></thead><tbody>${rows.map(r => html`<tr><td>${r.gst}%</td><td class="n">${inr(r.taxable)}</td><td class="n">${inr(r.c)}</td><td class="n">${inr(r.s)}</td><td class="n">${inr(r.i)}</td></tr>`)}</tbody><tfoot><tr><td>Total</td><td class="n">${inr(tot.taxable)}</td><td class="n">${inr(tot.c)}</td><td class="n">${inr(tot.s)}</td><td class="n">${inr(tot.i)}</td></tr></tfoot></table>` : html`<div class="empty">Nothing in this period.</div>`}</section>`;
      const draw = () => { const [a, b] = PE.App.range(); g = PE.gstSummary(a, b); const net = r2(g.outT.c + g.outT.s + g.outT.i - g.innT.c - g.innT.s - g.innT.i); set(out, html`${printHead('GST summary', rangeText())}<section class="sheet pad figs"><div><span>Tax on sales</span><b>₹${inr(g.outT.c + g.outT.s + g.outT.i)}</b></div><div><span>Tax on purchases</span><b>₹${inr(g.innT.c + g.innT.s + g.innT.i)}</b></div><div><span>${net >= 0 ? 'Difference to pay' : 'Credit left over'}</span><b>₹${inr(Math.abs(net))}</b></div></section>${part('On sales', 'After credit notes', g.out, g.outT)}${part('On purchases', 'After debit notes', g.inn, g.innT)}<p class="foot-note">For your own check. The rules for setting CGST, SGST and IGST credit against each other apply when you file, so show this to your accountant.</p>`); };
      draw(); wire(root, 'GST summary', () => [['Side', 'GST rate', 'Taxable', 'CGST', 'SGST', 'IGST'], g.out.map(r => ['Sales', r.gst, r.taxable, r.c, r.s, r.i]).concat(g.inn.map(r => ['Purchases', r.gst, r.taxable, r.c, r.s, r.i]))]);
    },
    pl(root) {
      PE.App.head(root, 'Profit and loss', '', btns, 'reports'); const t = el(html`<div class="tools"></div>`), out = el(html`<div class="sheet stmt"></div>`); t.append(PE.App.period(() => draw())); root.append(t, out); let lines = [];
      const draw = () => {
        const [a, b] = PE.App.range(), p = PE.profit(a, b), add = (n, x, c, id) => lines.push([n, x, c || '', id]); lines = [];
        add('Sales after returns', p.salesT, 'h'); add('Opening stock', -p.openStock); add('Purchases after returns', -p.purchaseT); p.direct.forEach(r => add(r.l.name, -r.a, '', r.l.id)); add('Closing stock', p.closeStock); add(p.gross >= 0 ? 'Gross profit' : 'Gross loss', p.gross, 't');
        p.income.forEach(r => add(r.l.name, -r.a, '', r.l.id)); p.indirect.forEach(r => add(r.l.name, -r.a, '', r.l.id)); add(p.net >= 0 ? 'Net profit' : 'Net loss', p.net, 't');
        set(out, html`${printHead('Profit and loss', rangeText())}<dl>${lines.map(l => html`<div class="${l[2]}"><dt>${l[3] ? html`<a href="#ledger/${l[3]}">${l[0]}</a>` : l[0]}</dt><dd>${inr(l[1])}</dd></div>`)}</dl>`);
      };
      draw(); wire(root, 'Profit and loss', () => [['Head', 'Amount'], lines.map(l => [l[0], l[1]])]);
    },
    trial(root) {
      PE.App.head(root, 'Trial balance', '', btns, 'reports'); const t = el(html`<div class="tools"><label class="f inline"><span>As on</span><input type="date" value="${D.today()}"></label></div>`), out = el(html`<div class="sheet"></div>`); root.append(t, out); let rows = [];
      const draw = () => { const on = $('input', t).value || D.today(); rows = PE.trial(on); const dr = rows.reduce((s, r) => s + Math.max(0, r.a), 0), cr = rows.reduce((s, r) => s + Math.max(0, -r.a), 0); set(out, html`${printHead('Trial balance', 'As on ' + D.show(on))}<div class="scroll"><table class="tb wide"><thead><tr><th>Head</th><th class="n">Debit</th><th class="n">Credit</th></tr></thead><tbody>${rows.map(r => html`<tr ${r.l.id ? raw('data-go="ledger/' + U.esc(r.l.id) + '" tabindex="0"') : ''}><td>${r.l.name}</td><td class="n">${r.a > 0 ? inr(r.a) : ''}</td><td class="n">${r.a < 0 ? inr(-r.a) : ''}</td></tr>`)}</tbody><tfoot><tr><td>Total</td><td class="n">${inr(dr)}</td><td class="n">${inr(cr)}</td></tr></tfoot></table></div>`); };
      $('input', t).onchange = draw; draw(); wire(root, 'Trial balance', () => [['Head', 'Debit', 'Credit'], rows.map(r => [r.l.name, r.a > 0 ? r.a : '', r.a < 0 ? -r.a : ''])]);
    },
    bs(root) {
      PE.App.head(root, 'Balance sheet', '', btns, 'reports'); const t = el(html`<div class="tools"><label class="f inline"><span>As on</span><input type="date" value="${D.today()}"></label></div>`), out = el(html`<div class="two"></div>`); root.append(t, out); let b;
      const side = (h, rows, tot) => html`<section class="sheet stmt"><div class="sh-h"><h3>${h}</h3></div><dl>${rows.filter(r => r.a).map(r => html`<div><dt>${r.name}</dt><dd>${inr(r.a)}</dd></div>`)}<div class="t"><dt>Total</dt><dd>${inr(tot)}</dd></div></dl></section>`;
      const draw = () => { const on = $('input', t).value || D.today(); b = PE.balanceSheet(on); set(out, html`${printHead('Balance sheet', 'As on ' + D.show(on))}${side('Liabilities', b.liab, b.lt)}${side('Assets', b.assets, b.at)}`); };
      $('input', t).onchange = draw; draw(); wire(root, 'Balance sheet', () => [['Side', 'Head', 'Amount'], b.liab.map(r => ['Liabilities', r.name, r.a]).concat(b.assets.map(r => ['Assets', r.name, r.a]))]);
    }
  };
  const isLow = s => s.qty <= 0 ? num(s.item.low) > 0 || s.outq > 0 : num(s.item.low) > 0 && s.qty <= num(s.item.low);

  function dues(root, group) {
    const coll = group === 'debtors', title = coll ? 'Bills receivable' : 'Bills payable';
    PE.App.head(root, title, '', btns, 'reports'); const d = PE.dues(group), today = D.today();
    const t = el(html`<div class="tools"><label class="find">${icon('search')}<input type="search" placeholder="Find a ${coll ? 'customer' : 'supplier'}" aria-label="Find"></label>${seg('w', [['all', 'All'], ['late', 'Overdue'], ['soon', 'Due in 7 days']], 'all')}</div>`), out = el(html`<div></div>`); root.append(t, out); let rows = [];
    const age = b => b.late <= 0 ? 0 : b.late <= 30 ? 1 : b.late <= 60 ? 2 : 3;
    const draw = () => {
      const q = $('input[type=search]', t).value.trim().toLowerCase(), w = $('[name=w]:checked', t).value;
      rows = d.bills.filter(b => (!q || b.name.toLowerCase().indexOf(q) >= 0) && (w === 'all' || (w === 'late' ? b.late > 0 : b.late <= 0 && b.late > -8)));
      const a = [0, 0, 0, 0]; rows.forEach(b => { a[age(b)] += b.left; });
      set(out, html`${printHead(title, 'As on ' + D.show(today))}<section class="sheet pad figs">${['Not yet due', '1 to 30 days late', '31 to 60 days late', 'Over 60 days late'].map((n, i) => html`<div><span>${n}</span><b>₹${inr(a[i], 0)}</b></div>`)}</section><div class="sheet">${table([{ h: coll ? 'Customer' : 'Supplier', p: 'main', v: b => b.name }, { h: 'Bill', p: 'sub2', v: b => b.no }, { h: 'Bill date', v: b => D.show(b.date) }, { h: 'Due on', p: 'sub', v: b => html`<span class="phone">Due </span>${D.show(b.due)}` }, { h: 'Status', p: 'side', v: b => b.late > 0 ? chip(b.late + ' days late', 'bad') : b.late === 0 ? chip('Due today', 'wait') : chip('In ' + -b.late + ' days') }, { h: 'Bill amount', n: 1, v: b => inr(b.amt) }, { h: 'Pending', n: 1, p: 'amt', v: b => inr(b.left) }], rows, { link: b => 'ledger/' + b.party, foot: [rows.length + ' bills', '', '', '', '', '', inr(rows.reduce((s, b) => s + b.left, 0))], empty: 'No bills are pending here.' })}</div>${d.advances.length ? html`<section class="sheet pad"><h3>${coll ? 'Advances from customers' : 'Advances to suppliers'}</h3><dl class="sum">${d.advances.map(x => html`<div><dt><a href="#ledger/${x.party}">${x.name}</a></dt><dd>${inr(x.amt)}</dd></div>`)}</dl></section>` : ''}`);
    };
    t.addEventListener('input', draw); draw(); wire(root, title, () => [[coll ? 'Customer' : 'Supplier', 'Bill', 'Bill date', 'Due on', 'Days late', 'Bill amount', 'Pending'], rows.map(b => [b.name, b.no, D.show(b.date), D.show(b.due), Math.max(0, b.late), b.amt, b.left])]);
  }

  /* ---------- one ledger ---------- */
  function ledger(root, id) {
    const l = PE.get('ledger', id); if (!l) return PE.App.missing(root); const key = PE.Masters.keyOf(l), party = l.group === 'debtors' || l.group === 'creditors', coll = l.group === 'debtors';
    PE.App.head(root, l.name, [PE.GROUPS[l.group].name.replace(/s$/, ''), l.phone, l.gstin && 'GSTIN ' + l.gstin, l.acno && 'A/c ' + l.acno].filter(Boolean).join(', '), html`<button class="btn" data-alter>Alter</button>${party ? html`<button class="btn primary" data-money>${coll ? 'Receive money' : 'Pay money'}</button>` : ''}`, 'm/' + key);
    $('[data-alter]', root).onclick = () => PE.Masters.form(key, id).then(x => { if (x && x.gone) return PE.App.go('m/' + key, true); if (x) PE.App.render(); });
    const mo = $('[data-money]', root); if (mo) mo.onclick = () => PE.App.go('v/' + (coll ? 'receipt' : 'payment') + '/new?party=' + id);
    if (party) { const b = PE.bills(id); const late = b.open.filter(x => x.due < D.today()).reduce((a, x) => a + x.left, 0); root.append(el(html`<section class="sheet pad figs"><div><span>${coll ? (b.total >= 0 ? 'They owe us' : 'Advance with us') : b.total >= 0 ? 'We owe them' : 'Advance with them'}</span><b>₹${inr(Math.abs(b.total))}</b></div><div><span>Overdue</span><b>₹${inr(late)}</b></div><div><span>Open bills</span><b>${b.open.length}</b></div></section>`)); }
    const t = el(html`<div class="tools"></div>`), out = el(html`<div class="sheet"></div>`); t.append(PE.App.period(() => draw())); t.append(el(html`<span class="grow"></span>`), el(html`<button class="btn" data-csv>${icon('save')}Excel (CSV)</button>`), el(html`<button class="btn" data-pr>${icon('print')}Print</button>`)); root.append(t, out); let s;
    const draw = () => { const [a, b] = PE.App.range(); s = PE.statement(id, a, b); const rows = [{ o: 1, run: s.open }].concat(s.rows); set(out, html`${printHead('Statement of ' + l.name, rangeText())}${table([{ h: 'Date', p: 'sub', v: r => r.o ? '' : D.show(r.v.date) }, { h: 'Entry', p: 'main', v: r => r.o ? 'Opening balance' : html`${PE.VT[r.v.type].name}${party ? '' : html` <small>${r.v.type === 'journal' || r.v.type === 'contra' ? r.other : PE.vParty(r.v)}</small>`}` }, { h: 'Number', p: 'sub2', v: r => r.o ? '' : r.v.no }, { h: 'Debit', n: 1, v: r => r.a > 0 ? inr(r.a) : '' }, { h: 'Credit', n: 1, v: r => r.a < 0 ? inr(-r.a) : '' }, { h: '', n: 1, p: 'amt', v: r => r.o ? '' : html`<span class="phone">${drcr(r.a)}</span>` }, { h: 'Balance', n: 1, p: 'side', v: r => drcr(r.run) }], rows, { link: r => r.o ? '' : vlink(r.v), foot: ['', 'Closing balance', '', inr(s.rows.reduce((x, r) => x + Math.max(0, r.a), 0)), inr(s.rows.reduce((x, r) => x + Math.max(0, -r.a), 0)), '', drcr(s.close)] })}`); };
    draw(); wire(root, 'Statement ' + l.name, () => [['Date', 'Entry', 'Number', 'Debit', 'Credit', 'Balance'], [['', 'Opening balance', '', '', '', drcr(s.open)]].concat(s.rows.map(r => [D.show(r.v.date), PE.VT[r.v.type].name, r.v.no, r.a > 0 ? r.a : '', r.a < 0 ? -r.a : '', drcr(r.run)]))]);
  }
  /* ---------- one item ---------- */
  function item(root, id) {
    const i = PE.get('item', id); if (!i) return PE.App.missing(root); const s = PE.stock().get(id);
    PE.App.head(root, i.name, [i.sku && 'SKU ' + i.sku, (PE.get('head', i.head) || {}).name, i.hsn && 'HSN ' + i.hsn, 'GST ' + num(i.gst) + '%'].filter(Boolean).join(', '), html`<button class="btn" data-alter>Alter</button>`, 'm/items');
    $('[data-alter]', root).onclick = () => PE.Masters.form('items', id).then(x => { if (x && x.gone) return PE.App.go('m/items', true); if (x) PE.App.render(); });
    root.append(el(html`<section class="sheet pad figs">${s ? html`<div><span>In stock</span><b>${PE.fmtQty(s.qty, i)}</b></div><div><span>Average cost</span><b>₹${inr(s.avg)}</b></div><div><span>Value</span><b>₹${inr(s.value)}</b></div>` : html`<div><span>Service</span><b>No stock kept</b></div>`}<div><span>Selling rate</span><b>₹${inr(i.rate)}</b></div></section>`));
    const rows = PE.itemRegister(id).reverse();
    root.append(el(html`<div class="sheet">${table([{ h: 'Date', p: 'sub', v: r => D.show(r.date) }, { h: 'Entry', p: 'main', v: r => html`${r.what}${r.who ? html` <small>${r.who}</small>` : ''}` }, { h: 'Number', p: 'sub2', v: r => r.no }, { h: 'In', n: 1, v: r => r.qty > 0 ? PE.fmtQty(r.qty, i) : '' }, { h: 'Out', n: 1, v: r => r.qty < 0 ? PE.fmtQty(-r.qty, i) : '' }, { h: '', n: 1, p: 'amt', v: r => html`<span class="phone">${(r.qty > 0 ? '+' : '') + PE.fmtQty(r.qty, i)}</span>` }, { h: 'Balance', n: 1, p: 'side', v: r => PE.fmtQty(r.run, i) }], rows, { link: r => r.ref ? (r.ref._ === 'order' ? 'o/ch/' : 'v/' + r.ref.type + '/') + r.ref.id : '', empty: 'No movement yet.' })}</div>`));
  }

  /* ================= printed bill ================= */
  const TITLE = { purchase: 'Purchase Voucher', cn: 'Credit Note', dn: 'Debit Note', ch: 'Delivery Challan', po: 'Purchase Order', so: 'Sales Order', receipt: 'Receipt Voucher', payment: 'Payment Voucher' };
  function titleOf(v) {
    const g = PE.company().gst, t = v.type || v.kind; if (t !== 'sale') return TITLE[t];
    return g === 'regular' ? (v.t.tax ? 'Tax Invoice' : 'Bill of Supply') : g === 'composition' ? 'Bill of Supply' : 'Invoice';
  }
  function paper(v, copy) {
    const co = PE.company(), type = v.type || v.kind, out = PE.Entry.outSide(type), p = v.cash ? { name: v.partyName || 'Cash' } : PE.get('ledger', v.party) || { name: 'Deleted' };
    const logo = (PE.get('meta', 'logo') || {}).data, bank = PE.list('ledger').find(l => l.onBill);
    const seller = html`<div class="ps">${logo ? raw('<img src="' + U.esc(logo) + '" alt="">') : ''}<div><b class="big">${co.name}</b><p>${co.address}</p><p>${co.gstin ? 'GSTIN ' + co.gstin + '. ' : ''}${co.state ? 'State: ' + PE.stateName(co.state) + ', code ' + co.state : ''}</p><p>${[co.phone && 'Phone ' + co.phone, co.email].filter(Boolean).join(', ')}</p></div></div>`;
    if (type === 'receipt' || type === 'payment') {
      const al = Object.keys(v.alloc || {}).map(k => k === 'open' ? 'opening balance' : (x => x ? (type === 'payment' && x.ref) || x.no : '')(PE.get('voucher', k))).filter(Boolean);
      return html`<article class="paper half"><div class="pt"><b>${TITLE[type]}</b><span>${copy || ''}</span></div>${seller}<table class="pg"><tr><td>Number<b>${v.no}</b></td><td>Date<b>${D.show(v.date)}</b></td></tr></table><p class="rv">${type === 'receipt' ? 'Received with thanks from' : 'Paid to'} <b>${p.name}</b> the sum of <b>${PE.words(v.amount)}</b> by ${v.mode || 'Cash'}${v.ref ? ', reference ' + v.ref : ''}${al.length ? ', against ' + al.join(', ') : ''}.${v.note ? ' ' + v.note : ''}</p><div class="rvf"><b class="big">₹${inr(v.amount)}</b><div class="sign">for ${co.name}<i></i>Authorised signatory</div></div></article>`;
    }
    const t = v.t, tax = t.tax > 0 || (co.gst === 'regular' && type !== 'po'), it = l => PE.get('item', l.item) || { name: 'Deleted item' }, un = l => (PE.get('unit', it(l).unit) || { symbol: '' });
    const anyDisc = v.lines.some(l => l.disc);
    const against = v.against && PE.get('voucher', v.against), ords = v.order && PE.get('order', v.order), chs = (v.challans || []).map(c => PE.get('order', c)).filter(Boolean);
    const pos = v.pos || (out ? co.state : '');
    const cell = (h, x) => x ? html`<div><span>${h}</span><b>${x}</b></div>` : '';
    return html`<article class="paper"><div class="pt"><b>${titleOf(v)}</b><span>${copy || ''}</span></div>
      <div class="phd"><div class="pl">${seller}<div class="pb"><span>${out ? (type === 'ch' ? 'Consignee (ship to)' : 'Buyer (bill to)') : 'Supplier'}</span><b>${p.name}</b><p>${p.address || ''}</p><p>${p.gstin ? 'GSTIN ' + p.gstin + '. ' : ''}${p.state ? 'State: ' + PE.stateName(p.state) + ', code ' + p.state : ''}</p>${p.phone ? html`<p>Phone ${p.phone}</p>` : ''}</div></div>
      <div class="pr">${cell(type === 'sale' ? 'Invoice number' : 'Number', v.no)}${cell('Dated', D.show(v.date))}${cell(type === 'purchase' ? 'Supplier bill' : 'Supplier note', v.ref && v.ref + (v.refDate ? ' dated ' + D.show(v.refDate) : ''))}${cell('Against bill', against && (against.ref || against.no) + ' dated ' + D.show(against.refDate || against.date))}${cell(v.type ? 'Payment due' : 'Needed by', v.cash ? '' : D.show(v.due))}${cell('Payment', v.cash ? 'Cash' : '')}${cell('Challan', chs.map(c => c.no + ' dt. ' + D.show(c.date)).join(', '))}${cell(out ? 'Sales order' : 'Purchase order', ords && ords.no)}${cell(out ? 'Buyer’s order' : 'Our reference', v.buyerRef)}${cell('Transporter', v.transport)}${cell('Vehicle number', v.vehicle)}${cell('E-way bill or LR', v.eway)}${cell('Place of supply', out && co.gst === 'regular' && pos && PE.stateName(pos) + ' (' + pos + ')')}${cell('Reason', (type === 'cn' || type === 'dn') && (v.reason || 'Goods returned'))}</div></div>
      <table class="pi"><thead><tr><th>Sl</th><th class="d">Description of goods</th><th>HSN/SAC</th>${tax ? html`<th class="n">GST</th>` : ''}<th class="n">Quantity</th><th class="n">Rate</th><th>per</th>${anyDisc ? html`<th class="n">Disc</th>` : ''}<th class="n">Amount</th></tr></thead>
      <tbody>${v.lines.map((l, i) => html`<tr><td>${i + 1}</td><td class="d"><b>${it(l).name}</b></td><td>${l.hsn || it(l).hsn || ''}</td>${tax ? html`<td class="n">${l.gst}%</td>` : ''}<td class="n">${inr(l.qty, num(un(l).dec))}</td><td class="n">${inr(l.rate)}</td><td>${un(l).symbol}</td>${anyDisc ? html`<td class="n">${l.disc ? l.disc + '%' : ''}</td>` : ''}<td class="n">${inr(l.amt)}</td></tr>`)}<tr class="gap"><td></td><td class="d"></td><td></td>${tax ? html`<td></td>` : ''}<td></td><td></td><td></td>${anyDisc ? html`<td></td>` : ''}<td></td></tr>
      ${[['Freight and charges', t.freight], ['CGST', t.c], ['SGST', t.s], ['IGST', t.i], ['Round off', t.round]].filter(x => x[1]).map(x => html`<tr class="add"><td></td><td class="d">${x[0]}</td><td></td>${tax ? html`<td></td>` : ''}<td></td><td></td><td></td>${anyDisc ? html`<td></td>` : ''}<td class="n">${inr(x[1])}</td></tr>`)}</tbody>
      <tfoot><tr><td></td><td class="d">Total</td><td></td>${tax ? html`<td></td>` : ''}<td class="n">${new Set(v.lines.map(l => it(l).unit)).size === 1 ? inr(t.qty, num(un(v.lines[0]).dec)) + ' ' + un(v.lines[0]).symbol : ''}</td><td></td><td></td>${anyDisc ? html`<td></td>` : ''}<td class="n">₹${inr(t.total)}</td></tr></tfoot></table>
      <div class="pw"><span>Amount in words</span><b>${PE.words(t.total)}</b><i>E. &amp; O.E.</i></div>
      ${t.tax ? html`<table class="pi px"><thead><tr><th>HSN/SAC</th><th class="n">Taxable value</th>${v.inter ? html`<th class="n">IGST rate</th><th class="n">IGST</th>` : html`<th class="n">CGST rate</th><th class="n">CGST</th><th class="n">SGST rate</th><th class="n">SGST</th>`}<th class="n">Total tax</th></tr></thead><tbody>${t.groups.map(g => html`<tr><td>${g.hsn || (t.freight ? 'Freight' : '')}</td><td class="n">${inr(g.taxable)}</td>${v.inter ? html`<td class="n">${g.gst}%</td><td class="n">${inr(g.i)}</td>` : html`<td class="n">${g.gst / 2}%</td><td class="n">${inr(g.c)}</td><td class="n">${g.gst / 2}%</td><td class="n">${inr(g.s)}</td>`}<td class="n">${inr(g.c + g.s + g.i)}</td></tr>`)}</tbody><tfoot><tr><td>Total</td><td class="n">${inr(t.taxable)}</td>${v.inter ? html`<td></td><td class="n">${inr(t.i)}</td>` : html`<td></td><td class="n">${inr(t.c)}</td><td></td><td class="n">${inr(t.s)}</td>`}<td class="n">${inr(t.tax)}</td></tr></tfoot></table><div class="pw"><span>Tax in words</span><b>${PE.words(t.tax)}</b></div>` : ''}
      <div class="pf"><div>${v.note ? html`<p><span>Note</span><br>${v.note}</p>` : ''}${type === 'sale' && co.gst === 'composition' ? html`<p>Composition taxable person, not eligible to collect tax on supplies.</p>` : ''}${type === 'sale' && bank ? html`<p><span>Bank details</span><br><b>${bank.name}</b><br>${[bank.acno && 'A/c ' + bank.acno, bank.ifsc && 'IFSC ' + bank.ifsc, bank.branch && 'Branch ' + bank.branch, bank.upi && 'UPI ' + bank.upi].filter(Boolean).join(', ')}</p>` : ''}${(type === 'sale' || type === 'ch' || type === 'so') && co.terms ? html`<p class="terms"><span>Terms</span><br>${co.terms}</p>` : ''}</div><div class="sign">for <b>${co.name}</b><i></i>Authorised signatory</div></div>
      <p class="pc">${co.juris ? 'Subject to ' + co.juris + ' jurisdiction. ' : ''}This is a computer generated ${titleOf(v).toLowerCase()}.</p></article>`;
  }
  const COPIES = { sale: ['Original for Recipient', 'Duplicate for Transporter', 'Triplicate for Supplier'], ch: ['Original for Consignee', 'Duplicate for Transporter', 'Triplicate for Consigner'] };
  function printPage(root, kind, id) {
    const v = PE.get(kind, id); if (!v || !(v.lines || v.type === 'receipt' || v.type === 'payment')) return PE.App.missing(root);
    const type = v.type || v.kind, cs = COPIES[type] || [], name = U.cleanName(titleOf(v) + ' ' + v.no.replace(/\//g, '-') + ' ' + (v.cash ? v.partyName || 'Cash' : PE.lname(v.party)));
    PE.App.head(root, titleOf(v) + ' ' + v.no, '', html`<button class="btn" data-alter>Alter</button>${PE.PF.canPdf ? html`<button class="btn" data-pdf>${icon('save')}Save PDF</button>` : ''}<button class="btn primary" data-pr>${icon('print')}${PE.PF.kind === 'android' ? 'Print or save PDF' : 'Print'}</button>`, (kind === 'order' ? 'o/' : 'v/') + type);
    const pick = el(html`<div class="tools copies" ${cs.length ? '' : raw('hidden')}>${cs.map((c, i) => html`<label class="chk"><input type="checkbox" value="${i}" ${i === 0 ? raw('checked') : ''}><span>${c}</span></label>`)}</div>`), desk = el(html`<div class="desk"></div>`); root.append(pick, desk);
    const draw = () => { const sel = $$('input:checked', pick).map(i => cs[+i.value]); set(desk, html`${(sel.length ? sel : ['']).map(c => paper(v, c))}`); fit(); };
    const fit = () => { const w = desk.clientWidth; desk.style.setProperty('--z', Math.min(1, w / 794)); };
    pick.onchange = draw; draw(); PE.App.onresize = fit;
    $('[data-pr]', root).onclick = () => PE.PF.print(name);
    $('[data-alter]', root).onclick = () => PE.App.go((kind === 'order' ? 'o/' : 'v/') + type + '/' + id);
    const pdf = $('[data-pdf]', root); if (pdf) pdf.onclick = async () => { const r = await PE.PF.savePdf(name + '.pdf'); if (r && r.ok) toast('Saved to ' + r.where); else if (r && r.error) toast(r.error, true); };
  }
  PE.Reports = { printHead, LIST, R, index, ledger, item, printPage, isLow, paper };
})();
