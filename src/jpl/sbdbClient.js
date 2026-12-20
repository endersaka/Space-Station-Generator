/**
 * @fileoverview NASA/JPL Small-Body Database (SBDB) API client.
 * Ported cleanly from Apache-2.0 nasapsg/orbits (SmallBodyLoader + translateSbdbDefinition +
 * wildcard autocomplete) to pure ES modules with native fetch(), HTTP 300 candidate
 * resolution, and JPL sbdb_query.api catalog queries.
 */

const SBDB_ENDPOINT = 'https://ssd-api.jpl.nasa.gov/sbdb.api';
const SBDB_QUERY_ENDPOINT = 'https://ssd-api.jpl.nasa.gov/sbdb_query.api';

/**
 * @typedef {Object} SmallBodyRecord
 * @property {string} id
 * @property {string} name
 * @property {string} fullname
 * @property {string} spkid
 * @property {string} [orbitClass]
 * @property {boolean} isHyperbolic
 * @property {boolean} isParabolic
 * @property {number} radiusKm
 * @property {string} color
 * @property {import('../physics/keplerSolver.js').OrbitalElements} elements
 */

/** @type {Map<string, SmallBodyRecord>} */
const bodyCache = new Map();

/**
 * Pick an attribute value by short parameter code from an SBDB array of { name, value }.
 * @param {Array<{ name: string, value: string | null }> | undefined} arr
 * @param {string} param
 * @returns {number | null}
 */
export function getSbdbParam(arr, param) {
  if (!Array.isArray(arr)) return null;
  for (let i = 0; i < arr.length; i++) {
    const item = arr[i];
    if (item && item.name === param && item.value !== null && item.value !== undefined) {
      const parsed = parseFloat(item.value);
      return Number.isFinite(parsed) ? parsed : null;
    }
  }
  return null;
}

/**
 * Translate a raw NASA/JPL SBDB JSON response (HTTP 200) into a normalized SmallBodyRecord.
 * Ported cleanly from nasapsg/orbits translateSbdbDefinition.
 *
 * @param {any} sbdbdef
 * @returns {SmallBodyRecord}
 */
export function translateSbdbDefinition(sbdbdef) {
  const elems = sbdbdef?.orbit?.elements || [];
  const phys = sbdbdef?.phys_par || [];
  const obj = sbdbdef?.object || {};

  const e = getSbdbParam(elems, 'e') ?? 0;
  const diameterKm = getSbdbParam(phys, 'diameter');
  const shortName = obj.shortname || obj.fullname || obj.des || 'Small Body';
  const spkid = String(obj.spkid || obj.des || shortName);
  const orbitClass = obj.orbit_class?.code || obj.kind || 'SBDB';
  const isComet = String(obj.kind || '').startsWith('c') || e > 0.75;

  return {
    id: `sbdb-${spkid}`,
    name: shortName,
    fullname: obj.fullname || shortName,
    spkid,
    orbitClass,
    isHyperbolic: e > 1.0001,
    isParabolic: Math.abs(e - 1.0) <= 0.0001,
    radiusKm: diameterKm ? Math.max(0.5, diameterKm / 2.0) : 10,
    color: isComet ? '#67e8f9' : '#f59e0b',
    elements: {
      periapsisDistance: getSbdbParam(elems, 'q') ?? undefined,
      timeOfPeriapsis: getSbdbParam(elems, 'tp') ?? undefined,
      semiMajorAxis: getSbdbParam(elems, 'a') ?? undefined,
      apoapsisDistance: getSbdbParam(elems, 'ad') ?? undefined,
      argOfPeriapsis: getSbdbParam(elems, 'w') ?? 0,
      period: getSbdbParam(elems, 'per') ?? undefined,
      epoch: parseFloat(sbdbdef?.orbit?.epoch) || 2451545.0,
      meanAnomalyAtEpoch: getSbdbParam(elems, 'ma') ?? 0,
      ascendingNode: getSbdbParam(elems, 'om') ?? 0,
      eccentricity: e,
      inclination: getSbdbParam(elems, 'i') ?? 0,
      meanMotion: getSbdbParam(elems, 'n') ?? undefined,
    },
  };
}

/**
 * Normalize an SBDB API payload (either HTTP 200 single match or HTTP 300 multiple match list).
 * Exported purely for unit-testing response handling without network I/O.
 *
 * @param {any} payload
 * @param {number} httpStatus
 * @returns {{
 *   status: 'found' | 'ambiguous' | 'not-found' | 'error',
 *   body?: SmallBodyRecord,
 *   candidates?: Array<{ pdes: string, name: string }>,
 *   message?: string
 * }}
 */
export function parseSbdbPayload(payload, httpStatus = 200) {
  if (!payload || typeof payload !== 'object') {
    return { status: 'error', message: 'Empty SBDB response' };
  }
  if (httpStatus === 300 || Array.isArray(payload.list)) {
    const candidates = (payload.list || [])
      .filter((c) => c && (c.pdes || c.name))
      .map((c) => ({ pdes: String(c.pdes || c.name), name: String(c.name || c.pdes) }));
    return candidates.length > 0
      ? { status: 'ambiguous', candidates }
      : { status: 'not-found', message: 'No matching candidates' };
  }
  if (payload.message && !payload.orbit) {
    return { status: 'not-found', message: String(payload.message) };
  }
  if (payload.orbit && payload.object) {
    return { status: 'found', body: translateSbdbDefinition(payload) };
  }
  return { status: 'error', message: payload.message || 'Unrecognized SBDB payload' };
}

/**
 * Query NASA/JPL SBDB API for an asteroid or comet by name, designation, or SPK-ID.
 * Automatically handles HTTP 300 disambiguation lists and caches resolved objects.
 *
 * @param {string} identifier
 * @param {{ useDes?: boolean, signal?: AbortSignal }} [options]
 * @returns {Promise<ReturnType<typeof parseSbdbPayload>>}
 */
export async function lookupSmallBody(identifier, options = {}) {
  const clean = String(identifier || '').trim();
  if (!clean) {
    return { status: 'error', message: 'Enter an asteroid or comet name/designation' };
  }

  const useDes = Boolean(options.useDes) || /^\d+$/.test(clean);
  const cacheKey = `${useDes ? 'des' : 'sstr'}:${clean.toLowerCase()}`;
  if (bodyCache.has(cacheKey)) {
    return { status: 'found', body: bodyCache.get(cacheKey) };
  }

  const paramName = useDes ? 'des' : 'sstr';
  const url = `${SBDB_ENDPOINT}?${paramName}=${encodeURIComponent(
    clean
  )}&phys-par=true&full-prec=true`;

  try {
    const res = await fetch(url, { signal: options.signal });
    const data = await res.json();
    const parsed = parseSbdbPayload(data, res.status);
    if (parsed.status === 'found' && parsed.body) {
      bodyCache.set(cacheKey, parsed.body);
      bodyCache.set(`des:${parsed.body.spkid}`, parsed.body);
    }
    return parsed;
  } catch (err) {
    return {
      status: 'error',
      message: err instanceof Error ? err.message : 'JPL SBDB network error',
    };
  }
}

/**
 * Wildcard autocomplete lookup against JPL SBDB (`?sstr=*term*`), adapted from orbits/ui.js.
 *
 * @param {string} term
 * @param {AbortSignal} [signal]
 * @returns {Promise<Array<{ pdes: string, name: string }>>}
 */
export async function autocompleteSmallBodies(term, signal) {
  const clean = String(term || '').trim();
  if (clean.length < 3) return [];
  const url = `${SBDB_ENDPOINT}?sstr=${encodeURIComponent(`*${clean}*`)}`;
  try {
    const res = await fetch(url, { signal });
    const data = await res.json();
    if (Array.isArray(data.list)) {
      return data.list.slice(0, 12).map((c) => ({
        pdes: String(c.pdes || c.name),
        name: String(c.name || c.pdes),
      }));
    }
    if (data.object?.fullname) {
      return [{ pdes: String(data.object.des || clean), name: String(data.object.fullname) }];
    }
    return [];
  } catch {
    return [];
  }
}

/**
 * Query a compact catalog of named comets or NEOs via JPL SBDB Query API.
 * @param {'comet' | 'neo'} kind
 * @param {number} [limit=10]
 * @returns {Promise<Array<{ pdes: string, name: string }>>}
 */
export async function fetchSmallBodyCatalog(kind = 'comet', limit = 10) {
  const filter = kind === 'neo' ? 'sb-group=neo' : 'sb-kind=c';
  const url = `${SBDB_QUERY_ENDPOINT}?${filter}&fields=pdes,full_name&limit=${limit}`;
  try {
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();
    if (!Array.isArray(data.data)) return [];
    return data.data.map((row) => ({
      pdes: String(row[0] || '').trim(),
      name: String(row[1] || row[0] || '').trim(),
    }));
  } catch {
    return [];
  }
}
