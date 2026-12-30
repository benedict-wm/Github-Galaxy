import { useCallback, useEffect, useRef, useState } from 'react';
import { CLUSTERS } from '../data/clusters';
import type { ClusterId, RepoItem } from '../types/galaxy';

// Tier 1 ultra-compact tuple: [id, clusterIndex, starsCount, fullName]
type StarTuple = [number, number, number, string];

interface CompactRepo {
  i?: number | null;
  n?: string;
  d?: string;
  s?: number;
  f?: number;
  l?: string | null;
  t?: string[];
  c?: string;
  p?: string;
  u?: string;
  g?: number | string;
  // Legacy full-key fallback support
  id?: number;
  full_name?: string;
  description?: string;
  stargazers_count?: number;
  forks_count?: number;
  language?: string | null;
  topics?: string[];
  created_at?: string;
  pushed_at?: string;
  html_url?: string;
  cluster?: ClusterId;
}

interface GalaxyMeta {
  format?: string;
  totalUnique: number;
  topicCount: number;
  countsByCluster: Record<string, number>;
  updatedAt: string;
}

function normalizeFullRepo(raw: CompactRepo, forcedCluster?: ClusterId): RepoItem | null {
  const full_name = raw.n ?? raw.full_name;
  if (!full_name) return null;

  let cluster: ClusterId = forcedCluster ?? 'libraries-sdks';
  if (!forcedCluster) {
    const rawG = raw.g ?? raw.cluster;
    if (typeof rawG === 'number' && CLUSTERS[rawG]) {
      cluster = CLUSTERS[rawG].id;
    } else if (typeof rawG === 'string') {
      cluster = rawG as ClusterId;
    }
  }

  return {
    id: (raw.i ?? raw.id) ?? undefined,
    full_name,
    description: raw.d ?? raw.description ?? 'Public GitHub repository.',
    stargazers_count: Number(raw.s ?? raw.stargazers_count ?? 0),
    forks_count: Number(raw.f ?? raw.forks_count ?? 0),
    language: raw.l ?? raw.language ?? null,
    topics: Array.isArray(raw.t) ? raw.t : Array.isArray(raw.topics) ? raw.topics : [],
    created_at: raw.c ?? raw.created_at ?? '',
    pushed_at: raw.p ?? raw.pushed_at ?? '',
    html_url: raw.u ?? raw.html_url ?? `https://github.com/${full_name}`,
    cluster,
    isDetailsLoaded: true,
  };
}

/**
 * Fast 2-tier galaxy data loader:
 * - Tier 1 (instant mount): loads meta.json + stars-compact.json ([id, clusterIndex, stars, fullName])
 *   so 30,000–50,000+ stars render immediately without parsing 15MB upfront.
 * - Tier 2 (on demand): lazy-loads public/data/topics/<cluster-id>.json when entering a topic,
 *   hovering/selecting a star, or opening Browse Cluster, cached in memory.
 */
export function useGalaxyData() {
  const [repos, setRepos] = useState<RepoItem[]>([]);
  const [meta, setMeta] = useState<GalaxyMeta | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadedCount, setLoadedCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const loadedTopicsRef = useRef<Set<ClusterId>>(new Set());
  const inFlightTopicsRef = useRef<Map<ClusterId, Promise<void>>>(new Map());

  useEffect(() => {
    const controller = new AbortController();

    async function loadTier1() {
      try {
        setIsLoading(true);
        setError(null);

        // Try 2-tier fast loading first
        const [metaRes, starsRes] = await Promise.all([
          fetch('/data/meta.json?v=49c', { signal: controller.signal }),
          fetch('/data/stars-compact.json?v=49c', { signal: controller.signal }),
        ]);

        if (metaRes.ok && starsRes.ok) {
          const metaJson = (await metaRes.json()) as GalaxyMeta;
          const tuples = (await starsRes.json()) as StarTuple[];

          const skeleton: RepoItem[] = [];
          const seen = new Set<string>();

          for (let i = 0; i < tuples.length; i++) {
            const [id, clusterIdx, stars, fullName] = tuples[i];
            if (!fullName) continue;
            const k = fullName.toLowerCase();
            if (seen.has(k)) continue;
            seen.add(k);

            const cluster = CLUSTERS[clusterIdx]?.id ?? 'libraries-sdks';
            skeleton.push({
              id,
              full_name: fullName,
              description: '',
              stargazers_count: stars,
              forks_count: 0,
              language: null,
              topics: [],
              created_at: '',
              pushed_at: '',
              html_url: `https://github.com/${fullName}`,
              cluster,
              isDetailsLoaded: false,
            });
          }

          if (!controller.signal.aborted) {
            setMeta(metaJson);
            setLoadedCount(skeleton.length);
            setRepos(skeleton);
            setIsLoading(false);
          }
          return;
        }

        // Graceful fallback to legacy single-file repos.json if 2-tier files aren't built yet
        const fallbackRes = await fetch('/data/repos.json?v=48', { signal: controller.signal });
        if (!fallbackRes.ok) {
          throw new Error(`Failed to load galaxy catalog (HTTP ${fallbackRes.status})`);
        }
        const rawList = (await fallbackRes.json()) as CompactRepo[];
        const normalized: RepoItem[] = [];
        const seen = new Set<string>();

        for (let i = 0; i < rawList.length; i++) {
          const item = normalizeFullRepo(rawList[i]);
          if (!item) continue;
          const k = item.full_name.toLowerCase();
          if (seen.has(k)) continue;
          seen.add(k);
          normalized.push(item);
        }

        if (!controller.signal.aborted) {
          setLoadedCount(normalized.length);
          setRepos(normalized);
          setIsLoading(false);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Unable to load galaxy catalog.');
        setIsLoading(false);
      }
    }

    void loadTier1();
    return () => controller.abort();
  }, []);

  /** Lazy-loads full compact repo details for a single topic cluster (cached in memory). */
  const ensureTopicLoaded = useCallback(async (clusterId: ClusterId): Promise<void> => {
    if (loadedTopicsRef.current.has(clusterId)) return;
    const inflight = inFlightTopicsRef.current.get(clusterId);
    if (inflight) return inflight;

    const promise = (async () => {
      try {
        const res = await fetch(`/data/topics/${clusterId}.json?v=50k`);
        if (!res.ok) return;
        const rawList = (await res.json()) as CompactRepo[];
        if (!Array.isArray(rawList) || rawList.length === 0) {
          loadedTopicsRef.current.add(clusterId);
          return;
        }

        const detailMap = new Map<string, RepoItem>();
        for (let i = 0; i < rawList.length; i++) {
          const item = normalizeFullRepo(rawList[i], clusterId);
          if (item) detailMap.set(item.full_name.toLowerCase(), item);
        }

        loadedTopicsRef.current.add(clusterId);
        setRepos((prev) =>
          prev.map((r) => {
            if (r.cluster !== clusterId) return r;
            const full = detailMap.get(r.full_name.toLowerCase());
            return full ? { ...r, ...full, isDetailsLoaded: true } : r;
          })
        );
      } catch {
        // Silently ignore transient fetch errors so user can retry on next click
      } finally {
        inFlightTopicsRef.current.delete(clusterId);
      }
    })();

    inFlightTopicsRef.current.set(clusterId, promise);
    return promise;
  }, []);

  return { repos, setRepos, meta, isLoading, loadedCount, error, ensureTopicLoaded };
}
