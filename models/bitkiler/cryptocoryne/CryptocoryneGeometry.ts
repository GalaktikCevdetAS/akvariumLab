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

export function createCryptocoryneGeometry(options: PlantVisualOptions = {}): PlantBuiltAsset {
  const state: PlantLifecycleState = options.state ?? 'living';
  const parts: THREE.BufferGeometry[] = [];
  const droop = state === 'living' ? 0.35 : state === 'wilted' ? 0.85 : 1.15;
  const scaleMod = state === 'living' ? 1.0 : state === 'wilted' ? 0.75 : 0.48;

  // Taban rozeti (Y = 0)
  const base = new THREE.CylinderGeometry(0.08, 0.05, 0.07, 8);
  base.translate(0, 0.035, 0);
  parts.push(base);

  // Dalgalı/kırışık kenarlı kripto yaprakları
  const count = 11;
  for (let i = 0; i < count; i++) {
    const yaw = (i / count) * Math.PI * 2;
    const tilt = 0.42 + droop * 0.45;
    const blade = new THREE.SphereGeometry(0.11 * scaleMod, 12, 8);
    blade.scale(0.85, 0.14, 2.2);
    blade.rotateX(Math.PI / 2 - tilt);
    blade.rotateY(yaw);
    blade.translate(
      Math.sin(yaw) * 0.22 * scaleMod,
      Math.max(0.03, (0.24 - droop * 0.14) * scaleMod),
      Math.cos(yaw) * 0.22 * scaleMod
    );
    parts.push(blade);
  }

  const geometry = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());

  // Cryptocoryne canlıyken bronz-zeytin yeşili, zayıflayınca soluk kahve/zeytin
  const colorHex =
    options.colorOverride ??
    (state === 'living' ? '#5c6b28' : state === 'wilted' ? '#7a743b' : '#473626');

  const material = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: state === 'living' ? 0.52 : state === 'wilted' ? 0.78 : 0.95,
    metalness: 0.04,
    side: THREE.DoubleSide,
    transparent: state === 'dead',
    opacity: state === 'dead' ? 0.74 : 1.0,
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