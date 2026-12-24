import * as THREE from 'three';
import { ROAD_SURFACES, TOLL_ISLANDS_X, TOLL_LANES } from './constants';
import {
  create20KmBoardTex,
  createBuildingFacadeTexture,
  createEtcBlueRoadTex,
  createFareBoardTex,
  createGuardrailTexture,
  createLaneNumberTexture,
  createLedInfoBoardTex,
  createNexcoPlateTex,
  createRoadTextures,
  createSkyDomeTexture,
  createSoundWallTexture,
  createStopEtcSignTex,
  createStopVerticalRedTex,
  createZebraBarTex,
  type RoadTextureSet,
} from './textures';
import { sampleTrackAt, type TrackData } from './track';
import type { RoadSurfaceKey, TimeOfDayKey } from './types';

export interface TollGateBar {
  pivot: THREE.Group;
  worldX: number;
  worldZ: number;
  broken: boolean;
  angle: number;
  targetAngle: number;
}

export interface CrashDrum {
  mesh: THREE.Mesh;
  baseX: number;
  baseZ: number;
  x: number;
  z: number;
  vx: number;
  vz: number;
  hit: boolean;
  spin: number;
}

export interface ExpresswayWorld {
  group: THREE.Group;
  skyMesh: THREE.Mesh;
  roadMat: THREE.MeshStandardMaterial;
  lampBulbMat: THREE.MeshStandardMaterial;
  streetLights: THREE.PointLight[];
  tollBars: TollGateBar[];
  crashDrums: CrashDrum[];
  applySurface: (surface: RoadSurfaceKey) => void;
  applyTimeOfDay: (tod: TimeOfDayKey) => void;
  resetProps: () => void;
  dispose: () => void;
}

const DECK_DROP_Y = -1.65;
const CITY_GROUND_Y = -11.5;

/** Create upward-facing (+Y) track ribbon geometry guaranteed regardless of track direction. */
function buildTrackRibbon(
  track: TrackData,
  offsetLeftFn: (hw: number) => number,
  offsetRightFn: (hw: number) => number,
  yOffset: number,
  uvMetersPerTile: number,
): THREE.BufferGeometry {
  const pts = track.points;
  const n = pts.length;
  const count = track.closed ? n + 1 : n;
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];

  for (let i = 0; i < count; i++) {
    const p = pts[i % n];
    const s = i === n ? track.totalLength : p.s;
    const oL = offsetLeftFn(p.halfWidth);
    const oR = offsetRightFn(p.halfWidth);
    pos.push(p.x + p.nx * oL, yOffset, p.z + p.nz * oL);
    pos.push(p.x + p.nx * oR, yOffset, p.z + p.nz * oR);
    uvs.push(0, s / uvMetersPerTile);
    uvs.push(1, s / uvMetersPerTile);
    if (i < count - 1) {
      const k = i * 2;
      // N x T = +Y upward normal
      idx.push(k, k + 1, k + 2);
      idx.push(k + 1, k + 3, k + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Build continuous vertical wall/girder strip along either side of the curved track. */
function buildTrackWall(
  track: TrackData,
  sideSign: -1 | 1,
  insetFromEdge: number,
  yBottom: number,
  yTop: number,
  uvMetersPerTile = 8,
): THREE.BufferGeometry {
  const pts = track.points;
  const n = pts.length;
  const count = track.closed ? n + 1 : n;
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];

  for (let i = 0; i < count; i++) {
    const p = pts[i % n];
    const s = i === n ? track.totalLength : p.s;
    const off = sideSign * (p.halfWidth + insetFromEdge);
    const x = p.x + p.nx * off;
    const z = p.z + p.nz * off;
    pos.push(x, yBottom, z);
    pos.push(x, yTop, z);
    uvs.push(s / uvMetersPerTile, 0);
    uvs.push(s / uvMetersPerTile, 1);
    if (i < count - 1) {
      const k = i * 2;
      if (sideSign < 0) {
        idx.push(k, k + 2, k + 1);
        idx.push(k + 1, k + 2, k + 3);
      } else {
        idx.push(k, k + 1, k + 2);
        idx.push(k + 1, k + 3, k + 2);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function createCityGridTexture(aniso: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#242b33';
  ctx.fillRect(0, 0, 512, 512);
  // Subtle city blocks & avenue grid below elevated expressway
  ctx.fillStyle = '#2d3740';
  for (let y = 16; y < 512; y += 128) {
    for (let x = 16; x < 512; x += 128) {
      ctx.fillRect(x, y, 96, 96);
    }
  }
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.16)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 512; i += 128) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(90, 90);
  tex.anisotropy = Math.min(4, aniso);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createChevronTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.moveTo(24, 16);
  ctx.lineTo(68, 16);
  ctx.lineTo(108, 64);
  ctx.lineTo(68, 112);
  ctx.lineTo(24, 112);
  ctx.lineTo(64, 64);
  ctx.closePath();
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildExpresswayWorld(track: TrackData, aniso: number): ExpresswayWorld {
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const trackRes = <T extends { dispose: () => void }>(obj: T): T => {
    disposables.push(obj);
    return obj;
  };

  const b = track.bounds;
  const spanX = Math.max(1200, b.maxX - b.minX);
  const spanZ = Math.max(1200, b.maxZ - b.minZ);
  const worldSpan = Math.max(spanX, spanZ) * 2.8 + 1800;
  const skyRadius = 1750;

  // --- Sky Dome ---
  const skyTexMap: Record<TimeOfDayKey, THREE.CanvasTexture> = {
    day: trackRes(createSkyDomeTexture('day')),
    evening: trackRes(createSkyDomeTexture('evening')),
    night: trackRes(createSkyDomeTexture('night')),
  };
  const skyMat = trackRes(
    new THREE.MeshBasicMaterial({
      map: skyTexMap.day,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    }),
  );
  const skyMesh = new THREE.Mesh(trackRes(new THREE.SphereGeometry(skyRadius, 32, 20)), skyMat);
  group.add(skyMesh);

  // --- Metropolitan Urban Ground Grid beneath Elevated Expressway ---
  const cityFloorTex = trackRes(createCityGridTexture(aniso));
  const cityGroundMat = trackRes(
    new THREE.MeshStandardMaterial({
      map: cityFloorTex,
      roughness: 0.96,
      metalness: 0.04,
      envMapIntensity: 0.25,
    }),
  );
  const ground = new THREE.Mesh(trackRes(new THREE.PlaneGeometry(worldSpan, worldSpan)), cityGroundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set((b.minX + b.maxX) * 0.5, CITY_GROUND_Y, (b.minZ + b.maxZ) * 0.5);
  group.add(ground);

  // --- Distant Metropolitan Horizon Silhouette ---
  const mtnMat = trackRes(
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.15 }),
  );
  const mtnGeo = trackRes(new THREE.ConeGeometry(240, 150, 7));
  const cxAll = (b.minX + b.maxX) * 0.5;
  const czAll = (b.minZ + b.maxZ) * 0.5;
  const mtnRingR = Math.max(spanX, spanZ) * 0.95 + 750;
  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2;
    const m = new THREE.Mesh(mtnGeo, mtnMat);
    m.position.set(cxAll + Math.cos(ang) * mtnRingR, CITY_GROUND_Y + 40 + (i % 3) * 20, czAll + Math.sin(ang) * mtnRingR);
    m.scale.set(1.4 + (i % 3) * 0.4, 0.75 + ((i * 5) % 4) * 0.18, 1.1);
    m.rotation.y = ang;
    group.add(m);
  }

  // --- PBR Elevated Expressway Asphalt Deck ---
  const roadSets: Record<RoadSurfaceKey, RoadTextureSet> = {
    dry: createRoadTextures('dry', aniso),
    wet: createRoadTextures('wet', aniso),
    ice: createRoadTextures('ice', aniso),
  };
  Object.values(roadSets).forEach((s) => {
    trackRes(s.albedo);
    trackRes(s.bump);
    trackRes(s.roughness);
  });

  const roadMat = trackRes(
    new THREE.MeshStandardMaterial({
      map: roadSets.dry.albedo,
      bumpMap: roadSets.dry.bump,
      bumpScale: 0.06,
      roughnessMap: roadSets.dry.roughness,
      roughness: ROAD_SURFACES.dry.roughness,
      metalness: ROAD_SURFACES.dry.metalness,
    }),
  );

  const roadMesh = new THREE.Mesh(
    trackRes(buildTrackRibbon(track, (hw) => -hw, (hw) => hw, 0, 26)),
    roadMat,
  );
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Viaduct Concrete Underside Box Girder + Outer Sides
  const concreteMat = trackRes(
    new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.88, metalness: 0.08, envMapIntensity: 0.35 }),
  );
  const deckSideL = new THREE.Mesh(
    trackRes(buildTrackWall(track, -1, 0.28, DECK_DROP_Y, 0.02, 16)),
    concreteMat,
  );
  const deckSideR = new THREE.Mesh(
    trackRes(buildTrackWall(track, 1, 0.28, DECK_DROP_Y, 0.02, 16)),
    concreteMat,
  );
  group.add(deckSideL, deckSideR);

  // Raised Concrete Parapet Walls (0..1.05m) + Steel W-Beam Guardrail + Translucent Sound Barriers
  const railTex = trackRes(createGuardrailTexture(aniso));
  railTex.wrapS = THREE.RepeatWrapping;
  const parapetMat = trackRes(
    new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.8, metalness: 0.12, side: THREE.DoubleSide }),
  );
  const railMat = trackRes(
    new THREE.MeshStandardMaterial({ map: railTex, roughness: 0.34, metalness: 0.72, side: THREE.DoubleSide }),
  );
  const wallTex = trackRes(createSoundWallTexture(aniso));
  wallTex.wrapS = THREE.RepeatWrapping;
  const wallMat = trackRes(
    new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.76, metalness: 0.16, side: THREE.DoubleSide }),
  );
  const glassBarrierMat = trackRes(
    new THREE.MeshStandardMaterial({
      color: 0xa5d2ec,
      roughness: 0.16,
      metalness: 0.22,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
    }),
  );

  group.add(
    new THREE.Mesh(trackRes(buildTrackWall(track, -1, 0.16, 0, 1.05, 10)), parapetMat),
    new THREE.Mesh(trackRes(buildTrackWall(track, 1, 0.16, 0, 1.05, 10)), parapetMat),
    new THREE.Mesh(trackRes(buildTrackWall(track, -1, -0.02, 0.35, 0.82, 6)), railMat),
    new THREE.Mesh(trackRes(buildTrackWall(track, 1, -0.02, 0.35, 0.82, 6)), railMat),
    new THREE.Mesh(trackRes(buildTrackWall(track, -1, 0.25, 1.05, 2.25, 10)), wallMat),
    new THREE.Mesh(trackRes(buildTrackWall(track, 1, 0.25, 1.05, 2.25, 10)), wallMat),
    new THREE.Mesh(trackRes(buildTrackWall(track, -1, 0.25, 2.25, 3.1, 10)), glassBarrierMat),
    new THREE.Mesh(trackRes(buildTrackWall(track, 1, 0.25, 2.25, 3.1, 10)), glassBarrierMat),
  );

  // Solid White Edge Lines
  const lineMat = trackRes(
    new THREE.MeshBasicMaterial({
      color: 0xf1f5f9,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  group.add(
    new THREE.Mesh(trackRes(buildTrackRibbon(track, (hw) => -hw + 0.45, (hw) => -hw + 0.68, 0.018, 10)), lineMat),
    new THREE.Mesh(trackRes(buildTrackRibbon(track, (hw) => hw - 0.68, (hw) => hw - 0.45, 0.018, 10)), lineMat),
  );

  // Instanced Dashed Lane Dividers, Expansion Joints, Cat's-Eye Studs & Viaduct Concrete T-Piers
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const yAxis = new THREE.Vector3(0, 1, 0);
  const oneScale = new THREE.Vector3(1, 1, 1);

  const dashGeo = trackRes(new THREE.PlaneGeometry(0.18, 3.0));
  dashGeo.rotateX(-Math.PI / 2);
  const dashCount = Math.ceil(track.totalLength / 12) * 2 + 4;
  const dashInst = new THREE.InstancedMesh(dashGeo, lineMat, dashCount);

  const jointMat = trackRes(new THREE.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.72, metalness: 0.55 }));
  const jointGeo = trackRes(new THREE.PlaneGeometry(track.halfWidth * 1.94, 0.34));
  jointGeo.rotateX(-Math.PI / 2);
  const jointInst = new THREE.InstancedMesh(jointGeo, jointMat, Math.ceil(track.totalLength / 42) + 4);

  const studGeo = trackRes(new THREE.BoxGeometry(0.16, 0.05, 0.16));
  const studMat = trackRes(
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 0.85, roughness: 0.2 }),
  );
  const studInst = new THREE.InstancedMesh(studGeo, studMat, Math.ceil(track.totalLength / 16) * 2 + 4);

  const pierGeo = trackRes(new THREE.BoxGeometry(2.6, Math.abs(CITY_GROUND_Y - DECK_DROP_Y) + 0.5, 2.2));
  const capGeo = trackRes(new THREE.BoxGeometry(track.halfWidth * 2.0, 1.35, 2.8));
  const pierCount = Math.ceil(track.totalLength / 48) + 4;
  const pierInst = new THREE.InstancedMesh(pierGeo, concreteMat, pierCount);
  const capInst = new THREE.InstancedMesh(capGeo, concreteMat, pierCount);

  // Automatic tight-curve chevron warning boards!
  const chevTex = trackRes(createChevronTexture());
  const chevMat = trackRes(
    new THREE.MeshStandardMaterial({ map: chevTex, emissiveMap: chevTex, emissive: 0xffffff, emissiveIntensity: 0.28 }),
  );
  const chevGeo = trackRes(new THREE.BoxGeometry(1.15, 1.05, 0.12));
  const chevInst = new THREE.InstancedMesh(chevGeo, chevMat, Math.min(260, track.points.length));

  // H-beam vertical posts along sound walls
  const hBeamGeo = trackRes(new THREE.BoxGeometry(0.18, 3.2, 0.18));
  const hBeamMat = trackRes(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.65 }));
  const hBeamInst = new THREE.InstancedMesh(hBeamGeo, hBeamMat, Math.ceil(track.totalLength / 16) * 2 + 4);

  let di = 0;
  let ji = 0;
  let si = 0;
  let pi = 0;
  let chi = 0;
  let hbi = 0;

  for (let s = 0; s < track.totalLength; s += 12) {
    const p = sampleTrackAt(track, s);
    quat.setFromAxisAngle(yAxis, p.heading);

    // Skip dashes right inside toll plaza
    if (Math.abs(s - track.tollS) > 22) {
      [-2.0, 2.0].forEach((off) => {
        if (di < dashInst.count) {
          mat4.compose(new THREE.Vector3(p.x + p.nx * off, 0.02, p.z + p.nz * off), quat, oneScale);
          dashInst.setMatrixAt(di++, mat4);
        }
      });
    }
  }

  for (let s = 0; s < track.totalLength; s += 16) {
    const p = sampleTrackAt(track, s);
    quat.setFromAxisAngle(yAxis, p.heading);

    [-1, 1].forEach((side) => {
      if (si < studInst.count) {
        const off = side * (p.halfWidth - 0.55);
        mat4.compose(new THREE.Vector3(p.x + p.nx * off, 0.03, p.z + p.nz * off), quat, oneScale);
        studInst.setMatrixAt(si++, mat4);
      }
      if (hbi < hBeamInst.count) {
        const off = side * (p.halfWidth + 0.2);
        mat4.compose(new THREE.Vector3(p.x + p.nx * off, 1.55, p.z + p.nz * off), quat, oneScale);
        hBeamInst.setMatrixAt(hbi++, mat4);
      }
    });

    // Tight curve chevrons placed automatically from real Google Maps road curvature!
    if (Math.abs(p.curvature) > 0.0024 && chi < chevInst.count) {
      const outsideSign = p.curvature > 0 ? 1 : -1;
      const off = outsideSign * (p.halfWidth - 0.08);
      mat4.compose(
        new THREE.Vector3(p.x + p.nx * off, 1.48, p.z + p.nz * off),
        quat,
        oneScale,
      );
      chevInst.setMatrixAt(chi++, mat4);
    }
  }

  for (let s = 0; s < track.totalLength; s += 42) {
    const p = sampleTrackAt(track, s);
    quat.setFromAxisAngle(yAxis, p.heading);
    if (ji < jointInst.count) {
      mat4.compose(new THREE.Vector3(p.x, 0.015, p.z), quat, oneScale);
      jointInst.setMatrixAt(ji++, mat4);
    }
  }

  for (let s = 0; s < track.totalLength; s += 48) {
    const p = sampleTrackAt(track, s);
    quat.setFromAxisAngle(yAxis, p.heading);
    if (pi < pierInst.count) {
      mat4.compose(
        new THREE.Vector3(p.x, (CITY_GROUND_Y + DECK_DROP_Y) * 0.5, p.z),
        quat,
        oneScale,
      );
      pierInst.setMatrixAt(pi, mat4);
      mat4.compose(new THREE.Vector3(p.x, DECK_DROP_Y - 0.45, p.z), quat, oneScale);
      capInst.setMatrixAt(pi, mat4);
      pi++;
    }
  }

  dashInst.count = di;
  jointInst.count = ji;
  studInst.count = si;
  pierInst.count = pi;
  capInst.count = pi;
  chevInst.count = chi;
  hBeamInst.count = hbi;
  group.add(dashInst, jointInst, studInst, pierInst, capInst, chevInst, hBeamInst);

  // --- Expressway Arched Streetlamps + Night PointLight Pool ---
  const lampBulbMat = trackRes(
    new THREE.MeshStandardMaterial({
      color: 0xfff8e7,
      emissive: 0xffd28a,
      emissiveIntensity: 0.2,
      roughness: 0.2,
    }),
  );
  const poleMat = trackRes(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.72 }));
  const lampCount = Math.ceil(track.totalLength / 54) + 2;
  const poleGeo = trackRes(new THREE.CylinderGeometry(0.11, 0.16, 8.6, 8));
  const armGeo = trackRes(new THREE.BoxGeometry(2.5, 0.14, 0.14));
  const bulbGeo = trackRes(new THREE.BoxGeometry(0.95, 0.1, 0.34));
  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, lampCount);
  const armInst = new THREE.InstancedMesh(armGeo, poleMat, lampCount);
  const bulbInst = new THREE.InstancedMesh(bulbGeo, lampBulbMat, lampCount);
  const streetLights: THREE.PointLight[] = [];

  let li = 0;
  for (let s = 26; s < track.totalLength; s += 54) {
    if (Math.abs(s - track.tollS) < 34) continue;
    const p = sampleTrackAt(track, s);
    quat.setFromAxisAngle(yAxis, p.heading);
    const px = p.x + p.nx * (p.halfWidth + 0.55);
    const pz = p.z + p.nz * (p.halfWidth + 0.55);
    mat4.compose(new THREE.Vector3(px, 4.3, pz), quat, oneScale);
    poleInst.setMatrixAt(li, mat4);
    const ax = p.x + p.nx * (p.halfWidth - 0.6);
    const az = p.z + p.nz * (p.halfWidth - 0.6);
    mat4.compose(new THREE.Vector3(ax, 8.55, az), quat, oneScale);
    armInst.setMatrixAt(li, mat4);
    const bx = p.x + p.nx * (p.halfWidth - 1.65);
    const bz = p.z + p.nz * (p.halfWidth - 1.65);
    mat4.compose(new THREE.Vector3(bx, 8.42, bz), quat, oneScale);
    bulbInst.setMatrixAt(li, mat4);
    if (streetLights.length < 6) {
      const pt = new THREE.PointLight(0xffcb80, 0, 62, 1.35);
      pt.position.set(bx, 8.1, bz);
      group.add(pt);
      streetLights.push(pt);
    }
    li++;
  }
  poleInst.count = li;
  armInst.count = li;
  bulbInst.count = li;
  group.add(poleInst, armInst, bulbInst);

  // --- Rich Tokyo Skyline Towers Flanking the Entire Curved Track ---
  const bldgDayTex = [0, 1, 2, 3].map((i) => trackRes(createBuildingFacadeTexture(false, i)));
  const bldgNightTex = [0, 1, 2, 3].map((i) => trackRes(createBuildingFacadeTexture(true, i)));
  const bldgTints = [0xdbe4ee, 0xc9d5e2, 0xe2e6ea, 0xbecad8];
  const bldgMats = bldgDayTex.map((tex, i) =>
    trackRes(
      new THREE.MeshStandardMaterial({
        map: tex,
        color: bldgTints[i],
        roughness: 0.62,
        metalness: 0.28,
        envMapIntensity: 0.35,
        emissive: 0x000000,
        emissiveIntensity: 0,
      }),
    ),
  );
  const bldgGeo = trackRes(new THREE.BoxGeometry(1, 1, 1));
  const beaconMat = trackRes(
    new THREE.MeshBasicMaterial({ color: 0xef4444 }),
  );
  const beaconGeo = trackRes(new THREE.SphereGeometry(0.65, 8, 8));

  // Deterministic seeded RNG so layout is clean and repeatable
  let seed = 7331;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Sample clearance points along track to guarantee NO building ever spawns on the road!
  const clearStep = Math.max(1, Math.floor(track.points.length / 180));
  const isClearOfTrack = (x: number, z: number, minClear: number) => {
    const mc2 = minClear * minClear;
    for (let i = 0; i < track.points.length; i += clearStep) {
      const tp = track.points[i];
      const dx = x - tp.x;
      const dz = z - tp.z;
      if (dx * dx + dz * dz < mc2) return false;
    }
    return true;
  };

  const bldgStep = Math.max(36, track.totalLength / 68);
  let bi = 0;
  for (let s = 0; s < track.totalLength; s += bldgStep) {
    const p = sampleTrackAt(track, s);
    [-1, 1].forEach((side) => {
      if (rand() < 0.2) return;
      const w = 18 + rand() * 34;
      const d = 18 + rand() * 30;
      const h = 28 + rand() * 112;
      const dist = 42 + rand() * 115 + Math.max(w, d) * 0.6;
      const bx = p.x + p.nx * side * dist;
      const bz = p.z + p.nz * side * dist;
      if (!isClearOfTrack(bx, bz, Math.max(w, d) * 0.72 + track.halfWidth + 16)) return;

      const mesh = new THREE.Mesh(bldgGeo, bldgMats[bi % bldgMats.length]);
      mesh.position.set(bx, CITY_GROUND_Y + h * 0.5, bz);
      mesh.scale.set(w, h, d);
      mesh.rotation.y = p.heading + (rand() > 0.5 ? 0 : Math.PI * 0.5);
      group.add(mesh);

      // Rooftop mechanical penthouse + aviation red beacon on tall towers
      if (h > 68) {
        const ph = new THREE.Mesh(bldgGeo, concreteMat);
        ph.position.set(bx, CITY_GROUND_Y + h + 3.5, bz);
        ph.scale.set(w * 0.42, 7, d * 0.42);
        ph.rotation.y = mesh.rotation.y;
        group.add(ph);
        const bc = new THREE.Mesh(beaconGeo, beaconMat);
        bc.position.set(bx, CITY_GROUND_Y + h + 8.5, bz);
        group.add(bc);
      }
      bi++;
    });
  }

  // --- Deep-Green Layered Urban Park Trees ---
  const trunkMat = trackRes(
    new THREE.MeshStandardMaterial({ color: 0x3b2e22, roughness: 0.96, envMapIntensity: 0.15 }),
  );
  const foliageMat = trackRes(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0.0, envMapIntensity: 0.06 }),
  );
  const trunkGeo = trackRes(new THREE.CylinderGeometry(0.28, 0.46, 4.2, 6));
  const coneGeo = trackRes(new THREE.ConeGeometry(2.7, 6.2, 7));
  const maxTrees = 240;
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, maxTrees);
  const foliageInst = new THREE.InstancedMesh(coneGeo, foliageMat, maxTrees * 2);
  let ti = 0;
  let fi = 0;
  const tint = new THREE.Color();
  for (let i = 0; i < 320 && ti < maxTrees; i++) {
    const s = rand() * track.totalLength;
    const p = sampleTrackAt(track, s);
    const side = rand() > 0.5 ? 1 : -1;
    const dist = 20 + rand() * 56;
    const tx = p.x + p.nx * side * dist;
    const tz = p.z + p.nz * side * dist;
    if (!isClearOfTrack(tx, tz, track.halfWidth + 12)) continue;
    const sc = 0.8 + rand() * 0.75;
    mat4.compose(new THREE.Vector3(tx, CITY_GROUND_Y + 2.0 * sc, tz), quat.set(0, 0, 0, 1), new THREE.Vector3(sc, sc, sc));
    trunkInst.setMatrixAt(ti++, mat4);
    tint.setHSL(0.34 + (rand() - 0.5) * 0.05, 0.44 + rand() * 0.12, 0.065 + rand() * 0.03);
    mat4.compose(new THREE.Vector3(tx, CITY_GROUND_Y + 5.6 * sc, tz), quat, new THREE.Vector3(sc * 1.05, sc * 1.05, sc * 1.05));
    foliageInst.setMatrixAt(fi, mat4);
    foliageInst.setColorAt(fi, tint);
    fi++;
    tint.offsetHSL(0.01, 0.02, 0.022);
    mat4.compose(new THREE.Vector3(tx, CITY_GROUND_Y + 8.5 * sc, tz), quat, new THREE.Vector3(sc * 0.72, sc * 0.85, sc * 0.72));
    foliageInst.setMatrixAt(fi, mat4);
    foliageInst.setColorAt(fi, tint);
    fi++;
  }
  trunkInst.count = ti;
  foliageInst.count = fi;
  if (foliageInst.instanceColor) foliageInst.instanceColor.needsUpdate = true;
  group.add(trunkInst, foliageInst);

  // --- Mainline NEXCO Toll Plaza Tangent-Aligned at track.tollS ---
  const plazaPt = sampleTrackAt(track, track.tollS);
  const plazaGroup = new THREE.Group();
  plazaGroup.position.set(plazaPt.x, 0, plazaPt.z);
  plazaGroup.rotation.y = plazaPt.heading;
  group.add(plazaGroup);

  const canopyMat = trackRes(new THREE.MeshStandardMaterial({ color: 0xdbe2ea, roughness: 0.36, metalness: 0.44 }));
  const canopyRoof = new THREE.Mesh(trackRes(new THREE.BoxGeometry(20.5, 0.92, 13.5)), canopyMat);
  canopyRoof.position.set(0, 6.4, 0);
  canopyRoof.castShadow = true;
  plazaGroup.add(canopyRoof);

  const archMat = trackRes(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.72 }));
  [-5.2, 5.2].forEach((oz) => {
    const beam = new THREE.Mesh(trackRes(new THREE.BoxGeometry(21.2, 0.36, 0.36)), archMat);
    beam.position.set(0, 7.05, oz);
    plazaGroup.add(beam);
  });

  const nexcoTex = trackRes(createNexcoPlateTex());
  const nexcoSign = new THREE.Mesh(
    trackRes(new THREE.PlaneGeometry(3.8, 1.45)),
    trackRes(new THREE.MeshStandardMaterial({ map: nexcoTex, roughness: 0.35 })),
  );
  nexcoSign.position.set(7.2, 7.55, 6.82);
  plazaGroup.add(nexcoSign);

  const ledTex = trackRes(createLedInfoBoardTex());
  const ledBoard = new THREE.Mesh(
    trackRes(new THREE.BoxGeometry(9.6, 2.35, 0.25)),
    trackRes(new THREE.MeshStandardMaterial({ map: ledTex, emissiveMap: ledTex, emissive: 0xffffff, emissiveIntensity: 0.48 })),
  );
  ledBoard.position.set(-1.2, 7.8, 6.85);
  plazaGroup.add(ledBoard);

  const etcRoadTex = trackRes(createEtcBlueRoadTex(aniso));
  const etcRoadMat = trackRes(
    new THREE.MeshStandardMaterial({ map: etcRoadTex, roughness: 0.72, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  const stopEtcTex = trackRes(createStopEtcSignTex());
  const stopEtcMat = trackRes(
    new THREE.MeshStandardMaterial({ map: stopEtcTex, emissiveMap: stopEtcTex, emissive: 0xffffff, emissiveIntensity: 0.2 }),
  );
  const km20Tex = trackRes(create20KmBoardTex());
  const km20Mat = trackRes(new THREE.MeshStandardMaterial({ map: km20Tex, roughness: 0.4 }));
  const vertRedTex = trackRes(createStopVerticalRedTex());
  const vertRedMat = trackRes(new THREE.MeshStandardMaterial({ map: vertRedTex, roughness: 0.4 }));
  const zebraTex = trackRes(createZebraBarTex());
  const zebraMat = trackRes(new THREE.MeshStandardMaterial({ map: zebraTex, roughness: 0.45 }));
  const boothMat = trackRes(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.25 }));
  const hazardMat = trackRes(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.55 }));

  const tollBars: TollGateBar[] = [];
  const crashDrums: CrashDrum[] = [];
  const localLaneOffsets = [-4.0, 0.0, 4.0];

  localLaneOffsets.forEach((lx, idx) => {
    const laneDef = TOLL_LANES[idx];
    const apron = new THREE.Mesh(trackRes(new THREE.PlaneGeometry(3.1, 18)), etcRoadMat);
    apron.rotation.x = -Math.PI / 2;
    apron.position.set(lx, 0.028, 10.5);
    plazaGroup.add(apron);

    if (idx < 2) {
      const sign = new THREE.Mesh(trackRes(new THREE.BoxGeometry(2.5, 1.55, 0.16)), stopEtcMat);
      sign.position.set(lx, 5.2, 6.82);
      plazaGroup.add(sign);
    } else {
      const fareTex = trackRes(createFareBoardTex(laneDef.label, '510'));
      const fare = new THREE.Mesh(
        trackRes(new THREE.BoxGeometry(1.9, 1.9, 0.16)),
        trackRes(new THREE.MeshStandardMaterial({ map: fareTex })),
      );
      fare.position.set(lx, 5.1, 6.82);
      plazaGroup.add(fare);
    }

    const pivot = new THREE.Group();
    pivot.position.set(lx - 1.5, 1.05, -3.5);
    const barMesh = new THREE.Mesh(trackRes(new THREE.BoxGeometry(2.9, 0.13, 0.1)), zebraMat);
    barMesh.position.set(1.45, 0, 0);
    pivot.add(barMesh);
    plazaGroup.add(pivot);

    const barWorld = new THREE.Vector3(lx, 1.05, -3.5);
    barWorld.applyAxisAngle(yAxis, plazaPt.heading);
    tollBars.push({
      pivot,
      worldX: plazaPt.x + barWorld.x,
      worldZ: plazaPt.z + barWorld.z,
      broken: false,
      angle: 0,
      targetAngle: 0,
    });
  });

  // 4 concrete booth islands aligned along track tangent
  [-6.2, -2.0, 2.0, 6.2].forEach((ix, i) => {
    const island = new THREE.Mesh(trackRes(new THREE.BoxGeometry(1.15, 0.48, 14.5)), concreteMat);
    island.position.set(ix, 0.24, 0);
    plazaGroup.add(island);
    const booth = new THREE.Mesh(trackRes(new THREE.BoxGeometry(0.95, 2.4, 2.8)), boothMat);
    booth.position.set(ix, 1.65, 0.8);
    plazaGroup.add(booth);
    const signBoard = new THREE.Mesh(
      trackRes(new THREE.BoxGeometry(0.75, 1.45, 0.1)),
      i % 2 === 0 ? km20Mat : vertRedMat,
    );
    signBoard.position.set(ix, 2.25, 7.35);
    plazaGroup.add(signBoard);

    const drumGeo = trackRes(new THREE.CylinderGeometry(0.42, 0.44, 0.88, 12));
    const localDrum = new THREE.Vector3(ix, 0.44, 8.2);
    localDrum.applyAxisAngle(yAxis, plazaPt.heading);
    const drum = new THREE.Mesh(drumGeo, hazardMat);
    drum.position.set(plazaPt.x + localDrum.x, 0.44, plazaPt.z + localDrum.z);
    group.add(drum);
    crashDrums.push({
      mesh: drum,
      baseX: drum.position.x,
      baseZ: drum.position.z,
      x: drum.position.x,
      z: drum.position.z,
      vx: 0,
      vz: 0,
      hit: false,
      spin: 0,
    });
  });

  void TOLL_ISLANDS_X;

  const applySurface = (surface: RoadSurfaceKey) => {
    const s = roadSets[surface];
    const p = ROAD_SURFACES[surface];
    roadMat.map = s.albedo;
    roadMat.bumpMap = s.bump;
    roadMat.roughnessMap = s.roughness;
    roadMat.roughness = p.roughness;
    roadMat.metalness = p.metalness;
    roadMat.bumpScale = surface === 'ice' ? 0.025 : surface === 'wet' ? 0.04 : 0.06;
    roadMat.needsUpdate = true;
  };

  const applyTimeOfDay = (tod: TimeOfDayKey) => {
    skyMat.map = skyTexMap[tod];
    skyMat.needsUpdate = true;
    const isNight = tod === 'night';
    const isEve = tod === 'evening';
    lampBulbMat.emissiveIntensity = isNight ? 3.2 : isEve ? 1.8 : 0.15;
    streetLights.forEach((pt) => {
      pt.color.setHex(0xffb454);
      pt.intensity = isNight ? 44 : isEve ? 22 : 0;
    });
    roadMat.color.setHex(isNight ? 0x566478 : isEve ? 0xd2beb2 : 0xffffff);
    roadMat.envMapIntensity = isNight ? 0.18 : isEve ? 0.42 : 0.65;
    wallMat.color.setHex(isNight ? 0x4b586b : isEve ? 0xd8c3b8 : 0xffffff);
    parapetMat.color.setHex(isNight ? 0x475264 : isEve ? 0xc2b2aa : 0x9ca3af);
    railMat.color.setHex(isNight ? 0x627082 : isEve ? 0xdccbc0 : 0xffffff);
    concreteMat.color.setHex(isNight ? 0x384252 : isEve ? 0x8f827c : 0x6b7280);
    lineMat.color.setHex(isNight ? 0xc6d3e3 : 0xf1f5f9);
    glassBarrierMat.color.setHex(isNight ? 0x263f59 : isEve ? 0xd6b0a0 : 0xa5d2ec);
    bldgMats.forEach((m, i) => {
      m.map = isNight ? bldgNightTex[i] : bldgDayTex[i];
      m.color.setHex(isNight ? 0x9fb2cc : bldgTints[i]);
      m.emissiveMap = isNight ? bldgNightTex[i] : null;
      m.emissive.setHex(isNight ? 0xffe4b8 : 0x000000);
      m.emissiveIntensity = isNight ? 0.85 : 0;
      m.envMapIntensity = isNight ? 0.15 : 0.35;
      m.needsUpdate = true;
    });
    cityGroundMat.color.setHex(isNight ? 0x0c121b : isEve ? 0x6d5b54 : 0xd8dee6);
    foliageMat.color.setHex(isNight ? 0x42524c : isEve ? 0xb59c8c : 0xd8e0d8);
    mtnMat.color.setHex(isNight ? 0x0b1220 : isEve ? 0x4a3842 : 0x4b5c70);
  };

  const resetProps = () => {
    tollBars.forEach((tb) => {
      tb.broken = false;
      tb.angle = 0;
      tb.targetAngle = 0;
      tb.pivot.rotation.set(0, 0, 0);
    });
    crashDrums.forEach((d) => {
      d.x = d.baseX;
      d.z = d.baseZ;
      d.vx = 0;
      d.vz = 0;
      d.hit = false;
      d.spin = 0;
      d.mesh.position.set(d.baseX, 0.44, d.baseZ);
      d.mesh.rotation.set(0, 0, 0);
    });
  };

  return {
    group,
    skyMesh,
    roadMat,
    lampBulbMat,
    streetLights,
    tollBars,
    crashDrums,
    applySurface,
    applyTimeOfDay,
    resetProps,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

/** Re-export lane number decal builder helper usage guard */
export { createLaneNumberTexture };
