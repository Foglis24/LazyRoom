// The only bridge between the page and the native side.
const { contextBridge, ipcRenderer } = require('electron');
const call = name => (...a) => ipcRenderer.invoke(name, ...a);
contextBridge.exposeInMainWorld('native', { mac: process.platform === 'darwin', hasKey: call('key:has'), setKey: call('key:set'), clearKey: call('key:clear'), keyPage: call('key:page'), ask: call('ask'), stop: call('ask:stop'), save: call('save') });
