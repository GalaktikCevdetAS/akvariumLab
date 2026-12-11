'use client';

import React from 'react';
import SilisKumMesh from './silis-kum/SilisKumMesh';
import BazaltKumMesh from './BazaltKumMesh';
import HagenKumMesh from './HagenKumMesh';
import KizilKilManadoMesh from './KizilKilManadoMesh';
import AktifKaridesTopragiMesh from './AktifKaridesTopragiMesh';
import MercanKirigiMesh from './MercanKirigiMesh';
import DereKumuMesh from './DereKumuMesh';
import { Product } from '../../lib/supabase/catalogService';

export interface SandLayerItem {
  product: Product;
  quantity: number;
}

export interface KumMeshRouterProps {
  tankWidth: number;
  tankDepth: number;
  tankHeight: number;
  sandLayers: SandLayerItem[];
  onHoverLayer?: (product: Product, x: number, y: number) => void;
  onOutLayer?: () => void;
}

function getSandDensityFactor(slug: string): number {
  const s = slug.toLowerCase();
  if (s.includes('manado') || s.includes('kizil-kil')) return 0.85;
  if (s.includes('aktif') || s.includes('soil')) return 0.8;
  if (s.includes('mercan') || s.includes('aragonit')) return 0.75;
  if (s.includes('hagen')) return 0.7;
  return 0.65;
}

function renderSingleSandMesh(
  slug: string,
  tankWidth: number,
  tankDepth: number,
  tankHeight: number,
  kg: number
) {
  const s = slug.toLowerCase().trim();

  if (s.includes('bazalt')) {
    return (
      <BazaltKumMesh
        tankWidth={tankWidth}
        tankDepth={tankDepth}
        tankHeight={tankHeight}
        totalSandKg={kg}
      />
    );
  }
  if (s.includes('hagen')) {
    return (
      <HagenKumMesh
        tankWidth={tankWidth}
        tankDepth={tankDepth}
        tankHeight={tankHeight}
        totalSandKg={kg}
      />
    );
  }
  if (s.includes('manado') || s.includes('kizil-kil')) {
    return (
      <KizilKilManadoMesh
        tankWidth={tankWidth}
        tankDepth={tankDepth}
        tankHeight={tankHeight}
        totalSandKg={kg}
      />
    );
  }
  if (s.includes('aktif') || s.includes('soil')) {
    return (
      <AktifKaridesTopragiMesh
        tankWidth={tankWidth}
        tankDepth={tankDepth}
        tankHeight={tankHeight}
        totalSandKg={kg}
      />
    );
  }
  if (s.includes('mercan') || s.includes('aragonit')) {
    return (
      <MercanKirigiMesh
        tankWidth={tankWidth}
        tankDepth={tankDepth}
        tankHeight={tankHeight}
        totalSandKg={kg}
      />
    );
  }
  if (s.includes('dere')) {
    return (
      <DereKumuMesh
        tankWidth={tankWidth}
        tankDepth={tankDepth}
        tankHeight={tankHeight}
        totalSandKg={kg}
      />
    );
  }

  return (
    <SilisKumMesh
      tankWidth={tankWidth}
      tankDepth={tankDepth}
      tankHeight={tankHeight}
      totalSandKg={kg}
      sandType="silis"
    />
  );
}

export default function KumMeshRouter({
  tankWidth,
  tankDepth,
  tankHeight,
  sandLayers,
  onHoverLayer,
  onOutLayer,
}: KumMeshRouterProps) {
  const activeLayers = sandLayers.filter((l) => l.quantity > 0);
  if (activeLayers.length === 0) return null;

  const glassThickness = 0.04;
  const innerW = Math.max(0.1, tankWidth - glassThickness * 2);
  const innerD = Math.max(0.1, tankDepth - glassThickness * 2);
  const baseArea = innerW * innerD;
  const maxAllowedTotalHeight = tankHeight * 0.35;

  // Her katmanın kendi hacim katsayısına göre ham yüksekliğini hesapla
  const rawHeights = activeLayers.map((layer) => {
    const density = getSandDensityFactor(layer.product.slug || '');
    const vol = layer.quantity * density;
    return vol / baseArea;
  });

  const totalRawHeight = rawHeights.reduce((a, b) => a + b, 0);
  const scaleRatio =
    totalRawHeight > maxAllowedTotalHeight
      ? maxAllowedTotalHeight / totalRawHeight
      : 1;

  let cumulativeOffsetY = 0;

  return (
    <group>
      {activeLayers.map((layer, index) => {
        const layerHeight = rawHeights[index] * scaleRatio;
        const offsetY = cumulativeOffsetY;
        cumulativeOffsetY += layerHeight;

        const density = getSandDensityFactor(layer.product.slug || '');
        const effectiveKg = (layerHeight * baseArea) / density;

        return (
          <group
            key={layer.product.id || `${layer.product.slug}-${index}`}
            position={[0, offsetY, 0]}
            onPointerOver={(e) => {
              e.stopPropagation();
              onHoverLayer?.(layer.product, e.clientX, e.clientY);
            }}
            onPointerOut={() => onOutLayer?.()}
          >
            {renderSingleSandMesh(
              layer.product.slug || 'silis-kumu-beyaz',
              tankWidth,
              tankDepth,
              tankHeight,
              effectiveKg
            )}
          </group>
        );
      })}
    </group>
  );
}