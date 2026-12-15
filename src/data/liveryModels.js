/**
 * 涂装叠加：给「机型家族 + 航司」这一对组合按需换掉模型字节，让同一架 A320
 * 按国航/东航的真实涂装出画。
 *
 * 为什么不能只改 URL：上游渲染器不按 URL 取模型，而是启动时把
 * `catalog.json` 里每个模型的 GLB 预加载进 `set.bytes`（键=模型名），渲染时
 * `bytes.get(spec.model)` 直接取字节（`aircraftModelLayer.js`、
 * `fleetModelInstances.js`、`models.js`、`entityHeroViews.js` 四处）。所以涂装
 * 必须是**第二把键**：基模仍记在 `spec.model`（部位表、缓存键、像素尺寸都不动），
 * 涂装字节记在 `spec.bytesKey`，取字节的地方优先认 `bytesKey`。
 *
 * 加载策略（1.16 GB / 3376 个文件，不能预载）：
 *   - 清单外一律不发请求：`liveryRegistry.liveryModelUrl` 只认
 *     `LIVERY_MANIFEST` 里列出的 (家族, 航司)，未列出的当场返回 null。
 *   - 命中清单才懒加载一次，按 `family:ICAO` 去重；失败记进 `failed`，一整场会话
 *     不再重试，避免 404 风暴。
 *   - 字节没到之前画基模（不进位等待），到了之后下一次取 spec 自动切涂装。
 *
 * @see liveryRegistry.js —— 家族/航司清单与 URL 规则
 * @see airlineRegistry.js —— 呼号前缀 → 航司
 */

import { airlineFromCallsign } from './airlineRegistry.js';
import { LIVERY_MANIFEST, liveryModelUrl } from './liveryRegistry.js';

/** 已发起或已完成的加载：`family:ICAO` → Promise<void>。 */
const inflight = new Map();

/** 加载失败过的键：一整场会话不再重试。 */
const failed = new Set();

/** 基模 spec → (bytesKey → 涂装 spec)，避免每帧新建对象。 */
const overlays = new WeakMap();

/**
 * 涂装字节在 `set.bytes` 里的键。加前缀是为了永远不和基模名（`a320`）撞车：
 * 基模与涂装是同一架飞机的两种画法，可以同时存在。
 * @param {string} family 模型家族名（= 基模的 `spec.model`）
 * @param {string} airlineIcao 航司 ICAO 代码，如 `CCA`
 * @returns {string} 如 `a320:CCA`
 */
export function liveryBytesKey(family, airlineIcao) {
  return `${family}:${String(airlineIcao).toUpperCase()}`;
}

/**
 * 一个联系（航班）该用哪个涂装。family 不在清单里、呼号认不出航司、或该航司
 * 没有这个家族的涂装，都返回 null（画基模）。
 * @param {string|null|undefined} family
 * @param {string|null|undefined} callsign 航班呼号，如 `CCA1234`
 * @returns {{family: string, icao: string, url: string, bytesKey: string}|null}
 */
export function liveryKeyForContact(family, callsign) {
  if (!family || !callsign || !LIVERY_MANIFEST[family]) return null;
  const airline = airlineFromCallsign(callsign);
  const icao = airline?.icao ? String(airline.icao).toUpperCase() : null;
  if (!icao) return null;
  const url = liveryModelUrl(family, icao);
  if (!url) return null;
  return { family, icao, url, bytesKey: liveryBytesKey(family, icao) };
}

/**
 * 把涂装 GLB 取进 `set.bytes`（同一键只会发一次请求）。失败静默：那一架继续
 * 画基模，不打断图层。
 * @param {{bytes?: Map<string, Uint8Array>, resolveAsset?: (url: string) => string,
 *   fetchImpl?: typeof fetch}|null|undefined} set
 * @param {{url: string, bytesKey: string}} livery
 * @returns {Promise<void>}
 */
export function ensureLiveryBytes(set, livery) {
  if (!set?.bytes || !livery?.url || !livery?.bytesKey) return Promise.resolve();
  if (set.bytes.has(livery.bytesKey)) return Promise.resolve();
  if (failed.has(livery.bytesKey)) return Promise.resolve();
  const pending = inflight.get(livery.bytesKey);
  if (pending) return pending;
  const resolveAsset = set.resolveAsset ?? ((url) => url);
  const fetchImpl = set.fetchImpl ?? globalThis.fetch;
  const task = (async () => {
    try {
      const response = await fetchImpl(resolveAsset(livery.url));
      if (!response?.ok) throw new Error(`HTTP ${response?.status ?? '?'}`);
      set.bytes.set(livery.bytesKey, new Uint8Array(await response.arrayBuffer()));
    } catch {
      failed.add(livery.bytesKey);
    } finally {
      inflight.delete(livery.bytesKey);
    }
  })();
  inflight.set(livery.bytesKey, task);
  return task;
}

/**
 * 基模 spec 上叠涂装。字节已在就直接返回带 `bytesKey` 的派生 spec；还没到就
 * 触发一次懒加载并**先返回基模**，等字节落地后下一次调用自然切过去。
 *
 * @param {{bytes?: Map<string, Uint8Array>}|null|undefined} set 已加载的模型集
 * @param {object} layerSpec {@link aircraftLayerModelSpec} 给出的基模 spec
 * @param {string|null|undefined} callsign
 * @returns {object} 原 spec，或它的涂装版（冻结）
 */
export function liveryOverlay(set, layerSpec, callsign) {
  if (!set?.bytes || !layerSpec?.model) return layerSpec;
  const livery = liveryKeyForContact(layerSpec.model, callsign);
  if (!livery) return layerSpec;
  if (!set.bytes.has(livery.bytesKey)) {
    // 没到就先画基模，别让飞机等贴图。
    void ensureLiveryBytes(set, livery);
    return layerSpec;
  }
  let byKey = overlays.get(layerSpec);
  if (!byKey) overlays.set(layerSpec, (byKey = new Map()));
  let painted = byKey.get(livery.bytesKey);
  if (!painted) {
    painted = Object.freeze({
      ...layerSpec,
      bytesKey: livery.bytesKey,
      key: `${layerSpec.key}|livery:${livery.bytesKey}`,
    });
    byKey.set(livery.bytesKey, painted);
  }
  return painted;
}

/** 正在加载的涂装数（测试与调试用）。 */
export function liveryInflightCount() {
  return inflight.size;
}

/** 忘掉加载状态（测试用；不动 `set.bytes` 里已到的字节）。 */
export function resetLiveryModels() {
  inflight.clear();
  failed.clear();
}