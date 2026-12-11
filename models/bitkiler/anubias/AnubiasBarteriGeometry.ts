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

export function createAnubiasBarteriGeometry(options: PlantVisualOptions = {}): PlantBuiltAsset {
  const state: PlantLifecycleState = options.state ?? 'living';
  const parts: THREE.BufferGeometry[] = [];
  const droop = state === 'living' ? 0.12 : state === 'wilted' ? 0.62 : 0.95;
  const scaleMod = state === 'living' ? 1.15 : state === 'wilted' ? 0.85 : 0.6;

  // Daha kalın rizom tabanı (Y = 0)
  const rhizome = new THREE.CylinderGeometry(0.065, 0.08, 0.44, 10);
  rhizome.rotateZ(Math.PI / 2);
  rhizome.translate(0, 0.065, 0);
  parts.push(rhizome);

  // Geniş oval barteri yaprakları
  for (let i = 0; i < 8; i++) {
    const theta = (i / 8) * Math.PI * 2;
    const xOff = ((i % 4) - 1.5) * 0.11;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(xOff, 0.07, 0),
      new THREE.Vector3(xOff + Math.cos(theta) * 0.16, (0.32 - droop * 0.16) * scaleMod, Math.sin(theta) * 0.16),
      new THREE.Vector3(xOff + Math.cos(theta) * 0.28, (0.52 - droop * 0.34) * scaleMod, Math.sin(theta) * 0.28),
    ]);
    parts.push(new THREE.TubeGeometry(curve, 10, 0.02 * scaleMod, 6, false));

    const leaf = new THREE.SphereGeometry(0.18 * scaleMod, 14, 10);
    leaf.scale(1.4, 0.12, 0.95);
    leaf.rotateZ(-droop * 0.9);
    leaf.rotateY(-theta);
    leaf.translate(
      xOff + Math.cos(theta) * 0.32,
      Math.max(0.04, (0.54 - droop * 0.36) * scaleMod),
      Math.sin(theta) * 0.32
    );
    parts.push(leaf);
  }

  const geometry = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());

  const colorHex =
    options.colorOverride ??
    (state === 'living' ? '#1e6f38' : state === 'wilted' ? '#657338' : '#3f2e21');

  const material = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: state === 'living' ? 0.42 : state === 'wilted' ? 0.74 : 0.95,
    metalness: 0.05,
    transparent: state === 'dead',
    opacity: state === 'dead' ? 0.76 : 1.0,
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