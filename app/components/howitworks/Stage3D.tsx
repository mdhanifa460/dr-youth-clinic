'use client';

// The one WebGL canvas on /treatments/how-it-works. Loaded with
// next/dynamic({ ssr: false }) so three.js never ships in the server HTML or
// blocks the first paint. It renders the scene for whichever chapter is active;
// switching chapters unmounts the old scene (R3F disposes its geometries and
// materials) and mounts the new one.
//
// Desktop: frameloop="demand" — a frame is drawn only when scroll progress
// changes (plus a few frames of easing), so an idle page costs no GPU.
// Mobile:  frameloop="always", time-based loop, but the parent only mounts
// this while the card is on screen.

import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import type { HowItWorksChapter, SceneKind } from '@/app/data/treatmentsHowItWorks';
import type { ProgressStore } from './progressStore';
import CentrifugeScene from './scenes/CentrifugeScene';
import SkinHydraScene from './scenes/SkinHydraScene';

const LOOP_SECONDS = 10;

function ProgressDriver({
  progress,
  loop,
  outRef,
}: {
  progress: ProgressStore | null;
  loop: boolean;
  outRef: React.MutableRefObject<number>;
}) {
  const invalidate = useThree((s) => s.invalidate);

  // Demand mode: draw a frame whenever scroll progress changes.
  useEffect(() => {
    if (loop || !progress) return;
    // Switching chapters: jump straight to the new chapter's position instead
    // of easing from the previous chapter's (which would play it backwards).
    outRef.current = progress.get();
    invalidate();
    return progress.subscribe(() => invalidate());
  }, [progress, loop, invalidate, outRef]);

  useFrame(({ clock }) => {
    if (loop) {
      outRef.current = (clock.elapsedTime % LOOP_SECONDS) / LOOP_SECONDS;
      return;
    }
    const target = progress?.get() ?? 0;
    // Ease toward the scroll position so wheel "steps" don't look jerky.
    const next = outRef.current + (target - outRef.current) * 0.18;
    outRef.current = Math.abs(target - next) < 0.0005 ? target : next;
    if (outRef.current !== target) invalidate();
  }, -1); // run before the scene reads the value
  return null;
}

/** Frame the scene (about 5.4 × 3.8 units) whatever the box's aspect ratio. */
const HALF_W = 2.75;
const HALF_H = 1.95;
const VIEW_DIR = { y: 0.4, z: 1 }; // look slightly down onto the skin surface

function CameraFit() {
  const { camera, size } = useThree();
  useEffect(() => {
    const cam = camera as import('three').PerspectiveCamera;
    const aspect = size.width / Math.max(1, size.height);
    const vHalf = (cam.fov * Math.PI) / 360;
    const hHalf = Math.atan(Math.tan(vHalf) * aspect);
    const dist = Math.max(HALF_W / Math.tan(hHalf), HALF_H / Math.tan(vHalf)) + 0.4;
    const len = Math.hypot(VIEW_DIR.y, VIEW_DIR.z);
    cam.position.set(0, (VIEW_DIR.y / len) * dist + 0.2, (VIEW_DIR.z / len) * dist);
    cam.lookAt(0, 0.2, 0);
    cam.updateProjectionMatrix();
  }, [camera, size]);
  return null;
}

export default function Stage3D({
  kind,
  progress,
  loop,
  mobile,
  onReady,
  model,
}: {
  kind: SceneKind | null;
  /** Optional real device model for the scene (see HowItWorksChapter.media). */
  model?: HowItWorksChapter['media']['handpieceModel'];
  progress: ProgressStore | null;
  loop: boolean;
  mobile: boolean;
  onReady?: () => void;
}) {
  const p = useRef(0);
  const getProgress = () => p.current;

  return (
    <Canvas
      aria-hidden="true"
      dpr={mobile ? [1, 1.5] : [1, 2]}
      frameloop={loop ? 'always' : 'demand'}
      gl={{ antialias: !mobile, alpha: true, powerPreference: mobile ? 'low-power' : 'default' }}
      camera={{ fov: 32, near: 0.1, far: 50, position: [0, 2.2, 5.3] }}
      shadows={false}
      onCreated={() => onReady?.()}
      style={{ pointerEvents: 'none' }}
    >
      {/* Simple, cheap lighting — no shadows, no environment maps. */}
      <hemisphereLight args={['#ffffff', '#f2b8b0', 0.9]} />
      <directionalLight position={[3, 5, 4]} intensity={1.6} />
      <directionalLight position={[-4, 2, -2]} intensity={0.4} color="#cfe3f5" />
      <CameraFit />
      <ProgressDriver progress={progress} loop={loop} outRef={p} />
      {kind === 'skin-hydra' && <SkinHydraScene getProgress={getProgress} model={model} />}
      {kind === 'centrifuge' && <CentrifugeScene getProgress={getProgress} lite={mobile} />}
    </Canvas>
  );
}
