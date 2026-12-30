// The only bridge between the page and the native side.
const { contextBridge, ipcRenderer } = require('electron');
const call = name => (...a) => ipcRenderer.invoke(name, ...a);
contextBridge.exposeInMainWorld('native', { mac: process.platform === 'darwin', status: call('ai:status'), download: call('ai:download'), aiPage: call('ai:page'), ask: call('ask'), stop: call('ask:stop'), save: call('save'), hasCutout: call('cutout:has'), cutout: call('cutout:find') });
