/**
 * @fileoverview Pure spacecraft trajectory interpolator for JPL Horizons vector tracks.
 * Clean original implementation using binary search over sorted [jd, x_ecl, y_ecl, z_ecl]
 * samples, strict [spanJd[0], spanJd[1]] mission-window gating, and Three.js Y-up conversion.
 */

/**
 * @typedef {[number, number, number, number]} HorizonsSample
 * Row tuple: [jdTdb, xEclipticAu, yEclipticAu, zEclipticAu]
 */

/**
 * @typedef {Object} SpacecraftTrack
 * @property {string} id - NAIF/Horizons spacecraft ID (e.g. '-31', '-32').
 * @property {string} name
 * @property {string} color
 * @property {string} [mission]
 * @property {[number, number]} spanJd - Valid inclusive Julian Day window [startJd, stopJd].
 * @property {HorizonsSample[]} samples
 */

/**
 * Convert J2000 Ecliptic rectangular AU tuple into Three.js Y-up AU tuple.
 * @param {number} xEcl
 * @param {number} yEcl
 * @param {number} zEcl
 * @returns {[number, number, number]}
 */
export function eclipticToThreeYUp(xEcl, yEcl, zEcl) {
  return [xEcl, zEcl, -yEcl];
}

/**
 * Interpolate a spacecraft's heliocentric position (Three.js Y-up AU) at Julian Day `jd`.
 * Returns `null` when `jd` falls outside the mission's `[spanJd[0], spanJd[1]]` window.
 *
 * @param {SpacecraftTrack} track
 * @param {number} jd
 * @returns {[number, number, number] | null}
 */
export function sampleSpacecraftPositionAtJd(track, jd) {
  if (!track || !Array.isArray(track.samples) || track.samples.length === 0) return null;
  const samples = track.samples;
  const startJd = track.spanJd?.[0] ?? samples[0][0];
  const stopJd = track.spanJd?.[1] ?? samples[samples.length - 1][0];

  if (!Number.isFinite(jd) || jd < startJd || jd > stopJd) {
    return null;
  }

  if (samples.length === 1 || jd <= samples[0][0]) {
    return eclipticToThreeYUp(samples[0][1], samples[0][2], samples[0][3]);
  }
  const last = samples[samples.length - 1];
  if (jd >= last[0]) {
    return eclipticToThreeYUp(last[1], last[2], last[3]);
  }

  // Binary search for index lo where samples[lo][0] <= jd < samples[lo + 1][0]
  let lo = 0;
  let hi = samples.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (samples[mid][0] <= jd) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const a = samples[lo];
  const b = samples[hi];
  const dt = b[0] - a[0];
  const alpha = dt > 1e-9 ? Math.max(0, Math.min(1, (jd - a[0]) / dt)) : 0;

  const x = a[1] + (b[1] - a[1]) * alpha;
  const y = a[2] + (b[2] - a[2]) * alpha;
  const z = a[3] + (b[3] - a[3]) * alpha;
  return eclipticToThreeYUp(x, y, z);
}

/**
 * Sample a spacecraft's flown trajectory points (up to `maxJd`, or full span if omitted)
 * in Three.js Y-up AU coordinates.
 * @param {SpacecraftTrack} track
 * @param {number | null} [upToJd=null]
 * @returns {Array<[number, number, number]>}
 */
export function getSpacecraftPolylinePoints(track, upToJd = null) {
  if (!track || !Array.isArray(track.samples) || track.samples.length === 0) return [];
  /** @type {Array<[number, number, number]>} */
  const pts = [];

  for (const s of track.samples) {
    if (upToJd !== null && s[0] > upToJd) break;
    pts.push(eclipticToThreeYUp(s[1], s[2], s[3]));
  }

  if (upToJd !== null) {
    const exact = sampleSpacecraftPositionAtJd(track, upToJd);
    if (exact) pts.push(exact);
  }
  return pts;
}
