import { useEffect, useRef } from 'react';
import type {
  CameraModeKey,
  HudSnapshot,
  MinimapSnapshot,
  SafetyKey,
  SimSettings,
  TouchInputState,
} from '../sim/types';
import {
  ArrowIconSvg,
  BrandLogoSvg,
  CameraIconSvg,
  MapPinIconSvg,
  PauseIconSvg,
  ResetIconSvg,
  ShieldIconSvg,
  SunMoonIconSvg,
  VolumeIconSvg,
  WarningIconSvg,
} from './Icons';
import { PWAInstallButton } from './PWAInstallButton';

interface HudProps {
  snap: HudSnapshot;
  minimap: MinimapSnapshot;
  settings: SimSettings;
  mapsOpen: boolean;
  onToggleSafety: (key: SafetyKey) => void;
  onCycleCamera: () => void;
  onCycleTime: () => void;
  onToggleMute: () => void;
  onToggleMaps: () => void;
  onReset: () => void;
  onPause: () => void;
  onTouchChange: (partial: Partial<TouchInputState>) => void;
}

const SAFETY_BTNS: Array<{ key: SafetyKey; label: string }> = [
  { key: 'aeb', label: 'AEB' },
  { key: 'abs', label: 'ABS' },
  { key: 'esc', label: 'ESC' },
  { key: 'lka', label: 'LKA' },
  { key: 'acc', label: 'ACC' },
  { key: 'bsm', label: 'BSM' },
  { key: 'mcb', label: 'MCB' },
  { key: 'belt', label: 'BELT' },
  { key: 'airbag', label: 'SRS' },
  { key: 'policeChase', label: '追跡' },
];

const CAM_LABELS: Record<CameraModeKey, string> = {
  follow: '追従',
  cockpit: '車内',
  orbit: '自由',
};

export function Hud({
  snap,
  minimap,
  settings,
  mapsOpen,
  onToggleSafety,
  onCycleCamera,
  onCycleTime,
  onToggleMute,
  onToggleMaps,
  onReset,
  onPause,
  onTouchChange,
}: HudProps) {
  const miniCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = miniCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle deep navy motorsport map background
    ctx.fillStyle = 'rgba(7, 12, 22, 0.94)';
    ctx.fillRect(0, 0, w, h);

    // Faint grid hairlines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let g = 1; g < 4; g++) {
      ctx.beginPath();
      ctx.moveTo((w * g) / 4, 0);
      ctx.lineTo((w * g) / 4, h);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, (h * g) / 4);
      ctx.lineTo(w, (h * g) / 4);
      ctx.stroke();
    }

    const { bounds, trackPoints, trackClosed } = minimap;
    const spanX = Math.max(80, bounds.maxX - bounds.minX);
    const spanZ = Math.max(80, bounds.maxZ - bounds.minZ);
    const pad = 16;
    const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
    const cx = (bounds.minX + bounds.maxX) * 0.5;
    const cz = (bounds.minZ + bounds.maxZ) * 0.5;
    const toX = (x: number) => w * 0.5 + (x - cx) * scale;
    const toY = (z: number) => h * 0.5 + (z - cz) * scale;

    if (trackPoints.length > 1) {
      // Outer viaduct silhouette
      ctx.strokeStyle = 'rgba(100, 116, 139, 0.5)';
      ctx.lineWidth = 6.5;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      trackPoints.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(toX(p.x), toY(p.z));
        else ctx.lineTo(toX(p.x), toY(p.z));
      });
      if (trackClosed) ctx.closePath();
      ctx.stroke();

      // Inner luminous centerline
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      trackPoints.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(toX(p.x), toY(p.z));
        else ctx.lineTo(toX(p.x), toY(p.z));
      });
      if (trackClosed) ctx.closePath();
      ctx.stroke();
    }

    // Traffic dots
    ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
    for (let i = 0; i < minimap.traffic.length; i++) {
      const t = minimap.traffic[i];
      ctx.fillRect(toX(t.x) - 1.25, toY(t.z) - 1.25, 2.5, 2.5);
    }

    // Police indicator
    if (minimap.policeActive) {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(toX(minimap.policeX), toY(minimap.policeZ), 3.4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Rotated player directional chevron
    const px = toX(minimap.playerX);
    const py = toY(minimap.playerZ);
    // Engine forward vector is (-sin(yaw), -cos(yaw)); map screen +Y is +Z, so angle from (0,-1) is -yaw
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(-minimap.playerYaw);
    ctx.fillStyle = '#38bdf8';
    ctx.strokeStyle = '#070c16';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(-4.4, 4.4);
    ctx.lineTo(0, 2.2);
    ctx.lineTo(4.4, 4.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [minimap]);

  const rpmRatio = Math.min(1, snap.rpm / Math.max(1, snap.maxRpm));
  const arcLen = 188.5;
  const arcOffset = arcLen * (1 - rpmRatio);
  const dmgColor =
    snap.damage > 60 ? 'text-red-400' : snap.damage > 25 ? 'text-amber-300' : 'text-emerald-300';

  return (
    <div
      className="fixed inset-0 z-20 pointer-events-none select-none flex flex-col justify-between"
      style={{
        paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
      }}
    >
      {/* Top Bar */}
      <div className="flex items-start justify-between gap-2.5">
        {/* Top-left course & lane readout */}
        <div className="hud-surface-strong rounded-lg px-3 py-2 flex items-center gap-2.5 border border-slate-600/45 max-w-[270px]">
          <BrandLogoSvg className="w-5 h-5 shrink-0" />
          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-100 truncate">
                {snap.courseName}
              </span>
              {snap.courseSource === 'google_maps' && (
                <span className="text-[9px] font-mono px-1 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-400/40 shrink-0">
                  実道路
                </span>
              )}
            </div>
            <div className="flex items-center gap-2 text-[10px] font-mono text-slate-400 tabular-nums mt-0.5">
              <span className="text-sky-300">{snap.courseLengthKm.toFixed(1)}km</span>
              {snap.courseClosed && <span>LAP {snap.lapCount}</span>}
              {snap.curveRadiusM > 0 && snap.curveRadiusM < 450 && (
                <span className="text-amber-300">R{snap.curveRadiusM}</span>
              )}
              <span className="truncate text-slate-300/80 hidden sm:inline">{snap.zoneName}</span>
            </div>
          </div>
        </div>

        {/* Top-center active safety toggles */}
        <div className="hidden xl:flex items-center gap-0.5 hud-surface rounded-lg px-1.5 py-1 border border-slate-600/35 pointer-events-auto">
          <ShieldIconSvg className="w-3.5 h-3.5 text-slate-400 ml-1 mr-1" />
          {SAFETY_BTNS.map(({ key, label }) => {
            const on = Boolean(settings[key]);
            const triggered =
              (key === 'aeb' && snap.activeFlags.aeb) ||
              (key === 'abs' && snap.activeFlags.abs) ||
              (key === 'esc' && snap.activeFlags.esc) ||
              (key === 'lka' && snap.activeFlags.lka) ||
              (key === 'acc' && snap.activeFlags.acc) ||
              (key === 'mcb' && snap.mcbLatched);
            return (
              <button
                key={key}
                type="button"
                onClick={() => onToggleSafety(key)}
                className={`px-2 py-1 rounded text-[10px] font-mono font-bold tracking-tight transition cursor-pointer ${
                  triggered
                    ? 'bg-red-600 text-white border border-red-300'
                    : on
                      ? key === 'policeChase'
                        ? 'bg-red-500/85 text-white border border-red-300/60'
                        : 'bg-sky-500/20 text-sky-200 border border-sky-400/45 hover:bg-sky-500/30'
                      : 'bg-slate-900/70 text-slate-500 border border-slate-700/50 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        {/* Top-right utility buttons */}
        <div className="flex items-center gap-1.5 pointer-events-auto">
          <PWAInstallButton compact />
          <button
            type="button"
            onClick={onToggleMaps}
            title="実道路3Dコース読込"
            className={`hud-surface-strong rounded-lg px-2.5 py-2 flex items-center gap-1.5 text-xs font-bold border transition cursor-pointer ${
              mapsOpen
                ? 'bg-sky-500/30 border-sky-400 text-sky-100'
                : 'border-slate-600/45 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <MapPinIconSvg className="w-4 h-4 text-sky-300" />
            <span className="hidden sm:inline">実道路コース</span>
          </button>
          <button
            type="button"
            onClick={onCycleCamera}
            title="視点切替"
            className="hud-surface-strong rounded-lg px-2.5 py-2 flex items-center gap-1.5 text-xs font-bold text-slate-200 hover:bg-slate-800 border border-slate-600/45 transition cursor-pointer"
          >
            <CameraIconSvg className="w-4 h-4" />
            <span className="hidden sm:inline">{CAM_LABELS[settings.cameraMode]}</span>
          </button>
          <button
            type="button"
            onClick={onCycleTime}
            title="時間帯切替"
            className="hud-surface-strong rounded-lg p-2 text-slate-200 hover:bg-slate-800 border border-slate-600/45 transition cursor-pointer"
          >
            <SunMoonIconSvg mode={settings.timeOfDay} />
          </button>
          <button
            type="button"
            onClick={onToggleMute}
            title="消音切替"
            className={`hud-surface-strong rounded-lg p-2 border transition cursor-pointer ${
              settings.muted
                ? 'border-amber-500/60 text-amber-300'
                : 'border-slate-600/45 text-slate-200 hover:bg-slate-800'
            }`}
          >
            <VolumeIconSvg muted={settings.muted} />
          </button>
          <button
            type="button"
            onClick={onReset}
            title="車体修復・リセット (R)"
            className="hud-surface-strong rounded-lg p-2 text-slate-200 hover:bg-slate-800 border border-slate-600/45 transition cursor-pointer"
          >
            <ResetIconSvg />
          </button>
          <button
            type="button"
            onClick={onPause}
            title="一時停止 (P / Esc)"
            className="hud-surface-strong rounded-lg p-2 text-slate-200 hover:bg-slate-800 border border-slate-600/45 transition cursor-pointer"
          >
            <PauseIconSvg />
          </button>
        </div>
      </div>

      {/* Alert & Toast (clear of toll gantry & sightline) */}
      <div className="fixed top-[60px] left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5 pointer-events-none z-20">
        {snap.alertText && (
          <div className="px-4 py-1.5 rounded-md bg-red-600/95 border border-red-300 text-white font-black text-xs sm:text-sm tracking-wide flex items-center gap-2 shadow-lg">
            <WarningIconSvg className="w-4 h-4 shrink-0" />
            <span>{snap.alertText}</span>
          </div>
        )}
        {snap.toastText && (
          <div className="px-3.5 py-1 rounded-md hud-surface-strong border border-sky-400/50 text-sky-100 font-bold text-[11px] shadow">
            {snap.toastText}
          </div>
        )}
      </div>
      <div className="flex-1" />

      {/* Bottom Instruments & Full-Shape Minimap */}
      <div className="flex items-end justify-between gap-3">
        {/* Bottom-left digital automotive instrument cluster */}
        <div className="hud-surface-strong rounded-xl p-2.5 sm:p-3 border border-slate-600/45 flex items-center gap-3.5 min-w-[248px]">
          <div className="relative w-24 h-18 sm:w-28 sm:h-20 flex items-center justify-center shrink-0">
            <svg viewBox="0 0 120 74" className="w-full h-full overflow-visible" aria-hidden="true">
              <path
                d="M12 64 A 52 52 0 0 1 108 64"
                fill="none"
                stroke="#1e293b"
                strokeWidth="6.5"
                strokeLinecap="round"
              />
              <path
                d="M12 64 A 52 52 0 0 1 108 64"
                fill="none"
                stroke={rpmRatio > 0.85 ? '#ef4444' : rpmRatio > 0.65 ? '#f59e0b' : '#38bdf8'}
                strokeWidth="6.5"
                strokeLinecap="round"
                strokeDasharray={arcLen}
                strokeDashoffset={arcOffset}
              />
            </svg>
            <div className="absolute bottom-1 flex flex-col items-center leading-none">
              <span className="font-mono text-2xl font-black text-slate-50 tabular-nums">
                {snap.speedKmh}
              </span>
              <span className="font-mono text-[9px] text-slate-400 tracking-widest">km/h</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-3.5 gap-y-1 text-[11px] font-mono leading-tight">
            <div>
              <div className="text-[9px] text-slate-400 tracking-wider">ギア</div>
              <div className="font-bold text-sky-300 tabular-nums">
                {snap.gear === 0 ? 'N' : `D${snap.gear}`}
              </div>
            </div>
            <div>
              <div className="text-[9px] text-slate-400 tracking-wider">損傷率</div>
              <div className={`font-bold tabular-nums ${dmgColor}`}>{snap.damage}%</div>
            </div>
            <div>
              <div className="text-[9px] text-slate-400 tracking-wider">最大G</div>
              <div className="font-bold text-amber-300 tabular-nums">{snap.peakG.toFixed(1)}G</div>
            </div>
            <div>
              <div className="text-[9px] text-slate-400 tracking-wider">衝撃E</div>
              <div className="font-bold text-slate-200 tabular-nums">{snap.energyMj.toFixed(2)}MJ</div>
            </div>
            <div>
              <div className="text-[9px] text-slate-400 tracking-wider">ETC通過</div>
              <div className="font-bold text-slate-200 tabular-nums">
                {snap.tollCount}回 ¥{snap.tollFee}
              </div>
            </div>
            <div>
              <div className="text-[9px] text-slate-400 tracking-wider">走行距離</div>
              <div className="font-bold text-slate-200 tabular-nums">
                {snap.distanceM >= 1000 ? `${(snap.distanceM / 1000).toFixed(2)}km` : `${snap.distanceM}m`}
              </div>
            </div>
          </div>
        </div>

        {/* Touch Controls (Mobile/Tablet portrait or narrow landscape) */}
        <div className="flex lg:hidden items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onPointerDown={() => onTouchChange({ left: true })}
            onPointerUp={() => onTouchChange({ left: false })}
            onPointerLeave={() => onTouchChange({ left: false })}
            onPointerCancel={() => onTouchChange({ left: false })}
            className="w-12 h-12 rounded-lg hud-surface-strong border border-slate-500/60 flex items-center justify-center text-slate-100 active:bg-slate-700"
          >
            <ArrowIconSvg dir="left" />
          </button>
          <button
            type="button"
            onPointerDown={() => onTouchChange({ right: true })}
            onPointerUp={() => onTouchChange({ right: false })}
            onPointerLeave={() => onTouchChange({ right: false })}
            onPointerCancel={() => onTouchChange({ right: false })}
            className="w-12 h-12 rounded-lg hud-surface-strong border border-slate-500/60 flex items-center justify-center text-slate-100 active:bg-slate-700"
          >
            <ArrowIconSvg dir="right" />
          </button>
          <button
            type="button"
            onPointerDown={() => onTouchChange({ brake: true })}
            onPointerUp={() => onTouchChange({ brake: false })}
            onPointerLeave={() => onTouchChange({ brake: false })}
            onPointerCancel={() => onTouchChange({ brake: false })}
            className="w-12 h-12 rounded-lg bg-red-600/90 border border-red-300/70 flex items-center justify-center text-white font-bold text-xs active:bg-red-500"
          >
            停止
          </button>
          <button
            type="button"
            onPointerDown={() => onTouchChange({ gas: true })}
            onPointerUp={() => onTouchChange({ gas: false })}
            onPointerLeave={() => onTouchChange({ gas: false })}
            onPointerCancel={() => onTouchChange({ gas: false })}
            className="w-12 h-12 rounded-lg bg-sky-500/90 border border-sky-200/70 flex items-center justify-center text-slate-950 font-black text-xs active:bg-sky-400"
          >
            加速
          </button>
        </div>

        {/* Bottom-right true-shape course minimap */}
        <div className="hidden sm:flex flex-col items-end gap-1">
          <div className="relative rounded-xl overflow-hidden border border-slate-600/50 shadow-lg">
            <canvas ref={miniCanvasRef} width={144} height={144} className="block" />
            <div className="absolute top-1.5 left-2 text-[9px] font-mono text-slate-300/85 tracking-wider pointer-events-none">
              {snap.courseClosed ? `LAP ${snap.lapCount}` : 'ROUTE'}
            </div>
            <div className="absolute bottom-1.5 right-2 text-[9px] font-mono text-sky-300/90 pointer-events-none tabular-nums">
              交通 {snap.trafficActive}台
            </div>
          </div>
          <div className="text-[10px] font-mono text-slate-300/90 px-2 py-0.5 hud-surface rounded-md tabular-nums">
            {snap.crashCount > 0 ? `衝突 ${snap.crashCount}回` : '無事故走行'}
          </div>
        </div>
      </div>
    </div>
  );
}
