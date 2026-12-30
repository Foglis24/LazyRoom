// The native side: window, menus, saving files, the Claude key and the calls to Claude.
const { app, BrowserWindow, Menu, dialog, ipcMain, protocol, nativeTheme, net, safeStorage, shell } = require('electron');
const fs = require('fs/promises'), path = require('path'), { pathToFileURL } = require('url');
const Anthropic = require('@anthropic-ai/sdk').default;

const PAGE = path.join(__dirname, 'page');
const KEY_PAGE = 'https://platform.claude.com/settings/keys';
const CSP = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' blob: data:; connect-src 'self'; base-uri 'none'; form-action 'none'";
let win, client;
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (process.platform === 'win32') app.setAppUserModelId('local.photo-editing-assistant'); // same id as the installed shortcuts, so Windows groups them
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

/* ---- the Claude key: encrypted by Windows or macOS, never sent to the page ---- */
const keyFile = () => path.join(app.getPath('userData'), 'claude-key.bin');
const makeClient = apiKey => new Anthropic({ apiKey });
async function getClient() {
  if (client) return client;
  try { client = makeClient(safeStorage.decryptString(await fs.readFile(keyFile()))); } catch { return null; }
  return client;
}
function codeOf(e) {
  if (e instanceof Anthropic.APIUserAbortError) return 'cancelled';
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return 'bad_key';
  if (e instanceof Anthropic.RateLimitError) return 'rate_limited';
  if (e instanceof Anthropic.APIConnectionError) return 'offline';
  if (e instanceof Anthropic.APIError && /credit balance|billing/i.test(e.message)) return 'no_credit';
  return 'failed';
}
const handle = (name, fn) => ipcMain.handle(name, async (e, ...a) => {
  if (!e.senderFrame || !e.senderFrame.url.startsWith('app://editor/')) return { error: 'failed' };
  try { return { value: await fn(...a) }; } catch (err) { if (err.code !== 'declined') console.error(name, err.status || '', err.message); return { error: typeof err.appCode === 'string' ? err.appCode : codeOf(err) }; }
});
const fail = appCode => Object.assign(new Error(appCode), { appCode });

handle('key:has', async () => !!(await getClient()));
handle('key:set', async key => {
  key = String(key).trim();
  if (!/^sk-ant-[\w-]{10,300}$/.test(key)) throw fail('bad_key');
  if (!safeStorage.isEncryptionAvailable()) throw fail('no_vault');
  const c = makeClient(key);
  await c.models.list({ limit: 1 }); // checks the key without using any credit
  await fs.writeFile(keyFile(), safeStorage.encryptString(key), { mode: 0o600 });
  client = c;
});
handle('key:clear', async () => { client = null; await fs.rm(keyFile(), { force: true }); });
handle('key:page', () => shell.openExternal(KEY_PAGE));

/* ---- asking Claude ---- */
const running = new Map();
handle('ask', async ({ id, rules, turns, images, settings }) => {
  const c = await getClient();
  if (!c) throw fail('no_key');
  const messages = turns.map(t => ({ role: t.role === 'assistant' ? 'assistant' : 'user', content: String(t.content) }));
  while (messages[0]?.role === 'assistant') messages.shift();
  const last = messages.at(-1);
  last.content = [...images.map(b => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: Buffer.from(b).toString('base64') } })), { type: 'text', text: last.content }];
  const ctl = new AbortController(); running.set(id, ctl);
  try {
    const r = await c.beta.messages.create({
      model: 'claude-opus-5-6', max_tokens: 16000, system: String(rules), messages,
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: {
        type: 'object', additionalProperties: false, required: ['reply', 'changes'], properties: {
          reply: { type: 'string' },
          changes: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['setting', 'value'], properties: { setting: { type: 'string', enum: settings.map(String) }, value: { type: 'number' } } } } } } } }
    }, { signal: ctl.signal, timeout: 180000 });
    if (r.stop_reason === 'refusal') throw fail('refused');
    if (r.stop_reason !== 'end_turn') throw fail('failed');
    const out = JSON.parse(r.content.filter(b => b.type === 'text').map(b => b.text).join(''));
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
      { label: 'Save JPEG…', accelerator: 'CmdOrCtrl+S', click: press('save') }, line, { label: 'Claude key…', click: press('keys') }, line, { role: mac ? 'close' : 'quit' }] },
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
  menus(); open();
  app.on('activate', () => { if (!win) open(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
