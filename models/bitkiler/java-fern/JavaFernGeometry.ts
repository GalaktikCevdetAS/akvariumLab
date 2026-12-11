import * as THREE from 'three';
import { PlantBuiltAsset, PlantLifecycleState, PlantVisualOptions } from '../anubias/AnubiasGeometry';

function mergeGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = geos.map((g) => (g.index ? g.toNonIndexed() : g.clone()));
  let total = 0;
  for (const g of nonIndexed) total += g.attributes.position.count;
  const pos = new Float32Array(total * 3);
  const norm = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  let ptr = 0;
  for (const g of nonIndexed) {
    pos.set(g.attributes.position.array as Float32Array, ptr * 3);
    norm.set(g.attributes.normal.array as Float32Array, ptr * 3);
    uv.set(g.attributes.uv ? (g.attributes.uv.array as Float32Array) : new Float32Array(g.attributes.position.count * 2), ptr * 2);
    ptr += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

export function createJavaFernGeometry(options: PlantVisualOptions = {}): PlantBuiltAsset {
  const state: PlantLifecycleState = options.state ?? 'living';
  const parts: THREE.BufferGeometry[] = [];
  const droop = state === 'living' ? 0.25 : state === 'wilted' ? 0.72 : 1.05;
  const lenScale = state === 'living' ? 1.0 : state === 'wilted' ? 0.8 : 0.58;

  // Sürünücü rizom (Y = 0)
  const root = new THREE.CylinderGeometry(0.035, 0.045, 0.36, 8);
  root.rotateZ(Math.PI / 2);
  root.translate(0, 0.04, 0);
  parts.push(root);

  // Uzun şerit/kılıç formunda eğrelti yaprakları
  for (let i = 0; i < 10; i++) {
    const yaw = (i / 10) * Math.PI * 2;
    const xBase = ((i % 5) - 2) * 0.07;
    const blade = new THREE.ConeGeometry(0.075 * lenScale, 0.78 * lenScale, 8, 6);
    blade.scale(1.2, 1.0, 0.14);
    blade.rotateX(Math.PI / 2 - droop * 0.55);
    blade.rotateY(yaw);
    blade.translate(
      xBase + Math.sin(yaw) * 0.28 * lenScale,
      Math.max(0.04, (0.34 - droop * 0.22) * lenScale),
      Math.cos(yaw) * 0.28 * lenScale
    );
    parts.push(blade);
  }

  const geometry = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());

  const colorHex =
    options.colorOverride ??
    (state === 'living' ? '#2e8b57' : state === 'wilted' ? '#7a8438' : '#4a3525');

  const material = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: state === 'living' ? 0.48 : state === 'wilted' ? 0.75 : 0.94,
    metalness: 0.04,
    side: THREE.DoubleSide,
    transparent: state === 'dead',
    opacity: state === 'dead' ? 0.75 : 1.0,
  });

  return {
    geometry,
    material,
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}