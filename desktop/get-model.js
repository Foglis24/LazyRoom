// Downloads the outline model once. It is too big for git, so it is fetched from a fixed version and checked.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const FILE = path.join(__dirname, 'models', 'birefnet-lite-fp16.onnx'), SHA = 'd39b897ceb16ae654c1731f3dba0cf9b368d9cae74b5a57459b455cc8bfec402';
const URL_ = 'https://huggingface.co/onnx-community/BiRefNet_lite-ONNX/resolve/de15b22ba131738a16dff04aab8bdf8dc32e3ac1/onnx/model_fp16.onnx';
const good = b => crypto.createHash('sha256').update(b).digest('hex') === SHA;
(async () => {
  if (fs.existsSync(FILE) && good(fs.readFileSync(FILE))) return;
  console.log('Downloading the outline model (115 MB)...');
  const r = await fetch(URL_); if (!r.ok) throw Error('Download failed: ' + r.status);
  const b = Buffer.from(await r.arrayBuffer()); if (!good(b)) throw Error('The downloaded model is not the expected file.');
  fs.mkdirSync(path.dirname(FILE), { recursive: true }); fs.writeFileSync(FILE, b);
})().catch(e => { console.error(e.message); process.exit(1); });
