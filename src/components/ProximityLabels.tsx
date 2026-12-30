import { useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { CLUSTER_MAP } from '../data/clusters';
import type { ClusterId, PositionedRepo } from '../types/galaxy';
import { formatCompactNumber } from '../utils/format';

interface ProximityLabelsProps {
  repos: PositionedRepo[];
  activeClusterId: ClusterId | null;
  selectedRepoName: string | null;
  hoveredRepoName: string | null;
  onSelectRepo: (repo: PositionedRepo) => void;
}

interface LabelEntry {
  repo: PositionedRepo;
  dist: number;
}

/**
 * Non-blocking proximity pill labels:
 * - Strict pointer-events: none so pills NEVER block clicking tiny stars underneath.
 * - 2D screen-space bounding-box collision culling prevents overlapping pills (e.g. mui/webpack).
 */
export function ProximityLabels({
  repos,
  activeClusterId,
  selectedRepoName,
  hoveredRepoName,
}: ProximityLabelsProps) {
  const { camera, size } = useThree();
  const [nearby, setNearby] = useState<LabelEntry[]>([]);
  const lastCheckRef = useRef(0);
  const lastSignatureRef = useRef('');
  const tmpVec = useMemo(() => new THREE.Vector3(), []);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (t - lastCheckRef.current < 0.22) return;
    lastCheckRef.current = t;

    const selLower = selectedRepoName?.toLowerCase() ?? '';
    const maxDist = activeClusterId ? 32 : 24;
    const candidates: LabelEntry[] = [];

    for (let i = 0; i < repos.length; i++) {
      const repo = repos[i];
      const isSelected = repo.full_name.toLowerCase() === selLower;
      if (activeClusterId && repo.cluster !== activeClusterId && !isSelected) continue;

      tmpVec.set(repo.position[0], repo.position[1], repo.position[2]);
      const dist = camera.position.distanceTo(tmpVec);
      if (dist < maxDist || isSelected) {
        candidates.push({ repo, dist });
      }
    }

    // Prioritize selected star, then 10k+/50k+ landmarks, then closest distance
    candidates.sort((a, b) => {
      const aSel = a.repo.full_name.toLowerCase() === selLower ? -1000 : 0;
      const bSel = b.repo.full_name.toLowerCase() === selLower ? -1000 : 0;
      const aLandmark =
        a.repo.stargazers_count >= 50000 ? -24 : a.repo.stargazers_count >= 10000 ? -16 : 0;
      const bLandmark =
        b.repo.stargazers_count >= 50000 ? -24 : b.repo.stargazers_count >= 10000 ? -16 : 0;
      const aScore = a.dist + aLandmark - a.repo.normRank * 8 + aSel;
      const bScore = b.dist + bLandmark - b.repo.normRank * 8 + bSel;
      return aScore - bScore;
    });

    // 2D screen-space bounding-box check prevents overlapping pills
    const placedBoxes: { x1: number; y1: number; x2: number; y2: number }[] = [];
    const accepted: LabelEntry[] = [];
    const boxHalfH = 13;
    const padX = 10;

    camera.updateMatrixWorld();

    for (let i = 0; i < candidates.length && accepted.length < 14; i++) {
      const entry = candidates[i];
      const isSelected = entry.repo.full_name.toLowerCase() === selLower;

      tmpVec.set(entry.repo.position[0], entry.repo.position[1] + 0.45, entry.repo.position[2]);
      tmpVec.project(camera);
      if (tmpVec.z < -1 || tmpVec.z > 1) continue;

      const sx = (tmpVec.x * 0.5 + 0.5) * size.width;
      const sy = (-tmpVec.y * 0.5 + 0.5) * size.height;

      // Approximate rendered pill width from repo name length + star badge
      const estHalfW = Math.min(130, 34 + entry.repo.full_name.length * 3.2) + padX;
      const box = {
        x1: sx - estHalfW,
        x2: sx + estHalfW,
        y1: sy - boxHalfH,
        y2: sy + boxHalfH,
      };

      if (!isSelected) {
        let collides = false;
        for (let b = 0; b < placedBoxes.length; b++) {
          const o = placedBoxes[b];
          if (box.x1 < o.x2 && box.x2 > o.x1 && box.y1 < o.y2 && box.y2 > o.y1) {
            collides = true;
            break;
          }
        }
        if (collides) continue;
      }

      placedBoxes.push(box);
      accepted.push(entry);
    }

    const sig = accepted.map((e) => `${e.repo.full_name}:${Math.round(e.dist / 3)}`).join('|');
    if (sig !== lastSignatureRef.current) {
      lastSignatureRef.current = sig;
      setNearby(accepted);
    }
  });

  if (nearby.length === 0) return null;

  return (
    <group>
      {nearby.map(({ repo, dist }) => {
        const isSelected = selectedRepoName?.toLowerCase() === repo.full_name.toLowerCase();
        const isHovered = hoveredRepoName?.toLowerCase() === repo.full_name.toLowerCase();
        if (isHovered && !isSelected) return null;

        const maxDist = activeClusterId ? 32 : 24;
        const fade = isSelected
          ? 1
          : THREE.MathUtils.clamp((maxDist - dist) / (maxDist * 0.55), 0.16, 0.92);
        const cluster = CLUSTER_MAP[repo.cluster];

        return (
          <Html
            key={repo.full_name}
            position={[repo.position[0], repo.position[1] + 0.45, repo.position[2]]}
            center
            zIndexRange={[8, 0]}
            style={{ pointerEvents: 'none', opacity: fade, transition: 'opacity 180ms ease' }}
          >
            <div
              style={{ pointerEvents: 'none' }}
              className={`flex items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-0.5 select-none ${
                isSelected
                  ? 'glass-panel border-white/30 text-white scale-105'
                  : 'bg-[#050508]/68 border border-white/10 text-white/85'
              }`}
            >
              <span
                className="h-1.5 w-1.5 rounded-full shrink-0"
                style={{ backgroundColor: cluster?.midColor ?? '#E2E8F0' }}
              />
              <span className="star-label-text font-mono text-[9.5px] tracking-tight">
                {repo.full_name}
              </span>
              <span
                className={`text-[9px] ${
                  repo.stargazers_count >= 10000 ? 'text-amber-200/85' : 'text-white/45'
                }`}
              >
                {repo.stargazers_count >= 10000 ? '✦ ' : ''}
                {formatCompactNumber(repo.stargazers_count)}
              </span>
            </div>
          </Html>
        );
      })}
    </group>
  );
}
