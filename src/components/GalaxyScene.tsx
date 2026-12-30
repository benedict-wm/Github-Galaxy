import { Component, type ErrorInfo, type ReactNode, useEffect, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { DEFAULT_CAMERA_POSITION, DEFAULT_CAMERA_TARGET, DEFAULT_FOV, WARP_FOV } from '../data/clusters';
import type { ClusterDef, ClusterId, PositionedRepo, SortMode, WarpTarget } from '../types/galaxy';
import { BackgroundDust } from './BackgroundDust';
import { NebulaClusters } from './NebulaClusters';
import { RepoStars } from './RepoStars';
import { ProximityLabels } from './ProximityLabels';

interface GalaxySceneProps {
  repos: PositionedRepo[];
  sortMode: SortMode;
  activeClusterId: ClusterId | null;
  matchedRepoNames: Set<string> | null;
  matchedClusterIds: Set<ClusterId> | null;
  selectedRepoName: string | null;
  hoveredRepoName: string | null;
  warpTarget: WarpTarget | null;
  pointerPosRef: React.MutableRefObject<{ x: number; y: number }>;
  repoCounts: Record<string, number>;
  onHoverRepoChange: (repo: PositionedRepo | null) => void;
  onSelectRepo: (repo: PositionedRepo) => void;
  onDoubleSelectRepo: (repo: PositionedRepo) => void;
  onSelectCluster: (cluster: ClusterDef) => void;
  onBackgroundClick: () => void;
  onWarpComplete: (target: WarpTarget) => void;
}

class SceneErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('WebGL scene error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-[#050508] p-6 text-center text-white/80">
          <div className="glass-panel max-w-md rounded-2xl p-6">
            <h2 className="text-lg font-medium text-white">3D Universe Unavailable</h2>
            <p className="mt-2 text-sm text-white/60">
              WebGL could not initialize on this device ({this.state.message || 'unknown error'}). Try enabling hardware acceleration or switching browsers.
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function easeInOutCubic(x: number): number {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutQuart(x: number): number {
  return 1 - Math.pow(1 - x, 4);
}

const MOVEMENT_KEYS = new Set([
  'arrowleft',
  'arrowright',
  'arrowup',
  'arrowdown',
  'a',
  'd',
  'w',
  's',
  'q',
  'e',
]);

function isTypingInInput(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT' ||
    target.isContentEditable
  );
}

interface CameraControllerProps {
  warpTarget: WarpTarget | null;
  warpFactorRef: React.MutableRefObject<number>;
  onWarpComplete: (target: WarpTarget) => void;
}

function CameraController({ warpTarget, warpFactorRef, onWarpComplete }: CameraControllerProps) {
  const { camera, gl } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const pressedKeysRef = useRef<Set<string>>(new Set());
  const shiftHeldRef = useRef(false);
  const velocityRef = useRef(new THREE.Vector3());

  // Reusable math vectors (zero GC allocations per frame)
  const forwardVec = useRef(new THREE.Vector3());
  const rightVec = useRef(new THREE.Vector3());
  const upVec = useRef(new THREE.Vector3());
  const moveDir = useRef(new THREE.Vector3());
  const stepVec = useRef(new THREE.Vector3());

  const animRef = useRef<{
    active: boolean;
    startTime: number;
    duration: number;
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startTarget: THREE.Vector3;
    endTarget: THREE.Vector3;
    isSearchWarp: boolean;
    payload: WarpTarget | null;
  }>({
    active: false,
    startTime: 0,
    duration: 1.2,
    startPos: new THREE.Vector3(),
    endPos: new THREE.Vector3(),
    startTarget: new THREE.Vector3(),
    endTarget: new THREE.Vector3(),
    isSearchWarp: false,
    payload: null,
  });

  const cancelActiveWarp = useRef(() => {
    if (animRef.current.active) {
      animRef.current.active = false;
      animRef.current.payload = null;
      warpFactorRef.current = 0;
      if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - DEFAULT_FOV) > 0.01) {
        camera.fov = DEFAULT_FOV;
        camera.updateProjectionMatrix();
      }
    }
  });

  useEffect(() => {
    cancelActiveWarp.current = () => {
      if (animRef.current.active) {
        animRef.current.active = false;
        animRef.current.payload = null;
        warpFactorRef.current = 0;
        if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - DEFAULT_FOV) > 0.01) {
          camera.fov = DEFAULT_FOV;
          camera.updateProjectionMatrix();
        }
      }
    };
  }, [camera, warpFactorRef]);

  // Trigger camera glide / warp whenever warpTarget updates
  useEffect(() => {
    if (!warpTarget || !controlsRef.current) return;
    const controls = controlsRef.current;

    velocityRef.current.set(0, 0, 0);
    animRef.current = {
      active: true,
      startTime: performance.now(),
      duration: warpTarget.duration,
      startPos: camera.position.clone(),
      endPos: new THREE.Vector3(...warpTarget.position),
      startTarget: controls.target.clone(),
      endTarget: new THREE.Vector3(...warpTarget.lookAt),
      isSearchWarp: Boolean(warpTarget.isSearchWarp),
      payload: warpTarget,
    };
  }, [warpTarget, camera]);

  // Cancel warp immediately on any wheel scroll or pointer interaction on canvas
  useEffect(() => {
    const dom = gl.domElement;
    const handlePointerOrWheel = () => {
      cancelActiveWarp.current();
    };
    dom.addEventListener('wheel', handlePointerOrWheel, { passive: true });
    dom.addEventListener('pointerdown', handlePointerOrWheel, { passive: true });
    return () => {
      dom.removeEventListener('wheel', handlePointerOrWheel);
      dom.removeEventListener('pointerdown', handlePointerOrWheel);
    };
  }, [gl]);

  // Smooth keyboard gliding (WASD / Arrows / Q / E), disabled while typing
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTypingInInput(e.target)) {
        pressedKeysRef.current.clear();
        shiftHeldRef.current = false;
        return;
      }
      shiftHeldRef.current = e.shiftKey;
      const key = e.key.toLowerCase();
      if (MOVEMENT_KEYS.has(key)) {
        if (key.startsWith('arrow')) e.preventDefault();
        cancelActiveWarp.current();
        pressedKeysRef.current.add(key);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      shiftHeldRef.current = e.shiftKey;
      pressedKeysRef.current.delete(e.key.toLowerCase());
    };

    const handleBlur = () => {
      pressedKeysRef.current.clear();
      shiftHeldRef.current = false;
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, []);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const controls = controlsRef.current;
    const anim = animRef.current;

    if (anim.active && controls) {
      const elapsed = (performance.now() - anim.startTime) / 1000;
      const rawT = Math.min(1, elapsed / Math.max(0.15, anim.duration));
      const eased = anim.isSearchWarp ? easeInOutCubic(rawT) : easeOutQuart(rawT);

      camera.position.lerpVectors(anim.startPos, anim.endPos, eased);
      controls.target.lerpVectors(anim.startTarget, anim.endTarget, eased);
      controls.update();

      // Cinematic FOV kick + warp streak intensity during search warp
      if (camera instanceof THREE.PerspectiveCamera) {
        if (anim.isSearchWarp) {
          const arc = Math.sin(rawT * Math.PI);
          const warpIntensity = Math.pow(arc, 0.85);
          warpFactorRef.current = warpIntensity;
          camera.fov = DEFAULT_FOV + (WARP_FOV - DEFAULT_FOV) * warpIntensity;
          camera.updateProjectionMatrix();
        } else {
          warpFactorRef.current = THREE.MathUtils.lerp(warpFactorRef.current, 0, Math.min(1, delta * 8));
          if (Math.abs(camera.fov - DEFAULT_FOV) > 0.05) {
            camera.fov = THREE.MathUtils.lerp(camera.fov, DEFAULT_FOV, Math.min(1, delta * 6));
            camera.updateProjectionMatrix();
          }
        }
      }

      if (rawT >= 1) {
        const donePayload = anim.payload;
        anim.active = false;
        anim.payload = null;
        warpFactorRef.current = 0;
        if (camera instanceof THREE.PerspectiveCamera) {
          camera.fov = DEFAULT_FOV;
          camera.updateProjectionMatrix();
        }
        if (donePayload) {
          onWarpComplete(donePayload);
        }
      }
      return;
    }

    // Idle FOV/warp settle
    warpFactorRef.current = THREE.MathUtils.lerp(warpFactorRef.current, 0, Math.min(1, delta * 8));
    if (camera instanceof THREE.PerspectiveCamera && Math.abs(camera.fov - DEFAULT_FOV) > 0.05) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, DEFAULT_FOV, Math.min(1, delta * 6));
      camera.updateProjectionMatrix();
    }

    // Smooth free-flight WASD / Arrow / Q / E keyboard panning
    if (controls) {
      const keys = pressedKeysRef.current;
      const moveDirV = moveDir.current.set(0, 0, 0);

      if (keys.size > 0) {
        camera.getWorldDirection(forwardVec.current).normalize();
        rightVec.current.crossVectors(forwardVec.current, camera.up).normalize();
        upVec.current.crossVectors(rightVec.current, forwardVec.current).normalize();

        if (keys.has('arrowleft') || keys.has('a')) moveDirV.sub(rightVec.current);
        if (keys.has('arrowright') || keys.has('d')) moveDirV.add(rightVec.current);

        const shift = shiftHeldRef.current;
        if (keys.has('arrowup') || keys.has('w')) {
          if (shift) {
            moveDirV.add(upVec.current);
          } else {
            moveDirV.add(forwardVec.current);
          }
        }
        if (keys.has('arrowdown') || keys.has('s')) {
          if (shift) {
            moveDirV.sub(upVec.current);
          } else {
            moveDirV.sub(forwardVec.current);
          }
        }
        if (keys.has('e')) moveDirV.add(upVec.current);
        if (keys.has('q')) moveDirV.sub(upVec.current);

        if (moveDirV.lengthSq() > 0) {
          moveDirV.normalize();
          const distToTarget = camera.position.distanceTo(controls.target);
          // Scale speed gently with zoom distance: nimble inside clusters, brisk across the universe
          const speed = THREE.MathUtils.clamp(distToTarget * 1.15, 16, 95);
          velocityRef.current.lerp(moveDirV.multiplyScalar(speed), Math.min(1, delta * 9));
        }
      } else {
        // Silky inertial glide slowdown after releasing key
        velocityRef.current.multiplyScalar(Math.pow(0.001, delta));
        if (velocityRef.current.lengthSq() < 0.0004) {
          velocityRef.current.set(0, 0, 0);
        }
      }

      if (velocityRef.current.lengthSq() > 0) {
        stepVec.current.copy(velocityRef.current).multiplyScalar(delta);
        camera.position.add(stepVec.current);
        controls.target.add(stepVec.current);
        controls.update();
      }
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      target={DEFAULT_CAMERA_TARGET}
      enablePan
      screenSpacePanning
      panSpeed={1.5}
      rotateSpeed={0.8}
      zoomSpeed={1.1}
      enableDamping
      dampingFactor={0.07}
      minDistance={2}
      maxDistance={520}
      mouseButtons={{
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.PAN,
      }}
      onStart={() => {
        cancelActiveWarp.current();
      }}
    />
  );
}

export function GalaxyScene({
  repos,
  sortMode,
  activeClusterId,
  matchedRepoNames,
  matchedClusterIds,
  selectedRepoName,
  hoveredRepoName,
  warpTarget,
  pointerPosRef,
  repoCounts,
  onHoverRepoChange,
  onSelectRepo,
  onDoubleSelectRepo,
  onSelectCluster,
  onBackgroundClick,
  onWarpComplete,
}: GalaxySceneProps) {
  const warpFactorRef = useRef(0);
  const hasActiveSearch = Boolean(matchedRepoNames);

  return (
    <SceneErrorBoundary>
      <div className="relative h-full w-full bg-[#050508]">
        <Canvas
          camera={{
            position: DEFAULT_CAMERA_POSITION,
            fov: DEFAULT_FOV,
            near: 0.1,
            far: 1200,
          }}
          dpr={[1, 1.5]}
          gl={{
            antialias: true,
            alpha: false,
            powerPreference: 'high-performance',
          }}
          onContextMenu={(e) => e.preventDefault()}
          onCreated={({ gl }) => {
            gl.setClearColor('#050508', 1);
          }}
        >
          <color attach="background" args={['#050508']} />

          <BackgroundDust warpFactorRef={warpFactorRef} />

          <NebulaClusters
            activeClusterId={activeClusterId}
            matchedClusterIds={matchedClusterIds}
            onSelectCluster={onSelectCluster}
            warpFactorRef={warpFactorRef}
            hasActiveSearch={hasActiveSearch}
            repoCounts={repoCounts}
          />

          <RepoStars
            repos={repos}
            sortMode={sortMode}
            activeClusterId={activeClusterId}
            matchedRepoNames={matchedRepoNames}
            selectedRepoName={selectedRepoName}
            warpFactorRef={warpFactorRef}
            pointerPosRef={pointerPosRef}
            onHoverRepoChange={onHoverRepoChange}
            onSelect={onSelectRepo}
            onDoubleSelect={onDoubleSelectRepo}
            onMissClick={onBackgroundClick}
          />

          <ProximityLabels
            repos={repos}
            activeClusterId={activeClusterId}
            selectedRepoName={selectedRepoName}
            hoveredRepoName={hoveredRepoName}
            onSelectRepo={onSelectRepo}
          />

          <CameraController
            warpTarget={warpTarget}
            warpFactorRef={warpFactorRef}
            onWarpComplete={onWarpComplete}
          />
        </Canvas>
      </div>
    </SceneErrorBoundary>
  );
}
