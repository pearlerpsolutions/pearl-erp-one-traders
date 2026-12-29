/* Installs the setup file on real Windows and works the app the way a person does.
 * Run: node test/windows.mjs path\to\setup.exe      (needs: npm install --no-save playwright-core)
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
import { chromium } from 'playwright-core';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert/strict';
const setup = path.resolve(process.argv[2]), name = 'Pearl ERP One Traders', pics = path.resolve('shots'); fs.mkdirSync(pics, { recursive: true });
const dir = path.join(process.env.LOCALAPPDATA, 'Programs', name), exe = path.join(dir, name + '.exe'), docs = path.join(process.env.USERPROFILE, 'Documents');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ps = s => execFileSync('powershell', ['-NoProfile', '-Command', s], { encoding: 'utf8' }).trim();
const shot = f => { try { ps(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object System.Drawing.Bitmap $b.Width,$b.Height; [System.Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size); $i.Save('${path.join(pics, f)}')`); } catch (e) { console.log('no picture', f); } };
const keys = k => ps(`Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${k}')`);
const until = async (what, fn, ms = 30000) => { const t = Date.now(); for (;;) { let r; try { r = await fn(); } catch (e) { r = null; } if (r) return r; if (Date.now() - t > ms) { shot('failed.png'); throw new Error('Waited too long for: ' + what); } await sleep(400); } };
const running = () => ps(`(Get-Process | Where-Object { $_.Path -eq '${exe}' } | Measure-Object).Count`) !== '0';
async function start() {
  spawn(exe, ['--remote-debugging-port=9333'], { detached: true, stdio: 'ignore' }).unref();
  const b = await until('the app to answer', () => chromium.connectOverCDP('http://127.0.0.1:9333', { timeout: 3000 })), p = await until('its page', () => b.contexts()[0].pages()[0]); p.setDefaultTimeout(15000); return { b, p };
}
async function close(b) { await b.close().catch(() => 0); ps(`Get-Process | Where-Object { $_.Path -eq '${exe}' -and $_.MainWindowHandle -ne 0 } | ForEach-Object { [void]$_.CloseMainWindow() }`); await until('the app to close', () => !running()); }
const step = t => console.log('ok  ' + t);

execFileSync(setup, ['/S']); assert.ok(fs.existsSync(exe)); assert.ok(fs.existsSync(path.join(process.env.USERPROFILE, 'Desktop', name + '.lnk'))); step('installs without an administrator password, with a desktop shortcut');
let { b, p } = await start(); await p.waitForSelector('.hello'); await sleep(1500); shot('1-first-start.png');
await p.fill('[name=name]', 'Windows Test'); await p.selectOption('[name=state]', '05'); await p.fill('[name=cash]', '5000'); await p.click('text=Start my books'); await p.waitForSelector('.dash'); assert.equal(await p.evaluate(() => PE.PF.kind), 'desktop'); step('opens and sets up a company');
assert.equal(await p.evaluate(() => fetch('https://github.com').then(() => 'open', () => 'blocked')), 'blocked'); step('has no way to the internet');
await p.evaluate(async () => { const d = PE.demoDocs(); d.find(x => x.id === 'company').demo = false; await PE.DB.replace(d); }); await p.reload(); await p.waitForSelector('.dash'); await sleep(800); shot('2-dashboard.png');
const count = await p.evaluate(() => PE.list('voucher').length);
const saved = async (press, ext) => { const had = new Set(fs.readdirSync(docs)); await p.click(press); await sleep(3500); shot('save-' + ext + '.png'); keys('{ENTER}'); const f = await until('the saved ' + ext, () => fs.readdirSync(docs).find(x => !had.has(x) && x.endsWith('.' + ext) && fs.statSync(path.join(docs, x)).size > 1000)); await p.waitForSelector('.toast'); return path.join(docs, f); };
const bk = await saved('[data-b]', 'json'); assert.equal(JSON.parse(fs.readFileSync(bk, 'utf8')).docs.filter(d => d._ === 'voucher').length, count); step('Create backup saves a full copy: ' + path.basename(bk));
await p.evaluate(() => { location.hash = 'print/voucher/' + PE.sorted().filter(v => v.type === 'sale' && !v.cash).pop().id; }); await p.waitForSelector('.paper'); await sleep(4000);
const pdf = await saved('[data-pdf]', 'pdf'); assert.equal(fs.readFileSync(pdf).subarray(0, 4).toString(), '%PDF'); step('Save PDF works: ' + path.basename(pdf));
await Promise.race([p.click('[data-pr]', { noWaitAfter: true }).catch(() => 0), sleep(5000)]); await sleep(2500); shot('3-print.png'); keys('{ESC}'); await sleep(1500); step('Print pressed (see picture 3-print)');
await close(b); const auto = path.join(docs, 'Pearl ERP One Backups'); assert.ok(fs.readdirSync(auto).some(f => /^Auto .*\.json$/.test(f))); step('closing the window keeps the copy for the day');
({ b, p } = await start()); await p.waitForSelector('.dash'); assert.equal(await p.evaluate(() => PE.list('voucher').length), count); await close(b); step('everything is still there after a restart');
execFileSync(path.join(dir, 'Uninstall.exe'), ['/S']); await until('uninstall', () => !fs.existsSync(exe)); assert.ok(fs.existsSync(path.join(process.env.APPDATA, name))); step('uninstall removes the program and leaves the books');
process.exit(0);
