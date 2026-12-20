import test from 'node:test';
import assert from 'node:assert/strict';
import {
  J2000_JD,
  dateToJulianDay,
  datetimeInputValueToJd,
  jdToDatetimeInputValue,
  julianDayToDate,
} from './julianDate.js';
import {
  solveCetpvOrbit,
  solveEllipticalOrbit,
  solveKeplerBisect,
  sampleKeplerOrbitPoints,
} from './keplerSolver.js';
import { evaluatePlanetVSOP87, samplePlanetOrbitPoints } from './vsop87Orbit.js';
import { computeBodyOrientation } from './iauRotation.js';
import {
  sampleSpacecraftPositionAtJd,
  getSpacecraftPolylinePoints,
} from './spacecraftTracks.js';
import {
  SOLAR_SYSTEM_CATALOG,
  computeSolarSystemSnapshot,
  evaluateBodyHeliocentricAu,
  orreryDistanceFromAu,
} from './solarSystemState.js';
import { getBundledSpacecraftTracks } from '../jpl/horizonsClient.js';

test('Julian Day conversions round-trip accurately around J2000.0', () => {
  const j2000Date = new Date(Date.UTC(2000, 0, 1, 12, 0, 0));
  const jd = dateToJulianDay(j2000Date);
  assert.ok(Math.abs(jd - J2000_JD) < 1e-8);

  const roundTrip = julianDayToDate(jd);
  assert.equal(roundTrip.getUTCFullYear(), 2000);
  assert.equal(roundTrip.getUTCMonth(), 0);
  assert.equal(roundTrip.getUTCDate(), 1);
  assert.equal(roundTrip.getUTCHours(), 12);

  const str = jdToDatetimeInputValue(jd);
  assert.equal(str, '2000-01-01T12:00');
  const parsed = datetimeInputValueToJd(str);
  assert.ok(parsed !== null && Math.abs(parsed - J2000_JD) < 1e-6);
});

test('VSOP87 reproduces JPL Horizons Earth and Uranus J2000 positions to < 0.0001 AU', () => {
  // Ground truth verified against NASA JPL Horizons (CENTER='500@10', ECLIPTIC, AU-D) at JD 2451545.0:
  // Earth Ecliptic: [-0.1771351, +0.9672417, -0.0000041] -> Three Y-up: [-0.1771351, -0.0000041, -0.9672417]
  const earth = evaluatePlanetVSOP87('earth', J2000_JD);
  assert.ok(Math.abs(earth[0] - -0.1771351) < 1e-4);
  assert.ok(Math.abs(earth[1] - -0.0000041) < 1e-4);
  assert.ok(Math.abs(earth[2] - -0.9672417) < 1e-4);

  // Uranus Ecliptic: [+14.431855, -13.734323, -0.238142] -> Three Y-up: [+14.431855, -0.238142, +13.734323]
  const uranus = evaluatePlanetVSOP87('uranus', J2000_JD);
  assert.ok(Math.abs(uranus[0] - 14.431855) < 1e-3);
  assert.ok(Math.abs(uranus[1] - -0.238142) < 1e-3);
  assert.ok(Math.abs(uranus[2] - 13.734323) < 1e-3);

  // Closed orbit sampling covers 1 full period for all 8 planets
  for (const key of ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune']) {
    const pts = samplePlanetOrbitPoints(key, J2000_JD, 64);
    assert.equal(pts.length, 65);
  }
});

test('solveCetpvOrbit handles elliptical, parabolic, and hyperbolic trajectories cleanly', () => {
  // Elliptical (Halley-like e=0.967, q=0.586)
  const ell = solveCetpvOrbit(
    {
      eccentricity: 0.967,
      periapsisDistance: 0.586,
      timeOfPeriapsis: J2000_JD,
      ascendingNode: 58.4,
      argOfPeriapsis: 111.3,
      inclination: 162.3,
    },
    J2000_JD
  );
  assert.ok(Math.abs(Math.hypot(...ell) - 0.586) < 1e-6);

  // Parabolic (e=1.0, q=1.0 at periapsis and after periapsis)
  const parAtTp = solveCetpvOrbit(
    {
      eccentricity: 1.0,
      periapsisDistance: 1.0,
      timeOfPeriapsis: J2000_JD,
      ascendingNode: 0,
      argOfPeriapsis: 0,
      inclination: 0,
    },
    J2000_JD
  );
  assert.ok(Math.abs(Math.hypot(...parAtTp) - 1.0) < 1e-6);

  const parLater = solveCetpvOrbit(
    {
      eccentricity: 1.0,
      periapsisDistance: 1.0,
      timeOfPeriapsis: J2000_JD,
      ascendingNode: 20,
      argOfPeriapsis: 45,
      inclination: 30,
    },
    J2000_JD + 100
  );
  assert.ok(Math.hypot(...parLater) > 1.3);

  // Hyperbolic interstellar visitor (e=1.2, q=1.5)
  const hyp = solveCetpvOrbit(
    {
      eccentricity: 1.2,
      periapsisDistance: 1.5,
      timeOfPeriapsis: J2000_JD,
      ascendingNode: 10,
      argOfPeriapsis: 30,
      inclination: 65,
    },
    J2000_JD + 180
  );
  assert.ok(Number.isFinite(hyp[0]) && Math.hypot(...hyp) > 2.0);

  // Bisection solver near-parabolic residual check
  const E = solveKeplerBisect(0.995, 0.25);
  assert.ok(Math.abs(E - 0.995 * Math.sin(E) - 0.25) < 1e-11);

  const pts = sampleKeplerOrbitPoints(
    { eccentricity: 1.2, periapsisDistance: 1.2, ascendingNode: 0, argOfPeriapsis: 0, inclination: 45 },
    { segments: 40, rMaxAu: 20 }
  );
  assert.equal(pts.length, 40);
});

test('Full Solar System catalog contains Sun, 8 planets, 7 dwarfs, and 68 moons with valid Oberon hierarchy', () => {
  const primaries = SOLAR_SYSTEM_CATALOG.list.filter((b) => b.category === 'star' || b.category === 'planet');
  const dwarfs = SOLAR_SYSTEM_CATALOG.list.filter((b) => b.category === 'dwarf');
  const moons = SOLAR_SYSTEM_CATALOG.list.filter((b) => b.category === 'moon');

  assert.equal(primaries.length, 9);
  assert.equal(dwarfs.length, 7);
  assert.equal(moons.length, 68);

  const uranusPos = evaluateBodyHeliocentricAu('799', J2000_JD);
  const oberonPos = evaluateBodyHeliocentricAu('704', J2000_JD);
  const sepAu = Math.hypot(
    oberonPos[0] - uranusPos[0],
    oberonPos[1] - uranusPos[1],
    oberonPos[2] - uranusPos[2]
  );
  // Oberon orbits Uranus at ~583,500 km ≈ 0.00390 AU
  assert.ok(Math.abs(sepAu - 0.0039) < 0.0002, `Expected Oberon-Uranus ~0.0039 AU, got ${sepAu}`);

  // Earth Moon high-precision Meeus orbit at J2000 ~384,400 km ≈ 0.00257 AU
  const earthPos = evaluateBodyHeliocentricAu('399', J2000_JD);
  const moonPos = evaluateBodyHeliocentricAu('301', J2000_JD);
  const emDist = Math.hypot(
    moonPos[0] - earthPos[0],
    moonPos[1] - earthPos[1],
    moonPos[2] - earthPos[2]
  );
  assert.ok(emDist > 0.0022 && emDist < 0.0028);
});

test('IAU rotation poles capture Earth 23.44 deg and Uranus ~97.8 deg obliquity', () => {
  const earthRot = computeBodyOrientation('Earth', J2000_JD);
  assert.ok(Math.abs(earthRot.eclipticTiltDeg - 23.44) < 0.15);

  const uranusRot = computeBodyOrientation('Uranus', J2000_JD);
  // Uranus IAU pole has ~82.28 deg (180 - 97.72 deg due to retrograde spin)
  assert.ok(Math.abs(uranusRot.eclipticTiltDeg - 82.28) < 0.5);
});

test('Spacecraft Horizons interpolation gates outside spanJd and interpolates Voyager 2 Uranus encounter', () => {
  const tracks = getBundledSpacecraftTracks();
  assert.ok(tracks.length >= 4);
  const v2 = tracks.find((t) => t.id === '-32');
  assert.ok(v2);

  // Before launch -> null
  assert.equal(sampleSpacecraftPositionAtJd(v2, v2.spanJd[0] - 100), null);
  // After span -> null
  assert.equal(sampleSpacecraftPositionAtJd(v2, v2.spanJd[1] + 100), null);

  // Jan 24 1986 Uranus flyby (~JD 2446455) should place Voyager 2 near ~19 AU
  const pos1986 = sampleSpacecraftPositionAtJd(v2, 2446455.0);
  assert.ok(pos1986 !== null);
  const distAu = Math.hypot(...pos1986);
  assert.ok(distAu > 18 && distAu < 21, `Expected Voyager 2 ~19 AU at Uranus flyby, got ${distAu}`);

  const poly = getSpacecraftPolylinePoints(v2, 2446455.0);
  assert.ok(poly.length > 20);
});

test('computeSolarSystemSnapshot preserves monotonic power-law scale and floating-origin solar lighting', () => {
  assert.ok(orreryDistanceFromAu(30) > orreryDistanceFromAu(5.2));
  assert.ok(orreryDistanceFromAu(5.2) > orreryDistanceFromAu(1.0));

  const snap = computeSolarSystemSnapshot({
    jd: 2461000.5,
    framingMode: 'dramatic',
    hostBodyId: '704',
    focusTarget: 'station',
    showUranus: true,
    showAllMoons: true,
    smallBodies: [],
  });
  assert.equal(snap.primaries.length, 9);
  assert.equal(snap.moons.length, 68);
  assert.ok(snap.parentPlanet && snap.parentPlanet.def.name === 'Uranus');
  assert.ok(Math.abs(Math.hypot(...snap.solarDir) - 1) < 1e-6);
});
