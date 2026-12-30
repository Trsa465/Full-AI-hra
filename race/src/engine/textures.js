import * as THREE from 'three';

function hash2D(x, y, seed = 1) {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function configureTexture(canvas, { repeatX = 1, repeatY = 1, srgb = true, clamp = false } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 16;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function heightToNormalTexture(heightField, width, height, strength = 2.5, repeat = { x: 1, y: 1 }) {
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(width, height);
  const data = img.data;

  for (let y = 0; y < height; y++) {
    const ym = (y - 1 + height) % height;
    const yp = (y + 1) % height;
    for (let x = 0; x < width; x++) {
      const xm = (x - 1 + width) % width;
      const xp = (x + 1) % width;

      const hL = heightField[y * width + xm];
      const hR = heightField[y * width + xp];
      const hU = heightField[ym * width + x];
      const hD = heightField[yp * width + x];

      const dx = (hL - hR) * strength;
      const dy = (hU - hD) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);

      const idx = (y * width + x) * 4;
      data[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return configureTexture(canvas, { repeatX: repeat.x, repeatY: repeat.y, srgb: false });
}

// Vygeneruje barevnou mapu, normal mapu i roughness mapu z nahraného obrázku asfaltu
export function createAsphaltTexturesFromImage(image, repeatX = 1, repeatY = 160) {
  const size = 512;
  const colorCanvas = makeCanvas(size, size);
  const roughCanvas = makeCanvas(size, size);

  const cCtx = colorCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');

  cCtx.drawImage(image, 0, 0, size, size);
  const cImg = cCtx.getImageData(0, 0, size, size);
  const rImg = rCtx.createImageData(size, size);
  const heightField = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const r = cImg.data[idx] / 255;
      const g = cImg.data[idx + 1] / 255;
      const b = cImg.data[idx + 2] / 255;

      const lum = r * 0.299 + g * 0.587 + b * 0.114;
      heightField[y * size + x] = lum;

      const roughVal = Math.round(230 + lum * 25);
      rImg.data[idx] = roughVal;
      rImg.data[idx + 1] = roughVal;
      rImg.data[idx + 2] = roughVal;
      rImg.data[idx + 3] = 255;
    }
  }

  rCtx.putImageData(rImg, 0, 0);

  return {
    map: configureTexture(colorCanvas, { repeatX, repeatY, srgb: true }),
    roughnessMap: configureTexture(roughCanvas, { repeatX, repeatY, srgb: false }),
    normalMap: heightToNormalTexture(heightField, size, size, 2.8, { x: repeatX, y: repeatY }),
  };
}

function buildAsphaltTextures() {
  const size = 256;
  const colorCanvas = makeCanvas(size, size);
  const roughCanvas = makeCanvas(size, size);
  const aoCanvas = makeCanvas(size, size);

  const cCtx = colorCanvas.getContext('2d');
  const rCtx = roughCanvas.getContext('2d');
  const aCtx = aoCanvas.getContext('2d');

  const cImg = cCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const aImg = aCtx.createImageData(size, size);
  const heightField = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Pogumovaná závodní stopa uprostřed vozovky + AO ztmavení u krajů
      const centerDist = Math.abs(u - 0.5) * 2.0;
      const rubberBand = Math.exp(-centerDist * centerDist * 5.0);
      const edgeAO = Math.pow(Math.max(0, centerDist - 0.72) / 0.28, 1.6) * 0.22;

      const grain = hash2D(x, y, 11);
      const coarse = hash2D(Math.floor(x / 2), Math.floor(y / 2), 23);
      const micro = hash2D(x * 2, y * 2, 37);

      const h = grain * 0.55 + coarse * 0.3 + micro * 0.15;
      heightField[y * size + x] = h;

      // Sytý, realistický tmavý asfalt bez přesvětlení
      const baseTone = (28 + h * 19 - rubberBand * 8) * (1 - edgeAO);
      const idx = (y * size + x) * 4;

      cImg.data[idx] = Math.max(12, Math.min(255, baseTone));
      cImg.data[idx + 1] = Math.max(13, Math.min(255, baseTone + 1));
      cImg.data[idx + 2] = Math.max(15, Math.min(255, baseTone + 3));
      cImg.data[idx + 3] = 255;

      const roughVal = Math.round(224 - rubberBand * 44 - h * 22);
      rImg.data[idx] = roughVal;
      rImg.data[idx + 1] = roughVal;
      rImg.data[idx + 2] = roughVal;
      rImg.data[idx + 3] = 255;

      const aoVal = Math.round((215 + h * 40) * (1 - edgeAO * 1.4));
      aImg.data[idx] = aoVal;
      aImg.data[idx + 1] = aoVal;
      aImg.data[idx + 2] = aoVal;
      aImg.data[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);
  aCtx.putImageData(aImg, 0, 0);

  return {
    map: configureTexture(colorCanvas, { repeatX: 1, repeatY: 160, srgb: true }),
    roughnessMap: configureTexture(roughCanvas, { repeatX: 1, repeatY: 160, srgb: false }),
    aoMap: configureTexture(aoCanvas, { repeatX: 1, repeatY: 160, srgb: false }),
    normalMap: heightToNormalTexture(heightField, size, size, 3.6, { x: 1, y: 160 }),
  };
}

function buildKerbTextures() {
  const size = 256;
  const colorCanvas = makeCanvas(size, size);
  const ctx = colorCanvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const heightField = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const isRed = y < size / 2;
    const ribPhase = ((y % 32) / 32) * Math.PI;
    const ribHeight = Math.sin(ribPhase);

    for (let x = 0; x < size; x++) {
      const wear = hash2D(x, y, 51) * 0.14;
      const scuff = Math.exp(-Math.pow((x / size - 0.5) * 3.5, 2)) * 0.25;
      heightField[y * size + x] = ribHeight * 0.8 + wear;

      const idx = (y * size + x) * 4;
      if (isRed) {
        img.data[idx] = Math.round(192 - scuff * 75 - wear * 25);
        img.data[idx + 1] = Math.round(22 - scuff * 12);
        img.data[idx + 2] = Math.round(20 - scuff * 12);
      } else {
        const w = Math.round(212 - scuff * 85 - wear * 22);
        img.data[idx] = w;
        img.data[idx + 1] = w;
        img.data[idx + 2] = Math.min(255, w + 4);
      }
      img.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(colorCanvas, { repeatX: 1, repeatY: 220, srgb: true }),
    normalMap: heightToNormalTexture(heightField, size, size, 4.2, { x: 1, y: 220 }),
  };
}

function buildGravelTextures() {
  const size = 256;
  const colorCanvas = makeCanvas(size, size);
  const ctx = colorCanvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const heightField = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const pebble = hash2D(Math.floor(x / 2), Math.floor(y / 2), 89);
      const fine = hash2D(x, y, 97);
      const h = pebble * 0.7 + fine * 0.3;
      heightField[y * size + x] = h;

      const tone = 104 + h * 46;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.min(255, Math.round(tone + 10));
      img.data[idx + 1] = Math.min(255, Math.round(tone + 3));
      img.data[idx + 2] = Math.min(255, Math.round(tone - 10));
      img.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(colorCanvas, { repeatX: 3, repeatY: 180, srgb: true }),
    normalMap: heightToNormalTexture(heightField, size, size, 4.6, { x: 3, y: 180 }),
  };
}

function buildGrassTextures() {
  const size = 256;
  const colorCanvas = makeCanvas(size, size);
  const ctx = colorCanvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const heightField = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const mowStripe = Math.sin((y / size) * Math.PI * 4) * 6;
    for (let x = 0; x < size; x++) {
      const blade = hash2D(x, y, 131);
      const patch = hash2D(Math.floor(x / 8), Math.floor(y / 8), 149);
      const h = blade * 0.65 + patch * 0.35;
      heightField[y * size + x] = h;

      const idx = (y * size + x) * 4;
      img.data[idx] = Math.max(14, Math.min(255, Math.round(28 + h * 22 + mowStripe * 0.4)));
      img.data[idx + 1] = Math.max(32, Math.min(255, Math.round(64 + h * 36 + mowStripe)));
      img.data[idx + 2] = Math.max(12, Math.min(255, Math.round(20 + h * 14)));
      img.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(colorCanvas, { repeatX: 80, repeatY: 80, srgb: true }),
    normalMap: heightToNormalTexture(heightField, size, size, 3.2, { x: 80, y: 80 }),
  };
}

function buildArmcoTextures() {
  const size = 128;
  const colorCanvas = makeCanvas(size, size);
  const ctx = colorCanvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const heightField = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    // Spodní AO ztmavení u paty svodidel + dvojitá ocelová vlna
    const baseAO = Math.min(1, v * 3.5) * 0.45 + 0.55;
    const wave = Math.sin(v * Math.PI * 4);
    for (let x = 0; x < size; x++) {
      const grain = hash2D(x, y, 173) * 0.08;
      heightField[y * size + x] = wave * 0.5 + 0.5 + grain;

      const metal = Math.round((152 + wave * 26 + grain * 34) * baseAO);
      const idx = (y * size + x) * 4;
      img.data[idx] = metal;
      img.data[idx + 1] = Math.min(255, metal + 3);
      img.data[idx + 2] = Math.min(255, metal + 7);
      img.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(colorCanvas, { repeatX: 260, repeatY: 1, srgb: true }),
    normalMap: heightToNormalTexture(heightField, size, size, 4.4, { x: 260, y: 1 }),
  };
}

function buildCarbonTextures() {
  const size = 64;
  const colorCanvas = makeCanvas(size, size);
  const ctx = colorCanvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const heightField = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const twill = ((Math.floor(x / 2) + Math.floor(y / 2)) % 2) === 0;
      const h = twill ? 0.8 : 0.2;
      heightField[y * size + x] = h;

      const tone = twill ? 28 : 14;
      const idx = (y * size + x) * 4;
      img.data[idx] = tone;
      img.data[idx + 1] = tone + 1;
      img.data[idx + 2] = tone + 2;
      img.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(colorCanvas, { repeatX: 16, repeatY: 16, srgb: true }),
    normalMap: heightToNormalTexture(heightField, size, size, 2.4, { x: 16, y: 16 }),
  };
}

function buildTireTextures() {
  const size = 128;
  const colorCanvas = makeCanvas(size, size);
  const ctx = colorCanvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const heightField = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const isStripe = (v > 0.14 && v < 0.20) || (v > 0.80 && v < 0.86);
    for (let x = 0; x < size; x++) {
      const rubberGrain = hash2D(x, y, 211) * 0.25;
      heightField[y * size + x] = rubberGrain;

      const idx = (y * size + x) * 4;
      if (isStripe) {
        img.data[idx] = 215;
        img.data[idx + 1] = 24;
        img.data[idx + 2] = 20;
      } else {
        const tone = Math.round(18 + rubberGrain * 18);
        img.data[idx] = tone;
        img.data[idx + 1] = tone;
        img.data[idx + 2] = tone + 2;
      }
      img.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(colorCanvas, { repeatX: 4, repeatY: 1, srgb: true }),
    normalMap: heightToNormalTexture(heightField, size, size, 2.0, { x: 4, y: 1 }),
  };
}

function buildBarkTextures() {
  const size = 128;
  const colorCanvas = makeCanvas(size, size);
  const ctx = colorCanvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const heightField = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const ridge = Math.sin((x / size) * Math.PI * 18 + hash2D(0, Math.floor(y / 4), 241) * 2.5);
      const rough = hash2D(x, y, 251) * 0.35;
      const h = ridge * 0.5 + 0.5 + rough;
      heightField[y * size + x] = h;

      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round(48 + h * 28);
      img.data[idx + 1] = Math.round(36 + h * 20);
      img.data[idx + 2] = Math.round(25 + h * 14);
      img.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  return {
    map: configureTexture(colorCanvas, { repeatX: 2, repeatY: 4, srgb: true }),
    normalMap: heightToNormalTexture(heightField, size, size, 3.8, { x: 2, y: 4 }),
  };
}

// Gradientní AO textura pro kontaktní stíny podél svodidel a obrubníků
function buildGroundAOTexture() {
  const size = 128;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.78)');
  grad.addColorStop(0.35, 'rgba(0, 0, 0, 0.36)');
  grad.addColorStop(0.75, 'rgba(0, 0, 0, 0.10)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  return configureTexture(canvas, { repeatX: 1, repeatY: 1, srgb: true, clamp: true });
}

export function createProceduralPBRTextures() {
  return {
    asphalt: buildAsphaltTextures(),
    kerb: buildKerbTextures(),
    gravel: buildGravelTextures(),
    grass: buildGrassTextures(),
    armco: buildArmcoTextures(),
    carbon: buildCarbonTextures(),
    tire: buildTireTextures(),
    bark: buildBarkTextures(),
    groundAO: buildGroundAOTexture(),
  };
}

export function disposeTextures(textureSet) {
  if (!textureSet) return;
  Object.values(textureSet).forEach((group) => {
    if (!group) return;
    if (typeof group.dispose === 'function') {
      group.dispose();
      return;
    }
    Object.values(group).forEach((tex) => {
      if (tex && typeof tex.dispose === 'function') {
        tex.dispose();
      }
    });
  });
}
