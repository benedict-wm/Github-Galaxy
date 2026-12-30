import { useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { CLUSTERS } from '../data/clusters';
import type { ClusterDef, ClusterId } from '../types/galaxy';
import { getClusterShape, hashString, mulberry32 } from '../utils/layout';

interface NebulaClustersProps {
  activeClusterId: ClusterId | null;
  matchedClusterIds: Set<ClusterId> | null;
  onSelectCluster: (cluster: ClusterDef) => void;
  warpFactorRef: React.MutableRefObject<number>;
  hasActiveSearch: boolean;
  repoCounts: Record<string, number>;
}

// Irregular organic nebula splash halo matching each cluster's unique tendrils & squash/stretch
const CORE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CORE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uArms;
  uniform float uPhase;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float d = length(p);
    if (d > 1.0) discard;

    // Gentle irregular radial lobes mimicking the cluster's 3-5 nebula arms
    float angle = atan(p.y, p.x);
    float lobe = 0.84 + 0.16 * cos(angle * uArms + uPhase);
    float effD = d / lobe;
    if (effD > 1.0) discard;

    float core = exp(-effD * effD * 4.6) * pow(max(0.0, 1.0 - effD), 1.5);
    float alpha = core * uOpacity;
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

const STREAK_VERT = /* glsl */ `
  attribute float aSeed;
  uniform float uWarp;
  uniform float uTime;
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    vColor = color;
    vec3 pos = position;
    pos.z += mod(uTime * 190.0 * (0.6 + aSeed * 0.8), 240.0) - 120.0;
    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    vAlpha = uWarp * (0.22 + 0.42 * aSeed);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const STREAK_FRAG = /* glsl */ `
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    if (vAlpha < 0.01) discard;
    gl_FragColor = vec4(vColor, vAlpha);
  }
`;

function NebulaAtmosphere({
  cluster,
  dimmed,
  focused,
  hovered,
  count,
}: {
  cluster: ClusterDef;
  dimmed: boolean;
  focused: boolean;
  hovered: boolean;
  count: number;
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const shape = getClusterShape(cluster.id);
  const baseScale = useMemo(() => (3.6 + Math.sqrt(Math.max(1, count)) * 0.14) * 2.55, [count]);

  const uniforms = useMemo(
    () => ({
      uColor: { value: new THREE.Color(cluster.midColor) },
      uOpacity: { value: 0.18 },
      uArms: { value: shape.armCount },
      uPhase: { value: shape.armPhase },
    }),
    [cluster.midColor, shape.armCount, shape.armPhase]
  );

  useFrame((_, delta) => {
    if (matRef.current) {
      const target = dimmed ? 0.04 : focused || hovered ? 0.27 : 0.17;
      matRef.current.uniforms.uOpacity.value = THREE.MathUtils.lerp(
        matRef.current.uniforms.uOpacity.value,
        target,
        Math.min(1, delta * 6)
      );
      matRef.current.uniforms.uArms.value = shape.armCount;
      matRef.current.uniforms.uPhase.value = shape.armPhase;
    }
  });

  return (
    <mesh
      ref={meshRef}
      position={shape.center}
      rotation={[0, 0, shape.rotation]}
      scale={[baseScale * shape.aspectX, baseScale * shape.aspectY, 1]}
      renderOrder={-3}
      raycast={() => null}
    >
      <planeGeometry args={[1, 1]} />
      <shaderMaterial
        ref={matRef}
        vertexShader={CORE_VERT}
        fragmentShader={CORE_FRAG}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.NormalBlending}
      />
    </mesh>
  );
}

/**
 * Renders irregular organic nebula halos + dotless centered white labels.
 * STRICT 1-TO-1 RULE: zero fake/filler sparkle dots inside any cluster.
 */
export function NebulaClusters({
  activeClusterId,
  matchedClusterIds,
  onSelectCluster,
  warpFactorRef,
  hasActiveSearch,
  repoCounts,
}: NebulaClustersProps) {
  const streakMatRef = useRef<THREE.ShaderMaterial>(null);
  const [hoveredId, setHoveredId] = useState<ClusterId | null>(null);
  const { camera } = useThree();
  const labelRefs = useRef<Map<ClusterId, HTMLButtonElement | null>>(new Map());
  const tmpVec = useMemo(() => new THREE.Vector3(), []);

  const streakGeo = useMemo(() => {
    const count = 220;
    const rng = mulberry32(77712 + hashString('warp'));
    const positions = new Float32Array(count * 6);
    const colors = new Float32Array(count * 6);
    const seeds = new Float32Array(count * 2);
    const palette = [
      new THREE.Color('#cbd5e1'),
      new THREE.Color('#a78bfa'),
      new THREE.Color('#7dd3fc'),
    ];

    for (let i = 0; i < count; i++) {
      const angle = rng() * Math.PI * 2;
      const rad = 18 + rng() * 78;
      const x = Math.cos(angle) * rad;
      const y = Math.sin(angle) * rad;
      const z = (rng() - 0.5) * 240;
      const len = 8 + rng() * 14;
      const c = palette[Math.floor(rng() * palette.length)];
      const s = rng();

      positions[i * 6] = x;
      positions[i * 6 + 1] = y;
      positions[i * 6 + 2] = z;
      positions[i * 6 + 3] = x;
      positions[i * 6 + 4] = y;
      positions[i * 6 + 5] = z + len;

      colors[i * 6] = c.r * 0.2;
      colors[i * 6 + 1] = c.g * 0.2;
      colors[i * 6 + 2] = c.b * 0.2;
      colors[i * 6 + 3] = c.r;
      colors[i * 6 + 4] = c.g;
      colors[i * 6 + 5] = c.b;

      seeds[i * 2] = s;
      seeds[i * 2 + 1] = s;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    return geo;
  }, []);

  const streakUniforms = useMemo(
    () => ({
      uWarp: { value: 0 },
      uTime: { value: 0 },
    }),
    []
  );

  useFrame((state) => {
    if (streakMatRef.current) {
      streakMatRef.current.uniforms.uTime.value = state.clock.elapsedTime;
      streakMatRef.current.uniforms.uWarp.value = warpFactorRef.current;
    }

    for (const cluster of CLUSTERS) {
      const el = labelRefs.current.get(cluster.id);
      if (!el) continue;
      const [cx, cy, cz] = getClusterShape(cluster.id).labelCenter;
      tmpVec.set(cx, cy, cz);
      const dist = camera.position.distanceTo(tmpVec);

      const isMatched = !matchedClusterIds || matchedClusterIds.has(cluster.id);
      const isFocused = activeClusterId === cluster.id;
      let opacity = 0.96;
      if (dist < 16) {
        opacity = THREE.MathUtils.clamp((dist - 5) / 11, 0.2, 0.96);
      }
      if (hasActiveSearch && !isMatched) {
        opacity *= 0.2;
      } else if (activeClusterId && !isFocused) {
        opacity *= 0.45;
      }
      el.style.opacity = opacity.toFixed(2);
    }
  });

  return (
    <group>
      {/* Irregular soft radial nebula halos behind all 48 topic clusters (dim marker when empty) */}
      {CLUSTERS.map((cluster) => {
        const count = repoCounts[cluster.id] ?? 0;
        const dimmedBySearch = Boolean(
          hasActiveSearch && matchedClusterIds && !matchedClusterIds.has(cluster.id)
        );
        const dimmedByFocus = Boolean(activeClusterId && activeClusterId !== cluster.id);
        return (
          <NebulaAtmosphere
            key={cluster.id}
            cluster={cluster}
            dimmed={dimmedBySearch || dimmedByFocus || count === 0}
            focused={activeClusterId === cluster.id}
            hovered={hoveredId === cluster.id}
            count={Math.max(25, count)}
          />
        );
      })}

      {/* Warp streak lines rendered only during search warp */}
      <lineSegments geometry={streakGeo} frustumCulled={false} raycast={() => null}>
        <shaderMaterial
          ref={streakMatRef}
          vertexShader={STREAK_VERT}
          fragmentShader={STREAK_FRAG}
          uniforms={streakUniforms}
          vertexColors
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </lineSegments>

      {/* Clean dotless centered white labels for all 48 galaxies */}
      {CLUSTERS.map((cluster) => {
        const count = repoCounts[cluster.id] ?? 0;
        const isEmpty = count === 0;
        const isActive = activeClusterId === cluster.id;
        const isHovered = hoveredId === cluster.id;
        const [cx, cy, cz] = getClusterShape(cluster.id).labelCenter;

        return (
          <Html
            key={cluster.id}
            position={[cx, cy, cz + 0.6]}
            center
            zIndexRange={[10, 0]}
            style={{ pointerEvents: 'none' }}
          >
            <button
              ref={(node) => {
                labelRefs.current.set(cluster.id, node);
              }}
              type="button"
              onMouseEnter={() => setHoveredId(cluster.id)}
              onMouseLeave={() => setHoveredId((prev) => (prev === cluster.id ? null : prev))}
              onPointerDown={(e) => {
                e.stopPropagation();
              }}
              onClick={(e) => {
                e.stopPropagation();
                onSelectCluster(cluster);
              }}
              style={
                {
                  pointerEvents: 'auto',
                  '--label-glow': isActive || isHovered ? `${cluster.midColor}aa` : 'rgba(5,5,8,0.9)',
                } as React.CSSProperties
              }
              className={`flex flex-col items-center whitespace-nowrap px-1.5 py-0.5 transition-transform duration-200 focus:outline-none ${
                isActive || isHovered ? 'scale-105' : ''
              }`}
              title={
                isEmpty
                  ? `Click to fetch live repos for ${cluster.name}`
                  : `Fly to ${cluster.name} (${count} repos)`
              }
            >
              <span
                className={`cluster-label-text text-[11px] font-medium tracking-[0.015em] ${
                  isEmpty ? 'text-white/55 hover:text-white/90' : 'text-white/95'
                }`}
              >
                {cluster.shortName}
              </span>
              <span
                className={`mt-0.5 h-[1.5px] rounded-full transition-all duration-200 ${
                  isActive || isHovered ? 'w-full opacity-95' : 'w-0 opacity-0'
                }`}
                style={{
                  backgroundColor: cluster.midColor,
                  boxShadow: isActive || isHovered ? `0 0 8px ${cluster.midColor}` : 'none',
                }}
              />
            </button>
          </Html>
        );
      })}
    </group>
  );
}
