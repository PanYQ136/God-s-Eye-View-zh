/**
 * Local-only layers are registered like any other but never enter share
 * links or stored layer state: what they hold belongs to this machine (a
 * receiver) or this session (voice search results).
 */
export const LOCAL_ONLY_LAYER_METADATA = Object.freeze([
  Object.freeze({ id: 'local-adsb', disposition: 'local-only' }),
  Object.freeze({ id: 'osm-places', disposition: 'local-only' }),
  // fork 移植层：中国四图层同样只在本机有意义（高德/中央气象台数据源），不进分享链接。
  Object.freeze({ id: 'cn-traffic', disposition: 'local-only' }),
  Object.freeze({ id: 'cn-typhoon', disposition: 'local-only' }),
  Object.freeze({ id: 'cn-quakes', disposition: 'local-only' }),
  Object.freeze({ id: 'cn-admin', disposition: 'local-only' }),
]);
