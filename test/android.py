"""Installs the APK on a running emulator or phone and works the app by touch.
Run: python3 test/android.py path/to/app.apk [too-old]
SPDX-License-Identifier: GPL-3.0-or-later
"""
import html, os, re, subprocess, sys, time
APK, OLD = sys.argv[1], len(sys.argv) > 2 and sys.argv[2] == 'too-old'
PKG = 'in.pearlerp.traders'
os.makedirs('shots', exist_ok=True)
n = 0


def log(t):
    print(t, flush=True)
    with open('shots/log.txt', 'a') as f: f.write(str(t) + '\n')


def fail(t):
    """Keeps a picture and everything on the screen, then stops."""
    shot('failed')
    for e in screen(): log('  %s %r at %d,%d size %dx%d' % (e[1], e[0], e[2], e[3], e[4], e[5]))
    log(sh('logcat -d -t 300 | grep -iE "chromium|pearl|AndroidRuntime"', ok=False)[-4000:]); log('FAILED: ' + t); raise SystemExit(t)


def adb(*a, ok=True):
    r = subprocess.run(['adb', *a], capture_output=True, text=True, timeout=120)
    if ok and r.returncode: raise SystemExit('adb %s: %s' % (a, r.stderr or r.stdout))
    return r.stdout


def sh(c, ok=True): return adb('shell', c, ok=ok)


def shot(name):
    global n; n += 1
    with open('shots/%02d-%s.png' % (n, name), 'wb') as f: f.write(subprocess.run(['adb', 'exec-out', 'screencap', '-p'], capture_output=True, timeout=60).stdout)


W, H = map(int, re.findall(r'(\d+)x(\d+)', sh('wm size'))[-1])


def screen():
    """Everything on the screen as (text, class, x, y, w, h)."""
    sh('rm -f /sdcard/ui.xml', ok=False); sh('uiautomator dump /sdcard/ui.xml', ok=False); x = sh('cat /sdcard/ui.xml', ok=False); out = []
    for m in re.finditer(r'<node [^>]*>', x):
        g = lambda k: html.unescape((re.search(r' %s="([^"]*)"' % k, m[0]) or [0, ''])[1])
        b = list(map(int, re.findall(r'\d+', g('bounds')))) or [0] * 4
        out.append((g('text') or g('content-desc'), g('class').split('.')[-1], (b[0] + b[2]) // 2, (b[1] + b[3]) // 2, b[2] - b[0], b[3] - b[1], g('resource-id')))
    return out


def look(want, kind=None): return [e for e in screen() if (re.search(want, e[0] or '') and (not kind or e[1] == kind)) and e[4] > 0 and e[5] > 0]


def wait(want, secs=40, kind=None):
    end = time.time() + secs
    while time.time() < end:
        r = look(want, kind)
        if r: return r
        if look("isn't responding"): log('  the phone was slow, waiting'); w = look('^Wait$'); w and sh('input tap %d %d' % (w[0][2], w[0][3]))
        time.sleep(1)
    fail('Did not see: ' + want)


def tap(want, kind=None, low=0.86, pick=0, tries=14):
    """Scrolls down until it is clear of the bars, then touches it."""
    for i in range(tries):
        r = [e for e in look(want, kind) if H * 0.09 < e[3] < H * low]
        if r and (pick < 0 or len(r) > pick): sh('input tap %d %d' % (r[pick][2], r[pick][3])); time.sleep(1.2); return
        sh('input swipe %d %d %d %d 350' % (W // 2, int(H * .68), W // 2, int(H * .40))); time.sleep(.8)
    fail('Could not touch: %s %s' % (want, kind or ''))


def reach(want, tries=16):
    """Scrolls down until the words are on the screen."""
    for i in range(tries):
        if look(want): return
        sh('input swipe %d %d %d %d 350' % (W // 2, int(H * .68), W // 2, int(H * .40))); time.sleep(.8)
    fail('Did not find on the page: ' + want)


def open_list(label, first):
    """Opens a drop-down list. WebView versions name these boxes differently, so it tries the box, the place under its label, then the keyboard."""
    dp = W / 412.0; r = sorted(look('^' + label), key=lambda e: -e[5])
    for e in r[:3]: log('  %s %r at %d,%d size %dx%d' % (e[1], e[0], e[2], e[3], e[4], e[5]))
    spots = [(e[2], e[3]) for e in r if e[5] >= 34 * dp] + [(e[2], e[3] + int(36 * dp)) for e in r if e[5] < 34 * dp]
    for x, y in spots:
        sh('input tap %d %d' % (x, y)); time.sleep(2)
        if look(first): return
        log('  no list after touching %d,%d' % (x, y))
    for key in (61, 61, 66):
        sh('input keyevent %d' % key); time.sleep(1)
    if not look(first): fail('The list did not open: ' + label)


def launch(): sh('am start -W -n %s/.MainActivity' % PKG); time.sleep(3)
def check(good, why):
    if not good: fail(str(why))


def step(t): log('ok  ' + t)


sh('settings put secure show_ime_with_hard_keyboard 0', ok=False)
for w in ('window_animation_scale', 'transition_animation_scale', 'animator_duration_scale'): sh('settings put global %s 0' % w, ok=False)
log(' '.join(['Android', sh('getprop ro.build.version.release').strip(), 'WebView', (re.search(r'versionName=(\S+)', sh('dumpsys package com.google.android.webview', ok=False)) or [0, '?'])[1]]))
adb('install', '-r', APK); launch()
if OLD:
    wait('One update is needed'); shot('too-old'); step('an old phone gets a clear message instead of a blank page'); sys.exit()
perms = re.search(r'requested permissions:(.*?)(?:install permissions|User 0)', sh('dumpsys package ' + PKG), re.S)
check(not perms or 'android.permission' not in perms[1], perms and perms[1]); step('asks for no permission')
wait('Set up your books'); shot('first-start'); tap('Look around with sample data', low=.97); wait('Bills receivable'); shot('dashboard'); step('opens with sample data')
# a bill, then print
tap('^Finance$', low=1.0); tap('^Sale$'); wait('INV/'); shot('sales'); tap('INV/|^Asha|^Metro|^Naini|^Bright|^Hill|^Ganga|^Tarai|^Rohil'); wait('Alter sale'); shot('bill-entry'); tap('^Print$'); wait('Tax Invoice'); shot('bill'); tap('Print or save PDF'); time.sleep(6); shot('print')
check('printspooler' in sh('dumpsys window | grep -iE "mCurrentFocus|mFocusedApp"'), 'print screen did not open'); step('opens the phone\'s print and PDF screen')
for _ in range(3):
    if 'printspooler' in sh('dumpsys window | grep -iE "mCurrentFocus|mFocusedApp"'): sh('input keyevent 4'); time.sleep(1.5)
# own books, typed by touch
wait('Start my own books'); tap('Start my own books'); tap('Clear and start', low=1.0); wait('Set up your books')
b = wait('', kind='EditText')[0]; sh('input tap %d %d' % (b[2], b[3])); time.sleep(1); sh('input text Phone%sTest'); time.sleep(1); shot('typing'); time.sleep(1)
open_list('State', 'Andhra|Jammu|Andaman'); shot('states'); tap('Punjab', low=.97); wait('Start my books'); shot('chosen'); tap('Start my books', low=.88); wait('Phone Test'); wait('Set up in this order'); shot('own-books'); step('sets up a company by touch')
sh('input keyevent 3'); time.sleep(5); ls = sh('ls "/sdcard/Download/Pearl ERP One/"', ok=False); log(ls.strip()); check(re.search(r'Auto Phone Test .*\.json', ls), 'no daily copy'); step('leaving the app keeps a copy for the day in Downloads')
sh('am force-stop ' + PKG); launch(); wait('Phone Test'); step('everything is still there after the app is closed')
# a second copy on the same day must replace the first
sh('input keyevent 3'); time.sleep(5); ls = sh('ls "/sdcard/Download/Pearl ERP One/"'); check(ls.count('Auto Phone Test') == 1, ls); step('one copy a day, not many'); launch()
tap('Create backup'); wait('^(SAVE|Save)$'); shot('save'); tap('^(SAVE|Save)$', low=1.0); wait('Phone Test'); reach('Last backup today'); shot('saved'); ls = sh('ls /sdcard/Download/ /sdcard/Documents/ /sdcard/', ok=False); check(re.search(r'Pearl ERP One Phone Test .*\.json', ls), ls); step('Create backup saves where you choose')
tap('^Restore$'); time.sleep(4); shot('pick'); tap(r'^Pearl ERP One Phone Test', kind='TextView', low=1.0); wait('Restore Phone Test'); shot('restore'); tap('^Restore$', pick=-1, low=1.0); time.sleep(3); check(not look('Restore Phone Test'), 'the question is still open'); reach('No backup taken yet'); shot('restored'); step('restores the backup')
tap('^Finance$', low=1.0); wait('Create and alter'); sh('input keyevent 4'); wait('^Dashboard$'); sh('input keyevent 4'); time.sleep(2); check(PKG not in sh('dumpsys window | grep mCurrentFocus'), 'still open'); step('the back button goes back, then leaves')
crash = sh('logcat -d | grep -A12 "FATAL EXCEPTION" | grep %s' % PKG, ok=False); check(not crash.strip(), crash); step('no crash')
