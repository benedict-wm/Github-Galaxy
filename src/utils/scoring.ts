import type { PositionedRepo, RepoItem, SortMode } from '../types/galaxy';

const DAY_MS = 1000 * 60 * 60 * 24;

export function computeHypeScore(repo: RepoItem): number {
  const now = Date.now();
  const createdMs = new Date(repo.created_at).getTime() || now - 365 * 4 * DAY_MS;
  const pushedMs = new Date(repo.pushed_at).getTime() || now - 60 * DAY_MS;

  const ageDays = Math.max(7, (now - createdMs) / DAY_MS);
  const daysSincePush = Math.max(0, (now - pushedMs) / DAY_MS);

  // Star velocity balanced with total reach and fork momentum
  const engagement = Math.log10(repo.stargazers_count + 10) * 1.15 + Math.log10(repo.forks_count + 5) * 0.55;
  const recencyBoost = Math.exp(-daysSincePush / 45) * 2.2;
  const youthBoost = Math.exp(-ageDays / 420) * 2.6;
  const velocityBoost = Math.log10((repo.stargazers_count / Math.sqrt(ageDays)) + 1) * 1.05;
  const freshBonus = repo.isFresh ? 1.8 : 0;

  return engagement + recencyBoost + youthBoost + velocityBoost + freshBonus;
}

export function getSortMetric(repo: RepoItem, mode: SortMode): number {
  switch (mode) {
    case 'top-stars':
      return repo.stargazers_count;
    case 'hidden-gems':
      // Invert star count so lower-star repos glow brightest
      return -repo.stargazers_count;
    case 'most-popular':
      return repo.forks_count;
    case 'hype-trending':
      return computeHypeScore(repo);
    case 'newly-created': {
      const t = new Date(repo.created_at).getTime() || 0;
      return t + (repo.isFresh ? 30 * DAY_MS : 0);
    }
  }
}

export function sortRepos(repos: PositionedRepo[], mode: SortMode): PositionedRepo[] {
  return [...repos].sort((a, b) => getSortMetric(b, mode) - getSortMetric(a, mode));
}

export function computeNormalizedSortWeights(repos: RepoItem[], mode: SortMode): Float32Array {
  const n = repos.length;
  const out = new Float32Array(n);
  if (n === 0) return out;

  // Use rank-based percentile smoothing so outliers don't crush everything else to 0
  const indices = Array.from({ length: n }, (_, i) => i);
  indices.sort((a, b) => getSortMetric(repos[a], mode) - getSortMetric(repos[b], mode));

  const denom = Math.max(1, n - 1);
  for (let rank = 0; rank < n; rank++) {
    const idx = indices[rank];
    const pct = rank / denom; // 0 = lowest, 1 = highest
    // Slight power curve so the top quartile shines crisply
    out[idx] = Math.pow(pct, 1.35);
  }
  return out;
}

export function getSortLabel(mode: SortMode): string {
  switch (mode) {
    case 'top-stars':
      return 'Top Stars';
    case 'hidden-gems':
      return 'Hidden Gems';
    case 'most-popular':
      return 'Most Popular';
    case 'hype-trending':
      return 'Hype / Trending';
    case 'newly-created':
      return 'Newly Created';
  }
}
