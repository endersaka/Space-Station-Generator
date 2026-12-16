/**
 * @fileoverview Procedural equirectangular textures for Oberon (3D-spherical cratered
 * dark-grey/icy-rock terrain + height/roughness maps), Uranus (pale cyan methane bands),
 * and Uranus's narrow icy-dust ring system, plus seamless polar-fallback compositing
 * for external/user-loaded equirectangular Oberon maps.
 */

import * as THREE from 'three';

/**
 * Deterministic 3D hash noise for seamless spherical texturing.
 * @param {number} ix
 * @param {number} iy
 * @param {number} iz
 * @returns {number}
 */
function hash3(ix, iy, iz) {
  const n = Math.sin(ix * 127.1 + iy * 311.7 + iz * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Trilinear 3D value noise in [0, 1].
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @returns {number}
 */
function valueNoise3D(x, y, z) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;

  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);

  const n000 = hash3(ix, iy, iz);
  const n100 = hash3(ix + 1, iy, iz);
  const n010 = hash3(ix, iy + 1, iz);
  const n110 = hash3(ix + 1, iy + 1, iz);
  const n001 = hash3(ix, iy, iz + 1);
  const n101 = hash3(ix + 1, iy, iz + 1);
  const n011 = hash3(ix, iy + 1, iz + 1);
  const n111 = hash3(ix + 1, iy + 1, iz + 1);

  const nx00 = n000 + (n100 - n000) * ux;
  const nx10 = n010 + (n110 - n010) * ux;
  const nx01 = n001 + (n101 - n001) * ux;
  const nx11 = n011 + (n111 - n011) * ux;

  const nxy0 = nx00 + (nx10 - nx00) * uy;
  const nxy1 = nx01 + (nx11 - nx01) * uy;

  return nxy0 + (nxy1 - nxy0) * uz;
}

/**
 * Fractal Brownian motion in 3D spherical coordinates (zero UV/polar seam).
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} [octaves=4]
 * @returns {number}
 */
function fbm3D(x, y, z, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise3D(x * freq, y * freq, z * freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2.05;
  }
  return sum / norm;
}

/**
 * Clamp value to [0, 1].
 * @param {number} v
 * @returns {number}
 */
function sat(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Build deterministic multi-scale spherical craters inspired by Oberon's real geology
 * (Hamlet, Othello, Macbeth, Antony dark-floored basins + bright icy ejecta rays).
 */
function generateOberonCraters() {
  let seed = 41897;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  /**
   * @typedef {Object} SphericalCrater
   * @property {number} x
   * @property {number} y
   * @property {number} z
   * @property {number} radius
   * @property {number} maxAngle
   * @property {number} cosMax
   * @property {number} depth
   * @property {number} darkFloor
   * @property {number} rayStrength
   * @property {number} rayCount
   * @property {number} rayPhase
   * @property {number} tx
   * @property {number} ty
   * @property {number} tz
   * @property {number} bx
   * @property {number} by
   * @property {number} bz
   */
  /** @type {SphericalCrater[]} */
  const craters = [];

  const pushCrater = (x, y, z, radius, depth, darkFloor, rayStrength) => {
    const len = Math.hypot(x, y, z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;

    // Tangent frame for anisotropic icy ejecta rays
    const upX = Math.abs(ny) < 0.9 ? 0 : 1;
    const upY = Math.abs(ny) < 0.9 ? 1 : 0;
    const upZ = 0;
    let tx = upY * nz - upZ * ny;
    let ty = upZ * nx - upX * nz;
    let tz = upX * ny - upY * nx;
    const tLen = Math.hypot(tx, ty, tz) || 1;
    tx /= tLen;
    ty /= tLen;
    tz /= tLen;

    const bx = ny * tz - nz * ty;
    const by = nz * tx - nx * tz;
    const bz = nx * ty - ny * tx;

    const maxAngle = radius * (rayStrength > 0 ? 3.8 : 1.55);
    craters.push({
      x: nx,
      y: ny,
      z: nz,
      radius,
      maxAngle,
      cosMax: Math.cos(Math.min(Math.PI * 0.9, maxAngle)),
      depth,
      darkFloor,
      rayStrength,
      rayCount: 7 + Math.floor(rand() * 7),
      rayPhase: rand() * Math.PI * 2,
      tx,
      ty,
      tz,
      bx,
      by,
      bz,
    });
  };

  // Hero large basins with carbonaceous dark floors & bright ejecta systems
  const heroBasins = [
    [0.52, -0.45, 0.72, 0.19, 0.28, 0.85, 0.8], // Hamlet-like bright-rayed dark-floor basin
    [-0.48, -0.36, 0.8, 0.17, 0.24, 0.92, 0.35], // Othello-like dark carbonaceous floor
    [0.12, -0.68, -0.72, 0.16, 0.22, 0.6, 0.65],
    [-0.78, 0.24, -0.58, 0.18, 0.24, 0.72, 0.5],
    [0.64, 0.54, -0.54, 0.15, 0.2, 0.55, 0.7],
    [-0.22, 0.74, 0.63, 0.14, 0.18, 0.48, 0.55],
    [0.82, -0.18, -0.54, 0.13, 0.18, 0.78, 0.25],
    [-0.62, -0.58, -0.52, 0.14, 0.19, 0.65, 0.45],
  ];
  for (const b of heroBasins) {
    pushCrater(b[0], b[1], b[2], b[3], b[4], b[5], b[6]);
  }

  // Medium & small craters distributed uniformly over the sphere (including polar caps)
  for (let i = 0; i < 280; i++) {
    const u = rand() * 2 - 1;
    const phi = rand() * Math.PI * 2;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    const x = s * Math.cos(phi);
    const y = u;
    const z = s * Math.sin(phi);

    const isMedium = i < 64;
    const radius = isMedium ? 0.042 + rand() * 0.062 : 0.013 + rand() * 0.026;
    const depth = isMedium ? 0.13 + rand() * 0.09 : 0.075 + rand() * 0.065;
    const darkFloor = isMedium && rand() > 0.5 ? 0.34 + rand() * 0.42 : 0;
    const rayStrength = !isMedium && rand() > 0.85 ? 0.48 : 0;
    pushCrater(x, y, z, radius, depth, darkFloor, rayStrength);
  }

  return craters;
}

/**
 * Generate seamless 3D-projected equirectangular Oberon procedural textures:
 *  - albedoMap (SRGBColorSpace): dark-grey/icy-rock surface with dark crater floors & icy rays
 *  - heightRoughnessMap (NoColorSpace): R = height, G = roughness, B = crater rim mask
 *  - rawAlbedoPixels: cached copy for polar/unimaged compositing when external maps are loaded
 *
 * @param {number} maxAnisotropy
 * @returns {{
 *   albedoMap: THREE.CanvasTexture,
 *   heightRoughnessMap: THREE.CanvasTexture,
 *   width: number,
 *   height: number,
 *   proceduralAlbedoData: Uint8ClampedArray,
 *   proceduralHeightData: Uint8ClampedArray
 * }}
 */
export function createOberonProceduralMaps(maxAnisotropy) {
  const width = 1536;
  const height = 768;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const albedoCtx = albedoCanvas.getContext('2d');

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = width;
  heightCanvas.height = height;
  const heightCtx = heightCanvas.getContext('2d');

  if (!albedoCtx || !heightCtx) {
    throw new Error('2D canvas context unavailable for Oberon textures');
  }

  const albedoImg = albedoCtx.createImageData(width, height);
  const heightImg = heightCtx.createImageData(width, height);
  const aData = albedoImg.data;
  const hData = heightImg.data;

  const craters = generateOberonCraters();

  for (let py = 0; py < height; py++) {
    const v = (py + 0.5) / height;
    const phi = v * Math.PI;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);

    for (let px = 0; px < width; px++) {
      const u = (px + 0.5) / width;
      const theta = u * Math.PI * 2;
      const sx = sinPhi * Math.cos(theta);
      const sy = cosPhi;
      const sz = sinPhi * Math.sin(theta);

      // Multi-scale regolith albedo & tectonic chasma fracture lines (Mommur Chasma inspired)
      const macroTerrain = fbm3D(sx * 3.4 + 1.2, sy * 3.4 - 0.8, sz * 3.4 + 2.1, 4);
      const fineRegolith = fbm3D(sx * 16.5 - 2.4, sy * 16.5 + 1.3, sz * 16.5, 3);
      const scarpNoise = fbm3D(sx * 5.2 + 4.1, sy * 5.2 + 0.7, sz * 5.2 - 3.2, 3);
      const chasmaBand = Math.exp(-Math.pow((sy * 0.7 + sx * 0.45 + 0.22 + (scarpNoise - 0.5) * 0.24) * 18.0, 2.0));

      let elev = 0.52 + (macroTerrain - 0.5) * 0.22 + (fineRegolith - 0.5) * 0.08 - chasmaBand * 0.14;
      let icyRayAccum = 0;
      let darkFloorAccum = 0;
      let rimAccum = 0;

      for (let c = 0; c < craters.length; c++) {
        const cr = craters[c];
        // Fast axial rejection before dot product
        if (Math.abs(sy - cr.y) > cr.maxAngle + 0.05) continue;

        const dot = sx * cr.x + sy * cr.y + sz * cr.z;
        if (dot < cr.cosMax) continue;

        const ang = Math.acos(Math.min(1, Math.max(-1, dot)));
        const rn = ang / cr.radius;

        if (rn < 1.0) {
          // Parabolic bowl + optional central peak on large basins
          const bowl = 1.0 - rn * rn;
          elev -= cr.depth * bowl;
          if (cr.radius > 0.12 && rn < 0.24) {
            const peak = (1.0 - rn / 0.24) * cr.depth * 0.42;
            elev += peak;
          }
          if (cr.darkFloor > 0 && rn < 0.72) {
            const floorWeight = sat((0.72 - rn) / 0.25) * cr.darkFloor;
            darkFloorAccum = Math.max(darkFloorAccum, floorWeight);
          }
        }

        if (rn >= 0.78 && rn < 1.48) {
          const rimT = 1.0 - Math.abs(rn - 1.02) / 0.46;
          if (rimT > 0) {
            const rimLift = Math.pow(rimT, 1.8) * cr.depth * 0.46;
            elev += rimLift;
            rimAccum = Math.max(rimAccum, rimT);
          }
        }

        if (cr.rayStrength > 0 && rn > 0.85 && rn < 3.7) {
          const dx = sx - cr.x;
          const dy = sy - cr.y;
          const dz = sz - cr.z;
          const pu = dx * cr.tx + dy * cr.ty + dz * cr.tz;
          const pv = dx * cr.bx + dy * cr.by + dz * cr.bz;
          const azimuth = Math.atan2(pv, pu);
          const rayWave =
            0.5 +
            0.5 *
              Math.cos(
                azimuth * cr.rayCount + cr.rayPhase + Math.sin(azimuth * 3.0) * 0.7
              );
          const radialFade = sat((3.7 - rn) / 2.7) * sat((rn - 0.85) / 0.35);
          icyRayAccum += Math.pow(rayWave, 2.4) * radialFade * cr.rayStrength;
        }
      }

      icyRayAccum = sat(icyRayAccum);
      const heightVal = sat(elev);

      // Oberon palette: dark-grey icy rock (#4a4d54 .. #7d838c), slight warm-reddish regolith tint,
      // darker carbonaceous crater floors (#322e2d), and pale icy ejecta streaks (#b9c4cf)
      const baseGrey = 72 + macroTerrain * 34 + fineRegolith * 22 - chasmaBand * 16;
      // Oberon's slightly reddish-brown irradiated ice/rock undertone
      let r = baseGrey * 1.03 + 4;
      let g = baseGrey * 0.99;
      let b = baseGrey * 0.96;

      // Subtle crater rim icy exposure
      const rimBright = rimAccum * 26;
      r += rimBright * 0.96;
      g += rimBright * 0.99;
      b += rimBright * 1.04;

      // Bright water-ice ejecta rays
      r = r + (192 - r) * icyRayAccum * 0.78;
      g = g + (202 - g) * icyRayAccum * 0.78;
      b = b + (214 - b) * icyRayAccum * 0.82;

      // Dark carbonaceous crater floors (Hamlet / Othello)
      r = r + (46 - r) * darkFloorAccum * 0.72;
      g = g + (43 - g) * darkFloorAccum * 0.72;
      b = b + (42 - b) * darkFloorAccum * 0.72;

      const roughnessVal = sat(0.86 - icyRayAccum * 0.28 + darkFloorAccum * 0.08 - rimAccum * 0.1);

      const idx = (py * width + px) * 4;
      aData[idx] = Math.min(255, Math.max(0, Math.round(r)));
      aData[idx + 1] = Math.min(255, Math.max(0, Math.round(g)));
      aData[idx + 2] = Math.min(255, Math.max(0, Math.round(b)));
      aData[idx + 3] = 255;

      hData[idx] = Math.min(255, Math.max(0, Math.round(heightVal * 255)));
      hData[idx + 1] = Math.min(255, Math.max(0, Math.round(roughnessVal * 255)));
      hData[idx + 2] = Math.min(255, Math.max(0, Math.round((1 - chasmaBand * 0.5) * 255)));
      hData[idx + 3] = 255;
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  heightCtx.putImageData(heightImg, 0, 0);

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.ClampToEdgeWrapping;
  albedoMap.anisotropy = Math.min(4, maxAnisotropy);
  albedoMap.needsUpdate = true;

  const heightRoughnessMap = new THREE.CanvasTexture(heightCanvas);
  heightRoughnessMap.colorSpace = THREE.NoColorSpace;
  heightRoughnessMap.wrapS = THREE.RepeatWrapping;
  heightRoughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  heightRoughnessMap.anisotropy = Math.min(4, maxAnisotropy);
  heightRoughnessMap.needsUpdate = true;

  return {
    albedoMap,
    heightRoughnessMap,
    width,
    height,
    proceduralAlbedoData: new Uint8ClampedArray(aData),
    proceduralHeightData: new Uint8ClampedArray(hData),
  };
}

/**
 * Composite a user/external equirectangular Oberon image onto the procedural cratered
 * fallback so black/unimaged Voyager polar hemispheres and transparent seams are
 * cleanly filled and feathered without sharp discontinuities.
 *
 * @param {HTMLImageElement} image
 * @param {{
 *   width: number,
 *   height: number,
 *   proceduralAlbedoData: Uint8ClampedArray,
 *   proceduralHeightData: Uint8ClampedArray
 * }} proceduralBase
 * @param {number} maxAnisotropy
 * @returns {{ albedoMap: THREE.CanvasTexture, heightRoughnessMap: THREE.CanvasTexture }}
 */
export function composeOberonEquirectangularMap(image, proceduralBase, maxAnisotropy) {
  const { width, height, proceduralAlbedoData, proceduralHeightData } = proceduralBase;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const albedoCtx = albedoCanvas.getContext('2d');

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = width;
  heightCanvas.height = height;
  const heightCtx = heightCanvas.getContext('2d');

  if (!albedoCtx || !heightCtx) {
    throw new Error('2D canvas context unavailable for Oberon compositing');
  }

  albedoCtx.drawImage(image, 0, 0, width, height);
  const loadedImg = albedoCtx.getImageData(0, 0, width, height);
  const loaded = loadedImg.data;

  const outAlbedo = albedoCtx.createImageData(width, height);
  const outHeight = heightCtx.createImageData(width, height);
  const aOut = outAlbedo.data;
  const hOut = outHeight.data;

  for (let py = 0; py < height; py++) {
    // Latitude in [-90, +90] (py=0 is north pole +90 deg)
    const latDeg = 90 - ((py + 0.5) / height) * 180;
    // Softly feather extreme polar rows (> 74 deg) to prevent equirectangular pole pinch
    const polarCapBlend = sat((Math.abs(latDeg) - 72) / 14);

    for (let px = 0; px < width; px++) {
      const idx = (py * width + px) * 4;
      const lr = loaded[idx];
      const lg = loaded[idx + 1];
      const lb = loaded[idx + 2];
      const la = loaded[idx + 3] / 255;

      const lum = (0.299 * lr + 0.587 * lg + 0.114 * lb) / 255;
      // Detect unimaged black void regions (characteristic of Voyager northern hemisphere)
      const voidFactor = lum < 0.045 ? sat((0.045 - lum) / 0.03) : 0;
      const alphaFallback = 1 - la;
      const fallbackMix = Math.max(polarCapBlend, voidFactor, alphaFallback);

      const pr = proceduralAlbedoData[idx];
      const pg = proceduralAlbedoData[idx + 1];
      const pb = proceduralAlbedoData[idx + 2];

      aOut[idx] = Math.round(lr + (pr - lr) * fallbackMix);
      aOut[idx + 1] = Math.round(lg + (pg - lg) * fallbackMix);
      aOut[idx + 2] = Math.round(lb + (pb - lb) * fallbackMix);
      aOut[idx + 3] = 255;

      // Blend image luminance detail into procedural crater relief heightmap
      const procH = proceduralHeightData[idx];
      const imgH = Math.round(lum * 220 + 25);
      hOut[idx] = Math.round(
        (imgH * 0.55 + procH * 0.45) * (1 - fallbackMix) + procH * fallbackMix
      );
      hOut[idx + 1] = proceduralHeightData[idx + 1];
      hOut[idx + 2] = proceduralHeightData[idx + 2];
      hOut[idx + 3] = 255;
    }
  }

  albedoCtx.putImageData(outAlbedo, 0, 0);
  heightCtx.putImageData(outHeight, 0, 0);

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.ClampToEdgeWrapping;
  albedoMap.anisotropy = Math.min(4, maxAnisotropy);
  albedoMap.needsUpdate = true;

  const heightRoughnessMap = new THREE.CanvasTexture(heightCanvas);
  heightRoughnessMap.colorSpace = THREE.NoColorSpace;
  heightRoughnessMap.wrapS = THREE.RepeatWrapping;
  heightRoughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  heightRoughnessMap.anisotropy = Math.min(4, maxAnisotropy);
  heightRoughnessMap.needsUpdate = true;

  return { albedoMap, heightRoughnessMap };
}

/**
 * Generate pale cyan/aquamarine Uranus equirectangular cloud-band texture.
 * @param {number} maxAnisotropy
 * @returns {THREE.CanvasTexture}
 */
export function createUranusTexture(maxAnisotropy) {
  const width = 512;
  const height = 256;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable for Uranus texture');
  }

  const img = ctx.createImageData(width, height);
  const data = img.data;

  for (let py = 0; py < height; py++) {
    const v = (py + 0.5) / height;
    const phi = v * Math.PI;
    const sinPhi = Math.sin(phi);
    const cosPhi = Math.cos(phi);
    const absLat = Math.abs(cosPhi);

    for (let px = 0; px < width; px++) {
      const u = (px + 0.5) / width;
      const theta = u * Math.PI * 2;
      const sx = sinPhi * Math.cos(theta);
      const sy = cosPhi;
      const sz = sinPhi * Math.sin(theta);

      // Subtle methane atmospheric zonal bands + pale polar hood
      const swirl = fbm3D(sx * 3.0, sy * 9.0, sz * 3.0, 3);
      const zonal = 0.5 + 0.5 * Math.sin(sy * 19.0 + swirl * 2.2);
      const polarHood = sat((absLat - 0.58) / 0.38);

      // Authentic pale cyan / aquamarine methane atmosphere
      let r = 114 + zonal * 24 + polarHood * 40;
      let g = 204 + zonal * 20 + polarHood * 24;
      let b = 216 + zonal * 18 + polarHood * 22;

      const idx = (py * width + px) * 4;
      data[idx] = Math.min(255, Math.round(r));
      data[idx + 1] = Math.min(255, Math.round(g));
      data[idx + 2] = Math.min(255, Math.round(b));
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generate a 1D radial profile texture for Uranus's narrow, delicate rings
 * (6/5/4, Alpha, Beta, Eta, Gamma, Delta, prominent Epsilon, and faint outer dust).
 * @param {number} maxAnisotropy
 * @returns {THREE.CanvasTexture}
 */
export function createUranusRingTexture(maxAnisotropy) {
  const width = 512;
  const height = 16;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable for Uranus ring texture');
  }

  const img = ctx.createImageData(width, height);
  const data = img.data;

  // Ring bands in normalized [0..1] radial UV across [1.48*R .. 2.08*R]
  const bands = [
    { pos: 0.11, width: 0.012, opacity: 0.16 }, // 6 / 5 / 4 faint inner ringlets
    { pos: 0.16, width: 0.01, opacity: 0.18 },
    { pos: 0.24, width: 0.012, opacity: 0.28 }, // Alpha
    { pos: 0.31, width: 0.012, opacity: 0.3 }, // Beta
    { pos: 0.42, width: 0.014, opacity: 0.24 }, // Eta
    { pos: 0.48, width: 0.01, opacity: 0.34 }, // Gamma
    { pos: 0.53, width: 0.01, opacity: 0.36 }, // Delta
    { pos: 0.72, width: 0.022, opacity: 0.72 }, // Epsilon (brightest & widest main ring)
    { pos: 0.87, width: 0.045, opacity: 0.12 }, // Faint dusty Mu / Nu outer halo
  ];

  for (let px = 0; px < width; px++) {
    const t = px / (width - 1);
    let alpha = 0;
    for (const band of bands) {
      const d = (t - band.pos) / band.width;
      alpha += Math.exp(-d * d) * band.opacity;
    }
    // Very faint broad icy dust sheet between main bands
    if (t > 0.08 && t < 0.78) {
      alpha += 0.035 * Math.sin(t * Math.PI);
    }
    alpha = sat(alpha);

    // Subtle cool slate-cyan icy dust tint
    const r = Math.round(168 + alpha * 28);
    const g = Math.round(212 + alpha * 24);
    const b = Math.round(224 + alpha * 22);
    const a = Math.round(alpha * 255);

    for (let py = 0; py < height; py++) {
      const idx = (py * width + px) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = a;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}
