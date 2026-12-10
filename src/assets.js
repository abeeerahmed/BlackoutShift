export const assets = {
  loaded: false,
  titleBg: null,
  jumpscares: {
    stalker: null,
    watcher: null,
    husk: null,
    lurker: null,
    warden: null,
  },
  floors: {
    training: null,
    bunker: null,
    hospital: null,
    subway: null,
    reactor: null,
  },
  wallsTop: {
    training: null,
    bunker: null,
    hospital: null,
    subway: null,
    reactor: null,
  },
  wallsFront: {
    training: null,
    bunker: null,
    hospital: null,
    subway: null,
    reactor: null,
  },
  propsSheet: null,
  itemsSheet: null,
  playerSuits: {
    scavenger: null,
    medic: null,
    engineer: null,
    hazmat: null,
    ghost: null,
    specops: null,
  },
  sheets: {
    player: null,
    stalker: null,
    watcher: null,
    husk: null,
    lurker: null,
    warden: null,
    fx: null,
  },
  diagnostics: {
    failed: [],
    loadedUrls: [],
    timings: {},
    lastUpdated: 0,
  },
};

const BIOME_TINTS = {
  hospital: ['#0284c7', 0.45, 0.14],
  subway: ['#4f46e5', 0.4, 0.22],
  reactor: ['#10b981', 0.42, 0.18],
};

const SUIT_ASSET_PATHS = {
  scavenger: './assets/player_sheet.png',
  medic: './assets/player_medic_sheet.png',
  engineer: './assets/player_engineer_sheet.png',
  hazmat: './assets/player_hazmat_sheet.png',
  ghost: './assets/player_ghost_sheet.png',
  specops: './assets/player_specops_sheet.png',
};

const BIOME_ASSET_PATHS = {
  bunker: {
    floor: './assets/floor_bunker.webp',
    wallTop: './assets/wall_top.webp',
    wallFront: './assets/wall_front.webp',
  },
  hospital: {
    floor: './assets/floor_hospital.webp',
    wallTop: './assets/wall_top_hospital.webp',
    wallFront: './assets/wall_front_hospital.webp',
  },
  subway: {
    floor: './assets/floor_subway.webp',
    wallTop: './assets/wall_top_subway.webp',
    wallFront: './assets/wall_front_subway.webp',
  },
  reactor: {
    floor: './assets/floor_reactor.webp',
    wallTop: './assets/wall_top_reactor.webp',
    wallFront: './assets/wall_front_reactor.webp',
  },
};

const JUMPSCARE_ASSET_PATHS = {
  stalker: './assets/jumpscare_stalker.webp',
  watcher: './assets/jumpscare_watcher.webp',
  husk: './assets/jumpscare_husk.webp',
  lurker: './assets/jumpscare_lurker.webp',
  warden: './assets/jumpscare_warden.webp',
};

const inFlightImages = new Map();
const loadedImageMap = new Map();
let prewarmScheduled = false;

function recordAssetLoaded(src, ms) {
  if (!assets.diagnostics.loadedUrls.includes(src)) {
    assets.diagnostics.loadedUrls.push(src);
  }
  assets.diagnostics.timings[src] = Math.round(ms);
  assets.diagnostics.lastUpdated = Date.now();
}

function recordAssetFailure(src, reason = 'load_error') {
  if (!assets.diagnostics.failed.some((entry) => entry.src === src)) {
    assets.diagnostics.failed.push({ src, reason, ts: Date.now() });
  }
  assets.diagnostics.lastUpdated = Date.now();
  if (typeof console !== 'undefined' && console.warn) {
    console.warn(`[assets] Failed to load asset: ${src} (${reason})`);
  }
}

function loadImage(src) {
  if (loadedImageMap.has(src)) {
    return Promise.resolve(loadedImageMap.get(src));
  }
  if (inFlightImages.has(src)) {
    return inFlightImages.get(src);
  }
  const p = new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const img = new Image();
    img.onload = () => {
      const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - start;
      loadedImageMap.set(src, img);
      inFlightImages.delete(src);
      recordAssetLoaded(src, elapsed);
      resolve(img);
    };
    img.onerror = () => {
      inFlightImages.delete(src);
      recordAssetFailure(src, 'img_error');
      resolve(null);
    };
    img.src = src;
  });
  inFlightImages.set(src, p);
  return p;
}

function makeTinted(img, tintColor, alpha, darkOverlay = 0) {
  if (!img || typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  if (tintColor && alpha > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'color';
    ctx.globalAlpha = alpha;
    ctx.fillStyle = tintColor;
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.restore();
  }
  if (darkOverlay > 0) {
    ctx.fillStyle = `rgba(4, 7, 12, ${darkOverlay})`;
    ctx.fillRect(0, 0, c.width, c.height);
  }
  return c;
}

export async function loadOperatorSuitAsset(suitId = 'scavenger') {
  if (typeof document === 'undefined') return null;
  const id = SUIT_ASSET_PATHS[suitId] ? suitId : 'scavenger';
  if (assets.playerSuits[id]) return assets.playerSuits[id];
  const img = await loadImage(SUIT_ASSET_PATHS[id]);
  if (img) {
    assets.playerSuits[id] = img;
    if (id === 'scavenger') assets.sheets.player = img;
  }
  return img;
}

export async function loadSectorBiomeAssets(biomeId = 'bunker') {
  if (typeof document === 'undefined') return null;
  const key = BIOME_ASSET_PATHS[biomeId] ? biomeId : 'bunker';
  if (assets.floors[key] && assets.wallsTop[key] && assets.wallsFront[key]) {
    if (key === 'bunker') {
      assets.floors.training = assets.floors.bunker;
      assets.wallsTop.training = assets.wallsTop.bunker;
      assets.wallsFront.training = assets.wallsFront.bunker;
    }
    return true;
  }
  const defs = BIOME_ASSET_PATHS[key];
  const [floorImg, wallTopImg, wallFrontImg] = await Promise.all([
    loadImage(defs.floor),
    loadImage(defs.wallTop),
    loadImage(defs.wallFront),
  ]);

  if (floorImg) assets.floors[key] = floorImg;

  const baseTop = assets.wallsTop.bunker;
  const baseFront = assets.wallsFront.bunker;
  const tint = BIOME_TINTS[key];
  assets.wallsTop[key] = wallTopImg || (tint && baseTop ? makeTinted(baseTop, tint[0], tint[1], tint[2]) : baseTop);
  assets.wallsFront[key] = wallFrontImg || (tint && baseFront ? makeTinted(baseFront, tint[0], tint[1], tint[2]) : baseFront);

  if (key === 'bunker') {
    assets.floors.training = assets.floors.bunker;
    assets.wallsTop.training = assets.wallsTop.bunker;
    assets.wallsFront.training = assets.wallsFront.bunker;
  }
  return Boolean(floorImg);
}

export async function loadJumpscareAsset(monsterType = 'stalker') {
  if (typeof document === 'undefined') return null;
  const key = JUMPSCARE_ASSET_PATHS[monsterType] ? monsterType : 'stalker';
  if (assets.jumpscares[key]) return assets.jumpscares[key];
  const img = await loadImage(JUMPSCARE_ASSET_PATHS[key]);
  if (img) assets.jumpscares[key] = img;
  return img;
}

export async function ensureAssetsForSector(sectorConfig = {}, suitId = 'scavenger') {
  if (typeof document === 'undefined') return assets;
  const biomeId = sectorConfig?.biome?.id || 'bunker';
  const tasks = [
    loadSectorBiomeAssets('bunker'),
    loadSectorBiomeAssets(biomeId),
    loadOperatorSuitAsset(suitId),
  ];
  if ((sectorConfig.stalkers || 0) > 0 || sectorConfig.sector === 0) tasks.push(loadJumpscareAsset('stalker'));
  if ((sectorConfig.watchers || 0) > 0) tasks.push(loadJumpscareAsset('watcher'));
  if ((sectorConfig.husks || 0) > 0) tasks.push(loadJumpscareAsset('husk'));
  if ((sectorConfig.lurkers || 0) > 0) tasks.push(loadJumpscareAsset('lurker'));
  if ((sectorConfig.wardens || 0) > 0) tasks.push(loadJumpscareAsset('warden'));
  await Promise.all(tasks);
  return assets;
}

export function prewarmRemainingAssets() {
  if (typeof document === 'undefined' || prewarmScheduled) return;
  prewarmScheduled = true;
  const runWarm = async () => {
    await Promise.all([
      loadSectorBiomeAssets('hospital'),
      loadSectorBiomeAssets('subway'),
      loadSectorBiomeAssets('reactor'),
    ]);
    await Promise.all(Object.keys(JUMPSCARE_ASSET_PATHS).map((k) => loadJumpscareAsset(k)));
    await Promise.all(Object.keys(SUIT_ASSET_PATHS).map((k) => loadOperatorSuitAsset(k)));
  };
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(() => {
      runWarm().catch(() => {});
    }, { timeout: 2500 });
  } else {
    setTimeout(() => {
      runWarm().catch(() => {});
    }, 900);
  }
}

export async function loadGameAssets({ suitId = 'scavenger', biomeId = 'bunker' } = {}) {
  if (typeof document === 'undefined') return assets;
  const [
    titleBg,
    propsSheet,
    itemsSheet,
    stalkerSheet,
    watcherSheet,
    huskSheet,
    lurkerSheet,
    wardenSheet,
    fxSheet,
    activeSuit,
  ] = await Promise.all([
    loadImage('./assets/title_bg_v2.webp'),
    loadImage('./assets/props_sheet.png'),
    loadImage('./assets/items_sheet.png'),
    loadImage('./assets/stalker_sheet.png'),
    loadImage('./assets/watcher_sheet.png'),
    loadImage('./assets/husk_sheet.png'),
    loadImage('./assets/lurker_sheet.png'),
    loadImage('./assets/warden_sheet.png'),
    loadImage('./assets/fx_sheet.png'),
    loadOperatorSuitAsset(suitId),
    loadSectorBiomeAssets('bunker'),
    biomeId && biomeId !== 'bunker' ? loadSectorBiomeAssets(biomeId) : Promise.resolve(true),
  ]);

  assets.titleBg = titleBg;
  assets.propsSheet = propsSheet;
  assets.itemsSheet = itemsSheet;
  if (activeSuit) {
    assets.playerSuits[suitId] = activeSuit;
    if (!assets.sheets.player) assets.sheets.player = activeSuit;
  }
  assets.sheets.stalker = stalkerSheet;
  assets.sheets.watcher = watcherSheet;
  assets.sheets.husk = huskSheet;
  assets.sheets.lurker = lurkerSheet;
  assets.sheets.warden = wardenSheet;
  assets.sheets.fx = fxSheet;
  assets.loaded = true;

  prewarmRemainingAssets();
  return assets;
}
