import * as THREE from 'three';
import { ROAD_SURFACES, TOLL_ISLANDS_X, TOLL_LANES } from './constants';
import {
  create20KmBoardTex,
  createBuildingFacadeTexture,
  createCrosswalkTexture,
  createEtcBlueRoadTex,
  createFareBoardTex,
  createGuardrailTexture,
  createLaneNumberTexture,
  createLedInfoBoardTex,
  createNexcoPlateTex,
  createRoadTextures,
  createShopfrontTexture,
  createSidewalkTexture,
  createSkyDomeTexture,
  createSoundWallTexture,
  createStopEtcSignTex,
  createStopVerticalRedTex,
  createTrafficSignalTexture,
  createZebraBarTex,
  type RoadTextureSet,
} from './textures';
import { sampleTrackAt, type TrackData } from './track';
import type { RoadSurfaceKey, TimeOfDayKey } from './types';

export interface TollGateBar {
  pivot: THREE.Group;
  worldX: number;
  worldY: number;
  worldZ: number;
  broken: boolean;
  angle: number;
  targetAngle: number;
}

export interface CrashDrum {
  mesh: THREE.Mesh;
  baseX: number;
  baseY: number;
  baseZ: number;
  x: number;
  y: number;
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

/** Helper: compute exact world Y of a track lateral offset including real 3D elevation + banking! */
export function trackOffsetY(p: { y: number; bank: number }, offset: number): number {
  return p.y + offset * Math.sin(p.bank);
}

/** Create upward-facing (+Y) 3D track ribbon geometry with real elevation and superelevation banking. */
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
    pos.push(p.x + p.nx * oL, trackOffsetY(p, oL) + yOffset, p.z + p.nz * oL);
    pos.push(p.x + p.nx * oR, trackOffsetY(p, oR) + yOffset, p.z + p.nz * oR);
    uvs.push(0, s / uvMetersPerTile);
    uvs.push(1, s / uvMetersPerTile);
    if (i < count - 1) {
      const k = i * 2;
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

/** Build continuous vertical wall/girder strip following full 3D elevation and banking. */
function buildTrackWall(
  track: TrackData,
  sideSign: -1 | 1,
  insetFromEdge: number,
  yBottomOffset: number,
  yTopOffset: number,
  uvMetersPerTile = 8,
  floorFixedY?: number,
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
    const baseEdgeY = trackOffsetY(p, off);
    const yBot = floorFixedY !== undefined ? floorFixedY : baseEdgeY + yBottomOffset;
    const yTop = baseEdgeY + yTopOffset;
    pos.push(x, yBot, z);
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

function createCityGridTexture(aniso: number, isLocal: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = isLocal ? '#363b42' : '#242b33';
  ctx.fillRect(0, 0, 512, 512);
  ctx.fillStyle = isLocal ? '#434952' : '#2d3740';
  for (let y = 16; y < 512; y += 128) {
    for (let x = 16; x < 512; x += 128) {
      ctx.fillRect(x, y, 96, 96);
    }
  }
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.14)';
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

  const isLocal = track.roadKind === 'local';
  const CITY_GROUND_Y = isLocal ? -0.9 : -11.5;

  const b = track.bounds;
  const spanX = Math.max(1200, b.maxX - b.minX);
  const spanZ = Math.max(1200, b.maxZ - b.minZ);
  const worldSpan = Math.max(spanX, spanZ) * 2.8 + 1800;
  const skyRadius = 1750; // safely inside camera.far (6000)

  // --- Sky Dome + Visible Sun Disc ---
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
  const skyMesh = new THREE.Mesh(trackRes(new THREE.SphereGeometry(skyRadius, 36, 22)), skyMat);
  group.add(skyMesh);

  // Subtle sun disc attached to sky dome so it stays centered on camera
  const sunDiscMat = trackRes(
    new THREE.MeshBasicMaterial({ color: 0xfff7dc, fog: false, depthWrite: false }),
  );
  const sunDisc = new THREE.Mesh(trackRes(new THREE.SphereGeometry(52, 16, 12)), sunDiscMat);
  sunDisc.position.set(620, 660, -1200);
  skyMesh.add(sunDisc);

  // --- Metropolitan Urban Ground Grid beneath Elevated/Local Road ---
  const cityFloorTex = trackRes(createCityGridTexture(aniso, isLocal));
  const cityGroundMat = trackRes(
    new THREE.MeshStandardMaterial({
      map: cityFloorTex,
      roughness: 0.96,
      metalness: 0.04,
      envMapIntensity: 0.2,
    }),
  );
  const ground = new THREE.Mesh(trackRes(new THREE.PlaneGeometry(worldSpan, worldSpan)), cityGroundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set((b.minX + b.maxX) * 0.5, CITY_GROUND_Y, (b.minZ + b.maxZ) * 0.5);
  group.add(ground);

  // --- Distant Metropolitan Horizon Silhouette ---
  const mtnMat = trackRes(
    new THREE.MeshStandardMaterial({ color: 0x4b5c70, roughness: 1.0, metalness: 0.0, envMapIntensity: 0.12 }),
  );
  const mtnGeo = trackRes(new THREE.ConeGeometry(250, 175, 7));
  const cxAll = (b.minX + b.maxX) * 0.5;
  const czAll = (b.minZ + b.maxZ) * 0.5;
  const mtnRingR = Math.max(spanX, spanZ) * 0.95 + 750;
  for (let i = 0; i < 24; i++) {
    const ang = (i / 24) * Math.PI * 2;
    const m = new THREE.Mesh(mtnGeo, mtnMat);
    m.position.set(
      cxAll + Math.cos(ang) * mtnRingR,
      CITY_GROUND_Y + 45 + (i % 3) * 26,
      czAll + Math.sin(ang) * mtnRingR,
    );
    m.scale.set(1.4 + (i % 3) * 0.4, 0.78 + ((i * 5) % 4) * 0.22, 1.1);
    m.rotation.y = ang;
    group.add(m);
  }

  // --- PBR Elevated/Local Asphalt Deck (3D Elevation + Banking!) ---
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
      bumpScale: 0.065,
      roughnessMap: roadSets.dry.roughness,
      roughness: ROAD_SURFACES.dry.roughness,
      metalness: ROAD_SURFACES.dry.metalness,
      envMapIntensity: 0.65,
    }),
  );
  const roadMesh = new THREE.Mesh(
    trackRes(buildTrackRibbon(track, (hw) => -hw, (hw) => hw, 0, 22)),
    roadMat,
  );
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Reusable architectural materials (updated per timeOfDay)
  const concreteMat = trackRes(
    new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.88, metalness: 0.08, envMapIntensity: 0.3 }),
  );
  const parapetMat = trackRes(
    new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.8, metalness: 0.12, side: THREE.DoubleSide }),
  );
  const railTex = trackRes(createGuardrailTexture(aniso));
  railTex.wrapS = THREE.RepeatWrapping;
  const railMat = trackRes(
    new THREE.MeshStandardMaterial({ map: railTex, roughness: 0.32, metalness: 0.78, side: THREE.DoubleSide }),
  );
  const wallTex = trackRes(createSoundWallTexture(aniso));
  wallTex.wrapS = THREE.RepeatWrapping;
  const wallMat = trackRes(
    new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.74, metalness: 0.16, side: THREE.DoubleSide }),
  );
  const glassBarrierMat = trackRes(
    new THREE.MeshStandardMaterial({
      color: 0xa5d2ec,
      roughness: 0.14,
      metalness: 0.28,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
    }),
  );
  const lineMat = trackRes(
    new THREE.MeshBasicMaterial({
      color: 0xf1f5f9,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );

  // Solid White Edge Lines
  group.add(
    new THREE.Mesh(trackRes(buildTrackRibbon(track, (hw) => -hw + 0.42, (hw) => -hw + 0.64, 0.02, 10)), lineMat),
    new THREE.Mesh(trackRes(buildTrackRibbon(track, (hw) => hw - 0.64, (hw) => hw - 0.42, 0.02, 10)), lineMat),
  );

  const mat4 = new THREE.Matrix4();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const quat = new THREE.Quaternion();
  const oneScale = new THREE.Vector3(1, 1, 1);
  const orientOnTrack = (p: { heading: number; slope: number; bank: number }) => {
    euler.set(Math.atan(p.slope), p.heading, p.bank, 'YXZ');
    quat.setFromEuler(euler);
  };

  if (isLocal) {
    // --- LOCAL SURFACE ROAD (一般道): Sidewalks, Curbs, Crosswalks, Traffic Lights ---
    const sidewalkTex = trackRes(createSidewalkTexture(aniso));
    sidewalkTex.wrapS = THREE.RepeatWrapping;
    sidewalkTex.wrapT = THREE.RepeatWrapping;
    const sidewalkMat = trackRes(
      new THREE.MeshStandardMaterial({ map: sidewalkTex, roughness: 0.88, metalness: 0.05 }),
    );
    const curbMat = trackRes(
      new THREE.MeshStandardMaterial({ color: 0xb0b8c1, roughness: 0.82, metalness: 0.08 }),
    );
    group.add(
      new THREE.Mesh(trackRes(buildTrackRibbon(track, (hw) => -hw - 4.2, (hw) => -hw, 0.16, 12)), sidewalkMat),
      new THREE.Mesh(trackRes(buildTrackRibbon(track, (hw) => hw, (hw) => hw + 4.2, 0.16, 12)), sidewalkMat),
      new THREE.Mesh(trackRes(buildTrackWall(track, -1, 0.0, -0.1, 0.18, 8)), curbMat),
      new THREE.Mesh(trackRes(buildTrackWall(track, 1, 0.0, -0.1, 0.18, 8)), curbMat),
      // Supporting embankment slope down to city floor when local road goes up a hill!
      new THREE.Mesh(trackRes(buildTrackWall(track, -1, 4.2, 0, 0.16, 16, CITY_GROUND_Y)), concreteMat),
      new THREE.Mesh(trackRes(buildTrackWall(track, 1, 4.2, 0, 0.16, 16, CITY_GROUND_Y)), concreteMat),
    );

    // Crosswalks + Overhead Japanese Traffic Lights every ~160m
    const cwTex = trackRes(createCrosswalkTexture(aniso));
    const cwMat = trackRes(
      new THREE.MeshBasicMaterial({ map: cwTex, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }),
    );
    const cwGeo = trackRes(new THREE.PlaneGeometry(track.halfWidth * 1.9, 4.2));
    cwGeo.rotateX(-Math.PI / 2);

    const poleMat = trackRes(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.72 }));
    const sigGreenTex = trackRes(createTrafficSignalTexture('green'));
    const sigMat = trackRes(
      new THREE.MeshStandardMaterial({ map: sigGreenTex, emissiveMap: sigGreenTex, emissive: 0xffffff, emissiveIntensity: 0.65 }),
    );

    for (let s = 120; s < track.totalLength; s += 165) {
      const p = sampleTrackAt(track, s);
      orientOnTrack(p);
      const cw = new THREE.Mesh(cwGeo, cwMat);
      cw.position.set(p.x, p.y + 0.03, p.z);
      cw.quaternion.copy(quat);
      group.add(cw);

      // Signal gantry pole on right sidewalk + overhanging arm
      const sg = new THREE.Group();
      sg.position.set(p.x, p.y, p.z);
      sg.quaternion.copy(quat);
      const pole = new THREE.Mesh(trackRes(new THREE.CylinderGeometry(0.14, 0.18, 6.2, 8)), poleMat);
      pole.position.set(p.halfWidth + 1.1, 3.1, 0);
      sg.add(pole);
      const arm = new THREE.Mesh(trackRes(new THREE.BoxGeometry(9.6, 0.18, 0.18)), poleMat);
      arm.position.set(p.halfWidth - 3.6, 5.75, 0);
      sg.add(arm);
      const box = new THREE.Mesh(trackRes(new THREE.BoxGeometry(1.75, 0.62, 0.24)), sigMat);
      box.position.set(2.0, 5.42, 0.16);
      sg.add(box);
      const box2 = new THREE.Mesh(trackRes(new THREE.BoxGeometry(1.75, 0.62, 0.24)), sigMat);
      box2.position.set(-2.0, 5.42, 0.16);
      sg.add(box2);
      group.add(sg);
    }
  } else {
    // --- ELEVATED EXPRESSWAY (首都高): Box Girder Sides, Parapets, W-Beam Guardrails, Acoustic Barriers ---
    group.add(
      new THREE.Mesh(trackRes(buildTrackWall(track, -1, 0.28, DECK_DROP_Y, 0.02, 16)), concreteMat),
      new THREE.Mesh(trackRes(buildTrackWall(track, 1, 0.28, DECK_DROP_Y, 0.02, 16)), concreteMat),
      new THREE.Mesh(trackRes(buildTrackWall(track, -1, 0.16, 0, 1.05, 10)), parapetMat),
      new THREE.Mesh(trackRes(buildTrackWall(track, 1, 0.16, 0, 1.05, 10)), parapetMat),
      new THREE.Mesh(trackRes(buildTrackWall(track, -1, -0.02, 0.35, 0.82, 6)), railMat),
      new THREE.Mesh(trackRes(buildTrackWall(track, 1, -0.02, 0.35, 0.82, 6)), railMat),
      new THREE.Mesh(trackRes(buildTrackWall(track, -1, 0.25, 1.05, 2.25, 10)), wallMat),
      new THREE.Mesh(trackRes(buildTrackWall(track, 1, 0.25, 1.05, 2.25, 10)), wallMat),
      new THREE.Mesh(trackRes(buildTrackWall(track, -1, 0.25, 2.25, 3.1, 10)), glassBarrierMat),
      new THREE.Mesh(trackRes(buildTrackWall(track, 1, 0.25, 2.25, 3.1, 10)), glassBarrierMat),
    );
  }

  // Instanced Dashed Lane Dividers (3D pitch + bank aligned!)
  const dashGeo = trackRes(new THREE.PlaneGeometry(0.18, 3.0));
  dashGeo.rotateX(-Math.PI / 2);
  const dashCount = Math.ceil(track.totalLength / 12) * 2 + 4;
  const dashInst = new THREE.InstancedMesh(dashGeo, lineMat, dashCount);
  let di = 0;
  for (let s = 0; s < track.totalLength; s += 12) {
    const p = sampleTrackAt(track, s);
    orientOnTrack(p);
    if (isLocal || Math.abs(s - track.tollS) > 22) {
      [-2.0, 2.0].forEach((off) => {
        if (di < dashInst.count) {
          mat4.compose(
            new THREE.Vector3(p.x + p.nx * off, trackOffsetY(p, off) + 0.025, p.z + p.nz * off),
            quat,
            oneScale,
          );
          dashInst.setMatrixAt(di++, mat4);
        }
      });
    }
  }
  dashInst.count = di;
  group.add(dashInst);

  // Expressway-specific Expansion Joints, Cat's-Eye Studs, Dynamic Height Piers, Chevrons, H-Beams
  if (!isLocal) {
    const jointMat = trackRes(new THREE.MeshStandardMaterial({ color: 0x1e242b, roughness: 0.72, metalness: 0.55 }));
    const jointGeo = trackRes(new THREE.PlaneGeometry(track.halfWidth * 1.94, 0.34));
    jointGeo.rotateX(-Math.PI / 2);
    const jointInst = new THREE.InstancedMesh(jointGeo, jointMat, Math.ceil(track.totalLength / 42) + 4);

    const studGeo = trackRes(new THREE.BoxGeometry(0.16, 0.05, 0.16));
    const studMat = trackRes(
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, emissive: 0xf59e0b, emissiveIntensity: 0.95, roughness: 0.2 }),
    );
    const studInst = new THREE.InstancedMesh(studGeo, studMat, Math.ceil(track.totalLength / 16) * 2 + 4);

    const pierGeo = trackRes(new THREE.BoxGeometry(2.8, 1.0, 2.4)); // scaled dynamically per elevation height!
    const capGeo = trackRes(new THREE.BoxGeometry(track.halfWidth * 2.0, 1.4, 2.9));
    const pierCount = Math.ceil(track.totalLength / 48) + 4;
    const pierInst = new THREE.InstancedMesh(pierGeo, concreteMat, pierCount);
    const capInst = new THREE.InstancedMesh(capGeo, concreteMat, pierCount);

    const chevTex = trackRes(createChevronTexture());
    const chevMat = trackRes(
      new THREE.MeshStandardMaterial({ map: chevTex, emissiveMap: chevTex, emissive: 0xffffff, emissiveIntensity: 0.3 }),
    );
    const chevGeo = trackRes(new THREE.BoxGeometry(1.15, 1.05, 0.12));
    const chevInst = new THREE.InstancedMesh(chevGeo, chevMat, Math.min(260, track.points.length));

    const hBeamGeo = trackRes(new THREE.BoxGeometry(0.18, 3.2, 0.18));
    const hBeamMat = trackRes(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.65 }));
    const hBeamInst = new THREE.InstancedMesh(hBeamGeo, hBeamMat, Math.ceil(track.totalLength / 16) * 2 + 4);

    let ji = 0;
    let si = 0;
    let pi = 0;
    let chi = 0;
    let hbi = 0;
    const uprightQuat = new THREE.Quaternion();
    const yAxis = new THREE.Vector3(0, 1, 0);

    for (let s = 0; s < track.totalLength; s += 16) {
      const p = sampleTrackAt(track, s);
      orientOnTrack(p);
      [-1, 1].forEach((side) => {
        const offStud = side * (p.halfWidth - 0.55);
        if (si < studInst.count) {
          mat4.compose(
            new THREE.Vector3(p.x + p.nx * offStud, trackOffsetY(p, offStud) + 0.035, p.z + p.nz * offStud),
            quat,
            oneScale,
          );
          studInst.setMatrixAt(si++, mat4);
        }
        const offH = side * (p.halfWidth + 0.2);
        if (hbi < hBeamInst.count) {
          uprightQuat.setFromAxisAngle(yAxis, p.heading);
          mat4.compose(
            new THREE.Vector3(p.x + p.nx * offH, trackOffsetY(p, offH) + 1.55, p.z + p.nz * offH),
            uprightQuat,
            oneScale,
          );
          hBeamInst.setMatrixAt(hbi++, mat4);
        }
      });

      if (Math.abs(p.curvature) > 0.0024 && chi < chevInst.count) {
        const outsideSign = p.curvature > 0 ? 1 : -1;
        const off = outsideSign * (p.halfWidth - 0.08);
        uprightQuat.setFromAxisAngle(yAxis, p.heading);
        mat4.compose(
          new THREE.Vector3(p.x + p.nx * off, trackOffsetY(p, off) + 1.48, p.z + p.nz * off),
          uprightQuat,
          oneScale,
        );
        chevInst.setMatrixAt(chi++, mat4);
      }
    }

    for (let s = 0; s < track.totalLength; s += 42) {
      const p = sampleTrackAt(track, s);
      orientOnTrack(p);
      if (ji < jointInst.count) {
        mat4.compose(new THREE.Vector3(p.x, p.y + 0.018, p.z), quat, oneScale);
        jointInst.setMatrixAt(ji++, mat4);
      }
    }

    for (let s = 0; s < track.totalLength; s += 48) {
      const p = sampleTrackAt(track, s);
      uprightQuat.setFromAxisAngle(yAxis, p.heading);
      if (pi < pierInst.count) {
        const topY = p.y + DECK_DROP_Y;
        const pierH = Math.max(1.5, topY - CITY_GROUND_Y + 0.5);
        mat4.compose(
          new THREE.Vector3(p.x, CITY_GROUND_Y + pierH * 0.5, p.z),
          uprightQuat,
          new THREE.Vector3(1, pierH, 1),
        );
        pierInst.setMatrixAt(pi, mat4);
        mat4.compose(new THREE.Vector3(p.x, topY - 0.45, p.z), quat, oneScale);
        capInst.setMatrixAt(pi, mat4);
        pi++;
      }
    }

    jointInst.count = ji;
    studInst.count = si;
    pierInst.count = pi;
    capInst.count = pi;
    chevInst.count = chi;
    hBeamInst.count = hbi;
    group.add(jointInst, studInst, pierInst, capInst, chevInst, hBeamInst);
  }

  // --- Arched Streetlamps + Night PointLight Pool (follows 3D elevation!) ---
  const lampBulbMat = trackRes(
    new THREE.MeshStandardMaterial({
      color: 0xfff8e7,
      emissive: 0xffc670,
      emissiveIntensity: 0.2,
      roughness: 0.2,
    }),
  );
  const poleMat = trackRes(new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.42, metalness: 0.72 }));
  const lampStep = isLocal ? 44 : 54;
  const lampCount = Math.ceil(track.totalLength / lampStep) + 2;
  const poleGeo = trackRes(new THREE.CylinderGeometry(0.1, 0.15, 8.6, 8));
  const armGeo = trackRes(new THREE.BoxGeometry(2.5, 0.14, 0.14));
  const bulbGeo = trackRes(new THREE.BoxGeometry(0.95, 0.1, 0.34));
  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, lampCount);
  const armInst = new THREE.InstancedMesh(armGeo, poleMat, lampCount);
  const bulbInst = new THREE.InstancedMesh(bulbGeo, lampBulbMat, lampCount);
  const streetLights: THREE.PointLight[] = [];
  const yAxis = new THREE.Vector3(0, 1, 0);
  const uprightQ = new THREE.Quaternion();

  let li = 0;
  for (let s = 26; s < track.totalLength; s += lampStep) {
    if (!isLocal && Math.abs(s - track.tollS) < 34) continue;
    const p = sampleTrackAt(track, s);
    uprightQ.setFromAxisAngle(yAxis, p.heading);
    const poleOff = p.halfWidth + (isLocal ? 1.8 : 0.55);
    const px = p.x + p.nx * poleOff;
    const pz = p.z + p.nz * poleOff;
    const baseY = trackOffsetY(p, p.halfWidth);
    mat4.compose(new THREE.Vector3(px, baseY + 4.3, pz), uprightQ, oneScale);
    poleInst.setMatrixAt(li, mat4);
    const ax = p.x + p.nx * (poleOff - 1.15);
    const az = p.z + p.nz * (poleOff - 1.15);
    mat4.compose(new THREE.Vector3(ax, baseY + 8.55, az), uprightQ, oneScale);
    armInst.setMatrixAt(li, mat4);
    const bx = p.x + p.nx * (poleOff - 2.2);
    const bz = p.z + p.nz * (poleOff - 2.2);
    mat4.compose(new THREE.Vector3(bx, baseY + 8.42, bz), uprightQ, oneScale);
    bulbInst.setMatrixAt(li, mat4);
    if (streetLights.length < 6) {
      const pt = new THREE.PointLight(0xffb454, 0, 62, 1.35);
      pt.position.set(bx, baseY + 8.1, bz);
      group.add(pt);
      streetLights.push(pt);
    }
    li++;
  }
  poleInst.count = li;
  armInst.count = li;
  bulbInst.count = li;
  group.add(poleInst, armInst, bulbInst);

  // --- Tokyo Skyline Towers (or Retail Storefronts along Local Roads!) ---
  const bldgDayTex = [0, 1, 2, 3].map((i) =>
    trackRes(isLocal ? createShopfrontTexture(i, false) : createBuildingFacadeTexture(false, i)),
  );
  const bldgNightTex = [0, 1, 2, 3].map((i) =>
    trackRes(isLocal ? createShopfrontTexture(i, true) : createBuildingFacadeTexture(true, i)),
  );
  const bldgTints = [0xdbe4ee, 0xc9d5e2, 0xe2e6ea, 0xbecad8];
  const bldgMats = bldgDayTex.map((tex, i) =>
    trackRes(
      new THREE.MeshStandardMaterial({
        map: tex,
        color: bldgTints[i],
        roughness: isLocal ? 0.72 : 0.56,
        metalness: isLocal ? 0.14 : 0.34,
        envMapIntensity: 0.42,
        emissive: 0x000000,
        emissiveIntensity: 0,
      }),
    ),
  );
  const bldgGeo = trackRes(new THREE.BoxGeometry(1, 1, 1));
  const beaconMat = trackRes(new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  const beaconGeo = trackRes(new THREE.SphereGeometry(0.65, 8, 8));

  let seed = isLocal ? 2026 : 7331;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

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

  const bldgStep = Math.max(isLocal ? 24 : 36, track.totalLength / (isLocal ? 90 : 72));
  let bi = 0;
  for (let s = 0; s < track.totalLength; s += bldgStep) {
    const p = sampleTrackAt(track, s);
    [-1, 1].forEach((side) => {
      if (rand() < (isLocal ? 0.1 : 0.18)) return;
      const w = isLocal ? 14 + rand() * 14 : 18 + rand() * 36;
      const d = isLocal ? 14 + rand() * 14 : 18 + rand() * 32;
      const h = isLocal ? 16 + rand() * 34 : 30 + rand() * 124;
      const dist = isLocal
        ? track.halfWidth + 12 + rand() * 18 + Math.max(w, d) * 0.45
        : 42 + rand() * 120 + Math.max(w, d) * 0.6;
      const bx = p.x + p.nx * side * dist;
      const bz = p.z + p.nz * side * dist;
      const clearDist = isLocal
        ? Math.max(w, d) * 0.6 + track.halfWidth + 5.5
        : Math.max(w, d) * 0.72 + track.halfWidth + 16;
      if (!isClearOfTrack(bx, bz, clearDist)) return;

      const baseY = isLocal ? p.y - 0.5 : CITY_GROUND_Y;
      const mesh = new THREE.Mesh(bldgGeo, bldgMats[bi % bldgMats.length]);
      mesh.position.set(bx, baseY + h * 0.5, bz);
      mesh.scale.set(w, h, d);
      mesh.rotation.y = p.heading + (isLocal ? 0 : rand() > 0.5 ? 0 : Math.PI * 0.5);
      group.add(mesh);

      if (!isLocal && h > 68) {
        const ph = new THREE.Mesh(bldgGeo, concreteMat);
        ph.position.set(bx, baseY + h + 3.5, bz);
        ph.scale.set(w * 0.42, 7, d * 0.42);
        ph.rotation.y = mesh.rotation.y;
        group.add(ph);
        const bc = new THREE.Mesh(beaconGeo, beaconMat);
        bc.position.set(bx, baseY + h + 8.5, bz);
        group.add(bc);
      }
      bi++;
    });
  }

  // --- Deep-Green Layered Evergreen Trees (plus sidewalk street trees on local roads!) ---
  const trunkMat = trackRes(
    new THREE.MeshStandardMaterial({ color: 0x3b2e22, roughness: 0.96, envMapIntensity: 0.1 }),
  );
  const foliageMat = trackRes(
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0.0, envMapIntensity: 0.06 }),
  );
  const trunkGeo = trackRes(new THREE.CylinderGeometry(0.24, 0.42, 4.0, 6));
  const crownGeo = trackRes(isLocal ? new THREE.IcosahedronGeometry(2.3, 1) : new THREE.ConeGeometry(2.7, 6.2, 7));
  const maxTrees = 260;
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, maxTrees);
  const foliageInst = new THREE.InstancedMesh(crownGeo, foliageMat, maxTrees * 2);
  let ti = 0;
  let fi = 0;
  const tint = new THREE.Color();
  const idQ = new THREE.Quaternion();

  for (let i = 0; i < 340 && ti < maxTrees; i++) {
    const s = isLocal ? (i * 22) % track.totalLength : rand() * track.totalLength;
    const p = sampleTrackAt(track, s);
    const side = isLocal ? (i % 2 === 0 ? 1 : -1) : rand() > 0.5 ? 1 : -1;
    const dist = isLocal ? track.halfWidth + 2.8 : 20 + rand() * 58;
    const tx = p.x + p.nx * side * dist;
    const tz = p.z + p.nz * side * dist;
    if (!isLocal && !isClearOfTrack(tx, tz, track.halfWidth + 12)) continue;
    const baseY = isLocal ? p.y + 0.15 : CITY_GROUND_Y;
    const sc = isLocal ? 0.65 + rand() * 0.25 : 0.8 + rand() * 0.78;
    mat4.compose(new THREE.Vector3(tx, baseY + 1.9 * sc, tz), idQ, new THREE.Vector3(sc, sc, sc));
    trunkInst.setMatrixAt(ti++, mat4);
    tint.setHSL(0.34 + (rand() - 0.5) * 0.06, 0.42 + rand() * 0.12, 0.07 + rand() * 0.03);
    mat4.compose(new THREE.Vector3(tx, baseY + (isLocal ? 4.4 : 5.6) * sc, tz), idQ, new THREE.Vector3(sc * 1.05, sc * 1.05, sc * 1.05));
    foliageInst.setMatrixAt(fi, mat4);
    foliageInst.setColorAt(fi, tint);
    fi++;
    tint.offsetHSL(0.01, 0.02, 0.02);
    mat4.compose(new THREE.Vector3(tx, baseY + (isLocal ? 5.8 : 8.5) * sc, tz), idQ, new THREE.Vector3(sc * 0.72, sc * 0.82, sc * 0.72));
    foliageInst.setMatrixAt(fi, mat4);
    foliageInst.setColorAt(fi, tint);
    fi++;
  }
  trunkInst.count = ti;
  foliageInst.count = fi;
  if (foliageInst.instanceColor) foliageInst.instanceColor.needsUpdate = true;
  group.add(trunkInst, foliageInst);

  // --- Expressway Mainline NEXCO Toll Plaza (only on expressways!) ---
  const tollBars: TollGateBar[] = [];
  const crashDrums: CrashDrum[] = [];
  if (!isLocal) {
    const plazaPt = sampleTrackAt(track, track.tollS);
    const plazaGroup = new THREE.Group();
    plazaGroup.position.set(plazaPt.x, plazaPt.y, plazaPt.z);
    plazaGroup.rotation.y = plazaPt.heading;
    group.add(plazaGroup);

    const canopyMat = trackRes(new THREE.MeshStandardMaterial({ color: 0xdbe2ea, roughness: 0.34, metalness: 0.48 }));
    const canopyRoof = new THREE.Mesh(trackRes(new THREE.BoxGeometry(20.5, 0.92, 13.5)), canopyMat);
    canopyRoof.position.set(0, 6.4, 0);
    canopyRoof.castShadow = true;
    plazaGroup.add(canopyRoof);

    const archMat = trackRes(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.72 }));
    [-5.2, 5.2].forEach((oz) => {
      const beam = new THREE.Mesh(trackRes(new THREE.BoxGeometry(21.2, 0.36, 0.36)), archMat);
      beam.position.set(0, 6.95, oz);
      plazaGroup.add(beam);
    });

    const nexcoMat = trackRes(
      new THREE.MeshStandardMaterial({
        map: trackRes(createNexcoPlateTex()),
        emissiveMap: trackRes(createNexcoPlateTex()),
        emissive: 0xffffff,
        emissiveIntensity: 0.25,
      }),
    );
    const nexcoBoard = new THREE.Mesh(trackRes(new THREE.PlaneGeometry(3.8, 1.0)), nexcoMat);
    nexcoBoard.position.set(7.6, 6.4, 6.82);
    plazaGroup.add(nexcoBoard);

    const ledMat = trackRes(
      new THREE.MeshStandardMaterial({
        map: trackRes(createLedInfoBoardTex()),
        emissiveMap: trackRes(createLedInfoBoardTex()),
        emissive: 0xffffff,
        emissiveIntensity: 0.55,
      }),
    );
    const ledBoard = new THREE.Mesh(trackRes(new THREE.BoxGeometry(9.6, 1.75, 0.35)), ledMat);
    ledBoard.position.set(0, 8.35, 6.5);
    plazaGroup.add(ledBoard);

    const etcRoadMat = trackRes(
      new THREE.MeshBasicMaterial({
        map: trackRes(createEtcBlueRoadTex(aniso)),
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );
    const zebraMat = trackRes(new THREE.MeshStandardMaterial({ map: trackRes(createZebraBarTex()) }));
    const boothMat = trackRes(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5 }));
    const etcTex = trackRes(createStopEtcSignTex());
    const etcSignMat = trackRes(
      new THREE.MeshStandardMaterial({ map: etcTex, emissiveMap: etcTex, emissive: 0xffffff, emissiveIntensity: 0.25 }),
    );
    const genSignMat = trackRes(
      new THREE.MeshStandardMaterial({ map: etcTex, emissiveMap: etcTex, color: 0xbbe5c8, emissive: 0x22c55e, emissiveIntensity: 0.14 }),
    );
    const fareMat = trackRes(new THREE.MeshStandardMaterial({ map: trackRes(createFareBoardTex('普通車', '¥1,320')) }));
    const km20Mat = trackRes(new THREE.MeshStandardMaterial({ map: trackRes(create20KmBoardTex()) }));
    const vertRedMat = trackRes(new THREE.MeshStandardMaterial({ map: trackRes(createStopVerticalRedTex()) }));
    const hazardMat = trackRes(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 }));

    TOLL_LANES.slice(0, 3).forEach((lane, i) => {
      const strip = new THREE.Mesh(trackRes(new THREE.PlaneGeometry(3.2, 16)), etcRoadMat);
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(lane.x, 0.03, 14);
      plazaGroup.add(strip);

      const sign = new THREE.Mesh(trackRes(new THREE.BoxGeometry(2.8, 1.15, 0.14)), i < 2 ? etcSignMat : genSignMat);
      sign.position.set(lane.x, 5.25, 6.72);
      plazaGroup.add(sign);

      const fare = new THREE.Mesh(trackRes(new THREE.BoxGeometry(1.1, 1.45, 0.1)), fareMat);
      fare.position.set(lane.x + 1.55, 2.2, 5.4);
      plazaGroup.add(fare);

      const pivot = new THREE.Group();
      pivot.position.set(lane.x - 1.55, 1.1, 4.4);
      const bar = new THREE.Mesh(trackRes(new THREE.BoxGeometry(3.15, 0.12, 0.12)), zebraMat);
      bar.position.set(1.58, 0, 0);
      pivot.add(bar);
      plazaGroup.add(pivot);

      const localBar = new THREE.Vector3(lane.x, 1.1, 4.4);
      localBar.applyAxisAngle(yAxis, plazaPt.heading);
      tollBars.push({
        pivot,
        worldX: plazaPt.x + localBar.x,
        worldY: plazaPt.y + 1.1,
        worldZ: plazaPt.z + localBar.z,
        broken: false,
        angle: 0,
        targetAngle: 0,
      });
    });

    [-6.2, -2.0, 2.0, 6.2].forEach((ix, i) => {
      const island = new THREE.Mesh(trackRes(new THREE.BoxGeometry(1.15, 0.48, 14.5)), concreteMat);
      island.position.set(ix, 0.24, 0);
      plazaGroup.add(island);
      const booth = new THREE.Mesh(trackRes(new THREE.BoxGeometry(0.95, 2.4, 2.8)), boothMat);
      booth.position.set(ix, 1.65, 0.8);
      plazaGroup.add(booth);
      const signBoard = new THREE.Mesh(trackRes(new THREE.BoxGeometry(0.75, 1.45, 0.1)), i % 2 === 0 ? km20Mat : vertRedMat);
      signBoard.position.set(ix, 2.25, 7.35);
      plazaGroup.add(signBoard);

      const drumGeo = trackRes(new THREE.CylinderGeometry(0.42, 0.44, 0.88, 12));
      const localDrum = new THREE.Vector3(ix, 0.44, 8.2);
      localDrum.applyAxisAngle(yAxis, plazaPt.heading);
      const drum = new THREE.Mesh(drumGeo, hazardMat);
      drum.position.set(plazaPt.x + localDrum.x, plazaPt.y + 0.44, plazaPt.z + localDrum.z);
      group.add(drum);
      crashDrums.push({
        mesh: drum,
        baseX: drum.position.x,
        baseY: drum.position.y,
        baseZ: drum.position.z,
        x: drum.position.x,
        y: drum.position.y,
        z: drum.position.z,
        vx: 0,
        vz: 0,
        hit: false,
        spin: 0,
      });
    });
  }

  void TOLL_ISLANDS_X;

  const applySurface = (surface: RoadSurfaceKey) => {
    const s = roadSets[surface];
    const p = ROAD_SURFACES[surface];
    roadMat.map = s.albedo;
    roadMat.bumpMap = s.bump;
    roadMat.roughnessMap = s.roughness;
    roadMat.roughness = p.roughness;
    roadMat.metalness = p.metalness;
    roadMat.bumpScale = surface === 'ice' ? 0.025 : surface === 'wet' ? 0.04 : 0.068;
    roadMat.needsUpdate = true;
  };

  const applyTimeOfDay = (tod: TimeOfDayKey) => {
    skyMat.map = skyTexMap[tod];
    skyMat.needsUpdate = true;
    const isNight = tod === 'night';
    const isEve = tod === 'evening';
    sunDisc.visible = !isNight;
    if (isEve) {
      sunDisc.position.set(920, 140, -1080);
      sunDiscMat.color.setHex(0xffb464);
    } else if (!isNight) {
      sunDisc.position.set(620, 660, -1200);
      sunDiscMat.color.setHex(0xfff7dc);
    }
    lampBulbMat.emissiveIntensity = isNight ? 3.5 : isEve ? 1.85 : 0.15;
    streetLights.forEach((pt) => {
      pt.color.setHex(0xffb454);
      pt.intensity = isNight ? 52 : isEve ? 24 : 0;
    });
    roadMat.color.setHex(isNight ? 0x526176 : isEve ? 0xd2beb2 : 0xffffff);
    roadMat.envMapIntensity = isNight ? 0.22 : isEve ? 0.55 : 0.72;
    wallMat.color.setHex(isNight ? 0x4b586b : isEve ? 0xd8c3b8 : 0xffffff);
    parapetMat.color.setHex(isNight ? 0x475264 : isEve ? 0xc2b2aa : 0x9ca3af);
    railMat.color.setHex(isNight ? 0x627082 : isEve ? 0xdccbc0 : 0xffffff);
    concreteMat.color.setHex(isNight ? 0x384252 : isEve ? 0x8f827c : 0x6b7280);
    lineMat.color.setHex(isNight ? 0xc6d3e3 : 0xf1f5f9);
    glassBarrierMat.color.setHex(isNight ? 0x263f59 : isEve ? 0xd6b0a0 : 0xa5d2ec);
    bldgMats.forEach((m, i) => {
      m.map = isNight ? bldgNightTex[i] : bldgDayTex[i];
      m.color.setHex(isNight ? 0xa3b7d2 : bldgTints[i]);
      m.emissiveMap = isNight ? bldgNightTex[i] : null;
      m.emissive.setHex(isNight ? 0xffe4b8 : 0x000000);
      m.emissiveIntensity = isNight ? 0.9 : 0;
      m.envMapIntensity = isNight ? 0.18 : 0.42;
      m.needsUpdate = true;
    });
    cityGroundMat.color.setHex(isNight ? 0x0b1018 : isEve ? 0x6d5b54 : 0xd8dee6);
    foliageMat.color.setHex(isNight ? 0x3c4d46 : isEve ? 0xb59c8c : 0xd8e0d8);
    mtnMat.color.setHex(isNight ? 0x0a111e : isEve ? 0x4a3842 : 0x4b5c70);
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
      d.y = d.baseY;
      d.z = d.baseZ;
      d.vx = 0;
      d.vz = 0;
      d.hit = false;
      d.spin = 0;
      d.mesh.position.set(d.baseX, d.baseY, d.baseZ);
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

export { createLaneNumberTexture };
