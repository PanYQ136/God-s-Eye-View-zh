/**
 * Earthquakes proxy — `GET /api/earthquakes`
 *
 * Why this exists: USGS is the only public quake feed we use, and it is not
 * reachable from mainland-China networks with the browser/app TLS stack
 * (schannel: `SSL/TLS connection failed`, mini-program: `status 0`). Node's
 * fetch DOES reach it (through the optional local proxy — see
 * server/standalone/local-proxy.mjs), so we proxy it here and let every client
 * talk to one host that already works.
 *
 * Query (all optional — no params behaves like the raw USGS feed):
 *   ?bbox=west,south,east,north   服务端裁剪（小程序一次只画视口内的）
 *   ?limit=N                      返回条数上限（默认不限）
 *   ?minMagnitude=2.5             映射到 USGS 预置 feed（>=2.5 用 2.5_day，其余 all_day）
 *   ?period=day|week|month         预置 feed 周期（默认 day）
 *
 * Response:
 *   {fetchedAt, stale, ttlMs, source, period, minMagnitude,
 *    count, totalCount, inBox, truncated, window, limit,
 *    quakes: [{id, lat, lon, depthKm, mag, place, time, url, magType, felt, alert}]}
 *
 * Cache: memory 120 s + disk (`.gev-cache/earthquakes.<feed>.json`, 30 min
 * tolerated), keyed per feed so periods never cross-serve or evict each
 * other; a USGS hiccup never empties the layer.
 */
import fsp from 'node:fs/promises';
import path from 'node:path';

import { readResponseJsonCapped } from './common/http.js';
import { admitSameSiteKeyless } from './common/same-site.js';
import { makeCostRateLimiter, clientKey } from './common/rate-limit.js';

const TTL_MS = 120_000;
const DISK_TOLERANCE_MS = 30 * 60_000;
const FEED_HOST = 'https://earthquake.usgs.gov';
const UPSTREAM_TIMEOUT_MS = 20_000;
// The largest preset feed (all_month) is a few MB of GeoJSON; 32 MiB is a
// hard bound that still leaves generous headroom for a busier month.
const FEED_MAX_RESPONSE_BYTES = 32 * 1024 * 1024;

// Construct lazily after the standalone environment has loaded.
// undefined = not built yet; null = the explicit 0 opt-out; fn = active limiter
let _earthquakesRateLimiter;

/** Per-IP throttle (GEV_RATELIMIT_EARTHQUAKES_PER_MIN). On by default; 0 disables. */
function earthquakesRateLimiter() {
  if (_earthquakesRateLimiter === undefined)
    _earthquakesRateLimiter = makeCostRateLimiter(
      process.env.GEV_RATELIMIT_EARTHQUAKES_PER_MIN,
      120,
    );
  return _earthquakesRateLimiter;
}

/** 预置 feed：magnitude 阈值 + 周期 → USGS summary 文件名 */
function feedName(minMagnitude, period) {
  const per = ['day', 'week', 'month'].includes(period) ? period : 'day';
  const mag = Number(minMagnitude);
  const prefix =
    Number.isFinite(mag) && mag > 0 && mag < 10
      ? String(mag).replace(/\.0$/, '') // 2.5 → "2.5", 4 → "4"
      : 'all';
  return `${prefix}_${per}.geojson`;
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** USGS GeoJSON feature → 紧凑记录（字段名对齐网页版/小程序已有的用法） */
function normalize(feature) {
  const p = (feature && feature.properties) || {};
  const c = (feature && feature.geometry && feature.geometry.coordinates) || [];
  const lon = num(c[0]);
  const lat = num(c[1]);
  const depthKm = num(c[2]);
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null;
  return {
    id: feature.id || p.code || null,
    lat,
    lon,
    depthKm,
    mag: num(p.mag),
    place: p.place || null,
    time: num(p.time),
    updated: num(p.updated),
    url: p.url || null,
    magType: p.magType || null,
    felt: num(p.felt),
    alert: p.alert || null,
  };
}

export function earthquakesProxy() {
  const CACHE_DIR = path.join(process.cwd(), '.gev-cache');
  // Pre-per-feed layout: one file holding whichever feed was fetched last.
  // Read once as a fallback so an upgrade does not cold-start the layer.
  const LEGACY_CACHE_PATH = path.join(CACHE_DIR, 'earthquakes.json');

  // Cache and in-flight refreshes are keyed by feed: a single slot let a
  // week request reuse a day refresh (and be answered with day data under a
  // week label) and made alternating periods evict each other every TTL.
  /** @type {Map<string, {at: number, feed: string, quakes: Array<object>}>} */
  const memByFeed = new Map();
  const diskReadFeeds = new Set();
  /** @type {Map<string, Promise<?object>>} */
  const inflightByFeed = new Map();

  const cachePathFor = (feed) =>
    path.join(CACHE_DIR, `earthquakes.${feed}.json`);

  async function readDiskOnce(feed) {
    if (diskReadFeeds.has(feed)) return;
    diskReadFeeds.add(feed);
    for (const file of [cachePathFor(feed), LEGACY_CACHE_PATH]) {
      try {
        const parsed = JSON.parse(await fsp.readFile(file, 'utf8'));
        if (
          parsed &&
          Array.isArray(parsed.quakes) &&
          parsed.quakes.length &&
          (parsed.feed || 'all_day.geojson') === feed
        ) {
          if (!memByFeed.has(feed))
            memByFeed.set(feed, {
              at: parsed.at || 0,
              feed,
              quakes: parsed.quakes,
            });
          return;
        }
      } catch {
        /* no cache for this feed yet */
      }
    }
  }

  async function writeDisk(entry) {
    try {
      await fsp.mkdir(CACHE_DIR, { recursive: true });
      // Write-then-rename so a kill mid-write cannot leave truncated JSON
      // that the next boot would have to discard.
      const target = cachePathFor(entry.feed);
      const temp = `${target}.${process.pid}.${Date.now()}-${Math.random().toString(36).slice(2, 10)}.tmp`;
      await fsp.writeFile(temp, JSON.stringify(entry), 'utf8');
      await fsp.rename(temp, target);
    } catch {
      /* best-effort */
    }
  }

  async function fetchFeed(feed) {
    const signal = AbortSignal.timeout(UPSTREAM_TIMEOUT_MS);
    const res = await fetch(
      `${FEED_HOST}/earthquakes/feed/v1.0/summary/${feed}`,
      {
        signal,
        headers: { Accept: 'application/geo+json, application/json' },
      },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await readResponseJsonCapped(
      res,
      FEED_MAX_RESPONSE_BYTES,
      signal,
    );
    const features = Array.isArray(body && body.features) ? body.features : [];
    const quakes = [];
    for (const f of features) {
      const q = normalize(f);
      if (q) quakes.push(q);
    }
    return { at: Date.now(), feed, quakes };
  }

  function parseWindow(url) {
    const q =
      String(url || '').indexOf('?') >= 0 ? String(url).split('?')[1] : '';
    const params = new URLSearchParams(q || '');
    let box = null;
    const raw = params.get('bbox');
    if (raw) {
      const v = String(raw).split(',').map(Number);
      if (v.length >= 4 && v.slice(0, 4).every(Number.isFinite)) {
        box = { w: v[0], s: v[1], e: v[2], n: v[3] };
      }
    }
    const lim = Number(params.get('limit'));
    const limit =
      Number.isFinite(lim) && lim > 0 ? Math.min(20000, Math.floor(lim)) : 0;
    const magRaw = Number(params.get('minMagnitude'));
    const minMagnitude = Number.isFinite(magRaw) && magRaw > 0 ? magRaw : null;
    const period = ['day', 'week', 'month'].includes(
      String(params.get('period')),
    )
      ? String(params.get('period'))
      : 'day';
    return {
      box,
      limit,
      minMagnitude,
      period,
      feed: feedName(minMagnitude, period),
    };
  }

  function buildPayload(entry, stale, win) {
    let quakes = entry.quakes;
    const total = quakes.length;
    if (win.box) {
      const b = win.box;
      quakes = quakes.filter(
        (q) => q.lat >= b.s && q.lat <= b.n && q.lon >= b.w && q.lon <= b.e,
      );
    }
    const inBox = quakes.length;
    let truncated = false;
    if (win.limit && quakes.length > win.limit) {
      quakes = quakes.slice(0, win.limit);
      truncated = true;
    }
    return {
      fetchedAt: entry.at,
      stale,
      ttlMs: TTL_MS,
      source: 'USGS earthquake feed',
      period: win.period,
      minMagnitude: win.minMagnitude,
      feed: entry.feed || win.feed,
      count: quakes.length,
      totalCount: total,
      inBox,
      truncated,
      window: win.box || null,
      limit: win.limit || null,
      quakes,
    };
  }

  const installMiddleware = (server) => {
    server.middlewares.use('/api/earthquakes', async (req, res) => {
      const sendJson = (status, obj) => {
        if (res.headersSent) return;
        res.writeHead(status, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(JSON.stringify(obj));
      };
      try {
        // Keyless render data, but still refuse cross-site browser shapes
        // and throttle per IP so this proxy is not an open USGS relay.
        if (admitSameSiteKeyless(req, res)) return;
        const limiter = earthquakesRateLimiter();
        if (limiter && !limiter(clientKey(req))) {
          res.setHeader('Retry-After', '5');
          sendJson(429, { error: 'Rate limit exceeded' });
          return;
        }
        const win = parseWindow(req.url);
        await readDiskOnce(win.feed);

        const mem = memByFeed.get(win.feed) || null;
        const usable = mem && Date.now() - mem.at < DISK_TOLERANCE_MS;

        if (usable && Date.now() - mem.at < TTL_MS) {
          sendJson(200, buildPayload(mem, false, win));
          return;
        }
        if (!inflightByFeed.has(win.feed)) {
          inflightByFeed.set(
            win.feed,
            fetchFeed(win.feed)
              .then(async (fresh) => {
                memByFeed.set(win.feed, fresh);
                await writeDisk(fresh);
                return fresh;
              })
              .catch((err) => {
                console.warn(
                  `[earthquakes-proxy] refresh failed (${err?.message || err}) — serving cache if any`,
                );
                return null;
              })
              .finally(() => {
                inflightByFeed.delete(win.feed);
              }),
          );
        }
        const fresh = await inflightByFeed.get(win.feed);
        if (fresh) {
          sendJson(200, buildPayload(fresh, false, win));
        } else if (usable) {
          sendJson(200, buildPayload(mem, true, win)); // upstream down — stale beats empty
        } else {
          sendJson(502, {
            error: 'earthquakes upstream unreachable and no cache available',
          });
        }
      } catch (err) {
        console.warn('[earthquakes-proxy] error:', err?.message || err);
        sendJson(500, { error: 'earthquakes proxy error' });
      }
    });
  };

  return {
    name: 'earthquakes-proxy',
    configureServer: installMiddleware,
    configurePreviewServer: installMiddleware,
  };
}
