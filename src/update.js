// Update this checkout from its git remote at startup.
//
// Only fast-forwards: local edits and local commits are never overwritten.
// A ZIP download is first linked to the repository named in package.json.
// Offline, no git, or no upstream: it stays quiet and starts as is.
const fs = require('fs');
const path = require('path');
const { execFileSync, execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const LOCK = 'package-lock.json'; // npm rewrites it by itself, so it is not a local edit

function npmInstall(root) {
  // --no-save keeps package-lock.json untouched, or the next update would see a
  // local edit. Runs postinstall, which downloads a new WebKit if one is needed.
  execSync('npm install --no-save', { cwd: root, stdio: 'inherit' });
}

function gitIn(root) {
  return (...args) => execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 15000,
    // Never stop to ask for a password or passphrase.
    env: { GIT_SSH_COMMAND: 'ssh -o BatchMode=yes', ...process.env, GIT_TERMINAL_PROMPT: '0' },
  }).trim();
}

const repositoryOf = (root) => {
  try { return require(path.join(root, 'package.json')).repository?.url?.replace(/^git\+/, ''); } catch { return undefined; }
};

// Turn an unzipped copy into a git checkout of the published version it matches.
function adopt(root, url, log) {
  const git = gitIn(root);
  let linked = false;
  try {
    git('init', '--quiet');
    git('config', 'core.autocrlf', 'false'); // ZIP files keep the line endings as published
    git('config', 'core.filemode', 'false'); // and may lose the executable bit
    git('remote', 'add', 'origin', url);
    git('fetch', '--quiet', 'origin', 'main');

    // Newest first: which published version do these files match?
    for (const commit of git('rev-list', '--max-count=200', 'origin/main').split('\n')) {
      git('read-tree', commit);
      // Extra files count against a match too: an old version that lacks an
      // edited file would otherwise "match" the download.
      if (git('status', '--porcelain', '--', '.', `:(exclude)${LOCK}`, ':(exclude).DS_Store')
        .split('\n').some((line) => line && line[1] !== ' ')) continue;
      git('symbolic-ref', 'HEAD', 'refs/heads/main');
      git('update-ref', 'refs/heads/main', commit);
      git('branch', '--quiet', '--set-upstream-to=origin/main');
      linked = true;
      log('Linked this download to the repository for automatic updates.');
      return;
    }
    log('Automatic updates are off: these files do not match any published version.');
  } catch { /* offline or git is not installed */ } finally {
    // Leave no half-made repository behind, so the next start can try again.
    if (!linked) fs.rmSync(path.join(root, '.git'), { recursive: true, force: true });
  }
}

// Returns true when the running code is out of date and should be restarted.
function update({ root = ROOT, install = npmInstall, log = console.log } = {}) {
  if (!fs.existsSync(path.join(root, '.git'))) {
    const url = repositoryOf(root);
    if (url) adopt(root, url, log);
    if (!fs.existsSync(path.join(root, '.git'))) return false;
  }
  const git = gitIn(root);

  // Present while an install is owed, so a failed one is retried next time.
  const owed = path.join(root, '.webkit', 'needs-install');
  let updated = false;

  try {
    git('fetch', '--quiet');
    if (Number(git('rev-list', '--count', 'HEAD..@{upstream}')) > 0) {
      if (git('status', '--porcelain', '--untracked-files=no', '--', '.', `:(exclude)${LOCK}`)) {
        log('Update available, but skipped: you have local changes.');
      } else {
        const before = git('rev-parse', 'HEAD');
        try {
          if (git('status', '--porcelain', '--', LOCK)) git('checkout', '--', LOCK);
          git('merge', '--ff-only', '--quiet', '@{upstream}');
          updated = true;
          log(`Updated to ${git('log', '-1', '--format=%h %s')}`);
        } catch {
          log('Update available, but it cannot be applied cleanly. Run "git pull" to see why.');
        }
        if (updated && git('diff', '--name-only', before, 'HEAD', '--', 'package.json', 'package-lock.json')) {
          fs.mkdirSync(path.dirname(owed), { recursive: true });
          fs.writeFileSync(owed, '');
        }
      }
    }
  } catch { /* offline, no access or no upstream */ }

  if (fs.existsSync(owed)) {
    try {
      log('Installing updated packages...');
      install(root);
      fs.rmSync(owed);
      updated = true;
    } catch {
      log('Package install failed; it will be retried next start. You can run "npm install".');
    }
  }
  return updated;
}

module.exports = { update };
