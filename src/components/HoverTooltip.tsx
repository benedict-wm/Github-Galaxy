import { useEffect, useRef } from 'react';
import { Star } from 'lucide-react';
import { CLUSTER_MAP } from '../data/clusters';
import type { PositionedRepo } from '../types/galaxy';
import { formatCompactNumber, getLanguageColor } from '../utils/format';

interface HoverTooltipProps {
  repo: PositionedRepo | null;
  pointerPosRef: React.MutableRefObject<{ x: number; y: number }>;
}

/**
 * Zero-re-render GPU-composited tooltip:
 * - Position is updated strictly via ref + translate3d() on rAF / pointermove (zero React state updates for x/y).
 * - Uses crisp opaque dark surface (no live backdrop-blur over WebGL) for silky 60 FPS tracking.
 */
export function HoverTooltip({ repo, pointerPosRef }: HoverTooltipProps) {
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = boxRef.current;
    if (!el || !repo) return;

    let rafId = 0;

    const applyPosition = () => {
      const { x, y } = pointerPosRef.current;
      const left = Math.min(window.innerWidth - 292, Math.max(12, x + 16));
      const top = Math.min(window.innerHeight - 138, Math.max(12, y - 14));
      el.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    };

    // Place immediately at cursor on mount so it never flashes at (0,0)
    applyPosition();

    const handleMove = (e: PointerEvent) => {
      pointerPosRef.current.x = e.clientX;
      pointerPosRef.current.y = e.clientY;
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        applyPosition();
      });
    };

    window.addEventListener('pointermove', handleMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handleMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [repo, pointerPosRef]);

  if (!repo) return null;

  const cluster = CLUSTER_MAP[repo.cluster];

  return (
    <div
      ref={boxRef}
      style={{ left: 0, top: 0, willChange: 'transform' }}
      className="pointer-events-none fixed z-50 w-[276px] rounded-2xl border border-white/15 bg-[#0b0d14] p-3 shadow-2xl"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{
              backgroundColor: cluster?.midColor ?? '#b794ff',
            }}
          />
          <span className="truncate font-mono text-[12px] font-medium text-white">
            {repo.full_name}
          </span>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-0.5">
          <span className="flex items-center gap-1 font-mono text-[11px] text-amber-200/90">
            <Star className="h-3 w-3 fill-amber-300/80 text-amber-300" />
            {formatCompactNumber(repo.stargazers_count)}
          </span>
          {repo.stargazers_count >= 10000 && (
            <span className="rounded-full border border-amber-300/25 bg-amber-300/10 px-1.5 py-[1px] text-[8.5px] font-medium tracking-wide text-amber-200/90">
              {repo.stargazers_count >= 50000 ? '✦ 50k+ Mega' : '✦ 10k+ Landmark'}
            </span>
          )}
        </div>
      </div>

      <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-relaxed text-white/65">
        {repo.description ||
          (repo.isDetailsLoaded === false
            ? 'Loading repository details...'
            : 'Public GitHub repository.')}
      </p>

      <div className="mt-2 flex items-center justify-between text-[10.5px] text-white/45">
        <div className="flex items-center gap-1.5">
          {repo.language ? (
            <>
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: getLanguageColor(repo.language) }}
              />
              <span>{repo.language}</span>
            </>
          ) : (
            <span>Multi-language</span>
          )}
        </div>
        <span className="truncate pl-2" style={{ color: cluster?.accentColor ?? '#c4b5fd' }}>
          {cluster?.shortName}
        </span>
      </div>
    </div>
  );
}
