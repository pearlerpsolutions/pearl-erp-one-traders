/* payroll.js: daily in and out, overtime and wages for the month.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
(function () {
  'use strict';
  const PE = window.PE, U = PE.UI, { html, raw, el, set, $, $$, icon, toast, ask, dialog, options, numIn, table, chip } = U;
  const { num, r2, inr, D, L } = PE;
  const ST = { P: 'Present', H: 'Half day', A: 'Absent', L: 'Paid leave', W: 'Weekly off' };
  const staff = date => PE.list('emp').filter(e => (!e.joined || e.joined <= date) && (!e.left || e.left >= date)).sort(PE.byName);
  const now = () => { const d = new Date(); return PE.pad(d.getHours()) + ':' + PE.pad(d.getMinutes()); };

  /** Present, absent and unmarked for a day (used on the dashboard too). */
  function day(date) {
    const r = { P: [], H: [], A: [], L: [], W: [], none: [], inNow: 0 };
    staff(date).forEach(e => { const a = PE.S.att.get(PE.attId(date, e.id)); if (a && a.st) { r[a.st].push(e); if (a.in && !a.out && a.st !== 'A') r.inNow++; } else { const t = PE.get('etype', e.etype) || {}; (String(t.off) === String(D.dow(date)) ? r.W : r.none).push(e); } });
    return r;
  }

  function attendance(root, date) {
    date = date || D.today();
    PE.App.head(root, 'Attendance', '', html`<button class="btn" data-reg>Month register</button><button class="btn primary" data-all>${icon('check')}Mark rest present</button>`);
    const nav = el(html`<div class="tools daynav"><button class="btn icon" data-d="-1" aria-label="Day before">${icon('back')}</button><input type="date" value="${date}" max="${D.today()}" aria-label="Date"><button class="btn icon" data-d="1" aria-label="Day after" ${date >= D.today() ? raw('disabled') : ''}>${icon('next')}</button><span class="dn">${date === D.today() ? 'Today, ' : ''}${PE.DAYS[D.dow(date)]}</span><span class="cnt"></span></div>`);
    const out = el(html`<div class="sheet att"></div>`); root.append(nav, out);
    $$('[data-d]', nav).forEach(b => { b.onclick = () => PE.App.go('att/' + D.add(date, +b.dataset.d)); });
    $('input', nav).onchange = e => { if (e.target.value) PE.App.go('att/' + (e.target.value > D.today() ? D.today() : e.target.value)); };
    $('[data-reg]', root).onclick = () => PE.App.go('register/' + date.slice(0, 7));
    const people = staff(date);
    $('[data-all]', root).onclick = async () => {
      const left = day(date).none; if (!left.length) return toast('Everyone is already marked');
      await PE.DB.save(left.map(e => ({ _: 'att', id: PE.attId(date, e.id), date, emp: e.id, st: 'P', in: '', out: '', ot: '' }))); toast(left.length + ' marked present'); PE.App.render();
    };
    const count = () => { const d = day(date); $('.cnt', nav).textContent = d.P.length + d.H.length + ' present, ' + d.A.length + ' absent' + (d.none.length ? ', ' + d.none.length + ' not marked' : ''); };
    if (!people.length) { set(out, html`<div class="empty">No employees yet. <button class="btn small" data-e>Create employee</button></div>`); $('[data-e]', out).onclick = () => PE.Masters.form('emps').then(x => x && PE.App.render()); return; }
    people.forEach(e => {
      const t = PE.get('etype', e.etype) || {}, a = Object.assign({ _: 'att', id: PE.attId(date, e.id), date, emp: e.id, st: '', in: '', out: '', ot: '' }, PE.S.att.get(PE.attId(date, e.id)) || {});
      const off = String(t.off) === String(D.dow(date));
      const r = el(html`<div class="ar"><div class="who"><b>${e.name}</b><small>${e.post || t.name}</small></div>
        <div class="seg days" role="radiogroup" aria-label="${e.name}">${Object.keys(ST).map(k => html`<label title="${ST[k]}"><input type="radio" name="s_${e.id}" value="${k}" ${a.st === k || (!a.st && off && k === 'W') ? raw('checked') : ''}><span>${k}</span></label>`)}</div>
        <div class="io"><label><span>In</span><input type="time" name="in" value="${a.in}"></label>${date === D.today() ? html`<button class="btn small" data-t="in">In now</button>` : ''}</div>
        <div class="io"><label><span>Out</span><input type="time" name="out" value="${a.out}"></label>${date === D.today() ? html`<button class="btn small" data-t="out">Out now</button>` : ''}</div>
        <div class="otc"><label><span>OT hours</span>${numIn('ot', a.ot === '' || a.ot == null ? '' : a.ot, { al: 'Overtime hours', ph: '0' })}</label></div><div class="wk"></div></div>`);
      const paint = () => {
        const h = PE.hours(a, t), otIn = $('[name=ot]', r); otIn.placeholder = String(PE.hours(Object.assign({}, a, { ot: '' }), t).ot);
        set($('.wk', r), h.done && a.st !== 'A' ? html`${h.worked} h worked${h.ot ? html`<b>${h.ot} h overtime</b>` : ''}` : a.in && !a.out ? 'Working now' : h.ot ? html`<b>${h.ot} h overtime</b>` : '');
        $$('.io input', r).forEach(i => { i.disabled = a.st === 'A'; }); $$('[data-t]', r).forEach(b => { b.hidden = !!a[b.dataset.t] || a.st === 'A' || (b.dataset.t === 'out' && !a.in); });
        r.classList.toggle('absent', a.st === 'A'); count();
      };
      const keep = async () => { try { await PE.DB.save(Object.assign({}, a)); paint(); } catch (x) { toast('Not saved. ' + x.message, true); } };
      $$('.days input', r).forEach(i => { i.onchange = () => { a.st = i.value; if (a.st === 'A') { a.in = a.out = a.ot = ''; $$('input[type=time],[name=ot]', r).forEach(x => { x.value = ''; }); } keep(); }; });
      const setT = (k, v) => { a[k] = v; if (v && !a.st) { a.st = off ? 'W' : 'P'; const c = $('.days input[value=' + a.st + ']', r); c.checked = true; } keep(); };
      $$('.io input', r).forEach(i => { i.onchange = () => setT(i.name, i.value); });
      $$('[data-t]', r).forEach(b => { b.onclick = () => { const v = now(); $('[name=' + b.dataset.t + ']', r).value = v; setT(b.dataset.t, v); }; });
      $('[name=ot]', r).onchange = e2 => { a.ot = e2.target.value.trim() === '' ? '' : num(e2.target.value); if (!a.st) return setT('ot', a.ot); keep(); };
      out.appendChild(r); paint();
    });
    root.appendChild(el(html`<p class="foot-note">P present, H half day, A absent, L paid leave, W weekly off. Each change is saved at once. Overtime is worked out from In and Out. Type a figure only to change it.</p>`));
  }

  const monthPick = (ym, to) => {
    const n = el(html`<div class="tools daynav"><button class="btn icon" data-d="-1" aria-label="Month before">${icon('back')}</button><input type="month" value="${ym}" aria-label="Month"><button class="btn icon" data-d="1" aria-label="Month after" ${ym >= D.today().slice(0, 7) ? raw('disabled') : ''}>${icon('next')}</button><span class="dn">${D.month(ym)}</span></div>`);
    $$('[data-d]', n).forEach(b => { b.onclick = () => PE.App.go(to + '/' + D.addMonths(ym, +b.dataset.d)); }); $('input', n).onchange = e => { if (e.target.value) PE.App.go(to + '/' + e.target.value); }; return n;
  };
  const inMonth = ym => PE.list('emp').filter(e => (!e.joined || e.joined.slice(0, 7) <= ym) && (!e.left || e.left.slice(0, 7) >= ym)).sort(PE.byName);

  function register(root, ym) {
    ym = ym || D.today().slice(0, 7); const n = D.daysInMonth(ym), days = []; for (let i = 1; i <= n; i++) days.push(PE.pad(i));
    PE.App.head(root, 'Attendance register', '', html`<button class="btn" data-csv>${icon('save')}Excel (CSV)</button><button class="btn" data-pr>${icon('print')}Print</button>`, 'att');
    root.append(monthPick(ym, 'register'));
    const rows = inMonth(ym).map(e => ({ e, w: PE.wage(e.id, ym), c: days.map(d => { const a = PE.S.att.get(PE.attId(ym + '-' + d, e.id)); return a ? a.st : ''; }) }));
    root.append(el(html`<div class="sheet scroll">${PE.Reports.printHead('Attendance register', D.month(ym))}${rows.length ? html`<table class="tb wide reg"><thead><tr><th>Name</th>${days.map(d => html`<th>${+d}</th>`)}<th class="n">Paid days</th><th class="n">OT hours</th></tr></thead><tbody>${rows.map(r => html`<tr><td>${r.e.name}</td>${r.c.map((s, i) => html`<td class="s-${s || 'x'}"><a href="#att/${ym}-${days[i]}">${s || '.'}</a></td>`)}<td class="n">${r.w.paid}</td><td class="n">${r.w.otH}</td></tr>`)}</tbody></table>` : html`<div class="empty">No employees in this month.</div>`}</div>`));
    $('[data-pr]', root).onclick = () => PE.PF.print('Attendance ' + D.month(ym));
    $('[data-csv]', root).onclick = () => U.saveCsv('Attendance ' + D.month(ym), ['Name'].concat(days, ['Paid days', 'OT hours']), rows.map(r => [r.e.name].concat(r.c, [r.w.paid, r.w.otH])));
  }

  function wages(root, ym) {
    ym = ym || D.today().slice(0, 7);
    const vid = 'wages-' + ym, posted = PE.get('voucher', vid), was = {}; if (posted) posted.rows.forEach(r => { was[r.emp] = r; });
    PE.App.head(root, 'Overtime and wages', '', html`<button class="btn" data-csv>${icon('save')}Excel (CSV)</button><button class="btn" data-pr>${icon('print')}Print</button>`);
    root.append(monthPick(ym, 'ot'));
    const rows = inMonth(ym).map(e => { const w = PE.wage(e.id, ym), adv = PE.advanceBalance(e.id, D.monthEnd(ym + '-01'), vid); const rec = was[e.id] ? was[e.id].recover : Math.max(0, Math.min(adv, w.gross)); return Object.assign(w, { adv, recover: Math.min(rec, w.gross) }); });
    if (!rows.length) { root.append(el(html`<div class="sheet"><div class="empty">No employees in this month.</div></div>`)); return; }
    const net = r => r2(r.gross - r.recover);
    const cols = [{ h: 'Employee', p: 'main', v: r => html`<button class="lk-btn" data-e="${r.emp}">${r.e.name}</button>` }, { h: 'Paid days', n: 1, p: 'x', v: r => html`<i class="ph">Paid days </i>${r.paid}` }, { h: 'Wages', n: 1, p: 'x', v: r => html`<i class="ph">Wages </i>${inr(r.wages)}` }, { h: 'OT hours', n: 1, p: 'x', v: r => html`<i class="ph">OT hours </i>${r.otH}` }, { h: 'OT rate', n: 1, p: 'x', v: r => html`<i class="ph">OT rate </i>${inr(r.otRate)}` }, { h: 'OT amount', n: 1, p: 'x', v: r => html`<i class="ph">OT amount </i>${inr(r.otAmt)}` }, { h: 'Gross', n: 1, p: 'x', v: r => html`<i class="ph">Gross </i>${inr(r.gross)}` }, { h: 'Advance due', n: 1, p: 'x', v: r => html`<i class="ph">Advance due </i>${inr(r.adv)}` }, { h: 'Cut advance', n: 1, p: 'x', v: r => html`<i class="ph">Cut advance </i>${numIn('rec', r.recover || '', { al: 'Advance to cut from ' + r.e.name })}` }, { h: 'To pay', n: 1, p: 'amt', v: r => html`<b data-net>${inr(net(r))}</b>` }];
    const tot = () => { const s = k => r2(rows.reduce((a, r) => a + (typeof k === 'function' ? k(r) : r[k]), 0)); return { wages: s('wages'), otH: s('otH'), otAmt: s('otAmt'), gross: s('gross'), recover: s('recover'), net: s(net) }; };
    const t0 = tot(), sheet = el(html`<div class="sheet wages">${PE.Reports.printHead('Overtime and wages', D.month(ym))}${table(cols, rows, { foot: ['Total', '', inr(t0.wages), t0.otH, '', inr(t0.otAmt), inr(t0.gross), '', html`<span data-tr></span>`, html`<span data-tn></span>`] })}</div>`); root.append(sheet);
    const changed = posted && (r2(posted.t.gross) !== r2(t0.gross));
    const bar = el(html`<section class="sheet pad post"><div><h3>${posted ? 'Wages are in your accounts' : 'Put these wages into your accounts'}</h3><p>${posted ? 'Entered on ' + D.show(posted.date) + ' for ₹' + inr(posted.t.gross, 0) + '.' + (changed ? ' Attendance has changed since, so update it.' : '') : 'This records salary as an expense, cuts the advances, and shows what is left to pay under Salary payable.'}</p></div><div class="row">${posted ? html`<button class="btn danger ghost" data-un>Take out</button>` : ''}<button class="btn ${posted && !changed ? '' : 'primary'}" data-post>${posted ? 'Update accounts' : 'Put in accounts'}</button>${posted ? html`<button class="btn primary" data-pay>Pay salaries</button>` : ''}</div></section>`); root.append(bar);
    const paint = () => { const t = tot(); const a = $('[data-tr]', sheet), b = $('[data-tn]', sheet); if (a) a.textContent = inr(t.recover); if (b) b.textContent = inr(t.net); }; paint();
    $$('[name=rec]', sheet).forEach((i, k) => { i.oninput = () => { const r = rows[k]; r.recover = Math.max(0, num(i.value)); const over = r.recover > r.adv || r.recover > r.gross; i.classList.toggle('odd', over); $$('[data-net]', sheet)[k].textContent = inr(net(r)); paint(); }; });
    $$('[data-e]', sheet).forEach(b => { b.onclick = () => detail(b.dataset.e, ym); });
    $('[data-post]', bar).onclick = async () => {
      const bad = rows.find(r => r.recover > r.adv + 0.004 || r.recover > r.gross + 0.004); if (bad) return toast('Advance cut for ' + bad.e.name + ' is more than the advance due or the gross pay.', true);
      const t = tot(); if (!t.gross) return toast('There are no wages in this month yet. Mark attendance first.', true);
      if (ym === D.today().slice(0, 7) && !posted && !await ask('The month is not over', 'Only days marked up to today are counted. You can update this again at month end.', 'Put in accounts')) return;
      const me = D.monthEnd(ym + '-01');
      await PE.DB.save({ _: 'voucher', id: vid, type: 'wages', month: ym, no: PE.prefixOf('wages') + '/' + ym, date: me > D.today() ? D.today() : me, at: Date.now(), rows: rows.map(r => ({ emp: r.emp, paid: r.paid, otH: r.otH, gross: r.gross, recover: r2(r.recover), net: net(r) })), t: { gross: t.gross, recover: t.recover, net: t.net } });
      toast('Wages for ' + D.month(ym) + ' are in your accounts'); PE.App.render();
    };
    const un = $('[data-un]', bar); if (un) un.onclick = async () => { if (!await ask('Take wages out of accounts?', 'The salary expense and advance cuts for ' + D.month(ym) + ' will be removed. Attendance stays.', 'Take out', { danger: 1 })) return; await PE.DB.save([], [['voucher', vid]]); PE.App.render(); };
    const pay = $('[data-pay]', bar); if (pay) pay.onclick = () => PE.App.go('v/payment/new?party=' + L.SALPAY + '&amount=' + Math.max(0, r2(-PE.bal(L.SALPAY))));
    $('[data-pr]', root).onclick = () => PE.PF.print('Wages ' + D.month(ym));
    $('[data-csv]', root).onclick = () => U.saveCsv('Wages ' + D.month(ym), ['Employee', 'Paid days', 'Wages', 'OT hours', 'OT rate', 'OT amount', 'Gross', 'Advance due', 'Cut advance', 'To pay'], rows.map(r => [r.e.name, r.paid, r.wages, r.otH, r.otRate, r.otAmt, r.gross, r.adv, r.recover, net(r)]));
  }
  function detail(emp, ym) {
    const e = PE.get('emp', emp), t = PE.get('etype', e.etype) || {}, w = PE.wage(emp, ym), rows = [];
    for (let i = 1; i <= D.daysInMonth(ym); i++) { const d = ym + '-' + PE.pad(i), a = PE.S.att.get(PE.attId(d, emp)); if (a && a.st) rows.push({ d, a, h: PE.hours(a, t) }); }
    dialog(e.name + ', ' + D.month(ym), html`<p class="lead">${t.name}. ${w.otH} overtime hours at ₹${inr(w.otRate)} an hour is ₹${inr(w.otAmt)}.</p>${table([{ h: 'Date', p: 'main', v: r => D.show(r.d) + ' ' + PE.DAYS[D.dow(r.d)].slice(0, 3) }, { h: 'Day', p: 'sub', v: r => ST[r.a.st] }, { h: 'In', p: 'sub2', v: r => r.a.in || '' }, { h: 'Out', v: r => r.a.out || '' }, { h: 'Worked', n: 1, p: 'side', v: r => r.h.done ? r.h.worked + ' h' : '' }, { h: 'Overtime', n: 1, p: 'amt', v: r => r.h.ot ? r.h.ot + ' h' : '' }], rows, { empty: 'No attendance marked in this month.' })}`);
  }
  PE.Payroll = { attendance, register, wages, day, staff };
})();
