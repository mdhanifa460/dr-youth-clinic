'use client';

// Chapter 1 — hydradermabrasion. A procedural skin cross-section (epidermis,
// dermis, fat, hair follicles) with a GENERIC pen-shaped handpiece gliding
// across it. Deliberately not modelled on any branded device.
//
// `p` (0..1) drives everything, split into 4 equal steps matching the copy:
//   0  cleanse/exfoliate — dead-skin flakes lift off as the tip passes
//   1  vortex extraction — debris is drawn up from the surface into the tip
//   2  serum infusion    — blue droplets leave the tip and soak into the skin
//   3  hydrate/protect   — a hydrated sheen spreads, handpiece lifts away
//
// All particles are InstancedMeshes (one draw call per particle type).
// Everything is created in JSX or useMemo'd and passed as JSX args, so R3F
// disposes geometries/materials when this scene unmounts.

import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { HowItWorksChapter } from '@/app/data/treatmentsHowItWorks';
import GlbModel from './GlbModel';

const W = 4.2; // slab width (x)
const D = 2.2; // slab depth (z)
const EPI = 0.22;
const DERM = 0.95;
const FAT = 0.5;
const FOLLICLE_X = [-1.25, 0.15, 1.35];

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (v: number) => v * v * (3 - 2 * v); // smoothstep
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Handpiece x for any overall progress. */
const tipXAt = (p: number) => lerp(-1.6, 1.6, clamp01(p / 0.8));

// Deterministic pseudo-random, so the scene is identical on every visit.
function rand(seed: number) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

const FLAKES = Array.from({ length: 26 }, (_, i) => ({
  x: lerp(-2.0, 2.0, i / 25) + (rand(i) - 0.5) * 0.12,
  z: (rand(i + 50) - 0.5) * (D - 0.4),
  rot: rand(i + 90) * Math.PI,
}));
const DEBRIS = Array.from({ length: 40 }, (_, i) => ({
  delay: rand(i + 200) * 0.6,
  dx: (rand(i + 300) - 0.5) * 1.0,
  dz: (rand(i + 400) - 0.5) * (D - 0.5),
  size: 0.025 + rand(i + 500) * 0.025,
}));
const DROPS = Array.from({ length: 44 }, (_, i) => ({
  delay: rand(i + 600) * 0.55,
  dx: (rand(i + 700) - 0.5) * 1.1,
  dz: (rand(i + 800) - 0.5) * (D - 0.5),
  size: 0.035 + rand(i + 900) * 0.025,
}));

function handpieceProfile() {
  const pts: [number, number][] = [
    [0, 0], [0.13, 0], [0.16, 0.05], [0.12, 0.2], [0.17, 0.32],
    [0.19, 0.5], [0.19, 1.55], [0.165, 1.72], [0.08, 1.8], [0, 1.81],
  ];
  return pts.map(([x, y]) => new THREE.Vector2(x, y));
}

const _m = new THREE.Object3D();
const _c1 = new THREE.Color('#f2c3ad');
const _c2 = new THREE.Color('#f8d6c6');

export default function SkinHydraScene({
  getProgress,
  model,
}: {
  getProgress: () => number;
  model?: HowItWorksChapter['media']['handpieceModel'];
}) {
  const hand = useRef<THREE.Group>(null);
  const flakes = useRef<THREE.InstancedMesh>(null);
  const debris = useRef<THREE.InstancedMesh>(null);
  const drops = useRef<THREE.InstancedMesh>(null);
  const sheen = useRef<THREE.MeshStandardMaterial>(null);
  const epi = useRef<THREE.MeshStandardMaterial>(null);
  const profile = useMemo(handpieceProfile, []);

  useFrame(() => {
    const p = clamp01(getProgress());
    const step = Math.min(3, Math.floor(p * 4));
    const s = (i: number) => clamp01(p * 4 - i); // local progress of step i
    const tipX = tipXAt(p);
    const lift = ease(s(3)) * 0.7;

    if (hand.current) {
      hand.current.position.set(tipX, 0.02 + lift, 0.15);
      // Small wobble so the glide reads as a hand-held motion.
      hand.current.rotation.z = -0.42 + Math.sin(p * 40) * 0.02;
    }

    // Step 0 — flakes lift off wherever the tip has passed, at any step.
    if (flakes.current) {
      FLAKES.forEach((f, i) => {
        const k = ease(clamp01((tipX - f.x + 0.1) / 0.35));
        _m.position.set(lerp(f.x, tipX, k), 0.012 + k * 0.25, lerp(f.z, 0.15, k));
        _m.rotation.set(-Math.PI / 2 + k * 1.2, 0, f.rot + k * 3);
        _m.scale.setScalar(k >= 1 ? 0 : 1 - k * 0.7);
        _m.updateMatrix();
        flakes.current!.setMatrixAt(i, _m.matrix);
      });
      flakes.current.instanceMatrix.needsUpdate = true;
    }

    // Step 1 — debris drawn up into the tip (only during step 1).
    if (debris.current) {
      const ls = s(1);
      DEBRIS.forEach((d, i) => {
        const k = step === 1 ? clamp01((ls - d.delay) / 0.4) : 0;
        const visible = k > 0 && k < 1;
        const spawnX = tipXAt(0.25 + 0.25 * d.delay) + d.dx;
        const e = k * k; // accelerate into the suction
        _m.position.set(lerp(spawnX, tipX, e), lerp(0.0, 0.05, e) + Math.sin(k * Math.PI) * 0.18, lerp(d.dz, 0.15, e));
        _m.rotation.set(0, 0, 0);
        _m.scale.setScalar(visible ? d.size * (1 - e * 0.5) : 0);
        _m.updateMatrix();
        debris.current!.setMatrixAt(i, _m.matrix);
      });
      debris.current.instanceMatrix.needsUpdate = true;
    }

    // Step 2 — serum droplets leave the tip, land and soak in (they stay soaked
    // in, as a faint layer, until step 3's sheen takes over).
    if (drops.current) {
      const ls = s(2);
      DROPS.forEach((d, i) => {
        const fly = clamp01((ls - d.delay) / 0.3);
        const soak = clamp01((ls - d.delay - 0.3) / 0.35);
        const fromX = tipXAt(0.5 + 0.25 * d.delay);
        const toX = fromX + d.dx;
        const visible = p >= 0.5 && fly > 0 && step < 3;
        _m.position.set(
          lerp(fromX, toX, fly),
          lerp(0.08, 0.02, fly) + Math.sin(fly * Math.PI) * 0.22 - soak * 0.06,
          lerp(0.15, d.dz, fly),
        );
        _m.rotation.set(0, 0, 0);
        const sz = visible ? d.size * (1 - soak * 0.65) : 0;
        _m.scale.set(sz, sz * (1 - soak * 0.6), sz);
        _m.updateMatrix();
        drops.current!.setMatrixAt(i, _m.matrix);
      });
      drops.current.instanceMatrix.needsUpdate = true;
    }

    // Step 3 — hydrated sheen + a slightly fresher skin tone.
    const glow = ease(s(3));
    if (sheen.current) sheen.current.opacity = 0.32 * glow + 0.1 * ease(s(2)) * (1 - glow);
    if (epi.current) epi.current.color.copy(_c1).lerp(_c2, glow);
  });

  const yEpi = -EPI / 2;
  const yDerm = -EPI - DERM / 2;
  const yFat = -EPI - DERM - FAT / 2;
  const front = D / 2;

  return (
    <group position={[0, 0.35, 0]}>
      {/* Skin layers */}
      <mesh position={[0, yEpi, 0]}>
        <boxGeometry args={[W, EPI, D]} />
        <meshStandardMaterial ref={epi} color="#f2c3ad" roughness={0.75} />
      </mesh>
      <mesh position={[0, yDerm, 0]}>
        <boxGeometry args={[W, DERM, D]} />
        <meshStandardMaterial color="#e9a59c" roughness={0.85} />
      </mesh>
      <mesh position={[0, yFat, 0]}>
        <boxGeometry args={[W, FAT, D]} />
        <meshStandardMaterial color="#f3dc9e" roughness={0.9} />
      </mesh>
      {/* Fat lobules on the cut face */}
      {[-1.6, -0.8, 0, 0.8, 1.6].map((x) => (
        <mesh key={x} position={[x, yFat, front]} scale={[1, 0.7, 0.25]}>
          <sphereGeometry args={[0.22, 16, 12]} />
          <meshStandardMaterial color="#eccd7f" roughness={0.9} />
        </mesh>
      ))}
      {/* Collagen strands on the cut face */}
      {[-0.45, -0.7, -0.95].map((y, i) => (
        <mesh key={y} position={[0, y, front + 0.005]} rotation={[0, 0, i % 2 ? 0.03 : -0.03]}>
          <boxGeometry args={[W * 0.96, 0.018, 0.01]} />
          <meshStandardMaterial color="#f5cbc4" roughness={0.6} />
        </mesh>
      ))}

      {/* Hair follicles: sheath + bulb on the cut face, shaft through the surface */}
      {FOLLICLE_X.map((x) => (
        <group key={x} position={[x, 0, front - 0.02]}>
          <mesh position={[0, -0.55, 0]}>
            <cylinderGeometry args={[0.06, 0.085, 0.85, 12]} />
            <meshStandardMaterial color="#d48077" roughness={0.7} />
          </mesh>
          <mesh position={[0, -1.0, 0]}>
            <sphereGeometry args={[0.11, 16, 12]} />
            <meshStandardMaterial color="#b9615b" roughness={0.6} />
          </mesh>
          <mesh position={[0.02, -0.2, 0]} rotation={[0, 0, -0.04]}>
            <cylinderGeometry args={[0.014, 0.018, 1.7, 6]} />
            <meshStandardMaterial color="#4a2f25" roughness={0.5} />
          </mesh>
        </group>
      ))}
      {/* Pores on the surface */}
      {[-1.9, -1.25, -0.55, 0.15, 0.8, 1.35, 1.85].map((x, i) => (
        <mesh key={x} position={[x, 0.002, ((i * 37) % 10) / 10 - 0.5]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.045, 14]} />
          <meshBasicMaterial color="#c98b78" />
        </mesh>
      ))}

      {/* Hydration sheen (steps 2–3) */}
      <mesh position={[0, 0.006, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[W, D]} />
        <meshStandardMaterial ref={sheen} color="#8cc4ec" transparent opacity={0} roughness={0.1} metalness={0.1} depthWrite={false} />
      </mesh>

      {/* Particles */}
      <instancedMesh ref={flakes} args={[undefined, undefined, FLAKES.length]} frustumCulled={false}>
        <planeGeometry args={[0.12, 0.05]} />
        <meshStandardMaterial color="#ead0be" side={THREE.DoubleSide} roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={debris} args={[undefined, undefined, DEBRIS.length]} frustumCulled={false}>
        <icosahedronGeometry args={[1, 0]} />
        <meshStandardMaterial color="#8a6a4f" roughness={0.9} flatShading />
      </instancedMesh>
      <instancedMesh ref={drops} args={[undefined, undefined, DROPS.length]} frustumCulled={false}>
        <sphereGeometry args={[1, 12, 10]} />
        <meshPhysicalMaterial color="#4f9fdc" roughness={0.05} clearcoat={1} transparent opacity={0.9} />
      </instancedMesh>

      {/* Handpiece — tip at the group's origin. A real .glb (the clinic's own
          device) replaces the generic procedural one when the file exists */}
      <group ref={hand}>
        <GlbModel
          url={model?.url}
          height={model?.height ?? 1.8}
          rotation={model?.rotation}
          fallback={
            <>
              <mesh>
                <latheGeometry args={[profile, 32]} />
                <meshPhysicalMaterial color="#f5f8fc" roughness={0.28} metalness={0.05} clearcoat={1} clearcoatRoughness={0.15} />
              </mesh>
              <mesh position={[0, 1.15, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.195, 0.025, 10, 32]} />
                <meshStandardMaterial color="#0B2560" roughness={0.4} />
              </mesh>
              <mesh position={[0, 0.015, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.12, 0.022, 10, 28]} />
                <meshStandardMaterial color="#60A5D8" emissive="#60A5D8" emissiveIntensity={0.6} />
              </mesh>
            </>
          }
        />
      </group>
    </group>
  );
}
