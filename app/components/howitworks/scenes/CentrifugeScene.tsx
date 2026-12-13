'use client';

// Chapter 2 — PRP for hair. Procedural, no model files.
//
// `p` (0..1) is split into 4 equal steps matching the copy:
//   0  blood draw       — a glass tube fills with blood
//   1  centrifuge       — the tube goes into the rotor, spins, and comes out
//                         separated: red cells / thin buffy coat / golden plasma
//   2  injection        — the lab slides away, a scalp cross-section slides in;
//                         a syringe places golden plasma around the follicles
//   3  follicle support — thin hairs thicken (illustrative only; the copy
//                         makes no promise of results)
//
// Glass uses transmission on desktop and plain transparency on mobile
// (transmission costs an extra render pass). Plasma droplets are one
// InstancedMesh. R3F disposes everything on unmount.

import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (v: number) => v * v * (3 - 2 * v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
function rand(seed: number) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// ── Tube ─────────────────────────────────────────────────────────────────────
const TUBE_R = 0.13;
const TUBE_BOTTOM = -0.68;
const COL_H = 1.15; // full liquid column height
const LAYERS = [
  // fraction of the column, separated colour
  { f: 0.55, color: '#8c1220' }, // red cells
  { f: 0.05, color: '#efe6d6' }, // buffy coat
  { f: 0.4, color: '#f2c14e' }, // plasma
];
const MIXED = new THREE.Color('#6e0d18');
const LAYER_COLORS = LAYERS.map((l) => new THREE.Color(l.color));

function tubeProfile() {
  const pts: [number, number][] = [
    [0, -0.72], [0.07, -0.715], [0.115, -0.69], [0.135, -0.64], [0.14, 0.7], [0.155, 0.72], [0.155, 0.76], [0.14, 0.76],
  ];
  return pts.map(([x, y]) => new THREE.Vector2(x, y));
}

// ── Scalp ────────────────────────────────────────────────────────────────────
const W = 4.4;
const D = 1.6;
const EPI = 0.16;
const DERM = 1.1;
const FAT = 0.42;
const FRONT = D / 2;
const FOLLICLES = [-1.65, -0.85, -0.05, 0.75, 1.55];
const INJ_DEPTH = -0.45;
const HAIR_ROOT = 1.05; // depth of the bulb below the surface
const DROPS = Array.from({ length: 48 }, (_, i) => ({
  at: rand(i + 11), // where along the injection pass it's released
  dx: (rand(i + 21) - 0.5) * 0.35,
  dy: (rand(i + 31) - 0.5) * 0.3,
  size: 0.035 + rand(i + 41) * 0.03,
}));

const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _y = new THREE.Vector3(0, 1, 0);
const _z = new THREE.Vector3(0, 0, 1);
const _m = new THREE.Object3D();
const _ca = new THREE.Color();
const _gold = new THREE.Color('#f2c14e');
const _bulb = new THREE.Color('#b9615b');

export default function CentrifugeScene({ getProgress, lite }: { getProgress: () => number; lite: boolean }) {
  const lab = useRef<THREE.Group>(null);
  const rotor = useRef<THREE.Group>(null);
  const tube = useRef<THREE.Group>(null);
  const layers = useRef<(THREE.Mesh | null)[]>([]);
  const bloodLine = useRef<THREE.Mesh>(null);
  const scalp = useRef<THREE.Group>(null);
  const syringe = useRef<THREE.Group>(null);
  const syringeFill = useRef<THREE.Mesh>(null);
  const plunger = useRef<THREE.Group>(null);
  const drops = useRef<THREE.InstancedMesh>(null);
  const hairs = useRef<(THREE.Mesh | null)[]>([]);
  const bulbs = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const profile = useMemo(tubeProfile, []);

  useFrame(() => {
    const p = clamp01(getProgress());
    const s = (i: number) => clamp01(p * 4 - i);
    const s0 = s(0), s1 = s(1), s2 = s(2), s3 = s(3);

    // Lab slides out / scalp slides in over the first quarter of step 2.
    const swap = ease(clamp01(s2 / 0.25));
    const labX = -7.5 * swap;
    if (lab.current) {
      lab.current.position.x = labX;
      lab.current.visible = swap < 1;
    }
    if (scalp.current) {
      scalp.current.position.x = 7.5 * (1 - swap);
      scalp.current.visible = swap > 0;
    }

    // ── Rotor spin + tube path (step 1) ──
    const move = ease(clamp01(s1 / 0.2));
    const spinK = clamp01((s1 - 0.2) / 0.6);
    const out = ease(clamp01((s1 - 0.8) / 0.2));
    const theta = Math.PI * 2 * 16 * ease(spinK);
    if (rotor.current) rotor.current.rotation.y = theta;

    if (tube.current) {
      const C = { x: 0.95, y: -0.42, z: 0 }; // rotor slot height (lab-local)
      const slot = { x: C.x + 0.58 * Math.cos(theta), y: C.y, z: -0.58 * Math.sin(theta) };
      const rack = { x: -1.25, y: 0.05, z: 0.2 };
      const show = { x: -0.55, y: 0.1, z: 0.35 };
      let pos = rack;
      let scale = 1;
      let tilt = 0;
      if (p >= 0.25) {
        if (out > 0) {
          pos = { x: lerp(slot.x, show.x, out), y: lerp(slot.y, show.y, out), z: lerp(slot.z, show.z, out) };
          scale = lerp(0.55, 1, out);
          tilt = lerp(0.55, 0, out);
        } else {
          pos = { x: lerp(rack.x, slot.x, move), y: lerp(rack.y, slot.y, move), z: lerp(rack.z, slot.z, move) };
          scale = lerp(1, 0.55, move);
          tilt = lerp(0, 0.55, move);
        }
      }
      tube.current.position.set(pos.x, pos.y, pos.z);
      tube.current.scale.setScalar(scale);
      // Lean outward from the rotor axis, then turn with the rotor.
      _q1.setFromAxisAngle(_y, p >= 0.25 && out < 1 ? theta : 0);
      _q2.setFromAxisAngle(_z, -tilt);
      tube.current.quaternion.copy(_q1.multiply(_q2));
    }

    // Liquid: fills in step 0, separates during the spin.
    const fill = p < 0.25 ? ease(s0) : 1;
    const sep = ease(spinK);
    let base = TUBE_BOTTOM + 0.02;
    LAYERS.forEach((layer, i) => {
      const m = layers.current[i];
      if (!m) return;
      const h = Math.max(0.0001, COL_H * layer.f * fill);
      m.scale.set(1, h, 1);
      m.position.y = base + h / 2;
      base += h;
      _ca.copy(MIXED).lerp(LAYER_COLORS[i], sep);
      (m.material as THREE.MeshStandardMaterial).color.copy(_ca);
    });
    if (bloodLine.current) bloodLine.current.visible = p < 0.25 && s0 > 0.02 && s0 < 0.97;

    // ── Syringe (step 2) ──
    const u = clamp01((s2 - 0.25) / 0.75);
    const down = ease(clamp01(u / 0.15));
    const travel = clamp01((u - 0.15) / 0.7);
    const up = ease(clamp01((u - 0.85) / 0.15));
    const tipX = lerp(-1.5, 1.5, travel);
    if (syringe.current) {
      const leave = ease(s3) * 3.5;
      syringe.current.visible = p >= 0.5;
      const tipY = lerp(lerp(1.4, INJ_DEPTH, down), 1.6, up) + leave;
      syringe.current.position.set(tipX, tipY, FRONT + 0.06);
    }
    const remaining = p < 0.5 ? 1 : 1 - travel;
    if (syringeFill.current) {
      const h = Math.max(0.0001, 0.85 * remaining);
      syringeFill.current.scale.set(1, h, 1);
      syringeFill.current.position.y = 0.62 + h / 2;
    }
    if (plunger.current) plunger.current.position.y = 0.62 + 0.85 * remaining;

    // Plasma droplets released along the pass, absorbed during step 3.
    if (drops.current) {
      DROPS.forEach((d, i) => {
        const born = p >= 0.5 && travel >= d.at;
        const grow = born ? clamp01((travel - d.at) / 0.08) : 0;
        const absorb = ease(clamp01(s3 * 1.6 - d.at * 0.6));
        _m.position.set(lerp(-1.5, 1.5, d.at) + d.dx * (1 + absorb), INJ_DEPTH + d.dy, FRONT + 0.03);
        _m.rotation.set(0, 0, 0);
        _m.scale.setScalar(born ? d.size * grow * (1 - absorb) : 0);
        _m.updateMatrix();
        drops.current!.setMatrixAt(i, _m.matrix);
      });
      drops.current.instanceMatrix.needsUpdate = true;
    }

    // ── Hairs thicken + bulbs glow (step 3) ──
    FOLLICLES.forEach((_, i) => {
      const k = ease(clamp01(s3 * 1.35 - i * 0.07));
      const hair = hairs.current[i];
      if (hair) {
        // Shaft runs from the bulb (y -1.05) up through the surface; only the
        // part above the skin grows, and the whole shaft thickens.
        const above = lerp(0.35, 0.95, k);
        const len = HAIR_ROOT + above;
        const thick = lerp(1, 2.4, k);
        hair.scale.set(thick, len, thick);
        hair.position.y = above - len / 2;
      }
      const bm = bulbs.current[i];
      if (bm) {
        const glow = Math.sin(Math.PI * k) * 0.8 + k * 0.2;
        bm.color.copy(_bulb).lerp(_gold, glow * 0.35);
        bm.emissiveIntensity = glow * 0.5;
      }
    });
  });

  const glass = lite ? (
    <meshStandardMaterial color="#e8f2fb" transparent opacity={0.28} roughness={0.05} depthWrite={false} />
  ) : (
    <meshPhysicalMaterial color="#ffffff" transmission={1} thickness={0.05} roughness={0.05} ior={1.45} transparent />
  );

  return (
    <group position={[0, 0.5, 0]} scale={1.12}>
      {/* ── Lab: tube rack + centrifuge ─────────────────────────────── */}
      <group ref={lab}>
        {/* Bench */}
        <mesh position={[0, -0.98, 0]}>
          <boxGeometry args={[4.6, 0.08, 1.8]} />
          <meshStandardMaterial color="#e8eff7" roughness={0.8} />
        </mesh>
        {/* Tube rack */}
        <mesh position={[-1.25, -0.72, 0.2]}>
          <boxGeometry args={[0.6, 0.45, 0.4]} />
          <meshStandardMaterial color="#c9d8ea" roughness={0.6} />
        </mesh>
        {/* Blood line into the tube while it fills */}
        <mesh ref={bloodLine} position={[-1.25, 1.35, 0.2]}>
          <cylinderGeometry args={[0.025, 0.025, 1.7, 8]} />
          <meshStandardMaterial color="#7a0f1a" roughness={0.4} />
        </mesh>
        {/* Centrifuge body (open bowl so the rotor is visible) */}
        <group position={[0.95, -0.75, 0]}>
          <mesh>
            <cylinderGeometry args={[1.05, 1.1, 0.4, 48, 1, true]} />
            <meshStandardMaterial color="#f5f8fc" roughness={0.35} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, -0.19, 0]}>
            <cylinderGeometry args={[1.1, 1.1, 0.04, 48]} />
            <meshStandardMaterial color="#dfe7f1" roughness={0.5} />
          </mesh>
          <mesh position={[0, 0.2, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[1.07, 0.035, 10, 64]} />
            <meshStandardMaterial color="#0B2560" roughness={0.4} />
          </mesh>
          {/* Rotor with 6 tube holders */}
          <group ref={rotor} position={[0, 0.12, 0]}>
            <mesh>
              <cylinderGeometry args={[0.85, 0.85, 0.06, 40]} />
              <meshStandardMaterial color="#9aa7b8" metalness={0.6} roughness={0.3} />
            </mesh>
            <mesh position={[0, 0.07, 0]}>
              <cylinderGeometry args={[0.12, 0.12, 0.12, 20]} />
              <meshStandardMaterial color="#6b7a8e" metalness={0.6} roughness={0.3} />
            </mesh>
            {Array.from({ length: 6 }, (_, i) => {
              const a = (i / 6) * Math.PI * 2;
              return (
                <mesh key={i} position={[0.58 * Math.cos(a), 0.06, -0.58 * Math.sin(a)]} rotation={[0, a, -0.55]}>
                  <cylinderGeometry args={[0.1, 0.1, 0.16, 16]} />
                  <meshStandardMaterial color="#7d8ba0" metalness={0.5} roughness={0.35} />
                </mesh>
              );
            })}
          </group>
        </group>

        {/* Blood tube (moves between rack, rotor and front) */}
        <group ref={tube}>
          {LAYERS.map((l, i) => (
            <mesh
              key={i}
              ref={(el) => {
                layers.current[i] = el;
              }}
            >
              <cylinderGeometry args={[TUBE_R - 0.012, TUBE_R - 0.012, 1, 20]} />
              <meshStandardMaterial color={l.color} roughness={0.35} />
            </mesh>
          ))}
          <mesh>
            <latheGeometry args={[profile, 28]} />
            {glass}
          </mesh>
          <mesh position={[0, 0.85, 0]}>
            <cylinderGeometry args={[0.165, 0.165, 0.2, 20]} />
            <meshStandardMaterial color="#60A5D8" roughness={0.5} />
          </mesh>
        </group>
      </group>

      {/* ── Scalp cross-section ─────────────────────────────────────── */}
      <group ref={scalp} visible={false}>
        <mesh position={[0, -EPI / 2, 0]}>
          <boxGeometry args={[W, EPI, D]} />
          <meshStandardMaterial color="#e9bfa6" roughness={0.75} />
        </mesh>
        <mesh position={[0, -EPI - DERM / 2, 0]}>
          <boxGeometry args={[W, DERM, D]} />
          <meshStandardMaterial color="#e6a39a" roughness={0.85} />
        </mesh>
        <mesh position={[0, -EPI - DERM - FAT / 2, 0]}>
          <boxGeometry args={[W, FAT, D]} />
          <meshStandardMaterial color="#f3dc9e" roughness={0.9} />
        </mesh>
        {FOLLICLES.map((x, i) => (
          <group key={x} position={[x, 0, FRONT - 0.02]}>
            <mesh position={[0, -0.62, 0]}>
              <cylinderGeometry args={[0.055, 0.08, 0.95, 12]} />
              <meshStandardMaterial color="#d48077" roughness={0.7} />
            </mesh>
            <mesh position={[0, -1.12, 0]}>
              <sphereGeometry args={[0.105, 16, 12]} />
              <meshStandardMaterial
                ref={(el) => {
                  bulbs.current[i] = el;
                }}
                color="#b9615b"
                emissive="#f2c14e"
                emissiveIntensity={0}
                roughness={0.6}
              />
            </mesh>
            <mesh
              ref={(el) => {
                hairs.current[i] = el;
              }}
              // In front of the sheath so the root shows on the cut face.
              position={[0, 0, 0.09]}
              rotation={[0, 0, (i - 2) * 0.03]}
            >
              <cylinderGeometry args={[0.013, 0.015, 1, 8]} />
              <meshStandardMaterial color="#3b2a22" roughness={0.5} />
            </mesh>
          </group>
        ))}

        <instancedMesh ref={drops} args={[undefined, undefined, DROPS.length]} frustumCulled={false}>
          <sphereGeometry args={[1, 12, 10]} />
          <meshStandardMaterial color="#f2c14e" emissive="#f2c14e" emissiveIntensity={0.25} roughness={0.2} />
        </instancedMesh>

        {/* Syringe — needle tip at the group's origin */}
        <group ref={syringe} visible={false} rotation={[0, 0, 0.35]} scale={0.8}>
          <mesh position={[0, 0.3, 0]}>
            <cylinderGeometry args={[0.008, 0.008, 0.6, 6]} />
            <meshStandardMaterial color="#c9d1db" metalness={0.8} roughness={0.2} />
          </mesh>
          <mesh position={[0, 0.6, 0]}>
            <cylinderGeometry args={[0.05, 0.12, 0.06, 16]} />
            <meshStandardMaterial color="#e8eff7" roughness={0.4} />
          </mesh>
          <mesh ref={syringeFill}>
            <cylinderGeometry args={[0.1, 0.1, 1, 18]} />
            <meshStandardMaterial color="#f2c14e" roughness={0.3} />
          </mesh>
          <mesh position={[0, 1.08, 0]}>
            <cylinderGeometry args={[0.125, 0.125, 0.95, 24, 1, true]} />
            <meshStandardMaterial color="#e8f2fb" transparent opacity={0.3} roughness={0.05} side={THREE.DoubleSide} depthWrite={false} />
          </mesh>
          <group ref={plunger}>
            <mesh position={[0, 0.02, 0]}>
              <cylinderGeometry args={[0.105, 0.105, 0.05, 18]} />
              <meshStandardMaterial color="#3d4b5f" roughness={0.6} />
            </mesh>
            <mesh position={[0, 0.55, 0]}>
              <cylinderGeometry args={[0.025, 0.025, 1.05, 8]} />
              <meshStandardMaterial color="#f5f8fc" roughness={0.5} />
            </mesh>
            <mesh position={[0, 1.08, 0]}>
              <cylinderGeometry args={[0.15, 0.15, 0.04, 20]} />
              <meshStandardMaterial color="#f5f8fc" roughness={0.5} />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  );
}
