// Downloads what is too big for git, once: the outline model and the AI engine. Fixed versions, checked.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');
const get = async (url, sha) => { const r = await fetch(url); if (!r.ok) throw Error('Download failed: ' + r.status + ' ' + url); const b = Buffer.from(await r.arrayBuffer()); if (crypto.createHash('sha256').update(b).digest('hex') !== sha) throw Error('Not the expected file: ' + url); return b; };
async function outline() {
  const file = path.join(__dirname, 'models', 'birefnet-lite-fp16.onnx'); if (fs.existsSync(file)) return;
  console.log('Downloading the outline model (115 MB)...');
  const b = await get('https://huggingface.co/onnx-community/BiRefNet_lite-ONNX/resolve/de15b22ba131738a16dff04aab8bdf8dc32e3ac1/onnx/model_fp16.onnx', 'd39b897ceb16ae654c1731f3dba0cf9b368d9cae74b5a57459b455cc8bfec402');
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, b);
}
async function engine() {
  const VER = 'b13833', dir = path.join(__dirname, 'engine'), mark = path.join(dir, 'version.txt');
  if (process.platform !== 'win32' || (fs.existsSync(mark) && fs.readFileSync(mark, 'utf8') === VER)) return;
  console.log('Downloading the AI engine (30 MB)...');
  const b = await get(`https://github.com/ggml-org/llama.cpp/releases/download/${VER}/llama-${VER}-bin-win-vulkan-x64.zip`, '221487da2935036c39490834dce89d7c0382c9289fd61bfd08d33a2dc9a90b44');
  const tmp = path.join(__dirname, 'engine-tmp'); for (const d of [tmp, dir]) { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d); }
  fs.writeFileSync(path.join(tmp, 'e.zip'), b); execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', 'e.zip'], { cwd: tmp });
  for (const f of fs.readdirSync(tmp)) if (/^(llama-server(-impl)?\.(exe|dll)|llama(-common)?\.dll|mtmd\.dll|libomp\.dll|ggml(-base|-vulkan|-cpu-.*)?\.dll|LICENSE.*)$/.test(f)) fs.copyFileSync(path.join(tmp, f), path.join(dir, f));
  // Microsoft's C++ runtime, which both AI parts need and a new PC may not have. Microsoft allows shipping these files next to a program.
  for (const f of ['msvcp140', 'msvcp140_1', 'msvcp140_atomic_wait', 'vcruntime140', 'vcruntime140_1']) fs.copyFileSync(path.join(process.env.SystemRoot, 'System32', f + '.dll'), path.join(dir, f + '.dll'));
  fs.writeFileSync(path.join(dir, 'LICENSE-llama.cpp'), Buffer.from(await (await fetch(`https://raw.githubusercontent.com/ggml-org/llama.cpp/${VER}/LICENSE`)).arrayBuffer()));
  fs.rmSync(tmp, { recursive: true, force: true }); fs.writeFileSync(mark, VER);
}
Promise.all([outline(), engine()]).catch(e => { console.error(e.message); process.exit(1); });
