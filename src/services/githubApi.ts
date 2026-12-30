import type { ClusterId, RepoItem } from '../types/galaxy';
import { classifyRepoCluster } from '../utils/classify';
import { getRecentIsoDate } from '../utils/format';

const CACHE_PREFIX = 'github-galaxy:cache:v2:';
const TOKEN_KEY = 'github-galaxy:token';
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

interface CacheEntry<T> {
  timestamp: number;
  data: T;
}

export interface GitHubApiResult<T> {
  data: T;
  fromCache: boolean;
  rateLimited: boolean;
  error?: string;
}

export function getSavedToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveToken(token: string): void {
  try {
    const trimmed = token.trim();
    if (trimmed) {
      localStorage.setItem(TOKEN_KEY, trimmed);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function readCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const entry = JSON.parse(raw) as CacheEntry<T>;
    if (!entry || typeof entry.timestamp !== 'number') return null;
    if (Date.now() - entry.timestamp > CACHE_TTL_MS) {
      localStorage.removeItem(CACHE_PREFIX + key);
      return null;
    }
    return entry.data;
  } catch {
    return null;
  }
}

function writeCache<T>(key: string, data: T): void {
  try {
    const entry: CacheEntry<T> = { timestamp: Date.now(), data };
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(entry));
  } catch {
    // Storage quota full — silently skip caching
  }
}

function buildHeaders(): HeadersInit {
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
  };
  const token = getSavedToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

interface RawGitHubRepo {
  id?: number;
  full_name: string;
  description: string | null;
  stargazers_count: number;
  forks_count: number;
  language: string | null;
  topics?: string[];
  created_at: string;
  pushed_at: string;
  html_url: string;
  owner?: { avatar_url?: string };
}

function mapRawRepo(raw: RawGitHubRepo, forcedCluster?: ClusterId, isFresh = false): RepoItem {
  const base: RepoItem = {
    id: raw.id,
    full_name: raw.full_name,
    description: raw.description?.trim() || 'Public GitHub repository.',
    stargazers_count: raw.stargazers_count ?? 0,
    forks_count: raw.forks_count ?? 0,
    language: raw.language ?? null,
    topics: Array.isArray(raw.topics) ? raw.topics.slice(0, 8) : [],
    created_at: raw.created_at,
    pushed_at: raw.pushed_at,
    html_url: raw.html_url,
    avatar_url: raw.owner?.avatar_url,
    cluster: forcedCluster ?? 'libraries-sdks',
    isLive: true,
    isFresh,
  };
  if (!forcedCluster) {
    base.cluster = classifyRepoCluster(base);
  }
  return base;
}

export function isExactOwnerRepo(query: string): boolean {
  const trimmed = query.trim();
  return /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(trimmed) && !trimmed.includes('..');
}

export async function fetchExactRepo(fullName: string): Promise<GitHubApiResult<RepoItem | null>> {
  const normalized = fullName.trim().toLowerCase();
  const cacheKey = `repo:${normalized}`;
  const cached = readCache<RepoItem>(cacheKey);
  if (cached) {
    return { data: cached, fromCache: true, rateLimited: false };
  }

  try {
    const res = await fetch(`https://api.github.com/repos/${fullName.trim()}`, {
      headers: buildHeaders(),
    });
    if (res.status === 403 || res.status === 429) {
      return {
        data: null,
        fromCache: false,
        rateLimited: true,
        error: 'GitHub API rate limit reached. Add an optional token to raise your limit.',
      };
    }
    if (res.status === 404) {
      return { data: null, fromCache: false, rateLimited: false, error: `Repository "${fullName}" not found.` };
    }
    if (!res.ok) {
      return { data: null, fromCache: false, rateLimited: false, error: `GitHub returned status ${res.status}.` };
    }
    const raw = (await res.json()) as RawGitHubRepo;
    const mapped = mapRawRepo(raw);
    writeCache(cacheKey, mapped);
    return { data: mapped, fromCache: false, rateLimited: false };
  } catch {
    return { data: null, fromCache: false, rateLimited: false, error: 'Network error while reaching GitHub API.' };
  }
}

export async function searchGitHubRepos(keyword: string, perPage = 24): Promise<GitHubApiResult<RepoItem[]>> {
  const trimmed = keyword.trim();
  if (!trimmed) return { data: [], fromCache: false, rateLimited: false };

  const cacheKey = `search:${trimmed.toLowerCase()}:${perPage}`;
  const cached = readCache<RepoItem[]>(cacheKey);
  if (cached) {
    return { data: cached, fromCache: true, rateLimited: false };
  }

  try {
    const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(trimmed)}&sort=stars&order=desc&per_page=${perPage}`;
    const res = await fetch(url, { headers: buildHeaders() });
    if (res.status === 403 || res.status === 429) {
      return {
        data: [],
        fromCache: false,
        rateLimited: true,
        error: 'GitHub search rate limit reached. Showing local universe results — add a token for more live searches.',
      };
    }
    if (!res.ok) {
      return { data: [], fromCache: false, rateLimited: false, error: `GitHub search returned status ${res.status}.` };
    }
    const json = (await res.json()) as { items?: RawGitHubRepo[] };
    const mapped = (json.items ?? []).map((item) => mapRawRepo(item));
    writeCache(cacheKey, mapped);
    return { data: mapped, fromCache: false, rateLimited: false };
  } catch {
    return { data: [], fromCache: false, rateLimited: false, error: 'Offline or unable to reach GitHub API.' };
  }
}

/**
 * Fetches up to 100 live high-star repos for a cluster topic when the user enters it.
 * Cached in localStorage for 30 minutes to keep API usage near-zero.
 */
export async function fetchClusterTopicRepos(
  clusterId: ClusterId,
  topic: string,
  perPage = 100
): Promise<GitHubApiResult<RepoItem[]>> {
  const cacheKey = `cluster-topic:${clusterId}:${topic.toLowerCase()}`;
  const cached = readCache<RepoItem[]>(cacheKey);
  if (cached) {
    return { data: cached, fromCache: true, rateLimited: false };
  }

  try {
    const q = `topic:${topic}`;
    const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=${perPage}`;
    const res = await fetch(url, { headers: buildHeaders() });
    if (res.status === 403 || res.status === 429) {
      return {
        data: [],
        fromCache: false,
        rateLimited: true,
        error: 'GitHub rate limit reached while expanding cluster — showing pre-bundled stars.',
      };
    }
    if (!res.ok) {
      return { data: [], fromCache: false, rateLimited: false };
    }
    const json = (await res.json()) as { items?: RawGitHubRepo[] };
    const mapped = (json.items ?? []).map((item) => mapRawRepo(item, clusterId));
    writeCache(cacheKey, mapped);
    return { data: mapped, fromCache: false, rateLimited: false };
  } catch {
    return { data: [], fromCache: false, rateLimited: false };
  }
}

export async function fetchNewlyCreatedRepos(daysAgo = 30, perPage = 30): Promise<GitHubApiResult<RepoItem[]>> {
  const since = getRecentIsoDate(daysAgo);
  const cacheKey = `fresh:${since}:${perPage}`;
  const cached = readCache<RepoItem[]>(cacheKey);
  if (cached) {
    return { data: cached, fromCache: true, rateLimited: false };
  }

  try {
    const q = `created:>${since} stars:>25`;
    const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=${perPage}`;
    const res = await fetch(url, { headers: buildHeaders() });
    if (res.status === 403 || res.status === 429) {
      return {
        data: [],
        fromCache: false,
        rateLimited: true,
        error: 'GitHub API rate limit reached while fetching newly created repos. Showing recent starter repos instead.',
      };
    }
    if (!res.ok) {
      return { data: [], fromCache: false, rateLimited: false, error: `GitHub returned status ${res.status}.` };
    }
    const json = (await res.json()) as { items?: RawGitHubRepo[] };
    const mapped = (json.items ?? []).map((item) => mapRawRepo(item, undefined, true));
    writeCache(cacheKey, mapped);
    return { data: mapped, fromCache: false, rateLimited: false };
  } catch {
    return { data: [], fromCache: false, rateLimited: false, error: 'Could not reach GitHub API — showing newest starter repos.' };
  }
}
