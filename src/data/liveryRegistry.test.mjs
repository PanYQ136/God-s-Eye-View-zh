import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LIVERY_COLOR_BLEND_AMOUNT,
  LIVERY_MANIFEST,
  liveryAssetsAbsent,
  liveryCacheStats,
  liveryModelUrl,
  liveryProbeUrl,
  probeLiveryAssets,
  resetLiveryCache,
  setLiveryAssetsAbsent,
} from './liveryRegistry.js';

const fetchReturning = (statuses) => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, method: init?.method });
    const status = statuses.shift() ?? 200;
    return { status, ok: status >= 200 && status < 300 };
  };
  return { fetchImpl, calls };
};

test('manifest entries are well formed', () => {
  for (const [family, list] of Object.entries(LIVERY_MANIFEST)) {
    assert.match(family, /^[a-z0-9]+$/, family);
    assert.ok(Array.isArray(list));
    for (const airline of list) assert.match(airline, /^[A-Z]{3}$/);
  }
});

test('unknown airline or family never produces a URL', () => {
  resetLiveryCache();
  assert.equal(liveryModelUrl('a320', null), null);
  assert.equal(liveryModelUrl(null, 'CCA'), null);
  assert.equal(liveryModelUrl('a320', 'ZZZ'), null);
  assert.ok(liveryCacheStats().missing >= 1);
});

test('a manifest hit resolves once and is cached', () => {
  resetLiveryCache();
  const family = Object.keys(LIVERY_MANIFEST)[0];
  if (!family) {
    // Nothing shipped yet: the base paint must be the answer, not a 404.
    assert.equal(liveryModelUrl('a320', 'CCA'), null);
    return;
  }
  const airline = LIVERY_MANIFEST[family][0];
  const url = liveryModelUrl(family, airline);
  assert.equal(url, `/models/liveries/${family}/${airline}.glb`);
  assert.equal(liveryModelUrl(family, airline), url);
  assert.ok(liveryCacheStats().resolved >= 1);
});

test('liveried models keep the texture, base models stay abstracted', () => {
  assert.ok(LIVERY_COLOR_BLEND_AMOUNT < 0.3, 'livery must dominate the blend');
});

test('the probe targets one real manifest entry, not a hard-coded path', () => {
  const family = Object.keys(LIVERY_MANIFEST)[0];
  if (!family) {
    assert.equal(liveryProbeUrl(), null);
    return;
  }
  assert.equal(
    liveryProbeUrl(),
    `/models/liveries/${family}/${LIVERY_MANIFEST[family][0]}.glb`,
  );
});

test('a 404 probe demotes the whole art tree to base paint', async () => {
  resetLiveryCache();
  const { fetchImpl, calls } = fetchReturning([404]);
  assert.equal(await probeLiveryAssets({ fetchImpl }), true);
  assert.equal(liveryAssetsAbsent(), true);
  assert.equal(calls[0].method, 'HEAD', 'HEAD first: no body downloaded');
  // Every later lookup short-circuits — no per-airline 404 storm.
  const family = Object.keys(LIVERY_MANIFEST)[0];
  if (family) assert.equal(liveryModelUrl(family, LIVERY_MANIFEST[family][0]), null);
  assert.equal(liveryCacheStats().missing, 0);
  resetLiveryCache();
});

test('a 200 probe leaves the manifest in charge', async () => {
  resetLiveryCache();
  const { fetchImpl } = fetchReturning([200]);
  assert.equal(await probeLiveryAssets({ fetchImpl }), false);
  assert.equal(liveryAssetsAbsent(), false);
  const family = Object.keys(LIVERY_MANIFEST)[0];
  if (family)
    assert.equal(
      liveryModelUrl(family, LIVERY_MANIFEST[family][0]),
      `/models/liveries/${family}/${LIVERY_MANIFEST[family][0]}.glb`,
    );
  resetLiveryCache();
});

test('a network error or 5xx never demotes installed art', async () => {
  resetLiveryCache();
  const failing = async () => {
    throw new TypeError('Failed to fetch');
  };
  assert.equal(await probeLiveryAssets({ fetchImpl: failing }), false);
  assert.equal(liveryAssetsAbsent(), false);
  const { fetchImpl } = fetchReturning([503]);
  assert.equal(await probeLiveryAssets({ fetchImpl }), false);
  assert.equal(liveryAssetsAbsent(), false);
  resetLiveryCache();
});

test('a host that refuses HEAD still gets a definitive answer', async () => {
  resetLiveryCache();
  const { fetchImpl, calls } = fetchReturning([405, 200]);
  assert.equal(await probeLiveryAssets({ fetchImpl }), false);
  assert.deepEqual(
    calls.map((c) => c.method),
    ['HEAD', 'GET'],
  );
  resetLiveryCache();
});

test('an empty manifest means no art, without a request', async () => {
  resetLiveryCache();
  setLiveryAssetsAbsent(true);
  assert.equal(liveryModelUrl('a320', 'CCA'), null);
  assert.equal(liveryCacheStats().assetsAbsent, true);
  resetLiveryCache();
  assert.equal(liveryAssetsAbsent(), false);
});
