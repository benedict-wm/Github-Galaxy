import { KeyRound, List, RotateCcw } from 'lucide-react';

interface QuickControlsProps {
  isListOpen: boolean;
  hasToken: boolean;
  onResetView: () => void;
  onToggleList: () => void;
  onOpenTokenModal: () => void;
}

export function QuickControls({
  isListOpen,
  hasToken,
  onResetView,
  onToggleList,
  onOpenTokenModal,
}: QuickControlsProps) {
  return (
    <div className="fixed right-3 top-4 z-30 flex items-center gap-1 sm:right-5 sm:top-5 sm:gap-1.5">
      <button
        type="button"
        onClick={onResetView}
        title="Reset to Universe View (Esc)"
        aria-label="Reset View"
        className="glass-panel flex h-9 w-9 items-center justify-center gap-1.5 rounded-full text-[11.5px] text-white/75 transition hover:border-white/25 hover:text-white lg:w-auto lg:px-3"
      >
        <RotateCcw className="h-3.5 w-3.5" />
        <span className="hidden lg:inline">Reset</span>
      </button>

      <button
        type="button"
        onClick={onToggleList}
        title="Toggle Quick List"
        aria-label="Toggle Quick List"
        className={`glass-panel flex h-9 w-9 items-center justify-center gap-1.5 rounded-full text-[11.5px] transition lg:w-auto lg:px-3 ${
          isListOpen
            ? 'border-white/35 bg-white/15 text-white'
            : 'text-white/75 hover:border-white/25 hover:text-white'
        }`}
      >
        <List className="h-3.5 w-3.5" />
        <span className="hidden lg:inline">List</span>
      </button>

      <button
        type="button"
        onClick={onOpenTokenModal}
        title={hasToken ? 'GitHub token active' : 'Add optional GitHub token'}
        aria-label="GitHub Token Settings"
        className={`glass-panel relative flex h-9 w-9 items-center justify-center rounded-full transition ${
          hasToken
            ? 'border-emerald-300/35 text-emerald-200 hover:border-emerald-300/60'
            : 'text-white/65 hover:border-white/25 hover:text-white'
        }`}
      >
        <KeyRound className="h-3.5 w-3.5" />
        {hasToken && (
          <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
        )}
      </button>
    </div>
  );
}
