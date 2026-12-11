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

export function createTilkiKuyruguGeometry(options: PlantVisualOptions = {}): PlantBuiltAsset {
  const state: PlantLifecycleState = options.state ?? 'living';
  const parts: THREE.BufferGeometry[] = [];
  const hScale = state === 'living' ? 1.0 : state === 'wilted' ? 0.68 : 0.42;
  const fluff = state === 'living' ? 1.0 : state === 'wilted' ? 0.65 : 0.35;

  // Gövde ve fırça/kuyruk benzeri yoğun iğne halkaları
  for (let s = 0; s < 4; s++) {
    const ang = (s / 4) * Math.PI * 2;
    const x0 = Math.cos(ang) * 0.1;
    const z0 = Math.sin(ang) * 0.1;
    const len = (0.78 + (s % 2) * 0.16) * hScale;

    const spine = new THREE.CylinderGeometry(0.014, 0.018, len, 6);
    spine.translate(x0, len / 2, z0);
    parts.push(spine);

    const whorls = 12;
    for (let w = 1; w <= whorls; w++) {
      const y = (w / (whorls + 1)) * len;
      const needleCount = 6;
      for (let n = 0; n < needleCount; n++) {
        const nAng = (n / needleCount) * Math.PI * 2 + w * 0.7;
        const needle = new THREE.ConeGeometry(0.015 * fluff, 0.13 * fluff, 4);
        needle.rotateZ(Math.PI / 2 - 0.35);
        needle.rotateY(nAng);
        needle.translate(
          x0 + Math.cos(nAng) * 0.045 * fluff,
          y,
          z0 + Math.sin(nAng) * 0.045 * fluff
        );
        parts.push(needle);
      }
    }
  }

  const geometry = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());

  const colorHex =
    options.colorOverride ??
    (state === 'living' ? '#2fa84f' : state === 'wilted' ? '#858a3a' : '#463726');

  const material = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: state === 'living' ? 0.55 : state === 'wilted' ? 0.78 : 0.95,
    metalness: 0.02,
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