/**
 * @fileoverview Procedural HTML5 CanvasTexture PBR generators for the 3D space station.
 * Generates calibrated albedo (sRGB), bump (linear), and roughness (linear) maps
 * in memory with zero external image URLs.
 */

import * as THREE from 'three';

/**
 * Create a canvas element with a 2D context.
 * @param {number} width
 * @param {number} height
 * @returns {{ canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D }}
 */
function createCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D canvas context unavailable');
  }
  return { canvas, ctx };
}

/**
 * Deterministic 0..1 PRNG for reproducible procedural micro-detail.
 * @param {number} seed
 * @returns {() => number}
 */
function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Convert normalized 0..1 linear value to grayscale CSS string.
 * @param {number} value
 * @returns {string}
 */
function grayCss(value) {
  const byte = Math.max(0, Math.min(255, Math.round(value * 255)));
  return `rgb(${byte}, ${byte}, ${byte})`;
}

/**
 * Configure common repeating PBR texture properties.
 * @param {THREE.CanvasTexture} texture
 * @param {boolean} isColorMap
 * @param {number} anisotropy
 * @param {number} [repeatX=1]
 * @param {number} [repeatY=1]
 * @returns {THREE.CanvasTexture}
 */
function configureTexture(texture, isColorMap, anisotropy, repeatX = 1, repeatY = 1) {
  texture.colorSpace = isColorMap ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generate painted composite aerospace hull plating PBR maps (albedo, bump, roughness).
 * @param {number} maxAnisotropy
 * @returns {{
 *   hullAlbedo: THREE.CanvasTexture,
 *   hullBump: THREE.CanvasTexture,
 *   hullRoughness: THREE.CanvasTexture,
 * }}
 */
export function createHullTextures(maxAnisotropy) {
  const size = 512;
  const { canvas: albedoCanvas, ctx: aCtx } = createCanvas(size, size);
  const { canvas: bumpCanvas, ctx: bCtx } = createCanvas(size, size);
  const { canvas: roughCanvas, ctx: rCtx } = createCanvas(size, size);
  const rand = createSeededRandom(4211);

  // Base seam background
  aCtx.fillStyle = '#536275';
  aCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = grayCss(0.18);
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = grayCss(0.84);
  rCtx.fillRect(0, 0, size, size);

  const cols = 8;
  const rows = 8;
  const cellW = size / cols;
  const cellH = size / rows;

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const hash = ((row * 31 + col * 17) % 13) - 6;
      const isAccentPlate = (row * 5 + col * 3) % 11 === 0;
      const x = col * cellW;
      const y = row * cellH;

      // Painted composite plate tone (cool aerospace off-white / technical slate accent)
      const baseLum = isAccentPlate ? 176 + hash * 2 : 216 + hash * 2;
      aCtx.fillStyle = `rgb(${baseLum - 8}, ${baseLum - 2}, ${baseLum + 8})`;
      aCtx.fillRect(x + 2, y + 2, cellW - 4, cellH - 4);

      // Subtle bevel highlight inside top/left plate edge
      aCtx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      aCtx.lineWidth = 1;
      aCtx.strokeRect(x + 3, y + 3, cellW - 6, cellH - 6);

      // Height relief per plate
      const bumpLevel = 0.54 + hash * 0.014 + (isAccentPlate ? -0.04 : 0.02);
      bCtx.fillStyle = grayCss(bumpLevel);
      bCtx.fillRect(x + 2, y + 2, cellW - 4, cellH - 4);

      // Satin painted composite roughness (accent panels slightly more matte)
      const plateRough = isAccentPlate ? 0.56 : 0.43 + hash * 0.008;
      rCtx.fillStyle = grayCss(plateRough);
      rCtx.fillRect(x + 2, y + 2, cellW - 4, cellH - 4);

      // Recessed panel seam border
      aCtx.strokeStyle = 'rgba(42, 54, 72, 0.72)';
      aCtx.lineWidth = 2;
      aCtx.strokeRect(x + 1, y + 1, cellW - 2, cellH - 2);

      bCtx.strokeStyle = grayCss(0.16);
      bCtx.lineWidth = 2;
      bCtx.strokeRect(x + 1, y + 1, cellW - 2, cellH - 2);

      rCtx.strokeStyle = grayCss(0.84);
      rCtx.lineWidth = 2;
      rCtx.strokeRect(x + 1, y + 1, cellW - 2, cellH - 2);

      // Subtle sub-panel latch line on alternating rows
      if ((row + col) % 3 === 0) {
        const subY = y + cellH * 0.5;
        aCtx.fillStyle = 'rgba(71, 85, 105, 0.32)';
        aCtx.fillRect(x + 6, subY, cellW - 12, 1.5);
        bCtx.fillStyle = grayCss(0.32);
        bCtx.fillRect(x + 6, subY, cellW - 12, 1.5);
        rCtx.fillStyle = grayCss(0.68);
        rCtx.fillRect(x + 6, subY, cellW - 12, 1.5);
      }

      // Corner metallic fasteners / rivets
      const pad = 6;
      const rivets = [
        [x + pad, y + pad],
        [x + cellW - pad - 2, y + pad],
        [x + pad, y + cellH - pad - 2],
        [x + cellW - pad - 2, y + cellH - pad - 2],
      ];
      for (const [rx, ry] of rivets) {
        aCtx.fillStyle = 'rgba(92, 106, 126, 0.68)';
        aCtx.fillRect(rx, ry, 2, 2);
        bCtx.fillStyle = grayCss(0.76);
        bCtx.fillRect(rx, ry, 2, 2);
        rCtx.fillStyle = grayCss(0.28);
        rCtx.fillRect(rx, ry, 2, 2);
      }
    }
  }

  // Micro composite surface grain across plates
  for (let i = 0; i < 2400; i++) {
    const gx = Math.floor(rand() * size);
    const gy = Math.floor(rand() * size);
    const gw = 1 + Math.floor(rand() * 3);
    const delta = rand() > 0.5 ? 1 : -1;
    aCtx.fillStyle = delta > 0 ? 'rgba(255, 255, 255, 0.035)' : 'rgba(15, 23, 42, 0.04)';
    aCtx.fillRect(gx, gy, gw, 1);
    bCtx.fillStyle = delta > 0 ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.05)';
    bCtx.fillRect(gx, gy, gw, 1);
    rCtx.fillStyle = delta > 0 ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.05)';
    rCtx.fillRect(gx, gy, gw, 1);
  }

  return {
    hullAlbedo: configureTexture(new THREE.CanvasTexture(albedoCanvas), true, maxAnisotropy, 4, 2),
    hullBump: configureTexture(new THREE.CanvasTexture(bumpCanvas), false, maxAnisotropy, 4, 2),
    hullRoughness: configureTexture(new THREE.CanvasTexture(roughCanvas), false, maxAnisotropy, 4, 2),
  };
}

/**
 * Generate industrial slate-titanium utility & cargo segment PBR maps (albedo, bump, roughness).
 * Contrasts visually with bright composite habitat modules.
 * @param {number} maxAnisotropy
 * @returns {{
 *   utilityAlbedo: THREE.CanvasTexture,
 *   utilityBump: THREE.CanvasTexture,
 *   utilityRoughness: THREE.CanvasTexture,
 * }}
 */
export function createUtilityHullTextures(maxAnisotropy) {
  const size = 512;
  const { canvas: albedoCanvas, ctx: aCtx } = createCanvas(size, size);
  const { canvas: bumpCanvas, ctx: bCtx } = createCanvas(size, size);
  const { canvas: roughCanvas, ctx: rCtx } = createCanvas(size, size);
  const rand = createSeededRandom(6143);

  aCtx.fillStyle = '#333f52';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = grayCss(0.2);
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = grayCss(0.8);
  rCtx.fillRect(0, 0, size, size);

  const cols = 4;
  const rows = 4;
  const cellW = size / cols;
  const cellH = size / rows;

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = col * cellW;
      const y = row * cellH;
      const shift = ((row * 17 + col * 11) % 9) - 4;
      const lum = 78 + shift * 3;

      // Industrial slate-graphite cargo bay door plate
      aCtx.fillStyle = `rgb(${lum - 8}, ${lum}, ${lum + 14})`;
      aCtx.fillRect(x + 3, y + 3, cellW - 6, cellH - 6);

      bCtx.fillStyle = grayCss(0.54 + shift * 0.012);
      bCtx.fillRect(x + 3, y + 3, cellW - 6, cellH - 6);

      rCtx.fillStyle = grayCss(0.58 + shift * 0.015);
      rCtx.fillRect(x + 3, y + 3, cellW - 6, cellH - 6);

      // Corrugated cargo door ribs inside each bay
      const ribs = 6;
      const ribPad = 12;
      const ribSpan = (cellW - ribPad * 2) / ribs;
      for (let k = 0; k < ribs; k++) {
        const rx = x + ribPad + k * ribSpan;
        aCtx.fillStyle = 'rgba(20, 28, 40, 0.35)';
        aCtx.fillRect(rx, y + 14, ribSpan * 0.45, cellH - 28);
        bCtx.fillStyle = grayCss(0.72);
        bCtx.fillRect(rx, y + 14, ribSpan * 0.45, cellH - 28);
        rCtx.fillStyle = grayCss(0.46);
        rCtx.fillRect(rx, y + 14, ribSpan * 0.45, cellH - 28);
      }

      // Technical amber/olive utility service stripe on alternating cargo panels
      if ((row + col) % 2 === 0) {
        aCtx.fillStyle = 'rgba(217, 119, 6, 0.48)';
        aCtx.fillRect(x + 6, y + 6, cellW - 12, 4);
      }

      // Heavy recessed bay frame
      aCtx.strokeStyle = 'rgba(15, 23, 42, 0.8)';
      aCtx.lineWidth = 3;
      aCtx.strokeRect(x + 1.5, y + 1.5, cellW - 3, cellH - 3);
      bCtx.strokeStyle = grayCss(0.14);
      bCtx.lineWidth = 3;
      bCtx.strokeRect(x + 1.5, y + 1.5, cellW - 3, cellH - 3);
      rCtx.strokeStyle = grayCss(0.84);
      rCtx.lineWidth = 3;
      rCtx.strokeRect(x + 1.5, y + 1.5, cellW - 3, cellH - 3);
    }
  }

  for (let i = 0; i < 1800; i++) {
    const gx = Math.floor(rand() * size);
    const gy = Math.floor(rand() * size);
    aCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
    aCtx.fillRect(gx, gy, 2, 1);
    rCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
    rCtx.fillRect(gx, gy, 2, 1);
  }

  return {
    utilityAlbedo: configureTexture(
      new THREE.CanvasTexture(albedoCanvas),
      true,
      maxAnisotropy,
      3,
      2
    ),
    utilityBump: configureTexture(new THREE.CanvasTexture(bumpCanvas), false, maxAnisotropy, 3, 2),
    utilityRoughness: configureTexture(
      new THREE.CanvasTexture(roughCanvas),
      false,
      maxAnisotropy,
      3,
      2
    ),
  };
}

/**
 * Generate painted thermal ceramic-composite PBR maps for spokes, comm dish, and docking nodes.
 * @param {number} maxAnisotropy
 * @returns {{
 *   compositeAlbedo: THREE.CanvasTexture,
 *   compositeBump: THREE.CanvasTexture,
 *   compositeRoughness: THREE.CanvasTexture,
 * }}
 */
export function createCompositeArmorTextures(maxAnisotropy) {
  const size = 512;
  const { canvas: albedoCanvas, ctx: aCtx } = createCanvas(size, size);
  const { canvas: bumpCanvas, ctx: bCtx } = createCanvas(size, size);
  const { canvas: roughCanvas, ctx: rCtx } = createCanvas(size, size);
  const rand = createSeededRandom(8819);

  aCtx.fillStyle = '#e7edf5';
  aCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = grayCss(0.5);
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = grayCss(0.48);
  rCtx.fillRect(0, 0, size, size);

  const bands = 12;
  const bandH = size / bands;
  for (let i = 0; i < bands; i++) {
    const y = i * bandH;
    const shift = ((i * 7) % 5) - 2;
    const lum = 230 + shift * 3;
    aCtx.fillStyle = `rgb(${lum - 3}, ${lum}, ${lum + 5})`;
    aCtx.fillRect(0, y + 1.5, size, bandH - 3);

    // Thermal expansion seam
    aCtx.fillStyle = 'rgba(71, 85, 105, 0.42)';
    aCtx.fillRect(0, y, size, 1.5);

    bCtx.fillStyle = grayCss(0.54 + shift * 0.01);
    bCtx.fillRect(0, y + 1.5, size, bandH - 3);
    bCtx.fillStyle = grayCss(0.2);
    bCtx.fillRect(0, y, size, 1.5);

    rCtx.fillStyle = grayCss(0.47 + shift * 0.012);
    rCtx.fillRect(0, y + 1.5, size, bandH - 3);
    rCtx.fillStyle = grayCss(0.82);
    rCtx.fillRect(0, y, size, 1.5);
  }

  // Longitudinal seam ribs
  const cols = 4;
  for (let c = 0; c < cols; c++) {
    const x = c * (size / cols);
    aCtx.fillStyle = 'rgba(71, 85, 105, 0.35)';
    aCtx.fillRect(x, 0, 2, size);
    bCtx.fillStyle = grayCss(0.24);
    bCtx.fillRect(x, 0, 2, size);
    rCtx.fillStyle = grayCss(0.78);
    rCtx.fillRect(x, 0, 2, size);
  }

  // Subtle ceramic matte micro-texture
  for (let i = 0; i < 1800; i++) {
    const x = Math.floor(rand() * size);
    const y = Math.floor(rand() * size);
    aCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.03)';
    aCtx.fillRect(x, y, 2, 2);
    rCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)';
    rCtx.fillRect(x, y, 2, 2);
  }

  return {
    compositeAlbedo: configureTexture(new THREE.CanvasTexture(albedoCanvas), true, maxAnisotropy, 2, 2),
    compositeBump: configureTexture(new THREE.CanvasTexture(bumpCanvas), false, maxAnisotropy, 2, 2),
    compositeRoughness: configureTexture(
      new THREE.CanvasTexture(roughCanvas),
      false,
      maxAnisotropy,
      2,
      2
    ),
  };
}

/**
 * Generate anisotropic brushed metal PBR textures (albedo, bump, roughness)
 * for trusses, slip-rings, structural collars, and hub drums.
 * @param {number} maxAnisotropy
 * @param {{
 *   seed: number,
 *   baseRgb: [number, number, number],
 *   grooveRgb: [number, number, number],
 *   minRoughness: number,
 *   maxRoughness: number,
 *   repeatX?: number,
 *   repeatY?: number,
 * }} options
 * @returns {{
 *   albedo: THREE.CanvasTexture,
 *   bump: THREE.CanvasTexture,
 *   roughness: THREE.CanvasTexture,
 * }}
 */
export function createBrushedMetalTextures(maxAnisotropy, options) {
  const size = 512;
  const {
    seed,
    baseRgb,
    grooveRgb,
    minRoughness,
    maxRoughness,
    repeatX = 2,
    repeatY = 2,
  } = options;

  const { canvas: albedoCanvas, ctx: aCtx } = createCanvas(size, size);
  const { canvas: bumpCanvas, ctx: bCtx } = createCanvas(size, size);
  const { canvas: roughCanvas, ctx: rCtx } = createCanvas(size, size);
  const rand = createSeededRandom(seed);

  aCtx.fillStyle = `rgb(${baseRgb[0]}, ${baseRgb[1]}, ${baseRgb[2]})`;
  aCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = grayCss(0.5);
  bCtx.fillRect(0, 0, size, size);

  const midRough = (minRoughness + maxRoughness) * 0.5;
  rCtx.fillStyle = grayCss(midRough);
  rCtx.fillRect(0, 0, size, size);

  // Fine directional brushed-metal streaks
  for (let i = 0; i < 1600; i++) {
    const y = Math.floor(rand() * size);
    const x = Math.floor(rand() * size);
    const len = 36 + Math.floor(rand() * 140);
    const h = rand() > 0.78 ? 2 : 1;
    const bright = rand() > 0.48;
    const strength = 0.04 + rand() * 0.11;

    aCtx.fillStyle = bright
      ? `rgba(255, 255, 255, ${strength})`
      : `rgba(10, 14, 22, ${strength * 1.15})`;
    aCtx.fillRect(x, y, len, h);
    if (x + len > size) {
      aCtx.fillRect(x - size, y, len, h);
    }

    bCtx.fillStyle = bright
      ? `rgba(255, 255, 255, ${strength * 1.4})`
      : `rgba(0, 0, 0, ${strength * 1.4})`;
    bCtx.fillRect(x, y, len, h);
    if (x + len > size) {
      bCtx.fillRect(x - size, y, len, h);
    }

    const rTarget = minRoughness + rand() * (maxRoughness - minRoughness);
    rCtx.fillStyle = grayCss(rTarget);
    rCtx.fillRect(x, y, len, h);
    if (x + len > size) {
      rCtx.fillRect(x - size, y, len, h);
    }
  }

  // Machined structural flange grooves & bolted bands
  const bands = 4;
  for (let b = 0; b < bands; b++) {
    const by = Math.floor((b / bands) * size);
    aCtx.fillStyle = `rgb(${grooveRgb[0]}, ${grooveRgb[1]}, ${grooveRgb[2]})`;
    aCtx.fillRect(0, by, size, 3);
    aCtx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    aCtx.fillRect(0, by + 3, size, 1.5);

    bCtx.fillStyle = grayCss(0.2);
    bCtx.fillRect(0, by, size, 3);
    bCtx.fillStyle = grayCss(0.72);
    bCtx.fillRect(0, by + 3, size, 1.5);

    rCtx.fillStyle = grayCss(Math.min(0.85, maxRoughness + 0.34));
    rCtx.fillRect(0, by, size, 3);
  }

  return {
    albedo: configureTexture(
      new THREE.CanvasTexture(albedoCanvas),
      true,
      maxAnisotropy,
      repeatX,
      repeatY
    ),
    bump: configureTexture(
      new THREE.CanvasTexture(bumpCanvas),
      false,
      maxAnisotropy,
      repeatX,
      repeatY
    ),
    roughness: configureTexture(
      new THREE.CanvasTexture(roughCanvas),
      false,
      maxAnisotropy,
      repeatX,
      repeatY
    ),
  };
}

/**
 * Generate warm interior-illuminated habitat viewport window strip texture.
 * @param {number} maxAnisotropy
 * @returns {THREE.CanvasTexture}
 */
export function createWindowStripTexture(maxAnisotropy) {
  const width = 512;
  const height = 128;
  const { canvas, ctx } = createCanvas(width, height);

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, width, height);

  const bays = 16;
  const bayW = width / bays;
  for (let i = 0; i < bays; i++) {
    const isLit = (i * 7 + 3) % 6 !== 0;
    const isWarmAmber = i % 3 !== 0;
    const isNeutralWarm = i % 6 === 0;
    if (!isLit) {
      ctx.fillStyle = '#1e293b';
    } else if (isWarmAmber) {
      ctx.fillStyle = '#fbbf24';
    } else if (isNeutralWarm) {
      ctx.fillStyle = '#fef08a';
    } else {
      ctx.fillStyle = '#fed7aa';
    }
    ctx.fillRect(i * bayW + 6, 26, bayW - 12, 26);
    ctx.fillRect(i * bayW + 6, 72, bayW - 12, 26);

    // Subtle interior deck divider inside lit viewports
    if (isLit) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.4)';
      ctx.fillRect(i * bayW + 6, 38, bayW - 12, 2);
      ctx.fillRect(i * bayW + 6, 84, bayW - 12, 2);
    }
  }

  return configureTexture(new THREE.CanvasTexture(canvas), true, maxAnisotropy, 4, 1);
}

/**
 * Generate glossy dark-blue photovoltaic solar cell PBR maps (albedo, bump, roughness).
 * @param {number} maxAnisotropy
 * @returns {{
 *   solarAlbedo: THREE.CanvasTexture,
 *   solarBump: THREE.CanvasTexture,
 *   solarRoughness: THREE.CanvasTexture,
 * }}
 */
export function createSolarTextures(maxAnisotropy) {
  const size = 512;
  const { canvas: albedoCanvas, ctx: aCtx } = createCanvas(size, size);
  const { canvas: bumpCanvas, ctx: bCtx } = createCanvas(size, size);
  const { canvas: roughCanvas, ctx: rCtx } = createCanvas(size, size);

  const cols = 8;
  const rows = 16;
  const cellW = size / cols;
  const cellH = size / rows;

  // Base metallic backing frame
  aCtx.fillStyle = '#1d2b44';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = grayCss(0.74);
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = grayCss(0.68);
  rCtx.fillRect(0, 0, size, size);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cellW;
      const y = r * cellH;
      const waferShift = ((r * 13 + c * 7) % 7) - 3;

      // Rich deep-blue silicon wafer gradient
      const cellGrad = aCtx.createLinearGradient(x, y, x + cellW, y + cellH);
      cellGrad.addColorStop(
        0,
        `rgb(${12 + waferShift}, ${38 + waferShift * 2}, ${102 + waferShift * 3})`
      );
      cellGrad.addColorStop(
        0.5,
        `rgb(${22 + waferShift * 2}, ${66 + waferShift * 3}, ${156 + waferShift * 4})`
      );
      cellGrad.addColorStop(
        1,
        `rgb(${10 + waferShift}, ${32 + waferShift * 2}, ${88 + waferShift * 3})`
      );
      aCtx.fillStyle = cellGrad;
      aCtx.fillRect(x + 2, y + 1.5, cellW - 4, cellH - 3);

      // Smooth recessed wafer cover-glass height + ultra-glossy roughness
      bCtx.fillStyle = grayCss(0.46);
      bCtx.fillRect(x + 2, y + 1.5, cellW - 4, cellH - 3);

      rCtx.fillStyle = grayCss(0.13 + Math.abs(waferShift) * 0.012);
      rCtx.fillRect(x + 2, y + 1.5, cellW - 4, cellH - 3);

      // Fine horizontal collector fingers inside each wafer
      aCtx.fillStyle = 'rgba(186, 214, 255, 0.16)';
      for (let f = 1; f <= 3; f++) {
        aCtx.fillRect(x + 3, y + (f / 4) * cellH, cellW - 6, 0.75);
      }

      // Vertical silver collector busbar
      const busX = x + cellW * 0.5 - 0.75;
      aCtx.fillStyle = 'rgba(203, 213, 225, 0.52)';
      aCtx.fillRect(busX, y + 1.5, 1.5, cellH - 3);
      bCtx.fillStyle = grayCss(0.56);
      bCtx.fillRect(busX, y + 1.5, 1.5, cellH - 3);
      rCtx.fillStyle = grayCss(0.44);
      rCtx.fillRect(busX, y + 1.5, 1.5, cellH - 3);
    }
  }

  // Outer anodized structural frame border
  aCtx.strokeStyle = '#334155';
  aCtx.lineWidth = 8;
  aCtx.strokeRect(4, 4, size - 8, size - 8);
  bCtx.strokeStyle = grayCss(0.86);
  bCtx.lineWidth = 8;
  bCtx.strokeRect(4, 4, size - 8, size - 8);
  rCtx.strokeStyle = grayCss(0.55);
  rCtx.lineWidth = 8;
  rCtx.strokeRect(4, 4, size - 8, size - 8);

  return {
    solarAlbedo: configureTexture(new THREE.CanvasTexture(albedoCanvas), true, maxAnisotropy, 2, 3),
    solarBump: configureTexture(new THREE.CanvasTexture(bumpCanvas), false, maxAnisotropy, 2, 3),
    solarRoughness: configureTexture(
      new THREE.CanvasTexture(roughCanvas),
      false,
      maxAnisotropy,
      2,
      3
    ),
  };
}

/**
 * Generate high-emissivity thermal radiator louver PBR maps (albedo, bump, roughness).
 * @param {number} maxAnisotropy
 * @returns {{
 *   radiatorAlbedo: THREE.CanvasTexture,
 *   radiatorBump: THREE.CanvasTexture,
 *   radiatorRoughness: THREE.CanvasTexture,
 * }}
 */
export function createRadiatorTextures(maxAnisotropy) {
  const size = 512;
  const { canvas: albedoCanvas, ctx: aCtx } = createCanvas(size, size);
  const { canvas: bumpCanvas, ctx: bCtx } = createCanvas(size, size);
  const { canvas: roughCanvas, ctx: rCtx } = createCanvas(size, size);

  aCtx.fillStyle = '#151b26';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = grayCss(0.2);
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = grayCss(0.88);
  rCtx.fillRect(0, 0, size, size);

  const ribs = 24;
  const ribH = size / ribs;
  for (let i = 0; i < ribs; i++) {
    const y = i * ribH;
    aCtx.fillStyle = i % 2 === 0 ? '#242e40' : '#1b2333';
    aCtx.fillRect(10, y + 2, size - 20, ribH - 4);
    aCtx.fillStyle = 'rgba(148, 163, 184, 0.12)';
    aCtx.fillRect(10, y + 2, size - 20, 2);

    bCtx.fillStyle = grayCss(0.76);
    bCtx.fillRect(10, y + 2, size - 20, ribH - 4);

    rCtx.fillStyle = grayCss(0.82);
    rCtx.fillRect(10, y + 2, size - 20, ribH - 4);
  }

  // Side titanium edge rails
  aCtx.fillStyle = '#475569';
  aCtx.fillRect(0, 0, 12, size);
  aCtx.fillRect(size - 12, 0, 12, size);
  bCtx.fillStyle = grayCss(0.88);
  bCtx.fillRect(0, 0, 12, size);
  bCtx.fillRect(size - 12, 0, 12, size);
  rCtx.fillStyle = grayCss(0.4);
  rCtx.fillRect(0, 0, 12, size);
  rCtx.fillRect(size - 12, 0, 12, size);

  // Central copper heat-pipe manifold spine
  aCtx.fillStyle = '#c26819';
  aCtx.fillRect(size / 2 - 8, 0, 16, size);
  bCtx.fillStyle = grayCss(0.92);
  bCtx.fillRect(size / 2 - 8, 0, 16, size);
  rCtx.fillStyle = grayCss(0.28);
  rCtx.fillRect(size / 2 - 8, 0, 16, size);

  return {
    radiatorAlbedo: configureTexture(
      new THREE.CanvasTexture(albedoCanvas),
      true,
      maxAnisotropy,
      1,
      2
    ),
    radiatorBump: configureTexture(new THREE.CanvasTexture(bumpCanvas), false, maxAnisotropy, 1, 2),
    radiatorRoughness: configureTexture(
      new THREE.CanvasTexture(roughCanvas),
      false,
      maxAnisotropy,
      1,
      2
    ),
  };
}

/**
 * Generate soft radial starfield sprite texture.
 * @returns {THREE.CanvasTexture}
 */
export function createStarSpriteTexture() {
  const size = 64;
  const { canvas, ctx } = createCanvas(size, size);
  const center = size / 2;

  const grad = ctx.createRadialGradient(center, center, 0, center, center, center);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.22, 'rgba(235, 245, 255, 0.85)');
  grad.addColorStop(0.55, 'rgba(180, 210, 255, 0.22)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Create the full procedural PBR texture bundle for the space station scene.
 * @param {number} maxAnisotropy
 */
export function createStationTextureSet(maxAnisotropy) {
  const hull = createHullTextures(maxAnisotropy);
  const utility = createUtilityHullTextures(maxAnisotropy);
  const composite = createCompositeArmorTextures(maxAnisotropy);
  const steel = createBrushedMetalTextures(maxAnisotropy, {
    seed: 1093,
    baseRgb: [194, 206, 220],
    grooveRgb: [110, 122, 138],
    minRoughness: 0.2,
    maxRoughness: 0.34,
    repeatX: 2,
    repeatY: 2,
  });
  const titanium = createBrushedMetalTextures(maxAnisotropy, {
    seed: 2477,
    baseRgb: [72, 86, 108],
    grooveRgb: [36, 44, 58],
    minRoughness: 0.3,
    maxRoughness: 0.46,
    repeatX: 2,
    repeatY: 2,
  });
  const copper = createBrushedMetalTextures(maxAnisotropy, {
    seed: 3581,
    baseRgb: [224, 136, 42],
    grooveRgb: [132, 72, 18],
    minRoughness: 0.18,
    maxRoughness: 0.32,
    repeatX: 3,
    repeatY: 1,
  });
  const windowStrip = createWindowStripTexture(maxAnisotropy);
  const solar = createSolarTextures(maxAnisotropy);
  const radiator = createRadiatorTextures(maxAnisotropy);
  const starSprite = createStarSpriteTexture();

  const textures = [
    hull.hullAlbedo,
    hull.hullBump,
    hull.hullRoughness,
    utility.utilityAlbedo,
    utility.utilityBump,
    utility.utilityRoughness,
    composite.compositeAlbedo,
    composite.compositeBump,
    composite.compositeRoughness,
    steel.albedo,
    steel.bump,
    steel.roughness,
    titanium.albedo,
    titanium.bump,
    titanium.roughness,
    copper.albedo,
    copper.bump,
    copper.roughness,
    windowStrip,
    solar.solarAlbedo,
    solar.solarBump,
    solar.solarRoughness,
    radiator.radiatorAlbedo,
    radiator.radiatorBump,
    radiator.radiatorRoughness,
    starSprite,
  ];

  return {
    ...hull,
    ...utility,
    ...composite,
    steelAlbedo: steel.albedo,
    steelBump: steel.bump,
    steelRoughness: steel.roughness,
    titaniumAlbedo: titanium.albedo,
    titaniumBump: titanium.bump,
    titaniumRoughness: titanium.roughness,
    copperAlbedo: copper.albedo,
    copperBump: copper.bump,
    copperRoughness: copper.roughness,
    windowStrip,
    ...solar,
    ...radiator,
    starSprite,
    dispose() {
      for (const tex of textures) {
        tex.dispose();
      }
    },
  };
}
