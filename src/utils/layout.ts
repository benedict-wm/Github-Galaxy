import { CLUSTER_MAP, CLUSTERS } from '../data/clusters';
import type { ClusterId, PositionedRepo, RepoItem } from '../types/galaxy';
import { computeHypeScore } from './scoring';

/** Deterministic PRNG (Mulberry32) so cloud positions never jump between renders */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export interface ClusterShapeMeta {
  center: [number, number, number];
  labelCenter: [number, number, number];
  radius: number;
  aspectX: number;
  aspectY: number;
  rotation: number;
  armCount: number;
  armPhase: number;
  seed: number;
}

const GOLDEN_ANGLE = 2.399963229728653; // 137.508°
const OVAL_RX = 40;
const OVAL_RY = 24;
const SHALLOW_Z = 3.2;

const shapeCache = new Map<ClusterId, ClusterShapeMeta>();

function computeOrganicShapeParams(
  clusterId: ClusterId
): Omit<ClusterShapeMeta, 'center' | 'labelCenter' | 'radius'> {
  const seed = hashString(`shape:${clusterId}`);
  const rng = mulberry32(seed);
  const aspectX = 0.8 + rng() * 0.56; // 0.80..1.36 irregular oval stretch
  const aspectY = 0.74 + rng() * 0.44; // 0.74..1.18
  const rotation = rng() * Math.PI * 2;
  const armCount = 3 + Math.floor(rng() * 3); // 3..5 irregular nebula arms/tendrils
  const armPhase = rng() * Math.PI * 2;
  return {
    aspectX,
    aspectY,
    rotation,
    armCount,
    armPhase,
    seed: (seed % 1000) / 1000,
  };
}

// Compute initial fallback golden-angle spiral centers before repo counts load
function computePhyllotaxisCenters(
  countsById: Map<ClusterId, number>
): Record<ClusterId, [number, number, number]> {
  const map = {} as Record<ClusterId, [number, number, number]>;
  const total = CLUSTERS.length;

  // Largest clusters nestle organically toward the center, smaller ones on soft outer edges
  const orderedIds = [...CLUSTERS]
    .sort((a, b) => (countsById.get(b.id) ?? 0) - (countsById.get(a.id) ?? 0))
    .map((c) => c.id);

  for (let i = 0; i < total; i++) {
    const id = orderedIds[i];
    const rng = mulberry32(hashString(`phyllo:${id}`));
    const angle = i * GOLDEN_ANGLE + 0.35 + (rng() - 0.5) * 0.22;
    const rNorm = Math.sqrt((i + 0.55) / total);
    const jx = (rng() - 0.5) * 2.8;
    const jy = (rng() - 0.5) * 2.0;
    const jz = (rng() - 0.5) * 2 * SHALLOW_Z;

    map[id] = [
      Math.cos(angle) * rNorm * OVAL_RX + jx,
      Math.sin(angle) * rNorm * OVAL_RY + jy,
      jz,
    ];
  }

  // Tight organic collision pass (~1.18–1.28x cluster radius) so outer star edges gently kiss & mingle
  for (let iter = 0; iter < 120; iter++) {
    if (iter < 40) {
      for (let i = 0; i < total; i++) {
        const p = map[orderedIds[i]];
        p[0] *= 0.994;
        p[1] *= 0.993;
      }
    }

    for (let i = 0; i < total; i++) {
      const idA = orderedIds[i];
      const rA = getClusterRadiusForCount(countsById.get(idA) ?? 100);
      for (let j = i + 1; j < total; j++) {
        const idB = orderedIds[j];
        const rB = getClusterRadiusForCount(countsById.get(idB) ?? 100);
        const minDist = (rA + rB) * 0.68; // ~1.2–1.35x average radius: tight unified cloud!

        const a = map[idA];
        const b = map[idB];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const dist = Math.hypot(dx, dy) || 0.001;

        if (dist < minDist) {
          const push = (minDist - dist) * 0.38;
          const ux = dx / dist;
          const uy = dy / dist;
          a[0] -= ux * push;
          a[1] -= uy * push;
          b[0] += ux * push;
          b[1] += uy * push;
        }
      }
    }

    for (let i = 0; i < total; i++) {
      const p = map[orderedIds[i]];
      const ellip = Math.hypot(p[0] / OVAL_RX, p[1] / OVAL_RY);
      if (ellip > 1.0) {
        const s = 1.0 / ellip;
        p[0] *= s;
        p[1] *= s;
      }
      p[2] = Math.max(-SHALLOW_Z, Math.min(SHALLOW_Z, p[2]));
    }
  }

  return map;
}

/**
 * Nudges ONLY the floating text labels slightly so ZERO labels overlap
 * without pushing the star clusters far apart.
 */
function computeNudgedLabelCenters(
  centers: Record<ClusterId, [number, number, number]>
): Record<ClusterId, [number, number, number]> {
  const labels = {} as Record<ClusterId, [number, number, number]>;
  const ids = CLUSTERS.map((c) => c.id);

  for (const id of ids) {
    const c = centers[id];
    labels[id] = [c[0], c[1], c[2]];
  }

  const minBoxX = 9.0;
  const minBoxY = 3.2;
  const maxNudgeX = 3.8;
  const maxNudgeY = 2.6;

  for (let iter = 0; iter < 60; iter++) {
    for (let i = 0; i < ids.length; i++) {
      const a = labels[ids[i]];
      for (let j = i + 1; j < ids.length; j++) {
        const b = labels[ids[j]];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        if (Math.abs(dx) < minBoxX && Math.abs(dy) < minBoxY) {
          const pushY = (minBoxY - Math.abs(dy)) * 0.36;
          const pushX = (minBoxX - Math.abs(dx)) * 0.14;
          const dirY = dy >= 0 ? 1 : -1;
          const dirX = dx >= 0 ? 1 : -1;
          a[0] -= dirX * pushX;
          a[1] -= dirY * pushY;
          b[0] += dirX * pushX;
          b[1] += dirY * pushY;
        }
      }
    }

    // Tether each label tightly near its own cluster center
    for (const id of ids) {
      const base = centers[id];
      const lbl = labels[id];
      lbl[0] = base[0] + Math.max(-maxNudgeX, Math.min(maxNudgeX, lbl[0] - base[0]));
      lbl[1] = base[1] + Math.max(-maxNudgeY, Math.min(maxNudgeY, lbl[1] - base[1]));
    }
  }

  return labels;
}

// Seed initial shapes before async repos load
const initialCenters = computePhyllotaxisCenters(new Map());
const initialLabels = computeNudgedLabelCenters(initialCenters);
for (const c of CLUSTERS) {
  shapeCache.set(c.id, {
    center: initialCenters[c.id],
    labelCenter: initialLabels[c.id],
    radius: 5.6,
    ...computeOrganicShapeParams(c.id),
  });
}

export function getClusterShape(clusterId: ClusterId): ClusterShapeMeta {
  return (
    shapeCache.get(clusterId) ?? {
      center: [0, 0, 0],
      labelCenter: [0, 0, 0],
      radius: 5.6,
      aspectX: 1,
      aspectY: 1,
      rotation: 0,
      armCount: 4,
      armPhase: 0,
      seed: 0.5,
    }
  );
}

export function getScaledClusterCenter(clusterId: ClusterId): [number, number, number] {
  return getClusterShape(clusterId).center;
}

export function getClusterRadiusForCount(count: number): number {
  return Math.min(7.2, 3.6 + Math.sqrt(Math.max(1, count)) * 0.14);
}

export function getScaledClusterRadius(clusterId: ClusterId): number {
  return getClusterShape(clusterId).radius;
}

/**
 * Fast O(N) spatial-grid repulsion pass keeping stars evenly spaced inside
 * each irregular nebula cluster without clumping onto a single pixel.
 */
function relaxClusterPositions(
  offsets: Float32Array,
  count: number,
  maxRadius: number,
  zScale: number
): void {
  if (count <= 1) return;

  const volume = (4 / 3) * Math.PI * maxRadius * maxRadius * (maxRadius * zScale);
  const idealSpacing = Math.cbrt(volume / count) * 0.58;
  const minSep = Math.max(0.28, Math.min(0.75, idealSpacing));
  const minSepSq = minSep * minSep;
  const invCell = 1 / minSep;
  const cellKey = (cx: number, cy: number, cz: number) => `${cx},${cy},${cz}`;

  for (let iter = 0; iter < 2; iter++) {
    const grid = new Map<string, number[]>();
    for (let i = 0; i < count; i++) {
      const ix = Math.floor(offsets[i * 3] * invCell);
      const iy = Math.floor(offsets[i * 3 + 1] * invCell);
      const iz = Math.floor(offsets[i * 3 + 2] * invCell);
      const k = cellKey(ix, iy, iz);
      const bucket = grid.get(k);
      if (bucket) bucket.push(i);
      else grid.set(k, [i]);
    }

    for (let i = 0; i < count; i++) {
      const ax = offsets[i * 3];
      const ay = offsets[i * 3 + 1];
      const az = offsets[i * 3 + 2];
      const cx = Math.floor(ax * invCell);
      const cy = Math.floor(ay * invCell);
      const cz = Math.floor(az * invCell);

      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dz = -1; dz <= 1; dz++) {
            const bucket = grid.get(cellKey(cx + dx, cy + dy, cz + dz));
            if (!bucket) continue;
            for (let bIdx = 0; bIdx < bucket.length; bIdx++) {
              const j = bucket[bIdx];
              if (j <= i) continue;
              let vx = offsets[j * 3] - ax;
              let vy = offsets[j * 3 + 1] - ay;
              let vz = offsets[j * 3 + 2] - az;
              const dSq = vx * vx + vy * vy + vz * vz;
              if (dSq >= minSepSq) continue;

              const d = Math.sqrt(dSq);
              if (d < 0.0001) {
                vx = 1;
                vy = 0.2;
                vz = 0.05;
              } else {
                vx /= d;
                vy /= d;
                vz /= d;
              }
              const push = (minSep - d) * 0.35;
              offsets[i * 3] -= vx * push;
              offsets[i * 3 + 1] -= vy * push;
              offsets[i * 3 + 2] -= vz * push;
              offsets[j * 3] += vx * push;
              offsets[j * 3 + 1] += vy * push;
              offsets[j * 3 + 2] += vz * push;
            }
          }
        }
      }
    }
  }
}

export function layoutRepositories(repos: RepoItem[]): PositionedRepo[] {
  const grouped = new Map<ClusterId, RepoItem[]>();
  const countsById = new Map<ClusterId, number>();

  for (const repo of repos) {
    const arr = grouped.get(repo.cluster) ?? [];
    arr.push(repo);
    grouped.set(repo.cluster, arr);
    countsById.set(repo.cluster, (countsById.get(repo.cluster) ?? 0) + 1);
  }

  // Recompute golden-angle organic cloud centers + nudged labels using live repo counts
  const centers = computePhyllotaxisCenters(countsById);
  const labelCenters = computeNudgedLabelCenters(centers);
  for (const c of CLUSTERS) {
    const count = countsById.get(c.id) ?? 0;
    shapeCache.set(c.id, {
      center: centers[c.id],
      labelCenter: labelCenters[c.id],
      radius: getClusterRadiusForCount(count),
      ...computeOrganicShapeParams(c.id),
    });
  }

  let minLogStar = Infinity;
  let maxLogStar = -Infinity;
  for (const r of repos) {
    const ls = Math.log10(Math.max(1, r.stargazers_count + 1));
    if (ls < minLogStar) minLogStar = ls;
    if (ls > maxLogStar) maxLogStar = ls;
  }
  const logStarSpan = Math.max(0.001, maxLogStar - minLogStar);

  const hypeValues = repos.map((r) => computeHypeScore(r));
  const sortedHype = [...hypeValues].sort((a, b) => b - a);
  const trendingThreshold = sortedHype[Math.floor(sortedHype.length * 0.08)] ?? 0;
  const maxHype = sortedHype[0] || 1;
  const minHype = sortedHype[sortedHype.length - 1] || 0;
  const hypeSpan = Math.max(0.001, maxHype - minHype);

  const positioned: PositionedRepo[] = [];
  let indexCounter = 0;

  for (const [clusterId, list] of grouped.entries()) {
    const cluster = CLUSTER_MAP[clusterId];
    if (!cluster) continue;
    const shape = getClusterShape(clusterId);
    const [cx, cy, cz] = shape.center;
    const cosRot = Math.cos(shape.rotation);
    const sinRot = Math.sin(shape.rotation);
    const radius = shape.radius;
    const zScale = 0.44;

    const sorted = [...list].sort((a, b) => b.stargazers_count - a.stargazers_count);
    const count = sorted.length;
    const denom = Math.max(1, count - 1);
    const offsets = new Float32Array(count * 3);
    const seeds = new Float32Array(count);

    for (let rankIdx = 0; rankIdx < count; rankIdx++) {
      const repo = sorted[rankIdx];
      const rng = mulberry32(hashString(repo.full_name.toLowerCase()));
      const normRank = 1 - rankIdx / denom;

      // Choose either one of 3–5 irregular nebula tendrils/arms (62%) or soft organic core haze (38%)
      let angle: number;
      let armReach = 1.0;

      if (rng() < 0.62) {
        const armIdx = Math.floor(rng() * shape.armCount);
        const armCenter = shape.armPhase + (armIdx / shape.armCount) * Math.PI * 2;
        const jitterAngle = (rng() - 0.5) * 0.92;
        angle = armCenter + jitterAngle;
        // Feathery irregular tendril length per arm
        const armBoost = 0.92 + 0.34 * Math.sin(armIdx * 2.1 + shape.seed * 6.28);
        armReach = armBoost * (1.0 - Math.min(0.45, Math.abs(jitterAngle) * 0.38));
      } else {
        angle = rng() * Math.PI * 2;
        armReach = 0.72 + 0.2 * Math.sin(angle * shape.armCount + shape.armPhase);
      }

      // Denser softly glowing core tapering gracefully outward along irregular arms
      const radialRand = Math.pow(rng(), 0.85);
      const rankBias = 0.05 + (1 - normRank) * 0.85;
      const rNorm = Math.max(0.04, Math.min(1.08, (radialRand * 0.66 + rankBias * 0.34) * armReach));
      const r = rNorm * radius;

      // Apply cluster-unique ellipse squash/stretch + rotation so NO two clusters look like round polka dots
      const lx = Math.cos(angle) * r * shape.aspectX;
      const ly = Math.sin(angle) * r * shape.aspectY;
      const rx = lx * cosRot - ly * sinRot;
      const ry = lx * sinRot + ly * cosRot;
      const rz = (rng() - 0.5) * 2 * radius * zScale * Math.max(0.25, 1.0 - rNorm * 0.55);

      offsets[rankIdx * 3] = rx;
      offsets[rankIdx * 3 + 1] = ry;
      offsets[rankIdx * 3 + 2] = rz;
      seeds[rankIdx] = rng();
    }

    relaxClusterPositions(offsets, count, radius * 1.15, zScale);

    for (let rankIdx = 0; rankIdx < count; rankIdx++) {
      const repo = sorted[rankIdx];
      const normRank = 1 - rankIdx / denom;
      const rawHype = computeHypeScore(repo);
      const trendingScore = Math.max(0, Math.min(1, (rawHype - minHype) / hypeSpan));
      const isTrending = rawHype >= trendingThreshold || Boolean(repo.isFresh);

      const logNorm = Math.max(
        0,
        Math.min(1, (Math.log10(Math.max(1, repo.stargazers_count + 1)) - minLogStar) / logStarSpan)
      );
      // Slightly brighter/larger core stars fading gently at wispy outer tendril tips
      const baseSize = 0.44 + logNorm * 0.86 + Math.pow(normRank, 1.8) * 0.22;

      positioned.push({
        ...repo,
        index: indexCounter++,
        position: [
          cx + offsets[rankIdx * 3],
          cy + offsets[rankIdx * 3 + 1],
          cz + offsets[rankIdx * 3 + 2],
        ],
        normRank,
        trendingScore,
        isTrending,
        baseSize,
        seed: seeds[rankIdx],
      });
    }
  }

  return positioned;
}
