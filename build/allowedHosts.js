/**
 * Host header allowlist for the Vite dev/preview server. The configuration
 * factory passes the configured names in; this module reads no environment.
 *
 * Binding to a wildcard interface only controls which network interfaces accept
 * connections. It must not turn into a wildcard Host-header policy: this server
 * brokers configured API keys through local proxy routes.
 */

import { isIP } from 'node:net';

export const DEFAULT_ALLOWED_HOSTS = Object.freeze(['localhost', '127.0.0.1']);

const HOST_LABEL = /^[a-z0-9_-]+$/;
const IPV4_SPELLING_LABEL = /^(?:0x[0-9a-f]+|\d+)$/;
const BRACKETED_IPV6 = /^\[([^\[\]]+)\](?::(\d{1,5}))?$/;

/**
 * Lowercase a hostname and drop its trailing root dot: `Globe.LAN.` is
 * `globe.lan`.
 */
function normalizeHostname(hostname) {
  const lower = hostname.toLowerCase();
  return lower.length > 1 && lower.endsWith('.') ? lower.slice(0, -1) : lower;
}

/**
 * A plain DNS hostname: dot-separated labels of 1–63 ASCII letters, digits,
 * `-` or `_`.
 */
function isValidHostname(hostname) {
  if (!hostname || hostname.length > 253) return false;
  return hostname
    .split('.')
    .every(
      (label) =>
        label.length >= 1 && label.length <= 63 && HOST_LABEL.test(label),
    );
}

/**
 * A Host port: decimal digits naming 1–65535 (leading zeros still name the
 * port).
 */
function isValidPort(port) {
  if (!/^\d{1,5}$/.test(port)) return false;
  const value = Number(port);
  return value >= 1 && value <= 65535;
}

/**
 * Whether every label is decimal or `0x` hex: an IPv4 address written another
 * way (`0177.0.0.1`, `127.1`, `2130706433`), never a DNS name a browser sends.
 */
function isIpv4Spelling(hostname) {
  return hostname.split('.').every((label) => IPV4_SPELLING_LABEL.test(label));
}

/** A configured or additional host name in canonical form, or null. */
function normalizeEntry(entry) {
  if (typeof entry !== 'string') return null;
  const normalized = normalizeHostname(entry.trim());
  return normalized || null;
}

/**
 * Resolve Vite's allowedHosts setting from an optional comma-separated list.
 * Entries that are not plain hostnames — empty entries, leading-dot suffixes,
 * wildcards, bracketed or port-carrying forms — are ignored; repeated names
 * keep their first occurrence. Vite treats leading-dot values as suffix
 * wildcards, which would defeat an explicit host policy. Names are
 * lowercased and a trailing root dot is dropped, so `Globe.LAN.` configures
 * the host browsers name `globe.lan`.
 *
 * @param {string|undefined|null} configuredHosts
 * @returns {string[]}
 */
export function resolveAllowedHosts(configuredHosts) {
  const hosts = String(configuredHosts ?? '')
    .split(',')
    .map((host) => normalizeHostname(host.trim()))
    .filter((host) => isValidHostname(host));
  return [...new Set([...DEFAULT_ALLOWED_HOSTS, ...hosts])];
}

/**
 * Whether a Host header names a host the server answers, by Vite's own rule:
 * IP addresses, `localhost` and `*.localhost` always; then `additional` names
 * (the configured server host) and `allowedHosts` (a leading dot allows a
 * domain and its subdomains, matched on a label boundary). `allowedHosts
 * === true` allows every host. A malformed Host — garbage after an IPv6
 * bracket, a port outside 1–65535, empty DNS labels, or an IPv4 address in a
 * non-canonical spelling — names no host and is never allowed, so it cannot
 * ride on a name or address it merely resembles.
 *
 * @param {string|undefined} hostHeader
 * @param {string[]|true} allowedHosts
 * @param {string[]} [additional]
 * @returns {boolean}
 */
export function isAllowedHost(hostHeader, allowedHosts, additional = []) {
  if (allowedHosts === true) return true;
  const host = String(hostHeader ?? '').trim();
  if (!host || /[\u0000-\u0020\u007f]/.test(host)) return false;
  if (host[0] === '[') {
    const match = BRACKETED_IPV6.exec(host);
    if (!match) return false;
    if (match[2] !== undefined && !isValidPort(match[2])) return false;
    return isIP(match[1]) === 6;
  }
  if (host.includes('[') || host.includes(']')) return false;
  const colon = host.indexOf(':');
  let hostname = host;
  if (colon !== -1) {
    if (host.indexOf(':', colon + 1) !== -1) return false;
    if (!isValidPort(host.slice(colon + 1))) return false;
    hostname = host.slice(0, colon);
  }
  hostname = normalizeHostname(hostname);
  if (!isValidHostname(hostname)) return false;
  if (isIP(hostname) === 4) return true;
  // Only the canonical dotted quad counts as an address. Another spelling of
  // one is not a DNS name either, so it must not reach the name rules below.
  if (isIpv4Spelling(hostname)) return false;
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) return true;
  if ((additional || []).some((entry) => normalizeEntry(entry) === hostname))
    return true;
  return (allowedHosts || []).some((entry) => {
    const allowed = normalizeEntry(entry);
    if (!allowed) return false;
    if (allowed[0] === '.') {
      const suffix = allowed.slice(1);
      return (
        isValidHostname(suffix) &&
        (hostname === suffix || hostname.endsWith(`.${suffix}`))
      );
    }
    return isValidHostname(allowed) && allowed === hostname;
  });
}

/**
 * Vite plugin that applies the Host check before every other middleware.
 * Vite installs its own check after the middleware plugins add in
 * `configureServer`, so without this the app's `/api` routes would answer any
 * Host, including a DNS-rebinding name. It runs first (`enforce: 'pre'`) and
 * uses the same allowed hosts as Vite, on the dev and preview servers.
 */
export function hostCheckPlugin() {
  const middleware = (config, preview) => {
    const allowed = preview
      ? config.preview.allowedHosts
      : config.server.allowedHosts;
    const additional = [config.server.host, config.preview.host].filter(
      (value) => typeof value === 'string' && value,
    );
    return (req, res, next) => {
      if (isAllowedHost(req.headers.host, allowed, additional)) return next();
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('Blocked request. This host is not allowed.');
    };
  };
  return {
    name: 'host-check',
    enforce: 'pre',
    configureServer(server) {
      server.middlewares.use(middleware(server.config, false));
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware(server.config, true));
    },
  };
}
