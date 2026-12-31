// The native side: window, menus, saving files and the assistant, which is an AI model run on this computer by llama.cpp.
const { app, BrowserWindow, Menu, dialog, ipcMain, protocol, nativeTheme, net, utilityProcess } = require('electron');
const fs = require('fs/promises'), { existsSync, cpSync, createWriteStream, createReadStream, constants: { R_OK } } = require('fs'), path = require('path'), { pathToFileURL } = require('url'), { spawn } = require('child_process'), nodeNet = require('net'), crypto = require('crypto'), { Readable } = require('stream'), { pipeline } = require('stream/promises');

const PAGE = path.join(__dirname, 'page');
const TEST = process.env.PA_AI_TEST ? JSON.parse(process.env.PA_AI_TEST) : {}; // {port, files, dir} for the automated test
const LITE = !!(TEST.lite ?? require('./package.json').lite); // LazyRoom Lite, for a computer with 4 GB of memory: understands requests by their words (lite.js) instead of with an AI model
const CSP = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' blob: data:; connect-src 'self'; base-uri 'none'; form-action 'none'";
let win;
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (process.platform === 'win32') app.setAppUserModelId(LITE ? 'local.lazyroom.lite' : 'local.lazyroom'); // same id as the installed shortcuts, so Windows groups them
if (!app.requestSingleInstanceLock()) app.quit();
// This program used to be called Photo Editing Assistant: bring its chats and photos along, once. The old folder is left as it was.
const OLD = path.join(app.getPath('appData'), 'Photo Editing Assistant'), DATA = app.getPath('userData');
if (!LITE && path.dirname(DATA) === path.dirname(OLD) && existsSync(path.join(OLD, 'Local Storage')) && !existsSync(path.join(DATA, 'Local Storage')))
  try { for (const d of ['IndexedDB', 'Local Storage']) if (existsSync(path.join(OLD, d))) cpSync(path.join(OLD, d), path.join(DATA, d), { recursive: true }); } catch (e) { console.error('old chats', e.message); }
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

/* ---- the AI model: two files, downloaded once ---- */
const HF = 'https://huggingface.co/unsloth/Qwen3.5-9B-GGUF/resolve/3885219b6810b007914f3a7950a8d1b469d598a5/';
const FILES = TEST.files || [
  { name: 'Qwen3.5-9B-Q4_K_M.gguf', url: HF + 'Qwen3.5-9B-Q4_K_M.gguf', size: 5680522464, sha: '03b74727a860a56338e042c4420bb3f04b2fec5734175f4cb9fa853daf52b7e8' },
  { name: 'Qwen3.5-9B-mmproj-BF16.gguf', url: HF + 'mmproj-BF16.gguf', size: 921705024, sha: '853698ce7aa6c7ba732478bad280240969ddf7b0fcbf93900046f63903a83383' }];
const HOME = app.getPath('home'), WIN = process.platform === 'win32';
const MODELS = TEST.dir || (WIN ? path.join(process.env.LOCALAPPDATA || app.getPath('userData'), 'LazyRoom', 'ai') : process.platform === 'darwin' ? path.join(app.getPath('userData'), 'ai') : path.join(process.env.XDG_DATA_HOME || path.join(HOME, '.local', 'share'), 'lazyroom', 'ai')); // not the roaming or settings folder, it is far too big for that
// Someone who already got this model through Ollama does not need to download it again: Ollama keeps the same model as two plain files.
// On Linux it may run as a service with a folder of its own: /var/lib/ollama on Arch and CachyOS, /usr/share/ollama with Ollama's own installer.
const BLOBS = TEST.dir ? [] : [process.env.OLLAMA_MODELS, path.join(HOME, '.ollama', 'models'), ...(WIN ? [] : ['/var/lib/ollama', '/var/lib/ollama/models', '/var/lib/ollama/.ollama/models', '/usr/share/ollama/.ollama/models'])].filter(Boolean).map(d => path.join(d, 'blobs'));
const FROM_OLLAMA = [['sha256-02d45dc1cf451ba2475ac33b301c2dd8f985abe4c182ce04a1f2f5bf0260278d', 5629109120], ['sha256-f836f08f921193f4d6b6a6952dba0a6fb116759d26a757bcb395d570d73976ca', 921704832]];
const sizeOf = f => fs.stat(f).then(s => s.size, () => 0);
async function modelFiles() { // the two paths, or null when something is missing
  for (const set of [FILES.map(f => [path.join(MODELS, f.name), f.size]), ...BLOBS.map(d => FROM_OLLAMA.map(([n, z]) => [path.join(d, n), z]))])
    if ((await Promise.all(set.map(async ([f, z]) => (await sizeOf(f)) === z && fs.access(f, R_OK).then(() => true, () => false)))).every(Boolean)) return set.map(x => x[0]);
  return null;
}
const wait = ms => new Promise(ok => setTimeout(ok, ms));
let pull = null;
async function status() {
  if (LITE) return { state: 'ready' };
  if (pull && !pull.error) return { state: 'downloading', percent: pull.percent };
  if (await modelFiles()) return { state: 'ready' };
  return { state: 'no_model', failed: pull?.error };
}
async function fetchPart(f, part, seen) { // continues where an earlier try stopped
  const have = await sizeOf(part); if (have === f.size) return;
  const ctl = new AbortController(); let timer; const alive = () => { clearTimeout(timer); timer = setTimeout(() => ctl.abort(), 60000); }; alive(); // a silent connection counts as broken
  try {
    const r = await fetch(f.url, { headers: have ? { range: `bytes=${have}-` } : {}, signal: ctl.signal }); if (!r.ok) throw Error('download ' + r.status);
    const more = r.status === 206; let n = more ? have : 0; seen(n);
    const file = createWriteStream(part, { flags: more ? 'a' : 'w' });
    await pipeline(Readable.fromWeb(r.body), async function* (src) { for await (const b of src) { alive(); n += b.length; seen(n); yield b; } }, file);
  } finally { clearTimeout(timer); }
}
async function download() {
  if (LITE || pull && !pull.error) return;
  const job = pull = { percent: 0 }, total = FILES.reduce((a, f) => a + f.size, 0); let before = 0;
  try {
    await fs.mkdir(MODELS, { recursive: true });
    let need = total; for (const f of FILES) need -= Math.max(await sizeOf(path.join(MODELS, f.name)), await sizeOf(path.join(MODELS, f.name + '.part')));
    const disk = await fs.statfs(MODELS); if (disk.bavail * disk.bsize < need + 5e8) throw Object.assign(Error('disk full'), { why: 'disk' });
    for (const f of FILES) {
      const file = path.join(MODELS, f.name), part = file + '.part', seen = n => { job.percent = Math.min(99, Math.floor(100 * (before + n) / total)); };
      if (await sizeOf(file) !== f.size) {
        for (let i = 0; await sizeOf(part) !== f.size; i++) {
          const was = await sizeOf(part); if (was > f.size) await fs.rm(part);
          try { await fetchPart(f, part, seen); } catch (e) { console.error('download', e.message); if (e.code === 'ENOSPC') throw Object.assign(e, { why: 'disk' }); }
          if (await sizeOf(part) > was) i = 0; else if (i >= 4) throw Error('no progress');
          if (await sizeOf(part) !== f.size) await wait(TEST.port ? 100 : 2000 * (i + 1));
        }
        const h = crypto.createHash('sha256'); await pipeline(createReadStream(part), h);
        if (h.digest('hex') !== f.sha) { await fs.rm(part); throw Error('wrong contents'); }
        await fs.rename(part, file);
      }
      before += f.size;
    }
    pull = null; warm();
  } catch (e) { console.error('download', e.message); job.error = e.why || 'stopped'; }
}

/* ---- the engine that runs the model: llama.cpp, in its own process ---- */
const ENGINE = path.join(app.isPackaged ? process.resourcesPath : __dirname, 'engine', WIN ? 'llama-server.exe' : 'llama-server');
let child = null, starting = null, base = TEST.port ? 'http://127.0.0.1:' + TEST.port : '', key = '';
const freePort = () => new Promise((ok, no) => { const s = nodeNet.createServer().on('error', no).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
async function launch(files, extra) {
  const port = await freePort(), at = 'http://127.0.0.1:' + port; let log = ''; key = crypto.randomBytes(24).toString('hex'); // only this program can use the engine
  const c = child = spawn(ENGINE, ['-m', files[0], '--mmproj', files[1], '--host', '127.0.0.1', '--port', String(port), '-c', '8192', '-np', '1', '-rea', 'off', '--cache-ram', '1024',
    '--sleep-idle-seconds', '600', '--no-ui', '--offline', ...extra], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, LLAMA_API_KEY: key } }); // after 10 quiet minutes it gives the memory back
  let gone = false; c.on('error', e => { log += e.message; gone = true; }); c.on('exit', () => { gone = true; if (child === c) child = null; });
  c.stderr.on('data', d => { log = (log + d).slice(-6000); });
  for (let i = 0; i < 600 && !gone; i++) { if (await fetch(at + '/health', { signal: AbortSignal.timeout(2000) }).then(r => r.ok, () => false)) { base = at; return; } await wait(250); }
  c.kill(); if (child === c) child = null; console.error('engine', log.slice(-1500)); throw fail(/memory|alloc/i.test(log) ? 'no_memory' : 'failed');
}
const start = () => starting ??= (async () => {
  if (TEST.port || child) return;
  const files = await modelFiles(); if (!files) throw fail('not_ready');
  try { await launch(files, []); } catch { await launch(files, ['--device', 'none']); } // without a usable graphics card it runs on the processor, slowly
})().finally(() => { starting = null; });
app.on('will-quit', () => child?.kill());
const warm = async () => { if (!LITE) try { if ((await status()).state === 'ready') await start(); } catch {} }; // loads the model early, so the first answer is quicker
const codeOf = e => e.name === 'AbortError' ? 'cancelled' : e.name === 'TimeoutError' ? 'slow' : e instanceof TypeError ? 'offline' : 'failed';
const handle = (name, fn) => ipcMain.handle(name, async (e, ...a) => {
  if (!e.senderFrame || !e.senderFrame.url.startsWith('app://editor/')) return { error: 'failed' };
  try { return { value: await fn(...a) }; } catch (err) { if (err.code !== 'declined') console.error(name, err.message); return { error: typeof err.appCode === 'string' ? err.appCode : codeOf(err) }; }
});
const fail = appCode => Object.assign(new Error(appCode), { appCode });

handle('ai:status', status);
handle('ai:download', () => { download(); });

/* ---- finding the outline of the subject, in a helper process of its own ---- */
const modelAt = f => path.join(app.isPackaged ? process.resourcesPath : __dirname, 'models', f), CUTTER = modelAt(LITE ? 'isnet-general-use-fp16.onnx' : 'birefnet-lite-fp16.onnx'), UPSCALER = modelAt('realesr-general-wdn-x4v3.onnx');
let quitting = false; app.on('before-quit', () => { quitting = true; });
// Every helper is ended by force when the program closes: one that is busy on the graphics card can otherwise stay behind, use memory and block an update.
const helpers = new Set(), helperProcess = (script, args, serviceName) => { const h = utilityProcess.fork(path.join(__dirname, script), args, { serviceName, stdio: 'ignore' }); h.once('spawn', () => { if (h.pid) helpers.add(h.pid); const { pid } = h; h.once('exit', () => helpers.delete(pid)); }); return h; };
app.on('will-quit', () => { for (const pid of helpers) try { process.kill(pid, 'SIGKILL'); } catch {} });
const resting = new Set(), roomFor = () => { if (LITE) for (const f of resting) f(); }; // Lite: one helper at a time, to save memory
function helperFor(script, model, title) { // gives a function that sends one job to the helper and promises its answer
  let helper = null, jobs = new Map(), jobId = 0, rest = 0, careful = LITE;
  const stopHelper = () => { helper?.kill(); helper = null; }; resting.add(() => { if (!jobs.size) stopHelper(); });
  function startHelper() {
    const h = helper = helperProcess(script, [model, careful ? 'cpu' : ''], title);
    h.on('message', m => { const j = jobs.get(m.id); if (!j) return; jobs.delete(m.id); m.error ? j.no(Error(m.error)) : j.ok(m.out); if (!jobs.size) rest = setTimeout(stopHelper, LITE ? 8000 : 90000); }); // gives the graphics memory back when it is not needed
    h.on('exit', () => {
      if (helper !== h) return; helper = null; if (!jobs.size || quitting) return;
      if (!careful) { careful = true; startHelper(); for (const [id, j] of jobs) helper.postMessage({ id, ...j.job }); return; } // a graphics driver can take the whole process down: once more, on the processor
      for (const j of jobs.values()) j.no(Error('helper stopped')); jobs.clear();
    });
  }
  return job => {
    clearTimeout(rest); if (!helper) { roomFor(); startHelper(); }
    return new Promise((ok, no) => { const id = ++jobId; jobs.set(id, { ok, no, job }); helper.postMessage({ id, ...job }); });
  };
}
const outline = helperFor('cutout.js', CUTTER, 'LazyRoom outline'), upscale = helperFor('upscale.js', UPSCALER, 'LazyRoom upscaling');
handle('cutout:has', () => !process.env.PA_NO_CUTOUT && existsSync(CUTTER));
handle('cutout:find', async rgba => { if (!(rgba?.length === 1024 * 1024 * 4)) throw fail('failed'); return outline({ rgba: Uint8Array.from(rgba) }); });
handle('upscale:has', () => existsSync(UPSCALER));
handle('upscale:tile', async (rgba, w, h, k) => { if (!(w > 0 && w <= 320 && h > 0 && h <= 320 && (k === 2 || k === 4) && rgba?.length === w * h * 4)) throw fail('failed'); return upscale({ rgba: Uint8Array.from(rgba), w, h, k }); });

/* ---- opening RAW photos, each in a helper process that ends afterwards ---- */
handle('raw:open', (bytes, max) => new Promise((ok, no) => {
  if (!(bytes?.byteLength > 1000 && bytes.byteLength < 4e8)) return no(fail('failed'));
  roomFor(); const h = helperProcess('raw.js', [], 'LazyRoom RAW'), t = setTimeout(() => h.kill(), 120000);
  h.on('message', m => { clearTimeout(t); m.error ? no(Error(m.error)) : ok(m); h.kill(); }); h.on('exit', () => { clearTimeout(t); no(Error('RAW helper stopped')); });
  h.postMessage({ bytes: new Uint8Array(bytes), max: Math.min(4096, Number(max) || 4096) });
}));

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
handle('ask', async ({ id, rules, turns, images, settings, words }) => {
  if (LITE) { const { understand, decide } = require('./lite.js'); return decide(understand(String(words.text)), words); }
  const ctl = new AbortController(); running.set(id, ctl); // first of all, so that even a very quick Stop is noticed
  try {
  if ((await status()).state !== 'ready') throw fail('not_ready');
  ctl.signal.throwIfAborted();
  const messages = turns.map(t => ({ role: t.role === 'assistant' ? 'assistant' : 'user', content: String(t.content) }));
  while (messages[0]?.role === 'assistant') messages.shift();
  const last = messages.at(-1), place1 = PLACE.test(last.content.slice(last.content.lastIndexOf('\nRequest: ') + 10)), masked = place1 || last.content.includes('\nMasks already on the photo: ');
  last.content += `\n(Write "reply" in ${language(last.content)}.)`;
  last.content = [...images.map(b => ({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + Buffer.from(b).toString('base64') } })), { type: 'text', text: last.content }];
    await Promise.race([start(), new Promise((_, no) => ctl.signal.addEventListener('abort', () => no(ctl.signal.reason)))]);
    const res = await fetch(base + '/v1/chat/completions', { method: 'POST', signal: AbortSignal.any([ctl.signal, AbortSignal.timeout(300000)]), headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
      body: JSON.stringify({ messages: [{ role: 'system', content: String(rules) + GUIDE + (masked ? MASKS : '') }, ...messages], temperature: 0.2, max_tokens: 1200, response_format: { type: 'json_schema', json_schema: { name: 'edit', strict: true, schema: { type: 'object', required: ['subject', ...(masked ? ['masks'] : []), 'changes', 'reply'], properties: {
        subject: { type: 'object', required: ['left', 'top', 'right', 'bottom'], properties: { left: { type: 'number' }, top: { type: 'number' }, right: { type: 'number' }, bottom: { type: 'number' } } },
        ...(place1 ? { masks: MASK_FORMAT } : {}),
        changes: { type: 'array', maxItems: 30, items: { type: 'object', required: ['setting', 'value'], properties: { setting: { type: 'string', enum: settings.map(String) }, value: { type: 'number' } } } },
        ...(masked && !place1 ? { masks: MASK_FORMAT } : {}),
        reply: { type: 'string' } } } } } }) });
    const r = await res.json();
    if (!res.ok) throw fail(/memory|alloc/i.test(JSON.stringify(r.error)) ? 'no_memory' : 'failed');
    const out = JSON.parse(r.choices[0].message.content);
    if (place1 && out.masks?.length) { const inMask = new Set(out.masks.flatMap(m => m.changes.map(x => x.setting))); out.changes = out.changes.filter(x => !/^(subj|bg|area)[A-Z]/.test(x.setting) && !inMask.has(x.setting)); } // a request about one place must not change the rest too
    const changes = place(out), masks = (out.masks || []).map(m => ({ where: m.where, a: Object.fromEntries(m.changes.map(x => [x.setting, x.value])) }));
    return { reply: out.reply, changes, masks, cut: Object.keys(changes).some(k => /^(subj|bg)[A-Z]/.test(k) && changes[k] !== 0) };
  } finally { running.delete(id); }
});
handle('ask:stop', id => { running.get(id)?.abort(); });

/* ---- saving ---- */
const TYPES = { jpg: ['JPEG photo', 'jpg', 'jpeg'], png: ['PNG picture', 'png'], webp: ['WebP picture', 'webp'], tif: ['TIFF picture', 'tif', 'tiff'] };
handle('save', async (name, data) => {
  const safe = String(name).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(-120), end = path.extname(safe).slice(1), [name1, ...ends] = Object.hasOwn(TYPES, end) ? TYPES[end] : TYPES.jpg;
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('pictures'), safe), filters: [{ name: name1, extensions: ends }] });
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
      { label: 'Save photo…', accelerator: 'CmdOrCtrl+S', click: press('save') }, line, { label: 'Assistant…', click: press('ai') }, line, { role: mac ? 'close' : 'quit' }] },
    { label: 'Edit', submenu: [
      { label: 'Undo', accelerator: 'CmdOrCtrl+Z', click: () => undo('undo') }, { label: 'Redo', accelerator: mac ? 'Shift+Cmd+Z' : 'Ctrl+Y', click: () => undo('redo') }, line,
      { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [{ label: 'Show original', accelerator: 'CmdOrCtrl+B', click: press('before') }, { label: 'Compare before and after', accelerator: 'CmdOrCtrl+Shift+B', click: press('compare') }, { label: 'Chats', click: press('chats') }, line, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, line, { role: 'togglefullscreen' }] },
    { role: 'windowMenu' }]));
}
function open() {
  win = new BrowserWindow({ width: 1440, height: 900, minWidth: 420, minHeight: 640, backgroundColor: '#0f0f10', show: false, title: LITE ? 'LazyRoom Lite' : 'LazyRoom', icon: path.join(__dirname, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, additionalArguments: LITE ? ['--lazyroom-lite'] : [] } });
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
    const r = await net.fetch(pathToFileURL(file).toString()).catch(() => null); if (!r) return new Response('Not found', { status: 404 });
    const h = new Headers(r.headers);
    h.set('Content-Security-Policy', CSP);
    return new Response(r.body, { status: r.status, headers: h });
  });
  nativeTheme.themeSource = 'dark'; // dark title bar and menus, to match the window
  menus(); open(); warm();
  app.on('activate', () => { if (!win) open(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
