import * as THREE from 'three';
import type { VehicleKey, VehicleSpec } from './types';
import {
  createContactShadowTexture,
  createGrilleTex,
  createLeatherTex,
  createPlateTex,
} from './textures';

export interface DeformableMeshRecord {
  mesh: THREE.Mesh;
  basePos: Float32Array;
  baseCol: Float32Array;
  hasColors: boolean;
}

export interface WheelRecord {
  group: THREE.Group; // Positioned at corner, receives steering & camber/toe damage
  spinGroup: THREE.Group; // Spins around X
  isFront: boolean;
  isLeft: boolean;
  baseX: number;
  baseY: number;
  baseZ: number;
}

export interface AirbagMeshes {
  driver: THREE.Mesh;
  passenger: THREE.Mesh;
}

export interface CockpitGaugeApi {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
}

export interface VehicleVisual {
  root: THREE.Group; // Grounded at y = 0, oriented facing -Z
  bodyTilt: THREE.Group; // Receives suspension pitch (brake dive/squat), roll, bounce
  deformableMeshes: DeformableMeshRecord[];
  wheels: WheelRecord[];
  headlights: THREE.MeshStandardMaterial[];
  taillights: THREE.MeshStandardMaterial[];
  brakeLights: THREE.MeshStandardMaterial[];
  blinkersLeft: THREE.MeshStandardMaterial[];
  blinkersRight: THREE.MeshStandardMaterial[];
  sirenRed: THREE.MeshStandardMaterial[];
  sirenBlue: THREE.MeshStandardMaterial[];
  frontBumper: THREE.Group | null;
  rearBumper: THREE.Group | null;
  hoodPanel: THREE.Group | null;
  interiorGroup: THREE.Group;
  steeringWheel: THREE.Group;
  wiperLeft: THREE.Group;
  wiperRight: THREE.Group;
  bsmLeftDot: THREE.MeshStandardMaterial;
  bsmRightDot: THREE.MeshStandardMaterial;
  airbags: AirbagMeshes;
  driverDummy: THREE.Group;
  gauge: CockpitGaugeApi;
  contactShadow: THREE.Mesh;
  bodyPaintMat: THREE.MeshPhysicalMaterial;
  dispose: () => void;
}

interface LoftSection {
  z: number;
  yBot: number;
  yBelt: number;
  yRoof: number;
  wBot: number;
  wBelt: number;
  wRoof: number;
  hoodDip?: number; // lowers center slightly or sculpts crest
  noseRound?: number; // pulls outer corners inward slightly for rounded bumper plan-view
}

let sharedGrilleTex: THREE.CanvasTexture | null = null;
let sharedLeatherTex: THREE.CanvasTexture | null = null;
let sharedShadowTex: THREE.CanvasTexture | null = null;

function getSharedTextures() {
  if (!sharedGrilleTex) sharedGrilleTex = createGrilleTex();
  if (!sharedLeatherTex) sharedLeatherTex = createLeatherTex();
  if (!sharedShadowTex) sharedShadowTex = createContactShadowTexture();
  return {
    grille: sharedGrilleTex,
    leather: sharedLeatherTex,
    shadow: sharedShadowTex,
  };
}

/**
 * Generates a closed, smoothly chamfered automotive hull BufferGeometry with real
 * tumblehome, rounded nose/tail taper, slight roof crown, and flared wheel arch shoulders.
 * Every vertex is tagged with clean base white RGB so vertex-color stress darkening works.
 */
function buildLoftedHull(
  sections: LoftSection[],
  wheelZs: [number, number],
  wheelR: number,
  archFlare = 0.045,
): THREE.BufferGeometry {
  // 12-point symmetric profile ring (CCW looking from +Z toward -Z)
  // bottom-center -> bottom-R -> sill-R -> arch-R -> belt-R -> shoulder-R -> roof-R -> roof-C -> roof-L -> shoulder-L -> belt-L -> arch-L -> sill-L -> bottom-L
  const ringCount = 14;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s < sections.length; s++) {
    const sec = sections[s];
    // Fender bulge factor near front & rear axles
    const dF = Math.abs(sec.z - wheelZs[0]);
    const dR = Math.abs(sec.z - wheelZs[1]);
    const archSpan = wheelR * 1.48;
    const fF = dF < archSpan ? Math.cos((dF / archSpan) * Math.PI * 0.5) : 0;
    const fR = dR < archSpan ? Math.cos((dR / archSpan) * Math.PI * 0.5) : 0;
    const flare = Math.max(fF, fR) * archFlare;

    // Slight wheel-arch vertical lip lift on bottom edge
    const archCut = Math.max(fF, fR) * Math.min(wheelR * 0.42, 0.16);
    const roundPull = sec.noseRound ?? 0;
    const crown = sec.hoodDip ?? 0.03;

    const wb = sec.wBot + flare * 0.5 - roundPull * 0.08;
    const wbl = sec.wBelt + flare - roundPull * 0.06;
    const wr = sec.wRoof - roundPull * 0.04;
    const yb = sec.yBot;
    const yMid = yb + (sec.yBelt - yb) * 0.45 + archCut * 0.25;
    const ybl = sec.yBelt;
    const ySh = ybl + (sec.yRoof - ybl) * 0.14;
    const yr = sec.yRoof;

    const ring: Array<[number, number, number]> = [
      [0, yb, sec.z], // 0 bottom-center
      [wb * 0.88, yb, sec.z - roundPull * 0.25], // 1 bottom-R
      [wb, yb + archCut * 0.65, sec.z - roundPull * 0.2], // 2 sill-R
      [wbl * 1.01, yMid, sec.z - roundPull * 0.1], // 3 mid-R
      [wbl, ybl, sec.z - roundPull * 0.08], // 4 belt-R
      [wr + (wbl - wr) * 0.55, ySh, sec.z - roundPull * 0.05], // 5 shoulder-R
      [wr * 0.96, yr - 0.015, sec.z - roundPull * 0.02], // 6 roof-R
      [0, yr + crown, sec.z], // 7 roof-C
      [-wr * 0.96, yr - 0.015, sec.z - roundPull * 0.02], // 8 roof-L
      [-(wr + (wbl - wr) * 0.55), ySh, sec.z - roundPull * 0.05], // 9 shoulder-L
      [-wbl, ybl, sec.z - roundPull * 0.08], // 10 belt-L
      [-wbl * 1.01, yMid, sec.z - roundPull * 0.1], // 11 mid-L
      [-wb, yb + archCut * 0.65, sec.z - roundPull * 0.2], // 12 sill-L
      [-wb * 0.88, yb, sec.z - roundPull * 0.25], // 13 bottom-L
    ];

    for (let i = 0; i < ringCount; i++) {
      positions.push(ring[i][0], ring[i][1], ring[i][2]);
      colors.push(1, 1, 1);
    }
  }

  for (let s = 0; s < sections.length - 1; s++) {
    const a = s * ringCount;
    const b = (s + 1) * ringCount;
    for (let i = 0; i < ringCount; i++) {
      const ni = (i + 1) % ringCount;
      indices.push(a + i, b + ni, b + i);
      indices.push(a + i, a + ni, b + ni);
    }
  }

  // Front cap (s = 0, facing -Z)
  const fCenterIdx = positions.length / 3;
  const f0 = sections[0];
  positions.push(0, (f0.yBot + f0.yRoof) * 0.5, f0.z - 0.02);
  colors.push(1, 1, 1);
  for (let i = 0; i < ringCount; i++) {
    const ni = (i + 1) % ringCount;
    indices.push(fCenterIdx, i, ni);
  }

  // Rear cap (s = last, facing +Z)
  const last = sections.length - 1;
  const rBase = last * ringCount;
  const rCenterIdx = positions.length / 3;
  const fL = sections[last];
  positions.push(0, (fL.yBot + fL.yRoof) * 0.5, fL.z + 0.02);
  colors.push(1, 1, 1);
  for (let i = 0; i < ringCount; i++) {
    const ni = (i + 1) % ringCount;
    indices.push(rCenterIdx, rBase + ni, rBase + i);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Add white vertex color attribute to any standard geometry for stress darkening. */
function ensureVertexColors(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!geo.attributes.color) {
    const count = geo.attributes.position.count;
    const arr = new Float32Array(count * 3);
    arr.fill(1);
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  }
  return geo;
}

function makeDeformable(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  list: DeformableMeshRecord[],
  castShadow = true,
  receiveShadow = true,
): THREE.Mesh {
  ensureVertexColors(geo);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const colAttr = geo.attributes.color as THREE.BufferAttribute;
  list.push({
    mesh,
    basePos: new Float32Array(posAttr.array),
    baseCol: new Float32Array(colAttr.array),
    hasColors: true,
  });
  return mesh;
}

function buildWheel(
  radius: number,
  width: number,
  isDouble: boolean,
  isLeft: boolean,
  isSports: boolean,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  rotorMat: THREE.Material,
  caliperMat: THREE.Material,
): { group: THREE.Group; spinGroup: THREE.Group } {
  const group = new THREE.Group();
  const spinGroup = new THREE.Group();
  group.add(spinGroup);

  const buildSingleTire = (xOff: number, showFace: boolean) => {
    const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 24);
    tireGeo.rotateZ(Math.PI / 2);
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.position.x = xOff;
    tire.castShadow = true;
    tire.receiveShadow = true;
    spinGroup.add(tire);

    // Sidewall bulge ring
    const sideGeo = new THREE.TorusGeometry(radius * 0.78, radius * 0.14, 10, 22);
    sideGeo.rotateY(Math.PI / 2);
    const sideOut = new THREE.Mesh(sideGeo, tireMat);
    sideOut.position.x = xOff + (isLeft ? -width * 0.44 : width * 0.44);
    spinGroup.add(sideOut);

    if (showFace) {
      const faceSign = isLeft ? -1 : 1;
      // Alloy rim barrel
      const rimGeo = new THREE.CylinderGeometry(radius * 0.68, radius * 0.64, width * 0.96, 20);
      rimGeo.rotateZ(Math.PI / 2);
      const rim = new THREE.Mesh(rimGeo, rimMat);
      rim.position.x = xOff + faceSign * 0.01;
      spinGroup.add(rim);

      // Dark inner recess behind spokes
      const innerGeo = new THREE.CylinderGeometry(radius * 0.57, radius * 0.57, width * 0.99, 18);
      innerGeo.rotateZ(Math.PI / 2);
      const inner = new THREE.Mesh(
        innerGeo,
        new THREE.MeshStandardMaterial({ color: 0x0b0e13, roughness: 0.85, metalness: 0.25 }),
      );
      inner.position.x = xOff + faceSign * 0.011;
      spinGroup.add(inner);

      // Brake rotor (spins with wheel)
      const rotorGeo = new THREE.CylinderGeometry(radius * 0.49, radius * 0.49, 0.04, 18);
      rotorGeo.rotateZ(Math.PI / 2);
      const rotor = new THREE.Mesh(rotorGeo, rotorMat);
      rotor.position.x = xOff + faceSign * (width * 0.34);
      spinGroup.add(rotor);

      // Multi-spoke alloy wheel
      const spokeCount = isSports ? 10 : 5;
      const spokeGeo = new THREE.BoxGeometry(0.032, radius * 0.62, isSports ? 0.036 : 0.068);
      for (let i = 0; i < spokeCount; i++) {
        const ang = (i / spokeCount) * Math.PI * 2;
        const spoke = new THREE.Mesh(spokeGeo, rimMat);
        spoke.position.set(
          xOff + faceSign * (width * 0.47),
          Math.cos(ang) * radius * 0.31,
          Math.sin(ang) * radius * 0.31,
        );
        spoke.rotation.x = ang;
        spinGroup.add(spoke);
      }

      // Center hub cap
      const capGeo = new THREE.CylinderGeometry(radius * 0.14, radius * 0.15, 0.05, 14);
      capGeo.rotateZ(Math.PI / 2);
      const cap = new THREE.Mesh(capGeo, rimMat);
      cap.position.x = xOff + faceSign * (width * 0.49);
      spinGroup.add(cap);

      // Non-spinning brake caliper attached to hub group
      const calGeo = new THREE.BoxGeometry(0.08, radius * 0.24, radius * 0.16);
      const cal = new THREE.Mesh(calGeo, caliperMat);
      cal.position.set(xOff + faceSign * (width * 0.36), radius * 0.14, -radius * 0.34);
      group.add(cal);
    }
  };

  if (isDouble) {
    const gap = width * 0.56;
    buildSingleTire(isLeft ? -gap : gap, true);
    buildSingleTire(isLeft ? gap : -gap, false);
  } else {
    buildSingleTire(0, true);
  }

  return { group, spinGroup };
}

function createGaugeApi(): CockpitGaugeApi {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { canvas, ctx, tex };
}

export function drawCockpitGauge(
  api: CockpitGaugeApi,
  speedKmh: number,
  rpmRatio: number,
  gear: number,
  aebOn: boolean,
  escOn: boolean,
  lkaOn: boolean,
) {
  const { ctx } = api;
  ctx.fillStyle = '#070b12';
  ctx.fillRect(0, 0, 512, 160);

  // Subtle tick ring frame
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, 504, 152);

  // Tachometer bar
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(28, 22, 456, 16);
  const barW = Math.max(0, Math.min(1, rpmRatio)) * 456;
  const grad = ctx.createLinearGradient(28, 0, 484, 0);
  grad.addColorStop(0, '#38bdf8');
  grad.addColorStop(0.72, '#facc15');
  grad.addColorStop(1, '#ef4444');
  ctx.fillStyle = grad;
  ctx.fillRect(28, 22, barW, 16);

  // Digital speed
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.font = '900 74px "JetBrains Mono", monospace';
  ctx.fillText(String(Math.round(speedKmh)), 256, 118);
  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 20px "JetBrains Mono", monospace';
  ctx.fillText('km/h', 256, 144);

  // Gear indicator
  ctx.fillStyle = '#38bdf8';
  ctx.textAlign = 'left';
  ctx.font = '900 44px "JetBrains Mono", monospace';
  ctx.fillText(speedKmh < 1 ? 'N' : `D${gear}`, 38, 114);

  // Safety indicator badges
  ctx.textAlign = 'right';
  ctx.font = 'bold 20px "JetBrains Mono", monospace';
  ctx.fillStyle = aebOn ? '#ef4444' : '#334155';
  ctx.fillText('AEB', 474, 78);
  ctx.fillStyle = escOn ? '#fbbf24' : '#334155';
  ctx.fillText('ESC', 474, 108);
  ctx.fillStyle = lkaOn ? '#22d3ee' : '#334155';
  ctx.fillText('LKA', 474, 138);

  api.tex.needsUpdate = true;
}

export function createVehicle3D(
  spec: VehicleSpec,
  overrideColor?: number,
  isPlayer = false,
  isPolice = false,
): VehicleVisual {
  const root = new THREE.Group();
  const bodyTilt = new THREE.Group();
  root.add(bodyTilt);

  const shared = getSharedTextures();
  const deformableMeshes: DeformableMeshRecord[] = [];
  const wheels: WheelRecord[] = [];
  const headlights: THREE.MeshStandardMaterial[] = [];
  const taillights: THREE.MeshStandardMaterial[] = [];
  const brakeLights: THREE.MeshStandardMaterial[] = [];
  const blinkersLeft: THREE.MeshStandardMaterial[] = [];
  const blinkersRight: THREE.MeshStandardMaterial[] = [];
  const sirenRed: THREE.MeshStandardMaterial[] = [];
  const sirenBlue: THREE.MeshStandardMaterial[] = [];

  const paintColor = isPolice ? 0xf3f5f8 : overrideColor !== undefined ? overrideColor : spec.color;
  const hw = spec.width * 0.5;
  const hl = spec.length * 0.5;
  const gc = spec.groundClearance;
  const h = spec.height;
  const frontAxleZ = -spec.wheelBase * 0.5;
  const rearAxleZ = spec.wheelBase * 0.5;
  const wheelW = spec.doubleRear ? 0.25 : Math.min(0.28, spec.width * 0.145);

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(obj: T): T => {
    disposables.push(obj);
    return obj;
  };

  // Materials
  const bodyPaintMat = track(
    new THREE.MeshPhysicalMaterial({
      color: paintColor,
      metalness: spec.key === 'keitruck' || spec.key === 'ambulance' ? 0.12 : 0.42,
      roughness: spec.key === 'keitruck' ? 0.48 : 0.26,
      clearcoat: spec.key === 'keitruck' ? 0.35 : 0.92,
      clearcoatRoughness: 0.08,
      vertexColors: true,
    }),
  );

  const blackPaintMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0e1218,
      metalness: 0.35,
      roughness: 0.28,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      vertexColors: true,
    }),
  );

  const trimDarkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x161b24,
      roughness: 0.72,
      metalness: 0.15,
      vertexColors: true,
    }),
  );

  const chromeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.14,
      metalness: 0.95,
    }),
  );

  const glassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: isPlayer ? 0x142235 : 0x0f1a28,
      metalness: 0.12,
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: isPlayer ? 0.52 : 0.82,
      side: THREE.DoubleSide,
    }),
  );

  const wellMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x090c10,
      roughness: 0.95,
      metalness: 0.05,
    }),
  );

  const tireMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x12151a,
      roughness: 0.86,
      metalness: 0.06,
    }),
  );

  const rimMat = track(
    new THREE.MeshStandardMaterial({
      color: spec.key === 'sports' ? 0x3f4754 : spec.key === 'keitruck' ? 0x94a3b8 : 0xd6dde6,
      roughness: 0.2,
      metalness: 0.92,
    }),
  );

  const rotorMat = track(
    new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.36, metalness: 0.88 }),
  );

  const caliperMat = track(
    new THREE.MeshStandardMaterial({
      color: spec.key === 'sports' ? 0xdc2626 : spec.key === 'suv' ? 0x475569 : 0x334155,
      roughness: 0.35,
      metalness: 0.55,
    }),
  );

  const grilleMat = track(
    new THREE.MeshStandardMaterial({
      map: shared.grille,
      color: 0xcbd5e1,
      roughness: 0.5,
      metalness: 0.45,
    }),
  );

  const headMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0xe0f2fe,
      emissiveIntensity: 0.75,
      roughness: 0.1,
      metalness: 0.2,
    }),
  );
  headlights.push(headMat);

  const tailMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      emissive: 0xdc2626,
      emissiveIntensity: 0.65,
      roughness: 0.15,
    }),
  );
  taillights.push(tailMat);

  const brakeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x7f1d1d,
      emissive: 0xff2222,
      emissiveIntensity: 0.2,
      roughness: 0.15,
    }),
  );
  brakeLights.push(brakeMat);

  const blinkLMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x78350f,
      emissive: 0xf59e0b,
      emissiveIntensity: 0,
      roughness: 0.2,
    }),
  );
  blinkersLeft.push(blinkLMat);

  const blinkRMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x78350f,
      emissive: 0xf59e0b,
      emissiveIntensity: 0,
      roughness: 0.2,
    }),
  );
  blinkersRight.push(blinkRMat);

  // Soft grounded contact shadow disc (never floats!)
  const shadowGeo = track(new THREE.PlaneGeometry(spec.width * 1.38, spec.length * 1.24));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: shared.shadow,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.018;
  root.add(contactShadow);

  // Underbody chassis plate (dark, grounded, prevents seeing straight through)
  const underGeo = track(new THREE.BoxGeometry(spec.width * 0.88, 0.12, spec.length * 0.88));
  const underMesh = makeDeformable(underGeo, wellMat, deformableMeshes, true, true);
  underMesh.position.y = gc + 0.06;
  bodyTilt.add(underMesh);

  // Wheel-well recessed arches so tires look genuinely nestled in the fenders
  const archPositions: Array<[number, number]> = [
    [-hw * 0.82, frontAxleZ],
    [hw * 0.82, frontAxleZ],
    [-hw * 0.82, rearAxleZ],
    [hw * 0.82, rearAxleZ],
  ];
  const archGeo = track(new THREE.CylinderGeometry(spec.wheelR * 1.18, spec.wheelR * 1.18, 0.42, 16, 1, false, 0, Math.PI));
  archGeo.rotateZ(Math.PI / 2);
  archGeo.rotateX(-Math.PI / 2);
  archPositions.forEach(([ax, az]) => {
    const liner = new THREE.Mesh(archGeo, wellMat);
    liner.position.set(ax, spec.wheelR * 0.96, az);
    bodyTilt.add(liner);
  });

  // --- Sculpted vehicle hulls by type ---
  const beltY = gc + Math.min(h * 0.52, spec.key === 'sports' ? 0.64 : spec.key === 'suv' ? 0.96 : 0.76);
  const addGlassStrip = (
    yCenter: number,
    heightG: number,
    zFront: number,
    zRear: number,
    wFront: number,
    wRear: number,
  ) => {
    // Windshield plane
    const wsGeo = track(new THREE.PlaneGeometry(wFront, heightG));
    const ws = new THREE.Mesh(wsGeo, glassMat);
    ws.position.set(0, yCenter, zFront);
    return ws;
  };

  let hoodPanel: THREE.Group | null = null;
  let frontBumper: THREE.Group | null = null;
  let rearBumper: THREE.Group | null = null;

  const makeDetachableBumper = (isFront: boolean, yB: number, hB: number, dB: number, colorMat: THREE.Material) => {
    const grp = new THREE.Group();
    const zPos = isFront ? -hl + dB * 0.25 : hl - dB * 0.25;
    grp.position.set(0, yB, zPos);
    const barGeo = track(new THREE.BoxGeometry(spec.width * 0.96, hB, dB, 4, 2, 2));
    const bar = new THREE.Mesh(barGeo, colorMat);
    bar.castShadow = true;
    bar.receiveShadow = true;
    grp.add(bar);

    // Slight wraparound side wings
    [-1, 1].forEach((side) => {
      const wingGeo = track(new THREE.BoxGeometry(0.11, hB * 0.9, dB * 1.45));
      const wing = new THREE.Mesh(wingGeo, colorMat);
      wing.position.set(side * (hw * 0.94), 0, isFront ? dB * 0.6 : -dB * 0.6);
      grp.add(wing);
    });

    // Lower diffuser / splitter lip
    const lipGeo = track(new THREE.BoxGeometry(spec.width * 0.92, hB * 0.22, dB * 1.05));
    const lip = new THREE.Mesh(lipGeo, trimDarkMat);
    lip.position.set(0, -hB * 0.42, isFront ? -0.02 : 0.02);
    grp.add(lip);

    // License plate mounted to bumper
    const plateTex = track(createPlateTex(spec.cls, isPlayer ? '88-10' : `${10 + Math.floor(Math.random() * 88)}-${10 + Math.floor(Math.random() * 88)}`));
    const plateGeo = track(new THREE.PlaneGeometry(0.36, 0.18));
    const plateMat = track(new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.4 }));
    const plate = new THREE.Mesh(plateGeo, plateMat);
    plate.position.set(0, 0.0, isFront ? -dB * 0.52 : dB * 0.52);
    if (isFront) plate.rotation.y = Math.PI;
    grp.add(plate);

    bodyTilt.add(grp);
    return grp;
  };

  if (spec.key === 'sedan' || spec.key === 'sports') {
    const isSports = spec.key === 'sports';
    const sections: LoftSection[] = isSports
      ? [
          { z: -hl, yBot: gc + 0.04, yBelt: gc + 0.36, yRoof: gc + 0.48, wBot: hw * 0.86, wBelt: hw * 0.88, wRoof: hw * 0.72, noseRound: 0.18, hoodDip: -0.01 },
          { z: -hl * 0.72, yBot: gc, yBelt: gc + 0.52, yRoof: gc + 0.64, wBot: hw * 0.98, wBelt: hw, wRoof: hw * 0.88, hoodDip: 0.01 },
          { z: -hl * 0.28, yBot: gc, yBelt: gc + 0.6, yRoof: gc + 0.72, wBot: hw, wBelt: hw * 0.99, wRoof: hw * 0.86, hoodDip: 0.02 },
          { z: -hl * 0.02, yBot: gc, yBelt: gc + 0.63, yRoof: h - 0.03, wBot: hw, wBelt: hw * 0.98, wRoof: hw * 0.72, hoodDip: 0.04 },
          { z: hl * 0.36, yBot: gc, yBelt: gc + 0.66, yRoof: h - 0.04, wBot: hw, wBelt: hw * 1.02, wRoof: hw * 0.69, hoodDip: 0.03 },
          { z: hl * 0.74, yBot: gc + 0.02, yBelt: gc + 0.68, yRoof: gc + 0.78, wBot: hw * 0.98, wBelt: hw * 1.01, wRoof: hw * 0.82, hoodDip: 0.01 },
          { z: hl, yBot: gc + 0.08, yBelt: gc + 0.56, yRoof: gc + 0.68, wBot: hw * 0.84, wBelt: hw * 0.9, wRoof: hw * 0.74, noseRound: -0.14 },
        ]
      : [
          { z: -hl, yBot: gc + 0.06, yBelt: gc + 0.48, yRoof: gc + 0.62, wBot: hw * 0.86, wBelt: hw * 0.88, wRoof: hw * 0.76, noseRound: 0.16, hoodDip: 0.01 },
          { z: -hl * 0.72, yBot: gc, yBelt: gc + 0.68, yRoof: gc + 0.78, wBot: hw * 0.98, wBelt: hw * 0.99, wRoof: hw * 0.88, hoodDip: 0.02 },
          { z: -hl * 0.28, yBot: gc, yBelt: beltY, yRoof: beltY + 0.06, wBot: hw, wBelt: hw * 0.99, wRoof: hw * 0.89, hoodDip: 0.02 },
          { z: -hl * 0.05, yBot: gc, yBelt: beltY + 0.02, yRoof: h - 0.02, wBot: hw, wBelt: hw * 0.99, wRoof: hw * 0.76, hoodDip: 0.04 },
          { z: hl * 0.4, yBot: gc, yBelt: beltY + 0.04, yRoof: h - 0.03, wBot: hw, wBelt: hw * 0.99, wRoof: hw * 0.75, hoodDip: 0.03 },
          { z: hl * 0.72, yBot: gc + 0.02, yBelt: beltY + 0.06, yRoof: beltY + 0.14, wBot: hw * 0.97, wBelt: hw * 0.98, wRoof: hw * 0.86, hoodDip: 0.02 },
          { z: hl, yBot: gc + 0.1, yBelt: gc + 0.68, yRoof: beltY + 0.08, wBot: hw * 0.86, wBelt: hw * 0.9, wRoof: hw * 0.76, noseRound: -0.14 },
        ];

    const hullGeo = track(buildLoftedHull(sections, [frontAxleZ, rearAxleZ], spec.wheelR, isSports ? 0.065 : 0.04));
    const hull = makeDeformable(hullGeo, bodyPaintMat, deformableMeshes);
    bodyTilt.add(hull);

    // Police two-tone black lower body cladding
    if (isPolice) {
      const skirtGeo = track(new THREE.BoxGeometry(spec.width * 1.01, gc + 0.24, spec.length * 0.86));
      const skirt = makeDeformable(skirtGeo, blackPaintMat, deformableMeshes);
      skirt.position.set(0, gc + 0.2, 0);
      bodyTilt.add(skirt);
    }

    // Separate detachable sculpted hood panel
    const hoodGrp = new THREE.Group();
    const hoodLen = isSports ? spec.length * 0.34 : spec.length * 0.31;
    hoodGrp.position.set(0, isSports ? gc + 0.68 : beltY + 0.03, -hl * 0.56);
    const hoodGeo = track(new THREE.BoxGeometry(spec.width * 0.76, 0.06, hoodLen, 4, 1, 4));
    const hoodMesh = new THREE.Mesh(hoodGeo, isPolice ? blackPaintMat : bodyPaintMat);
    hoodMesh.rotation.x = isSports ? 0.16 : 0.12;
    hoodMesh.castShadow = true;
    hoodGrp.add(hoodMesh);
    if (isSports) {
      const ventGeo = track(new THREE.BoxGeometry(0.46, 0.025, 0.32));
      const vent = new THREE.Mesh(ventGeo, trimDarkMat);
      vent.position.set(0, 0.038, -0.05);
      vent.rotation.x = 0.16;
      hoodGrp.add(vent);
    }
    bodyTilt.add(hoodGrp);
    hoodPanel = hoodGrp;

    // Dark side cabin glass strips + windshield + rear window
    const cabGlassH = h - beltY - 0.14;
    const ws = addGlassStrip(
      beltY + cabGlassH * 0.5 + 0.04,
      cabGlassH * 1.24,
      -hl * 0.16,
      hl * 0.55,
      spec.width * 0.74,
      spec.width * 0.7,
    );
    ws.rotation.x = -0.92;
    ws.rotation.y = Math.PI;
    bodyTilt.add(ws);

    const rw = addGlassStrip(
      beltY + cabGlassH * 0.48 + 0.03,
      cabGlassH * 1.15,
      hl * 0.57,
      hl * 0.57,
      spec.width * 0.7,
      spec.width * 0.7,
    );
    rw.rotation.x = 0.96;
    bodyTilt.add(rw);

    // Side greenhouse glass inserts
    [-1, 1].forEach((side) => {
      const sideGGeo = track(new THREE.BoxGeometry(0.03, cabGlassH * 0.88, spec.length * 0.42));
      const sg = new THREE.Mesh(sideGGeo, glassMat);
      sg.position.set(side * (hw * 0.82), beltY + cabGlassH * 0.46 + 0.02, hl * 0.16);
      sg.rotation.z = side * 0.24;
      bodyTilt.add(sg);

      // Gloss black B-pillar
      const bpGeo = track(new THREE.BoxGeometry(0.05, cabGlassH * 0.92, 0.11));
      const bp = new THREE.Mesh(bpGeo, trimDarkMat);
      bp.position.set(side * (hw * 0.825), beltY + cabGlassH * 0.46 + 0.02, hl * 0.14);
      bp.rotation.z = side * 0.24;
      bodyTilt.add(bp);

      // Door handles
      const dhGeo = track(new THREE.BoxGeometry(0.04, 0.035, 0.16));
      const dhF = new THREE.Mesh(dhGeo, isSports ? trimDarkMat : chromeMat);
      dhF.position.set(side * (hw * 0.99), beltY - 0.1, 0.16);
      bodyTilt.add(dhF);
      if (!isSports) {
        const dhR = new THREE.Mesh(dhGeo, chromeMat);
        dhR.position.set(side * (hw * 0.99), beltY - 0.09, 0.92);
        bodyTilt.add(dhR);
      }

      // Contoured side wing mirror
      const mirArm = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.05, 0.06)), trimDarkMat);
      mirArm.position.set(side * (hw * 0.98), beltY + 0.06, -hl * 0.18);
      bodyTilt.add(mirArm);
      const mirCap = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.1, 0.11)), bodyPaintMat);
      mirCap.position.set(side * (hw * 1.08), beltY + 0.08, -hl * 0.16);
      bodyTilt.add(mirCap);
    });

    // Front honeycomb grille + chrome surround
    const grGeo = track(new THREE.BoxGeometry(spec.width * 0.56, isSports ? 0.22 : 0.26, 0.08));
    const gr = new THREE.Mesh(grGeo, grilleMat);
    gr.position.set(0, gc + (isSports ? 0.24 : 0.36), -hl + 0.02);
    bodyTilt.add(gr);

    if (isSports) {
      // Carbon GT rear wing on twin pylons
      const wingGeo = track(new THREE.BoxGeometry(spec.width * 0.96, 0.045, 0.28));
      const wing = new THREE.Mesh(wingGeo, trimDarkMat);
      wing.position.set(0, gc + 1.04, hl - 0.26);
      wing.rotation.x = 0.08;
      wing.castShadow = true;
      bodyTilt.add(wing);
      [-0.48, 0.48].forEach((px) => {
        const pylon = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.28, 0.16)), trimDarkMat);
        pylon.position.set(px, gc + 0.88, hl - 0.28);
        bodyTilt.add(pylon);
      });
    } else {
      // Subtle trunk lip spoiler + shark-fin antenna
      const fin = new THREE.Mesh(track(new THREE.BoxGeometry(0.045, 0.1, 0.16)), bodyPaintMat);
      fin.position.set(0, h + 0.04, hl * 0.38);
      bodyTilt.add(fin);
    }

    // Dual/quad exhaust tips
    [-0.46, 0.46].forEach((ex) => {
      const tipGeo = track(new THREE.CylinderGeometry(0.045, 0.045, 0.18, 12));
      tipGeo.rotateX(Math.PI / 2);
      const tip = new THREE.Mesh(tipGeo, chromeMat);
      tip.position.set(ex, gc + 0.12, hl - 0.02);
      bodyTilt.add(tip);
    });

    frontBumper = makeDetachableBumper(true, gc + 0.22, isSports ? 0.26 : 0.3, 0.24, isPolice ? blackPaintMat : bodyPaintMat);
    rearBumper = makeDetachableBumper(false, gc + 0.24, isSports ? 0.28 : 0.32, 0.24, isPolice ? blackPaintMat : bodyPaintMat);
  } else if (spec.key === 'suv') {
    const sections: LoftSection[] = [
      { z: -hl, yBot: gc + 0.06, yBelt: gc + 0.68, yRoof: gc + 0.82, wBot: hw * 0.88, wBelt: hw * 0.9, wRoof: hw * 0.82, noseRound: 0.14 },
      { z: -hl * 0.72, yBot: gc, yBelt: gc + 0.86, yRoof: gc + 0.94, wBot: hw * 0.98, wBelt: hw, wRoof: hw * 0.92 },
      { z: -hl * 0.36, yBot: gc, yBelt: beltY, yRoof: beltY + 0.06, wBot: hw, wBelt: hw, wRoof: hw * 0.92 },
      { z: -hl * 0.12, yBot: gc, yBelt: beltY + 0.02, yRoof: h - 0.02, wBot: hw, wBelt: hw, wRoof: hw * 0.84, hoodDip: 0.03 },
      { z: hl * 0.68, yBot: gc, yBelt: beltY + 0.06, yRoof: h - 0.02, wBot: hw, wBelt: hw, wRoof: hw * 0.83, hoodDip: 0.02 },
      { z: hl, yBot: gc + 0.12, yBelt: beltY + 0.06, yRoof: h - 0.08, wBot: hw * 0.9, wBelt: hw * 0.94, wRoof: hw * 0.8, noseRound: -0.1 },
    ];
    const hull = makeDeformable(track(buildLoftedHull(sections, [frontAxleZ, rearAxleZ], spec.wheelR, 0.065)), bodyPaintMat, deformableMeshes);
    bodyTilt.add(hull);

    // Roof rails & dark lower cladding
    [-hw * 0.7, hw * 0.7].forEach((rx) => {
      const rail = new THREE.Mesh(track(new THREE.BoxGeometry(0.06, 0.065, spec.length * 0.56)), trimDarkMat);
      rail.position.set(rx, h + 0.035, hl * 0.24);
      bodyTilt.add(rail);
    });
    const clad = makeDeformable(track(new THREE.BoxGeometry(spec.width * 1.02, 0.22, spec.length * 0.9)), trimDarkMat, deformableMeshes);
    clad.position.set(0, gc + 0.14, 0);
    bodyTilt.add(clad);

    // Rear spare wheel cover on tailgate
    const spare = new THREE.Mesh(track(new THREE.CylinderGeometry(0.36, 0.36, 0.22, 20)), bodyPaintMat);
    spare.rotation.x = Math.PI / 2;
    spare.position.set(0, beltY + 0.18, hl + 0.08);
    bodyTilt.add(spare);

    // Windshield & side glass
    const gH = h - beltY - 0.16;
    const ws = addGlassStrip(beltY + gH * 0.52, gH * 1.08, -hl * 0.24, hl * 0.7, spec.width * 0.82, spec.width * 0.8);
    ws.rotation.x = -0.45;
    ws.rotation.y = Math.PI;
    bodyTilt.add(ws);
    [-1, 1].forEach((side) => {
      const sg = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, gH * 0.9, spec.length * 0.64)), glassMat);
      sg.position.set(side * (hw * 0.89), beltY + gH * 0.48, hl * 0.22);
      sg.rotation.z = side * 0.12;
      bodyTilt.add(sg);
    });

    const gr = new THREE.Mesh(track(new THREE.BoxGeometry(spec.width * 0.6, 0.38, 0.08)), grilleMat);
    gr.position.set(0, gc + 0.52, -hl + 0.02);
    bodyTilt.add(gr);

    frontBumper = makeDetachableBumper(true, gc + 0.26, 0.36, 0.26, trimDarkMat);
    rearBumper = makeDetachableBumper(false, gc + 0.28, 0.34, 0.24, trimDarkMat);
    hoodPanel = new THREE.Group();
    hoodPanel.position.set(0, beltY + 0.04, -hl * 0.62);
    const hm = new THREE.Mesh(track(new THREE.BoxGeometry(spec.width * 0.8, 0.06, spec.length * 0.32)), bodyPaintMat);
    hm.rotation.x = 0.08;
    hoodPanel.add(hm);
    bodyTilt.add(hoodPanel);
  } else if (spec.key === 'keitruck') {
    // Forward-control cab + open steel flatbed with folding gates & headache rack
    const cabSections: LoftSection[] = [
      { z: -hl, yBot: gc + 0.06, yBelt: gc + 0.72, yRoof: gc + 0.88, wBot: hw * 0.9, wBelt: hw * 0.92, wRoof: hw * 0.86, noseRound: 0.08 },
      { z: -hl + 0.45, yBot: gc, yBelt: gc + 0.86, yRoof: h - 0.02, wBot: hw, wBelt: hw, wRoof: hw * 0.88, hoodDip: 0.02 },
      { z: -hl + 1.38, yBot: gc, yBelt: gc + 0.88, yRoof: h - 0.02, wBot: hw, wBelt: hw, wRoof: hw * 0.88, hoodDip: 0.02 },
    ];
    bodyTilt.add(makeDeformable(track(buildLoftedHull(cabSections, [frontAxleZ, rearAxleZ], spec.wheelR, 0.025)), bodyPaintMat, deformableMeshes));

    // Cab windshield & door glass
    const ws = new THREE.Mesh(track(new THREE.PlaneGeometry(spec.width * 0.82, 0.62)), glassMat);
    ws.position.set(0, gc + 1.18, -hl + 0.24);
    ws.rotation.x = -0.32;
    ws.rotation.y = Math.PI;
    bodyTilt.add(ws);
    [-1, 1].forEach((side) => {
      const sg = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 0.56, 0.72)), glassMat);
      sg.position.set(side * (hw * 0.93), gc + 1.16, -hl + 0.86);
      bodyTilt.add(sg);
    });

    // Steel flatbed deck + folding gates
    const bedLen = spec.length * 0.58;
    const bedZ = hl - bedLen * 0.5;
    const deck = makeDeformable(track(new THREE.BoxGeometry(spec.width * 0.98, 0.12, bedLen)), trimDarkMat, deformableMeshes);
    deck.position.set(0, gc + 0.54, bedZ);
    bodyTilt.add(deck);
    [-1, 1].forEach((side) => {
      const gate = makeDeformable(track(new THREE.BoxGeometry(0.06, 0.36, bedLen)), bodyPaintMat, deformableMeshes);
      gate.position.set(side * (hw * 0.95), gc + 0.78, bedZ);
      bodyTilt.add(gate);
    });
    const rearGate = makeDeformable(track(new THREE.BoxGeometry(spec.width * 0.98, 0.36, 0.06)), bodyPaintMat, deformableMeshes);
    rearGate.position.set(0, gc + 0.78, hl - 0.03);
    bodyTilt.add(rearGate);

    // Torii headache guard rack behind cab
    const rackL = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.85, 0.05)), trimDarkMat);
    rackL.position.set(-hw * 0.85, gc + 1.18, -hl + 1.44);
    const rackR = rackL.clone();
    rackR.position.x = hw * 0.85;
    const rackTop = new THREE.Mesh(track(new THREE.BoxGeometry(spec.width * 0.92, 0.05, 0.05)), trimDarkMat);
    rackTop.position.set(0, gc + 1.58, -hl + 1.44);
    bodyTilt.add(rackL, rackR, rackTop);

    frontBumper = makeDetachableBumper(true, gc + 0.22, 0.24, 0.18, trimDarkMat);
    rearBumper = makeDetachableBumper(false, gc + 0.32, 0.18, 0.16, trimDarkMat);
  } else if (spec.key === 'ambulance') {
    const sections: LoftSection[] = [
      { z: -hl, yBot: gc + 0.08, yBelt: gc + 0.78, yRoof: gc + 0.92, wBot: hw * 0.92, wBelt: hw * 0.94, wRoof: hw * 0.86, noseRound: 0.1 },
      { z: -hl + 0.88, yBot: gc, yBelt: gc + 1.0, yRoof: h - 0.08, wBot: hw, wBelt: hw, wRoof: hw * 0.94 },
      { z: -hl + 1.55, yBot: gc, yBelt: gc + 1.02, yRoof: h, wBot: hw, wBelt: hw, wRoof: hw * 0.96, hoodDip: 0.04 },
      { z: hl - 0.12, yBot: gc, yBelt: gc + 1.02, yRoof: h, wBot: hw, wBelt: hw, wRoof: hw * 0.96, hoodDip: 0.03 },
      { z: hl, yBot: gc + 0.1, yBelt: gc + 1.0, yRoof: h - 0.08, wBot: hw * 0.96, wBelt: hw * 0.98, wRoof: hw * 0.92 },
    ];
    bodyTilt.add(makeDeformable(track(buildLoftedHull(sections, [frontAxleZ, rearAxleZ], spec.wheelR, 0.025)), bodyPaintMat, deformableMeshes));

    // Signature Japanese red ambulance belt stripe
    const stripeMat = track(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.3, metalness: 0.15 }));
    const stripe = new THREE.Mesh(track(new THREE.BoxGeometry(spec.width * 1.01, 0.16, spec.length * 0.94)), stripeMat);
    stripe.position.set(0, gc + 0.88, 0.08);
    bodyTilt.add(stripe);

    // Windshield & dark side windows
    const ws = new THREE.Mesh(track(new THREE.PlaneGeometry(spec.width * 0.84, 0.72)), glassMat);
    ws.position.set(0, gc + 1.38, -hl + 0.44);
    ws.rotation.x = -0.34;
    ws.rotation.y = Math.PI;
    bodyTilt.add(ws);
    [-1, 1].forEach((side) => {
      const sg = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 0.62, 1.35)), glassMat);
      sg.position.set(side * (hw * 0.98), gc + 1.42, -hl + 1.45);
      bodyTilt.add(sg);
    });

    // Flashing red emergency roof lightbar
    const sRedMat = track(new THREE.MeshStandardMaterial({ color: 0xb91c1c, emissive: 0xff1e1e, emissiveIntensity: 0.6, roughness: 0.15 }));
    const sRedMat2 = track(new THREE.MeshStandardMaterial({ color: 0xb91c1c, emissive: 0xff1e1e, emissiveIntensity: 0.2, roughness: 0.15 }));
    sirenRed.push(sRedMat);
    sirenBlue.push(sRedMat2);
    const barL = new THREE.Mesh(track(new THREE.BoxGeometry(0.54, 0.18, 0.28)), sRedMat);
    barL.position.set(-0.42, h + 0.1, -hl + 1.55);
    const barR = new THREE.Mesh(track(new THREE.BoxGeometry(0.54, 0.18, 0.28)), sRedMat2);
    barR.position.set(0.42, h + 0.1, -hl + 1.55);
    bodyTilt.add(barL, barR);

    frontBumper = makeDetachableBumper(true, gc + 0.28, 0.34, 0.26, trimDarkMat);
    rearBumper = makeDetachableBumper(false, gc + 0.28, 0.32, 0.24, trimDarkMat);
  } else if (spec.key === 'truck') {
    // Cab-over tractor cab
    const cabEndZ = -hl + 2.15;
    const cabSections: LoftSection[] = [
      { z: -hl, yBot: gc + 0.14, yBelt: gc + 1.15, yRoof: h * 0.72, wBot: hw * 0.94, wBelt: hw * 0.96, wRoof: hw * 0.92, noseRound: 0.08 },
      { z: -hl + 0.55, yBot: gc + 0.05, yBelt: gc + 1.25, yRoof: h * 0.78, wBot: hw, wBelt: hw, wRoof: hw * 0.94 },
      { z: cabEndZ, yBot: gc + 0.05, yBelt: gc + 1.25, yRoof: h * 0.78, wBot: hw, wBelt: hw, wRoof: hw * 0.94 },
    ];
    bodyTilt.add(makeDeformable(track(buildLoftedHull(cabSections, [frontAxleZ, rearAxleZ], spec.wheelR, 0.03)), bodyPaintMat, deformableMeshes));

    // Aerodynamic roof fairing on cab
    const fair = new THREE.Mesh(track(new THREE.BoxGeometry(spec.width * 0.9, 0.65, 1.3)), bodyPaintMat);
    fair.position.set(0, h * 0.85, -hl + 1.45);
    fair.rotation.x = 0.25;
    bodyTilt.add(fair);

    // Tall wide panoramic truck windshield
    const ws = new THREE.Mesh(track(new THREE.PlaneGeometry(spec.width * 0.88, 0.92)), glassMat);
    ws.position.set(0, gc + 1.72, -hl + 0.04);
    ws.rotation.y = Math.PI;
    bodyTilt.add(ws);

    // Massive corrugated aluminum cargo van box
    const boxLen = spec.length - 2.38;
    const boxMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0xe6eaf0,
        metalness: 0.35,
        roughness: 0.38,
        clearcoat: 0.3,
        vertexColors: true,
      }),
    );
    const box = makeDeformable(track(new THREE.BoxGeometry(spec.width, h - gc - 0.55, boxLen, 4, 4, 8)), boxMat, deformableMeshes);
    box.position.set(0, gc + 0.55 + (h - gc - 0.55) * 0.5, hl - boxLen * 0.5);
    bodyTilt.add(box);

    // Rear stainless frame trim & orange side markers
    const sideMarkerMat = track(new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.65 }));
    [-1, 1].forEach((side) => {
      for (let i = 0; i < 4; i++) {
        const mk = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 0.07, 0.14)), sideMarkerMat);
        mk.position.set(side * (hw + 0.01), gc + 0.62, cabEndZ + 0.9 + i * 1.9);
        bodyTilt.add(mk);
      }
    });

    const gr = new THREE.Mesh(track(new THREE.BoxGeometry(spec.width * 0.72, 0.64, 0.09)), grilleMat);
    gr.position.set(0, gc + 0.68, -hl + 0.02);
    bodyTilt.add(gr);

    frontBumper = makeDetachableBumper(true, gc + 0.28, 0.44, 0.28, trimDarkMat);
    rearBumper = makeDetachableBumper(false, gc + 0.32, 0.26, 0.22, trimDarkMat);
  } else {
    // Luxury panoramic tour bus
    const sections: LoftSection[] = [
      { z: -hl, yBot: gc + 0.14, yBelt: gc + 1.28, yRoof: h - 0.18, wBot: hw * 0.95, wBelt: hw * 0.98, wRoof: hw * 0.92, noseRound: 0.12 },
      { z: -hl + 0.85, yBot: gc, yBelt: gc + 1.38, yRoof: h, wBot: hw, wBelt: hw, wRoof: hw * 0.95, hoodDip: 0.03 },
      { z: hl - 0.6, yBot: gc, yBelt: gc + 1.38, yRoof: h, wBot: hw, wBelt: hw, wRoof: hw * 0.95, hoodDip: 0.03 },
      { z: hl, yBot: gc + 0.16, yBelt: gc + 1.34, yRoof: h - 0.14, wBot: hw * 0.95, wBelt: hw * 0.98, wRoof: hw * 0.92, noseRound: -0.08 },
    ];
    bodyTilt.add(makeDeformable(track(buildLoftedHull(sections, [frontAxleZ, rearAxleZ], spec.wheelR, 0.02)), bodyPaintMat, deformableMeshes));

    // Cream accent stripe
    const accMat = track(new THREE.MeshStandardMaterial({ color: spec.accentColor, roughness: 0.35, metalness: 0.25 }));
    const stripe = new THREE.Mesh(track(new THREE.BoxGeometry(spec.width * 1.01, 0.26, spec.length * 0.95)), accMat);
    stripe.position.set(0, gc + 1.28, 0);
    bodyTilt.add(stripe);

    // Tall panoramic dark glass band
    const winBand = new THREE.Mesh(track(new THREE.BoxGeometry(spec.width * 1.01, 1.08, spec.length * 0.9)), glassMat);
    winBand.position.set(0, gc + 2.02, 0.1);
    bodyTilt.add(winBand);

    // Twin rooftop AC condenser pods
    [-1.4, 1.6].forEach((az) => {
      const ac = new THREE.Mesh(track(new THREE.BoxGeometry(1.45, 0.24, 1.65)), accMat);
      ac.position.set(0, h + 0.12, az);
      bodyTilt.add(ac);
    });

    // Huge front bus windshield
    const ws = new THREE.Mesh(track(new THREE.PlaneGeometry(spec.width * 0.92, 1.65)), glassMat);
    ws.position.set(0, gc + 2.0, -hl + 0.01);
    ws.rotation.y = Math.PI;
    bodyTilt.add(ws);

    frontBumper = makeDetachableBumper(true, gc + 0.28, 0.38, 0.24, trimDarkMat);
    rearBumper = makeDetachableBumper(false, gc + 0.3, 0.36, 0.24, trimDarkMat);
  }

  // Police boomerang lightbar + gold front crest
  if (isPolice) {
    const pRed = track(new THREE.MeshStandardMaterial({ color: 0xb91c1c, emissive: 0xff1e1e, emissiveIntensity: 0.25, roughness: 0.15 }));
    const pRed2 = track(new THREE.MeshStandardMaterial({ color: 0xb91c1c, emissive: 0xff1e1e, emissiveIntensity: 0.25, roughness: 0.15 }));
    sirenRed.push(pRed);
    sirenBlue.push(pRed2);
    const barL = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.16, 0.26)), pRed);
    barL.position.set(-0.28, h + 0.1, 0.05);
    const barR = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 0.16, 0.26)), pRed2);
    barR.position.set(0.28, h + 0.1, 0.05);
    const goldCrest = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 16)),
      track(new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.9, roughness: 0.2 })),
    );
    goldCrest.rotation.x = Math.PI / 2;
    goldCrest.position.set(0, gc + 0.38, -hl + 0.01);
    bodyTilt.add(barL, barR, goldCrest);
  }

  // Sculpted Projector LED Headlights & Wraparound Taillights
  const hlY = spec.key === 'truck' || spec.key === 'bus' ? gc + 0.78 : spec.key === 'sports' ? gc + 0.42 : gc + 0.56;
  const tlY = spec.key === 'truck' ? gc + 0.52 : spec.key === 'bus' ? gc + 0.92 : hlY + 0.1;
  [-1, 1].forEach((side) => {
    const hlBox = new THREE.Mesh(track(new THREE.BoxGeometry(spec.width * 0.2, 0.11, 0.12)), headMat);
    hlBox.position.set(side * (hw * 0.68), hlY, -hl + 0.08);
    bodyTilt.add(hlBox);

    const tlBox = new THREE.Mesh(track(new THREE.BoxGeometry(spec.width * 0.24, 0.11, 0.1)), tailMat);
    tlBox.position.set(side * (hw * 0.64), tlY, hl - 0.05);
    bodyTilt.add(tlBox);

    const brk = new THREE.Mesh(track(new THREE.BoxGeometry(spec.width * 0.18, 0.075, 0.09)), brakeMat);
    brk.position.set(side * (hw * 0.64), tlY + 0.03, hl - 0.04);
    bodyTilt.add(brk);

    const blink = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.11, 0.065, 0.12)),
      side < 0 ? blinkLMat : blinkRMat,
    );
    blink.position.set(side * (hw * 0.86), hlY - 0.02, -hl + 0.12);
    bodyTilt.add(blink);
  });

  // High-mount rear brake light bar
  const chmsl = new THREE.Mesh(track(new THREE.BoxGeometry(spec.width * 0.42, 0.045, 0.08)), brakeMat);
  chmsl.position.set(0, spec.key === 'truck' || spec.key === 'bus' ? gc + 1.05 : h - 0.18, hl - 0.14);
  bodyTilt.add(chmsl);

  // --- 4 Detailed Multi-Spoke Wheels with Brake Discs & Calipers ---
  const wheelCoords: Array<[number, number, boolean, boolean]> = [
    [-hw * spec.trackRatio, frontAxleZ, true, true],
    [hw * spec.trackRatio, frontAxleZ, true, false],
    [-hw * spec.trackRatio, rearAxleZ, false, true],
    [hw * spec.trackRatio, rearAxleZ, false, false],
  ];
  wheelCoords.forEach(([wx, wz, isFront, isLeft]) => {
    const built = buildWheel(
      spec.wheelR,
      wheelW,
      !isFront && spec.doubleRear,
      isLeft,
      spec.key === 'sports',
      tireMat,
      rimMat,
      rotorMat,
      caliperMat,
    );
    built.group.position.set(wx, spec.wheelR, wz);
    root.add(built.group);
    wheels.push({
      group: built.group,
      spinGroup: built.spinGroup,
      isFront,
      isLeft,
      baseX: wx,
      baseY: spec.wheelR,
      baseZ: wz,
    });
  });

  // --- Right-Hand-Drive (RHD) Cockpit Interior ---
  const interiorGroup = new THREE.Group();
  const dashMat = track(new THREE.MeshStandardMaterial({ map: shared.leather, roughness: 0.72, metalness: 0.08 }));
  const dashZ = spec.key === 'truck' || spec.key === 'bus' || spec.key === 'keitruck' ? -hl + 0.56 : -hl * 0.28;
  const dashY = gc + (spec.key === 'truck' || spec.key === 'bus' ? 1.18 : 0.72);
  const dash = new THREE.Mesh(track(new THREE.BoxGeometry(spec.width * 0.86, 0.34, 0.52)), dashMat);
  dash.position.set(0, dashY, dashZ);
  interiorGroup.add(dash);

  // Digital gauge screen
  const gauge = createGaugeApi();
  track(gauge.tex);
  const gaugeMat = track(new THREE.MeshBasicMaterial({ map: gauge.tex }));
  const gaugeScreen = new THREE.Mesh(track(new THREE.PlaneGeometry(0.42, 0.13)), gaugeMat);
  gaugeScreen.position.set(hw * 0.34, dashY + 0.12, dashZ + 0.27);
  interiorGroup.add(gaugeScreen);

  // Steering wheel (right-hand drive!)
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(hw * 0.34, dashY + 0.08, dashZ + 0.38);
  const swRim = new THREE.Mesh(track(new THREE.TorusGeometry(0.165, 0.022, 10, 24)), trimDarkMat);
  const swHub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 12)), trimDarkMat);
  swHub.rotation.x = Math.PI / 2;
  steeringWheel.add(swRim, swHub);
  steeringWheel.rotation.x = -0.32;
  interiorGroup.add(steeringWheel);

  // BSM side-mirror LED indicators
  const bsmLeftDot = track(new THREE.MeshStandardMaterial({ color: 0x451a03, emissive: 0xf59e0b, emissiveIntensity: 0 }));
  const bsmRightDot = track(new THREE.MeshStandardMaterial({ color: 0x451a03, emissive: 0xf59e0b, emissiveIntensity: 0 }));
  const dotGeo = track(new THREE.SphereGeometry(0.024, 8, 8));
  const dotL = new THREE.Mesh(dotGeo, bsmLeftDot);
  dotL.position.set(-hw * 0.56, dashY + 0.18, dashZ + 0.24);
  const dotR = new THREE.Mesh(dotGeo, bsmRightDot);
  dotR.position.set(hw * 0.56, dashY + 0.18, dashZ + 0.24);
  interiorGroup.add(dotL, dotR);

  // Windshield wipers
  const wiperLeft = new THREE.Group();
  wiperLeft.position.set(-0.34, dashY + 0.2, dashZ - 0.18);
  const wbL = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, 0.02, 0.02)), trimDarkMat);
  wbL.position.x = 0.27;
  wiperLeft.add(wbL);
  const wiperRight = new THREE.Group();
  wiperRight.position.set(0.14, dashY + 0.2, dashZ - 0.18);
  const wbR = new THREE.Mesh(track(new THREE.BoxGeometry(0.55, 0.02, 0.02)), trimDarkMat);
  wbR.position.x = 0.27;
  wiperRight.add(wbR);
  interiorGroup.add(wiperLeft, wiperRight);

  // Deployable airbags
  const abMat = track(new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.9 }));
  const abGeo = track(new THREE.SphereGeometry(0.24, 14, 12));
  const abDriver = new THREE.Mesh(abGeo, abMat);
  abDriver.position.set(hw * 0.34, dashY + 0.12, dashZ + 0.54);
  abDriver.visible = false;
  const abPass = new THREE.Mesh(abGeo, abMat);
  abPass.position.set(-hw * 0.34, dashY + 0.14, dashZ + 0.5);
  abPass.visible = false;
  interiorGroup.add(abDriver, abPass);

  // Driver crash dummy (ejectable if belt off)
  const driverDummy = new THREE.Group();
  const dMat = track(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 }));
  const headMatDummy = track(new THREE.MeshStandardMaterial({ color: 0xf1c27d, roughness: 0.55 }));
  const torso = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.16, 0.42, 10)), dMat);
  torso.position.y = 0.22;
  const head = new THREE.Mesh(track(new THREE.SphereGeometry(0.11, 12, 10)), headMatDummy);
  head.position.y = 0.56;
  driverDummy.add(torso, head);
  driverDummy.scale.setScalar(0.82);
  driverDummy.position.set(hw * 0.34, dashY - 0.38, dashZ + 0.66);
  interiorGroup.add(driverDummy);

  bodyTilt.add(interiorGroup);
  drawCockpitGauge(gauge, 0, 0, 1, true, true, true);

  return {
    root,
    bodyTilt,
    deformableMeshes,
    wheels,
    headlights,
    taillights,
    brakeLights,
    blinkersLeft,
    blinkersRight,
    sirenRed,
    sirenBlue,
    frontBumper,
    rearBumper,
    hoodPanel,
    interiorGroup,
    steeringWheel,
    wiperLeft,
    wiperRight,
    bsmLeftDot,
    bsmRightDot,
    airbags: { driver: abDriver, passenger: abPass },
    driverDummy,
    gauge,
    contactShadow,
    bodyPaintMat,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

/** Sync the 15-node elastoplastic soft-body grid directly into vertex positions & stress colors. */
export function syncSoftBodyToVisual(
  visual: VehicleVisual,
  sampleFn: (lx: number, lz: number) => { dx: number; dz: number; dy: number; stress: number },
) {
  for (let m = 0; m < visual.deformableMeshes.length; m++) {
    const rec = visual.deformableMeshes[m];
    const geo = rec.mesh.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const col = geo.attributes.color as THREE.BufferAttribute;
    const baseP = rec.basePos;
    const baseC = rec.baseCol;
    const ox = rec.mesh.position.x;
    const oy = rec.mesh.position.y;
    const oz = rec.mesh.position.z;

    let anyStress = false;
    for (let i = 0; i < pos.count; i++) {
      const i3 = i * 3;
      const lx = baseP[i3] + ox;
      const ly = baseP[i3 + 1] + oy;
      const lz = baseP[i3 + 2] + oz;
      const d = sampleFn(lx, lz);
      // Taper vertical buckling softly near floor
      const hWeight = Math.min(1, Math.max(0.25, ly));
      pos.array[i3] = baseP[i3] + d.dx * hWeight;
      pos.array[i3 + 1] = baseP[i3 + 1] + d.dy * hWeight;
      pos.array[i3 + 2] = baseP[i3 + 2] + d.dz * hWeight;

      if (rec.hasColors) {
        const s = Math.min(0.62, d.stress * 0.65);
        if (s > 0.01) anyStress = true;
        const shade = 1 - s;
        col.array[i3] = baseC[i3] * shade;
        col.array[i3 + 1] = baseC[i3 + 1] * shade * (1 - s * 0.08);
        col.array[i3 + 2] = baseC[i3 + 2] * shade * (1 - s * 0.14);
      }
    }
    pos.needsUpdate = true;
    if (rec.hasColors && anyStress) col.needsUpdate = true;
    geo.computeVertexNormals();
  }
}

export function resetVisualDeform(visual: VehicleVisual) {
  for (let m = 0; m < visual.deformableMeshes.length; m++) {
    const rec = visual.deformableMeshes[m];
    const geo = rec.mesh.geometry;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const col = geo.attributes.color as THREE.BufferAttribute;
    (pos.array as Float32Array).set(rec.basePos);
    (col.array as Float32Array).set(rec.baseCol);
    pos.needsUpdate = true;
    col.needsUpdate = true;
    geo.computeVertexNormals();
  }
  if (visual.frontBumper) visual.frontBumper.visible = true;
  if (visual.rearBumper) visual.rearBumper.visible = true;
  if (visual.hoodPanel) visual.hoodPanel.visible = true;
  visual.airbags.driver.visible = false;
  visual.airbags.passenger.visible = false;
  visual.driverDummy.visible = true;
  visual.wheels.forEach((w) => {
    w.group.rotation.set(0, 0, 0);
  });
}

export function getVehicleDefaultHex(key: VehicleKey, specs: Record<VehicleKey, VehicleSpec>): string {
  return specs[key].hex;
}
