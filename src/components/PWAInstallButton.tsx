import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { CloseIconSvg } from './Icons';

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  const btnCls = compact
    ? 'hud-surface-strong rounded-lg px-2.5 py-2 flex items-center gap-1.5 text-xs font-bold text-sky-200 hover:bg-slate-800 border border-sky-500/40 transition cursor-pointer'
    : 'px-4 py-3 rounded-lg hud-surface-strong hover:bg-slate-800 text-sky-200 font-bold text-xs flex items-center gap-2 transition cursor-pointer border border-sky-500/40';

  if (isInstallable) {
    return (
      <button type="button" onClick={install} className={btnCls} title="アプリをインストール">
        <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </svg>
        <span className={compact ? 'hidden sm:inline' : ''}>ホーム画面に追加</span>
      </button>
    );
  }

  // Always offer iPad/iOS Safari guided flow (and subtle manual guide when on iPadOS)
  if (isIOS) {
    return (
      <>
        <button type="button" onClick={() => setShowIOSGuide(true)} className={btnCls} title="iPadホーム画面に追加">
          <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" />
            <polyline points="16 6 12 2 8 6" />
            <line x1="12" y1="2" x2="12" y2="15" />
          </svg>
          <span className={compact ? 'hidden sm:inline' : ''}>iPadに追加</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 pointer-events-auto">
            <div className="hud-surface-strong rounded-xl border border-slate-600/70 p-5 max-w-sm w-full space-y-3 text-left">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-black text-slate-50">iPad / iPhone にフルスクリーン追加</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
                >
                  <CloseIconSvg />
                </button>
              </div>
              <ol className="text-xs text-slate-200 space-y-2 leading-relaxed list-decimal list-inside">
                <li>Safari右上の <strong>共有</strong> ボタン（四角と上矢印）をタップ</li>
                <li>メニューから <strong>ホーム画面に追加</strong> を選択</li>
                <li>追加されたアイコンから起動すると横画面フルスクリーンで遊べます</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs cursor-pointer"
              >
                閉じる
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
