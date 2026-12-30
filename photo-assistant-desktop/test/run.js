const { _electron } = require('playwright'), http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'pa-')), out = process.argv[2]; let last, mode = 'ok';
const srv = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d).on('end', () => { r.setHeader('content-type', 'application/json');
  if (q.headers.authorization !== 'Bearer sk-ant-test-1234567890') { r.statusCode = 401; return r.end('{"type":"error","error":{"type":"authentication_error","message":"no"}}'); }
  if (q.url.startsWith('/v1/models')) return r.end('{"data":[],"has_more":false}');
  last = { url: q.url, beta: q.headers['anthropic-beta'], body: JSON.parse(b) };
  if (mode === 'slow') return; if (mode === 'credit') { r.statusCode = 400; return r.end('{"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low"}}'); }
  r.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'text', text: JSON.stringify({ reply: 'Warmer now.', changes: [{ setting: 'temp', value: 35 }] }) }] })); }); }).listen(8130);
(async () => {
  const launch = async () => { const a = await _electron.launch({ executablePath: require('electron'), args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--password-store=basic', '--user-data-dir=' + T, path.join(__dirname, '..')], env: { ...process.env, ANTHROPIC_BASE_URL: 'http://localhost:8130' } });
    await a.evaluate(({ safeStorage }) => safeStorage.setUsePlainTextEncryption(true)); a.process().stderr.on('data', d => /ask|key:/.test(d) && console.log('MAIN', String(d).trim())); const p = await a.firstWindow(); p.on('pageerror', e => console.log('PAGE ERR', e.message)); p.on('console', m => m.type() === 'error' && console.log('CONSOLE', m.text())); p.setDefaultTimeout(4000); await p.waitForTimeout(2500); return [a, p]; };
  let [a, p] = await launch(); const w = ms => p.waitForTimeout(ms), log = () => p.locator('#log > div').last().textContent(), say = async t => { await p.fill('#box', t); await p.click('#send'); await w(1200); };
  const menu = (m, l) => a.evaluate(({ Menu }, [m, l]) => Menu.getApplicationMenu().items.find(i => i.label === m).submenu.items.find(i => i.label.startsWith(l)).click(), [m, l]);
  console.log('font', await p.evaluate(() => document.fonts.check('16px Fredoka')), 'node in page', await p.evaluate(() => typeof require), 'temp', await p.inputValue('#temp'));
  await p.screenshot({ path: path.join(out, 'n1.png') });
  await say('warmer'); console.log('no key:', await log(), '| dialog', await p.evaluate(() => keybox.open)); await p.screenshot({ path: path.join(out, 'n2.png') });
  await p.fill('#key', 'sk-ant-wrong-1234567890'); await p.click('#keyok'); await w(700); console.log('wrong key:', await p.textContent('#keysay'));
  await p.fill('#key', 'sk-ant-test-1234567890'); await p.click('#keyok'); await w(700); console.log('right key:', await p.textContent('#keysay'), await a.evaluate(({safeStorage}) => [safeStorage.isEncryptionAvailable(), safeStorage.getSelectedStorageBackend()]), await p.textContent('#note'), await p.evaluate(() => keybox.open));
  await say('warmer please'); console.log('reply:', await log(), 'temp', await p.inputValue('#temp'));
  const m = last.body.messages; console.log(last.url, last.beta, last.body.model, last.body.fallbacks, 'roles', m.map(x => x.role).join(), 'parts', m.at(-1).content.map(c => c.type).join(), 'enum', last.body.output_config.format.schema.properties.changes.items.properties.setting.enum.length);
  await p.locator('#temp').focus(); await menu('Edit', 'Undo'); await w(300); console.log('menu undo temp', await p.inputValue('#temp'));
  mode = 'slow'; await say('slow'); await p.click('#send'); await w(500); console.log('stopped:', await p.textContent('#send'), '|', await log()); mode = 'credit'; await say('x'); console.log('credit:', await log()); mode = 'ok';
  const f = path.join(T, 'out.jpg'); await a.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }); }, f); await menu('File', 'Save'); await w(1500); console.log('saved bytes', fs.statSync(f).size, fs.readFileSync(f).subarray(0, 2).toString('hex'));
  await menu('File', 'New chat'); await w(400); console.log('empty', await p.evaluate(() => document.body.hasAttribute('data-empty')));
  console.log('blocked outside:', await p.evaluate(() => fetch('https://example.com').then(() => 'NO', () => 'yes')), 'escape:', await p.evaluate(() => fetch('app://editor/..%2fmain.js').then(r => r.status)));
  await a.close(); [a, p] = await launch(); console.log('after restart: chats', await p.locator('#list .pick').count(), 'key kept', await p.evaluate(async () => (await native.hasKey()).value)); await a.close(); srv.close(); srv.closeAllConnections();
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
