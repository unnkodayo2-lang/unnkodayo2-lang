import type { CornerDamage, SoftNode, VehicleSpec } from './types';

/**
 * 15-node (3x5) elastoplastic body deformation grid.
 * Columns: left (-hw), center (0), right (+hw)
 * Rows: front (-hl) -> rear (+hl)
 */
export function createSoftGrid(spec: VehicleSpec): SoftNode[] {
  const nodes: SoftNode[] = [];
  const hw = spec.width * 0.5;
  const hl = spec.length * 0.5;
  for (let r = 0; r < 5; r++) {
    const rz = -hl + (r / 4) * spec.length;
    for (let c = 0; c < 3; c++) {
      const rx = -hw + (c / 2) * spec.width;
      nodes.push({
        ox: rx,
        oz: rz,
        rx,
        rz,
        x: rx,
        z: rz,
        vx: 0,
        vz: 0,
        buckle: 0,
        stress: 0,
      });
    }
  }
  return nodes;
}

export function sampleSoftDeform(
  grid: SoftNode[],
  spec: VehicleSpec,
  lx: number,
  lz: number,
): { dx: number; dz: number; dy: number; stress: number } {
  const hw = Math.max(0.01, spec.width * 0.5);
  const hl = Math.max(0.01, spec.length * 0.5);
  const u = Math.max(0, Math.min(2, ((lx + hw) / (hw * 2)) * 2));
  const v = Math.max(0, Math.min(4, ((lz + hl) / (hl * 2)) * 4));
  const c0 = Math.min(1, Math.floor(u));
  const r0 = Math.min(3, Math.floor(v));
  const fu = u - c0;
  const fv = v - r0;
  const n00 = grid[r0 * 3 + c0];
  const n10 = grid[r0 * 3 + c0 + 1];
  const n01 = grid[(r0 + 1) * 3 + c0];
  const n11 = grid[(r0 + 1) * 3 + c0 + 1];
  const bilerp = (a: number, b: number, c: number, d: number) =>
    (a * (1 - fu) + b * fu) * (1 - fv) + (c * (1 - fu) + d * fu) * fv;

  return {
    dx: bilerp(n00.x - n00.ox, n10.x - n10.ox, n01.x - n01.ox, n11.x - n11.ox),
    dz: bilerp(n00.z - n00.oz, n10.z - n10.oz, n01.z - n01.oz, n11.z - n11.oz),
    dy: bilerp(n00.buckle, n10.buckle, n01.buckle, n11.buckle),
    stress: bilerp(n00.stress, n10.stress, n01.stress, n11.stress),
  };
}

/**
 * Applies a localized impulse to the soft-body grid.
 * Cabin rows (rows 1..3) are slightly stiffer than crumple zones (front row 0 & rear row 4)
 * for physically believable automotive crash behavior.
 */
export function applySoftImpact(
  grid: SoftNode[],
  spec: VehicleSpec,
  localHitX: number,
  localHitZ: number,
  localImpX: number,
  localImpZ: number,
  stiffness: number,
): { maxNodeStress: number } {
  const effStiff = Math.max(0.1, Math.min(2.0, stiffness));
  const deformGain = 1.0 / (0.26 + effStiff * 1.12);
  const maxCrushX = spec.width * 0.44;
  const maxCrushZ = spec.length * 0.36;
  const radius = Math.max(spec.width * 0.92, spec.length * 0.4);
  let maxNodeStress = 0;

  for (let i = 0; i < grid.length; i++) {
    const n = grid[i];
    const row = Math.floor(i / 3);
    // Crumple zones (front/rear bumpers & hood/trunk) crush more easily than reinforced passenger cell
    const zoneFactor = row === 0 || row === 4 ? 1.25 : row === 2 ? 0.62 : 0.92;

    const dx = n.ox - localHitX;
    const dz = n.oz - localHitZ;
    const dist = Math.hypot(dx, dz);
    if (dist > radius) continue;

    const falloff = Math.pow(1 - dist / radius, 1.3);
    const scale = falloff * deformGain * zoneFactor * 0.082;
    const pushX = localImpX * scale;
    const pushZ = localImpZ * scale;

    n.vx += pushX * 10.5;
    n.vz += pushZ * 10.5;

    // Elastoplastic permanent set
    const plasticFactor = effStiff <= 0.35 ? 0.94 : 0.76;
    n.rx += pushX * plasticFactor;
    n.rz += pushZ * plasticFactor;

    // Outward bulge (Poisson effect) perpendicular to frontal/rear crush
    if (Math.abs(localImpZ) > Math.abs(localImpX) * 0.7) {
      const col = i % 3;
      if (col !== 1) {
        const sideSign = col === 0 ? -1 : 1;
        n.rx += sideSign * Math.abs(pushZ) * 0.24;
      }
    }

    const dRx = n.rx - n.ox;
    const dRz = n.rz - n.oz;
    if (Math.abs(dRx) > maxCrushX) n.rx = n.ox + Math.sign(dRx) * maxCrushX;
    if (Math.abs(dRz) > maxCrushZ) n.rz = n.oz + Math.sign(dRz) * maxCrushZ;

    const crushMag = Math.hypot(n.rx - n.ox, n.rz - n.oz);
    n.buckle = Math.min(spec.height * 0.3, crushMag * 0.42);
    n.stress = Math.min(1, n.stress + falloff * deformGain * 0.42);
    if (n.stress > maxNodeStress) maxNodeStress = n.stress;
  }

  return { maxNodeStress };
}

export function stepSoftGrid(grid: SoftNode[], dt: number, stiffness: number): number {
  const k = 30 + stiffness * 78;
  const damp = Math.exp(-(7.0 + stiffness * 2.6) * dt);
  let maxMotion = 0;
  for (let i = 0; i < grid.length; i++) {
    const n = grid[i];
    const fx = (n.rx - n.x) * k;
    const fz = (n.rz - n.z) * k;
    n.vx = (n.vx + fx * dt) * damp;
    n.vz = (n.vz + fz * dt) * damp;
    const dx = n.vx * dt;
    const dz = n.vz * dt;
    n.x += dx;
    n.z += dz;
    const m = Math.abs(dx) + Math.abs(dz);
    if (m > maxMotion) maxMotion = m;
  }
  return maxMotion;
}

export function computeGridDamage(grid: SoftNode[], spec: VehicleSpec): number {
  let sum = 0;
  const norm = Math.max(0.5, spec.width * 0.16);
  for (let i = 0; i < grid.length; i++) {
    sum += Math.hypot(grid[i].rx - grid[i].ox, grid[i].rz - grid[i].oz) / norm;
  }
  return Math.min(100, (sum / grid.length) * 58);
}

export function computeCornerDamage(grid: SoftNode[], spec: VehicleSpec): CornerDamage {
  const norm = Math.max(0.35, spec.width * 0.24);
  const dmg = (idxA: number, idxB: number) => {
    const a = grid[idxA];
    const b = grid[idxB];
    const d =
      (Math.hypot(a.rx - a.ox, a.rz - a.oz) + Math.hypot(b.rx - b.ox, b.rz - b.oz)) * 0.5;
    return Math.min(1, d / norm);
  };
  return {
    fl: dmg(0, 3),
    fr: dmg(2, 5),
    rl: dmg(9, 12),
    rr: dmg(11, 14),
  };
}
