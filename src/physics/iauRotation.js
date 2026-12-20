/**
 * @fileoverview IAU WGCCRE rotational poles and prime meridians for the Sun, all 8 planets,
 * and major moons, plus uniform-rotation fallback for all minor moons/asteroids.
 * Pole right ascension / declination (ICRF Equatorial) are transformed cleanly into
 * J2000 Ecliptic Three.js Y-up coordinates.
 * Ported from Apache-2.0 nasapsg/orbits (IAURotation / UniformRotation).
 */

import { J2000_JD } from './julianDate.js';

const DEG_TO_RAD = Math.PI / 180.0;
const RAD_TO_DEG = 180.0 / Math.PI;
const ECLIPTIC_OBLIQUITY_RAD = 23.4392911 * DEG_TO_RAD;
const COS_EPS = Math.cos(ECLIPTIC_OBLIQUITY_RAD);
const SIN_EPS = Math.sin(ECLIPTIC_OBLIQUITY_RAD);

const dsin = (deg) => Math.sin(deg * DEG_TO_RAD);
const dcos = (deg) => Math.cos(deg * DEG_TO_RAD);

/**
 * Clamp centuries term as in JPL IAURotation.
 * @param {number} t
 * @returns {number}
 */
function clampCenturies(t) {
  return Math.max(-50, Math.min(50, t));
}

/**
 * Convert ICRF Equatorial (RA, Dec in degrees) into a Three.js Y-up J2000 Ecliptic unit vector.
 * @param {number} raDeg
 * @param {number} decDeg
 * @returns {[number, number, number]}
 */
export function icrfRaDecToEclipticThreeYUp(raDeg, decDeg) {
  const ra = raDeg * DEG_TO_RAD;
  const dec = decDeg * DEG_TO_RAD;
  const cosDec = Math.cos(dec);

  const xEq = cosDec * Math.cos(ra);
  const yEq = cosDec * Math.sin(ra);
  const zEq = Math.sin(dec);

  const xEcl = xEq;
  const yEcl = COS_EPS * yEq + SIN_EPS * zEq;
  const zEcl = -SIN_EPS * yEq + COS_EPS * zEq;

  const three = [xEcl, zEcl, -yEcl];
  const len = Math.hypot(three[0], three[1], three[2]) || 1;
  return [three[0] / len, three[1] / len, three[2] / len];
}

function jovianMoonArgs(t) {
  return [
    0,
    73.32 + 91472.9 * t,
    24.62 + 45137.2 * t,
    283.9 + 4850.7 * t,
    355.8 + 1191.3 * t,
    119.9 + 262.1 * t,
    229.8 + 64.3 * t,
    352.25 + 2382.6 * t,
    113.35 + 6070.0 * t,
  ];
}

const IAU_MODELS = {
  sun: (d) => ({ ra: 286.13, dec: 63.87, meridian: 84.176 + 14.1844 * d }),
  mercury: (d, t) => {
    const M1 = 174.791086 + 4.092335 * d;
    const M2 = 349.582171 + 8.18467 * d;
    const M3 = 164.373257 + 12.277005 * d;
    const M4 = 339.164343 + 16.36934 * d;
    const M5 = 153.955429 + 20.461675 * d;
    return {
      ra: 281.0097 - 0.0328 * t,
      dec: 61.4143 - 0.0049 * t,
      meridian:
        329.5469 +
        6.1385025 * d +
        0.00993822 * dsin(M1) -
        0.00104581 * dsin(M2) -
        0.0001028 * dsin(M3) -
        0.00002364 * dsin(M4) -
        0.00000532 * dsin(M5),
    };
  },
  venus: (d) => ({ ra: 272.76, dec: 67.16, meridian: 160.2 - 1.4813688 * d }),
  earth: (d, t) => ({
    ra: 0.0 - 0.641 * t,
    dec: 90.0 - 0.557 * t,
    meridian: 190.147 + 360.9856235 * d,
  }),
  moon: (d, t) => {
    const E = [
      0,
      125.045 - 0.0529921 * d,
      250.089 - 0.1059842 * d,
      260.008 + 13.012009 * d,
      176.625 + 13.3407154 * d,
      357.529 + 0.9856993 * d,
      311.589 + 26.4057084 * d,
      134.963 + 13.064993 * d,
      276.617 + 0.3287146 * d,
      34.226 + 1.7484877 * d,
      15.134 - 0.1589763 * d,
      119.743 + 0.0036096 * d,
      239.961 + 0.1643573 * d,
      25.053 + 12.9590088 * d,
    ];
    return {
      ra:
        269.9949 +
        0.0013 * t -
        3.8787 * dsin(E[1]) -
        0.1204 * dsin(E[2]) +
        0.07 * dsin(E[3]) -
        0.0172 * dsin(E[4]) +
        0.0072 * dsin(E[6]) -
        0.0052 * dsin(E[10]) +
        0.0043 * dsin(E[13]),
      dec:
        66.5392 +
        0.013 * t +
        1.5419 * dcos(E[1]) +
        0.0239 * dcos(E[2]) -
        0.0278 * dcos(E[3]) +
        0.0068 * dcos(E[4]) -
        0.0029 * dcos(E[6]) +
        0.0009 * dcos(E[7]) +
        0.0008 * dcos(E[10]) -
        0.0009 * dcos(E[13]),
      meridian:
        38.3213 +
        13.17635815 * d -
        1.4e-12 * d * d +
        3.561 * dsin(E[1]) +
        0.1208 * dsin(E[2]) -
        0.0642 * dsin(E[3]) +
        0.0158 * dsin(E[4]) +
        0.0252 * dsin(E[5]) -
        0.0066 * dsin(E[6]) -
        0.0047 * dsin(E[7]) -
        0.0046 * dsin(E[8]) +
        0.0028 * dsin(E[9]) +
        0.0052 * dsin(E[10]) +
        0.004 * dsin(E[11]) +
        0.0019 * dsin(E[12]) -
        0.0044 * dsin(E[13]) -
        90,
    };
  },
  mars: (d, t) => ({
    ra: 317.68143 - 0.1061 * t,
    dec: 52.8865 - 0.0609 * t,
    meridian: 176.63 + 350.89198226 * d,
  }),
  jupiter: (d, t) => {
    const Ja = 99.360714 + 4850.4046 * t;
    const Jb = 175.895369 + 1191.9605 * t;
    const Jc = 300.323162 + 262.5475 * t;
    const Jd = 114.012305 + 6070.2476 * t;
    const Je = 49.511251 + 64.3 * t;
    return {
      ra:
        268.056595 -
        0.006499 * t +
        0.000117 * dsin(Ja) +
        0.000938 * dsin(Jb) +
        0.001432 * dsin(Jc) +
        0.00003 * dsin(Jd) +
        0.00215 * dsin(Je),
      dec:
        64.495303 +
        0.002413 * t +
        0.00005 * dcos(Ja) +
        0.000404 * dcos(Jb) +
        0.000617 * dcos(Jc) -
        0.000013 * dcos(Jd) +
        0.000926 * dcos(Je),
      meridian: 284.95 + 870.536 * d,
    };
  },
  io: (d, t) => {
    const J = jovianMoonArgs(t);
    return {
      ra: 268.05 - 0.009 * t + 0.094 * dsin(J[3]) + 0.024 * dsin(J[4]),
      dec: 64.5 + 0.003 * t + 0.04 * dcos(J[3]) + 0.011 * dcos(J[4]),
      meridian: 200.39 + 203.4889538 * d - 0.085 * dsin(J[3]) - 0.022 * dsin(J[4]),
    };
  },
  europa: (d, t) => {
    const J = jovianMoonArgs(t);
    return {
      ra:
        268.08 -
        0.009 * t +
        1.086 * dsin(J[4]) +
        0.06 * dsin(J[5]) +
        0.015 * dsin(J[6]) +
        0.009 * dsin(J[7]),
      dec:
        64.51 +
        0.003 * t +
        0.468 * dcos(J[4]) +
        0.026 * dcos(J[5]) +
        0.007 * dcos(J[6]) +
        0.002 * dcos(J[7]),
      meridian:
        36.022 +
        101.3747235 * d -
        0.98 * dsin(J[4]) -
        0.054 * dsin(J[5]) -
        0.014 * dsin(J[6]) -
        0.008 * dsin(J[7]),
    };
  },
  ganymede: (d, t) => {
    const J = jovianMoonArgs(t);
    return {
      ra: 268.2 - 0.009 * t - 0.037 * dsin(J[4]) + 0.431 * dsin(J[5]) + 0.091 * dsin(J[6]),
      dec: 64.57 + 0.003 * t - 0.016 * dcos(J[4]) + 0.186 * dcos(J[5]) + 0.039 * dcos(J[6]),
      meridian:
        44.064 + 50.3176081 * d + 0.033 * dsin(J[4]) - 0.389 * dsin(J[5]) - 0.082 * dsin(J[6]),
    };
  },
  callisto: (d, t) => {
    const J = jovianMoonArgs(t);
    return {
      ra: 268.72 - 0.009 * t - 0.068 * dsin(J[5]) + 0.59 * dsin(J[6]) + 0.01 * dsin(J[8]),
      dec: 64.83 + 0.003 * t - 0.029 * dcos(J[5]) + 0.254 * dcos(J[6]) - 0.004 * dcos(J[8]),
      meridian:
        259.51 + 21.5710715 * d + 0.061 * dsin(J[5]) - 0.533 * dsin(J[6]) - 0.009 * dsin(J[8]),
    };
  },
  saturn: (d, t) => ({
    ra: 40.589 - 0.036 * t,
    dec: 83.537 - 0.004 * t,
    meridian: 38.9 + 810.7939024 * d,
  }),
  titan: (d) => ({
    ra: 39.4827,
    dec: 83.4279,
    meridian: 186.5855 + 22.5769768 * d,
  }),
  uranus: (d) => ({
    ra: 257.311,
    dec: -15.175,
    meridian: 203.81 - 501.1600928 * d,
  }),
  neptune: (d, t) => {
    const N = 357.85 + 52.316 * t;
    return {
      ra: 299.36 + 0.7 * dsin(N),
      dec: 43.46 - 0.51 * dcos(N),
      meridian: 253.18 + 536.3128492 * d - 0.48 * dsin(N),
    };
  },
};

/**
 * Compute rotational north pole vector (Three.js Y-up J2000 Ecliptic) and meridian spin (deg)
 * for any IAU body name or fallback uniform rotation descriptor from solarSystemBodies.json.
 *
 * @param {string} bodyName
 * @param {number} jd
 * @param {{ period?: number, meridianAngle?: number, ascendingNode?: number, inclination?: number } | null} [uniformRot]
 * @returns {{ poleDir: [number, number, number], meridianDeg: number, eclipticTiltDeg: number }}
 */
export function computeBodyOrientation(bodyName, jd, uniformRot = null) {
  const key = String(bodyName || '').toLowerCase();
  const model = IAU_MODELS[key];

  if (model) {
    const d = jd - J2000_JD;
    const t = clampCenturies(d / 36525.0);
    const { ra, dec, meridian } = model(d, t);
    const poleDir = icrfRaDecToEclipticThreeYUp(ra, dec);
    const meridianDeg = ((meridian % 360) + 360) % 360;
    const eclipticTiltDeg = Math.acos(Math.max(-1, Math.min(1, poleDir[1]))) * RAD_TO_DEG;
    return { poleDir, meridianDeg, eclipticTiltDeg };
  }

  if (uniformRot && Number.isFinite(uniformRot.inclination)) {
    const asc = (uniformRot.ascendingNode || 0) * DEG_TO_RAD;
    const inc = (uniformRot.inclination || 0) * DEG_TO_RAD;
    // Normal vector of rotated Y axis around RotZ(asc)*RotX(inc) in ecliptic -> Three Y-up
    const nx = Math.sin(asc) * Math.sin(inc);
    const ny = -Math.cos(asc) * Math.sin(inc);
    const nz = Math.cos(inc);
    const len = Math.hypot(nx, ny, nz) || 1;
    const poleDir = /** @type {[number, number, number]} */ ([nx / len, nz / len, -ny / len]);

    const periodDays = (uniformRot.period || 24) / 24.0;
    const rotFrac = ((jd - J2000_JD) / periodDays) % 1;
    const meridianDeg = (((rotFrac * 360 + (uniformRot.meridianAngle || 0)) % 360) + 360) % 360;
    const eclipticTiltDeg = Math.acos(Math.max(-1, Math.min(1, poleDir[1]))) * RAD_TO_DEG;
    return { poleDir, meridianDeg, eclipticTiltDeg };
  }

  return {
    poleDir: [0, 1, 0],
    meridianDeg: 0,
    eclipticTiltDeg: 0,
  };
}
