// Drives the real program against a pretend Ollama server. No AI model and no internet are needed.
//   npm test                     tests the source
//   npm test -- "C:\...\X.exe"   tests a built program instead
// The parts share nothing (own server, own data folder), so they run at the same time.
// On Linux without a screen, run it as: xvfb-run -a npm test
const { _electron } = require('playwright-core'), { spawn } = require('child_process');
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..'), linux = process.platform === 'linux';

function server() {
  const s = { mode: 'ok', last: null, models: ['qwen3.5:9b'] };
  const srv = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d).on('end', async () => {
    const send = (code, o) => { r.statusCode = code; r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(o)); };
    if (q.url === '/api/version') return send(200, { version: 'test' });
    if (q.url === '/api/tags') return send(200, { models: s.models.map(name => ({ name })) });
    if (q.url === '/api/generate') return send(200, { done: true });
    if (q.url === '/api/pull') { const m = JSON.parse(b).model; for (const completed of [10, 60, 100]) { r.write(JSON.stringify({ status: 'pulling', digest: 'a', total: 100, completed }) + '\n'); await new Promise(ok => setTimeout(ok, 900)); } s.models.push(m); return r.end('{"status":"success"}\n'); }
    s.last = { url: q.url, body: JSON.parse(b) };
    if (s.mode === 'slow') return;
    if (s.mode === 'memory') return send(500, { error: 'model requires more system memory than is available' });
    if (s.mode === 'junk') return send(200, { message: { role: 'assistant', content: '{"reply":"cut o' } });
    send(200, { message: { role: 'assistant', content: JSON.stringify({ subject: { left: 400, top: 200, right: 600, bottom: 900 }, changes: [{ setting: 'temp', value: 35 }, { setting: 'bgBlur', value: 20 }], reply: 'Warmer now.' }) } });
  }); });
  return new Promise(ok => srv.listen(0, '127.0.0.1', () => ok(Object.assign(s, { port: srv.address().port, close: () => { srv.close(); srv.closeAllConnections(); } }))));
}

async function part(name, exe) {
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'pa-test-')), srv = await server(); let bad = 0, a, p;
  const check = (what, ok, got) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} [${name}] ${what}${ok ? '' : ' - got: ' + JSON.stringify(got)}`); };
  const is = (what, got, want) => check(what, JSON.stringify(got) === JSON.stringify(want), got);
  const launch = async () => {
    const env = { ...process.env, PA_AI_PORT: String(srv.port) }; delete env.ELECTRON_RUN_AS_NODE;
    a = await _electron.launch({ executablePath: exe || require('electron'), env, args: [
      ...(linux ? ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []), '--user-data-dir=' + T, ...(exe ? [] : [ROOT])] });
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
  const warmth = () => p.evaluate(async () => { await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); const c = document.createElement('canvas'); c.width = c.height = 40; const x = c.getContext('2d'); x.drawImage(cv, 0, 0, 40, 40); const d = x.getImageData(0, 0, 40, 40).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] - d[i + 2]; return s / 1600; });

  const PARTS = {
    async assistant() {
      await launch(); const start = await p.inputValue('#temp'), cool = await warmth();
      srv.models = []; await say('warmer'); check('without a model it opens the panel', await until(() => aibox.open && !aiget.hidden), await p.textContent('#aisay'));
      await p.click('#aiget'); check('download shows progress', await until(() => /Downloading, \d+%/.test(aisay.textContent) && !aibar.hidden), await p.textContent('#aisay'));
      check('download finishes', await until(() => /^Ready/.test(aisay.textContent)), await p.textContent('#aisay')); is('it downloaded the right model', srv.models, ['qwen3.5:9b']); await p.click('#aino');
      await say('warmer please'); check('reply is shown', await answered('^Warmer now'), await lastMsg());
      is('slider moved', await p.inputValue('#temp'), '35'); is('the oval is placed on the subject', await p.evaluate(() => ['areaX', 'areaY', 'areaW', 'areaH'].map(k => document.getElementById(k).value)), ['50', '55', '23', '77']); const warm = await warmth(); check('the picture itself got warmer', warm > cool + 5, [cool, warm]);
      const b = srv.last.body, m = b.messages; is('model', [srv.last.url, b.model], ['/api/chat', 'qwen3.5:9b']);
      is('rules first, your request last with two pictures', [m[0].role, m.at(-1).role, m.at(-1).images.map(x => Buffer.from(x, 'base64').subarray(0, 2).toString('hex'))], ['system', 'user', ['ffd8', 'ffd8']]);
      await p.locator('#temp').focus(); await menu('Edit', 'Undo'); check('menu Undo', await until(v => temp.value === v, start), await p.inputValue('#temp'));
      await menu('Edit', 'Redo'); check('menu Redo', await until(() => temp.value === '35'), await p.inputValue('#temp'));
      srv.mode = 'slow'; await say('slow'); await until(() => send.textContent === 'Stop'); await p.click('#send'); check('Stop works', await until(() => send.textContent === 'Send'), await p.textContent('#send'));
      srv.mode = 'memory'; await say('x'); check('too little memory is explained', await answered('not enough free memory'), await lastMsg());
      srv.mode = 'junk'; await say('y'); check('a broken answer changes nothing', await answered('Nothing was changed') && await p.inputValue('#temp') === '35', await lastMsg());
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
      await launch(); is('starts with one chat', await p.locator('#list .pick').count(), 1);
      await p.setInputFiles('#file', path.join(ROOT, '..', 'photo-assistant', 'sample.jpg')); check('own photo opens in a new chat', await until(() => document.querySelectorAll('#list .pick').length === 2 && !document.body.hasAttribute('data-empty')), await p.textContent('#note'));
      await say('warmer'); check('reply is shown', await answered('^Warmer now'), await lastMsg()); await p.waitForTimeout(500);
      await a.close(); await launch();
      is('after restart: both chats', await p.locator('#list .pick').count(), 2); is('after restart: the edit', await p.inputValue('#temp'), '35'); is('after restart: the photo', await p.evaluate(() => document.body.hasAttribute('data-empty')), false);
      await say('again'); check('the assistant still works', await until(() => send.textContent === 'Send' && /^Warmer now/.test(document.querySelector('#log').lastElementChild.textContent)), await lastMsg());
      await menu('File', 'New chat'); check('New chat is empty', await until(() => document.body.hasAttribute('data-empty')), 'not empty');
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
