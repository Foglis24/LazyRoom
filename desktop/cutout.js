// Runs the outline model (BiRefNet lite) in its own process, so a slow or failed run never freezes the window.
const ort = require('onnxruntime-node'), N = 1024 * 1024, MEAN = [.485, .456, .406], SD = [.229, .224, .225];
let session = null, on = '';
const open = async ep => { on = ep; return ort.InferenceSession.create(process.argv[2], { executionProviders: [ep], logSeverityLevel: 3, ...(ep === 'dml' ? { enableMemPattern: false, executionMode: 'sequential' } : {}) }); };
async function run(rgba) {
  session ??= await (process.platform === 'win32' ? open('dml').catch(() => open('cpu')) : open('cpu'));
  const x = new Float32Array(3 * N);
  for (let c = 0; c < 3; c++) for (let i = 0, o = c * N; i < N; i++) x[o + i] = (rgba[i * 4 + c] / 255 - MEAN[c]) / SD[c];
  const go = async () => (await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, 1024, 1024]) }))[session.outputNames[0]].data;
  let y; try { y = await go(); } catch (e) { if (on === 'cpu') throw e; session = await open('cpu'); y = await go(); } // the graphics card may be full, the processor is slower but works
  const m = new Uint8Array(N); for (let i = 0; i < N; i++) m[i] = 255 / (1 + Math.exp(-y[i])); return m;
}
let queue = Promise.resolve();
process.parentPort.on('message', ({ data }) => { queue = queue.then(() => run(data.rgba)).then(mask => process.parentPort.postMessage({ id: data.id, mask }), e => process.parentPort.postMessage({ id: data.id, error: e.message })); });
