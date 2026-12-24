import {
  JCT_END_Z,
  JCT_START_Z,
  LANE_CENTERS_REL,
  LOOP_LEN,
  MAIN_HALF_W,
  TOLL_Z,
} from './constants';

export function wrapZ(z: number): number {
  let r = z;
  while (r < -LOOP_LEN * 0.5) r += LOOP_LEN;
  while (r >= LOOP_LEN * 0.5) r -= LOOP_LEN;
  return r;
}

export function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/** Mainline center X offset with zero curvature & slope across toll plaza (z=0). */
export function roadCenterX(z: number): number {
  const t = (z / LOOP_LEN) * Math.PI * 2;
  const env = 0.5 * (1 - Math.cos(t));
  const env2 = env * env;
  const wave = Math.sin(t) * 112 + Math.sin(t * 2) * 34;
  return env2 * wave;
}

export function roadSlopeX(z: number): number {
  const dz = 0.5;
  return (roadCenterX(z + dz) - roadCenterX(z - dz)) / (2 * dz);
}

/** Yaw angle matching forward direction (-Z) where fwd = (-sin(yaw), -cos(yaw)). */
export function roadHeading(z: number): number {
  return Math.atan2(roadSlopeX(z), 1);
}

/** Gentle road elevation undulation (flat around toll plaza for crisp grounding). */
export function roadElevationY(_z: number): number {
  return 0;
}

export function tollFlareRight(z: number): number {
  const az = Math.abs(z - TOLL_Z);
  if (az >= 135) return 0;
  if (az <= 38) return 1.0;
  const u = (az - 38) / (135 - 38);
  return 0.5 * (1 + Math.cos(u * Math.PI));
}

export function tollFlareLeft(z: number): number {
  const az = Math.abs(z - TOLL_Z);
  if (az >= 115) return 0;
  if (az <= 34) return 1.0;
  const u = (az - 34) / (115 - 34);
  return 0.5 * (1 + Math.cos(u * Math.PI));
}

export function getMainBoundsRel(z: number): { left: number; right: number } {
  return {
    left: -MAIN_HALF_W - tollFlareLeft(z) * 1.4,
    right: MAIN_HALF_W + tollFlareRight(z) * 8.6,
  };
}

export function jctCenterRel(z: number): number | null {
  if (z > JCT_START_Z || z < JCT_END_Z) return null;
  const u = (JCT_START_Z - z) / (JCT_START_Z - JCT_END_Z);
  let h: number;
  if (u < 0.36) {
    h = 0.5 * (1 - Math.cos((u / 0.36) * Math.PI));
  } else if (u <= 0.64) {
    h = 1.0;
  } else {
    h = 0.5 * (1 - Math.cos(((1 - u) / 0.36) * Math.PI));
  }
  return -5.8 - h * 42.0;
}

export function jctWidthHalf(_z: number): number {
  return 4.3;
}

export function findNearestLaneRel(relX: number): number {
  let best: number = LANE_CENTERS_REL[1];
  let bestD = Infinity;
  for (let i = 0; i < LANE_CENTERS_REL.length; i++) {
    const d = Math.abs(relX - LANE_CENTERS_REL[i]);
    if (d < bestD) {
      bestD = d;
      best = LANE_CENTERS_REL[i];
    }
  }
  return best;
}
