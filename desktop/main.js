// The native side: window, menus, saving files and the assistant, which is an AI model run on this computer by Ollama.
const { app, BrowserWindow, Menu, dialog, ipcMain, protocol, nativeTheme, net, shell, utilityProcess } = require('electron');
const fs = require('fs/promises'), { existsSync, cpSync } = require('fs'), path = require('path'), { pathToFileURL } = require('url'), { spawn, spawnSync } = require('child_process');

const PAGE = path.join(__dirname, 'page');
const MODEL = process.env.PA_AI_MODEL || 'qwen3.5:9b', AI = 'http://127.0.0.1:' + (Number(process.env.PA_AI_PORT) || 11434); // the photo only ever goes to this computer
const OLLAMA_PAGE = 'https://ollama.com/download';
const CSP = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' blob: data:; connect-src 'self'; base-uri 'none'; form-action 'none'";
let win;
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (process.platform === 'win32') app.setAppUserModelId('local.lazyroom'); // same id as the installed shortcuts, so Windows groups them
if (!app.requestSingleInstanceLock()) app.quit();
// This program used to be called Photo Editing Assistant: bring its chats and photos along, once. The old folder is left as it was.
const OLD = path.join(app.getPath('appData'), 'Photo Editing Assistant'), DATA = app.getPath('userData');
if (path.dirname(DATA) === path.dirname(OLD) && existsSync(path.join(OLD, 'Local Storage')) && !existsSync(path.join(DATA, 'Local Storage')))
  try { for (const d of ['IndexedDB', 'Local Storage']) if (existsSync(path.join(OLD, d))) cpSync(path.join(OLD, d), path.join(DATA, d), { recursive: true }); } catch (e) { console.error('old chats', e.message); }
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

/* ---- finding the outline of the subject, in a helper process of its own ---- */
const CUTTER = path.join(app.isPackaged ? process.resourcesPath : __dirname, 'models', 'birefnet-lite-fp16.onnx');
let helper = null, jobs = new Map(), jobId = 0, rest = 0;
const stopHelper = () => { helper?.kill(); helper = null; };
function outline(rgba) {
  clearTimeout(rest);
  if (!helper) {
    const h = helper = utilityProcess.fork(path.join(__dirname, 'cutout.js'), [CUTTER], { serviceName: 'LazyRoom outline', stdio: 'ignore' });
    h.on('message', m => { const j = jobs.get(m.id); if (!j) return; jobs.delete(m.id); m.error ? j.no(Error(m.error)) : j.ok(m.mask); if (!jobs.size) rest = setTimeout(stopHelper, 90000); }); // gives the graphics memory back when it is not needed
    h.on('exit', () => { if (helper === h) helper = null; for (const j of jobs.values()) j.no(Error('helper stopped')); jobs.clear(); });
  }
  return new Promise((ok, no) => { const id = ++jobId; jobs.set(id, { ok, no }); helper.postMessage({ id, rgba }); });
}
handle('cutout:has', () => !process.env.PA_NO_CUTOUT && existsSync(CUTTER));
handle('cutout:find', async rgba => { if (!(rgba?.length === 1024 * 1024 * 4)) throw fail('failed'); return outline(Uint8Array.from(rgba)); });

/* ---- asking the assistant ---- */
const running = new Map();
// Extra help for a model of this size: it names where the subject is first, and gets a few worked examples of good practice.
const GUIDE = `
First give "subject": the box around the main subject in image 1, as left, top, right, bottom in percent of the photo (0 to 100). The editor places the subject area on it for you, so leave out the area settings.
Good practice:
- To make the subject stand out, work on the background: bgExposure -0.2 to -0.5, bgSaturation -10 to -25, bgBlur 15 to 40, with subjExposure 0.1 to 0.3 and subjClarity 5 to 15.
- For a crop shape always set cropRatio (Instagram 0.8, square 1, wide 1.7778) together with cropSize, and put cropX and cropY on the middle of the subject. Use a cropSize of 90 to 100 when the subject is tall or large, so none of it is cut off.
- A starting edit uses 5 to 9 settings, chosen by looking at the light in the photo: highlights, shadows, whites, blacks, contrast, temp, vibrance, sharpen, and a slightly calmer background.
- If an area is too bright, lower highlights and whites.
- For hazy or misty photos use dehaze 15 to 40. For grainy photos use noise 20 to 50.
- If something is impossible, such as removing an object, say so and leave "changes" empty.
- A question about how something works gets an answer in "reply" and empty "changes". Only change the photo when asked to.
- A wide crop cuts off a tall subject. Say so if that happens.
In "reply", mention only what you really changed.`;
// Masks are only offered when the request names a place, or the photo already has some. Otherwise this model uses them where nobody asked.
const MASKS = `
- "masks" changes one part of the photo only. Use it when the request names a place: top (such as the sky), bottom, left, right, bright areas or dark areas. Example for "darken the sky": masks [{"where":"top","changes":[{"setting":"exposure","value":-0.7}]}] with "changes" empty. More examples: "make the sky darker" uses top, "warm up the left side" uses left with temp 25. Never use the bg or subj settings for such a request. When no place is named, leave "masks" empty. To take a mask away, give its settings as 0.`;
const PLACE = new RegExp(['\\b(top|bottom|sky|skies|upper|corner|left-hand|right-hand)\\b', '\\blower (part|half|side|area|third|edge)', '\\b(on|at|to|in|from) the (left|right)\\b', '\\b(left|right) (side|half|part|area|third|edge)', '\\b(dark|darker|darkest|bright|brighter|brightest|light|lighter) (areas?|parts?|spots?|bits?)\\b',
  'ουραν', '(πάνω|επάνω|κάτω|αριστερ|δεξι)', '(σκοτειν|σκούρ|φωτειν)\\S* (σημεία|μέρη|περιοχ)'].join('|'), 'iu');
const MASK_FORMAT = { type: 'array', maxItems: 2, items: { type: 'object', required: ['where', 'changes'], properties: { where: { type: 'string', enum: ['top', 'bottom', 'left', 'right', 'bright areas', 'dark areas'] }, changes: { type: 'array', maxItems: 6, items: { type: 'object', required: ['setting', 'value'], properties: { setting: { type: 'string', enum: ['exposure', 'contrast', 'highlights', 'shadows', 'temp', 'tint', 'saturation', 'clarity', 'sharpen', 'dehaze', 'blur'] }, value: { type: 'number' } } } } } } };
// Left to itself the model sometimes answers English in another language, so it is told which one to use.
function language(text) {
  const ask = text.slice(text.lastIndexOf('\nRequest: ') + 10);
  return /\p{Script=Greek}/u.test(ask) ? 'Greek' : /^[\x00-\x7f‘’“”–—…]*$/.test(ask) ? 'English' : 'the language of the request';
}
function place(out) { // turns the subject box into the soft oval, whenever an edit depends on it
  const ch = Object.fromEntries(out.changes.map(x => [x.setting, x.value])), b = out.subject;
  if (!Object.keys(ch).some(k => /^(subj|bg)[A-Z]/.test(k) && ch[k] !== 0)) return ch;
  let v = [b.left, b.top, b.right, b.bottom]; if (Math.max(...v) > 100) v = v.map(x => x / 10); // some answers count to 1000
  const [l, t, r, d] = v; if (!(r - l > 2 && d - t > 2 && l >= 0 && t >= 0 && r <= 100 && d <= 100)) return ch;
  return { ...ch, areaX: Math.round((l + r) / 2), areaY: Math.round((t + d) / 2), areaW: Math.round((r - l) * 1.15), areaH: Math.round((d - t) * 1.1), areaAngle: 0 };
}
handle('ask', async ({ id, rules, turns, images, settings }) => {
  if ((await status()).state !== 'ready') throw fail('not_ready');
  const messages = turns.map(t => ({ role: t.role === 'assistant' ? 'assistant' : 'user', content: String(t.content) }));
  while (messages[0]?.role === 'assistant') messages.shift();
  const last = messages.at(-1), place1 = PLACE.test(last.content.slice(last.content.lastIndexOf('\nRequest: ') + 10)), masked = place1 || last.content.includes('\nMasks already on the photo: ');
  last.content += `\n(Write "reply" in ${language(last.content)}.)`;
  last.images = images.map(b => Buffer.from(b).toString('base64'));
  const ctl = new AbortController(); running.set(id, ctl);
  try {
    const res = await api('/api/chat', { model: MODEL, stream: false, think: false, keep_alive: '10m', options: SETUP, messages: [{ role: 'system', content: String(rules) + GUIDE + (masked ? MASKS : '') }, ...messages],
      format: { type: 'object', required: ['subject', ...(masked ? ['masks'] : []), 'changes', 'reply'], properties: {
        subject: { type: 'object', required: ['left', 'top', 'right', 'bottom'], properties: { left: { type: 'number' }, top: { type: 'number' }, right: { type: 'number' }, bottom: { type: 'number' } } },
        ...(place1 ? { masks: MASK_FORMAT } : {}),
        changes: { type: 'array', maxItems: 30, items: { type: 'object', required: ['setting', 'value'], properties: { setting: { type: 'string', enum: settings.map(String) }, value: { type: 'number' } } } },
        ...(masked && !place1 ? { masks: MASK_FORMAT } : {}),
        reply: { type: 'string' } } }
    }, AbortSignal.any([ctl.signal, AbortSignal.timeout(180000)]));
    const r = await res.json();
    if (!res.ok) throw fail(res.status === 404 ? 'not_ready' : /memory|resource/i.test(r.error) ? 'no_memory' : 'failed');
    const out = JSON.parse(r.message.content);
    if (place1 && out.masks?.length) { const inMask = new Set(out.masks.flatMap(m => m.changes.map(x => x.setting))); out.changes = out.changes.filter(x => !/^(subj|bg|area)[A-Z]/.test(x.setting) && !inMask.has(x.setting)); } // a request about one place must not change the rest too
    const changes = place(out), masks = (out.masks || []).map(m => ({ where: m.where, a: Object.fromEntries(m.changes.map(x => [x.setting, x.value])) }));
    return { reply: out.reply, changes, masks, cut: Object.keys(changes).some(k => /^(subj|bg)[A-Z]/.test(k) && changes[k] !== 0) };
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
  win = new BrowserWindow({ width: 1440, height: 900, minWidth: 420, minHeight: 640, backgroundColor: '#0f0f10', show: false, title: 'LazyRoom', icon: path.join(__dirname, 'icon.png'),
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
