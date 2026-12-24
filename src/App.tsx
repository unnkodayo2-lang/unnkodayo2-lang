import { useCallback, useEffect, useRef, useState } from 'react';
import { ControlDock } from './components/ControlDock';
import { Hud } from './components/Hud';
import { WarningIconSvg } from './components/Icons';
import { MapsPanel } from './components/MapsPanel';
import { PauseModal } from './components/PauseModal';
import { TitleScreen } from './components/TitleScreen';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { DEFAULT_SETTINGS } from './sim/constants';
import { CrashSimulatorEngine } from './sim/engine';
import type { TrackData } from './sim/track';
import type {
  CameraModeKey,
  GamePhase,
  HudSnapshot,
  MinimapSnapshot,
  SafetyKey,
  SimSettings,
  TimeOfDayKey,
  TouchInputState,
} from './sim/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  speedKmh: 0,
  gear: 0,
  rpm: 0,
  maxRpm: 6800,
  damage: 0,
  peakG: 0,
  lastG: 0,
  energyMj: 0,
  tollCount: 0,
  tollFee: 0,
  laneName: '第2走行車線 (中央)',
  distanceM: 0,
  zoneName: '本線料金所',
  fps: 60,
  alertText: '',
  toastText: '',
  airbagDeployed: false,
  ejected: false,
  mcbLatched: false,
  frontBumperDetached: false,
  rearBumperDetached: false,
  hoodDetached: false,
  activeFlags: {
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
  },
  cornerDamage: { fl: 0, fr: 0, rl: 0, rr: 0 },
  playerX: 0,
  playerZ: 0,
  playerYaw: 0,
  crashCount: 0,
  maxSpeedKmh: 0,
  courseName: '東京環状ループ (高架)',
  courseLengthKm: 3.4,
  courseSource: 'builtin',
  courseKind: 'expressway',
  courseClosed: true,
  lapCount: 1,
  trafficActive: 56,
  curveRadiusM: 0,
  targetFps: 60,
  resolution: '2k',
  playerY: 0,
  elevationM: 0,
  slopePct: 0,
  elevationSpanM: 22,
};

const INITIAL_MINIMAP: MinimapSnapshot = {
  playerX: 0,
  playerZ: 0,
  playerYaw: 0,
  traffic: [],
  policeActive: false,
  policeX: 0,
  policeZ: 0,
  trackPoints: [],
  trackClosed: true,
  minY: 0,
  maxY: 22,
  bounds: { minX: -500, maxX: 500, minZ: -650, maxZ: 650 },
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CrashSimulatorEngine | null>(null);
  const isOnline = useOnlineStatus();

  const [phase, setPhase] = useState<GamePhase>('title');
  const [settings, setSettings] = useState<SimSettings>(DEFAULT_SETTINGS);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [minimap, setMinimap] = useState<MinimapSnapshot>(INITIAL_MINIMAP);
  const [dockOpen, setDockOpen] = useState(false);
  const [mapsOpen, setMapsOpen] = useState(false);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  // Listen for Demo Key Google Maps quota errors
  useEffect(() => {
    const onQuota = () => setQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  // Mount Three.js simulation engine once on isolated container
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    document.body.dataset.state = 'title';

    const engine = new CrashSimulatorEngine(el, DEFAULT_SETTINGS, {
      onHud: (snap) => setHud(snap),
      onMinimap: (mm) => setMinimap(mm),
      onPhaseChange: (p) => setPhase(p),
    });
    engineRef.current = engine;

    // Support ?autostart=1 for automated checks & deep links
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.start();
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Sync React settings updates down into engine
  useEffect(() => {
    engineRef.current?.updateSettings(settings);
  }, [settings]);

  // Global hotkeys (Enter/Space to start, P/Esc to pause, H to toggle dock)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (phase === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        engineRef.current?.start();
        return;
      }
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (mapsOpen && e.code === 'Escape') {
          setMapsOpen(false);
          return;
        }
        if (phase === 'playing') engineRef.current?.pause();
        else if (phase === 'paused') engineRef.current?.resume();
        return;
      }
      if (e.code === 'KeyH' && phase === 'playing') {
        setDockOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, mapsOpen]);

  const updateSettings = useCallback((partial: Partial<SimSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  }, []);

  const handleToggleSafety = useCallback((key: SafetyKey) => {
    setSettings((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleCycleCamera = useCallback(() => {
    const order: CameraModeKey[] = ['follow', 'cockpit', 'orbit'];
    setSettings((prev) => {
      const idx = order.indexOf(prev.cameraMode);
      return { ...prev, cameraMode: order[(idx + 1) % order.length] };
    });
  }, []);

  const handleCycleTime = useCallback(() => {
    const order: TimeOfDayKey[] = ['day', 'evening', 'night'];
    setSettings((prev) => {
      const idx = order.indexOf(prev.timeOfDay);
      return { ...prev, timeOfDay: order[(idx + 1) % order.length] };
    });
  }, []);

  const handleTouchChange = useCallback((partial: Partial<TouchInputState>) => {
    engineRef.current?.setTouchInput(partial);
  }, []);

  const handleLoadTrack = useCallback(
    (track: TrackData) => {
      engineRef.current?.loadTrack(track);
      setMapsOpen(false);
      if (phase === 'title') {
        engineRef.current?.start();
      }
    },
    [phase],
  );

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950 font-sans">
      {/* Unobstructed full-bleed 3D WebGL viewport */}
      <div ref={mountRef} className="w-full h-full" />

      {/* Top-level Demo Key Google Maps Quota Warning Banner */}
      {quotaExceeded && (
        <div
          role="alert"
          className="fixed top-2 left-1/2 -translate-x-1/2 z-50 max-w-[94vw] px-4 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold shadow-lg flex items-center gap-2 border border-amber-200"
        >
          <WarningIconSvg className="w-4 h-4 shrink-0" />
          <span>
            Google Maps APIの利用上限に達しました。オーナーの方は{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-black"
            >
              開発者ガイド
            </a>{' '}
            をご確認ください。
          </span>
        </div>
      )}

      {/* Subtle Offline Indicator (zero pulsing dots) */}
      {!isOnline && (
        <div
          role="status"
          className="fixed bottom-3 left-1/2 -translate-x-1/2 z-40 px-3 py-1 rounded-md bg-slate-900 border border-amber-400/60 text-amber-200 text-[11px] font-bold flex items-center gap-1.5 shadow-md pointer-events-none"
        >
          <WarningIconSvg className="w-3.5 h-3.5 shrink-0" />
          <span>オフライン動作中（標準コースでプレイ可能）</span>
        </div>
      )}

      {phase === 'title' && (
        <TitleScreen
          onStart={() => engineRef.current?.start()}
          onOpenMaps={() => setMapsOpen(true)}
        />
      )}

      {phase === 'playing' && (
        <>
          <Hud
            snap={hud}
            minimap={minimap}
            settings={settings}
            mapsOpen={mapsOpen}
            onToggleSafety={handleToggleSafety}
            onCycleCamera={handleCycleCamera}
            onCycleTime={handleCycleTime}
            onToggleMute={() => updateSettings({ muted: !settings.muted })}
            onToggleMaps={() => setMapsOpen((v) => !v)}
            onReset={() => engineRef.current?.repairAndReset()}
            onPause={() => engineRef.current?.pause()}
            onTouchChange={handleTouchChange}
          />
          <ControlDock
            open={dockOpen}
            settings={settings}
            onToggleOpen={() => setDockOpen((v) => !v)}
            onChange={updateSettings}
            onWarp={(t) => engineRef.current?.warpTo(t)}
            onSelectCourse={(k) => engineRef.current?.loadBuiltinCourse(k)}
            onOpenMaps={() => setMapsOpen(true)}
            onReset={() => engineRef.current?.repairAndReset()}
          />
        </>
      )}

      {phase === 'paused' && (
        <PauseModal
          onResume={() => engineRef.current?.resume()}
          onRestart={() => {
            engineRef.current?.repairAndReset();
            engineRef.current?.resume();
          }}
          onTitle={() => engineRef.current?.returnToTitle()}
        />
      )}

      {mapsOpen && (
        <MapsPanel
          onClose={() => setMapsOpen(false)}
          onLoadTrack={handleLoadTrack}
        />
      )}
    </div>
  );
}
