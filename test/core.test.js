/* Run with: node --test test/core.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const PE = require('../app/js/core.js'); globalThis.PE = PE; require('../app/js/demo.js');
const { L, D, r2 } = PE;
const co = { name: 'T', state: '05', gst: 'regular', from: '2026-04-01' };
const start = (x, c) => { PE.load(PE.seedDocs(Object.assign({}, co, c)).concat([
  { _: 'ledger', id: 'cust', name: 'Cust', group: 'debtors', state: '05', days: 30, open: 0 }, { _: 'ledger', id: 'far', name: 'Far', group: 'debtors', state: '09', days: 0, open: 1000 },
  { _: 'ledger', id: 'sup', name: 'Sup', group: 'creditors', state: '05', open: 0 }, { _: 'ledger', id: 'bank', name: 'Bank', group: 'bank', open: 50000 },
  { _: 'item', id: 'a', name: 'A', unit: 'u_0', gst: 18, openQty: 10, openRate: 100 }, { _: 'item', id: 'b', name: 'B', unit: 'u_1', gst: 5, buyRate: 40 }, { _: 'item', id: 'svc', name: 'Fitting', service: true, gst: 18 }], x || [])); };
let k = 0; const doc = (type, date, party, lines, x) => { const inter = (x || {}).inter, c = PE.calcDoc(Object.assign({ lines }, x), { inter, tax: (x || {}).tax }); return Object.assign({ _: 'voucher', id: 'v' + (++k), type, no: type + k, date, party, lines: c.lines, t: c.t, at: k }, x, { lines: c.lines, t: c.t }); };
const sumTrial = () => r2(PE.trial('2099-01-01').filter(r => r.l.group !== 'diff').reduce((s, r) => s + r.a, 0));

test('GST splits by state and rounds the bill', () => {
  const v = { lines: [{ item: 'a', qty: 3, rate: 33.33, gst: 18, hsn: '1' }, { item: 'b', qty: 2.5, rate: 40, disc: 10, gst: 5, hsn: '2' }], freight: 50, freightGst: 18 };
  const s = PE.calcDoc(v, {}).t; assert.equal(s.goods, 189.99); assert.equal(s.c, s.s); assert.equal(s.c, r2(r2(99.99 * .09) + r2(90 * .025) + r2(50 * .09))); assert.equal(s.total, Math.round(189.99 + 50 + s.tax)); assert.equal(r2(s.taxable + s.tax + s.round), s.total);
  const i = PE.calcDoc(v, { inter: true }).t; assert.equal(i.c, 0); assert.equal(i.i, r2(r2(99.99 * .18) + 4.5 + 9));
});
test('rates that include GST come back to the same total', () => { const t = PE.calcDoc({ incl: true, lines: [{ item: 'a', qty: 1, rate: 118, gst: 18 }] }, {}).t; assert.equal(t.goods, 100); assert.equal(t.total, 118); });
test('unregistered business charges no GST and keeps tax in cost', () => {
  start([], { gst: 'none' }); assert.equal(PE.calcDoc({ lines: [{ qty: 1, rate: 100, gst: 18 }] }, { tax: false }).t.total, 100);
  const p = doc('purchase', '2026-05-01', 'sup', [{ item: 'b', qty: 10, rate: 40, gst: 5 }], { noItc: true }); PE.setLocal(p); assert.equal(PE.bal(L.PURCH), 420); assert.equal(PE.bal(L.IC), 0); assert.equal(PE.stock().get('b').avg, 42);
});
test('every voucher balances', () => {
  start(); const vs = [doc('sale', '2026-05-01', 'cust', [{ item: 'a', qty: 3, rate: 157.35, gst: 18 }], { freight: 33.3, freightGst: 5 }), doc('purchase', '2026-05-02', 'sup', [{ item: 'a', qty: 7, rate: 99.99, gst: 18 }]), doc('cn', '2026-05-03', 'cust', [{ item: 'a', qty: 1, rate: 157.35, gst: 18 }]), doc('dn', '2026-05-03', 'sup', [{ item: 'a', qty: 1, rate: 99.99, gst: 18 }]),
    { type: 'receipt', party: 'cust', acct: L.CASH, amount: 100 }, { type: 'payment', party: 'sup', acct: 'bank', amount: 100 }, { type: 'contra', acct: 'bank', to: L.CASH, amount: 5 }, { type: 'journal', rows: [{ l: 'l_rent', dr: 5 }, { l: 'cust', cr: 5 }] }, { type: 'advance', emp: 'e', acct: L.CASH, amount: 9 }, { type: 'wages', rows: [], t: { gross: 100, recover: 9, net: 91 } }];
  vs.forEach(v => assert.equal(r2(PE.postings(v).reduce((s, p) => s + p.a, 0)), 0, v.type));
});
test('receipts clear the chosen bill first, then the oldest; dues equal the ledger', () => {
  const a = doc('sale', '2026-05-01', 'cust', [{ item: 'a', qty: 1, rate: 1000, gst: 0 }], { due: '2026-05-31' }), b = doc('sale', '2026-05-10', 'cust', [{ item: 'a', qty: 1, rate: 500, gst: 0 }], { due: '2026-06-09' });
  start([a, b, { _: 'voucher', id: 'r1', type: 'receipt', no: 'r1', date: '2026-05-12', party: 'cust', acct: L.CASH, amount: 500, alloc: { [b.id]: 500 }, at: 90 }]);
  let x = PE.bills('cust'); assert.deepEqual(x.open.map(o => [o.id, o.left]), [[a.id, 1000]]);
  PE.setLocal({ _: 'voucher', id: 'r2', type: 'receipt', no: 'r2', date: '2026-05-13', party: 'cust', acct: L.CASH, amount: 1200, at: 91 }); x = PE.bills('cust');
  assert.equal(x.open.length, 0); assert.equal(x.advance, 200); assert.equal(x.total, PE.bal('cust')); assert.equal(PE.bills('far').total, 1000);
  assert.equal(PE.dues('debtors', '2026-07-01').bills[0].name, 'Far');
});
test('opening money owed to a supplier shows as payable', () => { start(); PE.setLocal({ _: 'ledger', id: 'sup', name: 'Sup', group: 'creditors', open: -700 }); assert.equal(PE.dues('creditors', '2026-07-01').total, 700); });
test('challan takes stock out once, also after billing, and comes back when the bill is deleted', () => {
  const c = PE.calcDoc({ lines: [{ item: 'a', qty: 4, rate: 200, gst: 18 }] }, {}); start([{ _: 'order', id: 'ch1', kind: 'ch', no: 'DC/1/26-27', date: '2026-05-01', party: 'cust', lines: c.lines, t: c.t }]);
  assert.equal(PE.qtyOf('a'), 6); assert.equal(PE.challansToBill('cust').length, 1);
  const s = doc('sale', '2026-05-05', 'cust', [{ item: 'a', qty: 4, rate: 200, gst: 18 }], { challans: ['ch1'] }); PE.setLocal(s);
  assert.equal(PE.qtyOf('a'), 6); assert.equal(PE.challansToBill().length, 0); assert.equal(PE.stock('2026-05-03').get('a').qty, 6); assert.match(PE.usedBy('order', 'ch1'), /already billed/);
  PE.delLocal('voucher', s.id); assert.equal(PE.challansToBill().length, 1); assert.equal(PE.qtyOf('a'), 6);
});
test('orders count what has moved through challans and bills', () => {
  const l = [{ item: 'a', qty: 5, rate: 10 }, { item: 'b', qty: 2, rate: 10 }], c = PE.calcDoc({ lines: l }, {}); const so = { _: 'order', id: 'so', kind: 'so', no: 'x', date: '2026-05-01', party: 'cust', lines: c.lines, t: c.t };
  start([so, { _: 'order', id: 'c2', kind: 'ch', order: 'so', no: 'y', date: '2026-05-02', party: 'cust', lines: [{ item: 'a', qty: 3 }], t: c.t }]); assert.equal(PE.pending(so).status, 'Part done'); assert.equal(PE.pending(so).left[0].left, 2);
  PE.setLocal(doc('sale', '2026-05-03', 'cust', [{ item: 'a', qty: 3, rate: 1 }], { challans: ['c2'] })); assert.equal(PE.pending(so).left[0].left, 2);
  PE.setLocal(doc('sale', '2026-05-04', 'cust', [{ item: 'a', qty: 2, rate: 1 }, { item: 'b', qty: 2, rate: 1 }], { order: 'so' })); assert.equal(PE.pending(so).status, 'Completed');
});
test('stock value, returns and services', () => {
  start([doc('purchase', '2026-05-02', 'sup', [{ item: 'a', qty: 10, rate: 200, gst: 18 }]), doc('sale', '2026-05-03', 'cust', [{ item: 'a', qty: 5, rate: 300, gst: 18 }, { item: 'svc', qty: 1, rate: 100, gst: 18 }]), doc('cn', '2026-05-04', 'cust', [{ item: 'a', qty: 2, rate: 300, gst: 18 }], { goodsBack: true }), doc('cn', '2026-05-04', 'cust', [{ item: 'a', qty: 1, rate: 50, gst: 18 }])]);
  const s = PE.stock().get('a'); assert.equal(s.qty, 17); assert.equal(s.avg, 150); assert.equal(s.value, 2550); assert.equal(PE.stock().has('svc'), false);
});
test('numbers run by year and carry on from a typed number', () => {
  start(); assert.equal(PE.nextNo('sale', '2026-12-29'), 'INV/1/26-27'); PE.setLocal(Object.assign(doc('sale', '2026-12-10', 'cust', [{ item: 'a', qty: 1, rate: 1 }]), { no: 'INV/133/26-27' })); assert.equal(PE.nextNo('sale', '2026-12-29'), 'INV/134/26-27'); assert.equal(PE.nextNo('sale', '2027-04-01'), 'INV/1/27-28');
});
test('profit, trial balance and balance sheet agree', () => {
  start([doc('purchase', '2026-05-02', 'sup', [{ item: 'a', qty: 10, rate: 200, gst: 18 }]), doc('sale', '2026-05-03', 'cust', [{ item: 'a', qty: 5, rate: 300, gst: 18 }]), { _: 'voucher', id: 'p', type: 'payment', no: 'p', date: '2026-05-04', party: 'l_rent', acct: 'bank', amount: 400, at: 99 }]);
  const p = PE.profit('2026-04-01', '2027-03-31'); assert.equal(p.gross, 1500 + 15 * 150 - 1000 - 2000); assert.equal(p.net, p.gross - 400);
  const b = PE.balanceSheet('2027-03-31'); assert.equal(b.at, b.lt); assert.equal(r2(PE.trial('2027-03-31').reduce((s, r) => s + r.a, 0)), 0);
});
test('overtime: normal day, short extra time, night shift, weekly off, typed figure', () => {
  const t = { std: 8, brk: 30, otMin: 30, otRound: 30 }; const h = (i, o, st, ot) => PE.hours({ in: i, out: o, st: st || 'P', ot: ot == null ? '' : ot }, t);
  assert.deepEqual([h('09:00', '17:30').worked, h('09:00', '17:30').ot], [8, 0]); assert.equal(h('09:00', '17:55').ot, 0); assert.equal(h('09:00', '19:20').ot, 1.5); assert.equal(h('20:00', '06:30').ot, 2); assert.equal(h('09:00', '13:30', 'W').ot, 4); assert.equal(h('09:00', '19:20', 'P', 1).ot, 1); assert.equal(h('09:00', '').done, false);
});
test('monthly and daily wages, with a paid weekly off', () => {
  start([{ _: 'emp', id: 'm', name: 'M', etype: 'et_perm', rate: 30000 }, { _: 'emp', id: 'd', name: 'D', etype: 'et_daily', rate: 500, advOpen: 800 }]);
  for (let i = 1; i <= 30; i++) { const d = '2026-11-' + PE.pad(i); if (D.dow(d)) ['m', 'd'].forEach(e => PE.setLocal({ _: 'att', id: PE.attId(d, e), date: d, emp: e, st: i === 3 ? 'A' : i === 4 ? 'H' : 'P', in: i === 5 ? '09:00' : '', out: i === 5 ? '20:00' : '', ot: '' })); }
  const m = PE.wage('m', '2026-11', '2026-12-29'); assert.equal(m.paid, 28.5); assert.equal(m.wages, 28500); assert.equal(m.otH, 2); assert.equal(m.otRate, r2(1000 / 9)); assert.equal(m.gross, 28722);
  const d = PE.wage('d', '2026-11', '2026-12-29'); assert.equal(d.count.W, 5); assert.equal(d.paid, 23.5); assert.equal(d.wages, 11750); assert.equal(d.otH, 3); assert.equal(d.otAmt, 187.5);
  PE.setLocal({ _: 'voucher', id: 'wages-2026-11', type: 'wages', month: '2026-11', no: 'w', date: '2026-11-30', rows: [{ emp: 'd', recover: 300 }], t: { gross: 11938, recover: 300, net: 11638 }, at: 1 }); assert.equal(PE.advanceBalance('d'), 500); assert.equal(PE.bal(L.STAFFADV), 500); assert.equal(PE.bal(L.SALPAY), -11638);
});
test('sample company: books balance and stock never goes below zero', () => {
  for (const day of ['2026-12-29', '2027-04-03', '2026-10-01']) {
    PE.load(PE.demoDocs(day)); const t = PE.trial(day); assert.equal(r2(t.reduce((s, r) => s + r.a, 0)), 0);
    const b = PE.balanceSheet(day); assert.equal(b.at, b.lt); PE.stock().forEach(s => assert.ok(s.qty >= 0, s.item.name + ' ' + s.qty));
    ['debtors', 'creditors'].forEach(g => { const d = PE.dues(g, day), led = PE.list('ledger').filter(l => l.group === g).reduce((s, l) => s + PE.bal(l.id), 0); assert.equal(r2(d.total - d.advance), r2(Math.abs(led))); });
    const nos = new Set(); PE.list('voucher').forEach(v => { const id = v.type + v.no; assert.ok(!nos.has(id), id); nos.add(id); });
  }
});
test('amounts in words and Indian commas', () => { assert.equal(PE.words(3835), 'INR Three Thousand Eight Hundred Thirty Five Only'); assert.equal(PE.words(100000.05), 'INR One Lakh and Five Paise Only'); assert.equal(PE.inr(-1234567.891), '-12,34,567.89'); assert.equal(PE.r2(1.005), 1.01); });
