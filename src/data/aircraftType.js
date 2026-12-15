/**
 * ICAO type designator → aircraft family → 3D model asset.
 *
 * Why this exists: `aircraftClass.js` answers "which silhouette class", which is
 * enough for a 2D icon but not for "show me an A321, not an A320". This table is
 * the type-level layer: it names the type, groups it into a family, and points
 * at the GLB that family renders with.
 *
 * Model policy (and its honest limit):
 *   - A family is only mapped to a dedicated GLB when that GLB *is* that
 *     airframe family (A319/A320/A321 share the A320 hull; B744/B748 share the
 *     747 asset). No cross-family substitutions are declared here.
 *   - Types without a matching asset fall back to their silhouette class and are
 *     reported as `approximate: true`, so the UI can say "近似" instead of
 *     pretending an A330 is a 787.
 *   - Adding a real asset = add one line to MODEL_ASSETS + point the family at
 *     it. No other code changes.
 */

/**
 * Every GLB the app can render, with the geometry the renderer needs.
 * `bellyM` = origin→lowest-vertex distance (ground lift), `radiusM` = bounding
 * sphere in meters (pixel sizing). Values measured from the shipped files;
 * `modelScale.test.mjs` pins the class-level ones.
 */
export const MODEL_ASSETS = Object.freeze({
  a320: Object.freeze({
    url: '/models/fleet/aircraft/csl/a320.glb',
    bellyM: 5.6443,
    radiusM: 26.4114,
    label: 'Airbus A320', // i18n-ignore
  }),
  a350: Object.freeze({
    url: '/models/fleet/aircraft/csl/a350.glb',
    bellyM: 8.5174,
    radiusM: 48.017,
    label: 'Airbus A350', // i18n-ignore
  }),
  a380: Object.freeze({
    url: '/models/fleet/aircraft/csl/a380.glb',
    bellyM: 10.9601,
    radiusM: 54.845,
    label: 'Airbus A380', // i18n-ignore
  }),
  b737: Object.freeze({
    url: '/models/fleet/aircraft/csl/b737.glb',
    bellyM: 6.1906,
    radiusM: 27.8314,
    label: 'Boeing 737', // i18n-ignore
  }),
  b747: Object.freeze({
    url: '/models/fleet/aircraft/csl/b747.glb',
    bellyM: 6.719,
    radiusM: 34.41,
    label: 'Boeing 747', // i18n-ignore
  }),
  b787: Object.freeze({
    url: '/models/fleet/aircraft/csl/b787.glb',
    bellyM: 7.81,
    radiusM: 44.08,
    label: 'Boeing 787', // i18n-ignore
  }),
  atr72: Object.freeze({
    url: '/models/fleet/aircraft/csl/atr72.glb',
    bellyM: 3.81,
    radiusM: 19.49,
    label: 'ATR 72', // i18n-ignore
  }),
  c172: Object.freeze({
    url: '/models/fleet/aircraft/csl/c172.glb',
    bellyM: 1.36,
    radiusM: 7.0,
    label: 'Cessna 172', // i18n-ignore
  }),
  citation2: Object.freeze({
    url: '/models/fleet/aircraft/csl/citation2.glb',
    bellyM: 2.86,
    radiusM: 11.24,
    label: 'Citation II', // i18n-ignore
  }),
  bell206: Object.freeze({
    url: '/models/fleet/aircraft/csl/bell206.glb',
    bellyM: 1.66,
    radiusM: 8.24,
    label: 'Bell 206', // i18n-ignore
  }),
  ask21: Object.freeze({
    url: '/models/fleet/aircraft/csl/ask21.glb',
    bellyM: 1.1869,
    radiusM: 9.5474,
    label: 'ASK 21', // i18n-ignore
  }),
  f15: Object.freeze({
    url: '/models/fleet/aircraft/csl/f15.glb',
    bellyM: 2.3886,
    radiusM: 12.0946,
    label: 'F-15 Eagle', // i18n-ignore
  }),
  mq9: Object.freeze({
    url: '/models/fleet/aircraft/csl/mq9.glb',
    bellyM: 2.02,
    radiusM: 12.0,
    label: 'MQ-9 Reaper', // i18n-ignore
  }),

  // CSL airframes imported by tools/import_csl.py (geometry only — upstream ships
  // no livery textures). Same convention: Y-up, nose -X, bbox-centred, metres.
  a310: Object.freeze({
    url: '/models/fleet/aircraft/csl/a310.glb',
    bellyM: 7.582,
    radiusM: 34.473,
    label: 'Airbus A310', // i18n-ignore
  }),
  a330: Object.freeze({
    url: '/models/fleet/aircraft/csl/a330.glb',
    bellyM: 8.252,
    radiusM: 42.9245,
    label: 'Airbus A330', // i18n-ignore
  }),
  a340: Object.freeze({
    url: '/models/fleet/aircraft/csl/a340.glb',
    bellyM: 7.472,
    radiusM: 44.4195,
    label: 'Airbus A340', // i18n-ignore
  }),
  b717: Object.freeze({
    url: '/models/fleet/aircraft/csl/b717.glb',
    bellyM: 4.0382,
    radiusM: 24.1435,
    label: 'Boeing 717', // i18n-ignore
  }),
  b757: Object.freeze({
    url: '/models/fleet/aircraft/csl/b757.glb',
    bellyM: 6.5381,
    radiusM: 31.7571,
    label: 'Boeing 757', // i18n-ignore
  }),
  b767: Object.freeze({
    url: '/models/fleet/aircraft/csl/b767.glb',
    bellyM: 7.5115,
    radiusM: 36.7924,
    label: 'Boeing 767', // i18n-ignore
  }),
  b777: Object.freeze({
    url: '/models/fleet/aircraft/csl/b777.glb',
    bellyM: 8.5736,
    radiusM: 45.6265,
    label: 'Boeing 777', // i18n-ignore
  }),
  bae146: Object.freeze({
    url: '/models/fleet/aircraft/csl/bae146.glb',
    bellyM: 3.952,
    radiusM: 19.7981,
    label: 'BAe 146', // i18n-ignore
  }),
  l410: Object.freeze({
    url: '/models/fleet/aircraft/csl/l410.glb',
    bellyM: 2.61,
    radiusM: 12.163,
    label: 'Let L-410', // i18n-ignore
  }),
  sf34: Object.freeze({
    url: '/models/fleet/aircraft/csl/sf34.glb',
    bellyM: 3.1964,
    radiusM: 14.9111,
    label: 'Saab 340', // i18n-ignore
  }),
  crj: Object.freeze({
    url: '/models/fleet/aircraft/csl/crj.glb',
    bellyM: 3.0605,
    radiusM: 22.0828,
    label: 'Bombardier CRJ', // i18n-ignore
  }),
  dash8: Object.freeze({
    url: '/models/fleet/aircraft/csl/dash8.glb',
    bellyM: 3.632,
    radiusM: 22.0599,
    label: 'Dash 8-400', // i18n-ignore
  }),
  do328: Object.freeze({
    url: '/models/fleet/aircraft/csl/do328.glb',
    bellyM: 3.3392,
    radiusM: 15.3651,
    label: 'Dornier 328', // i18n-ignore
  }),
  ejet: Object.freeze({
    url: '/models/fleet/aircraft/csl/ejet.glb',
    bellyM: 4.7591,
    radiusM: 23.5647,
    label: 'Embraer E-Jet', // i18n-ignore
  }),
  erj: Object.freeze({
    url: '/models/fleet/aircraft/csl/erj.glb',
    bellyM: 2.984,
    radiusM: 18.2989,
    label: 'Embraer ERJ', // i18n-ignore
  }),
});

/**
 * family → { model, exact }. `exact` is true only when the GLB *is* that
 * airframe family; a generic family (light, bizjet, heli, …) renders a
 * representative airframe and is reported as approximate.
 */
const FAMILIES = Object.freeze({
  a320: { model: 'a320', exact: true },
  a350: { model: 'a350', exact: true },
  a380: { model: 'a380', exact: true },
  b737: { model: 'b737', exact: true },
  b747: { model: 'b747', exact: true },
  b787: { model: 'b787', exact: true },
  a310: { model: 'a310', exact: true },
  a330: { model: 'a330', exact: true },
  a340: { model: 'a340', exact: true },
  b717: { model: 'b717', exact: true },
  b757: { model: 'b757', exact: true },
  b767: { model: 'b767', exact: true },
  b777: { model: 'b777', exact: true },
  bae146: { model: 'bae146', exact: true },
  rj: { model: 'bae146', exact: false },
  l410: { model: 'l410', exact: true },
  sf34: { model: 'sf34', exact: true },
  crj: { model: 'crj', exact: true },
  dash8: { model: 'dash8', exact: true },
  do328: { model: 'do328', exact: true },
  ejet: { model: 'ejet', exact: true },
  erj: { model: 'erj', exact: true },
  atr72: { model: 'atr72', exact: true },
  c172: { model: 'c172', exact: true },
  citation2: { model: 'citation2', exact: true },
  bell206: { model: 'bell206', exact: true },
  ask21: { model: 'ask21', exact: true },
  f15: { model: 'f15', exact: true },
  mq9: { model: 'mq9', exact: true },
  atr: { model: 'atr72', exact: false },
  light: { model: 'c172', exact: false },
  bizjet: { model: 'citation2', exact: false },
  heli: { model: 'bell206', exact: false },
  glider: { model: 'ask21', exact: false },
  fighter: { model: 'f15', exact: false },
  uav: { model: 'mq9', exact: false },
});

const T = (family, name) =>
  Object.freeze({
    family,
    name,
    model: FAMILIES[family]?.model ?? null,
    exact: FAMILIES[family]?.exact === true,
  });

/** Type designator → { family, name, model }. Curated, ICAO 8643 spellings. */
export const AIRCRAFT_TYPES = Object.freeze({
  // ---------------- Airbus ----------------
  A318: T('a320', 'Airbus A318'),
  A319: T('a320', 'Airbus A319'),
  A320: T('a320', 'Airbus A320'),
  A321: T('a320', 'Airbus A321'),
  A19N: T('a320', 'Airbus A319neo'),
  A20N: T('a320', 'Airbus A320neo'),
  A21N: T('a320', 'Airbus A321neo'),
  A30B: T('a300', 'Airbus A300'),
  A306: T('a300', 'Airbus A300-600'),
  A310: T('a310', 'Airbus A310'),
  A332: T('a330', 'Airbus A330-200'),
  A333: T('a330', 'Airbus A330-300'),
  A337: T('a330', 'Airbus A330-700 BelugaXL'),
  A338: T('a330', 'Airbus A330-800'),
  A339: T('a330', 'Airbus A330-900'),
  A342: T('a340', 'Airbus A340-200'),
  A343: T('a340', 'Airbus A340-300'),
  A345: T('a340', 'Airbus A340-500'),
  A346: T('a340', 'Airbus A340-600'),
  A358: T('a350', 'Airbus A350-800'),
  A359: T('a350', 'Airbus A350-900'),
  A35K: T('a350', 'Airbus A350-1000'),
  A388: T('a380', 'Airbus A380-800'),

  // ---------------- Boeing ----------------
  B703: T('b707', 'Boeing 707-300'),
  B712: T('b717', 'Boeing 717'),
  B722: T('b727', 'Boeing 727-200'),
  B732: T('b737', 'Boeing 737-200'),
  B733: T('b737', 'Boeing 737-300'),
  B734: T('b737', 'Boeing 737-400'),
  B735: T('b737', 'Boeing 737-500'),
  B736: T('b737', 'Boeing 737-600'),
  B737: T('b737', 'Boeing 737-700'),
  B738: T('b737', 'Boeing 737-800'),
  B739: T('b737', 'Boeing 737-900'),
  B37M: T('b737', 'Boeing 737 MAX 7'),
  B38M: T('b737', 'Boeing 737 MAX 8'),
  B39M: T('b737', 'Boeing 737 MAX 9'),
  B3XM: T('b737', 'Boeing 737 MAX 10'),
  B741: T('b747', 'Boeing 747-100'),
  B742: T('b747', 'Boeing 747-200'),
  B743: T('b747', 'Boeing 747-300'),
  B744: T('b747', 'Boeing 747-400'),
  B748: T('b747', 'Boeing 747-8'),
  B752: T('b757', 'Boeing 757-200'),
  B753: T('b757', 'Boeing 757-300'),
  B762: T('b767', 'Boeing 767-200'),
  B763: T('b767', 'Boeing 767-300'),
  B764: T('b767', 'Boeing 767-400'),
  B772: T('b777', 'Boeing 777-200'),
  B773: T('b777', 'Boeing 777-300'),
  B77L: T('b777', 'Boeing 777-200LR'),
  B77W: T('b777', 'Boeing 777-300ER'),
  B778: T('b777', 'Boeing 777-8'),
  B779: T('b777', 'Boeing 777-9'),
  B788: T('b787', 'Boeing 787-8'),
  B789: T('b787', 'Boeing 787-9'),
  B78X: T('b787', 'Boeing 787-10'),

  // ---------------- Embraer ----------------
  E110: T('emb120', 'Embraer EMB-110 Bandeirante'),
  E120: T('emb120', 'Embraer EMB-120 Brasilia'),
  E135: T('erj', 'Embraer ERJ-135'),
  E145: T('erj', 'Embraer ERJ-145'),
  E170: T('ejet', 'Embraer E170'),
  E175: T('ejet', 'Embraer E175'),
  E190: T('ejet', 'Embraer E190'),
  E195: T('ejet', 'Embraer E195'),
  E290: T('ejet', 'Embraer E190-E2'),
  E295: T('ejet', 'Embraer E195-E2'),
  E50P: T('bizjet', 'Embraer Phenom 100'),
  E55P: T('bizjet', 'Embraer Phenom 300'),
  E545: T('bizjet', 'Embraer Legacy 450'),
  E550: T('bizjet', 'Embraer Legacy 500'),

  // ---------------- Bombardier / De Havilland / ATR ----------------
  CRJ1: T('crj', 'Bombardier CRJ100'),
  CRJ2: T('crj', 'Bombardier CRJ200'),
  CRJ7: T('crj', 'Bombardier CRJ700'),
  CRJ9: T('crj', 'Bombardier CRJ900'),
  CRJX: T('crj', 'Bombardier CRJ1000'),
  DH8A: T('dash8', 'De Havilland Dash 8-100'),
  DH8B: T('dash8', 'De Havilland Dash 8-200'),
  DH8C: T('dash8', 'De Havilland Dash 8-300'),
  DH8D: T('dash8', 'De Havilland Dash 8-400'),
  DHC6: T('twinotter', 'De Havilland Twin Otter'),
  DHC7: T('dash7', 'De Havilland Dash 7'),
  D328: T('do328', 'Dornier 328'),
  AT43: T('atr', 'ATR 42-300'),
  AT45: T('atr', 'ATR 42-500'),
  AT72: T('atr72', 'ATR 72-200'),
  AT75: T('atr72', 'ATR 72-500'),
  AT76: T('atr72', 'ATR 72-600'),

  // ---------------- 中国 / 俄罗斯 ----------------
  AJ27: T('arj21', 'COMAC ARJ21'),
  AJ28: T('arj21', 'COMAC ARJ21-700'),
  C909: T('arj21', 'COMAC C909'),
  C919: T('c919', 'COMAC C919'),
  MA60: T('ma60', 'Xian MA60'),
  Y12: T('y12', 'Harbin Y-12'),
  SU95: T('ssj', 'Sukhoi Superjet 100'),
  RRJ95: T('ssj', 'Sukhoi Superjet 100'),
  T204: T('tu204', 'Tupolev Tu-204'),
  T214: T('tu204', 'Tupolev Tu-214'),
  T154: T('tu154', 'Tupolev Tu-154'),
  IL96: T('il96', 'Ilyushin Il-96'),
  IL76: T('il76', 'Ilyushin Il-76'),
  AN12: T('an12', 'Antonov An-12'),
  AN24: T('an24', 'Antonov An-24'),
  AN26: T('an26', 'Antonov An-26'),
  AN72: T('an72', 'Antonov An-72'),
  AN74: T('an72', 'Antonov An-74'),
  AN124: T('an124', 'Antonov An-124'),
  AN225: T('an225', 'Antonov An-225'),

  // ---------------- 其他支线 / 涡桨 ----------------
  B461: T('bae146', 'BAe 146-100'),
  B462: T('bae146', 'BAe 146-200'),
  B463: T('bae146', 'BAe 146-300'),
  RJ85: T('rj', 'Avro RJ85'),
  RJ1H: T('rj', 'Avro RJ100'),
  F50: T('f50', 'Fokker 50'),
  F70: T('f70', 'Fokker 70'),
  F100: T('f100', 'Fokker 100'),
  SB20: T('sb20', 'Saab 2000'),
  SF34: T('sf34', 'Saab 340'),
  J328: T('do328', 'Dornier 328JET'),
  PC12: T('pc12', 'Pilatus PC-12'),
  C208: T('c208', 'Cessna 208 Caravan'),
  C212: T('c212', 'CASA C-212'),
  D228: T('do228', 'Dornier 228'),
  L410: T('l410', 'Let L-410'),

  // ---------------- 公务机 ----------------
  C25A: T('bizjet', 'Cessna Citation CJ2'),
  C25B: T('bizjet', 'Cessna Citation CJ3'),
  C25C: T('bizjet', 'Cessna Citation CJ4'),
  C25M: T('bizjet', 'Cessna Citation M2'),
  C500: T('bizjet', 'Cessna Citation I'),
  C510: T('bizjet', 'Cessna Citation Mustang'),
  C525: T('bizjet', 'Cessna CitationJet'),
  C550: T('citation2', 'Cessna Citation II'),
  C560: T('bizjet', 'Cessna Citation V'),
  C56X: T('bizjet', 'Cessna Citation Excel'),
  C680: T('bizjet', 'Cessna Citation Sovereign'),
  C68A: T('bizjet', 'Cessna Citation Latitude'),
  C700: T('bizjet', 'Cessna Citation Longitude'),
  C750: T('bizjet', 'Cessna Citation X'),
  CL30: T('bizjet', 'Bombardier Challenger 300'),
  CL35: T('bizjet', 'Bombardier Challenger 350'),
  CL60: T('bizjet', 'Bombardier Challenger 600'),
  GLF4: T('bizjet', 'Gulfstream IV'),
  GLF5: T('bizjet', 'Gulfstream V'),
  GLF6: T('bizjet', 'Gulfstream G650'),
  GL7T: T('bizjet', 'Bombardier Global 7500'),
  GLEX: T('bizjet', 'Bombardier Global Express'),
  H25B: T('bizjet', 'Hawker 800'),
  LJ35: T('bizjet', 'Learjet 35'),
  LJ45: T('bizjet', 'Learjet 45'),
  LJ60: T('bizjet', 'Learjet 60'),
  F900: T('bizjet', 'Dassault Falcon 900'),
  FA7X: T('bizjet', 'Dassault Falcon 7X'),
  FA8X: T('bizjet', 'Dassault Falcon 8X'),
  HDJT: T('bizjet', 'HondaJet'),
  PC24: T('bizjet', 'Pilatus PC-24'),
  TBM9: T('bizjet', 'Daher TBM 900'),

  // ---------------- 轻型 / 通用航空 ----------------
  C150: T('light', 'Cessna 150'),
  C152: T('light', 'Cessna 152'),
  C172: T('c172', 'Cessna 172'),
  C182: T('light', 'Cessna 182'),
  C206: T('light', 'Cessna 206'),
  C210: T('light', 'Cessna 210'),
  SR22: T('light', 'Cirrus SR22'),
  PA28: T('light', 'Piper PA-28'),
  PA34: T('light', 'Piper PA-34'),
  BE20: T('light', 'Beechcraft King Air 200'),
  BE58: T('light', 'Beechcraft Baron 58'),
  BE9L: T('light', 'Beechcraft King Air 90'),
  M20T: T('light', 'Mooney M20'),
  DA42: T('light', 'Diamond DA42'),
  DA62: T('light', 'Diamond DA62'),

  // ---------------- 直升机 ----------------
  B06: T('bell206', 'Bell 206'),
  B206: T('bell206', 'Bell 206'),
  B212: T('heli', 'Bell 212'),
  B214: T('heli', 'Bell 214'),
  B407: T('heli', 'Bell 407'),
  B412: T('heli', 'Bell 412'),
  B429: T('heli', 'Bell 429'),
  B430: T('heli', 'Bell 430'),
  AS50: T('heli', 'Airbus H125'),
  AS55: T('heli', 'Airbus H155'),
  AS65: T('heli', 'Airbus H65'),
  H125: T('heli', 'Airbus H125'),
  H130: T('heli', 'Airbus H130'),
  H135: T('heli', 'Airbus H135'),
  H145: T('heli', 'Airbus H145'),
  H155: T('heli', 'Airbus H155'),
  H175: T('heli', 'Airbus H175'),
  H225: T('heli', 'Airbus H225'),
  EC30: T('heli', 'Airbus EC130'),
  EC35: T('heli', 'Airbus EC135'),
  EC45: T('heli', 'Airbus EC145'),
  EC55: T('heli', 'Airbus EC155'),
  EC65: T('heli', 'Airbus EC165'),
  A109: T('heli', 'Leonardo A109'),
  A119: T('heli', 'Leonardo A119 Koala'),
  A139: T('heli', 'Leonardo AW139'),
  A169: T('heli', 'Leonardo AW169'),
  A189: T('heli', 'Leonardo AW189'),
  AW139: T('heli', 'Leonardo AW139'),
  AW189: T('heli', 'Leonardo AW189'),
  S76: T('heli', 'Sikorsky S-76'),
  S92: T('heli', 'Sikorsky S-92'),
  UH1: T('heli', 'Bell UH-1'),
  R22: T('heli', 'Robinson R22'),
  R44: T('heli', 'Robinson R44'),
  R66: T('heli', 'Robinson R66'),
  MD52: T('heli', 'MD Helicopters MD 520'),

  // ---------------- 滑翔机 ----------------
  ASK21: T('ask21', 'ASK 21'),
  ASK23: T('glider', 'ASK 23'),
  DG80: T('glider', 'DG-800'),
  DG10: T('glider', 'DG-1000'),
  LS8: T('glider', 'LS8'),
  DUOD: T('glider', 'Duo Discus'),
  VENT: T('glider', 'Ventus'),
  DISC: T('glider', 'Discus'),

  // ---------------- 战斗机 / 高性能 ----------------
  F15: T('f15', 'F-15 Eagle'),
  F16: T('fighter', 'F-16 Fighting Falcon'),
  F18: T('fighter', 'F/A-18 Hornet'),
  FA18: T('fighter', 'F/A-18 Hornet'),
  F22: T('fighter', 'F-22 Raptor'),
  F35: T('fighter', 'F-35 Lightning II'),
  SU27: T('fighter', 'Sukhoi Su-27'),
  SU30: T('fighter', 'Sukhoi Su-30'),
  SU35: T('fighter', 'Sukhoi Su-35'),
  MIG29: T('fighter', 'MiG-29'),
  T38: T('fighter', 'Northrop T-38 Talon'),
  B52: T('fighter', 'Boeing B-52'),
  C130: T('fighter', 'Lockheed C-130'),
  C17: T('fighter', 'Boeing C-17'),
  K35R: T('fighter', 'Boeing KC-135'),
  E3TF: T('fighter', 'Boeing E-3 Sentry'),
  P8: T('fighter', 'Boeing P-8 Poseidon'),
  U2: T('fighter', 'Lockheed U-2'),

  // ---------------- 无人机 ----------------
  MQ9: T('mq9', 'MQ-9 Reaper'),
  MQ1: T('uav', 'MQ-1 Predator'),
  RQ4: T('uav', 'RQ-4 Global Hawk'),
  RQ7: T('uav', 'RQ-7 Shadow'),
  TB2: T('uav', 'Bayraktar TB2'),
  HERON: T('uav', 'IAI Heron'),
});

/** Readable type name, or the raw code when unknown. */
export function aircraftTypeName(typeCode) {
  const code = String(typeCode || '')
    .trim()
    .toUpperCase();
  return AIRCRAFT_TYPES[code]?.name || code || null;
}

/** Family id for a type code (falls back to the code itself). */
export function aircraftFamily(typeCode) {
  const code = String(typeCode || '')
    .trim()
    .toUpperCase();
  return AIRCRAFT_TYPES[code]?.family || null;
}

/**
 * Resolve which GLB a contact should render.
 * @param {string|null} typeCode ICAO type designator (may be null).
 * @param {string} klass Silhouette class from `classifyAircraft`.
 * @param {Record<string, {url:string}>} classModels CLASS_MODEL_REAL.
 * @returns {{key:string, exact:boolean, family:string|null, typeName:string|null}}
 */
export function typeModelKey(typeCode, klass, classModels) {
  const code = String(typeCode || '')
    .trim()
    .toUpperCase();
  const t = AIRCRAFT_TYPES[code];
  if (t?.model && MODEL_ASSETS[t.model]) {
    return {
      key: t.model,
      exact: t.exact === true,
      family: t.family,
      typeName: t.name,
    };
  }
  const classAsset = classModels?.[klass];
  if (classAsset) {
    const key = Object.keys(MODEL_ASSETS).find(
      (k) => MODEL_ASSETS[k].url === classAsset.url,
    );
    if (key) {
      return {
        key,
        exact: false,
        family: t?.family || null,
        typeName: t?.name || null,
      };
    }
  }
  return {
    key: 'b747',
    exact: false,
    family: t?.family || null,
    typeName: t?.name || null,
  };
}
