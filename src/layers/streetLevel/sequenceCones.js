import * as Cesium from 'cesium';
import { imageConeGlyph } from './glyphs.js';
import { passesImageryFilter } from './filter.js';
import { createHorizonCull, metresBetween } from './view.js';
import { msg } from '../../i18n/index.js';

/** Cones closer than this to the previous kept one are dropped. */
const IMAGE_CONE_MIN_SPACING_M = 3;
const IMAGE_CONE_SIZE_PX = 26;

/**
 * @typedef {object} ConeImage   One image of a sequence, as the cones draw it.
 * @property {string} id
 * @property {number} lon
 * @property {number} lat
 * @property {number} compassAngle   Degrees clockwise from north.
 * @property {number} capturedAt     Epoch ms (0 when unknown).
 * @property {boolean} isPano
 */

/** Drop images closer than the spacing to the previous kept one. */
export function thinImages(images, spacingM = IMAGE_CONE_MIN_SPACING_M) {
  const kept = [];
  let last = null;
  for (const image of images) {
    if (!last || metresBetween(last, image) >= spacingM) {
      kept.push(image);
      last = image;
    }
  }
  return kept;
}

/**
 * Image cones for one selected sequence, any provider's, clamped to the
 * ground. A cone's pick id is `pickPrefix` + the image id; 360° images draw
 * as rings. Why a sequence could not load stays in `state.sequence.error`
 * until it goes.
 *
 * @param {object} options
 * @param {object} options.state  Provider state: `context`, `services`, `viewer`, `sequence`.
 * @param {(sequenceId: string, init: {signal: AbortSignal}) => Promise<Array<ConeImage>>} options.loadImages
 *   The sequence's images in capture order, thinned (see `thinImages`).
 * @param {{coverage: string}} options.colors
 * @param {string} options.pickPrefix   Pick-id prefix of the cones.
 * @param {string} options.spriteId     Sprite-order id of the cone collection.
 * @param {string} options.renderKey    Render-governor reason.
 * @param {(sequenceId: string|null) => void} [options.onHighlight]
 *   Highlight the sequence's coverage line (null: none).
 * @param {(image: ConeImage, filter: object) => boolean} [options.passes]
 *   Whether the imagery filter keeps a cone.
 */
export function createSequenceCones({
  state,
  loadImages,
  colors,
  pickPrefix,
  spriteId,
  renderKey,
  onHighlight = () => {},
  passes = passesImageryFilter,
}) {
  const { render, sprites } = state.services;

  function requestRender() {
    render?.governorRequestRender?.(renderKey);
  }

  function notify() {
    state.context.notify();
  }

  /** Drawn cone billboards. */
  let cones = [];
  /**
   * Selection generation: every select, clear and destroy starts a new
   * one, so a load that finishes late can tell it no longer owns the
   * cones even if its abort was somehow not delivered. The abort signal
   * stays the primary cancellation; this is the identity check behind it.
   */
  let generation = 0;
  /** Destroyed: no load, render or collection until `ensureCollections`. */
  let disposed = false;

  // The cones skip the depth test: hide the ones behind the globe.
  const horizon = createHorizonCull({
    getViewer: () => state.viewer,
    items: () => cones,
    onChange: requestRender,
  });

  function ensureCollections(viewer) {
    // The provider's init path: a cones instance destroyed with its
    // viewer may be initialised again on a new one.
    disposed = false;
    if (state.sequence.collection) return;
    state.sequence.collection = new Cesium.BillboardCollection({
      scene: viewer.scene,
    });
    viewer.scene.primitives.add(state.sequence.collection);
    sprites?.registerSpriteCollection?.(spriteId, state.sequence.collection);
  }

  function clearCones() {
    state.sequence.collection?.removeAll();
    state.sequence.images = [];
    cones = [];
    horizon.stop();
  }

  function renderCones(images) {
    if (disposed) return;
    const collection = state.sequence.collection;
    if (!collection) return;
    collection.removeAll();
    cones = [];
    // One colour per source; 360° images keep the ring shape.
    const cone = imageConeGlyph({ size: 32, color: colors.coverage });
    const ring = imageConeGlyph({
      size: 32,
      color: colors.coverage,
      pano: true,
    });
    // Resolved now, so a "since N days" window keeps up with the clock.
    const filter = state.context.getFilter();
    for (const image of images) {
      if (!passes(image, filter)) continue;
      const billboard = collection.add({
        id: `${pickPrefix}${image.id}`,
        position: Cesium.Cartesian3.fromDegrees(image.lon, image.lat),
        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        image: image.isPano ? ring : cone,
        imageId: image.isPano ? `${spriteId}:pano` : `${spriteId}:flat`,
        width: IMAGE_CONE_SIZE_PX,
        height: IMAGE_CONE_SIZE_PX,
        rotation: -Cesium.Math.toRadians(image.compassAngle),
        alignedAxis: Cesium.Cartesian3.UNIT_Z,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        verticalOrigin: Cesium.VerticalOrigin.CENTER,
        scaleByDistance: new Cesium.NearFarScalar(200, 1.1, 6000, 0.35),
      });
      cones.push(billboard);
    }
    horizon.update();
    requestRender();
  }

  /**
   * Select a sequence: highlight its line and load its image cones. `force`
   * reloads a selected one (a provider that loads part of a sequence moved on).
   */
  async function select(sequenceId, { force = false } = {}) {
    if (disposed || !sequenceId || !state.viewer) return;
    // Already on screen, or already on its way.
    if (
      !force &&
      state.sequence.selectedId === sequenceId &&
      (state.sequence.images.length || state.sequence.abort)
    )
      return;
    const gen = ++generation;
    state.sequence.abort?.abort();
    state.sequence.selectedId = sequenceId;
    onHighlight(sequenceId);
    // The previous sequence's cones must not stay clickable under the new
    // highlight while this one loads, nor after its load fails.
    clearCones();
    requestRender();
    const controller = new AbortController();
    state.sequence.abort = controller;
    state.sequence.loading = true;
    // An earlier sequence's error does not belong to this one.
    state.sequence.error = null;
    notify();
    try {
      const images = await loadImages(sequenceId, {
        signal: controller.signal,
      });
      // Superseded, cleared or destroyed while loading: the late answer
      // draws nothing and leaves the newer selection's state alone.
      if (disposed || gen !== generation || controller.signal.aborted) return;
      state.sequence.images = images;
      renderCones(images);
      state.sequence.error = null;
    } catch (error) {
      if (!disposed && gen === generation && !controller.signal.aborted) {
        // Nothing to show: drop the highlight, so a click asks again.
        onHighlight(null);
        state.sequence.selectedId = null;
        state.sequence.error =
          error?.message || msg('Sequence images unavailable');
      }
    } finally {
      if (state.sequence.abort === controller) {
        state.sequence.loading = false;
        state.sequence.abort = null;
      }
      notify();
    }
  }

  function clearSelection() {
    generation += 1;
    state.sequence.abort?.abort();
    state.sequence.abort = null;
    if (state.sequence.selectedId) onHighlight(null);
    state.sequence.selectedId = null;
    state.sequence.loading = false;
    clearCones();
    // An error about the sequence goes with it.
    state.sequence.error = null;
    requestRender();
    notify();
  }

  /** Re-draw the current sequence's cones (after an imagery filter change). */
  function rerender() {
    if (disposed) return;
    if (state.sequence.images.length) renderCones(state.sequence.images);
  }

  function setVisible(visible) {
    if (disposed) return;
    if (state.sequence.collection) state.sequence.collection.show = visible;
    requestRender();
  }

  function destroy(viewer) {
    disposed = true;
    generation += 1;
    state.sequence.abort?.abort();
    state.sequence.abort = null;
    state.sequence.loading = false;
    state.sequence.error = null;
    horizon.stop();
    cones = [];
    const collection = state.sequence.collection;
    if (collection) {
      sprites?.unregisterSpriteCollection?.(spriteId, collection);
      // Removing a primitive destroys it; when there is no scene to
      // remove it from (or it was never added), destroy it directly so
      // its billboard buffers and texture atlas do not outlive the layer.
      const removed = viewer?.scene?.primitives?.remove(collection);
      if (!removed && !collection.isDestroyed?.()) collection.destroy?.();
      state.sequence.collection = null;
    }
    state.sequence.images = [];
    state.sequence.selectedId = null;
  }

  return {
    ensureCollections,
    select,
    clearSelection,
    rerender,
    setVisible,
    destroy,
  };
}
