import * as THREE from 'three';

/** Deterministic seeded PRNG (Mulberry32) */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Smooth 2D value noise in [0, 1] */
export function noise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smoothstep(x - ix);
  const fy = smoothstep(y - iy);
  const v00 = hash2(ix, iy, seed);
  const v10 = hash2(ix + 1, iy, seed);
  const v01 = hash2(ix, iy + 1, seed);
  const v11 = hash2(ix + 1, iy + 1, seed);
  const nx0 = v00 + (v10 - v00) * fx;
  const nx1 = v01 + (v11 - v01) * fx;
  return nx0 + (nx1 - nx0) * fy;
}

export function fbm2D(x: number, y: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise2D(x * freq, y * freq, seed + i * 31) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

/** Cheap 3D trigonometric pseudo-noise in [-1, 1] for vertex displacement */
function noise3(x: number, y: number, z: number, seed: number): number {
  const s = seed * 0.713;
  return (
    Math.sin(x * 5.7 + y * 3.1 + z * 4.3 + s) * 0.45 +
    Math.sin(x * 11.3 - y * 8.9 + z * 7.1 + s * 1.9) * 0.3 +
    Math.cos(x * 17.1 + y * 13.7 - z * 19.3 + s * 2.7) * 0.25
  );
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function configureTexture(
  tex: THREE.CanvasTexture,
  isColor: boolean,
  maxAnisotropy: number,
  wrap: THREE.Wrapping = THREE.RepeatWrapping,
): THREE.CanvasTexture {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

export interface FoodAssets {
  textures: THREE.Texture[];
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  steamTex: THREE.CanvasTexture;
  dispose: () => void;
}

export function createFoodAssets(maxAnisotropy: number): FoodAssets {
  const textures: THREE.Texture[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // --- 1. Cream paperboard box texture (color + bump) ---
  const [boxColC, boxColCtx] = makeCanvas(256, 256);
  const [boxBumpC, boxBumpCtx] = makeCanvas(256, 256);
  const boxRng = createRng(101);
  boxColCtx.fillStyle = '#F2E8D2';
  boxColCtx.fillRect(0, 0, 256, 256);
  boxBumpCtx.fillStyle = '#808080';
  boxBumpCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const x = boxRng() * 256;
    const y = boxRng() * 256;
    const len = 1 + boxRng() * 5;
    const ang = boxRng() * Math.PI * 2;
    const shade = boxRng() > 0.5 ? 'rgba(205,186,152,0.16)' : 'rgba(255,250,238,0.22)';
    boxColCtx.strokeStyle = shade;
    boxColCtx.lineWidth = 0.8;
    boxColCtx.beginPath();
    boxColCtx.moveTo(x, y);
    boxColCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    boxColCtx.stroke();

    const bv = Math.floor(110 + boxRng() * 38);
    boxBumpCtx.strokeStyle = `rgb(${bv},${bv},${bv})`;
    boxBumpCtx.beginPath();
    boxBumpCtx.moveTo(x, y);
    boxBumpCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    boxBumpCtx.stroke();
  }
  const boxColorTex = trackTex(configureTexture(new THREE.CanvasTexture(boxColC), true, maxAnisotropy));
  const boxBumpTex = trackTex(configureTexture(new THREE.CanvasTexture(boxBumpC), false, maxAnisotropy));

  // --- 2. Compartment inner AO contact shadow ---
  const [aoC, aoCtx] = makeCanvas(128, 128);
  aoCtx.clearRect(0, 0, 128, 128);
  const aoGrad = aoCtx.createRadialGradient(64, 64, 24, 64, 64, 78);
  aoGrad.addColorStop(0, 'rgba(52,32,12,0.34)');
  aoGrad.addColorStop(0.7, 'rgba(52,32,12,0.16)');
  aoGrad.addColorStop(1, 'rgba(52,32,12,0.42)');
  aoCtx.fillStyle = aoGrad;
  aoCtx.fillRect(0, 0, 128, 128);
  const aoShadowTex = trackTex(
    configureTexture(new THREE.CanvasTexture(aoC), true, maxAnisotropy, THREE.ClampToEdgeWrapping),
  );

  // --- 3. Rice mound micro-texture (subtle grain shadow base) ---
  const [riceColC, riceColCtx] = makeCanvas(256, 256);
  const [riceBumpC, riceBumpCtx] = makeCanvas(256, 256);
  const riceRng = createRng(202);
  riceColCtx.fillStyle = '#EFE9D8';
  riceColCtx.fillRect(0, 0, 256, 256);
  riceBumpCtx.fillStyle = '#505050';
  riceBumpCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    const x = riceRng() * 256;
    const y = riceRng() * 256;
    const ang = riceRng() * Math.PI;
    const rx = 5 + riceRng() * 3.5;
    const ry = 2 + riceRng() * 1.2;
    riceColCtx.save();
    riceColCtx.translate(x, y);
    riceColCtx.rotate(ang);
    const tone = Math.floor(240 + riceRng() * 15);
    riceColCtx.fillStyle = `rgb(${tone},${tone - 3},${tone - 11})`;
    riceColCtx.beginPath();
    riceColCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    riceColCtx.fill();
    riceColCtx.restore();

    riceBumpCtx.save();
    riceBumpCtx.translate(x, y);
    riceBumpCtx.rotate(ang);
    const bv = Math.floor(175 + riceRng() * 75);
    riceBumpCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    riceBumpCtx.beginPath();
    riceBumpCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    riceBumpCtx.fill();
    riceBumpCtx.restore();
  }
  const riceColorTex = trackTex(configureTexture(new THREE.CanvasTexture(riceColC), true, maxAnisotropy));
  const riceBumpTex = trackTex(configureTexture(new THREE.CanvasTexture(riceBumpC), false, maxAnisotropy));

  // --- 4. Ayam Kecap glaze (color + roughness + skin bump) ---
  const [chkColC, chkColCtx] = makeCanvas(256, 256);
  const [chkRoughC, chkRoughCtx] = makeCanvas(256, 256);
  const [chkBumpC, chkBumpCtx] = makeCanvas(256, 256);
  const chkColImg = chkColCtx.createImageData(256, 256);
  const chkRoughImg = chkRoughCtx.createImageData(256, 256);
  const chkBumpImg = chkBumpCtx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const idx = (y * 256 + x) * 4;
      const n1 = fbm2D(x / 36, y / 36, 17, 4);
      const n2 = fbm2D(x / 12, y / 12, 43, 3);
      const spot = Math.max(0, (n1 * 0.72 + n2 * 0.28 - 0.54) * 3.0);
      // Warm mahogany glazed chicken skin -> darker charred soy spots
      const baseR = 114 - n1 * 48 - spot * 68 + n2 * 14;
      const baseG = 52 - n1 * 28 - spot * 34 + n2 * 8;
      const baseB = 20 - n1 * 12 - spot * 12 + n2 * 4;
      chkColImg.data[idx] = Math.max(18, Math.min(255, baseR));
      chkColImg.data[idx + 1] = Math.max(8, Math.min(255, baseG));
      chkColImg.data[idx + 2] = Math.max(4, Math.min(255, baseB));
      chkColImg.data[idx + 3] = 255;

      // Glossy soy pooling where darker, slightly rougher on blistered skin ridges
      const rVal = Math.max(38, Math.min(185, 72 + (1 - n1) * 58 - spot * 38 + n2 * 22));
      chkRoughImg.data[idx] = rVal;
      chkRoughImg.data[idx + 1] = rVal;
      chkRoughImg.data[idx + 2] = rVal;
      chkRoughImg.data[idx + 3] = 255;

      // Dimpled/uneven poultry skin bump
      const dimple = Math.sin(x * 0.42 + n2 * 4) * Math.sin(y * 0.42 + n1 * 4) * 16;
      const bVal = Math.max(0, Math.min(255, 118 + n2 * 85 - n1 * 30 + dimple));
      chkBumpImg.data[idx] = bVal;
      chkBumpImg.data[idx + 1] = bVal;
      chkBumpImg.data[idx + 2] = bVal;
      chkBumpImg.data[idx + 3] = 255;
    }
  }
  chkColCtx.putImageData(chkColImg, 0, 0);
  chkRoughCtx.putImageData(chkRoughImg, 0, 0);
  chkBumpCtx.putImageData(chkBumpImg, 0, 0);
  // Subtle dark caramelized glaze flecks & spice bits on chicken
  const chkRng = createRng(303);
  for (let i = 0; i < 65; i++) {
    const cx = chkRng() * 256;
    const cy = chkRng() * 256;
    const r = 3 + chkRng() * 11;
    const g = chkColCtx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, 'rgba(26,10,4,0.72)');
    g.addColorStop(1, 'rgba(26,10,4,0)');
    chkColCtx.fillStyle = g;
    chkColCtx.beginPath();
    chkColCtx.arc(cx, cy, r, 0, Math.PI * 2);
    chkColCtx.fill();
  }
  const chkColorTex = trackTex(configureTexture(new THREE.CanvasTexture(chkColC), true, maxAnisotropy));
  const chkRoughTex = trackTex(configureTexture(new THREE.CanvasTexture(chkRoughC), false, maxAnisotropy));
  const chkBumpTex = trackTex(configureTexture(new THREE.CanvasTexture(chkBumpC), false, maxAnisotropy));

  // --- 5. Tahu goreng wrinkled golden skin & paler interior side ---
  const [tofuColC, tofuColCtx] = makeCanvas(256, 256);
  const [tofuBumpC, tofuBumpCtx] = makeCanvas(256, 256);
  const tofuColImg = tofuColCtx.createImageData(256, 256);
  const tofuBumpImg = tofuBumpCtx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const idx = (y * 256 + x) * 4;
      const n1 = fbm2D(x / 22, y / 22, 61, 4);
      const n2 = fbm2D(x / 7, y / 7, 79, 3);
      const wrinkle = Math.abs(Math.sin((x + n1 * 28) * 0.14) * Math.cos((y + n1 * 24) * 0.12));
      const r = 214 + n1 * 28 - wrinkle * 26 - (1 - n2) * 14;
      const g = 148 + n1 * 24 - wrinkle * 28 - (1 - n2) * 16;
      const b = 52 + n1 * 24 - wrinkle * 16;
      tofuColImg.data[idx] = Math.max(120, Math.min(250, r));
      tofuColImg.data[idx + 1] = Math.max(82, Math.min(210, g));
      tofuColImg.data[idx + 2] = Math.max(24, Math.min(130, b));
      tofuColImg.data[idx + 3] = 255;

      const bv = Math.max(0, Math.min(255, 110 + wrinkle * 105 + n2 * 40 - 30));
      tofuBumpImg.data[idx] = bv;
      tofuBumpImg.data[idx + 1] = bv;
      tofuBumpImg.data[idx + 2] = bv;
      tofuBumpImg.data[idx + 3] = 255;
    }
  }
  tofuColCtx.putImageData(tofuColImg, 0, 0);
  tofuBumpCtx.putImageData(tofuBumpImg, 0, 0);
  const tofuColorTex = trackTex(configureTexture(new THREE.CanvasTexture(tofuColC), true, maxAnisotropy));
  const tofuBumpTex = trackTex(configureTexture(new THREE.CanvasTexture(tofuBumpC), false, maxAnisotropy));

  // Paler tofu side texture
  const [tofuPaleC, tofuPaleCtx] = makeCanvas(128, 128);
  const tpRng = createRng(404);
  tofuPaleCtx.fillStyle = '#EED79E';
  tofuPaleCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 600; i++) {
    const x = tpRng() * 128;
    const y = tpRng() * 128;
    const r = 1 + tpRng() * 3.5;
    tofuPaleCtx.fillStyle =
      tpRng() > 0.45 ? 'rgba(202,150,62,0.2)' : 'rgba(255,244,210,0.28)';
    tofuPaleCtx.beginPath();
    tofuPaleCtx.arc(x, y, r, 0, Math.PI * 2);
    tofuPaleCtx.fill();
  }
  const tofuPaleTex = trackTex(configureTexture(new THREE.CanvasTexture(tofuPaleC), true, maxAnisotropy));

  // --- 6. Tempe goreng (golden brown packed with visible soybeans!) ---
  const [tmpColC, tmpColCtx] = makeCanvas(256, 256);
  const [tmpBumpC, tmpBumpCtx] = makeCanvas(256, 256);
  const tmpRng = createRng(505);
  tmpColCtx.fillStyle = '#9A5D1F';
  tmpColCtx.fillRect(0, 0, 256, 256);
  tmpBumpCtx.fillStyle = '#555555';
  tmpBumpCtx.fillRect(0, 0, 256, 256);
  // Subtle crispy fried mottling
  for (let i = 0; i < 180; i++) {
    const x = tmpRng() * 256;
    const y = tmpRng() * 256;
    const r = 6 + tmpRng() * 22;
    const g = tmpColCtx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, tmpRng() > 0.5 ? 'rgba(196,130,44,0.34)' : 'rgba(92,48,14,0.38)');
    g.addColorStop(1, 'rgba(154,93,31,0)');
    tmpColCtx.fillStyle = g;
    tmpColCtx.beginPath();
    tmpColCtx.arc(x, y, r, 0, Math.PI * 2);
    tmpColCtx.fill();
  }
  // Visible embedded soybean shapes + matching raised bump height
  for (let i = 0; i < 135; i++) {
    const sx = tmpRng() * 256;
    const sy = tmpRng() * 256;
    const ang = tmpRng() * Math.PI * 2;
    const rx = 8 + tmpRng() * 6;
    const ry = 5.5 + tmpRng() * 3.5;

    // Draw wrapped so seamless on edges
    for (const ox of [-256, 0, 256]) {
      for (const oy of [-256, 0, 256]) {
        const px = sx + ox;
        const py = sy + oy;
        if (px < -24 || px > 280 || py < -24 || py > 280) continue;

        // Dark crispy ring around each bean
        tmpColCtx.save();
        tmpColCtx.translate(px, py);
        tmpColCtx.rotate(ang);
        tmpColCtx.fillStyle = 'rgba(72,38,12,0.55)';
        tmpColCtx.beginPath();
        tmpColCtx.ellipse(0, 0, rx + 2.2, ry + 2.0, 0, 0, Math.PI * 2);
        tmpColCtx.fill();

        const bGrad = tmpColCtx.createRadialGradient(-rx * 0.22, -ry * 0.22, 1, 0, 0, rx);
        bGrad.addColorStop(0, '#E3BE76');
        bGrad.addColorStop(0.65, '#C89242');
        bGrad.addColorStop(1, '#8D521B');
        tmpColCtx.fillStyle = bGrad;
        tmpColCtx.beginPath();
        tmpColCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        tmpColCtx.fill();
        tmpColCtx.restore();

        tmpBumpCtx.save();
        tmpBumpCtx.translate(px, py);
        tmpBumpCtx.rotate(ang);
        const hGrad = tmpBumpCtx.createRadialGradient(0, 0, 0, 0, 0, rx);
        hGrad.addColorStop(0, '#FFFFFF');
        hGrad.addColorStop(0.75, '#C8C8C8');
        hGrad.addColorStop(1, '#444444');
        tmpBumpCtx.fillStyle = hGrad;
        tmpBumpCtx.beginPath();
        tmpBumpCtx.ellipse(0, 0, rx + 1, ry + 1, 0, 0, Math.PI * 2);
        tmpBumpCtx.fill();
        tmpBumpCtx.restore();
      }
    }
  }
  const tmpColorTex = trackTex(configureTexture(new THREE.CanvasTexture(tmpColC), true, maxAnisotropy));
  const tmpBumpTex = trackTex(configureTexture(new THREE.CanvasTexture(tmpBumpC), false, maxAnisotropy));

  // --- 7. Sambal chili paste texture (crushed chili + seeds + oil) ---
  const [smbColC, smbColCtx] = makeCanvas(256, 256);
  const [smbBumpC, smbBumpCtx] = makeCanvas(256, 256);
  const smbRng = createRng(606);
  smbColCtx.fillStyle = '#9D1B10';
  smbColCtx.fillRect(0, 0, 256, 256);
  smbBumpCtx.fillStyle = '#707070';
  smbBumpCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    const x = smbRng() * 256;
    const y = smbRng() * 256;
    const rx = 2 + smbRng() * 9;
    const ry = 2 + smbRng() * 6;
    const ang = smbRng() * Math.PI;
    smbColCtx.save();
    smbColCtx.translate(x, y);
    smbColCtx.rotate(ang);
    const palette = ['#C42516', '#7A1109', '#DC411D', '#5F0B05'];
    smbColCtx.fillStyle = palette[Math.floor(smbRng() * palette.length)];
    smbColCtx.beginPath();
    smbColCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    smbColCtx.fill();
    smbColCtx.restore();

    smbBumpCtx.save();
    smbBumpCtx.translate(x, y);
    smbBumpCtx.rotate(ang);
    const bv = Math.floor(110 + smbRng() * 140);
    smbBumpCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    smbBumpCtx.beginPath();
    smbBumpCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    smbBumpCtx.fill();
    smbBumpCtx.restore();
  }
  // Tiny pale chili seeds
  for (let i = 0; i < 42; i++) {
    const x = smbRng() * 256;
    const y = smbRng() * 256;
    smbColCtx.save();
    smbColCtx.translate(x, y);
    smbColCtx.rotate(smbRng() * Math.PI);
    smbColCtx.fillStyle = '#F0C778';
    smbColCtx.beginPath();
    smbColCtx.ellipse(0, 0, 2.8, 1.9, 0, 0, Math.PI * 2);
    smbColCtx.fill();
    smbColCtx.restore();
  }
  const smbColorTex = trackTex(configureTexture(new THREE.CanvasTexture(smbColC), true, maxAnisotropy));
  const smbBumpTex = trackTex(configureTexture(new THREE.CanvasTexture(smbBumpC), false, maxAnisotropy));

  // --- 8. Soft wispy steam sprite ---
  const [stmC, stmCtx] = makeCanvas(128, 128);
  const stmGrad = stmCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
  stmGrad.addColorStop(0, 'rgba(255,252,244,0.42)');
  stmGrad.addColorStop(0.45, 'rgba(255,252,244,0.18)');
  stmGrad.addColorStop(1, 'rgba(255,252,244,0)');
  stmCtx.fillStyle = stmGrad;
  stmCtx.fillRect(0, 0, 128, 128);
  const steamTex = trackTex(
    configureTexture(new THREE.CanvasTexture(stmC), true, maxAnisotropy, THREE.ClampToEdgeWrapping),
  );

  // --- Shared Materials (MeshPhysicalMaterial per brief) ---
  const boxMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: boxColorTex,
      bumpMap: boxBumpTex,
      bumpScale: 0.008,
      roughness: 0.82,
      metalness: 0,
      envMapIntensity: 0.45,
      side: THREE.DoubleSide,
    }),
  );

  const aoMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: aoShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  // Rice: matte with slight sheen
  const riceMoundMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xfbf7ee,
      map: riceColorTex,
      bumpMap: riceBumpTex,
      bumpScale: 0.018,
      roughness: 0.86,
      sheen: 0.45,
      sheenRoughness: 0.62,
      sheenColor: new THREE.Color('#FFFFFF'),
      envMapIntensity: 0.38,
    }),
  );

  const riceGrainMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.72,
      sheen: 0.55,
      sheenRoughness: 0.55,
      sheenColor: new THREE.Color('#FFFBF2'),
      envMapIntensity: 0.45,
    }),
  );

  const shallotMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.68,
      clearcoat: 0.15,
      clearcoatRoughness: 0.5,
      envMapIntensity: 0.5,
    }),
  );

  // Chicken: dark brown glossy soy glaze with clearcoat
  const chickenMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: chkColorTex,
      roughnessMap: chkRoughTex,
      bumpMap: chkBumpTex,
      bumpScale: 0.026,
      roughness: 0.65,
      metalness: 0.02,
      clearcoat: 0.92,
      clearcoatRoughness: 0.13,
      envMapIntensity: 1.05,
    }),
  );

  const glazePoolMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x2a1005,
      roughness: 0.08,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: 0.78,
      envMapIntensity: 1.2,
    }),
  );

  const boneMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe6d9bf,
      roughness: 0.62,
      clearcoat: 0.12,
      clearcoatRoughness: 0.45,
      envMapIntensity: 0.55,
    }),
  );

  const boneTipMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xc29e76,
      roughness: 0.52,
      clearcoat: 0.25,
      clearcoatRoughness: 0.35,
      envMapIntensity: 0.6,
    }),
  );

  // Tofu: rough golden fried skin + paler sides
  const tofuTopMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: tofuColorTex,
      bumpMap: tofuBumpTex,
      bumpScale: 0.022,
      roughness: 0.88,
      clearcoat: 0.08,
      clearcoatRoughness: 0.6,
      envMapIntensity: 0.4,
    }),
  );

  const tofuPaleMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: tofuPaleTex,
      bumpMap: tofuBumpTex,
      bumpScale: 0.014,
      roughness: 0.9,
      envMapIntensity: 0.35,
    }),
  );

  // Tempe: rough golden brown with visible soybeans
  const tempeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: tmpColorTex,
      bumpMap: tmpBumpTex,
      bumpScale: 0.032,
      roughness: 0.86,
      clearcoat: 0.12,
      clearcoatRoughness: 0.55,
      envMapIntensity: 0.45,
    }),
  );

  // Vegetables: light oil shine
  const vegBedMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x1d4017,
      roughness: 0.35,
      clearcoat: 0.45,
      clearcoatRoughness: 0.28,
      envMapIntensity: 0.7,
    }),
  );

  const beanMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.34,
      clearcoat: 0.58,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.85,
    }),
  );

  const carrotMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.32,
      clearcoat: 0.48,
      clearcoatRoughness: 0.26,
      envMapIntensity: 0.75,
    }),
  );

  const chiliMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.24,
      clearcoat: 0.72,
      clearcoatRoughness: 0.16,
      envMapIntensity: 0.9,
    }),
  );

  // Sambal cup + paste
  const sambalCupMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.14,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      side: THREE.DoubleSide,
      envMapIntensity: 1.1,
    }),
  );

  const sambalPasteMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: smbColorTex,
      bumpMap: smbBumpTex,
      bumpScale: 0.025,
      roughness: 0.22,
      clearcoat: 0.78,
      clearcoatRoughness: 0.14,
      envMapIntensity: 0.95,
    }),
  );

  // --- Shared Instanced Geometries ---
  const grainGeo = trackGeo(new THREE.SphereGeometry(0.024, 7, 5));
  grainGeo.scale(2.05, 0.78, 0.86);

  const shallotGeo = trackGeo(new THREE.TorusGeometry(0.036, 0.012, 5, 9, Math.PI * 1.1));
  shallotGeo.scale(1.1, 0.48, 0.6);

  // Short angled green bean piece
  const beanGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.023, 0.24, 8, 2));
  {
    const bp = beanGeo.attributes.position;
    for (let i = 0; i < bp.count; i++) {
      const y = bp.getY(i);
      const x = bp.getX(i);
      const z = bp.getZ(i);
      // Slight natural diagonal cut & subtle bend
      const bend = (y * y) * 0.9;
      bp.setXYZ(i, x + bend, y + x * 0.45, z);
    }
    beanGeo.computeVertexNormals();
  }

  const carrotGeo = trackGeo(new THREE.BoxGeometry(0.19, 0.022, 0.036, 4, 1, 1));
  {
    const cp = carrotGeo.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      const x = cp.getX(i);
      cp.setY(i, cp.getY(i) + Math.sin(x * 16) * 0.004);
    }
    carrotGeo.computeVertexNormals();
  }

  const chiliGeo = trackGeo(new THREE.CylinderGeometry(0.052, 0.048, 0.018, 12));
  chiliGeo.scale(1.25, 1, 0.85);

  // Remember references on closure via custom map
  (grainGeo as unknown as Record<string, unknown>).__foodMats = {
    boxMat,
    aoMat,
    riceMoundMat,
    riceGrainMat,
    shallotMat,
    chickenMat,
    glazePoolMat,
    boneMat,
    boneTipMat,
    tofuTopMat,
    tofuPaleMat,
    tempeMat,
    vegBedMat,
    beanMat,
    carrotMat,
    chiliMat,
    sambalCupMat,
    sambalPasteMat,
    grainGeo,
    shallotGeo,
    beanGeo,
    carrotGeo,
    chiliGeo,
  };

  return {
    textures,
    geometries,
    materials,
    steamTex,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}

interface InternalMats {
  boxMat: THREE.MeshPhysicalMaterial;
  aoMat: THREE.MeshBasicMaterial;
  riceMoundMat: THREE.MeshPhysicalMaterial;
  riceGrainMat: THREE.MeshPhysicalMaterial;
  shallotMat: THREE.MeshPhysicalMaterial;
  chickenMat: THREE.MeshPhysicalMaterial;
  glazePoolMat: THREE.MeshPhysicalMaterial;
  boneMat: THREE.MeshPhysicalMaterial;
  boneTipMat: THREE.MeshPhysicalMaterial;
  tofuTopMat: THREE.MeshPhysicalMaterial;
  tofuPaleMat: THREE.MeshPhysicalMaterial;
  tempeMat: THREE.MeshPhysicalMaterial;
  vegBedMat: THREE.MeshPhysicalMaterial;
  beanMat: THREE.MeshPhysicalMaterial;
  carrotMat: THREE.MeshPhysicalMaterial;
  chiliMat: THREE.MeshPhysicalMaterial;
  sambalCupMat: THREE.MeshPhysicalMaterial;
  sambalPasteMat: THREE.MeshPhysicalMaterial;
  grainGeo: THREE.BufferGeometry;
  shallotGeo: THREE.BufferGeometry;
  beanGeo: THREE.BufferGeometry;
  carrotGeo: THREE.BufferGeometry;
  chiliGeo: THREE.BufferGeometry;
}

/** Build a softly rounded outer/inner wall panel for the bento tray */
function addRoundedBoxPart(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
) {
  const g = trackGeo(new THREE.BoxGeometry(w, h, d));
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/** Rounded-corner organic tofu cube with slightly wrinkled skin & paler side material */
function buildTofuCube(
  w: number,
  h: number,
  d: number,
  seed: number,
  topMat: THREE.Material,
  paleMat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
): THREE.Mesh {
  const g = trackGeo(new THREE.BoxGeometry(w, h, d, 10, 8, 10));
  const p = g.attributes.position;
  const hw = w / 2;
  const hh = h / 2;
  const hd = d / 2;
  const r = 0.042;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i);
    let y = p.getY(i);
    let z = p.getZ(i);
    // Soft rounded cube corners (clamped SDF push)
    const cx = Math.max(-hw + r, Math.min(hw - r, x));
    const cy = Math.max(-hh + r, Math.min(hh - r, y));
    const cz = Math.max(-hd + r, Math.min(hd - r, z));
    let dx = x - cx;
    let dy = y - cy;
    let dz = z - cz;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len > 1e-5) {
      dx /= len;
      dy /= len;
      dz /= len;
      x = cx + dx * r;
      y = cy + dy * r;
      z = cz + dz * r;
    }
    // Slight puff and wrinkled fried surface
    const wrk = noise3(x * 3.5, y * 4.2, z * 3.5, seed) * 0.011;
    const puff = 1 + (1 - Math.abs(y / hh)) * 0.035;
    p.setXYZ(i, x * puff + wrk * 0.7, y + wrk * (y > 0 ? 1.2 : 0.4), z * puff + wrk * 0.7);
  }
  g.computeVertexNormals();
  // Assign paler tofu side to one inner side face (-x) so it shows naturally
  const materials = [topMat, paleMat, topMat, paleMat, topMat, topMat];
  const m = new THREE.Mesh(g, materials);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Thin rough-edged tempe slice with gentle warp & bumpy soybean surface */
function buildTempeSlice(
  w: number,
  h: number,
  d: number,
  seed: number,
  mat: THREE.Material,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
): THREE.Mesh {
  const g = trackGeo(new THREE.BoxGeometry(w, h, d, 14, 3, 10));
  const p = g.attributes.position;
  const hw = w / 2;
  const hd = d / 2;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i);
    let y = p.getY(i);
    let z = p.getZ(i);
    const edgeFactor = Math.max(Math.abs(x) / hw, Math.abs(z) / hd);
    const nEdge = noise3(x * 5.2, 0.5, z * 5.2, seed);
    if (edgeFactor > 0.85) {
      x += nEdge * 0.016 * (x / hw);
      z += nEdge * 0.016 * (z / hd);
    }
    // Slight warp + bumpy soybean protrusion
    const warp = Math.sin(x * 5.5 + seed) * 0.012 + Math.cos(z * 4.5 - seed) * 0.008;
    const beanBump = Math.abs(noise3(x * 9.5, y * 4, z * 9.5, seed + 13)) * 0.009;
    y += warp + (y >= 0 ? beanBump : -beanBump * 0.5);
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Organic curved ayam kecap drumstick with visible bone shaft & knuckle tip */
function buildDrumstick(
  seed: number,
  mats: InternalMats,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
): THREE.Group {
  const grp = new THREE.Group();

  // Drumstick meat profile (revolved LatheGeometry along Y, then rotated onto X)
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, -0.34),
    new THREE.Vector2(0.075, -0.31),
    new THREE.Vector2(0.145, -0.22),
    new THREE.Vector2(0.195, -0.10),
    new THREE.Vector2(0.205, 0.01),
    new THREE.Vector2(0.182, 0.11),
    new THREE.Vector2(0.132, 0.21),
    new THREE.Vector2(0.088, 0.29),
    new THREE.Vector2(0.068, 0.34),
    new THREE.Vector2(0.048, 0.365),
  ];
  const meatGeo = trackGeo(new THREE.LatheGeometry(pts, 28));
  const mp = meatGeo.attributes.position;
  for (let i = 0; i < mp.count; i++) {
    let x = mp.getX(i);
    let y = mp.getY(i);
    let z = mp.getZ(i);
    // Slightly oval cross-section & natural bend
    x *= 1.12;
    z *= 0.92;
    const t = (y + 0.34) / 0.705;
    const arch = Math.sin(t * Math.PI) * 0.025;
    const skinNoise = noise3(x * 8.5, y * 7.2, z * 8.5, seed) * 0.022 * Math.sin(t * Math.PI * 0.92 + 0.08);
    // Slight crease lines along drumstick meat
    const r = Math.sqrt(x * x + z * z) || 1;
    const scale = 1 + skinNoise / Math.max(r, 0.05);
    x = x * scale;
    z = z * scale + arch;
    // Gently flatten underside so it nests naturally in the box
    if (y > -0.26 && y < 0.22 && x < -0.145) {
      x = -0.145 + (x + 0.145) * 0.35;
    }
    mp.setXYZ(i, x, y, z);
  }
  meatGeo.computeVertexNormals();
  // Rotate so meat sits along +X/-X axis with bone tip pointing toward +X
  meatGeo.rotateZ(-Math.PI / 2);
  const meat = new THREE.Mesh(meatGeo, mats.chickenMat);
  meat.castShadow = true;
  meat.receiveShadow = true;
  grp.add(meat);

  // Exposed bone shaft
  const boneShaftGeo = trackGeo(new THREE.CylinderGeometry(0.042, 0.048, 0.20, 12));
  boneShaftGeo.rotateZ(-Math.PI / 2);
  const boneShaft = new THREE.Mesh(boneShaftGeo, mats.boneMat);
  boneShaft.position.set(0.42, -0.005, 0);
  boneShaft.castShadow = true;
  boneShaft.receiveShadow = true;
  grp.add(boneShaft);

  // Twin-lobed knuckle bone end
  const knuckleA = trackGeo(new THREE.SphereGeometry(0.052, 12, 10));
  knuckleA.scale(1.15, 0.9, 0.95);
  const knA = new THREE.Mesh(knuckleA, mats.boneTipMat);
  knA.position.set(0.515, -0.015, 0.032);
  knA.castShadow = true;
  grp.add(knA);

  const knB = new THREE.Mesh(knuckleA, mats.boneTipMat);
  knB.position.set(0.51, 0.012, -0.03);
  knB.scale.set(0.95, 0.92, 0.88);
  knB.castShadow = true;
  grp.add(knB);

  return grp;
}

export interface NasiKotakOptions {
  /** Override hinged lid color (e.g. Ani #007E5D, Budi #F8C828, Citra #8A5A2B). */
  lidColor?: number;
  /** Skip interior food geometry for always-closed boxes in the multi-box groups. */
  includeFood?: boolean;
  /** Show the printed Dapurata outer label on top of the lid. */
  includeLabel?: boolean;
}

/**
 * Build one complete cream Indonesian nasi kotak meal box with 5 compartments + sambal cup + hinged lid.
 * Box bottom rests flush at y = 0.
 * Dimensions: width 2.30 (X), height 0.36 (Y), depth 1.72 (Z).
 */
export function buildNasiKotak(
  assets: FoodAssets,
  variation = 0,
  detail: 'high' | 'low' = 'high',
  options: NasiKotakOptions = {},
): THREE.Group {
  const { lidColor, includeFood = true, includeLabel = lidColor === undefined } = options;
  const mats = (assets.geometries[0] as unknown as Record<string, unknown>)
    .__foodMats as InternalMats;
  const rng = createRng(9001 + variation * 733);
  const localGeos = assets.geometries;
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    localGeos.push(g);
    return g;
  };

  const box = new THREE.Group();
  const W = 2.30;
  const D = 1.72;
  const H = 0.34;
  const wallT = 0.055;
  const floorT = 0.04;

  // --- Tray body (open cream bento box with molded rim & 5 compartments) ---
  // Outer floor
  addRoundedBoxPart(box, W, floorT, D, 0, floorT / 2, 0, mats.boxMat, trackGeo);
  // Outer walls
  addRoundedBoxPart(box, W, H, wallT, 0, H / 2, -D / 2 + wallT / 2, mats.boxMat, trackGeo);
  addRoundedBoxPart(box, W, H, wallT, 0, H / 2, D / 2 - wallT / 2, mats.boxMat, trackGeo);
  addRoundedBoxPart(box, wallT, H, D - wallT * 2, -W / 2 + wallT / 2, H / 2, 0, mats.boxMat, trackGeo);
  addRoundedBoxPart(box, wallT, H, D - wallT * 2, W / 2 - wallT / 2, H / 2, 0, mats.boxMat, trackGeo);

  // Subtle folded top rim flange
  const rimW = 0.085;
  const rimH = 0.032;
  const rimY = H - rimH / 2 + 0.008;
  addRoundedBoxPart(box, W + rimW * 1.1, rimH, rimW, 0, rimY, -D / 2 - rimW * 0.08, mats.boxMat, trackGeo);
  addRoundedBoxPart(box, W + rimW * 1.1, rimH, rimW, 0, rimY, D / 2 + rimW * 0.08, mats.boxMat, trackGeo);
  addRoundedBoxPart(box, rimW, rimH, D, -W / 2 - rimW * 0.08, rimY, 0, mats.boxMat, trackGeo);
  addRoundedBoxPart(box, rimW, rimH, D, W / 2 + rimW * 0.08, rimY, 0, mats.boxMat, trackGeo);

  // Internal 5-compartment dividers (height slightly lower than rim so food naturally touches)
  const divH = H - 0.055;
  const divY = floorT + divH / 2 - 0.01;
  const divT = 0.042;
  // Vertical center divider separating Left (Tumis buncis / Nasi) and Right (Ayam / Tahu / Tempe)
  addRoundedBoxPart(box, divT, divH, D - wallT * 2, -0.02, divY, 0, mats.boxMat, trackGeo);
  // Left horizontal divider (Tumis buncis back-left, Nasi front-left)
  addRoundedBoxPart(box, 1.08, divH, divT, -0.575, divY, -0.08, mats.boxMat, trackGeo);
  // Right horizontal divider (Ayam kecap back-right, Tahu & Tempe front-right)
  addRoundedBoxPart(box, 1.10, divH, divT, 0.545, divY, 0.03, mats.boxMat, trackGeo);
  // Short right divider between Tahu goreng and Tempe goreng
  addRoundedBoxPart(box, divT, divH, 0.77, 0.545, divY, 0.425, mats.boxMat, trackGeo);

  if (includeFood) {
  // Soft contact AO shadow plane inside each of the 5 compartments
  const addCompAO = (cx: number, cz: number, cw: number, cd: number) => {
    const g = trackGeo(new THREE.PlaneGeometry(cw, cd));
    g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, mats.aoMat);
    m.position.set(cx, floorT + 0.005, cz);
    box.add(m);
  };
  addCompAO(-0.57, 0.37, 1.02, 0.84); // Nasi
  addCompAO(-0.57, -0.45, 1.02, 0.68); // Tumis buncis
  addCompAO(0.55, -0.40, 1.04, 0.78); // Ayam kecap
  addCompAO(0.26, 0.425, 0.50, 0.72); // Tahu
  addCompAO(0.83, 0.425, 0.50, 0.72); // Tempe

  // --- COMPARTMENT 1: NASI (Front-Left: cx -0.57, cz +0.37, 1.02 x 0.84) ---
  const nasiCx = -0.57;
  const nasiCz = 0.37;
  const nasiGroup = new THREE.Group();
  nasiGroup.position.set(nasiCx, floorT, nasiCz);
  box.add(nasiGroup);

  const moundGeo = trackGeo(new THREE.SphereGeometry(0.56, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.58));
  moundGeo.scale(0.95, 0.66, 0.78);
  const mp = moundGeo.attributes.position;
  for (let i = 0; i < mp.count; i++) {
    let x = mp.getX(i);
    let y = mp.getY(i);
    let z = mp.getZ(i);
    const n = noise3(x * 4.5, y * 4.5, z * 4.5, 10 + variation);
    const bump = noise3(x * 11, y * 11, z * 11, 20 + variation) * 0.015;
    x = Math.max(-0.52, Math.min(0.52, x + n * 0.04));
    z = Math.max(-0.42, Math.min(0.42, z + n * 0.04));
    if (y > 0) y += n * 0.035 + bump;
    else y = 0;
    mp.setXYZ(i, x, y, z);
  }
  moundGeo.computeVertexNormals();
  const mound = new THREE.Mesh(moundGeo, mats.riceMoundMat);
  mound.castShadow = true;
  mound.receiveShadow = true;
  nasiGroup.add(mound);

  // Surface rice grains (InstancedMesh!)
  const grainCount = detail === 'high' ? 420 : 120;
  const grains = new THREE.InstancedMesh(mats.grainGeo, mats.riceGrainMat, grainCount);
  grains.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  const nrm = new THREE.Vector3();

  for (let i = 0; i < grainCount; i++) {
    // Concentrate slightly denser toward top while covering flanks naturally
    const theta = rng() * Math.PI * 2;
    const rad = Math.pow(rng(), 0.56);
    const lx = Math.cos(theta) * rad * 0.50;
    const lz = Math.sin(theta) * rad * 0.41;
    const domeY = Math.sqrt(Math.max(0.02, 1 - Math.min(0.98, rad * rad * 0.94))) * 0.368;
    const n = noise3(lx * 4.5, domeY * 4.5, lz * 4.5, 10 + variation);
    const ly = Math.max(0.035, domeY + n * 0.032 + (rng() - 0.5) * 0.014);

    // Avoid floating right where the sambal cup sits (front-right corner of nasi)
    if (Math.hypot(lx - 0.34, lz - 0.25) < 0.145) {
      dummy.position.set(lx - 0.35, ly * 0.9, lz - 0.24);
    } else {
      dummy.position.set(lx, ly, lz);
    }

    nrm.set(lx * 1.4, 0.95, lz * 1.5).normalize();
    dummy.quaternion.setFromUnitVectors(up, nrm);
    dummy.rotateY(rng() * Math.PI * 2);
    dummy.rotateZ((rng() - 0.5) * 0.5);
    const sc = 0.85 + rng() * 0.32;
    dummy.scale.set(sc * (0.9 + rng() * 0.25), sc, sc * (0.9 + rng() * 0.2));
    dummy.updateMatrix();
    grains.setMatrixAt(i, dummy.matrix);

    // Subtle steamed white/ivory grain tint variation
    const v = 0.94 + rng() * 0.06;
    col.setRGB(v, v - 0.012 - rng() * 0.012, v - 0.045 - rng() * 0.02);
    grains.setColorAt(i, col);
  }
  grains.instanceMatrix.needsUpdate = true;
  if (grains.instanceColor) grains.instanceColor.needsUpdate = true;
  grains.computeBoundingSphere();
  nasiGroup.add(grains);

  // Crispy fried shallots (bawang goreng) on top of the rice mound
  const shallotCount = detail === 'high' ? 28 : 10;
  const shallots = new THREE.InstancedMesh(mats.shallotGeo, mats.shallotMat, shallotCount);
  shallots.castShadow = true;
  for (let i = 0; i < shallotCount; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.pow(rng(), 0.72) * 0.23;
    const sx = Math.cos(a) * r - 0.04;
    const sz = Math.sin(a) * r - 0.03;
    const sy = Math.sqrt(Math.max(0.1, 1 - (r / 0.5) ** 2)) * 0.382 + 0.008;
    dummy.position.set(sx, sy, sz);
    dummy.rotation.set((rng() - 0.5) * 0.8, rng() * Math.PI * 2, (rng() - 0.5) * 0.8);
    const sc = 0.8 + rng() * 0.55;
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    shallots.setMatrixAt(i, dummy.matrix);

    const tone = rng();
    if (tone < 0.35) col.setHex(0x8c4d19);
    else if (tone < 0.75) col.setHex(0xb87228);
    else col.setHex(0xd4963e);
    shallots.setColorAt(i, col);
  }
  shallots.instanceMatrix.needsUpdate = true;
  if (shallots.instanceColor) shallots.instanceColor.needsUpdate = true;
  shallots.computeBoundingSphere();
  nasiGroup.add(shallots);

  // --- SAMBAL CUP (nestled snugly at front-right corner of Nasi compartment) ---
  const cupGroup = new THREE.Group();
  cupGroup.position.set(-0.22, floorT + 0.01, 0.62);
  box.add(cupGroup);

  const cupPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.115, 0),
    new THREE.Vector2(0.155, 0.21),
    new THREE.Vector2(0.172, 0.21),
    new THREE.Vector2(0.172, 0.228),
    new THREE.Vector2(0.148, 0.228),
    new THREE.Vector2(0.108, 0.015),
    new THREE.Vector2(0, 0.015),
  ];
  const cupGeo = trackGeo(new THREE.LatheGeometry(cupPts, 24));
  const cupMesh = new THREE.Mesh(cupGeo, mats.sambalCupMat);
  cupMesh.renderOrder = 2;
  cupGroup.add(cupMesh);

  // Glossy bumpy red sambal paste inside cup
  const smbGeo = trackGeo(new THREE.SphereGeometry(0.144, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56));
  smbGeo.scale(1, 0.65, 1);
  const sp = smbGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i);
    const y = sp.getY(i);
    const z = sp.getZ(i);
    const bump = noise3(x * 24, y * 24, z * 24, 55 + variation) * 0.014;
    sp.setY(i, Math.max(0, y + bump));
  }
  smbGeo.computeVertexNormals();
  const smbPaste = new THREE.Mesh(smbGeo, mats.sambalPasteMat);
  smbPaste.position.y = 0.145;
  smbPaste.castShadow = true;
  smbPaste.receiveShadow = true;
  cupGroup.add(smbPaste);

  // Solid cylinder core inside cup so sambal fills cleanly to bottom
  const smbCoreGeo = trackGeo(new THREE.CylinderGeometry(0.142, 0.106, 0.145, 18));
  const smbCore = new THREE.Mesh(smbCoreGeo, mats.sambalPasteMat);
  smbCore.position.y = 0.088;
  cupGroup.add(smbCore);

  // --- COMPARTMENT 2: TUMIS BUNCIS (Back-Left: cx -0.57, cz -0.45, 1.02 x 0.68) ---
  const vegGroup = new THREE.Group();
  vegGroup.position.set(-0.57, floorT, -0.45);
  box.add(vegGroup);

  // Dark sautéed bed so no bare plastic peeks through
  const bedGeo = trackGeo(new THREE.SphereGeometry(0.46, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.52));
  bedGeo.scale(1.06, 0.34, 0.72);
  const bedMesh = new THREE.Mesh(bedGeo, mats.vegBedMat);
  bedMesh.receiveShadow = true;
  vegGroup.add(bedMesh);

  // Crossing short green bean pieces (InstancedMesh)
  const beanCount = detail === 'high' ? 44 : 18;
  const beans = new THREE.InstancedMesh(mats.beanGeo, mats.beanMat, beanCount);
  beans.castShadow = true;
  beans.receiveShadow = true;
  for (let i = 0; i < beanCount; i++) {
    const lx = (rng() - 0.5) * 0.78;
    const lz = (rng() - 0.5) * 0.50;
    const dist = Math.hypot(lx / 0.44, lz / 0.30);
    const layer = i / beanCount;
    const ly = 0.06 + layer * 0.165 + Math.max(0, 1 - dist * dist) * 0.085;
    dummy.position.set(lx, ly, lz);
    dummy.rotation.set(
      (rng() - 0.5) * 0.65,
      rng() * Math.PI * 2,
      Math.PI / 2 + (rng() - 0.5) * 0.55,
    );
    const sc = 0.85 + rng() * 0.38;
    dummy.scale.set(sc * 0.9, sc, sc * 0.9);
    dummy.updateMatrix();
    beans.setMatrixAt(i, dummy.matrix);

    const gPick = rng();
    if (gPick < 0.3) col.setHex(0x2d6923);
    else if (gPick < 0.65) col.setHex(0x3f822e);
    else if (gPick < 0.88) col.setHex(0x52933a);
    else col.setHex(0x24551b);
    beans.setColorAt(i, col);
  }
  beans.instanceMatrix.needsUpdate = true;
  if (beans.instanceColor) beans.instanceColor.needsUpdate = true;
  beans.computeBoundingSphere();
  vegGroup.add(beans);

  // Bright orange carrot strips
  const carrotCount = detail === 'high' ? 14 : 6;
  const carrots = new THREE.InstancedMesh(mats.carrotGeo, mats.carrotMat, carrotCount);
  carrots.castShadow = true;
  for (let i = 0; i < carrotCount; i++) {
    const lx = (rng() - 0.5) * 0.70;
    const lz = (rng() - 0.5) * 0.42;
    const ly = 0.16 + rng() * 0.12;
    dummy.position.set(lx, ly, lz);
    dummy.rotation.set((rng() - 0.5) * 0.45, rng() * Math.PI * 2, (rng() - 0.5) * 0.4);
    const sc = 0.82 + rng() * 0.42;
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    carrots.setMatrixAt(i, dummy.matrix);
    col.setHex(rng() > 0.5 ? 0xeb6c18 : 0xf28228);
    carrots.setColorAt(i, col);
  }
  carrots.instanceMatrix.needsUpdate = true;
  if (carrots.instanceColor) carrots.instanceColor.needsUpdate = true;
  carrots.computeBoundingSphere();
  vegGroup.add(carrots);

  // Red chili slices resting on top
  const chiliCount = detail === 'high' ? 9 : 4;
  const chilis = new THREE.InstancedMesh(mats.chiliGeo, mats.chiliMat, chiliCount);
  chilis.castShadow = true;
  for (let i = 0; i < chiliCount; i++) {
    const lx = (rng() - 0.5) * 0.68;
    const lz = (rng() - 0.5) * 0.40;
    const ly = 0.21 + rng() * 0.085;
    dummy.position.set(lx, ly, lz);
    dummy.rotation.set((rng() - 0.5) * 0.6, rng() * Math.PI * 2, (rng() - 0.5) * 0.6);
    const sc = 0.82 + rng() * 0.35;
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    chilis.setMatrixAt(i, dummy.matrix);
    col.setHex(rng() > 0.3 ? 0xc91e17 : 0xa3140e);
    chilis.setColorAt(i, col);
  }
  chilis.instanceMatrix.needsUpdate = true;
  if (chilis.instanceColor) chilis.instanceColor.needsUpdate = true;
  chilis.computeBoundingSphere();
  vegGroup.add(chilis);

  // --- COMPARTMENT 3: AYAM KECAP (Back-Right: cx +0.55, cz -0.40, 1.04 x 0.78) ---
  const chkGroup = new THREE.Group();
  chkGroup.position.set(0.55, floorT, -0.40);
  box.add(chkGroup);

  // Glossy soy-sauce glaze pool on compartment floor under drumstick
  const poolGeo = trackGeo(new THREE.CircleGeometry(0.42, 24));
  poolGeo.rotateX(-Math.PI / 2);
  poolGeo.scale(1.1, 1, 0.72);
  const pool = new THREE.Mesh(poolGeo, mats.glazePoolMat);
  pool.position.set(-0.02, 0.008, 0.02);
  chkGroup.add(pool);

  const drumstick = buildDrumstick(30 + variation * 17, mats, trackGeo);
  drumstick.position.set(-0.06, 0.19, 0.02);
  drumstick.rotation.set(0.08, -0.46 + (rng() - 0.5) * 0.28, 0.12);
  const dsScale = 1.04 + (rng() - 0.5) * 0.06;
  drumstick.scale.setScalar(dsScale);
  chkGroup.add(drumstick);

  // --- COMPARTMENT 4: TAHU GORENG (Front-Mid-Right: cx +0.26, cz +0.425, 0.50 x 0.72) ---
  const tofuGroup = new THREE.Group();
  tofuGroup.position.set(0.26, floorT, 0.425);
  box.add(tofuGroup);

  const tofu1 = buildTofuCube(0.32, 0.24, 0.30, 70 + variation, mats.tofuTopMat, mats.tofuPaleMat, trackGeo);
  tofu1.position.set(-0.02, 0.125, -0.14);
  tofu1.rotation.set(0.04, 0.22 + (rng() - 0.5) * 0.25, -0.05);
  tofuGroup.add(tofu1);

  const tofu2 = buildTofuCube(0.31, 0.23, 0.29, 95 + variation, mats.tofuTopMat, mats.tofuPaleMat, trackGeo);
  tofu2.position.set(0.03, 0.155, 0.16);
  tofu2.rotation.set(-0.24, -0.28 + (rng() - 0.5) * 0.25, 0.12);
  tofuGroup.add(tofu2);

  // --- COMPARTMENT 5: TEMPE GORENG (Front-Right: cx +0.83, cz +0.425, 0.50 x 0.72) ---
  const tempeGroup = new THREE.Group();
  tempeGroup.position.set(0.83, floorT, 0.425);
  box.add(tempeGroup);

  const tempe1 = buildTempeSlice(0.42, 0.066, 0.30, 120 + variation, mats.tempeMat, trackGeo);
  tempe1.position.set(-0.01, 0.075, -0.13);
  tempe1.rotation.set(0.32, 0.20 + (rng() - 0.5) * 0.2, 0.10);
  tempeGroup.add(tempe1);

  const tempe2 = buildTempeSlice(0.41, 0.064, 0.29, 145 + variation, mats.tempeMat, trackGeo);
  tempe2.position.set(0.02, 0.145, 0.12);
  tempe2.rotation.set(0.46, -0.16 + (rng() - 0.5) * 0.2, -0.12);
  tempeGroup.add(tempe2);
  } // end if (includeFood)

  // --- HINGED PAPERBOARD LID (closed by default, pivots along back rim) ---
  const lidW = W + 0.16;
  const lidD = D + 0.16;
  const lidWallH = 0.175;
  const lidThick = 0.046;
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, H + 0.012, -D / 2);
  box.add(lidPivot);

  // Per-box colored lid material when requested so groups can transition colors cleanly
  const lidMat =
    lidColor !== undefined
      ? (() => {
          const m = new THREE.MeshPhysicalMaterial({
            color: lidColor,
            bumpMap: mats.boxMat.bumpMap,
            bumpScale: 0.008,
            roughness: 0.72,
            metalness: 0,
            envMapIntensity: 0.35,
          });
          assets.materials.push(m);
          return m;
        })()
      : mats.boxMat;

  // Back hinge flap dropping down slightly to join tray rim cleanly
  addRoundedBoxPart(lidPivot, lidW, lidWallH, lidThick, 0, lidWallH / 2, 0.004, lidMat, trackGeo);
  // Lid top cover sitting high enough to clear the overfilled rice & drumstick
  addRoundedBoxPart(lidPivot, lidW, lidThick, lidD, 0, lidWallH + lidThick / 2, lidD / 2 - 0.02, lidMat, trackGeo);
  // Front skirt wrapping over front tray flange
  addRoundedBoxPart(lidPivot, lidW, lidWallH, lidThick, 0, lidWallH / 2, lidD - 0.04, lidMat, trackGeo);
  // Left & right side skirts
  addRoundedBoxPart(lidPivot, lidThick, lidWallH, lidD - 0.04, -lidW / 2 + lidThick / 2, lidWallH / 2, lidD / 2 - 0.02, lidMat, trackGeo);
  addRoundedBoxPart(lidPivot, lidThick, lidWallH, lidD - 0.04, lidW / 2 - lidThick / 2, lidWallH / 2, lidD / 2 - 0.02, lidMat, trackGeo);

  // Small front lift tab so lid clearly invites clicking/opening
  addRoundedBoxPart(lidPivot, 0.44, 0.024, 0.14, 0, lidWallH - 0.155, lidD + 0.03, lidMat, trackGeo);

  if (includeLabel) {
    // Single printed label centered on top of lid (canvas texture, zero external assets)
    const [lblC, lblCtx] = makeCanvas(560, 340);
    lblCtx.fillStyle = '#FBFBF7';
    lblCtx.fillRect(0, 0, 560, 340);
    lblCtx.fillStyle = '#007E5D';
    lblCtx.fillRect(0, 0, 560, 44);
    lblCtx.fillStyle = '#F8C828';
    lblCtx.fillRect(0, 44, 560, 12);
    lblCtx.strokeStyle = '#14211C';
    lblCtx.lineWidth = 8;
    lblCtx.strokeRect(4, 4, 552, 332);

    lblCtx.fillStyle = '#14211C';
    lblCtx.font = '700 48px Georgia, serif';
    lblCtx.fillText('Dapurata', 36, 122);
    lblCtx.fillStyle = '#56615B';
    lblCtx.font = '600 26px system-ui, sans-serif';
    lblCtx.fillText('Batch P014-A', 36, 168);
    lblCtx.fillStyle = '#14211C';
    lblCtx.font = '700 30px system-ui, sans-serif';
    lblCtx.fillText('Dapur Ani', 36, 212);

    lblCtx.fillStyle = '#14211C';
    lblCtx.fillRect(36, 238, 488, 62);
    lblCtx.fillStyle = '#F8C828';
    lblCtx.font = '700 28px system-ui, sans-serif';
    lblCtx.fillText('Makan sebelum 18.45', 60, 279);

    const labelTex = new THREE.CanvasTexture(lblC);
    labelTex.colorSpace = THREE.SRGBColorSpace;
    labelTex.anisotropy = 4;
    labelTex.needsUpdate = true;
    assets.textures.push(labelTex);

    const labelMat = new THREE.MeshPhysicalMaterial({
      map: labelTex,
      roughness: 0.72,
      metalness: 0,
      envMapIntensity: 0.35,
    });
    assets.materials.push(labelMat);

    const labelGeo = trackGeo(new THREE.PlaneGeometry(1.64, 0.99));
    labelGeo.rotateX(-Math.PI / 2);
    const labelMesh = new THREE.Mesh(labelGeo, labelMat);
    labelMesh.position.set(0, lidWallH + lidThick + 0.003, lidD / 2 - 0.02);
    labelMesh.receiveShadow = true;
    lidPivot.add(labelMesh);
  }

  // Subtle green paper seal strip draping over front lip on hero cream box
  if (lidColor === undefined) {
    const sealGeo = trackGeo(new THREE.BoxGeometry(0.32, 0.17, 0.012));
    const sealMat = new THREE.MeshPhysicalMaterial({
      color: 0x007e5d,
      roughness: 0.76,
      metalness: 0,
      envMapIntensity: 0.35,
    });
    assets.materials.push(sealMat);
    const sealMesh = new THREE.Mesh(sealGeo, sealMat);
    sealMesh.position.set(0, lidWallH - 0.08, lidD - 0.014);
    sealMesh.castShadow = true;
    lidPivot.add(sealMesh);
  }

  box.userData.lidPivot = lidPivot;
  box.userData.lidMaterial = lidMat;
  return box;
}

/**
 * Procedural digital probe food thermometer.
 * Local origin (0, 0, 0) is at the sharp steel tip so it inserts cleanly into the chicken drumstick.
 */
export function buildFoodThermometer(assets: FoodAssets): THREE.Group {
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    assets.geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    assets.materials.push(m);
    return m;
  };

  const grp = new THREE.Group();

  const steelMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xdce2e0,
      metalness: 0.92,
      roughness: 0.22,
      envMapIntensity: 1.0,
    }),
  );
  const bodyMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x14211c,
      metalness: 0.12,
      roughness: 0.42,
      clearcoat: 0.35,
      clearcoatRoughness: 0.3,
    }),
  );
  const bezelMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xb3261e,
      metalness: 0.05,
      roughness: 0.48,
    }),
  );

  // Sharp tapered probe tip + shaft
  const tipGeo = trackGeo(new THREE.ConeGeometry(0.02, 0.12, 16));
  tipGeo.rotateX(Math.PI);
  const tip = new THREE.Mesh(tipGeo, steelMat);
  tip.position.set(0, 0.06, 0);
  grp.add(tip);

  const shaftGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.02, 0.72, 16));
  const shaft = new THREE.Mesh(shaftGeo, steelMat);
  shaft.position.set(0, 0.48, 0);
  shaft.castShadow = true;
  grp.add(shaft);

  // Guard collar where probe meets digital housing
  const collarGeo = trackGeo(new THREE.CylinderGeometry(0.095, 0.065, 0.1, 20));
  const collar = new THREE.Mesh(collarGeo, bezelMat);
  collar.position.set(0, 0.87, 0);
  collar.castShadow = true;
  grp.add(collar);

  // Ergonomic dark digital head housing
  const headGeo = trackGeo(new THREE.BoxGeometry(0.68, 0.42, 0.15));
  const head = new THREE.Mesh(headGeo, bodyMat);
  head.position.set(0, 1.12, 0);
  head.castShadow = true;
  grp.add(head);

  // Red warning frame around the LCD readout
  const frameGeo = trackGeo(new THREE.BoxGeometry(0.72, 0.46, 0.11));
  const frame = new THREE.Mesh(frameGeo, bezelMat);
  frame.position.set(0, 1.12, -0.025);
  grp.add(frame);

  // High-contrast canvas LCD readout showing "62°C"
  const [lcdC, lcdCtx] = makeCanvas(512, 296);
  lcdCtx.fillStyle = '#FBFBF7';
  lcdCtx.fillRect(0, 0, 512, 296);
  lcdCtx.fillStyle = '#B3261E';
  lcdCtx.fillRect(0, 0, 512, 74);
  lcdCtx.fillStyle = '#FFFFFF';
  lcdCtx.textAlign = 'center';
  lcdCtx.font = '700 38px system-ui, sans-serif';
  lcdCtx.fillText('BELUM MATANG', 256, 51);
  lcdCtx.fillStyle = '#B3261E';
  lcdCtx.font = '700 132px Georgia, serif';
  lcdCtx.fillText('62°C', 256, 206);
  lcdCtx.fillStyle = '#14211C';
  lcdCtx.font = '700 34px system-ui, sans-serif';
  lcdCtx.fillText('Batas aman 70°C', 256, 266);

  const lcdTex = new THREE.CanvasTexture(lcdC);
  lcdTex.colorSpace = THREE.SRGBColorSpace;
  lcdTex.anisotropy = 4;
  lcdTex.needsUpdate = true;
  assets.textures.push(lcdTex);

  const lcdMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: lcdTex,
    }),
  );

  // Place screen on front face (+Z) and back face (-Z) so it is always sharp
  const lcdGeo = trackGeo(new THREE.PlaneGeometry(0.60, 0.34));
  const lcdFront = new THREE.Mesh(lcdGeo, lcdMat);
  lcdFront.position.set(0, 1.12, 0.078);
  grp.add(lcdFront);

  const lcdBack = new THREE.Mesh(lcdGeo, lcdMat);
  lcdBack.rotation.y = Math.PI;
  lcdBack.position.set(0, 1.12, -0.083);
  grp.add(lcdBack);

  // Slight hanging ring accent on top
  const capGeo = trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 16));
  const cap = new THREE.Mesh(capGeo, bodyMat);
  cap.position.set(0, 1.35, 0);
  grp.add(cap);

  return grp;
}

