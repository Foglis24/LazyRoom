// The only bridge between the page and the native side.
const { contextBridge, ipcRenderer } = require('electron');
const call = name => (...a) => ipcRenderer.invoke(name, ...a);
contextBridge.exposeInMainWorld('native', { mac: process.platform === 'darwin', linux: process.platform === 'linux', lite: process.argv.includes('--lazyroom-lite'), status: call('ai:status'), download: call('ai:download'), ask: call('ask'), stop: call('ask:stop'), save: call('save'), hasCutout: call('cutout:has'), cutout: call('cutout:find'), raw: call('raw:open'), hasUpscale: call('upscale:has'), upscale: call('upscale:tile') });
