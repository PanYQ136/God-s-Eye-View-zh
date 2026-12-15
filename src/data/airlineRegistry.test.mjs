import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AIRLINES,
  airlineFromCallsign,
  findAirline,
  liveryKeyFor,
} from './airlineRegistry.js';

test('callsign prefix resolves the operator', () => {
  assert.equal(airlineFromCallsign('CCA981').icao, 'CCA');
  assert.equal(airlineFromCallsign('CCA981').name, 'Air China');
  assert.equal(airlineFromCallsign(' ces1234 ').icao, 'CES');
  assert.equal(airlineFromCallsign('DLH400').iata, 'LH');
  assert.equal(airlineFromCallsign('UAE7').icao, 'UAE');
});

test('non-airline callsigns never resolve', () => {
  for (const cs of ['N12345', 'B1234', 'RA-12345', 'VVIP01', '', null, undefined]) {
    assert.equal(airlineFromCallsign(cs), null, `unexpected match for ${cs}`);
  }
  // Three letters without a digit is a registration/military callsign, not an airline.
  assert.equal(airlineFromCallsign('CCA'), null);
});

test('tables are internally consistent', () => {
  for (const [key, a] of Object.entries(AIRLINES)) {
    assert.equal(a.icao, key, 'key must equal ICAO prefix');
    assert.match(a.icao, /^[A-Z]{3}$/);
    assert.equal(a.iata.length, 2, `${key} IATA length`);
    assert.ok(a.name && a.short && a.country, `${key} missing label fields`);
    assert.match(a.tail, /^#[0-9A-F]{6}$/i, `${key} tail colour`);
    assert.match(a.accent, /^#[0-9A-F]{6}$/i, `${key} accent colour`);
  }
});

test('IATA lookup and livery key', () => {
  assert.equal(findAirline('ca').icao, 'CCA');
  assert.equal(findAirline('MU').icao, 'CES');
  assert.equal(findAirline('ZZ'), null);
  assert.equal(liveryKeyFor(AIRLINES.CCA), 'CCA');
  assert.equal(liveryKeyFor(null), null);
});
