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

export function createLudwigiaGeometry(options: PlantVisualOptions = {}): PlantBuiltAsset {
  const state: PlantLifecycleState = options.state ?? 'living';
  const parts: THREE.BufferGeometry[] = [];
  const hScale = state === 'living' ? 1.0 : state === 'wilted' ? 0.72 : 0.45;
  const droop = state === 'living' ? 0.15 : state === 'wilted' ? 0.65 : 0.95;

  const stems = 4;
  for (let s = 0; s < stems; s++) {
    const ang = (s / stems) * Math.PI * 2 + 0.3;
    const bx = Math.cos(ang) * 0.1;
    const bz = Math.sin(ang) * 0.1;
    const h = (0.68 + (s % 2) * 0.14) * hScale;

    const stem = new THREE.CylinderGeometry(0.015, 0.018, h, 7);
    stem.rotateZ(droop * 0.3 * Math.cos(ang));
    stem.translate(bx, h / 2, bz);
    parts.push(stem);

    // Karşılıklı çift yaprak boğumları
    const pairs = 6;
    for (let p = 1; p <= pairs; p++) {
      const y = (p / (pairs + 1)) * h;
      [-1, 1].forEach((side) => {
        const leafAng = ang + p * 0.65 + (side > 0 ? 0 : Math.PI);
        const leaf = new THREE.SphereGeometry(0.068 * hScale, 10, 8);
        leaf.scale(1.45, 0.14, 0.75);
        leaf.rotateZ(-droop * 0.55);
        leaf.rotateY(leafAng);
        leaf.translate(
          bx + Math.cos(leafAng) * 0.085 * hScale,
          y,
          bz + Math.sin(leafAng) * 0.085 * hScale
        );
        parts.push(leaf);
      });
    }
  }

  const geometry = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());

  // Ludwigia yüksek ışık/kırmızı dengede kızıl-bordo tonlar alabilir; solunca mat zeytin/kahve
  const colorHex =
    options.colorOverride ??
    (state === 'living' ? '#c24135' : state === 'wilted' ? '#8c6d3f' : '#4a3525');

  const material = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: state === 'living' ? 0.46 : state === 'wilted' ? 0.74 : 0.95,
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