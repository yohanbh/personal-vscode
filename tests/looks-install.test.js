const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const looks = require('../looks/install');

const HTML = 'out/vs/code/electron-browser/workbench/workbench.html';
const VERSION = require('../package.json').version;

const made = [];
after(() => { for (const dir of made) fs.rmSync(dir, { recursive: true, force: true }); });
const tempDir = (prefix) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix)); made.push(dir); return dir; };

// A stand-in for VS Code's resources/app folder: the two files install() edits.
function fakeApp() {
  const app = tempDir('pv-app-');
  fs.mkdirSync(path.dirname(path.join(app, HTML)), { recursive: true });
  fs.writeFileSync(path.join(app, HTML), '<head>\n\t\t<link rel="stylesheet" href="../../../workbench/workbench.desktop.main.css">\n</head>\n');
  fs.writeFileSync(path.join(app, 'product.json'), '{ "checksums": { "vs/code/electron-browser/workbench/workbench.html": "x" } }\n');
  return app;
}
// A stand-in for the Claude extension's webview folder.
function fakeWebview() {
  const dir = tempDir('pv-webview-');
  for (const sheet of ['newLook.css', 'index.css']) fs.writeFileSync(path.join(dir, sheet), '.claude {}\n');
  return dir;
}
const stampPath = (app) => path.join(path.dirname(path.join(app, HTML)), 'personal-vscode', 'stamp');
const cssPath = (app) => path.join(path.dirname(path.join(app, HTML)), 'personal-vscode', 'looks.css');
const hashOf = (stampFile) => fs.readFileSync(stampFile, 'utf8').trim().split(' ').pop();

test('the stamp names the version that installed the looks', () => {
  const app = fakeApp();
  assert.equal(looks.install(app).status, 'missing');
  assert.match(fs.readFileSync(stampPath(app), 'utf8'), new RegExp(`^${VERSION.replace(/\./g, '\\.')} [0-9a-f]{16}$`));
  assert.equal(looks.status(app), 'current');
});

test('an older copy leaves a later version\'s looks alone, unless forced', () => {
  const app = fakeApp();
  looks.install(app);
  fs.writeFileSync(stampPath(app), '99.0.0 0123456789abcdef');
  fs.writeFileSync(cssPath(app), '/* from 99.0.0 */');
  assert.equal(looks.status(app), 'newer');
  assert.deepEqual(looks.install(app), { app, status: 'newer', changed: false });
  assert.equal(fs.readFileSync(cssPath(app), 'utf8'), '/* from 99.0.0 */');
  assert.equal(looks.install(app, { force: true }).changed, true);
  assert.equal(looks.status(app), 'current');
});

test('an earlier version\'s looks, or a stamp from before versions, are replaced', () => {
  const app = fakeApp();
  looks.install(app);
  fs.writeFileSync(stampPath(app), '0.0.1 0123456789abcdef');
  assert.equal(looks.install(app).status, 'outdated');
  fs.writeFileSync(stampPath(app), '0123456789abcdef');
  assert.equal(looks.install(app).status, 'outdated');
});

test('the same files count as current whichever version stamped them', () => {
  const app = fakeApp();
  looks.install(app);
  const hash = hashOf(stampPath(app));
  fs.writeFileSync(stampPath(app), hash);
  assert.equal(looks.status(app), 'current');
  fs.writeFileSync(stampPath(app), `99.0.0 ${hash}`);
  assert.equal(looks.status(app), 'current');
});

test('the chat styles get the same guard', () => {
  const webview = fakeWebview();
  assert.equal(looks.installChat(webview).status, 'missing');
  assert.equal(looks.chatStatus(webview), 'current');
  const stamp = path.join(webview, 'pv-looks', 'stamp');
  fs.writeFileSync(stamp, '99.0.0 0123456789abcdef');
  const before = fs.readFileSync(path.join(webview, 'newLook.css'), 'utf8');
  assert.deepEqual(looks.installChat(webview), { webview, status: 'newer', changed: false });
  assert.equal(fs.readFileSync(path.join(webview, 'newLook.css'), 'utf8'), before);
  fs.writeFileSync(stamp, '0.0.1 0123456789abcdef');
  assert.equal(looks.installChat(webview).changed, true);
  assert.equal(looks.chatStatus(webview), 'current');
});
