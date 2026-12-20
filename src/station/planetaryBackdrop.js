/**
 * @fileoverview Oberon orbital environment (cratered dark-grey/icy-rock moon in a
 * ~13.46-day synchronous tidal lock) and tilted Uranus (~97.8 deg axial tilt, pale
 * cyan/aquamarine methane bands, and narrow dark-icy rings with planetary shadow).
 * Supports equirectangular map loading with seamless procedural crater/height/roughness
 * fallback and polar/unimaged hemisphere blending.
 */

import * as THREE from 'three';
import { computeOrbitalPose, normalizeAngleDeg } from '../physics/orbitalEnvironment.js';
import {
  composeOberonEquirectangularMap,
  createOberonProceduralMaps,
  createUranusRingTexture,
  createUranusTexture,
} from './oberonTextures.js';

/** @typedef {import('../types/stationTypes.js').DetailLevel} DetailLevel */
/** @typedef {import('../types/stationTypes.js').OrbitalConfig} OrbitalConfig */

/** @type {Record<DetailLevel, [number, number]>} */
const BODY_SEGMENTS = {
  low: [36, 24],
  medium: [56, 36],
  high: [84, 56],
};

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const _basisX = new THREE.Vector3();
const _basisY = new THREE.Vector3();
const _basisZ = new THREE.Vector3();
const _rotMatrix = new THREE.Matrix4();
const _orbitNormal = new THREE.Vector3();

/**
 * Load an HTMLImageElement from a File, Blob, or URL string.
 * @param {File | string} source
 * @returns {Promise<HTMLImageElement>}
 */
function loadImageSource(source) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    let objectUrl = '';

    img.onload = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to load equirectangular Oberon texture'));
    };

    if (typeof source === 'string') {
      img.crossOrigin = 'anonymous';
      img.src = source;
    } else {
      objectUrl = URL.createObjectURL(source);
      img.src = objectUrl;
    }
  });
}

/**
 * Create the Oberon + Uranus orbital backdrop system.
 * @param {OrbitalConfig} initialOrbital
 * @param {THREE.Vector3} initialSolarDir
 * @param {number} maxAnisotropy
 * @param {DetailLevel} initialDetail
 */
export function createOberonOrbitalSystem(
  initialOrbital,
  initialSolarDir,
  maxAnisotropy,
  initialDetail
) {
  const group = new THREE.Group();
  group.name = 'oberon-uranus-orbital-system';

  // 1. Procedural Oberon crater/height/roughness base + Uranus & ring textures
  const oberonProc = createOberonProceduralMaps(maxAnisotropy);
  let activeAlbedoMap = oberonProc.albedoMap;
  let activeHeightMap = oberonProc.heightRoughnessMap;
  let customMapActive = false;

  const uranusMap = createUranusTexture(maxAnisotropy);
  const uranusRingMap = createUranusRingTexture(maxAnisotropy);

  // 2. Oberon Material (cratered dark-grey/icy-rock with analytic tangent relief + Uranian shine)
  const oberonUniforms = {
    uAlbedoMap: { value: activeAlbedoMap },
    uHeightMap: { value: activeHeightMap },
    uSunDir: { value: initialSolarDir.clone().normalize() },
    uUranusDir: { value: new THREE.Vector3(0, 0, 1) },
    uUranusShine: { value: 1.0 },
  };

  const oberonMat = new THREE.ShaderMaterial({
    uniforms: oberonUniforms,
    fog: false,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vLocalPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldTangent;
      varying vec3 vWorldPos;
      varying float vSinPhi;

      void main() {
        vUv = uv;
        vLocalPos = normalize(position);
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;

        vec3 objNormal = normalize(normal);
        vec3 objTangent = cross(vec3(0.0, 1.0, 0.0), objNormal);
        float tLen = length(objTangent);
        vSinPhi = tLen;
        if (tLen < 0.001) {
          objTangent = vec3(1.0, 0.0, 0.0);
        } else {
          objTangent /= tLen;
        }

        vWorldNormal = normalize(mat3(modelMatrix) * objNormal);
        vWorldTangent = normalize(mat3(modelMatrix) * objTangent);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D uAlbedoMap;
      uniform sampler2D uHeightMap;
      uniform vec3 uSunDir;
      uniform vec3 uUranusDir;
      uniform float uUranusShine;

      varying vec2 vUv;
      varying vec3 vLocalPos;
      varying vec3 vWorldNormal;
      varying vec3 vWorldTangent;
      varying vec3 vWorldPos;
      varying float vSinPhi;

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }

      float noise3(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float n000 = hash31(i);
        float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
        float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
        float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
        float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
        float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
        float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
        float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
        float nx00 = mix(n000, n100, f.x);
        float nx10 = mix(n010, n110, f.x);
        float nx01 = mix(n001, n101, f.x);
        float nx11 = mix(n011, n111, f.x);
        return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
      }

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 T = normalize(vWorldTangent - N * dot(N, vWorldTangent));
        vec3 B = normalize(cross(N, T));
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        vec3 albedo = texture2D(uAlbedoMap, vUv).rgb;
        vec3 hSample = texture2D(uHeightMap, vUv).rgb;
        float roughness = hSample.g;
        float cavityAo = hSample.b;

        // Finite-difference crater rim normal perturbation (compensated near poles)
        float epsU = 0.0009 / max(0.28, vSinPhi);
        float epsV = 0.0018;
        float hL = texture2D(uHeightMap, vec2(vUv.x - epsU, vUv.y)).r;
        float hR = texture2D(uHeightMap, vec2(vUv.x + epsU, vUv.y)).r;
        float hD = texture2D(uHeightMap, vec2(vUv.x, clamp(vUv.y - epsV, 0.002, 0.998))).r;
        float hU = texture2D(uHeightMap, vec2(vUv.x, clamp(vUv.y + epsV, 0.002, 0.998))).r;

        // High-frequency 3D micro-regolith grit so close horizon views remain razor-sharp
        vec3 pMicro = vLocalPos * 75.0;
        float mX = noise3(pMicro + vec3(0.18, 0.0, 0.0)) - noise3(pMicro - vec3(0.18, 0.0, 0.0));
        float mY = noise3(pMicro + vec3(0.0, 0.18, 0.0)) - noise3(pMicro - vec3(0.0, 0.18, 0.0));
        float mGrit = noise3(vLocalPos * 140.0);
        albedo *= (0.93 + 0.14 * mGrit);

        float polarAtten = smoothstep(0.05, 0.28, vSinPhi);
        float bumpScale = 4.2 * polarAtten;
        vec3 Nbumped = normalize(
          N + (T * ((hL - hR) * bumpScale + mX * 0.28) + B * ((hD - hU) * bumpScale + mY * 0.28))
        );

        float macroNdotL = dot(N, L);
        float ndotl = max(dot(Nbumped, L), 0.0);
        float ndotv = max(dot(Nbumped, V), 0.0);

        // Airless icy-rock Lommel-Seeliger + dusty regolith contrast along terminator
        float terminatorMask = smoothstep(-0.04, 0.07, macroNdotL);
        float lommel = ndotl / (ndotl + max(ndotv, 0.14) + 0.15);
        float sunDiffuse = mix(ndotl, lommel * 1.45, 0.42) * terminatorMask;

        // Subtle icy specular glint on fresher water-ice ejecta rays (lower roughness areas)
        vec3 H = normalize(L + V);
        float icySmooth = clamp(1.0 - roughness, 0.0, 1.0);
        float spec = pow(max(dot(Nbumped, H), 0.0), 22.0) * icySmooth * 0.16 * terminatorMask;

        // Faint Uranian cyan shine illuminating Oberon's tidally locked sub-Uranian hemisphere
        float uranusFacing = max(dot(Nbumped, normalize(uUranusDir)), 0.0);
        vec3 uranusBounce = vec3(0.06, 0.16, 0.19) * uranusFacing * uUranusShine * 0.42;

        // Tiny cosmic background baseline so dark craters read cleanly without pitch-black clipping
        vec3 nightAmbient = albedo * 0.025 + vec3(0.006, 0.008, 0.011);

        // Very subtle icy dust micro-grazing edge (airless moon — no thick atmosphere!)
        float rim = pow(1.0 - max(dot(N, V), 0.0), 5.0) * smoothstep(0.0, 0.35, macroNdotL);
        vec3 microLimb = vec3(0.55, 0.62, 0.70) * rim * 0.075;

        vec3 sunColor = vec3(1.02, 0.99, 0.95);
        vec3 lit = albedo * cavityAo * sunColor * (sunDiffuse * 1.28)
          + sunColor * spec
          + albedo * uranusBounce
          + nightAmbient * (1.0 - terminatorMask * 0.85)
          + microLimb;

        gl_FragColor = vec4(lit, 1.0);
      }
    `,
  });

  // 3. Uranus Material (~97.8-deg tilted pale cyan/aquamarine methane giant)
  const uranusUniforms = {
    uMap: { value: uranusMap },
    uSunDir: { value: initialSolarDir.clone().normalize() },
  };

  const uranusMat = new THREE.ShaderMaterial({
    uniforms: uranusUniforms,
    fog: false,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      uniform vec3 uSunDir;

      varying vec2 vUv;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        vec3 albedo = texture2D(uMap, vUv).rgb;
        float ndotl = dot(N, L);
        float ndotv = max(dot(N, V), 0.0);

        // Smooth atmospheric terminator across dense H2/He/CH4 haze
        float diffuse = smoothstep(-0.08, 0.36, ndotl) * (0.18 + 0.82 * max(ndotl, 0.0));
        float fresnel = pow(1.0 - ndotv, 3.4);
        float limbSun = smoothstep(-0.12, 0.35, ndotl);
        vec3 atmoRim = vec3(0.45, 0.88, 0.95) * fresnel * limbSun * 0.42;

        vec3 nightSide = albedo * 0.03 + vec3(0.008, 0.022, 0.03);
        vec3 color = albedo * vec3(0.96, 0.99, 1.02) * (diffuse * 1.15)
          + atmoRim
          + nightSide * (1.0 - diffuse * 0.9);

        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });

  // Uranus subtle outer atmospheric haze shell
  const uranusAtmoUniforms = {
    uSunDir: { value: initialSolarDir.clone().normalize() },
  };

  const uranusAtmoMat = new THREE.ShaderMaterial({
    uniforms: uranusAtmoUniforms,
    side: THREE.BackSide,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      varying vec3 vWorldNormal;
      varying vec3 vWorldPos;
      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);

        float backFacing = clamp(-dot(V, N), 0.0, 1.0);
        float outerFade = smoothstep(0.0, 0.24, backFacing);
        float horizonPeak = pow(clamp(1.0 + dot(V, N), 0.0, 1.0), 4.0);
        float sunTerm = smoothstep(-0.2, 0.45, dot(N, L));

        vec3 glow = vec3(0.38, 0.85, 0.92);
        float alpha = outerFade * horizonPeak * sunTerm * 0.72;
        gl_FragColor = vec4(glow * alpha, alpha);
      }
    `,
  });

  // 4. Uranus Subtle Ring Plane Shader (radial ringlets + real-time planetary shadow)
  const uranusRingUniforms = {
    uRingMap: { value: uranusRingMap },
    uSunDir: { value: initialSolarDir.clone().normalize() },
    uUranusCenter: { value: new THREE.Vector3() },
    uUranusRadius: { value: 1650 },
  };

  const uranusRingMat = new THREE.ShaderMaterial({
    uniforms: uranusRingUniforms,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vLocalPos;
      varying vec3 vWorldPos;

      void main() {
        vLocalPos = position;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform sampler2D uRingMap;
      uniform vec3 uSunDir;
      uniform vec3 uUranusCenter;
      uniform float uUranusRadius;

      varying vec3 vLocalPos;
      varying vec3 vWorldPos;

      void main() {
        float radial = length(vLocalPos.xy);
        float t = clamp((radial - 1.48) / (2.08 - 1.48), 0.0, 1.0);
        vec4 ringSample = texture2D(uRingMap, vec2(t, 0.5));
        if (ringSample.a < 0.01) discard;

        // Ray-sphere planetary shadow cast onto Uranus's ring plane
        vec3 p = (vWorldPos - uUranusCenter) / max(1.0, uUranusRadius);
        vec3 L = normalize(uSunDir);
        float proj = dot(p, L);
        float shadow = 1.0;
        if (proj < 0.0) {
          float perpDist = sqrt(max(0.0, dot(p, p) - proj * proj));
          shadow = smoothstep(0.97, 1.03, perpDist);
        }

        float lightFactor = 0.08 + 0.92 * shadow;
        vec3 color = ringSample.rgb * lightFactor;
        gl_FragColor = vec4(color, ringSample.a * 0.78);
      }
    `,
  });

  // Build initial meshes with unit radii scaled dynamically by FramingMode
  let currentDetail = initialDetail;
  const [segW, segH] = BODY_SEGMENTS[initialDetail];
  let oberonGeo = new THREE.SphereGeometry(1, segW, segH);
  let uranusGeo = new THREE.SphereGeometry(1, segW, segH);
  let uranusAtmoGeo = new THREE.SphereGeometry(1.032, segW, segH);
  let uranusRingGeo = new THREE.RingGeometry(1.48, 2.08, Math.max(64, segW * 2), 1);

  const oberonGroup = new THREE.Group();
  oberonGroup.name = 'oberon-body';
  const oberonMesh = new THREE.Mesh(oberonGeo, oberonMat);
  oberonGroup.add(oberonMesh);
  group.add(oberonGroup);

  const uranusGroup = new THREE.Group();
  uranusGroup.name = 'uranus-system';
  const uranusMesh = new THREE.Mesh(uranusGeo, uranusMat);
  const uranusAtmoMesh = new THREE.Mesh(uranusAtmoGeo, uranusAtmoMat);
  const uranusRingMesh = new THREE.Mesh(uranusRingGeo, uranusRingMat);
  // Orient rings in Uranus's equatorial XZ plane (orthogonal to +Y axial tilt pole)
  uranusRingMesh.rotation.x = Math.PI / 2;
  uranusGroup.add(uranusMesh);
  uranusGroup.add(uranusAtmoMesh);
  uranusGroup.add(uranusRingMesh);
  group.add(uranusGroup);

  // Generic host-body shader material for non-Oberon station hosts (Earth, Mars, Europa, Titan, etc.)
  /** @type {Map<string, THREE.CanvasTexture>} */
  const hostTextureCache = new Map();
  function getHostWorldTexture(bodyId, baseHex) {
    if (hostTextureCache.has(bodyId)) return hostTextureCache.get(bodyId);
    const w = 512;
    const h = 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return uranusMap;
    const base = new THREE.Color(baseHex || '#94a3b8');
    const img = ctx.createImageData(w, h);
    const d = img.data;
    const seed = (parseInt(bodyId, 10) || 19) * 1.73;

    for (let y = 0; y < h; y++) {
      const lat = (0.5 - y / h) * Math.PI;
      for (let x = 0; x < w; x++) {
        const lon = (x / w) * Math.PI * 2;
        const idx = (y * w + x) * 4;
        let r = base.r;
        let g = base.g;
        let b = base.b;

        if (bodyId === '399') {
          const land = Math.sin(lon * 2.4 + Math.cos(lat * 3)) * Math.cos(lat * 2.1 - Math.sin(lon * 1.7));
          const ice = Math.abs(lat) > 1.24 ? 1 : 0;
          const cloud = Math.max(0, Math.sin(lon * 5 + lat * 4) * Math.cos(lon * 3 - lat * 6));
          if (ice) {
            r = 0.93;
            g = 0.96;
            b = 0.99;
          } else if (land > 0.18) {
            r = 0.24;
            g = 0.48;
            b = 0.28;
          } else {
            r = 0.08;
            g = 0.29;
            b = 0.65;
          }
          r = r + (0.96 - r) * cloud * 0.36;
          g = g + (0.98 - g) * cloud * 0.36;
          b = b + (1.0 - b) * cloud * 0.36;
        } else if (bodyId === '599' || bodyId === '699' || bodyId === '799' || bodyId === '899') {
          const band = Math.sin(lat * 14 + Math.sin(lon * 2 + seed) * 0.35) * 0.15;
          r *= 1 + band;
          g *= 1 + band * 0.95;
          b *= 1 + band * 0.9;
        } else {
          const n = Math.sin(lon * 7 + Math.cos(lat * 5) + seed) * Math.cos(lat * 8 + seed) * 0.16;
          const ray = bodyId === '502' ? Math.exp(-Math.pow(Math.sin(lat * 5 + lon * 3), 2) * 14) * 0.2 : 0;
          const cap = bodyId === '499' && Math.abs(lat) > 1.32 ? 0.38 : 0;
          r = r * (1 + n) + ray * 0.45 + cap;
          g = g * (1 + n) + ray * 0.25 + cap;
          b = b * (1 + n) + ray * 0.18 + cap;
        }
        d[idx] = Math.min(255, Math.max(0, Math.round(r * 255)));
        d[idx + 1] = Math.min(255, Math.max(0, Math.round(g * 255)));
        d[idx + 2] = Math.min(255, Math.max(0, Math.round(b * 255)));
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.anisotropy = Math.min(4, maxAnisotropy);
    tex.needsUpdate = true;
    hostTextureCache.set(bodyId, tex);
    return tex;
  }

  let activeLocalHostId = '704';
  let activeLocalParentId = '799';

  // Distant solar beacon disc along active solarDir
  const sunDiscGeo = new THREE.CircleGeometry(1, 24);
  const sunDiscMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.4, 2.25, 1.85),
    fog: false,
    depthWrite: false,
  });
  const sunDiscMesh = new THREE.Mesh(sunDiscGeo, sunDiscMat);
  group.add(sunDiscMesh);

  let livePhaseOffsetDeg = 0;

  /**
   * Synchronize local host body & parent planet positions, tidal lock, tilt, and solar shading.
   * Supports both Manual Comic Oberon/Uranus mode and Live JPL Ephemeris across any Solar System host.
   * @param {OrbitalConfig} orbitalConfig
   * @param {THREE.Vector3} solarDir
   * @param {ReturnType<import('../physics/solarSystemState.js').computeSolarSystemSnapshot> | null} [snapshot=null]
   */
  function applyOrbitalState(orbitalConfig, solarDir, snapshot = null) {
    const useLivePose =
      Boolean(snapshot) &&
      (orbitalConfig.ephemerisMode === 'jpl-live' || orbitalConfig.hostBodyId !== '704');

    // Place distant solar disc visibly along solarDir behind local world
    sunDiscMesh.position.copy(solarDir).multiplyScalar(25000);
    sunDiscMesh.scale.setScalar(260);
    sunDiscMesh.lookAt(0, 0, 0);

    if (!useLivePose) {
      if (activeLocalHostId !== '704') {
        activeLocalHostId = '704';
        oberonUniforms.uAlbedoMap.value = activeAlbedoMap;
        oberonUniforms.uHeightMap.value = activeHeightMap;
        oberonMesh.material = oberonMat;
      }
      if (activeLocalParentId !== '799') {
        activeLocalParentId = '799';
        uranusUniforms.uMap.value = uranusMap;
        uranusRingMesh.visible = true;
      }

      const effectivePhaseDeg = normalizeAngleDeg(
        orbitalConfig.orbitalPhaseDeg + livePhaseOffsetDeg * 0.35
      );
      const pose = computeOrbitalPose({
        framingMode: orbitalConfig.framingMode,
        orbitalPhaseDeg: effectivePhaseDeg,
      });

      oberonGroup.position.set(pose.oberonCenter[0], pose.oberonCenter[1], pose.oberonCenter[2]);
      oberonGroup.scale.setScalar(pose.oberonRadius);

      _basisX.set(pose.oberonBasisX[0], pose.oberonBasisX[1], pose.oberonBasisX[2]);
      _basisY.set(pose.oberonBasisY[0], pose.oberonBasisY[1], pose.oberonBasisY[2]);
      _basisZ.set(pose.oberonBasisZ[0], pose.oberonBasisZ[1], pose.oberonBasisZ[2]);
      _rotMatrix.makeBasis(_basisX, _basisY, _basisZ);
      oberonGroup.quaternion.setFromRotationMatrix(_rotMatrix);
      oberonMesh.rotation.y = THREE.MathUtils.degToRad(livePhaseOffsetDeg);

      uranusGroup.visible = orbitalConfig.showUranus;
      uranusGroup.position.set(pose.uranusCenter[0], pose.uranusCenter[1], pose.uranusCenter[2]);
      uranusGroup.scale.setScalar(pose.uranusRadius);
      _orbitNormal.set(pose.uranusPole[0], pose.uranusPole[1], pose.uranusPole[2]);
      uranusGroup.quaternion.setFromUnitVectors(WORLD_UP, _orbitNormal);

      oberonUniforms.uSunDir.value.copy(solarDir).normalize();
      oberonUniforms.uUranusDir.value.copy(_basisZ);
      oberonUniforms.uUranusShine.value = orbitalConfig.showUranus ? 1.0 : 0.0;

      uranusUniforms.uSunDir.value.copy(solarDir).normalize();
      uranusAtmoUniforms.uSunDir.value.copy(solarDir).normalize();
      uranusRingUniforms.uSunDir.value.copy(solarDir).normalize();
      uranusRingUniforms.uUranusCenter.value.copy(uranusGroup.position);
      uranusRingUniforms.uUranusRadius.value = pose.uranusRadius;

      return {
        ...pose,
        hasParent: true,
        hostOrbitDeg: livePhaseOffsetDeg,
      };
    }

    // Live JPL Ephemeris / Selected Solar System Host Mode
    const snap = /** @type {NonNullable<typeof snapshot>} */ (snapshot);
    const h = snap.host;
    if (h.def.id !== activeLocalHostId) {
      activeLocalHostId = h.def.id;
      if (h.def.id === '704') {
        oberonUniforms.uAlbedoMap.value = activeAlbedoMap;
        oberonUniforms.uHeightMap.value = activeHeightMap;
        oberonMesh.material = oberonMat;
      } else {
        uranusUniforms.uMap.value = getHostWorldTexture(h.def.id, h.def.color);
        oberonMesh.material = uranusMat;
      }
    }

    oberonGroup.position.set(h.center[0], h.center[1], h.center[2]);
    oberonGroup.scale.setScalar(h.radiusScene);
    _basisX.set(h.basisX[0], h.basisX[1], h.basisX[2]);
    _basisY.set(h.basisY[0], h.basisY[1], h.basisY[2]);
    _basisZ.set(h.basisZ[0], h.basisZ[1], h.basisZ[2]);
    _rotMatrix.makeBasis(_basisX, _basisY, _basisZ);
    oberonGroup.quaternion.setFromRotationMatrix(_rotMatrix);
    oberonMesh.rotation.y = THREE.MathUtils.degToRad(livePhaseOffsetDeg);

    const p = snap.parentPlanet;
    if (p) {
      if (p.def.id !== activeLocalParentId) {
        activeLocalParentId = p.def.id;
        uranusUniforms.uMap.value =
          p.def.id === '799' ? uranusMap : getHostWorldTexture(p.def.id, p.def.color);
        uranusRingMesh.visible = Boolean(p.def.hasRings);
      }
      uranusGroup.visible = orbitalConfig.showUranus;
      uranusGroup.position.set(p.center[0], p.center[1], p.center[2]);
      uranusGroup.scale.setScalar(p.radiusScene);
      _orbitNormal.set(
        p.orientation.poleDir[0],
        p.orientation.poleDir[1],
        p.orientation.poleDir[2]
      );
      uranusGroup.quaternion.setFromUnitVectors(WORLD_UP, _orbitNormal);
    } else {
      uranusGroup.visible = false;
    }

    oberonUniforms.uSunDir.value.copy(solarDir).normalize();
    oberonUniforms.uUranusDir.value.copy(p ? _basisZ : solarDir);
    oberonUniforms.uUranusShine.value = p && orbitalConfig.showUranus ? 1.0 : 0.0;

    uranusUniforms.uSunDir.value.copy(solarDir).normalize();
    uranusAtmoUniforms.uSunDir.value.copy(solarDir).normalize();
    uranusRingUniforms.uSunDir.value.copy(solarDir).normalize();
    uranusRingUniforms.uUranusCenter.value.copy(uranusGroup.position);
    uranusRingUniforms.uUranusRadius.value = p ? p.radiusScene : 1120;

    return {
      framingMode: orbitalConfig.framingMode,
      phaseDeg: orbitalConfig.orbitalPhaseDeg,
      oberonRadius: h.radiusScene,
      oberonDistance: h.distanceScene,
      oberonDir: h.dir,
      oberonCenter: h.center,
      oberonAngularDeg: 0,
      uranusRadius: p ? p.radiusScene : 1120,
      uranusDistance: p ? p.distanceScene : 8800,
      uranusDir: p ? p.dir : [0, 0, -1],
      uranusCenter: p ? p.center : [0, 0, -8800],
      uranusAngularDeg: 0,
      orbitNormal: p ? p.orientation.poleDir : h.orientation.poleDir,
      uranusPole: p ? p.orientation.poleDir : [0, 1, 0],
      oberonBasisX: h.basisX,
      oberonBasisY: h.basisY,
      oberonBasisZ: h.basisZ,
      hasParent: Boolean(p),
      hostOrbitDeg: livePhaseOffsetDeg,
    };
  }

  let currentPose = applyOrbitalState(initialOrbital, initialSolarDir, null);

  return {
    group,
    getCurrentPose() {
      return currentPose;
    },
    resetLivePhaseOffset() {
      livePhaseOffsetDeg = 0;
    },
    setOrbitalState(orbitalConfig, solarDir, snapshot = null) {
      currentPose = applyOrbitalState(orbitalConfig, solarDir, snapshot);
      return currentPose;
    },
    /**
     * Advance local station-orbit rotation smoothly whenever Orbital Motion is active
     * across every Station Host (independent of Ephemeris Time Warp).
     * @param {number} dt
     * @param {OrbitalConfig} orbitalConfig
     * @param {THREE.Vector3} solarDir
     * @param {ReturnType<import('../physics/solarSystemState.js').computeSolarSystemSnapshot> | null} [snapshot=null]
     */
    update(dt, orbitalConfig, solarDir, snapshot = null) {
      if (orbitalConfig.orbitalMotion) {
        if (orbitalConfig.showUranus) {
          uranusMesh.rotation.y += dt * 0.008;
        }
        livePhaseOffsetDeg = (livePhaseOffsetDeg + dt * 1.4) % 360;
        if (orbitalConfig.ephemerisMode === 'manual' && orbitalConfig.hostBodyId === '704') {
          currentPose = applyOrbitalState(orbitalConfig, solarDir, null);
        } else if (snapshot) {
          currentPose = applyOrbitalState(orbitalConfig, solarDir, snapshot);
        } else {
          oberonMesh.rotation.y = THREE.MathUtils.degToRad(livePhaseOffsetDeg);
          currentPose = { ...currentPose, hostOrbitDeg: livePhaseOffsetDeg };
        }
      }
      return currentPose;
    },
    /**
     * Load an external/user equirectangular Oberon texture and blend cleanly over
     * unimaged/polar regions using the procedural cratered fallback, or pass null to reset.
     * @param {File | string | null} source
     * @returns {Promise<{ loaded: boolean, usedFallback: boolean }>}
     */
    async setCustomOberonMap(source) {
      if (!source) {
        if (customMapActive) {
          activeAlbedoMap.dispose();
          activeHeightMap.dispose();
          activeAlbedoMap = oberonProc.albedoMap;
          activeHeightMap = oberonProc.heightRoughnessMap;
          oberonUniforms.uAlbedoMap.value = activeAlbedoMap;
          oberonUniforms.uHeightMap.value = activeHeightMap;
          customMapActive = false;
        }
        return { loaded: false, usedFallback: true };
      }

      try {
        const img = await loadImageSource(source);
        const composited = composeOberonEquirectangularMap(img, oberonProc, maxAnisotropy);
        if (customMapActive) {
          activeAlbedoMap.dispose();
          activeHeightMap.dispose();
        }
        activeAlbedoMap = composited.albedoMap;
        activeHeightMap = composited.heightRoughnessMap;
        oberonUniforms.uAlbedoMap.value = activeAlbedoMap;
        oberonUniforms.uHeightMap.value = activeHeightMap;
        customMapActive = true;
        return { loaded: true, usedFallback: false };
      } catch {
        // Silent graceful fallback to procedural Oberon surface
        return { loaded: false, usedFallback: true };
      }
    },
    /**
     * Rebuild sphere/ring tessellation cleanly on DetailLevel changes.
     * @param {DetailLevel} detailLevel
     */
    setDetailLevel(detailLevel) {
      if (detailLevel === currentDetail) return;
      currentDetail = detailLevel;
      const [w, h] = BODY_SEGMENTS[detailLevel];

      const nextOberonGeo = new THREE.SphereGeometry(1, w, h);
      const nextUranusGeo = new THREE.SphereGeometry(1, w, h);
      const nextUranusAtmoGeo = new THREE.SphereGeometry(1.032, w, h);
      const nextRingGeo = new THREE.RingGeometry(1.48, 2.08, Math.max(64, w * 2), 1);

      oberonMesh.geometry = nextOberonGeo;
      uranusMesh.geometry = nextUranusGeo;
      uranusAtmoMesh.geometry = nextUranusAtmoGeo;
      uranusRingMesh.geometry = nextRingGeo;

      oberonGeo.dispose();
      uranusGeo.dispose();
      uranusAtmoGeo.dispose();
      uranusRingGeo.dispose();

      oberonGeo = nextOberonGeo;
      uranusGeo = nextUranusGeo;
      uranusAtmoGeo = nextUranusAtmoGeo;
      uranusRingGeo = nextRingGeo;
    },
    dispose() {
      oberonGeo.dispose();
      uranusGeo.dispose();
      uranusAtmoGeo.dispose();
      uranusRingGeo.dispose();
      sunDiscGeo.dispose();
      sunDiscMat.dispose();
      oberonMat.dispose();
      uranusMat.dispose();
      uranusAtmoMat.dispose();
      uranusRingMat.dispose();
      for (const tex of hostTextureCache.values()) {
        tex.dispose();
      }
      hostTextureCache.clear();
      if (customMapActive) {
        activeAlbedoMap.dispose();
        activeHeightMap.dispose();
      }
      oberonProc.albedoMap.dispose();
      oberonProc.heightRoughnessMap.dispose();
      uranusMap.dispose();
      uranusRingMap.dispose();
    },
  };
}
