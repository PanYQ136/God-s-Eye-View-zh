import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  AIRCRAFT_TYPES,
  MODEL_ASSETS,
  aircraftFamily,
  aircraftTypeName,
} from './aircraftType.js';

const DIR = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const ROOT = path.join(DIR, '..', '..');
const FLEET = path.join(ROOT, 'public', 'models', 'fleet');
const catalog = JSON.parse(fs.readFileSync(path.join(FLEET, 'catalog.json'), 'utf8'));
const types = JSON.parse(fs.readFileSync(path.join(FLEET, 'types.json'), 'utf8'));

test('type designators resolve to the right airframe family', () => {
  const cases = [
    ['A321', 'a320'],
    ['A21N', 'a320'],
    ['A359', 'a350'],
    ['A388', 'a380'],
    ['B738', 'b737'],
    ['B39M', 'b737'],
    ['B748', 'b747'],
    ['B789', 'b787'],
    ['AT76', 'atr72'],
    ['C172', 'c172'],
    ['B06', 'bell206'],
    ['ASK21', 'ask21'],
    ['F15', 'f15'],
    ['MQ9', 'mq9'],
  ];
  for (const [code, family] of cases) {
    assert.equal(aircraftFamily(code), family, code);
  }
});

test('every mapped family points at a shipped asset', () => {
  for (const [code, t] of Object.entries(AIRCRAFT_TYPES)) {
    if (!t.model) continue;
    assert.ok(MODEL_ASSETS[t.model], `${code} → missing asset ${t.model}`);
    assert.match(MODEL_ASSETS[t.model].url, /^\/models\/.+\.glb$/);
  }
});

test('names are human readable and degrade to the code', () => {
  assert.equal(aircraftTypeName('B738'), 'Boeing 737-800');
  assert.equal(aircraftTypeName('b738'), 'Boeing 737-800');
  assert.equal(aircraftTypeName('ZZZZ'), 'ZZZZ');
  assert.equal(aircraftTypeName(null), null);
});

test('移植进 fleet 管道的家族都在盘上，catalog 与 types 互相自洽', () => {
  const families = new Set(Object.keys(MODEL_ASSETS));
  for (const [family, asset] of Object.entries(MODEL_ASSETS)) {
    const entry = catalog[family];
    assert.ok(entry, `${family} 没有写进 fleet catalog`);
    assert.equal(entry.category, 'aircraft', family);
    assert.equal(entry.file, `aircraft/csl/${family}.glb`, family);
    assert.ok(fs.existsSync(path.join(FLEET, entry.file)), `${family} 的 GLB 不在盘上`);
    assert.ok(entry.length > 0 && entry.beam > 0, family);
    // 尺寸得和 fork 量过的几何对得上：容差 1 m。
    assert.ok(
      Math.abs(entry.clearance - asset.bellyM) <= 1,
      `${family} 机腹高度 ${entry.clearance} vs ${asset.bellyM}`,
    );
  }
  // types 表里凡是指向我们家族的名字，catalog 里必须真有这个模型。
  for (const table of ['aircraft', 'helicopters']) {
    for (const [code, value] of Object.entries(types[table] || {})) {
      if (!Array.isArray(value) || !families.has(value[0])) continue;
      assert.ok(catalog[value[0]], `${code} 指向的 ${value[0]} 不在 catalog`);
      assert.ok(value[1] > 0, `${code} 缺长度`);
    }
  }
});

test('典型型别落到了移植过来的机身上，长度仍是上游按型别给的值', () => {
  const cases = [
    ['B738', 'b737', 39.47],
    ['A20N', 'a320', 37.57],
    ['B77W', 'b777', 73.9],
    ['A388', 'a380', 72.72],
    ['B789', 'b787', 62.8],
    ['CRJ9', 'crj', 36.2],
    ['DH8D', 'dash8', 32.8],
  ];
  for (const [code, model, length] of cases) {
    const entry = types.aircraft[code];
    assert.ok(entry, `${code} 在 types.aircraft 里`);
    assert.equal(entry[0], model, code);
    assert.equal(entry[1], length, `${code} 长度`);
  }
});