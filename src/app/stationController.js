/**
 * @fileoverview Application state controller coordinating data-driven UI controls,
 * telemetry updates, orbital physics solving, and the Three.js 3D viewport.
 */

import {
  COMFORT_LIMITS,
  GRAVITY_EARTH,
  createDefaultConfig,
  randomizeStationConfig,
  sanitizeConfig,
  serializeStationConfig,
  solveStationPhysics,
} from '../physics/stationPhysics.js';
import { createStationViewport } from '../station/stationViewport.js';
import {
  AXIS_DIMENSION_FIELDS,
  AXIS_DIRECTIONS,
  BAY_DIMENSION_FIELDS,
  BAY_TARGETS,
  CAMERA_PRESETS,
  DETAIL_LEVELS,
  DIMENSION_FIELDS,
  DOCK_ACTIONS,
  FRAMING_MODES,
  GRAVITY_UNITS,
  SHAPE_OPTIONS,
  SIZE_UNITS,
  STRUCTURE_FIELDS,
} from '../ui/controlsSchema.js';
import { createElement } from '../ui/domBuilder.js';
import { createTelemetryView } from '../ui/telemetryView.js';

/** @typedef {import('../types/stationTypes.js').StationConfig} StationConfig */
/** @typedef {import('../types/stationTypes.js').PhysicsResult} PhysicsResult */
/** @typedef {import('../components/segmented-control.js').SegmentedControlElement} SegmentedControlElement */
/** @typedef {import('../components/range-number-input.js').RangeNumberInputElement} RangeNumberInputElement */

/**
 * Populate a <select> element from { value, label } option descriptors.
 * @param {HTMLSelectElement} selectEl
 * @param {Array<{ value: string, label: string }>} options
 */
function populateSelectOptions(selectEl, options) {
  for (const opt of options) {
    selectEl.appendChild(
      createElement('option', {
        textContent: opt.label,
        attrs: { value: opt.value },
      })
    );
  }
}

/**
 * Initialize and wire the Orbital Habitat Ring application in the document.
 * @returns {{ dispose: () => void }}
 */
export function initStationApp() {
  /** @type {StationConfig} */
  let config = createDefaultConfig();
  /** @type {PhysicsResult} */
  let physics = solveStationPhysics(config);
  /** @type {'dorsal' | 'ventral'} */
  let activeBayTarget = 'dorsal';
  let copyTimer = 0;

  // Query semantic HTML mount points
  const stageEl = /** @type {HTMLElement} */ (
    document.querySelector('[data-testid="viewport-container"]')
  );
  const telemetryHost = /** @type {HTMLElement} */ (
    document.querySelector('[data-mount="telemetry-strip"]')
  );
  const actionsHost = /** @type {HTMLElement} */ (
    document.querySelector('[data-mount="dock-actions"]')
  );
  const dimFieldsHost = /** @type {HTMLElement} */ (
    document.querySelector('[data-mount="dimension-fields"]')
  );
  const structFieldsHost = /** @type {HTMLElement} */ (
    document.querySelector('[data-mount="structure-fields"]')
  );
  const axisDimFieldsHost = /** @type {HTMLElement} */ (
    document.querySelector('[data-mount="axis-dimension-fields"]')
  );
  const bayDimFieldsHost = /** @type {HTMLElement} */ (
    document.querySelector('[data-mount="bay-dimension-fields"]')
  );
  const bayDimsWrap = /** @type {HTMLElement} */ (
    document.querySelector('[data-el="bay-dims-wrap"]')
  );

  const presetControl = /** @type {SegmentedControlElement} */ (
    document.querySelector('[data-control="camera-preset"]')
  );
  const detailLevelControl = /** @type {SegmentedControlElement} */ (
    document.querySelector('[data-control="detail-level"]')
  );
  const axisDirControl = /** @type {SegmentedControlElement} */ (
    document.querySelector('[data-control="axis-direction"]')
  );
  const bayTargetControl = /** @type {SegmentedControlElement} */ (
    document.querySelector('[data-control="bay-target"]')
  );
  const sizeUnitControl = /** @type {SegmentedControlElement} */ (
    document.querySelector('[data-control="size-unit"]')
  );
  const gravityUnitControl = /** @type {SegmentedControlElement} */ (
    document.querySelector('[data-control="gravity-unit"]')
  );
  const framingModeControl = /** @type {SegmentedControlElement} */ (
    document.querySelector('[data-control="framing-mode"]')
  );

  const shapeSelect = /** @type {HTMLSelectElement} */ (
    document.querySelector('[data-control="shape"]')
  );
  const axisShapeSelect = /** @type {HTMLSelectElement} */ (
    document.querySelector('[data-control="axis-shape"]')
  );
  const bayShapeSelect = /** @type {HTMLSelectElement} */ (
    document.querySelector('[data-control="bay-shape"]')
  );
  const modularCheckbox = /** @type {HTMLInputElement} */ (
    document.querySelector('[data-control="modular"]')
  );
  const bayDorsalCheckbox = /** @type {HTMLInputElement} */ (
    document.querySelector('[data-control="bay-dorsal"]')
  );
  const bayVentralCheckbox = /** @type {HTMLInputElement} */ (
    document.querySelector('[data-control="bay-ventral"]')
  );
  const showUranusCheckbox = /** @type {HTMLInputElement} */ (
    document.querySelector('[data-control="show-uranus"]')
  );
  const orbitalMotionCheckbox = /** @type {HTMLInputElement} */ (
    document.querySelector('[data-control="orbital-motion"]')
  );
  const oberonMapInput = /** @type {HTMLInputElement} */ (
    document.querySelector('[data-control="oberon-map-input"]')
  );
  const loadOberonMapBtn = /** @type {HTMLButtonElement} */ (
    document.querySelector('[data-action="load-oberon-map"]')
  );
  const resetOberonMapBtn = /** @type {HTMLButtonElement} */ (
    document.querySelector('[data-action="reset-oberon-map"]')
  );

  const axisLengthInput = /** @type {RangeNumberInputElement} */ (
    document.querySelector('range-number-input[data-field="axisLength"]')
  );
  const bayLengthInput = /** @type {RangeNumberInputElement} */ (
    document.querySelector('range-number-input[data-field="bayLength"]')
  );
  const ringSizeInput = /** @type {RangeNumberInputElement} */ (
    document.querySelector('range-number-input[data-field="ringSize"]')
  );
  const targetGravityInput = /** @type {RangeNumberInputElement} */ (
    document.querySelector('range-number-input[data-field="targetGravity"]')
  );
  const orbitalPhaseInput = /** @type {RangeNumberInputElement} */ (
    document.querySelector('range-number-input[data-field="orbitalPhaseDeg"]')
  );
  const sunAngleInput = /** @type {RangeNumberInputElement} */ (
    document.querySelector('range-number-input[data-field="sunAngleDeg"]')
  );

  const clampBanner = /** @type {HTMLElement} */ (
    document.querySelector('[data-el="clamp-banner"]')
  );
  const clampText = /** @type {HTMLElement} */ (
    document.querySelector('[data-el="clamp-text"]')
  );
  const fallbackEl = /** @type {HTMLElement} */ (
    document.querySelector('[data-el="context-fallback"]')
  );

  // 1. Hydrate data-driven segmented controls
  presetControl.setOptions(CAMERA_PRESETS, config.cameraPreset);
  detailLevelControl.setOptions(DETAIL_LEVELS, config.detailLevel);
  axisDirControl.setOptions(AXIS_DIRECTIONS, config.centralAxis.direction);
  bayTargetControl.setOptions(BAY_TARGETS, activeBayTarget);
  sizeUnitControl.setOptions(SIZE_UNITS, config.sizeUnit);
  gravityUnitControl.setOptions(GRAVITY_UNITS, config.gravityUnit);
  framingModeControl.setOptions(FRAMING_MODES, config.orbital.framingMode);

  // 2. Render dock action buttons dynamically from DOCK_ACTIONS schema
  /** @type {Record<string, HTMLButtonElement>} */
  const actionButtons = {};
  for (const spec of DOCK_ACTIONS) {
    const btn = createElement('button', {
      className: spec.className,
      textContent: spec.label,
      attrs: { type: 'button', ...(spec.attrs ?? {}) },
      dataset: { action: spec.action },
    });
    actionButtons[spec.action] = btn;
    actionsHost.appendChild(btn);
  }

  // 3. Populate cross-section shape <select> options from SHAPE_OPTIONS
  populateSelectOptions(shapeSelect, SHAPE_OPTIONS);
  populateSelectOptions(axisShapeSelect, SHAPE_OPTIONS);
  populateSelectOptions(bayShapeSelect, SHAPE_OPTIONS);

  // 4. Generate ring, central axis, and docking bay <range-number-input> fields from schemas
  /** @type {Record<string, { el: RangeNumberInputElement, shape?: string }>} */
  const fieldInputs = {
    axisLength: { el: axisLengthInput },
    bayLength: { el: bayLengthInput },
    ringSize: { el: ringSizeInput },
    targetGravity: { el: targetGravityInput },
    orbitalPhaseDeg: { el: orbitalPhaseInput },
    sunAngleDeg: { el: sunAngleInput },
  };

  orbitalPhaseInput.configure({
    label: 'Orbital Phase (°)',
    ariaLabel: 'Orbital phase around Uranus in degrees',
    min: 0,
    max: 360,
    step: 1,
    value: config.orbital.orbitalPhaseDeg,
  });

  sunAngleInput.configure({
    label: 'Sun Angle (°)',
    ariaLabel: 'Solar illumination azimuth angle in degrees',
    min: 0,
    max: 360,
    step: 1,
    value: config.orbital.sunAngleDeg,
  });

  axisLengthInput.configure({
    label: 'Extrusion Length (m)',
    ariaLabel: 'Central axis extrusion length in meters',
    min: COMFORT_LIMITS.minAxisLengthM,
    max: COMFORT_LIMITS.maxAxisLengthM,
    step: 1,
    value: config.centralAxis.lengthM,
  });

  bayLengthInput.configure({
    label: 'Bay Length (m)',
    ariaLabel: 'Axial docking bay length in meters',
    min: COMFORT_LIMITS.minBayLengthM,
    max: COMFORT_LIMITS.maxBayLengthM,
    step: 1,
    value: config.dockingBays[activeBayTarget].lengthM,
  });

  for (const field of DIMENSION_FIELDS) {
    const el = /** @type {RangeNumberInputElement} */ (
      createElement('range-number-input', {
        dataset: { field: field.key, dimShape: field.shape },
      })
    );
    el.configure(field);
    dimFieldsHost.appendChild(el);
    fieldInputs[field.key] = { el, shape: field.shape };
  }

  for (const field of AXIS_DIMENSION_FIELDS) {
    const el = /** @type {RangeNumberInputElement} */ (
      createElement('range-number-input', {
        dataset: { field: field.key, dimShape: field.shape },
      })
    );
    el.configure(field);
    axisDimFieldsHost.appendChild(el);
    fieldInputs[field.key] = { el, shape: field.shape };
  }

  for (const field of BAY_DIMENSION_FIELDS) {
    const el = /** @type {RangeNumberInputElement} */ (
      createElement('range-number-input', {
        dataset: { field: field.key, dimShape: field.shape },
      })
    );
    el.configure(field);
    bayDimFieldsHost.appendChild(el);
    fieldInputs[field.key] = { el, shape: field.shape };
  }

  for (const field of STRUCTURE_FIELDS) {
    const el = /** @type {RangeNumberInputElement} */ (
      createElement('range-number-input', {
        dataset: { field: field.key },
      })
    );
    el.configure(field);
    structFieldsHost.appendChild(el);
    fieldInputs[field.key] = { el };
  }

  // 5. Mount telemetry strip & Three.js viewport
  const telemetry = createTelemetryView(telemetryHost);
  const viewport = createStationViewport(stageEl, config, physics, {
    onContextLost: () => {
      fallbackEl.hidden = false;
    },
    onAngleSample: (deg) => {
      document.body.dataset.stationAngle = String(deg);
    },
  });

  function syncUI() {
    telemetry.update(physics);

    document.body.dataset.stationShape = config.crossSectionShape;
    document.body.dataset.stationRpm = physics.rpm.toFixed(2);
    document.body.dataset.stationClamped = String(physics.clamped);
    document.body.dataset.detailLevel = config.detailLevel;
    document.body.dataset.habitableVolume = String(physics.habitableVolumeM3);
    document.body.dataset.maxCrew = String(physics.maxSustainableCrew);
    document.body.dataset.cameraPreset = config.cameraPreset;
    document.body.dataset.framingMode = config.orbital.framingMode;
    document.body.dataset.showUranus = String(config.orbital.showUranus);
    document.body.dataset.orbitalPhase = String(Math.round(config.orbital.orbitalPhaseDeg));
    document.body.dataset.sunAngle = String(Math.round(config.orbital.sunAngleDeg));

    presetControl.setValue(config.cameraPreset);
    detailLevelControl.setValue(config.detailLevel);
    axisDirControl.setValue(config.centralAxis.direction);
    bayTargetControl.setValue(activeBayTarget);
    sizeUnitControl.setValue(config.sizeUnit);
    gravityUnitControl.setValue(config.gravityUnit);
    framingModeControl.setValue(config.orbital.framingMode);

    const wireBtn = actionButtons.wireframe;
    wireBtn.setAttribute('aria-pressed', String(config.wireframe));
    wireBtn.textContent = config.wireframe ? 'Solid Mesh' : 'Wireframe';

    const activeBay = config.dockingBays[activeBayTarget];

    shapeSelect.value = config.crossSectionShape;
    axisShapeSelect.value = config.centralAxis.shape;
    bayShapeSelect.value = activeBay.shape;
    modularCheckbox.checked = config.modular;
    bayDorsalCheckbox.checked = config.dockingBays.dorsal.enabled;
    bayVentralCheckbox.checked = config.dockingBays.ventral.enabled;
    showUranusCheckbox.checked = config.orbital.showUranus;
    orbitalMotionCheckbox.checked = config.orbital.orbitalMotion;

    orbitalPhaseInput.configure({ value: Math.round(config.orbital.orbitalPhaseDeg) });
    sunAngleInput.configure({ value: Math.round(config.orbital.sunAngleDeg) });

    bayDimsWrap.classList.toggle('is-inactive', !activeBay.enabled);

    // Show only dimension inputs matching active ring, axis, and active docking bay shapes
    dimFieldsHost.classList.toggle('is-single', config.crossSectionShape !== 'rectangular');
    for (const field of DIMENSION_FIELDS) {
      const entry = fieldInputs[field.key];
      entry.el.classList.toggle('is-hidden', entry.shape !== config.crossSectionShape);
    }

    axisDimFieldsHost.classList.toggle('is-single', config.centralAxis.shape !== 'rectangular');
    for (const field of AXIS_DIMENSION_FIELDS) {
      const entry = fieldInputs[field.key];
      entry.el.classList.toggle('is-hidden', entry.shape !== config.centralAxis.shape);
    }

    bayDimFieldsHost.classList.toggle('is-single', activeBay.shape !== 'rectangular');
    for (const field of BAY_DIMENSION_FIELDS) {
      const entry = fieldInputs[field.key];
      entry.el.classList.toggle('is-hidden', entry.shape !== activeBay.shape);
    }

    const isDiameter = config.sizeUnit === 'diameter';

    // Update ring dimensions
    fieldInputs.squareEdgeM.el.configure({ value: config.dimensions.squareEdgeM });
    fieldInputs.rectWidthM.el.configure({ value: config.dimensions.rectWidthM });
    fieldInputs.rectHeightM.el.configure({ value: config.dimensions.rectHeightM });
    fieldInputs.circleSize.el.configure({
      label: isDiameter ? 'Tube Diameter (m)' : 'Tube Radius (m)',
      min: isDiameter ? COMFORT_LIMITS.minSectionSizeM : COMFORT_LIMITS.minSectionSizeM / 2,
      max: isDiameter ? COMFORT_LIMITS.maxSectionSizeM : COMFORT_LIMITS.maxSectionSizeM / 2,
      step: isDiameter ? 1 : 0.5,
      value: isDiameter
        ? Number((config.dimensions.circleRadiusM * 2).toFixed(1))
        : config.dimensions.circleRadiusM,
    });

    // Update central axis dimensions
    axisLengthInput.configure({ value: config.centralAxis.lengthM });
    fieldInputs.axisSquareEdgeM.el.configure({ value: config.centralAxis.dimensions.squareEdgeM });
    fieldInputs.axisRectWidthM.el.configure({ value: config.centralAxis.dimensions.rectWidthM });
    fieldInputs.axisRectHeightM.el.configure({ value: config.centralAxis.dimensions.rectHeightM });
    fieldInputs.axisCircleSize.el.configure({
      label: isDiameter ? 'Axis Diameter (m)' : 'Axis Radius (m)',
      min: isDiameter ? COMFORT_LIMITS.minAxisSectionM : COMFORT_LIMITS.minAxisSectionM / 2,
      max: isDiameter ? COMFORT_LIMITS.maxAxisSectionM : COMFORT_LIMITS.maxAxisSectionM / 2,
      step: isDiameter ? 1 : 0.5,
      value: isDiameter
        ? Number((config.centralAxis.dimensions.circleRadiusM * 2).toFixed(1))
        : config.centralAxis.dimensions.circleRadiusM,
    });

    // Update active axial docking bay dimensions
    bayLengthInput.configure({ value: activeBay.lengthM });
    fieldInputs.baySquareEdgeM.el.configure({ value: activeBay.dimensions.squareEdgeM });
    fieldInputs.bayRectWidthM.el.configure({ value: activeBay.dimensions.rectWidthM });
    fieldInputs.bayRectHeightM.el.configure({ value: activeBay.dimensions.rectHeightM });
    fieldInputs.bayCircleSize.el.configure({
      label: isDiameter ? 'Bay Diameter (m)' : 'Bay Radius (m)',
      min: isDiameter ? COMFORT_LIMITS.minBaySectionM : COMFORT_LIMITS.minBaySectionM / 2,
      max: isDiameter ? COMFORT_LIMITS.maxBaySectionM : COMFORT_LIMITS.maxBaySectionM / 2,
      step: isDiameter ? 1 : 0.5,
      value: isDiameter
        ? Number((activeBay.dimensions.circleRadiusM * 2).toFixed(1))
        : activeBay.dimensions.circleRadiusM,
    });

    fieldInputs.spokeCount.el.configure({ value: config.spokeCount });
    fieldInputs.moduleCount.el.configure({ value: config.moduleCount });

    // Update Ring Size & Target Gravity (both always editable)
    ringSizeInput.configure({
      label: isDiameter ? 'Ring Diameter (m)' : 'Ring Radius (m)',
      ariaLabel: 'Ring radius or diameter in meters',
      min: isDiameter ? COMFORT_LIMITS.minRadiusM * 2 : COMFORT_LIMITS.minRadiusM,
      max: isDiameter ? COMFORT_LIMITS.maxRadiusM * 2 : COMFORT_LIMITS.maxRadiusM,
      step: isDiameter ? 2 : 1,
      value: isDiameter
        ? Number((config.ringRadiusM * 2).toFixed(1))
        : Number(config.ringRadiusM.toFixed(1)),
    });

    const isMs2 = config.gravityUnit === 'ms2';
    targetGravityInput.configure({
      label: isMs2 ? 'Target Artificial Gravity (m/s²)' : 'Target Artificial Gravity (g)',
      ariaLabel: 'Target artificial gravity',
      min: isMs2
        ? Number((COMFORT_LIMITS.minGravityG * GRAVITY_EARTH).toFixed(2))
        : COMFORT_LIMITS.minGravityG,
      max: isMs2
        ? Number((COMFORT_LIMITS.maxGravityG * GRAVITY_EARTH).toFixed(2))
        : COMFORT_LIMITS.maxGravityG,
      step: isMs2 ? 0.1 : 0.01,
      value: isMs2
        ? Number((config.targetGravityG * GRAVITY_EARTH).toFixed(2))
        : Number(config.targetGravityG.toFixed(2)),
    });

    if (physics.clamped && physics.clampReason) {
      clampBanner.hidden = false;
      clampText.textContent = physics.clampReason;
    } else {
      clampBanner.hidden = true;
      clampText.textContent = '';
    }
  }

  /**
   * Apply configuration changes, recompute physics, and update DOM + Three.js.
   * @param {StationConfig} nextConfig
   * @param {boolean} rebuildGeometry
   * @param {boolean} wireframeOnly
   */
  function applyConfig(nextConfig, rebuildGeometry, wireframeOnly) {
    config = nextConfig;
    physics = solveStationPhysics(config);
    syncUI();

    if (wireframeOnly) {
      viewport.setWireframe(config.wireframe);
    } else {
      viewport.updateStation(config, physics, rebuildGeometry);
    }
  }

  /**
   * @param {Partial<StationConfig>} patch
   */
  function patchConfig(patch) {
    const next = sanitizeConfig({ ...config, ...patch });
    const geometryChanged =
      next.crossSectionShape !== config.crossSectionShape ||
      next.ringRadiusM !== config.ringRadiusM ||
      next.spokeCount !== config.spokeCount ||
      next.moduleCount !== config.moduleCount ||
      next.modular !== config.modular ||
      next.centralAxis !== config.centralAxis ||
      next.dockingBays !== config.dockingBays ||
      next.detailLevel !== config.detailLevel;

    const wireframeOnly = next.wireframe !== config.wireframe && !geometryChanged;
    applyConfig(next, geometryChanged, wireframeOnly);
  }

  /**
   * @param {Partial<StationConfig['centralAxis']>} axisPatch
   */
  function patchAxis(axisPatch) {
    patchConfig({
      centralAxis: {
        ...config.centralAxis,
        ...axisPatch,
      },
    });
  }

  /**
   * Patch one specific axial docking bay ('dorsal' or 'ventral').
   * @param {'dorsal' | 'ventral'} target
   * @param {Partial<import('../types/stationTypes.js').AxialDockingBayConfig>} bayPatch
   */
  function patchBay(target, bayPatch) {
    patchConfig({
      dockingBays: {
        ...config.dockingBays,
        [target]: {
          ...config.dockingBays[target],
          ...bayPatch,
        },
      },
    });
  }

  /**
   * @param {Partial<StationConfig['orbital']>} orbitalPatch
   */
  function patchOrbital(orbitalPatch) {
    patchConfig({
      orbital: {
        ...config.orbital,
        ...orbitalPatch,
      },
    });
  }

  // 6. Wire UI events
  presetControl.addEventListener('selection-change', (e) => {
    const preset = /** @type {StationConfig['cameraPreset']} */ (
      /** @type {CustomEvent} */ (e).detail
    );
    // Ensure Uranus is visible when explicitly framing Uranus View
    if (preset === 'uranus' && !config.orbital.showUranus) {
      config = sanitizeConfig({
        ...config,
        cameraPreset: preset,
        orbital: { ...config.orbital, showUranus: true },
      });
      syncUI();
      viewport.updateStation(config, physics, false);
    } else {
      config = sanitizeConfig({ ...config, cameraPreset: preset });
      syncUI();
    }
    viewport.setCameraPreset(preset);
  });

  framingModeControl.addEventListener('selection-change', (e) => {
    patchOrbital({
      framingMode: /** @type {StationConfig['orbital']['framingMode']} */ (
        /** @type {CustomEvent} */ (e).detail
      ),
    });
  });

  detailLevelControl.addEventListener('selection-change', (e) => {
    patchConfig({
      detailLevel: /** @type {StationConfig['detailLevel']} */ (
        /** @type {CustomEvent} */ (e).detail
      ),
    });
  });

  axisDirControl.addEventListener('selection-change', (e) => {
    patchAxis({ direction: /** @type {CustomEvent} */ (e).detail });
  });

  bayTargetControl.addEventListener('selection-change', (e) => {
    activeBayTarget = /** @type {CustomEvent} */ (e).detail === 'ventral' ? 'ventral' : 'dorsal';
    syncUI();
  });

  sizeUnitControl.addEventListener('selection-change', (e) => {
    patchConfig({ sizeUnit: /** @type {CustomEvent} */ (e).detail });
  });

  gravityUnitControl.addEventListener('selection-change', (e) => {
    patchConfig({ gravityUnit: /** @type {CustomEvent} */ (e).detail });
  });

  showUranusCheckbox.addEventListener('change', () => {
    patchOrbital({ showUranus: showUranusCheckbox.checked });
  });

  orbitalMotionCheckbox.addEventListener('change', () => {
    patchOrbital({ orbitalMotion: orbitalMotionCheckbox.checked });
  });

  loadOberonMapBtn.addEventListener('click', () => {
    oberonMapInput.click();
  });

  oberonMapInput.addEventListener('change', async () => {
    const file = oberonMapInput.files?.[0];
    if (!file) return;
    const res = await viewport.setCustomOberonMap(file);
    resetOberonMapBtn.classList.toggle('is-hidden', !res.loaded);
    oberonMapInput.value = '';
  });

  resetOberonMapBtn.addEventListener('click', async () => {
    await viewport.setCustomOberonMap(null);
    resetOberonMapBtn.classList.add('is-hidden');
  });

  shapeSelect.addEventListener('change', () => {
    patchConfig({
      crossSectionShape: /** @type {StationConfig['crossSectionShape']} */ (shapeSelect.value),
    });
  });

  axisShapeSelect.addEventListener('change', () => {
    patchAxis({
      shape: /** @type {StationConfig['crossSectionShape']} */ (axisShapeSelect.value),
    });
  });

  bayShapeSelect.addEventListener('change', () => {
    patchBay(activeBayTarget, {
      shape: /** @type {StationConfig['crossSectionShape']} */ (bayShapeSelect.value),
    });
  });

  modularCheckbox.addEventListener('change', () => {
    patchConfig({ modular: modularCheckbox.checked });
  });

  bayDorsalCheckbox.addEventListener('change', () => {
    if (bayDorsalCheckbox.checked) activeBayTarget = 'dorsal';
    patchBay('dorsal', { enabled: bayDorsalCheckbox.checked });
  });

  bayVentralCheckbox.addEventListener('change', () => {
    if (bayVentralCheckbox.checked) activeBayTarget = 'ventral';
    patchBay('ventral', { enabled: bayVentralCheckbox.checked });
  });

  actionsHost.addEventListener('click', async (e) => {
    const btn = /** @type {HTMLElement | null} */ (e.target)?.closest('[data-action]');
    const action = btn?.getAttribute('data-action');
    if (!action) return;

    if (action === 'wireframe') {
      patchConfig({ wireframe: !config.wireframe });
    } else if (action === 'randomize') {
      applyConfig(randomizeStationConfig(config), true, false);
    } else if (action === 'copy-json') {
      const json = serializeStationConfig(config, physics);
      document.body.dataset.lastCopiedJson = json;
      const copyBtn = actionButtons['copy-json'];
      copyBtn.textContent = 'Copied JSON';
      clearTimeout(copyTimer);
      copyTimer = window.setTimeout(() => {
        copyBtn.textContent = 'Copy Config JSON';
      }, 1800);
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(json);
        }
      } catch {
        // Fallback already stored in dataset
      }
    }
  });

  document.addEventListener('value-change', (e) => {
    const { field, value } = /** @type {CustomEvent} */ (e).detail;

    if (field === 'squareEdgeM' || field === 'rectWidthM' || field === 'rectHeightM') {
      applyConfig(
        sanitizeConfig({
          ...config,
          dimensions: { ...config.dimensions, [field]: value },
        }),
        true,
        false
      );
    } else if (field === 'circleSize') {
      const circleRadiusM = config.sizeUnit === 'diameter' ? value * 0.5 : value;
      applyConfig(
        sanitizeConfig({
          ...config,
          dimensions: { ...config.dimensions, circleRadiusM },
        }),
        true,
        false
      );
    } else if (field === 'axisLength') {
      patchAxis({ lengthM: value });
    } else if (field === 'axisSquareEdgeM' || field === 'axisRectWidthM' || field === 'axisRectHeightM') {
      const dimKey =
        field === 'axisSquareEdgeM'
          ? 'squareEdgeM'
          : field === 'axisRectWidthM'
            ? 'rectWidthM'
            : 'rectHeightM';
      patchAxis({
        dimensions: { ...config.centralAxis.dimensions, [dimKey]: value },
      });
    } else if (field === 'axisCircleSize') {
      const circleRadiusM = config.sizeUnit === 'diameter' ? value * 0.5 : value;
      patchAxis({
        dimensions: { ...config.centralAxis.dimensions, circleRadiusM },
      });
    } else if (field === 'bayLength') {
      patchBay(activeBayTarget, { lengthM: value });
    } else if (
      field === 'baySquareEdgeM' ||
      field === 'bayRectWidthM' ||
      field === 'bayRectHeightM'
    ) {
      const dimKey =
        field === 'baySquareEdgeM'
          ? 'squareEdgeM'
          : field === 'bayRectWidthM'
            ? 'rectWidthM'
            : 'rectHeightM';
      patchBay(activeBayTarget, {
        dimensions: { ...config.dockingBays[activeBayTarget].dimensions, [dimKey]: value },
      });
    } else if (field === 'bayCircleSize') {
      const circleRadiusM = config.sizeUnit === 'diameter' ? value * 0.5 : value;
      patchBay(activeBayTarget, {
        dimensions: { ...config.dockingBays[activeBayTarget].dimensions, circleRadiusM },
      });
    } else if (field === 'spokeCount' || field === 'moduleCount') {
      patchConfig({ [field]: Math.round(value) });
    } else if (field === 'ringSize') {
      patchConfig({
        ringRadiusM: config.sizeUnit === 'diameter' ? value * 0.5 : value,
      });
    } else if (field === 'targetGravity') {
      patchConfig({
        targetGravityG: config.gravityUnit === 'ms2' ? value / GRAVITY_EARTH : value,
      });
    } else if (field === 'orbitalPhaseDeg') {
      patchOrbital({ orbitalPhaseDeg: value });
    } else if (field === 'sunAngleDeg') {
      patchOrbital({ sunAngleDeg: value });
    }
  });

  syncUI();

  return {
    dispose() {
      clearTimeout(copyTimer);
      viewport.dispose();
    },
  };
}
