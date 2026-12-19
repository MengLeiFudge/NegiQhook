'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { Core } = require('../qqproto/core');

test('explicit build opt-in allows current send but does not mark build tested', async () => {
  const calls = [];
  const rpc = {
    bridgeInfo: { qq_version: '9.9.37-54395', capabilities: { missing: [] } },
    call: async (...args) => { calls.push(args); return { ok: true }; }
  };
  const core = new Core({ rpc, allowedBuilds: ['9.9.37-54395'], imageSource: {} });
  await core.call('send_message', { text: 'fixture' });
  assert.equal(calls.length, 1);
  assert.equal(core.compatibility().writesBlocked, false);
  assert.equal(core.compatibility().tested, false);
  rpc.bridgeInfo.qq_version = '9.9.38-99999';
  await assert.rejects(core.call('send_message', {}), { code: 'untested_version' });
});

test('build opt-in keeps missing critical methods blocked', async () => {
  const core = new Core({
    rpc: { bridgeInfo: { qq_version: '9.9.37-54395', capabilities: { missing: ['getMsgService.sendMsg'] } } },
    allowedBuilds: ['9.9.37-54395'], imageSource: {}
  });
  await assert.rejects(core.call('send_message', {}), { code: 'untested_version' });
});
