# Pearl ERP One, Traders Edition

Billing, stock, dues and staff for a trading business. It runs on Windows PCs and Android phones, and works fully offline. By Pearl ERP Solutions.

## Get it

Download the newest version from [Releases](https://github.com/pearlerpsolutions/pearl-erp-one-traders/releases/latest).

- **Windows 10 and 11:** `Pearl-ERP-One-Traders-Setup.exe`. Windows may say it does not know the maker. Choose More info, then Run anyway.
- **Android 7 and later:** `Pearl-ERP-One-Traders.apk`. Android will ask you to allow installing from your browser.

## What it does

| Part | Create and alter | Vouchers |
|---|---|---|
| Finance | Debtors, creditors, bank accounts, other heads | Purchase, sale, credit note, debit note, journal, contra, payment, receipt |
| Inventory | Items (SKU), units of measure, item heads | Purchase order, sales order, challan (pending until billed) |
| Payroll | Employees, types of employment | In and out attendance, overtime and wages, advances |

The dashboard shows sales, stock, bills receivable, bills payable by due date, cash and bank balance, staff attendance and data backup.

Reports: day book, ledger statements, bills receivable and payable, stock, GST summary, profit and loss, trial balance and balance sheet. Each one prints and saves as a CSV file for Excel.

## Your data

Everything is stored on the device. The Android app asks for no permission at all, not even internet. The Windows app refuses every network request.

Backups are plain JSON files. A backup made on the phone opens on the PC, and the other way round. The two do not sync, so make entries on one device only.

## Folders

- `app` is the whole program, in plain HTML, CSS and JavaScript with no build step. Open `app/index.html` in Chrome to try it.
- `app/js/core.js` holds all accounting, GST, stock and payroll rules, with no screen code.
- `desktop` is the Windows wrapper (Electron) and its installer.
- `android` is the Android wrapper (one Java file).
- `test` checks the rules in `core.js`.

## Build

```
node --test test/core.test.js   # check the rules
bash desktop/build.sh           # Windows setup file, needs Node 22 and NSIS
bash android/build.sh           # Android APK, needs the packages listed in the script
```

GitHub runs `test/windows.mjs` on real Windows and `test/android.py` on an Android emulator for every change. When the version number in `desktop/package.json` is new and all tests pass, it makes the release.

`android/signed` holds the APK signed on the maker's own computer, because the signing key is never on GitHub. The build checks that its contents match this source.

Finished files land in `release`. Sign every Android release with the same key, or phones will refuse the update. Never put the key in the repository.

## Licence

GNU General Public License, version 3 or later. See `LICENSE`. Anyone may use, change and share the program, and changed versions that are shared must stay open under the same licence. There is no warranty.

The fonts Manrope and Anek are under the SIL Open Font License. The Pearl ERP One name and logo belong to Pearl ERP Solutions.
