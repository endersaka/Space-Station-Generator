/**
 * @fileoverview Procedural 3D Space Station builder.
 * Constructs a composite multi-part orbital station:
 *  - Stationary Zero-G Docking Hub & Configurable Extruded Central Axis
 *  - Rotating Slip-Ring Hub Collar & Composite Radial Spokes
 *  - Gap-free Modular Segmented or Continuous Outer Habitat Ring
 *  - Selectable Ring & Central Axis Cross-Sections (Square, Rectangular, Circular)
 *  - Dorsal/Ventral (±Y) Viewport Windows, Solar Array Wings & Thermal Radiators
 */

import * as THREE from 'three';
import {
  buildExternalStructuralTrusses,
  buildHubBearingAndSpires,
  buildInstancedSurfaceGreebles,
  buildNavigationBeacons,
} from './stationGreebles.js';

/** @typedef {import('../types/stationTypes.js').StationConfig} StationConfig */
/** @typedef {import('../types/stationTypes.js').PhysicsResult} PhysicsResult */
/** @typedef {import('../types/stationTypes.js').CrossSectionShape} CrossSectionShape */

/** Convert real-world meters to Three.js scene units (1 unit = 10 meters). */
export const METERS_TO_SCENE = 0.1;

/**
 * Scale UV coordinates on world-space ExtrudeGeometry meshes so repeating PBR
 * hull textures match the macro panel scale of LatheGeometry ring modules.
 * @param {THREE.BufferGeometry} geometry
 * @param {number} scaleU
 * @param {number} [scaleV=scaleU]
 */
function scaleGeometryUVs(geometry, scaleU, scaleV = scaleU) {
  const uv = geometry.getAttribute('uv');
  if (!uv) return;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * scaleU, uv.getY(i) * scaleV);
  }
  uv.needsUpdate = true;
}

/**
 * Compute safe scene-unit dimensions for the ring and its cross-section profile.
 * Guarantees the inner ring wall never collapses into the central hub.
 * @param {StationConfig} config
 * @param {PhysicsResult} physics
 */
export function resolveSceneDimensions(config, physics) {
  const ringRadius = physics.effectiveRadiusM * METERS_TO_SCENE;
  const maxRadial = ringRadius * 0.42;
  const maxAxial = ringRadius * 0.62;
  const dims = config.dimensions;

  if (config.crossSectionShape === 'square') {
    const edge = Math.min(dims.squareEdgeM * METERS_TO_SCENE, maxRadial);
    return {
      ringRadius,
      radialWidth: edge,
      axialHeight: edge,
      circleRadius: edge * 0.5,
      shape: /** @type {CrossSectionShape} */ ('square'),
    };
  }

  if (config.crossSectionShape === 'rectangular') {
    const w = Math.min(dims.rectWidthM * METERS_TO_SCENE, maxRadial);
    const h = Math.min(dims.rectHeightM * METERS_TO_SCENE, maxAxial);
    return {
      ringRadius,
      radialWidth: w,
      axialHeight: h,
      circleRadius: Math.min(w, h) * 0.5,
      shape: /** @type {CrossSectionShape} */ ('rectangular'),
    };
  }

  const cr = Math.min(dims.circleRadiusM * METERS_TO_SCENE, maxRadial * 0.5);
  return {
    ringRadius,
    radialWidth: cr * 2,
    axialHeight: cr * 2,
    circleRadius: cr,
    shape: /** @type {CrossSectionShape} */ ('circular'),
  };
}

/**
 * Compute scene-unit dimensions for the extruded Central Axis.
 * @param {StationConfig} config
 * @param {number} ringRadius
 */
function resolveAxisDimensions(config, ringRadius) {
  const axis = config.centralAxis;
  const maxWidth = Math.max(1.2, ringRadius * 0.34);
  const dims = axis.dimensions;

  let widthX = 1.0;
  let depthZ = 1.0;
  let circleR = 0.5;

  if (axis.shape === 'square') {
    const edge = Math.min(dims.squareEdgeM * METERS_TO_SCENE, maxWidth);
    widthX = edge;
    depthZ = edge;
    circleR = edge * 0.5;
  } else if (axis.shape === 'rectangular') {
    widthX = Math.min(dims.rectWidthM * METERS_TO_SCENE, maxWidth);
    depthZ = Math.min(dims.rectHeightM * METERS_TO_SCENE, maxWidth);
    circleR = Math.min(widthX, depthZ) * 0.5;
  } else {
    circleR = Math.min(dims.circleRadiusM * METERS_TO_SCENE, maxWidth * 0.5);
    widthX = circleR * 2;
    depthZ = circleR * 2;
  }

  return {
    direction: axis.direction,
    length: Math.max(1.8, axis.lengthM * METERS_TO_SCENE),
    shape: axis.shape,
    widthX,
    depthZ,
    circleR,
  };
}

/**
 * Compute scene-unit dimensions for a single axial docking bay.
 * @param {import('../types/stationTypes.js').AxialDockingBayConfig} bay
 * @param {number} ringRadius
 */
function resolveSingleBayDimensions(bay, ringRadius) {
  const maxSpan = Math.max(1.8, ringRadius * 0.48);
  const dims = bay.dimensions;

  let widthX = 2.4;
  let depthZ = 1.8;
  let circleR = 1.1;

  if (bay.shape === 'square') {
    const edge = Math.min(dims.squareEdgeM * METERS_TO_SCENE, maxSpan);
    widthX = edge;
    depthZ = edge;
    circleR = edge * 0.5;
  } else if (bay.shape === 'rectangular') {
    widthX = Math.min(dims.rectWidthM * METERS_TO_SCENE, maxSpan);
    depthZ = Math.min(dims.rectHeightM * METERS_TO_SCENE, maxSpan);
    circleR = Math.min(widthX, depthZ) * 0.5;
  } else {
    circleR = Math.min(dims.circleRadiusM * METERS_TO_SCENE, maxSpan * 0.5);
    widthX = circleR * 2;
    depthZ = circleR * 2;
  }

  return {
    enabled: bay.enabled,
    length: Math.max(1.0, bay.lengthM * METERS_TO_SCENE),
    shape: bay.shape,
    widthX,
    depthZ,
    circleR,
  };
}

/**
 * Compute scene-unit dimensions for both dorsal and ventral docking bays.
 * @param {StationConfig} config
 * @param {number} ringRadius
 */
function resolveDockingBayDimensions(config, ringRadius) {
  return {
    dorsal: resolveSingleBayDimensions(config.dockingBays.dorsal, ringRadius),
    ventral: resolveSingleBayDimensions(config.dockingBays.ventral, ringRadius),
  };
}

/**
 * Build a 2D closed cross-section profile (r, y) centered at (ringRadius, 0)
 * for LatheGeometry revolution around the Y-axis.
 * @param {CrossSectionShape} shape
 * @param {number} ringRadius
 * @param {number} radialWidth
 * @param {number} axialHeight
 * @param {number} circleRadius
 * @param {number} [scale=1]
 * @param {number} [circleSteps=24]
 * @returns {THREE.Vector2[]}
 */
function buildLatheProfile(
  shape,
  ringRadius,
  radialWidth,
  axialHeight,
  circleRadius,
  scale = 1,
  circleSteps = 24
) {
  /** @type {THREE.Vector2[]} */
  const pts = [];

  if (shape === 'circular') {
    const r = circleRadius * scale;
    const steps = circleSteps;
    for (let i = 0; i <= steps; i++) {
      const theta = (i / steps) * Math.PI * 2;
      pts.push(new THREE.Vector2(ringRadius + Math.cos(theta) * r, Math.sin(theta) * r));
    }
    return pts;
  }

  const hw = radialWidth * scale * 0.5;
  const hh = axialHeight * scale * 0.5;
  const bevel = Math.min(hw, hh) * 0.16;

  pts.push(new THREE.Vector2(ringRadius - hw + bevel, -hh));
  pts.push(new THREE.Vector2(ringRadius + hw - bevel, -hh));
  pts.push(new THREE.Vector2(ringRadius + hw, -hh + bevel));
  pts.push(new THREE.Vector2(ringRadius + hw, hh - bevel));
  pts.push(new THREE.Vector2(ringRadius + hw - bevel, hh));
  pts.push(new THREE.Vector2(ringRadius - hw + bevel, hh));
  pts.push(new THREE.Vector2(ringRadius - hw, hh - bevel));
  pts.push(new THREE.Vector2(ringRadius - hw, -hh + bevel));
  pts.push(new THREE.Vector2(ringRadius - hw + bevel, -hh));

  return pts;
}

/**
 * Create a capped 2D Shape for planar cross-sections (module bulkheads or central axis extrusions).
 * @param {CrossSectionShape} shape
 * @param {number} width
 * @param {number} height
 * @param {number} circleRadius
 * @param {number} [scale=1]
 * @returns {THREE.Shape}
 */
function buildSectionShape2D(shape, width, height, circleRadius, scale = 1) {
  const s = new THREE.Shape();
  if (shape === 'circular') {
    s.absarc(0, 0, circleRadius * scale, 0, Math.PI * 2, false);
    return s;
  }

  const hw = width * scale * 0.5;
  const hh = height * scale * 0.5;
  const b = Math.min(hw, hh) * 0.16;

  s.moveTo(-hw + b, -hh);
  s.lineTo(hw - b, -hh);
  s.lineTo(hw, -hh + b);
  s.lineTo(hw, hh - b);
  s.lineTo(hw - b, hh);
  s.lineTo(-hw + b, hh);
  s.lineTo(-hw, hh - b);
  s.lineTo(-hw, -hh + b);
  s.closePath();
  return s;
}

/**
 * Build a hollow 2D Shape (outer perimeter CCW + wide inner hangar cutout CW)
 * so ExtrudeGeometry produces a clean manifold hangar bay mouth with outward normals.
 * @param {CrossSectionShape} shape
 * @param {number} width
 * @param {number} height
 * @param {number} circleRadius
 * @param {number} [wallScale=0.74]
 * @returns {THREE.Shape}
 */
function buildHollowHangarShape2D(shape, width, height, circleRadius, wallScale = 0.74) {
  const outer = buildSectionShape2D(shape, width, height, circleRadius, 1.0);
  const hole = new THREE.Path();

  if (shape === 'circular') {
    hole.absarc(0, 0, circleRadius * wallScale, 0, Math.PI * 2, true);
    outer.holes.push(hole);
    return outer;
  }

  const hw = width * wallScale * 0.5;
  const hh = height * wallScale * 0.5;
  const b = Math.min(hw, hh) * 0.14;

  // Clockwise winding required for Shape holes in Three.js
  hole.moveTo(-hw + b, -hh);
  hole.lineTo(-hw, -hh + b);
  hole.lineTo(-hw, hh - b);
  hole.lineTo(-hw + b, hh);
  hole.lineTo(hw - b, hh);
  hole.lineTo(hw, hh - b);
  hole.lineTo(hw, -hh + b);
  hole.lineTo(hw - b, -hh);
  hole.closePath();
  outer.holes.push(hole);
  return outer;
}

/**
 * Build dorsal (+Y) and ventral (-Y) LatheGeometry viewport window strip profiles
 * with strict outward winding for FrontSide back-face culling.
 * @param {CrossSectionShape} shape
 * @param {number} ringRadius
 * @param {number} radialWidth
 * @param {number} axialHeight
 * @param {number} circleRadius
 * @returns {{ topProfile: THREE.Vector2[], bottomProfile: THREE.Vector2[] }}
 */
function buildAxialWindowProfiles(shape, ringRadius, radialWidth, axialHeight, circleRadius) {
  if (shape === 'circular') {
    const r = circleRadius * 1.006;
    const topProfile = [];
    const bottomProfile = [];
    const span = THREE.MathUtils.degToRad(22);
    const steps = 4;

    for (let i = 0; i <= steps; i++) {
      // Counter-clockwise in (r, y) so LatheGeometry normals point radially outward
      const aTop = Math.PI * 0.5 - span + (i / steps) * span * 2;
      topProfile.push(new THREE.Vector2(ringRadius + Math.cos(aTop) * r, Math.sin(aTop) * r));

      const aBot = -Math.PI * 0.5 - span + (i / steps) * span * 2;
      bottomProfile.push(new THREE.Vector2(ringRadius + Math.cos(aBot) * r, Math.sin(aBot) * r));
    }
    return { topProfile, bottomProfile };
  }

  const bandHalfR = radialWidth * 0.24;
  const yOffset = axialHeight * 0.5 + 0.008;

  // CCW direction in (r, y): top face runs +r -> -r (+Y normal); bottom face runs -r -> +r (-Y normal)
  return {
    topProfile: [
      new THREE.Vector2(ringRadius + bandHalfR, yOffset),
      new THREE.Vector2(ringRadius - bandHalfR, yOffset),
    ],
    bottomProfile: [
      new THREE.Vector2(ringRadius - bandHalfR, -yOffset),
      new THREE.Vector2(ringRadius + bandHalfR, -yOffset),
    ],
  };
}

/**
 * Create a composite multi-part docked orbital transfer shuttle mounted along the stationary docking axis.
 * @param {object} mats
 * @param {Array<THREE.BufferGeometry>} geometries
 * @returns {THREE.Group}
 */
function createDockedShuttle(mats, geometries) {
  const shuttle = new THREE.Group();

  const hullGeo = new THREE.CylinderGeometry(0.15, 0.2, 0.82, 12);
  const aftAdapterGeo = new THREE.CylinderGeometry(0.11, 0.15, 0.2, 12);
  const collarGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.14, 12);
  const engineGeo = new THREE.CylinderGeometry(0.07, 0.13, 0.22, 12);
  const finGeo = new THREE.BoxGeometry(0.82, 0.02, 0.26);
  geometries.push(hullGeo, aftAdapterGeo, collarGeo, engineGeo, finGeo);

  const hull = new THREE.Mesh(hullGeo, mats.ceramicWhite);
  hull.position.y = 0.44;
  hull.castShadow = true;
  hull.receiveShadow = true;
  shuttle.add(hull);

  const collar = new THREE.Mesh(collarGeo, mats.darkTitanium);
  collar.position.y = 0.08;
  collar.castShadow = true;
  collar.receiveShadow = true;
  shuttle.add(collar);

  const aftAdapter = new THREE.Mesh(aftAdapterGeo, mats.brushedSteel);
  aftAdapter.position.y = 0.94;
  aftAdapter.castShadow = true;
  aftAdapter.receiveShadow = true;
  shuttle.add(aftAdapter);

  const engine = new THREE.Mesh(engineGeo, mats.copperAccent);
  engine.position.y = 1.14;
  engine.castShadow = true;
  engine.receiveShadow = true;
  shuttle.add(engine);

  const fins = new THREE.Mesh(finGeo, mats.solarWing);
  fins.position.y = 0.56;
  fins.castShadow = true;
  fins.receiveShadow = true;
  shuttle.add(fins);

  return shuttle;
}

/**
 * Build an extruded axial arm (for +Y or -Y central axis) with matching cross-section and stiffening collars.
 * @param {number} startY
 * @param {number} endY
 * @param {ReturnType<typeof resolveAxisDimensions>} axisDims
 * @param {object} mats
 * @param {Array<THREE.BufferGeometry>} geometries
 * @returns {THREE.Group}
 */
function buildAxialExtrusionArm(startY, endY, axisDims, mats, geometries) {
  const armGroup = new THREE.Group();
  const span = Math.abs(endY - startY);
  const dirSign = endY >= startY ? 1 : -1;

  const sectionShape = buildSectionShape2D(
    axisDims.shape,
    axisDims.widthX,
    axisDims.depthZ,
    axisDims.circleR,
    1.0
  );
  const extrudeGeo = new THREE.ExtrudeGeometry(sectionShape, {
    depth: span,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 2,
    curveSegments: 20,
  });
  // Rotate so extrusion along +Z aligns with +Y
  extrudeGeo.rotateX(-Math.PI / 2);
  scaleGeometryUVs(extrudeGeo, 0.22);
  geometries.push(extrudeGeo);

  const spineMesh = new THREE.Mesh(extrudeGeo, mats.hullPrimary);
  spineMesh.position.y = dirSign > 0 ? startY : endY;
  spineMesh.castShadow = true;
  spineMesh.receiveShadow = true;
  armGroup.add(spineMesh);

  // Structural stiffening collars spaced evenly along the extruded axis
  const collarShape = buildSectionShape2D(
    axisDims.shape,
    axisDims.widthX,
    axisDims.depthZ,
    axisDims.circleR,
    1.09
  );
  const collarGeo = new THREE.ExtrudeGeometry(collarShape, {
    depth: 0.16,
    steps: 1,
    bevelEnabled: false,
    curveSegments: 20,
  });
  collarGeo.rotateX(-Math.PI / 2);
  geometries.push(collarGeo);

  const collarCount = Math.max(1, Math.floor(span / 2.4));
  for (let i = 1; i <= collarCount; i++) {
    const t = i / (collarCount + 0.5);
    const yPos = startY + dirSign * (t * span);
    const collar = new THREE.Mesh(collarGeo, mats.darkTitanium);
    collar.position.y = yPos - 0.08;
    collar.castShadow = true;
    collar.receiveShadow = true;
    armGroup.add(collar);
  }

  return armGroup;
}

/**
 * Build an orbital docking bay structure mounted at an axial end (+Y or -Y).
 * Replaces the axial extrusion cap with a pressurized aft spine, stiffening frames,
 * side observation decks, and a wide hollow hangar mouth with recessed interior bay
 * deck, landing guide strips, and corner approach beacons.
 * @param {number} baseY
 * @param {1 | -1} dirSign
 * @param {ReturnType<typeof resolveSingleBayDimensions>} bayDims
 * @param {object} mats
 * @param {Array<THREE.BufferGeometry>} geometries
 * @returns {THREE.Group}
 */
function buildAxialDockingBay(baseY, dirSign, bayDims, mats, geometries) {
  const bayGroup = new THREE.Group();
  const collarThickness = Math.max(0.14, bayDims.length * 0.08);
  const aftSolidLen = bayDims.length * 0.44;
  const hangarShellLen = bayDims.length - aftSolidLen;

  // 1. Structural mounting collar connecting axial spine cleanly into the bay
  const mountShape = buildSectionShape2D(
    bayDims.shape,
    bayDims.widthX,
    bayDims.depthZ,
    bayDims.circleR,
    1.06
  );
  const mountGeo = new THREE.ExtrudeGeometry(mountShape, {
    depth: collarThickness,
    steps: 1,
    bevelEnabled: false,
    curveSegments: 24,
  });
  mountGeo.rotateX(-Math.PI / 2);
  geometries.push(mountGeo);

  const mountCollar = new THREE.Mesh(mountGeo, mats.darkTitanium);
  mountCollar.position.y = baseY - collarThickness * 0.4;
  mountCollar.castShadow = true;
  mountCollar.receiveShadow = true;
  bayGroup.add(mountCollar);

  // 2. Solid aft pressurized bulkhead base (0 -> 44% of bay length)
  const aftShape = buildSectionShape2D(
    bayDims.shape,
    bayDims.widthX,
    bayDims.depthZ,
    bayDims.circleR,
    1.0
  );
  const aftGeo = new THREE.ExtrudeGeometry(aftShape, {
    depth: aftSolidLen,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 2,
    curveSegments: 24,
  });
  aftGeo.rotateX(-Math.PI / 2);
  scaleGeometryUVs(aftGeo, 0.22);
  geometries.push(aftGeo);

  const aftMesh = new THREE.Mesh(aftGeo, mats.hullPrimary);
  aftMesh.position.y = dirSign > 0 ? baseY : baseY - aftSolidLen;
  aftMesh.castShadow = true;
  aftMesh.receiveShadow = true;
  bayGroup.add(aftMesh);

  // 3. Wide hollow extruded hangar bay shell (44% -> 100% of bay length)
  const hangarWallScale = 0.74;
  const hangarShape = buildHollowHangarShape2D(
    bayDims.shape,
    bayDims.widthX,
    bayDims.depthZ,
    bayDims.circleR,
    hangarWallScale
  );
  const hangarGeo = new THREE.ExtrudeGeometry(hangarShape, {
    depth: hangarShellLen,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 24,
  });
  hangarGeo.rotateX(-Math.PI / 2);
  scaleGeometryUVs(hangarGeo, 0.22);
  geometries.push(hangarGeo);

  const hangarStartY =
    dirSign > 0 ? baseY + aftSolidLen : baseY - aftSolidLen - hangarShellLen;
  const hangarShell = new THREE.Mesh(hangarGeo, mats.hullPrimary);
  hangarShell.position.y = hangarStartY;
  hangarShell.castShadow = true;
  hangarShell.receiveShadow = true;
  bayGroup.add(hangarShell);

  // 4. Recessed interior hangar floor bulkhead + glowing landing strip guides
  const floorShape = buildSectionShape2D(
    bayDims.shape,
    bayDims.widthX,
    bayDims.depthZ,
    bayDims.circleR,
    hangarWallScale * 0.99
  );
  const floorGeo = new THREE.ExtrudeGeometry(floorShape, {
    depth: 0.08,
    steps: 1,
    bevelEnabled: false,
    curveSegments: 20,
  });
  floorGeo.rotateX(-Math.PI / 2);
  geometries.push(floorGeo);

  const interiorFloor = new THREE.Mesh(floorGeo, mats.darkTitanium);
  interiorFloor.position.y = dirSign > 0 ? baseY + aftSolidLen : baseY - aftSolidLen - 0.08;
  interiorFloor.receiveShadow = true;
  bayGroup.add(interiorFloor);

  const guideRailW = Math.max(0.14, bayDims.widthX * 0.5);
  const guideRailGeo = new THREE.BoxGeometry(guideRailW, 0.05, 0.08);
  geometries.push(guideRailGeo);
  for (const zOff of [-bayDims.depthZ * 0.18, bayDims.depthZ * 0.18]) {
    const guideRail = new THREE.Mesh(guideRailGeo, mats.cyanBeacon);
    guideRail.position.set(
      0,
      baseY + dirSign * (aftSolidLen + 0.08),
      zOff
    );
    bayGroup.add(guideRail);
  }

  // 5. Exterior structural frame ribs & copper approach rim around the wide hangar portal
  const ribShape = buildHollowHangarShape2D(
    bayDims.shape,
    bayDims.widthX * 1.06,
    bayDims.depthZ * 1.06,
    bayDims.circleR * 1.06,
    0.91
  );
  const ribGeo = new THREE.ExtrudeGeometry(ribShape, {
    depth: 0.12,
    steps: 1,
    bevelEnabled: false,
    curveSegments: 24,
  });
  ribGeo.rotateX(-Math.PI / 2);
  geometries.push(ribGeo);

  for (const frac of [0.35, 0.72]) {
    const rib = new THREE.Mesh(ribGeo, mats.darkTitanium);
    rib.position.y = baseY + dirSign * (bayDims.length * frac) - 0.06;
    rib.castShadow = true;
    rib.receiveShadow = true;
    bayGroup.add(rib);
  }

  const lipShape = buildHollowHangarShape2D(
    bayDims.shape,
    bayDims.widthX * 1.03,
    bayDims.depthZ * 1.03,
    bayDims.circleR * 1.03,
    hangarWallScale * 0.96
  );
  const lipGeo = new THREE.ExtrudeGeometry(lipShape, {
    depth: 0.09,
    steps: 1,
    bevelEnabled: false,
    curveSegments: 24,
  });
  lipGeo.rotateX(-Math.PI / 2);
  geometries.push(lipGeo);

  const tipY = baseY + dirSign * bayDims.length;
  const portalLip = new THREE.Mesh(lipGeo, mats.copperAccent);
  portalLip.position.y = dirSign > 0 ? tipY - 0.08 : tipY - 0.01;
  portalLip.castShadow = true;
  portalLip.receiveShadow = true;
  bayGroup.add(portalLip);

  // 6. Side observation window decks along ±Z faces of the aft pressurized hull
  const obsWinGeo = new THREE.BoxGeometry(
    Math.max(0.4, bayDims.widthX * 0.44),
    Math.max(0.14, aftSolidLen * 0.24),
    0.22
  );
  const beaconGeo = new THREE.SphereGeometry(0.07, 10, 10);
  geometries.push(obsWinGeo, beaconGeo);

  for (const zSign of [-1, 1]) {
    const obs = new THREE.Mesh(obsWinGeo, mats.viewportWindows);
    obs.position.set(
      0,
      baseY + dirSign * (aftSolidLen * 0.52),
      zSign * (bayDims.depthZ * 0.5 - 0.05)
    );
    bayGroup.add(obs);
  }

  // 7. Four corner cyan approach guide beacons framing the wide hangar mouth
  const bx = bayDims.widthX * (hangarWallScale * 0.5 + 0.05);
  const bz = bayDims.depthZ * (hangarWallScale * 0.5 + 0.05);
  const cornerScale = bayDims.shape === 'circular' ? 0.72 : 1.0;

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const beacon = new THREE.Mesh(beaconGeo, mats.cyanBeacon);
      beacon.position.set(sx * bx * cornerScale, tipY + dirSign * 0.02, sz * bz * cornerScale);
      bayGroup.add(beacon);
    }
  }

  return bayGroup;
}

/**
 * Build the stationary Zero-G Central Hub, bearing collar & docking spires,
 * configurable extruded Central Axis, optional independent Axial Docking Bays,
 * Solar Arrays, and Thermal Radiators.
 * @param {number} hubRadius
 * @param {number} axialClearance
 * @param {ReturnType<typeof resolveAxisDimensions>} axisDims
 * @param {ReturnType<typeof resolveDockingBayDimensions>} bayDims
 * @param {object} mats
 * @param {Array<THREE.BufferGeometry>} geometries
 * @param {import('../types/stationTypes.js').DetailLevel} detailLevel
 * @returns {{
 *   hubGroup: THREE.Group,
 *   maxAxisExtent: number,
 *   hubBeacons: { redBeaconMatrices: THREE.Matrix4[], greenBeaconMatrices: THREE.Matrix4[] },
 *   wingBeaconAnchors: Array<{ pos: THREE.Vector3, color: 'red' | 'green' }>,
 * }}
 */
function buildStationaryHubAxis(
  hubRadius,
  axialClearance,
  axisDims,
  bayDims,
  mats,
  geometries,
  detailLevel
) {
  const hubGroup = new THREE.Group();
  hubGroup.name = 'stationary-hub-axis';

  const radialSegs = detailLevel === 'low' ? 14 : detailLevel === 'medium' ? 20 : 24;

  // 1. Central hub core drum housing the slip-ring bearing
  const coreDrumGeo = new THREE.CylinderGeometry(hubRadius * 0.64, hubRadius * 0.64, 1.85, radialSegs);
  geometries.push(coreDrumGeo);
  const coreDrum = new THREE.Mesh(coreDrumGeo, mats.brushedSteel);
  coreDrum.castShadow = true;
  coreDrum.receiveShadow = true;
  hubGroup.add(coreDrum);

  // Stationary slip-ring flange collars framing the rotating center collar
  const flangeGeo = new THREE.CylinderGeometry(hubRadius * 0.88, hubRadius * 0.88, 0.22, radialSegs + 4);
  geometries.push(flangeGeo);

  const topFlange = new THREE.Mesh(flangeGeo, mats.darkTitanium);
  topFlange.position.y = 0.78;
  topFlange.castShadow = true;
  topFlange.receiveShadow = true;
  hubGroup.add(topFlange);

  const bottomFlange = new THREE.Mesh(flangeGeo, mats.darkTitanium);
  bottomFlange.position.y = -0.78;
  bottomFlange.castShadow = true;
  bottomFlange.receiveShadow = true;
  hubGroup.add(bottomFlange);

  const hubBeacons = buildHubBearingAndSpires(hubGroup, hubRadius, mats, geometries, detailLevel);

  // 2. Configurable Central Axis extrusions (+Y, -Y, or both)
  const hasPos = axisDims.direction === 'positive' || axisDims.direction === 'both';
  const hasNeg = axisDims.direction === 'negative' || axisDims.direction === 'both';

  const posEndY = hasPos ? Math.max(axialClearance + 0.8, axisDims.length) : 1.05;
  const negEndY = hasNeg ? -Math.max(axialClearance + 0.8, axisDims.length) : -1.05;

  if (hasPos) {
    hubGroup.add(buildAxialExtrusionArm(0.85, posEndY, axisDims, mats, geometries));
  }
  if (hasNeg) {
    hubGroup.add(buildAxialExtrusionArm(-0.85, negEndY, axisDims, mats, geometries));
  }

  // 3. Axial end termination: EITHER an independent wide-opening Docking Bay
  //    OR the compact axial end cap (stepped docking node + closed comm dish / shuttle).
  //    End caps never pop out of active docking bays.
  let posTipY = posEndY;
  let negTipY = negEndY;

  const endCapScale = Math.max(
    0.75,
    Math.min(1.4, Math.max(axisDims.widthX, axisDims.depthZ) * 0.65)
  );
  const nodeProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(endCapScale * 0.65, 0.0),
    new THREE.Vector2(endCapScale * 0.65, 0.25),
    new THREE.Vector2(endCapScale * 0.48, 0.45),
    new THREE.Vector2(endCapScale * 0.48, 0.72),
    new THREE.Vector2(endCapScale * 0.32, 0.9),
    new THREE.Vector2(0.0, 0.9),
  ];
  const nodeGeo = new THREE.LatheGeometry(nodeProfile, 24);
  geometries.push(nodeGeo);

  if (bayDims.dorsal.enabled) {
    hubGroup.add(buildAxialDockingBay(posEndY, 1, bayDims.dorsal, mats, geometries));
    posTipY = posEndY + bayDims.dorsal.length + 0.2;
  } else {
    const topNode = new THREE.Mesh(nodeGeo, mats.ceramicWhite);
    topNode.position.y = posEndY;
    topNode.castShadow = true;
    topNode.receiveShadow = true;
    hubGroup.add(topNode);

    // Closed-manifold parabolic comm dish (CCW in r,y so both top concave & bottom convex face outward)
    const dishR = hubRadius * 0.62;
    const dishProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(dishR * 0.22, 0.02),
      new THREE.Vector2(dishR * 0.54, 0.12),
      new THREE.Vector2(dishR * 0.86, 0.28),
      new THREE.Vector2(dishR * 1.03, 0.42),
      new THREE.Vector2(dishR * 1.04, 0.49),
      new THREE.Vector2(dishR * 0.98, 0.53),
      new THREE.Vector2(dishR * 0.8, 0.37),
      new THREE.Vector2(dishR * 0.48, 0.19),
      new THREE.Vector2(dishR * 0.18, 0.08),
      new THREE.Vector2(0.0, 0.06),
    ];
    const dishGeo = new THREE.LatheGeometry(dishProfile, 24);
    const mastGeo = new THREE.CylinderGeometry(0.04, 0.06, 0.75, 8);
    const beaconGeo = new THREE.SphereGeometry(0.11, 12, 12);
    geometries.push(dishGeo, mastGeo, beaconGeo);

    const dish = new THREE.Mesh(dishGeo, mats.ceramicWhite);
    dish.position.y = posEndY + 0.92;
    dish.castShadow = true;
    dish.receiveShadow = true;
    hubGroup.add(dish);

    const mast = new THREE.Mesh(mastGeo, mats.copperAccent);
    mast.position.y = posEndY + 1.32;
    mast.castShadow = true;
    hubGroup.add(mast);

    const beaconTop = new THREE.Mesh(beaconGeo, mats.cyanBeacon);
    beaconTop.position.y = posEndY + 1.72;
    hubGroup.add(beaconTop);

    posTipY = posEndY + 1.85;
  }

  if (bayDims.ventral.enabled) {
    hubGroup.add(buildAxialDockingBay(negEndY, -1, bayDims.ventral, mats, geometries));
    negTipY = negEndY - bayDims.ventral.length - 0.2;
  } else {
    const bottomNode = new THREE.Mesh(nodeGeo, mats.ceramicWhite);
    bottomNode.position.y = negEndY;
    bottomNode.rotation.x = Math.PI;
    bottomNode.castShadow = true;
    bottomNode.receiveShadow = true;
    hubGroup.add(bottomNode);

    const shuttle = createDockedShuttle(mats, geometries);
    shuttle.position.y = negEndY - 0.9;
    shuttle.rotation.x = Math.PI;
    hubGroup.add(shuttle);

    negTipY = negEndY - 2.15;
  }

  // 4. Solar Array Wings (along ±X, offset outside axis/bay thickness so they never clip)
  const dorsalHalfX = bayDims.dorsal.enabled ? bayDims.dorsal.widthX * 0.5 : 0;
  const dorsalHalfZ = bayDims.dorsal.enabled ? bayDims.dorsal.depthZ * 0.5 : 0;
  const ventralHalfX = bayDims.ventral.enabled ? bayDims.ventral.widthX * 0.5 : 0;
  const ventralHalfZ = bayDims.ventral.enabled ? bayDims.ventral.depthZ * 0.5 : 0;
  const axisClearOffset = Math.max(
    hubRadius,
    axisDims.widthX * 0.5,
    axisDims.depthZ * 0.5,
    dorsalHalfX * 0.55,
    dorsalHalfZ * 0.55,
    ventralHalfX * 0.55,
    ventralHalfZ * 0.55
  );
  const wingSpan = Math.max(2.6, Math.min(7.5, hubRadius * 3.8));
  const wingWidth = Math.max(0.9, wingSpan * 0.28);
  const solarY = hasPos ? axialClearance : Math.max(1.5, axialClearance * 0.65);
  const radY = hasNeg ? -axialClearance : -Math.max(1.5, axialClearance * 0.65);

  const boomLen = wingSpan * 2 + axisClearOffset * 2 + 0.8;
  const boomGeo = new THREE.CylinderGeometry(0.06, 0.06, boomLen, 10);
  const panelGeo = new THREE.BoxGeometry(wingSpan, 0.04, wingWidth);
  const gimbalGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.45, 14);
  geometries.push(boomGeo, panelGeo, gimbalGeo);

  const solarBoom = new THREE.Mesh(boomGeo, mats.darkTitanium);
  solarBoom.rotation.z = Math.PI / 2;
  solarBoom.position.y = solarY;
  solarBoom.castShadow = true;
  solarBoom.receiveShadow = true;
  hubGroup.add(solarBoom);

  /** @type {Array<{ pos: THREE.Vector3, color: 'red' | 'green' }>} */
  const wingBeaconAnchors = [];

  for (const sign of [-1, 1]) {
    const gimbal = new THREE.Mesh(gimbalGeo, mats.copperAccent);
    gimbal.rotation.z = Math.PI / 2;
    gimbal.position.set(sign * (axisClearOffset + 0.15), solarY, 0);
    gimbal.castShadow = true;
    gimbal.receiveShadow = true;
    hubGroup.add(gimbal);

    const wingCenterX = sign * (axisClearOffset + 0.45 + wingSpan * 0.5);
    const wing = new THREE.Mesh(panelGeo, mats.solarWing);
    wing.position.set(wingCenterX, solarY, 0);
    wing.rotation.x = 0.38;
    wing.castShadow = true;
    wing.receiveShadow = true;
    hubGroup.add(wing);

    wingBeaconAnchors.push({
      pos: new THREE.Vector3(
        sign * (axisClearOffset + 0.45 + wingSpan + 0.08),
        solarY,
        0
      ),
      color: sign < 0 ? 'red' : 'green',
    });
  }

  // 5. Thermal Radiator Wings (along ±Z, perpendicular to solar wings)
  const radSpan = Math.max(2.0, wingSpan * 0.75);
  const radWidth = Math.max(0.7, wingWidth * 0.85);
  const radBoomLen = radSpan * 2 + axisClearOffset * 2 + 0.8;
  const radBoomGeo = new THREE.CylinderGeometry(0.055, 0.055, radBoomLen, 10);
  const radPanelGeo = new THREE.BoxGeometry(radWidth, 0.05, radSpan);
  geometries.push(radBoomGeo, radPanelGeo);

  const radBoom = new THREE.Mesh(radBoomGeo, mats.darkTitanium);
  radBoom.rotation.x = Math.PI / 2;
  radBoom.position.y = radY;
  radBoom.castShadow = true;
  radBoom.receiveShadow = true;
  hubGroup.add(radBoom);

  for (const sign of [-1, 1]) {
    const gimbal = new THREE.Mesh(gimbalGeo, mats.copperAccent);
    gimbal.rotation.x = Math.PI / 2;
    gimbal.position.set(0, radY, sign * (axisClearOffset + 0.15));
    gimbal.castShadow = true;
    gimbal.receiveShadow = true;
    hubGroup.add(gimbal);

    const radWing = new THREE.Mesh(radPanelGeo, mats.radiatorWing);
    radWing.position.set(0, radY, sign * (axisClearOffset + 0.45 + radSpan * 0.5));
    radWing.castShadow = true;
    radWing.receiveShadow = true;
    hubGroup.add(radWing);

    wingBeaconAnchors.push({
      pos: new THREE.Vector3(0, radY, sign * (axisClearOffset + 0.45 + radSpan + 0.08)),
      color: sign < 0 ? 'red' : 'green',
    });
  }

  return {
    hubGroup,
    maxAxisExtent: Math.max(Math.abs(posTipY) + 0.8, Math.abs(negTipY) + 0.8),
    hubBeacons,
    wingBeaconAnchors,
  };
}

/**
 * Build the rotating centrifuge assembly (slip-ring collar, radial spokes, outer habitat ring).
 * @param {StationConfig} config
 * @param {ReturnType<typeof resolveSceneDimensions>} dims
 * @param {number} hubRadius
 * @param {object} mats
 * @param {Array<THREE.BufferGeometry>} geometries
 * @returns {THREE.Group}
 */
function buildRotatingRingAssembly(config, dims, hubRadius, mats, geometries) {
  const rotatingGroup = new THREE.Group();
  rotatingGroup.name = 'rotating-ring-assembly';

  const { ringRadius, radialWidth, axialHeight, circleRadius, shape } = dims;
  const detailLevel = config.detailLevel || 'high';
  const circleSteps = detailLevel === 'low' ? 12 : detailLevel === 'medium' ? 18 : 24;
  const collarSegs = detailLevel === 'low' ? 18 : detailLevel === 'medium' ? 24 : 32;

  // 1. Rotating Central Slip-Ring Bearing Hub Collar
  const bearingGeo = new THREE.CylinderGeometry(hubRadius * 0.98, hubRadius * 0.98, 1.15, collarSegs);
  const bearingRimGeo = new THREE.TorusGeometry(hubRadius * 1.0, 0.09, detailLevel === 'low' ? 6 : 10, collarSegs);
  geometries.push(bearingGeo, bearingRimGeo);

  const bearingCollar = new THREE.Mesh(bearingGeo, mats.hullPrimary);
  bearingCollar.castShadow = true;
  bearingCollar.receiveShadow = true;
  rotatingGroup.add(bearingCollar);

  for (const yOff of [-0.48, 0.48]) {
    const rim = new THREE.Mesh(bearingRimGeo, mats.copperAccent);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = yOff;
    rim.castShadow = true;
    rim.receiveShadow = true;
    rotatingGroup.add(rim);
  }

  // 2. Radial Spokes (composite 4-part assemblies connecting hub collar to inner ring wall)
  const innerRingR = Math.max(hubRadius + 0.4, ringRadius - radialWidth * 0.5);
  const spokeLen = Math.max(0.5, innerRingR - hubRadius * 0.92);
  const spokeMidR = hubRadius * 0.92 + spokeLen * 0.5;
  const spokeRadius = Math.max(0.08, Math.min(0.24, radialWidth * 0.16));

  const tubeGeo = new THREE.CylinderGeometry(spokeRadius, spokeRadius, spokeLen, 14);
  const trussRailGeo = new THREE.CylinderGeometry(
    spokeRadius * 0.28,
    spokeRadius * 0.28,
    spokeLen * 0.94,
    8
  );
  const flangeGeo = new THREE.CylinderGeometry(spokeRadius * 1.55, spokeRadius * 1.55, 0.24, 14);
  const midCollarGeo = new THREE.CylinderGeometry(spokeRadius * 1.4, spokeRadius * 1.4, 0.2, 14);
  geometries.push(tubeGeo, trussRailGeo, flangeGeo, midCollarGeo);

  for (let i = 0; i < config.spokeCount; i++) {
    const angle = (i / config.spokeCount) * Math.PI * 2;
    const spokeGroup = new THREE.Group();
    spokeGroup.rotation.y = angle;

    const tube = new THREE.Mesh(tubeGeo, mats.ceramicWhite);
    tube.rotation.z = Math.PI / 2;
    tube.position.x = spokeMidR;
    tube.castShadow = true;
    tube.receiveShadow = true;
    spokeGroup.add(tube);

    for (const zOff of [-spokeRadius * 1.3, spokeRadius * 1.3]) {
      const rail = new THREE.Mesh(trussRailGeo, mats.darkTitanium);
      rail.rotation.z = Math.PI / 2;
      rail.position.set(spokeMidR, 0, zOff);
      rail.castShadow = true;
      rail.receiveShadow = true;
      spokeGroup.add(rail);
    }

    const innerFlange = new THREE.Mesh(flangeGeo, mats.darkTitanium);
    innerFlange.rotation.z = Math.PI / 2;
    innerFlange.position.x = hubRadius * 0.98;
    innerFlange.castShadow = true;
    innerFlange.receiveShadow = true;
    spokeGroup.add(innerFlange);

    const midCollar = new THREE.Mesh(midCollarGeo, mats.copperAccent);
    midCollar.rotation.z = Math.PI / 2;
    midCollar.position.x = spokeMidR;
    midCollar.castShadow = true;
    midCollar.receiveShadow = true;
    spokeGroup.add(midCollar);

    const outerFlange = new THREE.Mesh(flangeGeo, mats.darkTitanium);
    outerFlange.rotation.z = Math.PI / 2;
    outerFlange.position.x = innerRingR - 0.08;
    outerFlange.castShadow = true;
    outerFlange.receiveShadow = true;
    spokeGroup.add(outerFlange);

    rotatingGroup.add(spokeGroup);
  }

  // 3. Outer Habitat Ring (Gap-free Modular Segmented vs Continuous Hull with
  //    Bulkhead Joint Rings and Alternating Habitat / Utility Module Variants)
  const hullProfile = buildLatheProfile(
    shape,
    ringRadius,
    radialWidth,
    axialHeight,
    circleRadius,
    1.0,
    circleSteps
  );
  const moduleCount = config.moduleCount;
  const arcPerModule = (Math.PI * 2) / moduleCount;
  const { topProfile, bottomProfile } = buildAxialWindowProfiles(
    shape,
    ringRadius,
    radialWidth,
    axialHeight,
    circleRadius
  );

  // Heavy multi-layer Bulkhead Joint Rings placed at every module boundary
  const jointOuterProfile = buildLatheProfile(
    shape,
    ringRadius,
    radialWidth,
    axialHeight,
    circleRadius,
    1.095,
    circleSteps
  );
  const jointSealProfile = buildLatheProfile(
    shape,
    ringRadius,
    radialWidth,
    axialHeight,
    circleRadius,
    1.055,
    circleSteps
  );
  const jointArc = Math.min(0.036, arcPerModule * 0.24);
  const jointOuterGeo = new THREE.LatheGeometry(
    jointOuterProfile,
    2,
    -jointArc * 0.5,
    jointArc
  );
  const jointSealGeo = new THREE.LatheGeometry(
    jointSealProfile,
    2,
    -jointArc * 0.9,
    jointArc * 1.8
  );
  geometries.push(jointOuterGeo, jointSealGeo);

  if (config.modular) {
    // Module hull occupies [0, hullArc]; coupler bridges [hullArc - overlap, arcPerModule + overlap]
    // so there is zero empty space between adjacent modules!
    const hullArc = arcPerModule * 0.86;
    const overlap = arcPerModule * 0.04;
    const couplerStart = hullArc - overlap;
    const couplerArc = arcPerModule - hullArc + overlap * 2;
    const targetTotalArcSegs = detailLevel === 'low' ? 28 : detailLevel === 'medium' ? 44 : 64;
    const arcSegs = Math.max(detailLevel === 'low' ? 2 : 4, Math.ceil(targetTotalArcSegs / moduleCount));

    const moduleGeo = new THREE.LatheGeometry(hullProfile, arcSegs, 0, hullArc);
    const couplerProfile = buildLatheProfile(
      shape,
      ringRadius,
      radialWidth,
      axialHeight,
      circleRadius,
      0.86,
      circleSteps
    );
    const couplerGeo = new THREE.LatheGeometry(
      couplerProfile,
      detailLevel === 'low' ? 2 : 4,
      couplerStart,
      couplerArc
    );

    const capShape = buildSectionShape2D(shape, radialWidth, axialHeight, circleRadius, 1.0);
    const capGeo = new THREE.ShapeGeometry(capShape, detailLevel === 'low' ? 8 : 16);

    const ribProfile = buildLatheProfile(
      shape,
      ringRadius,
      radialWidth,
      axialHeight,
      circleRadius,
      1.07,
      circleSteps
    );
    const ribArc = Math.min(0.032, hullArc * 0.14);
    const spineRibGeo = new THREE.LatheGeometry(
      ribProfile,
      2,
      hullArc * 0.5 - ribArc * 0.5,
      ribArc
    );

    const winMargin = Math.min(0.03, hullArc * 0.08);
    const winSpan = Math.max(0.02, hullArc - winMargin * 2);
    const winTopGeo = new THREE.LatheGeometry(topProfile, arcSegs, winMargin, winSpan);
    const winBottomGeo = new THREE.LatheGeometry(bottomProfile, arcSegs, winMargin, winSpan);

    geometries.push(moduleGeo, couplerGeo, capGeo, spineRibGeo, winTopGeo, winBottomGeo);

    for (let m = 0; m < moduleCount; m++) {
      const phiStart = m * arcPerModule;
      const modGroup = new THREE.Group();
      modGroup.rotation.y = phiStart;

      // Alternate Windowed Habitat Bays (even) vs Industrial Utility/Cargo Segments (odd)
      const isHabitat = m % 2 === 0;
      const hullMesh = new THREE.Mesh(moduleGeo, isHabitat ? mats.hullPrimary : mats.hullUtility);
      hullMesh.castShadow = true;
      hullMesh.receiveShadow = true;
      modGroup.add(hullMesh);

      const capStart = new THREE.Mesh(capGeo, mats.darkTitanium);
      capStart.position.set(0, 0, ringRadius);
      capStart.rotation.y = -Math.PI / 2;
      capStart.castShadow = true;
      capStart.receiveShadow = true;
      modGroup.add(capStart);

      const capEnd = new THREE.Mesh(capGeo, mats.darkTitanium);
      capEnd.rotation.y = hullArc + Math.PI / 2;
      capEnd.position.set(Math.sin(hullArc) * ringRadius, 0, Math.cos(hullArc) * ringRadius);
      capEnd.castShadow = true;
      capEnd.receiveShadow = true;
      modGroup.add(capEnd);

      const coupler = new THREE.Mesh(couplerGeo, mats.darkTitanium);
      coupler.castShadow = true;
      coupler.receiveShadow = true;
      modGroup.add(coupler);

      const rib = new THREE.Mesh(spineRibGeo, isHabitat ? mats.brushedSteel : mats.copperAccent);
      rib.castShadow = true;
      rib.receiveShadow = true;
      modGroup.add(rib);

      // Multi-layer Bulkhead Ring at each module joint (phiStart)
      const bulkheadOuter = new THREE.Mesh(jointOuterGeo, mats.darkTitanium);
      bulkheadOuter.castShadow = true;
      bulkheadOuter.receiveShadow = true;
      modGroup.add(bulkheadOuter);

      const bulkheadSeal = new THREE.Mesh(jointSealGeo, mats.brushedSteel);
      bulkheadSeal.castShadow = true;
      bulkheadSeal.receiveShadow = true;
      modGroup.add(bulkheadSeal);

      // Warm interior viewport windows on Habitat Bays only (Utility segments carry tanks/fins/dishes)
      if (isHabitat) {
        modGroup.add(new THREE.Mesh(winTopGeo, mats.viewportWindows));
        modGroup.add(new THREE.Mesh(winBottomGeo, mats.viewportWindows));
      }

      rotatingGroup.add(modGroup);
    }
  } else {
    // Continuous ring hull with alternating utility shroud segments & bulkhead joint rings
    const continuousSegs = detailLevel === 'low' ? 48 : detailLevel === 'medium' ? 72 : 96;
    const continuousGeo = new THREE.LatheGeometry(hullProfile, continuousSegs, 0, Math.PI * 2);
    const targetTotalArcSegs = detailLevel === 'low' ? 28 : detailLevel === 'medium' ? 44 : 64;
    const arcSegs = Math.max(detailLevel === 'low' ? 2 : 4, Math.ceil(targetTotalArcSegs / moduleCount));
    const shroudProfile = buildLatheProfile(
      shape,
      ringRadius,
      radialWidth,
      axialHeight,
      circleRadius,
      1.016,
      circleSteps
    );
    const shroudMargin = Math.min(0.03, arcPerModule * 0.08);
    const shroudSpan = Math.max(0.02, arcPerModule - shroudMargin * 2);
    const utilityShroudGeo = new THREE.LatheGeometry(
      shroudProfile,
      arcSegs,
      shroudMargin,
      shroudSpan
    );
    const winTopGeo = new THREE.LatheGeometry(topProfile, arcSegs, shroudMargin, shroudSpan);
    const winBottomGeo = new THREE.LatheGeometry(bottomProfile, arcSegs, shroudMargin, shroudSpan);

    geometries.push(continuousGeo, utilityShroudGeo, winTopGeo, winBottomGeo);

    const ringMesh = new THREE.Mesh(continuousGeo, mats.hullPrimary);
    ringMesh.castShadow = true;
    ringMesh.receiveShadow = true;
    rotatingGroup.add(ringMesh);

    for (let m = 0; m < moduleCount; m++) {
      const phiStart = m * arcPerModule;

      const bulkheadOuter = new THREE.Mesh(jointOuterGeo, mats.darkTitanium);
      bulkheadOuter.rotation.y = phiStart;
      bulkheadOuter.castShadow = true;
      bulkheadOuter.receiveShadow = true;
      rotatingGroup.add(bulkheadOuter);

      const bulkheadSeal = new THREE.Mesh(jointSealGeo, mats.brushedSteel);
      bulkheadSeal.rotation.y = phiStart;
      bulkheadSeal.castShadow = true;
      bulkheadSeal.receiveShadow = true;
      rotatingGroup.add(bulkheadSeal);

      if (m % 2 === 0) {
        const winTop = new THREE.Mesh(winTopGeo, mats.viewportWindows);
        winTop.rotation.y = phiStart;
        rotatingGroup.add(winTop);

        const winBot = new THREE.Mesh(winBottomGeo, mats.viewportWindows);
        winBot.rotation.y = phiStart;
        rotatingGroup.add(winBot);
      } else {
        const shroud = new THREE.Mesh(utilityShroudGeo, mats.hullUtility);
        shroud.rotation.y = phiStart;
        shroud.castShadow = true;
        shroud.receiveShadow = true;
        rotatingGroup.add(shroud);
      }
    }
  }

  // 4. External Structural Trusses (ring chord girders, utility V-braces & spoke cross-ribs)
  buildExternalStructuralTrusses(
    rotatingGroup,
    {
      ringRadius,
      radialWidth,
      axialHeight,
      moduleCount,
      spokeCount: config.spokeCount,
      hubRadius,
      detailLevel,
    },
    mats,
    geometries
  );

  return rotatingGroup;
}

/**
 * Assemble the complete 3D orbital station and return lifecycle handles.
 * @param {StationConfig} config
 * @param {PhysicsResult} physics
 * @param {ReturnType<import('./proceduralTextures.js').createStationTextureSet>} textures
 */
export function buildStationAssembly(config, physics, textures) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'orbital-station-root';

  const dims = resolveSceneDimensions(config, physics);
  const axisDims = resolveAxisDimensions(config, dims.ringRadius);
  const bayDims = resolveDockingBayDimensions(config, dims.ringRadius);
  const hubRadius = Math.max(
    1.0,
    Math.min(2.8, dims.ringRadius * 0.13),
    Math.max(axisDims.widthX, axisDims.depthZ) * 0.65
  );
  const axialClearance = Math.max(2.4, dims.axialHeight * 0.5 + 1.45);

  /** @type {Array<THREE.BufferGeometry>} */
  const geometries = [];

  const mats = {
    hullPrimary: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.hullAlbedo,
      bumpMap: textures.hullBump,
      bumpScale: 0.034,
      roughnessMap: textures.hullRoughness,
      roughness: 1.0,
      metalness: 0.22,
      envMapIntensity: 1.15,
      side: THREE.FrontSide,
      wireframe: config.wireframe,
    }),
    hullUtility: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.utilityAlbedo,
      bumpMap: textures.utilityBump,
      bumpScale: 0.04,
      roughnessMap: textures.utilityRoughness,
      roughness: 1.0,
      metalness: 0.44,
      envMapIntensity: 1.25,
      side: THREE.FrontSide,
      wireframe: config.wireframe,
    }),
    ceramicWhite: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.compositeAlbedo,
      bumpMap: textures.compositeBump,
      bumpScale: 0.024,
      roughnessMap: textures.compositeRoughness,
      roughness: 1.0,
      metalness: 0.16,
      envMapIntensity: 1.05,
      side: THREE.FrontSide,
      wireframe: config.wireframe,
    }),
    brushedSteel: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.steelAlbedo,
      bumpMap: textures.steelBump,
      bumpScale: 0.022,
      roughnessMap: textures.steelRoughness,
      roughness: 1.0,
      metalness: 0.88,
      envMapIntensity: 1.1,
      side: THREE.FrontSide,
      wireframe: config.wireframe,
    }),
    darkTitanium: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.titaniumAlbedo,
      bumpMap: textures.titaniumBump,
      bumpScale: 0.028,
      roughnessMap: textures.titaniumRoughness,
      roughness: 1.0,
      metalness: 0.84,
      envMapIntensity: 1.35,
      side: THREE.FrontSide,
      wireframe: config.wireframe,
    }),
    copperAccent: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.copperAlbedo,
      bumpMap: textures.copperBump,
      bumpScale: 0.022,
      roughnessMap: textures.copperRoughness,
      roughness: 1.0,
      metalness: 0.9,
      envMapIntensity: 1.5,
      side: THREE.FrontSide,
      wireframe: config.wireframe,
    }),
    solarWing: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.solarAlbedo,
      bumpMap: textures.solarBump,
      bumpScale: 0.026,
      roughnessMap: textures.solarRoughness,
      roughness: 1.0,
      metalness: 0.34,
      envMapIntensity: 1.85,
      side: THREE.FrontSide,
      wireframe: config.wireframe,
    }),
    radiatorWing: new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.radiatorAlbedo,
      bumpMap: textures.radiatorBump,
      bumpScale: 0.036,
      roughnessMap: textures.radiatorRoughness,
      roughness: 1.0,
      metalness: 0.28,
      envMapIntensity: 0.95,
      side: THREE.FrontSide,
      wireframe: config.wireframe,
    }),
    viewportWindows: new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      emissive: 0xffffff,
      emissiveMap: textures.windowStrip,
      emissiveIntensity: 1.8,
      roughness: 0.14,
      metalness: 0.15,
      side: THREE.FrontSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      wireframe: config.wireframe,
    }),
    cyanBeacon: new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x22d3ee,
      emissiveIntensity: 2.4,
      roughness: 0.2,
      metalness: 0.1,
      side: THREE.FrontSide,
      wireframe: config.wireframe,
    }),
    navBeaconRed: new THREE.MeshStandardMaterial({
      color: 0x3f0a12,
      emissive: 0xff2438,
      emissiveIntensity: 4.6,
      roughness: 0.2,
      metalness: 0.1,
      side: THREE.FrontSide,
      wireframe: config.wireframe,
    }),
    navBeaconGreen: new THREE.MeshStandardMaterial({
      color: 0x072e18,
      emissive: 0x22ff66,
      emissiveIntensity: 4.6,
      roughness: 0.2,
      metalness: 0.1,
      side: THREE.FrontSide,
      wireframe: config.wireframe,
    }),
  };

  const materialList = Object.values(mats);

  const detailLevel = config.detailLevel || 'high';
  const { hubGroup, maxAxisExtent, hubBeacons, wingBeaconAnchors } = buildStationaryHubAxis(
    hubRadius,
    axialClearance,
    axisDims,
    bayDims,
    mats,
    geometries,
    detailLevel
  );
  const rotatingGroup = buildRotatingRingAssembly(config, dims, hubRadius, mats, geometries);

  // Place InstancedMesh surface greebles (comms dishes, radiator fins, cryo tanks, docking ports)
  buildInstancedSurfaceGreebles(
    rotatingGroup,
    hubGroup,
    {
      ringRadius: dims.ringRadius,
      radialWidth: dims.radialWidth,
      axialHeight: dims.axialHeight,
      moduleCount: config.moduleCount,
      hubRadius,
      detailLevel,
    },
    mats,
    geometries
  );

  // Place blinking Port (Red) / Starboard (Green) navigation beacons across hub, wings & ring
  buildNavigationBeacons(
    rotatingGroup,
    hubGroup,
    {
      ringRadius: dims.ringRadius,
      radialWidth: dims.radialWidth,
      axialHeight: dims.axialHeight,
      moduleCount: config.moduleCount,
      hubBeacons,
      wingBeaconAnchors,
      detailLevel,
    },
    mats,
    geometries
  );

  rootGroup.add(hubGroup);
  rootGroup.add(rotatingGroup);

  return {
    rootGroup,
    hubGroup,
    rotatingGroup,
    sceneRadius: Math.max(dims.ringRadius + dims.radialWidth * 0.5, maxAxisExtent * 0.72),
    /**
     * Animate blinking red/green navigation beacons cleanly without allocations.
     * @param {number} elapsedSec
     */
    updateBeacons(elapsedSec) {
      const redCycle = elapsedSec % 1.6;
      const redOn = redCycle < 0.36 || (redCycle > 0.54 && redCycle < 0.86);
      mats.navBeaconRed.emissiveIntensity = redOn ? 4.6 : 0.32;

      const greenCycle = (elapsedSec + 0.8) % 1.6;
      const greenOn = greenCycle < 0.36 || (greenCycle > 0.54 && greenCycle < 0.86);
      mats.navBeaconGreen.emissiveIntensity = greenOn ? 4.6 : 0.32;
    },
    /**
     * Toggle wireframe mode across all station materials without rebuilding geometry.
     * @param {boolean} enabled
     */
    setWireframe(enabled) {
      for (const mat of materialList) {
        mat.wireframe = enabled;
      }
    },
    dispose() {
      for (const geo of geometries) {
        geo.dispose();
      }
      for (const mat of materialList) {
        mat.dispose();
      }
    },
  };
}
