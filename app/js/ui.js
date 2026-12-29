/* ui.js: the small set of screen parts every page is built from.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
(function () {
  'use strict';
  const PE = window.PE;

  /* html`...` escapes everything put into it, so a name like <b>A</b> is shown as typed. */
  function Raw(s) { this.s = s; }
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const put = v => v instanceof Raw ? v.s : Array.isArray(v) ? v.map(put).join('') : v === false || v == null ? '' : esc(v);
  const html = (st, ...vals) => new Raw(st.reduce((a, s, i) => a + put(vals[i - 1]) + s));
  const raw = s => new Raw(s);
  function el(r) { const t = document.createElement('template'); t.innerHTML = put(r).trim(); return t.content.firstElementChild; }
  const set = (node, r) => { node.innerHTML = put(r); return node; };
  const $ = (s, n) => (n || document).querySelector(s);
  const $$ = (s, n) => Array.from((n || document).querySelectorAll(s));

  const IC = {
    home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 9.8V20h13V9.8"/><path d="M10 20v-6h4v6"/>',
    finance: '<path d="M4 6.5h13.5A2.5 2.5 0 0 1 20 9v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18V6.5Zm0 0A2 2 0 0 1 6 4.5h10"/><circle cx="16" cy="13.3" r="1.1"/>',
    inventory: '<path d="m12 3 8 4.2v9.6L12 21l-8-4.2V7.2L12 3Z"/><path d="m4.3 7.3 7.7 4 7.7-4M12 11.3V21"/>',
    payroll: '<circle cx="9" cy="8" r="3.4"/><path d="M3 20c.4-4 2.7-6 6-6s5.600 2 6 6"/><path d="M15.500 5.200a3.200 3.200 0 0 1 0 5.800M17.500 14.500c2 .8 3.200 2.600 3.500 5.500"/>',
    reports: '<path d="M5 20V10M12 20V4M19 20v-7"/>',
    settings: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', search: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>',
    x: '<path d="m6 6 12 12M18 6 6 18"/>', back: '<path d="m14.500 5-7 7 7 7"/>', next: '<path d="m9.500 5 7 7-7 7"/>', down: '<path d="m6 9 6 6 6-6"/>',
    print: '<path d="M7 9V4h10v5M7 17H4.500V9.500h15V17H17"/><path d="M7 14h10v6H7z"/>', trash: '<path d="M4 7h16M9.500 7V4.500h5V7M6.500 7l.8 13h9.400l.8-13"/>',
    save: '<path d="M12 4v11M7.500 10.500 12 15l4.500-4.500M4.500 19.500h15"/>', restore: '<path d="M12 15V4M7.500 8.500 12 4l4.500 4.500M4.500 19.500h15"/>',
    check: '<path d="m5 12.500 4.500 4.500L19 7.500"/>', warn: '<path d="M12 4 2.800 19.500h18.400L12 4Z"/><path d="M12 10v4.500M12 17v.2"/>', file: '<path d="M6 3.500h8l4 4v13H6z"/><path d="M14 3.500v4h4"/>'
  };
  const icon = (n, c) => raw('<svg class="ic ' + (c || '') + '" viewBox="0 0 24 24" aria-hidden="true">' + IC[n] + '</svg>');

  /* ---------- messages ---------- */
  function toast(msg, bad) {
    $$('.toast').forEach(t => t.remove());
    const t = el(html`<div class="toast ${bad ? 'bad' : ''}" role="status">${icon(bad ? 'warn' : 'check')}<span>${msg}</span></div>`);
    ($$('dialog[open]').pop() || document.body).appendChild(t);
    setTimeout(() => t.remove(), bad ? 6000 : 3200);
  }
  function dialog(title, body, o) {
    o = o || {};
    const d = el(html`<dialog class="dlg ${o.cls || ''}"><form method="dialog" novalidate><header><h2>${title}</h2><button type="button" class="btn icon" data-x aria-label="Close">${icon('x')}</button></header><div class="dlg-body"></div><footer></footer></form></dialog>`);
    const b = $('.dlg-body', d); if (body instanceof Raw) set(b, body); else if (body) b.appendChild(body);
    document.body.appendChild(d);
    const close = v => { d.close(); d.remove(); if (o.done) o.done(v); };
    d.addEventListener('cancel', e => { e.preventDefault(); close(null); });
    $('[data-x]', d).onclick = () => close(null);
    d.showModal();
    return { d, body: b, foot: $('footer', d), form: $('form', d), close };
  }
  function ask(title, text, yes, o) {
    o = o || {};
    return new Promise(res => {
      const g = dialog(title, html`<p class="lead">${text}</p>`, { cls: 'small', done: v => res(!!v) });
      set(g.foot, html`<button type="button" class="btn" data-n>${o.no || 'Cancel'}</button><button type="submit" class="btn ${o.danger ? 'danger' : 'primary'}">${yes || 'Yes'}</button>`);
      $('[data-n]', g.d).onclick = () => g.close(null);
      g.form.onsubmit = e => { e.preventDefault(); g.close(true); };
      $('[type=submit]', g.d).focus();
    });
  }
  const tell = (title, text) => new Promise(res => {
    const g = dialog(title, html`<p class="lead">${text}</p>`, { cls: 'small', done: res });
    set(g.foot, html`<button type="submit" class="btn primary">OK</button>`); g.form.onsubmit = e => { e.preventDefault(); g.close(); };
  });

  /* ---------- pick from a list by typing ---------- */
  let seq = 0;
  /** o: {value, items(): [{id,label,sub,search}], onpick(id), create: {text, run(typed) -> Promise<id>}, placeholder, label} */
  function combo(o) {
    const id = 'c' + (++seq);
    const n = el(html`<div class="combo"><input id="${o.id || id}" type="text" role="combobox" aria-expanded="false" aria-controls="${id}l" autocomplete="off" autocapitalize="words" spellcheck="false" placeholder="${o.placeholder || 'Type to search'}" aria-label="${o.label || ''}">${icon('down')}<div class="combo-list" id="${id}l" role="listbox" hidden></div></div>`);
    const inp = $('input', n), box = $('.combo-list', n);
    let val = o.value || '', hi = 0, shown = [], typed = false;
    const label = v => { const f = o.items().find(i => i.id === v); return f ? f.label : ''; };
    const sync = () => { inp.value = label(val); typed = false; };
    function draw() {
      const q = typed ? inp.value.trim().toLowerCase() : '', parts = q.split(/\s+/);
      shown = o.items().filter(i => !q || parts.every(p => (i.label + ' ' + (i.sub || '') + ' ' + (i.search || '')).toLowerCase().indexOf(p) >= 0)).slice(0, 60);
      if (q) shown.sort((a, b) => (b.label.toLowerCase().startsWith(q) ? 1 : 0) - (a.label.toLowerCase().startsWith(q) ? 1 : 0));
      if (o.create) shown.push({ id: '+', label: q ? o.create.text + ' "' + inp.value.trim() + '"' : o.create.text, add: true });
      hi = typed || !val ? 0 : Math.max(0, shown.findIndex(i => i.id === val));
      set(box, shown.length ? shown.map((i, k) => html`<div class="opt ${k === hi ? 'on' : ''} ${i.add ? 'add' : ''}" role="option" data-k="${k}">${i.add ? icon('plus') : ''}<span>${i.label}</span>${i.sub ? html`<small>${i.sub}</small>` : ''}</div>`) : html`<div class="none">Nothing found</div>`);
      box.hidden = false; inp.setAttribute('aria-expanded', 'true'); reveal();
    }
    const reveal = () => { const a = $('.on', box); if (a) box.scrollTop = Math.max(0, a.offsetTop - 80); };
    const shut = () => { box.hidden = true; inp.setAttribute('aria-expanded', 'false'); };
    async function pick(k, move) {
      const i = shown[k]; if (!i) return;
      if (i.add) {
        const t = typed ? inp.value.trim() : ''; shut();
        const nid = await o.create.run(t); if (!nid) { sync(); return; }
        val = nid;
      } else val = i.id;
      sync(); shut(); if (o.onpick) o.onpick(val); if (move) focusNext(inp);
    }
    inp.onfocus = () => { inp.select(); };
    inp.onclick = () => { if (box.hidden) { typed = false; draw(); } };
    inp.oninput = () => { typed = true; draw(); };
    inp.onkeydown = e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); if (box.hidden) return draw();
        hi = (hi + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % shown.length;
        $$('.opt', box).forEach((x, k) => x.classList.toggle('on', k === hi)); reveal();
      } else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (!box.hidden) pick(hi, true); else if (!val) { if (!(o.onblank && o.onblank())) draw(); } else focusNext(inp); }
      else if (e.key === 'Escape' && !box.hidden) { e.preventDefault(); e.stopPropagation(); sync(); shut(); }
      else if (e.key === 'Tab' && !box.hidden && typed && inp.value.trim() && !shown[hi].add) pick(hi);
    };
    box.onpointerdown = e => e.preventDefault();
    box.onclick = e => { const t = e.target.closest('.opt'); if (t) pick(+t.dataset.k); };
    inp.onblur = () => { setTimeout(() => { shut(); if (typed && !inp.value.trim() && !o.required) { val = ''; if (o.onpick) o.onpick(''); } sync(); }, 120); };
    n.get = () => val; n.put = v => { val = v || ''; sync(); }; n.input = inp;
    sync(); return n;
  }
  /** Enter moves to the next box, the way people key in bills. */
  function focusNext(from) {
    const scope = from.closest('dialog,.entry') || document;
    const all = $$('input:not([type=hidden]):not([disabled]):not([type=checkbox]):not([type=radio]),select:not([disabled]),textarea,button.go', scope).filter(x => x.offsetParent !== null && !x.closest('.skip-enter'));
    const k = all.indexOf(from); if (k >= 0 && all[k + 1]) { all[k + 1].focus(); if (all[k + 1].select && all[k + 1].type !== 'date') try { all[k + 1].select(); } catch (e) { /* number boxes */ } }
  }
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.defaultPrevented || e.ctrlKey || e.altKey) return;
    const t = e.target;
    if (!t.matches || !t.matches('.entry input, .entry select, dialog input, dialog select') || t.type === 'checkbox' || t.type === 'radio') return;
    e.preventDefault(); focusNext(t);
  });

  /* ---------- form fields ---------- */
  const field = (label, control, o) => { o = o || {}; return html`<label class="f ${o.cls || ''}"><span>${label}${o.req ? html`<i title="Needed">*</i>` : ''}</span>${control}${o.hint ? html`<small>${o.hint}</small>` : ''}</label>`; };
  const options = (list, v) => list.map(x => html`<option value="${x[0]}" ${String(x[0]) === String(v == null ? '' : v) ? raw('selected') : ''}>${x[1]}</option>`);
  const numIn = (name, v, o) => { o = o || {}; return html`<input type="text" inputmode="decimal" class="n" name="${name}" value="${v || v === 0 ? v : ''}" placeholder="${o.ph || '0'}" ${o.dis ? raw('disabled') : ''} ${o.al ? raw('aria-label="' + esc(o.al) + '"') : ''}>`; };

  /**
   * A list that is a table on a PC and two-line rows on a phone.
   * cols: {h, v(row), n: number, p: 'main' | 'sub' | 'amt' | 'side' | 'sub2' | 'no'}  ('no' leaves it out on a phone)
   */
  function table(cols, rows, o) {
    o = o || {};
    if (!rows.length) return html`<div class="empty">${o.empty || 'Nothing here yet.'}</div>`;
    return html`<table class="tb ${o.wide ? 'wide' : 'flow'}"><thead><tr>${cols.map(c => html`<th class="${c.n ? 'n' : ''}">${c.h}</th>`)}</tr></thead><tbody>${rows.map(r => html`<tr ${o.link && o.link(r) ? raw('data-go="' + esc(o.link(r)) + '" tabindex="0"') : ''} class="${o.cls ? o.cls(r) : ''}">${cols.map(c => html`<td class="${c.n ? 'n' : ''} p-${c.p || 'no'}">${c.v(r)}</td>`)}</tr>`)}</tbody>${o.foot ? html`<tfoot><tr>${cols.map((c, i) => html`<td class="${c.n ? 'n' : ''} p-${c.p || 'no'}">${o.foot[i]}</td>`)}</tr></tfoot>` : ''}</table>`;
  }
  const drcr = a => a === 0 ? '0.00' : PE.inr(Math.abs(a)) + (a > 0 ? ' Dr' : ' Cr');
  const chip = (t, c) => html`<span class="chip ${c || ''}">${t}</span>`;
  const seg = (name, opts, v) => html`<div class="seg" role="radiogroup">${opts.map(x => html`<label><input type="radio" name="${name}" value="${x[0]}" ${x[0] === v ? raw('checked') : ''}><span>${x[1]}</span></label>`)}</div>`;

  function csv(head, rows) {
    const c = x => { x = String(x == null ? '' : x); if (/^[=+@]/.test(x) || (/^-/.test(x) && isNaN(x))) x = "'" + x; return /[",\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
    return '\ufeff' + [head].concat(rows).map(r => r.map(c).join(',')).join('\r\n');
  }
  const cleanName = s => String(s).replace(/[^\w\u0900-\u097f -]+/g, ' ').replace(/\s+/g, ' ').trim();
  async function saveCsv(name, head, rows) {
    const r = await PE.PF.saveText(cleanName(name) + '.csv', csv(head, rows), 'text/csv');
    if (r && r.ok) toast('Saved to ' + (r.where || 'your device'));
  }

  PE.UI = { html, raw, el, set, put, esc, $, $$, icon, toast, dialog, ask, tell, combo, focusNext, field, options, numIn, table, drcr, chip, seg, saveCsv, cleanName };
})();
