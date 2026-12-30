// Gives the editor page the same helpers it has on claude.ai, but backed by this program.
{
const un = async p => { const r = await p; if (r.error) throw { code: r.error }; return r.value; };
let n = 0;
const sample = async () => { throw { code: 'failed' }; };
sample.limits = async () => { if (!(await un(native.hasKey()))) { setTimeout(() => document.getElementById('keys').click()); throw { code: 'no_key' }; } return { images: { maxCount: 2 } }; };
sample.json = async (input, o) => {
  if (!(await un(native.hasKey()))) throw { code: 'no_key' };
  const id = ++n, stop = () => native.stop(id);
  if (o.signal.aborted) throw { code: 'cancelled' };
  o.signal.addEventListener('abort', stop);
  try {
    const images = await Promise.all((o.images || []).map(b => b.arrayBuffer()));
    if (o.signal.aborted) throw { code: 'cancelled' };
    return await un(native.ask({ id, rules: input[0].content, turns: input.slice(1), images, settings: o.settings }));
  } finally { o.signal.removeEventListener('abort', stop); }
};
const tts = { speak: text => new Promise((ok, no) => { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.onend = ok; u.onerror = no; speechSynthesis.speak(u); }), stop: () => speechSynthesis.cancel() };
const downloads = { save: async f => un(native.save(f.filename, await f.data.arrayBuffer())) };
window.claude = { use: async k => ({ sample, tts, downloads })[k] || null };
addEventListener('DOMContentLoaded', () => {
  const $ = i => document.getElementById(i), d = $('keybox'), say = t => $('keysay').textContent = t;
  const WHY = { bad_key: 'Claude did not accept this key. Check that you copied all of it; it starts with sk-ant-.', offline: 'Could not reach Claude. Check your internet connection.', no_vault: 'This computer cannot store the key safely, so it was not saved.' };
  const state = async () => { const has = await un(native.hasKey()).catch(() => false); $('keyoff').hidden = !has; say(has ? 'A key is saved on this computer.' : ''); };
  $('keys').onclick = () => { if (!d.open) { $('key').value = ''; state(); d.showModal(); } };
  $('keyget').onclick = () => native.keyPage(); $('keyno').onclick = () => d.close();
  $('keyoff').onclick = async () => { await native.clearKey(); state(); };
  $('keyform').onsubmit = async e => { e.preventDefault(); say('Checking…'); $('keyok').disabled = true;
    try { await un(native.setKey($('key').value)); $('key').value = ''; d.close(); $('note').textContent = 'Claude is connected.'; } catch (x) { say(WHY[x.code] || 'That did not work. Please try again.'); } $('keyok').disabled = false; };
  // Windows and macOS have dictation built in; it types straight into the box
  $('mic').hidden = false; $('mic').onclick = () => { $('box').focus(); $('note').textContent = native.mac ? 'Now start Dictation: press the microphone key, or choose Edit › Start Dictation.' : 'Now press Windows + H and speak. Your words appear in the box.'; };
});
}
