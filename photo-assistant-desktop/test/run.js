// Drives the real program against a pretend Claude server. No real key and no internet are needed.
//   npm test                     tests the source
//   npm test -- "C:\...\X.exe"   tests a built program instead
// The parts share nothing (own server, own data folder), so they run at the same time.
// On Linux without a screen, run it as: xvfb-run -a npm test
const { _electron } = require('playwright-core'), { spawn } = require('child_process');
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..'), GOOD = 'sk-ant-test-1234567890', linux = process.platform === 'linux';

function server() {
  const s = { mode: 'ok', last: null };
  const srv = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d).on('end', () => {
    const send = (code, o) => { r.statusCode = code; r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(o)); };
    if (q.headers.authorization !== 'Bearer ' + GOOD) return send(401, { type: 'error', error: { type: 'authentication_error', message: 'no' } });
    if (q.url.startsWith('/v1/models')) return send(200, { data: [], has_more: false });
    s.last = { url: q.url, beta: q.headers['anthropic-beta'], body: JSON.parse(b) };
    if (s.mode === 'slow') return;
    if (s.mode === 'credit') return send(400, { type: 'error', error: { type: 'invalid_request_error', message: 'Your credit balance is too low' } });
    send(200, { id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 },
      content: [{ type: 'text', text: JSON.stringify({ reply: 'Warmer now.', changes: [{ setting: 'temp', value: 35 }] }) }] });
  }); });
  return new Promise(ok => srv.listen(0, '127.0.0.1', () => ok(Object.assign(s, { port: srv.address().port, close: () => { srv.close(); srv.closeAllConnections(); } }))));
}

async function part(name, exe) {
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'pa-test-')), srv = await server(); let bad = 0, a, p;
  const check = (what, ok, got) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} [${name}] ${what}${ok ? '' : ' - got: ' + JSON.stringify(got)}`); };
  const is = (what, got, want) => check(what, JSON.stringify(got) === JSON.stringify(want), got);
  const launch = async () => {
    const env = { ...process.env, ANTHROPIC_BASE_URL: 'http://127.0.0.1:' + srv.port }; delete env.ELECTRON_RUN_AS_NODE;
    a = await _electron.launch({ executablePath: exe || require('electron'), env, args: [
      ...(linux ? ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--password-store=basic'] : []), '--user-data-dir=' + T, ...(exe ? [] : [ROOT])] });
    if (linux) await a.evaluate(({ safeStorage }) => safeStorage.setUsePlainTextEncryption(true));
    is('uses the temporary data folder', path.resolve(await a.evaluate(({ app }) => app.getPath('userData'))).toLowerCase(), path.resolve(T).toLowerCase());
    p = await a.firstWindow(); p.setDefaultTimeout(8000);
    p.on('pageerror', e => check('no page error', false, e.message));
    await p.waitForFunction(() => document.querySelector('#list .pick') && !/Opening|Loading/.test(note.textContent) && cv.width > 300);
  };
  const until = (f, arg) => p.waitForFunction(f, arg).then(() => true, () => false);
  const lastMsg = () => p.locator('#log > div').last().textContent();
  const say = async t => { await p.fill('#box', t); await p.click('#send'); };
  const answered = re => until(s => new RegExp(s).test(document.querySelector('#log').lastElementChild.textContent), re);
  const menu = (m, l) => a.evaluate(({ Menu }, [m, l]) => Menu.getApplicationMenu().items.find(i => i.label === m).submenu.items.find(i => i.label.startsWith(l)).click(), [m, l]);
  const addKey = async k => { if (!await p.evaluate(() => keybox.open)) await p.click('#keys'); await p.fill('#key', k); await p.click('#keyok'); };
  const connect = async () => { await addKey(GOOD); check('good key is accepted', await until(() => !keybox.open && note.textContent === 'Claude is connected.'), await p.textContent('#keysay')); };
  const warmth = () => p.evaluate(async () => { await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); const c = document.createElement('canvas'); c.width = c.height = 40; const x = c.getContext('2d'); x.drawImage(cv, 0, 0, 40, 40); const d = x.getImageData(0, 0, 40, 40).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] - d[i + 2]; return s / 1600; });

  const PARTS = {
    async assistant() {
      await launch(); const start = await p.inputValue('#temp'), cool = await warmth();
      await say('warmer'); check('without a key it asks for one', await until(() => keybox.open), await lastMsg());
      await addKey('sk-ant-wrong-1234567890'); check('wrong key is refused', await until(() => /did not accept/.test(keysay.textContent)), await p.textContent('#keysay'));
      await connect(); await say('warmer please'); check('reply is shown', await answered('^Warmer now'), await lastMsg());
      is('slider moved', await p.inputValue('#temp'), '35'); const warm = await warmth(); check('the picture itself got warmer', warm > cool + 5, [cool, warm]);
      const b = srv.last.body, m = b.messages; is('model', b.model, 'claude-opus-5-6'); is('fallback', [b.fallbacks, srv.last.beta], ['default', 'server-side-fallback-2026-07-01']);
      is('two pictures and the request', m.at(-1).content.map(c => c.type), ['image', 'image', 'text']); is('last turn is yours', m.at(-1).role, 'user');
      await p.locator('#temp').focus(); await menu('Edit', 'Undo'); check('menu Undo', await until(v => temp.value === v, start), await p.inputValue('#temp'));
      await menu('Edit', 'Redo'); check('menu Redo', await until(() => temp.value === '35'), await p.inputValue('#temp'));
      srv.mode = 'slow'; await say('slow'); await until(() => send.textContent === 'Stop'); await p.click('#send'); check('Stop works', await until(() => send.textContent === 'Send'), await p.textContent('#send'));
      srv.mode = 'credit'; await say('x'); check('out of credit is explained', await answered('out of credit'), await lastMsg());
    },
    async files() {
      await launch(); is('font is loaded', await p.evaluate(() => document.fonts.load('16px "IBM Plex Sans"').then(f => f.length > 0)), true);
      const f = path.join(T, 'out.jpg'); await a.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }); }, f);
      await menu('File', 'Save'); check('Save says Saved', await until(() => note.textContent === 'Saved'), await p.textContent('#note'));
      const j = fs.existsSync(f) ? fs.readFileSync(f) : Buffer.alloc(0); check('a real JPEG was written', j.length > 50000 && j.subarray(0, 3).toString('hex') === 'ffd8ff', j.length);
      is('window security', await a.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences(); return [w.contextIsolation, w.sandbox, w.nodeIntegration]; }), [true, true, false]);
      is('no Node in the page', await p.evaluate(() => [typeof require, typeof process]), ['undefined', 'undefined']);
      is('internet is blocked for the page', await p.evaluate(() => fetch('https://example.com').then(() => 'open', () => 'blocked')), 'blocked');
      for (const u of ['..%2fmain.js', '..%5cmain.js', '%2e%2e%5c%2e%2e%5cmain.js']) is('cannot read outside the page folder: ' + u, await p.evaluate(u => fetch('app://editor/' + u).then(r => r.status), u), 404);
      if (process.argv.includes('--shots')) await p.screenshot({ path: path.join(os.tmpdir(), 'pa-shot.png') });
    },
    async restart() {
      await launch(); await connect(); is('starts with one chat', await p.locator('#list .pick').count(), 1);
      await p.setInputFiles('#file', path.join(ROOT, '..', 'photo-assistant', 'sample.jpg')); check('own photo opens in a new chat', await until(() => document.querySelectorAll('#list .pick').length === 2 && !document.body.hasAttribute('data-empty')), await p.textContent('#note'));
      await say('warmer'); check('reply is shown', await answered('^Warmer now'), await lastMsg()); await p.waitForTimeout(500);
      const enc = fs.readFileSync(path.join(T, 'claude-key.bin')); if (!linux) is('key on disk is encrypted', enc.includes(GOOD), false);
      await a.close(); await launch();
      is('after restart: both chats', await p.locator('#list .pick').count(), 2); is('after restart: the edit', await p.inputValue('#temp'), '35'); is('after restart: the photo', await p.evaluate(() => document.body.hasAttribute('data-empty')), false);
      is('after restart: the key', await p.evaluate(async () => (await native.hasKey()).value), true); await say('again'); await until(() => send.textContent === 'Send'); check('the saved key still works', /^Warmer now/.test(await lastMsg()), await lastMsg());
      await menu('File', 'New chat'); check('New chat is empty', await until(() => document.body.hasAttribute('data-empty')), 'not empty');
      await p.click('#keys'); await p.click('#keyoff'); await until(() => keyoff.hidden); is('Remove key deletes it', fs.existsSync(path.join(T, 'claude-key.bin')), false);
    }
  };
  try { await PARTS[name](); } catch (e) { check('ran to the end', false, e.message); }
  await a?.close().catch(() => {}); srv.close(); fs.rmSync(T, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  process.exit(bad ? 1 : 0);
}

const args = process.argv.slice(2), i = args.indexOf('--part'), exe = args.find((x, n) => /\.exe$/i.test(x) && n !== i + 1);
if (i >= 0) part(args[i + 1], exe);
else Promise.all(['assistant', 'files', 'restart'].map(n => new Promise(done => {
  const c = spawn(process.execPath, [__filename, '--part', n, ...args], { stdio: 'inherit' }), t = setTimeout(() => { console.log(`FAIL [${n}] took longer than 90 seconds`); c.kill(); }, 90000);
  c.on('exit', code => { clearTimeout(t); done(code === 0); });
}))).then(r => { const ok = r.every(Boolean); console.log(ok ? '\nALL PARTS PASSED' : '\nSOMETHING FAILED'); process.exit(ok ? 0 : 1); });
