'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// Paths in our Node command lines contain no embedded quotes. Keep quoted paths
// together, and require exact argument values rather than substring matches.
function argvOf(commandLine) {
  return (String(commandLine || '').match(/"[^"]*"|[^\s"]+/g) || [])
    .map(arg => arg.startsWith('"') ? arg.slice(1, -1) : arg);
}

function stopLauncher(profile, options = {}) {
  const root = options.root || path.resolve(__dirname, '../..');
  const run = options.run || execFileSync;
  const log = options.log || console.log;
  const lockFile = path.join(profile, 'launcher.lock');
  let lockText;
  let held;
  try { lockText = fs.readFileSync(lockFile, 'utf8'); } catch (error) {
    if (error.code === 'ENOENT') return true;
    log('launcher: could not read lock: ' + error.message);
    return false;
  }
  try { held = JSON.parse(lockText); } catch (error) {
    log('launcher: invalid lock; left in place for inspection');
    return false;
  }
  const pid = Number(held.pid);
  if (!Number.isSafeInteger(pid) || pid <= 0 || pid === process.pid) {
    log('launcher: invalid or self-referencing PID; lock left in place');
    return false;
  }
  const removeSameLock = () => {
    // Never remove a replacement lock created by a newly started launcher.
    try {
      if (fs.readFileSync(lockFile, 'utf8') === lockText) fs.unlinkSync(lockFile);
      return true;
    } catch (error) {
      if (error.code === 'ENOENT') return true;
      log('launcher: could not release lock: ' + error.message);
      return false;
    }
  };
  let info;
  try {
    const output = run('powershell', ['-NoProfile', '-NonInteractive', '-Command',
      `Get-CimInstance Win32_Process -Filter "ProcessId=${pid}" | Select-Object Name,CommandLine | ConvertTo-Json -Compress`
    ], { encoding: 'utf8', windowsHide: true, timeout: 15000 });
    info = String(output).trim() ? JSON.parse(String(output).replace(/^\uFEFF/, '')) : null;
  } catch (error) {
    log('launcher: could not verify PID ' + pid + '; lock left in place');
    return false;
  }
  if (!info) {
    log('launcher: clearing dead PID ' + pid);
    return removeSameLock();
  }
  if (!info.CommandLine) {
    log('launcher: command line unavailable for PID ' + pid + '; left running');
    return false;
  }
  const args = argvOf(info.CommandLine);
  const norm = value => path.resolve(value).replace(/[\\/]+/g, '\\').toLowerCase();
  const same = (a, b) => norm(a) === norm(b);
  const script = path.join(root, 'scripts', 'headless_launch.js');
  const scriptArg = args[1] || '';
  // A relative script is only accepted together with this profile's absolute
  // argument below; other copies of this repository are not stopped.
  const isScript = path.isAbsolute(scriptArg)
    ? same(scriptArg, script)
    : scriptArg.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase() === 'scripts/headless_launch.js';
  const flagAt = args.lastIndexOf('--profile');
  const profileArg = flagAt < 0 ? path.join(root, 'bin', 'headless') : args[flagAt + 1];
  const ownsProfile = profileArg && path.isAbsolute(profileArg) && same(profileArg, profile);
  if (String(info.Name).toLowerCase() !== 'node.exe' || !isScript || !ownsProfile) {
    log('launcher: PID ' + pid + ' belongs to another command/profile; clearing stale reference');
    return removeSameLock();
  }
  try {
    // Do not kill the process tree: this stopper can be invoked from a console
    // that is itself descended from the launcher. QQ/endpoint have separate PIDs.
    run('taskkill', ['/PID', String(pid), '/F'], {
      encoding: 'utf8', windowsHide: true, timeout: 15000
    });
    log('launcher: stopped PID ' + pid);
  } catch (error) {
    log('launcher: failed to stop PID ' + pid + '; lock left in place');
    return false;
  }
  return removeSameLock();
}

module.exports = { stopLauncher };
