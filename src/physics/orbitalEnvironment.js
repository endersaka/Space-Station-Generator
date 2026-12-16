/**
 * @fileoverview Pure astronomical constants and 3D orbital geometry solver for
 * Oberon orbit (761.4 km radius, 13.463-day synchronous tidal lock) and Uranus
 * (25,559 km radius, 583,500 km semi-major axis, 97.77 deg axial tilt).
 */

/** @typedef {import('../types/stationTypes.js').FramingMode} FramingMode */
/** @typedef {import('../types/stationTypes.js').OrbitalConfig} OrbitalConfig */

/** Physical constants for the Uranian outer moon system. */
export const ORBITAL_CONSTANTS = Object.freeze({
  oberonRadiusKm: 761.4,
  uranusRadiusKm: 25559,
  oberonOrbitDistanceKm: 583500,
  oberonOrbitalPeriodDays: 13.463,
  uranusAxialTiltDeg: 97.77,
  stationAltitudeKm: 300,
  uranusRingInnerFactor: 1.52,
  uranusRingOuterFactor: 2.02,
});

/**
 * @typedef {[number, number, number]} Vec3Tuple
 */

/**
 * Normalize a 3D tuple into a unit vector.
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @returns {Vec3Tuple}
 */
export function normalizeVec3(x, y, z) {
  const len = Math.hypot(x, y, z);
  if (len < 1e-12) return [0, 0, 1];
  return [x / len, y / len, z / len];
}

/**
 * Cross product of two 3D vectors.
 * @param {Vec3Tuple} a
 * @param {Vec3Tuple} b
 * @returns {Vec3Tuple}
 */
export function crossVec3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

/**
 * Dot product of two 3D vectors.
 * @param {Vec3Tuple} a
 * @param {Vec3Tuple} b
 * @returns {number}
 */
export function dotVec3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

/**
 * Wrap any angle in degrees into [0, 360).
 * @param {number} deg
 * @returns {number}
 */
export function normalizeAngleDeg(deg) {
  if (!Number.isFinite(deg)) return 0;
  return ((deg % 360) + 360) % 360;
}

/**
 * Compute the solar unit vector from the user's sunAngleDeg slider [0, 360).
 * Combines horizontal solar azimuth with a subtle ecliptic elevation so craters
 * along Oberon's limb and Uranus's tilted ring plane receive dramatic relief.
 * @param {number} sunAngleDeg
 * @returns {Vec3Tuple}
 */
export function computeSolarDirection(sunAngleDeg) {
  const rad = (normalizeAngleDeg(sunAngleDeg) * Math.PI) / 180;
  // Slight 18-degree ecliptic elevation keeps dramatic terminator shadows across station & Oberon
  const elev = (18 * Math.PI) / 180;
  const cosElev = Math.cos(elev);
  return normalizeVec3(Math.cos(rad) * cosElev, Math.sin(elev), -Math.sin(rad) * cosElev);
}

/**
 * Compute the orthonormal Uranian equatorial orbital plane basis tilted 97.77 degrees
 * from the ecliptic reference plane.
 * - `orbitNormal` is Uranus's north pole (and Oberon's synchronous spin axis).
 * - `orbitRight` and `orbitForward` span Oberon's orbital plane and Uranus's ring plane.
 * @returns {{ orbitNormal: Vec3Tuple, orbitRight: Vec3Tuple, orbitForward: Vec3Tuple }}
 */
export function getUranianOrbitalBasis() {
  const tiltRad = (ORBITAL_CONSTANTS.uranusAxialTiltDeg * Math.PI) / 180;
  const nodeYawRad = (52 * Math.PI) / 180;
  const uranusPoleYawRad = (70 * Math.PI) / 180;

  // Tilted orbital plane pole (~97.77 deg from +Y ecliptic north)
  const orbitNormal = normalizeVec3(
    -Math.sin(tiltRad) * Math.cos(nodeYawRad),
    Math.cos(tiltRad),
    Math.sin(tiltRad) * Math.sin(nodeYawRad)
  );

  // Uranus rotational/ring pole (exact 97.77 deg axial tilt, offset 18 deg in yaw so rings show a crisp ellipse)
  const uranusPole = normalizeVec3(
    -Math.sin(tiltRad) * Math.cos(uranusPoleYawRad),
    Math.cos(tiltRad),
    Math.sin(tiltRad) * Math.sin(uranusPoleYawRad)
  );

  const eclipticUp = /** @type {Vec3Tuple} */ ([0, 1, 0]);
  const rawRight = crossVec3(eclipticUp, orbitNormal);
  const orbitRight = normalizeVec3(rawRight[0], rawRight[1], rawRight[2]);
  const rawForward = crossVec3(orbitNormal, orbitRight);
  const orbitForward = normalizeVec3(rawForward[0], rawForward[1], rawForward[2]);

  return { orbitNormal, uranusPole, orbitRight, orbitForward };
}

/**
 * Compute Oberon and Uranus positions, radii, tidal-lock basis vectors, and apparent angular
 * diameters for either 'dramatic' (sci-fi comic framing) or 'true-scale' orbital proportions.
 *
 * The rotating station sits at scene origin (0, 0, 0). Both scale modes preserve generous
 * clearance between the station and Oberon's surface so the station never clips.
 *
 * @param {Pick<OrbitalConfig, 'framingMode' | 'orbitalPhaseDeg'>} orbital
 */
export function computeOrbitalPose(orbital) {
  const framingMode = orbital.framingMode === 'true-scale' ? 'true-scale' : 'dramatic';
  const phaseDeg = normalizeAngleDeg(orbital.orbitalPhaseDeg);

  // Phase offset places default 42 deg cleanly in upper-left background sky above Oberon's horizon
  const phaseRad = ((phaseDeg + 140) * Math.PI) / 180;
  const { orbitNormal, uranusPole, orbitRight, orbitForward } = getUranianOrbitalBasis();

  // Unit vector pointing from Oberon/station toward Uranus in the 97.77-deg orbital plane
  const cosP = Math.cos(phaseRad);
  const sinP = Math.sin(phaseRad);
  const uranusDir = normalizeVec3(
    orbitRight[0] * cosP + orbitForward[0] * sinP,
    orbitRight[1] * cosP + orbitForward[1] * sinP,
    orbitRight[2] * cosP + orbitForward[2] * sinP
  );

  // Oberon always sits safely below & behind the station origin with subtle orbital sweep
  const oberonDir = normalizeVec3(
    -0.32 + 0.08 * Math.cos(phaseRad),
    -0.86,
    -0.39 + 0.08 * Math.sin(phaseRad)
  );

  let oberonRadius = 660;
  let oberonDistance = 1080;
  let uranusRadius = 1120;
  let uranusDistance = 8800;

  if (framingMode === 'true-scale') {
    const oberonRatio =
      ORBITAL_CONSTANTS.oberonRadiusKm /
      (ORBITAL_CONSTANTS.oberonRadiusKm + ORBITAL_CONSTANTS.stationAltitudeKm);
    oberonDistance = 2400;
    oberonRadius = oberonDistance * oberonRatio;

    const uranusRatio =
      ORBITAL_CONSTANTS.uranusRadiusKm / ORBITAL_CONSTANTS.oberonOrbitDistanceKm;
    uranusDistance = 14500;
    uranusRadius = uranusDistance * uranusRatio;
  }

  /** @type {Vec3Tuple} */
  const oberonCenter = [
    oberonDir[0] * oberonDistance,
    oberonDir[1] * oberonDistance,
    oberonDir[2] * oberonDistance,
  ];

  // Place Uranus at uranusDistance along uranusDir (station's 300 km Oberon altitude is <0.1% of 583,500 km)
  /** @type {Vec3Tuple} */
  const uranusCenter = [
    uranusDir[0] * uranusDistance,
    uranusDir[1] * uranusDistance,
    uranusDir[2] * uranusDistance,
  ];

  // Tidal lock orthonormal basis for Oberon:
  // +Z (sub-Uranian hemisphere) ALWAYS points directly toward Uranus along uranusDir,
  // +Y aligns with orbitNormal (synchronous spin axis).
  const rawOberonX = crossVec3(orbitNormal, uranusDir);
  const oberonBasisX = normalizeVec3(rawOberonX[0], rawOberonX[1], rawOberonX[2]);
  const oberonBasisY = orbitNormal;
  const oberonBasisZ = uranusDir;

  const oberonAngularDeg =
    2 * (Math.asin(Math.min(1, oberonRadius / oberonDistance)) * 180) / Math.PI;
  const distToUranus = Math.hypot(uranusCenter[0], uranusCenter[1], uranusCenter[2]);
  const uranusAngularDeg =
    2 * (Math.asin(Math.min(1, uranusRadius / Math.max(1, distToUranus))) * 180) / Math.PI;

  return {
    framingMode,
    phaseDeg,
    oberonRadius,
    oberonDistance,
    oberonDir,
    oberonCenter,
    oberonAngularDeg,
    uranusRadius,
    uranusDistance,
    uranusDir,
    uranusCenter,
    uranusAngularDeg,
    orbitNormal,
    uranusPole,
    oberonBasisX,
    oberonBasisY,
    oberonBasisZ,
  };
}
