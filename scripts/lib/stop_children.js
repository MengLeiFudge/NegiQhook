'use strict';
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const norm = value => path.resolve(value).replace(/[\\/]+/g, '\\').toLowerCase();
const same = (a, b) => !!a && !!b && norm(a) === norm(b);
const argvOf = line => (String(line || '').match(/"[^"]*"|[^\s"]+/g) || [])
  .map(arg => arg.startsWith('"') ? arg.slice(1, -1) : arg);

function stopChildren(profile, options = {}) {
  const root = options.root || path.resolve(__dirname, '../..');
  const run = options.run || execFileSync;
  const log = options.log || console.log;
  const read = file => { try { return fs.readFileSync(path.join(profile, file), 'utf8').trim(); } catch (_) { return ''; } };
  const pidOf = file => { const text = read(file); return /^\d+$/.test(text) ? Number(text) : 0; };
  const qqPid = Number(options.qqPid) || pidOf('qq.pid');
  const endpointPid = pidOf('endpoint.pid');
  let config = {};
  try { config = JSON.parse(read('app.config.json')); } catch (_) { /* optional old profile */ }
  const privateExe = path.join(root, 'qqclient', 'QQ.exe');
  const expectedExe = typeof config.qq_exe === 'string' && path.isAbsolute(config.qq_exe) ? config.qq_exe : privateExe;
  // Only the default instance owns the entire private copy. Other profiles
  // own their recorded parent and descendants, never every QQ using that exe.
  const sweepPrivate = !options.qqPid && same(profile, path.join(root, 'qqclient', 'headless')) && same(expectedExe, privateExe);
  const stopQq = !options.endpointOnly;
  const stopEndpoint = !options.keepEndpoint && !options.qqPid;
  const query = pid => {
    const filter = pid ? 'ProcessId=' + pid : "Name='QQ.exe' OR Name='node.exe'";
    const command = "$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false); " +
      `Get-CimInstance Win32_Process -Filter "${filter}" | ` +
      'Select-Object ProcessId,ParentProcessId,Name,ExecutablePath,CommandLine,CreationDate | ConvertTo-Json -Compress';
    const output = String(run('powershell', ['-NoProfile', '-NonInteractive', '-Command', command],
      { encoding: 'utf8', windowsHide: true, timeout: 15000, maxBuffer: 4 * 1024 * 1024 })).replace(/^\uFEFF/, '').trim();
    const data = output ? JSON.parse(output) : [];
    return data ? (Array.isArray(data) ? data : [data]) : [];
  };
  const ownsEndpoint = row => {
    if (String(row.Name).toLowerCase() !== 'node.exe') return false;
    const args = argvOf(row.CommandLine), script = args[1] || '';
    const correctScript = path.isAbsolute(script) ? same(script, path.join(root, 'qqproto', 'index.js'))
      : script.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase() === 'qqproto/index.js';
    const at = args.lastIndexOf('--config-file');
    return correctScript && at >= 0 && path.isAbsolute(args[at + 1] || '') && same(args[at + 1], path.join(profile, 'network.json'));
  };
  const ownedQqPids = new Set();
  const select = rows => {
    if (stopQq) {
      for (const row of rows) {
        if (String(row.Name).toLowerCase() === 'qq.exe' && same(row.ExecutablePath, expectedExe) &&
            (sweepPrivate || Number(row.ProcessId) === qqPid)) ownedQqPids.add(Number(row.ProcessId));
      }
      let added;
      do {
        added = false;
        for (const row of rows) {
          if (String(row.Name).toLowerCase() === 'qq.exe' && same(row.ExecutablePath, expectedExe) &&
              ownedQqPids.has(Number(row.ParentProcessId)) && !ownedQqPids.has(Number(row.ProcessId))) {
            ownedQqPids.add(Number(row.ProcessId)); added = true;
          }
        }
      } while (added);
    }
    return rows.filter(row => (stopQq && ownedQqPids.has(Number(row.ProcessId)) && same(row.ExecutablePath, expectedExe)) ||
      (stopEndpoint && ownsEndpoint(row)));
  };
  let rows;
  try { rows = query(); } catch (_) {
    log('stop: could not query processes; PID files and health left in place'); return { ok: false, stopped: 0 };
  }
  const unknown = rows.filter(row => (stopQq && Number(row.ProcessId) === qqPid && !row.ExecutablePath) ||
    (stopEndpoint && Number(row.ProcessId) === endpointPid && !row.CommandLine));
  let ok = unknown.length === 0, stopped = 0;
  for (const row of unknown) log('stop: identity unavailable for PID ' + row.ProcessId + '; left running');
  const targets = select(rows);
  // End the parent before helpers so it cannot recreate them while stopping.
  targets.sort((a, b) => Number(ownedQqPids.has(Number(a.ParentProcessId))) - Number(ownedQqPids.has(Number(b.ParentProcessId))));
  for (const row of targets) {
    const pid = Number(row.ProcessId);
    if (!Number.isSafeInteger(pid) || pid <= 0 || pid === process.pid) { ok = false; continue; }
    try {
      const current = query(pid)[0];
      if (!current) continue;
      if (String(current.CreationDate) !== String(row.CreationDate) || !same(current.ExecutablePath, row.ExecutablePath) ||
          (!ownedQqPids.has(pid) && !ownsEndpoint(current))) {
        log('stop: PID ' + pid + ' changed identity; left running'); continue;
      }
      try {
        run('taskkill', ['/PID', String(pid), '/F'], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
        stopped++; log('stop: stopped ' + row.Name + ' PID ' + pid);
      } catch (_) {
        // The parent can make a child exit between the query and taskkill.
        if (query(pid).length) { ok = false; log('stop: termination failed for PID ' + pid); }
      }
    } catch (_) { ok = false; log('stop: could not recheck PID ' + pid); }
  }
  let remaining;
  try { remaining = select(query()); } catch (_) {
    log('stop: final process check failed; PID files and health left in place'); return { ok: false, stopped };
  }
  if (remaining.length) { ok = false; log('stop: instance processes still running: ' + remaining.map(row => row.ProcessId).join(', ')); }
  if (ok) {
    const files = [...(stopQq ? ['qq.pid'] : []), ...(stopEndpoint ? ['endpoint.pid', 'endpoint.health.json'] : [])];
    for (const file of files) {
      try { fs.rmSync(path.join(profile, file), { force: true }); }
      catch (_) { ok = false; log('stop: could not remove stale ' + file); }
    }
  }
  if (ok && !stopped) log('stop: verified no matching instance processes remain');
  return { ok, stopped };
}
module.exports = { stopChildren };
