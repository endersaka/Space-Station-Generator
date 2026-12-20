/**
 * @fileoverview Pure orbital centrifuge physics solver, comfort-zone clamping,
 * configuration defaults, randomization, and JSON serialization.
 */

import { ORBITAL_CONSTANTS, normalizeAngleDeg } from './orbitalEnvironment.js';
import {
  REALTIME_DAYS_PER_SEC,
  SOLAR_SYSTEM_DEFAULT_DAYS_PER_SEC,
  julianNow,
} from './julianDate.js';
import { SOLAR_SYSTEM_CATALOG } from './solarSystemState.js';

/** @typedef {import('../types/stationTypes.js').StationConfig} StationConfig */
/** @typedef {import('../types/stationTypes.js').PhysicsResult} PhysicsResult */
/** @typedef {import('../types/stationTypes.js').CrossSectionShape} CrossSectionShape */
/** @typedef {import('../types/stationTypes.js').AxisDirection} AxisDirection */
/** @typedef {import('../types/stationTypes.js').CrossSectionDimensions} CrossSectionDimensions */
/** @typedef {import('../types/stationTypes.js').CameraPreset} CameraPreset */

/** Standard Earth surface gravity in m/s^2. */
export const GRAVITY_EARTH = 9.80665;

/** Long-duration orbital habitat volume benchmark per sustainable crew member (m^3/crew). */
export const HABITABLE_VOLUME_PER_CREW_M3 = 200;

/**
 * Human centrifuge comfort & structural engineering bounds.
 * Above 4.0 RPM, Coriolis cross-coupled acceleration causes motion disorientation.
 */
export const COMFORT_LIMITS = Object.freeze({
  minRadiusM: 25,
  maxRadiusM: 500,
  minGravityG: 0.1,
  maxGravityG: 1.2,
  minRpm: 0.2,
  maxRpm: 4.0,
  optimalMaxRpm: 2.5,
  minSpokes: 2,
  maxSpokes: 12,
  minModules: 6,
  maxModules: 36,
  minSectionSizeM: 4,
  maxSectionSizeM: 42,
  minAxisLengthM: 20,
  maxAxisLengthM: 280,
  minAxisSectionM: 4,
  maxAxisSectionM: 32,
  minBayLengthM: 10,
  maxBayLengthM: 90,
  minBaySectionM: 8,
  maxBaySectionM: 60,
});

/**
 * Clamp a numeric value between min and max.
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function clampNumber(value, min, max) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/**
 * Validate and return a CrossSectionShape value.
 * @param {unknown} shape
 * @param {CrossSectionShape} fallback
 * @returns {CrossSectionShape}
 */
function sanitizeShape(shape, fallback) {
  return shape === 'square' || shape === 'rectangular' || shape === 'circular' ? shape : fallback;
}

/**
 * Sanitize a cross-section dimension block against given size bounds.
 * @param {Partial<CrossSectionDimensions> | undefined} dims
 * @param {CrossSectionDimensions} fallback
 * @param {number} minS
 * @param {number} maxS
 * @returns {CrossSectionDimensions}
 */
function sanitizeDimensions(dims, fallback, minS, maxS) {
  return {
    squareEdgeM: clampNumber(Number(dims?.squareEdgeM ?? fallback.squareEdgeM), minS, maxS),
    rectWidthM: clampNumber(Number(dims?.rectWidthM ?? fallback.rectWidthM), minS, maxS),
    rectHeightM: clampNumber(Number(dims?.rectHeightM ?? fallback.rectHeightM), minS, maxS),
    circleRadiusM: clampNumber(
      Number(dims?.circleRadiusM ?? fallback.circleRadiusM),
      minS / 2,
      maxS / 2
    ),
  };
}

/**
 * Create a clean default station configuration inside the optimal comfort zone.
 * @returns {StationConfig}
 */
export function createDefaultConfig() {
  return {
    crossSectionShape: 'rectangular',
    dimensions: {
      squareEdgeM: 14,
      rectWidthM: 16,
      rectHeightM: 11,
      circleRadiusM: 7.5,
    },
    centralAxis: {
      direction: 'both',
      lengthM: 65,
      shape: 'circular',
      dimensions: {
        squareEdgeM: 10,
        rectWidthM: 12,
        rectHeightM: 9,
        circleRadiusM: 5,
      },
    },
    dockingBays: {
      dorsal: {
        enabled: true,
        lengthM: 28,
        shape: 'rectangular',
        dimensions: {
          squareEdgeM: 22,
          rectWidthM: 26,
          rectHeightM: 18,
          circleRadiusM: 11,
        },
      },
      ventral: {
        enabled: true,
        lengthM: 24,
        shape: 'circular',
        dimensions: {
          squareEdgeM: 20,
          rectWidthM: 22,
          rectHeightM: 16,
          circleRadiusM: 10,
        },
      },
    },
    orbital: {
      framingMode: 'dramatic',
      ephemerisMode: 'manual',
      hostBodyId: '704',
      focusTarget: 'station',
      simulationJd: julianNow(),
      timeWarpDaysPerSec: REALTIME_DAYS_PER_SEC,
      showUranus: true,
      showOrbitLines: true,
      showSpacecraft: true,
      showAllMoons: true,
      orbitalMotion: true,
      orbitalPhaseDeg: 42,
      sunAngleDeg: 38,
      smallBodies: [],
    },
    ringRadiusM: 225,
    targetGravityG: 1.0,
    sizeUnit: 'radius',
    gravityUnit: 'g',
    spokeCount: 6,
    moduleCount: 18,
    modular: true,
    wireframe: false,
    cameraPreset: 'overview',
    detailLevel: 'high',
  };
}

/**
 * Sanitize structural dimensions and counts without mutating the input object.
 * @param {StationConfig} config
 * @returns {StationConfig}
 */
export function sanitizeConfig(config) {
  const defaults = createDefaultConfig();

  /** @type {AxisDirection} */
  const rawDir = config?.centralAxis?.direction;
  const axisDir =
    rawDir === 'positive' || rawDir === 'negative' || rawDir === 'both'
      ? rawDir
      : defaults.centralAxis.direction;

  return {
    crossSectionShape: sanitizeShape(config?.crossSectionShape, defaults.crossSectionShape),
    dimensions: sanitizeDimensions(
      config?.dimensions,
      defaults.dimensions,
      COMFORT_LIMITS.minSectionSizeM,
      COMFORT_LIMITS.maxSectionSizeM
    ),
    centralAxis: {
      direction: axisDir,
      lengthM: clampNumber(
        Number(config?.centralAxis?.lengthM ?? defaults.centralAxis.lengthM),
        COMFORT_LIMITS.minAxisLengthM,
        COMFORT_LIMITS.maxAxisLengthM
      ),
      shape: sanitizeShape(config?.centralAxis?.shape, defaults.centralAxis.shape),
      dimensions: sanitizeDimensions(
        config?.centralAxis?.dimensions,
        defaults.centralAxis.dimensions,
        COMFORT_LIMITS.minAxisSectionM,
        COMFORT_LIMITS.maxAxisSectionM
      ),
    },
    dockingBays: {
      dorsal: {
        enabled: Boolean(
          config?.dockingBays?.dorsal?.enabled ?? defaults.dockingBays.dorsal.enabled
        ),
        lengthM: clampNumber(
          Number(config?.dockingBays?.dorsal?.lengthM ?? defaults.dockingBays.dorsal.lengthM),
          COMFORT_LIMITS.minBayLengthM,
          COMFORT_LIMITS.maxBayLengthM
        ),
        shape: sanitizeShape(
          config?.dockingBays?.dorsal?.shape,
          defaults.dockingBays.dorsal.shape
        ),
        dimensions: sanitizeDimensions(
          config?.dockingBays?.dorsal?.dimensions,
          defaults.dockingBays.dorsal.dimensions,
          COMFORT_LIMITS.minBaySectionM,
          COMFORT_LIMITS.maxBaySectionM
        ),
      },
      ventral: {
        enabled: Boolean(
          config?.dockingBays?.ventral?.enabled ?? defaults.dockingBays.ventral.enabled
        ),
        lengthM: clampNumber(
          Number(config?.dockingBays?.ventral?.lengthM ?? defaults.dockingBays.ventral.lengthM),
          COMFORT_LIMITS.minBayLengthM,
          COMFORT_LIMITS.maxBayLengthM
        ),
        shape: sanitizeShape(
          config?.dockingBays?.ventral?.shape,
          defaults.dockingBays.ventral.shape
        ),
        dimensions: sanitizeDimensions(
          config?.dockingBays?.ventral?.dimensions,
          defaults.dockingBays.ventral.dimensions,
          COMFORT_LIMITS.minBaySectionM,
          COMFORT_LIMITS.maxBaySectionM
        ),
      },
    },
    orbital: {
      framingMode:
        config?.orbital?.framingMode === 'true-scale'
          ? 'true-scale'
          : defaults.orbital.framingMode,
      ephemerisMode:
        config?.orbital?.ephemerisMode === 'jpl-live'
          ? 'jpl-live'
          : defaults.orbital.ephemerisMode,
      hostBodyId:
        typeof config?.orbital?.hostBodyId === 'string' &&
        SOLAR_SYSTEM_CATALOG.byId.has(config.orbital.hostBodyId)
          ? config.orbital.hostBodyId
          : defaults.orbital.hostBodyId,
      focusTarget:
        typeof config?.orbital?.focusTarget === 'string' && config.orbital.focusTarget.trim()
          ? config.orbital.focusTarget.trim()
          : defaults.orbital.focusTarget,
      simulationJd: Number.isFinite(Number(config?.orbital?.simulationJd))
        ? clampNumber(Number(config.orbital.simulationJd), 2305447.5, 2600000.5)
        : defaults.orbital.simulationJd,
      timeWarpDaysPerSec: Number.isFinite(Number(config?.orbital?.timeWarpDaysPerSec))
        ? clampNumber(Number(config.orbital.timeWarpDaysPerSec), 0, 3650)
        : defaults.orbital.timeWarpDaysPerSec,
      showUranus: Boolean(config?.orbital?.showUranus ?? defaults.orbital.showUranus),
      showOrbitLines: Boolean(config?.orbital?.showOrbitLines ?? defaults.orbital.showOrbitLines),
      showSpacecraft: Boolean(config?.orbital?.showSpacecraft ?? defaults.orbital.showSpacecraft),
      showAllMoons: Boolean(config?.orbital?.showAllMoons ?? defaults.orbital.showAllMoons),
      orbitalMotion: Boolean(config?.orbital?.orbitalMotion ?? defaults.orbital.orbitalMotion),
      orbitalPhaseDeg: normalizeAngleDeg(
        Number(config?.orbital?.orbitalPhaseDeg ?? defaults.orbital.orbitalPhaseDeg)
      ),
      sunAngleDeg: normalizeAngleDeg(
        Number(config?.orbital?.sunAngleDeg ?? defaults.orbital.sunAngleDeg)
      ),
      smallBodies: Array.isArray(config?.orbital?.smallBodies)
        ? config.orbital.smallBodies.slice(0, 24)
        : [],
    },
    ringRadiusM: clampNumber(
      Number(config?.ringRadiusM ?? defaults.ringRadiusM),
      COMFORT_LIMITS.minRadiusM,
      COMFORT_LIMITS.maxRadiusM
    ),
    targetGravityG: Number.isFinite(Number(config?.targetGravityG))
      ? Number(config.targetGravityG)
      : defaults.targetGravityG,
    sizeUnit: config?.sizeUnit === 'diameter' ? 'diameter' : 'radius',
    gravityUnit: config?.gravityUnit === 'ms2' ? 'ms2' : 'g',
    spokeCount: Math.round(
      clampNumber(
        Number(config?.spokeCount ?? defaults.spokeCount),
        COMFORT_LIMITS.minSpokes,
        COMFORT_LIMITS.maxSpokes
      )
    ),
    moduleCount: Math.round(
      clampNumber(
        Number(config?.moduleCount ?? defaults.moduleCount),
        COMFORT_LIMITS.minModules,
        COMFORT_LIMITS.maxModules
      )
    ),
    modular: Boolean(config?.modular ?? defaults.modular),
    wireframe: Boolean(config?.wireframe ?? defaults.wireframe),
    cameraPreset:
      config?.cameraPreset === 'hub' ||
      config?.cameraPreset === 'ring' ||
      config?.cameraPreset === 'oberon' ||
      config?.cameraPreset === 'uranus' ||
      config?.cameraPreset === 'solar-system'
        ? config.cameraPreset
        : 'overview',
    detailLevel:
      config?.detailLevel === 'low' ||
      config?.detailLevel === 'medium' ||
      config?.detailLevel === 'high'
        ? config.detailLevel
        : defaults.detailLevel,
  };
}

/**
 * Compute capped cross-section area in square meters matching 3D structural proportions.
 * @param {CrossSectionShape} shape
 * @param {CrossSectionDimensions} dims
 * @param {number} maxWidthM
 * @param {number} maxHeightM
 * @returns {number}
 */
function computeSectionAreaM2(shape, dims, maxWidthM, maxHeightM) {
  if (shape === 'square') {
    const edge = Math.min(dims.squareEdgeM, maxWidthM);
    return edge * edge;
  }
  if (shape === 'rectangular') {
    const w = Math.min(dims.rectWidthM, maxWidthM);
    const h = Math.min(dims.rectHeightM, maxHeightM);
    return w * h;
  }
  const r = Math.min(dims.circleRadiusM, maxWidthM * 0.5);
  return Math.PI * r * r;
}

/**
 * Compute net pressurized habitable volume (m^3) and maximum sustainable crew
 * across the outer habitat ring, central axis arms, and pressurized aft docking bays.
 * @param {StationConfig} config
 * @param {number} effectiveRadiusM
 * @returns {{ habitableVolumeM3: number, maxSustainableCrew: number }}
 */
export function computeHabitableMetrics(config, effectiveRadiusM) {
  const ringAreaM2 = computeSectionAreaM2(
    config.crossSectionShape,
    config.dimensions,
    effectiveRadiusM * 0.42,
    effectiveRadiusM * 0.62
  );
  const ringCircumferenceM = 2 * Math.PI * effectiveRadiusM;
  const ringGrossVolM3 = ringAreaM2 * ringCircumferenceM;

  // Alternating habitat bays (even) vs utility/cargo segments (odd), plus hull wall/ECLSS allowance
  const habitatBays = Math.ceil(config.moduleCount / 2);
  const utilityBays = Math.floor(config.moduleCount / 2);
  const bayHabitableShare = (habitatBays + utilityBays * 0.35) / config.moduleCount;
  const modularCouplerFactor = config.modular ? 0.92 : 1.0;
  const ringHabitableM3 = ringGrossVolM3 * 0.78 * modularCouplerFactor * bayHabitableShare;

  // Pressurized central axis spine volume (0.65 interior occupancy along active arms)
  const axisMaxW = Math.max(12, effectiveRadiusM * 0.34);
  const axisAreaM2 = computeSectionAreaM2(
    config.centralAxis.shape,
    config.centralAxis.dimensions,
    axisMaxW,
    axisMaxW
  );
  const activeArms = config.centralAxis.direction === 'both' ? 2 : 1;
  const axisHabitableM3 = activeArms * config.centralAxis.lengthM * axisAreaM2 * 0.65;

  // Pressurized aft sections of active axial docking bays (first 44% behind open hangar mouth)
  const bayMaxSpan = Math.max(18, effectiveRadiusM * 0.48);
  let baysHabitableM3 = 0;
  for (const bay of [config.dockingBays.dorsal, config.dockingBays.ventral]) {
    if (!bay.enabled) continue;
    const bayAreaM2 = computeSectionAreaM2(bay.shape, bay.dimensions, bayMaxSpan, bayMaxSpan);
    baysHabitableM3 += bay.lengthM * 0.44 * bayAreaM2 * 0.7;
  }

  const habitableVolumeM3 = Math.round(ringHabitableM3 + axisHabitableM3 + baysHabitableM3);
  const maxSustainableCrew = Math.max(
    1,
    Math.floor(habitableVolumeM3 / HABITABLE_VOLUME_PER_CREW_M3)
  );

  return { habitableVolumeM3, maxSustainableCrew };
}

/**
 * Solve orbital ring spin physics from ring radius and target gravity,
 * enforcing human comfort-zone bounds on gravity and RPM.
 *
 * Physics:
 *   a_c = omega^2 * R
 *   omega = (2 * PI * RPM) / 60
 *   v_t = omega * R
 *
 * @param {StationConfig} rawConfig
 * @returns {PhysicsResult}
 */
export function solveStationPhysics(rawConfig) {
  const config = sanitizeConfig(rawConfig);
  const reasons = [];
  let clamped = false;

  // 1. Enforce artificial gravity comfort ceiling and floor
  let desiredG = config.targetGravityG;
  if (desiredG > COMFORT_LIMITS.maxGravityG) {
    desiredG = COMFORT_LIMITS.maxGravityG;
    clamped = true;
    reasons.push(
      `Target gravity clamped to ${COMFORT_LIMITS.maxGravityG.toFixed(2)} g comfort ceiling`
    );
  } else if (desiredG < COMFORT_LIMITS.minGravityG) {
    desiredG = COMFORT_LIMITS.minGravityG;
    clamped = true;
    reasons.push(
      `Target gravity raised to ${COMFORT_LIMITS.minGravityG.toFixed(2)} g minimum floor`
    );
  }

  const effectiveRadiusM = config.ringRadiusM;
  const desiredAccel = desiredG * GRAVITY_EARTH;
  const requiredOmega = Math.sqrt(desiredAccel / effectiveRadiusM);
  const requiredRpm = (requiredOmega * 60) / (2 * Math.PI);

  let rpm = requiredRpm;

  if (requiredRpm > COMFORT_LIMITS.maxRpm) {
    rpm = COMFORT_LIMITS.maxRpm;
    clamped = true;
    const omega = (rpm * 2 * Math.PI) / 60;
    const actualG = (omega * omega * effectiveRadiusM) / GRAVITY_EARTH;
    reasons.push(
      `Spin clamped to ${COMFORT_LIMITS.maxRpm.toFixed(2)} RPM comfort limit (effective gravity ${actualG.toFixed(2)} g)`
    );
  } else if (requiredRpm < COMFORT_LIMITS.minRpm) {
    rpm = COMFORT_LIMITS.minRpm;
    clamped = true;
    reasons.push(
      `Spin raised to ${COMFORT_LIMITS.minRpm.toFixed(2)} RPM minimum stability floor`
    );
  }

  const angularVelocityRadS = (rpm * 2 * Math.PI) / 60;
  const gravityMs2 = angularVelocityRadS * angularVelocityRadS * effectiveRadiusM;
  const gravityG = gravityMs2 / GRAVITY_EARTH;
  const tangentialVelocityMs = angularVelocityRadS * effectiveRadiusM;
  const { habitableVolumeM3, maxSustainableCrew } = computeHabitableMetrics(
    config,
    effectiveRadiusM
  );

  /** @type {'optimal' | 'caution' | 'clamped'} */
  let comfortStatus = 'optimal';
  if (clamped) {
    comfortStatus = 'clamped';
  } else if (rpm > COMFORT_LIMITS.optimalMaxRpm) {
    comfortStatus = 'caution';
  }

  return {
    effectiveRadiusM,
    effectiveDiameterM: effectiveRadiusM * 2,
    rpm,
    angularVelocityRadS,
    gravityMs2,
    gravityG,
    tangentialVelocityMs,
    habitableVolumeM3,
    maxSustainableCrew,
    clamped,
    clampReason: reasons.join(' · '),
    comfortStatus,
  };
}

/**
 * Generate a randomized yet physically comfortable space station configuration.
 * @param {StationConfig} currentConfig - Preserves user display preferences (units, wireframe, preset).
 * @param {() => number} [rng=Math.random] - Optional deterministic PRNG for testing.
 * @returns {StationConfig}
 */
export function randomizeStationConfig(currentConfig, rng = Math.random) {
  /** @type {CrossSectionShape[]} */
  const shapes = ['square', 'rectangular', 'circular'];
  /** @type {AxisDirection[]} */
  const dirs = ['both', 'positive', 'negative'];

  const shape = shapes[Math.floor(rng() * shapes.length)];
  const axisShape = shapes[Math.floor(rng() * shapes.length)];
  const axisDir = dirs[Math.floor(rng() * dirs.length)];

  const randInt = (min, max) => Math.floor(rng() * (max - min + 1)) + min;
  const randFloat = (min, max, step = 0.5) => {
    const raw = min + rng() * (max - min);
    return Math.round(raw / step) * step;
  };

  const targetGravityG = Number(randFloat(0.25, 1.05, 0.05).toFixed(2));
  const minSafeRadius = Math.max(
    65,
    Math.ceil((targetGravityG * GRAVITY_EARTH) / Math.pow((3.0 * 2 * Math.PI) / 60, 2))
  );
  const ringRadiusM = randInt(Math.min(minSafeRadius, 360), 420);

  const spokeCount = randInt(3, 10);
  const multiplier = randInt(2, 4);
  const moduleCount = Math.round(
    clampNumber(spokeCount * multiplier, COMFORT_LIMITS.minModules, COMFORT_LIMITS.maxModules)
  );

  const maxSection = Math.min(28, Math.max(8, Math.floor(ringRadiusM * 0.16)));

  const dorsalBayShape = shapes[Math.floor(rng() * shapes.length)];
  const ventralBayShape = shapes[Math.floor(rng() * shapes.length)];

  return sanitizeConfig({
    ...currentConfig,
    crossSectionShape: shape,
    dimensions: {
      squareEdgeM: randInt(8, maxSection),
      rectWidthM: randInt(8, maxSection),
      rectHeightM: randInt(6, Math.max(8, Math.floor(maxSection * 0.85))),
      circleRadiusM: Number(randFloat(4, maxSection * 0.5, 0.5).toFixed(1)),
    },
    centralAxis: {
      direction: axisDir,
      lengthM: randInt(35, 160),
      shape: axisShape,
      dimensions: {
        squareEdgeM: randInt(6, 18),
        rectWidthM: randInt(6, 20),
        rectHeightM: randInt(6, 18),
        circleRadiusM: Number(randFloat(3, 9, 0.5).toFixed(1)),
      },
    },
    dockingBays: {
      dorsal: {
        enabled: rng() > 0.25,
        lengthM: randInt(16, 48),
        shape: dorsalBayShape,
        dimensions: {
          squareEdgeM: randInt(14, 34),
          rectWidthM: randInt(16, 40),
          rectHeightM: randInt(12, 30),
          circleRadiusM: Number(randFloat(7, 17, 0.5).toFixed(1)),
        },
      },
      ventral: {
        enabled: rng() > 0.25,
        lengthM: randInt(16, 48),
        shape: ventralBayShape,
        dimensions: {
          squareEdgeM: randInt(14, 34),
          rectWidthM: randInt(16, 40),
          rectHeightM: randInt(12, 30),
          circleRadiusM: Number(randFloat(7, 17, 0.5).toFixed(1)),
        },
      },
    },
    ringRadiusM,
    targetGravityG,
    spokeCount,
    moduleCount,
    modular: rng() > 0.25,
  });
}

/**
 * Helper to format cross-section dimensions for JSON export.
 * @param {CrossSectionShape} shape
 * @param {CrossSectionDimensions} dims
 */
function formatSectionJson(shape, dims) {
  if (shape === 'square') {
    return { shape, edgeLengthMeters: dims.squareEdgeM };
  }
  if (shape === 'rectangular') {
    return { shape, widthMeters: dims.rectWidthM, heightMeters: dims.rectHeightM };
  }
  return {
    shape,
    radiusMeters: dims.circleRadiusM,
    diameterMeters: Number((dims.circleRadiusM * 2).toFixed(2)),
  };
}

/**
 * Serialize station configuration and computed telemetry into clean JSON.
 * @param {StationConfig} config
 * @param {PhysicsResult} physics
 * @returns {string}
 */
export function serializeStationConfig(config, physics) {
  const payload = {
    schema: 'orbital-habitat-ring/v2',
    configuration: {
      ringRadiusMeters: Number(physics.effectiveRadiusM.toFixed(2)),
      ringDiameterMeters: Number(physics.effectiveDiameterM.toFixed(2)),
      crossSection: formatSectionJson(config.crossSectionShape, config.dimensions),
      centralAxis: {
        direction: config.centralAxis.direction,
        lengthMeters: Number(config.centralAxis.lengthM.toFixed(1)),
        crossSection: formatSectionJson(
          config.centralAxis.shape,
          config.centralAxis.dimensions
        ),
      },
      dockingBays: {
        dorsal: {
          enabled: config.dockingBays.dorsal.enabled,
          lengthMeters: Number(config.dockingBays.dorsal.lengthM.toFixed(1)),
          crossSection: formatSectionJson(
            config.dockingBays.dorsal.shape,
            config.dockingBays.dorsal.dimensions
          ),
        },
        ventral: {
          enabled: config.dockingBays.ventral.enabled,
          lengthMeters: Number(config.dockingBays.ventral.lengthM.toFixed(1)),
          crossSection: formatSectionJson(
            config.dockingBays.ventral.shape,
            config.dockingBays.ventral.dimensions
          ),
        },
      },
      spokeCount: config.spokeCount,
      moduleCount: config.moduleCount,
      modularSegmentation: config.modular,
      detailLevel: config.detailLevel,
      orbitalEnvironment: {
        ephemerisMode: config.orbital.ephemerisMode,
        hostBodyId: config.orbital.hostBodyId,
        hostBodyName:
          SOLAR_SYSTEM_CATALOG.byId.get(config.orbital.hostBodyId)?.name || 'Oberon',
        focusTarget: config.orbital.focusTarget,
        simulationJd: Number(config.orbital.simulationJd.toFixed(4)),
        primaryBody: 'Oberon',
        oberonRadiusKm: ORBITAL_CONSTANTS.oberonRadiusKm,
        orbitalPeriodDays: ORBITAL_CONSTANTS.oberonOrbitalPeriodDays,
        uranusDistanceKm: ORBITAL_CONSTANTS.oberonOrbitDistanceKm,
        uranusRadiusKm: ORBITAL_CONSTANTS.uranusRadiusKm,
        uranusAxialTiltDeg: ORBITAL_CONSTANTS.uranusAxialTiltDeg,
        framingMode: config.orbital.framingMode,
        showUranus: config.orbital.showUranus,
        showOrbitLines: config.orbital.showOrbitLines,
        showSpacecraft: config.orbital.showSpacecraft,
        orbitalPhaseDeg: Number(config.orbital.orbitalPhaseDeg.toFixed(1)),
        sunAngleDeg: Number(config.orbital.sunAngleDeg.toFixed(1)),
        smallBodiesCount: config.orbital.smallBodies.length,
      },
    },
    telemetry: {
      rpm: Number(physics.rpm.toFixed(3)),
      artificialGravityG: Number(physics.gravityG.toFixed(3)),
      artificialGravityMs2: Number(physics.gravityMs2.toFixed(3)),
      tangentialRimVelocityMs: Number(physics.tangentialVelocityMs.toFixed(2)),
      habitableVolumeM3: physics.habitableVolumeM3,
      maxSustainableCrew: physics.maxSustainableCrew,
      comfortStatus: physics.comfortStatus,
      clampedToComfortZone: physics.clamped,
      ...(physics.clampReason ? { clampReason: physics.clampReason } : {}),
    },
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Resolve view-aware Time Warp speed when switching between station/host close-up presets
 * (Real-Time 1x default) and zoomed-out Solar System overview (faster multi-day/s default).
 * Respects explicit user overrides unless transitioning without a manual lock.
 *
 * @param {CameraPreset} prevPreset
 * @param {CameraPreset} nextPreset
 * @param {number} currentWarp
 * @param {boolean} [hasManualOverride=false]
 * @returns {number}
 */
export function resolveTimeWarpForCameraPreset(
  prevPreset,
  nextPreset,
  currentWarp,
  hasManualOverride = false
) {
  if (hasManualOverride) return currentWarp;
  if (prevPreset !== 'solar-system' && nextPreset === 'solar-system') {
    return SOLAR_SYSTEM_DEFAULT_DAYS_PER_SEC;
  }
  if (prevPreset === 'solar-system' && nextPreset !== 'solar-system') {
    return REALTIME_DAYS_PER_SEC;
  }
  return currentWarp;
}
