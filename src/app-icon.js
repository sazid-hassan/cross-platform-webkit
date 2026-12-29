// macOS takes the Dock icon and name from the app bundle. Make a private copy of
// Playwright's WebKit with ours, so the shared download is never modified.
// Windows and Linux keep the stock WebKit icon.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { webkit } = require('playwright');

const ICON = path.join(__dirname, '..', 'assets', 'icon.png');
const run = (command, ...args) => execFileSync(command, args, { stdio: 'pipe' });

function build(source, target) {
  fs.rmSync(target, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(target), { recursive: true });
  run('cp', '-Rc', source, target); // APFS clone: fast and takes little space

  const app = path.join(target, 'WebKitQA.app');
  fs.renameSync(path.join(target, 'Playwright.app'), app);
  const script = path.join(target, 'pw_run.sh');
  fs.writeFileSync(script, fs.readFileSync(script, 'utf8').replaceAll('Playwright.app', 'WebKitQA.app'));

  const iconset = path.join(target, 'icon.iconset');
  fs.mkdirSync(iconset);
  for (const size of [16, 32, 128, 256, 512]) {
    for (const scale of [1, 2]) {
      const name = `icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`;
      run('sips', '-z', size * scale, size * scale, ICON, '--out', path.join(iconset, name));
    }
  }
  run('iconutil', '-c', 'icns', iconset, '-o', path.join(app, 'Contents/Resources/AppIcon.icns'));
  fs.rmSync(iconset, { recursive: true });

  const plist = path.join(app, 'Contents/Info.plist');
  const set = (key, value) => run('plutil', '-replace', key, '-string', value, plist);
  set('CFBundleName', 'WebKit QA');
  set('CFBundleDisplayName', 'WebKit QA');
  set('CFBundleIdentifier', 'local.webkit-engine.qa');
  run('plutil', '-remove', 'CFBundleIconName', plist); // or Assets.car wins over AppIcon.icns
  run('codesign', '--force', '--sign', '-', '--preserve-metadata=entitlements', app);
}

// Path to launch instead of Playwright's default, or undefined to use the default.
function brandedExecutable() {
  if (process.platform !== 'darwin') return undefined;
  try {
    const source = path.dirname(webkit.executablePath());
    const icon = fs.statSync(ICON).size; // rebuild when WebKit or the icon changes
    const target = path.join(__dirname, '..', '.webkit', `${path.basename(source)}-${icon}`);
    const done = path.join(target, 'READY');
    if (!fs.existsSync(done)) {
      build(source, target);
      fs.writeFileSync(done, '');
    }
    // Group this app's windows into native tabs.
    run('defaults', 'write', 'local.webkit-engine.qa', 'AppleWindowTabbingMode', '-string', 'always');
    return path.join(target, 'pw_run.sh');
  } catch (error) {
    console.warn(`Could not apply the app icon: ${error.message.split('\n')[0]}`);
    return undefined;
  }
}

module.exports = { brandedExecutable };
