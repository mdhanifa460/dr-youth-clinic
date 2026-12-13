'use client';

// Loads a real device model (.glb) — e.g. a phone scan of the clinic's own
// handpiece from Polycam / Luma / KIRI — and shows `fallback` (the procedural
// model) while it loads, or for good if the file is missing or broken.
//
// - GLTFLoader (+ the small Meshopt decoder) is imported on demand, so a
//   chapter without a model file downloads none of it.
// - The model is auto-fitted: scaled to `height` scene units, centred on x/z,
//   with its lowest point (the tip) at the group's origin, after applying
//   `rotation` (to fix a scan that was captured lying down or upside down).
// - Everything it created is disposed on unmount.
//
// Compress scans before adding them (typical phone scan: 20–60 MB → 2–5 MB):
//   npx @gltf-transform/cli optimize in.glb out.glb --compress meshopt --texture-compress webp --texture-size 1024

import { useThree } from '@react-three/fiber';
import { useEffect, useState, type ReactNode } from 'react';
import * as THREE from 'three';

function disposeTree(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry?.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => {
      if (!m) return;
      Object.values(m).forEach((v) => {
        if (v instanceof THREE.Texture) v.dispose();
      });
      m.dispose();
    });
  });
}

function fitModel(root: THREE.Object3D, height: number, rotation: [number, number, number]) {
  const wrapper = new THREE.Group();
  root.rotation.set(...rotation);
  wrapper.add(root);
  wrapper.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const scale = height / Math.max(1e-6, size.y);
  root.scale.multiplyScalar(scale);
  wrapper.updateMatrixWorld(true);
  const fitted = new THREE.Box3().setFromObject(root);
  const center = fitted.getCenter(new THREE.Vector3());
  // Tip (lowest point) at the origin, centred horizontally.
  root.position.set(-center.x, -fitted.min.y, -center.z);
  return wrapper;
}

export default function GlbModel({
  url,
  height = 1.8,
  rotation = [0, 0, 0],
  fallback,
}: {
  url?: string;
  height?: number;
  rotation?: [number, number, number];
  fallback: ReactNode;
}) {
  const [model, setModel] = useState<THREE.Object3D | null>(null);
  const invalidate = useThree((s) => s.invalidate);
  const rx = rotation[0];
  const ry = rotation[1];
  const rz = rotation[2];

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    let loaded: THREE.Object3D | null = null;
    (async () => {
      try {
        // Cheap existence check first, so a chapter whose model file hasn't
        // been added yet doesn't download the loader for nothing.
        const head = await fetch(url, { method: 'HEAD' });
        if (!head.ok || (head.headers.get('content-type') ?? '').includes('text/html')) {
          throw new Error(`HTTP ${head.status}`);
        }
        if (cancelled) return;
        const [{ GLTFLoader }, meshopt] = await Promise.all([
          import('three/examples/jsm/loaders/GLTFLoader.js'),
          import('three/examples/jsm/libs/meshopt_decoder.module.js'),
        ]);
        const loader = new GLTFLoader();
        // The runtime module exports MeshoptDecoder; @types/three points its
        // types at the uninstalled `meshoptimizer` package, hence the cast.
        loader.setMeshoptDecoder((meshopt as unknown as { MeshoptDecoder: Parameters<typeof loader.setMeshoptDecoder>[0] }).MeshoptDecoder);
        const gltf = await loader.loadAsync(url);
        if (cancelled) return disposeTree(gltf.scene);
        loaded = gltf.scene;
        setModel(fitModel(gltf.scene, height, [rx, ry, rz]));
        invalidate(); // demand-mode canvas: draw the new model now
      } catch (err) {
        // Missing (404) or unreadable file: keep the procedural fallback.
        if (process.env.NODE_ENV !== 'production') {
          console.info(`[how-it-works] model ${url} not used, showing fallback:`, (err as Error)?.message);
        }
      }
    })();
    return () => {
      cancelled = true;
      if (loaded) disposeTree(loaded);
      setModel(null);
    };
  }, [url, height, rx, ry, rz, invalidate]);

  return model ? <primitive object={model} /> : <>{fallback}</>;
}
