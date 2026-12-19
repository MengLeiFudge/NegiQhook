'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { MediaUrls, fields, bytes, integer, decodeRkeys, encodeRkeyRequest, fetchKernelRkeys } = require('../qqproto/lib/media-urls');

test('NT image gains its host and the correct key; existing signed URLs are preserved', async () => {
  let calls = 0;
  const media = new MediaUrls({ fetchKeys: async () => {
    calls++;
    return { privateKey: 'private_fixture', groupKey: 'group_fixture', expiresAt: Date.now() + 60000 };
  } });
  const group = await media.url('/download?appid=1407&fileid=fixture&spec=0');
  assert.equal(new URL(group).hostname, 'multimedia.nt.qq.com.cn');
  assert.equal(new URL(group).searchParams.get('rkey'), 'group_fixture');
  const privateUrl = await media.url('/download?appid=1406&fileid=fixture');
  assert.equal(new URL(privateUrl).searchParams.get('rkey'), 'private_fixture');
  const signed = 'https://multimedia.nt.qq.com.cn/download?appid=1407&rkey=original_fixture';
  assert.equal(await media.url(signed), signed);
  assert.equal(calls, 1);
});

test('concurrent media resolution fetches one key set and normalizes legacy URLs', async () => {
  let calls = 0;
  const media = new MediaUrls({ fetchKeys: async () => {
    calls++;
    return { privateKey: 'p', groupKey: 'g', expiresAt: Date.now() + 60000 };
  } });
  await Promise.all(Array.from({ length: 8 }, () => media.url('/download?appid=1407&fileid=fixture')));
  assert.equal(calls, 1);
  assert.equal(await media.url('/gchatpic_new/1/2/0'), 'https://gchat.qpic.cn/gchatpic_new/1/2/0');
  assert.equal(await media.url('https://example.invalid/image.jpg'), 'https://example.invalid/image.jpg');
});

test('key request/response encoding uses the published media OIDB fields', () => {
  const request = fields(encodeRkeyRequest());
  assert.equal(request.get(1)[0], 0x9067);
  assert.equal(request.get(2)[0], 202);
  const entry = Buffer.concat([bytes(1, '&rkey=fixture_key'), integer(2, 3600), integer(4, Math.floor(Date.now() / 1000)), integer(5, 20)]);
  const response = bytes(4, bytes(4, bytes(1, entry)));
  const keys = decodeRkeys(response);
  assert.equal(keys.groupKey, 'fixture_key');
  assert.ok(keys.expiresAt > Date.now());
  assert.throws(() => fields(Buffer.from([0x22, 0xff])), /truncated|varint/);
  assert.throws(() => decodeRkeys(integer(3, 1)), /failed/);
});

test('incoming event images are normalized without mutating the source event', async () => {
  const media = new MediaUrls({ fetchKeys: async () => ({ groupKey: 'fixture', expiresAt: Date.now() + 60000 }) });
  const event = { type: 'message', elements: [{ type: 'image', data: { url: '/download?appid=1407&fileid=test' } }] };
  const normalized = await media.event(event);
  assert.equal(event.elements[0].data.url.startsWith('/'), true);
  assert.equal(new URL(normalized.elements[0].data.url).searchParams.get('rkey'), 'fixture');
});

test('key failures retain an absolute image URL and retry after a cooldown', async () => {
  let requests = 0;
  const warnings = [];
  const media = new MediaUrls({ fetchKeys: async () => { requests++; throw new Error('fixture unavailable'); },
    logger: { warn: message => warnings.push(message) } });
  const event = { elements: [{ type: 'image', data: { url: '/download?appid=1407&fileid=fixture' } }] };
  for (let i = 0; i < 3; i++) {
    const result = await media.event(event);
    assert.equal(new URL(result.elements[0].data.url).hostname, 'multimedia.nt.qq.com.cn');
  }
  assert.equal(requests, 1);
  assert.equal(warnings.length, 1);
});

test('kernel media read preserves its receiver, request contract and typed-array reply', async () => {
  const item = Buffer.concat([bytes(1, '&rkey=fixture_native'), integer(2, 3600), integer(5, 20)]);
  const response = bytes(4, bytes(4, bytes(1, item)));
  const service = { sendMsfRequest(seq, command, data, options) {
    assert.equal(this, service);
    assert.match(seq, /^\d+$/);
    assert.equal(command, 'OidbSvcTrpcTcp.0x9067_202');
    assert.equal(fields(data).get(1)[0], 0x9067);
    assert.equal(options.account, '10000001');
    assert.ok(options.transInfoMap instanceof Map);
    return new Uint8Array(response);
  } };
  const keys = await fetchKernelRkeys(service, '10000001');
  assert.equal(keys.groupKey, 'fixture_native');
  assert.ok(keys.expiresAt > Date.now());
});

test('kernel media read terminates on missing API, timeout or malformed reply', async () => {
  await assert.rejects(fetchKernelRkeys({}, '10000001'), /unavailable/);
  await assert.rejects(fetchKernelRkeys({ sendMsfRequest: () => new Promise(() => {}) }, '10000001', 5), /timed out/);
  await assert.rejects(fetchKernelRkeys({ sendMsfRequest: () => ({ result: 0 }) }, '10000001'), /no response buffer/);
});
