'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { inspectInstall } = require('../scripts/qq_fetch_client.js');

const root = path.resolve(__dirname, '..');
const client = inspectInstall(path.join(root, 'qqclient'));
test('generated Electron main resolves to the real profile entry before file-open hooks', {
  skip: client.present ? false : 'requires a prepared private QQ client'
}, () => {
  const profile = path.join(root, 'build', 'entry-resolution-test');
  const result = spawnSync(process.execPath, [
    path.join(root, 'scripts/headless_launch.js'),
    '--exe', client.exe,
    '--profile', profile,
    '--data', path.join(profile, 'data'),
    '--user-data', path.join(profile, 'electron'),
    '--dry-run', '--no-download'
  ], { cwd: root, encoding: 'utf8', windowsHide: true, timeout: 15000 });
  assert.equal(result.status, 0, result.stderr);
  const pkg = JSON.parse(fs.readFileSync(path.join(profile, 'app.package.json'), 'utf8'));
  const appDir = path.join(client.root, 'versions', client.version, 'resources', 'app');
  const resolved = require.resolve(path.resolve(appDir, pkg.main));
  assert.equal(resolved, path.join(profile, 'app.main.js'));
});
