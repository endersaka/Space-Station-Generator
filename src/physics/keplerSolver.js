/**
 * @fileoverview Pure double-precision Keplerian and universal two-body (cetpv) orbital solvers.
 * Ported cleanly from Apache-2.0 nasapsg/orbits (Paul Chodas / NASA-JPL cetpv & Celestia EllipticalOrbit)
 * with an original bracketed bisection fallback for near-parabolic eccentricities.
 *
 * All output positions are [x, y, z] in AU (or normalized orbit units) mapped to Three.js Y-up:
 *   x = x_ecliptic, y = z_ecliptic (ecliptic north), z = -y_ecliptic
 */

const DEG_TO_RAD = Math.PI / 180.0;
const TWO_PI = Math.PI * 2.0;

/** Solar gravitational parameter in AU^3 / day^2 (Gaussian gravitational constant squared). */
export const MU_SUN_AU_DAY = 0.01720209895 * 0.01720209895;

/**
 * @typedef {Object} OrbitalElements
 * @property {number} [semiMajorAxis]
 * @property {number} eccentricity
 * @property {number} inclination - Inclination in degrees.
 * @property {number} ascendingNode - Longitude of ascending node (Omega) in degrees.
 * @property {number} argOfPeriapsis - Argument of periapsis (omega) in degrees.
 * @property {number} [meanAnomalyAtEpoch] - Mean anomaly at epoch in degrees.
 * @property {number} [period] - Orbital period in days.
 * @property {number} [epoch] - Reference epoch in Julian Days (defaults to 2451545.0).
 * @property {number} [derivativeOfMeanMotion]
 * @property {number} [periapsisDistance] - Periapsis distance q in AU.
 * @property {number} [apoapsisDistance] - Apoapsis distance Q in AU.
 * @property {number} [timeOfPeriapsis] - Time of periapsis passage (Tp) in Julian Days.
 * @property {number} [meanMotion] - Mean motion n in degrees/day.
 */

/**
 * Normalize an angle in radians into [0, 2*PI).
 * @param {number} rad
 * @returns {number}
 */
export function wrapRadians(rad) {
  const m = rad % TWO_PI;
  return m < 0 ? m + TWO_PI : m;
}

/**
 * Sign helper returning +1 for >= 0, -1 for < 0.
 * @param {number} x
 * @returns {number}
 */
function sign(x) {
  return x < 0 ? -1 : 1;
}

/**
 * Bracketed bisection fallback solving M = E - e * sin(E) for any 0 <= e < 1.
 * Guaranteed convergence when Newton/Laguerre steps struggle near e -> 1.
 * @param {number} ecc
 * @param {number} M - Mean anomaly in radians (-PI..PI or 0..2PI).
 * @returns {number} Eccentric anomaly E in radians.
 */
export function solveKeplerBisect(ecc, M) {
  const mNorm = ((M + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI;
  let lo = mNorm >= 0 ? 0 : -Math.PI;
  let hi = mNorm >= 0 ? Math.PI : 0;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    const fMid = mid - ecc * Math.sin(mid) - mNorm;
    if (Math.abs(fMid) < 1e-13) return mid;
    if (fMid < 0) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/**
 * Compute elliptical eccentric anomaly using Celestia/orbits regime-specific iterations + bisection fallback.
 * @param {number} ecc
 * @param {number} M - Mean anomaly in radians.
 * @returns {number}
 */
function solveEccentricAnomaly(ecc, M) {
  if (ecc === 0) return M;

  if (ecc < 0.2) {
    let x = M;
    for (let i = 0; i < 6; i++) x = M + ecc * Math.sin(x);
    return x;
  }

  if (ecc < 0.9) {
    let x = M;
    for (let i = 0; i < 8; i++) {
      x = x + (M + ecc * Math.sin(x) - x) / (1 - ecc * Math.cos(x));
    }
    if (Number.isFinite(x) && Math.abs(x - ecc * Math.sin(x) - M) < 1e-9) return x;
    return solveKeplerBisect(ecc, M);
  }

  if (ecc < 1.0) {
    let x = M + 0.85 * ecc * (Math.sin(M) >= 0 ? 1 : -1);
    for (let i = 0; i < 12; i++) {
      const s = ecc * Math.sin(x);
      const c = ecc * Math.cos(x);
      const f = x - s - M;
      const f1 = 1 - c;
      const f2 = s;
      const disc = Math.sqrt(Math.abs(16 * f1 * f1 - 20 * f * f2));
      const denom = f1 + sign(f1) * disc;
      if (Math.abs(denom) < 1e-14) break;
      x += (-5 * f) / denom;
    }
    if (Number.isFinite(x) && Math.abs(x - ecc * Math.sin(x) - M) < 1e-9) return x;
    return solveKeplerBisect(ecc, M);
  }

  if (ecc === 1.0) return M;

  let x = Math.log((2 * Math.max(1e-9, Math.abs(M))) / ecc + 1.85) * sign(M);
  for (let i = 0; i < 30; i++) {
    const s = ecc * Math.sinh(x);
    const c = ecc * Math.cosh(x);
    const f = x - s - M;
    const f1 = c - 1;
    const f2 = s;
    const disc = Math.sqrt(Math.abs(16 * f1 * f1 - 20 * f * f2));
    const denom = f1 + sign(f1) * disc;
    if (Math.abs(denom) < 1e-14) break;
    x += (-5 * f) / denom;
  }
  return x;
}

/**
 * Rotate orbital-plane coordinates (rp1, rp2) by ascendingNode (Omega), inclination (i),
 * and argOfPeriapsis (omega) into Three.js J2000 Y-up ecliptic [x, y, z].
 * @param {number} rp1 - Component along periapsis P1.
 * @param {number} rp2 - Component 90 deg ahead in orbit plane P2.
 * @param {number} ascDeg - Ascending node in degrees.
 * @param {number} incDeg - Inclination in degrees.
 * @param {number} argDeg - Argument of periapsis in degrees.
 * @returns {[number, number, number]}
 */
export function orbitalPlaneToThreeYUp(rp1, rp2, ascDeg, incDeg, argDeg) {
  const an = ascDeg * DEG_TO_RAD;
  const _in = incDeg * DEG_TO_RAD;
  const ap = argDeg * DEG_TO_RAD;

  const can = Math.cos(an);
  const san = Math.sin(an);
  const ci = Math.cos(_in);
  const si = Math.sin(_in);
  const cap = Math.cos(ap);
  const sap = Math.sin(ap);

  const p1x = can * cap - san * sap * ci;
  const p1y = san * cap + can * sap * ci;
  const p1z = sap * si;

  const p2x = -san * cap * ci - can * sap;
  const p2y = can * cap * ci - san * sap;
  const p2z = cap * si;

  const xEcl = rp1 * p1x + rp2 * p2x;
  const yEcl = rp1 * p1y + rp2 * p2y;
  const zEcl = rp1 * p1z + rp2 * p2z;

  return [xEcl, zEcl, -yEcl];
}

/**
 * Universal two-body orbit propagator (elliptical e < 1, parabolic e ~ 1 via Barker's eq.,
 * hyperbolic e > 1 via Halley-Laguerre) ported from JPL/Paul Chodas cetpv.
 *
 * @param {OrbitalElements} elements
 * @param {number} jd - Target Julian Day.
 * @param {number} [mu=MU_SUN_AU_DAY]
 * @returns {[number, number, number]} Position [x, y, z] in AU (Three.js Y-up ecliptic).
 */
export function solveCetpvOrbit(elements, jd, mu = MU_SUN_AU_DAY) {
  const e = Number(elements.eccentricity);
  let q = Number(elements.periapsisDistance);
  if (!Number.isFinite(q) && Number.isFinite(elements.semiMajorAxis)) {
    q = elements.semiMajorAxis * (1 - e);
  }
  if (!Number.isFinite(q) || q <= 0) q = 1.0;

  // Time from periapsis: tpRel = timeOfPeriapsis - jd (same sign convention as orbits/main.js)
  let timeOfPeriapsis = Number(elements.timeOfPeriapsis);
  if (!Number.isFinite(timeOfPeriapsis)) {
    const epoch = Number.isFinite(elements.epoch) ? elements.epoch : 2451545.0;
    const maDeg = Number(elements.meanAnomalyAtEpoch) || 0;
    const nDegDay =
      Number(elements.meanMotion) ||
      (Number(elements.period) > 0 ? 360 / elements.period : 0);
    timeOfPeriapsis = nDegDay !== 0 ? epoch - maDeg / nDegDay : epoch;
  }

  const tp = timeOfPeriapsis - jd;
  const ome = 1.0 - e;
  const maxni = 20;
  const tol = 1e-13;
  const thrd = 1.0 / 3.0;
  const sxth = 1.0 / 6.0;
  const c3 = 1.0 / 24.0;

  let rp1 = 0;
  let rp2 = 0;

  if (ome > 1.0e-12) {
    // Elliptical
    const a = q / ome;
    const na = Math.sqrt(mu / a);
    let ma = (-na * tp) / a;
    ma = ma % TWO_PI;
    if (ma > Math.PI) ma -= TWO_PI;
    else if (ma < -Math.PI) ma += TWO_PI;

    const ma0 = ma;
    ma = Math.abs(ma);
    const rtol = ma * tol;
    let ea;
    if (ma > 0) {
      const l = ma / e;
      const d = l * l;
      const aa = 2.0 / e - 2.0;
      const bb = Math.pow(Math.sqrt(9.0 * d + aa * aa * aa) + 3.0 * l, thrd);
      ea = (6.0 * l) / (bb * bb + aa + (aa / bb) * (aa / bb));
      let dma = 1.0;
      for (let i = 0; i < maxni; i++) {
        const esine = e * Math.sin(ea);
        if (ea > 1.25) {
          dma = ma - (ea - esine);
        } else {
          const d2 = ea * ea;
          const series =
            1.0 -
            (d2 / 20.0) *
              (1.0 -
                (d2 / 42.0) *
                  (1.0 -
                    (d2 / 72.0) *
                      (1.0 -
                        (d2 / 110.0) *
                          (1.0 -
                            (d2 / 156.0) *
                              (1.0 - (d2 / 210.0) * (1.0 - (d2 / 272.0) * (1.0 - d2 / 342.0)))))));
          dma = ma - ea * (ome + (e * d2 * series) / 6.0);
        }
        const dea = 1.0 - e * Math.cos(ea);
        ea +=
          (3.0 * dma) /
          (dea * (1.0 + Math.sqrt(Math.max(0, 4.0 + (6.0 * dma * esine) / (dea * dea)))));
        if (Math.abs(dma) < rtol) break;
      }
      if (!Number.isFinite(ea) || Math.abs(ea - e * Math.sin(ea) - ma) > 1e-8) {
        ea = solveKeplerBisect(e, ma);
      }
      if (ma0 < 0.0) ea = -ea;
    } else {
      ea = 0;
    }

    const cea = Math.cos(ea);
    const sea = Math.sin(ea);
    rp1 = a * (cea - e);
    rp2 = q * Math.sqrt((1.0 + e) / ome) * sea;
  } else if (ome < -1.0e-12) {
    // Hyperbolic
    const a = q / ome; // negative
    const na = Math.sqrt(-mu / a);
    const ma0 = (-na * tp) / a;
    const ma = Math.abs(ma0);
    const rtol = ma * tol;

    const l = ma / e;
    const d = l * l;
    const asl =
      l > 1.0e-3
        ? Math.log(l + Math.sqrt(d + 1.0))
        : l * (1.0 - d * (sxth - c3 * d));
    const aa = 2.0 - 2.0 / e;
    const bb = Math.pow(Math.sqrt(9.0 * d + aa * aa * aa) + 3.0 * l, thrd);
    let ea = (6.0 * l) / (bb * bb + aa + (aa / bb) * (aa / bb));
    ea = (ma * asl + ea) / (ma + 1.0);

    for (let i = 0; i < maxni; i++) {
      const esine = e * Math.sinh(ea);
      let dma;
      if (ea > 1.25) {
        dma = ma + (ea - esine);
      } else {
        const d2 = ea * ea;
        const series =
          1.0 +
          (d2 / 20.0) *
            (1.0 +
              (d2 / 42.0) *
                (1.0 +
                  (d2 / 72.0) *
                    (1.0 +
                      (d2 / 110.0) *
                        (1.0 +
                          (d2 / 156.0) *
                            (1.0 + (d2 / 210.0) * (1.0 + (d2 / 272.0) * (1.0 + d2 / 342.0)))))));
        dma = ma + ea * (ome - (e * d2 * series) / 6.0);
      }
      const dea = e * Math.cosh(ea) - 1.0;
      ea += (dma * dea) / (dea * dea + 0.5 * dma * esine);
      if (Math.abs(dma) <= rtol) break;
    }
    if (ma0 < 0.0) ea = -ea;

    const cea = Math.cosh(ea);
    const sea = Math.sinh(ea);
    rp1 = a * (cea - e);
    rp2 = q * Math.sqrt(-(1.0 + e) / ome) * sea;
  } else {
    // Parabolic (Barker's equation)
    const bb = (1.5 * Math.sqrt((0.5 * mu) / q) * tp) / q;
    const aa = Math.pow(Math.abs(bb) + Math.sqrt(1.0 + bb * bb), 2.0 / 3.0);
    const d = (2.0 * aa * bb) / (aa * aa + aa + 1.0);
    const ds = d * d;
    rp1 = q * (1.0 - ds);
    rp2 = 2.0 * q * d;
  }

  return orbitalPlaneToThreeYUp(
    rp1,
    rp2,
    elements.ascendingNode || 0,
    elements.inclination || 0,
    elements.argOfPeriapsis || 0
  );
}

/**
 * Evaluate Keplerian Elliptical/Hyperbolic orbit from `(a, e, i, om, w, ma, epoch, period)`.
 * Used for moons, dwarf planets, and bound minor bodies.
 *
 * @param {OrbitalElements} elements
 * @param {number} jd
 * @returns {[number, number, number]} Position [x, y, z] in AU (Three.js Y-up ecliptic).
 */
export function solveEllipticalOrbit(elements, jd) {
  const ecc = Number(elements.eccentricity) || 0;
  const epoch = Number.isFinite(elements.epoch) ? elements.epoch : 2451545.0;
  const period =
    Number(elements.period) > 0
      ? Number(elements.period)
      : 365.25636 * Math.pow(Math.abs(elements.semiMajorAxis || 1), 1.5);
  const a =
    Number.isFinite(elements.semiMajorAxis)
      ? Number(elements.semiMajorAxis)
      : Number(elements.periapsisDistance || 1) / (1 - ecc);
  const pericenter = a * (1 - ecc);
  const meanMotion = 1.0 / period;
  const dmm = Number(elements.derivativeOfMeanMotion) || 0;

  const tt = jd - epoch;
  const dtt = meanMotion * tt + 0.5 * dmm * tt * tt;
  let maDeg = (Number(elements.meanAnomalyAtEpoch) || 0) + 360.0 * dtt;
  maDeg -= Math.floor(maDeg / 360.0) * 360.0;
  const M = maDeg * DEG_TO_RAD;

  const E = solveEccentricAnomaly(ecc, M);

  let rp1 = 0;
  let rp2 = 0;
  if (ecc < 1.0) {
    const semi = pericenter / (1.0 - ecc);
    rp1 = semi * (Math.cos(E) - ecc);
    rp2 = semi * Math.sqrt(1.0 - ecc * ecc) * Math.sin(E);
  } else if (ecc > 1.0) {
    const semi = pericenter / (1.0 - ecc);
    rp1 = -semi * (ecc - Math.cosh(E));
    rp2 = -semi * Math.sqrt(ecc * ecc - 1.0) * Math.sinh(E);
  }

  return orbitalPlaneToThreeYUp(
    rp1,
    rp2,
    elements.ascendingNode || 0,
    elements.inclination || 0,
    elements.argOfPeriapsis || 0
  );
}

/**
 * Sample orbit trajectory points (in AU, Three.js Y-up ecliptic) for rendering orbit lines.
 * Supports closed ellipses, high-eccentricity split sampling, parabolic, and hyperbolic arcs
 * (ported from JPL.OrbitPathLine / JPL.CetpvOrbit).
 *
 * @param {OrbitalElements} elements
 * @param {{ segments?: number, rMaxAu?: number }} [options]
 * @returns {Array<[number, number, number]>}
 */
export function sampleKeplerOrbitPoints(elements, options = {}) {
  const segments = options.segments ?? 160;
  const rMaxAu = options.rMaxAu ?? 50;
  const e = Number(elements.eccentricity) || 0;
  const asc = elements.ascendingNode || 0;
  const inc = elements.inclination || 0;
  const arg = elements.argOfPeriapsis || 0;
  const q =
    Number.isFinite(elements.periapsisDistance)
      ? Number(elements.periapsisDistance)
      : Number(elements.semiMajorAxis || 1) * (1 - e);

  /** @type {Array<[number, number, number]>} */
  const pts = [];

  if (e < 0.999) {
    const a = q / (1 - e);
    for (let i = 0; i <= segments; i++) {
      const E = (i / segments) * TWO_PI;
      const rp1 = a * (Math.cos(E) - e);
      const rp2 = a * Math.sqrt(1 - e * e) * Math.sin(E);
      pts.push(orbitalPlaneToThreeYUp(rp1, rp2, asc, inc, arg));
    }
    return pts;
  }

  if (e > 1.0001) {
    const p = q * (1 + e);
    const cosLimit = Math.max(-0.999, Math.min(0.999, (p / rMaxAu - 1) / e));
    const maxTa = Math.acos(cosLimit) * 0.98;
    for (let i = 0; i < segments; i++) {
      const ta = -maxTa + (2 * maxTa * i) / (segments - 1);
      const r = p / (1 + e * Math.cos(ta));
      pts.push(
        orbitalPlaneToThreeYUp(r * Math.cos(ta), r * Math.sin(ta), asc, inc, arg)
      );
    }
    return pts;
  }

  // Parabolic arc
  const p = 2 * q;
  const cosLimit = Math.max(-0.96, Math.min(0.99, p / rMaxAu - 1));
  const maxTa = Math.acos(cosLimit);
  for (let i = 0; i < segments; i++) {
    const ta = -maxTa + (2 * maxTa * i) / (segments - 1);
    const r = p / (1 + Math.cos(ta));
    pts.push(orbitalPlaneToThreeYUp(r * Math.cos(ta), r * Math.sin(ta), asc, inc, arg));
  }
  return pts;
}

/**
 * Evaluate a body solver optionally attached to a hierarchical parent solver
 * (equivalent to JPL.Astro.getHeliocentricPosition).
 * @param {{ positionAtTime: (jd: number) => [number, number, number], parent?: any }} orbit
 * @param {number} jd
 * @returns {[number, number, number]}
 */
export function resolveHeliocentricPosition(orbit, jd) {
  const local = orbit.positionAtTime(jd);
  if (!orbit.parent) return local;
  const parentPos = resolveHeliocentricPosition(orbit.parent, jd);
  return [
    parentPos[0] + local[0],
    parentPos[1] + local[1],
    parentPos[2] + local[2],
  ];
}
