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

export function createVallisneriaGeometry(options: PlantVisualOptions = {}): PlantBuiltAsset {
  const state: PlantLifecycleState = options.state ?? 'living';
  const parts: THREE.BufferGeometry[] = [];
  const ribbonCount = 9;
  const hFactor = state === 'living' ? 1.0 : state === 'wilted' ? 0.65 : 0.35;
  const twist = state === 'living' ? 1.4 : state === 'wilted' ? 0.4 : 0.1;

  for (let i = 0; i < ribbonCount; i++) {
    const ang = (i / ribbonCount) * Math.PI * 2;
    const rx = Math.cos(ang) * 0.08;
    const rz = Math.sin(ang) * 0.08;
    const height = (0.95 + (i % 3) * 0.22) * hFactor;

    const pts: THREE.Vector3[] = [];
    for (let s = 0; s <= 8; s++) {
      const t = s / 8;
      pts.push(
        new THREE.Vector3(
          rx + Math.sin(t * Math.PI * twist + ang) * (0.14 + t * 0.14),
          t * height,
          rz + Math.cos(t * Math.PI * twist + ang) * (0.14 + t * 0.14)
        )
      );
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tube = new THREE.TubeGeometry(curve, 14, 0.022 * Math.sqrt(hFactor), 5, false);
    tube.scale(1.4, 1.0, 0.35);
    parts.push(tube);
  }

  const geometry = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());

  const colorHex =
    options.colorOverride ??
    (state === 'living' ? '#43b05c' : state === 'wilted' ? '#8c923f' : '#4a3a28');

  const material = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: state === 'living' ? 0.45 : state === 'wilted' ? 0.72 : 0.94,
    metalness: 0.03,
    side: THREE.DoubleSide,
    transparent: state === 'dead',
    opacity: state === 'dead' ? 0.72 : 1.0,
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