import type { VehicleSpec } from './types';

export interface RigidBody2D {
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  yawVel: number;
  mass: number;
  inertia: number;
  restitution: number;
}

export interface SATContact {
  overlap: number;
  nx: number; // points from A -> B
  nz: number;
  contactX: number;
  contactZ: number;
}

export interface CollisionImpulseResult {
  jNormal: number;
  jTangent: number;
  impAx: number;
  impAz: number;
  impBx: number;
  impBz: number;
  dYawVelA: number;
  dYawVelB: number;
  dvA: number;
  dvB: number;
  closingSpeed: number;
  tangentSpeed: number;
}

/** Realistic yaw moment of inertia for a rectangular prism vehicle: I = m * (w^2 + l^2) / 12 */
export function computeVehicleInertia(spec: VehicleSpec): number {
  return (spec.mass * (spec.width * spec.width + spec.length * spec.length)) / 12;
}

export function getCarAxes(yaw: number, hw: number, hl: number) {
  const fwdX = -Math.sin(yaw);
  const fwdZ = -Math.cos(yaw);
  const rX = Math.cos(yaw);
  const rZ = -Math.sin(yaw);
  return { fwdX, fwdZ, rX, rZ, hw, hl };
}

/** Finds the 4 world-space corners of an oriented vehicle box. */
export function getCarCorners(
  x: number,
  z: number,
  yaw: number,
  hw: number,
  hl: number,
): Array<{ x: number; z: number }> {
  const { fwdX, fwdZ, rX, rZ } = getCarAxes(yaw, hw, hl);
  return [
    { x: x + fwdX * hl - rX * hw, z: z + fwdZ * hl - rZ * hw }, // FL
    { x: x + fwdX * hl + rX * hw, z: z + fwdZ * hl + rZ * hw }, // FR
    { x: x - fwdX * hl + rX * hw, z: z - fwdZ * hl + rZ * hw }, // RR
    { x: x - fwdX * hl - rX * hw, z: z - fwdZ * hl - rZ * hw }, // RL
  ];
}

/** Support point on OBB farthest along direction (dx, dz). */
function supportPoint(
  x: number,
  z: number,
  a: ReturnType<typeof getCarAxes>,
  dx: number,
  dz: number,
): { x: number; z: number } {
  const sf = a.fwdX * dx + a.fwdZ * dz >= 0 ? a.hl : -a.hl;
  const sr = a.rX * dx + a.rZ * dz >= 0 ? a.hw : -a.hw;
  return {
    x: x + a.fwdX * sf + a.rX * sr,
    z: z + a.fwdZ * sf + a.rZ * sr,
  };
}

/** Full OBB-vs-OBB SAT test returning penetration normal AND estimated manifold contact point. */
export function testOBBOverlap(
  ax: number,
  az: number,
  aYaw: number,
  aW: number,
  aL: number,
  bx: number,
  bz: number,
  bYaw: number,
  bW: number,
  bL: number,
): SATContact | null {
  const a = getCarAxes(aYaw, aW * 0.5, aL * 0.5);
  const b = getCarAxes(bYaw, bW * 0.5, bL * 0.5);
  const dx = bx - ax;
  const dz = bz - az;
  const axes: Array<[number, number]> = [
    [a.rX, a.rZ],
    [a.fwdX, a.fwdZ],
    [b.rX, b.rZ],
    [b.fwdX, b.fwdZ],
  ];

  let minOverlap = Infinity;
  let bestNx = 0;
  let bestNz = 0;
  let refIsA = true;

  for (let i = 0; i < 4; i++) {
    const ux = axes[i][0];
    const uz = axes[i][1];
    const dist = Math.abs(dx * ux + dz * uz);
    const ra = a.hw * Math.abs(a.rX * ux + a.rZ * uz) + a.hl * Math.abs(a.fwdX * ux + a.fwdZ * uz);
    const rb = b.hw * Math.abs(b.rX * ux + b.rZ * uz) + b.hl * Math.abs(b.fwdX * ux + b.fwdZ * uz);
    const overlap = ra + rb - dist;
    if (overlap <= 0) return null;
    if (overlap < minOverlap) {
      minOverlap = overlap;
      const s = dx * ux + dz * uz >= 0 ? 1 : -1;
      bestNx = ux * s;
      bestNz = uz * s;
      refIsA = i < 2;
    }
  }

  // Average the two deepest support points for a physically stable contact lever arm (no jitter)
  const supA = supportPoint(ax, az, a, bestNx, bestNz);
  const supB = supportPoint(bx, bz, b, -bestNx, -bestNz);
  const contactX = refIsA ? (supB.x * 0.72 + supA.x * 0.28) : (supA.x * 0.72 + supB.x * 0.28);
  const contactZ = refIsA ? (supB.z * 0.72 + supA.z * 0.28) : (supA.z * 0.72 + supB.z * 0.28);

  return { overlap: minOverlap, nx: bestNx, nz: bestNz, contactX, contactZ };
}

/**
 * 2D cross product scalar: (ax, az) x (bx, bz) in Y-up coordinate system.
 * Note: positive yaw rotates CCW around +Y (right-hand rule), so:
 *   v_rot = yawVel * (-r_z, r_x)? Let's verify using fwd = (-sin(yaw), -cos(yaw)):
 *   d(fwd)/d(yaw) = (-cos(yaw), sin(yaw)) = (-right.x, -right.z) = (fwd.z, -fwd.x).
 *   For general vector r = (rx, rz): d(r)/d(yaw) = (rz, -rx).
 *   Torque around +Y from force F at r: tau_y = rz * Fx - rx * Fz.
 */
function velAtOffset(yawVel: number, rx: number, rz: number): [number, number] {
  return [yawVel * rz, -yawVel * rx];
}

function crossY(rx: number, rz: number, fx: number, fz: number): number {
  return rz * fx - rx * fz;
}

/**
 * True rigid-body collision impulse solver with:
 * - Off-center rotational torque (PIT maneuvers, glancing fender hits spin naturally!)
 * - Coulomb tangential friction (car-to-car scraping & steel grinding)
 * - Inverse-mass & inverse-inertia weighting (truck slams kei car accurately)
 */
export function computeCollisionImpulse(
  a: RigidBody2D,
  b: RigidBody2D,
  contact: SATContact,
  frictionMu = 0.42,
): CollisionImpulseResult | null {
  const { nx, nz, contactX, contactZ } = contact;
  const rAx = contactX - a.x;
  const rAz = contactZ - a.z;
  const rBx = contactX - b.x;
  const rBz = contactZ - b.z;

  const [rotVxA, rotVzA] = velAtOffset(a.yawVel, rAx, rAz);
  const [rotVxB, rotVzB] = velAtOffset(b.yawVel, rBx, rBz);

  const vAx = a.vx + rotVxA;
  const vAz = a.vz + rotVzA;
  const vBx = b.vx + rotVxB;
  const vBz = b.vz + rotVzB;

  const rvx = vBx - vAx;
  const rvz = vBz - vAz;
  const vn = rvx * nx + rvz * nz;
  if (vn >= 0) return null; // separating

  const invMA = a.mass > 0 ? 1 / a.mass : 0;
  const invMB = b.mass > 0 ? 1 / b.mass : 0;
  const invIA = a.inertia > 0 ? 1 / a.inertia : 0;
  const invIB = b.inertia > 0 ? 1 / b.inertia : 0;

  const rACrossN = crossY(rAx, rAz, nx, nz);
  const rBCrossN = crossY(rBx, rBz, nx, nz);

  const denomN = invMA + invMB + rACrossN * rACrossN * invIA + rBCrossN * rBCrossN * invIB;
  if (denomN <= 1e-6) return null;

  const e = Math.min(a.restitution, b.restitution);
  const jNormal = (-(1 + e) * vn) / denomN;

  // Tangent unit vector perpendicular to normal
  const txRaw = rvx - vn * nx;
  const tzRaw = rvz - vn * nz;
  const tLen = Math.hypot(txRaw, tzRaw);
  let jTangent = 0;
  let tx = 0;
  let tz = 0;

  if (tLen > 1e-4) {
    tx = txRaw / tLen;
    tz = tzRaw / tLen;
    const rACrossT = crossY(rAx, rAz, tx, tz);
    const rBCrossT = crossY(rBx, rBz, tx, tz);
    const denomT = invMA + invMB + rACrossT * rACrossT * invIA + rBCrossT * rBCrossT * invIB;
    if (denomT > 1e-6) {
      const jt = -tLen / denomT;
      const maxJt = jNormal * frictionMu;
      jTangent = Math.max(-maxJt, Math.min(maxJt, jt));
    }
  }

  const impBx = nx * jNormal + tx * jTangent;
  const impBz = nz * jNormal + tz * jTangent;
  const impAx = -impBx;
  const impAz = -impBz;

  const dYawVelA = crossY(rAx, rAz, impAx, impAz) * invIA;
  const dYawVelB = crossY(rBx, rBz, impBx, impBz) * invIB;

  return {
    jNormal,
    jTangent,
    impAx,
    impAz,
    impBx,
    impBz,
    dYawVelA,
    dYawVelB,
    dvA: Math.hypot(impAx * invMA, impAz * invMA),
    dvB: Math.hypot(impBx * invMB, impBz * invMB),
    closingSpeed: -vn,
    tangentSpeed: tLen,
  };
}

/** Static wall/island contact helper using the same true torque & friction solver. */
export function computeStaticWallImpulse(
  body: RigidBody2D,
  contactX: number,
  contactZ: number,
  outwardNx: number,
  outwardNz: number,
  frictionMu = 0.36,
  wallRestitution = 0.16,
): CollisionImpulseResult | null {
  const staticBody: RigidBody2D = {
    x: contactX - outwardNx,
    z: contactZ - outwardNz,
    vx: 0,
    vz: 0,
    yaw: 0,
    yawVel: 0,
    mass: 0, // infinite mass
    inertia: 0,
    restitution: wallRestitution,
  };
  // Normal points from static -> dynamic = outward
  return computeCollisionImpulse(
    staticBody,
    body,
    { overlap: 0, nx: outwardNx, nz: outwardNz, contactX, contactZ },
    frictionMu,
  );
}

/** Convert world-space hit point + impulse vector into vehicle local coordinates. */
export function worldToLocalHit(
  carX: number,
  carZ: number,
  carYaw: number,
  hitX: number,
  hitZ: number,
  impX: number,
  impZ: number,
): { localHitX: number; localHitZ: number; localImpX: number; localImpZ: number } {
  const fwdX = -Math.sin(carYaw);
  const fwdZ = -Math.cos(carYaw);
  const rX = Math.cos(carYaw);
  const rZ = -Math.sin(carYaw);
  const rx = hitX - carX;
  const rz = hitZ - carZ;
  return {
    localHitX: rx * rX + rz * rZ,
    localHitZ: -(rx * fwdX + rz * fwdZ),
    localImpX: impX * rX + impZ * rZ,
    localImpZ: -(impX * fwdX + impZ * fwdZ),
  };
}

/** Compute active safety Time-To-Collision (seconds). */
export function computeTTC(gapMeters: number, closingSpeedMs: number): number {
  if (closingSpeedMs <= 1.2) return 99;
  return Math.max(0, gapMeters) / closingSpeedMs;
}
