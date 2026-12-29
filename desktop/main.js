/* Windows app. It only opens the files in /app and saves backups and PDFs.
 * Every network request is refused, so the app cannot send data anywhere.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
'use strict';
const { app, BrowserWindow, Menu, dialog, ipcMain, session, shell } = require('electron');
const path = require('path'), fs = require('fs');

app.commandLine.appendSwitch('lang', 'en-IN'); // dates read day, month, year
// No name can be looked up and nothing runs in the background, so the app has no way out to the internet.
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND');
app.commandLine.appendSwitch('disable-background-networking'); app.commandLine.appendSwitch('disable-component-update');
app.setPath('userData', path.join(app.getPath('appData'), 'Pearl ERP One Traders'));
if (!app.requestSingleInstanceLock()) app.quit();

const page = fs.existsSync(path.join(__dirname, 'app')) ? path.join(__dirname, 'app', 'index.html') : path.join(__dirname, '..', 'app', 'index.html');
const backups = () => path.join(app.getPath('documents'), 'Pearl ERP One Backups');
let win = null;

function write(file, data) { // write beside, then swap, so a power cut never leaves half a file
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const t = file + '.part', fd = fs.openSync(t, 'w');
  try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(t, file);
}
const safe = n => path.basename(String(n)).replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').trim() || 'file';
async function saveAs(name, data, filters) {
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), safe(name)), filters });
  if (r.canceled || !r.filePath) return { ok: false };
  write(r.filePath, data); return { ok: true, where: r.filePath };
}
const guard = fn => async (e, ...a) => { try { return await fn(...a); } catch (x) { return { ok: false, where: x.message, error: x.message }; } };

ipcMain.handle('save-file', guard((name, text) => { const ext = path.extname(name).slice(1) || 'json'; return saveAs(name, text, [{ name: ext.toUpperCase() + ' file', extensions: [ext] }]); }));
ipcMain.handle('save-pdf', guard(async name => saveAs(name, await win.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true, pageSize: 'A4' }), [{ name: 'PDF', extensions: ['pdf'] }])));
ipcMain.handle('auto-backup', guard((name, text) => {
  const dir = backups(); write(path.join(dir, safe(name)), text);
  const old = fs.readdirSync(dir).filter(f => /^Auto .*\d{4}-\d\d-\d\d\.json$/.test(f)).sort((a, b) => a.slice(-15) < b.slice(-15) ? 1 : -1).slice(30); // keep 30 days of work
  old.forEach(f => fs.unlinkSync(path.join(dir, f))); return { ok: true, where: dir };
}));
ipcMain.handle('open-backups', guard(async () => { fs.mkdirSync(backups(), { recursive: true }); await shell.openPath(backups()); return { ok: true }; }));

function open() {
  win = new BrowserWindow({
    width: 1320, height: 840, minWidth: 380, minHeight: 560, show: false, backgroundColor: '#f3f1f5', title: 'Pearl ERP One Traders', icon: path.join(path.dirname(page), 'img', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false }
  });
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.on('context-menu', (e, p) => { if (p.isEditable || p.selectionText) Menu.buildFromTemplate(p.isEditable ? [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { type: 'separator' }, { role: 'selectAll' }] : [{ role: 'copy' }]).popup(); });
  win.webContents.on('before-input-event', (e, i) => { // Ctrl with + - 0 changes the size of everything
    if (i.type !== 'keyDown' || !i.control) return; const w = win.webContents, z = w.getZoomLevel();
    if (i.key === '+' || i.key === '=') { w.setZoomLevel(Math.min(4, z + 0.5)); e.preventDefault(); } else if (i.key === '-') { w.setZoomLevel(Math.max(-3, z - 0.5)); e.preventDefault(); } else if (i.key === '0') { w.setZoomLevel(0); e.preventDefault(); }
  });
  let closing = false;
  win.on('close', e => { // take the day's copy before leaving
    if (closing) return; e.preventDefault(); closing = true;
    const done = () => { if (win) win.destroy(); }; const t = setTimeout(done, 5000);
    win.webContents.executeJavaScript('window.PearlAutoBackup && window.PearlAutoBackup()').catch(() => 0).then(() => { clearTimeout(t); done(); });
  });
  win.on('closed', () => { win = null; });
  win.loadFile(page);
}
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  session.defaultSession.setSpellCheckerEnabled(false);
  session.defaultSession.setProxy({ mode: 'fixed_servers', proxyRules: '127.0.0.1:9' });
  session.defaultSession.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|data|blob|devtools|chrome-extension):/.test(d.url) }));
  session.defaultSession.setPermissionRequestHandler((w, p, cb) => cb(p === 'persistent-storage'));
  open();
});
app.on('window-all-closed', () => app.quit());
