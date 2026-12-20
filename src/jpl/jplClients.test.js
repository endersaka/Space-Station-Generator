import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSbdbPayload, translateSbdbDefinition } from './sbdbClient.js';
import { parseHorizonsVectorCsv, getBundledSpacecraftTracks } from './horizonsClient.js';

test('parseSbdbPayload extracts elements cleanly for HTTP 200 small-body payloads', () => {
  const sample = {
    object: {
      fullname: '1P/Halley',
      shortname: '1P/Halley',
      spkid: '1000036',
      kind: 'cn',
      orbit_class: { code: 'HTC' },
    },
    phys_par: [{ name: 'diameter', value: '11' }],
    orbit: {
      epoch: '2449400.5',
      elements: [
        { name: 'e', value: '0.9671429' },
        { name: 'q', value: '0.5859781' },
        { name: 'tp', value: '2446470.9589' },
        { name: 'om', value: '58.42' },
        { name: 'w', value: '111.33' },
        { name: 'i', value: '162.26' },
        { name: 'a', value: '17.834' },
        { name: 'per', value: '27510' },
        { name: 'ma', value: '38.38' },
      ],
    },
  };

  const res = parseSbdbPayload(sample, 200);
  assert.equal(res.status, 'found');
  assert.ok(res.body);
  assert.equal(res.body.name, '1P/Halley');
  assert.equal(res.body.radiusKm, 5.5);
  assert.equal(res.body.isHyperbolic, false);
  assert.ok(Math.abs(res.body.elements.eccentricity - 0.9671429) < 1e-6);
  assert.ok(Math.abs((res.body.elements.periapsisDistance ?? 0) - 0.5859781) < 1e-6);
});

test('parseSbdbPayload resolves HTTP 300 multiple-match candidate lists without throwing', () => {
  const multi = {
    message: 'specified object was matched to multiple records',
    list: [
      { pdes: '433', name: '433 Eros (A898 PA)' },
      { pdes: '20201433', name: '20201433' },
    ],
  };

  const res = parseSbdbPayload(multi, 300);
  assert.equal(res.status, 'ambiguous');
  assert.ok(res.candidates && res.candidates.length === 2);
  assert.equal(res.candidates[0].pdes, '433');
});

test('translateSbdbDefinition flags hyperbolic comets and falls back gracefully on missing diameter', () => {
  const borisov = translateSbdbDefinition({
    object: { fullname: '2I/Borisov', spkid: '1003678', kind: 'cu' },
    phys_par: [],
    orbit: {
      epoch: '2458826.5',
      elements: [
        { name: 'e', value: '3.357' },
        { name: 'q', value: '2.0066' },
        { name: 'tp', value: '2458826.05' },
        { name: 'om', value: '308.15' },
        { name: 'w', value: '209.13' },
        { name: 'i', value: '44.05' },
      ],
    },
  });
  assert.equal(borisov.isHyperbolic, true);
  assert.equal(borisov.radiusKm, 10);
});

test('parseHorizonsVectorCsv parses $$SOE..$$EOE blocks into [jd, x, y, z] AU vectors', () => {
  const raw = [
    'API HEADER LINE',
    '$$SOE',
    '2451545.000000000, A.D. 2000-Jan-01 12:00:00.0000, -1.77135E-01, 9.67241E-01, -4.08528E-06,',
    '2451546.000000000, A.D. 2000-Jan-02 12:00:00.0000, -1.94300E-01, 9.63900E-01, -4.10000E-06,',
    '$$EOE',
    'API FOOTER',
  ].join('\n');

  const rows = parseHorizonsVectorCsv(raw);
  assert.equal(rows.length, 2);
  assert.equal(rows[0][0], 2451545);
  assert.ok(Math.abs(rows[0][2] - 0.967241) < 1e-6);
  assert.ok(getBundledSpacecraftTracks().length >= 5);
});
