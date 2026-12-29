/* platform.js: the few things that differ between Windows, Android and a plain browser:
 * saving a file, printing, and the automatic daily backup.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
(function () {
  'use strict';
  const PE = window.PE;
  const desk = window.PearlDesk, droid = window.PearlNative;
  const waiting = {}; let n = 0;
  // Android answers through here.
  window.PearlReply = (id, ok, info) => { const w = waiting[id]; delete waiting[id]; if (w) w({ ok, where: info }); };
  const ask = send => new Promise(res => { const id = 'r' + (++n); waiting[id] = res; send(id); });
  function feed(text) { droid.begin(); for (let i = 0; i < text.length; i += 200000) droid.append(text.slice(i, i + 200000)); }

  const PF = {
    kind: desk ? 'desktop' : droid ? 'android' : 'web',
    /** Ask where to save, then save. Gives {ok, where}. */
    async saveText(name, text, mime) {
      if (desk) return desk.saveFile(name, text);
      if (droid) { feed(text); return ask(id => droid.save(id, name, mime || 'application/json')); }
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: mime || 'application/json' }));
      a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      return { ok: true, where: 'your Downloads folder' };
    },
    /** Quiet copy kept once a day in a folder outside the app. */
    async autoBackup(name, text) {
      if (desk) return desk.autoBackup(name, text);
      if (droid) { feed(text); return ask(id => droid.autoBackup(id, name)); }
      return { ok: false };
    },
    pickText(accept) {
      return new Promise((ok, bad) => {
        const i = document.createElement('input'); i.type = 'file'; if (accept && !droid) i.accept = accept; i.style.display = 'none';
        i.onchange = () => { const f = i.files[0]; i.remove(); if (!f) return ok(null); const r = new FileReader(); r.onload = () => ok({ name: f.name, text: r.result }); r.onerror = () => bad(new Error('The file could not be read.')); r.readAsText(f); };
        document.body.appendChild(i); i.click();
      });
    },
    print(title) {
      const old = document.title; document.title = title || old;
      if (droid) { droid.print(title); setTimeout(() => { document.title = old; }, 1500); return; }
      window.print(); setTimeout(() => { document.title = old; }, 500);
    },
    /** Where the daily copies go, in words for the settings page. */
    backupPlace: desk ? 'the folder "Pearl ERP One Backups" inside Documents' : droid ? droid.backupPlace() : '',
    canPdf: !!desk,
    savePdf: name => desk.savePdf(name),
    openBackups: desk ? () => desk.openBackups() : null
  };
  PE.PF = PF;
})();
