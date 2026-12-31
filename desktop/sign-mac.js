// Apple chips only run signed programs. Without a paid Apple account this gives the program a signature of its own (macOS still asks before the first start).
const { execFileSync } = require('child_process'), path = require('path');
exports.default = async c => { if (c.electronPlatformName !== 'darwin') return; const app = path.join(c.appOutDir, c.packager.appInfo.productFilename + '.app'); execFileSync('codesign', ['--force', '--deep', '--sign', '-', app], { stdio: 'inherit' }); execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' }); };
