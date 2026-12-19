'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { Core } = require('../qqproto/core');
const { parseMessage, toBridgeSegments } = require('../qqproto/protocols/onebot11/segments');
const text = value => value == null ? '' : String(value);
function bridgeFunction(file, name, next) {
  const source = fs.readFileSync(path.join(__dirname, '..', 'scripts', file), 'utf8');
  const begin = source.indexOf('  function ' + name + '(');
  const end = source.indexOf('  function ' + next + '(', begin);
  assert.ok(begin >= 0 && end > begin);
  return vm.runInNewContext(source.slice(begin, end) + '\n' + name, {
    text, emptyId: value => !text(value) || /^0+$/.test(text(value))
  });
}
const build = bridgeFunction('proto_bridge.js', 'buildSendElements', 'waitForSend');
function core() {
  const result = new Core({ rpc: {}, imageSource: {} });
  result.store.setMembers('20001', [{ uin: '3577748697', uid: 'u_fixture_person' }]);
  return result;
}

test('OneBot single mention reaches the native builder as ATTYPEONE=2, never ATTYPEALL=1', async () => {
  const segments = toBridgeSegments(parseMessage('[CQ:at,qq=3577748697] authentication fixture'));
  const prepared = await core().prepareSegments(segments, { scene: 'group', group_id: '20001' });
  const elements = build({ elements: prepared });
  assert.equal(elements[0].textElement.atType, 2);
  assert.equal(elements[0].textElement.atUid, '3577748697');
  assert.equal(elements[0].textElement.atNtUid, 'u_fixture_person');
  assert.equal(elements[1].textElement.atType, 0);
});

test('only explicit qq=all becomes native ATTYPEALL=1', async () => {
  const prepared = await core().prepareSegments(toBridgeSegments(parseMessage('[CQ:at,qq=all]')), { scene: 'group' });
  assert.equal(build({ elements: prepared })[0].textElement.atType, 1);
});

test('missing or zero mention target is rejected instead of defaulting to everybody', async () => {
  for (const data of [{}, { qq: '' }, { qq: '0' }, { qq: ' ' }]) {
    await assert.rejects(core().prepareSegments([{ type: 'at', data }], { scene: 'group', group_id: '20001' }), { code: 'bad_param' });
  }
  assert.throws(() => build({ elements: [{ type: 'at', data: {} }] }), /mention|target/i);
});

test('unresolved person remains plain display text and never uses all/member native targets', async () => {
  const c = core(); c.members = async () => [];
  const prepared = await c.prepareSegments([{ type: 'at', data: { qq: '10000002' } }], { scene: 'group', group_id: '20001' });
  const element = build({ elements: prepared })[0].textElement;
  assert.equal(element.atType, 0);
  assert.equal(element.content, '@10000002');
  assert.equal(element.atNtUid, '');
});

for (const file of ['proto_bridge.js', 'msg_bridge.js']) {
  test(file + ': native one/all types decode without converting a person to all', () => {
    const convert = bridgeFunction(file, 'convertTextElement', 'convertElement');
    const person = convert({ textElement: { content: '@fixture', atType: 2, atUid: '3577748697', atNtUid: 'u_fixture_person' } });
    assert.equal(person.type, 'at'); assert.equal(person.data.qq, '3577748697');
    const all = convert({ textElement: { content: '@all', atType: 1, atUid: 'all', atNtUid: 'all' } });
    assert.equal(all.data.qq, 'all');
  });
}

test('direct bridge requests reject zero/invalid targets and never invent a native UID', () => {
  for (const qq of ['', '0', ' ', 'not-a-person']) {
    assert.throws(() => build({ elements: [{ type: 'at', data: { qq } }] }), /mention|target/i);
  }
  const element = build({ elements: [{ type: 'at', data: { qq: '10000002', uid: '10000002' } }] })[0].textElement;
  assert.equal(element.atType, 0);
  assert.equal(element.atNtUid, '');
});

test('resolved UID supplied by caller stays a single-person mention', async () => {
  const prepared = await core().prepareSegments([{ type: 'at', data: { qq: '10000002', uid: 'u_explicit_person' } }], { scene: 'group' });
  const element = build({ elements: prepared })[0].textElement;
  assert.equal(element.atType, 2);
  assert.equal(element.atNtUid, 'u_explicit_person');
});
