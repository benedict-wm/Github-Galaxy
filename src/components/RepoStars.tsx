import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { CLUSTER_MAP, CLUSTERS } from '../data/clusters';
import type { ClusterId, PositionedRepo, SortMode } from '../types/galaxy';
import { getClusterShape } from '../utils/layout';
import { computeNormalizedSortWeights } from '../utils/scoring';

interface RepoStarsProps {
  repos: PositionedRepo[];
  sortMode: SortMode;
  activeClusterId: ClusterId | null;
  matchedRepoNames: Set<string> | null;
  selectedRepoName: string | null;
  warpFactorRef: React.MutableRefObject<number>;
  pointerPosRef: React.MutableRefObject<{ x: number; y: number }>;
  onHoverRepoChange: (repo: PositionedRepo | null) => void;
  onSelect: (repo: PositionedRepo) => void;
  onDoubleSelect: (repo: PositionedRepo) => void;
  onMissClick: () => void;
}

const STAR_VERT = /* glsl */ `
  attribute float aSize;
  attribute float aWeight;
  attribute float aSeed;
  attribute float aMatch;
  attribute float aClusterFocus;
  attribute float aSelected;
  attribute float aTier; // 0 = regular (<10k), 1 = 10k+ landmark, 2 = 50k+ mega
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSearchDim;
  uniform float uClusterDim;
  uniform float uWarp;
  uniform float uZoomBoost; // 0 in macro view -> 1 when zoomed inside a cluster
  varying vec3 vColor;
  varying float vAlpha;
  varying float vTier;

  void main() {
    vColor = color;
    vTier = aTier;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float dist = max(1.5, -mvPosition.z);

    float twinkleSpeed = mix(1.4 + aSeed * 1.8, 0.85 + aSeed * 0.55, step(1.5, aTier));
    float twinkleAmp = mix(0.08, 0.16, step(1.5, aTier));
    float twinkle = (1.0 - twinkleAmp * 0.5) + twinkleAmp * sin(uTime * twinkleSpeed + aSeed * 37.0);

    float searchFactor = mix(1.0, mix(0.14, 1.0, aMatch), uSearchDim);
    float clusterFactor = mix(1.0, mix(0.24, 1.0, aClusterFocus), uClusterDim);
    float focusBoost = aSelected;

    float isLandmark = step(0.5, aTier);
    float isMega = step(1.5, aTier);
    float tierSizeMult = 1.0 + isLandmark * 0.95 + isMega * 0.35;

    float weightSize = 0.78 + aWeight * 0.48;
    // Clear, readable opacity: 0.55–0.75 in macro view, 0.72–0.90 when zoomed in
    float baseRegularAlpha = mix(0.55 + aWeight * 0.2, 0.72 + aWeight * 0.18, uZoomBoost);
    float weightAlpha = mix(baseRegularAlpha, 0.8 + aWeight * 0.18, isLandmark);

    vAlpha = clamp(
      max(weightAlpha * twinkle * searchFactor * clusterFactor, focusBoost),
      0.1,
      1.0
    );

    float size = aSize * weightSize * tierSizeMult * (1.0 + focusBoost * 0.45) * uPixelRatio * (138.0 / dist) * (1.0 + uWarp * 0.2);
    // Larger, sharper star sizes: <10k = 4.5..7.5px | 10k+ = 9.5..14px | 50k+ = 11.5..17px
    float minPx = mix(mix(4.5, 5.2, uZoomBoost), mix(9.5, 11.5, isMega), isLandmark);
    float maxPx = mix(mix(7.5, 8.8, uZoomBoost), mix(14.0, 17.5, isMega), isLandmark);
    gl_PointSize = clamp(size, minPx, maxPx);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const STAR_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vTier;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;

    if (vTier < 0.5) {
      float core = smoothstep(0.32, 0.06, d);
      float halo = pow(max(0.0, 1.0 - d * 2.0), 3.2);
      float alpha = clamp((core * 0.92 + halo * 0.26) * vAlpha, 0.0, 1.0);
      if (alpha < 0.02) discard;
      gl_FragColor = vec4(vColor, alpha);
      return;
    }

    float isMega = step(1.5, vTier);
    float raySharpness = mix(24.0, 32.0, isMega);
    float rayReach = mix(4.6, 3.6, isMega);
    float rayH = exp(-abs(uv.y) * raySharpness) * exp(-abs(uv.x) * rayReach);
    float rayV = exp(-abs(uv.x) * raySharpness) * exp(-abs(uv.y) * rayReach);
    float flare = clamp((rayH + rayV) * mix(0.88, 1.05, isMega), 0.0, 1.0);

    float diamond = smoothstep(0.18, 0.02, abs(uv.x) + abs(uv.y));
    float pinpoint = exp(-d * d * 170.0);
    float ringR = mix(0.36, 0.4, isMega);
    float ring = exp(-pow((d - ringR) * 32.0, 2.0)) * mix(0.28, 0.35, isMega);

    float alpha = clamp((flare * 0.92 + diamond * 0.85 + pinpoint * 0.95 + ring) * vAlpha, 0.0, 1.0);
    if (alpha < 0.02) discard;
    vec3 col = mix(vColor, vec3(1.0), pinpoint * 0.42);
    gl_FragColor = vec4(col, alpha);
  }
`;

// Single-point GPU ring shader moved imperatively via ref.position (ZERO BufferGeometry rebuilds on hover!)
const FOCUS_RING_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uBaseSize;
  varying float vPulse;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float dist = max(1.8, -mvPosition.z);
    vPulse = 0.5 + 0.5 * sin(uTime * 3.0);
    gl_PointSize = clamp((uBaseSize + vPulse * 0.75) * uPixelRatio * (220.0 / dist), 14.0, 74.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FOCUS_RING_FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying float vPulse;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float ringRadius = 0.37 + vPulse * 0.035;
    float ring = exp(-pow((d - ringRadius) * 26.0, 2.0));
    float alpha = ring * (0.85 + 0.15 * vPulse);
    if (alpha < 0.02) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

const CLICK_DRAG_MAX_PX = 8;
const DOUBLE_CLICK_MS = 350;
const HOVER_THROTTLE_MS = 50;

export function RepoStars({
  repos,
  sortMode,
  activeClusterId,
  matchedRepoNames,
  selectedRepoName,
  warpFactorRef,
  pointerPosRef,
  onHoverRepoChange,
  onSelect,
  onDoubleSelect,
  onMissClick,
}: RepoStarsProps) {
  const { camera, gl } = useThree();
  const starMatRef = useRef<THREE.ShaderMaterial>(null);
  const hoverRingMeshRef = useRef<THREE.Points>(null);
  const hoverRingMatRef = useRef<THREE.ShaderMaterial>(null);
  const selectRingMeshRef = useRef<THREE.Points>(null);
  const selectRingMatRef = useRef<THREE.ShaderMaterial>(null);

  const hoveredRepoRef = useRef<PositionedRepo | null>(null);
  const lastHoveredNameRef = useRef<string | null>(null);
  const lastClickRef = useRef<{ name: string; time: number }>({ name: '', time: 0 });
  const pointerDownRef = useRef<{ x: number; y: number; button: number } | null>(null);
  const lastWheelTsRef = useRef(0);
  const lastHoverCheckRef = useRef(0);
  const pendingRafRef = useRef(0);

  // Pre-allocated scratch vector (ZERO allocations inside loops)
  const tmpProjRef = useRef(new THREE.Vector3());
  const hasSearch = Boolean(matchedRepoNames);

  const reposRef = useRef(repos);
  const activeClusterRef = useRef(activeClusterId);
  const matchedRef = useRef(matchedRepoNames);
  const onHoverChangeRef = useRef(onHoverRepoChange);
  const onSelectRef = useRef(onSelect);
  const onDoubleSelectRef = useRef(onDoubleSelect);
  const onMissClickRef = useRef(onMissClick);

  reposRef.current = repos;
  activeClusterRef.current = activeClusterId;
  matchedRef.current = matchedRepoNames;
  onHoverChangeRef.current = onHoverRepoChange;
  onSelectRef.current = onSelect;
  onDoubleSelectRef.current = onDoubleSelect;
  onMissClickRef.current = onMissClick;

  // Group indices by cluster for fast cluster-pruned spatial picking (cuts ~30k checks to ~1.2k!)
  const clusterBuckets = useMemo(() => {
    const buckets = new Map<ClusterId, number[]>();
    for (let i = 0; i < repos.length; i++) {
      const cid = repos[i].cluster;
      const arr = buckets.get(cid);
      if (arr) arr.push(i);
      else buckets.set(cid, [i]);
    }
    return buckets;
  }, [repos]);

  const clusterBucketsRef = useRef(clusterBuckets);
  clusterBucketsRef.current = clusterBuckets;

  // Single reusable 1-vertex geometry for hover & selected rings
  const singlePointGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0]), 3));
    return g;
  }, []);

  useEffect(() => () => singlePointGeo.dispose(), [singlePointGeo]);

  const selectedRepoObj = useMemo(() => {
    if (!selectedRepoName) return null;
    const t = selectedRepoName.toLowerCase();
    return repos.find((r) => r.full_name.toLowerCase() === t) ?? null;
  }, [repos, selectedRepoName]);

  const selectedRepoRef = useRef(selectedRepoObj);
  selectedRepoRef.current = selectedRepoObj;

  /**
   * Pure 2D screen-space nearest-star picker — ZERO bias toward 10k+/50k+ stars!
   * Every single star (tiny sub-1k or massive 300k+) gets the exact same hit radius
   * and strictly the closest dot to the cursor wins.
   */
  const pickNearestStar = useCallback(
    (clientX: number, clientY: number, isClick: boolean): PositionedRepo | null => {
      const list = reposRef.current;
      if (list.length === 0) return null;

      const rect = gl.domElement.getBoundingClientRect();
      const width = rect.width;
      const height = rect.height;
      if (width <= 0 || height <= 0) return null;

      const lx = clientX - rect.left;
      const ly = clientY - rect.top;
      const matched = matchedRef.current;
      const focusCluster = activeClusterRef.current;
      const v = tmpProjRef.current;

      camera.updateMatrixWorld();

      const camDist = camera.position.length();
      // Completely disable individual repo picking on the main zoomed-out Universe View
      if (!focusCluster && camDist > 42) {
        return null;
      }
      const hitRadius = isClick ? 16 : 15;
      const hitRadiusSq = hitRadius * hitRadius;

      // Fast cluster-first spatial pruning (checks ALL visible clusters near cursor — never skips small stars)
      const ranked: { id: ClusterId; distPx: number }[] = [];
      for (let i = 0; i < CLUSTERS.length; i++) {
        const c = CLUSTERS[i];
        const shape = getClusterShape(c.id);
        v.set(shape.center[0], shape.center[1], shape.center[2]);
        v.project(camera);
        if (v.z < -1 || v.z > 1) continue;
        const sx = (v.x * 0.5 + 0.5) * width;
        const sy = (-v.y * 0.5 + 0.5) * height;
        const dPx = Math.hypot(sx - lx, sy - ly);
        if (dPx < 380) {
          ranked.push({ id: c.id, distPx: dPx });
        }
      }
      ranked.sort((a, b) => a.distPx - b.distPx);
      const candidateClusterIds = ranked.slice(0, 3).map((r) => r.id);

      if (focusCluster && !candidateClusterIds.includes(focusCluster)) {
        candidateClusterIds.unshift(focusCluster);
      }

      if (candidateClusterIds.length === 0) return null;

      let bestRepo: PositionedRepo | null = null;
      let bestDistSq = hitRadiusSq;
      const buckets = clusterBucketsRef.current;

      for (let cIdx = 0; cIdx < candidateClusterIds.length; cIdx++) {
        const indices = buckets.get(candidateClusterIds[cIdx]);
        if (!indices) continue;

        for (let k = 0; k < indices.length; k++) {
          const repo = list[indices[k]];
          // Only skip if filtered out by active search — NEVER skip by stars/size/alpha
          if (matched && !matched.has(repo.full_name.toLowerCase())) continue;

          v.set(repo.position[0], repo.position[1], repo.position[2]);
          v.project(camera);

          if (v.z < -1 || v.z > 1 || v.x < -1 || v.x > 1 || v.y < -1 || v.y > 1) continue;

          const sx = (v.x * 0.5 + 0.5) * width;
          const sy = (-v.y * 0.5 + 0.5) * height;
          const dx = sx - lx;
          const dy = sy - ly;
          const distSq = dx * dx + dy * dy;

          // Pure strictly-closest 2D Euclidean pixel distance wins (equal for ALL stars!)
          if (distSq < bestDistSq) {
            bestDistSq = distSq;
            bestRepo = repo;
          }
        }
      }

      return bestRepo;
    },
    [camera, gl]
  );

  // Throttled zero-React-re-render DOM pointer listeners
  useEffect(() => {
    const dom = gl.domElement;

    const handleWheel = () => {
      lastWheelTsRef.current = performance.now();
      if (lastHoveredNameRef.current !== null) {
        lastHoveredNameRef.current = null;
        hoveredRepoRef.current = null;
        dom.style.cursor = 'grab';
        onHoverChangeRef.current(null);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      pointerPosRef.current.x = e.clientX;
      pointerPosRef.current.y = e.clientY;

      // Return immediately on the main Universe View (zero individual repo hover lag or popups)
      if (!activeClusterRef.current && camera.position.length() > 42) {
        if (lastHoveredNameRef.current !== null) {
          lastHoveredNameRef.current = null;
          hoveredRepoRef.current = null;
          dom.style.cursor = 'grab';
          onHoverChangeRef.current(null);
        }
        return;
      }

      // Skip picking completely during drag, zoom wheel cooldown, or active camera warp
      if (
        pointerDownRef.current ||
        warpFactorRef.current > 0.01 ||
        performance.now() - lastWheelTsRef.current < 180
      ) {
        return;
      }

      const now = performance.now();
      if (now - lastHoverCheckRef.current < HOVER_THROTTLE_MS || pendingRafRef.current) {
        return;
      }

      pendingRafRef.current = window.requestAnimationFrame(() => {
        pendingRafRef.current = 0;
        lastHoverCheckRef.current = performance.now();
        if (pointerDownRef.current || warpFactorRef.current > 0.01) return;

        const hit = pickNearestStar(pointerPosRef.current.x, pointerPosRef.current.y, false);
        const nextName = hit ? hit.full_name : null;

        // Only trigger React state when the hovered repo ID actually changes!
        if (nextName !== lastHoveredNameRef.current) {
          lastHoveredNameRef.current = nextName;
          hoveredRepoRef.current = hit;
          dom.style.cursor = hit ? 'pointer' : 'grab';
          onHoverChangeRef.current(hit);
        }
      });
    };

    const handlePointerDown = (e: PointerEvent) => {
      pointerDownRef.current = { x: e.clientX, y: e.clientY, button: e.button };
      if (e.button === 0) dom.style.cursor = 'grabbing';
    };

    const handlePointerUp = (e: PointerEvent) => {
      const down = pointerDownRef.current;
      pointerDownRef.current = null;
      dom.style.cursor = 'grab';

      if (!down || down.button !== 0 || e.button !== 0) return;
      const moveDist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      if (moveDist >= CLICK_DRAG_MAX_PX) return;

      // Disable individual repo click on the main Universe View (click cluster labels to enter)
      if (!activeClusterRef.current && camera.position.length() > 42) {
        return;
      }

      const hit = pickNearestStar(e.clientX, e.clientY, true);
      if (!hit) {
        onMissClickRef.current();
        return;
      }

      const now = Date.now();
      if (
        lastClickRef.current.name === hit.full_name &&
        now - lastClickRef.current.time < DOUBLE_CLICK_MS
      ) {
        onDoubleSelectRef.current(hit);
        lastClickRef.current = { name: '', time: 0 };
      } else {
        onSelectRef.current(hit);
        lastClickRef.current = { name: hit.full_name, time: now };
      }
    };

    const handlePointerLeave = () => {
      pointerDownRef.current = null;
      if (lastHoveredNameRef.current !== null) {
        lastHoveredNameRef.current = null;
        hoveredRepoRef.current = null;
        onHoverChangeRef.current(null);
      }
      dom.style.cursor = 'auto';
    };

    dom.style.cursor = 'grab';
    dom.addEventListener('wheel', handleWheel, { passive: true });
    dom.addEventListener('pointermove', handlePointerMove, { passive: true });
    dom.addEventListener('pointerdown', handlePointerDown);
    dom.addEventListener('pointerup', handlePointerUp);
    dom.addEventListener('pointerleave', handlePointerLeave);

    return () => {
      if (pendingRafRef.current) window.cancelAnimationFrame(pendingRafRef.current);
      dom.removeEventListener('wheel', handleWheel);
      dom.removeEventListener('pointermove', handlePointerMove);
      dom.removeEventListener('pointerdown', handlePointerDown);
      dom.removeEventListener('pointerup', handlePointerUp);
      dom.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, [camera, gl, pickNearestStar, pointerPosRef, warpFactorRef]);

  // Precompute all Float32Array attributes once per dataset change
  const starGeo = useMemo(() => {
    const count = repos.length;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const seeds = new Float32Array(count);
    const tiers = new Float32Array(count);
    const weights = new Float32Array(count).fill(0.5);
    const matches = new Float32Array(count).fill(1);
    const clusterFocus = new Float32Array(count).fill(1);
    const selected = new Float32Array(count);

    const tmp = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const repo = repos[i];
      positions[i * 3] = repo.position[0];
      positions[i * 3 + 1] = repo.position[1];
      positions[i * 3 + 2] = repo.position[2];

      const cluster = CLUSTER_MAP[repo.cluster];
      tmp.set(cluster?.midColor ?? '#E2E8F0');

      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;

      sizes[i] = repo.baseSize;
      seeds[i] = repo.seed;
      tiers[i] =
        repo.stargazers_count >= 50000 ? 2 : repo.stargazers_count >= 10000 ? 1 : 0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geo.setAttribute('aTier', new THREE.BufferAttribute(tiers, 1));
    geo.setAttribute('aWeight', new THREE.BufferAttribute(weights, 1));
    geo.setAttribute('aMatch', new THREE.BufferAttribute(matches, 1));
    geo.setAttribute('aClusterFocus', new THREE.BufferAttribute(clusterFocus, 1));
    geo.setAttribute('aSelected', new THREE.BufferAttribute(selected, 1));
    geo.computeBoundingSphere();
    return geo;
  }, [repos]);

  useEffect(() => {
    const weightsArr = computeNormalizedSortWeights(repos, sortMode);
    const weightAttr = starGeo.getAttribute('aWeight') as THREE.BufferAttribute;
    (weightAttr.array as Float32Array).set(weightsArr);
    weightAttr.needsUpdate = true;
  }, [starGeo, repos, sortMode]);

  useEffect(() => {
    const matchAttr = starGeo.getAttribute('aMatch') as THREE.BufferAttribute;
    const focusAttr = starGeo.getAttribute('aClusterFocus') as THREE.BufferAttribute;
    const selAttr = starGeo.getAttribute('aSelected') as THREE.BufferAttribute;
    const mArr = matchAttr.array as Float32Array;
    const fArr = focusAttr.array as Float32Array;
    const sArr = selAttr.array as Float32Array;
    const selLower = selectedRepoName?.toLowerCase() ?? '';

    for (let i = 0; i < repos.length; i++) {
      const repo = repos[i];
      const k = repo.full_name.toLowerCase();
      mArr[i] = !matchedRepoNames || matchedRepoNames.has(k) ? 1 : 0;
      fArr[i] = !activeClusterId || repo.cluster === activeClusterId ? 1 : 0;
      sArr[i] = k === selLower ? 1 : 0;
    }

    matchAttr.needsUpdate = true;
    focusAttr.needsUpdate = true;
    selAttr.needsUpdate = true;
  }, [starGeo, repos, matchedRepoNames, activeClusterId, selectedRepoName]);

  useEffect(() => () => starGeo.dispose(), [starGeo]);

  const starUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
      uSearchDim: { value: 0 },
      uClusterDim: { value: 0 },
      uWarp: { value: 0 },
      uZoomBoost: { value: 0 },
    }),
    []
  );

  const hoverRingUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
      uBaseSize: { value: 4.1 },
      uColor: { value: new THREE.Color('#E2E8F0') },
    }),
    []
  );

  const selectRingUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
      uBaseSize: { value: 5.1 },
      uColor: { value: new THREE.Color('#E2E8F0') },
    }),
    []
  );

  // Move hover & selected rings imperatively inside useFrame (ZERO React re-renders!)
  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    if (starMatRef.current) {
      starMatRef.current.uniforms.uTime.value = t;
      starMatRef.current.uniforms.uWarp.value = warpFactorRef.current;
      starMatRef.current.uniforms.uSearchDim.value = THREE.MathUtils.lerp(
        starMatRef.current.uniforms.uSearchDim.value,
        hasSearch ? 1 : 0,
        Math.min(1, delta * 6)
      );
      starMatRef.current.uniforms.uClusterDim.value = THREE.MathUtils.lerp(
        starMatRef.current.uniforms.uClusterDim.value,
        activeClusterId && !hasSearch ? 1 : 0,
        Math.min(1, delta * 5)
      );
      // Smoothly boost small <10k star brightness & size when zoomed inside a cluster
      const zoomTarget = activeClusterId || camera.position.length() < 42 ? 1 : 0;
      starMatRef.current.uniforms.uZoomBoost.value = THREE.MathUtils.lerp(
        starMatRef.current.uniforms.uZoomBoost.value,
        zoomTarget,
        Math.min(1, delta * 5)
      );
    }

    const hov = hoveredRepoRef.current;
    const allowHoverRing = Boolean(activeClusterRef.current) || camera.position.length() <= 42;
    if (!allowHoverRing && lastHoveredNameRef.current !== null) {
      lastHoveredNameRef.current = null;
      hoveredRepoRef.current = null;
      gl.domElement.style.cursor = 'grab';
      onHoverChangeRef.current(null);
    }
    if (hoverRingMeshRef.current && hoverRingMatRef.current) {
      if (hov && allowHoverRing) {
        hoverRingMeshRef.current.visible = true;
        hoverRingMeshRef.current.position.set(
          hov.position[0],
          hov.position[1],
          hov.position[2]
        );
        hoverRingMatRef.current.uniforms.uTime.value = t;
        hoverRingMatRef.current.uniforms.uColor.value.set(
          CLUSTER_MAP[hov.cluster]?.midColor ?? '#E2E8F0'
        );
      } else {
        hoverRingMeshRef.current.visible = false;
      }
    }

    const sel = selectedRepoRef.current;
    if (selectRingMeshRef.current && selectRingMatRef.current) {
      if (sel) {
        selectRingMeshRef.current.visible = true;
        selectRingMeshRef.current.position.set(
          sel.position[0],
          sel.position[1],
          sel.position[2]
        );
        selectRingMatRef.current.uniforms.uTime.value = t;
        selectRingMatRef.current.uniforms.uColor.value.set(
          CLUSTER_MAP[sel.cluster]?.midColor ?? '#E2E8F0'
        );
      } else {
        selectRingMeshRef.current.visible = false;
      }
    }
  });

  if (repos.length === 0) return null;

  return (
    <group>
      <points geometry={starGeo} frustumCulled={false} raycast={() => null}>
        <shaderMaterial
          ref={starMatRef}
          vertexShader={STAR_VERT}
          fragmentShader={STAR_FRAG}
          uniforms={starUniforms}
          vertexColors
          transparent
          depthWrite={false}
          blending={THREE.NormalBlending}
        />
      </points>

      {/* Imperative 1-point hover ring — zero BufferGeometry rebuilds */}
      <points
        ref={hoverRingMeshRef}
        geometry={singlePointGeo}
        visible={false}
        frustumCulled={false}
        raycast={() => null}
      >
        <shaderMaterial
          ref={hoverRingMatRef}
          vertexShader={FOCUS_RING_VERT}
          fragmentShader={FOCUS_RING_FRAG}
          uniforms={hoverRingUniforms}
          transparent
          depthWrite={false}
          blending={THREE.NormalBlending}
        />
      </points>

      {/* Imperative 1-point selected ring */}
      <points
        ref={selectRingMeshRef}
        geometry={singlePointGeo}
        visible={false}
        frustumCulled={false}
        raycast={() => null}
      >
        <shaderMaterial
          ref={selectRingMatRef}
          vertexShader={FOCUS_RING_VERT}
          fragmentShader={FOCUS_RING_FRAG}
          uniforms={selectRingUniforms}
          transparent
          depthWrite={false}
          blending={THREE.NormalBlending}
        />
      </points>
    </group>
  );
}
