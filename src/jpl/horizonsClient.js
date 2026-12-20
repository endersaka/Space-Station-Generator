/**
 * @fileoverview NASA/JPL Horizons Web API client for live spacecraft and planetary
 * state vectors (heliocentric J2000 Ecliptic AU-D CSV format).
 * Includes clean $$SOE..$$EOE parser and bundled track lookup fallback.
 */

import bundledTracks from '../data/spacecraftTracks.json' with { type: 'json' };

const HORIZONS_ENDPOINT = 'https://ssd.jpl.nasa.gov/api/horizons.api';

/** @typedef {import('../physics/spacecraftTracks.js').SpacecraftTrack} SpacecraftTrack */
/** @typedef {import('../physics/spacecraftTracks.js').HorizonsSample} HorizonsSample */

/**
 * Parse a JPL Horizons text block (`result` string) containing CSV vector rows between `$$SOE` and `$$EOE`.
 * Expects `VEC_TABLE='1'` or `'2'` with `CSV_FORMAT='YES'` (`JDTDB, Calendar Date, X, Y, Z, ...`).
 *
 * @param {string} resultText
 * @returns {HorizonsSample[]}
 */
export function parseHorizonsVectorCsv(resultText) {
  if (typeof resultText !== 'string') return [];
  const match = resultText.match(/\$\$SOE\s*([\s\S]*?)\s*\$\$EOE/);
  if (!match) return [];

  /** @type {HorizonsSample[]} */
  const samples = [];
  for (const rawLine of match[1].trim().split(/\r?\n/)) {
    const parts = rawLine.split(',').map((s) => s.trim());
    if (parts.length < 5) continue;
    const jd = parseFloat(parts[0]);
    const x = parseFloat(parts[2]);
    const y = parseFloat(parts[3]);
    const z = parseFloat(parts[4]);
    if (Number.isFinite(jd) && Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      samples.push([jd, x, y, z]);
    }
  }
  return samples;
}

/**
 * Return the built-in offline NASA JPL Horizons spacecraft trajectory tracks
 * (Voyager 1, Voyager 2, Cassini, New Horizons, Parker Solar Probe).
 * @returns {SpacecraftTrack[]}
 */
export function getBundledSpacecraftTracks() {
  return /** @type {SpacecraftTrack[]} */ (bundledTracks.tracks || []);
}

/**
 * Query live JPL Horizons API vectors for a spacecraft or major body around `CENTER='500@10'` (Sun).
 * Falls back gracefully to bundled snapshot if network/CORS is unavailable.
 *
 * @param {{
 *   command: string,
 *   name?: string,
 *   startTime: string,
 *   stopTime: string,
 *   stepSize?: string,
 *   center?: string,
 *   color?: string,
 *   signal?: AbortSignal
 * }} opts
 * @returns {Promise<{ source: 'live' | 'bundled', track: SpacecraftTrack | null, error?: string }>}
 */
export async function fetchHorizonsSpacecraftTrack(opts) {
  const params = new URLSearchParams({
    format: 'json',
    COMMAND: `'${opts.command}'`,
    EPHEM_TYPE: `'VECTORS'`,
    CENTER: `'${opts.center || '500@10'}'`,
    REF_PLANE: `'ECLIPTIC'`,
    OUT_UNITS: `'AU-D'`,
    CSV_FORMAT: `'YES'`,
    VEC_TABLE: `'1'`,
    START_TIME: `'${opts.startTime}'`,
    STOP_TIME: `'${opts.stopTime}'`,
    STEP_SIZE: `'${opts.stepSize || '30d'}'`,
  });

  try {
    const res = await fetch(`${HORIZONS_ENDPOINT}?${params.toString()}`, {
      signal: opts.signal,
    });
    if (!res.ok) {
      throw new Error(`Horizons HTTP ${res.status}`);
    }
    const json = await res.json();
    const samples = parseHorizonsVectorCsv(json.result || '');
    if (samples.length === 0) {
      throw new Error('No vector samples returned inside $$SOE..$$EOE');
    }
    return {
      source: 'live',
      track: {
        id: opts.command,
        name: opts.name || `Horizons ${opts.command}`,
        color: opts.color || '#38bdf8',
        mission: `JPL Horizons live (${opts.startTime} – ${opts.stopTime})`,
        spanJd: [samples[0][0], samples[samples.length - 1][0]],
        samples,
      },
    };
  } catch (err) {
    const fallback =
      getBundledSpacecraftTracks().find((t) => String(t.id) === String(opts.command)) || null;
    return {
      source: 'bundled',
      track: fallback,
      error: err instanceof Error ? err.message : 'Horizons fetch failed',
    };
  }
}
