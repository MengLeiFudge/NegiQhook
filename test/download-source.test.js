'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { test } = require('node:test');
const downloader = require('../scripts/qq_fetch_client.js');

const installer = 'https://qqdl.gtimg.cn/qqfile/QQNTV2/9.9.37/release/example/QQ_9.9.37_261103_x64_01.exe';
const signedInstaller = installer + '?sign=fixture-download-secret&t=123456';

test('fetchText can send the official download URL-signing POST', () => {
  let invocation;
  const response = downloader.fetchText('https://im.qq.com/example', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-oidb': '{"uint32_command":"0x9b8e","uint32_service_type":1}' },
    body: JSON.stringify({ url: installer }),
    run: (file, args) => {
      invocation = args;
      return { code: 0, out: '{"retcode":0}', err: '' };
    }
  });
  assert.equal(response.text, '{"retcode":0}');
  assert.equal(invocation[invocation.indexOf('--request') + 1], 'POST');
  assert.equal(invocation[invocation.indexOf('--data-binary') + 1], JSON.stringify({ url: installer }));
  assert.ok(invocation.includes('x-oidb: {"uint32_command":"0x9b8e","uint32_service_type":1}'));
});

test('official URL resolver follows the public website API contract', () => {
  let request;
  const result = downloader.officialDownloadUrl(installer, {
    fetch: (url, opts) => {
      request = { url, opts };
      return { text: JSON.stringify({ retcode: 0, data: { url: signedInstaller } }) };
    }
  });
  assert.equal(result.url, signedInstaller);
  assert.equal(request.url, downloader.DOWNLOAD_SIGN_URL);
  assert.equal(request.opts.method, 'POST');
  assert.equal(JSON.parse(request.opts.body).url, installer);
  assert.deepEqual(JSON.parse(request.opts.headers['x-oidb']), { uint32_command: '0x9b8e', uint32_service_type: 1 });
});

test('resolver rejects malformed, unsuccessful or unrelated responses', () => {
  const responses = [
    { error: 'HTTP 503' },
    { text: 'not JSON' },
    { text: JSON.stringify({ retcode: 1, data: { url: signedInstaller } }) },
    { text: JSON.stringify({ retcode: 0, data: {} }) },
    { text: JSON.stringify({ retcode: 0, data: { url: 'https://example.invalid/other.exe' } }) },
    { text: JSON.stringify({ retcode: 0, data: { url: signedInstaller.replace('https:', 'http:') } }) }
  ];
  for (const response of responses) {
    const result = downloader.officialDownloadUrl(installer, { fetch: () => response });
    assert.ok(result.error);
    assert.equal(result.url, undefined);
  }
});

test('real install pipeline passes signed URL to downloader without logging its query', async () => {
  const log = [];
  let downloaded = '';
  let signed = 0;
  const result = await downloader.ensureInstall({
    into: path.resolve(__dirname, '../build/download-source-test-missing-client'),
    cache: path.resolve(__dirname, '../build'),
    log: (line) => log.push(line),
    deps: {
      tools: [],
      fetch: (url) => {
        if (downloader.CONFIG_URLS.includes(url)) {
          return { text: JSON.stringify({ Windows: { version: '9.9.37', ntDownloadX64Url: installer } }) };
        }
        assert.equal(url, downloader.DOWNLOAD_SIGN_URL);
        signed++;
        return { text: JSON.stringify({ retcode: 0, data: { url: signedInstaller } }) };
      },
      download: (url) => {
        downloaded = url;
        return { error: 'fixture stops before downloading or extracting' };
      }
    }
  });
  assert.equal(signed, 1);
  assert.equal(downloaded, signedInstaller);
  assert.equal(result.reason, 'download');
  assert.ok(!JSON.stringify({ log, result }).includes('fixture-download-secret'));
});
