/**
 * 中国四图层装配（fork 移植层，2026-12-15 换底座到上游后重建）。
 *
 * 上游 `src/app/constructCatalog.js` 原有的图层全部来自上游自己的工厂；
 * 这里的四个层是本机新增的（高德路况 / 中央气象台台风 / 中国地震台网 / 行政区边界），
 * 源全部指向 `server/providers/cn-live.js` 暴露的 `/api/cn/*`。
 *
 * 之所以单独成文件而不写进 `src/app/layers/` 的逐层工厂：
 *   - 四个工厂签名一致（都只要 `{ source }`），集中装配比分四处改上游文件更好维护；
 *   - constructCatalog 只加一处 `...createApplicationCnLayers()`，将来 diff 上游时冲突面最小。
 */
import { createApplicationCnTraffic } from './layers/cnTraffic.js';
import { createApplicationCnTyphoon } from './layers/cnTyphoon.js';
import { createApplicationCnQuakes } from './layers/cnQuakes.js';
import { createApplicationCnAdmin } from './layers/cnAdmin.js';
import { createCnTrafficSource } from '../layers/cnTraffic/source.js';
import { createCnTyphoonSource } from '../layers/cnTyphoon/source.js';
import { createCnQuakesSource } from '../layers/cnQuakes/source.js';
import { createCnAdminSource } from '../layers/cnAdmin/source.js';

/**
 * 构造中国四图层，按「路况 → 台风 → 地震 → 行政区」的顺序返回。
 *
 * 传入 `fetchImpl` 可替换网络实现（测试用）；默认沿用页面上的
 * `__gevResilientFetch`（限流重试包装）或原生 `fetch`。
 */
export function createApplicationCnLayers({ fetchImpl } = {}) {
  const options = fetchImpl ? { fetchImpl } : {};
  return [
    createApplicationCnTraffic({ source: createCnTrafficSource(options) }),
    createApplicationCnTyphoon({ source: createCnTyphoonSource(options) }),
    createApplicationCnQuakes({ source: createCnQuakesSource(options) }),
    createApplicationCnAdmin({ source: createCnAdminSource(options) }),
  ];
}