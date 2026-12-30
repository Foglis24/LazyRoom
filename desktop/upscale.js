// Enlarges one tile of a photo with AI (Real-ESRGAN, the version that keeps natural texture), in its own process like the outline model.
const { readdirSync } = require('fs'), ort = require('onnxruntime-node');
const card = () => { try { return readdirSync('/dev/dri').some(f => f.startsWith('renderD')); } catch { return false; } };
const BEST = process.argv[3] === 'cpu' ? 'cpu' : process.platform === 'win32' ? 'dml' : process.platform === 'linux' && card() ? 'webgpu' : 'cpu';
// The model shifts brightness and colour a little. This gives, for one colour, how far each area is from the original (a soft map), so it can be put back.
function drift(x, y, c, w, h) {
  const n = w * h, m = 16 * n, R = 6; let a = new Float32Array(n), b = new Float32Array(n);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { let t = 0; for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) t += Math.min(1, Math.max(0, y[c * m + (j * 4 + q) * w * 4 + i * 4 + p])); a[j * w + i] = x[c * n + j * w + i] - t / 16; }
  const pass = (s, d, len, rows, step, next) => { for (let r = 0; r < rows; r++) { const at = i => s[r * next + Math.min(len - 1, Math.max(0, i)) * step]; let t = 0; for (let i = -R; i <= R; i++) t += at(i); for (let i = 0; i < len; i++) { d[r * next + i * step] = t / (2 * R + 1); t += at(i + R + 1) - at(i - R); } } };
  for (let i = 0; i < 2; i++) { pass(a, b, w, h, 1, w); pass(b, a, h, w, w, 1); } return a;
}
let session = null, on = ''; const open = async ep => { on = ep; return ort.InferenceSession.create(process.argv[2], { logSeverityLevel: 3, executionProviders: [ep], enableMemPattern: false, executionMode: 'sequential' }); };
async function run({ rgba, w, h, k }) {
  session ??= await open(BEST).catch(() => open('cpu'));
  const n = w * h, x = new Float32Array(3 * n); for (let c = 0; c < 3; c++) for (let i = 0; i < n; i++) x[c * n + i] = rgba[i * 4 + c] / 255;
  const go = async () => (await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, h, w]) }))[session.outputNames[0]].data;
  let y; try { y = await go(); } catch (e) { if (on === 'cpu') throw e; await session.release().catch(() => {}); session = await open('cpu'); y = await go(); }
  const W = w * k, H = h * k, s = 4 / k, m = 16 * n, out = new Uint8ClampedArray(W * H * 4); // the model always gives 4x; for 2x every four pixels become one
  for (let c = 0; c < 3; c++) {
    const e = drift(x, y, c, w, h);
    for (let j = 0; j < H; j++) { const v = Math.min(h - 1, Math.max(0, (j + .5) / k - .5)), v0 = Math.floor(v), v1 = Math.min(h - 1, v0 + 1), fv = v - v0;
      for (let i = 0; i < W; i++) { let t = 0; for (let b = 0; b < s; b++) for (let a = 0; a < s; a++) t += y[c * m + (j * s + b) * w * 4 + i * s + a];
        const u = Math.min(w - 1, Math.max(0, (i + .5) / k - .5)), u0 = Math.floor(u), u1 = Math.min(w - 1, u0 + 1), fu = u - u0;
        out[(j * W + i) * 4 + c] = 255 * (t / (s * s) + (e[v0 * w + u0] * (1 - fu) + e[v0 * w + u1] * fu) * (1 - fv) + (e[v1 * w + u0] * (1 - fu) + e[v1 * w + u1] * fu) * fv); } }
  }
  for (let i = 3; i < out.length; i += 4) out[i] = 255; return out;
}
let queue = Promise.resolve();
process.parentPort.on('message', ({ data }) => { queue = queue.then(() => run(data)).then(out => process.parentPort.postMessage({ id: data.id, out }), e => process.parentPort.postMessage({ id: data.id, error: e.message })); });
