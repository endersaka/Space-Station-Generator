/**
 * @fileoverview Custom lunar ephemeris (Meeus high-precision LunarOrbit ported from
 * Apache-2.0 nasapsg/orbits) and hierarchical moon-orbit factory covering all 68 planetary
 * moons in solarSystemBodies.json (Earth, Mars, Jupiter, Saturn, Uranus incl. Oberon, Neptune).
 */

import { AU_TO_KM } from './julianDate.js';
import { solveEllipticalOrbit } from './keplerSolver.js';

const DEG_TO_RAD = Math.PI / 180.0;
const TWO_PI = Math.PI * 2.0;

/**
 * High-precision Meeus/Celestia Earth Moon relative position (AU, Three.js Y-up ecliptic).
 * @param {number} jd
 * @returns {[number, number, number]}
 */
export function evaluateEarthMoonOffsetAu(jd) {
  const jd19 = jd - 2415020.0;
  const t = jd19 / 36525.0;
  const t2 = t * t;

  const frac360 = (v) => 360.0 * (v - Math.floor(v));
  const m1 = frac360(jd19 / 27.32158213);
  const m2 = frac360(jd19 / 365.2596407);
  const m3 = frac360(jd19 / 27.55455094);
  const m4 = frac360(jd19 / 29.53058868);
  const m5 = frac360(jd19 / 27.21222039);
  const m6 = frac360(jd19 / 6798.363307);

  let ld = 270.434164 + m1 - (0.001133 - 0.0000019 * t) * t2;
  let ms = 358.475833 + m2 - (0.00015 + 0.0000033 * t) * t2;
  let md = 296.104608 + m3 + (0.009192 + 0.0000144 * t) * t2;
  let de = 350.737486 + m4 - (0.001436 - 0.0000019 * t) * t2;
  let f = 11.250889 + m5 - (0.003211 + 0.0000003 * t) * t2;
  let n = 259.183275 - m6 + (0.002078 + 0.000022 * t) * t2;

  const a = (51.2 + 20.2 * t) * DEG_TO_RAD;
  const sa = Math.sin(a);
  const sn = Math.sin(n * DEG_TO_RAD);
  const b = 346.56 + (132.87 - 0.0091731 * t) * t;
  const sb = 0.003964 * Math.sin(b * DEG_TO_RAD);
  const c = (n + 275.05 - 2.3 * t) * DEG_TO_RAD;
  const sc = Math.sin(c);

  ld += 0.000233 * sa + sb + 0.001964 * sn;
  ms -= 0.001778 * sa;
  md += 0.000817 * sa + sb + 0.002541 * sn;
  f += sb - 0.024691 * sn - 0.004328 * sc;
  de += 0.002011 * sa + sb + 0.001964 * sn;

  const e = 1.0 - (0.002495 + 7.52e-6 * t) * t;
  const e2 = e * e;

  ld *= DEG_TO_RAD;
  ms *= DEG_TO_RAD;
  n *= DEG_TO_RAD;
  de *= DEG_TO_RAD;
  f *= DEG_TO_RAD;
  md *= DEG_TO_RAD;

  const sin = Math.sin;
  const cos = Math.cos;

  let l =
    6.28875 * sin(md) +
    1.27402 * sin(2 * de - md) +
    0.658309 * sin(2 * de) +
    0.213616 * sin(2 * md) -
    e * 0.185596 * sin(ms) -
    0.114336 * sin(2 * f) +
    0.058793 * sin(2 * (de - md)) +
    0.057212 * e * sin(2 * de - ms - md) +
    0.05332 * sin(2 * de + md) +
    0.045874 * e * sin(2 * de - ms) +
    0.041024 * e * sin(md - ms) -
    0.034718 * sin(de) -
    e * 0.030465 * sin(ms + md) +
    0.015326 * sin(2 * (de - f)) -
    0.012528 * sin(2 * f + md) -
    0.01098 * sin(2 * f - md) +
    0.010674 * sin(4 * de - md) +
    0.010034 * sin(3 * md) +
    0.008548 * sin(4 * de - 2 * md) -
    e * 0.00791 * sin(ms - md + 2 * de) -
    e * 0.006783 * sin(2 * de + ms) +
    0.005162 * sin(md - de) +
    e * 0.005 * sin(ms + de) +
    0.003862 * sin(4 * de) +
    e * 0.004049 * sin(md - ms + 2 * de) +
    0.003996 * sin(2 * (md + de)) +
    0.003665 * sin(2 * de - 3 * md) +
    e * 0.002695 * sin(2 * md - ms) +
    0.002602 * sin(md - 2 * (f + de)) +
    e * 0.002396 * sin(2 * (de - md) - ms) -
    0.002349 * sin(md + de) +
    e2 * 0.002249 * sin(2 * (de - ms)) -
    e * 0.002125 * sin(2 * md + ms) -
    e2 * 0.002079 * sin(2 * ms) +
    e2 * 0.002059 * sin(2 * (de - ms) - md) -
    0.001773 * sin(md + 2 * (de - f)) -
    0.001595 * sin(2 * (f + de)) +
    e * 0.00122 * sin(4 * de - ms - md) -
    0.00111 * sin(2 * (md + f)) +
    0.000892 * sin(md - 3 * de) -
    e * 0.000811 * sin(ms + md + 2 * de) +
    e * 0.000761 * sin(4 * de - ms - 2 * md) +
    e2 * 0.000704 * sin(md - 2 * (ms + de)) +
    e * 0.000693 * sin(ms - 2 * (md - de)) +
    e * 0.000598 * sin(2 * (de - f) - ms) +
    0.00055 * sin(md + 4 * de) +
    0.000538 * sin(4 * md) +
    e * 0.000521 * sin(4 * de - ms) +
    0.000486 * sin(2 * md - de) +
    e2 * 0.000717 * sin(md - 2 * ms);

  const eclLon = (((ld + l * DEG_TO_RAD) % TWO_PI) + TWO_PI) % TWO_PI;

  let g =
    5.12819 * sin(f) +
    0.280606 * sin(md + f) +
    0.277693 * sin(md - f) +
    0.173238 * sin(2 * de - f) +
    0.055413 * sin(2 * de + f - md) +
    0.046272 * sin(2 * de - f - md) +
    0.032573 * sin(2 * de + f) +
    0.017198 * sin(2 * md + f) +
    0.009267 * sin(2 * de + md - f) +
    0.008823 * sin(2 * md - f) +
    e * 0.008247 * sin(2 * de - ms - f) +
    0.004323 * sin(2 * (de - md) - f) +
    0.0042 * sin(2 * de + f + md) +
    e * 0.003372 * sin(f - ms - 2 * de) +
    e * 0.002472 * sin(2 * de + f - ms - md) +
    e * 0.002222 * sin(2 * de + f - ms) +
    e * 0.002072 * sin(2 * de - f - ms - md) +
    e * 0.001877 * sin(f - ms + md) +
    0.001828 * sin(4 * de - f - md) -
    e * 0.001803 * sin(f + ms) -
    0.00175 * sin(3 * f) +
    e * 0.00157 * sin(md - ms - f) -
    0.001487 * sin(f + de) -
    e * 0.001481 * sin(f + ms + md) +
    e * 0.001417 * sin(f - ms - md) +
    e * 0.00135 * sin(f - ms) +
    0.00133 * sin(f - de) +
    0.001106 * sin(f + 3 * md) +
    0.00102 * sin(4 * de - f) +
    0.000833 * sin(f + 4 * de - md) +
    0.000781 * sin(md - 3 * f) +
    0.00067 * sin(f + 4 * de - 2 * md) +
    0.000606 * sin(2 * de - 3 * f) +
    0.000597 * sin(2 * (de + md) - f) +
    e * 0.000492 * sin(2 * de + md - ms - f) +
    0.00045 * sin(2 * (md - de) - f) +
    0.000439 * sin(3 * md - f) +
    0.000423 * sin(f + 2 * (de + md)) +
    0.000422 * sin(2 * de - f - 3 * md) -
    e * 0.000367 * sin(ms + f + 2 * de - md) -
    e * 0.000353 * sin(ms + f + 2 * de) +
    0.000331 * sin(f + 4 * de) +
    e * 0.000317 * sin(2 * de + f - ms + md) +
    e2 * 0.000306 * sin(2 * (de - ms) - f) -
    0.000283 * sin(md + 3 * f);

  const w1 = 0.0004664 * cos(n);
  const w2 = 0.0000754 * cos(c);
  const eclLat = g * DEG_TO_RAD * (1.0 - w1 - w2);

  let hp =
    0.950724 +
    0.051818 * cos(md) +
    0.009531 * cos(2 * de - md) +
    0.007843 * cos(2 * de) +
    0.002824 * cos(2 * md) +
    0.000857 * cos(2 * de + md) +
    e * 0.000533 * cos(2 * de - ms) +
    e * 0.000401 * cos(2 * de - md - ms) +
    e * 0.00032 * cos(md - ms) -
    0.000271 * cos(de) -
    e * 0.000264 * cos(ms + md) -
    0.000198 * cos(2 * f - md) +
    0.000173 * cos(3 * md) +
    0.000167 * cos(4 * de - md) -
    e * 0.000111 * cos(ms) +
    0.000103 * cos(4 * de - 2 * md) -
    0.000084 * cos(2 * md - 2 * de) -
    e * 0.000083 * cos(2 * de + ms) +
    0.000079 * cos(2 * de + 2 * md) +
    0.000072 * cos(4 * de) +
    e * 0.000064 * cos(2 * de - ms + md) -
    e * 0.000063 * cos(2 * de + ms - md) +
    e * 0.000041 * cos(ms + de) +
    e * 0.000035 * cos(2 * md - ms) -
    0.000033 * cos(3 * md - 2 * de) -
    0.00003 * cos(md + de) -
    0.000029 * cos(2 * (f - de)) -
    e * 0.000029 * cos(2 * md + ms) +
    e2 * 0.000026 * cos(2 * (de - ms)) -
    0.000023 * cos(2 * (f - de) + md) +
    e * 0.000019 * cos(4 * de - ms - md);

  const horzPar = hp * DEG_TO_RAD;
  const distanceAu = 6378.14 / Math.sin(horzPar) / AU_TO_KM;

  const xEcl = distanceAu * Math.cos(eclLat) * Math.cos(eclLon);
  const yEcl = distanceAu * Math.cos(eclLat) * Math.sin(eclLon);
  const zEcl = distanceAu * Math.sin(eclLat);

  return [xEcl, zEcl, -yEcl];
}

/**
 * Evaluate any planetary moon's offset relative to its parent planet (AU, Three.js Y-up).
 * Uses high-precision Meeus Lunar theory for Earth's Moon and osculating Keplerian elements
 * from solarSystemBodies.json for all 68 planetary moons (including Oberon `704`).
 *
 * @param {{ name: string, search?: string, customOrbit?: string | null, elements?: any }} moonDef
 * @param {number} jd
 * @returns {[number, number, number]}
 */
export function evaluateMoonRelativeOffsetAu(moonDef, jd) {
  if (moonDef.customOrbit === 'CustomMoonOrbit' || moonDef.search === '301') {
    return evaluateEarthMoonOffsetAu(jd);
  }
  if (moonDef.elements) {
    return solveEllipticalOrbit(moonDef.elements, jd);
  }
  return [0, 0, 0];
}
