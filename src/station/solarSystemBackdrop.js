/**
 * @fileoverview Full Solar System 3D Orrery & Spacecraft Trajectory renderer for Three.js.
 * Renders:
 * - Sun with photosphere + additive corona glow
 * - All 8 planets (VSOP87) with custom planetary palettes, axial IAU tilt/spin, and Saturn/Uranus/Neptune rings
 * - 7 dwarf/belt worlds (Ceres, Vesta, Pluto, Haumea, Makemake, Eris, Sedna)
 * - All 68 planetary moons positioned around their parent planet with clearance in Dramatic mode
 * - Orbit curves (VSOP87 / Kepler / hyperbolic) and JPL Horizons spacecraft trajectories
 * - Live JPL SBDB asteroids & comets
 * - Distance-scaled glowing indicator sprites for True Scale outer-planet visibility
 * - Station host-orbit locator beacon
 */

import * as THREE from 'three';
import {
  SOLAR_SYSTEM_CATALOG,
  getSpacecraftPolylinePoints,
  orreryVisualRadius,
  projectAuToOrreryScene,
  sampleBodyOrbitAu,
} from '../physics/solarSystemState.js';
import { createUranusRingTexture } from './oberonTextures.js';

/** @typedef {import('../types/stationTypes.js').DetailLevel} DetailLevel */
/** @typedef {import('../types/stationTypes.js').FramingMode} FramingMode */
/** @typedef {import('../types/stationTypes.js').OrbitalConfig} OrbitalConfig */

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const _poleVec = new THREE.Vector3();

/**
 * Generate a soft radial glow texture for the Sun corona and planet far-distance markers.
 * @param {string} innerHex
 * @param {string} midHex
 * @returns {THREE.CanvasTexture}
 */
function createGlowSpriteTexture(innerHex, midHex) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D context unavailable for glow sprite');
  }
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, innerHex);
  grad.addColorStop(0.28, midHex);
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generate a lightweight procedural equirectangular canvas texture per planet archetype.
 * @param {string} bodyId
 * @param {string} baseColorHex
 * @returns {THREE.CanvasTexture}
 */
function createPlanetTexture(bodyId, baseColorHex) {
  const width = 256;
  const height = 128;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D context unavailable for planet texture');
  }

  const baseCol = new THREE.Color(baseColorHex);
  const img = ctx.createImageData(width, height);
  const data = img.data;
  const seedOffset = (parseInt(bodyId, 10) || 17) * 1.37;

  for (let y = 0; y < height; y++) {
    const v = y / height;
    const lat = (0.5 - v) * Math.PI;
    const cosLat = Math.cos(lat);
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const lon = u * Math.PI * 2;
      const idx = (y * width + x) * 4;

      let r = baseCol.r;
      let g = baseCol.g;
      let b = baseCol.b;

      // Subtle latitude bands for gas/ice giants
      if (bodyId === '599' || bodyId === '699' || bodyId === '799' || bodyId === '899') {
        const band =
          Math.sin(lat * (bodyId === '599' ? 14 : 9) + Math.sin(lon * 2 + seedOffset) * 0.4) *
          0.14;
        const fine = Math.cos(lat * 27 + lon + seedOffset) * 0.04;
        const mod = 1 + band + fine;
        r *= mod;
        g *= mod * (bodyId === '599' ? 0.96 : 1.0);
        b *= mod;
      } else if (bodyId === '399') {
        // Earth oceans, green-tan continents, polar ice & swirling cloud streaks
        const cont =
          Math.sin(lon * 2.4 + Math.cos(lat * 3.1) + 0.6) *
          Math.cos(lat * 2.2 - Math.sin(lon * 1.8));
        const polar = Math.abs(lat) > 1.24 ? 1 : 0;
        const cloud = Math.max(0, Math.sin(lon * 5 + lat * 4) * Math.cos(lon * 3 - lat * 6));
        if (polar) {
          r = 0.92;
          g = 0.95;
          b = 0.98;
        } else if (cont > 0.2) {
          r = 0.26;
          g = 0.54;
          b = 0.31;
        } else {
          r = 0.09;
          g = 0.3;
          b = 0.66;
        }
        r = r + (0.95 - r) * cloud * 0.35;
        g = g + (0.97 - g) * cloud * 0.35;
        b = b + (1.0 - b) * cloud * 0.35;
      } else if (bodyId === '10') {
        const gran = 0.92 + 0.12 * Math.sin(lon * 12 + seedOffset) * Math.cos(lat * 11);
        r *= gran;
        g *= gran * 0.96;
        b *= gran * 0.85;
      } else {
        // Rocky cratered / dusty albedo modulation
        const n =
          Math.sin(lon * 6 * cosLat + seedOffset) * Math.cos(lat * 7 + lon * 2) * 0.14 +
          Math.sin(lon * 13 + lat * 15) * 0.06;
        const polarIce = bodyId === '499' && Math.abs(lat) > 1.33 ? 0.38 : 0;
        r = r * (1 + n) + polarIce;
        g = g * (1 + n) + polarIce;
        b = b * (1 + n) + polarIce;
      }

      data[idx] = Math.min(255, Math.max(0, Math.round(r * 255)));
      data[idx + 1] = Math.min(255, Math.max(0, Math.round(g * 255)));
      data[idx + 2] = Math.min(255, Math.max(0, Math.round(b * 255)));
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Create a Saturn-style radial ring texture with Cassini division & subtle ringlets.
 * @returns {THREE.CanvasTexture}
 */
function createSaturnRingTexture() {
  const width = 256;
  const height = 8;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D context unavailable for Saturn rings');
  const img = ctx.createImageData(width, height);
  const d = img.data;

  for (let x = 0; x < width; x++) {
    const t = x / (width - 1);
    let alpha = 0;
    if (t > 0.06 && t < 0.96) {
      // C ring -> dense B ring -> Cassini gap (0.58..0.64) -> A ring
      if (t < 0.2) alpha = 0.25;
      else if (t < 0.57) alpha = 0.78 + 0.14 * Math.sin(t * 90);
      else if (t < 0.64) alpha = 0.06;
      else if (t < 0.9) alpha = 0.58 + 0.1 * Math.cos(t * 110);
      else alpha = 0.15;
    }
    const r = Math.round(224 - t * 22);
    const g = Math.round(205 - t * 25);
    const b = Math.round(168 - t * 18);
    const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255);
    for (let y = 0; y < height; y++) {
      const idx = (y * width + x) * 4;
      d[idx] = r;
      d[idx + 1] = g;
      d[idx + 2] = b;
      d[idx + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Create the complete Solar System Orrery 3D view group (Sun, 8 planets + rings,
 * 7 dwarf planets, 68 moons, live SBDB objects, NASA Horizons spacecraft tracks,
 * and station host locator beacon).
 *
 * @param {number} maxAnisotropy
 * @param {DetailLevel} initialDetail
 */
export function createSolarSystemBackdrop(maxAnisotropy, initialDetail) {
  const group = new THREE.Group();
  group.name = 'solar-system-orrery';
  group.visible = false;

  /** @type {Array<{ dispose: () => void }>} */
  const disposables = [];

  const sphereGeo = new THREE.SphereGeometry(1, 32, 20);
  const moonSphereGeo = new THREE.SphereGeometry(1, 14, 10);
  const smallBodyGeo = new THREE.OctahedronGeometry(1, 1);
  const beaconGeo = new THREE.RingGeometry(1.4, 2.0, 32);
  disposables.push(sphereGeo, moonSphereGeo, smallBodyGeo, beaconGeo);

  const glowTex = createGlowSpriteTexture('rgba(255,255,255,1)', 'rgba(180,225,255,0.45)');
  const sunGlowTex = createGlowSpriteTexture('rgba(255,252,225,1)', 'rgba(255,190,90,0.55)');
  const saturnRingTex = createSaturnRingTexture();
  const uranusRingTex = createUranusRingTexture(maxAnisotropy);
  disposables.push(glowTex, sunGlowTex, saturnRingTex, uranusRingTex);

  // Sub-groups for clean toggling
  const bodiesGroup = new THREE.Group();
  const orbitsGroup = new THREE.Group();
  const moonsGroup = new THREE.Group();
  const smallBodiesGroup = new THREE.Group();
  const spacecraftGroup = new THREE.Group();
  group.add(orbitsGroup, bodiesGroup, moonsGroup, smallBodiesGroup, spacecraftGroup);

  // Station Host Locator Ring (shows which world hosts the Habitat Station in Orrery view)
  const stationBeaconMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const stationBeacon = new THREE.Mesh(beaconGeo, stationBeaconMat);
  stationBeacon.rotation.x = Math.PI / 2;
  group.add(stationBeacon);
  disposables.push(stationBeaconMat);

  /** @type {Map<string, {
   *   def: any,
   *   node: THREE.Group,
   *   mesh: THREE.Mesh,
   *   sprite: THREE.Sprite,
   *   material: THREE.Material,
   *   ringUniforms?: any,
   *   orbitLine?: THREE.Line,
   *   orbitPointsAu?: Array<[number, number, number]>,
   * }>} */
  const primaryViews = new Map();

  /** @type {Map<string, { def: any, mesh: THREE.Mesh }>} */
  const moonViews = new Map();

  /** @type {Map<string, { group: THREE.Group, marker: THREE.Sprite, orbitLine: THREE.Line, body: any }>} */
  const sbdbViews = new Map();

  /** @type {Map<string, { group: THREE.Group, trailLine: THREE.Line, activeLine: THREE.Line, sprite: THREE.Sprite, track: any }>} */
  const spacecraftViews = new Map();

  // Shared light uniform reference updated on each sync
  const orrerySunWorld = new THREE.Vector3();

  // Create Primary & Dwarf Planet meshes, sprites, rings, and ecliptic orbit lines
  for (const def of SOLAR_SYSTEM_CATALOG.list) {
    if (def.category === 'moon') continue;

    const node = new THREE.Group();
    node.name = `solar-body-${def.id}`;
    const tex = createPlanetTexture(def.id, def.color);
    disposables.push(tex);

    let material;
    if (def.category === 'star') {
      material = new THREE.MeshBasicMaterial({
        map: tex,
        color: new THREE.Color(1.4, 1.28, 0.98),
      });
    } else {
      // Custom crisp solar-lit planetary shader so planets light physically toward floating Sun position!
      material = new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: tex },
          uSunWorldPos: { value: orrerySunWorld },
          uRimColor: { value: new THREE.Color(def.color) },
          uIsDwarf: { value: def.category === 'dwarf' ? 1.0 : 0.0 },
        },
        vertexShader: `
          varying vec2 vUv;
          varying vec3 vWorldNormal;
          varying vec3 vWorldPos;
          void main() {
            vUv = uv;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            vWorldNormal = normalize(mat3(modelMatrix) * normal);
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform sampler2D uMap;
          uniform vec3 uSunWorldPos;
          uniform vec3 uRimColor;
          uniform float uIsDwarf;
          varying vec2 vUv;
          varying vec3 vWorldNormal;
          varying vec3 vWorldPos;
          void main() {
            vec3 N = normalize(vWorldNormal);
            vec3 L = normalize(uSunWorldPos - vWorldPos);
            vec3 V = normalize(cameraPosition - vWorldPos);
            vec3 texel = texture2D(uMap, vUv).rgb;
            float ndotl = dot(N, L);
            float diff = smoothstep(-0.08, 0.3, ndotl) * (0.14 + 0.86 * max(ndotl, 0.0));
            float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0) * (1.0 - uIsDwarf * 0.65);
            vec3 lit = texel * (0.05 + diff * 1.18) + uRimColor * fresnel * 0.28;
            gl_FragColor = vec4(lit, 1.0);
          }
        `,
      });
    }
    disposables.push(material);

    const mesh = new THREE.Mesh(sphereGeo, material);
    if (def.flattening > 0) {
      mesh.scale.set(1, 1 - def.flattening, 1);
    }
    node.add(mesh);

    // Sun corona / Far-distance planet indicator sprite
    const spriteMat = new THREE.SpriteMaterial({
      map: def.category === 'star' ? sunGlowTex : glowTex,
      color: new THREE.Color(def.color),
      transparent: true,
      opacity: def.category === 'star' ? 0.92 : 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: def.category === 'star',
    });
    const sprite = new THREE.Sprite(spriteMat);
    if (def.category === 'star') {
      sprite.scale.set(4.8, 4.8, 1);
    } else {
      sprite.scale.set(0.016, 0.016, 1);
    }
    node.add(sprite);
    disposables.push(spriteMat);

    // Planetary Ring planes (Saturn, Uranus, Neptune)
    let ringUniforms = null;
    if (def.hasRings && def.ringInner && def.ringOuter) {
      const ringGeo = new THREE.RingGeometry(def.ringInner, def.ringOuter, 96, 1);
      const ringTex = def.id === '699' ? saturnRingTex : uranusRingTex;
      ringUniforms = {
        uRingMap: { value: ringTex },
        uInner: { value: def.ringInner },
        uOuter: { value: def.ringOuter },
        uSunWorldPos: { value: orrerySunWorld },
        uCenterWorldPos: { value: new THREE.Vector3() },
        uPlanetRadius: { value: 1.0 },
      };
      const ringMat = new THREE.ShaderMaterial({
        uniforms: ringUniforms,
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        vertexShader: `
          varying vec3 vLocalPos;
          varying vec3 vWorldPos;
          void main() {
            vLocalPos = position;
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform sampler2D uRingMap;
          uniform float uInner;
          uniform float uOuter;
          uniform vec3 uSunWorldPos;
          uniform vec3 uCenterWorldPos;
          uniform float uPlanetRadius;
          varying vec3 vLocalPos;
          varying vec3 vWorldPos;
          void main() {
            float r = length(vLocalPos.xy);
            float t = clamp((r - uInner) / max(0.01, uOuter - uInner), 0.0, 1.0);
            vec4 texel = texture2D(uRingMap, vec2(t, 0.5));
            if (texel.a < 0.015) discard;
            vec3 p = (vWorldPos - uCenterWorldPos) / max(0.001, uPlanetRadius);
            vec3 L = normalize(uSunWorldPos - uCenterWorldPos);
            float proj = dot(p, L);
            float shadow = 1.0;
            if (proj < 0.0) {
              float perp = sqrt(max(0.0, dot(p, p) - proj * proj));
              shadow = smoothstep(0.95, 1.05, perp);
            }
            gl_FragColor = vec4(texel.rgb * (0.12 + 0.88 * shadow), texel.a * 0.88);
          }
        `,
      });
      const ringMesh = new THREE.Mesh(ringGeo, ringMat);
      ringMesh.rotation.x = Math.PI / 2;
      node.add(ringMesh);
      disposables.push(ringGeo, ringMat);
    }

    bodiesGroup.add(node);

    // Sample heliocentric ecliptic orbit curve in AU once (or per epoch)
    let orbitLine;
    let orbitPointsAu;
    if (def.category !== 'star') {
      orbitPointsAu = sampleBodyOrbitAu(def, 2451545.0, def.category === 'dwarf' ? 160 : 128);
      if (orbitPointsAu.length > 1) {
        const geo = new THREE.BufferGeometry();
        const arr = new Float32Array(orbitPointsAu.length * 3);
        geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
        const lineMat = new THREE.LineBasicMaterial({
          color: new THREE.Color(def.orbitColor),
          transparent: true,
          opacity: def.category === 'dwarf' ? 0.24 : 0.44,
          depthWrite: false,
        });
        orbitLine = new THREE.Line(geo, lineMat);
        orbitsGroup.add(orbitLine);
        disposables.push(geo, lineMat);
      }
    }

    primaryViews.set(def.id, {
      def,
      node,
      mesh,
      sprite,
      material,
      ringUniforms,
      orbitLine,
      orbitPointsAu,
    });
  }

  // Create instanced-style moon meshes for all 68 moons
  for (const def of SOLAR_SYSTEM_CATALOG.list) {
    if (def.category !== 'moon') continue;
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(def.color),
    });
    const mesh = new THREE.Mesh(moonSphereGeo, mat);
    moonsGroup.add(mesh);
    moonViews.set(def.id, { def, mesh });
    disposables.push(mat);
  }

  /**
   * Ensure live JPL SBDB added asteroids/comets have scene lines & markers.
   * @param {any[]} smallBodies
   */
  function syncSmallBodyMeshes(smallBodies) {
    const activeIds = new Set(smallBodies.map((b) => b.id));
    for (const [id, view] of sbdbViews.entries()) {
      if (!activeIds.has(id)) {
        smallBodiesGroup.remove(view.group);
        view.orbitLine.geometry.dispose();
        /** @type {THREE.Material} */ (view.orbitLine.material).dispose();
        view.marker.material.dispose();
        sbdbViews.delete(id);
      }
    }

    for (const sb of smallBodies) {
      if (sbdbViews.has(sb.id)) continue;
      const sbGroup = new THREE.Group();
      const ptsAu = sampleBodyOrbitAu(sb, sb.elements.epoch || 2451545.0, 180);
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ptsAu.length * 3), 3));
      const lineMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(sb.color || '#f59e0b'),
        transparent: true,
        opacity: 0.72,
      });
      const orbitLine = new THREE.Line(lineGeo, lineMat);
      orbitLine.userData.ptsAu = ptsAu;

      const markerMat = new THREE.SpriteMaterial({
        map: glowTex,
        color: new THREE.Color(sb.color || '#f59e0b'),
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: false,
      });
      const marker = new THREE.Sprite(markerMat);
      marker.scale.set(0.022, 0.022, 1);

      sbGroup.add(orbitLine, marker);
      smallBodiesGroup.add(sbGroup);
      sbdbViews.set(sb.id, { group: sbGroup, marker, orbitLine, body: sb });
    }
  }

  /**
   * Ensure NASA JPL Horizons spacecraft trajectories have line & marker meshes.
   * @param {any[]} spacecraftList
   */
  function syncSpacecraftMeshes(spacecraftList) {
    for (const sc of spacecraftList) {
      const existing = spacecraftViews.get(sc.id);
      if (existing) {
        if (existing.track === sc.track) continue;
        const allPtsAu = getSpacecraftPolylinePoints(sc.track, null);
        existing.trailLine.geometry.dispose();
        const trailGeo = new THREE.BufferGeometry();
        trailGeo.setAttribute(
          'position',
          new THREE.BufferAttribute(new Float32Array(allPtsAu.length * 3), 3)
        );
        existing.trailLine.geometry = trailGeo;
        existing.trailLine.userData.ptsAu = allPtsAu;

        existing.activeLine.geometry.dispose();
        const activeGeo = new THREE.BufferGeometry();
        activeGeo.setAttribute(
          'position',
          new THREE.BufferAttribute(new Float32Array((allPtsAu.length + 2) * 3), 3)
        );
        existing.activeLine.geometry = activeGeo;
        existing.track = sc.track;
        disposables.push(trailGeo, activeGeo);
        continue;
      }

      const scGroup = new THREE.Group();
      const allPtsAu = getSpacecraftPolylinePoints(sc.track, null);
      const trailGeo = new THREE.BufferGeometry();
      trailGeo.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(allPtsAu.length * 3), 3)
      );
      const trailMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(sc.color),
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      });
      const trailLine = new THREE.Line(trailGeo, trailMat);
      trailLine.userData.ptsAu = allPtsAu;

      const activeGeo = new THREE.BufferGeometry();
      activeGeo.setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array((allPtsAu.length + 2) * 3), 3)
      );
      const activeMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(sc.color),
        transparent: true,
        opacity: 0.92,
      });
      const activeLine = new THREE.Line(activeGeo, activeMat);

      const spriteMat = new THREE.SpriteMaterial({
        map: glowTex,
        color: new THREE.Color(sc.color),
        transparent: true,
        opacity: 1.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: false,
      });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.scale.set(0.024, 0.024, 1);

      scGroup.add(trailLine, activeLine, sprite);
      spacecraftGroup.add(scGroup);
      spacecraftViews.set(sc.id, {
        group: scGroup,
        trailLine,
        activeLine,
        sprite,
        track: sc.track,
      });
      disposables.push(trailGeo, trailMat, activeGeo, activeMat, spriteMat);
    }
  }

  let currentDetail = initialDetail;

  return {
    group,

    /**
     * Update all Solar System primaries, moons, orbits, SBDB bodies, and spacecraft positions
     * using double-precision floating-origin subtraction before writing Float32 scene buffers.
     *
     * @param {ReturnType<import('../physics/solarSystemState.js').computeSolarSystemSnapshot>} snapshot
     * @param {OrbitalConfig} orbitalConfig
     * @param {THREE.Camera} camera
     */
    sync(snapshot, orbitalConfig, camera) {
      const originAu = snapshot.focusOriginAu;
      const mode = snapshot.framingMode;
      const showOrbits = orbitalConfig.showOrbitLines;

      orbitsGroup.visible = showOrbits;
      moonsGroup.visible = orbitalConfig.showAllMoons;
      spacecraftGroup.visible = orbitalConfig.showSpacecraft;

      // Update shared floating Sun world coordinate for planetary lighting
      const sunScene = projectAuToOrreryScene(snapshot.sunAu, originAu, mode);
      orrerySunWorld.set(sunScene[0], sunScene[1], sunScene[2]);

      const projectPointsToBuffer = (ptsAu, posAttr) => {
        const arr = posAttr.array;
        for (let i = 0; i < ptsAu.length; i++) {
          const p = projectAuToOrreryScene(ptsAu[i], originAu, mode);
          arr[i * 3] = p[0];
          arr[i * 3 + 1] = p[1];
          arr[i * 3 + 2] = p[2];
        }
        posAttr.needsUpdate = true;
      };

      // 1. Update Sun, 8 planets, and 7 dwarf planets
      const parentSceneMap = new Map();
      const parentRadiusMap = new Map();

      for (const item of [...snapshot.primaries, ...snapshot.dwarfs]) {
        const view = primaryViews.get(item.id);
        if (!view) continue;

        const pos = projectAuToOrreryScene(item.helioAu, originAu, mode);
        const radius = orreryVisualRadius(item.radiusKm, item.category, mode);

        view.node.position.set(pos[0], pos[1], pos[2]);
        view.mesh.scale.setScalar(radius);

        // Apply authentic IAU pole orientation & meridian spin
        _poleVec.set(
          item.orientation.poleDir[0],
          item.orientation.poleDir[1],
          item.orientation.poleDir[2]
        );
        view.node.quaternion.setFromUnitVectors(WORLD_UP, _poleVec);
        view.mesh.rotation.y = THREE.MathUtils.degToRad(item.orientation.meridianDeg);

        if (view.ringUniforms) {
          view.ringUniforms.uCenterWorldPos.value.set(pos[0], pos[1], pos[2]);
          view.ringUniforms.uPlanetRadius.value = radius;
          for (const child of view.node.children) {
            if (child instanceof THREE.Mesh && child !== view.mesh) {
              child.scale.setScalar(radius);
            }
          }
        }

        // Far-body indicator sprites when in True Scale or tiny planets
        const camDist = camera ? camera.position.distanceTo(view.node.position) : 1500;
        const pxRadius = (radius / Math.max(1, camDist)) * 900;
        if (item.category === 'star') {
          const sunCoronaScale = mode === 'true-scale' ? Math.max(radius * 3.8, camDist * 0.045) : radius * 4.2;
          view.sprite.scale.set(sunCoronaScale, sunCoronaScale, 1);
          view.sprite.visible = true;
        } else {
          // Fade in non-attenuated glowing dot when sphere shrinks below ~3.5 px
          const showDot = pxRadius < 3.8;
          view.sprite.visible = showDot;
          view.sprite.material.opacity = showDot ? 0.9 : 0;
        }

        if (view.orbitLine && view.orbitPointsAu && showOrbits) {
          projectPointsToBuffer(
            view.orbitPointsAu,
            view.orbitLine.geometry.getAttribute('position')
          );
          view.orbitLine.geometry.computeBoundingSphere();
        }

        parentSceneMap.set(item.id, pos);
        parentRadiusMap.set(item.id, radius);
      }

      // 2. Update all 68 planetary moons around their parent planet's scene position
      const activeMoonIds = new Set();
      if (orbitalConfig.showAllMoons) {
        // Compute local directional offsets so moons fan out legibly outside parent rings
        const moonOffsetRadiusByParent = new Map();
        for (const m of snapshot.moons) {
          activeMoonIds.add(m.id);
          const mView = moonViews.get(m.id);
          if (!mView) continue;

          const pAu = m.parentId ? parentSceneMap.get(m.parentId) : null;
          const parentItem = m.parentId
            ? snapshot.primaries.find((p) => p.id === m.parentId)
            : null;
          const parentRadius = (m.parentId && parentRadiusMap.get(m.parentId)) || 5;

          if (!pAu || !parentItem) {
            mView.mesh.visible = false;
            continue;
          }
          mView.mesh.visible = true;

          const relAuX = m.helioAu[0] - parentItem.helioAu[0];
          const relAuY = m.helioAu[1] - parentItem.helioAu[1];
          const relAuZ = m.helioAu[2] - parentItem.helioAu[2];
          const relDistAu = Math.hypot(relAuX, relAuY, relAuZ) || 1e-6;

          let moonScenePos;
          if (mode === 'true-scale') {
            moonScenePos = [
              pAu[0] + relAuX * 900,
              pAu[1] + relAuY * 900,
              pAu[2] + relAuZ * 900,
            ];
          } else {
            // Clearance ring outside planet/rings so moons never clip inside parent spheres
            const ringMult = parentItem.hasRings ? 2.65 : 1.55;
            const prevIdx = moonOffsetRadiusByParent.get(m.parentId) || 0;
            moonOffsetRadiusByParent.set(m.parentId, prevIdx + 1);
            const shellDist =
              parentRadius * ringMult + Math.pow(relDistAu * 1800, 0.55) * 1.45;
            const scale = shellDist / relDistAu;
            moonScenePos = [
              pAu[0] + relAuX * scale,
              pAu[1] + relAuY * scale,
              pAu[2] + relAuZ * scale,
            ];
          }

          mView.mesh.position.set(moonScenePos[0], moonScenePos[1], moonScenePos[2]);
          const mr = orreryVisualRadius(m.radiusKm, 'moon', mode);
          mView.mesh.scale.setScalar(mr);
        }
      }
      for (const [id, mView] of moonViews.entries()) {
        if (!activeMoonIds.has(id)) {
          mView.mesh.visible = false;
        }
      }

      // Highlight the station's active host world with an unmistakable cyan orbital ring
      const hostView = primaryViews.get(snapshot.host.def.id);
      const hostMoonView = moonViews.get(snapshot.host.def.id);
      if (hostView) {
        const r = parentRadiusMap.get(snapshot.host.def.id) || 8;
        stationBeacon.position.copy(hostView.node.position);
        stationBeacon.scale.setScalar(Math.max(4, r * 1.55));
        stationBeacon.visible = true;
      } else if (hostMoonView && hostMoonView.mesh.visible) {
        stationBeacon.position.copy(hostMoonView.mesh.position);
        stationBeacon.scale.setScalar(Math.max(3.5, hostMoonView.mesh.scale.x * 2.1));
        stationBeacon.visible = true;
      } else {
        stationBeacon.visible = false;
      }

      // 3. Update live-added JPL SBDB small bodies (asteroids & comets)
      syncSmallBodyMeshes(snapshot.smallBodies);
      for (const sb of snapshot.smallBodies) {
        const view = sbdbViews.get(sb.id);
        if (!view) continue;
        const pos = projectAuToOrreryScene(sb.helioAu, originAu, mode);
        view.marker.position.set(pos[0], pos[1], pos[2]);
        const ptsAu = view.orbitLine.userData.ptsAu;
        if (ptsAu && showOrbits) {
          view.orbitLine.visible = true;
          projectPointsToBuffer(ptsAu, view.orbitLine.geometry.getAttribute('position'));
          view.orbitLine.geometry.computeBoundingSphere();
        } else {
          view.orbitLine.visible = false;
        }
      }

      // 4. Update NASA JPL Horizons spacecraft trajectories & mission-gated active markers
      if (orbitalConfig.showSpacecraft) {
        syncSpacecraftMeshes(snapshot.spacecraft);
        for (const sc of snapshot.spacecraft) {
          const view = spacecraftViews.get(sc.id);
          if (!view) continue;

          const allPts = view.trailLine.userData.ptsAu;
          if (allPts && allPts.length > 1) {
            projectPointsToBuffer(allPts, view.trailLine.geometry.getAttribute('position'));
            view.trailLine.geometry.computeBoundingSphere();
          }

          if (sc.active && sc.helioAu) {
            view.sprite.visible = true;
            const scPos = projectAuToOrreryScene(sc.helioAu, originAu, mode);
            view.sprite.position.set(scPos[0], scPos[1], scPos[2]);

            const flownPts = getSpacecraftPolylinePoints(sc.track, snapshot.jd);
            const activeAttr = view.activeLine.geometry.getAttribute('position');
            if (flownPts.length >= 2) {
              view.activeLine.visible = true;
              const arr = activeAttr.array;
              const count = Math.min(flownPts.length, arr.length / 3);
              for (let i = 0; i < count; i++) {
                const p = projectAuToOrreryScene(flownPts[i], originAu, mode);
                arr[i * 3] = p[0];
                arr[i * 3 + 1] = p[1];
                arr[i * 3 + 2] = p[2];
              }
              activeAttr.needsUpdate = true;
              view.activeLine.geometry.setDrawRange(0, count);
              view.activeLine.geometry.computeBoundingSphere();
            } else {
              view.activeLine.visible = false;
            }
          } else {
            view.sprite.visible = false;
            view.activeLine.visible = false;
          }
        }
      }
    },

    /**
     * Get the current Solar System scene-space coordinate of a focus target ID.
     * @param {string} targetId
     * @param {THREE.Vector3} outVec
     * @returns {boolean}
     */
    getTargetScenePosition(targetId, outVec) {
      const pView = primaryViews.get(targetId);
      if (pView) {
        outVec.copy(pView.node.position);
        return true;
      }
      const mView = moonViews.get(targetId);
      if (mView && mView.mesh.visible) {
        outVec.copy(mView.mesh.position);
        return true;
      }
      const scView = spacecraftViews.get(targetId);
      if (scView && scView.sprite.visible) {
        outVec.copy(scView.sprite.position);
        return true;
      }
      const sbView = sbdbViews.get(targetId);
      if (sbView) {
        outVec.copy(sbView.marker.position);
        return true;
      }
      return false;
    },

    setDetailLevel(detailLevel) {
      currentDetail = detailLevel;
      group.traverse((obj) => {
        if (obj instanceof THREE.Points) obj.visible = currentDetail !== 'low';
      });
    },

    dispose() {
      for (const d of disposables) {
        d.dispose();
      }
      for (const view of sbdbViews.values()) {
        view.orbitLine.geometry.dispose();
        /** @type {THREE.Material} */ (view.orbitLine.material).dispose();
        view.marker.material.dispose();
      }
      sbdbViews.clear();
    },
  };
}
