import * as Cesium from 'cesium';
import { msg, t } from '../../i18n/index.js';
import {
  DRONE_AIRSPACE_OVERLAY_SOURCE_ID,
  droneAirspaceAnchorDegrees,
  buildDroneAirspaceCard,
  droneAirspaceAccent,
} from './cards.js';
export { normalizeDroneAirspaceSnapshot } from './records.js';
export { createDroneAirspaceSource } from './source.js';
export * from './cards.js';

/** Fill/line color for a zone by TYPE_CODE. */
export function droneAirspaceColor(typeCode) {
  return Cesium.Color.fromCssColorString(droneAirspaceAccent(typeCode));
}

/**
 * A ring's Cartesian positions, or null when the ring is not drawable:
 * fewer than three vertices, or a vertex that is not a finite in-range
 * [lon, lat] pair. The snapshot source validates its rows, but the layer
 * accepts any snapshot source, so a malformed ring is skipped here rather
 * than handed to Cesium as NaN positions.
 */
function ringPositions(ring) {
  if (!Array.isArray(ring) || ring.length < 3) return null;
  const positions = [];
  for (const position of ring) {
    if (!Array.isArray(position) || position.length < 2) return null;
    const [lon, lat] = position;
    if (!Number.isFinite(lon) || Math.abs(lon) > 180) return null;
    if (!Number.isFinite(lat) || Math.abs(lat) > 90) return null;
    positions.push(Cesium.Cartesian3.fromDegrees(lon, lat));
  }
  return positions;
}

/**
 * FNV-1a over a zone's rings: a short, deterministic fingerprint so a
 * boundary change with unchanged attributes still alters the refresh signature.
 */
function geometryHash(polygons) {
  const text = JSON.stringify(polygons);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

const PICK_PREFIX = 'drone-airspace:';
const CARD_HOST_OPTIONS = Object.freeze({
  cohortLimit: 1,
  collisionCapacity: 1,
  moving: false,
});

/** Own one drone-restriction display, its refresh lifecycle, and click selection. */
export function createDroneAirspaceLayer({
  source,
  overlayHost = null,
  screenSpaceEventHandlerFactory = null,
  picking = null,
  pointer = null,
} = {}) {
  if (typeof source?.getSnapshot !== 'function')
    throw new TypeError('Drone airspace requires a snapshot source');
  let _viewer = null;
  let _request = null;
  let _snapshotSignature = null;
  let _dataSource = null;
  let _count = 0;
  let _lastUpdate = null;
  let _lastError = null;
  let _stale = false;
  let _enabled = false;
  let _clickHandler = null;
  let _selectedId = null;
  let _selectedCardId = null;
  /** @type {Map<string, {stableId: string, anchor: {lon: number, lat: number}}>} */
  const _rowById = new Map();

  const canSelect = () =>
    overlayHost && screenSpaceEventHandlerFactory && picking;

  function publishSelectedCard() {
    if (!canSelect()) return;
    const row = _selectedId ? _rowById.get(_selectedId) : null;
    // A row without a finite anchor has nowhere to put its card: clear the
    // selection rather than build a position from NaN degrees.
    if (
      !row ||
      !Number.isFinite(row.anchor?.lon) ||
      !Number.isFinite(row.anchor?.lat)
    ) {
      _selectedId = null;
      _selectedCardId = null;
      overlayHost.setEntries(
        DRONE_AIRSPACE_OVERLAY_SOURCE_ID,
        [],
        CARD_HOST_OPTIONS,
      );
      return;
    }
    const card = {
      ...buildDroneAirspaceCard(row),
      position: Cesium.Cartesian3.fromDegrees(row.anchor.lon, row.anchor.lat),
    };
    _selectedCardId = card.id;
    overlayHost.setEntries(
      DRONE_AIRSPACE_OVERLAY_SOURCE_ID,
      [card],
      CARD_HOST_OPTIONS,
    );
  }

  /** Resolve a scene pick to one of this layer's zone ids, or null. */
  function pickedZoneId(picked) {
    const pickId = picking.resolvePickId(picked);
    if (typeof pickId !== 'string' || !pickId.startsWith(PICK_PREFIX))
      return null;
    const zoneId = pickId.slice(PICK_PREFIX.length).split(':')[0];
    return _rowById.has(zoneId) ? zoneId : null;
  }

  function installClickHandler() {
    if (!canSelect() || _clickHandler || !_viewer) return;
    // Deliberately NOT registered in the pick-ownership registry: sibling
    // layers yield to owned picks before their own overlay-card hit-tests,
    // so claiming these large ground polygons would make FIRMS/vessel/CCTV
    // cards inert anywhere over a zone. Unowned, our picks read as
    // "empty space" to siblings — the same contract as fire perimeters.
    _clickHandler = screenSpaceEventHandlerFactory(_viewer);
    _clickHandler.setInputAction((click) => {
      if (pointer && !pointer.isPointerFree()) return;
      const cardHit = overlayHost.hitTest?.(
        click.position?.x,
        click.position?.y,
        { sourceId: DRONE_AIRSPACE_OVERLAY_SOURCE_ID },
      );
      if (cardHit && cardHit.entryId === _selectedCardId) return;
      const picked = _viewer.scene.pick(click.position);
      const zoneId = picked ? pickedZoneId(picked) : null;
      if (zoneId) {
        _selectedId = zoneId;
        publishSelectedCard();
        return;
      }
      if (picked) {
        const pickId = picking.resolvePickId(picked);
        if (pickId && picking.isOwnedByOtherLayer(layer.id, pickId)) return;
      }
      if (_selectedId) {
        _selectedId = null;
        publishSelectedCard();
      }
    }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
  }

  function removeClickHandler() {
    if (_clickHandler) {
      _clickHandler.destroy();
      _clickHandler = null;
    }
  }

  function clearSelection() {
    _selectedId = null;
    _selectedCardId = null;
    if (overlayHost) {
      overlayHost.clearSource(DRONE_AIRSPACE_OVERLAY_SOURCE_ID);
      overlayHost.setVisible?.(DRONE_AIRSPACE_OVERLAY_SOURCE_ID, false);
    }
  }

  const layer = {
    id: 'drone-airspace',
    name: 'Prohibited & Restricted Airspace',
    icon: '🚫',
    source: 'FAA SUA',
    updateInterval: 3600000,

    init(viewer) {
      if (_viewer)
        throw new Error('Drone airspace layer is already initialized');
      _viewer = viewer;
      _dataSource = new Cesium.CustomDataSource('drone-airspace');
      _dataSource.show = false;
      viewer.dataSources.add(_dataSource);
      _count = 0;
      _lastUpdate = null;
      _lastError = null;
      _stale = false;
      _enabled = false;
      console.log('[Data:DroneAirspace] Initialized');
    },

    enable() {
      _enabled = true;
      if (_dataSource) _dataSource.show = true;
      overlayHost?.setVisible?.(DRONE_AIRSPACE_OVERLAY_SOURCE_ID, true);
      installClickHandler();
    },

    disable() {
      _request?.abort();
      _request = null;
      _enabled = false;
      if (_dataSource) _dataSource.show = false;
      removeClickHandler();
      clearSelection();
    },

    async update() {
      if (!_enabled || !_dataSource) return false;
      _request?.abort();
      const request = new AbortController();
      _request = request;
      try {
        // The source contract is getSnapshot; a source that can also say how
        // fresh its rows are (the FAA proxy) offers getSnapshotDetail.
        const snapshot =
          typeof source.getSnapshotDetail === 'function'
            ? await source.getSnapshotDetail({ signal: request.signal })
            : { rows: await source.getSnapshot({ signal: request.signal }) };
        if (request.signal.aborted || _request !== request || !_enabled)
          return false;
        const { rows } = snapshot;
        if (!Array.isArray(rows))
          throw new Error('Malformed drone airspace snapshot');
        _stale = snapshot.stale === true;
        // A stale snapshot is as old as its fetch, not this poll.
        const updatedAt =
          _stale && Number.isFinite(snapshot.fetchedAt)
            ? snapshot.fetchedAt
            : Date.now();

        // Rows the layer can key and draw at all: a string id (first row
        // wins, as in records.js — a repeated id would also collide in the
        // entity collection) and a polygons array. Anything else is one
        // malformed zone, skipped without blanking the rest of the layer.
        const seenIds = new Set();
        const drawableRows = rows.filter((row) => {
          if (
            !row ||
            typeof row !== 'object' ||
            typeof row.stableId !== 'string' ||
            !row.stableId ||
            !Array.isArray(row.polygons) ||
            seenIds.has(row.stableId)
          )
            return false;
          seenIds.add(row.stableId);
          return true;
        });

        // FAA amends boundaries in its 8-week cycle without any attribute
        // changing, so the geometry is part of the signature.
        const signature = JSON.stringify(
          drawableRows
            .map(({ polygons, ...facts }) => ({
              ...facts,
              geometry: geometryHash(polygons),
            }))
            .sort((a, b) => a.stableId.localeCompare(b.stableId)),
        );
        if (signature === _snapshotSignature) {
          if (_selectedId) publishSelectedCard();
          _lastUpdate = updatedAt;
          _lastError = null;
          return true;
        }
        // Build beside the live state and commit only once every entity
        // exists: a row that cannot be drawn leaves the drawn zones and
        // their row index exactly as they were.
        const nextEntities = [];
        const nextRows = new Map();
        for (const row of drawableRows) {
          const anchor = droneAirspaceAnchorDegrees(row.polygons);
          if (!anchor) continue;
          const color = droneAirspaceColor(row.typeCode);
          const rowEntities = [];
          for (const [index, rings] of row.polygons.entries()) {
            if (!Array.isArray(rings) || !rings.length) continue;
            const [outer, ...holes] = rings;
            // A degenerate outer ring (no anchor of its own) or an
            // unreadable hole skips this polygon, never the whole zone.
            if (!droneAirspaceAnchorDegrees([rings])) continue;
            const outerPositions = ringPositions(outer);
            const holePositions = holes.map((hole) => ringPositions(hole));
            if (!outerPositions || holePositions.some((hole) => !hole))
              continue;
            rowEntities.push(
              new Cesium.Entity({
                id: `drone-airspace:${row.stableId}:${index}`,
                polygon: {
                  hierarchy: new Cesium.PolygonHierarchy(
                    outerPositions,
                    holePositions.map(
                      (positions) => new Cesium.PolygonHierarchy(positions),
                    ),
                  ),
                  material: new Cesium.ColorMaterialProperty(
                    color.withAlpha(0.25),
                  ),
                },
                polyline: {
                  positions: outerPositions,
                  clampToGround: true,
                  width: 2,
                  material: new Cesium.ColorMaterialProperty(
                    color.withAlpha(0.9),
                  ),
                },
              }),
            );
          }
          if (!rowEntities.length) continue;
          nextEntities.push(...rowEntities);
          const { polygons, ...facts } = row;
          nextRows.set(row.stableId, { ...facts, anchor });
        }

        _dataSource.entities.removeAll();
        for (const entity of nextEntities) _dataSource.entities.add(entity);
        _rowById.clear();
        for (const [stableId, row] of nextRows) _rowById.set(stableId, row);
        _snapshotSignature = signature;
        if (_selectedId) publishSelectedCard();
        _count = nextRows.size;
        _lastUpdate = updatedAt;
        _lastError = null;
        console.log(
          `[Data:DroneAirspace] Updated: ${_count} zones, ${nextEntities.length} polygons`,
        );
        return true;
      } catch (e) {
        if (request.signal.aborted || _request !== request || !_enabled)
          return false;
        console.warn('[Data:DroneAirspace] Fetch error:', e);
        _lastError =
          e?.message || msg('Restricted airspace source unavailable');
        // A failure now outranks the stale snapshot still drawn.
        _stale = false;
        return false;
      } finally {
        if (_request === request) _request = null;
      }
    },

    destroy(viewer = _viewer) {
      _request?.abort();
      _request = null;
      removeClickHandler();
      clearSelection();
      _rowById.clear();
      _snapshotSignature = null;
      _viewer = null;
      _enabled = false;
      if (_dataSource) {
        viewer.dataSources.remove(_dataSource, true);
        _dataSource = null;
      }
      _count = 0;
      _lastUpdate = null;
      _lastError = null;
      _stale = false;
    },

    getAnalystRecords(maxCount = 2000) {
      if (!_dataSource || !_dataSource.show) return [];
      const limit = Number.isFinite(maxCount)
        ? Math.max(1, Math.floor(maxCount))
        : 2000;
      const result = [];
      for (const row of _rowById.values()) {
        if (result.length >= limit) break;
        const { anchor, stableId, ...facts } = row;
        if (!Number.isFinite(anchor?.lon) || !Number.isFinite(anchor?.lat))
          continue;
        result.push({
          id: stableId,
          ...facts,
          lat: anchor.lat,
          lon: anchor.lon,
        });
      }
      return result;
    },

    getRowControls() {
      const bands = [
        { label: t('Prohibited (P)'), color: droneAirspaceAccent('P') },
        { label: t('Restricted (R)'), color: droneAirspaceAccent('R') },
      ];
      return {
        chips: [],
        legend: bands.map((band, index) => ({
          ...band,
          count: [..._rowById.values()].filter(
            (row) => droneAirspaceAccent(row.typeCode) === band.color,
          ).length,
          ...(index === 0
            ? {
                blurb: t(
                  'FAA prohibited and restricted special-use airspace only, not the UAS Facility Map or UAS flight restrictions. Informational only — not a substitute for official UAS flight-planning tools (B4UFLY / LAANC).',
                ),
              }
            : {}),
        })),
      };
    },

    getStats() {
      return {
        count: _count,
        lastUpdate: _lastUpdate,
        error: _lastError,
        stale: _stale,
      };
    },
  };
  return layer;
}
