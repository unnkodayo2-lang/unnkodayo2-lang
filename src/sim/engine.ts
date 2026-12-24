import * as THREE from 'three';
import { AudioEngine } from './audio';
import {
  computeCollisionImpulse,
  computeStaticWallImpulse,
  computeTTC,
  computeVehicleInertia,
  getCarCorners,
  testOBBOverlap,
  worldToLocalHit,
} from './collision';
import {
  LANE_CENTERS_REL,
  MAX_SPEED_MS,
  ROAD_SURFACES,
  TOLL_LANES,
  TRAFFIC_COLORS,
  VEHICLE_SPECS,
} from './constants';
import { normalizeAngle } from './road';
import {
  applySoftImpact,
  computeCornerDamage,
  computeGridDamage,
  createSoftGrid,
  sampleSoftDeform,
  stepSoftGrid,
} from './softBody';
import { RESOLUTION_OPTIONS } from './constants';
import { createHeadlightBeamTexture, createSkyEnvTexture } from './textures';
import {
  createDefaultLoopTrack,
  createLocalStreetTrack,
  createMountainPassTrack,
  findNearestLaneOffset,
  projectOntoTrack,
  sampleTrackAt,
  signedArcDelta,
  wrapS,
  type TrackData,
} from './track';
import type {
  ActiveSafetyFlags,
  BuiltinCourseKey,
  CornerDamage,
  GamePhase,
  HudSnapshot,
  MinimapSnapshot,
  ResolutionKey,
  SimSettings,
  SoftNode,
  TimeOfDayKey,
  TouchInputState,
  VehicleKey,
  VehicleSpec,
} from './types';
import {
  createVehicle3D,
  drawCockpitGauge,
  resetVisualDeform,
  syncSoftBodyToVisual,
  type VehicleVisual,
} from './vehicleBuilder';
import { buildExpresswayWorld, trackOffsetY, type ExpresswayWorld } from './worldBuilder';

interface SimCar {
  spec: VehicleSpec;
  visual: VehicleVisual;
  grid: SoftNode[];
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  pitch: number;
  bank: number;
  yawVel: number;
  steer: number;
  wheelSpin: number;
  mass: number;
  inertia: number;
  laneRel: number;
  targetLaneRel: number;
  laneChangeCooldown: number;
  blinkerDir: number; // -1 left, 0 off, 1 right
  hazardOn: boolean;
  crashed: boolean;
  cruiseSpeed: number;
  dirtySoft: boolean;
  braking: boolean;
  isPolice?: boolean;
  aiPauseTimer: number;
  frontBumperDetached: boolean;
  rearBumperDetached: boolean;
  hoodDetached: boolean;
  trackS: number;
  trackOffset: number;
  trackIdx: number;
}

interface FlyingPart {
  mesh: THREE.Object3D;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  life: number;
}

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  life: number;
  maxLife: number;
  kind: 'spark' | 'glass' | 'smoke' | 'steam';
}

export interface EngineCallbacks {
  onHud: (snap: HudSnapshot) => void;
  onMinimap: (snap: MinimapSnapshot) => void;
  onPhaseChange?: (phase: GamePhase) => void;
}

export class CrashSimulatorEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private settings: SimSettings;
  private audio = new AudioEngine();
  private track: TrackData = createDefaultLoopTrack();
  private cachedMinimapOutline: Array<{ x: number; z: number; y: number }> = [];

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private pmremGen!: THREE.PMREMGenerator;
  private envMaps: Partial<Record<TimeOfDayKey, THREE.WebGLRenderTarget>> = {};
  private headlightBeams: THREE.Group | null = null;
  private headlightBeamMat: THREE.MeshBasicMaterial | null = null;
  private keyLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private rimLight!: THREE.DirectionalLight;
  private world!: ExpresswayWorld;
  private isSoftwareGl = false;
  private aniso = 4;
  private lastRenderMs = 0;

  private player!: SimCar;
  private traffic: SimCar[] = [];
  private police: SimCar | null = null;
  private flyingParts: FlyingPart[] = [];
  private particles: Particle[] = [];

  private sparkInst!: THREE.InstancedMesh;
  private glassInst!: THREE.InstancedMesh;
  private smokeInst!: THREE.InstancedMesh;
  private skidInst!: THREE.InstancedMesh;
  private skidWriteIdx = 0;
  private skidCount = 0;
  private readonly maxSkids = 720;
  private readonly maxSparks = 240;
  private readonly maxGlass = 120;
  private readonly maxSmoke = 150;

  private dummyObj = new THREE.Object3D();
  private tmpVecA = new THREE.Vector3();
  private tmpVecB = new THREE.Vector3();
  private tmpColor = new THREE.Color();

  // Simulation state
  private phase: GamePhase = 'title';
  private rafId: number | null = null;
  private softTimerId: number | null = null;
  private disposed = false;
  private contextLost = false;
  private lastFrameMs = 0;
  private elapsedSec = 0;
  private simTime = 0;
  private hitstopTimer = 0;
  private trauma = 0;
  private shakeTime = 0;
  private suspPitch = 0;
  private suspRoll = 0;
  private prevSpeed = 0;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();
  private orbitAngle = 0.52;
  private orbitDist = 11.5;
  private orbitPitch = 0.28;
  private isDraggingOrbit = false;
  private dragX = 0;
  private dragY = 0;

  // Metrics & safety state
  private damage = 0;
  private peakG = 0;
  private lastG = 0;
  private energyMj = 0;
  private tollCount = 0;
  private tollFee = 0;
  private lastTollPassS = 0;
  private lapCount = 1;
  private lastPlayerS = 0;
  private distanceM = 0;
  private maxSpeedKmh = 0;
  private crashCount = 0;
  private currentCurvature = 0;
  private alertText = '';
  private alertTimer = 0;
  private toastText = '';
  private toastTimer = 0;
  private airbagDeployed = false;
  private ejected = false;
  private mcbLatched = false;
  private lastHudEmitMs = 0;
  private lastGaugeMs = 0;
  private fpsSamples = 0;
  private fpsTimer = 0;
  private currentFps = 60;
  private activeFlags: ActiveSafetyFlags = {
    aeb: false,
    aebWarn: false,
    abs: false,
    esc: false,
    lka: false,
    acc: false,
    bsmLeft: false,
    bsmRight: false,
    mcb: false,
    hazard: false,
    braking: false,
    steerDir: 0,
  };
  private cornerDamage: CornerDamage = { fl: 0, fr: 0, rl: 0, rr: 0 };

  private keys: Record<string, boolean> = {};
  private touch: TouchInputState = { left: false, right: false, gas: false, brake: false };

  constructor(container: HTMLElement, initialSettings: SimSettings, callbacks: EngineCallbacks) {
    this.container = container;
    this.settings = { ...initialSettings };
    this.callbacks = callbacks;
    this.initScene();
    this.cacheTrackOutline();
    this.spawnPlayer(this.settings.vehicleKey);
    this.rebuildTraffic(this.settings.trafficCount);
    this.applyTimeOfDay(this.settings.timeOfDay);
    this.applySurface(this.settings.roadSurface);
    this.bindEvents();
    this.lastFrameMs = performance.now();
    this.snapCameraImmediate();
    this.emitHud(true);
    this.scheduleNextTick();
  }

  private cacheTrackOutline() {
    const pts = this.track.points;
    const stride = Math.max(1, Math.floor(pts.length / 120));
    this.cachedMinimapOutline = [];
    for (let i = 0; i < pts.length; i += stride) {
      this.cachedMinimapOutline.push({ x: pts[i].x, z: pts[i].z, y: pts[i].y });
    }
  }

  private initScene() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);

    const probeRenderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance' });
    const gl = probeRenderer.getContext();
    let rendererStr = '';
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) rendererStr = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL));
    this.isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
    probeRenderer.dispose();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9bc4e8);
    this.scene.fog = new THREE.FogExp2(0xbed6eb, 0.0009);

    this.pmremGen = new THREE.PMREMGenerator(this.renderer);
    this.pmremGen.compileEquirectangularShader();
    this.ensureEnvMap(this.settings.timeOfDay);

    this.camera = new THREE.PerspectiveCamera(58, w / h, 0.15, 6000);
    this.applyResolution(this.settings.resolution);

    this.hemiLight = new THREE.HemisphereLight(0xd9ecff, 0x334155, 0.85);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff1d6, 2.25);
    this.keyLight.position.set(160, 220, 120);
    if (!this.isSoftwareGl) {
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(2048, 2048);
      this.keyLight.shadow.camera.near = 20;
      this.keyLight.shadow.camera.far = 560;
      const d = 120;
      this.keyLight.shadow.camera.left = -d;
      this.keyLight.shadow.camera.right = d;
      this.keyLight.shadow.camera.top = d;
      this.keyLight.shadow.camera.bottom = -d;
      this.keyLight.shadow.bias = -0.0005;
    }
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.rimLight = new THREE.DirectionalLight(0x93c5fd, 0.55);
    this.rimLight.position.set(-120, 70, -140);
    this.scene.add(this.rimLight);

    this.aniso = this.isSoftwareGl ? 2 : Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.world = buildExpresswayWorld(this.track, this.aniso);
    this.scene.add(this.world.group);

    // Instanced VFX pools
    this.sparkInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.14, 0.05, 0.44),
      new THREE.MeshBasicMaterial({ color: 0xffd166 }),
      this.maxSparks,
    );
    this.sparkInst.count = 0;
    this.sparkInst.frustumCulled = false;
    this.scene.add(this.sparkInst);

    this.glassInst = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.12, metalness: 0.65 }),
      this.maxGlass,
    );
    this.glassInst.count = 0;
    this.glassInst.frustumCulled = false;
    this.scene.add(this.glassInst);

    this.smokeInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.45, 7, 6),
      new THREE.MeshBasicMaterial({ color: 0x334155, transparent: true, opacity: 0.48, depthWrite: false }),
      this.maxSmoke,
    );
    this.smokeInst.count = 0;
    this.smokeInst.frustumCulled = false;
    this.scene.add(this.smokeInst);

    const skidGeo = new THREE.PlaneGeometry(0.28, 1.45);
    skidGeo.rotateX(-Math.PI / 2);
    this.skidInst = new THREE.InstancedMesh(
      skidGeo,
      new THREE.MeshBasicMaterial({
        color: 0x0b0e12,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
      this.maxSkids,
    );
    this.skidInst.count = 0;
    this.skidInst.frustumCulled = false;
    this.scene.add(this.skidInst);
  }

  public loadTrack(newTrack: TrackData) {
    this.scene.remove(this.world.group);
    this.world.dispose();

    this.track = newTrack;
    this.cacheTrackOutline();
    this.world = buildExpresswayWorld(this.track, this.aniso);
    this.scene.add(this.world.group);
    this.applySurface(this.settings.roadSurface);
    this.applyTimeOfDay(this.settings.timeOfDay);

    this.clearFlyingParts();
    this.particles = [];
    this.skidCount = 0;
    this.skidWriteIdx = 0;
    this.skidInst.count = 0;
    this.lapCount = 1;
    this.distanceM = 0;
    this.spawnPlayer(this.settings.vehicleKey);
    this.rebuildTraffic(this.settings.trafficCount);
    if (this.police) {
      this.syncPoliceCar(false);
      this.syncPoliceCar(true);
    }
    this.snapCameraImmediate();
    this.showToast(`コース読込完了: ${newTrack.name} (${(newTrack.totalLength / 1000).toFixed(1)}km / 高低差${Math.round(newTrack.maxY - newTrack.minY)}m)`);
    this.emitHud(true);
  }

  public loadBuiltinCourse(key: BuiltinCourseKey) {
    const track =
      key === 'local'
        ? createLocalStreetTrack()
        : key === 'mountain'
          ? createMountainPassTrack()
          : createDefaultLoopTrack();
    this.loadTrack(track);
  }

  private ensureEnvMap(tod: TimeOfDayKey) {
    if (!this.envMaps[tod]) {
      const equirect = createSkyEnvTexture(tod);
      this.envMaps[tod] = this.pmremGen.fromEquirectangular(equirect);
      equirect.dispose();
    }
    this.scene.environment = this.envMaps[tod]!.texture;
  }

  private applyResolution(preset: ResolutionKey) {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(w, h, false);
      this.renderer.domElement.style.width = `${w}px`;
      this.renderer.domElement.style.height = `${h}px`;
      return;
    }
    const spec = RESOLUTION_OPTIONS.find((r) => r.key === preset) ?? RESOLUTION_OPTIONS[1];
    const gl = this.renderer.getContext();
    const maxDim = Math.min(8192, Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096));
    const scaleX = spec.width / w;
    const scaleY = spec.height / h;
    let ratio = Math.max(scaleX, scaleY);
    if (preset === '1k') ratio = Math.min(ratio, 1.0);
    // Clamp safely so 8K doesn't overflow GPU renderbuffer memory
    const maxSafeRatio = Math.min(4.0, maxDim / Math.max(w, h));
    ratio = Math.max(0.75, Math.min(maxSafeRatio, ratio));
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
  }

  private attachHeadlightBeams(car: SimCar) {
    if (this.headlightBeams) {
      this.headlightBeams.parent?.remove(this.headlightBeams);
    }
    const g = new THREE.Group();
    if (!this.headlightBeamMat) {
      const beamTex = createHeadlightBeamTexture();
      this.headlightBeamMat = new THREE.MeshBasicMaterial({
        map: beamTex,
        color: 0xf4f7ff,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
    }
    // Wide feathered ground-projected headlight pool on the asphalt
    const groundBeamGeo = new THREE.PlaneGeometry(5.6, 26);
    groundBeamGeo.rotateX(-Math.PI / 2);
    groundBeamGeo.translate(0, 0, -13);
    [-car.spec.width * 0.34, car.spec.width * 0.34].forEach((ox) => {
      const m = new THREE.Mesh(groundBeamGeo, this.headlightBeamMat!);
      m.position.set(ox, 0.09, -car.spec.length * 0.44);
      g.add(m);
    });
    // Subtle angled atmospheric beam shaft visible behind the car
    const upperBeamGeo = new THREE.PlaneGeometry(3.4, 16);
    upperBeamGeo.rotateX(-Math.PI / 2 + 0.06);
    upperBeamGeo.translate(0, 0, -8);
    [-car.spec.width * 0.34, car.spec.width * 0.34].forEach((ox) => {
      const m = new THREE.Mesh(upperBeamGeo, this.headlightBeamMat!);
      m.position.set(ox, 0.48, -car.spec.length * 0.45);
      g.add(m);
    });
    car.visual.root.add(g);
    this.headlightBeams = g;
  }

  private createSimCar(
    spec: VehicleSpec,
    trackS: number,
    laneRel: number,
    isPlayer: boolean,
    color?: number,
    isPolice = false,
  ): SimCar {
    const pt = sampleTrackAt(this.track, trackS);
    const x = pt.x + pt.nx * laneRel;
    const z = pt.z + pt.nz * laneRel;
    const y = trackOffsetY(pt, laneRel);
    const visual = createVehicle3D(spec, color, isPlayer, isPolice);
    visual.root.position.set(x, y, z);
    visual.root.rotation.order = 'YXZ';
    visual.root.rotation.set(Math.atan(pt.slope), pt.heading, pt.bank);
    this.scene.add(visual.root);
    return {
      spec,
      visual,
      grid: createSoftGrid(spec),
      x,
      y,
      z,
      vx: 0,
      vz: 0,
      yaw: pt.heading,
      pitch: Math.atan(pt.slope),
      bank: pt.bank,
      yawVel: 0,
      steer: 0,
      wheelSpin: 0,
      mass: spec.mass,
      inertia: computeVehicleInertia(spec),
      laneRel,
      targetLaneRel: laneRel,
      laneChangeCooldown: 1 + Math.random() * 4,
      blinkerDir: 0,
      hazardOn: false,
      crashed: false,
      cruiseSpeed: 22 + Math.random() * 14,
      dirtySoft: false,
      braking: false,
      isPolice,
      aiPauseTimer: 0,
      frontBumperDetached: false,
      rearBumperDetached: false,
      hoodDetached: false,
      trackS: pt.s,
      trackOffset: laneRel,
      trackIdx: Math.floor(pt.s / this.track.step),
    };
  }

  private spawnPlayer(vehicleKey: VehicleKey) {
    if (this.player) {
      this.scene.remove(this.player.visual.root);
      this.player.visual.dispose();
    }
    const spec = VEHICLE_SPECS[vehicleKey];
    const startS = wrapS(this.track.tollS - 68, this.track.totalLength, this.track.closed);
    this.player = this.createSimCar(spec, startS, 0, true);
    this.attachHeadlightBeams(this.player);
    this.lastPlayerS = this.player.trackS;
    this.lastTollPassS = this.player.trackS;
    this.clearFlyingParts();
    this.resetMetrics();
    this.syncBodyTransforms(this.player, true);
  }

  private rebuildTraffic(targetCount: number) {
    this.traffic.forEach((c) => {
      this.scene.remove(c.visual.root);
      c.visual.dispose();
    });
    this.traffic = [];

    const effectiveCount = this.isSoftwareGl ? Math.min(targetCount, 42) : Math.min(targetCount, 120);
    const keys: VehicleKey[] = ['sedan', 'suv', 'keitruck', 'sports', 'truck', 'bus', 'ambulance'];

    for (let i = 0; i < effectiveCount; i++) {
      const s = wrapS(
        this.player.trackS + 26 + (i / Math.max(1, effectiveCount)) * (this.track.totalLength - 46),
        this.track.totalLength,
        this.track.closed,
      );
      if (Math.abs(signedArcDelta(this.player.trackS, s, this.track.totalLength, this.track.closed)) < 22) continue;

      const laneRel = LANE_CENTERS_REL[i % LANE_CENTERS_REL.length];
      const k = keys[i % 14 === 0 ? 4 : i % 20 === 0 ? 5 : i % 11 === 0 ? 2 : i % 3 === 0 ? 1 : 0];
      const spec = VEHICLE_SPECS[k];
      const color = TRAFFIC_COLORS[i % TRAFFIC_COLORS.length];
      const car = this.createSimCar(spec, s, laneRel, false, color);
      const fwdX = -Math.sin(car.yaw);
      const fwdZ = -Math.cos(car.yaw);
      car.cruiseSpeed = k === 'truck' || k === 'bus' ? 20 + Math.random() * 6 : 24 + Math.random() * 14;
      car.vx = fwdX * car.cruiseSpeed;
      car.vz = fwdZ * car.cruiseSpeed;
      this.traffic.push(car);
    }
  }

  private syncPoliceCar(active: boolean) {
    if (active && !this.police) {
      const ps = wrapS(this.player.trackS - 36, this.track.totalLength, this.track.closed);
      this.police = this.createSimCar(VEHICLE_SPECS.sedan, ps, findNearestLaneOffset(this.player.trackOffset), false, undefined, true);
      this.police.cruiseSpeed = 48;
      this.showToast('パトカー追跡開始');
    } else if (!active && this.police) {
      this.scene.remove(this.police.visual.root);
      this.police.visual.dispose();
      this.police = null;
    }
  }

  private snapCameraImmediate() {
    const p = this.player;
    const fwdX = -Math.sin(p.yaw);
    const fwdZ = -Math.cos(p.yaw);
    const dist = Math.max(7.2, p.spec.length * 1.48);
    const height = Math.max(2.8, p.spec.height * 1.18 + 1.15);
    this.camPos.set(p.x - fwdX * dist, height, p.z - fwdZ * dist);
    this.camLook.set(p.x + fwdX * 16, p.spec.height * 0.58 + 0.25, p.z + fwdZ * 16);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private resetMetrics() {
    this.damage = 0;
    this.peakG = 0;
    this.lastG = 0;
    this.energyMj = 0;
    this.mcbLatched = false;
    this.airbagDeployed = false;
    this.ejected = false;
    this.alertText = '';
    this.alertTimer = 0;
    this.cornerDamage = { fl: 0, fr: 0, rl: 0, rr: 0 };
    this.suspPitch = 0;
    this.suspRoll = 0;
    this.trauma = 0;
    this.hitstopTimer = 0;
  }

  private clearFlyingParts() {
    this.flyingParts.forEach((p) => this.scene.remove(p.mesh));
    this.flyingParts = [];
  }

  private showToast(msg: string) {
    this.toastText = msg;
    this.toastTimer = 2.6;
  }

  private setAlert(msg: string, dur = 1.6) {
    this.alertText = msg;
    this.alertTimer = dur;
  }

  // --- Public API ---
  public start() {
    this.audio.unlock();
    this.phase = 'playing';
    document.body.dataset.state = 'playing';
    this.callbacks.onPhaseChange?.(this.phase);
    this.showToast(`${this.track.name} 走行開始`);
    this.emitHud(true);
  }

  public pause() {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    document.body.dataset.state = 'paused';
    this.audio.silence();
    this.callbacks.onPhaseChange?.(this.phase);
    this.emitHud(true);
  }

  public resume() {
    if (this.phase !== 'paused') return;
    this.audio.unlock();
    this.phase = 'playing';
    document.body.dataset.state = 'playing';
    this.lastFrameMs = performance.now();
    this.callbacks.onPhaseChange?.(this.phase);
    this.emitHud(true);
  }

  public returnToTitle() {
    this.phase = 'title';
    document.body.dataset.state = 'title';
    this.audio.silence();
    this.callbacks.onPhaseChange?.(this.phase);
    this.emitHud(true);
  }

  public repairAndReset(targetS?: number) {
    const s = targetS !== undefined ? wrapS(targetS, this.track.totalLength, this.track.closed) : this.player.trackS;
    const pt = sampleTrackAt(this.track, s);
    const laneRel = findNearestLaneOffset(this.player.trackOffset);
    this.player.x = pt.x + pt.nx * laneRel;
    this.player.z = pt.z + pt.nz * laneRel;
    this.player.y = trackOffsetY(pt, laneRel);
    this.player.pitch = Math.atan(pt.slope);
    this.player.bank = pt.bank;
    this.player.yaw = pt.heading;
    this.player.vx = 0;
    this.player.vz = 0;
    this.player.yawVel = 0;
    this.player.steer = 0;
    this.player.trackS = pt.s;
    this.player.trackOffset = laneRel;
    this.player.grid = createSoftGrid(this.player.spec);
    this.player.dirtySoft = false;
    this.player.frontBumperDetached = false;
    this.player.rearBumperDetached = false;
    this.player.hoodDetached = false;
    resetVisualDeform(this.player.visual);
    this.clearFlyingParts();
    this.particles = [];
    this.skidCount = 0;
    this.skidWriteIdx = 0;
    this.skidInst.count = 0;
    this.world.resetProps();
    this.resetMetrics();
    this.syncBodyTransforms(this.player, true);
    this.snapCameraImmediate();
    this.showToast('車体修復・リセット完了');
    this.emitHud(true);
  }

  public warpTo(target: 'toll' | 'jct' | 'straight') {
    const s =
      target === 'toll'
        ? wrapS(this.track.tollS - 68, this.track.totalLength, this.track.closed)
        : target === 'jct'
          ? wrapS(this.track.totalLength * 0.35, this.track.totalLength, this.track.closed)
          : wrapS(this.track.totalLength * 0.65, this.track.totalLength, this.track.closed);
    this.repairAndReset(s);
    if (this.phase === 'playing') {
      const fwdX = -Math.sin(this.player.yaw);
      const fwdZ = -Math.cos(this.player.yaw);
      this.player.vx = fwdX * 26;
      this.player.vz = fwdZ * 26;
    }
    this.showToast(
      target === 'toll' ? '本線料金所 手前へ移動' : target === 'jct' ? 'カーブ区間へ移動' : '高速区間へ移動',
    );
  }

  public setTouchInput(partial: Partial<TouchInputState>) {
    Object.assign(this.touch, partial);
  }

  public updateSettings(next: SimSettings) {
    const prev = this.settings;
    this.settings = { ...next };
    this.audio.muted = next.muted;
    if (next.muted) this.audio.silence();

    if (prev.vehicleKey !== next.vehicleKey) {
      this.spawnPlayer(next.vehicleKey);
      this.showToast(`${VEHICLE_SPECS[next.vehicleKey].name} に切替`);
    }
    if (prev.trafficCount !== next.trafficCount) {
      this.rebuildTraffic(next.trafficCount);
    }
    if (prev.roadSurface !== next.roadSurface) {
      this.applySurface(next.roadSurface);
    }
    if (prev.timeOfDay !== next.timeOfDay) {
      this.applyTimeOfDay(next.timeOfDay);
    }
    if (prev.policeChase !== next.policeChase) {
      this.syncPoliceCar(next.policeChase);
    }
    if (prev.resolution !== next.resolution || prev.graphicsQuality !== next.graphicsQuality) {
      this.applyResolution(next.resolution);
    }
    this.emitHud(true);
  }

  private applySurface(surface: SimSettings['roadSurface']) {
    this.world.applySurface(surface);
  }

  private applyTimeOfDay(tod: SimSettings['timeOfDay']) {
    this.world.applyTimeOfDay(tod);
    this.ensureEnvMap(tod);
    if (tod === 'day') {
      this.scene.background = new THREE.Color(0x9bc4e8);
      this.scene.fog = new THREE.FogExp2(0xbed6eb, 0.00085);
      this.hemiLight.color.setHex(0xd9ecff);
      this.hemiLight.groundColor.setHex(0x334155);
      this.hemiLight.intensity = 0.85;
      this.keyLight.color.setHex(0xfff1d6);
      this.keyLight.intensity = 2.35;
      this.renderer.toneMappingExposure = 1.06;
      if (this.headlightBeamMat) this.headlightBeamMat.opacity = 0;
    } else if (tod === 'evening') {
      this.scene.background = new THREE.Color(0xc26e4a);
      this.scene.fog = new THREE.FogExp2(0xb86d52, 0.00118);
      this.hemiLight.color.setHex(0xffc99e);
      this.hemiLight.groundColor.setHex(0x282128);
      this.hemiLight.intensity = 0.72;
      this.keyLight.color.setHex(0xff9b54);
      this.keyLight.intensity = 2.55;
      this.renderer.toneMappingExposure = 1.05;
      if (this.headlightBeamMat) this.headlightBeamMat.opacity = 0.24;
    } else {
      // Realistic urban night ambient sky glow so asphalt & markings stay crisp and legible
      this.scene.background = new THREE.Color(0x0b1528);
      this.scene.fog = new THREE.FogExp2(0x0d182d, 0.00105);
      this.hemiLight.color.setHex(0x5b82b8);
      this.hemiLight.groundColor.setHex(0x1f2b3d);
      this.hemiLight.intensity = 0.72;
      this.keyLight.color.setHex(0x9bc0f0);
      this.keyLight.intensity = 1.05;
      this.renderer.toneMappingExposure = 1.14;
      if (this.headlightBeamMat) this.headlightBeamMat.opacity = 0.52;
    }
  }

  // --- Events ---
  private handleResize = () => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.applyResolution(this.settings.resolution);
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    this.keys[e.code] = true;
    this.audio.unlock();
    if (e.code === 'KeyR' && this.phase === 'playing') {
      this.repairAndReset();
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys[e.code] = false;
  };

  private handleBlur = () => {
    this.keys = {};
    this.touch = { left: false, right: false, gas: false, brake: false };
    this.audio.silence();
  };

  private handlePointerDown = (e: PointerEvent) => {
    if (this.settings.cameraMode !== 'orbit') return;
    this.isDraggingOrbit = true;
    this.dragX = e.clientX;
    this.dragY = e.clientY;
  };

  private handlePointerMove = (e: PointerEvent) => {
    if (!this.isDraggingOrbit) return;
    const dx = e.clientX - this.dragX;
    const dy = e.clientY - this.dragY;
    this.dragX = e.clientX;
    this.dragY = e.clientY;
    this.orbitAngle -= dx * 0.008;
    this.orbitPitch = Math.max(0.08, Math.min(1.15, this.orbitPitch + dy * 0.006));
  };

  private handlePointerUp = () => {
    this.isDraggingOrbit = false;
  };

  private handleWheel = (e: WheelEvent) => {
    if (this.settings.cameraMode !== 'orbit') return;
    this.orbitDist = Math.max(5.2, Math.min(28, this.orbitDist + e.deltaY * 0.01));
  };

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  };

  private handleContextRestored = () => {
    this.contextLost = false;
    this.lastFrameMs = performance.now();
    this.scheduleNextTick();
  };

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('wheel', this.handleWheel, { passive: true });
    dom.addEventListener('webglcontextlost', this.handleContextLost);
    dom.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  public dispose() {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    if (this.softTimerId !== null) window.clearTimeout(this.softTimerId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('wheel', this.handleWheel);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.audio.silence();
    if (this.player) this.player.visual.dispose();
    this.traffic.forEach((c) => c.visual.dispose());
    if (this.police) this.police.visual.dispose();
    this.world.dispose();
    Object.values(this.envMaps).forEach((rt) => rt?.dispose());
    this.pmremGen?.dispose();
    this.headlightBeamMat?.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) this.container.removeChild(dom);
  }

  private scheduleNextTick() {
    if (this.disposed || this.contextLost) return;
    this.rafId = requestAnimationFrame(this.tick);
  }

  private tick = () => {
    if (this.disposed || this.contextLost) return;
    this.rafId = null;

    const now = performance.now();
    // Enforce user-selectable FPS cap (24 / 30 / 60 / 120 / 240 / 0 = unlimited)
    if (!this.isSoftwareGl && this.settings.targetFps > 0) {
      const minMs = 1000 / this.settings.targetFps - 1.5;
      if (now - this.lastRenderMs < minMs) {
        this.scheduleNextTick();
        return;
      }
    }
    this.lastRenderMs = now;

    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameMs) / 1000));
    this.lastFrameMs = now;
    this.elapsedSec += rawDt;

    this.fpsSamples++;
    this.fpsTimer += rawDt;
    if (this.fpsTimer >= 0.4) {
      this.currentFps = Math.round(this.fpsSamples / this.fpsTimer);
      this.fpsSamples = 0;
      this.fpsTimer = 0;
    }

    if (this.phase === 'title') {
      this.stepTitleFlyover(rawDt);
    } else if (this.phase === 'playing') {
      const scaledDt = rawDt * Math.max(0.05, this.settings.timeScale);
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= rawDt;
        this.shakeTime += rawDt;
        this.updateParticles(rawDt * 0.25);
        this.updateCamera(rawDt);
      } else {
        const substeps = scaledDt > 0.02 ? 2 : 1;
        const sdt = scaledDt / substeps;
        for (let i = 0; i < substeps; i++) {
          this.stepSimulation(sdt);
        }
        this.updateParticles(scaledDt);
        this.updateFlyingParts(scaledDt);
        this.updateCamera(rawDt);
      }
      this.simTime += scaledDt;
    } else {
      this.updateCamera(0);
    }

    this.keyLight.target.position.set(this.player.x, this.player.y, this.player.z);
    this.keyLight.position.set(
      this.player.x + (this.settings.timeOfDay === 'evening' ? 210 : this.settings.timeOfDay === 'night' ? -90 : 160),
      this.player.y + (this.settings.timeOfDay === 'evening' ? 54 : 210),
      this.player.z + (this.settings.timeOfDay === 'night' ? -60 : 120),
    );
    this.world.skyMesh.position.set(this.player.x, this.player.y, this.player.z);

    this.renderer.render(this.scene, this.camera);

    if (now - this.lastHudEmitMs >= 100) {
      this.emitHud(false);
      this.lastHudEmitMs = now;
    }

    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        if (sync) {
          gl.clientWaitSync(sync, 0, 0);
          gl.deleteSync(sync);
        }
      }
      this.softTimerId = window.setTimeout(() => {
        if (!this.disposed) this.rafId = requestAnimationFrame(this.tick);
      }, 115);
    } else {
      this.scheduleNextTick();
    }
  };

  private stepTitleFlyover(dt: number) {
    // Live moving traffic smoothly driving along the real closed expressway ring!
    this.traffic.forEach((t) => {
      t.trackS = wrapS(t.trackS + t.cruiseSpeed * dt * 0.55, this.track.totalLength, this.track.closed);
      const pt = sampleTrackAt(this.track, t.trackS);
      t.x = pt.x + pt.nx * t.laneRel;
      t.z = pt.z + pt.nz * t.laneRel;
      t.y = trackOffsetY(pt, t.laneRel);
      t.pitch = Math.atan(pt.slope);
      t.bank = pt.bank;
      t.yaw = pt.heading;
      t.wheelSpin += (t.cruiseSpeed * dt * 0.55) / t.spec.wheelR;
      this.syncBodyTransforms(t, false);
    });

    const tourS = wrapS(this.track.tollS - 55 + Math.sin(this.elapsedSec * 0.14) * 32, this.track.totalLength, this.track.closed);
    const focus = sampleTrackAt(this.track, tourS);
    const lookPt = sampleTrackAt(this.track, wrapS(tourS + 48, this.track.totalLength, this.track.closed));
    const sway = Math.sin(this.elapsedSec * 0.22) * 14;
    this.camera.position.set(
      focus.x + focus.nx * (sway + 4) - focus.tx * 22,
      focus.y + 8.8 + Math.cos(this.elapsedSec * 0.3) * 1.6,
      focus.z + focus.nz * (sway + 4) - focus.tz * 22,
    );
    this.camera.lookAt(lookPt.x, lookPt.y + 2.4, lookPt.z);
  }

  private stepSimulation(dt: number) {
    const p = this.player;
    const mu = ROAD_SURFACES[this.settings.roadSurface].mu;

    if (this.toastTimer > 0) this.toastTimer = Math.max(0, this.toastTimer - dt);
    if (this.alertTimer > 0) this.alertTimer = Math.max(0, this.alertTimer - dt);

    let gas = this.keys.KeyW || this.keys.ArrowUp || this.touch.gas ? 1 : 0;
    let brake = this.keys.KeyS || this.keys.ArrowDown || this.touch.brake ? 1 : 0;
    let steerIn =
      (this.keys.KeyA || this.keys.ArrowLeft || this.touch.left ? 1 : 0) -
      (this.keys.KeyD || this.keys.ArrowRight || this.touch.right ? 1 : 0);

    const fwdX = -Math.sin(p.yaw);
    const fwdZ = -Math.cos(p.yaw);
    const rightX = Math.cos(p.yaw);
    const rightZ = -Math.sin(p.yaw);
    const vFwd = p.vx * fwdX + p.vz * fwdZ;
    const vLat = p.vx * rightX + p.vz * rightZ;
    const speed = Math.hypot(p.vx, p.vz);

    // Project player smoothly onto curved TrackData (NO wrapZ teleport!)
    const proj = projectOntoTrack(this.track, p.x, p.z, p.trackIdx);
    p.trackS = proj.s;
    p.trackOffset = proj.offset;
    p.trackIdx = proj.idx;
    this.currentCurvature = proj.point.curvature;

    // Lap counter on closed loop
    if (this.track.closed) {
      if (this.lastPlayerS > this.track.totalLength * 0.8 && p.trackS < this.track.totalLength * 0.2) {
        this.lapCount++;
        this.showToast(`LAP ${this.lapCount} 周回突入`);
      }
    }
    this.lastPlayerS = p.trackS;

    // Lead car detection along arc-length s
    let accActive = false;
    let aebActive = false;
    let aebWarn = false;
    let leadGap = 999;
    let leadSpeed = 999;

    for (let i = 0; i < this.traffic.length; i++) {
      const t = this.traffic[i];
      const ahead = signedArcDelta(p.trackS, t.trackS, this.track.totalLength, this.track.closed);
      if (ahead > 0 && ahead < 90 && Math.abs(t.trackOffset - p.trackOffset) < (p.spec.width + t.spec.width) * 0.58) {
        const gap = ahead - (p.spec.length + t.spec.length) * 0.5;
        if (gap < leadGap) {
          leadGap = gap;
          leadSpeed = Math.hypot(t.vx, t.vz);
        }
      }
    }

    const ttc = computeTTC(leadGap, vFwd - leadSpeed);
    if (this.settings.autoCruise && !this.mcbLatched) {
      const targetMs = this.settings.targetSpeedKmh / 3.6;
      if (this.settings.acc && leadGap < 42) {
        accActive = true;
        const desired = Math.max(0, leadSpeed - Math.max(0, 22 - leadGap) * 0.55);
        if (vFwd < desired - 1.2) gas = Math.max(gas, 0.72);
        else if (vFwd > desired + 1.5) brake = Math.max(brake, 0.78);
      } else {
        if (vFwd < targetMs - 1) gas = Math.max(gas, 0.86);
        else if (vFwd > targetMs + 2) brake = Math.max(brake, 0.5);
      }
    }

    if (this.settings.aeb && vFwd > 4 && leadGap < 48) {
      if (ttc < 1.15) {
        aebActive = true;
        aebWarn = true;
        brake = 1.0;
        gas = 0;
        this.setAlert('AEB 自動緊急ブレーキ作動', 0.5);
        this.audio.playAebBeep();
      } else if (ttc < 2.2) {
        aebWarn = true;
        this.setAlert('前方衝突警報 (FCW)', 0.35);
      }
    }

    if (this.mcbLatched) {
      brake = 1.0;
      gas = 0;
      this.setAlert('MCB 多重衝突防止ブレーキ作動中', 0.3);
    }

    let bsmLeft = false;
    let bsmRight = false;
    if (this.settings.bsm) {
      for (let i = 0; i < this.traffic.length; i++) {
        const t = this.traffic[i];
        const ds = signedArcDelta(p.trackS, t.trackS, this.track.totalLength, this.track.closed);
        if (Math.abs(ds) > 7.5 || ds > 3.5) continue;
        const dOff = t.trackOffset - p.trackOffset;
        if (dOff < -1.8 && dOff > -6.0) bsmLeft = true;
        if (dOff > 1.8 && dOff < 6.0) bsmRight = true;
      }
    }

    // LKA gentle curved spline lane keeping
    let lkaActive = false;
    if (this.settings.lka && Math.abs(steerIn) < 0.05 && speed > 9) {
      const targetOff = findNearestLaneOffset(p.trackOffset);
      const err = targetOff - p.trackOffset;
      const yawErr = normalizeAngle(proj.point.heading - p.yaw);
      if (Math.abs(err) < 2.1) {
        steerIn = THREE.MathUtils.clamp(-err * 0.36 + yawErr * 1.45, -0.55, 0.55);
        lkaActive = Math.abs(err) > 0.1 || Math.abs(yawErr) > 0.04;
      }
    }

    const maxSteer = THREE.MathUtils.lerp(0.56, 0.18, Math.min(1, speed / 72));
    p.steer += (steerIn * maxSteer - p.steer) * (1 - Math.exp(-10.5 * dt));

    const powerScale = this.settings.power;
    const maxSpd = Math.min(MAX_SPEED_MS, (p.spec.topSpeedKmh / 3.6) * (0.72 + Math.pow(powerScale, 0.52) * 0.65));
    let accel = 0;
    let absActive = false;
    if (gas > 0 && !this.mcbLatched) {
      accel += p.spec.baseAccel * powerScale * gas * (1 - Math.pow(Math.min(1, Math.max(0, vFwd) / maxSpd), 1.8));
    }
    if (brake > 0) {
      const maxBrakeG = 11.4 * mu;
      if (this.settings.abs && speed > 6 && brake > 0.7) {
        absActive = true;
        accel -= maxBrakeG * (0.86 + Math.sin(this.simTime * 38) * 0.12);
      } else {
        accel -= maxBrakeG * brake;
      }
    }

    const drag = 0.00052 * vFwd * Math.abs(vFwd) + 0.22 * vFwd;
    // Real slope gravity resistance (+ uphill slows down, - downhill accelerates!)
    const slopeGravity = -9.81 * proj.point.slope;
    let newVFwd = vFwd + (accel + slopeGravity - drag) * dt;
    if (brake > 0 && Math.abs(vFwd) < 0.8 && gas === 0) newVFwd = 0;
    if (newVFwd < -14) newVFwd = -14;

    const cornerGrip = (this.settings.esc ? 11.5 : 6.4) * mu;
    const yawRateTarget = (newVFwd / p.spec.wheelBase) * Math.tan(p.steer);
    const escActive = Math.abs(vLat) > 2.2 && this.settings.esc;
    const newVLat = vLat * Math.exp(-cornerGrip * 0.88 * dt);

    p.vx = fwdX * newVFwd + rightX * newVLat;
    p.vz = fwdZ * newVFwd + rightZ * newVLat;

    const spinBlend = this.settings.esc ? Math.exp(-5.4 * dt) : Math.exp(-1.7 * dt);
    p.yawVel =
      p.yawVel * spinBlend +
      (yawRateTarget - p.yawVel) * (1 - Math.exp(-6.2 * dt)) * (Math.abs(p.yawVel) < 2.0 ? 1 : 0.35);
    p.yaw = normalizeAngle(p.yaw + p.yawVel * dt);

    p.x += p.vx * dt;
    p.z += p.vz * dt;
    const postProj = sampleTrackAt(this.track, p.trackS);
    const targetY = trackOffsetY(postProj, p.trackOffset);
    p.y += (targetY - p.y) * (1 - Math.exp(-18 * dt));
    p.pitch += (Math.atan(postProj.slope) - p.pitch) * (1 - Math.exp(-12 * dt));
    p.bank += (postProj.bank - p.bank) * (1 - Math.exp(-12 * dt));
    p.wheelSpin += (newVFwd * dt) / p.spec.wheelR;
    p.braking = brake > 0.2 || aebActive || this.mcbLatched;

    // Gentle open-route end bumper (only if user loaded an open point-to-point route)
    if (!this.track.closed && (p.trackS >= this.track.totalLength - 8 || p.trackS <= 2)) {
      if (p.trackS >= this.track.totalLength - 8 && newVFwd > 0) {
        p.vx *= -0.3;
        p.vz *= -0.3;
        this.showToast('コース終端到達 — リセットまたは別コース選択可能');
      }
    }

    this.distanceM += Math.abs(newVFwd) * dt;
    const speedKmh = Math.hypot(p.vx, p.vz) * 3.6;
    if (speedKmh > this.maxSpeedKmh) this.maxSpeedKmh = speedKmh;

    const slipAmt = Math.min(
      1,
      Math.abs(vLat) / 5.5 + (brake > 0.7 && speed > 10 && !absActive ? 0.65 : 0) + (absActive ? 0.3 : 0),
    );
    if (slipAmt > 0.36 && speed > 6) this.stampSkidMark(p);

    const longG = (Math.hypot(p.vx, p.vz) - this.prevSpeed) / Math.max(0.001, dt) / 9.81;
    const latG = (p.yawVel * newVFwd) / 9.81;
    this.prevSpeed = Math.hypot(p.vx, p.vz);
    this.suspPitch += (THREE.MathUtils.clamp(-longG * 0.042, -0.055, 0.055) - this.suspPitch) * (1 - Math.exp(-10 * dt));
    this.suspRoll += (THREE.MathUtils.clamp(latG * 0.046, -0.068, 0.068) - this.suspRoll) * (1 - Math.exp(-10 * dt));

    this.stepTraffic(dt);
    if (this.police) this.stepPolice(dt);

    // Collisions against curved expressway parapet walls & toll plaza
    this.resolveStaticCollisions(p, true);

    // Fast player-vs-traffic OBB SAT collisions
    for (let i = 0; i < this.traffic.length; i++) {
      const t = this.traffic[i];
      if (Math.abs(t.x - p.x) > 16 || Math.abs(t.z - p.z) > 16) continue;
      this.resolveCarPair(p, t, true, false);
    }
    if (this.police) {
      this.resolveCarPair(p, this.police, true, true);
    }

    // Nearby traffic-vs-traffic chain pileups
    for (let i = 0; i < this.traffic.length; i++) {
      const a = this.traffic[i];
      if (Math.abs(a.x - p.x) > 120 || Math.abs(a.z - p.z) > 120) continue;
      for (let j = i + 1; j < this.traffic.length; j++) {
        const b = this.traffic[j];
        if (Math.abs(a.x - b.x) > 14 || Math.abs(a.z - b.z) > 14) continue;
        this.resolveCarPair(a, b, false, false);
      }
    }

    // Toll pass ETC chime along arc-length s
    const prevDelta = signedArcDelta(this.track.tollS, this.lastTollPassS, this.track.totalLength, this.track.closed);
    const curDelta = signedArcDelta(this.track.tollS, p.trackS, this.track.totalLength, this.track.closed);
    if (prevDelta < 0 && curDelta >= 0 && Math.abs(curDelta - prevDelta) < 25) {
      this.tollCount++;
      this.tollFee += p.spec.tollFee;
      this.audio.playEtcChime();
      const laneIdx = p.trackOffset < -2 ? 0 : p.trackOffset > 2 ? 2 : 1;
      this.showToast(`${TOLL_LANES[laneIdx].label} 通過 ¥${p.spec.tollFee}`);
    }
    this.lastTollPassS = p.trackS;

    this.updateWorldProps(dt);

    if (p.dirtySoft || this.damage > 0) {
      const m = stepSoftGrid(p.grid, dt, this.settings.stiffness);
      syncSoftBodyToVisual(p.visual, (lx, lz) => sampleSoftDeform(p.grid, p.spec, lx, lz));
      if (m < 0.0005) p.dirtySoft = false;
    }
    for (let i = 0; i < this.traffic.length; i++) {
      const t = this.traffic[i];
      if (t.dirtySoft) {
        const m = stepSoftGrid(t.grid, dt, this.settings.stiffness);
        syncSoftBodyToVisual(t.visual, (lx, lz) => sampleSoftDeform(t.grid, t.spec, lx, lz));
        if (m < 0.0005) t.dirtySoft = false;
      }
    }

    if (this.damage > 42 && Math.random() < (this.damage - 38) * 0.008) {
      this.spawnParticle(
        p.x + fwdX * (p.spec.length * 0.42),
        0.95,
        p.z + fwdZ * (p.spec.length * 0.42),
        (Math.random() - 0.5) * 1.2,
        2.2 + Math.random() * 1.8,
        (Math.random() - 0.5) * 1.2,
        0.45 + Math.random() * 0.4,
        1.4,
        this.damage > 70 ? 'smoke' : 'steam',
      );
    }

    this.syncBodyTransforms(p, true);
    for (let i = 0; i < this.traffic.length; i++) this.syncBodyTransforms(this.traffic[i], false);
    if (this.police) this.syncBodyTransforms(this.police, false);

    this.activeFlags = {
      aeb: aebActive,
      aebWarn,
      abs: absActive,
      esc: escActive,
      lka: lkaActive,
      acc: accActive,
      bsmLeft,
      bsmRight,
      mcb: this.mcbLatched,
      hazard: this.mcbLatched || this.damage > 55,
      braking: p.braking,
      steerDir: steerIn > 0.25 ? -1 : steerIn < -0.25 ? 1 : 0,
    };

    const rpmRatio = Math.min(1, ((speedKmh / (p.spec.topSpeedKmh / p.spec.gears)) % 1) * 0.65 + 0.22);
    const sirenMode = this.settings.policeChase
      ? 'police'
      : p.spec.key === 'ambulance' && this.settings.sirenOn
        ? 'ambulance'
        : 'none';
    this.audio.updateContinuous(rpmRatio, gas, speed, slipAmt, sirenMode, this.simTime, true);

    const nowMs = performance.now();
    if (nowMs - this.lastGaugeMs > 85) {
      const gear = Math.max(1, Math.min(p.spec.gears, Math.ceil(speedKmh / (p.spec.topSpeedKmh / p.spec.gears))));
      drawCockpitGauge(p.visual.gauge, speedKmh, rpmRatio, gear, this.settings.aeb, this.settings.esc, this.settings.lka);
      this.lastGaugeMs = nowMs;
    }

    this.trauma = Math.max(0, this.trauma - dt * 1.45);
    this.shakeTime += dt;
  }

  private stepTraffic(dt: number) {
    const n = this.traffic.length;
    const preventPileup = this.settings.pileupPrevention;
    const isLocal = this.track.roadKind === 'local';
    const p = this.player;

    const isLaneOpen = (car: SimCar, laneCandidate: number, frontClear: number, rearClear: number): boolean => {
      for (let k = 0; k < n; k++) {
        const o = this.traffic[k];
        if (o === car) continue;
        if (Math.abs(o.trackOffset - laneCandidate) > 2.3) continue;
        const ds = signedArcDelta(car.trackS, o.trackS, this.track.totalLength, this.track.closed);
        if (ds > -rearClear && ds < frontClear) return false;
      }
      // Also respect player vehicle
      if (Math.abs(p.trackOffset - laneCandidate) < 2.4) {
        const pds = signedArcDelta(car.trackS, p.trackS, this.track.totalLength, this.track.closed);
        if (pds > -rearClear && pds < frontClear) return false;
      }
      return true;
    };

    for (let i = 0; i < n; i++) {
      const t = this.traffic[i];
      if (t.laneChangeCooldown > 0) t.laneChangeCooldown -= dt;

      if (t.aiPauseTimer > 0) {
        t.aiPauseTimer -= dt;
        t.hazardOn = true;
        t.crashed = true;
        t.vx *= Math.exp(-2.8 * dt);
        t.vz *= Math.exp(-2.8 * dt);
        t.yawVel *= Math.exp(-3.2 * dt);
        t.x += t.vx * dt;
        t.z += t.vz * dt;
        t.yaw = normalizeAngle(t.yaw + t.yawVel * dt);
        t.braking = true;
        const pj = projectOntoTrack(this.track, t.x, t.z, t.trackIdx);
        t.trackS = pj.s;
        t.trackOffset = pj.offset;
        t.trackIdx = pj.idx;
        t.y = trackOffsetY(pj.point, pj.offset);
        t.pitch = Math.atan(pj.point.slope);
        t.bank = pj.point.bank;
        continue;
      }
      if (t.crashed && t.aiPauseTimer <= 0) {
        t.crashed = false;
        t.hazardOn = false;
      }

      const curPt = sampleTrackAt(this.track, t.trackS);
      const speedCap = isLocal ? 17.5 : 38;
      const curveLimit = Math.abs(curPt.curvature) > 0.0018 ? Math.max(11, 28 - Math.abs(curPt.curvature) * 3200) : 99;
      const tollDist = !isLocal
        ? Math.abs(signedArcDelta(this.track.tollS, t.trackS, this.track.totalLength, this.track.closed))
        : 999;
      let desired = Math.min(t.cruiseSpeed, speedCap, curveLimit, tollDist < 28 ? 13 : 99);
      // Slight speed reduction on steep climbs / caution on descents
      desired *= Math.max(0.76, Math.min(1.08, 1 - curPt.slope * 0.65));

      let closestGap = 999;
      let blockerSpd = desired;
      let blockerIsWreck = false;
      const lookAhead = preventPileup ? 88 : 30;

      // Scan ahead cars in current or target lane (including player!)
      const checkLead = (oX: number, oS: number, oOff: number, oSpd: number, isWreck: boolean) => {
        void oX;
        if (Math.abs(oOff - t.trackOffset) > 2.35 && Math.abs(oOff - t.targetLaneRel) > 2.35) return;
        const ds = signedArcDelta(t.trackS, oS, this.track.totalLength, this.track.closed);
        if (ds > 1.0 && ds < lookAhead && ds < closestGap) {
          closestGap = ds;
          blockerSpd = oSpd;
          blockerIsWreck = isWreck;
        }
      };

      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const o = this.traffic[j];
        const oSpd = Math.hypot(o.vx, o.vz);
        checkLead(o.x, o.trackS, o.trackOffset, oSpd, o.crashed || oSpd < 2.8);
      }
      const pSpd = Math.hypot(p.vx, p.vz);
      checkLead(p.x, p.trackS, p.trackOffset, pSpd, pSpd < 2.2 || this.mcbLatched);

      t.hazardOn = false;
      const curSpd = Math.hypot(t.vx, t.vz);

      if (closestGap < lookAhead) {
        if (blockerIsWreck) {
          if (preventPileup) {
            // Smart pileup prevention: early emergency braking + hazard flashers + swerve lane change!
            t.hazardOn = closestGap < 55;
            if (closestGap < 20) desired = 0;
            else desired = Math.min(desired, Math.max(0, (closestGap - 16) * 0.42));

            if (t.laneChangeCooldown <= 0 && closestGap < 68) {
              const candidates = LANE_CENTERS_REL.filter((l) => Math.abs(l - t.targetLaneRel) > 1.5);
              for (const cand of candidates) {
                if (isLaneOpen(t, cand, 24, 14)) {
                  t.blinkerDir = cand > t.targetLaneRel ? 1 : -1;
                  t.targetLaneRel = cand;
                  t.laneChangeCooldown = 2.6;
                  break;
                }
              }
            }
          } else {
            // Pileup prevention OFF: aggressive/unaware traffic reacts too late, causing dramatic chain crashes!
            if (closestGap < 9) desired = Math.min(desired, blockerSpd + 4);
          }
        } else {
          // Normal IDM-style car following + overtaking lane change with blinker!
          const safeGap = 11 + curSpd * 0.65;
          if (closestGap < safeGap) {
            desired = Math.min(desired, Math.max(0, blockerSpd - (safeGap - closestGap) * 0.45));
          }
          if (t.laneChangeCooldown <= 0 && curSpd > blockerSpd + 2.5 && closestGap < 38) {
            const adj = LANE_CENTERS_REL.filter((l) => Math.abs(Math.abs(l - t.targetLaneRel) - 4.0) < 0.8);
            const sorted = adj.sort(() => Math.random() - 0.5);
            for (const cand of sorted) {
              if (isLaneOpen(t, cand, 26, 16)) {
                t.blinkerDir = cand > t.targetLaneRel ? 1 : -1;
                t.targetLaneRel = cand;
                t.laneChangeCooldown = 4.2 + Math.random() * 3;
                break;
              }
            }
          }
        }
      }

      // Smooth lateral lane-change glide
      const latErr = t.targetLaneRel - t.laneRel;
      if (Math.abs(latErr) > 0.08) {
        const latStep = Math.sign(latErr) * Math.min(Math.abs(latErr), dt * (blockerIsWreck && preventPileup ? 3.8 : 2.35));
        t.laneRel += latStep;
      } else {
        t.laneRel = t.targetLaneRel;
        if (!t.hazardOn) t.blinkerDir = 0;
      }

      const brakeRate = blockerIsWreck && preventPileup ? 7.8 : 2.4;
      t.braking = curSpd > desired + 2.2 || (blockerIsWreck && preventPileup && closestGap < 35);
      const newSpd = curSpd + (desired - curSpd) * (1 - Math.exp(-(curSpd > desired ? brakeRate : 1.75) * dt));
      t.trackS = wrapS(t.trackS + Math.max(0, newSpd) * dt, this.track.totalLength, this.track.closed);
      if (!this.track.closed && t.trackS >= this.track.totalLength - 12) {
        t.trackS = 10;
      }

      const nextPt = sampleTrackAt(this.track, t.trackS);
      t.x = nextPt.x + nextPt.nx * t.laneRel;
      t.z = nextPt.z + nextPt.nz * t.laneRel;
      t.y = trackOffsetY(nextPt, t.laneRel);
      t.pitch = Math.atan(nextPt.slope);
      t.bank = nextPt.bank;
      t.trackOffset = t.laneRel;
      t.trackIdx = Math.floor(t.trackS / this.track.step);
      t.steer = THREE.MathUtils.clamp(latErr * 0.08, -0.25, 0.25);
      t.yaw = nextPt.heading + THREE.MathUtils.clamp(-latErr * 0.055, -0.18, 0.18);
      t.vx = nextPt.tx * Math.max(0, newSpd);
      t.vz = nextPt.tz * Math.max(0, newSpd);
      t.wheelSpin += (Math.max(0, newSpd) * dt) / t.spec.wheelR;
    }
  }

  private stepPolice(dt: number) {
    const pol = this.police!;
    const dx = this.player.x - pol.x;
    const dz = this.player.z - pol.z;
    if (Math.hypot(dx, dz) > 160) {
      const ps = wrapS(this.player.trackS - 42, this.track.totalLength, this.track.closed);
      const pt = sampleTrackAt(this.track, ps);
      pol.x = pt.x;
      pol.z = pt.z;
      pol.yaw = pt.heading;
    }
    const desiredYaw = Math.atan2(-dx, -dz);
    pol.yaw = normalizeAngle(pol.yaw + normalizeAngle(desiredYaw - pol.yaw) * (1 - Math.exp(-4.5 * dt)));
    const fwdX = -Math.sin(pol.yaw);
    const fwdZ = -Math.cos(pol.yaw);
    const spd = Math.min(54, Math.hypot(this.player.vx, this.player.vz) + 12);
    pol.vx += (fwdX * spd - pol.vx) * (1 - Math.exp(-3.2 * dt));
    pol.vz += (fwdZ * spd - pol.vz) * (1 - Math.exp(-3.2 * dt));
    pol.x += pol.vx * dt;
    pol.z += pol.vz * dt;
    pol.wheelSpin += (spd * dt) / pol.spec.wheelR;
    this.resolveStaticCollisions(pol, false);
  }

  private resolveStaticCollisions(car: SimCar, isPlayer: boolean) {
    const corners = getCarCorners(car.x, car.z, car.yaw, car.spec.width * 0.5, car.spec.length * 0.5);
    const handleWallHit = (hitX: number, hitZ: number, nx: number, nz: number, pen: number) => {
      car.x += nx * pen;
      car.z += nz * pen;
      const res = computeStaticWallImpulse(
        {
          x: car.x,
          z: car.z,
          vx: car.vx,
          vz: car.vz,
          yaw: car.yaw,
          yawVel: car.yawVel,
          mass: car.mass,
          inertia: car.inertia,
          restitution: car.spec.restitution,
        },
        hitX,
        hitZ,
        nx,
        nz,
        0.36,
        0.16,
      );
      if (!res) return;
      car.vx += res.impBx / car.mass;
      car.vz += res.impBz / car.mass;
      car.yawVel += res.dYawVelB;
      if (res.tangentSpeed > 3.5) {
        this.spawnSparkBurst(hitX, 0.55, hitZ, nx, nz, 4);
        if (isPlayer) this.audio.playScrape(res.tangentSpeed / 25);
      }
      if (res.closingSpeed > 1.8) {
        this.applyDamageAndFeedback(car, hitX, hitZ, res.impBx, res.impBz, res.closingSpeed, isPlayer, res.dvB);
      }
    };

    for (let i = 0; i < corners.length; i++) {
      const c = corners[i];
      const proj = projectOntoTrack(this.track, c.x, c.z, car.trackIdx);
      const limit = proj.point.halfWidth - 0.16;
      if (proj.offset < -limit) {
        handleWallHit(c.x, c.z, proj.point.nx, proj.point.nz, -limit - proj.offset);
      } else if (proj.offset > limit) {
        handleWallHit(c.x, c.z, -proj.point.nx, -proj.point.nz, proj.offset - limit);
      }
    }
  }

  private resolveCarPair(a: SimCar, b: SimCar, involvesPlayer: boolean, isPoliceHit: boolean) {
    const contact = testOBBOverlap(
      a.x,
      a.z,
      a.yaw,
      a.spec.width,
      a.spec.length,
      b.x,
      b.z,
      b.yaw,
      b.spec.width,
      b.spec.length,
    );
    if (!contact) return;

    const totalMass = a.mass + b.mass;
    a.x -= contact.nx * contact.overlap * (b.mass / totalMass);
    a.z -= contact.nz * contact.overlap * (b.mass / totalMass);
    b.x += contact.nx * contact.overlap * (a.mass / totalMass);
    b.z += contact.nz * contact.overlap * (a.mass / totalMass);

    const res = computeCollisionImpulse(
      {
        x: a.x,
        z: a.z,
        vx: a.vx,
        vz: a.vz,
        yaw: a.yaw,
        yawVel: a.yawVel,
        mass: a.mass,
        inertia: a.inertia,
        restitution: a.spec.restitution,
      },
      {
        x: b.x,
        z: b.z,
        vx: b.vx,
        vz: b.vz,
        yaw: b.yaw,
        yawVel: b.yawVel,
        mass: b.mass,
        inertia: b.inertia,
        restitution: b.spec.restitution,
      },
      contact,
      0.42,
    );
    if (!res) return;

    a.vx += res.impAx / a.mass;
    a.vz += res.impAz / a.mass;
    a.yawVel += res.dYawVelA;
    b.vx += res.impBx / b.mass;
    b.vz += res.impBz / b.mass;
    b.yawVel += res.dYawVelB;

    if (!b.isPolice) b.aiPauseTimer = Math.max(b.aiPauseTimer, 2.2 + Math.min(4, res.closingSpeed * 0.14));
    if (!a.isPolice && !involvesPlayer) a.aiPauseTimer = Math.max(a.aiPauseTimer, 2.0);

    if (res.closingSpeed > 1.5 || res.tangentSpeed > 4.0) {
      this.spawnSparkBurst(contact.contactX, 0.72, contact.contactZ, contact.nx, contact.nz, involvesPlayer ? 12 : 4);
      this.applyDamageAndFeedback(a, contact.contactX, contact.contactZ, res.impAx, res.impAz, res.closingSpeed, involvesPlayer, res.dvA);
      this.applyDamageAndFeedback(b, contact.contactX, contact.contactZ, res.impBx, res.impBz, res.closingSpeed, false, res.dvB);
      if (isPoliceHit && res.closingSpeed > 5) this.showToast('パトカーと接触！');
    }
  }

  private applyDamageAndFeedback(
    car: SimCar,
    hitX: number,
    hitZ: number,
    impX: number,
    impZ: number,
    closingSpeed: number,
    isPlayer: boolean,
    dv: number,
  ) {
    const loc = worldToLocalHit(car.x, car.z, car.yaw, hitX, hitZ, impX, impZ);
    applySoftImpact(
      car.grid,
      car.spec,
      loc.localHitX,
      loc.localHitZ,
      loc.localImpX * 0.9,
      loc.localImpZ * 0.9,
      this.settings.stiffness,
    );
    car.dirtySoft = true;
    const dmg = computeGridDamage(car.grid, car.spec);
    const severity = Math.min(1, closingSpeed / 26);

    if (!car.frontBumperDetached && loc.localHitZ < -car.spec.length * 0.25 && closingSpeed > 11.5 && car.visual.frontBumper) {
      car.frontBumperDetached = true;
      this.detachPanel(car, car.visual.frontBumper);
    }
    if (!car.rearBumperDetached && loc.localHitZ > car.spec.length * 0.25 && closingSpeed > 13.0 && car.visual.rearBumper) {
      car.rearBumperDetached = true;
      this.detachPanel(car, car.visual.rearBumper);
    }
    if (!car.hoodDetached && loc.localHitZ < -car.spec.length * 0.1 && closingSpeed > 18.0 && car.visual.hoodPanel) {
      car.hoodDetached = true;
      this.detachPanel(car, car.visual.hoodPanel);
    }

    if (closingSpeed > 7.5) {
      for (let i = 0; i < (isPlayer ? 10 : 3); i++) {
        this.spawnParticle(hitX, 0.9, hitZ, (Math.random() - 0.5) * 10, 2.5 + Math.random() * 5, (Math.random() - 0.5) * 10, 0.08 + Math.random() * 0.06, 1.1, 'glass');
      }
    }

    if (isPlayer) {
      this.damage = Math.max(this.damage, dmg);
      this.cornerDamage = computeCornerDamage(car.grid, car.spec);
      const gForce = dv / 0.095 / 9.81;
      this.lastG = Math.round(gForce * 10) / 10;
      if (gForce > this.peakG) this.peakG = this.lastG;
      this.energyMj += (0.5 * car.mass * 1000 * dv * dv) / 1e6;
      this.crashCount++;
      this.trauma = Math.min(1, this.trauma + 0.28 + severity * 0.65);
      if (closingSpeed > 9.0) this.hitstopTimer = Math.min(0.058, 0.025 + severity * 0.032);
      this.audio.playCrash(severity, closingSpeed > 8.5);
      if (this.settings.mcb && closingSpeed > 7.5) this.mcbLatched = true;
      if (this.settings.airbag && !this.airbagDeployed && closingSpeed > 11.0) {
        this.airbagDeployed = true;
        car.visual.airbags.driver.visible = true;
        car.visual.airbags.passenger.visible = true;
        this.audio.playAirbagPop();
        this.showToast('SRS エアバッグ展開');
      }
      if (!this.settings.belt && !this.ejected && closingSpeed > 15.0) {
        this.ejected = true;
        car.visual.driverDummy.visible = false;
        this.setAlert('シートベルト未着用: 車外放出発生！', 3.0);
      }
    }
  }

  private detachPanel(car: SimCar, part: THREE.Group) {
    part.visible = false;
    const worldPos = new THREE.Vector3();
    part.getWorldPosition(worldPos);
    const clone = part.clone(true);
    clone.visible = true;
    clone.position.copy(worldPos);
    this.scene.add(clone);
    this.flyingParts.push({
      mesh: clone,
      x: worldPos.x,
      y: worldPos.y,
      z: worldPos.z,
      vx: car.vx * 0.7 + (Math.random() - 0.5) * 9,
      vy: 3.8 + Math.random() * 4.5,
      vz: car.vz * 0.7 + (Math.random() - 0.5) * 9,
      rx: clone.rotation.x,
      ry: car.yaw,
      rz: clone.rotation.z,
      vrx: (Math.random() - 0.5) * 9,
      vry: (Math.random() - 0.5) * 7,
      vrz: (Math.random() - 0.5) * 8,
      life: 10,
    });
  }

  private updateWorldProps(dt: number) {
    const p = this.player;
    this.world.tollBars.forEach((tb) => {
      const dist = Math.hypot(p.x - tb.worldX, p.z - tb.worldZ);
      if (!tb.broken && dist < 2.2) {
        const spd = Math.hypot(p.vx, p.vz);
        if (spd > 13.5) {
          tb.broken = true;
          tb.targetAngle = 1.45;
          this.audio.playCrash(0.22, false);
          this.showToast('ETC開閉バー突破！');
        } else {
          tb.targetAngle = 1.28;
        }
      } else if (!tb.broken && dist > 12) {
        tb.targetAngle = 0;
      }
      tb.angle += (tb.targetAngle - tb.angle) * (1 - Math.exp(-8 * dt));
      tb.pivot.rotation.z = tb.angle;
    });

    this.world.crashDrums.forEach((d) => {
      const dist = Math.hypot(p.x - d.x, p.z - d.z);
      if (dist < p.spec.width * 0.55 + 0.55) {
        const nx = (d.x - p.x) / Math.max(0.1, dist);
        const nz = (d.z - p.z) / Math.max(0.1, dist);
        const pSpd = Math.hypot(p.vx, p.vz);
        d.vx = p.vx * 0.9 + nx * (4 + pSpd * 0.4);
        d.vz = p.vz * 0.9 + nz * (4 + pSpd * 0.4);
        d.hit = true;
        d.spin = (Math.random() - 0.5) * 9;
        if (pSpd > 6) this.audio.playCrash(0.18, false);
      }
      if (d.hit) {
        d.x += d.vx * dt;
        d.z += d.vz * dt;
        d.vx *= Math.exp(-2.8 * dt);
        d.vz *= Math.exp(-2.8 * dt);
        d.mesh.position.set(d.x, 0.44, d.z);
        d.mesh.rotation.x += d.spin * dt * 0.25;
        d.mesh.rotation.z += d.spin * dt * 0.35;
      }
    });
  }

  private spawnSparkBurst(x: number, y: number, z: number, nx: number, nz: number, count: number) {
    for (let i = 0; i < count; i++) {
      this.spawnParticle(x, y + Math.random() * 0.3, z, nx * (3 + Math.random() * 8) + (Math.random() - 0.5) * 9, 1.5 + Math.random() * 4.2, nz * (3 + Math.random() * 8) + (Math.random() - 0.5) * 9, 0.16, 0.38 + Math.random() * 0.3, 'spark');
    }
  }

  private spawnParticle(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, maxLife: number, kind: Particle['kind']) {
    if (this.particles.length > 420) return;
    this.particles.push({ x, y, z, vx, vy, vz, size, life: 0, maxLife, kind });
  }

  private stampSkidMark(car: SimCar) {
    const idx = this.skidWriteIdx;
    this.skidWriteIdx = (this.skidWriteIdx + 1) % this.maxSkids;
    this.skidCount = Math.min(this.maxSkids, this.skidCount + 1);
    const hw = car.spec.width * car.spec.trackRatio * 0.5;
    const rearZ = car.spec.wheelBase * 0.5;
    const fwdX = -Math.sin(car.yaw);
    const fwdZ = -Math.cos(car.yaw);
    const rX = Math.cos(car.yaw);
    const rZ = -Math.sin(car.yaw);
    const side = this.skidWriteIdx % 2 === 0 ? -1 : 1;
    this.dummyObj.position.set(car.x - fwdX * rearZ + rX * hw * side, 0.025, car.z - fwdZ * rearZ + rZ * hw * side);
    this.dummyObj.rotation.set(0, car.yaw, 0);
    this.dummyObj.scale.set(1, 1, 1);
    this.dummyObj.updateMatrix();
    this.skidInst.setMatrixAt(idx, this.dummyObj.matrix);
    this.skidInst.count = this.skidCount;
    this.skidInst.instanceMatrix.needsUpdate = true;
  }

  private updateParticles(dt: number) {
    let si = 0;
    let gi = 0;
    let smi = 0;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life += dt;
      if (pt.life >= pt.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += pt.vz * dt;
      if (pt.kind === 'spark' || pt.kind === 'glass') {
        pt.vy -= 14.5 * dt;
        if (pt.y < 0.06) {
          pt.y = 0.06;
          pt.vy *= -0.35;
          pt.vx *= 0.72;
          pt.vz *= 0.72;
        }
      } else {
        pt.vx *= Math.exp(-1.5 * dt);
        pt.vz *= Math.exp(-1.5 * dt);
      }

      const t = pt.life / pt.maxLife;
      this.dummyObj.position.set(pt.x, pt.y, pt.z);
      if (pt.kind === 'spark' && si < this.maxSparks) {
        this.dummyObj.rotation.set(0, Math.atan2(pt.vx, pt.vz), 0);
        this.dummyObj.scale.set(0.45 * (1 - t), 0.45 * (1 - t), 1.4 * Math.max(0.2, 1 - t));
        this.dummyObj.updateMatrix();
        this.sparkInst.setMatrixAt(si++, this.dummyObj.matrix);
      } else if (pt.kind === 'glass' && gi < this.maxGlass) {
        this.dummyObj.rotation.set(pt.life * 8, pt.life * 6, 0);
        this.dummyObj.scale.setScalar(pt.size * 2.1);
        this.dummyObj.updateMatrix();
        this.glassInst.setMatrixAt(gi++, this.dummyObj.matrix);
      } else if ((pt.kind === 'smoke' || pt.kind === 'steam') && smi < this.maxSmoke) {
        this.dummyObj.rotation.set(0, 0, 0);
        this.dummyObj.scale.setScalar(pt.size * (1 + t * 2.2));
        this.dummyObj.updateMatrix();
        this.smokeInst.setMatrixAt(smi, this.dummyObj.matrix);
        this.tmpColor.setHex(pt.kind === 'smoke' ? 0x262d36 : 0xe2e8f0);
        this.smokeInst.setColorAt(smi, this.tmpColor);
        smi++;
      }
    }
    this.sparkInst.count = si;
    this.glassInst.count = gi;
    this.smokeInst.count = smi;
    this.sparkInst.instanceMatrix.needsUpdate = true;
    this.glassInst.instanceMatrix.needsUpdate = true;
    this.smokeInst.instanceMatrix.needsUpdate = true;
    if (this.smokeInst.instanceColor) this.smokeInst.instanceColor.needsUpdate = true;
  }

  private updateFlyingParts(dt: number) {
    for (let i = this.flyingParts.length - 1; i >= 0; i--) {
      const f = this.flyingParts[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.scene.remove(f.mesh);
        this.flyingParts.splice(i, 1);
        continue;
      }
      f.vy -= 12.5 * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      f.z += f.vz * dt;
      if (f.y < 0.18) {
        f.y = 0.18;
        f.vy *= -0.35;
        f.vx *= 0.78;
        f.vz *= 0.78;
        f.vrx *= 0.7;
        f.vry *= 0.7;
        f.vrz *= 0.7;
      }
      f.rx += f.vrx * dt;
      f.ry += f.vry * dt;
      f.rz += f.vrz * dt;
      f.mesh.position.set(f.x, f.y, f.z);
      f.mesh.rotation.set(f.rx, f.ry, f.rz);
    }
  }

  private syncBodyTransforms(car: SimCar, isPlayer = false) {
    const v = car.visual;
    v.root.position.set(car.x, car.y, car.z);
    v.root.rotation.order = 'YXZ';
    v.root.rotation.set(car.pitch, car.yaw, car.bank);
    v.bodyTilt.rotation.x = isPlayer ? this.suspPitch : 0;
    v.bodyTilt.rotation.z = isPlayer ? this.suspRoll : 0;

    v.wheels.forEach((w) => {
      w.spinGroup.rotation.x = -car.wheelSpin;
      const dmg = isPlayer
        ? w.isFront
          ? w.isLeft ? this.cornerDamage.fl : this.cornerDamage.fr
          : w.isLeft ? this.cornerDamage.rl : this.cornerDamage.rr
        : 0;
      w.group.rotation.set(0, (w.isFront ? car.steer : 0) + dmg * 0.18 * (w.isLeft ? 1 : -1), dmg * 0.24 * (w.isLeft ? -1 : 1));
    });

    const isNight = this.settings.timeOfDay === 'night';
    const isEve = this.settings.timeOfDay === 'evening';
    v.headlights.forEach((m) => (m.emissiveIntensity = isNight ? 3.8 : isEve ? 2.1 : 0.75));
    v.taillights.forEach((m) => (m.emissiveIntensity = isNight ? 2.4 : isEve ? 1.4 : 0.55));
    v.brakeLights.forEach((m) => (m.emissiveIntensity = car.braking ? 4.2 : 0.18));

    const flash = Math.floor(this.elapsedSec * 2.5) % 2 === 0;
    const hz = isPlayer ? this.mcbLatched || this.damage > 55 : car.hazardOn;
    const bL = hz || (!isPlayer && car.blinkerDir < 0);
    const bR = hz || (!isPlayer && car.blinkerDir > 0);
    v.blinkersLeft.forEach((m) => (m.emissiveIntensity = bL && flash ? 3.2 : 0));
    v.blinkersRight.forEach((m) => (m.emissiveIntensity = bR && flash ? 3.2 : 0));

    const sirenFlash = Math.floor(this.elapsedSec * 6.0) % 2 === 0;
    if (car.isPolice || (isPlayer && car.spec.key === 'ambulance' && this.settings.sirenOn)) {
      v.sirenRed.forEach((m) => (m.emissiveIntensity = sirenFlash ? 4.2 : 0.15));
      v.sirenBlue.forEach((m) => (m.emissiveIntensity = sirenFlash ? 0.15 : 4.2));
    }

    if (isPlayer) {
      v.steeringWheel.rotation.z = car.steer * 3.1;
      v.bsmLeftDot.emissiveIntensity = this.activeFlags.bsmLeft ? 2.6 : 0;
      v.bsmRightDot.emissiveIntensity = this.activeFlags.bsmRight ? 2.6 : 0;
      const wet = this.settings.roadSurface === 'wet';
      const wAng = wet ? Math.sin(this.elapsedSec * 5.0) * 0.55 + 0.55 : 0;
      v.wiperLeft.rotation.z = wAng;
      v.wiperRight.rotation.z = wAng;
      const inCockpit = this.settings.cameraMode === 'cockpit';
      v.deformableMeshes.forEach((m) => {
        m.mesh.visible = !inCockpit;
      });
      if (v.hoodPanel) v.hoodPanel.visible = !car.hoodDetached;
      v.driverDummy.visible = !this.ejected && !inCockpit;
    }
  }

  private updateCamera(dt: number) {
    const p = this.player;
    const fwdX = -Math.sin(p.yaw);
    const fwdZ = -Math.cos(p.yaw);
    const spdKmh = Math.hypot(p.vx, p.vz) * 3.6;

    const targetFov = this.settings.cameraMode === 'cockpit' ? 68 : 56 + Math.min(18, spdKmh * 0.065);
    this.camera.fov += (targetFov - this.camera.fov) * (dt > 0 ? 1 - Math.exp(-5 * dt) : 1);
    this.camera.updateProjectionMatrix();

    if (this.settings.cameraMode === 'cockpit') {
      const rX = Math.cos(p.yaw);
      const rZ = -Math.sin(p.yaw);
      const eyeFwd = p.spec.key === 'truck' || p.spec.key === 'bus' ? p.spec.length * 0.25 : p.spec.length * 0.02;
      const eyeY = p.y + p.spec.groundClearance + (p.spec.key === 'truck' || p.spec.key === 'bus' ? 2.15 : p.spec.height - 0.14);
      this.tmpVecA.set(p.x + rX * p.spec.width * 0.18 + fwdX * eyeFwd, eyeY, p.z + rZ * p.spec.width * 0.18 + fwdZ * eyeFwd);
      this.tmpVecB.set(this.tmpVecA.x + fwdX * 36, eyeY - 0.55 + Math.sin(p.pitch) * 34, this.tmpVecA.z + fwdZ * 36);
      this.camera.position.copy(this.tmpVecA);
      this.camera.lookAt(this.tmpVecB);
    } else if (this.settings.cameraMode === 'orbit') {
      const ox = Math.sin(this.orbitAngle) * Math.cos(this.orbitPitch) * this.orbitDist;
      const oy = Math.sin(this.orbitPitch) * this.orbitDist + 1.4;
      const oz = Math.cos(this.orbitAngle) * Math.cos(this.orbitPitch) * this.orbitDist;
      this.tmpVecA.set(p.x + ox, Math.max(p.y + 0.9, p.y + oy), p.z + oz);
      this.tmpVecB.set(p.x, p.y + p.spec.height * 0.55, p.z);
      this.camera.position.lerp(this.tmpVecA, dt > 0 ? 1 - Math.exp(-10 * dt) : 1);
      this.camera.lookAt(this.tmpVecB);
    } else {
      const dist = Math.max(7.2, p.spec.length * 1.48 + spdKmh * 0.015);
      const height = Math.max(2.8, p.spec.height * 1.18 + 1.15);
      this.tmpVecA.set(p.x - fwdX * dist, p.y + height - Math.sin(p.pitch) * 2.2, p.z - fwdZ * dist);
      this.tmpVecB.set(p.x + fwdX * 14, p.y + p.spec.height * 0.58 + 0.25 + Math.sin(p.pitch) * 8, p.z + fwdZ * 14);
      const damp = dt > 0 ? 1 - Math.exp(-9.5 * dt) : 1;
      this.camPos.lerp(this.tmpVecA, damp);
      this.camLook.lerp(this.tmpVecB, damp);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
    }

    if (this.trauma > 0.005) {
      const sh = this.trauma * this.trauma * 0.48;
      this.camera.position.x += Math.sin(this.shakeTime * 57) * sh;
      this.camera.position.y += Math.cos(this.shakeTime * 64) * sh * 0.7;
      this.camera.position.z += Math.sin(this.shakeTime * 49) * sh;
    }
  }

  private emitHud(force: boolean) {
    if (!force && this.disposed) return;
    const p = this.player;
    const speedKmh = Math.hypot(p.vx, p.vz) * 3.6;
    const gear = Math.max(1, Math.min(p.spec.gears, Math.ceil(speedKmh / (p.spec.topSpeedKmh / p.spec.gears))));
    const rpmRatio = Math.min(1, ((speedKmh / (p.spec.topSpeedKmh / p.spec.gears)) % 1) * 0.7 + 0.2);
    const laneName =
      p.trackOffset < -2 ? '第1走行車線 (左)' : p.trackOffset > 2 ? '追越車線 (右)' : '第2走行車線 (中央)';
    const absCurv = Math.abs(this.currentCurvature);
    const curveRadiusM = absCurv > 0.0005 ? Math.round(1 / absCurv) : 0;
    const tollDist = Math.abs(signedArcDelta(this.track.tollS, p.trackS, this.track.totalLength, this.track.closed));
    const zoneName =
      this.track.roadKind === 'local'
        ? absCurv > 0.0028
          ? `交差点カーブ R${curveRadiusM}m`
          : '市街地一般道'
        : tollDist < 65
          ? '本線料金所'
          : absCurv > 0.0024
            ? `急カーブ R${curveRadiusM}m`
            : '都市高速本線';

    const curTrackPt = sampleTrackAt(this.track, p.trackS);

    this.callbacks.onHud({
      phase: this.phase,
      speedKmh: Math.round(speedKmh),
      gear: speedKmh < 1 ? 0 : gear,
      rpm: Math.round(rpmRatio * p.spec.maxRpm),
      maxRpm: p.spec.maxRpm,
      damage: Math.round(this.damage),
      peakG: this.peakG,
      lastG: this.lastG,
      energyMj: Math.round(this.energyMj * 100) / 100,
      tollCount: this.tollCount,
      tollFee: this.tollFee,
      laneName,
      distanceM: Math.round(this.distanceM),
      zoneName,
      fps: this.currentFps,
      targetFps: this.settings.targetFps,
      resolution: this.settings.resolution,
      alertText: this.alertTimer > 0 ? this.alertText : '',
      toastText: this.toastTimer > 0 ? this.toastText : '',
      airbagDeployed: this.airbagDeployed,
      ejected: this.ejected,
      mcbLatched: this.mcbLatched,
      frontBumperDetached: p.frontBumperDetached,
      rearBumperDetached: p.rearBumperDetached,
      hoodDetached: p.hoodDetached,
      activeFlags: { ...this.activeFlags },
      cornerDamage: { ...this.cornerDamage },
      playerX: p.x,
      playerY: p.y,
      playerZ: p.z,
      playerYaw: p.yaw,
      elevationM: Math.round(curTrackPt.y * 10) / 10,
      slopePct: Math.round(curTrackPt.slope * 1000) / 10,
      crashCount: this.crashCount,
      maxSpeedKmh: Math.round(this.maxSpeedKmh),
      courseName: this.track.name,
      courseLengthKm: Math.round((this.track.totalLength / 1000) * 10) / 10,
      courseSource: this.track.source,
      courseKind: this.track.roadKind,
      courseClosed: this.track.closed,
      lapCount: this.lapCount,
      trafficActive: this.traffic.length,
      curveRadiusM,
      elevationSpanM: Math.round(this.track.maxY - this.track.minY),
    });

    this.callbacks.onMinimap({
      playerX: p.x,
      playerZ: p.z,
      playerYaw: p.yaw,
      traffic: this.traffic.map((t) => ({ x: t.x, z: t.z, isHazard: t.hazardOn || t.crashed })),
      policeActive: this.police !== null,
      policeX: this.police ? this.police.x : 0,
      policeZ: this.police ? this.police.z : 0,
      trackPoints: this.cachedMinimapOutline,
      trackClosed: this.track.closed,
      bounds: this.track.bounds,
      minY: this.track.minY,
      maxY: this.track.maxY,
    });
  }
}
