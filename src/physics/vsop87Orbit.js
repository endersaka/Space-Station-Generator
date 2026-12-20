/**
 * @fileoverview Full VSOP87 planetary ephemeris evaluator for the Sun and all 8 planets
 * (Mercury through Neptune), returning Float64 heliocentric J2000 Ecliptic coordinates
 * mapped into Three.js Y-up space [x_ecl, z_ecl, -y_ecl] in AU.
 * Ported from Apache-2.0 nasapsg/orbits (VSOP87Orbit / VSOP87OrbitRect).
 */

import { VSOP87_SERIES } from '../data/vsop87Terms.js';
import { J2000_JD } from './julianDate.js';

/** Sidereal orbital periods in Julian days for the 8 planets. */
export const PLANET_ORBITAL_PERIODS_DAYS = Object.freeze({
  mercury: 87.9522,
  venus: 224.7018,
  earth: 365.25636,
  mars: 686.998725,
  jupiter: 4332.66855,
  saturn: 10759.42493,
  uranus: 30686.07698,
  neptune: 60190.64325,
});

/**
 * Evaluate a single VSOP87 polynomial cosine-sum series for t in Julian millennia from J2000.
 * @param {Array<Array<[number, number, number]>>} series
 * @param {number} tMillennia
 * @returns {number}
 */
function evaluateSeries(series, tMillennia) {
  let result = 0;
  let tPow = 1;
  for (let i = 0; i < series.length; i++) {
    const terms = series[i];
    let sum = 0;
    for (let j = 0; j < terms.length; j++) {
      const term = terms[j];
      sum += term[0] * Math.cos(term[1] + term[2] * tMillennia);
    }
    result += sum * tPow;
    tPow *= tMillennia;
  }
  return result;
}

/**
 * Evaluate the Sun's rectangular VSOP87 offset relative to the Solar System Barycenter (AU).
 * @param {number} jd
 * @returns {[number, number, number]} Three.js Y-up ecliptic [x, y, z] in AU.
 */
export function evaluateSunVSOP87(jd) {
  const t = (jd - J2000_JD) / 365250.0;
  const x = evaluateSeries(VSOP87_SERIES.sun_X, t);
  const y = evaluateSeries(VSOP87_SERIES.sun_Y, t);
  const z = evaluateSeries(VSOP87_SERIES.sun_Z, t);
  return [x, z, -y];
}

/**
 * Evaluate a major planet's heliocentric position (AU, Three.js Y-up ecliptic) via VSOP87 L/B/R.
 * @param {'sun' | 'mercury' | 'venus' | 'earth' | 'mars' | 'jupiter' | 'saturn' | 'uranus' | 'neptune'} planetKey
 * @param {number} jd
 * @returns {[number, number, number]}
 */
export function evaluatePlanetVSOP87(planetKey, jd) {
  const key = planetKey.toLowerCase();
  if (key === 'sun') {
    return evaluateSunVSOP87(jd);
  }

  const L = VSOP87_SERIES[`${key}_L`];
  const B = VSOP87_SERIES[`${key}_B`];
  const R = VSOP87_SERIES[`${key}_R`];
  if (!L || !B || !R) {
    throw new Error(`Unknown VSOP87 planet key: ${planetKey}`);
  }

  const t = (jd - J2000_JD) / 365250.0;
  const l = evaluateSeries(L, t);
  const b = evaluateSeries(B, t);
  const r = evaluateSeries(R, t);

  const cosB = Math.cos(b);
  const xEcl = r * cosB * Math.cos(l);
  const yEcl = r * cosB * Math.sin(l);
  const zEcl = r * Math.sin(b);

  return [xEcl, zEcl, -yEcl];
}

/**
 * Sample a full planetary orbit curve over one sidereal orbital period using VSOP87.
 * @param {'mercury' | 'venus' | 'earth' | 'mars' | 'jupiter' | 'saturn' | 'uranus' | 'neptune'} planetKey
 * @param {number} jd
 * @param {number} [segments=160]
 * @returns {Array<[number, number, number]>}
 */
export function samplePlanetOrbitPoints(planetKey, jd, segments = 160) {
  const key = planetKey.toLowerCase();
  const period = PLANET_ORBITAL_PERIODS_DAYS[key];
  if (!period) return [];
  const start = jd - period * 0.5;
  /** @type {Array<[number, number, number]>} */
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const sampleJd = start + (period * i) / segments;
    pts.push(evaluatePlanetVSOP87(key, sampleJd));
  }
  return pts;
}
