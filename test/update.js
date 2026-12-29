// The startup update, against throwaway local repositories.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { update } = require('../src/update');

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'webkit-update-'));
const [origin, clone] = [path.join(base, 'origin'), path.join(base, 'clone')];
const git = (cwd, ...args) => execFileSync('git',
  ['-c', 'user.name=t', '-c', 'user.email=t@t.invalid', '-c', 'commit.gpgsign=false', ...args],
  { cwd, stdio: 'pipe' });
const publish = (file, content) => {
  fs.writeFileSync(path.join(origin, file), content);
  git(origin, 'add', '-A');
  git(origin, 'commit', '-qm', `change ${file}`);
};
const read = (file) => fs.readFileSync(path.join(clone, file), 'utf8');

let installs = 0;
let said = [];
const run = (install = () => installs++) => {
  said = [];
  return update({ root: clone, install, log: (line) => said.push(line) });
};

try {
  fs.mkdirSync(origin);
  git(origin, 'init', '-q');
  publish('.gitignore', '.webkit/\n');
  publish('app.js', 'one');
  publish('package.json', '{}');
  git(base, 'clone', '-q', origin, clone);

  assert.strictEqual(run(), false);
  assert.deepStrictEqual(said, []);
  console.log('ok  quiet when up to date');

  publish('app.js', 'two');
  assert.strictEqual(run(), true);
  assert.strictEqual(read('app.js'), 'two');
  assert.strictEqual(installs, 0);
  publish('package.json', '{"x":1}');
  assert.strictEqual(run(), true);
  assert.strictEqual(installs, 1);
  console.log('ok  pulls, and installs only when packages changed');

  publish('package.json', '{"x":2}');
  run(() => { throw new Error('no network'); });
  assert.ok(said.some((s) => s.includes('retried')));
  assert.strictEqual(run(), true);
  assert.strictEqual(installs, 2);
  console.log('ok  retries a failed install');

  fs.writeFileSync(path.join(clone, 'app.js'), 'my edit');
  publish('app.js', 'three');
  assert.strictEqual(run(), false);
  assert.strictEqual(read('app.js'), 'my edit');
  assert.ok(said[0].includes('local changes'));
  console.log('ok  leaves local changes alone');

  git(clone, 'commit', '-qam', 'local commit');
  assert.strictEqual(run(), false);
  assert.strictEqual(read('app.js'), 'my edit');
  assert.ok(said[0].includes('cannot be applied'));
  console.log('ok  leaves diverged history alone');

  // A ZIP download: the files of an older version, with no .git folder.
  const unzip = (name, commit) => {
    const folder = path.join(base, name);
    fs.mkdirSync(folder);
    execFileSync('tar', ['-x', '-C', folder], {
      input: execFileSync('git', ['archive', commit], { cwd: origin }) });
    return folder;
  };
  git(origin, 'branch', '-M', 'main');
  publish('package.json', JSON.stringify({ repository: { url: origin } }));
  publish('package-lock.json', 'lock');
  const old = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: origin }).toString().trim();
  publish('app.js', 'four');
  const zip = unzip('zip', old);
  fs.writeFileSync(path.join(zip, 'package-lock.json'), 'rewritten by npm');
  assert.strictEqual(update({ root: zip, install: () => {}, log: () => {} }), true);
  assert.strictEqual(fs.readFileSync(path.join(zip, 'app.js'), 'utf8'), 'four');
  console.log('ok  a ZIP download links itself and updates');

  const edited = unzip('edited', old);
  fs.writeFileSync(path.join(edited, 'app.js'), 'my edit');
  said = [];
  assert.strictEqual(update({ root: edited, install: () => {}, log: (s) => said.push(s) }), false);
  assert.strictEqual(fs.readFileSync(path.join(edited, 'app.js'), 'utf8'), 'my edit');
  assert.ok(!fs.existsSync(path.join(edited, '.git')) && said[0].includes('do not match'));
  console.log('ok  an edited ZIP download is left alone');

  fs.rmSync(origin, { recursive: true });
  assert.strictEqual(run(), false);
  assert.deepStrictEqual(said, []);
  console.log('ok  quiet when the remote is unreachable');
} finally {
  fs.rmSync(base, { recursive: true, force: true });
}
