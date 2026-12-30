import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  GitFork,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { CLUSTER_MAP } from '../data/clusters';
import type { ClusterDef, PositionedRepo } from '../types/galaxy';
import {
  formatCompactNumber,
  formatRelativeDate,
  formatShortDate,
  getLanguageColor,
  getOwnerAvatarUrl,
} from '../utils/format';

interface RepoDetailCardProps {
  repo: PositionedRepo | null;
  clusterPosition?: { index: number; total: number } | null;
  onPrevRepo: () => void;
  onNextRepo: () => void;
  onClose: () => void;
  onJumpToCluster: (cluster: ClusterDef) => void;
}

export function RepoDetailCard({
  repo,
  clusterPosition,
  onPrevRepo,
  onNextRepo,
  onClose,
  onJumpToCluster,
}: RepoDetailCardProps) {
  if (!repo) return null;

  const cluster = CLUSTER_MAP[repo.cluster];
  const [owner, name] = repo.full_name.split('/');

  return (
    <aside
      aria-label="Selected repository details"
      className="glass-panel galaxy-scroll animate-slide-in-right fixed right-3 top-16 z-30 max-h-[calc(100vh-9rem)] w-[calc(100%-1.5rem)] max-w-[336px] overflow-y-auto rounded-2xl p-4 sm:right-5 sm:top-20 sm:max-h-[calc(100vh-10rem)]"
    >
      {/* Top bar with glow strip + Prev / Next sideways repo stepping */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <div
          className="h-[2px] w-14 rounded-full opacity-90"
          style={{
            background: `linear-gradient(90deg, ${cluster?.midColor ?? '#b794ff'}, transparent)`,
          }}
        />

        {clusterPosition && clusterPosition.total > 1 && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onPrevRepo}
              aria-label="Previous repository in cluster"
              title="Previous repo in cluster"
              className="flex h-6 w-6 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-white/70 transition hover:border-white/30 hover:bg-white/15 hover:text-white"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="px-1 font-mono text-[10px] text-white/42">
              {clusterPosition.index + 1}/{clusterPosition.total}
            </span>
            <button
              type="button"
              onClick={onNextRepo}
              aria-label="Next repository in cluster"
              title="Next repo in cluster"
              className="flex h-6 w-6 items-center justify-center rounded-full border border-white/12 bg-white/[0.05] text-white/70 transition hover:border-white/30 hover:bg-white/15 hover:text-white"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <img
            src={getOwnerAvatarUrl(repo.full_name, repo.avatar_url)}
            alt={owner}
            loading="lazy"
            className="h-10 w-10 shrink-0 rounded-xl border border-white/15 bg-white/5 object-cover"
          />
          <div className="min-w-0">
            <div className="truncate font-mono text-[11px] text-white/48">{owner}/</div>
            <h2 className="truncate text-[15px] font-semibold tracking-tight text-white">
              {name || repo.full_name}
            </h2>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close repository card"
          className="rounded-lg p-1 text-white/45 transition hover:bg-white/10 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Cluster + badges */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {cluster && (
          <button
            type="button"
            onClick={() => onJumpToCluster(cluster)}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-0.5 text-[10.5px] text-white/85 transition hover:bg-white/12"
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{
                backgroundColor: cluster.midColor,
                boxShadow: `0 0 8px ${cluster.midColor}`,
              }}
            />
            {cluster.name}
          </button>
        )}

        {repo.stargazers_count >= 10000 && (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/35 bg-amber-300/12 px-2 py-0.5 text-[10px] font-medium text-amber-200">
            <Star className="h-2.5 w-2.5 fill-amber-300 text-amber-300" />
            {repo.stargazers_count >= 50000 ? '50k+ Mega' : '10k+ Landmark'}
          </span>
        )}

        {repo.isTrending && (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-300/25 bg-amber-300/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
            <Sparkles className="h-2.5 w-2.5" />
            High activity
          </span>
        )}

        {repo.isLive && (
          <span className="rounded-full border border-cyan-300/25 bg-cyan-300/10 px-2 py-0.5 text-[10px] font-medium text-cyan-200">
            Live GitHub
          </span>
        )}
      </div>

      {/* Description */}
      <p className="mt-3 text-[13px] leading-relaxed text-white/75">
        {repo.description || (repo.isDetailsLoaded === false ? 'Loading repository details...' : 'Public GitHub repository.')}
      </p>

      {/* Metrics grid */}
      <div className="mt-4 grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-2.5 py-2">
          <div className="flex items-center gap-1 text-[10px] text-white/42">
            <Star className="h-3 w-3 text-amber-300/80" />
            Stars
          </div>
          <div className="mt-0.5 font-mono text-[13.5px] font-medium text-white">
            {formatCompactNumber(repo.stargazers_count)}
          </div>
        </div>
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-2.5 py-2">
          <div className="flex items-center gap-1 text-[10px] text-white/42">
            <GitFork className="h-3 w-3 text-sky-300/80" />
            Forks
          </div>
          <div className="mt-0.5 font-mono text-[13.5px] font-medium text-white">
            {formatCompactNumber(repo.forks_count)}
          </div>
        </div>
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] px-2.5 py-2">
          <div className="text-[10px] text-white/42">Language</div>
          <div className="mt-0.5 flex items-center gap-1.5 truncate text-[12px] font-medium text-white">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: getLanguageColor(repo.language) }}
            />
            <span className="truncate">{repo.language || 'N/A'}</span>
          </div>
        </div>
      </div>

      {/* Topics */}
      {repo.topics.length > 0 && (
        <div className="mt-3.5 flex flex-wrap gap-1.5">
          {repo.topics.slice(0, 7).map((topic) => (
            <span
              key={topic}
              className="rounded-md bg-white/[0.06] px-2 py-0.5 font-mono text-[10px] text-white/58"
            >
              {topic}
            </span>
          ))}
        </div>
      )}

      {/* Dates */}
      <div className="mt-3.5 flex items-center justify-between border-t border-white/[0.08] pt-3 text-[11px] text-white/45">
        <span className="inline-flex items-center gap-1.5">
          <Calendar className="h-3 w-3" />
          Updated {formatRelativeDate(repo.pushed_at)}
        </span>
        <span>Created {formatShortDate(repo.created_at).split(', ')[1] ?? formatShortDate(repo.created_at)}</span>
      </div>

      {/* Primary CTA */}
      <a
        href={repo.html_url}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3.5 flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-[12.5px] font-semibold text-[#06060b] transition hover:bg-white/90 hover:shadow-[0_0_24px_rgba(255,255,255,0.28)]"
      >
        Open on GitHub
        <ExternalLink className="h-3.5 w-3.5" />
      </a>
      <p className="mt-1.5 text-center text-[10px] text-white/32">
        Press <kbd className="font-mono text-white/55">Enter</kbd> or double-click star to open
      </p>
    </aside>
  );
}
