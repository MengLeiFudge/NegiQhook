'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { WsClientAdapter } = require('../qqproto/protocols/onebot11/network/ws-client');

test('reverse WS waits for a real self ID before attempting a handshake', async () => {
  const log = { warn() {}, info() {}, debug() {}, error() {} };
  const adapter = new WsClientAdapter('fixture', { url: 'ws://127.0.0.1:1/', reconnectInterval: 1000 },
    { selfId: 0, token: '' }, log);
  let scheduled = 0;
  adapter._scheduleReconnect = () => scheduled++;
  await adapter._connect();
  assert.equal(scheduled, 1);
  assert.equal(adapter.attempts, 0, 'no socket handshake should be attempted with X-Self-ID 0');
  assert.equal(adapter.connection, null);
});
