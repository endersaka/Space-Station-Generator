/**
 * @fileoverview Procedural InstancedMesh surface greebles, external structural trusses,
 * bulkhead joint rings, central hub bearing collar, docking spires, and navigation beacons.
 * All geometries are closed/manifold and rendered strictly with THREE.FrontSide.
 */

import * as THREE from 'three';

const _dummy = new THREE.Object3D();
const _up = new THREE.Vector3(0, 1, 0);
const _dir = new THREE.Vector3();
const _quat = new THREE.Quaternion();

/**
 * Create an InstancedMesh from an array of matrix4 transforms, compute its bounding
 * sphere for accurate frustum culling, and register its geometry for disposal.
 * @param {THREE.Group} parent
 * @param {THREE.BufferGeometry} geometry
 * @param {THREE.Material} material
 * @param {THREE.Matrix4[]} matrices
 * @param {Array<THREE.BufferGeometry>} geometries
 * @param {{ castShadow?: boolean, receiveShadow?: boolean }} [shadowOpts]
 * @returns {THREE.InstancedMesh | null}
 */
function createInstancedBatch(parent, geometry, material, matrices, geometries, shadowOpts = {}) {
  if (matrices.length === 0) {
    geometry.dispose();
    return null;
  }

  geometries.push(geometry);
  const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
  for (let i = 0; i < matrices.length; i++) {
    mesh.setMatrixAt(i, matrices[i]);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
  mesh.castShadow = shadowOpts.castShadow ?? true;
  mesh.receiveShadow = shadowOpts.receiveShadow ?? true;
  parent.add(mesh);
  return mesh;
}

/**
 * Build a Matrix4 aligned so local +Y points along `normalDir`, with optional uniform/non-uniform scale.
 * @param {THREE.Vector3} position
 * @param {THREE.Vector3} normalDir
 * @param {number} [sx=1]
 * @param {number} [sy=sx]
 * @param {number} [sz=sx]
 * @returns {THREE.Matrix4}
 */
function composeOrientedMatrix(position, normalDir, sx = 1, sy = sx, sz = sx) {
  _dir.copy(normalDir).normalize();
  _quat.setFromUnitVectors(_up, _dir);
  _dummy.position.copy(position);
  _dummy.quaternion.copy(_quat);
  _dummy.scale.set(sx, sy, sz);
  _dummy.updateMatrix();
  return _dummy.matrix.clone();
}

/**
 * Compute surface normal + anchor position on the ring perimeter at angle `phi`,
 * radial offset `rOffset` (+1 outer wall, -1 inner wall, 0 center), and axial offset `yOffset` (±1).
 * @param {number} ringRadius
 * @param {number} radialWidth
 * @param {number} axialHeight
 * @param {number} phi
 * @param {number} rSide
 * @param {number} ySide
 * @param {number} [extraOut=0]
 * @returns {{ pos: THREE.Vector3, normal: THREE.Vector3 }}
 */
function getRingSurfacePoint(ringRadius, radialWidth, axialHeight, phi, rSide, ySide, extraOut = 0) {
  const sinP = Math.sin(phi);
  const cosP = Math.cos(phi);
  const r = ringRadius + rSide * (radialWidth * 0.5 + extraOut);
  const y = ySide * (axialHeight * 0.5 + (rSide === 0 ? extraOut : 0));

  const pos = new THREE.Vector3(sinP * r, y, cosP * r);
  const normal = new THREE.Vector3(sinP * rSide, ySide, cosP * rSide);
  if (normal.lengthSq() < 1e-4) {
    normal.set(sinP, 0, cosP);
  }
  normal.normalize();
  return { pos, normal };
}

/**
 * Add external structural trusses (chord spine girders + V-bracing struts) around the outer ring
 * and radial spoke cross-braces + ring junction saddles using InstancedMesh.
 * @param {THREE.Group} rotatingGroup
 * @param {{
 *   ringRadius: number,
 *   radialWidth: number,
 *   axialHeight: number,
 *   moduleCount: number,
 *   spokeCount: number,
 *   hubRadius: number,
 *   detailLevel?: import('../types/stationTypes.js').DetailLevel,
 * }} params
 * @param {object} mats
 * @param {Array<THREE.BufferGeometry>} geometries
 */
export function buildExternalStructuralTrusses(rotatingGroup, params, mats, geometries) {
  const {
    ringRadius,
    radialWidth,
    axialHeight,
    moduleCount,
    spokeCount,
    hubRadius,
    detailLevel = 'high',
  } = params;
  const arcPerModule = (Math.PI * 2) / moduleCount;
  const strutThick = THREE.MathUtils.clamp(Math.min(radialWidth, axialHeight) * 0.09, 0.045, 0.14);

  // 1. Longitudinal inner-keel & shoulder truss girders spanning each module chord
  const innerR = ringRadius - radialWidth * 0.5 - strutThick * 1.15;
  const chordLenInner = 2 * innerR * Math.sin(arcPerModule * 0.5);
  const shoulderR = ringRadius + radialWidth * 0.38;
  const chordLenShoulder = 2 * shoulderR * Math.sin(arcPerModule * 0.5);

  /** @type {THREE.Matrix4[]} */
  const girderMatrices = [];
  /** @type {THREE.Matrix4[]} */
  const diagonalMatrices = [];

  for (let m = 0; m < moduleCount; m++) {
    const phiMid = (m + 0.5) * arcPerModule;
    const sinM = Math.sin(phiMid);
    const cosM = Math.cos(phiMid);

    // Inner-wall dorsal/ventral keel rails (stay clear of spoke sockets at y = 0)
    for (const ySign of [-1, 1]) {
      const yPos = ySign * axialHeight * 0.34;
      _dummy.position.set(sinM * innerR, yPos, cosM * innerR);
      _dummy.rotation.set(0, phiMid, 0);
      _dummy.scale.set(chordLenInner * 0.96, strutThick, strutThick);
      _dummy.updateMatrix();
      girderMatrices.push(_dummy.matrix.clone());
    }

    // Outer-shoulder dorsal/ventral truss rails framing the top/bottom viewports
    for (const ySign of [-1, 1]) {
      const yPos = ySign * (axialHeight * 0.5 + strutThick * 0.55);
      _dummy.position.set(sinM * shoulderR, yPos, cosM * shoulderR);
      _dummy.rotation.set(0, phiMid, 0);
      _dummy.scale.set(chordLenShoulder * 0.94, strutThick * 0.85, strutThick * 0.85);
      _dummy.updateMatrix();
      girderMatrices.push(_dummy.matrix.clone());
    }

    // Cross-bracing diagonal struts lying flush against utility module walls (High detail only)
    if (detailLevel === 'high' && m % 2 === 1) {
      const outerR = ringRadius + radialWidth * 0.5 + strutThick * 0.45;
      const innerBraceR = ringRadius - radialWidth * 0.5 - strutThick * 0.45;
      const bayTangentLen = chordLenShoulder * 0.24;
      const bayHeight = axialHeight * 0.62;
      const braceSpan = Math.hypot(bayTangentLen, bayHeight);

      for (const rFace of [innerBraceR, outerR]) {
        for (const sub of [-0.18, 0.18]) {
          const phiSub = phiMid + sub * arcPerModule;
          const sinS = Math.sin(phiSub);
          const cosS = Math.cos(phiSub);
          // Tangent along ring wall at phiSub
          const tangentX = cosS;
          const tangentZ = -sinS;
          const sign = sub > 0 ? 1 : -1;
          const braceDir = new THREE.Vector3(
            tangentX * bayTangentLen * sign,
            bayHeight,
            tangentZ * bayTangentLen * sign
          ).normalize();
          const pos = new THREE.Vector3(sinS * rFace, 0, cosS * rFace);
          diagonalMatrices.push(
            composeOrientedMatrix(pos, braceDir, strutThick * 0.68, braceSpan, strutThick * 0.68)
          );
        }
      }
    }
  }

  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  createInstancedBatch(rotatingGroup, unitBoxGeo, mats.darkTitanium, girderMatrices, geometries);

  const unitCylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  createInstancedBatch(rotatingGroup, unitCylGeo, mats.brushedSteel, diagonalMatrices, geometries);

  // 2. Radial Spoke cross-truss ribs & ring-junction gusset collars
  const innerRingR = Math.max(hubRadius + 0.4, ringRadius - radialWidth * 0.5);
  const spokeLen = Math.max(0.5, innerRingR - hubRadius * 0.92);
  const spokeRadius = Math.max(0.08, Math.min(0.24, radialWidth * 0.16));
  const ribSteps = detailLevel === 'low' ? 0 : Math.max(2, Math.floor(spokeLen / 2.2));

  /** @type {THREE.Matrix4[]} */
  const spokeBraceMatrices = [];
  /** @type {THREE.Matrix4[]} */
  const saddleMatrices = [];

  for (let i = 0; i < spokeCount; i++) {
    const angle = (i / spokeCount) * Math.PI * 2;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    for (let s = 1; s <= ribSteps; s++) {
      const rDist = hubRadius * 1.05 + (s / (ribSteps + 1)) * (spokeLen * 0.88);
      _dummy.position.set(cosA * rDist, 0, -sinA * rDist);
      _dummy.rotation.set(0, angle, 0);
      _dummy.scale.set(strutThick * 0.95, spokeRadius * 2.2, spokeRadius * 3.15);
      _dummy.updateMatrix();
      spokeBraceMatrices.push(_dummy.matrix.clone());
    }

    // Gusseted spoke-to-ring anchor saddle
    _dummy.position.set(cosA * (innerRingR - 0.14), 0, -sinA * (innerRingR - 0.14));
    _dummy.rotation.set(0, angle, 0);
    _dummy.scale.set(0.32, spokeRadius * 3.6, spokeRadius * 4.4);
    _dummy.updateMatrix();
    saddleMatrices.push(_dummy.matrix.clone());
  }

  const braceGeo = new THREE.BoxGeometry(1, 1, 1);
  createInstancedBatch(rotatingGroup, braceGeo, mats.darkTitanium, spokeBraceMatrices, geometries);

  const saddleGeo = new THREE.BoxGeometry(1, 1, 1);
  createInstancedBatch(rotatingGroup, saddleGeo, mats.brushedSteel, saddleMatrices, geometries);
}

/**
 * Place InstancedMesh surface greebles (comms dishes, auxiliary radiator fins,
 * pressurized cryo tanks, and EVA docking ports) across the outer habitat ring and hub.
 * @param {THREE.Group} rotatingGroup
 * @param {THREE.Group} hubGroup
 * @param {{
 *   ringRadius: number,
 *   radialWidth: number,
 *   axialHeight: number,
 *   moduleCount: number,
 *   hubRadius: number,
 *   detailLevel?: import('../types/stationTypes.js').DetailLevel,
 * }} params
 * @param {object} mats
 * @param {Array<THREE.BufferGeometry>} geometries
 */
export function buildInstancedSurfaceGreebles(rotatingGroup, hubGroup, params, mats, geometries) {
  const {
    ringRadius,
    radialWidth,
    axialHeight,
    moduleCount,
    hubRadius,
    detailLevel = 'high',
  } = params;
  const arcPerModule = (Math.PI * 2) / moduleCount;
  const gScale = THREE.MathUtils.clamp(Math.min(radialWidth, axialHeight) * 0.24, 0.18, 0.56);

  /** @type {THREE.Matrix4[]} */
  const dishRingMatrices = [];
  /** @type {THREE.Matrix4[]} */
  const dishHubMatrices = [];
  /** @type {THREE.Matrix4[]} */
  const radFinMatrices = [];
  /** @type {THREE.Matrix4[]} */
  const tankBodyMatrices = [];
  /** @type {THREE.Matrix4[]} */
  const tankCollarMatrices = [];
  /** @type {THREE.Matrix4[]} */
  const dockPortMatrices = [];
  /** @type {THREE.Matrix4[]} */
  const dockHatchMatrices = [];

  for (let m = 0; m < moduleCount; m++) {
    const phiMid = (m + 0.5) * arcPerModule;
    const isHabitat = m % 2 === 0;

    if (isHabitat) {
      // Habitat bays: EVA resupply docking ports on outer (+R) and inner (-R) hull faces
      if (detailLevel !== 'low' || m % 4 === 0) {
        const outerDock = getRingSurfacePoint(
          ringRadius,
          radialWidth,
          axialHeight,
          phiMid,
          1,
          0,
          0.02
        );
        dockPortMatrices.push(composeOrientedMatrix(outerDock.pos, outerDock.normal, gScale * 1.05));
        dockHatchMatrices.push(
          composeOrientedMatrix(outerDock.pos, outerDock.normal, gScale * 1.05)
        );
      }

      if (detailLevel === 'high' && m % 4 === 0) {
        const innerDock = getRingSurfacePoint(
          ringRadius,
          radialWidth,
          axialHeight,
          phiMid + arcPerModule * 0.14,
          -1,
          0,
          0.02
        );
        dockPortMatrices.push(composeOrientedMatrix(innerDock.pos, innerDock.normal, gScale * 0.85));
        dockHatchMatrices.push(
          composeOrientedMatrix(innerDock.pos, innerDock.normal, gScale * 0.85)
        );
      }
    } else if (detailLevel !== 'low') {
      // Utility / cargo segments: pressurized tanks, auxiliary radiator fins & comms dishes
      const tankOffsets = detailLevel === 'high' ? [-0.14, 0.14] : [0];
      for (const offsetFrac of tankOffsets) {
        const phiTank = phiMid + offsetFrac * arcPerModule;
        const tankAnchor = getRingSurfacePoint(
          ringRadius,
          radialWidth,
          axialHeight,
          phiTank,
          -1,
          0,
          gScale * 0.36
        );
        // Orient tank longitudinally along the ring tangent
        const tangent = new THREE.Vector3(Math.cos(phiTank), 0, -Math.sin(phiTank));
        tankBodyMatrices.push(composeOrientedMatrix(tankAnchor.pos, tangent, gScale * 0.95));
        tankCollarMatrices.push(composeOrientedMatrix(tankAnchor.pos, tangent, gScale * 0.95));
      }

      // Auxiliary dorsal/ventral thermal radiator fin banks mounted cleanly on utility decks
      if (detailLevel === 'high') {
        for (const ySign of [-1, 1]) {
          const finPos = getRingSurfacePoint(
            ringRadius,
            radialWidth,
            axialHeight,
            phiMid,
            0,
            ySign,
            0.02
          );
          radFinMatrices.push(composeOrientedMatrix(finPos.pos, finPos.normal, gScale * 0.95));
        }
      }

      // Parabolic comms dish on alternating utility modules
      if (m % 4 === 1) {
        const dishAnchor = getRingSurfacePoint(
          ringRadius,
          radialWidth,
          axialHeight,
          phiMid,
          1,
          0,
          0.02
        );
        dishRingMatrices.push(composeOrientedMatrix(dishAnchor.pos, dishAnchor.normal, gScale * 1.05));
      }
    }
  }

  /** @type {THREE.Matrix4[]} */
  const hubTankBodyMatrices = [];
  /** @type {THREE.Matrix4[]} */
  const hubTankCollarMatrices = [];

  // Hub-mounted pressurized cryo tanks & comms dishes on the stationary upper/lower hub shoulders
  const hubTankScale = THREE.MathUtils.clamp(hubRadius * 0.22, 0.18, 0.38);
  const hubGreebleStep = detailLevel === 'low' ? 2 : 1;
  for (let i = 0; i < 4; i += hubGreebleStep) {
    const a = (i / 4) * Math.PI * 2;
    const dishA = a + 0.35;
    dishHubMatrices.push(
      composeOrientedMatrix(
        new THREE.Vector3(
          Math.cos(dishA) * (hubRadius * 0.72),
          0.9,
          Math.sin(dishA) * (hubRadius * 0.72)
        ),
        new THREE.Vector3(Math.cos(dishA), 0.8, Math.sin(dishA)),
        hubTankScale * 0.85
      )
    );

    const tankA = a + 0.08;
    const tangent = new THREE.Vector3(-Math.sin(tankA), 0, Math.cos(tankA));
    const tankPos = new THREE.Vector3(
      Math.cos(tankA) * (hubRadius * 0.78),
      -0.94,
      Math.sin(tankA) * (hubRadius * 0.78)
    );
    hubTankBodyMatrices.push(composeOrientedMatrix(tankPos, tangent, hubTankScale));
    hubTankCollarMatrices.push(composeOrientedMatrix(tankPos, tangent, hubTankScale));
  }

  // Geometry 1: Closed-manifold parabolic Comms Dish (base stem + parabolic cup along +Y)
  const dishProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.14, 0.0),
    new THREE.Vector2(0.14, 0.16),
    new THREE.Vector2(0.46, 0.28),
    new THREE.Vector2(0.62, 0.46),
    new THREE.Vector2(0.62, 0.52),
    new THREE.Vector2(0.56, 0.54),
    new THREE.Vector2(0.38, 0.36),
    new THREE.Vector2(0.06, 0.24),
    new THREE.Vector2(0.04, 0.62),
    new THREE.Vector2(0.0, 0.62),
  ];
  const dishGeo = new THREE.LatheGeometry(dishProfile, 16);
  createInstancedBatch(rotatingGroup, dishGeo, mats.ceramicWhite, dishRingMatrices, geometries);
  createInstancedBatch(hubGroup, dishGeo.clone(), mats.ceramicWhite, dishHubMatrices, geometries);

  // Geometry 2: Auxiliary Radiator Fin Bank (compact mounted fin bank)
  const finGeo = new THREE.BoxGeometry(0.08, 0.72, 1.05);
  finGeo.translate(0, 0.36, 0);
  createInstancedBatch(rotatingGroup, finGeo, mats.radiatorWing, radFinMatrices, geometries);

  // Geometry 3: Pressurized Capsule Tanks + Copper Mounting Collars (Ring & Hub)
  const tankGeo = new THREE.CapsuleGeometry(0.32, 0.9, 6, 12);
  createInstancedBatch(rotatingGroup, tankGeo, mats.ceramicWhite, tankBodyMatrices, geometries);
  createInstancedBatch(hubGroup, tankGeo.clone(), mats.ceramicWhite, hubTankBodyMatrices, geometries);

  const collarGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.28, 12);
  createInstancedBatch(rotatingGroup, collarGeo, mats.copperAccent, tankCollarMatrices, geometries);
  createInstancedBatch(
    hubGroup,
    collarGeo.clone(),
    mats.copperAccent,
    hubTankCollarMatrices,
    geometries
  );

  // Geometry 4: Stepped EVA Docking Ports (outer collar + inner pressure hatch)
  const portGeo = new THREE.CylinderGeometry(0.44, 0.52, 0.24, 14);
  portGeo.translate(0, 0.12, 0);
  createInstancedBatch(rotatingGroup, portGeo, mats.brushedSteel, dockPortMatrices, geometries);

  const hatchGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.28, 12);
  hatchGeo.translate(0, 0.14, 0);
  createInstancedBatch(rotatingGroup, hatchGeo, mats.copperAccent, dockHatchMatrices, geometries);
}

/**
 * Add an articulated Zero-G Bearing Collar (roller raceway blocks + actuator pods + dual slip-rings)
 * and 4 cantilevered Diagonal Docking Spires to the stationary Central Hub.
 * @param {THREE.Group} hubGroup
 * @param {number} hubRadius
 * @param {object} mats
 * @param {Array<THREE.BufferGeometry>} geometries
 * @param {import('../types/stationTypes.js').DetailLevel} [detailLevel='high']
 * @returns {{ redBeaconMatrices: THREE.Matrix4[], greenBeaconMatrices: THREE.Matrix4[] }}
 */
export function buildHubBearingAndSpires(
  hubGroup,
  hubRadius,
  mats,
  geometries,
  detailLevel = 'high'
) {
  /** @type {THREE.Matrix4[]} */
  const redBeaconMatrices = [];
  /** @type {THREE.Matrix4[]} */
  const greenBeaconMatrices = [];

  const raceSegs = detailLevel === 'low' ? 16 : detailLevel === 'medium' ? 24 : 32;

  // 1. Central Hub Bearing Collar: stepped raceways + instanced bearing rollers + 4 actuator pods
  const upperRaceGeo = new THREE.CylinderGeometry(hubRadius * 1.08, hubRadius * 1.02, 0.18, raceSegs);
  const lowerRaceGeo = new THREE.CylinderGeometry(hubRadius * 1.02, hubRadius * 1.08, 0.18, raceSegs);
  const actuatorGeo = new THREE.BoxGeometry(0.32, 0.42, 0.36);
  geometries.push(upperRaceGeo, lowerRaceGeo, actuatorGeo);

  const upperRace = new THREE.Mesh(upperRaceGeo, mats.darkTitanium);
  upperRace.position.y = 0.66;
  upperRace.castShadow = true;
  upperRace.receiveShadow = true;
  hubGroup.add(upperRace);

  const lowerRace = new THREE.Mesh(lowerRaceGeo, mats.darkTitanium);
  lowerRace.position.y = -0.66;
  lowerRace.castShadow = true;
  lowerRace.receiveShadow = true;
  hubGroup.add(lowerRace);

  // Instanced roller bearing segments around both upper & lower raceways
  const rollerCount = detailLevel === 'low' ? 0 : detailLevel === 'medium' ? 10 : 20;
  if (rollerCount > 0) {
    const rollerGeo = new THREE.BoxGeometry(0.14, 0.14, 0.22);
    /** @type {THREE.Matrix4[]} */
    const rollerMatrices = [];
    for (const yOff of [-0.66, 0.66]) {
      for (let i = 0; i < rollerCount; i++) {
        const a = (i / rollerCount) * Math.PI * 2;
        _dummy.position.set(
          Math.cos(a) * (hubRadius * 1.07),
          yOff,
          Math.sin(a) * (hubRadius * 1.07)
        );
        _dummy.rotation.set(0, -a, 0);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        rollerMatrices.push(_dummy.matrix.clone());
      }
    }
    createInstancedBatch(hubGroup, rollerGeo, mats.brushedSteel, rollerMatrices, geometries);
  }

  // 4 Bearing Servo/Sensor Actuator Pods at 45° azimuths
  for (let i = 0; i < 4; i++) {
    const a = Math.PI * 0.25 + (i * Math.PI) / 2;
    const pod = new THREE.Mesh(actuatorGeo, mats.copperAccent);
    pod.position.set(Math.cos(a) * (hubRadius * 0.96), 0.78, Math.sin(a) * (hubRadius * 0.96));
    pod.rotation.y = -a;
    pod.castShadow = true;
    pod.receiveShadow = true;
    hubGroup.add(pod);
  }

  // 2. Four Cantilevered Diagonal Docking Spires mounted clear of solar wings (±X),
  //    radiators (±Z), and rotating spokes (Y = 0).
  const spireLen = Math.max(1.85, hubRadius * 1.45);
  const rootGeo = new THREE.CylinderGeometry(0.24, 0.3, 0.42, 12);
  const tunnelGeo = new THREE.CylinderGeometry(0.14, 0.21, spireLen, 12);
  const adapterGeo = new THREE.CylinderGeometry(0.24, 0.16, 0.26, 14);
  const spireRailGeo = new THREE.BoxGeometry(0.05, spireLen * 0.88, 0.05);
  geometries.push(rootGeo, tunnelGeo, adapterGeo, spireRailGeo);

  for (let i = 0; i < 4; i++) {
    const azimuth = Math.PI * 0.25 + (i * Math.PI) / 2;
    const ySign = i % 2 === 0 ? 1 : -1;
    const spireGroup = new THREE.Group();
    spireGroup.position.set(
      Math.cos(azimuth) * (hubRadius * 0.72),
      ySign * 1.02,
      Math.sin(azimuth) * (hubRadius * 0.72)
    );
    spireGroup.rotation.y = -azimuth;
    // Cantilever outward (+X in local space) and slightly upward/downward away from spokes
    spireGroup.rotation.z = ySign > 0 ? -Math.PI * 0.36 : -Math.PI * 0.64;

    const root = new THREE.Mesh(rootGeo, mats.darkTitanium);
    root.position.y = 0.2;
    root.castShadow = true;
    root.receiveShadow = true;
    spireGroup.add(root);

    const tunnel = new THREE.Mesh(tunnelGeo, mats.ceramicWhite);
    tunnel.position.y = 0.4 + spireLen * 0.5;
    tunnel.castShadow = true;
    tunnel.receiveShadow = true;
    spireGroup.add(tunnel);

    if (detailLevel !== 'low') {
      for (const zOff of [-0.17, 0.17]) {
        const rail = new THREE.Mesh(spireRailGeo, mats.darkTitanium);
        rail.position.set(0, 0.4 + spireLen * 0.48, zOff);
        rail.castShadow = true;
        spireGroup.add(rail);
      }
    }

    const adapter = new THREE.Mesh(adapterGeo, mats.copperAccent);
    adapter.position.y = 0.4 + spireLen + 0.12;
    adapter.castShadow = true;
    adapter.receiveShadow = true;
    spireGroup.add(adapter);

    hubGroup.add(spireGroup);

    // Compute world-space tip position inside hubGroup for instanced red/green navigation beacons
    spireGroup.updateMatrixWorld(true);
    const tipLocal = new THREE.Vector3(0, 0.4 + spireLen + 0.3, 0);
    tipLocal.applyMatrix4(spireGroup.matrix);
    _dummy.position.copy(tipLocal);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.setScalar(1.0);
    _dummy.updateMatrix();

    // Port (-X) = Red, Starboard (+X) = Green
    if (Math.cos(azimuth) < 0) {
      redBeaconMatrices.push(_dummy.matrix.clone());
    } else {
      greenBeaconMatrices.push(_dummy.matrix.clone());
    }
  }

  return { redBeaconMatrices, greenBeaconMatrices };
}

/**
 * Create instanced blinking Port (Red) & Starboard (Green) navigation beacons
 * across hub docking spires, solar/radiator wingtips, and rotating ring outer joints.
 * @param {THREE.Group} rotatingGroup
 * @param {THREE.Group} hubGroup
 * @param {{
 *   ringRadius: number,
 *   radialWidth: number,
 *   axialHeight: number,
 *   moduleCount: number,
 *   hubBeacons: { redBeaconMatrices: THREE.Matrix4[], greenBeaconMatrices: THREE.Matrix4[] },
 *   wingBeaconAnchors: Array<{ pos: THREE.Vector3, color: 'red' | 'green' }>,
 *   detailLevel?: import('../types/stationTypes.js').DetailLevel,
 * }} params
 * @param {object} mats
 * @param {Array<THREE.BufferGeometry>} geometries
 */
export function buildNavigationBeacons(rotatingGroup, hubGroup, params, mats, geometries) {
  const {
    ringRadius,
    radialWidth,
    axialHeight,
    moduleCount,
    hubBeacons,
    wingBeaconAnchors,
    detailLevel = 'high',
  } = params;

  const hubRedMatrices = [...hubBeacons.redBeaconMatrices];
  const hubGreenMatrices = [...hubBeacons.greenBeaconMatrices];

  for (const anchor of wingBeaconAnchors) {
    _dummy.position.copy(anchor.pos);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.setScalar(0.95);
    _dummy.updateMatrix();
    if (anchor.color === 'red') {
      hubRedMatrices.push(_dummy.matrix.clone());
    } else {
      hubGreenMatrices.push(_dummy.matrix.clone());
    }
  }

  /** @type {THREE.Matrix4[]} */
  const ringRedMatrices = [];
  /** @type {THREE.Matrix4[]} */
  const ringGreenMatrices = [];

  const arcPerModule = (Math.PI * 2) / moduleCount;
  const ringBeaconScale = THREE.MathUtils.clamp(Math.min(radialWidth, axialHeight) * 0.14, 0.85, 1.35);
  const beaconStride = detailLevel === 'low' ? 4 : 2;
  const beaconYSides = detailLevel === 'low' ? [1] : [-1, 1];

  for (let m = 0; m < moduleCount; m++) {
    // Place perimeter beacons on module joints at detail-appropriate cadence
    if (m % beaconStride !== 0) continue;
    const phi = m * arcPerModule;
    const isRed = Math.floor(m / beaconStride) % 2 === 0;
    for (const ySign of beaconYSides) {
      const pt = getRingSurfacePoint(
        ringRadius,
        radialWidth,
        axialHeight,
        phi,
        1,
        ySign,
        0.16
      );
      _dummy.position.copy(pt.pos);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.setScalar(ringBeaconScale);
      _dummy.updateMatrix();
      if (isRed) {
        ringRedMatrices.push(_dummy.matrix.clone());
      } else {
        ringGreenMatrices.push(_dummy.matrix.clone());
      }
    }
  }

  const sphereSegs = detailLevel === 'low' ? 6 : detailLevel === 'medium' ? 8 : 10;
  const beaconGeo = new THREE.SphereGeometry(0.14, sphereSegs, sphereSegs);
  createInstancedBatch(hubGroup, beaconGeo, mats.navBeaconRed, hubRedMatrices, geometries, {
    castShadow: false,
    receiveShadow: false,
  });
  createInstancedBatch(hubGroup, beaconGeo.clone(), mats.navBeaconGreen, hubGreenMatrices, geometries, {
    castShadow: false,
    receiveShadow: false,
  });
  createInstancedBatch(rotatingGroup, beaconGeo.clone(), mats.navBeaconRed, ringRedMatrices, geometries, {
    castShadow: false,
    receiveShadow: false,
  });
  createInstancedBatch(
    rotatingGroup,
    beaconGeo.clone(),
    mats.navBeaconGreen,
    ringGreenMatrices,
    geometries,
    { castShadow: false, receiveShadow: false }
  );
}
