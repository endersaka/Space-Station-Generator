/**
 * @fileoverview Declarative data schemas driving UI controls, buttons, options, and telemetry.
 */

import { COMFORT_LIMITS } from '../physics/stationPhysics.js';
import {
  HOUR_PER_SEC_DAYS_PER_SEC,
  REALTIME_DAYS_PER_SEC,
  SOLAR_SYSTEM_DEFAULT_DAYS_PER_SEC,
} from '../physics/julianDate.js';
import {
  FOCUS_TARGET_OPTIONS,
  STATION_HOST_OPTIONS,
  getHostCameraPresetMeta,
} from '../physics/solarSystemState.js';

/**
 * @typedef {Object} SegmentedOption
 * @property {string} value
 * @property {string} label
 */

/** @type {SegmentedOption[]} */
export const CAMERA_PRESETS = [
  { value: 'overview', label: 'Overview' },
  { value: 'hub', label: 'Hub & Spokes' },
  { value: 'ring', label: 'Ring Close-up' },
  { value: 'oberon', label: 'Oberon Horizon' },
  { value: 'uranus', label: 'Uranus View' },
  { value: 'solar-system', label: 'Solar System' },
];

/**
 * Build host-adapted camera preset options for the active Station Host body.
 * @param {string} hostBodyId
 * @returns {SegmentedOption[]}
 */
export function getCameraPresetsForHost(hostBodyId) {
  const meta = getHostCameraPresetMeta(hostBodyId);
  return CAMERA_PRESETS.map((opt) => {
    if (opt.value === 'oberon') {
      return { ...opt, label: meta.horizonLabel };
    }
    if (opt.value === 'uranus') {
      return { ...opt, label: meta.companionLabel };
    }
    return opt;
  });
}

/** @type {SegmentedOption[]} */
export const EPHEMERIS_MODES = [
  { value: 'manual', label: 'Manual Comic' },
  { value: 'jpl-live', label: 'Live JPL (JD)' },
];

/** @type {SegmentedOption[]} */
export const FRAMING_MODES = [
  { value: 'dramatic', label: 'Comic / Dramatic' },
  { value: 'true-scale', label: 'True Scale' },
];

/** @type {SegmentedOption[]} */
export const DETAIL_LEVELS = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium' },
  { value: 'high', label: 'High' },
];

/**
 * Quick Julian epoch presets showcasing bundled NASA JPL Horizons encounters & present day.
 */
export const EPOCH_PRESETS = [
  { id: 'now', label: 'Now', jd: null },
  { id: 'voyager2-uranus', label: '1986 Uranus', jd: 2446455.25 },
  { id: 'cassini-saturn', label: '2006 Saturn', jd: 2453900.5 },
  { id: 'newhorizons-pluto', label: '2015 Pluto', jd: 2457217.99 },
];

/**
 * Selectable Julian Day simulation progression rates.
 */
export const TIME_WARP_OPTIONS = [
  { value: '0', label: 'Paused (0 d/s)' },
  { value: String(REALTIME_DAYS_PER_SEC), label: 'Real-Time (1x)' },
  { value: String(HOUR_PER_SEC_DAYS_PER_SEC), label: '1 hour / s' },
  { value: '1', label: '1 day / s' },
  { value: String(SOLAR_SYSTEM_DEFAULT_DAYS_PER_SEC), label: '10 days / s' },
  { value: '30', label: '30 days / s' },
  { value: '120', label: '120 days / s' },
  { value: '365', label: '1 year / s' },
];

/**
 * Curated JPL SBDB quick-lookup objects.
 */
export const SBDB_QUICK_PRESETS = [
  { query: '1P', label: '1P/Halley' },
  { query: '433', label: '433 Eros' },
  { query: '99942', label: '99942 Apophis' },
  { query: '2I', label: '2I/Borisov' },
];

export const HOST_BODY_OPTIONS = STATION_HOST_OPTIONS.map((item) => ({
  value: item.id,
  label: item.label,
}));

export const SOLAR_FOCUS_OPTIONS = [
  ...FOCUS_TARGET_OPTIONS.map((item) => ({ value: item.id, label: item.label })),
  { value: '-31', label: 'Voyager 1 (JPL Horizons)' },
  { value: '-32', label: 'Voyager 2 (JPL Horizons)' },
  { value: '-82', label: 'Cassini (1997–2017)' },
  { value: '-98', label: 'New Horizons (JPL Horizons)' },
  { value: '-96', label: 'Parker Solar Probe' },
];

/** @type {Array<{ label: string, className: string, action: string, attrs?: Record<string, string> }>} */
export const DOCK_ACTIONS = [
  {
    label: 'Wireframe',
    className: 'btn-outline',
    action: 'wireframe',
    attrs: { 'aria-pressed': 'false' },
  },
  {
    label: 'Randomize Station',
    className: 'btn-outline',
    action: 'randomize',
  },
  {
    label: 'Copy Config JSON',
    className: 'btn-primary',
    action: 'copy-json',
  },
  {
    label: 'Collapse',
    className: 'btn-outline',
    action: 'collapse',
    attrs: { 'aria-expanded': 'true' },
  },
];

/** @type {SegmentedOption[]} */
export const SHAPE_OPTIONS = [
  { value: 'square', label: 'Square' },
  { value: 'rectangular', label: 'Rectangular' },
  { value: 'circular', label: 'Circular' },
];

/** @type {SegmentedOption[]} */
export const AXIS_DIRECTIONS = [
  { value: 'both', label: 'Both' },
  { value: 'positive', label: '+Y' },
  { value: 'negative', label: '-Y' },
];

/** @type {SegmentedOption[]} */
export const BAY_TARGETS = [
  { value: 'dorsal', label: 'Top (+Y)' },
  { value: 'ventral', label: 'Bottom (-Y)' },
];

/** @type {SegmentedOption[]} */
export const SIZE_UNITS = [
  { value: 'radius', label: 'Radius' },
  { value: 'diameter', label: 'Diameter' },
];

/** @type {SegmentedOption[]} */
export const GRAVITY_UNITS = [
  { value: 'g', label: 'g' },
  { value: 'ms2', label: 'm/s²' },
];

/**
 * Ring cross-section dimension slider descriptors.
 */
export const DIMENSION_FIELDS = [
  {
    key: 'squareEdgeM',
    shape: 'square',
    label: 'Edge Length (m)',
    ariaLabel: 'Square edge length in meters',
    min: COMFORT_LIMITS.minSectionSizeM,
    max: COMFORT_LIMITS.maxSectionSizeM,
    step: 0.5,
  },
  {
    key: 'rectWidthM',
    shape: 'rectangular',
    label: 'Radial Width (m)',
    ariaLabel: 'Rectangular width in meters',
    min: COMFORT_LIMITS.minSectionSizeM,
    max: COMFORT_LIMITS.maxSectionSizeM,
    step: 0.5,
  },
  {
    key: 'rectHeightM',
    shape: 'rectangular',
    label: 'Axial Height (m)',
    ariaLabel: 'Rectangular height in meters',
    min: COMFORT_LIMITS.minSectionSizeM,
    max: COMFORT_LIMITS.maxSectionSizeM,
    step: 0.5,
  },
  {
    key: 'circleSize',
    shape: 'circular',
    label: 'Tube Radius (m)',
    ariaLabel: 'Circular cross-section size in meters',
    min: COMFORT_LIMITS.minSectionSizeM / 2,
    max: COMFORT_LIMITS.maxSectionSizeM / 2,
    step: 0.5,
  },
];

/**
 * Central axis cross-section dimension slider descriptors.
 */
export const AXIS_DIMENSION_FIELDS = [
  {
    key: 'axisSquareEdgeM',
    shape: 'square',
    label: 'Axis Edge (m)',
    ariaLabel: 'Central axis square edge length in meters',
    min: COMFORT_LIMITS.minAxisSectionM,
    max: COMFORT_LIMITS.maxAxisSectionM,
    step: 0.5,
  },
  {
    key: 'axisRectWidthM',
    shape: 'rectangular',
    label: 'Axis Width X (m)',
    ariaLabel: 'Central axis width X in meters',
    min: COMFORT_LIMITS.minAxisSectionM,
    max: COMFORT_LIMITS.maxAxisSectionM,
    step: 0.5,
  },
  {
    key: 'axisRectHeightM',
    shape: 'rectangular',
    label: 'Axis Depth Z (m)',
    ariaLabel: 'Central axis depth Z in meters',
    min: COMFORT_LIMITS.minAxisSectionM,
    max: COMFORT_LIMITS.maxAxisSectionM,
    step: 0.5,
  },
  {
    key: 'axisCircleSize',
    shape: 'circular',
    label: 'Axis Radius (m)',
    ariaLabel: 'Central axis circular size in meters',
    min: COMFORT_LIMITS.minAxisSectionM / 2,
    max: COMFORT_LIMITS.maxAxisSectionM / 2,
    step: 0.5,
  },
];

/**
 * Axial docking bay cross-section dimension slider descriptors.
 */
export const BAY_DIMENSION_FIELDS = [
  {
    key: 'baySquareEdgeM',
    shape: 'square',
    label: 'Bay Edge (m)',
    ariaLabel: 'Docking bay square edge length in meters',
    min: COMFORT_LIMITS.minBaySectionM,
    max: COMFORT_LIMITS.maxBaySectionM,
    step: 0.5,
  },
  {
    key: 'bayRectWidthM',
    shape: 'rectangular',
    label: 'Bay Width X (m)',
    ariaLabel: 'Docking bay width X in meters',
    min: COMFORT_LIMITS.minBaySectionM,
    max: COMFORT_LIMITS.maxBaySectionM,
    step: 0.5,
  },
  {
    key: 'bayRectHeightM',
    shape: 'rectangular',
    label: 'Bay Depth Z (m)',
    ariaLabel: 'Docking bay depth Z in meters',
    min: COMFORT_LIMITS.minBaySectionM,
    max: COMFORT_LIMITS.maxBaySectionM,
    step: 0.5,
  },
  {
    key: 'bayCircleSize',
    shape: 'circular',
    label: 'Bay Radius (m)',
    ariaLabel: 'Docking bay circular size in meters',
    min: COMFORT_LIMITS.minBaySectionM / 2,
    max: COMFORT_LIMITS.maxBaySectionM / 2,
    step: 0.5,
  },
];

/**
 * Structural count slider descriptors.
 */
export const STRUCTURE_FIELDS = [
  {
    key: 'spokeCount',
    label: 'Spoke Count',
    ariaLabel: 'Spoke count',
    min: COMFORT_LIMITS.minSpokes,
    max: COMFORT_LIMITS.maxSpokes,
    step: 1,
  },
  {
    key: 'moduleCount',
    label: 'Module Count',
    ariaLabel: 'Module count',
    min: COMFORT_LIMITS.minModules,
    max: COMFORT_LIMITS.maxModules,
    step: 1,
  },
];

/**
 * Live telemetry metric descriptors rendered from #telemetry-metric-template.
 */
export const TELEMETRY_METRICS = [
  {
    id: 'rpm',
    label: 'Spin Rate',
    outputs: [{ key: 'rpm', testId: 'telemetry-rpm', unit: 'RPM', initial: '0.00' }],
  },
  {
    id: 'gravity',
    label: 'Artificial Gravity',
    outputs: [
      { key: 'gravityG', testId: 'telemetry-gravity-g', unit: 'g', initial: '0.00' },
      { key: 'gravityMs2', testId: 'telemetry-gravity-ms2', unit: 'm/s²', initial: '0.00' },
    ],
  },
  {
    id: 'velocity',
    label: 'Rim Velocity',
    outputs: [{ key: 'velocity', testId: 'telemetry-velocity', unit: 'm/s', initial: '0.0' }],
  },
  {
    id: 'habitableVolume',
    label: 'Habitable Volume',
    outputs: [{ key: 'habitableVolume', testId: 'telemetry-volume', unit: 'm³', initial: '0' }],
  },
  {
    id: 'maxCrew',
    label: 'Max Sustainable Crew',
    outputs: [{ key: 'maxCrew', testId: 'telemetry-crew', unit: 'crew', initial: '0' }],
  },
];
