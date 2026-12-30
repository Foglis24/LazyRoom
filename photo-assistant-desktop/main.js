// The native side: window, menus, saving files and the assistant, which is an AI model run on this computer by Ollama.
const { app, BrowserWindow, Menu, dialog, ipcMain, protocol, nativeTheme, net, shell } = require('electron');
const fs = require('fs/promises'), path = require('path'), { pathToFileURL } = require('url'), { spawn, spawnSync } = require('child_process');

const PAGE = path.join(__dirname, 'page');
const MODEL = process.env.PA_AI_MODEL || 'gemma4:e4b', AI = 'http://127.0.0.1:' + (Number(process.env.PA_AI_PORT) || 11434); // the photo only ever goes to this computer
const OLLAMA_PAGE = 'https://ollama.com/download';
const CSP = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' blob: data:; connect-src 'self'; base-uri 'none'; form-action 'none'";
let win;
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (process.platform === 'win32') app.setAppUserModelId('local.photo-editing-assistant'); // same id as the installed shortcuts, so Windows groups them
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

/* ---- starting Ollama and getting the model ---- */
let child = null, starting = null, pull = null;
const api = (p, body, signal) => fetch(AI + p, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), signal });
const up = () => api('/api/version', null, AbortSignal.timeout(1500)).then(r => r.ok, () => false);
const wait = ms => new Promise(ok => setTimeout(ok, ms));
async function start() { // uses Ollama if it is already running, otherwise starts it without a window
  if (await up()) return true;
  if (process.env.PA_AI_PORT) return false;
  const exe = process.platform === 'win32' ? path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Ollama', 'ollama.exe') : 'ollama';
  if (!child) {
    const c = child = spawn(exe, ['serve'], { windowsHide: true, stdio: 'ignore' }); let gone = false;
    c.on('error', () => { gone = true; child = null; }); c.on('exit', () => { gone = true; child = null; });
    for (let i = 0; i < 40 && !gone; i++) { await wait(500); if (await up()) return true; }
  }
  return up();
}
const ready = () => starting ??= start().finally(() => { starting = null; });
app.on('will-quit', () => { if (child?.pid) process.platform === 'win32' ? spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }) : child.kill(); }); // only the one this program started
async function status() {
  if (pull && !pull.error) return { state: 'downloading', percent: pull.percent };
  if (!(await ready())) return { state: 'no_app' };
  const { models } = await (await api('/api/tags', null, AbortSignal.timeout(5000))).json();
  if (models.some(m => m.name === MODEL)) return { state: 'ready' };
  return { state: 'no_model', failed: !!pull?.error };
}
async function download() {
  if (pull && !pull.error) return;
  const job = pull = { percent: 0 }, sizes = {};
  try {
    const r = await api('/api/pull', { model: MODEL }); if (!r.ok) throw Error('pull ' + r.status);
    let rest = '';
    for await (const part of r.body.pipeThrough(new TextDecoderStream())) {
      const lines = (rest + part).split('\n'); rest = lines.pop();
      for (const l of lines.filter(Boolean)) { const m = JSON.parse(l); if (m.error) throw Error(m.error);
        if (m.total) { sizes[m.digest] = [m.completed || 0, m.total]; const v = Object.values(sizes); job.percent = Math.floor(100 * v.reduce((a, x) => a + x[0], 0) / v.reduce((a, x) => a + x[1], 0)); } }
    }
    pull = null; warm();
  } catch (e) { console.error('download', e.message); job.error = true; }
}
const SETUP = { num_ctx: 8192, temperature: 0.2, num_predict: 1200 };
const warm = async () => { try { if ((await status()).state === 'ready') await api('/api/generate', { model: MODEL, keep_alive: '10m', options: SETUP }); } catch {} }; // loads the model early, so the first answer is quicker
const codeOf = e => e.name === 'AbortError' ? 'cancelled' : e.name === 'TimeoutError' ? 'slow' : e instanceof TypeError ? 'offline' : 'failed';
const handle = (name, fn) => ipcMain.handle(name, async (e, ...a) => {
  if (!e.senderFrame || !e.senderFrame.url.startsWith('app://editor/')) return { error: 'failed' };
  try { return { value: await fn(...a) }; } catch (err) { if (err.code !== 'declined') console.error(name, err.message); return { error: typeof err.appCode === 'string' ? err.appCode : codeOf(err) }; }
});
const fail = appCode => Object.assign(new Error(appCode), { appCode });

handle('ai:status', status);
handle('ai:download', () => { download(); });
handle('ai:page', () => shell.openExternal(OLLAMA_PAGE));

/* ---- asking the assistant ---- */
const running = new Map();
handle('ask', async ({ id, rules, turns, images, settings }) => {
  if ((await status()).state !== 'ready') throw fail('not_ready');
  const messages = turns.map(t => ({ role: t.role === 'assistant' ? 'assistant' : 'user', content: String(t.content) }));
  while (messages[0]?.role === 'assistant') messages.shift();
  const last = messages.at(-1);
  last.images = images.map(b => Buffer.from(b).toString('base64'));
  const ctl = new AbortController(); running.set(id, ctl);
  try {
    const res = await api('/api/chat', { model: MODEL, stream: false, think: false, keep_alive: '10m', options: SETUP, messages: [{ role: 'system', content: String(rules) }, ...messages],
      format: { type: 'object', required: ['reply', 'changes'], properties: {
        reply: { type: 'string' },
        changes: { type: 'array', maxItems: 30, items: { type: 'object', required: ['setting', 'value'], properties: { setting: { type: 'string', enum: settings.map(String) }, value: { type: 'number' } } } } } }
    }, AbortSignal.any([ctl.signal, AbortSignal.timeout(180000)]));
    const r = await res.json();
    if (!res.ok) throw fail(res.status === 404 ? 'not_ready' : /memory|resource/i.test(r.error) ? 'no_memory' : 'failed');
    const out = JSON.parse(r.message.content);
    return { reply: out.reply, changes: Object.fromEntries(out.changes.map(x => [x.setting, x.value])) };
  } finally { running.delete(id); }
});
handle('ask:stop', id => { running.get(id)?.abort(); });

/* ---- saving ---- */
handle('save', async (name, data) => {
  const safe = String(name).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 120);
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('pictures'), safe), filters: [{ name: 'JPEG photo', extensions: ['jpg', 'jpeg'] }] });
  if (r.canceled || !r.filePath) throw fail('declined');
  await fs.writeFile(r.filePath, Buffer.from(data));
});

/* ---- menus and window ---- */
const press = id => () => win?.webContents.executeJavaScript(`document.getElementById('${id}').click()`, true).catch(() => {});
async function undo(which) { // text boxes undo typing, everywhere else undoes the edit
  const typing = await win?.webContents.executeJavaScript("/^(textarea|input)$/i.test(document.activeElement.tagName)&&document.activeElement.type!='range'").catch(() => false);
  typing ? win.webContents[which]() : press(which)();
}
function menus() {
  const mac = process.platform === 'darwin', line = { type: 'separator' };
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(mac ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [
      { label: 'New chat', accelerator: 'CmdOrCtrl+N', click: press('new') }, { label: 'Open photo…', accelerator: 'CmdOrCtrl+O', click: press('open') },
      { label: 'Save JPEG…', accelerator: 'CmdOrCtrl+S', click: press('save') }, line, { label: 'Assistant…', click: press('ai') }, line, { role: mac ? 'close' : 'quit' }] },
    { label: 'Edit', submenu: [
      { label: 'Undo', accelerator: 'CmdOrCtrl+Z', click: () => undo('undo') }, { label: 'Redo', accelerator: mac ? 'Shift+Cmd+Z' : 'Ctrl+Y', click: () => undo('redo') }, line,
      { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [{ label: 'Show original', accelerator: 'CmdOrCtrl+B', click: press('before') }, { label: 'Chats', click: press('chats') }, line, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, line, { role: 'togglefullscreen' }] },
    { role: 'windowMenu' }]));
}
function open() {
  win = new BrowserWindow({ width: 1440, height: 900, minWidth: 420, minHeight: 640, backgroundColor: '#0f0f10', show: false, title: 'Photo Editing Assistant', icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => { win = null; });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.session.setPermissionRequestHandler((w, p, ok) => ok(false));
  win.loadURL('app://editor/index.html');
}
app.whenReady().then(() => {
  protocol.handle('app', async req => {
    const u = new URL(req.url), file = path.normalize(path.join(PAGE, decodeURIComponent(u.pathname)));
    if (u.host !== 'editor' || !file.startsWith(PAGE + path.sep)) return new Response('Not found', { status: 404 });
    const r = await net.fetch(pathToFileURL(file).toString()), h = new Headers(r.headers);
    h.set('Content-Security-Policy', CSP);
    return new Response(r.body, { status: r.status, headers: h });
  });
  nativeTheme.themeSource = 'dark'; // dark title bar and menus, to match the window
  menus(); open(); warm();
  app.on('activate', () => { if (!win) open(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
