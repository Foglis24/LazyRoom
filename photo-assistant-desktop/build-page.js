// Turns the web version of the editor into the page this program shows.
const fs = require('fs'), path = require('path'), W = path.join(__dirname, '..', 'photo-assistant'), P = path.join(__dirname, 'page');
let s = fs.readFileSync(path.join(W, 'index.html'), 'utf8');
const r = (a, b) => { if (s.split(a).length !== 2) throw Error('Expected exactly one: ' + a.slice(0, 60)); s = s.replace(a, () => b); };
r(s.match(/<link rel="stylesheet" href="https:\/\/fonts[^>]*>/)[0], '<link rel="stylesheet" href="fonts.css">\n<script src="shim.js"></script>');
r('</style></head>', '#aibox{border:0;border-radius:16px;background:var(--card);box-shadow:0 0 0 1px var(--line),0 24px 64px #000a;color:inherit;width:min(440px,92vw);padding:24px}#aibox::backdrop{background:#000a}#aibox h2{margin:0 0 8px;font-size:20px;line-height:28px;font-weight:500}#aibox p{margin:0 0 16px;color:var(--dim);min-height:40px}#aibox progress{display:block;width:100%;height:4px;margin:0 0 16px;accent-color:var(--accent)}#aibox div{display:flex;flex-wrap:wrap;gap:8px}\n</style></head>');
r('<button id="install" hidden>Install app</button>', '<button id="ai">Assistant</button><button id="install" hidden></button>');
r('<script>\n{\nconst $=', `<dialog id="aibox"><h2>Assistant</h2><p id="aisay" role="status"></p><progress id="aibar" max="100" hidden></progress><div><button id="aiget" class="main" hidden>Download</button><button id="aiapp" class="main" hidden>Get Ollama</button><button id="aino">Close</button></div></dialog>
<script>\n{\nconst $=`);
r('with only this JSON: {"reply":"one or two short plain sentences on what you did and why","changes":{"settingName":number}}', 'as JSON: {"reply":"one or two short plain sentences on what you did and why","changes":[{"setting":"settingName","value":number}]}');
r('changes:Object.fromEntries((m.diff||[]).map(d=>[d[0],d[2]]))', 'changes:(m.diff||[]).map(d=>({setting:d[0],value:d[2]}))');
r('opt={cache:false,signal:ctl.signal}', 'opt={settings:Object.keys(INFO),signal:ctl.signal}');
r("const FAIL={", "const FAIL={not_ready:'The assistant is not ready yet. Open “Assistant” to see what it needs. The sliders work without it.',slow:'That took too long, so I stopped. Please try again.',no_memory:'There is not enough free memory for the assistant right now. Close other large programs or games, then try again.',offline:'The assistant stopped working. Please try again; if it keeps happening, restart this program.',");
fs.rmSync(P, { recursive: true, force: true }); fs.mkdirSync(P);
fs.writeFileSync(path.join(P, 'index.html'), s); fs.copyFileSync(path.join(__dirname, 'shim.js'), path.join(P, 'shim.js')); fs.copyFileSync(path.join(W, 'sample.jpg'), path.join(P, 'sample.jpg'));
const RANGE = { latin: '', greek: ';unicode-range:U+0370-03FF' }; // Greek letters come from the same family
fs.writeFileSync(path.join(P, 'fonts.css'), [400, 500].flatMap(w => Object.keys(RANGE).map(k => { const f = `ibm-plex-sans-${k}-${w}-normal.woff2`; fs.copyFileSync(path.join(__dirname, 'node_modules/@fontsource/ibm-plex-sans/files', f), path.join(P, f)); return `@font-face{font-family:"IBM Plex Sans";font-weight:${w};src:url(${f}) format("woff2")${RANGE[k]}}`; })).reverse().join('\n'));
