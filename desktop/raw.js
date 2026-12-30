// Develops one RAW photo with LibRaw (WebAssembly) and makes it no larger than the editor needs. Gives 16-bit linear RGB and the camera's own preview.
const fs = require('fs'), { pathToFileURL } = require('url');
async function run({ bytes, max }) {
  const js = require.resolve('libraw-wasm').replace(/index\.js$/, 'libraw.js'), make = (await import(pathToFileURL(js).toString())).default;
  const { LibRaw } = await make({ wasmBinary: fs.readFileSync(js.replace(/js$/, 'wasm')), locateFile: f => f, print: () => {}, printErr: () => {} }), raw = new LibRaw();
  const how = { useCameraWb: true, outputBps: 16, outputColor: 1, gamm: [1, 1], noAutoBright: true, highlight: 2, userQual: 3 };
  raw.open(bytes.slice(), how); let m = raw.metadata(false); if (!m?.width) throw Error('not a RAW photo');
  const fuji = /fuji/i.test(m.camera_make), big = Math.max(m.width, m.height) / 2 >= max; // Fujifilm's sensor pattern is very slow the thorough way
  if (fuji || big) raw.open(bytes.slice(), { ...how, userQual: fuji ? 2 : 3, halfSize: big });
  const im = raw.imageData(); if (!(im?.width > 0 && im.data?.length >= im.width * im.height * 3)) throw Error('not developed'); let thumb = null; try { const t = raw.thumbnailData(); if (t?.format === 'jpeg') thumb = Uint8Array.from(t.data); } catch {}
  const k = Math.min(1, max / Math.max(im.width, im.height)), w = Math.max(1, Math.round(im.width * k)), h = Math.max(1, Math.round(im.height * k));
  return { w, h, cut: k < 1 || big, rgb: k < 1 ? smaller(im.data, im.width, im.height, w, h) : Uint16Array.from(im.data), thumb };
}
function smaller(s, W, H, w, h) { // every new pixel is the average of the area it covers
  const out = new Uint16Array(w * h * 3), row = new Float32Array(w * 3), sum = new Float32Array(w * 3), fx = W / w, fy = H / h; let have = -1;
  const across = y => { if (have === y) return; have = y; for (let x = 0; x < w; x++) { const a = x * fx, b = Math.min(W, a + fx); let r = 0, g = 0, u = 0; for (let i = Math.floor(a); i < b; i++) { const q = Math.min(b, i + 1) - Math.max(a, i), o = (y * W + i) * 3; r += s[o] * q; g += s[o + 1] * q; u += s[o + 2] * q; } row[x * 3] = r; row[x * 3 + 1] = g; row[x * 3 + 2] = u; } };
  for (let y = 0; y < h; y++) { const a = y * fy, b = Math.min(H, a + fy); sum.fill(0); for (let j = Math.floor(a); j < b; j++) { across(j); const q = Math.min(b, j + 1) - Math.max(a, j); for (let i = 0; i < sum.length; i++) sum[i] += row[i] * q; } const o = y * w * 3, n = fx * fy; for (let i = 0; i < sum.length; i++) out[o + i] = Math.min(65535, sum[i] / n); }
  return out;
}
process.parentPort.once('message', ({ data }) => run(data).then(r => process.parentPort.postMessage(r), e => process.parentPort.postMessage({ error: String(e?.message || e) })));
