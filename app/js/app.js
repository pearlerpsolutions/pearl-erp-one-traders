/* app.js: menu, moving between pages, settings, backup and first start.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
(function () {
  'use strict';
  const PE = window.PE, U = PE.UI, { html, raw, el, set, $, $$, icon, toast, ask, tell, dialog, field, options } = U;
  const { D, num } = PE;
  const VERSION = '1.0.0';

  const MENU = [
    { id: 'home', name: 'Dashboard', ic: 'home' },
    { id: 'finance', name: 'Finance', ic: 'finance', parts: [['Create and alter', [['m/debtors', 'Debtors'], ['m/creditors', 'Creditors'], ['m/banks', 'Bank accounts'], ['m/heads', 'Other heads']]], ['Vouchers', [['v/purchase', 'Purchase'], ['v/sale', 'Sale'], ['v/cn', 'Credit note'], ['v/dn', 'Debit note'], ['v/journal', 'Journal'], ['v/contra', 'Contra'], ['v/payment', 'Payment'], ['v/receipt', 'Receipt']]]] },
    { id: 'inventory', name: 'Inventory', ic: 'inventory', parts: [['Create and alter', [['m/items', 'Items (SKU)'], ['m/units', 'Units of measure'], ['m/itemheads', 'Item heads']]], ['Vouchers', [['o/po', 'Purchase orders'], ['o/so', 'Sales orders'], ['o/ch', 'Challans']]]] },
    { id: 'payroll', name: 'Payroll', ic: 'payroll', parts: [['Create and alter', [['m/emps', 'Employees'], ['m/etypes', 'Types of employment']]], ['Vouchers', [['att', 'Attendance (in and out)'], ['ot', 'Overtime and wages'], ['v/advance', 'Advances']]]] },
    { id: 'reports', name: 'Reports', ic: 'reports' },
    { id: 'settings', name: 'Settings', ic: 'settings' }
  ];
  const NEW = [['Finance', [['v/sale', 'Sale', 'S'], ['v/purchase', 'Purchase', 'P'], ['v/receipt', 'Receipt', 'R'], ['v/payment', 'Payment', 'Y'], ['v/cn', 'Credit note'], ['v/dn', 'Debit note'], ['v/journal', 'Journal', 'J'], ['v/contra', 'Contra', 'O']]], ['Inventory', [['o/ch', 'Challan', 'C'], ['o/so', 'Sales order'], ['o/po', 'Purchase order']]], ['Payroll', [['att', 'Attendance', 'A'], ['v/advance', 'Staff advance']]]];
  const sectionOf = p => { const k = p.split('/').slice(0, 2).join('/').split('?')[0]; if (p.startsWith('register')) return 'payroll'; if (p.startsWith('r/')) return 'reports'; if (p.startsWith('item/')) return 'inventory'; if (p.startsWith('ledger/')) return 'finance'; for (const m of MENU) { if (m.id === k) return m.id; if (m.parts && m.parts.some(x => x[1].some(y => y[0] === k || y[0] === k.split('/')[0]))) return m.id; } return p.startsWith('print') ? 'finance' : 'home'; };
  const newOf = p => p === 'att' ? 'att' : p + '/new';

  const App = PE.App = {
    guard: null, saveKey: null, onresize: null, day: '', version: VERSION,
    go(p, replace) { if (location.hash === '#' + p) return App.render(); if (replace) location.replace('#' + p); else location.hash = p; },
    head(root, title, sub, btns, back) { root.append(el(html`<header class="ph">${back ? html`<a class="btn icon bk" href="#${back}" aria-label="Back">${icon('back')}</a>` : ''}<div class="pht"><h1>${title}</h1>${sub ? html`<p>${sub}</p>` : ''}</div><div class="phb">${btns || ''}</div></header>`)); document.title = title + ' | Pearl ERP One Traders'; },
    missing(root) { App.head(root, 'Not found', ''); root.append(el(html`<div class="sheet"><div class="empty">This entry is no longer there. It may have been deleted.</div></div>`)); },
    period, range, render, backup, restore
  };

  /* ---------- period, shared by all lists ---------- */
  let per = { k: 'month', a: '', b: '' };
  function range() {
    const t = D.today(), pm = D.addMonths(t.slice(0, 7), -1);
    switch (per.k) {
      case 'today': return [t, t]; case 'month': return [D.monthStart(t), D.monthEnd(t)]; case 'last': return [pm + '-01', D.monthEnd(pm + '-01')];
      case 'fy': return [D.fyStart(t), D.fyEnd(t)]; case 'lfy': { const e = D.add(D.fyStart(t), -1); return [D.fyStart(e), e]; } case 'all': return [PE.company().from || '2000-04-01', D.fyEnd(t)];
      default: return [per.a || D.monthStart(t), per.b || t];
    }
  }
  function period(on) {
    const n = el(html`<div class="period"><select aria-label="Period">${options([['today', 'Today'], ['month', 'This month'], ['last', 'Last month'], ['fy', 'This year (' + D.fy(D.today()) + ')'], ['lfy', 'Last year'], ['all', 'Since books started'], ['custom', 'Choose dates']], per.k)}</select><span class="cust" ${per.k === 'custom' ? '' : raw('hidden')}><input type="date" aria-label="From" value="${range()[0]}"> to <input type="date" aria-label="To" value="${range()[1]}"></span></div>`);
    const s = $('select', n), c = $('.cust', n), [a, b] = $$('input', n);
    s.onchange = () => { const r = range(); per.k = s.value; if (per.k === 'custom') { per.a = r[0]; per.b = r[1]; a.value = r[0]; b.value = r[1]; } c.hidden = per.k !== 'custom'; on(); };
    a.onchange = () => { if (a.value) { per.a = a.value; on(); } }; b.onchange = () => { if (b.value) { per.b = b.value; on(); } }; return n;
  }

  /* ---------- shell ---------- */
  function shell() {
    const co = PE.company();
    set(document.body, html`<div class="app"><nav class="side" aria-label="Main"><a class="brand" href="#home"><img src="img/logo.svg" alt="Pearl ERP One" width="96" height="52"><span>Traders Edition</span></a><div class="sidem">${MENU.map(m => m.parts ? html`<details data-m="${m.id}"><summary>${icon(m.ic)}<span>${m.name}</span>${icon('down', 'car')}</summary>${m.parts.map(p => html`<div class="grp"><b>${p[0]}</b>${p[1].map(x => html`<a href="#${x[0]}" data-p="${x[0]}">${x[1]}${x[0] === 'o/ch' ? html`<em data-badge></em>` : ''}</a>`)}</div>`)}</details>` : html`<a class="top" data-m="${m.id}" href="#${m.id}">${icon(m.ic)}<span>${m.name}</span></a>`)}</div></nav>
      <div class="main"><div class="bar"><b class="co">${co.name}</b><button class="find-b" data-find>${icon('search')}<span>Find a page, party, item or bill</span><kbd>Ctrl K</kbd></button><button class="btn primary new-b" data-newm>${icon('plus')}New entry</button></div>${co.demo ? html`<div class="demo"><span>This is sample data to look around with.</span><button class="btn small" data-own>Start my own books</button></div>` : ''}<main class="page" tabindex="-1"></main></div>
      <nav class="tabs" aria-label="Main">${[['home', 'Home', 'home'], ['finance', 'Finance', 'finance'], ['', '', ''], ['inventory', 'Inventory', 'inventory'], ['payroll', 'Payroll', 'payroll']].map(t => t[0] ? html`<a href="#${t[0]}" data-m="${t[0]}">${icon(t[2])}<span>${t[1]}</span></a>` : html`<button data-newm aria-label="New entry">${icon('plus')}</button>`)}</nav></div>`);
    $$('[data-newm]').forEach(b => { b.onclick = newMenu; }); $('[data-find]').onclick = finder;
    $$('.side details').forEach(d => { $('summary', d).onclick = () => $$('.side details').forEach(x => { if (x !== d) x.open = false; }); });
    const o = $('[data-own]'); if (o) o.onclick = async () => { if (await ask('Clear the sample data?', 'The sample company goes away and you set up your own.', 'Clear and start')) { await PE.DB.replace([]); location.hash = ''; welcome(); } };
  }
  function section(root, id) {
    const m = MENU.find(x => x.id === id); App.head(root, m.name, '');
    m.parts.forEach(p => root.append(el(html`<section class="sec"><h2>${p[0]}</h2><div class="menu tight">${p[1].map(x => html`<a href="#${x[0]}"><b>${x[1]}</b></a>`)}</div></section>`)));
    if (id === 'finance') root.append(el(html`<section class="sec phone-only"><h2>More</h2><div class="menu tight"><a href="#reports"><b>Reports</b></a><a href="#settings"><b>Settings</b></a></div></section>`));
  }
  function newMenu() {
    const pc = matchMedia('(hover:hover)').matches;
    const g = dialog('New entry', html`${NEW.map(s => html`<div class="nm"><h3>${s[0]}</h3><div>${s[1].map(x => html`<button type="button" class="btn" data-n="${x[0]}">${x[1]}${x[2] && pc ? html`<kbd>Alt ${x[2]}</kbd>` : ''}</button>`)}</div></div>`)}`);
    $$('[data-n]', g.d).forEach(b => { b.onclick = () => { g.close(); App.go(newOf(b.dataset.n)); }; });
  }
  function finder() {
    const all = [];
    MENU.forEach(m => { if (m.parts) m.parts.forEach(p => p[1].forEach(x => all.push([x[1], m.name, x[0]]))); else all.push([m.name, 'Page', m.id]); });
    PE.Reports.LIST.forEach(r => all.push([r[1], 'Report', 'r/' + r[0]])); NEW.forEach(s => s[1].forEach(x => all.push(['New ' + x[1].toLowerCase(), s[0], newOf(x[0])])));
    PE.list('ledger').forEach(l => all.push([l.name, PE.GROUPS[l.group].name, 'ledger/' + l.id, (l.phone || '') + ' ' + (l.gstin || '')])); PE.list('item').forEach(i => all.push([i.name, 'Item ' + (i.sku || ''), 'item/' + i.id]));
    const vs = PE.sorted().slice().reverse();
    const g = dialog('Find', html`<label class="find big">${icon('search')}<input type="search" placeholder="Page, party, item, bill number or amount" aria-label="Find"></label><div class="fr" role="listbox"></div>`, { cls: 'finder' }); let hits = [], hi = 0; const inp = $('input', g.d), box = $('.fr', g.d);
    const draw = () => {
      const q = inp.value.trim().toLowerCase(), ps = q.split(/\s+/);
      hits = q ? all.filter(x => ps.every(p => (x[0] + ' ' + x[1] + ' ' + (x[3] || '')).toLowerCase().indexOf(p) >= 0)).sort((a, b) => (b[0].toLowerCase().startsWith(q) ? 1 : 0) - (a[0].toLowerCase().startsWith(q) ? 1 : 0)).slice(0, 12) : [];
      if (q.length > 1) { for (const v of vs) { if (hits.length > 24) break; if ((v.no + ' ' + (v.ref || '')).toLowerCase().indexOf(q) >= 0 || (num(q) && Math.round(PE.vAmount(v)) === Math.round(num(q)))) hits.push([v.no, PE.VT[v.type].name + ', ' + PE.vParty(v) + ', ₹' + PE.inr(PE.vAmount(v), 0), v.type === 'wages' ? 'ot/' + v.month : 'v/' + v.type + '/' + v.id]); } PE.list('order').forEach(o => { if (hits.length < 25 && o.no.toLowerCase().indexOf(q) >= 0) hits.push([o.no, PE.OT[o.kind].name + ', ' + PE.lname(o.party), 'o/' + o.kind + '/' + o.id]); }); }
      hi = 0; set(box, q ? hits.length ? hits.map((h, i) => html`<button type="button" class="opt ${i ? '' : 'on'}" data-k="${i}"><span>${h[0]}</span><small>${h[1]}</small></button>`) : html`<p class="empty">Nothing found.</p>` : '');
    };
    const go = i => { const h = hits[i]; if (h) { g.close(); App.go(h[2]); } };
    inp.oninput = draw; inp.onkeydown = e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!hits.length) return; hi = (hi + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; $$('.opt', box).forEach((o, i) => { o.classList.toggle('on', i === hi); if (i === hi) o.scrollIntoView({ block: 'nearest' }); }); } else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); go(hi); } };
    box.onclick = e => { const b = e.target.closest('.opt'); if (b) go(+b.dataset.k); }; inp.focus();
  }

  /* ---------- pages ---------- */
  let shownHash = '';
  function render() {
    if (!PE.company().name) return welcome();
    const full = location.hash.slice(1) || 'home', [path, qs] = full.split('?'), p = path.split('/'), q = {}; (qs || '').split('&').forEach(x => { const [k, v] = x.split('='); if (k) q[k] = decodeURIComponent(v || ''); });
    shownHash = location.hash; App.guard = App.saveKey = App.onresize = null; $$('.tip').forEach(t => t.remove());
    const root = $('main.page'); root.innerHTML = '';
    const sec = sectionOf(path);
    $$('.side [data-m],.tabs [data-m]').forEach(a => a.classList.toggle('on', a.dataset.m === sec)); $$('.side details').forEach(d => { d.open = d.dataset.m === sec; });
    $$('.side [data-p]').forEach(a => a.classList.toggle('on', path === a.dataset.p || path.startsWith(a.dataset.p + '/')));
    const nb = PE.challansToBill().length, bd = $('[data-badge]'); if (bd) bd.textContent = nb || '';
    try {
      switch (p[0]) {
        case 'home': PE.Home.home(root); break;
        case 'finance': case 'inventory': case 'payroll': section(root, p[0]); break;
        case 'reports': PE.Reports.index(root); break; case 'settings': settings(root); break;
        case 'm': PE.Masters.M[p[1]] ? PE.Masters.listPage(root, p[1]) : App.missing(root); break;
        case 'v': case 'o': if (!(p[0] === 'v' ? PE.VT : PE.OT)[p[1]] || (p[1] === 'wages' && p[2])) App.missing(root); else if (!p[2]) PE.Entry.book(root, p[1]); else PE.Entry.open(root, p[1], p[2] === 'new' ? null : p[2], q); break;
        case 'att': PE.Payroll.attendance(root, p[1]); break; case 'register': PE.Payroll.register(root, p[1]); break; case 'ot': PE.Payroll.wages(root, p[1]); break;
        case 'r': PE.Reports.R[p[1]] ? PE.Reports.R[p[1]](root) : App.missing(root); break;
        case 'ledger': PE.Reports.ledger(root, p[1]); break; case 'item': PE.Reports.item(root, p[1]); break; case 'print': PE.Reports.printPage(root, p[1], p[2]); break;
        default: App.missing(root);
      }
    } catch (e) { console.error(e); root.append(el(html`<div class="sheet"><div class="empty">This page could not open. ${e.message}</div></div>`)); }
    window.scrollTo(0, 0); $('.main').scrollTop = 0;
  }
  let asking = false;
  window.addEventListener('hashchange', async () => {
    if (!$('main.page')) return;
    if (App.guard && App.guard() && location.hash !== shownHash) {
      const to = location.hash; history.replaceState(null, '', shownHash || '#home'); if (asking) return; asking = true;
      const leave = await ask('Leave without saving?', 'What you typed on this page will be lost.', 'Leave', { danger: 1, no: 'Stay' }); asking = false;
      if (leave) { App.guard = null; if (location.hash === to) render(); else location.hash = to; } return;
    }
    $$('dialog[open]').forEach(d => d.remove()); render();
  });
  document.addEventListener('click', e => { const t = e.target.closest('[data-go]'); if (t && !e.target.closest('a,button,input')) App.go(t.dataset.go); });
  document.addEventListener('keydown', e => {
    const dlg = $('dialog[open]');
    if (e.key === 'Enter' && e.target.dataset && e.target.dataset.go) return App.go(e.target.dataset.go);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!dlg && $('main.page')) finder(); }
    if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 's' || e.key === 'Enter')) { e.preventDefault(); const go = dlg && $('dialog[open]:last-of-type .go'); if (go) go.click(); else if (!dlg && App.saveKey) { if (document.activeElement) document.activeElement.blur(); App.saveKey(); } }
    if (e.altKey && !e.ctrlKey && !dlg && $('main.page')) { const k = e.key.toUpperCase(); if (k === 'N') { e.preventDefault(); newMenu(); } NEW.forEach(s => s[1].forEach(x => { if (x[2] === k) { e.preventDefault(); App.go(newOf(x[0])); } })); }
  });
  let rz; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => App.onresize && App.onresize(), 80); });
  // Small label on charts for mouse, finger and keyboard.
  const tip = e => { const t = e.target.closest && e.target.closest('[data-t]'); $$('.tip').forEach(x => x.remove()); if (!t) return; const b = t.getBoundingClientRect(), n = el(html`<div class="tip" role="tooltip">${t.dataset.t}</div>`); document.body.append(n); const w = n.offsetWidth; n.style.left = Math.max(8, Math.min(innerWidth - w - 8, b.left + b.width / 2 - w / 2)) + 'px'; n.style.top = Math.max(8, b.top - n.offsetHeight - 6) + 'px'; };
  document.addEventListener('pointerover', tip); document.addEventListener('focusin', tip); document.addEventListener('scroll', () => $$('.tip').forEach(x => x.remove()), true);
  // Android back button. Says "exit" when there is nowhere left to go back to.
  window.PearlBack = () => { const d = $$('dialog[open]').pop(); if (d) { d.dispatchEvent(new Event('cancel', { cancelable: true })); return 'ok'; } const h = location.hash.slice(1); if (!h || h === 'home' || !$('main.page')) return 'exit'; const b = $('.ph .bk'), s = ['finance', 'inventory', 'payroll', 'reports', 'settings'].indexOf(h) >= 0; location.hash = s ? 'home' : b ? b.getAttribute('href').slice(1) : sectionOf(h) === h ? 'home' : sectionOf(h); return 'ok'; };

  /* ---------- backup ---------- */
  const stamp = () => { const d = new Date(); return D.today() + ' ' + PE.pad(d.getHours()) + PE.pad(d.getMinutes()); };
  async function backup() {
    const r = await PE.PF.saveText('Pearl ERP One ' + U.cleanName(PE.company().name) + ' ' + stamp() + '.json', PE.DB.backup());
    if (r && r.ok) { await PE.DB.save({ _: 'meta', id: 'backup', at: D.today() }); toast('Backup saved to ' + (r.where || 'your device')); render(); } else if (r && r.where) toast('Backup not saved. ' + r.where, true);
  }
  async function restore() {
    let f; try { f = await PE.PF.pickText('.json,application/json'); } catch (e) { return toast(e.message, true); } if (!f) return;
    let b; try { b = PE.DB.readBackup(f.text); } catch (e) { return tell('Cannot use this file', e.message); }
    const has = PE.company().name && !PE.company().demo;
    if (!await ask('Restore ' + (b.company || 'this backup') + '?', 'Taken on ' + D.show((b.at || '').slice(0, 10)) + ', with ' + b.vouchers + ' vouchers. Orders and challans: ' + b.orders + '. Items: ' + b.items + '. Employees: ' + b.emps + '.' + (has ? ' It replaces everything now in the app. Entries made after that date will be lost.' : ''), 'Restore', { danger: has })) return;
    if (has && PE.PF.kind !== 'web') await PE.PF.autoBackup('Before restore ' + stamp() + '.json', PE.DB.backup()).catch(() => 0);
    try { await PE.DB.replace(b.docs); } catch (e) { return toast('Not restored. ' + e.message, true); }
    shell(); location.hash = 'home'; render(); toast('Restored ' + b.company);
  }
  /* A quiet copy to a folder outside the app, refreshed while you work. */
  let abT = 0, abLast = 0;
  function autoSoon() { if (PE.PF.kind === 'web' || PE.company().demo) return; clearTimeout(abT); abT = setTimeout(autoNow, Math.max(20000, abLast + 15 * 60000 - Date.now())); }
  async function autoNow() { clearTimeout(abT); if (!PE.company().name || PE.company().demo) return; abLast = Date.now(); try { await PE.PF.autoBackup('Auto ' + U.cleanName(PE.company().name) + ' ' + D.today() + '.json', PE.DB.backup()); } catch (e) { console.warn(e); } }
  window.PearlAutoBackup = autoNow;

  /* ---------- company details ---------- */
  const GST = [['regular', 'Registered (regular)'], ['composition', 'Registered (composition)'], ['none', 'Not registered']];
  function coFields(c) {
    return html`<div class="grid2">${field('Business name', html`<input name="name" value="${c.name || ''}" autocomplete="organization">`, { req: 1, cls: 'w2' })}${field('Address', html`<textarea name="address" rows="2">${c.address || ''}</textarea>`, { cls: 'w2' })}${field('State', html`<select name="state">${options([['', 'Choose state']].concat(PE.STATES.map(s => [s[0], s[1] + ' (' + s[0] + ')'])), c.state)}</select>`, { req: 1 })}${field('Phone', html`<input name="phone" type="tel" value="${c.phone || ''}">`)}${field('GST', html`<select name="gst">${options(GST, c.gst || 'regular')}</select>`)}${field('GSTIN', html`<input name="gstin" value="${c.gstin || ''}" style="text-transform:uppercase" autocomplete="off">`)}${field('Books start on', html`<input type="date" name="from" value="${c.from || D.fyStart(D.today())}">`, { req: 1, hint: 'Opening balances are as on this day' })}`;
  }
  const readForm = f => { const o = {}; $$('input,select,textarea', f).forEach(i => { if (i.name && i.type !== 'file') o[i.name] = i.type === 'checkbox' ? i.checked : i.value.trim(); }); if (o.gstin) o.gstin = o.gstin.toUpperCase(); return o; };
  function checkCo(o) {
    if (!o.name) return 'Fill in the business name.'; if (!o.state) return 'Choose the state. GST depends on it.'; if (!o.from) return 'Fill in the date books start on.';
    if (o.gst === 'none') o.gstin = ''; else if (o.gstin && !PE.gstinOk(o.gstin)) return 'This GSTIN does not pass the check digit. Look at it once more.'; else if (o.gstin && o.gstin.slice(0, 2) !== o.state) return 'The GSTIN starts with ' + o.gstin.slice(0, 2) + ', which is not the code of the state you chose.'; return '';
  }
  function welcome() {
    set(document.body, html`<div class="hello"><div class="hl"><img src="img/logo.svg" alt="Pearl ERP One" width="190" height="102"><p class="ed">Traders Edition</p><p>Bills, stock, dues and staff for a trading business, kept on this ${PE.PF.kind === 'android' ? 'phone' : 'device'}. It works without internet.</p></div><div class="hr"><form class="sheet pad" novalidate><h1>Set up your books</h1>${coFields({})}${field('Cash in hand on that day', html`<input name="cash" class="n" inputmode="decimal" placeholder="0">`)}</div><p class="err" role="alert" hidden></p><button class="btn primary go">Start my books</button></form><div class="alt"><button class="btn" data-demo>Look around with sample data</button><button class="btn" data-res>${icon('restore')}Restore a backup</button></div></div></div>`);
    document.title = 'Pearl ERP One Traders'; const f = $('form'), err = $('.err', f);
    f.classList.add('entry');
    f.onsubmit = async e => { e.preventDefault(); const o = readForm(f), bad = checkCo(o); err.hidden = !bad; err.textContent = bad; if (bad) return; const cash = num(o.cash); delete o.cash; const docs = PE.seedDocs(o); docs.find(d => d.id === PE.L.CASH && d._ === 'ledger').open = cash; try { await PE.DB.replace(docs); } catch (x) { err.hidden = false; err.textContent = 'Not saved. ' + x.message; return; } shell(); location.hash = 'home'; render(); };
    $('[name=gstin]', f).onchange = e => { const c = e.target.value.trim().slice(0, 2); if (PE.stateName(c)) $('[name=state]', f).value = c; };
    $('[data-demo]').onclick = async () => { await PE.DB.replace(PE.demoDocs()); shell(); location.hash = 'home'; render(); }; $('[data-res]').onclick = restore;
  }
  function settings(root) {
    const co = PE.company(); App.head(root, 'Settings', '');
    const f = el(html`<form class="entry" novalidate><section class="sheet pad"><h3>Business details</h3><p class="lead">These print on bills.</p>${coFields(co)}${field('Email', html`<input name="email" type="email" value="${co.email || ''}">`)}${field('Jurisdiction', html`<input name="juris" value="${co.juris || ''}" placeholder="City and state">`)}${field('Terms printed on bills', html`<textarea name="terms" rows="4" placeholder="One term on each line">${co.terms || ''}</textarea>`, { cls: 'w2' })}<div class="f w2"><span>Logo on bills</span><div class="row logo-r"></div></div></div></section>
      <section class="sheet pad"><h3>Numbering</h3><p class="lead">Each number reads prefix, serial, year, such as ${PE.prefixOf('sale')}/1/${D.fy(D.today())}. To carry on an old series, type the number you want on the first bill. The next ones follow it.</p><div class="grid4">${Object.keys(PE.VT).filter(k => k !== 'wages').concat(Object.keys(PE.OT)).map(k => field((PE.VT[k] || PE.OT[k]).name, html`<input name="px_${k}" value="${PE.prefixOf(k)}" maxlength="8">`))}</div></section><p class="err" role="alert" hidden></p><button class="btn primary go">Save settings</button></form>`);
    root.append(f); const lr = $('.logo-r', f); let logo = (PE.get('meta', 'logo') || {}).data || '';
    const drawLogo = () => { set(lr, html`${logo ? raw('<img class="logo-p" src="' + U.esc(logo) + '" alt="Your logo">') : ''}<button type="button" class="btn small" data-l>${logo ? 'Change logo' : 'Add logo'}</button>${logo ? html`<button type="button" class="btn small" data-lx>Remove</button>` : ''}`); $('[data-l]', lr).onclick = pickLogo; const x = $('[data-lx]', lr); if (x) x.onclick = () => { logo = ''; drawLogo(); }; };
    const pickLogo = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*'; i.onchange = () => { const file = i.files[0]; if (!file) return; const im = new Image(), u = URL.createObjectURL(file); im.onload = () => { const k = Math.min(1, 400 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); logo = c.toDataURL('image/png'); URL.revokeObjectURL(u); drawLogo(); }; im.onerror = () => toast('This picture could not be opened.', true); im.src = u; }; i.click(); }; drawLogo();
    f.onsubmit = async e => {
      e.preventDefault(); const o = readForm(f), er = $('.err', f), prefix = {}; Object.keys(o).forEach(k => { if (k.startsWith('px_')) { prefix[k.slice(3)] = o[k].replace(/[\/\s]+/g, '') || (PE.VT[k.slice(3)] || PE.OT[k.slice(3)]).prefix; delete o[k]; } });
      let bad = checkCo(o); const early = PE.sorted()[0]; if (!bad && early && early.date < o.from) bad = 'There are entries from ' + D.show(early.date) + '. Books cannot start after that.'; er.hidden = !bad; er.textContent = bad; if (bad) return;
      await PE.DB.save([Object.assign({}, co, o, { prefix }), { _: 'meta', id: 'logo', data: logo }]); shell(); render(); toast('Saved settings');
    };
    const b = el(html`<section class="sheet pad"><h3>Backup</h3><p class="lead">${PE.PF.backupPlace ? 'The app also keeps a copy for each day you work, in ' + PE.PF.backupPlace + '.' : 'Save a backup often. Clearing browser data removes your books.'} To move to another device, create a backup here and restore it there. The phone and the PC each keep their own books, so make entries on one of them only.</p><div class="row"><button class="btn" data-b>${icon('save')}Create backup</button><button class="btn" data-r>${icon('restore')}Restore</button>${PE.PF.openBackups ? html`<button class="btn" data-o>Open backup folder</button>` : ''}</div></section>`); root.append(b);
    $('[data-b]', b).onclick = backup; $('[data-r]', b).onclick = restore; const o2 = $('[data-o]', b); if (o2) o2.onclick = PE.PF.openBackups;
    const a = el(html`<section class="sheet pad"><h3>About</h3><p class="lead">Pearl ERP One Traders ${VERSION}, by Pearl ERP Solutions. Free and open source under the GNU General Public License, version 3 or later. The source code is at github.com/pearlerpsolutions/pearl-erp-one-traders. It comes with no warranty. The fonts Manrope and Anek are under the SIL Open Font License.</p><p class="lead">Your data never leaves this device unless you share a backup.</p><button class="btn danger ghost" data-w>Delete all data and start again</button></section>`); root.append(a);
    $('[data-w]', a).onclick = async () => {
      const g = dialog('Delete all data', html`<p class="lead">Every bill, party, item and attendance entry on this device will be deleted. Create a backup first if you may need them. Type DELETE to go on.</p>${field('Type DELETE', html`<input name="d" autocomplete="off">`)}`, { cls: 'small' });
      set(g.foot, html`<button type="submit" class="btn danger go" disabled>Delete everything</button>`); const i = $('[name=d]', g.d), s = $('[type=submit]', g.d); i.oninput = () => { s.disabled = i.value.trim() !== 'DELETE'; }; i.focus();
      g.form.onsubmit = async e => { e.preventDefault(); if (s.disabled) return; g.close(); await PE.DB.replace([]); location.hash = ''; welcome(); };
    };
  }

  /* ---------- start ---------- */
  (async function () {
    if (window.PearlTooOld) return;
    try { await PE.DB.start(); } catch (e) { set(document.body, html`<div class="hello"><div class="hr"><section class="sheet pad"><h1>The app could not open its data</h1><p class="lead">${e && e.message || e}</p></section></div></div>`); return; }
    PE.DB.onsave = autoSoon;
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => 0);
    if (!PE.company().name) return welcome(); shell(); render();
  })();
})();
