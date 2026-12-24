import type { RoadSurfaceKey, SimSettings, VehicleKey, VehicleSpec } from './types';

export const LOOP_LEN = 2400; // Express loop length (m)
export const LANE_W = 4.0;
export const MAIN_LANES = 3;
export const MAIN_HALF_W = (MAIN_LANES * LANE_W) / 2 + 1.4; // 7.4m including shoulder
export const TOLL_Z = 0;
export const JCT_START_Z = -360;
export const JCT_END_Z = -960;
export const MAX_SPEED_MS = 140; // ~504 km/h ceiling at 12x power

export const LANE_CENTERS_REL = [-4.0, 0.0, 4.0] as const;

export interface TollLaneDef {
  idx: number;
  x: number;
  type: 'etc' | 'gen';
  label: string;
}

export const TOLL_LANES: readonly TollLaneDef[] = [
  { idx: 0, x: -4.0, type: 'etc', label: 'ETC専用 1' },
  { idx: 1, x: 0.0, type: 'etc', label: 'ETC専用 2' },
  { idx: 2, x: 4.0, type: 'etc', label: 'ETC専用 3' },
  { idx: 3, x: 8.0, type: 'gen', label: '一般 4' },
  { idx: 4, x: 12.0, type: 'gen', label: '一般 5' },
] as const;

export const TOLL_ISLANDS_X: readonly number[] = [-6.4, -2.0, 2.0, 6.0, 10.0, 14.3] as const;

export const VEHICLE_ORDER: readonly VehicleKey[] = [
  'sedan',
  'keitruck',
  'sports',
  'suv',
  'ambulance',
  'truck',
  'bus',
] as const;

export const VEHICLE_SPECS: Record<VehicleKey, VehicleSpec> = {
  sedan: {
    key: 'sedan',
    name: 'セダン',
    cls: '普通車',
    tollFee: 510,
    mass: 1.42,
    baseAccel: 5.0,
    topSpeedKmh: 235,
    gears: 6,
    maxRpm: 6800,
    length: 4.56,
    width: 1.84,
    height: 1.44,
    wheelBase: 2.72,
    wheelR: 0.33,
    trackRatio: 0.87,
    groundClearance: 0.16,
    color: 0xd8dee6,
    accentColor: 0x334155,
    hex: '#d8dee6',
    doubleRear: false,
    restitution: 0.22,
  },
  keitruck: {
    key: 'keitruck',
    name: '軽トラック',
    cls: '軽自動車',
    tollFee: 410,
    mass: 0.76,
    baseAccel: 3.8,
    topSpeedKmh: 155,
    gears: 5,
    maxRpm: 6600,
    length: 3.4,
    width: 1.48,
    height: 1.76,
    wheelBase: 2.26,
    wheelR: 0.28,
    trackRatio: 0.86,
    groundClearance: 0.18,
    color: 0xe6e8eb,
    accentColor: 0x475569,
    hex: '#e6e8eb',
    doubleRear: false,
    restitution: 0.26,
  },
  sports: {
    key: 'sports',
    name: 'スポーツカー',
    cls: '普通車',
    tollFee: 510,
    mass: 1.32,
    baseAccel: 7.4,
    topSpeedKmh: 305,
    gears: 7,
    maxRpm: 8500,
    length: 4.48,
    width: 1.96,
    height: 1.24,
    wheelBase: 2.66,
    wheelR: 0.34,
    trackRatio: 0.89,
    groundClearance: 0.13,
    color: 0xc8252b,
    accentColor: 0x111827,
    hex: '#ef4444',
    doubleRear: false,
    restitution: 0.2,
  },
  suv: {
    key: 'suv',
    name: '大型SUV',
    cls: '普通車',
    tollFee: 510,
    mass: 2.32,
    baseAccel: 4.5,
    topSpeedKmh: 215,
    gears: 8,
    maxRpm: 6200,
    length: 4.92,
    width: 1.98,
    height: 1.84,
    wheelBase: 2.88,
    wheelR: 0.41,
    trackRatio: 0.88,
    groundClearance: 0.24,
    color: 0x1a5653,
    accentColor: 0x1f2937,
    hex: '#14b8a6',
    doubleRear: false,
    restitution: 0.21,
  },
  ambulance: {
    key: 'ambulance',
    name: '救急車',
    cls: '中型車',
    tollFee: 610,
    mass: 3.2,
    baseAccel: 4.0,
    topSpeedKmh: 190,
    gears: 6,
    maxRpm: 5800,
    length: 5.58,
    width: 2.04,
    height: 2.48,
    wheelBase: 3.26,
    wheelR: 0.38,
    trackRatio: 0.86,
    groundClearance: 0.2,
    color: 0xf1f5f9,
    accentColor: 0xdc2626,
    hex: '#f1f5f9',
    doubleRear: false,
    restitution: 0.18,
  },
  truck: {
    key: 'truck',
    name: '大型トラック',
    cls: '大型車',
    tollFee: 840,
    mass: 9.8,
    baseAccel: 2.5,
    topSpeedKmh: 145,
    gears: 10,
    maxRpm: 2600,
    length: 9.4,
    width: 2.46,
    height: 3.35,
    wheelBase: 5.8,
    wheelR: 0.5,
    trackRatio: 0.86,
    groundClearance: 0.28,
    color: 0x1d5f8a,
    accentColor: 0xe2e8f0,
    hex: '#38bdf8',
    doubleRear: true,
    restitution: 0.15,
  },
  bus: {
    key: 'bus',
    name: '大型観光バス',
    cls: '特大車',
    tollFee: 1400,
    mass: 12.6,
    baseAccel: 2.25,
    topSpeedKmh: 140,
    gears: 8,
    maxRpm: 2500,
    length: 11.2,
    width: 2.5,
    height: 3.48,
    wheelBase: 6.4,
    wheelR: 0.5,
    trackRatio: 0.86,
    groundClearance: 0.26,
    color: 0xc27b20,
    accentColor: 0xf8fafc,
    hex: '#f59e0b',
    doubleRear: true,
    restitution: 0.14,
  },
};

export const TRAFFIC_COLORS: readonly number[] = [
  0xd8dde4, // pearl white
  0x7d8794, // silver metallic
  0x262d38, // obsidian gray
  0x1d3b6e, // deep navy
  0x8a1e24, // dark crimson
  0x1f4d3d, // forest metallic
  0x6b563c, // bronze gray
  0x465162, // slate metallic
  0x3b3556, // twilight indigo
] as const;

export const ROAD_SURFACES: Record<
  RoadSurfaceKey,
  { name: string; mu: number; roughness: number; metalness: number }
> = {
  dry: { name: '乾燥', mu: 1.05, roughness: 0.88, metalness: 0.04 },
  wet: { name: '濡れ', mu: 0.66, roughness: 0.26, metalness: 0.22 },
  ice: { name: 'アイスバーン', mu: 0.22, roughness: 0.18, metalness: 0.34 },
};

export const RESOLUTION_OPTIONS: ReadonlyArray<{ key: '1k' | '2k' | '4k' | '8k'; label: string; width: number; height: number }> = [
  { key: '1k', label: '1K', width: 1280, height: 720 },
  { key: '2k', label: '2K', width: 2560, height: 1440 },
  { key: '4k', label: '4K', width: 3840, height: 2160 },
  { key: '8k', label: '8K', width: 7680, height: 4320 },
] as const;

export const FPS_LIMIT_OPTIONS: ReadonlyArray<{ value: 24 | 30 | 60 | 120 | 240 | 0; label: string }> = [
  { value: 24, label: '24' },
  { value: 30, label: '30' },
  { value: 60, label: '60' },
  { value: 120, label: '120' },
  { value: 240, label: '240' },
  { value: 0, label: '無制限' },
] as const;

export const DEFAULT_SETTINGS: SimSettings = {
  vehicleKey: 'sedan',
  power: 1.0,
  targetSpeedKmh: 120,
  stiffness: 0.72,
  timeScale: 1.0,
  trafficCount: 56,
  roadSurface: 'dry',
  timeOfDay: 'day',
  mode3d: true,
  cameraMode: 'follow',
  graphicsQuality: 'high',
  resolution: '2k',
  targetFps: 60,
  autoCruise: false,
  sirenOn: false,
  muted: false,
  aeb: true,
  abs: true,
  esc: true,
  lka: true,
  acc: true,
  bsm: true,
  mcb: true,
  pileupPrevention: true,
  belt: true,
  airbag: true,
  policeChase: false,
};
