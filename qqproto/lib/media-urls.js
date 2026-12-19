'use strict';

// Minimal protobuf for the QQ client's own media-key read request. Field layout
// follows the published NTV2/Oidb.0x9067_202 schema; no packet injection layer.
function varint(value) {
  let n = BigInt(value);
  if (n < 0n) throw new Error('negative varint');
  const out = [];
  do { let b = Number(n & 127n); n >>= 7n; if (n) b |= 128; out.push(b); } while (n);
  return Buffer.from(out);
}
function integer(id, value) { return Buffer.concat([varint(id * 8), varint(value)]); }
function bytes(id, value) {
  const body = Buffer.isBuffer(value) ? value : Buffer.from(value);
  return Buffer.concat([varint(id * 8 + 2), varint(body.length), body]);
}
function fields(input) {
  const data = Buffer.from(input);
  if (data.length > 1024 * 1024) throw new Error('media response too large');
  let at = 0;
  const read = () => {
    let result = 0n;
    for (let n = 0; n < 10; n++) {
      if (at >= data.length) throw new Error('truncated varint');
      const b = data[at++]; result |= BigInt(b & 127) << BigInt(7 * n);
      if (!(b & 128)) {
        if (result > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('varint exceeds integer range');
        return Number(result);
      }
    }
    throw new Error('varint too long');
  };
  const result = new Map();
  while (at < data.length) {
    const tag = read(), id = Math.floor(tag / 8), wire = tag & 7;
    if (!id) throw new Error('invalid protobuf tag');
    let value;
    if (wire === 0) value = read();
    else {
      const size = wire === 2 ? read() : wire === 1 ? 8 : wire === 5 ? 4 : -1;
      if (size < 0 || size > data.length - at) throw new Error('truncated or unsupported protobuf field');
      value = data.subarray(at, at + size); at += size;
    }
    if (!result.has(id)) result.set(id, []);
    result.get(id).push(value);
  }
  return result;
}
function encodeRkeyRequest() {
  const common = Buffer.concat([integer(1, 1), integer(2, 202)]);
  const scene = Buffer.concat([integer(101, 2), integer(102, 1), integer(200, 0)]);
  const head = Buffer.concat([bytes(1, common), bytes(2, scene), bytes(3, integer(1, 2))]);
  const body = Buffer.concat([bytes(1, head), bytes(4, Buffer.concat([integer(1, 10), integer(1, 20), integer(1, 2)]))]);
  return Buffer.concat([integer(1, 0x9067), integer(2, 202), bytes(4, body), integer(12, 1)]);
}
function decodeRkeys(input) {
  let data = Buffer.from(input);
  if (data.length > 4 && data.readUInt32BE(0) === data.length) data = data.subarray(4);
  const outer = fields(data);
  if ((outer.get(3) || [0])[0]) throw new Error('media-key request failed: code ' + outer.get(3)[0]);
  const body = fields((outer.get(4) || [Buffer.alloc(0)])[0]);
  const list = fields((body.get(4) || [Buffer.alloc(0)])[0]);
  const result = { privateKey: '', groupKey: '', expiresAt: Infinity };
  for (const item of list.get(1) || []) {
    const entry = fields(item);
    const type = (entry.get(5) || [0])[0];
    const key = String((entry.get(1) || [''])[0]).replace(/^[?&]?rkey=/, '');
    if (!key || ![10, 20].includes(type)) continue;
    result[type === 10 ? 'privateKey' : 'groupKey'] = key;
    const created = (entry.get(4) || [0])[0] || Math.floor(Date.now() / 1000);
    const ttl = (entry.get(2) || [300])[0];
    result.expiresAt = Math.min(result.expiresAt, (created + ttl) * 1000);
  }
  if (!result.privateKey && !result.groupKey) throw new Error('media-key response contains no usable keys');
  return result;
}

async function fetchKernelRkeys(service, uin, timeoutMs = 6000) {
  if (typeof service?.sendMsfRequest !== 'function') throw new Error('sendMsfRequest is unavailable');
  let timer;
  try {
    const result = await Promise.race([
      Promise.resolve().then(() => service.sendMsfRequest(
        String(Date.now() % 2147483647), 'OidbSvcTrpcTcp.0x9067_202', encodeRkeyRequest(),
        { sendTimeout: 5000, sendTimeoutOnSlowNet: 5000, resendNum: 0, sendOptions: 0,
          reqTargetAccountType: 0, account: String(uin), accountType: 0, transInfoMap: new Map() }
      )),
      new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error('media-key request timed out')), timeoutMs);
      })
    ]);
    const buffer = Buffer.isBuffer(result) || ArrayBuffer.isView(result)
      ? result : result && (result.rspbuffer || result.rspBuffer || result.data);
    if (!buffer) throw new Error('media-key request returned no response buffer');
    return decodeRkeys(buffer);
  } finally {
    clearTimeout(timer);
  }
}

class MediaUrls {
  constructor({ fetchKeys, logger } = {}) {
    this.fetchKeys = fetchKeys; this.log = logger;
    this.cached = null; this.pending = null; this.retryAt = 0; this.warnedAt = 0;
  }
  async keys() {
    if (this.cached && this.cached.expiresAt > Date.now() + 5000) return this.cached;
    if (this.pending) return this.pending;
    if (Date.now() < this.retryAt) throw new Error('media-key retrieval is cooling down');
    this.pending = Promise.resolve().then(() => this.fetchKeys()).then(keys => {
      this.cached = keys; return keys;
    }).catch(error => { this.retryAt = Date.now() + 30000; throw error; })
      .finally(() => { this.pending = null; });
    return this.pending;
  }
  absolute(raw) {
    const value = String(raw || '');
    if (!value) return null;
    let url;
    if (value.startsWith('/download?')) url = new URL(value, 'https://multimedia.nt.qq.com.cn');
    else if (value.startsWith('//')) url = new URL('https:' + value);
    else if (value.startsWith('/')) url = new URL(value, 'https://gchat.qpic.cn');
    else {
      try { url = new URL(value); } catch (error) { return null; }
    }
    return url;
  }
  async url(raw) {
    const url = this.absolute(raw);
    if (!url) return String(raw || '');
    if (url.hostname === 'multimedia.nt.qq.com.cn' && url.pathname === '/download' && !url.searchParams.has('rkey')) {
      const keyName = url.searchParams.get('appid') === '1406' ? 'privateKey' :
        url.searchParams.get('appid') === '1407' ? 'groupKey' : '';
      if (keyName) {
        const keys = await this.keys();
        if (!keys[keyName]) throw new Error('missing media key for this image type');
        url.searchParams.set('rkey', keys[keyName]);
      }
    }
    return url.href;
  }
  async event(event) {
    if (!Array.isArray(event.elements)) return event;
    return { ...event, elements: await Promise.all(event.elements.map(async element => {
      if (element.type !== 'image' || !element.data?.url) return element;
      try { return { ...element, data: { ...element.data, url: await this.url(element.data.url) } }; }
      catch (error) {
        if (Date.now() - this.warnedAt > 30000) {
          this.warnedAt = Date.now();
          this.log?.warn('incoming image URL could not be completed: ' + error.message);
        }
        // Preserve the message while avoiding a scheme-less URL in frameworks.
        // A key retrieval failure remains visible as an HTTP failure, not an
        // unrelated UnsupportedProtocol exception in every consuming plugin.
        const absolute = this.absolute(element.data.url);
        return absolute ? { ...element, data: { ...element.data, url: absolute.href } } : element;
      }
    })) };
  }
}

module.exports = { MediaUrls, fields, bytes, integer, encodeRkeyRequest, decodeRkeys, fetchKernelRkeys };
