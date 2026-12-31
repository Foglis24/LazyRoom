// Downloads what is too big for git, once: the outline and upscaling models and the AI engine. Fixed versions, checked.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');
const get = async (url, sha) => { const r = await fetch(url); if (!r.ok) throw Error('Download failed: ' + r.status + ' ' + url); const b = Buffer.from(await r.arrayBuffer()); if (crypto.createHash('sha256').update(b).digest('hex') !== sha) throw Error('Not the expected file: ' + url); return b; };
async function outline() {
  const file = path.join(__dirname, 'models', 'birefnet-lite-fp16.onnx'); if (fs.existsSync(file)) return;
  console.log('Downloading the outline model (115 MB)...');
  const b = await get('https://huggingface.co/onnx-community/BiRefNet_lite-ONNX/resolve/de15b22ba131738a16dff04aab8bdf8dc32e3ac1/onnx/model_fp16.onnx', 'd39b897ceb16ae654c1731f3dba0cf9b368d9cae74b5a57459b455cc8bfec402');
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, b);
}
async function light() { // the outline model of LazyRoom Lite
  const file = path.join(__dirname, 'models', 'isnet-general-use-fp16.onnx'); if (fs.existsSync(file)) return;
  console.log('Downloading the outline model for LazyRoom Lite (88 MB)...');
  const b = await get('https://huggingface.co/Ko033/isnet-general-use-onnx/resolve/5349b617911fd60c619b52f32e2b593517b78df3/onnx/model_fp16.onnx', '0857167263ad816d67c26852b99c2861e46a86c9a889527061a5eb2a6f90d32c');
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, b);
}
async function upscaler() {
  const file = path.join(__dirname, 'models', 'realesr-general-wdn-x4v3.onnx'); if (fs.existsSync(file)) return;
  const b = await get('https://huggingface.co/thisismert/real-esrgan-onnx/resolve/238b42ef61dcf2cd2c8b3632208ae29b847f194d/onnx/realesr-general-wdn-x4v3.onnx', '1a94b28646b806071cf2d8d2d28d71e7f4b0cfc375536aa00c6c70856f115ece');
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, b);
}
async function engine() {
  const VER = 'b13833', dir = path.join(__dirname, 'engine'), mark = path.join(dir, 'version.txt');
  const KIND = { win32: ['win-vulkan-x64.zip', '221487da2935036c39490834dce89d7c0382c9289fd61bfd08d33a2dc9a90b44'], linux: ['ubuntu-vulkan-x64.tar.gz', 'b3d43f8e7dcee8d7731c7de9540c7a9ade73b1ebc26f75d0d0d0e1d17045b56e'], darwin: ['macos-arm64.tar.gz', '2547c2bb493cb1bf3488412c5a8e8d0ed6acc32908040e8d41560f6e477ac08d'] }[process.platform];
  if (!KIND || (fs.existsSync(mark) && fs.readFileSync(mark, 'utf8') === VER + process.platform)) return;
  console.log('Downloading the AI engine (30 MB)...');
  const b = await get(`https://github.com/ggml-org/llama.cpp/releases/download/${VER}/llama-${VER}-bin-${KIND[0]}`, KIND[1]);
  const tmp = path.join(__dirname, 'engine-tmp'); for (const d of [tmp, dir]) { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d); }
  const win = process.platform === 'win32'; fs.writeFileSync(path.join(tmp, 'e'), b); execFileSync(win ? path.join(process.env.SystemRoot, 'System32', 'tar.exe') : 'tar', ['-xf', 'e'], { cwd: tmp });
  if (!win) { // one folder inside, where each library also has shorter names that are links to it
    const from = path.join(tmp, fs.readdirSync(tmp).find(f => fs.statSync(path.join(tmp, f)).isDirectory()));
    for (const f of fs.readdirSync(from)) if (/^(llama-server|lib(llama|llama-common|llama-server-impl|mtmd|ggml.*|omp|gomp)(\.so[.\d]*|[.\d]*\.dylib)|LICENSE.*)$/.test(f) && !/rpc/.test(f)) fs.cpSync(path.join(from, f), path.join(dir, f), { verbatimSymlinks: true });
  }
  for (const f of fs.readdirSync(tmp)) if (/^(llama-server(-impl)?\.(exe|dll)|llama(-common)?\.dll|mtmd\.dll|libomp\.dll|ggml(-base|-vulkan|-cpu-.*)?\.dll|LICENSE.*)$/.test(f)) fs.copyFileSync(path.join(tmp, f), path.join(dir, f));
  // Microsoft's C++ runtime, which both AI parts need and a new PC may not have. Microsoft allows shipping these files next to a program.
  if (win) for (const f of ['msvcp140', 'msvcp140_1', 'msvcp140_atomic_wait', 'vcruntime140', 'vcruntime140_1']) fs.copyFileSync(path.join(process.env.SystemRoot, 'System32', f + '.dll'), path.join(dir, f + '.dll'));
  fs.writeFileSync(path.join(dir, 'LICENSE-llama.cpp'), Buffer.from(await (await fetch(`https://raw.githubusercontent.com/ggml-org/llama.cpp/${VER}/LICENSE`)).arrayBuffer()));
  fs.rmSync(tmp, { recursive: true, force: true }); fs.writeFileSync(mark, VER + process.platform);
}
Promise.all([outline(), light(), upscaler(), engine()]).catch(e => { console.error(e.message); process.exit(1); });
