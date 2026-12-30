import { useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, List } from 'lucide-react';
import { CLUSTER_MAP, CLUSTERS } from '../data/clusters';
import type { ClusterDef, ClusterId } from '../types/galaxy';

interface TopicSwitcherProps {
  activeClusterId: ClusterId | null;
  repoCounts: Record<string, number>;
  isListOpen: boolean;
  onPrevTopic: () => void;
  onNextTopic: () => void;
  onSelectTopic: (cluster: ClusterDef) => void;
  onBrowseCluster: () => void;
}

export function TopicSwitcher({
  activeClusterId,
  repoCounts,
  isListOpen,
  onPrevTopic,
  onNextTopic,
  onSelectTopic,
  onBrowseCluster,
}: TopicSwitcherProps) {
  const [open, setOpen] = useState(false);
  const active = activeClusterId ? CLUSTER_MAP[activeClusterId] : null;
  const activeIdx = activeClusterId
    ? CLUSTERS.findIndex((c) => c.id === activeClusterId)
    : -1;

  return (
    <div className="fixed bottom-16 left-3 z-30 hidden sm:block md:bottom-8 md:left-5">
      <div className="relative">
        <div className="glass-panel flex items-center gap-0.5 rounded-full p-1">
          <button
            type="button"
            onClick={onPrevTopic}
            title="Previous topic ([)"
            aria-label="Previous topic"
            className="flex h-7 w-7 items-center justify-center rounded-full text-white/70 transition hover:bg-white/12 hover:text-white"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            className="flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] text-white/88 transition hover:bg-white/10"
            title="Switch topic galaxy"
          >
            {active ? (
              <>
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: active.midColor }}
                />
                <span className="max-w-[125px] truncate">{active.shortName}</span>
                <span className="font-mono text-[9.5px] text-white/40">
                  {activeIdx + 1}/{CLUSTERS.length}
                </span>
              </>
            ) : (
              <>
                <span className="text-white/75">Topics</span>
                <span className="font-mono text-[9.5px] text-white/40">{CLUSTERS.length}</span>
              </>
            )}
            <ChevronDown className={`h-3 w-3 text-white/45 transition ${open ? 'rotate-180' : ''}`} />
          </button>

          <button
            type="button"
            onClick={onNextTopic}
            title="Next topic (])"
            aria-label="Next topic"
            className="flex h-7 w-7 items-center justify-center rounded-full text-white/70 transition hover:bg-white/12 hover:text-white"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>

          {active && (
            <button
              type="button"
              onClick={onBrowseCluster}
              title={`Browse repos in ${active.shortName}`}
              className={`ml-0.5 flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium transition ${
                isListOpen
                  ? 'border-white/30 bg-white/18 text-white'
                  : 'border-white/10 bg-white/[0.06] text-white/80 hover:border-white/25 hover:text-white'
              }`}
            >
              <List className="h-3 w-3" />
              <span className="hidden lg:inline">Browse Cluster</span>
            </button>
          )}
        </div>

        {open && (
          <div className="glass-panel galaxy-scroll animate-panel-in absolute bottom-11 left-0 max-h-72 w-64 overflow-y-auto rounded-2xl p-1.5">
            {CLUSTERS.map((cluster) => {
              const isSelected = cluster.id === activeClusterId;
              const count = repoCounts[cluster.id] ?? 0;
              return (
                <button
                  key={cluster.id}
                  type="button"
                  onClick={() => {
                    onSelectTopic(cluster);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-[11.5px] transition ${
                    isSelected
                      ? 'bg-white/16 text-white'
                      : 'text-white/75 hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: cluster.midColor }}
                    />
                    <span className="truncate">{cluster.shortName}</span>
                  </span>
                  <span className="ml-2 shrink-0 font-mono text-[10px] text-white/40">
                    {count.toLocaleString()}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
