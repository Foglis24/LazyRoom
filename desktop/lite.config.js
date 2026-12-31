// Builds LazyRoom Lite: the same program with a lighter outline model and without the AI engine, for a computer with 4 GB of memory. Based on "build" in package.json.
const b = require('./package.json').build, [models] = b.extraResources, ID = 'lazyroom-lite', noEngine = t => t.depends.filter(d => !/vulkan|ssl/.test(d)); // only the AI engine needs these
module.exports = { ...b, appId: 'local.lazyroom.lite', productName: 'LazyRoom Lite', extraMetadata: { name: ID, productName: 'LazyRoom Lite', lite: true, desktopName: ID + '.desktop' },
  extraResources: [{ ...models, filter: ['isnet*', 'realesr*'] }],
  nsis: { ...b.nsis, include: undefined, artifactName: 'LazyRoom-Lite-Setup-${version}.${ext}' }, // without installer.nsh: that removes the AI model of the normal version
  linux: { ...b.linux, synopsis: 'Edit photos by saying what you want, for computers with little memory', executableName: ID, desktop: { entry: { ...b.linux.desktop.entry, StartupWMClass: ID } } }, pacman: { ...b.pacman, artifactName: 'LazyRoom-Lite-${version}-x86_64.pkg.tar.xz', depends: noEngine(b.pacman) },
  deb: { ...b.deb, artifactName: 'LazyRoom-Lite-${version}-amd64.deb', depends: noEngine(b.deb), recommends: [] }, rpm: { ...b.rpm, artifactName: 'LazyRoom-Lite-${version}-x86_64.rpm', depends: noEngine(b.rpm) },
  dmg: { ...b.dmg, artifactName: 'LazyRoom-Lite-${version}-mac-arm64.dmg' } };
