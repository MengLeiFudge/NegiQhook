'use strict';

// Recover this instance's children even when a failed launch removed PID files.
const path = require('path');
const { stopLauncher } = require('./lib/stop_launcher');
const { stopChildren } = require('./lib/stop_children');
const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const flag = name => args.includes(name);
function valueOf(name) {
  const at = args.lastIndexOf(name);
  const value = at < 0 ? '' : args[at + 1];
  return value && !value.startsWith('--') ? value : undefined;
}
const profile = path.resolve(valueOf('--profile') || path.join(ROOT, 'bin', 'headless'));
const qqPid = valueOf('--pid');
if (qqPid && !/^[1-9]\d*$/.test(qqPid)) {
  console.error('stop: --pid must be a positive integer');
  process.exitCode = 1;
} else {
  // Internal stop retains its launcher for console cleanup and lock release.
  if (!flag('--endpoint-only') && !flag('--keep-launcher') && !qqPid) {
    if (!stopLauncher(profile)) process.exitCode = 1;
  }
  const result = stopChildren(profile, {
    root: ROOT, qqPid, endpointOnly: flag('--endpoint-only'), keepEndpoint: flag('--keep-endpoint')
  });
  if (!result.ok) process.exitCode = 1;
}
