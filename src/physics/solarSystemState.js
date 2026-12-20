/**
 * @fileoverview Pure double-precision Solar System state solver integrating:
 * - Sun & 8 major planets via full VSOP87 (nasapsg/orbits Apache-2.0)
 * - 7 dwarf/belt worlds (Ceres, Vesta, Pluto, Haumea, Makemake, Eris, Sedna)
 * - All 68 planetary moons via hierarchical parentPlanet + Moon offsets
 * - Live JPL SBDB asteroids & comets via universal cetpv solver
 * - NASA JPL Horizons spacecraft trajectories via binary-search interpolation
 * - IAU WGCCRE rotational poles & prime-meridian spin
 * - Floating-origin coordinate frame + dual-scale (Orrery Dramatic vs True Scale) projection
 */

import bodiesData from '../data/solarSystemBodies.json' with { type: 'json' };
import { AU_TO_KM } from './julianDate.js';
import { evaluatePlanetVSOP87, samplePlanetOrbitPoints } from './vsop87Orbit.js';
import { evaluateMoonRelativeOffsetAu } from './customMoonOrbits.js';
import {
  solveCetpvOrbit,
  solveEllipticalOrbit,
  sampleKeplerOrbitPoints,
} from './keplerSolver.js';
import { computeBodyOrientation } from './iauRotation.js';
import {
  sampleSpacecraftPositionAtJd,
  getSpacecraftPolylinePoints,
} from './spacecraftTracks.js';
import { getBundledSpacecraftTracks } from '../jpl/horizonsClient.js';
import { normalizeVec3, crossVec3 } from './orbitalEnvironment.js';

/** @typedef {[number, number, number]} Vec3Tuple */
/** @typedef {import('../types/stationTypes.js').FramingMode} FramingMode */
/** @typedef {import('../types/stationTypes.js').SmallBodyEntry} SmallBodyEntry */
/** @typedef {import('../physics/spacecraftTracks.js').SpacecraftTrack} SpacecraftTrack */

/**
 * Curated visual palette & ring parameters for Solar System primaries & major moons.
 */
const BODY_APPEARANCE = Object.freeze({
  '10': { color: '#ffdf85', orbitColor: '#ffdf85', kind: 'star' },
  '199': { color: '#9ca3af', orbitColor: '#a78bfa', kind: 'rocky' },
  '299': { color: '#e6c88a', orbitColor: '#fbbf24', kind: 'cloud' },
  '399': { color: '#3b82f6', orbitColor: '#38bdf8', kind: 'earth' },
  '499': { color: '#d96b43', orbitColor: '#f87171', kind: 'rocky' },
  '599': { color: '#d4a373', orbitColor: '#fb923c', kind: 'banded' },
  '699': {
    color: '#e6cc93',
    orbitColor: '#fde047',
    kind: 'ringed',
    ringInner: 1.24,
    ringOuter: 2.35,
    ringColor: '#d9c49e',
  },
  '799': {
    color: '#7dd3fc',
    orbitColor: '#22d3ee',
    kind: 'ringed',
    ringInner: 1.48,
    ringOuter: 2.08,
    ringColor: '#a8d4e0',
  },
  '899': {
    color: '#4f7df3',
    orbitColor: '#60a5fa',
    kind: 'ringed',
    ringInner: 1.55,
    ringOuter: 2.45,
    ringColor: '#7ca1e8',
  },
});

const VSOP_KEY_BY_ID = Object.freeze({
  '10': 'sun',
  '199': 'mercury',
  '299': 'venus',
  '399': 'earth',
  '499': 'mars',
  '599': 'jupiter',
  '699': 'saturn',
  '799': 'uranus',
  '899': 'neptune',
});

/**
 * @typedef {Object} CatalogBodyDef
 * @property {string} id
 * @property {string} name
 * @property {'star' | 'planet' | 'dwarf' | 'moon'} category
 * @property {string | null} parentId
 * @property {number} radiusKm
 * @property {number} flattening
 * @property {string} color
 * @property {string} orbitColor
 * @property {string | null} customOrbit
 * @property {string | null} customRotation
 * @property {any} [rotation]
 * @property {any} [elements]
 * @property {boolean} hasRings
 * @property {number} [ringInner]
 * @property {number} [ringOuter]
 * @property {string} [ringColor]
 */

/**
 * Flatten solarSystemBodies.json into an indexed catalog of Sun, 8 planets, 7 dwarfs, and 68 moons.
 * @returns {{ list: CatalogBodyDef[], byId: Map<string, CatalogBodyDef> }}
 */
function buildCatalog() {
  /** @type {CatalogBodyDef[]} */
  const list = [];
  /** @type {Map<string, CatalogBodyDef>} */
  const byId = new Map();

  for (const primary of bodiesData.primaries || []) {
    const id = String(primary.search);
    const style = BODY_APPEARANCE[id] || {};
    /** @type {CatalogBodyDef} */
    const entry = {
      id,
      name: primary.name,
      category: id === '10' ? 'star' : 'planet',
      parentId: id === '10' ? null : '10',
      radiusKm: Number(primary.radius) || 2000,
      flattening: Number(primary.flattening) || 0,
      color: style.color || '#cbd5e1',
      orbitColor: style.orbitColor || primary.orbitColor || '#64748b',
      customOrbit: primary.customOrbit || null,
      customRotation: primary.customRotation || null,
      rotation: primary.rotation || null,
      elements: primary.elements || null,
      hasRings: Boolean(style.ringInner || primary.ring),
      ringInner: style.ringInner,
      ringOuter: style.ringOuter,
      ringColor: style.ringColor,
    };
    list.push(entry);
    byId.set(id, entry);

    for (const moon of primary.moons || []) {
      const mId = String(moon.search);
      /** @type {CatalogBodyDef} */
      const moonEntry = {
        id: mId,
        name: moon.name,
        category: 'moon',
        parentId: id,
        radiusKm: Number(moon.radius) || 50,
        flattening: Number(moon.flattening) || 0,
        color: mId === '704' ? '#9aa0a8' : '#b4bac2',
        orbitColor: '#64748b',
        customOrbit: moon.customOrbit || null,
        customRotation: moon.customRotation || null,
        rotation: moon.rotation || null,
        elements: moon.elements || null,
        hasRings: false,
      };
      list.push(moonEntry);
      byId.set(mId, moonEntry);
    }
  }

  for (const dwarf of bodiesData.dwarfs || []) {
    const id = String(dwarf.search);
    /** @type {CatalogBodyDef} */
    const entry = {
      id,
      name: dwarf.name,
      category: 'dwarf',
      parentId: '10',
      radiusKm: Number(dwarf.radius) || 500,
      flattening: 0,
      color: dwarf.orbitColor || '#cbd5e1',
      orbitColor: dwarf.orbitColor || '#94a3b8',
      customOrbit: null,
      customRotation: null,
      rotation: null,
      elements: dwarf.elements || null,
      hasRings: false,
    };
    list.push(entry);
    byId.set(id, entry);
  }

  return { list, byId };
}

export const SOLAR_SYSTEM_CATALOG = buildCatalog();

/**
 * Curated selectable station host bodies spanning the inner, belt, and outer Solar System.
 */
export const STATION_HOST_OPTIONS = Object.freeze([
  { id: '704', label: 'Oberon (Uranus IV · 761 km)' },
  { id: '799', label: 'Uranus (Low Equatorial Orbit)' },
  { id: '399', label: 'Earth (LEO / Lunar Belt)' },
  { id: '301', label: 'The Moon (Luna · 1,737 km)' },
  { id: '499', label: 'Mars (Low Areocentric)' },
  { id: '1', label: '1 Ceres (Main Asteroid Belt)' },
  { id: '599', label: 'Jupiter (Jovian System)' },
  { id: '502', label: 'Europa (Jupiter II · Icy Ocean)' },
  { id: '699', label: 'Saturn (Ring Plane)' },
  { id: '606', label: 'Titan (Saturn VI · Atmosphere)' },
  { id: '899', label: 'Neptune (Outer Ice Giant)' },
  { id: '801', label: 'Triton (Neptune I · Retrograde)' },
  { id: '134340', label: '134340 Pluto (Kuiper Belt)' },
]);

/**
 * Curated camera focus targets for Solar System navigation.
 */
export const FOCUS_TARGET_OPTIONS = Object.freeze([
  { id: 'station', label: 'Habitat Station (Host Orbit)' },
  { id: '10', label: 'Sun (Heliocentric Center)' },
  { id: '199', label: 'Mercury' },
  { id: '299', label: 'Venus' },
  { id: '399', label: 'Earth & Moon' },
  { id: '499', label: 'Mars' },
  { id: '1', label: '1 Ceres' },
  { id: '599', label: 'Jupiter & Galilean Moons' },
  { id: '699', label: 'Saturn & Titan' },
  { id: '799', label: 'Uranus & Oberon' },
  { id: '899', label: 'Neptune & Triton' },
  { id: '134340', label: 'Pluto' },
]);

/**
 * Strip leading minor-planet catalog numbers (e.g. "1 Ceres" -> "Ceres", "134340 Pluto" -> "Pluto").
 * @param {string} rawName
 * @returns {string}
 */
function formatCleanBodyName(rawName) {
  return String(rawName || '').replace(/^\d+\s+/, '').trim() || 'Host';
}

/**
 * Compute host-aware camera preset labels and parent availability for a Station Host ID.
 * Moon hosts pair "<Moon> Horizon" + "<ParentPlanet> View"; planet/dwarf hosts pair
 * "<Host> Horizon" + "Sun View".
 *
 * @param {string} hostBodyId
 * @returns {{
 *   hostId: string,
 *   hostName: string,
 *   parentName: string | null,
 *   hasParent: boolean,
 *   horizonLabel: string,
 *   companionLabel: string,
 * }}
 */
export function getHostCameraPresetMeta(hostBodyId) {
  const def = SOLAR_SYSTEM_CATALOG.byId.get(hostBodyId) || SOLAR_SYSTEM_CATALOG.byId.get('704');
  const id = def ? def.id : '704';
  const rawName = id === '301' ? 'Luna' : def ? def.name : 'Oberon';
  const hostName = formatCleanBodyName(rawName);

  const parentDef =
    def && def.category === 'moon' && def.parentId
      ? SOLAR_SYSTEM_CATALOG.byId.get(def.parentId) || null
      : null;
  const parentName = parentDef ? formatCleanBodyName(parentDef.name) : null;
  const hasParent = Boolean(parentName);

  return {
    hostId: id,
    hostName,
    parentName,
    hasParent,
    horizonLabel: `${hostName} Horizon`,
    companionLabel: parentName ? `${parentName} View` : 'Sun View',
  };
}

/**
 * Evaluate a body's true double-precision heliocentric position (AU, Three.js Y-up ecliptic) at `jd`.
 * Hierarchically resolves `parentPlanet + moonOffset` for all 68 moons.
 *
 * @param {string} bodyId
 * @param {number} jd
 * @param {Map<string, Vec3Tuple>} [memo]
 * @returns {Vec3Tuple}
 */
export function evaluateBodyHeliocentricAu(bodyId, jd, memo = new Map()) {
  if (memo.has(bodyId)) return /** @type {Vec3Tuple} */ (memo.get(bodyId));

  const vsopKey = VSOP_KEY_BY_ID[bodyId];
  if (vsopKey) {
    const pos = evaluatePlanetVSOP87(vsopKey, jd);
    memo.set(bodyId, pos);
    return pos;
  }

  const def = SOLAR_SYSTEM_CATALOG.byId.get(bodyId);
  if (!def) return [0, 0, 0];

  if (def.category === 'moon' && def.parentId) {
    const parentPos = evaluateBodyHeliocentricAu(def.parentId, jd, memo);
    const localOffset = evaluateMoonRelativeOffsetAu(def, jd);
    /** @type {Vec3Tuple} */
    const pos = [
      parentPos[0] + localOffset[0],
      parentPos[1] + localOffset[1],
      parentPos[2] + localOffset[2],
    ];
    memo.set(bodyId, pos);
    return pos;
  }

  if (def.elements) {
    const pos = solveEllipticalOrbit(def.elements, jd);
    memo.set(bodyId, pos);
    return pos;
  }

  return [0, 0, 0];
}

/**
 * Power-law Solar System distance compression (inspired by Orrery scaling laws)
 * preserving directional unit vectors while making inner & outer planets readable together.
 * Maps 1 AU -> ~380 units, 5.2 AU -> ~840 units, 19.2 AU -> ~1580 units, 30 AU -> ~1945 units.
 *
 * @param {number} distAu
 * @returns {number}
 */
export function orreryDistanceFromAu(distAu) {
  if (distAu <= 1e-8) return 0;
  return 380 * Math.pow(distAu, 0.48);
}

/**
 * Project a heliocentric offset vector `deltaAu = posAu - originAu` into Solar System Orrery scene units.
 * @param {Vec3Tuple} posAu
 * @param {Vec3Tuple} originAu
 * @param {FramingMode} framingMode
 * @returns {Vec3Tuple}
 */
export function projectAuToOrreryScene(posAu, originAu, framingMode) {
  const dx = posAu[0] - originAu[0];
  const dy = posAu[1] - originAu[1];
  const dz = posAu[2] - originAu[2];
  const distAu = Math.hypot(dx, dy, dz);
  if (distAu < 1e-12) return [0, 0, 0];

  const sceneDist = framingMode === 'true-scale' ? distAu * 900 : orreryDistanceFromAu(distAu);
  const scale = sceneDist / distAu;
  return [dx * scale, dy * scale, dz * scale];
}

/**
 * Project a body radius (km) into Orrery/Solar-System visual radius (scene units).
 * @param {number} radiusKm
 * @param {'star' | 'planet' | 'dwarf' | 'moon' | 'small'} category
 * @param {FramingMode} framingMode
 * @returns {number}
 */
export function orreryVisualRadius(radiusKm, category, framingMode) {
  if (framingMode === 'true-scale') {
    const auRadius = (radiusKm / AU_TO_KM) * 900;
    // Clamp minimum drawable sphere; far planets rely on distance-scaled star-like marker sprites
    return Math.max(category === 'star' ? 4.2 : 0.4, auRadius);
  }
  if (category === 'star') return 38;
  const r = Math.max(1.6, 0.165 * Math.pow(Math.max(10, radiusKm), 0.43));
  if (category === 'moon') return Math.min(2.6, Math.max(0.85, r * 0.36));
  if (category === 'dwarf' || category === 'small') return Math.min(5.2, Math.max(1.6, r * 0.65));
  return r;
}

/**
 * Compute complete floating-origin Solar System ephemeris snapshot at Julian Day `jd`.
 * Provides:
 * - Accurate VSOP87 planet positions, Keplerian dwarf/moon positions, SBDB small bodies, and Horizons spacecraft
 * - Host-planet & host-moon pose around the Habitat Station (`hostBodyId`)
 * - Full Solar System Orrery scene coordinates centered at `focusOriginAu` (or floating host)
 *
 * @param {{
 *   jd: number,
 *   framingMode: FramingMode,
 *   hostBodyId: string,
 *   focusTarget: string,
 *   showUranus: boolean,
 *   showAllMoons: boolean,
 *   smallBodies: SmallBodyEntry[],
 *   spacecraftTracks?: SpacecraftTrack[]
 * }} params
 */
export function computeSolarSystemSnapshot(params) {
  const jd = Number.isFinite(params.jd) ? params.jd : 2451545.0;
  const framingMode = params.framingMode === 'true-scale' ? 'true-scale' : 'dramatic';
  const hostBody =
    SOLAR_SYSTEM_CATALOG.byId.get(params.hostBodyId) || SOLAR_SYSTEM_CATALOG.byId.get('704');
  const hostId = hostBody ? hostBody.id : '704';

  /** @type {Map<string, Vec3Tuple>} */
  const memo = new Map();
  const sunAu = evaluateBodyHeliocentricAu('10', jd, memo);

  // Build lookup map of active ephemeris positions in AU (heliocentric Three.js Y-up)
  const primaries = [];
  const dwarfs = [];
  const moons = [];

  for (const def of SOLAR_SYSTEM_CATALOG.list) {
    if (def.category === 'moon' && !params.showAllMoons && def.id !== hostId && def.parentId !== hostBody?.parentId) {
      continue;
    }
    const helioAu = evaluateBodyHeliocentricAu(def.id, jd, memo);
    const orientation = computeBodyOrientation(def.name, jd, def.rotation);
    const item = {
      ...def,
      helioAu,
      orientation,
    };
    if (def.category === 'star' || def.category === 'planet') {
      primaries.push(item);
    } else if (def.category === 'dwarf') {
      dwarfs.push(item);
    } else {
      moons.push(item);
    }
  }

  // Evaluate small bodies added via JPL SBDB
  const smallBodies = (params.smallBodies || []).map((sb) => {
    const helioAu = solveCetpvOrbit(sb.elements, jd);
    return {
      ...sb,
      helioAu,
    };
  });

  // Evaluate NASA JPL Horizons spacecraft trajectories
  const spacecraftList = params.spacecraftTracks || getBundledSpacecraftTracks();
  const spacecraft = spacecraftList.map((track) => {
    const helioAu = sampleSpacecraftPositionAtJd(track, jd);
    return {
      id: track.id,
      name: track.name,
      color: track.color,
      mission: track.mission || '',
      spanJd: track.spanJd,
      active: helioAu !== null,
      helioAu,
      track,
    };
  });

  // Host body & Parent Planet local frame for the Station
  const hostAu = evaluateBodyHeliocentricAu(hostId, jd, memo);
  const hostOrientation = computeBodyOrientation(hostBody.name, jd, hostBody.rotation);
  const parentId =
    hostBody.category === 'moon' && hostBody.parentId ? hostBody.parentId : null;
  const parentDef = parentId ? SOLAR_SYSTEM_CATALOG.byId.get(parentId) || null : null;
  const parentAu = parentId ? evaluateBodyHeliocentricAu(parentId, jd, memo) : null;
  const parentOrientation = parentDef
    ? computeBodyOrientation(parentDef.name, jd, parentDef.rotation)
    : null;

  // Authentic solar light unit vector arriving at the station host body
  const solarDir = normalizeVec3(
    sunAu[0] - hostAu[0],
    sunAu[1] - hostAu[1],
    sunAu[2] - hostAu[2]
  );

  // Floating origin for Solar System Orrery rendering:
  // If focusTarget === 'station' -> center around sunAu for global orrery OR around focus target!
  let focusOriginAu = sunAu;
  let focusLabel = 'Sun';
  if (params.focusTarget && params.focusTarget !== 'station' && params.focusTarget !== '10') {
    const scMatch = spacecraft.find((s) => s.id === params.focusTarget && s.helioAu);
    const sbMatch = smallBodies.find((s) => s.id === params.focusTarget);
    if (scMatch && scMatch.helioAu) {
      focusOriginAu = scMatch.helioAu;
      focusLabel = scMatch.name;
    } else if (sbMatch) {
      focusOriginAu = sbMatch.helioAu;
      focusLabel = sbMatch.name;
    } else if (SOLAR_SYSTEM_CATALOG.byId.has(params.focusTarget)) {
      focusOriginAu = evaluateBodyHeliocentricAu(params.focusTarget, jd, memo);
      focusLabel = SOLAR_SYSTEM_CATALOG.byId.get(params.focusTarget)?.name || 'Target';
    }
  } else if (params.focusTarget === 'station') {
    focusOriginAu = sunAu;
    focusLabel = `Station @ ${hostBody.name}`;
  }

  // Compute local host-orbiter placement (below/behind rotating habitat station at (0, 0, 0))
  const hostRadiusKm = Math.max(50, hostBody.radiusKm);
  const altitudeKm = Math.max(300, hostRadiusKm * 0.38);
  let hostRadiusScene = 660;
  let hostDistanceScene = 1080;

  if (framingMode === 'true-scale') {
    const ratio = hostRadiusKm / (hostRadiusKm + altitudeKm);
    hostDistanceScene = 2400;
    hostRadiusScene = hostDistanceScene * ratio;
  }

  // Keep host body cleanly below & slightly aft of station so dock & horizon read heroically
  let hostDir = normalizeVec3(-0.3, -0.87, -0.39);
  /** @type {Vec3Tuple} */
  let hostCenter = [
    hostDir[0] * hostDistanceScene,
    hostDir[1] * hostDistanceScene,
    hostDir[2] * hostDistanceScene,
  ];

  // Parent planet pose (e.g. Uranus seen from Oberon, Jupiter from Europa, Saturn from Titan, Earth from Moon)
  let parentCenter = null;
  let parentDir = null;
  let parentRadiusScene = 1120;
  let parentDistanceScene = 8800;

  if (parentDef && parentAu && parentOrientation) {
    const deltaParentAu = [
      parentAu[0] - hostAu[0],
      parentAu[1] - hostAu[1],
      parentAu[2] - hostAu[2],
    ];
    parentDir = normalizeVec3(deltaParentAu[0], deltaParentAu[1], deltaParentAu[2]);
    // Nudge host moon smoothly toward anti-parent direction so station orbits sub-parent limb
    hostDir = normalizeVec3(
      -0.28 - parentDir[0] * 0.22,
      -0.86,
      -0.36 - parentDir[2] * 0.22
    );
    hostCenter = [
      hostDir[0] * hostDistanceScene,
      hostDir[1] * hostDistanceScene,
      hostDir[2] * hostDistanceScene,
    ];

    const orbitKm = Math.max(
      parentDef.radiusKm * 2.5,
      Math.hypot(deltaParentAu[0], deltaParentAu[1], deltaParentAu[2]) * AU_TO_KM
    );
    if (framingMode === 'true-scale') {
      parentDistanceScene = 14500;
      parentRadiusScene = parentDistanceScene * (parentDef.radiusKm / orbitKm);
    } else {
      parentDistanceScene = 8800;
      parentRadiusScene = Math.max(640, Math.min(1850, (parentDef.radiusKm / 25559) * 1120));
    }

    parentCenter = /** @type {Vec3Tuple} */ ([
      parentDir[0] * parentDistanceScene,
      parentDir[1] * parentDistanceScene,
      parentDir[2] * parentDistanceScene,
    ]);
  }

  // Tidal-lock basis for the host body (when orbiting a parent, +Z faces parent planet)
  const lockZ = parentDir || normalizeVec3(0.4, 0.2, 0.9);
  const lockY = hostOrientation.poleDir;
  const rawX = crossVec3(lockY, lockZ);
  const lockX = normalizeVec3(rawX[0], rawX[1], rawX[2]);
  const trueY = crossVec3(lockZ, lockX);

  return {
    jd,
    framingMode,
    sunAu,
    solarDir,
    focusOriginAu,
    focusLabel,
    host: {
      def: hostBody,
      helioAu: hostAu,
      radiusScene: hostRadiusScene,
      distanceScene: hostDistanceScene,
      dir: hostDir,
      center: hostCenter,
      orientation: hostOrientation,
      basisX: lockX,
      basisY: normalizeVec3(trueY[0], trueY[1], trueY[2]),
      basisZ: lockZ,
    },
    parentPlanet:
      parentDef && parentCenter && parentDir && parentOrientation
        ? {
            def: parentDef,
            helioAu: parentAu,
            radiusScene: parentRadiusScene,
            distanceScene: parentDistanceScene,
            dir: parentDir,
            center: parentCenter,
            orientation: parentOrientation,
          }
        : null,
    primaries,
    dwarfs,
    moons,
    smallBodies,
    spacecraft,
  };
}

/**
 * Sample ecliptic orbit line vertices (AU, Three.js Y-up) for any catalog planet, dwarf, moon, or SBDB small body.
 * @param {CatalogBodyDef | SmallBodyEntry} bodyDef
 * @param {number} jd
 * @param {number} [segments=160]
 * @returns {Vec3Tuple[]}
 */
export function sampleBodyOrbitAu(bodyDef, jd, segments = 160) {
  const vsopKey = VSOP_KEY_BY_ID[bodyDef.id];
  if (vsopKey && vsopKey !== 'sun') {
    return samplePlanetOrbitPoints(
      /** @type {'mercury'|'venus'|'earth'|'mars'|'jupiter'|'saturn'|'uranus'|'neptune'} */ (
        vsopKey
      ),
      jd,
      segments
    );
  }
  if (bodyDef.elements) {
    return sampleKeplerOrbitPoints(bodyDef.elements, { segments, rMaxAu: 55 });
  }
  return [];
}

export { getSpacecraftPolylinePoints };
