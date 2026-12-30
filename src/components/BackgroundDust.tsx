import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mulberry32 } from '../utils/layout';

interface BackgroundDustProps {
  warpFactorRef: React.MutableRefObject<number>;
}

const VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aSeed;
  attribute float aAlpha;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uWarp;
  varying float vTwinkle;
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    vColor = color;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float dist = max(1.0, -mvPosition.z);

    float twinkle = 0.72 + 0.28 * sin(uTime * (0.5 + aSeed * 1.1) + aSeed * 41.3);
    vTwinkle = twinkle;
    vAlpha = aAlpha * (1.0 + uWarp * 0.45);

    float size = aSize * uPixelRatio * (180.0 / dist) * (1.0 + uWarp * 0.35);
    gl_PointSize = clamp(size, 0.8, 3.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  varying float vTwinkle;
  varying float vAlpha;
  varying vec3 vColor;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    float core = smoothstep(0.5, 0.05, d);
    float alpha = pow(core, 2.4) * vAlpha * vTwinkle;
    gl_FragColor = vec4(vColor, alpha);
  }
`;

export function BackgroundDust({ warpFactorRef }: BackgroundDustProps) {
  const matRef = useRef<THREE.ShaderMaterial>(null);

  // Kept strictly distant (r=230..390) and very dim so it is never confused with real repo stars
  const geometry = useMemo(() => {
    const count = 1400;
    const rng = mulberry32(99173);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const seeds = new Float32Array(count);
    const alphas = new Float32Array(count);

    const palette = [
      new THREE.Color('#94a3b8'),
      new THREE.Color('#cbd5e1'),
      new THREE.Color('#a5b4fc'),
      new THREE.Color('#64748b'),
    ];

    for (let i = 0; i < count; i++) {
      const u = rng();
      const v = rng();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 230 + rng() * 160;

      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const c = palette[Math.floor(rng() * palette.length)];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;

      sizes[i] = 0.7 + rng() * 1.1;
      seeds[i] = rng();
      alphas[i] = 0.08 + Math.pow(rng(), 2.0) * 0.16;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    return geo;
  }, []);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
      uWarp: { value: 0 },
    }),
    []
  );

  useFrame((state) => {
    if (!matRef.current) return;
    matRef.current.uniforms.uTime.value = state.clock.elapsedTime;
    matRef.current.uniforms.uWarp.value = warpFactorRef.current;
  });

  return (
    <points geometry={geometry} frustumCulled={false} raycast={() => null}>
      <shaderMaterial
        ref={matRef}
        vertexShader={VERTEX_SHADER}
        fragmentShader={FRAGMENT_SHADER}
        uniforms={uniforms}
        vertexColors
        transparent
        depthWrite={false}
        blending={THREE.NormalBlending}
      />
    </points>
  );
}
