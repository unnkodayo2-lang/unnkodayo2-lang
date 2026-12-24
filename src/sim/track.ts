import { LANE_CENTERS_REL } from './constants';
import type { RoadKindKey } from './types';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface TrackPoint {
  s: number;
  x: number;
  y: number; // elevation in meters (min normalized >= 0)
  z: number;
  tx: number; // unit forward tangent X
  tz: number; // unit forward tangent Z
  nx: number; // unit right normal X = -tz
  nz: number; // unit right normal Z = tx
  heading: number; // yaw matching fwd = (-sin(yaw), -cos(yaw))
  halfWidth: number;
  curvature: number; // signed rad/m
  slope: number; // dy/ds grade ratio (+ uphill, - downhill)
  bank: number; // lateral superelevation rad (+ right side higher)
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
  roadKind: RoadKindKey;
  closed: boolean;
  totalLength: number;
  halfWidth: number;
  step: number;
  points: TrackPoint[];
  bounds: TrackBounds;
  minY: number;
  maxY: number;
  tollS: number; // arc-length where toll plaza / starting straight sits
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
 * Resample raw 3D (x, y, z) control points into a smooth, uniform arc-length TrackData
 * supporting real elevation grades (slopes), superelevation banking, and expressway/local kinds.
 */
export function buildTrackFromXY(
  id: string,
  name: string,
  subtitle: string,
  source: 'builtin' | 'google_maps',
  rawPts: Array<{ x: number; y?: number; z: number }>,
  closed: boolean,
  halfWidth = 7.6,
  step = 8,
  roadKind: RoadKindKey = 'expressway',
): TrackData {
  const ctrl: Array<{ x: number; y: number; z: number }> = [];
  for (let i = 0; i < rawPts.length; i++) {
    const p = rawPts[i];
    const py = p.y ?? 0;
    if (ctrl.length === 0) {
      ctrl.push({ x: p.x, y: py, z: p.z });
    } else {
      const prev = ctrl[ctrl.length - 1];
      if (Math.hypot(p.x - prev.x, p.z - prev.z) > 1.5) {
        ctrl.push({ x: p.x, y: py, z: p.z });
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

  // Subdivide with Catmull-Rom spline into dense 3D polyline
  const dense: Array<{ x: number; y: number; z: number; s: number }> = [];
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
      const y = catmullRom(p0.y, p1.y, p2.y, p3.y, t);
      const z = catmullRom(p0.z, p1.z, p2.z, p3.z, t);
      if (dense.length > 0) {
        const prev = dense[dense.length - 1];
        accS += Math.hypot(x - prev.x, z - prev.z);
      }
      dense.push({ x, y, z, s: accS });
    }
  }

  const rawTotal = closed
    ? accS + Math.hypot(dense[0].x - dense[dense.length - 1].x, dense[0].z - dense[dense.length - 1].z)
    : accS;

  const sampleCount = Math.max(24, Math.round(rawTotal / step));
  const actualStep = rawTotal / sampleCount;

  // Uniform arc-length resampling
  const resampled: Array<{ x: number; y: number; z: number; s: number }> = [];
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
      y: a.y + (b.y - a.y) * f,
      z: a.z + (b.z - a.z) * f,
      s: targetS,
    });
  }

  // Smooth GPS noise horizontally & vertically (extra vertical smoothing for realistic highway grades)
  const smoothPasses = source === 'google_maps' ? 5 : 1;
  for (let pass = 0; pass < smoothPasses; pass++) {
    const copy = resampled.map((p) => ({ ...p }));
    for (let i = 0; i < resampled.length; i++) {
      if (!closed && (i === 0 || i === resampled.length - 1)) continue;
      const prev = copy[(i - 1 + copy.length) % copy.length];
      const next = copy[(i + 1) % copy.length];
      if (source === 'google_maps') {
        resampled[i].x = copy[i].x * 0.5 + (prev.x + next.x) * 0.25;
        resampled[i].z = copy[i].z * 0.5 + (prev.z + next.z) * 0.25;
      }
      resampled[i].y = copy[i].y * 0.44 + (prev.y + next.y) * 0.28;
    }
  }

  // Extra vertical smoothing passes for silky-smooth hill crests & valleys
  const elevPasses = source === 'google_maps' ? 8 : 3;
  for (let pass = 0; pass < elevPasses; pass++) {
    const copy = resampled.map((p) => p.y);
    for (let i = 0; i < resampled.length; i++) {
      if (!closed && (i === 0 || i === resampled.length - 1)) continue;
      const prev = copy[(i - 1 + copy.length) % copy.length];
      const next = copy[(i + 1) % copy.length];
      resampled[i].y = copy[i] * 0.5 + (prev + next) * 0.25;
    }
  }

  // Normalize elevation baseline so minimum Y is 0
  let rawMinY = Infinity;
  let rawMaxY = -Infinity;
  for (let i = 0; i < resampled.length; i++) {
    rawMinY = Math.min(rawMinY, resampled[i].y);
    rawMaxY = Math.max(rawMaxY, resampled[i].y);
  }
  const elevBase = Number.isFinite(rawMinY) ? rawMinY : 0;
  for (let i = 0; i < resampled.length; i++) {
    resampled[i].y -= elevBase;
  }
  const minY = 0;
  const maxY = Math.max(0, rawMaxY - elevBase);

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

    // Slight toll plaza widening only on expressways
    let flare = 0;
    if (roadKind === 'expressway') {
      const tollDist = closed
        ? Math.min(p.s, rawTotal - p.s)
        : Math.abs(p.s - Math.min(180, rawTotal * 0.15));
      flare = tollDist < 55 ? Math.cos((tollDist / 55) * Math.PI * 0.5) : 0;
    }

    const slope = (next.y - prev.y) / Math.max(1, actualStep * 2);

    points.push({
      s: p.s,
      x: p.x,
      y: p.y,
      z: p.z,
      tx,
      tz,
      nx,
      nz,
      heading,
      halfWidth: halfWidth + flare * flare * 1.8,
      curvature: 0,
      slope: Math.max(-0.22, Math.min(0.22, slope)),
      bank: 0,
    });
  }

  // Signed curvature & gentle superelevation banking in curves
  for (let i = 0; i < n; i++) {
    const prev = points[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const next = points[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    const dAng = normalizeAng(next.heading - prev.heading);
    const curv = dAng / Math.max(1, actualStep * 2);
    points[i].curvature = curv;
    // Superelevation bank tilts outside slightly higher (capped at ~6 degrees on expressway, ~2 deg on local)
    const bankGain = roadKind === 'expressway' ? 14 : 4;
    const bankMax = roadKind === 'expressway' ? 0.11 : 0.035;
    points[i].bank = Math.max(-bankMax, Math.min(bankMax, curv * bankGain));
  }

  // Pick straightest span as toll/spawn landmark for Google Maps tracks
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
        sumAbs += Math.abs(points[j].curvature) + Math.abs(points[j].slope) * 0.008;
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
    roadKind,
    closed,
    totalLength: rawTotal,
    halfWidth,
    step: actualStep,
    points,
    bounds: { minX, maxX, minZ, maxZ },
    minY,
    maxY,
    tollS,
  };
}

/**
 * Convert real Google Maps latitude/longitude polyline (+ optional real elevation samples) into 3D TrackData.
 */
export function buildTrackFromLatLng(
  id: string,
  name: string,
  subtitle: string,
  coords: LatLngPoint[],
  forceClosed?: boolean,
  roadKind: RoadKindKey = 'expressway',
  elevations?: number[],
): TrackData {
  if (coords.length < 3) {
    return createDefaultLoopTrack();
  }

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

  const hasElev = Array.isArray(elevations) && elevations.length >= 2;
  const getElevAt = (frac: number) => {
    if (!hasElev) return 0;
    const f = Math.max(0, Math.min(1, frac)) * (elevations!.length - 1);
    const i0 = Math.floor(f);
    const i1 = Math.min(elevations!.length - 1, i0 + 1);
    return elevations![i0] + (elevations![i1] - elevations![i0]) * (f - i0);
  };

  const xy = coords.map((c, idx) => ({
    x: (c.lng - lng0) * mPerDegLng,
    y: getElevAt(coords.length > 1 ? idx / (coords.length - 1) : 0),
    z: -(c.lat - lat0) * mPerDegLat,
  }));

  const filtered: Array<{ x: number; y: number; z: number }> = [];
  for (let i = 0; i < xy.length; i++) {
    const p = xy[i];
    if (filtered.length === 0) {
      filtered.push(p);
    } else {
      const prev = filtered[filtered.length - 1];
      if (Math.hypot(p.x - prev.x, p.z - prev.z) >= 20) {
        filtered.push(p);
      }
    }
  }
  if (filtered.length < 3) return createDefaultLoopTrack();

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
    roadKind === 'local' ? 7.2 : 7.6,
    8.5,
    roadKind,
  );
}

/**
 * Default elevated urban expressway ring (~3.4km) with undulating real-feel bridge climbs (~22m span).
 */
export function createDefaultLoopTrack(): TrackData {
  const pts: Array<{ x: number; y: number; z: number }> = [];
  const count = 72;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const rx = 430 + Math.cos(a * 2) * 58 + Math.sin(a * 3) * 42;
    const rz = 610 + Math.sin(a * 2) * 44;
    // Smooth bridge overpass climb on the east arc and gentle dip near west toll straight
    const y = 11 + Math.sin(a - 0.5) * 9.5 + Math.cos(a * 2) * 2.5;
    pts.push({
      x: Math.cos(a) * rx,
      y: Math.max(0, y),
      z: -Math.sin(a) * rz,
    });
  }
  return buildTrackFromXY(
    'tokyo-ring-demo',
    '東京環状ループ (高架)',
    '3.4km 閉ループ高架・高低差22m',
    'builtin',
    pts,
    true,
    7.6,
    8.0,
    'expressway',
  );
}

/**
 * Urban surface arterial avenue loop (一般道) with crosswalks, traffic signals, storefronts & gentle grades.
 */
export function createLocalStreetTrack(): TrackData {
  const pts: Array<{ x: number; y: number; z: number }> = [];
  const count = 64;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    // Slightly rounded city boulevard grid rectangle
    const c = Math.cos(a);
    const s = Math.sin(a);
    const shape = 0.65; // superellipse rounded corners
    const x = Math.sign(c) * Math.pow(Math.abs(c), shape) * 360;
    const z = -Math.sign(s) * Math.pow(Math.abs(s), shape) * 420;
    const y = 4.2 + Math.sin(a + 0.4) * 3.8 + Math.sin(a * 2) * 1.1;
    pts.push({ x, y: Math.max(0, y), z });
  }
  return buildTrackFromXY(
    'tokyo-boulevard-local',
    '都心アベニュー (一般道)',
    '2.6km 市街地・信号機/横断歩道/歩道完備',
    'builtin',
    pts,
    true,
    7.2,
    8.0,
    'local',
  );
}

/**
 * Dramatic mountain winding pass (山岳高低差) with ~66m elevation climb, hairpin switchbacks & banking!
 */
export function createMountainPassTrack(): TrackData {
  const pts: Array<{ x: number; y: number; z: number }> = [];
  const count = 88;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const rx = 520 + Math.sin(a * 3) * 135 + Math.cos(a * 2) * 75;
    const rz = 640 + Math.cos(a * 3) * 110 + Math.sin(a * 2) * 65;
    // Steep undulating mountain ridge (0m valley -> ~66m summit!)
    const y = 33 + Math.sin(a - 0.8) * 26 + Math.sin(a * 2 + 0.5) * 9;
    pts.push({
      x: Math.cos(a) * rx,
      y: Math.max(0, y),
      z: -Math.sin(a) * rz,
    });
  }
  return buildTrackFromXY(
    'hakone-skyline-mountain',
    '箱根スカイライン (山岳高低差)',
    '4.2km 連続カーブ・高低差66m',
    'builtin',
    pts,
    true,
    7.4,
    8.0,
    'expressway',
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
    y: a.y + (b.y - a.y) * frac,
    z: a.z + (b.z - a.z) * frac,
    tx: utx,
    tz: utz,
    nx: -utz,
    nz: utx,
    heading: Math.atan2(-utx, -utz),
    halfWidth: a.halfWidth + (b.halfWidth - a.halfWidth) * frac,
    curvature: a.curvature + (b.curvature - a.curvature) * frac,
    slope: a.slope + (b.slope - a.slope) * frac,
    bank: a.bank + (b.bank - a.bank) * frac,
  };
}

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
