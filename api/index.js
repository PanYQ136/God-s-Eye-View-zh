// GEV-VERCEL-BRIDGE — 把本地 27 个 Vite provider 中间件桥接成单个 Vercel 函数。
// 非侵入：本文件 + vercel.json 是新增部署层，删掉即回到纯本地 dev。
//
// 原理：每个 provider 是 { name, configureServer(server) }，内部用
// server.middlewares.use('/api/xxx', handler) 注册 connect 风格 handler。
// 我们用一个"假 server" 捕获这些 (path, handler)，按最长前缀匹配手动分发，
// 并像 connect 那样把挂载前缀从 req.url 里剥掉再交给 handler。
import { localProviderPlugins } from '../server/providers/local.js';

let ROUTES = null;

function captureRoutes() {
  if (ROUTES) return ROUTES;
  const routes = [];
  const mock = {
    middlewares: { use: (path, handler) => routes.push({ path, handler }) },
    httpServer: null,
    ws: null,
    config: { logger: { info() {}, warn() {}, error() {} } },
  };
  for (const p of localProviderPlugins().flatMap((x) =>
    Array.isArray(x) ? x : [x],
  )) {
    if (typeof p?.configureServer === 'function') {
      try {
        p.configureServer(mock);
      } catch (e) {
        console.warn('[gev-vercel] plugin failed:', p?.name, e?.message || e);
      }
    }
  }
  // 最长路径优先，避免 /api/opensky 抢走 /api/opensky-track。
  routes.sort((a, b) => b.path.length - a.path.length);
  ROUTES = routes;
  return ROUTES;
}

function matchRoute(raw, routes) {
  for (const r of routes) {
    if (raw === r.path) return { r, rest: '/' };
    if (raw.startsWith(r.path + '/'))
      return { r, rest: raw.slice(r.path.length) };
    if (raw.startsWith(r.path + '?'))
      return { r, rest: raw.slice(r.path.length) };
  }
  return null;
}

const RELAY_PATHS = (process.env.GEV_RELAY_PATHS || 'opensky')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

/**
 * The relay base, or '' when GEV_RELAY_URL is unset or unusable. Only the
 * scheme is policed: the relay is the operator's own home box, reachable
 * over a LAN/Tailscale address by design, so private hosts stay allowed —
 * what must never happen is a non-HTTP scheme or a malformed base silently
 * turning into a fetch target.
 */
const RELAY_URL = (() => {
  const raw = (process.env.GEV_RELAY_URL || '').trim();
  if (!raw) return '';
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    return raw.replace(/\/+$/, '');
  } catch {
    return '';
  }
})();

/** Relayed routes are read-only data feeds (OpenSky states); nothing else. */
const RELAY_METHODS = new Set(['GET', 'HEAD']);
/** Request headers that must never cross to the relay. */
const RELAY_STRIP_REQUEST_HEADERS = new Set([
  'host',
  'connection',
  'content-length',
  'accept-encoding',
  'authorization',
  'cookie',
  'x-api-key',
  'proxy-authorization',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
]);
/** Response headers that must never cross back from the relay. */
const RELAY_SKIP_RESPONSE_HEADERS = new Set([
  'transfer-encoding',
  'content-length',
  'content-encoding',
  'connection',
  'keep-alive',
  'set-cookie',
]);
const RELAY_TIMEOUT_MS = 30_000;
/** OpenSky all-states answers run to a few MB; 16 MiB bounds abuse, not use. */
const RELAY_MAX_BYTES = 16 * 1024 * 1024;

function sendRelayJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

/** Read a relay response under a hard byte cap; null when it crosses it. */
async function readRelayBody(r) {
  const declared = Number(r.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > RELAY_MAX_BYTES) {
    try {
      await r.body?.cancel();
    } catch {
      /* no-op */
    }
    return null;
  }
  if (!r.body || typeof r.body.getReader !== 'function') {
    const buf = Buffer.from(await r.arrayBuffer());
    return buf.length > RELAY_MAX_BYTES ? null : buf;
  }
  const reader = r.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > RELAY_MAX_BYTES) {
        try {
          await reader.cancel();
        } catch {
          /* already closed */
        }
        return null;
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total);
}

/** Forward an /api request to the home relay (residential IP — OpenSky blocks AWS). */
async function proxyToRelay(req, res, raw) {
  if (!RELAY_METHODS.has(req.method)) {
    res.setHeader('Allow', 'GET, HEAD');
    sendRelayJson(res, 405, { error: 'gev_relay_method_not_allowed' });
    return;
  }
  const target = RELAY_URL + raw;
  const headers = {};
  for (const [k, v] of Object.entries(req.headers)) {
    if (RELAY_STRIP_REQUEST_HEADERS.has(k.toLowerCase())) continue;
    headers[k] = v;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RELAY_TIMEOUT_MS);
  timer.unref?.();
  try {
    const r = await fetch(target, {
      method: req.method,
      headers,
      redirect: 'manual',
      signal: controller.signal,
    });
    const buf = await readRelayBody(r);
    if (buf === null) {
      sendRelayJson(res, 502, { error: 'gev_relay_too_large' });
      return;
    }
    res.statusCode = r.status;
    r.headers.forEach((v, k) => {
      if (RELAY_SKIP_RESPONSE_HEADERS.has(k.toLowerCase())) return;
      try {
        res.setHeader(k, v);
      } catch {
        /* ignore */
      }
    });
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(buf);
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req, res) {
  const raw = req.url || '/';
  // Paths known to be blocked from Vercel (AWS) are relayed via the home box.
  const seg = raw.replace(/^\/api\//, '').split(/[/?]/)[0];
  if (RELAY_URL && RELAY_PATHS.includes(seg)) {
    try {
      return await proxyToRelay(req, res, raw);
    } catch (e) {
      // Detail stays in the function log; the client gets a fixed code so
      // upstream URLs and internal errors are not an oracle for probing.
      console.warn('[gev-vercel] relay failed:', e?.message || e);
      if (!res.headersSent) {
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json');
      }
      res.end(JSON.stringify({ error: 'gev_relay_error' }));
      return;
    }
  }
  const routes = captureRoutes();
  const hit = matchRoute(raw, routes);
  if (!hit) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'gev_api_not_found', path: raw }));
    return;
  }
  req.originalUrl = raw;
  req.url = hit.rest; // 模拟 connect 的挂载前缀剥离
  try {
    return await hit.r.handler(req, res);
  } catch (e) {
    console.warn('[gev-vercel] handler error:', hit.r.path, e?.message || e);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
    }
    res.end(JSON.stringify({ error: 'gev_api_handler_error' }));
  }
}
