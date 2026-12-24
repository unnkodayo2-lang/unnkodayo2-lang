import { useState } from 'react';
import {
  FPS_LIMIT_OPTIONS,
  RESOLUTION_OPTIONS,
  ROAD_SURFACES,
  VEHICLE_ORDER,
  VEHICLE_SPECS,
} from '../sim/constants';
import type {
  BuiltinCourseKey,
  FpsLimitValue,
  GraphicsQualityKey,
  ResolutionKey,
  RoadSurfaceKey,
  SafetyKey,
  SimSettings,
  TimeOfDayKey,
} from '../sim/types';
import {
  ChevronSvg,
  MapPinIconSvg,
  ShieldIconSvg,
  SlidersIconSvg,
  VehicleSilhouetteSvg,
} from './Icons';

interface ControlDockProps {
  open: boolean;
  settings: SimSettings;
  onToggleOpen: () => void;
  onChange: (partial: Partial<SimSettings>) => void;
  onWarp: (target: 'toll' | 'jct' | 'straight') => void;
  onSelectCourse: (course: BuiltinCourseKey) => void;
  onOpenMaps: () => void;
  onReset: () => void;
}

type DockTab = 'vehicle' | 'physics' | 'env' | 'safety' | 'controls';

const SAFETY_ITEMS: Array<{ key: SafetyKey; label: string; desc: string }> = [
  { key: 'pileupPrevention', label: '多重事故防止', desc: '前方の事故車を検知し緊急停止・ハザード回避' },
  { key: 'aeb', label: 'AEB 自動ブレーキ', desc: '衝突予測時に緊急制動' },
  { key: 'mcb', label: 'MCB 多重衝突ブレーキ', desc: '衝突後に車両を完全減速保持' },
  { key: 'abs', label: 'ABS ロック防止', desc: '急制動時のタイヤロック防止' },
  { key: 'esc', label: 'ESC 横滑り防止', desc: 'コーナリング姿勢の安定化' },
  { key: 'lka', label: 'LKA 車線維持支援', desc: '車線中央への操舵補正' },
  { key: 'acc', label: 'ACC 追従クルーズ', desc: '前方車との車間自動維持' },
  { key: 'bsm', label: 'BSM 死角検知', desc: '隣接車線の接近車両警告' },
  { key: 'belt', label: 'シートベルト', desc: '衝突時の乗員放出防止' },
  { key: 'airbag', label: 'SRS エアバッグ', desc: '高G衝撃時の展開保護' },
  { key: 'policeChase', label: 'パトカー追跡', desc: '危険運転時に後方から追尾' },
];

const BUILTIN_COURSES: Array<{ key: BuiltinCourseKey; title: string; sub: string; tag: string }> = [
  { key: 'expressway', title: '東京環状ループ', sub: '3.4km・高架高速・高低差22m', tag: '高架' },
  { key: 'local', title: '都心アベニュー', sub: '2.6km・一般道・信号/歩道', tag: '一般道' },
  { key: 'mountain', title: '箱根スカイライン', sub: '4.2km・山岳峠・高低差66m', tag: '高低差' },
];

export function ControlDock({
  open,
  settings,
  onToggleOpen,
  onChange,
  onWarp,
  onSelectCourse,
  onOpenMaps,
  onReset,
}: ControlDockProps) {
  const [tab, setTab] = useState<DockTab>('vehicle');

  return (
    <div
      className="fixed bottom-0 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center max-w-[95vw] pointer-events-auto"
      style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}
    >
      <button
        type="button"
        onClick={onToggleOpen}
        className="hud-surface-strong px-4 py-1.5 rounded-t-lg border border-b-0 border-slate-500/45 text-[11px] font-bold tracking-wide text-slate-100 flex items-center gap-1.5 hover:bg-slate-800 cursor-pointer"
      >
        <SlidersIconSvg className="w-3.5 h-3.5 text-sky-300" />
        <span>{open ? '設定を閉じる' : '設定・画質・安全装置 (H)'}</span>
        <ChevronSvg up={!open} className="w-3.5 h-3.5 text-slate-400" />
      </button>

      {open && (
        <div className="hud-surface-strong border border-slate-500/45 rounded-xl rounded-t-none p-3 w-[700px] max-w-[95vw] shadow-2xl max-h-[62vh] overflow-y-auto">
          <div className="flex items-center justify-between gap-2 border-b border-slate-700/70 pb-2 mb-3 flex-wrap">
            <div className="flex items-center gap-1 flex-wrap">
              {(
                [
                  ['vehicle', '車両'],
                  ['physics', '物理・衝撃'],
                  ['env', '環境・画質'],
                  ['safety', '安全装置'],
                  ['controls', 'コース・操作'],
                ] as Array<[DockTab, string]>
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setTab(k)}
                  className={`px-2.5 py-1 rounded-md text-xs font-bold transition cursor-pointer ${
                    tab === k
                      ? 'bg-sky-500 text-slate-950'
                      : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={onOpenMaps}
              className="hidden sm:flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-sky-500/40 text-sky-300 text-[11px] font-bold cursor-pointer"
            >
              <MapPinIconSvg className="w-3.5 h-3.5" />
              <span>実道路コース読込</span>
            </button>
          </div>

          {tab === 'vehicle' && (
            <div className="space-y-3">
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                {VEHICLE_ORDER.map((vk) => {
                  const sp = VEHICLE_SPECS[vk];
                  const active = settings.vehicleKey === vk;
                  return (
                    <button
                      key={vk}
                      type="button"
                      onClick={() => onChange({ vehicleKey: vk })}
                      className={`p-1.5 rounded-lg border flex flex-col items-center gap-1 transition cursor-pointer ${
                        active
                          ? 'bg-sky-500/20 border-sky-400 text-sky-100'
                          : 'bg-slate-900/70 border-slate-700/70 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <VehicleSilhouetteSvg type={vk} className="w-11 h-5" />
                      <span className="text-[10px] font-bold leading-tight">{sp.name}</span>
                      <span className="text-[9px] font-mono text-slate-400">{sp.mass}t</span>
                    </button>
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="flex items-center gap-2 cursor-pointer text-slate-200">
                  <input
                    type="checkbox"
                    checked={settings.autoCruise}
                    onChange={(e) => onChange({ autoCruise: e.target.checked })}
                    className="accent-sky-500"
                  />
                  <span>オートクルーズ</span>
                </label>
                {settings.vehicleKey === 'ambulance' && (
                  <label className="flex items-center gap-2 cursor-pointer text-red-300">
                    <input
                      type="checkbox"
                      checked={settings.sirenOn}
                      onChange={(e) => onChange({ sirenOn: e.target.checked })}
                      className="accent-red-500"
                    />
                    <span>サイレン・赤色灯</span>
                  </label>
                )}
              </div>
            </div>
          )}

          {tab === 'physics' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-300">エンジン出力倍率</span>
                  <span className="font-mono text-sky-300">{settings.power.toFixed(1)}x</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={12}
                  step={0.1}
                  value={settings.power}
                  onChange={(e) => onChange({ power: Number(e.target.value) })}
                  className="sim-range w-full"
                />
              </div>
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-300">目標クルーズ速度</span>
                  <span className="font-mono text-sky-300">{settings.targetSpeedKmh} km/h</span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={300}
                  step={5}
                  value={settings.targetSpeedKmh}
                  onChange={(e) => onChange({ targetSpeedKmh: Number(e.target.value) })}
                  className="sim-range w-full"
                />
              </div>
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-300">車体剛性 (小さいほど軟質変形)</span>
                  <span className="font-mono text-sky-300">{settings.stiffness.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={2.0}
                  step={0.05}
                  value={settings.stiffness}
                  onChange={(e) => onChange({ stiffness: Number(e.target.value) })}
                  className="sim-range amber w-full"
                />
              </div>
              <div>
                <div className="flex justify-between mb-1">
                  <span className="text-slate-300">時間倍率 (スローモーション)</span>
                  <span className="font-mono text-sky-300">{settings.timeScale.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.05}
                  max={1.0}
                  step={0.05}
                  value={settings.timeScale}
                  onChange={(e) => onChange({ timeScale: Number(e.target.value) })}
                  className="sim-range emerald w-full"
                />
              </div>
            </div>
          )}

          {tab === 'env' && (
            <div className="space-y-3 text-xs">
              {/* Resolution & FPS Limit selectors */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-2.5 rounded-lg bg-slate-950/60 border border-slate-700/60">
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-slate-200 font-bold">出力解像度プリセット</span>
                    <span className="font-mono text-[10px] text-sky-300">
                      {(() => {
                        const r = RESOLUTION_OPTIONS.find((x) => x.key === settings.resolution);
                        return r ? `${r.width}×${r.height}` : '';
                      })()}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {RESOLUTION_OPTIONS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => onChange({ resolution: opt.key as ResolutionKey })}
                        className={`py-1.5 rounded-md font-mono font-black border text-[11px] transition cursor-pointer ${
                          settings.resolution === opt.key
                            ? 'bg-sky-500 text-slate-950 border-sky-300'
                            : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-slate-200 font-bold">フレームレート上限</span>
                    <span className="font-mono text-[10px] text-emerald-300">
                      {settings.targetFps === 0 ? '無制限' : `${settings.targetFps} fps`}
                    </span>
                  </div>
                  <div className="grid grid-cols-6 gap-1">
                    {FPS_LIMIT_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => onChange({ targetFps: opt.value as FpsLimitValue })}
                        className={`py-1.5 rounded-md font-mono font-bold border text-[10px] transition cursor-pointer ${
                          settings.targetFps === opt.value
                            ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                            : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-slate-500'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="text-slate-300 mb-1.5">路面状態</div>
                  <div className="flex gap-1.5">
                    {(['dry', 'wet', 'ice'] as RoadSurfaceKey[]).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => onChange({ roadSurface: s })}
                        className={`px-3 py-1.5 rounded-md font-bold border cursor-pointer ${
                          settings.roadSurface === s
                            ? 'bg-sky-500 text-slate-950 border-sky-300'
                            : 'bg-slate-900/70 text-slate-300 border-slate-700'
                        }`}
                      >
                        {ROAD_SURFACES[s].name}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-slate-300 mb-1.5">時間帯</div>
                  <div className="flex gap-1.5">
                    {(
                      [
                        ['day', '昼間'],
                        ['evening', '夕方'],
                        ['night', '夜間'],
                      ] as Array<[TimeOfDayKey, string]>
                    ).map(([t, label]) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => onChange({ timeOfDay: t })}
                        className={`px-3 py-1.5 rounded-md font-bold border cursor-pointer ${
                          settings.timeOfDay === t
                            ? 'bg-sky-500 text-slate-950 border-sky-300'
                            : 'bg-slate-900/70 text-slate-300 border-slate-700'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-slate-300">周囲交通量 (最大120台)</span>
                    <span className="font-mono text-sky-300 font-bold">{settings.trafficCount}台</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={120}
                    step={4}
                    value={settings.trafficCount}
                    onChange={(e) => onChange({ trafficCount: Number(e.target.value) })}
                    className="sim-range w-full"
                  />
                </div>
                <div>
                  <div className="text-slate-300 mb-1.5">描画エフェクト品質</div>
                  <div className="flex gap-1.5">
                    {(
                      [
                        ['low', '低'],
                        ['medium', '中'],
                        ['high', '高'],
                        ['ultra', '最高'],
                      ] as Array<[GraphicsQualityKey, string]>
                    ).map(([q, label]) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => onChange({ graphicsQuality: q })}
                        className={`px-2.5 py-1.5 rounded-md font-bold border cursor-pointer ${
                          settings.graphicsQuality === q
                            ? 'bg-sky-500 text-slate-950 border-sky-300'
                            : 'bg-slate-900/70 text-slate-300 border-slate-700'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'safety' && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
                <ShieldIconSvg className="w-3.5 h-3.5 text-sky-300" />
                <span>すべての予防安全システム・多重事故防止・追跡AIを個別にON/OFFできます</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 text-xs">
                {SAFETY_ITEMS.map(({ key, label, desc }) => {
                  const on = Boolean(settings[key]);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => onChange({ [key]: !on })}
                      className={`text-left p-2 rounded-lg border transition cursor-pointer flex items-start justify-between gap-2 ${
                        on
                          ? key === 'policeChase'
                            ? 'bg-red-500/20 border-red-400/60 text-red-100'
                            : key === 'pileupPrevention'
                              ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-100'
                              : 'bg-sky-500/15 border-sky-400/50 text-sky-100'
                          : 'bg-slate-900/70 border-slate-700/70 text-slate-400 hover:border-slate-500'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-[11px] leading-tight">{label}</div>
                        <div className="text-[10px] text-slate-400 mt-0.5 leading-snug">{desc}</div>
                      </div>
                      <span
                        className={`shrink-0 px-1.5 py-0.5 rounded font-mono text-[9px] font-black ${
                          on
                            ? 'bg-slate-950/60 text-emerald-300 border border-emerald-400/40'
                            : 'bg-slate-950/60 text-slate-500 border border-slate-700'
                        }`}
                      >
                        {on ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'controls' && (
            <div className="space-y-3 text-xs">
              <div>
                <div className="text-[10px] font-mono text-slate-400 uppercase tracking-wider mb-1.5">
                  内蔵コース切替（高架高速・一般道・山岳高低差）
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {BUILTIN_COURSES.map((c) => (
                    <button
                      key={c.key}
                      type="button"
                      onClick={() => onSelectCourse(c.key)}
                      className="text-left p-2.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-slate-600/60 hover:border-sky-400/70 transition cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-100 text-[11px]">{c.title}</span>
                        <span className="text-[9px] font-mono px-1 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-400/40">
                          {c.tag}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">{c.sub}</div>
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onOpenMaps}
                  className="px-3 py-1.5 rounded-md bg-sky-500 hover:bg-sky-400 text-slate-950 font-black cursor-pointer flex items-center gap-1.5"
                >
                  <MapPinIconSvg className="w-3.5 h-3.5" />
                  <span>実道路コース選択 (Google Maps)</span>
                </button>
                <button
                  type="button"
                  onClick={() => onWarp('toll')}
                  className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-bold cursor-pointer"
                >
                  スタート付近へ
                </button>
                <button
                  type="button"
                  onClick={() => onWarp('jct')}
                  className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-bold cursor-pointer"
                >
                  カーブ区間へ
                </button>
                <button
                  type="button"
                  onClick={() => onWarp('straight')}
                  className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-bold cursor-pointer"
                >
                  中間地点へ
                </button>
                <button
                  type="button"
                  onClick={onReset}
                  className="px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-black cursor-pointer"
                >
                  車体完全修復 (R)
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono text-slate-300 bg-slate-950/65 p-2.5 rounded-lg border border-slate-700/60">
                <div>W / ↑: 加速</div>
                <div>S / ↓: ブレーキ</div>
                <div>A / D: ステア</div>
                <div>R: 修復リセット</div>
                <div>H: 設定開閉</div>
                <div>P / Esc: 一時停止</div>
                <div>自由視点: ドラッグ回転</div>
                <div>ホイール: ズーム</div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
