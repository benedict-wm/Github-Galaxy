export function formatCompactNumber(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  return num.toLocaleString();
}

export function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  const now = Date.now();
  const diffMs = now - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 30) return `${diffDays}d ago`;
  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) return `${diffMonths}mo ago`;
  const diffYears = Math.floor(diffDays / 365);
  return `${diffYears}y ago`;
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown';
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function getOwnerAvatarUrl(fullName: string, provided?: string): string {
  if (provided) return provided;
  const owner = fullName.split('/')[0] || 'github';
  return `https://github.com/${encodeURIComponent(owner)}.png?size=96`;
}

const LANGUAGE_COLORS: Record<string, string> = {
  TypeScript: '#3178c6',
  JavaScript: '#f1e05a',
  Python: '#3572A5',
  Rust: '#dea584',
  Go: '#00ADD8',
  C: '#94a3b8',
  'C++': '#f34b7d',
  'C#': '#178600',
  Java: '#b07219',
  Kotlin: '#A97BFF',
  Swift: '#F05138',
  Ruby: '#CC342D',
  PHP: '#4F5D95',
  Shell: '#89e051',
  Vue: '#41b883',
  Svelte: '#ff3e00',
  CSS: '#c084fc',
  HTML: '#e34c26',
  Dart: '#00B4AB',
  Elixir: '#9b72cf',
  Zig: '#ec915c',
  Lua: '#6366f1',
  Markdown: '#94a3b8',
  Jupyter: '#f97316',
  'Jupyter Notebook': '#f97316',
  SCSS: '#ec4899',
  Haskell: '#8b5cf6',
  Scala: '#ef4444',
  Clojure: '#db5855',
  R: '#276DC3',
  Solidity: '#a78bfa',
  YAML: '#cb171e',
};

export function getLanguageColor(language: string | null): string {
  if (!language) return '#94a3b8';
  return LANGUAGE_COLORS[language] ?? '#cbd5e1';
}

export function getRecentIsoDate(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}
