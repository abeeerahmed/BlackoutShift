export const QUALITY_PROFILES = {
  low: {
    id: 'low',
    maxDpr: 1.0,
    darkScale: 0.35,
    allowMist: false,
    allowSpores: false,
    allowAdditivePools: false,
  },
  med: {
    id: 'med',
    maxDpr: 1.25,
    darkScale: 0.5,
    allowMist: true,
    allowSpores: true,
    allowAdditivePools: true,
  },
  high: {
    id: 'high',
    maxDpr: 1.5,
    darkScale: 0.65,
    allowMist: true,
    allowSpores: true,
    allowAdditivePools: true,
  },
  ultra: {
    id: 'ultra',
    maxDpr: 2.0,
    darkScale: 0.75,
    allowMist: true,
    allowSpores: true,
    allowAdditivePools: true,
  },
};

export const VALID_QUALITY_TIERS = ['low', 'med', 'high', 'ultra'];

export function getQualityProfile(quality) {
  return QUALITY_PROFILES[quality] || QUALITY_PROFILES.high;
}

export function getDprForQuality(quality, deviceDpr = 1) {
  const profile = getQualityProfile(quality);
  const raw = Number.isFinite(deviceDpr) && deviceDpr > 0 ? deviceDpr : 1;
  return Math.max(1, Math.min(raw, profile.maxDpr));
}

export function computeCameraBounds(camX, camY, viewWorldW, viewWorldH, pad = 64) {
  return {
    minX: camX - pad,
    minY: camY - pad,
    maxX: camX + viewWorldW + pad,
    maxY: camY + viewWorldH + pad,
  };
}

export function isInCameraBounds(x, y, radius = 0, bounds) {
  if (!bounds) return true;
  return (
    x + radius >= bounds.minX &&
    x - radius <= bounds.maxX &&
    y + radius >= bounds.minY &&
    y - radius <= bounds.maxY
  );
}

const EMPTY_CELL = Object.freeze([]);

export function createSpatialGrid(cellSize = 192) {
  const cells = new Map();
  const inv = 1 / Math.max(16, cellSize);

  return {
    clear() {
      for (const bucket of cells.values()) {
        bucket.length = 0;
      }
    },
    insertCircle(x, y, radius, item) {
      const r = Math.max(0, radius || 0);
      const minCx = Math.floor((x - r) * inv);
      const maxCx = Math.floor((x + r) * inv);
      const minCy = Math.floor((y - r) * inv);
      const maxCy = Math.floor((y + r) * inv);
      for (let cy = minCy; cy <= maxCy; cy++) {
        for (let cx = minCx; cx <= maxCx; cx++) {
          const key = (cx + 512) * 4096 + (cy + 512);
          let bucket = cells.get(key);
          if (!bucket) {
            bucket = [];
            cells.set(key, bucket);
          }
          bucket.push(item);
        }
      }
    },
    queryCell(x, y) {
      const cx = Math.floor(x * inv);
      const cy = Math.floor(y * inv);
      const key = (cx + 512) * 4096 + (cy + 512);
      return cells.get(key) || EMPTY_CELL;
    },
  };
}

export function makeGazeCacheKey(x, y, angle) {
  const qx = Math.round(x * 2);
  const qy = Math.round(y * 2);
  const qa = Math.round(angle * 500);
  return `${qx}:${qy}:${qa}`;
}

export function shouldReuseGazeCone(cacheEntry, x, y, angle, activeSegsRef) {
  if (!cacheEntry || !Array.isArray(cacheEntry.verts) || cacheEntry.verts.length <= 2) {
    return false;
  }
  if (cacheEntry.segsRef !== activeSegsRef) return false;
  return cacheEntry.key === makeGazeCacheKey(x, y, angle);
}

export function makeFlashlightConeKey(x, y, angle, halfAngle, range) {
  const qx = Math.round(x * 4);
  const qy = Math.round(y * 4);
  const qa = Math.round(angle * 1000);
  const qh = Math.round(halfAngle * 1000);
  const qr = Math.round(range * 2);
  return `${qx}:${qy}:${qa}:${qh}:${qr}`;
}

export function shouldReuseFlashlightCone(cacheEntry, x, y, angle, halfAngle, range, activeSegsRef) {
  if (!cacheEntry || !Array.isArray(cacheEntry.verts) || cacheEntry.verts.length <= 2) {
    return false;
  }
  if (cacheEntry.segsRef !== activeSegsRef) return false;
  return cacheEntry.key === makeFlashlightConeKey(x, y, angle, halfAngle, range);
}

export function shouldRebuildStaticMapLayer(
  cacheState,
  mapRef,
  floorImg,
  wallTopImg,
  wallFrontImg,
  propsSheet,
  mapRevision = 0
) {
  if (!cacheState || !mapRef) return true;
  return (
    cacheState.mapRef !== mapRef ||
    (cacheState.mapRevision || 0) !== mapRevision ||
    cacheState.floorImg !== floorImg ||
    cacheState.wallTopImg !== wallTopImg ||
    cacheState.wallFrontImg !== wallFrontImg ||
    cacheState.propsSheet !== propsSheet
  );
}

export function computeClampedBlitRect(camX, camY, viewWorldW, viewWorldH, mapW, mapH, pad = 64) {
  const sx = Math.max(0, Math.floor(camX - pad));
  const sy = Math.max(0, Math.floor(camY - pad));
  const ex = Math.min(mapW, Math.ceil(camX + viewWorldW + pad));
  const ey = Math.min(mapH, Math.ceil(camY + viewWorldH + pad));
  const sw = Math.max(0, ex - sx);
  const sh = Math.max(0, ey - sy);
  return { sx, sy, sw, sh };
}

