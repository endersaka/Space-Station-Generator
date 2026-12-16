import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ORBITAL_CONSTANTS,
  computeOrbitalPose,
  computeSolarDirection,
  dotVec3,
  getUranianOrbitalBasis,
} from './orbitalEnvironment.js';

test('exposes accurate physical constants for Oberon and Uranus', () => {
  assert.equal(ORBITAL_CONSTANTS.oberonRadiusKm, 761.4);
  assert.equal(ORBITAL_CONSTANTS.uranusRadiusKm, 25559);
  assert.equal(ORBITAL_CONSTANTS.oberonOrbitDistanceKm, 583500);
  assert.ok(Math.abs(ORBITAL_CONSTANTS.oberonOrbitalPeriodDays - 13.463) < 0.01);
  assert.ok(Math.abs(ORBITAL_CONSTANTS.uranusAxialTiltDeg - 97.77) < 0.05);
});

test('Uranian orbital plane reflects ~97.8 deg axial tilt', () => {
  const { orbitNormal, orbitRight, orbitForward } = getUranianOrbitalBasis();
  // Angle between ecliptic +Y (0,1,0) and orbitNormal should be 97.77 deg
  const tiltDeg = (Math.acos(orbitNormal[1]) * 180) / Math.PI;
  assert.ok(Math.abs(tiltDeg - 97.77) < 0.05);

  // Basis vectors are mutually orthogonal unit vectors
  assert.ok(Math.abs(dotVec3(orbitNormal, orbitRight)) < 1e-6);
  assert.ok(Math.abs(dotVec3(orbitNormal, orbitForward)) < 1e-6);
  assert.ok(Math.abs(dotVec3(orbitRight, orbitForward)) < 1e-6);
});

test('Oberon tidal lock keeps sub-Uranian +Z hemisphere pointed at Uranus across full orbit', () => {
  for (const phaseDeg of [0, 42, 90, 135, 180, 270, 330]) {
    const pose = computeOrbitalPose({ framingMode: 'dramatic', orbitalPhaseDeg: phaseDeg });
    const dotLock = dotVec3(pose.oberonBasisZ, pose.uranusDir);
    assert.ok(dotLock > 0.999999, `Expected tidal lock dot ~1 at ${phaseDeg} deg, got ${dotLock}`);
    assert.ok(Math.abs(dotVec3(pose.oberonBasisX, pose.oberonBasisY)) < 1e-6);
    assert.ok(Math.abs(dotVec3(pose.oberonBasisY, pose.oberonBasisZ)) < 1e-6);
  }
});

test('True Scale preserves authentic angular diameters of Oberon and Uranus without station clipping', () => {
  const pose = computeOrbitalPose({ framingMode: 'true-scale', orbitalPhaseDeg: 42 });

  // Station max radius is 50 scene units (500 m); surface clearance must far exceed 50 units
  const clearance = pose.oberonDistance - pose.oberonRadius;
  assert.ok(clearance > 400, `Expected >400u surface clearance, got ${clearance}`);

  // Uranus true angular diameter from Oberon orbit: 2 * asin(25559 / 583500) ≈ 5.02 deg
  const expectedUranusDeg =
    2 * (Math.asin(25559 / 583500) * 180) / Math.PI;
  assert.ok(Math.abs(pose.uranusAngularDeg - expectedUranusDeg) < 0.35);

  // Dramatic view enlarges Uranus clearly for comic framing
  const dramaticPose = computeOrbitalPose({ framingMode: 'dramatic', orbitalPhaseDeg: 42 });
  assert.ok(dramaticPose.uranusAngularDeg > pose.uranusAngularDeg * 2.5);
  assert.ok(dramaticPose.oberonDistance - dramaticPose.oberonRadius > 300);
});

test('computeSolarDirection returns unit vectors across 0-360 deg', () => {
  for (const deg of [0, 45, 90, 180, 270, 360, -45]) {
    const dir = computeSolarDirection(deg);
    const len = Math.hypot(dir[0], dir[1], dir[2]);
    assert.ok(Math.abs(len - 1) < 1e-6);
  }
});
