/* SPDX-License-Identifier: GPL-3.0-or-later */
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('PearlDesk', {
  saveFile: (name, text) => ipcRenderer.invoke('save-file', String(name), String(text)),
  savePdf: name => ipcRenderer.invoke('save-pdf', String(name)),
  autoBackup: (name, text) => ipcRenderer.invoke('auto-backup', String(name), String(text)),
  openBackups: () => ipcRenderer.invoke('open-backups')
});
