'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { stopLauncher } = require('../scripts/lib/stop_launcher');

function fixture(t, processInfo, killFails = false) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'negiq-stop-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const profile = path.join(root, 'qqclient', 'headless');
  fs.mkdirSync(profile, { recursive: true });
  const lock = path.join(profile, 'launcher.lock');
  fs.writeFileSync(lock, JSON.stringify({ pid: 12345, startedAt: '2026-11-30T00:00:00Z' }));
  const calls = [];
  const run = (file, args) => {
    calls.push({ file, args });
    if (file === 'taskkill') {
      if (killFails) throw new Error('access denied');
      return '';
    }
    return processInfo === null ? '' : JSON.stringify({
      Name: 'node.exe',
      CommandLine: `node "${path.join(root, 'scripts', 'headless_launch.js')}" --profile "${profile}"`,
      ...processInfo
    });
  };
  return { root, profile, lock, calls, run, log: () => {} };
}

test('external stop ends the verified launcher and removes its lock', (t) => {
  const f = fixture(t, {});
  assert.equal(stopLauncher(f.profile, f), true);
  const kill = f.calls.find(x => x.file === 'taskkill');
  assert.deepEqual(kill.args, ['/PID', '12345', '/F']);
  assert.equal(fs.existsSync(f.lock), false);
});

test('stale lock is removed without terminating a reused node PID', (t) => {
  const f = fixture(t, { CommandLine: 'node C:\\another-app\\server.js' });
  assert.equal(stopLauncher(f.profile, f), true);
  assert.ok(!f.calls.some(x => x.file === 'taskkill'));
  assert.equal(fs.existsSync(f.lock), false);
});

test('another profile of the same launcher is left running', (t) => {
  const f = fixture(t, {});
  f.run = (file) => {
    assert.notEqual(file, 'taskkill');
    return JSON.stringify({ Name: 'node.exe', CommandLine:
      `node "${path.join(f.root, 'scripts', 'headless_launch.js')}" --profile "${path.join(f.root, 'other')}"` });
  };
  assert.equal(stopLauncher(f.profile, f), true);
});

test('dead launcher lock is cleared; second stop is harmless', (t) => {
  const f = fixture(t, null);
  assert.equal(stopLauncher(f.profile, f), true);
  assert.equal(stopLauncher(f.profile, f), true);
  assert.ok(!f.calls.some(x => x.file === 'taskkill'));
});

test('failed process query or termination preserves lock and reports failure', (t) => {
  const f = fixture(t, {}, true);
  assert.equal(stopLauncher(f.profile, f), false);
  assert.equal(fs.existsSync(f.lock), true);
  f.run = () => { throw new Error('process query denied'); };
  assert.equal(stopLauncher(f.profile, f), false);
  assert.equal(fs.existsSync(f.lock), true);
});
