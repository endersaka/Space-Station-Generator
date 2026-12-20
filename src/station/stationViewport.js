/**
 * @fileoverview Three.js WebGL viewport controller for the 3D Rotating Space Station.
 * Handles custom orbital PMREM IBL, high-contrast directional sunlight with real-time
 * shadows, cool-blue planetary bounce fill light, subtle UnrealBloomPass post-processing,
 * multi-layer starfield, OrbitControls, smooth camera presets, and continuous rotation.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createStationTextureSet } from './proceduralTextures.js';
import { buildStationAssembly } from './stationBuilder.js';
import { createOberonOrbitalSystem } from './planetaryBackdrop.js';
import { createSolarSystemBackdrop } from './solarSystemBackdrop.js';
import { computeSolarDirection } from '../physics/orbitalEnvironment.js';
import { computeSolarSystemSnapshot } from '../physics/solarSystemState.js';
import { getBundledSpacecraftTracks } from '../jpl/horizonsClient.js';

/** @typedef {import('../types/stationTypes.js').StationConfig} StationConfig */
/** @typedef {import('../types/stationTypes.js').PhysicsResult} PhysicsResult */
/** @typedef {import('../types/stationTypes.js').CameraPreset} CameraPreset */
/** @typedef {import('../types/stationTypes.js').DetailLevel} DetailLevel */

// Pre-allocated scratch vectors for zero-GC animation ticks
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _sunProj = new THREE.Vector3();
const _presetDir = new THREE.Vector3();
const _presetSide = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const DEFAULT_SOLAR_DIR = new THREE.Vector3(...computeSolarDirection(38)).normalize();

/**
 * Build a lightweight procedural Oberon/Uranian orbital reflection scene for PMREMGenerator:
 * deep space void + intense solar disc + Oberon icy-rock bounce + pale cyan Uranian glow.
 * @returns {{ scene: THREE.Scene, dispose: () => void }}
 */
function createOrbitalEnvironmentScene() {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x03050a);

  /** @type {Array<{ dispose: () => void }>} */
  const disposables = [];

  // Faint orbital twilight sky dome so bare titanium/steel never reflects flat black
  const skyGeo = new THREE.SphereGeometry(24, 24, 16);
  const skyMat = new THREE.MeshBasicMaterial({
    color: 0x09101a,
    side: THREE.BackSide,
  });
  envScene.add(new THREE.Mesh(skyGeo, skyMat));
  disposables.push(skyGeo, skyMat);

  // Intense solar specular source aligned with initial sunlight
  const sunGroup = new THREE.Group();
  sunGroup.position.copy(DEFAULT_SOLAR_DIR).multiplyScalar(16);
  sunGroup.lookAt(0, 0, 0);

  const sunCoreGeo = new THREE.CircleGeometry(1.45, 24);
  const sunCoreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.05, 2.75) });
  sunGroup.add(new THREE.Mesh(sunCoreGeo, sunCoreMat));

  const sunCoronaGeo = new THREE.RingGeometry(1.45, 3.6, 24);
  const sunCoronaMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.4, 1.3, 1.12),
  });
  sunGroup.add(new THREE.Mesh(sunCoronaGeo, sunCoronaMat));
  envScene.add(sunGroup);
  disposables.push(sunCoreGeo, sunCoreMat, sunCoronaGeo, sunCoronaMat);

  // Oberon neutral icy-rock cratered surface bounce below
  const oberonDiscGeo = new THREE.CircleGeometry(13.5, 32);
  const oberonDiscMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.64, 0.68, 0.74),
  });
  const oberonDisc = new THREE.Mesh(oberonDiscGeo, oberonDiscMat);
  oberonDisc.position.set(-4.2, -14.5, -3.0);
  oberonDisc.lookAt(0, 0, 0);
  envScene.add(oberonDisc);
  disposables.push(oberonDiscGeo, oberonDiscMat);

  // Pale cyan/aquamarine Uranian distant orbital fill patch
  const uranusDiscGeo = new THREE.CircleGeometry(7.2, 24);
  const uranusDiscMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.44, 0.92, 1.02),
  });
  const uranusDisc = new THREE.Mesh(uranusDiscGeo, uranusDiscMat);
  uranusDisc.position.set(-8.5, 11.2, -9.2);
  uranusDisc.lookAt(0, 0, 0);
  envScene.add(uranusDisc);
  disposables.push(uranusDiscGeo, uranusDiscMat);

  return {
    scene: envScene,
    dispose() {
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}

/**
 * Probe WebGL2 renderer string to detect CPU software rasterizers
 * (SwiftShader, llvmpipe, WARP) for rendering-cost adaptation only.
 * @returns {boolean}
 */
function detectSoftwareWebGL() {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Build a deep-space multi-spectral starfield background.
 * @param {THREE.CanvasTexture} sprite
 * @returns {{ points: THREE.Points, dispose: () => void }}
 */
function createStarfield(sprite) {
  const layers = [
    { count: 2200, size: 2.2, opacity: 0.85 },
    { count: 320, size: 4.2, opacity: 0.95 },
  ];

  const palette = [
    new THREE.Color(0xeef6ff), // White-blue O/B
    new THREE.Color(0xcbdcff), // Cool blue A
    new THREE.Color(0xfff7ea), // Solar G
    new THREE.Color(0xffdcb8), // Warm K
  ];

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const group = new THREE.Group();
  group.name = 'deep-space-starfield';
  /** @type {Array<{ dispose: () => void }>} */
  const disposables = [];

  for (const layer of layers) {
    const positions = new Float32Array(layer.count * 3);
    const colors = new Float32Array(layer.count * 3);

    for (let i = 0; i < layer.count; i++) {
      // Push stars cleanly beyond 40+ AU True-Scale outer planets (max ~45,000 scene units)
      const r = 82000 + rand() * 38000;
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);

      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = r * Math.cos(phi);

      const col = palette[Math.floor(rand() * palette.length)];
      const brightness = 0.65 + rand() * 0.35;
      colors[i * 3] = col.r * brightness;
      colors[i * 3 + 1] = col.g * brightness;
      colors[i * 3 + 2] = col.b * brightness;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const material = new THREE.PointsMaterial({
      size: layer.size,
      sizeAttenuation: false,
      map: sprite,
      vertexColors: true,
      transparent: true,
      opacity: layer.opacity,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
    });

    const pts = new THREE.Points(geometry, material);
    pts.userData.maxCount = layer.count;
    group.add(pts);
    disposables.push(geometry, material);
  }

  return {
    points: group,
    /**
     * Adjust visible star density by detail preset.
     * @param {DetailLevel} detailLevel
     */
    setDetailLevel(detailLevel) {
      const [baseLayer, brightLayer] = /** @type {THREE.Points[]} */ (group.children);
      if (detailLevel === 'low') {
        baseLayer.geometry.setDrawRange(0, Math.floor(baseLayer.userData.maxCount * 0.45));
        brightLayer.geometry.setDrawRange(0, Math.floor(brightLayer.userData.maxCount * 0.35));
      } else if (detailLevel === 'medium') {
        baseLayer.geometry.setDrawRange(0, Math.floor(baseLayer.userData.maxCount * 0.75));
        brightLayer.geometry.setDrawRange(0, Math.floor(brightLayer.userData.maxCount * 0.7));
      } else {
        baseLayer.geometry.setDrawRange(0, baseLayer.userData.maxCount);
        brightLayer.geometry.setDrawRange(0, brightLayer.userData.maxCount);
      }
    },
    dispose() {
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}

/**
 * Create subtle sunlit orbital micro-dust motes drifting slowly around the station volume.
 * @param {THREE.CanvasTexture} sprite
 */
function createOrbitalDust(sprite) {
  const maxCount = 340;
  const positions = new Float32Array(maxCount * 3);
  const colors = new Float32Array(maxCount * 3);

  let seed = 9021;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < maxCount; i++) {
    const r = 9 + rand() * 82;
    const theta = rand() * Math.PI * 2;
    const y = (rand() - 0.5) * 34;

    positions[i * 3] = Math.cos(theta) * r;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = Math.sin(theta) * r;

    const tint = 0.65 + rand() * 0.35;
    // Slight ice-blue to pale warm-gold sunlit micro-motes
    colors[i * 3] = tint * (0.88 + rand() * 0.12);
    colors[i * 3 + 1] = tint * (0.93 + rand() * 0.07);
    colors[i * 3 + 2] = tint;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const material = new THREE.PointsMaterial({
    size: 2.5,
    sizeAttenuation: false,
    map: sprite,
    vertexColors: true,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    fog: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'orbital-micro-dust';

  return {
    points,
    /**
     * @param {DetailLevel} detailLevel
     */
    setDetailLevel(detailLevel) {
      if (detailLevel === 'low') {
        points.visible = false;
      } else if (detailLevel === 'medium') {
        points.visible = true;
        geometry.setDrawRange(0, Math.floor(maxCount * 0.5));
      } else {
        points.visible = true;
        geometry.setDrawRange(0, maxCount);
      }
    },
    /**
     * @param {number} dt
     */
    update(dt) {
      if (!points.visible) return;
      points.rotation.y += dt * 0.011;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * Generate a subtle procedural camera-lens micro-dust & soft aperture bokeh mask texture.
 * @returns {THREE.CanvasTexture}
 */
function createLensDustTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable for lens dust texture');
  }

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  let seed = 4729;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Soft out-of-focus optical micro-dust specks and faint circular aperture bokeh
  for (let i = 0; i < 65; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 2 + rand() * 8.5;
    const alpha = 0.08 + rand() * 0.24;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
    grad.addColorStop(0.55, `rgba(220, 238, 255, ${alpha * 0.45})`);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Create a tasteful optical lens reflection, faint anamorphic solar glint,
 * and sunlit lens micro-dust ShaderPass operating in linear HDR before OutputPass.
 */
function createLensReflectionPass() {
  const dustMap = createLensDustTexture();

  const pass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      uDustMap: { value: dustMap },
      uSunScreenPos: { value: new THREE.Vector2(0.8, 0.2) },
      uSunVisibility: { value: 0 },
      uAspect: { value: 1.6 },
      uIntensity: { value: 1.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D tDiffuse;
      uniform sampler2D uDustMap;
      uniform vec2 uSunScreenPos;
      uniform float uSunVisibility;
      uniform float uAspect;
      uniform float uIntensity;

      varying vec2 vUv;

      void main() {
        vec4 base = texture2D(tDiffuse, vUv);

        if (uSunVisibility <= 0.001 || uIntensity <= 0.001) {
          gl_FragColor = base;
          return;
        }

        vec2 aspectVec = vec2(uAspect, 1.0);
        vec2 sunDelta = (vUv - uSunScreenPos) * aspectVec;
        float sunDist = length(sunDelta);

        // Soft solar veiling glow when camera faces toward the sun
        float veiling = exp(-sunDist * 4.2) * 0.11;

        // Faint horizontal anamorphic optical streak
        float anamorphic = exp(-abs(vUv.y - uSunScreenPos.y) * 90.0)
          * exp(-abs(vUv.x - uSunScreenPos.x) * 2.8) * 0.065;

        // Subtle mirrored lens aperture reflection ghosts across center (0.5, 0.5)
        vec2 centerAxis = vec2(0.5) - uSunScreenPos;
        vec2 ghost1Pos = vec2(0.5) + centerAxis * 0.45;
        vec2 ghost2Pos = vec2(0.5) + centerAxis * 0.92;

        float g1 = smoothstep(0.11, 0.015, length((vUv - ghost1Pos) * aspectVec)) * 0.032;
        float g2 = smoothstep(0.065, 0.008, length((vUv - ghost2Pos) * aspectVec)) * 0.024;

        // Backlit micro-dust on camera lens illuminated within the solar glare envelope
        float dustTex = texture2D(uDustMap, vUv).r;
        float dustGlow = dustTex * exp(-sunDist * 2.2) * 0.14;

        vec3 flareColor = vec3(1.0, 0.92, 0.78) * veiling
          + vec3(0.45, 0.78, 1.0) * (anamorphic + g1)
          + vec3(0.95, 0.68, 0.42) * g2
          + vec3(0.92, 0.96, 1.0) * dustGlow;

        float weight = uSunVisibility * uIntensity;
        gl_FragColor = vec4(base.rgb + flareColor * weight, base.a);
      }
    `,
  });

  return {
    pass,
    /**
     * Project solar vector into screen UV and update lens reflection uniforms.
     * @param {THREE.Camera} camera
     * @param {THREE.Vector3} solarDirection
     * @param {number} aspect
     */
    update(camera, solarDirection, aspect) {
      camera.getWorldDirection(_camForward);
      const sunAlign = _camForward.dot(solarDirection);
      const visibility = Math.pow(THREE.MathUtils.smoothstep(sunAlign, -0.32, 0.9), 1.35);

      _sunProj.copy(camera.position).addScaledVector(solarDirection, 1000).project(camera);
      const uvX = _sunProj.x * 0.5 + 0.5;
      const uvY = _sunProj.y * 0.5 + 0.5;

      pass.uniforms.uSunScreenPos.value.set(uvX, uvY);
      pass.uniforms.uSunVisibility.value = visibility;
      pass.uniforms.uAspect.value = aspect;
    },
    /**
     * @param {DetailLevel} detailLevel
     */
    setDetailLevel(detailLevel) {
      if (detailLevel === 'low') {
        pass.enabled = false;
        pass.uniforms.uIntensity.value = 0;
      } else if (detailLevel === 'medium') {
        pass.enabled = true;
        pass.uniforms.uIntensity.value = 0.55;
      } else {
        pass.enabled = true;
        pass.uniforms.uIntensity.value = 1.0;
      }
    },
    dispose() {
      dustMap.dispose();
      pass.dispose();
    },
  };
}

/**
 * Compute ideal camera position and look-at target for a named preset
 * scaled smoothly to the station's current radius and active orbital pose.
 * @param {CameraPreset} preset
 * @param {number} sceneRadius
 * @param {ReturnType<import('../physics/orbitalEnvironment.js').computeOrbitalPose> & { hasParent?: boolean }} orbitalPose
 * @param {THREE.Vector3} outPos
 * @param {THREE.Vector3} outTarget
 * @param {FramingMode} [framingMode='dramatic']
 * @param {THREE.Vector3 | null} [solarSystemTargetVec=null]
 * @param {string} [focusTarget='station']
 * @param {THREE.Vector3} [solarDir=DEFAULT_SOLAR_DIR]
 */
function computePresetPose(
  preset,
  sceneRadius,
  orbitalPose,
  outPos,
  outTarget,
  framingMode = 'dramatic',
  solarSystemTargetVec = null,
  focusTarget = 'station',
  solarDir = DEFAULT_SOLAR_DIR
) {
  const r = Math.max(4.5, sceneRadius);

  if (preset === 'hub') {
    const hubDist = Math.max(7.2, r * 0.46);
    outPos.set(hubDist * 0.85, hubDist * 0.44, hubDist * 0.85);
    outTarget.set(0, -hubDist * 0.14, 0);
    return;
  }

  if (preset === 'solar-system') {
    outTarget.set(0, 0, 0);
    if (solarSystemTargetVec) {
      outTarget.copy(solarSystemTargetVec);
    }
    const isOverviewTarget = focusTarget === 'station' || focusTarget === '10';
    const dist = isOverviewTarget
      ? framingMode === 'true-scale'
        ? 8800
        : 1850
      : framingMode === 'true-scale'
        ? 55
        : 175;
    // Frame subjects in the upper viewport sky clear of the bottom dock
    outTarget.y -= dist * (isOverviewTarget ? 0.2 : 0.24);
    outPos.set(
      outTarget.x + dist * 0.72,
      outTarget.y + dist * 0.84,
      outTarget.z + dist * 0.85
    );
    return;
  }

  if (preset === 'ring') {
    outPos.set(r * 1.15, r * 0.24, r * 0.56);
    outTarget.set(r * 0.72, -r * 0.12, 0);
    return;
  }

  if (preset === 'oberon') {
    _presetDir.set(
      orbitalPose.oberonDir[0],
      orbitalPose.oberonDir[1],
      orbitalPose.oberonDir[2]
    ).normalize();
    _presetSide.crossVectors(_worldUp, _presetDir);
    if (_presetSide.lengthSq() < 1e-4) _presetSide.set(1, 0, 0);
    _presetSide.normalize();

    outPos
      .copy(_presetDir)
      .multiplyScalar(-0.78)
      .addScaledVector(_presetSide, 0.54)
      .addScaledVector(_worldUp, 0.32)
      .normalize()
      .multiplyScalar(r * 2.45);

    outTarget
      .copy(_presetDir)
      .multiplyScalar(r * 0.42)
      .addScaledVector(_worldUp, -r * 0.46);
    return;
  }

  if (preset === 'uranus') {
    if (orbitalPose.hasParent === false) {
      // 'Sun View' for parentless hosts: silhouette the lit station against the distant solar disc
      _presetDir.copy(solarDir).normalize();
      _presetSide.crossVectors(_worldUp, _presetDir);
      if (_presetSide.lengthSq() < 1e-4) _presetSide.set(1, 0, 0);
      _presetSide.normalize();

      outPos
        .copy(_presetDir)
        .multiplyScalar(-0.9)
        .addScaledVector(_presetSide, 0.34)
        .addScaledVector(_worldUp, 0.24)
        .normalize()
        .multiplyScalar(r * 2.45);

      outTarget
        .copy(_presetDir)
        .multiplyScalar(r * 0.92)
        .addScaledVector(_worldUp, -r * 0.16);
      return;
    }

    _presetDir.set(
      orbitalPose.uranusDir[0],
      orbitalPose.uranusDir[1],
      orbitalPose.uranusDir[2]
    ).normalize();
    // Offset camera ~19 deg out of the parent planet's equatorial plane along orbitNormal so rings/globe frame cleanly
    _presetSide.set(
      orbitalPose.orbitNormal[0],
      orbitalPose.orbitNormal[1],
      orbitalPose.orbitNormal[2]
    );
    if (_presetSide.lengthSq() < 1e-4) _presetSide.set(0, 1, 0);
    _presetSide.normalize();

    outPos
      .copy(_presetDir)
      .multiplyScalar(-0.92)
      .addScaledVector(_presetSide, 0.28)
      .addScaledVector(_worldUp, 0.22)
      .normalize()
      .multiplyScalar(r * 2.48);

    outTarget
      .copy(_presetDir)
      .multiplyScalar(r * 0.95)
      .addScaledVector(_worldUp, -r * 0.14);
    return;
  }

  // 'overview' — frame full station, Oberon horizon, and Uranus cleanly above the bottom dock
  outPos.set(r * 1.56, r * 0.38, r * 1.78);
  outTarget.set(0, -r * 0.46, 0);
}

/**
 * Create and mount the Three.js viewport inside a stable DOM container.
 * @param {HTMLElement} container
 * @param {StationConfig} initialConfig
 * @param {PhysicsResult} initialPhysics
 * @param {{
 *   onContextLost?: () => void,
 *   onAngleSample?: (deg: number) => void,
 *   onHostOrbitSample?: (deg: number) => void,
 *   onJulianTick?: (jd: number) => void
 * }} [hooks]
 */
export function createStationViewport(container, initialConfig, initialPhysics, hooks = {}) {
  const isSoftwareGl = detectSoftwareWebGL();
  const width = container.clientWidth || window.innerWidth;
  const height = container.clientHeight || window.innerHeight;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x04060b);
  scene.fog = new THREE.FogExp2(0x04060b, 0.000018);

  const camera = new THREE.PerspectiveCamera(45, width / height, 0.2, 180000);

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.setAttribute('aria-label', 'Interactive 3D rotating space station viewport');
  container.appendChild(renderer.domElement);

  // Post-processing Composer: RenderPass -> UnrealBloomPass -> LensReflectionPass -> OutputPass
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.setSize(width, height);

  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(width, height),
    0.24, // subtle strength
    0.38, // soft radius
    1.68 // HDR threshold so emissive beacons/windows glow without hub metal glare
  );
  const lensReflection = createLensReflectionPass();
  const outputPass = new OutputPass();
  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(lensReflection.pass);
  composer.addPass(outputPass);

  const solarDirection = new THREE.Vector3(
    ...computeSolarDirection(initialConfig.orbital.sunAngleDeg)
  );

  const renderFrame = () => {
    lensReflection.update(camera, solarDirection, camera.aspect);
    composer.render();
  };

  // Orbital PMREM Environment Map (solar glint + Oberon icy-rock & cyan Uranian fill)
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const orbitalEnv = createOrbitalEnvironmentScene();
  const envRenderTarget = pmremGenerator.fromScene(orbitalEnv.scene, 0.035);
  scene.environment = envRenderTarget.texture;
  orbitalEnv.dispose();
  pmremGenerator.dispose();

  // High-Contrast Space Lighting Rig:
  // 1. Subtle low hemisphere baseline so shadow sides remain deep & dramatic
  const hemiFill = new THREE.HemisphereLight(0x9bc4d8, 0x0c1118, 0.22);
  scene.add(hemiFill);

  // 2. Crisp warm directional sunlight with real-time shadow mapping
  const solarKeyLight = new THREE.DirectionalLight(0xfff6e5, 3.45);
  solarKeyLight.castShadow = true;
  const shadowSize = isSoftwareGl ? 1024 : 2048;
  solarKeyLight.shadow.mapSize.set(shadowSize, shadowSize);
  solarKeyLight.shadow.bias = -0.0004;
  solarKeyLight.shadow.normalBias = 0.025;
  scene.add(solarKeyLight);
  scene.add(solarKeyLight.target);

  // 3. Subtle cool icy-rock Oberon + faint cyan Uranian bounce fill light
  const planetBounceLight = new THREE.DirectionalLight(0x7ca2b5, 0.62);
  planetBounceLight.position.set(-28, -68, -32);
  scene.add(planetBounceLight);

  // 4. Grazing silhouette rim light opposite the sun
  const rimLight = new THREE.DirectionalLight(0x88c4d8, 0.68);
  rimLight.position.set(-solarDirection.x * 65, 16, -solarDirection.z * 65);
  scene.add(rimLight);

  /**
   * Tightly fit the solar directional shadow frustum to the current station bounds.
   * @param {number} sceneRadius
   */
  function fitSolarShadowFrustum(sceneRadius) {
    const span = Math.max(8, sceneRadius * 1.38);
    solarKeyLight.position.copy(solarDirection).multiplyScalar(span * 2.15);
    solarKeyLight.target.position.set(0, 0, 0);
    solarKeyLight.shadow.camera.near = span * 0.25;
    solarKeyLight.shadow.camera.far = span * 4.5;
    solarKeyLight.shadow.camera.left = -span;
    solarKeyLight.shadow.camera.right = span;
    solarKeyLight.shadow.camera.top = span;
    solarKeyLight.shadow.camera.bottom = -span;
    solarKeyLight.shadow.camera.updateProjectionMatrix();
    solarKeyLight.shadow.needsUpdate = true;
  }

  // OrbitControls
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.06;
  controls.minDistance = 3.5;
  controls.maxDistance = 320;
  controls.enablePan = true;

  // Procedural Textures, Starfield, Orbital Micro-Dust, and Oberon/Uranus Orbital System
  const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
  const textures = createStationTextureSet(maxAnisotropy);
  const starfield = createStarfield(textures.starSprite);
  scene.add(starfield.points);

  const orbitalDust = createOrbitalDust(textures.starSprite);
  scene.add(orbitalDust.points);

  const orbitalSystem = createOberonOrbitalSystem(
    initialConfig.orbital,
    solarDirection,
    maxAnisotropy,
    initialConfig.detailLevel
  );
  scene.add(orbitalSystem.group);

  const solarSystemView = createSolarSystemBackdrop(
    maxAnisotropy,
    initialConfig.detailLevel
  );
  scene.add(solarSystemView.group);

  let spacecraftTracks = getBundledSpacecraftTracks();
  let liveSimulationJd = initialConfig.orbital.simulationJd;
  let lastSnapshot = computeSolarSystemSnapshot({
    jd: liveSimulationJd,
    framingMode: initialConfig.orbital.framingMode,
    hostBodyId: initialConfig.orbital.hostBodyId,
    focusTarget: initialConfig.orbital.focusTarget,
    showUranus: initialConfig.orbital.showUranus,
    showAllMoons: initialConfig.orbital.showAllMoons,
    smallBodies: initialConfig.orbital.smallBodies,
    spacecraftTracks,
  });

  const _focusScenePos = new THREE.Vector3();

  /**
   * Sync directional sun, bounce fill, and local/Solar-System backdrops.
   * @param {StationConfig} cfg
   * @param {number} sceneRadius
   */
  function syncOrbitalLights(cfg, sceneRadius) {
    const isSolarView = cfg.cameraPreset === 'solar-system';
    const useLiveSolar =
      isSolarView ||
      cfg.orbital.ephemerisMode === 'jpl-live' ||
      cfg.orbital.hostBodyId !== '704';

    lastSnapshot = computeSolarSystemSnapshot({
      jd: liveSimulationJd,
      framingMode: cfg.orbital.framingMode,
      hostBodyId: cfg.orbital.hostBodyId,
      focusTarget: cfg.orbital.focusTarget,
      showUranus: cfg.orbital.showUranus,
      showAllMoons: cfg.orbital.showAllMoons,
      smallBodies: cfg.orbital.smallBodies,
      spacecraftTracks,
    });

    if (useLiveSolar) {
      solarDirection.set(
        lastSnapshot.solarDir[0],
        lastSnapshot.solarDir[1],
        lastSnapshot.solarDir[2]
      ).normalize();
    } else {
      solarDirection.set(...computeSolarDirection(cfg.orbital.sunAngleDeg));
    }

    fitSolarShadowFrustum(sceneRadius);
    rimLight.position.set(-solarDirection.x * 65, 16, -solarDirection.z * 65);

    station.rootGroup.visible = !isSolarView;
    orbitalDust.points.visible = !isSolarView && cfg.detailLevel !== 'low';
    orbitalSystem.group.visible = !isSolarView;
    solarSystemView.group.visible = isSolarView;
    if (scene.fog && 'density' in scene.fog) {
      scene.fog.density = isSolarView ? 0 : 0.000018;
    }
    controls.maxDistance = isSolarView ? 62000 : 320;
    controls.minDistance = isSolarView ? 4 : 3.5;

    const pose = orbitalSystem.setOrbitalState(cfg.orbital, solarDirection, lastSnapshot);
    if (isSolarView) {
      solarSystemView.sync(lastSnapshot, cfg.orbital, camera);
    }

    planetBounceLight.position.set(
      pose.oberonDir[0] * 70,
      pose.oberonDir[1] * 70,
      pose.oberonDir[2] * 70
    );
    planetBounceLight.color.setHex(cfg.orbital.showUranus ? 0x7ba0b2 : 0x6c737d);
    planetBounceLight.intensity = cfg.orbital.showUranus ? 0.64 : 0.5;
  }

  /**
   * Apply detail preset across starfield, orbital bodies, dust motes, shadows, and post-FX.
   * @param {DetailLevel} detailLevel
   */
  function applyViewportDetailLevel(detailLevel) {
    orbitalSystem.setDetailLevel(detailLevel);
    solarSystemView.setDetailLevel(detailLevel);
    starfield.setDetailLevel(detailLevel);
    orbitalDust.setDetailLevel(detailLevel);
    lensReflection.setDetailLevel(detailLevel);

    if (detailLevel === 'low') {
      bloomPass.enabled = false;
      solarKeyLight.castShadow = false;
    } else if (detailLevel === 'medium') {
      bloomPass.enabled = true;
      bloomPass.strength = 0.18;
      solarKeyLight.castShadow = true;
    } else {
      bloomPass.enabled = true;
      bloomPass.strength = 0.24;
      solarKeyLight.castShadow = true;
    }
  }

  // Initial Station Assembly
  let currentConfig = initialConfig;
  let currentPhysics = initialPhysics;
  applyViewportDetailLevel(currentConfig.detailLevel);
  let station = buildStationAssembly(currentConfig, currentPhysics, textures);
  scene.add(station.rootGroup);
  syncOrbitalLights(currentConfig, station.sceneRadius);

  // Place camera on initial preset immediately
  const initialTargetVec =
    currentConfig.cameraPreset === 'solar-system' &&
    currentConfig.orbital.focusTarget !== 'station' &&
    solarSystemView.getTargetScenePosition(currentConfig.orbital.focusTarget, _focusScenePos)
      ? _focusScenePos
      : null;
  computePresetPose(
    currentConfig.cameraPreset,
    station.sceneRadius,
    orbitalSystem.getCurrentPose(),
    camera.position,
    controls.target,
    currentConfig.orbital.framingMode,
    initialTargetVec,
    currentConfig.orbital.focusTarget,
    solarDirection
  );
  controls.update();

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  let cameraTransitionActive = false;
  let activePreset = currentConfig.cameraPreset;
  let currentRotationY = 0;
  let disposed = false;
  let frameId = 0;
  const startTimeMs = performance.now();
  let lastTimeMs = startTimeMs;
  let lastAngleReportMs = 0;

  // Cancel scripted camera transition immediately on user OrbitControls interaction
  const onControlStart = () => {
    cameraTransitionActive = false;
  };
  controls.addEventListener('start', onControlStart);

  // WebGL Context Loss safety
  const onContextLost = (e) => {
    e.preventDefault();
    if (hooks.onContextLost) hooks.onContextLost();
  };
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);

  // Resize handler
  const onResize = () => {
    if (disposed) return;
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
    bloomPass.resolution.set(w, h);
    renderFrame();
  };
  window.addEventListener('resize', onResize);

  // Software-WebGL GPU fence pacing (prevents CPU starvation in headless Chromium)
  function afterDraw(cb) {
    const gl = renderer.getContext();
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    } else {
      frameId = window.setTimeout(cb, 80);
    }
  }

  let lastJdReportMs = 0;

  function tick() {
    if (disposed) return;

    const nowMs = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (nowMs - lastTimeMs) / 1000));
    lastTimeMs = nowMs;

    const isSolarView = currentConfig.cameraPreset === 'solar-system';
    const isLiveEphemeris =
      isSolarView ||
      currentConfig.orbital.ephemerisMode === 'jpl-live' ||
      currentConfig.orbital.hostBodyId !== '704';

    // Advance live Julian Day ephemeris clock when in Live Solar System mode with motion enabled
    if (isLiveEphemeris && currentConfig.orbital.orbitalMotion && currentConfig.orbital.timeWarpDaysPerSec > 0) {
      liveSimulationJd += dt * currentConfig.orbital.timeWarpDaysPerSec;
      lastSnapshot = computeSolarSystemSnapshot({
        jd: liveSimulationJd,
        framingMode: currentConfig.orbital.framingMode,
        hostBodyId: currentConfig.orbital.hostBodyId,
        focusTarget: currentConfig.orbital.focusTarget,
        showUranus: currentConfig.orbital.showUranus,
        showAllMoons: currentConfig.orbital.showAllMoons,
        smallBodies: currentConfig.orbital.smallBodies,
        spacecraftTracks,
      });
      solarDirection.set(
        lastSnapshot.solarDir[0],
        lastSnapshot.solarDir[1],
        lastSnapshot.solarDir[2]
      ).normalize();
      fitSolarShadowFrustum(station.sceneRadius);
      if (hooks.onJulianTick && nowMs - lastJdReportMs > 220) {
        lastJdReportMs = nowMs;
        hooks.onJulianTick(liveSimulationJd);
      }
    }

    // Continuous angular rotation proportional to real angularVelocityRadS
    const omega = currentPhysics.angularVelocityRadS * 1.35;
    currentRotationY = (currentRotationY + omega * dt) % (Math.PI * 2);
    station.rotatingGroup.rotation.y = currentRotationY;
    station.updateBeacons((nowMs - startTimeMs) * 0.001);

    if (hooks.onAngleSample && nowMs - lastAngleReportMs > 180) {
      lastAngleReportMs = nowMs;
      hooks.onAngleSample(Math.round(THREE.MathUtils.radToDeg(currentRotationY)));
    }

    // Subtle slow drift on background starfield, orbital micro-dust & orbital systems
    starfield.points.rotation.y += dt * 0.0006;
    orbitalDust.update(dt);
    const livePose = isSolarView
      ? orbitalSystem.getCurrentPose()
      : orbitalSystem.update(dt, currentConfig.orbital, solarDirection, lastSnapshot);

    if (hooks.onHostOrbitSample && !isSolarView) {
      hooks.onHostOrbitSample(Math.round(livePose.hostOrbitDeg ?? 0));
    }

    if (isSolarView) {
      solarSystemView.sync(lastSnapshot, currentConfig.orbital, camera);
    }

    // Smooth exponential-damped camera preset transition
    if (cameraTransitionActive) {
      const targetVec =
        isSolarView &&
        currentConfig.orbital.focusTarget !== 'station' &&
        solarSystemView.getTargetScenePosition(currentConfig.orbital.focusTarget, _focusScenePos)
          ? _focusScenePos
          : null;
      computePresetPose(
        activePreset,
        station.sceneRadius,
        livePose,
        _targetCamPos,
        _targetLookAt,
        currentConfig.orbital.framingMode,
        targetVec,
        currentConfig.orbital.focusTarget,
        solarDirection
      );
      const dampLambda = isSoftwareGl ? 14 : 6.5;
      const alpha = 1 - Math.exp(-dampLambda * dt);

      camera.position.lerp(_targetCamPos, alpha);
      controls.target.lerp(_targetLookAt, alpha);

      if (
        camera.position.distanceTo(_targetCamPos) < 0.08 &&
        controls.target.distanceTo(_targetLookAt) < 0.05
      ) {
        camera.position.copy(_targetCamPos);
        controls.target.copy(_targetLookAt);
        cameraTransitionActive = false;
      }
    }

    controls.update();
    renderFrame();

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }
  }

  if (isSoftwareGl) {
    renderFrame();
    afterDraw(tick);
  } else {
    frameId = requestAnimationFrame(tick);
  }

  return {
    /**
     * Rebuild station geometry when structural parameters change, preserving rotation continuity.
     * @param {StationConfig} nextConfig
     * @param {PhysicsResult} nextPhysics
     * @param {boolean} [needsGeometryRebuild=true]
     */
    updateStation(nextConfig, nextPhysics, needsGeometryRebuild = true) {
      const prevRadius = station.sceneRadius;
      const prevOrbital = currentConfig.orbital;
      const detailChanged = nextConfig.detailLevel !== currentConfig.detailLevel;
      const phaseChanged = nextConfig.orbital.orbitalPhaseDeg !== prevOrbital.orbitalPhaseDeg;
      const hostChanged = nextConfig.orbital.hostBodyId !== prevOrbital.hostBodyId;
      const jdChanged = Math.abs(nextConfig.orbital.simulationJd - prevOrbital.simulationJd) > 1e-4;
      const focusChanged = nextConfig.orbital.focusTarget !== prevOrbital.focusTarget;

      currentConfig = nextConfig;
      currentPhysics = nextPhysics;

      if (jdChanged) {
        liveSimulationJd = nextConfig.orbital.simulationJd;
      }

      if (detailChanged) {
        applyViewportDetailLevel(currentConfig.detailLevel);
      }

      if (phaseChanged) {
        orbitalSystem.resetLivePhaseOffset();
      }

      if (needsGeometryRebuild) {
        scene.remove(station.rootGroup);
        station.dispose();
        station = buildStationAssembly(currentConfig, currentPhysics, textures);
        station.rotatingGroup.rotation.y = currentRotationY;
        station.updateBeacons((performance.now() - startTimeMs) * 0.001);
        scene.add(station.rootGroup);

        // Smoothly reframe camera if station scale changed dramatically (>18%)
        if (Math.abs(station.sceneRadius - prevRadius) / Math.max(1, prevRadius) > 0.18) {
          cameraTransitionActive = true;
        }
      } else {
        station.setWireframe(currentConfig.wireframe);
      }

      syncOrbitalLights(currentConfig, station.sceneRadius);

      if (
        focusChanged ||
        ((phaseChanged || hostChanged) && (activePreset === 'uranus' || activePreset === 'oberon'))
      ) {
        cameraTransitionActive = true;
      }

      renderFrame();
    },

    /**
     * Replace or append live JPL Horizons spacecraft tracks and redraw immediately.
     * @param {import('../physics/spacecraftTracks.js').SpacecraftTrack} track
     */
    upsertSpacecraftTrack(track) {
      const idx = spacecraftTracks.findIndex((t) => t.id === track.id);
      if (idx >= 0) {
        spacecraftTracks[idx] = track;
      } else {
        spacecraftTracks.push(track);
      }
      syncOrbitalLights(currentConfig, station.sceneRadius);
      renderFrame();
    },

    /**
     * Load a custom equirectangular Oberon texture map (or null to revert to procedural craters).
     * @param {File | string | null} source
     */
    async setCustomOberonMap(source) {
      const result = await orbitalSystem.setCustomOberonMap(source);
      renderFrame();
      return result;
    },

    /**
     * Toggle wireframe rendering cleanly.
     * @param {boolean} enabled
     */
    setWireframe(enabled) {
      station.setWireframe(enabled);
      renderFrame();
    },

    /**
     * Smoothly glide camera to a named preset.
     * @param {CameraPreset} preset
     */
    setCameraPreset(preset) {
      activePreset = preset;
      currentConfig = { ...currentConfig, cameraPreset: preset };
      syncOrbitalLights(currentConfig, station.sceneRadius);
      cameraTransitionActive = true;
    },

    dispose() {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', onResize);
      controls.removeEventListener('start', onControlStart);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      scene.remove(station.rootGroup);
      station.dispose();
      orbitalSystem.dispose();
      solarSystemView.dispose();
      orbitalDust.dispose();
      starfield.dispose();
      textures.dispose();
      envRenderTarget.dispose();
      lensReflection.dispose();
      bloomPass.dispose();
      composer.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
