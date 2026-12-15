import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ensureLiveryBytes,
  liveryBytesKey,
  liveryInflightCount,
  liveryKeyForContact,
  liveryOverlay,
  resetLiveryModels,
} from './liveryModels.js';
import { LIVERY_MANIFEST } from './liveryRegistry.js';

const BASE = Object.freeze({
  model: 'a320',
  key: 'A320|2@1.0000x1.0000x1.0000',
  url: '/models/fleet/aircraft/csl/a320.glb',
});

/** 一个够用的模型集替身：字节表 + 可控 fetch。 */
function fakeSet({ ok = true, body = new Uint8Array([1, 2, 3]) } = {}) {
  const calls = [];
  let release;
  const gate = new Promise((resolve) => (release = resolve));
  const set = {
    bytes: new Map(),
    resolveAsset: (url) => `/base${url}`,
    calls,
    release,
    fetchImpl: (url) => {
      calls.push(url);
      return gate.then(() => ({
        ok,
        status: ok ? 200 : 404,
        arrayBuffer: async () => body.slice().buffer,
      }));
    },
  };
  return set;
}

test('清单里的家族 + 认得出的航司才给涂装键', () => {
  const hit = liveryKeyForContact('a320', 'CCA1234');
  assert.ok(hit, 'a320 + 国航呼号应当命中清单');
  assert.equal(hit.bytesKey, 'a320:CCA');
  assert.equal(hit.url, '/models/liveries/a320/CCA.glb');

  assert.equal(liveryKeyForContact('a320', 'ZZZ1234'), null, '认不出的航司');
  assert.equal(liveryKeyForContact('b747', 'CCA1234'), null, '不在清单的家族');
  assert.equal(liveryKeyForContact('a320', null), null, '没有呼号');
  assert.equal(liveryBytesKey('a320', 'cca'), 'a320:CCA', '航司代码统一大写');
});

test('字节没到先画基模，只发一次请求', async () => {
  resetLiveryModels();
  const set = fakeSet();
  const first = liveryOverlay(set, BASE, 'CCA1234');
  const second = liveryOverlay(set, BASE, 'CCA1234');
  assert.equal(first, BASE, '没字节时原样返回基模 spec');
  assert.equal(second, BASE);
  assert.deepEqual(set.calls, ['/base/models/liveries/a320/CCA.glb'], '同一键只请求一次');
  set.release();
  await ensureLiveryBytes(set, { url: '/models/liveries/a320/CCA.glb', bytesKey: 'a320:CCA' });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(liveryInflightCount(), 0);
});

test('字节到了就切涂装，且派生 spec 记忆化', async () => {
  resetLiveryModels();
  const set = fakeSet();
  set.release();
  liveryOverlay(set, BASE, 'CCA1234');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.ok(set.bytes.has('a320:CCA'), '涂装字节落进 bytes');

  const painted = liveryOverlay(set, BASE, 'CCA1234');
  assert.notEqual(painted, BASE);
  assert.equal(painted.bytesKey, 'a320:CCA');
  assert.equal(painted.model, 'a320', '基模名不动：部位表与尺寸仍认基模');
  assert.notEqual(painted.key, BASE.key, '缓存键要区分涂装');
  assert.equal(liveryOverlay(set, BASE, 'CCA1234'), painted, '同一对组合复用同一个对象');
  assert.equal(set.calls.length, 1, '命中缓存不再请求');
});

test('清单外与失败都不再重试', async () => {
  resetLiveryModels();
  const set = fakeSet({ ok: false });
  set.release();
  assert.equal(liveryOverlay(set, BASE, 'ZZZ1234'), BASE, '清单外直接基模，不发请求');
  assert.deepEqual(set.calls, []);

  liveryOverlay(set, BASE, 'CCA1234');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(set.calls, ['/base/models/liveries/a320/CCA.glb']);
  liveryOverlay(set, BASE, 'CCA1234');
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(set.calls.length, 1, '404 之后一整场会话不再重试');
  assert.equal(set.bytes.size, 0);
});

test('没有 model 的 spec（联系人自带模型）不叠涂装', () => {
  resetLiveryModels();
  const set = fakeSet();
  const own = Object.freeze({ model: null, key: 'contact:x', url: 'contact-models/x.glb' });
  assert.equal(liveryOverlay(set, own, 'CCA1234'), own);
  assert.deepEqual(set.calls, []);
});

test('清单里的每个家族都能拼出 url（防手改清单漂移）', () => {
  for (const family of Object.keys(LIVERY_MANIFEST)) {
    const list = LIVERY_MANIFEST[family];
    assert.ok(Array.isArray(list) && list.length > 0, `${family} 清单非空`);
    const url = liveryKeyForContact(family, `${list[0]}123`)?.url;
    assert.equal(url, `/models/liveries/${family}/${list[0]}.glb`);
  }
});