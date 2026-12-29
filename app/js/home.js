/* home.js: the dashboard.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
(function () {
  'use strict';
  const PE = window.PE, U = PE.UI, { html, raw, el, set, $, $$, icon, chip } = U;
  const { num, r2, inr, short, D } = PE;
  const BUCKETS = [['Overdue', null, -1], ['Next 7 days', 0, 6], ['8 to 14', 7, 13], ['15 to 21', 14, 20], ['22 to 30', 21, 29], ['Later', 30, null]];
  const inB = (b, k) => { const d = -b.late, x = BUCKETS[k]; return (x[1] == null || d >= x[1]) && (x[2] == null || d <= x[2]); };

  function home(root) {
    const today = D.today(), co = PE.company();
    PE.App.head(root, 'Dashboard', PE.DAYS[D.dow(today)] + ', ' + D.nice(today));
    if (!co.demo && PE.S.voucher.size < 3) {
      const has = k => PE.Masters.records(k).length > 0, steps = [['m/banks', 'Bank accounts', 'With the balance on ' + D.show(co.from), PE.list('ledger').some(l => l.group === 'bank')], ['m/items', 'Items', 'With the stock you have now', has('items')], ['m/debtors', 'Debtors', 'With what they already owe', has('debtors')], ['m/creditors', 'Creditors', 'With what you already owe', has('creditors')], ['v/sale/new', 'First bill', 'You can also create names while billing', PE.sorted().some(v => v.type === 'sale')]];
      root.append(el(html`<section class="sheet pad"><div class="sh-h"><h3>Set up in this order</h3><p>Skip any that you do not need.</p></div><div class="steps">${steps.map(s => html`<a href="#${s[0]}" class="${s[3] ? 'done' : ''}"><b>${s[1]}${s[3] ? ' (done)' : ''}</b><small>${s[2]}</small></a>`)}</div></section>`));
    }
    const g = el(html`<div class="dash"><div class="col a"></div><div class="col b"></div></div>`); root.append(g);
    const A = $('.a', g), B = $('.b', g);
    A.append(sales(today), dues(today)); B.append(money(), staff(today), stock(), backup());
  }

  /* ---- sales ---- */
  function sales(today) {
    const fy = D.fyStart(today), ms = D.monthStart(today), pm = D.addMonths(today.slice(0, 7), -1), day = PE.netSales(today, today), mon = PE.netSales(ms, today), last = PE.netSales(pm + '-01', D.monthEnd(pm + '-01')), yr = PE.netSales(fy, today);
    const m = PE.salesByMonth(today), max = Math.max(1, ...m.map(x => x.amt)), best = m.reduce((a, x) => x.amt > a.amt ? x : a, m[0]), cur = today.slice(0, 7);
    const s = el(html`<section class="sheet pad sales" style="order:1"><div class="sh-h"><h3>Sales</h3><p>Before GST, less credit notes</p></div>
      <div class="sfig"><a href="#v/sale" class="lead1"><span>This month</span><b>₹${inr(mon, 0)}</b><small>Last month ₹${inr(last, 0)}</small></a><div><span>Today</span><b>₹${inr(day, 0)}</b></div><div><span>This year (${D.fy(today)})</span><b>₹${inr(yr, 0)}</b></div></div>
      <div class="bars" role="img" aria-label="Sales by month, ${m.filter(x => !x.future).map(x => D.month(x.ym) + ' ' + inr(x.amt, 0)).join(', ')}">${m.map(x => html`<div class="mb ${x.ym === cur ? 'cur' : ''} ${x.future ? 'fut' : ''}" tabindex="${x.future ? -1 : 0}" data-t="${D.month(x.ym)}: ₹${inr(x.amt, 0)}"><div><i>${!x.future && x.amt > 0 && (x.ym === cur || x.ym === best.ym) ? short(x.amt) : ''}</i><u style="height:${Math.max(0, x.amt) / max * 100}%"></u></div><span>${D.month(x.ym).slice(0, 3)}</span></div>`)}</div></section>`);
    return s;
  }

  /* ---- money to come and money to go, on one line of due dates ---- */
  function dues(today) {
    const c = PE.dues('debtors', today), p = PE.dues('creditors', today);
    const cb = BUCKETS.map((_, k) => r2(c.bills.filter(b => inB(b, k)).reduce((a, b) => a + b.left, 0))), pb = BUCKETS.map((_, k) => r2(p.bills.filter(b => inB(b, k)).reduce((a, b) => a + b.left, 0)));
    const max = Math.max(1, ...cb, ...pb);
    const s = el(html`<section class="sheet dues" style="order:3"><div class="pad dh"><a href="#r/collect"><span><i class="dot in"></i>Bills receivable</span><b>₹${inr(c.total, 0)}</b><small>${c.overdue ? '₹' + inr(c.overdue, 0) + ' overdue' : 'Nothing overdue'}</small></a><a href="#r/pay"><span><i class="dot out"></i>Bills payable</span><b>₹${inr(p.total, 0)}</b><small>${p.overdue ? '₹' + inr(p.overdue, 0) + ' overdue' : 'Nothing overdue'}</small></a></div>
      <div class="line" ${max > 1 ? '' : raw('hidden')} role="group" aria-label="By due date">${BUCKETS.map((b, k) => html`<button class="bk" data-k="${k}" aria-pressed="false" data-t="${b[0]}: to collect ₹${inr(cb[k], 0)}, to pay ₹${inr(pb[k], 0)}"><div class="up"><i>${cb[k] ? short(cb[k]) : ''}</i><u style="height:${cb[k] / max * 100}%"></u></div><span>${b[0]}</span><div class="dn"><u style="height:${pb[k] / max * 100}%"></u><i>${pb[k] ? short(pb[k]) : ''}</i></div></button>`)}</div>
      <div class="dl"></div></section>`);
    let sel = -1; const dl = $('.dl', s);
    const rowOf = (b, coll) => html`<div class="dr"><a href="#ledger/${b.party}"><b>${b.name}</b><small>${b.no}, ${b.late > 0 ? html`<i class="red">${b.late} day${b.late === 1 ? '' : 's'} late</i>` : b.late === 0 ? 'due today' : 'due ' + D.show(b.due)}</small></a><span class="n">₹${inr(b.left, 0)}</span><a class="btn small" href="#v/${coll ? 'receipt' : 'payment'}/new?party=${b.party}&amount=${b.left}&bill=${b.id}">${coll ? 'Receive' : 'Pay'}</a></div>`;
    const draw = () => {
      const f = x => sel < 0 ? x : x.filter(b => inB(b, sel)), cl = f(c.bills), pl = f(p.bills), nm = sel < 0 ? '' : ', ' + BUCKETS[sel][0].toLowerCase();
      set(dl, html`<div><h4>To collect${nm}</h4>${cl.length ? cl.slice(0, 5).map(b => rowOf(b, true)) : html`<p class="empty">No customer bills pending.</p>`}${cl.length > 5 ? html`<a class="more-l" href="#r/collect">See all ${cl.length}</a>` : ''}</div><div><h4>To pay${nm}</h4>${pl.length ? pl.slice(0, 5).map(b => rowOf(b, false)) : html`<p class="empty">No supplier bills pending.</p>`}${pl.length > 5 ? html`<a class="more-l" href="#r/pay">See all ${pl.length}</a>` : ''}</div>`);
      $$('.bk', s).forEach((b, k) => { b.classList.toggle('on', k === sel); b.setAttribute('aria-pressed', k === sel); });
    };
    $$('.bk', s).forEach((b, k) => { b.onclick = () => { sel = sel === k ? -1 : k; draw(); }; }); draw(); return s;
  }

  /* ---- cash and bank ---- */
  function money() {
    const a = PE.Entry.accounts().map(l => ({ l, b: PE.bal(l.id) })), t = r2(a.reduce((s, x) => s + x.b, 0));
    return el(html`<section class="sheet pad" style="order:2"><div class="sh-h"><h3>Cash and bank</h3></div><p class="fig">₹${inr(t, 0)}</p><dl class="sum">${a.map(x => html`<div><dt><a href="#ledger/${x.l.id}">${x.l.name}</a></dt><dd class="${x.b < 0 ? 'red' : ''}">${inr(x.b)}</dd></div>`)}</dl>${a.length < 2 ? html`<a class="more-l" href="#m/banks">Add a bank account</a>` : ''}</section>`);
  }

  /* ---- stock ---- */
  function stock() {
    const all = Array.from(PE.stock().values()), low = all.filter(PE.Reports.isLow).sort((a, b) => a.qty - b.qty), ch = PE.challansToBill(), chv = ch.reduce((a, c) => a + c.t.total, 0);
    const by = {}; all.forEach(s => { const h = s.item.head || ''; by[h] = (by[h] || 0) + s.value; }); const heads = Object.keys(by).map(h => [(PE.get('head', h) || { name: 'No head' }).name, by[h]]).filter(x => x[1]).sort((a, b) => b[1] - a[1]), top = heads.slice(0, 5), mx = Math.max(1, ...top.map(x => x[1])); const rest = heads.slice(5).reduce((a, x) => a + x[1], 0); if (rest) top.push(['Others', rest]);
    return el(html`<section class="sheet pad inv" style="order:4"><div class="sh-h"><h3>Inventory</h3><p>At average buying cost</p></div><div class="invg"><div><p class="fig"><a href="#r/stock">₹${inr(PE.stockValue(), 0)}</a></p>${top.length ? html`<div class="hb">${top.map(x => html`<div data-t="${x[0]}: ₹${inr(x[1], 0)}"><span>${x[0]}</span><em><u style="width:${x[1] / mx * 100}%"></u></em><b>${short(x[1])}</b></div>`)}</div>` : html`<p class="empty">Create items and enter purchases to see stock here.</p>`}</div>
      <div><h4>Running low</h4>${low.length ? low.slice(0, 5).map(s => html`<a class="lowr" href="#item/${s.item.id}"><span>${s.item.name}</span>${chip(PE.fmtQty(s.qty, s.item), 'bad')}</a>`) : html`<p class="empty">Nothing is running low.</p>`}${low.length > 5 ? html`<a class="more-l" href="#r/stock">See all ${low.length}</a>` : ''}
      <h4>Challans pending for billing</h4><a class="lowr" href="#o/ch"><span>${ch.length ? ch.length + (ch.length === 1 ? ' challan' : ' challans') : 'None'}</span>${ch.length ? html`<b>₹${inr(chv, 0)}</b>` : ''}</a></div></div></section>`);
  }

  /* ---- staff ---- */
  function staff(today) {
    const d = PE.Payroll.day(today), n = PE.Payroll.staff(today).length, here = d.P.length + d.H.length;
    if (!n) return el(html`<section class="sheet pad" style="order:5"><div class="sh-h"><h3>Staff today</h3></div><p class="empty">No employees yet.</p><a class="btn" href="#m/emps">Create employees</a></section>`);
    const nm = a => a.map(e => e.name).join(', ');
    return el(html`<section class="sheet pad" style="order:5"><div class="sh-h"><h3>Staff today</h3></div><p class="fig">${here} <small>of ${n} present</small></p><div class="dots">${d.P.concat(d.H).map(e => html`<i class="p" title="${e.name}, present"></i>`)}${d.A.map(e => html`<i class="ab" title="${e.name}, absent"></i>`)}${d.L.concat(d.W).map(e => html`<i class="w" title="${e.name}, off"></i>`)}${d.none.map(e => html`<i title="${e.name}, not marked"></i>`)}</div><dl class="sum plain">${d.A.length ? html`<div><dt>Absent</dt><dd>${nm(d.A)}</dd></div>` : ''}${d.L.length || d.W.length ? html`<div><dt>On leave or weekly off</dt><dd>${nm(d.L.concat(d.W))}</dd></div>` : ''}${d.none.length ? html`<div><dt>Not marked yet</dt><dd>${nm(d.none)}</dd></div>` : ''}</dl><a class="btn" href="#att">Mark attendance</a></section>`);
  }

  /* ---- backup ---- */
  function backup() {
    const b = PE.get('meta', 'backup'), days = b ? D.diff(D.today(), b.at.slice(0, 10)) : null, late = days == null ? PE.S.voucher.size > 0 : days >= 7;
    const s = el(html`<section class="sheet pad bk-card ${late ? 'late' : ''}" style="order:6"><div class="sh-h"><h3>Data backup</h3></div><p>${b ? 'Last backup ' + (days === 0 ? 'today' : days === 1 ? 'yesterday' : days + ' days ago') + '.' : 'No backup taken yet.'} ${late ? 'Take one now and keep it on a pen drive or another device.' : 'Your data is only on this device, so keep a copy elsewhere.'}</p><div class="row"><button class="btn ${late ? 'primary' : ''}" data-b>${icon('save')}Create backup</button><button class="btn" data-r>${icon('restore')}Restore</button></div></section>`);
    $('[data-b]', s).onclick = PE.App.backup; $('[data-r]', s).onclick = PE.App.restore; return s;
  }
  PE.Home = { home };
})();
