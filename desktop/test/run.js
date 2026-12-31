// Drives the real program against a pretend llama.cpp engine. The AI model and the internet are not needed.
//   npm test                     tests the source
//   npm test -- "C:\...\X.exe"   tests a built program instead (on Linux: its full path)
//   npm test -- --lite           tests LazyRoom Lite
// The parts share nothing (own server, own data folder), so they run at the same time.
// On Linux without a screen, run it as: xvfb-run -a npm test
const { _electron } = require('playwright-core'), { spawn } = require('child_process');
const http = require('http'), crypto = require('crypto'), fs = require('fs'), os = require('os'), path = require('path');
const args = process.argv.slice(2), ROOT = path.join(__dirname, '..'), linux = process.platform === 'linux';

const LITE = args.includes('--lite'); // tests LazyRoom Lite
const SLOW = Number(process.env.PA_SLOW) || 1; // a slow computer: wait this many times longer, and run two parts at a time
const BIRD = path.join(__dirname, 'bird.jpg');
const FAKE = ['a', 'b'].map(name => { const data = Buffer.alloc(3e6, name); return { name, data, size: data.length, sha: crypto.createHash('sha256').update(data).digest('hex') }; });
function server() {
  const s = { mode: 'ok', last: null, ranges: [], spoil: false };
  const srv = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d).on('end', async () => {
    const send = (code, o) => { r.statusCode = code; r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(o)); };
    const f = FAKE.find(f => q.url === '/' + f.name);
    if (f) { const from = Number(q.headers.range?.match(/\d+/)[0] || 0); s.ranges.push(f.name + from); let data = f.data.subarray(from); if (s.spoil) { s.spoil = false; data = Buffer.alloc(data.length, 'x'); }
      r.writeHead(from ? 206 : 200, { 'content-length': data.length }); r.write(data.subarray(0, 1e6)); await new Promise(ok => setTimeout(ok, 1200)); if (f.name === 'a' && !from && s.cut) { s.cut = false; return r.destroy(); } return r.end(data.subarray(1e6)); }
    s.last = { url: q.url, body: JSON.parse(b) };
    if (s.mode === 'slow') return;
    if (s.mode === 'memory') return send(500, { error: { message: 'failed to allocate memory' } });
    if (s.mode === 'junk') return send(200, { choices: [{ message: { role: 'assistant', content: '{"reply":"cut o' } }] });
    if (s.mode === 'mask') return send(200, { choices: [{ message: { role: 'assistant', content: JSON.stringify({ subject: { left: 40, top: 20, right: 60, bottom: 90 }, changes: [{ setting: 'exposure', value: -1 }, { setting: 'bgExposure', value: -1 }], masks: [{ where: 'top', changes: [{ setting: 'exposure', value: -1.5 }] }], reply: 'Darker sky.' }) } }] });
    send(200, { choices: [{ message: { role: 'assistant', content: JSON.stringify({ subject: { left: 400, top: 200, right: 600, bottom: 900 }, changes: [{ setting: 'temp', value: 35 }, { setting: 'bgBlur', value: 20 }], reply: 'Warmer now.' }) } }] });
  }); });
  return new Promise(ok => srv.listen(0, '127.0.0.1', () => ok(Object.assign(s, { port: srv.address().port, close: () => { srv.close(); srv.closeAllConnections(); } }))));
}

// A small RAW photo made here: a grey ramp, with a bright patch on the right whose detail lies above white in the preview-less view.
function dng(w = 1200, h = 800) {
  const px = Buffer.alloc(w * h * 2); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = x < w * .6 ? 1500 + 9000 * x / w : (y >> 6) % 2 ? 64000 : 44000; px.writeUInt16LE(Math.round(v), (y * w + x) * 2); }
  const rat = a => { const b = Buffer.alloc(a.length * 8); a.forEach((v, i) => { b.writeInt32LE(Math.round(v * 10000), i * 8); b.writeInt32LE(10000, i * 8 + 4); }); return b; }, sh = a => { const b = Buffer.alloc(a.length * 2); a.forEach((v, i) => b.writeUInt16LE(v, i * 2)); return b; }, lo = v => { const b = Buffer.alloc(4); b.writeUInt32LE(v); return b; }, st = s => Buffer.from(s + '\0');
  const tags = [[254, 4, lo(0)], [256, 4, lo(w)], [257, 4, lo(h)], [258, 3, sh([16])], [259, 3, sh([1])], [262, 3, sh([32803])], [271, 2, st('Test')], [272, 2, st('Test Camera')], [273, 4, null], [274, 3, sh([1])], [277, 3, sh([1])], [278, 4, lo(h)], [279, 4, lo(px.length)], [33421, 3, sh([2, 2])], [33422, 1, Buffer.from([0, 1, 1, 2])], [50706, 1, Buffer.from([1, 4, 0, 0])], [50708, 2, st('Test Camera')], [50714, 4, lo(0)], [50717, 4, lo(65535)], [50721, 10, rat([3.2406, -1.5372, -.4986, -.9689, 1.8758, .0415, .0557, -.204, 1.057])], [50728, 5, rat([1, 1, 1])], [50778, 3, sh([21])]];
  const size = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 10: 8 }, head = 8 + 2 + tags.length * 12 + 4, extra = []; let at = head; const ifd = Buffer.alloc(head); ifd.write('II'); ifd.writeUInt16LE(42, 2); ifd.writeUInt32LE(8, 4); ifd.writeUInt16LE(tags.length, 8);
  const more = tags.filter(t => t[2]?.length > 4).reduce((a, t) => a + t[2].length + t[2].length % 2, 0);
  tags.forEach(([id, ty, v], i) => { const o = 10 + i * 12; v ??= lo(head + more); ifd.writeUInt16LE(id, o); ifd.writeUInt16LE(ty, o + 2); ifd.writeUInt32LE(v.length / size[ty], o + 4); if (v.length <= 4) v.copy(ifd, o + 8); else { ifd.writeUInt32LE(at, o + 8); const pad = v.length % 2 ? Buffer.concat([v, Buffer.alloc(1)]) : v; extra.push(pad); at += pad.length; } });
  return Buffer.concat([ifd, ...extra, px]);
}

async function part(name, exe) {
  const T = fs.mkdtempSync(path.join(process.platform === 'darwin' ? fs.realpathSync(os.tmpdir()) : os.tmpdir(), 'pa-test-')), M = path.join(T, 'ai'), srv = await server(); fs.mkdirSync(M); if (name !== 'assistant') for (const f of FAKE) fs.writeFileSync(path.join(M, f.name), f.data); let bad = 0, first = true, a, p;
  const check = (what, ok, got) => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} [${name}] ${what}${ok ? '' : ' - got: ' + JSON.stringify(got)}`); };
  const is = (what, got, want) => check(what, JSON.stringify(got) === JSON.stringify(want), got);
  const launch = async (outline = false) => { // the outline model is large, so only the part that tests it loads it
    const env = { ...process.env, PA_AI_TEST: JSON.stringify({ port: srv.port, lite: LITE || name === 'lite', dir: M, files: FAKE.map(f => ({ name: f.name, size: f.size, sha: f.sha, url: 'http://127.0.0.1:' + srv.port + '/' + f.name })) }) }; if (outline) delete env.PA_NO_CUTOUT; else env.PA_NO_CUTOUT = '1'; delete env.ELECTRON_RUN_AS_NODE;
    a = await _electron.launch({ executablePath: exe || require('electron'), env, args: [
      ...(linux ? [...(process.getuid() ? [] : ['--no-sandbox']), '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : []), ...(process.platform === 'darwin' ? ['--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'] : []), '--user-data-dir=' + T, ...(exe ? [] : [ROOT])] });
    is('uses the temporary data folder', path.resolve(await a.evaluate(({ app }) => app.getPath('userData'))).toLowerCase(), path.resolve(T).toLowerCase());
    p = await a.firstWindow(); p.setDefaultTimeout(8000 * SLOW); if (process.platform === 'darwin') await p.setViewportSize({ width: 1424, height: 835 }); // the same size as elsewhere, also on a small screen
    p.on('pageerror', e => check('no page error', false, e.message));
    await p.waitForFunction(() => document.querySelector('#list .pick'));
    if (first) { first = false; is('starts empty, without an example photo', await p.evaluate(() => [document.body.hasAttribute('data-empty'), document.querySelectorAll('#list .pick').length]), [true, 1]); await p.setInputFiles('#file', BIRD); }
    await p.waitForFunction(() => !/Opening|Loading/.test(note.textContent) && cv.width > 300);
  };
  const until = (f, arg) => p.waitForFunction(f, arg).then(() => true, () => false);
  const lastMsg = () => p.locator('#log > div').last().textContent();
  const say = async t => { await p.fill('#box', t); await p.click('#send'); };
  const WARM = LITE ? '^I made the photo warmer' : '^Warmer now', TEMP = LITE ? '20' : '35';
  const answered = re => until(s => new RegExp(s).test(document.querySelector('#log').lastElementChild.textContent), re);
  const menu = (m, l) => a.evaluate(({ Menu }, [m, l]) => Menu.getApplicationMenu().items.find(i => i.label === m).submenu.items.find(i => i.label.startsWith(l)).click(), [m, l]);
  const warmth = () => p.evaluate(async () => { await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); const c = document.createElement('canvas'); c.width = c.height = 40; const x = c.getContext('2d'); x.drawImage(cv, 0, 0, 40, 40); const d = x.getImageData(0, 0, 40, 40).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] - d[i + 2]; return s / 1600; });

  const settle = () => p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  const light = async (x, y) => { await settle(); return p.evaluate(([x, y]) => { const c = document.createElement('canvas'); c.width = c.height = 8; const g = c.getContext('2d'), n = Math.round(cv.width * .02); g.drawImage(cv, cv.width * x - n / 2, cv.height * y - n / 2, n, n, 0, 0, 8, 8); const d = g.getImageData(0, 0, 8, 8).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return Math.round(s / 192); }, [x, y]); };
  const slide = (id, v) => p.evaluate(([id, v]) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, [id, v]);
  const drag = async (...pts) => { const b = await p.locator('#cv').boundingBox(), at = ([x, y]) => [b.x + b.width * x, b.y + b.height * y]; await p.mouse.move(...at(pts[0])); await p.mouse.down(); for (const q of pts.slice(1)) await p.mouse.move(...at(q), { steps: 6 }); await p.mouse.up(); };
  const add = k => p.click(`[data-add="${k}"]`), masks = () => p.locator('#mlist li').count(), openMasks = () => p.click('[data-g="Masks"] summary');
  const plain = async () => { if (await p.locator('#reset').isEnabled()) await p.click('#reset'); await openMasks(); };
  const shot = async n => { if (args.includes('--shots')) await p.screenshot({ path: path.join(os.tmpdir(), 'pa-' + n + '.png') }); };

  let kept = null; // size, brightness at one place, and how far it is from an earlier saved photo when both are made small
  const size = async (f, x = .5, was) => { const r = await p.evaluate(async ([b64, x, old]) => { const i = new Image(); i.src = 'data:;base64,' + b64; await i.decode(); const c = document.createElement('canvas'), n = 64; c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, n, n); const d = [...g.getImageData(0, 0, n, n).data]; let s = 0, m = 0; if (old) d.forEach((v, j) => { const q = Math.abs(v - old[j]); s += q; m = Math.max(m, q); });
    const w = Math.round(i.width * .02); g.drawImage(i, i.width * x - w / 2, i.height * .5 - w / 2, w, w, 0, 0, 8, 8); const e = g.getImageData(0, 0, 8, 8).data; let l = 0; for (let j = 0; j < e.length; j += 4) l += e[j] + e[j + 1] + e[j + 2]; return { w: i.width, h: i.height, light: Math.round(l / 192), differs: s / d.length, worst: m, d }; }, [fs.readFileSync(f).toString('base64'), x, was && kept]); if (!was) kept = r.d; delete r.d; return r; };
  const PARTS = {
    async masks() {
      await launch(); await plain(); const L = [.15, .5], R = [.85, .5], l0 = await light(...L), r0 = await light(...R);
      is('no outline button without the model', await p.locator('[data-add="subject"]').isVisible(), false);
      await add('brush'); await slide('m-exposure', 2); is('an empty brush changes nothing', await light(...L), l0);
      await drag([.1, .5], [.2, .5]); const l1 = await light(...L); check('painting changes that place', l1 > l0 + 15, [l0, l1]); is('and nothing else', await light(...R), r0); await shot('brush');
      await menu('Edit', 'Undo'); is('undo takes the stroke away', await light(...L), l0); await menu('Edit', 'Redo'); is('redo brings it back', await light(...L), l1);
      await p.click('#mp-erase'); await slide('b-size', 40); await slide('b-soft', 0); await drag([.08, .5], [.22, .5]); is('erasing puts it back', await light(...L), l0);
      await add('linear'); await slide('m-exposure', -2); await drag([.1, .5], [.5, .5]); const g = [await light(...L), await light(...R)]; check('linear gradient works on one side only', g[0] < l0 - 15 && g[1] === r0, [l0, r0, g]); await shot('linear');
      await p.check('#k-inv'); const v = [await light(...L), await light(...R)]; check('invert swaps the sides', v[0] > g[0] + 10 && v[1] < r0 - 15, v);
      await p.locator('#mlist li').nth(1).getByText('Hide').click(); is('a hidden mask does nothing', [await light(...L), await light(...R)], [l0, r0]);
      await add('radial'); await slide('m-exposure', 2); await drag([.85, .5], [.95, .65]); const c = [await light(...L), await light(...R)]; check('radial gradient lights its middle only', c[0] === l0 && c[1] > r0 + 15, c); await shot('radial');
      await p.locator('#mlist li').nth(2).getByText('Delete').click(); is('delete removes it', [await masks(), await light(...R)], [2, r0]);
      await add('bright'); await slide('m-exposure', -1); await add('dark'); await slide('m-exposure', 1); check('bright and dark areas change the picture', (await light(...L)) !== l0 || (await light(...R)) !== r0, 'no change');
      while (await masks() < 8) await add('radial'); is('stops at eight masks', await p.locator('[data-add="brush"]').isDisabled(), true); await p.click('#reset'); is('reset removes them all', [await masks(), await light(...L)], [0, l0]);
      const b = await p.locator('#cv').boundingBox(); await p.mouse.move(b.x + b.width * .15, b.y + b.height * .5); for (let i = 0; i < 6; i++) await p.mouse.wheel(0, -100); await settle(); check('the wheel zooms in', parseInt(await p.textContent('#zfit')) > 60, await p.textContent('#zfit'));
      await add('brush'); await slide('b-size', 12); await slide('m-exposure', 2); const z = await p.locator('#cv').boundingBox(), m = [(b.x + b.width * .15 - z.x) / z.width, (b.y + b.height * .5 - z.y) / z.height]; await drag(m, [m[0] + .01, m[1]]); await p.click('#zfit'); await settle();
      check('paint lands under the mouse when zoomed in', await light(...L) > l0 + 15 && await light(...R) === r0, [l0, await light(...L), await light(...R)]);
      const e0 = await light(...R); await slide('dehaze', 60); check('dehaze changes the picture', await light(...R) !== e0, e0); await slide('dehaze', 0); await slide('noise', 60); check('noise reduction keeps the brightness', Math.abs(await light(...R) - r0) < 6, [r0, await light(...R)]); await slide('noise', 0);
      const f = path.join(T, 'm.jpg'), red = await p.evaluate(() => { document.getElementById('k-show').click(); return document.getElementById('k-show').checked; }); await a.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }); }, f); await menu('File', 'Save'); await until(() => note.textContent === 'Saved');
      const px = await p.evaluate(async b64 => { const i = new Image(); i.src = 'data:image/jpeg;base64,' + b64; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 1; const g = c.getContext('2d'); g.drawImage(i, i.width * .15, i.height * .5, 8, 8, 0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3); }, fs.readFileSync(f).toString('base64')); check('the saved photo has the edit but not the red', red && px[0] - px[1] < 60 && px[0] + px[1] + px[2] > (l0 + 15) * 3, [red, px]);
      srv.mode = 'mask'; const t0 = await light(.85, .06), low = await light(.85, .9); await say('darken the sky'); check('the assistant adds a mask', await answered(LITE ? 'top of the photo darker.*Top: exposure' : '^Darker sky.*Top: exposure'), await lastMsg()); check('and it darkens the top', await light(.85, .06) < t0 - 10, [t0, await light(.85, .06)]); is('and leaves the rest of the photo alone', await light(.85, .9), low); is('in the list', await masks(), 2); await say('make the sky darker again'); await until(() => send.textContent === 'Send'); await settle(); is('asking again reuses that mask', await masks(), 2);
      await p.locator('#mlist .pick').first().click(); await settle(); if (await p.locator('#mopt').isVisible()) await p.uncheck('#k-show');
      const keep = await light(...L); await p.waitForTimeout(500); await a.close(); await launch(); const back = [await masks(), await light(...L)]; check('after restart: the masks', back[0] === 2 && Math.abs(back[1] - keep) < 3, [keep, ...back]);
    },
    async outline() {
      await launch(true); await plain(); const B = [.47, .6], O = [.15, .5], N = [.40, .4], b0 = await light(...B), o0 = await light(...O), n0 = await light(...N); p.setDefaultTimeout(60000 * SLOW);
      const t = Date.now(); await add('subject'); check('finds the subject', await until(() => document.querySelectorAll('#mlist li').length === 1), await p.textContent('#note')); console.log(`     [outline] took ${((Date.now() - t) / 1000).toFixed(1)} s, the first time`); await shot('subject-red');
      await slide('m-exposure', 1.5); const b1 = await light(...B); check('brightens the bird and not its surroundings', b1 > b0 + 15 && await light(...O) === o0 && Math.abs(await light(...N) - n0) < 3, [b0, b1, o0, await light(...O), n0, await light(...N)]); await shot('subject');
      await p.locator('#mlist li').first().getByText('Delete').click(); await add('background'); await until(() => document.querySelectorAll('#mlist li').length === 1); await slide('m-exposure', -1.5); check('background is the opposite', Math.abs(await light(...B) - b0) < 3 && await light(...O) < o0 - 15, [b0, await light(...B), o0, await light(...O)]);
      await p.click('#reset'); await p.click('[data-g^="Subject"] summary'); await p.click('#cut'); check('exact outline replaces the oval', await until(() => document.getElementById('l-areaX').hidden), 'oval still shown'); await slide('bgBlur', 80); await slide('bgExposure', -1); const w = await light(...O); check('background sliders follow the outline', Math.abs(await light(...B) - b0) < 3 && w < o0 - 10, [b0, await light(...B), o0, w]); await shot('cut');
      await p.waitForTimeout(500); await a.close(); await launch(); check('after restart: the outline is remembered', await until(() => true) && (await p.waitForTimeout(800), Math.abs(await light(...B) - b0) < 3 && Math.abs(await light(...O) - w) < 3), [b0, await light(...B), w, await light(...O)]);
    },
    async assistant() {
      await launch(); const start = await p.inputValue('#temp'), cool = await warmth();
      await say('warmer'); check('without a model it opens the panel', await until(() => aibox.open && !aiget.hidden), await p.textContent('#aisay'));
      srv.spoil = true; await p.click('#aiget'); check('a damaged download is refused', await until(() => /^The download stopped/.test(aisay.textContent)) && fs.readdirSync(M).length === 0, [await p.textContent('#aisay'), fs.readdirSync(M)]);
      srv.ranges.length = 0; srv.cut = true; await p.click('#aiget'); check('download shows progress', await until(() => /Downloading, \d+%/.test(aisay.textContent) && !aibar.hidden), await p.textContent('#aisay'));
      check('download finishes', await until(() => /^Ready/.test(aisay.textContent)), await p.textContent('#aisay')); is('it carried on after a dropped connection', [srv.ranges[0], /^a[1-9]/.test(srv.ranges[1]), srv.ranges.at(-1)], ['a0', true, 'b0']); is('the files are complete', FAKE.map(f => fs.readFileSync(path.join(M, f.name)).equals(f.data)), [true, true]); await p.click('#aino');
      await say('warmer please'); check('reply is shown', await answered('^Warmer now'), await lastMsg());
      is('slider moved', await p.inputValue('#temp'), '35'); is('the oval is placed on the subject', await p.evaluate(() => ['areaX', 'areaY', 'areaW', 'areaH'].map(k => document.getElementById(k).value)), ['50', '55', '23', '77']); const warm = await warmth(); check('the picture itself got warmer', warm > cool + 5, [cool, warm]);
      const b = srv.last.body, m = b.messages; is('address', srv.last.url, '/v1/chat/completions'); is('masks are not offered unless a place is named', 'masks' in b.response_format.json_schema.schema.properties, false);
      is('rules first, your request last with two pictures', [m[0].role, m.at(-1).role, m.at(-1).content.filter(x => x.type === 'image_url').map(x => Buffer.from(x.image_url.url.split(',')[1], 'base64').subarray(0, 2).toString('hex'))], ['system', 'user', ['ffd8', 'ffd8']]);
      await p.locator('#temp').focus(); await menu('Edit', 'Undo'); check('menu Undo', await until(v => temp.value === v, start), await p.inputValue('#temp'));
      await menu('Edit', 'Redo'); check('menu Redo', await until(() => temp.value === '35'), await p.inputValue('#temp'));
      const temp = () => p.inputValue('#temp'); await p.click('#undo'); const b1 = await temp(); await p.click('#redo'); is('the arrows step back and forward', [b1, await temp()], [start, '35']); is('no way forward from the last change', await p.locator('#redo').isDisabled(), true);
      await p.locator('#temp').focus(); await p.keyboard.press('Alt+ArrowLeft'); const b2 = await temp(); await p.keyboard.press('Alt+ArrowRight'); is('so do Alt + left and right', [b2, await temp()], [start, '35']); await p.locator('#box').focus(); await p.keyboard.press('Alt+ArrowLeft'); is('but not while typing', await temp(), '35');
      srv.mode = 'slow'; await say('slow'); await until(() => send.textContent === 'Stop'); await p.click('#send'); check('Stop works', await until(() => send.textContent === 'Send'), await p.textContent('#send'));
      const quick = await p.evaluate(() => { const r = native.ask({ id: 777, rules: '', turns: [{ role: 'user', content: 'x' }], images: [], settings: ['temp'] }); native.stop(777); return Promise.race([r, new Promise(ok => setTimeout(() => ok('ignored'), 4000))]); }); is('an instant Stop works', quick, { error: 'cancelled' });
      srv.mode = 'memory'; await say('x'); check('too little memory is explained', await answered('not enough free memory'), await lastMsg());
      srv.mode = 'junk'; await say('y'); check('a broken answer changes nothing', await answered('Nothing was changed') && await p.inputValue('#temp') === '35', await lastMsg());
    },
    async files() {
      await launch(); is('font is loaded', await p.evaluate(() => document.fonts.load('16px "IBM Plex Sans"').then(f => f.length > 0)), true);
      const f = path.join(T, 'out.jpg'); await a.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }); }, f);
      await menu('File', 'Save'); check('Save says Saved', await until(() => note.textContent === 'Saved'), await p.textContent('#note'));
      const j = fs.existsSync(f) ? fs.readFileSync(f) : Buffer.alloc(0); check('a real JPEG was written', j.length > 50000 && j.subarray(0, 3).toString('hex') === 'ffd8ff', j.length);
      const jpg = await size(f), pick = k => p.selectOption('#fmt', k), kinds = { png: ['png', '89504e47'], webp: ['webp', '52494646'], tiff: ['tif', '49492a00'] };
      for (const [k, [end, magic]] of Object.entries(kinds)) { const g = path.join(T, 'out.' + end); await a.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async (w, o) => { global.asked = [o.defaultPath, o.filters[0].extensions[0]]; return { canceled: false, filePath: f }; }; }, g); await pick(k); const label = await p.textContent('#save'); await p.evaluate(() => { note.textContent = ''; }); await p.click('#save'); const ok = await until(() => note.textContent === 'Saved'), b = ok ? fs.readFileSync(g) : Buffer.alloc(8), q = await a.evaluate(() => global.asked);
        check(k + ': saves a real file with the right ending', ok && b.subarray(0, 4).toString('hex') === magic && label === 'Save ' + { png: 'PNG', webp: 'WebP', tiff: 'TIFF' }[k] && q[0].endsWith('-edited.' + end) && q[1] === end, [ok, b.subarray(0, 4).toString('hex'), label, q]);
        let u = g; if (k === 'tiff') { const tag = id => { for (let i = 0; i < b.readUInt16LE(8); i++) if (b.readUInt16LE(10 + i * 12) === id) return b.readUInt16LE(12 + i * 12) === 3 ? b.readUInt16LE(18 + i * 12) : b.readUInt32LE(18 + i * 12); }, w = tag(256), h = tag(257), o = tag(273); check('tiff: complete', b.length === o + w * h * 3, b.length); const m = Buffer.alloc(54 + h * (w * 3 + (4 - w * 3 % 4) % 4)), row = (m.length - 54) / h; m.write('BM'); m.writeUInt32LE(m.length, 2); m.writeUInt32LE(54, 10); m.writeUInt32LE(40, 14); m.writeInt32LE(w, 18); m.writeInt32LE(-h, 22); m.writeUInt16LE(1, 26); m.writeUInt16LE(24, 28); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) m[54 + y * row + x * 3 + c] = b[o + (y * w + x) * 3 + 2 - c]; u = path.join(T, 'tiff.bmp'); fs.writeFileSync(u, m); }
        const s = await size(u, .5, jpg); check(k + ': the same picture as the JPEG', s.w === jpg.w && s.h === jpg.h && s.differs < 1.5 && s.worst < 12, s); if (process.env.PA_KEEP) fs.copyFileSync(g, path.join(process.env.PA_KEEP, 'out.' + end)); }
      await shot('formats'); await p.reload(); await p.waitForFunction(() => !fmt.hidden && document.querySelector('#list .pick')); is('remembers the file type', [await p.inputValue('#fmt'), await p.textContent('#save')], ['tiff', 'Save TIFF']);
      is('window security', await a.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences(); return [w.contextIsolation, w.sandbox, w.nodeIntegration]; }), [true, true, false]);
      is('no Node in the page', await p.evaluate(() => [typeof require, typeof process]), ['undefined', 'undefined']);
      is('internet is blocked for the page', await p.evaluate(() => fetch('https://example.com').then(() => 'open', () => 'blocked')), 'blocked');
      for (const u of ['..%2fmain.js', '..%5cmain.js', '%2e%2e%5c%2e%2e%5cmain.js']) is('cannot read outside the page folder: ' + u, await p.evaluate(u => fetch('app://editor/' + u).then(r => r.status), u), 404);
      if (process.argv.includes('--shots')) await p.screenshot({ path: path.join(os.tmpdir(), 'pa-shot.png') });
    },
    async compare() {
      await launch(); const L = [.15, .5], R = [.85, .5], l0 = await light(...L), r0 = await light(...R); is('no line at first', await p.locator('#split').isVisible(), false); await slide('exposure', -2); const l1 = await light(...L), r1 = await light(...R);
      await p.click('#compare'); is('left is the original, right is the edit', [await light(...L), await light(...R)], [l0, r1]); await shot('compare');
      const box = await p.locator('#cv').boundingBox(), y = box.y + box.height * .3, go = async (a, b) => { await p.mouse.move(box.x + box.width * a, y); await p.mouse.down(); await p.mouse.move(box.x + box.width * b, y, { steps: 5 }); await p.mouse.up(); };
      await go(.5, .95); is('dragged to the right: the original', [await light(...L), await light(...R)], [l0, r0]); await go(.95, .05); is('dragged to the left: the edit', [await light(...L), await light(...R)], [l1, r1]);
      await p.keyboard.press('End'); is('works with the keyboard', await light(...R), r0); await p.click('#before'); await settle(); is('Before hides the line', await p.locator('#split').isVisible(), false); await p.click('#before'); await go(.99, .5);
      await slide('exposure', -1); check('the edit changes live beside the original', await light(...L) === l0 && await light(...R) > r1 + 5, [l0, await light(...L), r1, await light(...R)]);
      const f = path.join(T, 'c.jpg'); await a.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }); }, f); await menu('File', 'Save'); await until(() => note.textContent === 'Saved'); const s = await size(f, .15); await menu('View', 'Compare'); is('the menu turns it off', await p.locator('#split').isVisible(), false); check('the saved photo is all edit, without the line', Math.abs(s.light - await light(...L)) < 4, [s, await light(...L)]);
    },
    async upscale() {
      await launch(); p.setDefaultTimeout(40000 * SLOW); const f = path.join(T, 'u.jpg'); await a.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async (w, o) => { global.asked = o.defaultPath; return { canceled: false, filePath: f }; }; }, f);
      const save = async () => { await p.evaluate(() => { note.textContent = ''; }); await p.click('#save'); return until(() => note.textContent === 'Saved'); };
      await slide('cropSize', 30); await slide('exposure', -.5); is('off unless chosen', [await p.inputValue('#up'), await p.textContent('#save')], ['1', 'Save JPEG']); await save(); const n = await size(f);
      for (const k of [2, 4]) { await p.evaluate(k => { const e = document.getElementById('up'); e.value = k; e.dispatchEvent(new Event('change')); }, k); is(k + 'x: the button says so', await p.textContent('#save'), 'Save ' + k + '× JPEG'); const t = Date.now(); check(k + 'x: saves', await save(), await p.textContent('#note')); console.log(`     [upscale] ${n.w} x ${n.h} to ${k}x took ${((Date.now() - t) / 1000).toFixed(1)} s`);
        const u = await size(f, .5, n); is(k + 'x: the right size and name', [u.w, u.h, (await a.evaluate(() => global.asked)).endsWith('-edited-' + k + 'x.jpg')], [n.w * k, n.h * k, true]); check(k + 'x: the same picture, without gaps between the tiles', u.differs < 1.5 && u.worst < 25, u); }
      await slide('cropSize', 100); await p.evaluate(() => { note.textContent = ''; }); fs.rmSync(f); await p.click('#save'); await until(() => /Enlarging/.test(note.textContent)); is('it can be stopped', await p.textContent('#save'), 'Stop'); await p.click('#save'); check('and then saves nothing', await until(() => /^Save/.test(save.textContent)) && !fs.existsSync(f), await p.textContent('#save')); await p.click('#save'); await until(() => /Enlarging/.test(note.textContent)); // closes in the middle of it
    },
    async raw() {
      await launch(); const f = path.join(T, 'bird.dng'), j = path.join(T, 'broken.nef'); fs.writeFileSync(f, dng()); fs.writeFileSync(j, Buffer.alloc(50000, 7));
      const open = async x => { const n = await p.locator('#list .pick').count(); await p.setInputFiles('#file', x); return until(n => document.querySelectorAll('#list .pick').length > n && !/Developing|Opening/.test(note.textContent), n); };
      check('a RAW photo opens', await open(f), await p.textContent('#note')); is('in its own shape', await p.evaluate(() => Math.round(cv.width / cv.height * 100)), 150);
      const A = [.8, .12], B = [.8, .2], dark = await light(.1, .5), mid = await light(.5, .5), gap = async () => Math.abs(await light(...A) - await light(...B)); check('dark to bright is the right way round', dark < mid && mid < await light(...A), [dark, mid]);
      await slide('exposure', 1.5); const blown = await gap(); await slide('highlights', -100); const back = await gap(); check('Highlights brings back detail above white', blown <= 2 && back > blown + 8, [blown, back]); const now = await light(...A);
      await p.waitForTimeout(500); await a.close(); await launch(); await p.waitForTimeout(300); check('after restart: the RAW photo and its edit', Math.abs(await light(...A) - now) < 3, [now, await light(...A)]);
      const n = await p.locator('#list .pick').count(); await p.setInputFiles('#file', j); check('a broken RAW is refused politely', await until(() => /could not be opened/.test(note.textContent)), await p.textContent('#note')); is('and changes nothing', [await p.locator('#list .pick').count(), Math.abs(await light(...A) - now) < 3], [n, true]);
    },
    async lite() {
      const L = require('../lite.js'); let wrong = []; // what each request must lead to: place, change (and one colour)
      for (const [q, want] of Object.entries(require('./requests.json'))) { const o = L.understand(q), got = o.type === 'edit' ? o.edits.map(e => [e.place, e.change, ...(e.colour === 'all' ? [] : [e.colour])].join(': ')).join(' + ') : o.type; if (got !== want) wrong.push([q, got]); } is('understands all the listed requests', wrong, []);
      await launch(true); p.setDefaultTimeout(60000 * SLOW); const v = k => p.inputValue('#' + k), done = async t => { const n = await p.locator('#log > div').count(); await say(t); await until(n => send.textContent === 'Send' && document.querySelectorAll('#log > div').length === n + 2, n); return lastMsg(); };
      await p.click('#ai'); check('nothing to download', await until(() => /nothing to download/.test(aisay.textContent)) && !await p.locator('#aiget').isVisible(), await p.textContent('#aisay')); await p.click('#aino');
      const T = [.85, .06], D = [.85, .9], t0 = await light(...T), d0 = await light(...D); await done('darken the sky'); const t1 = await light(...T); check('darkens the sky only', t1 < t0 - 8 && await light(...D) === d0, [t0, t1, d0, await light(...D)]);
      await done('a bit less'); const t2 = await light(...T); check('"a bit less" goes half way back', t2 > t1 && t2 < t0, [t0, t2, t1]); await done('a bit less'); const t3 = await light(...T); check('and again', t3 > t2 && t3 < t0, [t0, t3, t2]); await done('undo that'); is('"undo that" takes it back, with its mask', [await light(...T), await masks()], [t0, 0]);
      await done('λίγο πιο ζεστό και με πιο έντονη αντίθεση'); is('two changes at once, in Greek', [await v('temp'), await v('contrast')], ['10', '20']); check('and answers in Greek', /^Άλλαξα τη φωτογραφία/.test(await lastMsg()), await lastMsg()); await done('undo that'); is('undone together', [await v('temp'), await v('contrast')], ['0', '0']);
      const was = await p.evaluate(() => [...document.querySelectorAll('#adj input[type=range]')].map(e => e.value).join()); check('a question is answered', /^Dehaze removes/.test(await done('what does dehaze do?')), await lastMsg()); check('an unclear request says so', /^I did not understand/.test(await done('sing me a song')), await lastMsg()); check('removing things is refused', /^I cannot remove/.test(await done('remove the stick')), await lastMsg()); is('none of these change the photo', await p.evaluate(() => [...document.querySelectorAll('#adj input[type=range]')].map(e => e.value).join()), was);
      const B = [.47, .6], b0 = await light(...B), s = Date.now(); await done('make the bird brighter'); console.log(`     [lite] the outline and the edit took ${((Date.now() - s) / 1000).toFixed(1)} s`); check('finds the bird and brightens only that', await light(...B) > b0 + 8 && Math.abs(await light(...T) - t0) < 2, [b0, await light(...B), t0, await light(...T)]); await done('undo that');
      await p.click('#ideas button:nth-child(2)'); await until(() => send.textContent === 'Send' && cut.checked); is('a button makes it stand out', [await p.isChecked('#cut'), await v('bgBlur')], [true, '25']); await done('undo that');
      await done('crop it square'); await settle(); is('a crop keeps the bird in the middle', [Math.abs(await v('cropX') - 47) < 5, await p.evaluate(() => Math.round(cv.width / cv.height * 100))], [true, 100]); await done('undo that'); await settle(); is('and can be undone', [await v('cropX'), await p.evaluate(() => cv.width === cv.height)], ['50', false]);
      await p.click('#ideas button:nth-child(1)'); await until(() => send.textContent === 'Send' && sharpen.value === '25'); check('a starting edit', /starting edit/.test(await lastMsg()) && await v('sharpen') === '25', await lastMsg()); await shot('lite'); is('the AI engine was not used', srv.last, null);
    },
    async restart() {
      await launch(); is('the first photo goes into the first chat', await p.locator('#list .pick').count(), 1);
      await p.setInputFiles('#file', BIRD); check('own photo opens in a new chat', await until(() => document.querySelectorAll('#list .pick').length === 2 && !document.body.hasAttribute('data-empty')), await p.textContent('#note'));
      await say('warmer'); check('reply is shown', await answered(WARM), await lastMsg()); await p.waitForTimeout(500);
      await a.close(); await launch();
      is('after restart: both chats', await p.locator('#list .pick').count(), 2); is('after restart: the edit', await p.inputValue('#temp'), TEMP); is('after restart: the photo', await p.evaluate(() => document.body.hasAttribute('data-empty')), false);
      const m0 = await p.locator('#log > div').count(); await say(LITE ? 'make it warmer' : 'again'); check('the assistant still works', await until(([n, m]) => send.textContent === 'Send' && new RegExp(n).test(document.querySelector('#log').lastElementChild.textContent) && document.querySelectorAll('#log > div').length === m + 2, [WARM, m0]), await lastMsg());
      await menu('File', 'New chat'); check('New chat is empty', await until(() => document.body.hasAttribute('data-empty')), 'not empty');
    }
  };
  const left = () => { try { return process.platform === 'win32' ? require('child_process').execFileSync('powershell', ['-NoProfile', '-Command', `@(Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like '*${path.basename(T)}*' }).Count`]).toString().trim() : process.platform === 'darwin' ? String(require('child_process').execFileSync('ps', ['-axo', 'pid=,command=']).toString().split('\n').filter(l => l.includes(path.basename(T)) && parseInt(l) !== process.pid).length) : String(fs.readdirSync('/proc').filter(d => { try { return /^\d+$/.test(d) && +d !== process.pid && fs.readFileSync('/proc/' + d + '/cmdline', 'utf8').includes(path.basename(T)); } catch { return false; } }).length); } catch (e) { return e.message; } };
  try { await PARTS[name](); } catch (e) { check('ran to the end', false, e.message); console.log('     state:', JSON.stringify(await Promise.race([p?.evaluate(async () => { let frames = 0; const f = () => { frames++; requestAnimationFrame(f); }; requestAnimationFrame(f); await new Promise(r => setTimeout(r, 1000)); const g = document.createElement('canvas').getContext('webgl2'), i = g?.getExtension('WEBGL_debug_renderer_info'); return { visible: document.visibilityState, frames, note: note.textContent, width: cv.width, gl: g && g.getParameter(i ? i.UNMASKED_RENDERER_WEBGL : g.RENDERER) }; }), new Promise(r => setTimeout(r, 8000, 'no answer'))]).catch(e => e.message))); }
  await a?.close().catch(() => {}); let n = left(); for (let i = 0; i < 5 && n !== '0'; i++) { await new Promise(ok => setTimeout(ok, 1000)); n = left(); } is('nothing keeps running after closing', n, '0'); srv.close(); fs.rmSync(T, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  process.exit(bad ? 1 : 0);
}

const i = args.indexOf('--part'), exe = args.find((x, n) => /[\\/]/.test(x) && (i < 0 || n !== i + 1));
if (i >= 0) part(args[i + 1], exe);
else { let queue = Promise.resolve(), slots = SLOW > 1 ? [queue, queue] : null; const turn = f => { if (!slots) return f(); const i = turn.n = ((turn.n ?? -1) + 1) % 2; return slots[i] = slots[i].then(f); };
Promise.all([...(LITE ? [] : ['assistant']), 'files', 'restart', 'masks', 'outline', 'raw', 'compare', 'upscale', ...(LITE || !exe ? ['lite'] : [])].map(n => turn(() => new Promise(done => {
  const c = spawn(process.execPath, [__filename, '--part', n, ...args], { stdio: 'inherit' }), t = setTimeout(() => { console.log(`FAIL [${n}] took longer than ${90 * SLOW} seconds`); c.kill(); }, 90000 * SLOW);
  c.on('exit', code => { clearTimeout(t); done(code === 0); });
})))).then(r => { const ok = r.every(Boolean); console.log(ok ? '\nALL PARTS PASSED' : '\nSOMETHING FAILED'); process.exit(ok ? 0 : 1); }); }
