// Runs the outline model (BiRefNet lite, or the lighter ISNet in LazyRoom Lite) in its own process, so a slow or failed run never freezes the window.
const { readdirSync } = require('fs'), ort = require('onnxruntime-node'), N = 1024 * 1024, LIGHT = /isnet/.test(process.argv[2]), MEAN = LIGHT ? [.5, .5, .5] : [.485, .456, .406], SD = LIGHT ? [1, 1, 1] : [.229, .224, .225];
let session = null, on = '';
// WebGPU allows 16 buffers in one step, and the model's "Split" steps need 17, so those run on the processor.
const SPLITS = ['/decoder/Split', ...Array.from({ length: 65 }, (_, i) => '/decoder/Split_' + (i + 1))];
// Without enableMemPattern: false the second run asks for one block of several GB, which Electron on Linux refuses by stopping the process.
const HOW = { dml: { executionProviders: ['dml'], enableMemPattern: false, executionMode: 'sequential' }, webgpu: { executionProviders: [{ name: 'webgpu', forceCpuNodeNames: SPLITS }], enableMemPattern: false }, cpu: { executionProviders: ['cpu'], enableCpuMemArena: false, enableMemPattern: false } };
const open = async ep => { on = ep; return ort.InferenceSession.create(process.argv[2], { logSeverityLevel: 3, ...HOW[ep] }); };
const card = () => { try { return readdirSync('/dev/dri').some(f => f.startsWith('renderD')); } catch { return false; } }; // is there a real graphics card (Linux)
const BEST = process.argv[3] === 'cpu' ? 'cpu' : process.platform === 'win32' ? 'dml' : process.platform === 'linux' && card() ? 'webgpu' : 'cpu';
async function run(rgba) {
  session ??= await open(BEST).catch(() => open('cpu'));
  const x = new Float32Array(3 * N);
  for (let c = 0; c < 3; c++) for (let i = 0, o = c * N; i < N; i++) x[o + i] = (rgba[i * 4 + c] / 255 - MEAN[c]) / SD[c];
  const go = async () => (await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, 1024, 1024]) }))[session.outputNames[0]].data;
  let y; try { y = await go(); } catch (e) { if (on === 'cpu') throw e; await session.release().catch(() => {}); session = await open('cpu'); y = await go(); } // the graphics card may be full, the processor is slower but works
  const m = new Uint8Array(N); for (let i = 0; i < N; i++) m[i] = LIGHT ? 255 * Math.min(1, Math.max(0, y[i])) : 255 / (1 + Math.exp(-y[i])); return m;
}
let queue = Promise.resolve();
process.parentPort.on('message', ({ data }) => { queue = queue.then(() => run(data.rgba)).then(mask => process.parentPort.postMessage({ id: data.id, out: mask }), e => process.parentPort.postMessage({ id: data.id, error: e.message })); });
