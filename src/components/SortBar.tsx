import { Clock, Flame, Gem, GitFork, Loader2, Star } from 'lucide-react';
import type { SortMode } from '../types/galaxy';

interface SortBarProps {
  sortMode: SortMode;
  onChange: (mode: SortMode) => void;
  isFetchingFresh: boolean;
}

const SORT_OPTIONS: { id: SortMode; label: string; shortLabel: string; icon: typeof Star }[] = [
  { id: 'top-stars', label: 'Top Stars', shortLabel: 'Stars', icon: Star },
  { id: 'hidden-gems', label: 'Hidden Gems', shortLabel: 'Gems', icon: Gem },
  { id: 'most-popular', label: 'Most Popular', shortLabel: 'Forks', icon: GitFork },
  { id: 'hype-trending', label: 'Hype / Trending', shortLabel: 'Trending', icon: Flame },
  { id: 'newly-created', label: 'Newly Created', shortLabel: 'New', icon: Clock },
];

export function SortBar({ sortMode, onChange, isFetchingFresh }: SortBarProps) {
  return (
    <div className="pointer-events-none fixed bottom-4 left-1/2 z-30 w-[calc(100%-1.5rem)] max-w-fit -translate-x-1/2 md:bottom-7">
      <div
        role="tablist"
        aria-label="Sort galaxy glow highlights"
        className="glass-panel pointer-events-auto flex items-center gap-1 overflow-x-auto rounded-full p-1 galaxy-scroll"
      >
        {SORT_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = sortMode === opt.id;
          const showSpinner = opt.id === 'newly-created' && isFetchingFresh;

          return (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(opt.id)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11.5px] font-medium transition-all duration-200 sm:px-3.5 sm:text-[12px] ${
                active
                  ? 'bg-white text-[#07070c] shadow-[0_0_20px_rgba(255,255,255,0.28)]'
                  : 'text-white/62 hover:bg-white/[0.08] hover:text-white'
              }`}
            >
              {showSpinner ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Icon className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">{opt.label}</span>
              <span className="sm:hidden">{opt.shortLabel}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
