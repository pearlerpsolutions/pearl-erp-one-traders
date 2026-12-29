import { packager } from '@electron/packager';
import { readFileSync } from 'node:fs';
const p = JSON.parse(readFileSync('package.json', 'utf8'));
await packager({ dir: 'stage', out: 'dist', overwrite: true, platform: 'win32', arch: 'x64', name: p.productName, electronVersion: p.devDependencies.electron, appVersion: p.version, asar: true, icon: 'icon.ico', prune: false, appCopyright: 'GPL-3.0-or-later', win32metadata: { CompanyName: 'Pearl ERP Solutions', FileDescription: p.productName, ProductName: p.productName } });
