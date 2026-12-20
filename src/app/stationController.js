/**
 * @fileoverview Application state controller coordinating data-driven UI controls,
 * telemetry updates, orbital physics solving, and the Three.js 3D viewport.
 */

import {
  COMFORT_LIMITS,
  GRAVITY_EARTH,
  createDefaultConfig,
  randomizeStationConfig,
  resolveTimeWarpForCameraPreset,
  sanitizeConfig,
  serializeStationConfig,
  solveStationPhysics,
} from '../physics/stationPhysics.js';
import {
  REALTIME_DAYS_PER_SEC,
  SOLAR_SYSTEM_DEFAULT_DAYS_PER_SEC,
  datetimeInputValueToJd,
  formatJdUtcLabel,
  jdToDatetimeInputValue,
  julianNow,
} from '../physics/julianDate.js';
import { autocompleteSmallBodies, lookupSmallBody } from '../jpl/sbdbClient.js';
import { getHostCameraPresetMeta } from '../physics/solarSystemState.js';
import { createStationViewport } from '../station/stationViewport.js';
import {
  AXIS_DIMENSION_FIELDS,
  AXIS_DIRECTIONS,
  BAY_DIMENSION_FIELDS,
  BAY_TARGETS,
  DETAIL_LEVELS,
  DIMENSION_FIELDS,
  DOCK_ACTIONS,
  EPHEMERIS_MODES,
  EPOCH_PRESETS,
  FRAMING_MODES,
  GRAVITY_UNITS,
  HOST_BODY_OPTIONS,
  SBDB_QUICK_PRESETS,
  SHAPE_OPTIONS,
  SIZE_UNITS,
  SOLAR_FOCUS_OPTIONS,
  STRUCTURE_FIELDS,
  TIME_WARP_OPTIONS,
  getCameraPresetsForHost,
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
  let hasManualTimeWarp = false;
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
  const ephemerisModeControl = /** @type {SegmentedControlElement} */ (
    document.querySelector('[data-control="ephemeris-mode"]')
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
  const hostBodySelect = /** @type {HTMLSelectElement} */ (
    document.querySelector('[data-control="host-body"]')
  );
  const focusTargetSelect = /** @type {HTMLSelectElement} */ (
    document.querySelector('[data-control="focus-target"]')
  );
  const utcClockInput = /** @type {HTMLInputElement} */ (
    document.querySelector('[data-control="utc-clock"]')
  );
  const jdReadout = /** @type {HTMLElement} */ (
    document.querySelector('[data-el="jd-readout"]')
  );
  const epochPresetsHost = /** @type {HTMLElement} */ (
    document.querySelector('[data-mount="epoch-presets"]')
  );
  const timeWarpSelect = /** @type {HTMLSelectElement} */ (
    document.querySelector('[data-control="time-warp"]')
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
  const showUranusLabel = /** @type {HTMLLabelElement | null} */ (
    document.querySelector('label[for="show-uranus-toggle"]')
  );
  const orbitalMotionCheckbox = /** @type {HTMLInputElement} */ (
    document.querySelector('[data-control="orbital-motion"]')
  );
  const showOrbitsCheckbox = /** @type {HTMLInputElement} */ (
    document.querySelector('[data-control="show-orbits"]')
  );
  const showMoonsCheckbox = /** @type {HTMLInputElement} */ (
    document.querySelector('[data-control="show-moons"]')
  );
  const showSpacecraftCheckbox = /** @type {HTMLInputElement} */ (
    document.querySelector('[data-control="show-spacecraft"]')
  );
  const manualComicWrap = /** @type {HTMLElement} */ (
    document.querySelector('[data-el="manual-comic-wrap"]')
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
  const sbdbQueryInput = /** @type {HTMLInputElement} */ (
    document.querySelector('[data-control="sbdb-query"]')
  );
  const sbdbSuggestions = /** @type {HTMLDataListElement} */ (
    document.querySelector('#sbdb-suggestions')
  );
  const sbdbAddBtn = /** @type {HTMLButtonElement} */ (
    document.querySelector('[data-action="sbdb-add"]')
  );
  const sbdbMatchSelect = /** @type {HTMLSelectElement} */ (
    document.querySelector('[data-control="sbdb-matches"]')
  );
  const sbdbPresetsHost = /** @type {HTMLElement} */ (
    document.querySelector('[data-mount="sbdb-presets"]')
  );
  const smallBodiesHost = /** @type {HTMLElement} */ (
    document.querySelector('[data-mount="small-bodies"]')
  );
  const smallBodyChipTemplate = /** @type {HTMLTemplateElement} */ (
    document.querySelector('#small-body-chip-template')
  );
  const jplStatusEl = /** @type {HTMLElement} */ (
    document.querySelector('[data-el="jpl-status"]')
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
  presetControl.setOptions(getCameraPresetsForHost(config.orbital.hostBodyId), config.cameraPreset);
  detailLevelControl.setOptions(DETAIL_LEVELS, config.detailLevel);
  axisDirControl.setOptions(AXIS_DIRECTIONS, config.centralAxis.direction);
  bayTargetControl.setOptions(BAY_TARGETS, activeBayTarget);
  sizeUnitControl.setOptions(SIZE_UNITS, config.sizeUnit);
  gravityUnitControl.setOptions(GRAVITY_UNITS, config.gravityUnit);
  ephemerisModeControl.setOptions(EPHEMERIS_MODES, config.orbital.ephemerisMode);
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

  for (const preset of EPOCH_PRESETS) {
    epochPresetsHost.appendChild(
      createElement('button', {
        className: 'btn-outline btn-compact',
        textContent: preset.label,
        attrs: { type: 'button' },
        dataset: { epochPreset: preset.id },
      })
    );
  }

  for (const item of SBDB_QUICK_PRESETS) {
    sbdbPresetsHost.appendChild(
      createElement('button', {
        className: 'btn-outline btn-compact',
        textContent: item.label,
        attrs: { type: 'button' },
        dataset: { sbdbPreset: item.query },
      })
    );
  }

  // 3. Populate <select> options from declarative schemas
  populateSelectOptions(shapeSelect, SHAPE_OPTIONS);
  populateSelectOptions(axisShapeSelect, SHAPE_OPTIONS);
  populateSelectOptions(bayShapeSelect, SHAPE_OPTIONS);
  populateSelectOptions(hostBodySelect, HOST_BODY_OPTIONS);
  populateSelectOptions(timeWarpSelect, TIME_WARP_OPTIONS);

  function rebuildFocusOptions() {
    focusTargetSelect.textContent = '';
    populateSelectOptions(focusTargetSelect, SOLAR_FOCUS_OPTIONS);
    for (const sb of config.orbital.smallBodies) {
      focusTargetSelect.appendChild(
        createElement('option', {
          textContent: `SBDB: ${sb.name}`,
          attrs: { value: sb.id },
        })
      );
    }
    focusTargetSelect.value = config.orbital.focusTarget;
  }
  rebuildFocusOptions();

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
    onHostOrbitSample: (deg) => {
      document.body.dataset.hostOrbitDeg = String(deg);
    },
    onJulianTick: (jd) => {
      config = {
        ...config,
        orbital: { ...config.orbital, simulationJd: jd },
      };
      jdReadout.textContent = formatJdUtcLabel(jd);
      document.body.dataset.simulationJd = jd.toFixed(2);
      if (document.activeElement !== utcClockInput) {
        utcClockInput.value = jdToDatetimeInputValue(jd);
      }
    },
  });

  function renderSmallBodyChips() {
    smallBodiesHost.textContent = '';
    for (const sb of config.orbital.smallBodies) {
      const frag = /** @type {DocumentFragment} */ (
        smallBodyChipTemplate.content.cloneNode(true)
      );
      const swatch = /** @type {HTMLElement} */ (frag.querySelector('[data-slot="swatch"]'));
      const focusBtn = /** @type {HTMLButtonElement} */ (
        frag.querySelector('[data-slot="focus"]')
      );
      const removeBtn = /** @type {HTMLButtonElement} */ (
        frag.querySelector('[data-slot="remove"]')
      );

      swatch.style.backgroundColor = sb.color;
      focusBtn.textContent = sb.name;
      focusBtn.setAttribute('aria-label', `Focus Solar System camera on ${sb.name}`);
      focusBtn.addEventListener('click', () => {
        const nextWarp = resolveTimeWarpForCameraPreset(
          config.cameraPreset,
          'solar-system',
          config.orbital.timeWarpDaysPerSec,
          hasManualTimeWarp
        );
        config = sanitizeConfig({
          ...config,
          cameraPreset: 'solar-system',
          orbital: {
            ...config.orbital,
            ephemerisMode: 'jpl-live',
            focusTarget: sb.id,
            showOrbitLines: true,
            timeWarpDaysPerSec: nextWarp,
          },
        });
        syncUI();
        viewport.updateStation(config, physics, false);
        viewport.setCameraPreset('solar-system');
      });

      removeBtn.setAttribute('aria-label', `Remove ${sb.name}`);
      removeBtn.addEventListener('click', () => {
        const remaining = config.orbital.smallBodies.filter((item) => item.id !== sb.id);
        const nextFocus =
          config.orbital.focusTarget === sb.id ? 'station' : config.orbital.focusTarget;
        patchOrbital({
          smallBodies: remaining,
          focusTarget: nextFocus,
        });
        jplStatusEl.textContent = `Removed ${sb.name}`;
      });

      smallBodiesHost.appendChild(frag);
    }
  }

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
    document.body.dataset.ephemerisMode = config.orbital.ephemerisMode;
    document.body.dataset.hostBody = config.orbital.hostBodyId;
    document.body.dataset.focusTarget = config.orbital.focusTarget;
    document.body.dataset.simulationJd = config.orbital.simulationJd.toFixed(2);
    document.body.dataset.smallBodiesCount = String(config.orbital.smallBodies.length);
    document.body.dataset.showUranus = String(config.orbital.showUranus);
    document.body.dataset.orbitalPhase = String(Math.round(config.orbital.orbitalPhaseDeg));
    document.body.dataset.sunAngle = String(Math.round(config.orbital.sunAngleDeg));

    const hostMeta = getHostCameraPresetMeta(config.orbital.hostBodyId);
    presetControl.setOptionLabels(getCameraPresetsForHost(config.orbital.hostBodyId));
    presetControl.setValue(config.cameraPreset);
    detailLevelControl.setValue(config.detailLevel);
    axisDirControl.setValue(config.centralAxis.direction);
    bayTargetControl.setValue(activeBayTarget);
    sizeUnitControl.setValue(config.sizeUnit);
    gravityUnitControl.setValue(config.gravityUnit);
    ephemerisModeControl.setValue(config.orbital.ephemerisMode);
    framingModeControl.setValue(config.orbital.framingMode);

    const wireBtn = actionButtons.wireframe;
    wireBtn.setAttribute('aria-pressed', String(config.wireframe));
    wireBtn.textContent = config.wireframe ? 'Solid Mesh' : 'Wireframe';

    const activeBay = config.dockingBays[activeBayTarget];

    shapeSelect.value = config.crossSectionShape;
    axisShapeSelect.value = config.centralAxis.shape;
    bayShapeSelect.value = activeBay.shape;
    hostBodySelect.value = config.orbital.hostBodyId;
    rebuildFocusOptions();
    const matchedWarpOption = Array.from(timeWarpSelect.options).find(
      (opt) => Math.abs(Number(opt.value) - config.orbital.timeWarpDaysPerSec) < 1e-8
    );
    timeWarpSelect.value = matchedWarpOption
      ? matchedWarpOption.value
      : String(config.orbital.timeWarpDaysPerSec);
    document.body.dataset.timeWarp = timeWarpSelect.value;
    if (document.activeElement !== utcClockInput) {
      utcClockInput.value = jdToDatetimeInputValue(config.orbital.simulationJd);
    }
    jdReadout.textContent = formatJdUtcLabel(config.orbital.simulationJd);

    modularCheckbox.checked = config.modular;
    bayDorsalCheckbox.checked = config.dockingBays.dorsal.enabled;
    bayVentralCheckbox.checked = config.dockingBays.ventral.enabled;
    showUranusCheckbox.checked = config.orbital.showUranus;
    showUranusCheckbox.disabled = !hostMeta.hasParent;
    showUranusCheckbox.closest('.checkbox-row')?.classList.toggle('is-manual-dimmed', !hostMeta.hasParent);
    if (showUranusLabel) {
      showUranusLabel.textContent = hostMeta.hasParent
        ? `Show ${hostMeta.parentName}`
        : 'Show Parent';
    }
    orbitalMotionCheckbox.checked = config.orbital.orbitalMotion;
    showOrbitsCheckbox.checked = config.orbital.showOrbitLines;
    showMoonsCheckbox.checked = config.orbital.showAllMoons;
    showSpacecraftCheckbox.checked = config.orbital.showSpacecraft;

    const liveSolarOverridesManual =
      config.cameraPreset === 'solar-system' ||
      config.orbital.ephemerisMode === 'jpl-live' ||
      config.orbital.hostBodyId !== '704';
    manualComicWrap.classList.toggle('is-manual-dimmed', liveSolarOverridesManual);

    orbitalPhaseInput.configure({ value: Math.round(config.orbital.orbitalPhaseDeg) });
    sunAngleInput.configure({ value: Math.round(config.orbital.sunAngleDeg) });

    renderSmallBodyChips();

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
    const hostMeta = getHostCameraPresetMeta(config.orbital.hostBodyId);
    const nextWarp = resolveTimeWarpForCameraPreset(
      config.cameraPreset,
      preset,
      config.orbital.timeWarpDaysPerSec,
      hasManualTimeWarp
    );
    config = sanitizeConfig({
      ...config,
      cameraPreset: preset,
      orbital: {
        ...config.orbital,
        timeWarpDaysPerSec: nextWarp,
        ...(preset === 'uranus' && !config.orbital.showUranus && hostMeta.hasParent
          ? { showUranus: true }
          : {}),
      },
    });
    syncUI();
    viewport.updateStation(config, physics, false);
    viewport.setCameraPreset(preset);
  });

  ephemerisModeControl.addEventListener('selection-change', (e) => {
    patchOrbital({
      ephemerisMode: /** @type {StationConfig['orbital']['ephemerisMode']} */ (
        /** @type {CustomEvent} */ (e).detail
      ),
    });
  });

  framingModeControl.addEventListener('selection-change', (e) => {
    patchOrbital({
      framingMode: /** @type {StationConfig['orbital']['framingMode']} */ (
        /** @type {CustomEvent} */ (e).detail
      ),
    });
  });

  hostBodySelect.addEventListener('change', () => {
    patchOrbital({ hostBodyId: hostBodySelect.value });
  });

  focusTargetSelect.addEventListener('change', () => {
    const nextFocus = focusTargetSelect.value;
    const nextWarp = resolveTimeWarpForCameraPreset(
      config.cameraPreset,
      'solar-system',
      config.orbital.timeWarpDaysPerSec,
      hasManualTimeWarp
    );
    config = sanitizeConfig({
      ...config,
      cameraPreset: 'solar-system',
      orbital: {
        ...config.orbital,
        ephemerisMode: 'jpl-live',
        focusTarget: nextFocus,
        timeWarpDaysPerSec: nextWarp,
      },
    });
    syncUI();
    viewport.updateStation(config, physics, false);
    viewport.setCameraPreset('solar-system');
  });

  utcClockInput.addEventListener('change', () => {
    const jd = datetimeInputValueToJd(utcClockInput.value);
    if (jd !== null) {
      patchOrbital({
        ephemerisMode: 'jpl-live',
        simulationJd: jd,
      });
    }
  });

  timeWarpSelect.addEventListener('change', () => {
    hasManualTimeWarp = true;
    patchOrbital({ timeWarpDaysPerSec: Number(timeWarpSelect.value) });
  });

  epochPresetsHost.addEventListener('click', (e) => {
    const btn = /** @type {HTMLElement | null} */ (e.target)?.closest('[data-epoch-preset]');
    const presetId = btn?.getAttribute('data-epoch-preset');
    if (!presetId) return;
    const match = EPOCH_PRESETS.find((p) => p.id === presetId);
    if (!match) return;
    const nextJd = match.jd ?? julianNow();
    const autoFocus =
      presetId === 'voyager2-uranus'
        ? '-32'
        : presetId === 'cassini-saturn'
          ? '-82'
          : presetId === 'newhorizons-pluto'
            ? '-98'
            : config.orbital.focusTarget;
    const resumedWarp =
      presetId === 'now'
        ? config.orbital.timeWarpDaysPerSec === 0 && !hasManualTimeWarp
          ? config.cameraPreset === 'solar-system'
            ? SOLAR_SYSTEM_DEFAULT_DAYS_PER_SEC
            : REALTIME_DAYS_PER_SEC
          : config.orbital.timeWarpDaysPerSec
        : 0;
    config = sanitizeConfig({
      ...config,
      orbital: {
        ...config.orbital,
        ephemerisMode: 'jpl-live',
        simulationJd: nextJd,
        focusTarget: autoFocus,
        timeWarpDaysPerSec: resumedWarp,
      },
    });
    syncUI();
    viewport.updateStation(config, physics, false);
    if (config.cameraPreset === 'solar-system') {
      viewport.setCameraPreset('solar-system');
    }
    jplStatusEl.textContent = `Epoch set: ${formatJdUtcLabel(nextJd)}`;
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

  showOrbitsCheckbox.addEventListener('change', () => {
    patchOrbital({ showOrbitLines: showOrbitsCheckbox.checked });
  });

  showMoonsCheckbox.addEventListener('change', () => {
    patchOrbital({ showAllMoons: showMoonsCheckbox.checked });
  });

  showSpacecraftCheckbox.addEventListener('change', () => {
    patchOrbital({ showSpacecraft: showSpacecraftCheckbox.checked });
  });

  // Live JPL SBDB search, autocomplete, and HTTP 300 disambiguation
  let suggestTimer = 0;

  async function runSbdbLookup(rawQuery) {
    const query = rawQuery.trim();
    if (!query) return;
    sbdbAddBtn.disabled = true;
    sbdbMatchSelect.classList.add('is-hidden');
    jplStatusEl.textContent = `Querying JPL SBDB for "${query}"...`;
    try {
      const res = await lookupSmallBody(query);
      if (res.status === 'found') {
        const exists = config.orbital.smallBodies.some((item) => item.id === res.body.id);
        const nextList = exists
          ? config.orbital.smallBodies
          : [...config.orbital.smallBodies, res.body];
        const nextWarp = resolveTimeWarpForCameraPreset(
          config.cameraPreset,
          'solar-system',
          config.orbital.timeWarpDaysPerSec,
          hasManualTimeWarp
        );
        config = sanitizeConfig({
          ...config,
          cameraPreset: 'solar-system',
          orbital: {
            ...config.orbital,
            ephemerisMode: 'jpl-live',
            showOrbitLines: true,
            smallBodies: nextList,
            timeWarpDaysPerSec: nextWarp,
          },
        });
        syncUI();
        viewport.updateStation(config, physics, false);
        viewport.setCameraPreset('solar-system');
        const eccStr = Number.isFinite(res.body.elements?.eccentricity)
          ? res.body.elements.eccentricity.toFixed(3)
          : '—';
        const qAu = res.body.elements?.periapsisDistance;
        const qStr = Number.isFinite(qAu) ? `${qAu.toFixed(2)} AU` : 'orbit';
        jplStatusEl.textContent = `${exists ? 'Already loaded' : 'Added'} ${res.body.fullname} (e=${eccStr}, q=${qStr})`;
      } else if (res.status === 'ambiguous' && res.candidates) {
        sbdbMatchSelect.textContent = '';
        sbdbMatchSelect.appendChild(
          createElement('option', {
            textContent: `Select from ${res.candidates.length} JPL matches...`,
            attrs: { value: '' },
          })
        );
        for (const m of res.candidates) {
          sbdbMatchSelect.appendChild(
            createElement('option', {
              textContent: m.name,
              attrs: { value: m.pdes || m.name },
            })
          );
        }
        sbdbMatchSelect.classList.remove('is-hidden');
        jplStatusEl.textContent = `${res.candidates.length} JPL matches found — pick one above.`;
      } else {
        jplStatusEl.textContent = res.message || `No JPL SBDB match for "${query}"`;
      }
    } catch (err) {
      jplStatusEl.textContent =
        err instanceof Error ? err.message : 'JPL SBDB lookup failed';
    } finally {
      sbdbAddBtn.disabled = false;
    }
  }

  sbdbQueryInput.addEventListener('input', () => {
    clearTimeout(suggestTimer);
    const q = sbdbQueryInput.value.trim();
    if (q.length < 3) {
      sbdbSuggestions.textContent = '';
      return;
    }
    suggestTimer = window.setTimeout(async () => {
      try {
        const items = await autocompleteSmallBodies(q);
        sbdbSuggestions.textContent = '';
        for (const item of items) {
          sbdbSuggestions.appendChild(
            createElement('option', {
              textContent: item.name,
              attrs: { value: item.pdes || item.name },
            })
          );
        }
      } catch {
        // Ignore transient typing cancellation/network errors
      }
    }, 260);
  });

  sbdbQueryInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runSbdbLookup(sbdbQueryInput.value);
    }
  });

  sbdbAddBtn.addEventListener('click', () => {
    runSbdbLookup(sbdbQueryInput.value);
  });

  sbdbMatchSelect.addEventListener('change', () => {
    if (!sbdbMatchSelect.value) return;
    sbdbQueryInput.value = sbdbMatchSelect.value;
    runSbdbLookup(sbdbMatchSelect.value);
  });

  sbdbPresetsHost.addEventListener('click', (e) => {
    const btn = /** @type {HTMLElement | null} */ (e.target)?.closest('[data-sbdb-preset]');
    const q = btn?.getAttribute('data-sbdb-preset');
    if (!q) return;
    sbdbQueryInput.value = q;
    runSbdbLookup(q);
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
      clearTimeout(suggestTimer);
      viewport.dispose();
    },
  };
}
