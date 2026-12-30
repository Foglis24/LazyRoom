// Gives the editor page the same helpers it has on claude.ai, but backed by this program.
{
const un = async p => { const r = await p; if (r.error) throw { code: r.error }; return r.value; };
let n = 0;
const sample = async () => { throw { code: 'failed' }; };
const need = async () => { if ((await un(native.status())).state !== 'ready') { setTimeout(() => document.getElementById('ai').click()); throw { code: 'not_ready' }; } };
sample.limits = async () => { await need(); return { ...(native.lite ? { words: true } : { images: { maxCount: 2 } }) }; };
sample.json = async (input, o) => {
  await need();
  const id = ++n, stop = () => native.stop(id);
  if (o.signal.aborted) throw { code: 'cancelled' };
  o.signal.addEventListener('abort', stop);
  try {
    const images = await Promise.all((o.images || []).map(b => b.arrayBuffer()));
    if (o.signal.aborted) throw { code: 'cancelled' };
    return await un(native.ask({ id, rules: input[0].content, turns: input.slice(1), images, settings: o.settings, words: o.words }));
  } finally { o.signal.removeEventListener('abort', stop); }
};
const tts = { speak: text => new Promise((ok, no) => { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.onend = ok; u.onerror = no; speechSynthesis.speak(u); }), stop: () => speechSynthesis.cancel() };
const downloads = { save: async f => un(native.save(f.filename, await f.data.arrayBuffer())) };
const raw = { open: async (bytes, max) => un(native.raw(bytes, max)) };
const cutout = { find: async rgba => un(native.cutout(rgba)) };
const upscale = { tile: async (rgba, w, h, k) => un(native.upscale(rgba, w, h, k)) };
window.claude = { small: native.lite, use: async k => k === 'upscale' ? (await un(native.hasUpscale()).catch(() => false)) ? upscale : null : k === 'cutout' ? (await un(native.hasCutout()).catch(() => false)) ? cutout : null : ({ sample, tts: native.linux ? null : tts, downloads, raw })[k] || null };
addEventListener('DOMContentLoaded', () => {
  const $ = i => document.getElementById(i), d = $('aibox'); let timer = 0;
  const TEXT = { ready: native.lite ? 'Ready, nothing to download. LazyRoom Lite understands everyday requests in English and Greek by their words, such as “darken the sky” or “λίγο πιο ζεστό”. For anything else, use the sliders.' : 'Ready. It runs on this computer, so your photos stay here and it works without internet.', no_model: 'The assistant needs a one-time download of about 7 GB. After that it works without internet.' };
  const look = async () => { clearTimeout(timer); const s = await un(native.status()).catch(() => ({ state: 'no_model' }));
    $('aisay').textContent = s.state === 'downloading' ? `Downloading, ${s.percent}% done. You can keep editing with the sliders.` : (s.failed === 'disk' ? 'There is not enough free space on your disk. ' : s.failed ? 'The download stopped. Check your internet connection, then press Download to carry on. ' : '') + TEXT[s.state];
    $('aibar').hidden = s.state !== 'downloading'; $('aibar').value = s.percent || 0; $('aiget').hidden = s.state !== 'no_model';
    if (d.open) timer = setTimeout(look, 1000); };
  $('ai').onclick = () => { if (!d.open) { $('aisay').textContent = 'Checking…'; $('aibar').hidden = $('aiget').hidden = true; d.showModal(); look(); } };
  $('aiget').onclick = async () => { await native.download(); look(); }; $('aino').onclick = () => d.close(); d.onclose = () => clearTimeout(timer);
  // Windows and macOS have dictation built in, Linux does not; it types straight into the box
  $('mic').hidden = native.linux; $('mic').onclick = () => { $('box').focus(); $('note').textContent = native.mac ? 'Now start Dictation: press the microphone key, or choose Edit › Start Dictation.' : 'Now press Windows + H and speak. Your words appear in the box.'; };
});
}
