import { useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import type { ClusterDef, PositionedRepo } from '../types/galaxy';
import { CLUSTER_MAP } from '../data/clusters';
import { formatCompactNumber } from '../utils/format';

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (query: string) => void;
  onClear: () => void;
  isSearching: boolean;
  hasActiveSearch: boolean;
  matchCount: number;
  quickMatches: PositionedRepo[];
  clusterMatches: ClusterDef[];
  onPickRepo: (repo: PositionedRepo) => void;
  onPickCluster: (cluster: ClusterDef) => void;
  inputRef: React.RefObject<HTMLInputElement>;
}

export function SearchBar({
  value,
  onChange,
  onSubmit,
  onClear,
  isSearching,
  hasActiveSearch,
  matchCount,
  quickMatches,
  clusterMatches,
  onPickRepo,
  onPickCluster,
  inputRef,
}: SearchBarProps) {
  const [isFocused, setIsFocused] = useState(false);
  const showSuggestions =
    isFocused &&
    value.trim().length > 0 &&
    (quickMatches.length > 0 || clusterMatches.length > 0);

  return (
    <div className="pointer-events-none fixed left-3 top-4 z-30 w-[calc(100%-9.5rem)] sm:left-1/2 sm:top-5 sm:w-[calc(100%-22rem)] sm:max-w-[460px] sm:-translate-x-1/2">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(value);
          inputRef.current?.blur();
        }}
        className="pointer-events-auto relative"
      >
        <div className="glass-panel flex items-center gap-2.5 rounded-full px-4 py-2.5 transition-all duration-200 focus-within:border-white/25 focus-within:bg-[#0d0d17]/78">
          {isSearching ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-violet-300" />
          ) : (
            <Search className="h-4 w-4 shrink-0 text-white/45" />
          )}

          <input
            ref={inputRef}
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onFocus={() => setIsFocused(true)}
            onBlur={() => {
              window.setTimeout(() => setIsFocused(false), 160);
            }}
            placeholder="Search repos, topics, or owner/repo..."
            spellCheck={false}
            autoComplete="off"
            aria-label="Search GitHub Galaxy"
            className="w-full bg-transparent text-[13px] text-white placeholder:text-white/38 focus:outline-none sm:text-[13.5px]"
          />

          {value && (
            <button
              type="button"
              onClick={onClear}
              aria-label="Clear search"
              className="rounded-full p-0.5 text-white/45 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}

          <div className="hidden shrink-0 items-center gap-1 border-l border-white/10 pl-2.5 text-[10px] text-white/38 sm:flex">
            <kbd className="rounded bg-white/[0.08] px-1.5 py-0.5 font-mono text-[9.5px] text-white/60">
              Enter
            </kbd>
            <span className="text-white/25">warp</span>
            <kbd className="ml-1 rounded bg-white/[0.08] px-1.5 py-0.5 font-mono text-[9.5px] text-white/60">
              Esc
            </kbd>
            <span className="text-white/25">reset</span>
          </div>
        </div>

        {/* Status chip under search bar when a search filter is active */}
        {hasActiveSearch && (
          <div className="mt-1.5 flex justify-center">
            <span className="rounded-full border border-white/10 bg-[#050508]/75 px-2.5 py-0.5 text-[10.5px] text-white/65 backdrop-blur-md">
              {matchCount > 0
                ? `${matchCount} matching star${matchCount === 1 ? '' : 's'} highlighted`
                : 'No local matches — hit Enter to search GitHub live'}
            </span>
          </div>
        )}

        {/* Lightweight autocomplete dropdown */}
        {showSuggestions && (
          <div className="glass-panel galaxy-scroll animate-panel-in absolute left-0 right-0 mt-2 max-h-64 overflow-y-auto rounded-2xl p-1.5">
            {clusterMatches.slice(0, 2).map((cluster) => (
              <button
                key={cluster.id}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onPickCluster(cluster);
                }}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left transition hover:bg-white/[0.08]"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{
                      backgroundColor: cluster.midColor,
                      boxShadow: `0 0 8px ${cluster.midColor}`,
                    }}
                  />
                  <span className="truncate text-[12.5px] text-white/90">{cluster.name}</span>
                </div>
                <span className="ml-2 shrink-0 text-[10px] uppercase tracking-wider text-white/35">
                  Cluster
                </span>
              </button>
            ))}

            {quickMatches.slice(0, 6).map((repo) => {
              const cluster = CLUSTER_MAP[repo.cluster];
              return (
                <button
                  key={repo.full_name}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onPickRepo(repo);
                  }}
                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left transition hover:bg-white/[0.08]"
                >
                  <div className="min-w-0 flex-1 pr-3">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: cluster?.accentColor ?? '#c4b5fd' }}
                      />
                      <span className="truncate font-mono text-[12px] text-white/90">
                        {repo.full_name}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate pl-3.5 text-[11px] text-white/45">
                      {repo.description}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-white/55">
                    ★ {formatCompactNumber(repo.stargazers_count)}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </form>
    </div>
  );
}
