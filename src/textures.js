const TILE_PX = 48;
const WALL_FRONT_H = 16;
const biomeCache = new Map();
let grainCanvas = null;
let chevronCanvas = null;

function makeCanvas(w, h) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function seededRand(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix, iy, seed) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2D(x, y, period, seed) {
  const fx = x - Math.floor(x);
  const fy = y - Math.floor(y);
  const ix0 = ((Math.floor(x) % period) + period) % period;
  const iy0 = ((Math.floor(y) % period) + period) % period;
  const ix1 = (ix0 + 1) % period;
  const iy1 = (iy0 + 1) % period;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const n00 = hash2D(ix0, iy0, seed);
  const n10 = hash2D(ix1, iy0, seed);
  const n01 = hash2D(ix0, iy1, seed);
  const n11 = hash2D(ix1, iy1, seed);
  const nx0 = n00 + (n10 - n00) * ux;
  const nx1 = n01 + (n11 - n01) * ux;
  return nx0 + (nx1 - nx0) * uy;
}

function fbmBump(x, y, seed) {
  const n1 = valueNoise2D(x * 0.125, y * 0.125, 6, seed);
  const n2 = valueNoise2D(x * 0.25, y * 0.25, 12, seed + 17);
  const n3 = valueNoise2D(x * 0.5, y * 0.5, 24, seed + 53);
  return n1 * 0.55 + n2 * 0.3 + n3 * 0.15;
}

function applyBumpShading(ctx, w, h, baseRgb, seed, contrast = 18) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const h0 = fbmBump(x, y, seed);
      const hx = fbmBump(x + 1, y, seed);
      const hy = fbmBump(x, y + 1, seed);
      // Directional top-left bump relief
      const slope = (h0 - hx) * 1.4 + (h0 - hy) * 1.4;
      const shade = (h0 - 0.5) * contrast + slope * contrast * 1.8;
      const idx = (y * w + x) * 4;
      d[idx] = Math.max(0, Math.min(255, Math.round(baseRgb[0] + shade)));
      d[idx + 1] = Math.max(0, Math.min(255, Math.round(baseRgb[1] + shade)));
      d[idx + 2] = Math.max(0, Math.min(255, Math.round(baseRgb[2] + shade)));
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function buildFloorVariant(biomeId, variantIdx) {
  const c = makeCanvas(TILE_PX, TILE_PX);
  if (!c) return null;
  const ctx = c.getContext('2d');
  const seed = variantIdx * 997 + biomeId.charCodeAt(0) * 131;
  const rng = seededRand(seed);

  const palettes = {
    training: { rgb: [27, 33, 44], altRgb: [22, 27, 36], seam: '#0b0f15', rust: 'rgba(180,83,9,0.14)' },
    bunker: { rgb: [28, 33, 41], altRgb: [22, 27, 34], seam: '#090c11', rust: 'rgba(180,83,9,0.16)' },
    hospital: { rgb: [21, 36, 43], altRgb: [17, 30, 36], seam: '#081217', rust: 'rgba(56,189,248,0.1)' },
    subway: { rgb: [22, 24, 35], altRgb: [17, 19, 28], seam: '#07080e', rust: 'rgba(56,189,248,0.08)' },
    reactor: { rgb: [18, 32, 30], altRgb: [14, 25, 24], seam: '#060d0c', rust: 'rgba(16,185,129,0.14)' },
  };
  const pal = palettes[biomeId] || palettes.bunker;
  const rgb = variantIdx % 2 === 0 ? pal.rgb : pal.altRgb;

  applyBumpShading(ctx, TILE_PX, TILE_PX, rgb, seed, 16);

  // Outer plate seam + top highlight
  ctx.strokeStyle = pal.seam;
  ctx.lineWidth = 1.2;
  ctx.strokeRect(0.5, 0.5, TILE_PX - 1, TILE_PX - 1);
  ctx.strokeStyle = 'rgba(255,255,255,0.04)';
  ctx.beginPath();
  ctx.moveTo(1, 1.5);
  ctx.lineTo(TILE_PX - 1, 1.5);
  ctx.stroke();

  if (biomeId === 'bunker' || biomeId === 'training') {
    if (variantIdx === 1) {
      // Recessed diamond-tread steel grate
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.fillRect(7, 7, TILE_PX - 14, TILE_PX - 14);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1.3;
      for (let gx = 11; gx < TILE_PX - 8; gx += 8) {
        for (let gy = 11; gy < TILE_PX - 8; gy += 8) {
          ctx.beginPath();
          ctx.moveTo(gx - 2, gy);
          ctx.lineTo(gx + 2, gy + 3);
          ctx.stroke();
        }
      }
    } else if (variantIdx === 2) {
      ctx.fillStyle = pal.rust;
      ctx.beginPath();
      ctx.arc(16 + rng() * 14, 16 + rng() * 14, 11, 0, Math.PI * 2);
      ctx.fill();
    } else if (variantIdx === 3) {
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.moveTo(0, 24);
      ctx.lineTo(TILE_PX, 24);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    for (const [rx, ry] of [[4, 4], [TILE_PX - 6, 4], [4, TILE_PX - 6], [TILE_PX - 6, TILE_PX - 6]]) {
      ctx.fillRect(rx, ry, 2, 2);
    }
  } else if (biomeId === 'hospital') {
    ctx.strokeStyle = 'rgba(0,0,0,0.32)';
    ctx.beginPath();
    ctx.moveTo(24, 0);
    ctx.lineTo(24, TILE_PX);
    ctx.moveTo(0, 24);
    ctx.lineTo(TILE_PX, 24);
    ctx.stroke();
    if (variantIdx === 2) {
      ctx.strokeStyle = 'rgba(148,163,184,0.16)';
      ctx.beginPath();
      ctx.moveTo(8, 12);
      ctx.lineTo(20, 22);
      ctx.lineTo(28, 36);
      ctx.stroke();
    } else if (variantIdx === 3) {
      ctx.strokeStyle = 'rgba(0,0,0,0.26)';
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(14, TILE_PX);
      ctx.moveTo(32, 0);
      ctx.lineTo(34, TILE_PX);
      ctx.stroke();
    }
  } else {
    if (variantIdx === 1) {
      ctx.fillStyle = '#07090e';
      ctx.fillRect(9, 9, 30, 30);
      ctx.strokeStyle = 'rgba(148,163,184,0.18)';
      for (let gx = 13; gx <= 35; gx += 5) {
        ctx.beginPath();
        ctx.moveTo(gx, 11);
        ctx.lineTo(gx, 37);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = pal.rust;
      ctx.fillRect(6, 14, 30, 9);
    }
  }

  return c;
}

function buildWallTile(biomeId) {
  const c = makeCanvas(TILE_PX, TILE_PX);
  if (!c) return null;
  const ctx = c.getContext('2d');
  const seed = biomeId.charCodeAt(0) * 409;

  const palettes = {
    training: { rgb: [24, 31, 42], hi: '#3a4659', edge: '#090c11' },
    bunker: { rgb: [28, 34, 44], hi: '#3f4b5e', edge: '#080b0f' },
    hospital: { rgb: [22, 40, 49], hi: '#345869', edge: '#070f14' },
    subway: { rgb: [24, 25, 39], hi: '#3c3e5e', edge: '#06070c' },
    reactor: { rgb: [19, 36, 34], hi: '#2f5c55', edge: '#050c0b' },
  };
  const pal = palettes[biomeId] || palettes.bunker;

  applyBumpShading(ctx, TILE_PX, TILE_PX, pal.rgb, seed, 20);

  // Outer bevel frame
  ctx.strokeStyle = pal.edge;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, TILE_PX - 2, TILE_PX - 2);

  // Top illuminated lip
  ctx.fillStyle = pal.hi;
  ctx.fillRect(2, 2, TILE_PX - 4, 3);

  // Inner recessed bulkhead panel + rivets
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(8, 9, TILE_PX - 16, TILE_PX - 18);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  for (const [rx, ry] of [[5, 6], [TILE_PX - 7, 6], [5, TILE_PX - 7], [TILE_PX - 7, TILE_PX - 7]]) {
    ctx.fillRect(rx, ry, 2, 2);
  }

  return c;
}

function buildWallFrontTile(biomeId) {
  const c = makeCanvas(TILE_PX, WALL_FRONT_H);
  if (!c) return null;
  const ctx = c.getContext('2d');

  const palettes = {
    training: { top: '#1c2430', bot: '#0c1017', trim: '#f59e0b' },
    bunker: { top: '#1e242f', bot: '#0b0e13', trim: '#d97706' },
    hospital: { top: '#18303b', bot: '#0a161c', trim: '#38bdf8' },
    subway: { top: '#191b29', bot: '#08090f', trim: '#64748b' },
    reactor: { top: '#142c29', bot: '#071211', trim: '#10b981' },
  };
  const pal = palettes[biomeId] || palettes.bunker;

  const grad = ctx.createLinearGradient(0, 0, 0, WALL_FRONT_H);
  grad.addColorStop(0, pal.top);
  grad.addColorStop(1, pal.bot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, TILE_PX, WALL_FRONT_H);

  // Vertical ribbing seams
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.moveTo(0.5, 0);
  ctx.lineTo(0.5, WALL_FRONT_H);
  ctx.moveTo(24, 2);
  ctx.lineTo(24, WALL_FRONT_H - 2);
  ctx.stroke();

  // Subtle biome stripe / baseboard
  ctx.fillStyle = pal.trim;
  ctx.globalAlpha = 0.25;
  ctx.fillRect(0, WALL_FRONT_H - 4, TILE_PX, 2);
  ctx.globalAlpha = 1;

  ctx.fillStyle = 'rgba(0,0,0,0.75)';
  ctx.fillRect(0, WALL_FRONT_H - 1.5, TILE_PX, 1.5);
  return c;
}

export function getBiomeTextures(biomeId) {
  if (typeof document === 'undefined') return null;
  if (biomeCache.has(biomeId)) return biomeCache.get(biomeId);

  const floors = [0, 1, 2, 3].map((idx) => buildFloorVariant(biomeId, idx));
  const wall = buildWallTile(biomeId);
  const wallFront = buildWallFrontTile(biomeId);
  const entry = { floors, wall, wallFront };
  biomeCache.set(biomeId, entry);
  return entry;
}

export function getFilmGrainCanvas() {
  if (typeof document === 'undefined') return null;
  if (grainCanvas) return grainCanvas;
  const c = makeCanvas(128, 128);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(128, 128);
  const rng = seededRand(81293);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = rng() > 0.5 ? 255 : 0;
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = Math.floor(rng() * 14);
  }
  ctx.putImageData(img, 0, 0);
  grainCanvas = c;
  return grainCanvas;
}

export function getHazardChevronPattern(ctx) {
  if (typeof document === 'undefined') return null;
  if (!chevronCanvas) {
    const c = makeCanvas(24, 24);
    const g = c.getContext('2d');
    g.fillStyle = '#090c11';
    g.fillRect(0, 0, 24, 24);
    g.strokeStyle = 'rgba(245, 158, 11, 0.55)';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(-6, 18);
    g.lineTo(18, -6);
    g.moveTo(6, 30);
    g.lineTo(30, 6);
    g.stroke();
    chevronCanvas = c;
  }
  return ctx.createPattern(chevronCanvas, 'repeat');
}
