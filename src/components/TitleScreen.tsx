import { BrandLogoSvg, MapPinIconSvg } from './Icons';
import { PWAInstallButton } from './PWAInstallButton';

interface TitleScreenProps {
  onStart: () => void;
  onOpenMaps: () => void;
}

export function TitleScreen({ onStart, onOpenMaps }: TitleScreenProps) {
  return (
    <div
      className="fixed inset-0 z-30 flex flex-col items-center justify-between py-10 px-6 pointer-events-none select-none bg-gradient-to-b from-slate-950/65 via-transparent to-slate-950/85"
      style={{
        paddingTop: 'max(2.5rem, env(safe-area-inset-top))',
        paddingBottom: 'max(2.5rem, env(safe-area-inset-bottom))',
      }}
    >
      <div className="flex flex-col items-center text-center mt-2 gap-2.5">
        <div className="flex items-center gap-2.5">
          <BrandLogoSvg className="w-10 h-10 drop-shadow" />
          <span className="font-mono text-[11px] tracking-[0.28em] uppercase text-sky-300 font-semibold hero-text-stroke">
            PHOTOREAL ROAD &amp; CRASH SIMULATOR
          </span>
        </div>
        <h1 className="text-4xl sm:text-6xl font-black tracking-tight text-slate-50 hero-text-stroke leading-tight">
          軟質車体衝突・予防安全
          <br className="hidden sm:block" />
          シミュレーター
        </h1>
        <p className="text-sm sm:text-base text-slate-200/95 font-medium max-w-2xl hero-text-stroke">
          高速高架・一般道・実標高高低差・最大8K/無制限FPS・スマート車線変更AIと多重事故防止切替
        </p>
      </div>

      <div className="flex flex-col items-center gap-3.5 mb-1 pointer-events-auto">
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="px-9 py-3.5 rounded-lg bg-sky-500 hover:bg-sky-400 active:scale-[0.98] text-slate-950 font-black text-base tracking-wide transition cursor-pointer shadow-lg shadow-sky-950/50 border border-sky-300/60"
          >
            走行スタート
          </button>
          <button
            type="button"
            onClick={onOpenMaps}
            className="px-5 py-3.5 rounded-lg hud-surface-strong hover:bg-slate-800 text-slate-100 font-bold text-sm transition cursor-pointer border border-slate-500/55 flex items-center gap-2"
          >
            <MapPinIconSvg className="w-4 h-4 text-sky-300" />
            <span>実道路コース選択</span>
          </button>
          <PWAInstallButton />
        </div>
        <p className="text-[11px] font-mono tracking-wider text-slate-200/85 hero-text-stroke">
          W/A/S/D・矢印キー: 運転　/　R: 修復　/　H: 設定　/　P: 一時停止　/　Enter: 開始
        </p>
      </div>
    </div>
  );
}
