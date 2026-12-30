import { GitFork, Star, X } from 'lucide-react';
import { CLUSTER_MAP } from '../data/clusters';
import type { PositionedRepo, SortMode } from '../types/galaxy';
import { formatCompactNumber, getLanguageColor } from '../utils/format';
import { getSortLabel } from '../utils/scoring';

interface QuickListDrawerProps {
  open: boolean;
  repos: PositionedRepo[];
  sortMode: SortMode;
  activeClusterName?: string | null;
  selectedRepoName: string | null;
  onSelectRepo: (repo: PositionedRepo) => void;
  onClose: () => void;
}

export function QuickListDrawer({
  open,
  repos,
  sortMode,
  activeClusterName,
  selectedRepoName,
  onSelectRepo,
  onClose,
}: QuickListDrawerProps) {
  if (!open) return null;

  return (
    <aside
      aria-label="Quick repository list"
      className="glass-panel animate-panel-in fixed bottom-20 left-3 top-16 z-30 flex w-[calc(100%-1.5rem)] max-w-[330px] flex-col overflow-hidden rounded-2xl sm:left-5 sm:top-20"
    >
      <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
        <div>
          <h3 className="text-[13px] font-medium text-white">
            {activeClusterName ? activeClusterName : 'Quick List'}
          </h3>
          <p className="text-[10.5px] text-white/45">
            {repos.length.toLocaleString()} repos · sorted by {getSortLabel(sortMode)}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close list"
          className="rounded-lg p-1 text-white/45 transition hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="galaxy-scroll flex-1 overflow-y-auto p-1.5">
        {repos.length === 0 ? (
          <div className="px-4 py-10 text-center text-[12px] text-white/45">
            No matching repositories in view.
          </div>
        ) : (
          repos.slice(0, 120).map((repo) => {
            const cluster = CLUSTER_MAP[repo.cluster];
            const isSelected = selectedRepoName?.toLowerCase() === repo.full_name.toLowerCase();

            return (
              <button
                key={repo.full_name}
                type="button"
                onClick={() => onSelectRepo(repo)}
                className={`group flex w-full flex-col rounded-xl px-3 py-2 text-left transition ${
                  isSelected
                    ? 'bg-white/14 ring-1 ring-white/25'
                    : 'hover:bg-white/[0.07]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{
                        backgroundColor: cluster?.midColor ?? '#b794ff',
                        boxShadow: `0 0 6px ${cluster?.midColor ?? '#b794ff'}`,
                      }}
                    />
                    <span className="truncate font-mono text-[11.5px] text-white/90">
                      {repo.full_name}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2 font-mono text-[10.5px] text-white/55">
                    <span className="inline-flex items-center gap-0.5 text-amber-200/85">
                      <Star className="h-2.5 w-2.5" />
                      {formatCompactNumber(repo.stargazers_count)}
                    </span>
                  </div>
                </div>

                <div className="mt-1 flex items-center justify-between gap-2 pl-3.5 text-[10.5px] text-white/42">
                  <span className="truncate">{repo.description}</span>
                  <span className="inline-flex shrink-0 items-center gap-1">
                    <GitFork className="h-2.5 w-2.5" />
                    {formatCompactNumber(repo.forks_count)}
                  </span>
                </div>

                <div className="mt-1 flex items-center gap-2 pl-3.5 text-[9.5px] text-white/35">
                  {repo.language && (
                    <span className="inline-flex items-center gap-1">
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: getLanguageColor(repo.language) }}
                      />
                      {repo.language}
                    </span>
                  )}
                  <span className="truncate">{cluster?.shortName}</span>
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
