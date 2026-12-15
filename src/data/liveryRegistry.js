/**
 * Livery routing: (model family, airline) → a GLB whose texture set is that
 * airline's paint.
 *
 * The renderer only ever needs a URL, so liveries are separate GLBs produced by
 * `tools/build-liveries.mjs` (same mesh, swapped atlas — one file per airline).
 * They are loaded on demand, only for aircraft that already won a 3D model slot,
 * and cached by `family:airline` for the session.
 *
 * `LIVERY_MANIFEST` lists what actually exists on disk. It is generated, never
 * hand-edited: a listed-but-missing file would 404 and push the contact back to
 * a 2D icon, which is worse than showing the base paint. Regenerate with
 *   node tools/build-livery-manifest.mjs
 * after dropping new GLBs into `public/models/liveries/<family>/<airline>.glb`.
 */

import { LIVERY_MANIFEST } from './liveryManifest.js';

export { LIVERY_MANIFEST };

/**
 * Colour blend for a liveried model. The base fleet deliberately renders at
 * 0.94 (near-white, "abstracted"), which would erase every livery; a painted
 * airframe keeps ~82% of its texture instead.
 */
export const LIVERY_COLOR_BLEND_AMOUNT = 0.18;

const MAX_CACHE = 512;

/** `${family}:${airline}` → url, plus a negative set so misses are not retried. */
const urlCache = new Map();
const missing = new Set();

/**
 * Fresh-clone guard. Livery art is generated locally from licensed textures and
 * kept out of git, so a clone that has the code but not the art would 404 once
 * per (family, airline) it ever asks for — dozens of stray requests and a console
 * full of noise for the whole session. `probeLiveryAssets()` asks the host about
 * ONE known livery first; a 404 there means the tree is absent, and every lookup
 * short-circuits to base paint instead of learning that fact one 404 at a time.
 */
let assetsAbsent = false;

function manifestFor(family) {
  const list = LIVERY_MANIFEST[family];
  return Array.isArray(list) ? list : null;
}

/**
 * Livery GLB for one airframe + airline, or null when the base paint should be
 * used. O(1) after the first call; a miss is remembered for the session.
 * @param {string} family model key, e.g. `a320`
 * @param {string|null} airlineIcao ICAO airline code, e.g. `CCA`
 */
export function liveryModelUrl(family, airlineIcao) {
  if (assetsAbsent) return null;
  if (!family || !airlineIcao) return null;
  const key = `${family}:${String(airlineIcao).toUpperCase()}`;
  if (urlCache.has(key)) return urlCache.get(key);
  if (missing.has(key)) return null;
  const list = manifestFor(family);
  if (!list || !list.includes(String(airlineIcao).toUpperCase())) {
    missing.add(key);
    return null;
  }
  const url = `/models/liveries/${family}/${String(airlineIcao).toUpperCase()}.glb`;
  if (urlCache.size >= MAX_CACHE) urlCache.clear();
  urlCache.set(key, url);
  return url;
}

/** Test/debug surface: what has been resolved and what was absent. */
export function liveryCacheStats() {
  return { resolved: urlCache.size, missing: missing.size, assetsAbsent };
}

/** Reset memoised misses (tests, or after adding assets at runtime). */
export function resetLiveryCache() {
  urlCache.clear();
  missing.clear();
  assetsAbsent = false;
}

/** Force/read the "no livery art on this host" decision (probe result or tests). */
export function setLiveryAssetsAbsent(absent) {
  assetsAbsent = !!absent;
}

export function liveryAssetsAbsent() {
  return assetsAbsent;
}

/** One livery URL the manifest promises exists — the probe target. Null if empty. */
export function liveryProbeUrl() {
  for (const family of Object.keys(LIVERY_MANIFEST)) {
    const list = manifestFor(family);
    if (list && list.length)
      return `/models/liveries/${family}/${String(list[0]).toUpperCase()}.glb`;
  }
  return null;
}

/**
 * Ask the static host whether livery art exists at all, so a clone without it
 * pays ONE request instead of one 404 per (family, airline).
 *
 * Only "not there" demotes the tree (404/410, or an empty manifest): a network
 * error, timeout or 5xx leaves the manifest authoritative, because a flaky link
 * must not cost a correctly-installed session all of its paint.
 *
 * @param {object} [options]
 * @param {Function} [options.fetchImpl] fetch-compatible implementation.
 * @param {(url: string) => string} [options.resolveUrl] base-URL resolver.
 * @param {AbortSignal} [options.signal] layer lifetime; abort leaves the probe mute.
 * @param {number} [options.timeoutMs] per-attempt timeout.
 * @returns {Promise<boolean>} true when the art tree is known to be missing.
 */
export async function probeLiveryAssets({
  fetchImpl = (...args) => fetch(...args),
  resolveUrl = (url) => url,
  signal,
  timeoutMs = 4000,
} = {}) {
  const probeUrl = liveryProbeUrl();
  if (!probeUrl) {
    assetsAbsent = true;
    return true;
  }
  const attempt = async (method) => {
    const response = await fetchImpl(resolveUrl(probeUrl), {
      method,
      cache: 'no-store',
      signal: AbortSignal.any(
        [signal, AbortSignal.timeout(timeoutMs)].filter(Boolean),
      ),
    });
    // A HEAD that the host refuses says nothing about the file itself.
    if (
      method === 'HEAD' &&
      (response?.status === 405 || response?.status === 501)
    )
      return null;
    return response?.status ?? 0;
  };
  try {
    const status = (await attempt('HEAD')) ?? (await attempt('GET'));
    if (status === 404 || status === 410) {
      assetsAbsent = true;
      return true;
    }
    return false;
  } catch {
    return false; // unknown: the per-URL 404 path still covers it
  }
}
