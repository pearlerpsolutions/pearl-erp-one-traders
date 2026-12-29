/* db.js: keeps every record on this device in IndexedDB.
 * One store, one key per record. A save is a single transaction: all of it lands or none of it.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
(function () {
  'use strict';
  const PE = window.PE;
  const NAME = 'pearl-erp-traders', STORE = 'docs';
  let db = null;

  function open() {
    return new Promise((ok, bad) => {
      if (!window.indexedDB) return bad(new Error('This device cannot store data for the app.'));
      const rq = indexedDB.open(NAME, 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore(STORE, { keyPath: 'k' });
      rq.onsuccess = () => { db = rq.result; db.onversionchange = () => db.close(); ok(db); };
      rq.onerror = () => bad(rq.error);
      rq.onblocked = () => bad(new Error('The app is already open in another window. Close it and try again.'));
    });
  }
  function tx(work) {
    return new Promise((ok, bad) => {
      // "strict" waits for the disk, so a power cut does not lose a saved bill.
      let t; try { t = db.transaction(STORE, 'readwrite', { durability: 'strict' }); } catch (e) { return bad(e); }
      work(t.objectStore(STORE));
      t.oncomplete = () => ok(); t.onerror = () => bad(t.error); t.onabort = () => bad(t.error || new Error('Not saved'));
    });
  }
  const key = d => d._ + ':' + d.id;
  const strip = d => { const c = Object.assign({}, d); delete c.k; return c; };

  const DB = {
    async start() {
      await open();
      const docs = await new Promise((ok, bad) => { const r = db.transaction(STORE).objectStore(STORE).getAll(); r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); });
      PE.load(docs.map(strip));
    },
    /** Save records and remove others, together. del: [[kind, id], ...] */
    async save(docs, del) {
      docs = [].concat(docs || []); del = del || [];
      await tx(st => { docs.forEach(d => st.put(Object.assign({}, d, { k: key(d) }))); del.forEach(x => st.delete(x[0] + ':' + x[1])); });
      docs.forEach(d => PE.setLocal(d)); del.forEach(x => PE.delLocal(x[0], x[1]));
      if (DB.onsave) DB.onsave();
    },
    /** Replace everything (restore, or start fresh). */
    async replace(docs) {
      await tx(st => { st.clear(); docs.forEach(d => st.put(Object.assign({}, d, { k: key(d) }))); });
      PE.load(docs);
    },
    backup() {
      const docs = []; PE.KINDS.forEach(k => PE.S[k].forEach(d => docs.push(d)));
      return JSON.stringify({ app: 'pearl-erp-traders', v: 1, at: new Date().toISOString(), company: PE.company().name || '', docs });
    },
    /** Checks a backup file and says what is in it. */
    readBackup(text) {
      let b; try { b = JSON.parse(text); } catch (e) { throw new Error('This file is not a Pearl ERP One backup.'); }
      if (!b || b.app !== 'pearl-erp-traders' || !Array.isArray(b.docs)) throw new Error('This file is not a Pearl ERP One Traders backup.');
      if (b.v > 1) throw new Error('This backup is from a newer version of the app. Update the app first.');
      const docs = b.docs.filter(d => d && PE.KINDS.indexOf(d._) >= 0 && typeof d.id === 'string');
      if (!docs.some(d => d._ === 'meta' && d.id === 'company')) throw new Error('This backup has no company in it.');
      const n = k => docs.filter(d => d._ === k).length;
      return { docs, at: b.at, company: b.company, vouchers: n('voucher'), orders: n('order'), ledgers: n('ledger'), items: n('item'), emps: n('emp') };
    }
  };
  PE.DB = DB;
})();
