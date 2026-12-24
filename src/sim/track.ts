import { LANE_CENTERS_REL } from './constants';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface TrackPoint {
  s: number;
  x: number;
  z: number;
  tx: number; // unit forward tangent X
  tz: number; // unit forward tangent Z
  nx: number; // unit right normal X = -tz
  nz: number; // unit right normal Z = tx
  heading: number; // yaw matching fwd = (-sin(yaw), -cos(yaw))
  halfWidth: number;
  curvature: number; // signed rad/m
}

export interface TrackBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface TrackData {
  id: string;
  name: string;
  subtitle: string;
  source: 'builtin' | 'google_maps';
  closed: boolean;
  totalLength: number;
  halfWidth: number;
  step: number;
  points: TrackPoint[];
  bounds: TrackBounds;
  tollS: number; // arc-length where main toll plaza sits (if closed or long enough)
}

export interface TrackProjection {
  s: number;
  offset: number; // + right, - left
  idx: number;
  point: TrackPoint;
  distSq: number;
}

export function wrapS(s: number, totalLength: number, closed: boolean): number {
  if (totalLength <= 0) return 0;
  if (!closed) {
    return Math.max(0, Math.min(totalLength, s));
  }
  let r = s % totalLength;
  if (r < 0) r += totalLength;
  return r;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function normalizeAng(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Resample raw 2D control points into a smooth, uniform arc-length expressway TrackData.
 */
export function buildTrackFromXY(
  id: string,
  name: string,
  subtitle: string,
  source: 'builtin' | 'google_maps',
  rawPts: Array<{ x: number; z: number }>,
  closed: boolean,
  halfWidth = 7.4,
  step = 8,
): TrackData {
  // Deduplicate near-identical consecutive points
  const ctrl: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < rawPts.length; i++) {
    const p = rawPts[i];
    if (ctrl.length === 0) {
      ctrl.push({ x: p.x, z: p.z });
    } else {
      const prev = ctrl[ctrl.length - 1];
      if (Math.hypot(p.x - prev.x, p.z - prev.z) > 1.5) {
        ctrl.push({ x: p.x, z: p.z });
      }
    }
  }
  if (closed && ctrl.length > 2) {
    const first = ctrl[0];
    const last = ctrl[ctrl.length - 1];
    if (Math.hypot(first.x - last.x, first.z - last.z) < 4) {
      ctrl.pop();
    }
  }

  if (ctrl.length < 3) {
    return createDefaultLoopTrack();
  }

  // Subdivide with Catmull-Rom spline into dense polyline
  const dense: Array<{ x: number; z: number; s: number }> = [];
  const segCount = closed ? ctrl.length : ctrl.length - 1;
  const subPerSeg = 6;
  const getP = (idx: number) => {
    if (closed) {
      const n = ctrl.length;
      return ctrl[((idx % n) + n) % n];
    }
    return ctrl[Math.max(0, Math.min(ctrl.length - 1, idx))];
  };

  let accS = 0;
  for (let i = 0; i < segCount; i++) {
    const p0 = getP(i - 1);
    const p1 = getP(i);
    const p2 = getP(i + 1);
    const p3 = getP(i + 2);
    const endJ = i === segCount - 1 && !closed ? subPerSeg : subPerSeg - 1;
    for (let j = 0; j <= endJ; j++) {
      const t = j / subPerSeg;
      const x = catmullRom(p0.x, p1.x, p2.x, p3.x, t);
      const z = catmullRom(p0.z, p1.z, p2.z, p3.z, t);
      if (dense.length > 0) {
        const prev = dense[dense.length - 1];
        accS += Math.hypot(x - prev.x, z - prev.z);
      }
      dense.push({ x, z, s: accS });
    }
  }

  // If closed, include closing segment length back to dense[0]
  const rawTotal = closed
    ? accS + Math.hypot(dense[0].x - dense[dense.length - 1].x, dense[0].z - dense[dense.length - 1].z)
    : accS;

  const sampleCount = Math.max(24, Math.round(rawTotal / step));
  const actualStep = rawTotal / sampleCount;

  // Uniform arc-length resampling
  const resampled: Array<{ x: number; z: number; s: number }> = [];
  let cursor = 0;
  for (let k = 0; k < (closed ? sampleCount : sampleCount + 1); k++) {
    const targetS = k * actualStep;
    while (cursor < dense.length - 2 && dense[cursor + 1].s < targetS) {
      cursor++;
    }
    const a = dense[cursor];
    const b = cursor + 1 < dense.length ? dense[cursor + 1] : dense[0];
    const segLen =
      cursor + 1 < dense.length
        ? Math.max(1e-5, b.s - a.s)
        : Math.max(1e-5, rawTotal - a.s);
    const f = Math.max(0, Math.min(1, (targetS - a.s) / segLen));
    resampled.push({
      x: a.x + (b.x - a.x) * f,
      z: a.z + (b.z - a.z) * f,
      s: targetS,
    });
  }

  // Gentle Laplacian smoothing pass to eliminate GPS jaggedness & tight ramp kinks while keeping real curves
  const smoothPasses = source === 'google_maps' ? 5 : 0;
  for (let pass = 0; pass < smoothPasses; pass++) {
    const copy = resampled.map((p) => ({ ...p }));
    for (let i = 0; i < resampled.length; i++) {
      if (!closed && (i === 0 || i === resampled.length - 1)) continue;
      const prev = copy[(i - 1 + copy.length) % copy.length];
      const next = copy[(i + 1) % copy.length];
      resampled[i].x = copy[i].x * 0.5 + (prev.x + next.x) * 0.25;
      resampled[i].z = copy[i].z * 0.5 + (prev.z + next.z) * 0.25;
    }
  }

  // Recompute cumulative arc-length after smoothing & tangents/normals/curvature
  const points: TrackPoint[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  const n = resampled.length;
  for (let i = 0; i < n; i++) {
    const p = resampled[i];
    const prev = resampled[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const next = resampled[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.max(1e-5, Math.hypot(dx, dz));
    const tx = dx / len;
    const tz = dz / len;
    const nx = -tz;
    const nz = tx;
    const heading = Math.atan2(-tx, -tz);

    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);

    // Widen slightly near main toll plaza straight section (s around 0)
    const tollDist = closed
      ? Math.min(p.s, rawTotal - p.s)
      : Math.abs(p.s - Math.min(180, rawTotal * 0.15));
    const flare = tollDist < 55 ? Math.cos((tollDist / 55) * Math.PI * 0.5) : 0;

    points.push({
      s: p.s,
      x: p.x,
      z: p.z,
      tx,
      tz,
      nx,
      nz,
      heading,
      halfWidth: halfWidth + flare * flare * 1.8,
      curvature: 0,
    });
  }

  // Signed curvature per point
  for (let i = 0; i < n; i++) {
    const prev = points[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const next = points[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const dAng = normalizeAng(next.heading - prev.heading);
    points[i].curvature = dAng / Math.max(1, actualStep * 2);
  }

  // For real-world Google Maps tracks, pick the straightest expressway span as toll/spawn landmark
  let tollS = closed ? 0 : Math.min(180, rawTotal * 0.18);
  if (source === 'google_maps' && n > 24) {
    let bestScore = Infinity;
    const win = 8;
    const startIdx = closed ? 0 : Math.min(12, Math.floor(n * 0.1));
    const endIdx = closed ? n : Math.max(startIdx + 1, n - Math.min(12, Math.floor(n * 0.1)));
    for (let i = startIdx; i < endIdx; i++) {
      let sumAbs = 0;
      for (let d = -win; d <= win; d++) {
        const j = closed ? (i + d + n) % n : Math.max(0, Math.min(n - 1, i + d));
        sumAbs += Math.abs(points[j].curvature);
      }
      if (sumAbs < bestScore) {
        bestScore = sumAbs;
        tollS = points[i].s;
      }
    }
  }

  return {
    id,
    name,
    subtitle,
    source,
    closed,
    totalLength: rawTotal,
    halfWidth,
    step: actualStep,
    points,
    bounds: { minX, maxX, minZ, maxZ },
    tollS,
  };
}

/**
 * Convert real Google Maps latitude/longitude polyline path into a 3D expressway TrackData.
 * Uses local equirectangular tangent-plane projection in meters (zero external deps).
 */
export function buildTrackFromLatLng(
  id: string,
  name: string,
  subtitle: string,
  coords: LatLngPoint[],
  forceClosed?: boolean,
): TrackData {
  if (coords.length < 3) {
    return createDefaultLoopTrack();
  }

  // Center origin on average coordinate for crisp float32 GPU precision
  let sumLat = 0;
  let sumLng = 0;
  coords.forEach((c) => {
    sumLat += c.lat;
    sumLng += c.lng;
  });
  const lat0 = sumLat / coords.length;
  const lng0 = sumLng / coords.length;
  const mPerDegLat = 110540;
  const mPerDegLng = 111320 * Math.cos((lat0 * Math.PI) / 180);

  const xy = coords.map((c) => ({
    x: (c.lng - lng0) * mPerDegLng,
    z: -(c.lat - lat0) * mPerDegLat,
  }));

  // Subsample overly dense Google polylines slightly so spline stays ultra-smooth
  const filtered: Array<{ x: number; z: number }> = [];
  for (let i = 0; i < xy.length; i++) {
    const p = xy[i];
    if (filtered.length === 0) {
      filtered.push(p);
    } else {
      const prev = filtered[filtered.length - 1];
      if (Math.hypot(p.x - prev.x, p.z - prev.z) >= 22) {
        filtered.push(p);
      }
    }
  }
  const endDist = Math.hypot(
    filtered[0].x - filtered[filtered.length - 1].x,
    filtered[0].z - filtered[filtered.length - 1].z,
  );
  const autoClosed = forceClosed !== undefined ? forceClosed : endDist < 380;

  return buildTrackFromXY(
    id,
    name,
    subtitle,
    'google_maps',
    filtered,
    autoClosed,
    7.6,
    8.5,
  );
}

/**
 * Default true closed-loop urban expressway circuit (~3.6 km, zero teleportation).
 * Features sweeping metropolitan ring curves, fast straightaway, and chicane S-bends.
 */
export function createDefaultLoopTrack(): TrackData {
  const pts: Array<{ x: number; z: number }> = [];
  const count = 72;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    // Organic kidney/Tokyo-ring shape with long straight west side for toll plaza
    const rx = 430 + Math.cos(a * 2) * 58 + Math.sin(a * 3) * 42;
    const rz = 610 + Math.sin(a * 2) * 44;
    pts.push({
      x: Math.cos(a) * rx,
      z: -Math.sin(a) * rz,
    });
  }
  return buildTrackFromXY(
    'tokyo-ring-demo',
    '東京環状ループ (標準)',
    '3.6km 閉ループ高架コース・シームレス周回',
    'builtin',
    pts,
    true,
    7.6,
    8.0,
  );
}

export function sampleTrackAt(track: TrackData, s: number): TrackPoint {
  const n = track.points.length;
  const ws = wrapS(s, track.totalLength, track.closed);
  const idxF = ws / track.step;
  const i0 = track.closed
    ? ((Math.floor(idxF) % n) + n) % n
    : Math.max(0, Math.min(n - 1, Math.floor(idxF)));
  const i1 = track.closed ? (i0 + 1) % n : Math.min(n - 1, i0 + 1);
  const frac = Math.max(0, Math.min(1, idxF - Math.floor(idxF)));

  const a = track.points[i0];
  const b = track.points[i1];
  const tx = a.tx + (b.tx - a.tx) * frac;
  const tz = a.tz + (b.tz - a.tz) * frac;
  const tLen = Math.max(1e-5, Math.hypot(tx, tz));
  const utx = tx / tLen;
  const utz = tz / tLen;

  return {
    s: ws,
    x: a.x + (b.x - a.x) * frac,
    z: a.z + (b.z - a.z) * frac,
    tx: utx,
    tz: utz,
    nx: -utz,
    nz: utx,
    heading: Math.atan2(-utx, -utz),
    halfWidth: a.halfWidth + (b.halfWidth - a.halfWidth) * frac,
    curvature: a.curvature + (b.curvature - a.curvature) * frac,
  };
}

/**
 * Project a world (x, z) point onto the nearest point on the TrackData spline.
 * Uses fast local window around hintIdx first; falls back to full scan if far away.
 */
export function projectOntoTrack(
  track: TrackData,
  x: number,
  z: number,
  hintIdx?: number,
): TrackProjection {
  const pts = track.points;
  const n = pts.length;
  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (hintIdx !== undefined && hintIdx >= 0 && hintIdx < n) {
    const win = 18;
    for (let d = -win; d <= win; d++) {
      const i = track.closed ? (hintIdx + d + n) % n : Math.max(0, Math.min(n - 1, hintIdx + d));
      const p = pts[i];
      const dx = x - p.x;
      const dz = z - p.z;
      const ds = dx * dx + dz * dz;
      if (ds < bestDistSq) {
        bestDistSq = ds;
        bestIdx = i;
      }
    }
  }

  // Fallback global scan if hint missed or car jumped far away
  if (bestDistSq > 48 * 48) {
    bestDistSq = Infinity;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const dx = x - p.x;
      const dz = z - p.z;
      const ds = dx * dx + dz * dz;
      if (ds < bestDistSq) {
        bestDistSq = ds;
        bestIdx = i;
      }
    }
  }

  const pt = pts[bestIdx];
  const rx = x - pt.x;
  const rz = z - pt.z;
  const along = rx * pt.tx + rz * pt.tz;
  const s = wrapS(pt.s + along, track.totalLength, track.closed);
  const refined = sampleTrackAt(track, s);
  const offset = (x - refined.x) * refined.nx + (z - refined.z) * refined.nz;

  return {
    s,
    offset,
    idx: bestIdx,
    point: refined,
    distSq: bestDistSq,
  };
}

export function findNearestLaneOffset(offset: number): number {
  let best: number = LANE_CENTERS_REL[1];
  let bestD = Infinity;
  for (let i = 0; i < LANE_CENTERS_REL.length; i++) {
    const d = Math.abs(offset - LANE_CENTERS_REL[i]);
    if (d < bestD) {
      bestD = d;
      best = LANE_CENTERS_REL[i];
    }
  }
  return best;
}

export function signedArcDelta(fromS: number, toS: number, totalLength: number, closed: boolean): number {
  let d = toS - fromS;
  if (closed) {
    if (d > totalLength * 0.5) d -= totalLength;
    if (d < -totalLength * 0.5) d += totalLength;
  }
  return d;
}
