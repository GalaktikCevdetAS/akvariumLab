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

export function createAmazonHanceriGeometry(options: PlantVisualOptions = {}): PlantBuiltAsset {
  const state: PlantLifecycleState = options.state ?? 'living';
  const parts: THREE.BufferGeometry[] = [];
  const droop = state === 'living' ? 0.22 : state === 'wilted' ? 0.78 : 1.15;
  const heightMult = state === 'living' ? 1.0 : state === 'wilted' ? 0.72 : 0.42;

  // Rozet kök tacı (Y = 0)
  const crown = new THREE.CylinderGeometry(0.11, 0.06, 0.1, 10);
  crown.translate(0, 0.05, 0);
  parts.push(crown);

  // İç (dik) ve dış (yayılan) mızrak yapraklar
  const leafCount = 12;
  for (let i = 0; i < leafCount; i++) {
    const isOuter = i >= 5;
    const angle = (i / leafCount) * Math.PI * 2;
    const tilt = (isOuter ? 0.52 : 0.22) + droop * 0.45;
    const length = (isOuter ? 0.92 : 1.12) * heightMult;

    const leaf = new THREE.ConeGeometry(0.085, length, 8, 5);
    leaf.scale(1.3, 1.0, 0.16);
    leaf.translate(0, length * 0.5, 0);
    leaf.rotateZ(-tilt);
    leaf.rotateY(angle);
    leaf.translate(0, 0.06, 0);
    parts.push(leaf);
  }

  const geometry = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());

  const colorHex =
    options.colorOverride ??
    (state === 'living' ? '#32a852' : state === 'wilted' ? '#8f8c3a' : '#4a3826');

  const material = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: state === 'living' ? 0.48 : state === 'wilted' ? 0.74 : 0.95,
    metalness: 0.03,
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