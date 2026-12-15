/**
 * 把 fork 的 CSL 机模（`public/models/*.glb` + `public/models/csl/*.glb`）整建制
 * 并入上游的 fleet 模型管道，让 3376 个航司涂装能挂到这些机身上。
 *
 * 坐标这件事必须先说清，否则一定踩坑：
 *   - 上游 GLB 是标准 glTF 的 **Y-up**（X 沿机身、机头朝 −X，Y 向上，Z 横向），
 *     Cesium 载入时自己完成 Y-up→世界 Z-up。所以**不能**给资产补旋转，
 *     补了反而侧躺。`fleetModels.test.mjs` 里「catalog bounds match the GLBs」
 *     这条就是按 raw glTF 轴反查的。
 *   - 但 `catalog.json` 里的 `min/max` 是**换轴**记的：`min=[glTF x, glTF z,
 *     glTF y]`（索引 2 才是「上」，`verticalHalfExtentM` 与 `clearance` 都读它）。
 *     本脚本按这个约定写 catalog。
 *
 * 产出：
 *   public/models/fleet/aircraft/csl/<family>.glb   28 个家族（字节原样复制）
 *   public/models/fleet/catalog.json                上游 125 条 + 我们的家族
 *   public/models/fleet/types.json                  ICAO 型别 → 我们的家族，长度沿用上游
 *
 * 涂装（`public/models/liveries/**`）不需要处理：它们是同一套 CSL 网格换 atlas，
 * 坐标系与基模一致，运行时按 `family:ICAO` 懒加载即可（`src/data/liveryModels.js`）。
 *
 * 用法：node tools/build-csl-fleet.mjs [--dry]
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { MODEL_ASSETS, AIRCRAFT_TYPES } from '../src/data/aircraftType.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MODELS = join(ROOT, 'public', 'models');
const FLEET = join(MODELS, 'fleet');
const OUT_AIRCRAFT = join(FLEET, 'aircraft', 'csl');

const DRY = new Set(process.argv.slice(2)).has('--dry');

// ---------------------------------------------------------------- GLB 读取

function readJsonChunk(path) {
  const buf = readFileSync(path);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error(`${path}: 不是 GLB`);
  const jsonLen = buf.readUInt32LE(12);
  return JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
}

// ------------------------------------------------------------ 包围盒（世界）

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  return o;
}

function nodeMatrix(n) {
  if (n.matrix) return n.matrix.slice();
  const t = n.translation || [0, 0, 0];
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1];
  const s = n.scale || [1, 1, 1];
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  return [
    (1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0,
    (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0,
    (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}

function apply(m, p) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ];
}

/** 遍历节点树（含位移/旋转/缩放），按 accessor 的 min/max 角点求世界包围盒。 */
function bounds(json) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const acc = json.accessors || [];
  let tris = 0;
  const walk = (index, parent) => {
    const node = json.nodes?.[index];
    if (!node) return;
    const m = mul(parent, nodeMatrix(node));
    if (node.mesh != null) {
      for (const prim of json.meshes[node.mesh]?.primitives || []) {
        const a = acc[prim.attributes?.POSITION];
        if (a?.min && a?.max) {
          for (let i = 0; i < 8; i++) {
            const p = apply(m, [
              i & 1 ? a.max[0] : a.min[0],
              i & 2 ? a.max[1] : a.min[1],
              i & 4 ? a.max[2] : a.min[2],
            ]);
            for (let k = 0; k < 3; k++) {
              if (p[k] < min[k]) min[k] = p[k];
              if (p[k] > max[k]) max[k] = p[k];
            }
          }
        }
        if (prim.indices != null) tris += Math.round((acc[prim.indices].count || 0) / 3);
        else if (a?.count) tris += Math.round(a.count / 3);
      }
    }
    for (const c of node.children || []) walk(c, m);
  };
  for (const r of json.scenes?.[json.scene ?? 0]?.nodes || []) walk(r, IDENTITY);
  return { min, max, tris };
}

const round = (v, d = 4) => Number(v.toFixed(d));

/**
 * catalog 条目。轴序是 `[glTF x, glTF z, glTF y]`：索引 2 是「上」，
 * 上游的 `verticalHalfExtentM`、`clearance` 都按这个读。
 */
function entryFor(family, { min, max, tris }) {
  return {
    category: 'aircraft',
    file: `aircraft/csl/${family}.glb`,
    min: [round(min[0]), round(min[2]), round(min[1])],
    max: [round(max[0]), round(max[2]), round(max[1])],
    length: round(max[0] - min[0]),
    beam: round(max[2] - min[2]),
    clearance: round(-min[1]),
    tris,
    icon: family === 'bell206' ? 'heli' : 'jet',
    parts: 0,
  };
}

// ------------------------------------------------------------------ 主流程

const report = [];

const catalogPath = join(FLEET, 'catalog.json');
const typesPath = join(FLEET, 'types.json');
const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));
const types = JSON.parse(readFileSync(typesPath, 'utf8'));

if (!DRY) mkdirSync(OUT_AIRCRAFT, { recursive: true });

/** family -> 源 GLB（MODEL_ASSETS 的 url 是 `/models/x.glb`）。 */
const families = new Map();
for (const [family, asset] of Object.entries(MODEL_ASSETS)) {
  const src = join(MODELS, asset.url.replace(/^\/models\//, ''));
  if (!existsSync(src)) {
    report.push(`缺文件：${family} ← ${asset.url}`);
    continue;
  }
  families.set(family, src);
}

for (const [family, src] of families) {
  const entry = entryFor(family, bounds(readJsonChunk(src)));
  catalog[family] = entry;
  const out = join(OUT_AIRCRAFT, `${family}.glb`);
  if (!DRY && src !== out) copyFileSync(src, out);
  report.push(
    `模型 ${family.padEnd(10)} L=${entry.length}m  span=${entry.beam}m  ` +
      `clear=${entry.clearance}m  tris=${entry.tris}`,
  );
}

// ICAO 型别 → 我们的家族；长度沿用上游（上游按具体型别给长度）。
const ourFamilies = new Set(families.keys());
let remapped = 0;
for (const table of ['aircraft', 'helicopters']) {
  const map = types[table];
  if (!map) continue;
  for (const [code, value] of Object.entries(map)) {
    const target = AIRCRAFT_TYPES[code]?.model;
    if (!target || !ourFamilies.has(target)) continue;
    if (!Array.isArray(value)) continue;
    if (value[0] !== target) remapped++;
    value[0] = target;
  }
}

if (!DRY) {
  writeFileSync(catalogPath, `${JSON.stringify(catalog, null, 1)}\n`);
  writeFileSync(typesPath, `${JSON.stringify(types, null, 1)}\n`);
}

report.push(
  `catalog: ${Object.keys(catalog).length} 个模型（本次写入 ${families.size} 个 CSL 家族）`,
  `types: 改写 ${remapped} 条（只改上游已有的 ICAO 型别，长度沿用上游）`,
  '下一步：node scripts/measure-fleet-trail-anchors.mjs > src/data/fleetTrailAnchors.js',
);

console.log(report.join('\n'));
if (DRY) console.log('\n（--dry：只报告，没有写盘）');