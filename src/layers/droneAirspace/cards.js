/** Card model for one selected special-use airspace zone. Pure — no Cesium types. */

import { t } from '../../i18n/index.js';

export const DRONE_AIRSPACE_OVERLAY_SOURCE_ID = 'drone-airspace';

/** Fill/line CSS color for a zone by TYPE_CODE. */
export function droneAirspaceAccent(typeCode) {
  return typeCode === 'P' ? '#ff3b30' : '#ff7a00';
}

/**
 * A ring's distinct vertices, or null when the ring cannot anchor a card:
 * not an array, a vertex that is not a finite in-range [lon, lat] pair, or
 * fewer than three distinct vertices. A closing vertex that repeats the
 * first is dropped, so closed and unclosed rings anchor the same way.
 */
function ringVertices(ring) {
  if (!Array.isArray(ring)) return null;
  const vertices = [];
  for (const position of ring) {
    if (!Array.isArray(position) || position.length < 2) return null;
    const [lon, lat] = position;
    if (!Number.isFinite(lon) || Math.abs(lon) > 180) return null;
    if (!Number.isFinite(lat) || Math.abs(lat) > 90) return null;
    vertices.push([lon, lat]);
  }
  const first = vertices[0];
  const last = vertices.at(-1);
  if (last && last !== first && last[0] === first[0] && last[1] === first[1])
    vertices.pop();
  return vertices.length >= 3 ? vertices : null;
}

/** Shoelace area (degree², sign dropped) — relative sizes only. */
function ringArea(vertices) {
  let sum = 0;
  for (let i = 0; i < vertices.length; i++) {
    const [x1, y1] = vertices[i];
    const [x2, y2] = vertices[(i + 1) % vertices.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum / 2);
}

/**
 * Anchor point for the zone card: the centroid of the largest polygon's
 * outer ring. Degrees, so callers own the Cartesian conversion. Null when
 * no polygon has a usable outer ring (empty, degenerate or non-finite
 * input): the caller skips the zone instead of anchoring a card at NaN.
 * @param {Array<Array<Array<[number, number]>>>} polygons
 * @returns {{lon: number, lat: number} | null}
 */
export function droneAirspaceAnchorDegrees(polygons) {
  if (!Array.isArray(polygons)) return null;
  let best = null;
  let bestArea = 0;
  for (const rings of polygons) {
    if (!Array.isArray(rings) || !rings.length) continue;
    const outer = ringVertices(rings[0]);
    if (!outer) continue;
    const area = ringArea(outer);
    // A zero-area ring (collinear, or every vertex the same) anchors
    // nothing; a NaN area fails this comparison too.
    if (!(area > bestArea)) continue;
    bestArea = area;
    best = outer;
  }
  if (!best) return null;
  let lon = 0;
  let lat = 0;
  for (const [x, y] of best) {
    lon += x;
    lat += y;
  }
  const anchor = { lon: lon / best.length, lat: lat / best.length };
  return Number.isFinite(anchor.lon) && Number.isFinite(anchor.lat)
    ? anchor
    : null;
}

function altitudeLine(row) {
  const lower = row.lowerAltitude;
  const upper = row.upperAltitude;
  if (lower && upper) return t('{lower} to {upper}', { lower, upper });
  if (upper) return t('Up to {upper}', { upper });
  if (lower) return t('From {lower}', { lower });
  return null;
}

function placeLine(row) {
  if (row.city && row.state) return `${row.city}, ${row.state}`;
  return row.city || row.state || null;
}

/**
 * Build the overlay-host entry for one selected zone. The caller supplies
 * `position` (Cartesian) separately — this model stays JSON-safe for tests.
 * @param {Object} row - Normalized zone row (see records.js).
 * @returns {Object} World-overlay entry without `position`.
 */
export function buildDroneAirspaceCard(row) {
  const facts = [row.type ? t(row.type) : row.typeCode].filter(Boolean);
  const altitude = altitudeLine(row);
  if (altitude) facts.push(altitude);
  if (row.timesOfUse) facts.push(row.timesOfUse);

  const details = [facts.join(' · ')];
  const place = placeLine(row);
  if (place) details.push(place);
  if (row.agency) details.push(row.agency);
  details.push(t('Informational only · not for flight planning'));

  const type = row.type ? t(row.type) : 'SUA';
  const title = `${type.toUpperCase()} · ${row.name || t('Unnamed zone')}`;
  return {
    id: `drone-airspace-card:${row.stableId}`,
    selected: true,
    interactive: false,
    title,
    details,
    accent: droneAirspaceAccent(row.typeCode),
    priority: Number.MAX_SAFE_INTEGER,
    gapPx: 15,
    verticalOnly: true,
    placement: 'above',
  };
}
