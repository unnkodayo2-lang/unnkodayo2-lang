export type VehicleKey =
  | 'sedan'
  | 'keitruck'
  | 'sports'
  | 'suv'
  | 'ambulance'
  | 'truck'
  | 'bus';

export type RoadSurfaceKey = 'dry' | 'wet' | 'ice';
export type TimeOfDayKey = 'day' | 'evening' | 'night';
export type CameraModeKey = 'follow' | 'cockpit' | 'orbit';
export type GraphicsQualityKey = 'low' | 'medium' | 'high' | 'ultra';
export type GamePhase = 'title' | 'playing' | 'paused';

export type SafetyKey =
  | 'aeb'
  | 'abs'
  | 'esc'
  | 'lka'
  | 'acc'
  | 'bsm'
  | 'mcb'
  | 'belt'
  | 'airbag'
  | 'policeChase';

export interface VehicleSpec {
  key: VehicleKey;
  name: string;
  cls: string;
  tollFee: number;
  mass: number; // metric tons
  baseAccel: number; // m/s^2
  topSpeedKmh: number;
  gears: number;
  maxRpm: number;
  length: number; // m
  width: number; // m
  height: number; // m
  wheelBase: number; // m
  wheelR: number; // m
  trackRatio: number;
  groundClearance: number;
  color: number;
  accentColor: number;
  hex: string;
  doubleRear: boolean;
  restitution: number;
}

export interface SoftNode {
  ox: number;
  oz: number;
  rx: number; // plastically deformed rest position
  rz: number;
  x: number; // live spring position
  z: number;
  vx: number;
  vz: number;
  buckle: number; // upward panel buckle
  stress: number; // 0..1 crease/scuff intensity
}

export interface CornerDamage {
  fl: number;
  fr: number;
  rl: number;
  rr: number;
}

export interface SimSettings {
  vehicleKey: VehicleKey;
  power: number;
  targetSpeedKmh: number;
  stiffness: number;
  timeScale: number;
  trafficCount: number;
  roadSurface: RoadSurfaceKey;
  timeOfDay: TimeOfDayKey;
  mode3d: boolean;
  cameraMode: CameraModeKey;
  graphicsQuality: GraphicsQualityKey;
  targetFps: number;
  autoCruise: boolean;
  sirenOn: boolean;
  muted: boolean;
  aeb: boolean;
  abs: boolean;
  esc: boolean;
  lka: boolean;
  acc: boolean;
  bsm: boolean;
  mcb: boolean;
  belt: boolean;
  airbag: boolean;
  policeChase: boolean;
}

export interface ActiveSafetyFlags {
  aeb: boolean;
  aebWarn: boolean;
  abs: boolean;
  esc: boolean;
  lka: boolean;
  acc: boolean;
  bsmLeft: boolean;
  bsmRight: boolean;
  mcb: boolean;
  hazard: boolean;
  braking: boolean;
  steerDir: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  speedKmh: number;
  gear: number;
  rpm: number;
  maxRpm: number;
  damage: number;
  peakG: number;
  lastG: number;
  energyMj: number;
  tollCount: number;
  tollFee: number;
  laneName: string;
  distanceM: number;
  zoneName: string;
  fps: number;
  alertText: string;
  toastText: string;
  airbagDeployed: boolean;
  ejected: boolean;
  mcbLatched: boolean;
  frontBumperDetached: boolean;
  rearBumperDetached: boolean;
  hoodDetached: boolean;
  activeFlags: ActiveSafetyFlags;
  cornerDamage: CornerDamage;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  crashCount: number;
  maxSpeedKmh: number;
  courseName: string;
  courseLengthKm: number;
  courseSource: 'builtin' | 'google_maps';
  courseClosed: boolean;
  lapCount: number;
  trafficActive: number;
  curveRadiusM: number;
}

export interface MinimapEntity {
  x: number;
  z: number;
  isPolice?: boolean;
}

export interface MinimapSnapshot {
  playerX: number;
  playerZ: number;
  playerYaw: number;
  traffic: MinimapEntity[];
  policeActive: boolean;
  policeX: number;
  policeZ: number;
  trackPoints: Array<{ x: number; z: number }>;
  trackClosed: boolean;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export interface TouchInputState {
  left: boolean;
  right: boolean;
  gas: boolean;
  brake: boolean;
}
