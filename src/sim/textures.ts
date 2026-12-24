import * as THREE from 'three';
import type { RoadSurfaceKey, TimeOfDayKey } from './types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeColorTex(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  aniso = 8,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = aniso;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function finalizeDataTex(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  aniso = 4,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = aniso;
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

export interface RoadTextureSet {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
}

export function createRoadTextures(mode: RoadSurfaceKey, aniso: number): RoadTextureSet {
  const size = 512;
  const [ac, actx] = makeCanvas(size, size);
  const [bc, bctx] = makeCanvas(size, size);
  const [rc, rctx] = makeCanvas(size, size);

  const baseColor = mode === 'ice' ? '#3a4f66' : mode === 'wet' ? '#1c2129' : '#32373e';
  actx.fillStyle = baseColor;
  actx.fillRect(0, 0, size, size);

  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, size, size);

  // Base roughness values (brighter = rougher)
  rctx.fillStyle = mode === 'ice' ? '#606060' : mode === 'wet' ? '#929292' : '#d8d8d8';
  rctx.fillRect(0, 0, size, size);

  // Deterministic pseudo-random helper
  let seed = mode === 'ice' ? 401 : mode === 'wet' ? 202 : 101;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Multi-scale mineral aggregate grain across albedo & bump
  for (let i = 0; i < 22000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const sz = rand() < 0.78 ? 1.5 : rand() < 0.96 ? 2.5 : 3.5;
    if (mode === 'ice') {
      const v = 130 + rand() * 85;
      actx.fillStyle = `rgba(${v - 18},${v},${v + 24},${0.08 + rand() * 0.08})`;
    } else {
      const v = mode === 'wet' ? 22 + rand() * 44 : 36 + rand() * 58;
      actx.fillStyle = `rgba(${v},${v + 1},${v + 3},${0.22 + rand() * 0.28})`;
    }
    actx.fillRect(x, y, sz, sz);

    const bv = Math.floor(85 + rand() * 90);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, sz, sz);
  }

  // Subtle longitudinal tire wear polishing across the 3 lanes
  const rutPositions = [0.16, 0.24, 0.46, 0.54, 0.76, 0.84];
  rutPositions.forEach((p) => {
    const cx = p * size;
    const grad = actx.createLinearGradient(cx - 24, 0, cx + 24, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(
      0.5,
      mode === 'ice' ? 'rgba(210,238,255,0.16)' : 'rgba(8,10,14,0.28)',
    );
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    actx.fillStyle = grad;
    actx.fillRect(cx - 24, 0, 48, size);

    // Tire ruts are noticeably smoother (darker in roughness map)
    const rg = rctx.createLinearGradient(cx - 26, 0, cx + 26, 0);
    rg.addColorStop(0, 'rgba(0,0,0,0)');
    rg.addColorStop(0.5, mode === 'dry' ? 'rgba(130,130,130,0.45)' : 'rgba(30,30,30,0.65)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    rctx.fillStyle = rg;
    rctx.fillRect(cx - 26, 0, 52, size);
  });

  // Tar-sealed longitudinal cracks
  actx.strokeStyle = mode === 'ice' ? 'rgba(215,240,255,0.22)' : 'rgba(12,14,18,0.34)';
  actx.lineWidth = 1.4;
  for (let i = 0; i < 6; i++) {
    let cx = rand() * size;
    let cy = 0;
    actx.beginPath();
    actx.moveTo(cx, cy);
    while (cy < size) {
      cy += 24 + rand() * 26;
      cx += (rand() - 0.5) * 10;
      actx.lineTo(cx, cy);
    }
    actx.stroke();
  }

  // Wet puddles (glossy mirror pockets)
  if (mode === 'wet') {
    for (let i = 0; i < 20; i++) {
      const gx = rand() * size;
      const gy = rand() * size;
      const rx = 28 + rand() * 68;
      const ry = 46 + rand() * 98;
      const pGrad = rctx.createRadialGradient(gx, gy, 4, gx, gy, Math.max(rx, ry));
      pGrad.addColorStop(0, 'rgba(14,14,14,0.95)');
      pGrad.addColorStop(0.65, 'rgba(40,40,40,0.65)');
      pGrad.addColorStop(1, 'rgba(40,40,40,0)');
      rctx.fillStyle = pGrad;
      rctx.beginPath();
      rctx.ellipse(gx, gy, rx, ry, 0, 0, Math.PI * 2);
      rctx.fill();

      const dGrad = actx.createRadialGradient(gx, gy, 4, gx, gy, Math.max(rx, ry));
      dGrad.addColorStop(0, 'rgba(8,12,20,0.35)');
      dGrad.addColorStop(1, 'rgba(8,12,20,0)');
      actx.fillStyle = dGrad;
      actx.beginPath();
      actx.ellipse(gx, gy, rx, ry, 0, 0, Math.PI * 2);
      actx.fill();
    }
  }

  // Frozen ice patches
  if (mode === 'ice') {
    for (let i = 0; i < 24; i++) {
      const gx = rand() * size;
      const gy = rand() * size;
      const r = 34 + rand() * 82;
      const grad = actx.createRadialGradient(gx, gy, 6, gx, gy, r);
      grad.addColorStop(0, 'rgba(218, 243, 255, 0.5)');
      grad.addColorStop(0.6, 'rgba(130, 192, 236, 0.22)');
      grad.addColorStop(1, 'rgba(130, 192, 236, 0)');
      actx.fillStyle = grad;
      actx.beginPath();
      actx.arc(gx, gy, r, 0, Math.PI * 2);
      actx.fill();

      const rg = rctx.createRadialGradient(gx, gy, 4, gx, gy, r);
      rg.addColorStop(0, 'rgba(18,18,18,0.92)');
      rg.addColorStop(1, 'rgba(18,18,18,0)');
      rctx.fillStyle = rg;
      rctx.beginPath();
      rctx.arc(gx, gy, r, 0, Math.PI * 2);
      rctx.fill();
    }
  }

  return {
    albedo: finalizeColorTex(ac, 1, 1, aniso),
    bump: finalizeDataTex(bc, 1, 1, Math.min(4, aniso)),
    roughness: finalizeDataTex(rc, 1, 1, Math.min(4, aniso)),
  };
}

export function createGrassTextures(aniso: number): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const [ac, actx] = makeCanvas(256, 256);
  const [bc, bctx] = makeCanvas(256, 256);
  actx.fillStyle = '#36522e';
  actx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#787878';
  bctx.fillRect(0, 0, 256, 256);
  let seed = 777;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 6500; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = Math.floor(42 + rand() * 34);
    const g = Math.floor(68 + rand() * 44);
    const b = Math.floor(34 + rand() * 22);
    actx.fillStyle = `rgb(${r},${g},${b})`;
    actx.fillRect(x, y, 2 + rand() * 2, 2 + rand() * 3);
    const bv = Math.floor(70 + rand() * 110);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, 2, 3);
  }
  return {
    albedo: finalizeColorTex(ac, 140, 240, aniso),
    bump: finalizeDataTex(bc, 140, 240, 2),
  };
}

export function createSoundWallTexture(aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#a8b0ba';
  ctx.fillRect(0, 0, 256, 256);
  // Horizontal acoustic louver lines
  for (let y = 0; y < 256; y += 16) {
    ctx.fillStyle = '#8b95a2';
    ctx.fillRect(0, y, 256, 3);
    ctx.fillStyle = '#c4cbd4';
    ctx.fillRect(0, y + 3, 256, 2);
  }
  // Vertical H-beam seam
  ctx.fillStyle = '#687382';
  ctx.fillRect(0, 0, 12, 256);
  ctx.fillRect(244, 0, 12, 256);
  return finalizeColorTex(c, 1, 1, aniso);
}

export function createGuardrailTexture(aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 64);
  const g = ctx.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0.0, '#d8dde5');
  g.addColorStop(0.22, '#96a1b0');
  g.addColorStop(0.45, '#f0f3f7');
  g.addColorStop(0.55, '#8a95a5');
  g.addColorStop(0.78, '#cfd6df');
  g.addColorStop(1.0, '#6e7989');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 64);
  // Bolt dots
  ctx.fillStyle = '#5b6573';
  [32, 128, 224].forEach((bx) => {
    ctx.fillRect(bx - 2, 14, 4, 4);
    ctx.fillRect(bx - 2, 46, 4, 4);
  });
  return finalizeColorTex(c, 1, 1, aniso);
}

export function createBuildingFacadeTexture(nightMode: boolean, seedIdx: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 512);
  const baseTones = ['#6b7785', '#5a6573', '#7a828c', '#4b5563', '#8c887e'];
  ctx.fillStyle = nightMode ? '#1a2230' : baseTones[seedIdx % baseTones.length];
  ctx.fillRect(0, 0, 256, 512);

  let s = 919 + seedIdx * 173;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  const cols = 6;
  const rows = 14;
  const cw = 256 / cols;
  const ch = 512 / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const lit = nightMode ? rand() < 0.48 : false;
      if (lit) {
        ctx.fillStyle = rand() < 0.65 ? '#fde68a' : '#bae6fd';
      } else {
        ctx.fillStyle = nightMode ? '#0f172a' : rand() < 0.3 ? '#3b4e63' : '#283648';
      }
      ctx.fillRect(col * cw + 6, r * ch + 6, cw - 12, ch - 12);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const grad = ctx.createRadialGradient(128, 128, 28, 128, 128, 122);
  grad.addColorStop(0.0, 'rgba(0,0,0,0.72)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.44)');
  grad.addColorStop(0.82, 'rgba(0,0,0,0.14)');
  grad.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSkyDomeTexture(timeOfDay: TimeOfDayKey): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 512);
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  if (timeOfDay === 'day') {
    g.addColorStop(0.0, '#1e4ea1');
    g.addColorStop(0.24, '#3d7ec8');
    g.addColorStop(0.41, '#84b8ea');
    g.addColorStop(0.495, '#d6e9f8');
    g.addColorStop(0.525, '#c2d4d8');
    g.addColorStop(1.0, '#2e462d');
  } else if (timeOfDay === 'evening') {
    g.addColorStop(0.0, '#141a38');
    g.addColorStop(0.22, '#3c2a54');
    g.addColorStop(0.39, '#9f4149');
    g.addColorStop(0.47, '#ea7f46');
    g.addColorStop(0.51, '#fbd09c');
    g.addColorStop(0.56, '#56332f');
    g.addColorStop(1.0, '#151c17');
  } else {
    g.addColorStop(0.0, '#020612');
    g.addColorStop(0.34, '#081226');
    g.addColorStop(0.48, '#172844');
    g.addColorStop(0.52, '#0e1726');
    g.addColorStop(1.0, '#050a12');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1024, 512);

  let seed = 313;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  if (timeOfDay === 'day') {
    // Soft wispy layered cumulus banks along the mid-horizon
    for (let i = 0; i < 65; i++) {
      const cx = rand() * 1024;
      const cy = 148 + rand() * 88;
      const rx = 24 + rand() * 72;
      const ry = 5 + rand() * 14;
      const cg = ctx.createRadialGradient(cx, cy - 2, 2, cx, cy, rx);
      cg.addColorStop(0, 'rgba(255,255,255,0.42)');
      cg.addColorStop(0.5, 'rgba(235,244,252,0.18)');
      cg.addColorStop(1, 'rgba(235,244,252,0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const sg = ctx.createRadialGradient(710, 152, 4, 710, 152, 118);
    sg.addColorStop(0, 'rgba(255,253,240,0.95)');
    sg.addColorStop(0.16, 'rgba(254,243,199,0.58)');
    sg.addColorStop(1, 'rgba(254,243,199,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(580, 30, 260, 260);
  } else if (timeOfDay === 'evening') {
    for (let i = 0; i < 36; i++) {
      const cx = rand() * 1024;
      const cy = 160 + rand() * 68;
      const rx = 38 + rand() * 86;
      const ry = 4 + rand() * 9;
      const cg = ctx.createRadialGradient(cx, cy, 2, cx, cy, rx);
      cg.addColorStop(0, 'rgba(254,215,170,0.34)');
      cg.addColorStop(1, 'rgba(194,65,12,0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const sg = ctx.createRadialGradient(700, 232, 8, 700, 232, 140);
    sg.addColorStop(0, 'rgba(255,248,220,0.98)');
    sg.addColorStop(0.24, 'rgba(251,146,60,0.72)');
    sg.addColorStop(1, 'rgba(194,65,12,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(550, 90, 300, 300);
  } else {
    for (let i = 0; i < 280; i++) {
      const a = 0.2 + rand() * 0.75;
      ctx.fillStyle = `rgba(241,245,249,${a})`;
      const s = rand() < 0.85 ? 1.3 : 2.1;
      ctx.fillRect(rand() * 1024, rand() * 230, s, s);
    }
    // Distant city glow band at horizon
    const hg = ctx.createLinearGradient(0, 224, 0, 260);
    hg.addColorStop(0, 'rgba(56,110,170,0)');
    hg.addColorStop(0.6, 'rgba(245,158,66,0.12)');
    hg.addColorStop(1, 'rgba(15,23,42,0)');
    ctx.fillStyle = hg;
    ctx.fillRect(0, 224, 1024, 36);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createLeatherTex(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#181c23';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5500; i++) {
    const v = 18 + Math.random() * 20;
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  return finalizeColorTex(c, 4, 4, 4);
}

export function createGrilleTex(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 128);
  ctx.fillStyle = '#070a0f';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 3;
  for (let y = 0; y < 128; y += 14) {
    for (let x = 0; x < 256; x += 22) {
      const ox = (Math.floor(y / 14) % 2) * 11;
      ctx.beginPath();
      ctx.moveTo(x + ox, y + 7);
      ctx.lineTo(x + ox + 11, y);
      ctx.lineTo(x + ox + 22, y + 7);
      ctx.lineTo(x + ox + 11, y + 14);
      ctx.closePath();
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPlateTex(cls: string, numStr: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 128);
  const isKei = cls === '軽自動車';
  const isGreen = cls === '大型車' || cls === '特大車';
  ctx.fillStyle = isKei ? '#facc15' : isGreen ? '#14532d' : '#f8fafc';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = isGreen ? '#f8fafc' : '#1e293b';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 120);
  ctx.fillStyle = isGreen ? '#f8fafc' : isKei ? '#0f172a' : '#14532d';
  ctx.textAlign = 'center';
  ctx.font = 'bold 28px "Noto Sans JP", sans-serif';
  ctx.fillText(isKei ? '習志野 580' : isGreen ? '習志野 200' : '習志野 330', 128, 38);
  ctx.font = '900 58px "JetBrains Mono", monospace';
  ctx.fillText(numStr, 140, 100);
  ctx.font = 'bold 34px "Noto Sans JP", sans-serif';
  ctx.fillText(isKei ? 'あ' : 'さ', 36, 96);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createLedInfoBoardTex(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 256);
  ctx.fillStyle = '#12161d';
  ctx.fillRect(0, 0, 1024, 256);
  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let y = 0; y < 256; y += 8) ctx.fillRect(0, y, 1024, 1);

  ctx.fillStyle = '#f97316';
  ctx.fillRect(18, 46, 14, 72);
  const carCols = ['#ef4444', '#facc15', '#38bdf8', '#22c55e'];
  carCols.forEach((col, i) => {
    const bx = 62 + (3 - i) * 14;
    const by = 40 + i * 24;
    ctx.fillStyle = col;
    ctx.fillRect(bx, by, 44, 30);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(bx + 7, by + 6, 30, 11);
  });

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#16a34a';
  ctx.fillRect(160, 44, 46, 52);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 36px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('3', 183, 72);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 42px "Noto Sans JP", sans-serif';
  ctx.fillText('東京方面 －', 216, 72);
  ctx.fillStyle = '#16a34a';
  ctx.fillRect(462, 44, 46, 52);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 36px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('3', 485, 72);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 42px "Noto Sans JP", sans-serif';
  ctx.fillText('大橋JCT', 518, 72);
  ctx.fillStyle = '#fb923c';
  ctx.fillText('渋滞', 694, 72);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 44px "JetBrains Mono", monospace';
  ctx.fillText('13km  60分', 784, 72);

  ctx.fillStyle = '#16a34a';
  ctx.fillRect(160, 146, 46, 52);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 34px "Noto Sans JP", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('東', 183, 174);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 40px "Noto Sans JP", sans-serif';
  ctx.fillText('横浜青葉 － 海老名JCT', 216, 174);
  ctx.fillStyle = '#ef4444';
  ctx.fillText('事故渋滞', 636, 174);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 42px "JetBrains Mono", monospace';
  ctx.fillText('7km 25分', 806, 174);
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.moveTo(986, 198);
  ctx.lineTo(1004, 146);
  ctx.lineTo(1004, 198);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createNexcoPlateTex(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 192);
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, 0, 512, 192);
  ctx.fillStyle = '#334155';
  ctx.font = '900 54px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('NEXCO', 42, 118);
  ctx.fillStyle = '#475569';
  ctx.font = 'bold 26px "Noto Sans JP", sans-serif';
  ctx.fillText('高速道路', 48, 158);
  ctx.beginPath();
  ctx.moveTo(280, 32);
  ctx.lineTo(356, 168);
  ctx.lineTo(462, 32);
  ctx.lineTo(388, 32);
  ctx.lineTo(356, 108);
  ctx.lineTo(322, 32);
  ctx.closePath();
  const og = ctx.createLinearGradient(280, 32, 462, 168);
  og.addColorStop(0, '#ea580c');
  og.addColorStop(0.55, '#f97316');
  og.addColorStop(1, '#1e3a8a');
  ctx.fillStyle = og;
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createEtcBlueRoadTex(aniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 1024);
  ctx.fillStyle = '#2d8fd5';
  ctx.fillRect(0, 0, 512, 1024);
  for (let i = 0; i < 12000; i++) {
    ctx.fillStyle =
      Math.random() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(12,74,110,0.12)';
    ctx.fillRect(Math.random() * 512, Math.random() * 1024, 2, 2);
  }
  ctx.strokeStyle = 'rgba(248,250,252,0.9)';
  ctx.lineWidth = 22;
  ctx.strokeRect(18, 0, 476, 1024);
  ctx.fillStyle = 'rgba(248,250,252,0.95)';
  ctx.fillRect(16, 120, 480, 28);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 94px "Noto Sans JP", sans-serif';
  ctx.fillText('一旦停止', 256, 260);
  ctx.font = '900 132px "JetBrains Mono", monospace';
  ctx.fillText('ETC', 256, 560);
  ctx.font = '900 116px "Noto Sans JP", sans-serif';
  ctx.fillText('専 用', 256, 770);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  return tex;
}

export function create20KmBoardTex(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 512);
  ctx.fillStyle = '#fed7aa';
  ctx.fillRect(0, 0, 256, 512);
  ctx.strokeStyle = '#ea580c';
  ctx.lineWidth = 20;
  ctx.strokeRect(10, 10, 236, 492);
  ctx.fillStyle = '#dc2626';
  ctx.textAlign = 'center';
  ctx.font = '900 128px "JetBrains Mono", monospace';
  ctx.fillText('20', 128, 175);
  ctx.font = '900 72px "JetBrains Mono", monospace';
  ctx.fillText('km', 128, 268);
  ctx.fillStyle = '#b91c1c';
  ctx.font = '900 84px "Noto Sans JP", sans-serif';
  ctx.fillText('以下', 128, 398);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createStopEtcSignTex(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 320);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 512, 165);
  ctx.fillStyle = '#5b21b6';
  ctx.fillRect(0, 165, 512, 155);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 504, 312);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#dc2626';
  ctx.font = '900 86px "Noto Sans JP", sans-serif';
  ctx.fillText('一旦停止', 256, 86);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 82px "Noto Sans JP", sans-serif';
  ctx.fillText('ETC専用', 256, 242);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createStopVerticalRedTex(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 512);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 256, 512);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 244, 500);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = '900 54px "Noto Sans JP", sans-serif';
  ['ゲ', 'ー', 'ト', '手', '前', 'で'].forEach((ch, i) => ctx.fillText(ch, 184, 72 + i * 66));
  ctx.font = '900 72px "Noto Sans JP", sans-serif';
  ['一', '旦', '停', '止'].forEach((ch, i) => ctx.fillText(ch, 86, 128 + i * 96));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createFareBoardTex(label: string, fee: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#1f2937';
  ctx.fillRect(18, 22, 220, 62);
  ctx.fillRect(18, 98, 220, 62);
  ctx.fillRect(18, 174, 220, 62);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fb923c';
  ctx.font = 'bold 34px "Noto Sans JP", sans-serif';
  ctx.fillText(label, 128, 54);
  ctx.fillStyle = '#facc15';
  ctx.font = 'bold 36px "JetBrains Mono", monospace';
  ctx.fillText(`¥${fee}`, 128, 130);
  ctx.fillStyle = '#4ade80';
  ctx.font = 'bold 32px "Noto Sans JP", sans-serif';
  ctx.fillText('徐行通過', 128, 206);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createZebraBarTex(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 64);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 512, 64);
  ctx.fillStyle = '#0f172a';
  for (let x = -32; x < 544; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + 28, 0);
    ctx.lineTo(x + 56, 0);
    ctx.lineTo(x + 28, 64);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSignTexture(
  bg: string,
  border: string,
  lines: Array<{ text: string; size?: number; y: number; x?: number; color?: string }>,
  width = 1024,
  height = 256,
  aniso = 8,
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(width, height);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = border;
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, width - 16, height - 16);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  lines.forEach((l) => {
    ctx.fillStyle = l.color || '#ffffff';
    ctx.font = `900 ${l.size || 56}px "Noto Sans JP", sans-serif`;
    ctx.fillText(l.text, l.x !== undefined ? l.x : width / 2, l.y);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  return tex;
}

export function createLaneNumberTexture(numStr: string, subStr: string, aniso = 8): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 512);
  ctx.clearRect(0, 0, 256, 512);
  ctx.fillStyle = 'rgba(244, 248, 252, 0.88)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 185px "JetBrains Mono", monospace';
  ctx.fillText(numStr, 128, 210);
  ctx.font = '900 54px "Noto Sans JP", sans-serif';
  ctx.fillText(subStr, 128, 368);
  ctx.beginPath();
  ctx.moveTo(128, 42);
  ctx.lineTo(186, 108);
  ctx.lineTo(150, 108);
  ctx.lineTo(150, 124);
  ctx.lineTo(106, 124);
  ctx.lineTo(106, 108);
  ctx.lineTo(70, 108);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  return tex;
}
