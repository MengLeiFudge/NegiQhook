'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { stopChildren } = require('../scripts/lib/stop_children');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'negiq-orphan-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const profile = path.join(root, 'qqclient', 'headless');
  fs.mkdirSync(profile, { recursive: true });
  const exe = path.join(root, 'qqclient', 'QQ.exe');
  const processes = new Map(); const killed = [];
  const qq = (pid, parent = 1, executable = exe) => ({ ProcessId: pid,
    ParentProcessId: parent, Name: 'QQ.exe', ExecutablePath: executable,
    CreationDate: 'fixture-' + pid, CommandLine: 'QQ.exe' });
  const endpoint = pid => ({ ProcessId: pid, ParentProcessId: 1, Name: 'node.exe',
    ExecutablePath: 'C:\\Program Files\\nodejs\\node.exe', CreationDate: 'fixture-' + pid,
    CommandLine: `node "${path.join(root, 'qqproto', 'index.js')}" --config-file "${path.join(profile, 'network.json')}"` });
  const run = (command, args) => {
    if (command === 'taskkill') {
      const pid = Number(args[args.indexOf('/PID') + 1]); killed.push(pid);
      processes.delete(pid); return '';
    }
    const filter = /ProcessId=(\d+)/.exec(args.at(-1));
    return JSON.stringify(filter ? processes.get(Number(filter[1])) || null : [...processes.values()]);
  };
  return { root, profile, exe, processes, killed, qq, endpoint, run, log() {} };
}

test('missing PID files still stop private QQ parent and orphan children, leaving personal QQ running', t => {
  const f = fixture(t);
  f.processes.set(200, f.qq(200)); f.processes.set(201, f.qq(201, 200));
  f.processes.set(202, f.qq(202, 999));
  f.processes.set(300, f.qq(300, 1, 'C:\\Program Files\\Tencent\\QQNT\\QQ.exe'));
  assert.equal(stopChildren(f.profile, f).ok, true);
  assert.deepEqual([...f.killed].sort(), [200, 201, 202]);
  assert.ok(f.killed.indexOf(200) < f.killed.indexOf(201));
  assert.equal(f.processes.has(300), true);
});

test('a reused QQ PID cannot terminate a different installed QQ', t => {
  const f = fixture(t); fs.writeFileSync(path.join(f.profile, 'qq.pid'), '300\n');
  f.processes.set(300, f.qq(300, 1, 'C:\\Program Files\\Tencent\\QQNT\\QQ.exe'));
  assert.equal(stopChildren(f.profile, f).ok, true);
  assert.deepEqual(f.killed, []);
  assert.equal(fs.existsSync(path.join(f.profile, 'qq.pid')), false);
});

test('missing endpoint PID is recovered by exact script and config profile', t => {
  const f = fixture(t); f.processes.set(400, f.endpoint(400));
  const other = f.endpoint(401); other.CommandLine = other.CommandLine.replace('network.json', 'other.json');
  f.processes.set(401, other);
  assert.equal(stopChildren(f.profile, f).ok, true);
  assert.deepEqual(f.killed, [400]); assert.equal(f.processes.has(401), true);
});

test('endpoint-only and keep-endpoint preserve the requested side', t => {
  const f = fixture(t); f.processes.set(200, f.qq(200)); f.processes.set(400, f.endpoint(400));
  assert.equal(stopChildren(f.profile, { ...f, endpointOnly: true }).ok, true);
  assert.deepEqual(f.killed, [400]);
  f.processes.set(400, f.endpoint(400));
  assert.equal(stopChildren(f.profile, { ...f, keepEndpoint: true }).ok, true);
  assert.deepEqual(f.killed, [400, 200]); assert.equal(f.processes.has(400), true);
});

test('termination failure reports failure and retains PID and health evidence', t => {
  const f = fixture(t); f.processes.set(400, f.endpoint(400));
  for (const file of ['endpoint.pid', 'endpoint.health.json']) fs.writeFileSync(path.join(f.profile, file), '400');
  const run = (command, args) => { if (command === 'taskkill') throw new Error('denied'); return f.run(command, args); };
  assert.equal(stopChildren(f.profile, { ...f, run }).ok, false);
  assert.equal(fs.existsSync(path.join(f.profile, 'endpoint.pid')), true);
  assert.equal(fs.existsSync(path.join(f.profile, 'endpoint.health.json')), true);
});

test('process-query failure is not reported as successful stopping', t => {
  const f = fixture(t); fs.writeFileSync(path.join(f.profile, 'qq.pid'), '200');
  assert.equal(stopChildren(f.profile, { ...f, run: () => { throw new Error('query unavailable'); } }).ok, false);
  assert.equal(fs.existsSync(path.join(f.profile, 'qq.pid')), true);
});

test('custom profile without a QQ PID never sweeps another profile sharing the private executable', t => {
  const f = fixture(t); f.processes.set(200, f.qq(200));
  const otherProfile = path.join(f.root, 'other'); fs.mkdirSync(otherProfile);
  assert.equal(stopChildren(otherProfile, f).ok, true); assert.deepEqual(f.killed, []);
});

test('PID reuse between discovery and termination is rechecked before taskkill', t => {
  const f = fixture(t); f.processes.set(200, f.qq(200));
  const run = (command, args) => {
    if (/ProcessId=200/.test(args.at(-1))) {
      f.processes.set(200, f.qq(200, 1, 'C:\\Program Files\\Tencent\\QQNT\\QQ.exe'));
    }
    return f.run(command, args);
  };
  assert.equal(stopChildren(f.profile, { ...f, run }).ok, true); assert.deepEqual(f.killed, []);
});
