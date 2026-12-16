import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COMFORT_LIMITS,
  GRAVITY_EARTH,
  createDefaultConfig,
  randomizeStationConfig,
  sanitizeConfig,
  serializeStationConfig,
  solveStationPhysics,
} from './stationPhysics.js';

test('default configuration yields ~1.0g within optimal comfort RPM', () => {
  const cfg = createDefaultConfig();
  const res = solveStationPhysics(cfg);

  assert.equal(res.clamped, false);
  assert.equal(res.comfortStatus, 'optimal');
  assert.ok(Math.abs(res.gravityG - 1.0) < 1e-4);
  assert.ok(Math.abs(res.gravityMs2 - GRAVITY_EARTH) < 1e-3);
  assert.ok(res.rpm > 1.9 && res.rpm < 2.1);

  const expectedV = res.angularVelocityRadS * res.effectiveRadiusM;
  assert.ok(Math.abs(res.tangentialVelocityMs - expectedV) < 1e-6);
});

test('clamps RPM to 4.0 when radius is too small for target gravity', () => {
  const cfg = {
    ...createDefaultConfig(),
    ringRadiusM: 35,
    targetGravityG: 1.0,
  };
  const res = solveStationPhysics(cfg);

  assert.equal(res.clamped, true);
  assert.equal(res.comfortStatus, 'clamped');
  assert.equal(res.effectiveRadiusM, 35);
  assert.equal(res.rpm, COMFORT_LIMITS.maxRpm);
  assert.ok(res.gravityG < 0.7 && res.gravityG > 0.55);
  assert.match(res.clampReason, /4\.00 RPM/);
});

test('target gravity above comfort ceiling is clamped to maxGravityG', () => {
  const cfg = {
    ...createDefaultConfig(),
    ringRadiusM: 250,
    targetGravityG: 1.8,
  };
  const res = solveStationPhysics(cfg);

  assert.equal(res.clamped, true);
  assert.ok(Math.abs(res.gravityG - COMFORT_LIMITS.maxGravityG) < 1e-3);
  assert.match(res.clampReason, /1\.20 g/);
});

test('elevated spin between 2.5 and 4.0 RPM reports caution status without clamping', () => {
  const cfg = {
    ...createDefaultConfig(),
    ringRadiusM: 100,
    targetGravityG: 1.0,
  };
  const res = solveStationPhysics(cfg);

  assert.equal(res.clamped, false);
  assert.equal(res.comfortStatus, 'caution');
  assert.ok(res.rpm > 2.5 && res.rpm < 4.0);
});

test('randomizeStationConfig produces valid comfort-compliant ring and central axis settings', () => {
  const base = createDefaultConfig();
  let seed = 0.13;
  const deterministicRng = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };

  for (let i = 0; i < 20; i++) {
    const randomized = randomizeStationConfig(base, deterministicRng);
    const solved = solveStationPhysics(randomized);
    assert.ok(['square', 'rectangular', 'circular'].includes(randomized.crossSectionShape));
    assert.ok(['both', 'positive', 'negative'].includes(randomized.centralAxis.direction));
    assert.ok(['square', 'rectangular', 'circular'].includes(randomized.centralAxis.shape));
    assert.ok(
      randomized.centralAxis.lengthM >= COMFORT_LIMITS.minAxisLengthM &&
        randomized.centralAxis.lengthM <= COMFORT_LIMITS.maxAxisLengthM
    );
    assert.equal(typeof randomized.dockingBays.dorsal.enabled, 'boolean');
    assert.equal(typeof randomized.dockingBays.ventral.enabled, 'boolean');
    assert.ok(['square', 'rectangular', 'circular'].includes(randomized.dockingBays.dorsal.shape));
    assert.ok(['square', 'rectangular', 'circular'].includes(randomized.dockingBays.ventral.shape));
    assert.ok(solved.rpm <= COMFORT_LIMITS.maxRpm + 1e-6);
    assert.ok(solved.gravityG >= COMFORT_LIMITS.minGravityG - 1e-6);
    assert.ok(solved.gravityG <= COMFORT_LIMITS.maxGravityG + 1e-6);
  }
});

test('serializeStationConfig outputs valid JSON with ring, centralAxis, and independent dockingBays', () => {
  const cfg = createDefaultConfig();
  cfg.crossSectionShape = 'square';
  cfg.centralAxis.direction = 'positive';
  cfg.centralAxis.shape = 'rectangular';
  cfg.dockingBays.dorsal.enabled = true;
  cfg.dockingBays.dorsal.shape = 'circular';
  cfg.dockingBays.dorsal.lengthM = 34;
  cfg.dockingBays.ventral.enabled = false;
  cfg.dockingBays.ventral.shape = 'square';
  cfg.dockingBays.ventral.lengthM = 42;

  const physics = solveStationPhysics(cfg);
  const parsed = JSON.parse(serializeStationConfig(cfg, physics));

  assert.equal(parsed.configuration.crossSection.shape, 'square');
  assert.equal(parsed.configuration.crossSection.edgeLengthMeters, cfg.dimensions.squareEdgeM);
  assert.equal(parsed.configuration.centralAxis.direction, 'positive');
  assert.equal(parsed.configuration.centralAxis.crossSection.shape, 'rectangular');
  assert.equal(parsed.configuration.dockingBays.dorsal.enabled, true);
  assert.equal(parsed.configuration.dockingBays.dorsal.lengthMeters, 34);
  assert.equal(parsed.configuration.dockingBays.dorsal.crossSection.shape, 'circular');
  assert.equal(parsed.configuration.dockingBays.ventral.enabled, false);
  assert.equal(parsed.configuration.dockingBays.ventral.lengthMeters, 42);
  assert.equal(parsed.configuration.dockingBays.ventral.crossSection.shape, 'square');
  assert.equal(parsed.telemetry.rpm, Number(physics.rpm.toFixed(3)));
});

test('docking bays are independently configurable and clamped to dimension bounds', () => {
  const cfg = createDefaultConfig();
  cfg.dockingBays.dorsal.enabled = false;
  cfg.dockingBays.dorsal.lengthM = 200;
  cfg.dockingBays.dorsal.dimensions.rectWidthM = 2;
  cfg.dockingBays.ventral.enabled = true;
  cfg.dockingBays.ventral.shape = 'square';
  cfg.dockingBays.ventral.dimensions.squareEdgeM = 35;

  const clean = sanitizeConfig(cfg);
  assert.equal(clean.dockingBays.dorsal.enabled, false);
  assert.equal(clean.dockingBays.dorsal.lengthM, COMFORT_LIMITS.maxBayLengthM);
  assert.equal(clean.dockingBays.dorsal.dimensions.rectWidthM, COMFORT_LIMITS.minBaySectionM);
  assert.equal(clean.dockingBays.ventral.enabled, true);
  assert.equal(clean.dockingBays.ventral.shape, 'square');
  assert.equal(clean.dockingBays.ventral.dimensions.squareEdgeM, 35);
});

test('detailLevel defaults to high, sanitizes invalid values, preserves on randomize, and serializes', () => {
  const cfg = createDefaultConfig();
  assert.equal(cfg.detailLevel, 'high');

  const invalid = sanitizeConfig(/** @type {any} */ ({ ...cfg, detailLevel: 'ultra' }));
  assert.equal(invalid.detailLevel, 'high');

  const med = sanitizeConfig({ ...cfg, detailLevel: 'medium' });
  assert.equal(med.detailLevel, 'medium');

  const randomized = randomizeStationConfig(med, () => 0.42);
  assert.equal(randomized.detailLevel, 'medium');

  const parsed = JSON.parse(serializeStationConfig(med, solveStationPhysics(med)));
  assert.equal(parsed.configuration.detailLevel, 'medium');
});

test('computes habitableVolumeM3 and maxSustainableCrew responsive to station geometry', () => {
  const base = createDefaultConfig();
  const baseRes = solveStationPhysics(base);
  assert.ok(baseRes.habitableVolumeM3 > 50000);
  assert.equal(baseRes.maxSustainableCrew, Math.floor(baseRes.habitableVolumeM3 / 200));

  const larger = {
    ...base,
    ringRadiusM: 350,
    dimensions: { ...base.dimensions, rectWidthM: 28, rectHeightM: 20 },
  };
  const largerRes = solveStationPhysics(larger);
  assert.ok(largerRes.habitableVolumeM3 > baseRes.habitableVolumeM3);
  assert.ok(largerRes.maxSustainableCrew > baseRes.maxSustainableCrew);

  const noBays = {
    ...base,
    dockingBays: {
      dorsal: { ...base.dockingBays.dorsal, enabled: false },
      ventral: { ...base.dockingBays.ventral, enabled: false },
    },
  };
  const noBaysRes = solveStationPhysics(noBays);
  assert.ok(noBaysRes.habitableVolumeM3 < baseRes.habitableVolumeM3);

  const exported = JSON.parse(serializeStationConfig(base, baseRes));
  assert.equal(exported.telemetry.habitableVolumeM3, baseRes.habitableVolumeM3);
  assert.equal(exported.telemetry.maxSustainableCrew, baseRes.maxSustainableCrew);
});

test('orbital configuration sanitizes framingMode, angles, presets, and serializes Oberon/Uranus metadata', () => {
  const base = createDefaultConfig();
  assert.equal(base.orbital.framingMode, 'dramatic');
  assert.equal(base.orbital.showUranus, true);

  const sanitized = sanitizeConfig({
    ...base,
    cameraPreset: 'uranus',
    orbital: {
      framingMode: 'true-scale',
      showUranus: false,
      orbitalMotion: false,
      orbitalPhaseDeg: 405,
      sunAngleDeg: -30,
    },
  });

  assert.equal(sanitized.cameraPreset, 'uranus');
  assert.equal(sanitized.orbital.framingMode, 'true-scale');
  assert.equal(sanitized.orbital.showUranus, false);
  assert.equal(sanitized.orbital.orbitalMotion, false);
  assert.equal(sanitized.orbital.orbitalPhaseDeg, 45);
  assert.equal(sanitized.orbital.sunAngleDeg, 330);

  const oberonPreset = sanitizeConfig({ ...base, cameraPreset: 'oberon' });
  assert.equal(oberonPreset.cameraPreset, 'oberon');

  const exported = JSON.parse(serializeStationConfig(sanitized, solveStationPhysics(sanitized)));
  assert.equal(exported.configuration.orbitalEnvironment.primaryBody, 'Oberon');
  assert.equal(exported.configuration.orbitalEnvironment.oberonRadiusKm, 761.4);
  assert.equal(exported.configuration.orbitalEnvironment.uranusDistanceKm, 583500);
  assert.equal(exported.configuration.orbitalEnvironment.framingMode, 'true-scale');
});


