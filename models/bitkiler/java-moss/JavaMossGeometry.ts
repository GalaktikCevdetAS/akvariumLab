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

export function createJavaMossGeometry(options: PlantVisualOptions = {}): PlantBuiltAsset {
  const state: PlantLifecycleState = options.state ?? 'living';
  const parts: THREE.BufferGeometry[] = [];
  const puffScale = state === 'living' ? 1.0 : state === 'wilted' ? 0.72 : 0.45;
  const heightScale = state === 'living' ? 0.55 : state === 'wilted' ? 0.34 : 0.16;

  // Yosun yastığı kümeleri (taban Y = 0)
  const clusters = [
    { x: 0, z: 0, r: 0.24 },
    { x: 0.16, z: 0.08, r: 0.18 },
    { x: -0.15, z: 0.1, r: 0.19 },
    { x: 0.06, z: -0.16, r: 0.17 },
    { x: -0.1, z: -0.14, r: 0.16 },
  ];

  clusters.forEach((c, idx) => {
    const dome = new THREE.SphereGeometry(c.r * puffScale, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
    dome.scale(1.1, heightScale, 1.05);
    dome.translate(c.x * puffScale, heightScale * 0.12, c.z * puffScale);
    parts.push(dome);

    // İnce dallanan yosun tutamları
    for (let b = 0; b < 4; b++) {
      const ang = idx * 1.1 + b * 1.5;
      const sprig = new THREE.ConeGeometry(0.03 * puffScale, 0.14 * puffScale, 5);
      sprig.rotateZ(0.45 * (b % 2 === 0 ? 1 : -1));
      sprig.rotateY(ang);
      sprig.translate(
        c.x * puffScale + Math.cos(ang) * c.r * 0.5 * puffScale,
        heightScale * 0.55,
        c.z * puffScale + Math.sin(ang) * c.r * 0.5 * puffScale
      );
      parts.push(sprig);
    }
  });

  const geometry = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());

  const colorHex =
    options.colorOverride ??
    (state === 'living' ? '#3cb043' : state === 'wilted' ? '#8c8a3a' : '#4b3b28');

  const material = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: state === 'living' ? 0.78 : state === 'wilted' ? 0.88 : 0.96,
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