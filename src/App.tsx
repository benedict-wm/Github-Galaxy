import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Sparkles } from 'lucide-react';
import {
  CLUSTER_MAP,
  CLUSTERS,
  DEFAULT_CAMERA_POSITION,
  DEFAULT_CAMERA_TARGET,
} from './data/clusters';
import type {
  ClusterDef,
  ClusterId,
  PositionedRepo,
  RepoItem,
  SortMode,
  ToastNotice,
  WarpTarget,
} from './types/galaxy';
import { getScaledClusterCenter, getScaledClusterRadius, layoutRepositories } from './utils/layout';
import { sortRepos } from './utils/scoring';
import {
  fetchClusterTopicRepos,
  fetchExactRepo,
  fetchNewlyCreatedRepos,
  getSavedToken,
  isExactOwnerRepo,
  saveToken,
  searchGitHubRepos,
} from './services/githubApi';
import { GalaxyScene } from './components/GalaxyScene';
import { SearchBar } from './components/SearchBar';
import { SortBar } from './components/SortBar';
import { HoverTooltip } from './components/HoverTooltip';
import { RepoDetailCard } from './components/RepoDetailCard';
import { QuickControls } from './components/QuickControls';
import { QuickListDrawer } from './components/QuickListDrawer';
import { TopicSwitcher } from './components/TopicSwitcher';
import { TokenModal } from './components/TokenModal';

import { useGalaxyData } from './hooks/useGalaxyData';

export function App() {
  const {
    repos: rawRepos,
    setRepos: setRawRepos,
    isLoading: isCatalogLoading,
    loadedCount,
    error: catalogError,
    ensureTopicLoaded,
  } = useGalaxyData();
  const [sortMode, setSortMode] = useState<SortMode>('top-stars');
  const [searchText, setSearchText] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [isFetchingFresh, setIsFetchingFresh] = useState(false);
  const [freshLoaded, setFreshLoaded] = useState(false);

  const [hoveredRepoName, setHoveredRepoName] = useState<string | null>(null);
  const pointerPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [selectedRepoName, setSelectedRepoName] = useState<string | null>(null);
  const [activeClusterId, setActiveClusterId] = useState<ClusterId | null>(null);
  const [warpTarget, setWarpTarget] = useState<WarpTarget | null>(null);

  const [isListOpen, setIsListOpen] = useState(false);
  const [isTokenOpen, setIsTokenOpen] = useState(false);
  const [token, setToken] = useState<string>(() => getSavedToken());
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const warpSeqRef = useRef(1);
  const toastTimerRef = useRef<number | null>(null);
  const expandedClustersRef = useRef<Set<ClusterId>>(new Set());

  const showToast = useCallback((message: string, tone: ToastNotice['tone'] = 'info') => {
    setToast({ id: Date.now(), message, tone });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3600);
  }, [ensureTopicLoaded]);

  // Deterministic 3D starburst placement for all 1,040+ starter + live GitHub repos
  const positionedRepos = useMemo(() => layoutRepositories(rawRepos), [rawRepos]);

  const repoCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of positionedRepos) {
      counts[r.cluster] = (counts[r.cluster] ?? 0) + 1;
    }
    return counts;
  }, [positionedRepos]);

  const selectedRepo = useMemo(() => {
    if (!selectedRepoName) return null;
    const target = selectedRepoName.toLowerCase();
    return positionedRepos.find((r) => r.full_name.toLowerCase() === target) ?? null;
  }, [positionedRepos, selectedRepoName]);

  const hoveredRepo = useMemo(() => {
    if (!hoveredRepoName) return null;
    const k = hoveredRepoName.toLowerCase();
    return positionedRepos.find((r) => r.full_name.toLowerCase() === k) ?? null;
  }, [hoveredRepoName, positionedRepos]);

  // Filter matching repos & clusters for live typing + submitted search highlighting
  const effectiveQuery = (activeQuery || searchText).trim().toLowerCase();

  const { matchedRepoNames, matchedClusterIds, quickMatches, clusterMatches } = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const filterQ = effectiveQuery;

    const filterFn = (r: PositionedRepo, term: string) =>
      r.full_name.toLowerCase().includes(term) ||
      r.description.toLowerCase().includes(term) ||
      (r.language ?? '').toLowerCase().includes(term) ||
      r.topics.some((t) => t.toLowerCase().includes(term)) ||
      (CLUSTER_MAP[r.cluster]?.name.toLowerCase().includes(term) ?? false);

    const typedClusters = q
      ? CLUSTERS.filter(
          (c) =>
            c.name.toLowerCase().includes(q) ||
            c.shortName.toLowerCase().includes(q) ||
            c.keywords.some((k) => k.includes(q))
        )
      : [];

    const typedRepos = q
      ? positionedRepos
          .filter((r) => filterFn(r, q))
          .sort((a, b) => b.stargazers_count - a.stargazers_count)
          .slice(0, 8)
      : [];

    if (!filterQ) {
      return {
        matchedRepoNames: null,
        matchedClusterIds: null,
        quickMatches: typedRepos,
        clusterMatches: typedClusters,
      };
    }

    const rSet = new Set<string>();
    const cSet = new Set<ClusterId>();

    for (const r of positionedRepos) {
      if (filterFn(r, filterQ)) {
        rSet.add(r.full_name.toLowerCase());
        cSet.add(r.cluster);
      }
    }
    for (const c of CLUSTERS) {
      if (c.name.toLowerCase().includes(filterQ) || c.shortName.toLowerCase().includes(filterQ)) {
        cSet.add(c.id);
      }
    }

    return {
      matchedRepoNames: rSet,
      matchedClusterIds: cSet,
      quickMatches: typedRepos,
      clusterMatches: typedClusters,
    };
  }, [positionedRepos, searchText, effectiveQuery]);

  // Sorted list for the Quick List drawer
  const listRepos = useMemo(() => {
    const filtered = matchedRepoNames
      ? positionedRepos.filter((r) => matchedRepoNames.has(r.full_name.toLowerCase()))
      : activeClusterId
      ? positionedRepos.filter((r) => r.cluster === activeClusterId)
      : positionedRepos;
    return sortRepos(filtered, sortMode);
  }, [positionedRepos, matchedRepoNames, activeClusterId, sortMode]);

  // Cluster siblings list for Prev / Next stepping arrows on RepoDetailCard
  const { clusterSiblings, clusterPos } = useMemo(() => {
    if (!selectedRepo) return { clusterSiblings: [] as PositionedRepo[], clusterPos: null };
    const sibs = sortRepos(
      positionedRepos.filter((r) => r.cluster === selectedRepo.cluster),
      sortMode
    );
    const idx = sibs.findIndex(
      (r) => r.full_name.toLowerCase() === selectedRepo.full_name.toLowerCase()
    );
    return {
      clusterSiblings: sibs,
      clusterPos: idx >= 0 ? { index: idx, total: sibs.length } : null,
    };
  }, [positionedRepos, selectedRepo, sortMode]);

  // Merge newly fetched live GitHub repos cleanly without duplicating by id or full_name
  const mergeLiveRepos = useCallback((incoming: RepoItem[]): number => {
    if (incoming.length === 0) return 0;
    let addedCount = 0;
    setRawRepos((prev) => {
      const byName = new Map<string, RepoItem>();
      const seenIds = new Set<number>();
      for (const r of prev) {
        byName.set(r.full_name.toLowerCase(), r);
        if (r.id != null) seenIds.add(r.id);
      }
      for (const r of incoming) {
        const key = r.full_name.toLowerCase();
        const existing = byName.get(key);
        if (!existing && (r.id == null || !seenIds.has(r.id))) {
          addedCount++;
          byName.set(key, r);
          if (r.id != null) seenIds.add(r.id);
        } else if (existing) {
          byName.set(key, { ...existing, ...r, cluster: existing.cluster });
        }
      }
      return Array.from(byName.values());
    });
    return addedCount;
  }, [ensureTopicLoaded]);

  // Trigger Tier-2 lazy load for a topic's details ONLY when hovered repo ID changes
  const handleHoverRepoChange = useCallback(
    (repo: PositionedRepo | null) => {
      setHoveredRepoName(repo ? repo.full_name : null);
      if (repo && repo.isDetailsLoaded === false) {
        void ensureTopicLoaded(repo.cluster);
      }
    },
    [ensureTopicLoaded]
  );

  // Automatically load full details for a topic + optionally fetch extra live GitHub repos on click
  const expandClusterLive = useCallback(
    async (cluster: ClusterDef) => {
      void ensureTopicLoaded(cluster.id);
      if (expandedClustersRef.current.has(cluster.id)) return;
      expandedClustersRef.current.add(cluster.id);

      const res = await fetchClusterTopicRepos(cluster.id, cluster.primaryTopic, 100);
      if (res.data.length > 0) {
        const added = mergeLiveRepos(res.data);
        if (added > 0) {
          showToast(
            res.fromCache
              ? `Expanded ${cluster.shortName} (+${added} cached GitHub repos)`
              : `Expanded ${cluster.shortName} with +${added} live GitHub repos`,
            'success'
          );
        }
      } else if (res.rateLimited) {
        expandedClustersRef.current.delete(cluster.id);
        showToast(res.error || 'Rate limit reached — showing bundled cluster repos.', 'warning');
      }
    },
    [ensureTopicLoaded, mergeLiveRepos, showToast]
  );

  // Camera warp helpers
  const warpToUniverse = useCallback(() => {
    setActiveClusterId(null);
    setSelectedRepoName(null);
    setActiveQuery('');
    setSearchText('');
    setHoveredRepoName(null);
    setIsListOpen(false);
    setWarpTarget({
      type: 'universe',
      position: DEFAULT_CAMERA_POSITION,
      lookAt: DEFAULT_CAMERA_TARGET,
      duration: 1.05,
      id: warpSeqRef.current++,
    });
  }, [ensureTopicLoaded]);

  const warpToCluster = useCallback(
    (cluster: ClusterDef) => {
      setActiveClusterId(cluster.id);
      setSelectedRepoName(null);
      setHoveredRepoName(null);
      const [cx, cy, cz] = getScaledClusterCenter(cluster.id);
      const r = getScaledClusterRadius(cluster.id);
      // Smoothly frame this topic's own cohesive nebula cloud cleanly
      setWarpTarget({
        type: 'cluster',
        position: [cx, cy, cz + r * 3.1],
        lookAt: [cx, cy, cz],
        duration: 0.95,
        clusterId: cluster.id,
        id: warpSeqRef.current++,
      });
      void expandClusterLive(cluster);
    },
    [expandClusterLive]
  );

  const stepTopic = useCallback(
    (delta: number) => {
      const currentIdx = activeClusterId
        ? CLUSTERS.findIndex((c) => c.id === activeClusterId)
        : delta > 0
        ? -1
        : 0;
      const nextIdx = (currentIdx + delta + CLUSTERS.length) % CLUSTERS.length;
      const nextCluster = CLUSTERS[nextIdx];
      if (nextCluster) warpToCluster(nextCluster);
    },
    [activeClusterId, warpToCluster]
  );

  const warpToRepo = useCallback((repo: PositionedRepo, isSearchWarp = true) => {
    setSelectedRepoName(repo.full_name);
    setActiveClusterId(repo.cluster);
    setHoveredRepoName(null);
    if (repo.isDetailsLoaded === false) {
      void ensureTopicLoaded(repo.cluster);
    }

    const [rx, ry, rz] = repo.position;
    const [cx, cy, cz] = getScaledClusterCenter(repo.cluster);

    const dx = rx - cx;
    const dy = ry - cy;
    const dz = rz - cz;
    const len = Math.hypot(dx, dy, dz) || 1;
    const offset = isSearchWarp ? 11.5 : 13.5;

    setWarpTarget({
      type: 'repo',
      position: [rx + (dx / len) * offset * 0.42, ry + 1.4 + (dy / len) * offset * 0.22, rz + offset],
      lookAt: [rx, ry, rz],
      duration: isSearchWarp ? 1.35 : 0.9,
      clusterId: repo.cluster,
      repoName: repo.full_name,
      isSearchWarp,
      id: warpSeqRef.current++,
    });
  }, [ensureTopicLoaded]);

  const stepRepoInCluster = useCallback(
    (delta: number) => {
      if (!clusterPos || clusterSiblings.length <= 1) return;
      const nextIdx = (clusterPos.index + delta + clusterSiblings.length) % clusterSiblings.length;
      const nextRepo = clusterSiblings[nextIdx];
      if (nextRepo) warpToRepo(nextRepo, false);
    },
    [clusterPos, clusterSiblings, warpToRepo]
  );

  // Wait for positionedRepos update when a live repo was just added, then warp straight to it
  const pendingWarpNameRef = useRef<string | null>(null);
  useEffect(() => {
    if (!pendingWarpNameRef.current) return;
    const targetName = pendingWarpNameRef.current.toLowerCase();
    const found = positionedRepos.find((r) => r.full_name.toLowerCase() === targetName);
    if (found) {
      pendingWarpNameRef.current = null;
      warpToRepo(found, true);
    }
  }, [positionedRepos, warpToRepo]);

  // Handle Enter / Submit in the Search Bar with live GitHub API fallback
  const handleSearchSubmit = useCallback(
    async (rawInput: string) => {
      const query = rawInput.trim();
      if (!query) return;

      setActiveQuery(query);
      const qLower = query.toLowerCase();

      // 1. Exact owner/repo lookup
      if (isExactOwnerRepo(query)) {
        const local = positionedRepos.find((r) => r.full_name.toLowerCase() === qLower);
        if (local) {
          warpToRepo(local, true);
          return;
        }
        setIsSearching(true);
        const result = await fetchExactRepo(query);
        setIsSearching(false);
        if (result.data) {
          pendingWarpNameRef.current = result.data.full_name;
          mergeLiveRepos([result.data]);
          showToast(
            result.fromCache
              ? `Warping to ${result.data.full_name} (cached)`
              : `Found ${result.data.full_name} live on GitHub`,
            'success'
          );
          return;
        }
        showToast(result.error || `Could not find ${query}`, result.rateLimited ? 'warning' : 'error');
        return;
      }

      // 2. Check exact cluster name match first
      const exactCluster = CLUSTERS.find(
        (c) => c.name.toLowerCase() === qLower || c.shortName.toLowerCase() === qLower
      );
      if (exactCluster) {
        warpToCluster(exactCluster);
        return;
      }

      // 3. Local matches
      const localMatches = positionedRepos
        .filter(
          (r) =>
            r.full_name.toLowerCase().includes(qLower) ||
            r.description.toLowerCase().includes(qLower) ||
            (r.language ?? '').toLowerCase().includes(qLower) ||
            r.topics.some((t) => t.toLowerCase().includes(qLower))
        )
        .sort((a, b) => b.stargazers_count - a.stargazers_count);

      if (localMatches.length >= 3) {
        warpToRepo(localMatches[0], true);
        return;
      }

      // 4. Fallback to live GitHub search API when local coverage is sparse
      setIsSearching(true);
      const live = await searchGitHubRepos(query, 24);
      setIsSearching(false);

      if (live.data.length > 0) {
        const topLive = live.data[0];
        pendingWarpNameRef.current = topLive.full_name;
        mergeLiveRepos(live.data);
        showToast(
          live.fromCache
            ? `Loaded ${live.data.length} cached GitHub stars for “${query}”`
            : `Discovered ${live.data.length} live GitHub repos for “${query}”`,
          'success'
        );
        return;
      }

      if (localMatches.length > 0) {
        warpToRepo(localMatches[0], true);
        if (live.rateLimited) {
          showToast(live.error || 'Rate limit reached — showing local matches.', 'warning');
        }
        return;
      }

      // 5. Fallback to matching cluster keywords
      const kwCluster = CLUSTERS.find((c) => c.keywords.some((k) => qLower.includes(k) || k.includes(qLower)));
      if (kwCluster) {
        warpToCluster(kwCluster);
        showToast(`Warping to ${kwCluster.name}`, 'info');
        return;
      }

      showToast(
        live.error || `No GitHub repositories found for “${query}”.`,
        live.rateLimited ? 'warning' : 'info'
      );
    },
    [positionedRepos, warpToRepo, warpToCluster, mergeLiveRepos, showToast]
  );

  // Handle sort pill change — fetches fresh repos from GitHub API when "Newly Created" is clicked
  const handleSortChange = useCallback(
    async (mode: SortMode) => {
      setSortMode(mode);
      if (mode === 'newly-created' && !freshLoaded) {
        setIsFetchingFresh(true);
        const res = await fetchNewlyCreatedRepos(30, 30);
        setIsFetchingFresh(false);
        if (res.data.length > 0) {
          setFreshLoaded(true);
          mergeLiveRepos(res.data);
          showToast(
            res.fromCache
              ? `Highlighted ${res.data.length} newly created repos (cached)`
              : `Added ${res.data.length} newly created rising stars from GitHub`,
            'success'
          );
        } else if (res.error) {
          showToast(res.error, res.rateLimited ? 'warning' : 'info');
        }
      }
    },
    [freshLoaded, mergeLiveRepos, showToast]
  );

  // Global keyboard shortcuts: Enter (open selected repo), Esc (reset universe), / (focus search)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        Boolean(target?.isContentEditable);

      if (e.key === 'Escape') {
        if (isTokenOpen) {
          setIsTokenOpen(false);
          return;
        }
        if (inInput) {
          searchInputRef.current?.blur();
        }
        warpToUniverse();
        return;
      }

      if (e.key === '/' && !inInput && !isTokenOpen) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      if (e.key === '[' && !inInput && !isTokenOpen) {
        e.preventDefault();
        stepTopic(-1);
        return;
      }

      if (e.key === ']' && !inInput && !isTokenOpen) {
        e.preventDefault();
        stepTopic(1);
        return;
      }

      if (e.key === 'Enter' && !inInput && !isTokenOpen && selectedRepo) {
        e.preventDefault();
        window.open(selectedRepo.html_url, '_blank', 'noopener,noreferrer');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isTokenOpen, selectedRepo, warpToUniverse, stepTopic]);

  const handleSaveToken = useCallback(
    (nextToken: string) => {
      saveToken(nextToken);
      setToken(nextToken);
      showToast(
        nextToken
          ? 'GitHub token saved locally — higher API limits enabled.'
          : 'GitHub token removed.',
        'success'
      );
    },
    [showToast]
  );

  const activeCluster = activeClusterId ? CLUSTER_MAP[activeClusterId] : null;

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#050508]">
      {/* Full-viewport 3D Starburst Nebula Universe */}
      <GalaxyScene
        repos={positionedRepos}
        sortMode={sortMode}
        activeClusterId={activeClusterId}
        matchedRepoNames={matchedRepoNames}
        matchedClusterIds={matchedClusterIds}
        selectedRepoName={selectedRepoName}
        hoveredRepoName={hoveredRepoName}
        warpTarget={warpTarget}
        pointerPosRef={pointerPosRef}
        repoCounts={repoCounts}
        onHoverRepoChange={handleHoverRepoChange}
        onSelectRepo={(repo) => warpToRepo(repo, false)}
        onDoubleSelectRepo={(repo) => window.open(repo.html_url, '_blank', 'noopener,noreferrer')}
        onSelectCluster={warpToCluster}
        onBackgroundClick={() => setSelectedRepoName(null)}
        onWarpComplete={() => {}}
      />

      {/* Subtle corner brand mark */}
      <div className="pointer-events-none fixed left-4 top-4 z-20 hidden sm:left-5 sm:top-5 sm:flex sm:flex-col">
        <div className="flex items-center gap-2">
          <Sparkles className="h-3.5 w-3.5 text-violet-300/85" />
          <span className="text-[13px] font-medium tracking-wide text-white/88">
            GitHub Galaxy
          </span>
        </div>
        <span className="mt-0.5 pl-[22px] font-mono text-[10px] text-white/38">
          {positionedRepos.length.toLocaleString()} repos
          {activeCluster ? ` · ${activeCluster.shortName}` : ` · ${CLUSTERS.length} galaxies`}
        </span>
      </div>

      {/* Top Center Frosted Search Bar */}
      <SearchBar
        value={searchText}
        onChange={(v) => {
          setSearchText(v);
          if (!v.trim()) setActiveQuery('');
        }}
        onSubmit={handleSearchSubmit}
        onClear={() => {
          setSearchText('');
          setActiveQuery('');
        }}
        isSearching={isSearching}
        hasActiveSearch={Boolean(effectiveQuery)}
        matchCount={matchedRepoNames?.size ?? 0}
        quickMatches={quickMatches}
        clusterMatches={clusterMatches}
        onPickRepo={(repo) => {
          setSearchText(repo.full_name);
          setActiveQuery(repo.full_name);
          searchInputRef.current?.blur();
          warpToRepo(repo, true);
        }}
        onPickCluster={(cluster) => {
          setSearchText(cluster.name);
          setActiveQuery(cluster.name);
          searchInputRef.current?.blur();
          warpToCluster(cluster);
        }}
        inputRef={searchInputRef}
      />

      {/* Top Right Quick Controls */}
      <QuickControls
        isListOpen={isListOpen}
        hasToken={Boolean(token)}
        onResetView={warpToUniverse}
        onToggleList={() => {
          setIsListOpen((o) => {
            const next = !o;
            if (next && activeClusterId) void ensureTopicLoaded(activeClusterId);
            return next;
          });
        }}
        onOpenTokenModal={() => setIsTokenOpen(true)}
      />

      {/* Left Collapsible Quick List synced to camera warp */}
      <QuickListDrawer
        open={isListOpen}
        repos={listRepos}
        sortMode={sortMode}
        activeClusterName={activeCluster?.name ?? null}
        selectedRepoName={selectedRepoName}
        onSelectRepo={(repo) => warpToRepo(repo, true)}
        onClose={() => setIsListOpen(false)}
      />

      {/* Right Collapsible Selected Repo Card with < / > Prev/Next stepping */}
      <RepoDetailCard
        repo={selectedRepo}
        clusterPosition={clusterPos}
        onPrevRepo={() => stepRepoInCluster(-1)}
        onNextRepo={() => stepRepoInCluster(1)}
        onClose={() => setSelectedRepoName(null)}
        onJumpToCluster={warpToCluster}
      />

      {/* Compact Topic Switcher (< Topics > + Browse Cluster + [ / ] shortcuts) */}
      <TopicSwitcher
        activeClusterId={activeClusterId}
        repoCounts={repoCounts}
        isListOpen={isListOpen}
        onPrevTopic={() => stepTopic(-1)}
        onNextTopic={() => stepTopic(1)}
        onSelectTopic={warpToCluster}
        onBrowseCluster={() => {
          setIsListOpen((o) => {
            const next = !o;
            if (next && activeClusterId) void ensureTopicLoaded(activeClusterId);
            return next;
          });
        }}
      />

      {/* Bottom Center Sort Pill Bar */}
      <SortBar
        sortMode={sortMode}
        onChange={handleSortChange}
        isFetchingFresh={isFetchingFresh}
      />

      {/* Subtle bottom-left control hint (desktop) */}
      <div className="pointer-events-none fixed bottom-1.5 left-5 z-10 hidden whitespace-nowrap text-[10px] tracking-wide text-white/32 lg:block">
        Drag orbit · Right-drag / WASD pan · Scroll zoom · Enter open · Esc reset
      </div>

      {/* Cursor-following Dark Glass Hover Tooltip (zero-re-render ref transform, no backdrop-blur) */}
      <HoverTooltip repo={hoveredRepo} pointerPosRef={pointerPosRef} />

      {/* Optional GitHub Token Modal */}
      <TokenModal
        open={isTokenOpen}
        initialToken={token}
        onSave={handleSaveToken}
        onClose={() => setIsTokenOpen(false)}
      />

      {/* Subtle cosmic loading overlay while fetching public/data/repos.json */}
      {isCatalogLoading && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-[#050508]/65 backdrop-blur-sm">
          <div className="glass-panel flex items-center gap-3 rounded-full px-5 py-3 text-[13px] text-white/90">
            <Loader2 className="h-4 w-4 animate-spin text-violet-300" />
            <span>
              {loadedCount > 0
                ? `Mapping ${loadedCount.toLocaleString()} stars...`
                : 'Mapping GitHub Galaxy...'}
            </span>
          </div>
        </div>
      )}

      {catalogError && (
        <div className="glass-panel fixed left-1/2 top-24 z-50 -translate-x-1/2 rounded-full border-rose-400/35 px-4 py-2 text-[12px] text-rose-100">
          {catalogError}
        </div>
      )}

      {/* Subtle transient toast notification for live API / rate limits */}
      {toast && (
        <div
          key={toast.id}
          role="status"
          className={`glass-panel animate-panel-in fixed bottom-16 left-1/2 z-40 max-w-[90vw] -translate-x-1/2 rounded-full px-4 py-2 text-[11.5px] sm:bottom-[4.8rem] ${
            toast.tone === 'warning'
              ? 'border-amber-300/35 text-amber-100'
              : toast.tone === 'error'
              ? 'border-rose-400/35 text-rose-100'
              : toast.tone === 'success'
              ? 'border-emerald-300/30 text-emerald-100'
              : 'text-white/85'
          }`}
        >
          {toast.message}
        </div>
      )}
    </main>
  );
}

export default App;
