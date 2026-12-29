/* demo.js: an invented electrical goods trader, so a new user can look around first.
 * Every name and number here is made up.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
(function (root) {
  'use strict';
  const PE = root.PE, { D, L, r2, pad } = PE;
  PE.demoDocs = function (today) {
    today = today || D.today();
    let seed = 20261229; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const int = (a, b) => a + Math.floor(rnd() * (b - a + 1)), of = a => a[int(0, a.length - 1)];
    const from = D.fyStart(D.add(today, -170)), co = { name: 'Sample Trading Co.', address: '12 Station Road, Kashipur', state: '05', phone: '00000 00000', gst: 'regular', gstin: '', from, demo: true, terms: 'Goods are checked before dispatch.\nPlease pay by the due date.' };
    const docs = PE.seedDocs(co), add = d => { docs.push(d); return d; };
    docs.find(d => d.id === L.CASH && d._ === 'ledger').open = 45000; docs.find(d => d.id === L.CAPITAL).open = -900000;
    add({ _: 'ledger', id: 'b1', name: 'Sample Bank current account', group: 'bank', acno: '000000000001', ifsc: 'SAMP0000001', branch: 'Kashipur', open: 420000, onBill: true });
    const cust = [['Asha Electricals', '05', 30], ['Bright Home Stores', '05', 15], ['Ganga Hardware', '05', 30], ['Hill View Traders', '05', 21], ['Metro Lights', '07', 30], ['Naini Electric House', '05', 15], ['Rohilkhand Agencies', '09', 45], ['Tarai Enterprises', '05', 30]].map((c, i) => add({ _: 'ledger', id: 'd' + i, name: c[0], group: 'debtors', state: c[1], days: c[2], phone: '00000 0000' + i, address: ['Main Market', 'Civil Lines', 'Bus Stand Road', 'Mall Road'][i % 4], open: 0 }));
    const sup = [['Sunrise Cables (sample)', '09', 30], ['Vayu Fans (sample)', '07', 45], ['Lumen Lighting (sample)', '05', 30], ['Safe Switchgear (sample)', '06', 30]].map((c, i) => add({ _: 'ledger', id: 's' + i, name: c[0], group: 'creditors', state: c[1], days: c[2], phone: '00000 1000' + i, address: 'Industrial Area', open: 0 }));
    ['Wires and cables', 'Fans', 'Lighting', 'Switches and safety'].forEach((n, i) => add({ _: 'head', id: 'h' + i, name: n }));
    add({ _: 'unit', id: 'u_coil', name: 'Coil', symbol: 'Coil', dec: 0 });
    const items = [['Copper wire 1.5 sq mm, 90 m', 'WR-15', 0, '8544', 'u_coil', 1480, 1720, 40, 15], ['Copper wire 2.5 sq mm, 90 m', 'WR-25', 0, '8544', 'u_coil', 2350, 2690, 30, 12], ['Ceiling fan 1200 mm', 'FN-12', 1, '8414', 'u_0', 1350, 1640, 45, 20], ['Table fan 400 mm', 'FN-04', 1, '8414', 'u_0', 1120, 1380, 20, 10], ['Exhaust fan 250 mm', 'FX-25', 1, '8414', 'u_0', 860, 1050, 18, 8], ['LED bulb 9 W', 'LB-09', 2, '8539', 'u_0', 58, 78, 600, 200], ['LED tube light 20 W', 'LT-20', 2, '9405', 'u_0', 145, 189, 260, 80], ['Modular switch 6 A', 'SW-06', 3, '8536', 'u_0', 34, 46, 900, 300], ['MCB 32 A', 'MC-32', 3, '8536', 'u_0', 162, 215, 160, 50], ['Extension board 4 way', 'EB-04', 3, '8536', 'u_0', 210, 279, 90, 30]].map((x, i) => add({ _: 'item', id: 'i' + i, name: x[0], sku: x[1], head: 'h' + x[2], hsn: x[3], unit: x[4], gst: 18, buyRate: x[5], rate: x[6], openQty: x[7], openRate: x[5], low: x[8] }));
    docs.find(d => d.id === L.CAPITAL).open = -(45000 + 420000 + r2(items.reduce((t, i) => t + i.openQty * i.openRate, 0)));
    const src = [0, 0, 1, 1, 1, 2, 2, 3, 3, 3], have = {}; items.forEach(i => { have[i.id] = i.openQty; });
    const n = {}; const no = (k, p, d) => { const key = k + D.fy(d); n[key] = (n[key] || 0) + 1; return p + '/' + n[key] + '/' + D.fy(d); }; let at = 1;
    const bill = (type, date, party, lines, x) => { const inter = party.state !== '05', c = PE.calcDoc({ lines, freight: x && x.freight, freightGst: 18, roundOff: true }, { inter }); return Object.assign({ date, party: party.id, lines: c.lines, t: c.t, inter, roundOff: true, freightGst: 18, note: '', at: at++ }, x); };
    const ln = (i, qty, rate) => ({ item: i.id, qty, rate, disc: 0, gst: 18, hsn: i.hsn });
    const V = (type, prefix, date, o) => add(Object.assign({ _: 'voucher', id: 'v' + docs.length, type, no: no(type, prefix, date) }, o, { date }));
    const O = (kind, prefix, date, o) => add(Object.assign({ _: 'order', id: 'o' + docs.length, kind, no: no(kind, prefix, date) }, o, { date }));
    const money = (type, prefix, date, party, amount, acct, mode, x) => V(type, prefix, date, Object.assign({ party, amount: r2(amount), acct, mode, ref: '', note: '', at: at++ }, x));
    const later = []; const days = D.diff(today, from);
    for (let k = 1; k <= days; k++) {
      const d = D.add(from, k), w = D.dow(d);
      later.filter(x => x.on === d).forEach(x => x.run(d));
      if (w === 0) continue;
      // buy what is running down
      if (k % 9 === 3) { const s = int(0, 3), ls = items.filter((i, q) => src[q] === s && have[i.id] < i.low * 3.2).map(i => { const q = Math.round(i.low * (2 + rnd())); have[i.id] += q; return ln(i, q, i.buyRate); }); if (ls.length) { const b = bill('purchase', d, sup[s], ls, { freight: 350, ref: 'B-' + int(1200, 9800), refDate: d, due: D.add(d, sup[s].days) }); const v = V('purchase', 'PUR', d, b); later.push({ on: D.add(d, sup[s].days + int(-3, 4)), run: q => { if (D.diff(today, q) > 16 || rnd() < 0.4) money('payment', 'PMT', q, v.party, v.t.total, 'b1', 'Bank transfer', { alloc: { [v.id]: v.t.total } }); } }); } }
      // sell
      const times = rnd() < 0.62 ? 1 : 0;
      for (let q = 0; q < times; q++) {
        const cash = rnd() < 0.18, c = cust[int(0, 7)], ls = []; const cnt = int(1, 4);
        for (let z = 0; z < cnt; z++) { const i = of(items); if (ls.some(l => l.item === i.id)) continue; const q2 = Math.min(Math.max(0, have[i.id] - 2), cash ? int(1, 4) : Math.max(1, Math.round(i.low * (0.15 + rnd() * 0.5)))); if (q2 > 0) { have[i.id] -= q2; ls.push(ln(i, q2, i.rate)); } }
        if (!ls.length) continue;
        if (cash) { V('sale', 'INV', d, bill('sale', d, { id: L.CASH, state: '05' }, ls, { cash: true, partyName: 'Counter customer', pos: '05', challans: [] })); continue; }
        const v = V('sale', 'INV', d, bill('sale', d, c, ls, { due: D.add(d, c.days), pos: c.state, challans: [], vehicle: '', transport: 'Road' }));
        const part = rnd() < 0.2 && D.diff(today, d) < 75 ? 0.5 : 1, on = D.add(d, c.days + int(-6, 14)); if (rnd() < 0.9 || D.diff(today, d) > 75) later.push({ on, run: x => money('receipt', 'RCT', x, v.party, r2(Math.round(v.t.total * part)), rnd() < 0.12 ? L.CASH : 'b1', rnd() < 0.5 ? 'UPI' : 'Bank transfer', { alloc: { [v.id]: Math.round(v.t.total * part) } }) });
      }
      const dd = +d.slice(8, 10);
      if (dd === 2) money('payment', 'PMT', d, 'l_rent', 14000, 'b1', 'Bank transfer'); if (dd === 8) money('payment', 'PMT', d, 'l_elec', int(2400, 4100), 'b1', 'UPI'); if (dd === 17) money('payment', 'PMT', d, 'l_office', int(600, 1900), L.CASH, 'Cash'); if (dd === 24) V('contra', 'CTR', d, { acct: 'b1', to: L.CASH, amount: 12000, ref: '', note: 'Cash for the shop', at: at++ });
      if (dd === 27) V('contra', 'CTR', d, { acct: L.CASH, to: 'b1', amount: 15000, ref: '', note: 'Counter cash deposited', at: at++ });
    }
    // orders, challans, one return
    const ago = q => { let d = D.add(today, -q); if (d < from) d = from; return d; };
    const take = (i, q) => ln(items[i], q, items[i].rate);
    O('ch', 'DC', ago(4), bill('ch', '', cust[0], [take(2, 6), take(5, 40)], { vehicle: 'UK18XX0001', transport: 'Road', pos: '05' })); O('ch', 'DC', ago(2), bill('ch', '', cust[0], [take(8, 12)], { vehicle: 'UK18XX0001', transport: 'Road', pos: '05' })); O('ch', 'DC', ago(1), bill('ch', '', cust[3], [take(7, 60), take(9, 8)], { vehicle: '', transport: 'By hand', pos: '05' }));
    O('so', 'SO', ago(3), bill('so', '', cust[4], [take(2, 25), take(3, 10)], { due: D.add(today, 5), pos: '07' })); O('so', 'SO', ago(1), bill('so', '', cust[1], [take(5, 150), take(6, 60)], { due: D.add(today, 3), pos: '05' }));
    O('po', 'PO', ago(2), bill('po', '', sup[1], [ln(items[2], 60, items[2].buyRate), ln(items[4], 20, items[4].buyRate)], { due: D.add(today, 8) }));
    const ret = docs.filter(d => d.type === 'sale' && !d.cash).slice(-6)[0]; if (ret) V('cn', 'CN', ago(3) < ret.date ? ret.date : ago(3), bill('cn', '', cust.find(c => c.id === ret.party), [Object.assign({}, ret.lines[0], { qty: 1 })], { against: ret.id, reason: 'Goods returned', goodsBack: true, pos: ret.pos }));
    // staff
    const emp = [['Aman (sample)', 'Counter sales', 'et_perm', 15500], ['Bhavna (sample)', 'Accounts', 'et_perm', 18000], ['Chetan (sample)', 'Store keeper', 'et_perm', 14000], ['Deepak (sample)', 'Driver', 'et_perm', 13500], ['Farah (sample)', 'Packing', 'et_daily', 480], ['Gopal (sample)', 'Loading', 'et_daily', 520]].map((e, i) => add({ _: 'emp', id: 'e' + i, name: e[0], code: 'E' + pad(i + 1), post: e[1], etype: e[2], rate: e[3], joined: from, advOpen: '' }));
    const start = D.addMonths(today.slice(0, 7), -2) + '-01'; let a0 = start < from ? from : start;
    for (let d = a0; d <= today; d = D.add(d, 1)) { if (D.dow(d) === 0) continue; emp.forEach((e, i) => { if (d === today && i > 3) return; const z = rnd(), std = e.etype === 'et_perm' ? 9 : 8; const st = d === today ? (i === 2 ? 'A' : 'P') : z < 0.05 ? 'A' : z < 0.08 ? 'H' : 'P'; const ot = rnd() < 0.18 ? of([1, 1.5, 2]) : 0, o = 9 + std + ot; add({ _: 'att', id: PE.attId(d, e.id), date: d, emp: e.id, st, in: st === 'A' ? '' : '09:00', out: st === 'A' || d === today ? '' : st === 'H' ? '13:30' : pad(Math.floor(o)) + ':' + (o % 1 ? '30' : '00'), ot: '' }); }); }
    V('advance', 'ADV', ago(40), { emp: 'e3', back: false, amount: 3000, acct: L.CASH, note: '', at: at++ }); V('advance', 'ADV', ago(6), { emp: 'e5', back: false, amount: 1500, acct: L.CASH, note: '', at: at++ });
    return docs;
  };
})(typeof window !== 'undefined' ? window : globalThis);
