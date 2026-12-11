import { create } from 'zustand';
import {
  Product,
  TankItem,
  CompatibilityRule,
  YemProduct,
  fetchCatalogWithStatus,
} from '../lib/supabase/catalogService';
import {
  EcosystemStatus,
  evaluateEcosystem,
  getMaxPlantsForTank,
  getTankDimensionsCm,
  calculateTankBounds,
} from '../lib/simulation/ecosystemEngine';
import { PlacedEquipment } from '../types/aquarium';

export type { PlacedEquipment };

export interface PlacedPlant {
  instanceId: string;
  productId: string;
  product: Product;
  position: [number, number, number];
  rotationY: number;
  scale: number;
}

export function isLightProduct(product: Product): boolean {
  const sub = (product.sub_category || '').toLowerCase().trim();
  const slug = (product.slug || '').toLowerCase().trim();
  const name = (product.name || '').toLowerCase().trim();
  return (
    sub === 'aydinlatmalar' ||
    sub === 'isiklar' ||
    slug.startsWith('led-') ||
    slug.includes('aydinlatma') ||
    name.includes('aydınlatma') ||
    name.includes('led') ||
    (typeof product.lumen === 'number' && product.lumen > 0)
  );
}

function buildFallbackYemProduct(slug: string, index: number): YemProduct {
  const formattedName = slug
    .replace(/^yem-/, '')
    .split('-')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

  return {
    id: `fallback-feed-${index}`,
    slug,
    name: formattedName,
    description: `${formattedName} akvaryum yemi`,
    price: 120,
    color: '#f59e0b',
    feed_type: 'granul',
    target_species: [],
    target_variants: [],
    protein_percent: 42,
    fiber_percent: 4,
    fat_percent: 6,
    sinking: true,
    pellet_size_mm: 1.0,
    stock: 99,
    is_active: true,
  } as unknown as YemProduct;
}

/**
 * Tanktaki canlı türlerine göre tezgah/masa üzerinde gösterilecek aktif yem kutularını hesaplar.
 */
export function computeActiveCounterFeeds(
  tankItems: TankItem[],
  yemler: YemProduct[] = []
): YemProduct[] {
  const safeItems = Array.isArray(tankItems) ? tankItems : [];
  const safeFeeds = Array.isArray(yemler) ? yemler : [];
  const neededSlugs = new Set<string>();

  for (const item of safeItems) {
    if (item.quantity <= 0 || item.product.category !== 'canlilar') continue;
    const slug = (item.product.slug || '').toLowerCase();
    const species = (item.product.species || '').toLowerCase();

    if (species.includes('beta') || slug.includes('beta')) {
      neededSlugs.add('yem-beta-pro');
    } else if (species.includes('lepistes') || slug.includes('lepistes')) {
      neededSlugs.add('yem-lepistes-pul');
    } else if (species.includes('vatoz') || slug.includes('vatoz')) {
      neededSlugs.add('yem-vatoz-tablet');
    } else if (species.includes('karides') || slug.includes('karides')) {
      neededSlugs.add('yem-karides-dip');
    } else if (species.includes('helena') || slug.includes('helena')) {
      neededSlugs.add('yem-helena-protein');
    } else if (
      species.includes('salyangoz') ||
      slug.includes('salyangoz') ||
      slug.includes('nerite') ||
      slug.includes('elma')
    ) {
      neededSlugs.add('yem-salyangoz-kalsiyum');
    } else {
      neededSlugs.add('yem-yavru-mikro');
    }
  }

  if (neededSlugs.size === 0) return [];

  const matchedFromCatalog = safeFeeds.filter((y) => neededSlugs.has(y.slug));
  if (matchedFromCatalog.length > 0) {
    return matchedFromCatalog;
  }

  return Array.from(neededSlugs).map((slug, index) =>
    buildFallbackYemProduct(slug, index)
  );
}

export function isSpongeOrAirFilter(product: Product): boolean {
  const slug = (product.slug || '').toLowerCase();
  const name = (product.name || '').toLowerCase();
  return (
    product.needs_air_pump === true ||
    slug.includes('pipo') ||
    slug.includes('sunger') ||
    slug.includes('sponge') ||
    name.includes('pipo') ||
    name.includes('sünger') ||
    name.includes('sunger')
  );
}

export function isHeaterProduct(product: Product): boolean {
  const sub = (product.sub_category || '').toLowerCase();
  const slug = (product.slug || '').toLowerCase();
  const name = (product.name || '').toLowerCase();
  return (
    sub === 'isiticilar' ||
    sub === 'isitici' ||
    slug.includes('isitici') ||
    name.includes('ısıtıcı') ||
    name.includes('isitici')
  );
}

export function isMotorizedInternalFilter(product: Product): boolean {
  const sub = (product.sub_category || '').toLowerCase();
  const slug = (product.slug || '').toLowerCase();
  const name = (product.name || '').toLowerCase();
  const zone = (product.placement_zone || '').toLowerCase();
  if (isHeaterProduct(product)) return false;
  if (isSpongeOrAirFilter(product)) return false;
  if (sub === 'ic-filtreler' || sub === 'ic-filtre') return true;
  if (zone === 'glass_wall') return true;
  return (
    sub === 'filtreler' ||
    slug.includes('ic-filtre') ||
    name.includes('iç filtre') ||
    name.includes('ic filtre')
  );
}

function classifyEquipmentZone(
  product: Product
): PlacedEquipment['zone'] | null {
  const zone = (product.placement_zone || '').toLowerCase();
  const sub = (product.sub_category || '').toLowerCase();
  const slug = (product.slug || '').toLowerCase();
  if (
    zone === 'outside_left' ||
    sub === 'hava-motorlari' ||
    slug.includes('hava-motor')
  ) {
    return 'external';
  }
  if (isHeaterProduct(product) || isMotorizedInternalFilter(product)) {
    return 'internal-wall';
  }
  if (
    zone === 'substrate' ||
    sub === 'filtreler' ||
    sub === 'ic-filtreler' ||
    sub === 'hava-taslari' ||
    slug.includes('hava-tasi') ||
    slug.includes('hava-difuzor') ||
    slug.includes('pipo') ||
    slug.includes('filtre')
  ) {
    return 'internal';
  }
  return null;
}

function getEquipmentFootprintRadius(product: Product): number {
  const sub = (product.sub_category || '').toLowerCase();
  const slug = (product.slug || '').toLowerCase();
  const name = (product.name || '').toLowerCase();
  if (sub === 'hava-motorlari' || slug.includes('hava-motor')) return 0.25;
  if (isMotorizedInternalFilter(product)) return 0.16;
  if (slug.includes('cift') || slug.includes('ikili') || name.includes('çift')) {
    return 0.22;
  }
  if (
    sub === 'hava-taslari' ||
    slug.includes('hava-tasi') ||
    slug.includes('difuzor')
  ) {
    const isLongBar =
      slug.includes('uzun') ||
      slug.includes('cubuk') ||
      slug.includes('bar') ||
      name.includes('uzun') ||
      name.includes('çubuk') ||
      (product.length_cm || 0) >= 8;
    if (isLongBar) {
      return Math.min(0.65, Math.max(0.28, (product.length_cm || 15) / 22));
    }
    return 0.14;
  }
  return 0.18;
}

function getMaxSandKgForTank(tankCapacity: number): number {
  return Math.max(5, Math.floor((tankCapacity * 0.25) / 0.65));
}

function calculateSandTopY(
  tankItems: TankItem[],
  tankCapacity: number
): number {
  const sandItems = tankItems.filter(
    (i) => i.product.category === 'kumlar' && i.product.sub_category !== 'dekor'
  );
  const sandKg = sandItems.reduce((acc, i) => acc + i.quantity, 0);
  const bounds = calculateTankBounds(tankCapacity, sandKg);
  return bounds.substrateTop;
}

function estimateHoseMeters(
  zone: PlacedEquipment['zone'],
  position: [number, number, number],
  tankCapacity: number
): number {
  if (zone !== 'internal') return 0;
  const dims = getTankDimensionsCm(tankCapacity);
  const pumpX = -dims.sceneWidth / 2 - 0.55;
  const pumpY = -dims.sceneHeight / 2 + 0.15;
  const pumpZ = 0;
  const dx = position[0] - pumpX;
  const dy = position[1] - pumpY;
  const dz = position[2] - pumpZ;
  const distScene = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const distMeters = (distScene * 10) / 100 + 0.35;
  return Math.max(0.5, Math.round(distMeters * 20) / 20);
}

function sumHoseMeters(placed: PlacedEquipment[]): number {
  const total = placed.reduce((acc, eq) => acc + (eq.hoseMeters || 0), 0);
  return Math.round(total * 10) / 10;
}

function findNonOverlappingInternalPosition(
  existing: PlacedEquipment[],
  radius: number,
  tankCapacity: number,
  tankItems: TankItem[]
): [number, number, number] {
  const dims = getTankDimensionsCm(tankCapacity);
  const glassThickness = 0.04;
  const innerW = Math.max(0.2, dims.sceneWidth - glassThickness * 2);
  const innerD = Math.max(0.2, dims.sceneDepth - glassThickness * 2);
  const topY = calculateSandTopY(tankItems, tankCapacity);
  const marginX = Math.min(innerW * 0.38, radius + 0.12);
  const marginZ = Math.min(innerD * 0.38, radius + 0.12);
  const minX = -innerW / 2 + marginX;
  const maxX = innerW / 2 - marginX;
  const minZ = -innerD / 2 + marginZ;
  const maxZ = innerD / 2 - marginZ;
  const internalItems = existing.filter((e) => e.zone === 'internal');
  for (let i = 0; i < 36; i++) {
    const t = i / 36;
    const angle = t * Math.PI * 4;
    const rNorm = 0.25 + 0.65 * Math.sqrt(t);
    const cx = (minX + maxX) / 2 + Math.cos(angle) * ((maxX - minX) / 2) * rNorm;
    const cz = (minZ + maxZ) / 2 + Math.sin(angle) * ((maxZ - minZ) / 2) * rNorm;
    const candidateX = Math.max(minX, Math.min(maxX, cx));
    const candidateZ = Math.max(minZ, Math.min(maxZ, cz));
    const collides = internalItems.some((other) => {
      const dx = other.position[0] - candidateX;
      const dz = other.position[2] - candidateZ;
      const minDist = (other.footprintRadius || 0.18) + radius + 0.06;
      return Math.sqrt(dx * dx + dz * dz) < minDist;
    });
    if (!collides) {
      return [candidateX, topY, candidateZ];
    }
  }
  return [0, topY, 0];
}

function findNonOverlappingPlantPosition(
  existingPlants: PlacedPlant[],
  existingEquipments: PlacedEquipment[],
  tankCapacity: number,
  tankItems: TankItem[]
): [number, number, number] {
  const dims = getTankDimensionsCm(tankCapacity);
  const glassThickness = 0.04;
  const innerW = Math.max(0.4, dims.sceneWidth - glassThickness * 2);
  const innerD = Math.max(0.4, dims.sceneDepth - glassThickness * 2);
  const topY = calculateSandTopY(tankItems, tankCapacity);
  const marginX = 0.34;
  const marginZ = 0.34;
  const minX = -innerW / 2 + marginX;
  const maxX = innerW / 2 - marginX;
  const minZ = -innerD / 2 + marginZ;
  const maxZ = innerD / 2 - marginZ;

  for (let attempt = 0; attempt < 60; attempt++) {
    const candidateX = minX + Math.random() * Math.max(0.1, maxX - minX);
    const candidateZ = minZ + Math.random() * Math.max(0.1, maxZ - minZ);

    const collidesWithPlant = existingPlants.some((other) => {
      const dx = other.position[0] - candidateX;
      const dz = other.position[2] - candidateZ;
      return Math.sqrt(dx * dx + dz * dz) < 0.42;
    });

    const collidesWithEq = existingEquipments.some((eq) => {
      if (eq.zone !== 'internal') return false;
      const dx = eq.position[0] - candidateX;
      const dz = eq.position[2] - candidateZ;
      return Math.sqrt(dx * dx + dz * dz) < (eq.footprintRadius || 0.2) + 0.25;
    });

    if (!collidesWithPlant && !collidesWithEq) {
      return [candidateX, topY, candidateZ];
    }
  }

  return [
    minX + Math.random() * Math.max(0.1, maxX - minX),
    topY,
    minZ + Math.random() * Math.max(0.1, maxZ - minZ),
  ];
}

function syncPlacedPlants(
  currentPlants: PlacedPlant[],
  tankItems: TankItem[],
  tankCapacity: number,
  placedEquipments: PlacedEquipment[]
): PlacedPlant[] {
  const totalSandKg = tankItems
    .filter(
      (i) => i.product.category === 'kumlar' && i.product.sub_category !== 'dekor'
    )
    .reduce((acc, i) => acc + i.quantity, 0);

  if (totalSandKg <= 0) {
    return [];
  }

  const topY = calculateSandTopY(tankItems, tankCapacity);
  const dims = getTankDimensionsCm(tankCapacity);
  const halfW = Math.max(0.25, dims.sceneWidth / 2 - 0.32);
  const halfD = Math.max(0.25, dims.sceneDepth / 2 - 0.32);

  const result: PlacedPlant[] = [];
  for (const item of tankItems) {
    if (item.product.category !== 'bitkiler') continue;
    const matchingExisting = currentPlants.filter(
      (p) => p.productId === item.product.id
    );

    for (let q = 0; q < item.quantity; q++) {
      const prev = matchingExisting[q];
      if (prev) {
        const clampedX = Math.max(-halfW, Math.min(halfW, prev.position[0]));
        const clampedZ = Math.max(-halfD, Math.min(halfD, prev.position[2]));
        result.push({
          ...prev,
          product: item.product,
          position: [clampedX, topY, clampedZ],
        });
      } else {
        const pos = findNonOverlappingPlantPosition(
          result,
          placedEquipments,
          tankCapacity,
          tankItems
        );
        result.push({
          instanceId: `${item.product.id}__plant__${q}__${Math.random()
            .toString(36)
            .slice(2, 6)}`,
          productId: item.product.id,
          product: item.product,
          position: pos,
          rotationY: Math.random() * Math.PI * 2,
          scale: 0.9 + Math.random() * 0.25,
        });
      }
    }
  }
  return result;
}

function findWallMountPosition(
  existing: PlacedEquipment[],
  tankCapacity: number,
  tankItems: TankItem[]
): { position: [number, number, number]; rotationY: number } {
  const dims = getTankDimensionsCm(tankCapacity);
  const glassThickness = 0.04;
  const innerW = Math.max(0.2, dims.sceneWidth - glassThickness * 2);
  const innerD = Math.max(0.2, dims.sceneDepth - glassThickness * 2);
  const topY = calculateSandTopY(tankItems, tankCapacity);
  const mountY = Math.max(topY + 0.2, -dims.sceneHeight * 0.05);
  const wallItems = existing.filter((e) => e.zone === 'internal-wall');
  const idx = wallItems.length;
  const backZ = -innerD / 2 + 0.12;
  const spanX = Math.max(0.2, innerW - 0.5);
  const offsetX =
    idx === 0
      ? spanX * 0.28
      : -spanX * 0.28 + ((idx % 2 === 0 ? 1 : -1) * idx * 0.14);
  const clampedX = Math.max(
    -innerW / 2 + 0.22,
    Math.min(innerW / 2 - 0.22, offsetX)
  );
  return {
    position: [clampedX, mountY, backZ],
    rotationY: 0,
  };
}

function getExternalSlotFallback(
  externalIndex: number,
  tankCapacity: number
): [number, number, number] {
  const dims = getTankDimensionsCm(tankCapacity);
  const x = -dims.sceneWidth / 2 - 0.78;
  const startZ = dims.sceneDepth / 2 - 0.55;
  const stepZ = Math.max(0.75, (dims.sceneDepth - 0.85) / 3);
  const z = startZ - Math.min(3, externalIndex) * stepZ;
  return [x, -dims.sceneHeight / 2, z];
}

function syncPlacedEquipments(
  currentPlaced: PlacedEquipment[],
  tankItems: TankItem[],
  tankCapacity: number
): PlacedEquipment[] {
  const topY = calculateSandTopY(tankItems, tankCapacity);
  const result: PlacedEquipment[] = [];
  for (const item of tankItems) {
    const zone = classifyEquipmentZone(item.product);
    if (!zone) continue;
    const matchingExisting = currentPlaced.filter(
      (p) => p.productId === item.product.id
    );
    for (let q = 0; q < item.quantity; q++) {
      const prev = matchingExisting[q];
      const radius = getEquipmentFootprintRadius(item.product);
      if (zone === 'external') {
        const externalIndex = result.filter((r) => r.zone === 'external').length;
        const slotPos = getExternalSlotFallback(externalIndex, tankCapacity);
        const rotY = prev?.rotationY ?? 0;
        result.push({
          instanceId: prev?.instanceId || `${item.product.id}__${q}`,
          productId: item.product.id,
          product: item.product,
          zone: 'external',
          position: slotPos,
          rotationY: rotY,
          rotation: [0, rotY, 0],
          footprintRadius: radius,
          hoseMeters: 0,
        });
      } else if (zone === 'internal-wall') {
        const wallMount = findWallMountPosition(result, tankCapacity, tankItems);
        const pos: [number, number, number] = prev
          ? [
              prev.position[0],
              Math.max(topY + 0.15, prev.position[1]),
              prev.position[2],
            ]
          : wallMount.position;
        const rotY = prev?.rotationY ?? wallMount.rotationY;
        result.push({
          instanceId: prev?.instanceId || `${item.product.id}__${q}`,
          productId: item.product.id,
          product: item.product,
          zone: 'internal-wall',
          position: pos,
          rotationY: rotY,
          rotation: [0, rotY, 0],
          footprintRadius: radius,
          hoseMeters: 0,
        });
      } else {
        const pos: [number, number, number] = prev
          ? [prev.position[0], topY, prev.position[2]]
          : findNonOverlappingInternalPosition(
              result,
              radius,
              tankCapacity,
              tankItems
            );
        const rotY = prev?.rotationY ?? 0;
        result.push({
          instanceId: prev?.instanceId || `${item.product.id}__${q}`,
          productId: item.product.id,
          product: item.product,
          zone: 'internal',
          position: pos,
          rotationY: rotY,
          rotation: [0, rotY, 0],
          footprintRadius: radius,
          hoseMeters: estimateHoseMeters('internal', pos, tankCapacity),
        });
      }
    }
  }
  return result;
}

interface AquariumState {
  tankCapacity: number;
  lightHours: number;
  catalog: Product[];
  yemler: YemProduct[];
  compatibilityRules: CompatibilityRule[];
  catalogSource: 'supabase' | 'error' | 'loading';
  tankItems: TankItem[];
  placedEquipments: PlacedEquipment[];
  placedPlants: PlacedPlant[];
  selectedEquipmentId: string | null;
  selectedPlantId: string | null;
  isDraggingEquipment: boolean;
  totalHoseMeters: number;
  actionError: string | null;
  searchQuery: string;
  selectedCategory: string;
  city: string;
  timeOfDay: 'day' | 'night';
  monthOverride: number | null;
  manualWaterTemp: number | null;
  ecosystemStatus: EcosystemStatus;
  setClimate: (
    city: string,
    timeOfDay: 'day' | 'night',
    monthOverride?: number | null,
    manualWaterTemp?: number | null
  ) => void;
  setTankCapacity: (capacity: number) => void;
  setLightHours: (hours: number) => void;
  loadCatalog: () => Promise<void>;
  addToTank: (product: Product) => void;
  decrementFromTank: (productId: string) => void;
  removeFromTank: (productId: string) => void;
  updateQuantity: (productId: string, quantity: number) => void;
  updateEquipmentTransform: (
    instanceId: string,
    position: [number, number, number],
    rotationY?: number
  ) => void;
  updatePlantTransform: (
    instanceId: string,
    position: [number, number, number],
    rotationY?: number
  ) => void;
  selectEquipment: (instanceId: string | null) => void;
  selectPlant: (instanceId: string | null) => void;
  clearActionError: () => void;
  setIsDraggingEquipment: (dragging: boolean) => void;
  setSearchQuery: (query: string) => void;
  setSelectedCategory: (category: string) => void;
}

export const useAquariumStore = create<AquariumState>((set, get) => ({
  tankCapacity: 50,
  lightHours: 8,
  catalog: [],
  yemler: [],
  compatibilityRules: [],
  catalogSource: 'loading',
  tankItems: [],
  placedEquipments: [],
  placedPlants: [],
  selectedEquipmentId: null,
  selectedPlantId: null,
  isDraggingEquipment: false,
  totalHoseMeters: 0,
  actionError: null,
  searchQuery: '',
  selectedCategory: 'canlilar',
  city: 'istanbul',
  timeOfDay: 'day',
  monthOverride: null,
  manualWaterTemp: null,
  ecosystemStatus: evaluateEcosystem(50, [], [], 8, {
    city: 'istanbul',
    timeOfDay: 'day',
  }),

  setClimate: (
    city: string,
    timeOfDay: 'day' | 'night',
    monthOverride?: number | null,
    manualWaterTemp?: number | null
  ) => {
    const state = get();
    const nextMonth =
      monthOverride !== undefined ? monthOverride : state.monthOverride;
    const nextManualTemp =
      manualWaterTemp !== undefined ? manualWaterTemp : state.manualWaterTemp;
    set({
      city,
      timeOfDay,
      monthOverride: nextMonth,
      manualWaterTemp: nextManualTemp,
      ecosystemStatus: evaluateEcosystem(
        state.tankCapacity,
        state.tankItems,
        state.compatibilityRules,
        state.lightHours,
        {
          city,
          timeOfDay,
          monthOverride: nextMonth,
          manualWaterTemp: nextManualTemp,
        }
      ),
    });
  },

  setTankCapacity: (capacity) => {
    const state = get();
    const placed = syncPlacedEquipments(
      state.placedEquipments,
      state.tankItems,
      capacity
    );
    const plants = syncPlacedPlants(
      state.placedPlants,
      state.tankItems,
      capacity,
      placed
    );
    set({
      tankCapacity: capacity,
      placedEquipments: placed,
      placedPlants: plants,
      totalHoseMeters: sumHoseMeters(placed),
      actionError: null,
      ecosystemStatus: evaluateEcosystem(
        capacity,
        state.tankItems,
        state.compatibilityRules,
        state.lightHours,
        {
          city: state.city,
          timeOfDay: state.timeOfDay,
          monthOverride: state.monthOverride,
          manualWaterTemp: state.manualWaterTemp,
        }
      ),
    });
  },

  setLightHours: (hours) => {
    const clamped = Math.min(16, Math.max(0, hours));
    const state = get();
    set({
      lightHours: clamped,
      ecosystemStatus: evaluateEcosystem(
        state.tankCapacity,
        state.tankItems,
        state.compatibilityRules,
        clamped,
        {
          city: state.city,
          timeOfDay: state.timeOfDay,
          monthOverride: state.monthOverride,
          manualWaterTemp: state.manualWaterTemp,
        }
      ),
    });
  },

  loadCatalog: async () => {
    const res = await fetchCatalogWithStatus();
    if (res.source === 'error' && res.errorMessage) {
      console.error('[Supabase Hatası]:', res.errorMessage);
    }
    const state = get();
    const syncedTankItems = state.tankItems.map((item) => {
      const updatedProduct = res.products.find(
        (p) => p.id === item.product.id || p.slug === item.product.slug
      );
      return updatedProduct ? { ...item, product: updatedProduct } : item;
    });
    const placed = syncPlacedEquipments(
      state.placedEquipments,
      syncedTankItems,
      state.tankCapacity
    );
    const plants = syncPlacedPlants(
      state.placedPlants,
      syncedTankItems,
      state.tankCapacity,
      placed
    );
    set({
      catalog: res.products,
      yemler: Array.isArray(res.yemler) ? res.yemler : [],
      compatibilityRules: res.rules,
      catalogSource: res.source,
      tankItems: syncedTankItems,
      placedEquipments: placed,
      placedPlants: plants,
      totalHoseMeters: sumHoseMeters(placed),
      ecosystemStatus: evaluateEcosystem(
        state.tankCapacity,
        syncedTankItems,
        res.rules,
        state.lightHours,
        {
          city: state.city,
          timeOfDay: state.timeOfDay,
          monthOverride: state.monthOverride,
          manualWaterTemp: state.manualWaterTemp,
        }
      ),
    });
  },

  addToTank: (product) => {
    const state = get();

    if (isLightProduct(product)) {
      const currentLightsCount = state.tankItems
        .filter((i) => isLightProduct(i.product))
        .reduce((acc, i) => acc + i.quantity, 0);
      if (currentLightsCount >= 1) {
        set({
          actionError:
            'Akvaryuma en fazla 1 adet aydınlatma armatürü ekleyebilirsiniz.',
        });
        return;
      }
    }

    const currentSandKg = state.tankItems
      .filter(
        (i) => i.product.category === 'kumlar' && i.product.sub_category !== 'dekor'
      )
      .reduce((acc, i) => acc + i.quantity, 0);

    if (product.category === 'kumlar' && product.sub_category !== 'dekor') {
      const maxSandKg = getMaxSandKgForTank(state.tankCapacity);
      if (currentSandKg + 1 > maxSandKg) {
        set({
          actionError: `${state.tankCapacity}L tank için maksimum ${maxSandKg} kg kum ekleyebilirsiniz.`,
        });
        return;
      }
    }

    if (product.category === 'bitkiler') {
      if (currentSandKg <= 0) {
        set({
          actionError:
            'Taban kumu eklemeden bitki ekleyemezsiniz! Önce Taban & Dekor sekmesinden kum ekleyin.',
        });
        return;
      }
      const currentPlants = state.tankItems
        .filter((i) => i.product.category === 'bitkiler')
        .reduce((acc, i) => acc + i.quantity, 0);
      const maxPlants = getMaxPlantsForTank(state.tankCapacity);
      if (currentPlants >= maxPlants) {
        set({
          actionError: `${state.tankCapacity}L akvaryum için maksimum ${maxPlants} adet bitki ekleyebilirsiniz.`,
        });
        return;
      }
    }

    const existing = state.tankItems.find((i) => i.product.id === product.id);
    const nextTankItems = existing
      ? state.tankItems.map((i) =>
          i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i
        )
      : [...state.tankItems, { product, quantity: 1 }];

    const placed = syncPlacedEquipments(
      state.placedEquipments,
      nextTankItems,
      state.tankCapacity
    );
    const plants = syncPlacedPlants(
      state.placedPlants,
      nextTankItems,
      state.tankCapacity,
      placed
    );

    set({
      tankItems: nextTankItems,
      placedEquipments: placed,
      placedPlants: plants,
      totalHoseMeters: sumHoseMeters(placed),
      actionError: null,
      ecosystemStatus: evaluateEcosystem(
        state.tankCapacity,
        nextTankItems,
        state.compatibilityRules,
        state.lightHours,
        {
          city: state.city,
          timeOfDay: state.timeOfDay,
          monthOverride: state.monthOverride,
          manualWaterTemp: state.manualWaterTemp,
        }
      ),
    });
  },

  decrementFromTank: (productId) => {
    const state = get();
    const existing = state.tankItems.find((i) => i.product.id === productId);
    if (!existing) return;

    let nextTankItems =
      existing.quantity > 1
        ? state.tankItems.map((i) =>
            i.product.id === productId ? { ...i, quantity: i.quantity - 1 } : i
          )
        : state.tankItems.filter((i) => i.product.id !== productId);

    const remainingSand = nextTankItems
      .filter(
        (i) => i.product.category === 'kumlar' && i.product.sub_category !== 'dekor'
      )
      .reduce((acc, i) => acc + i.quantity, 0);
    if (remainingSand <= 0) {
      nextTankItems = nextTankItems.filter((i) => i.product.category !== 'bitkiler');
    }

    const placed = syncPlacedEquipments(
      state.placedEquipments,
      nextTankItems,
      state.tankCapacity
    );
    const plants = syncPlacedPlants(
      state.placedPlants,
      nextTankItems,
      state.tankCapacity,
      placed
    );

    set({
      tankItems: nextTankItems,
      placedEquipments: placed,
      placedPlants: plants,
      totalHoseMeters: sumHoseMeters(placed),
      selectedEquipmentId: placed.some(
        (p) => p.instanceId === state.selectedEquipmentId
      )
        ? state.selectedEquipmentId
        : null,
      selectedPlantId: plants.some((p) => p.instanceId === state.selectedPlantId)
        ? state.selectedPlantId
        : null,
      actionError: null,
      ecosystemStatus: evaluateEcosystem(
        state.tankCapacity,
        nextTankItems,
        state.compatibilityRules,
        state.lightHours,
        {
          city: state.city,
          timeOfDay: state.timeOfDay,
          monthOverride: state.monthOverride,
          manualWaterTemp: state.manualWaterTemp,
        }
      ),
    });
  },

  removeFromTank: (productId) => {
    const state = get();
    let nextTankItems = state.tankItems.filter(
      (i) => i.product.id !== productId
    );

    const remainingSand = nextTankItems
      .filter(
        (i) => i.product.category === 'kumlar' && i.product.sub_category !== 'dekor'
      )
      .reduce((acc, i) => acc + i.quantity, 0);
    if (remainingSand <= 0) {
      nextTankItems = nextTankItems.filter((i) => i.product.category !== 'bitkiler');
    }

    const placed = syncPlacedEquipments(
      state.placedEquipments,
      nextTankItems,
      state.tankCapacity
    );
    const plants = syncPlacedPlants(
      state.placedPlants,
      nextTankItems,
      state.tankCapacity,
      placed
    );

    set({
      tankItems: nextTankItems,
      placedEquipments: placed,
      placedPlants: plants,
      totalHoseMeters: sumHoseMeters(placed),
      selectedEquipmentId: placed.some(
        (p) => p.instanceId === state.selectedEquipmentId
      )
        ? state.selectedEquipmentId
        : null,
      selectedPlantId: plants.some((p) => p.instanceId === state.selectedPlantId)
        ? state.selectedPlantId
        : null,
      actionError: null,
      ecosystemStatus: evaluateEcosystem(
        state.tankCapacity,
        nextTankItems,
        state.compatibilityRules,
        state.lightHours,
        {
          city: state.city,
          timeOfDay: state.timeOfDay,
          monthOverride: state.monthOverride,
          manualWaterTemp: state.manualWaterTemp,
        }
      ),
    });
  },

  updateQuantity: (productId, quantity) => {
    const state = get();
    if (quantity <= 0) {
      state.removeFromTank(productId);
      return;
    }
    const target = state.tankItems.find((i) => i.product.id === productId);
    if (!target) return;

    if (isLightProduct(target.product) && quantity > 1) {
      set({
        actionError:
          'Akvaryuma en fazla 1 adet aydınlatma armatürü ekleyebilirsiniz.',
      });
      return;
    }

    if (
      target.product.category === 'kumlar' &&
      target.product.sub_category !== 'dekor'
    ) {
      const otherSandKg = state.tankItems
        .filter(
          (i) =>
            i.product.id !== productId &&
            i.product.category === 'kumlar' &&
            i.product.sub_category !== 'dekor'
        )
        .reduce((acc, i) => acc + i.quantity, 0);
      const maxSandKg = getMaxSandKgForTank(state.tankCapacity);
      if (otherSandKg + quantity > maxSandKg) {
        set({
          actionError: `${state.tankCapacity}L tank için maksimum ${maxSandKg} kg kum ekleyebilirsiniz.`,
        });
        return;
      }
    }

    if (target.product.category === 'bitkiler') {
      const totalSandKg = state.tankItems
        .filter(
          (i) =>
            i.product.category === 'kumlar' && i.product.sub_category !== 'dekor'
        )
        .reduce((acc, i) => acc + i.quantity, 0);
      if (totalSandKg <= 0) {
        set({
          actionError:
            'Taban kumu eklemeden bitki ekleyemezsiniz! Önce kum ekleyin.',
        });
        return;
      }
      const otherPlants = state.tankItems
        .filter(
          (i) =>
            i.product.id !== productId && i.product.category === 'bitkiler'
        )
        .reduce((acc, i) => acc + i.quantity, 0);
      const maxPlants = getMaxPlantsForTank(state.tankCapacity);
      if (otherPlants + quantity > maxPlants) {
        set({
          actionError: `${state.tankCapacity}L akvaryum için maksimum ${maxPlants} adet bitki ekleyebilirsiniz.`,
        });
        return;
      }
    }

    const nextTankItems = state.tankItems.map((i) =>
      i.product.id === productId ? { ...i, quantity } : i
    );
    const placed = syncPlacedEquipments(
      state.placedEquipments,
      nextTankItems,
      state.tankCapacity
    );
    const plants = syncPlacedPlants(
      state.placedPlants,
      nextTankItems,
      state.tankCapacity,
      placed
    );

    set({
      tankItems: nextTankItems,
      placedEquipments: placed,
      placedPlants: plants,
      totalHoseMeters: sumHoseMeters(placed),
      actionError: null,
      ecosystemStatus: evaluateEcosystem(
        state.tankCapacity,
        nextTankItems,
        state.compatibilityRules,
        state.lightHours,
        {
          city: state.city,
          timeOfDay: state.timeOfDay,
          monthOverride: state.monthOverride,
          manualWaterTemp: state.manualWaterTemp,
        }
      ),
    });
  },

  updateEquipmentTransform: (instanceId, position, rotationY) => {
    const state = get();
    const placed = state.placedEquipments.map((eq) => {
      if (eq.instanceId !== instanceId) return eq;
      const nextRotY = rotationY !== undefined ? rotationY : eq.rotationY;
      return {
        ...eq,
        position,
        rotationY: nextRotY,
        rotation: [0, nextRotY, 0] as [number, number, number],
        hoseMeters: estimateHoseMeters(eq.zone, position, state.tankCapacity),
      };
    });
    set({
      placedEquipments: placed,
      totalHoseMeters: sumHoseMeters(placed),
    });
  },

  updatePlantTransform: (instanceId, position, rotationY) => {
    const state = get();
    const plants = state.placedPlants.map((plant) => {
      if (plant.instanceId !== instanceId) return plant;
      const nextRotY = rotationY !== undefined ? rotationY : plant.rotationY;
      return {
        ...plant,
        position,
        rotationY: nextRotY,
      };
    });
    set({ placedPlants: plants });
  },

  selectEquipment: (instanceId) =>
    set({
      selectedEquipmentId: instanceId,
      selectedPlantId: instanceId ? null : get().selectedPlantId,
    }),

  selectPlant: (instanceId) =>
    set({
      selectedPlantId: instanceId,
      selectedEquipmentId: instanceId ? null : get().selectedEquipmentId,
    }),

  clearActionError: () => set({ actionError: null }),
  setIsDraggingEquipment: (dragging) => set({ isDraggingEquipment: dragging }),
  setSearchQuery: (query) => set({ searchQuery: query }),
  setSelectedCategory: (category) => set({ selectedCategory: category }),
}));