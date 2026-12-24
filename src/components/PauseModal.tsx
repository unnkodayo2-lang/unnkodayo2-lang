interface PauseModalProps {
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

export function PauseModal({ onResume, onRestart, onTitle }: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 p-4">
      <div className="hud-surface-strong rounded-xl border border-slate-600/70 p-6 w-full max-w-sm text-center shadow-2xl space-y-4">
        <h2 className="text-xl font-black text-slate-50 tracking-wide">一時停止</h2>
        <p className="text-xs text-slate-300">
          シミュレーションを停止中です。再開・修復リセット・タイトル復帰を選択できます。
        </p>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-sm cursor-pointer"
          >
            走行を再開
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-bold text-sm cursor-pointer"
          >
            車体を修復して再開
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="w-full py-2 rounded-lg bg-transparent hover:bg-slate-800/70 border border-slate-700 text-slate-300 font-bold text-xs cursor-pointer"
          >
            タイトルへ戻る
          </button>
        </div>
      </div>
    </div>
  );
}
