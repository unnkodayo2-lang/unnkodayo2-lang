import { useState } from 'react';
import { ROAD_SURFACES, VEHICLE_ORDER, VEHICLE_SPECS } from '../sim/constants';
import type { GraphicsQualityKey, RoadSurfaceKey, SimSettings, TimeOfDayKey } from '../sim/types';
import { ChevronSvg, MapPinIconSvg, SlidersIconSvg, VehicleSilhouetteSvg } from './Icons';

interface ControlDockProps {
  open: boolean;
  settings: SimSettings;
  onToggleOpen: () => void;
  onChange: (partial: Partial<SimSettings>) => void;
  onWarp: (target: 'toll' | 'jct' | 'straight') => void;
  onOpenMaps: () => void;
  onReset: () => void;
}

type DockTab = 'vehicle' | 'physics' | 'env' | 'controls';

export function ControlDock({
  open,
  settings,
  onToggleOpen,
  onChange,
  onWarp,
  onOpenMaps,
  onReset,
}: ControlDockProps) {
  const [tab, setTab] = useState<DockTab>('vehicle');

  return (
    <div
      className="fixed bottom-0 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center max-w-[94vw] pointer-events-auto"
      style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}
    >
      <button
        type="button"
        onClick={onToggleOpen}
        className="hud-surface-strong px-4 py-1.5 rounded-t-lg border border-b-0 border-slate-600/55 text-[11px] font-bold tracking-wide text-slate-100 flex items-center gap-1.5 hover:bg-slate-800 cursor-pointer"
      >
        <SlidersIconSvg className="w-3.5 h-3.5 text-sky-300" />
        <span>{open ? '設定を閉じる' : '車両・物理設定 (H)'}</span>
        <ChevronSvg up={!open} className="w-3.5 h-3.5 text-slate-400" />
      </button>

      {open && (
        <div className="hud-surface-strong border border-slate-600/55 rounded-xl rounded-t-none p-3 w-[650px] max-w-[94vw] shadow-2xl">
          <div className="flex items-center justify-between gap-2 border-b border-slate-700/70 pb-2 mb-3">
            <div className="flex items-center gap-1">
              {(
                [
                  ['vehicle', '車両'],
                  ['physics', '物理・衝撃'],
                  ['env', '環境・交通量'],
                  ['controls', 'コース・操作'],
                ] as Array<[DockTab, string]>
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setTab(k)}
                  className={`px-3 py-1 rounded-md text-xs font-bold transition cursor-pointer ${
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
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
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
                <div className="text-slate-300 mb-1.5">描画品質</div>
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
          )}

          {tab === 'controls' && (
            <div className="space-y-3 text-xs">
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
                  料金所前へ移動
                </button>
                <button
                  type="button"
                  onClick={() => onWarp('jct')}
                  className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-bold cursor-pointer"
                >
                  カーブ区間へ移動
                </button>
                <button
                  type="button"
                  onClick={() => onWarp('straight')}
                  className="px-3 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-bold cursor-pointer"
                >
                  中間地点へ移動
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
