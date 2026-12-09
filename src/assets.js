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
};

function loadImage(src) {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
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

export async function loadGameAssets() {
  if (typeof document === 'undefined') return assets;
  const [
    titleBg,
    jsStalker,
    jsWatcher,
    jsHusk,
    jsLurker,
    jsWarden,
    flBunker,
    flHospital,
    flSubway,
    flReactor,
    wallTop,
    wallTopHospital,
    wallTopSubway,
    wallTopReactor,
    wallFront,
    wallFrontHospital,
    wallFrontSubway,
    wallFrontReactor,
    propsSheet,
    itemsSheet,
    playerSheet,
    playerMedicSheet,
    playerEngineerSheet,
    playerHazmatSheet,
    playerGhostSheet,
    playerSpecopsSheet,
    stalkerSheet,
    watcherSheet,
    huskSheet,
    lurkerSheet,
    wardenSheet,
    fxSheet,
  ] = await Promise.all([
    loadImage('./assets/title_bg.png'),
    loadImage('./assets/jumpscare_stalker.png'),
    loadImage('./assets/jumpscare_watcher.png'),
    loadImage('./assets/jumpscare_husk.png'),
    loadImage('./assets/jumpscare_lurker.png'),
    loadImage('./assets/jumpscare_warden.png'),
    loadImage('./assets/floor_bunker.png'),
    loadImage('./assets/floor_hospital.png'),
    loadImage('./assets/floor_subway.png'),
    loadImage('./assets/floor_reactor.png'),
    loadImage('./assets/wall_top.png'),
    loadImage('./assets/wall_top_hospital.png'),
    loadImage('./assets/wall_top_subway.png'),
    loadImage('./assets/wall_top_reactor.png'),
    loadImage('./assets/wall_front.png'),
    loadImage('./assets/wall_front_hospital.png'),
    loadImage('./assets/wall_front_subway.png'),
    loadImage('./assets/wall_front_reactor.png'),
    loadImage('./assets/props_sheet.png'),
    loadImage('./assets/items_sheet.png'),
    loadImage('./assets/player_sheet.png'),
    loadImage('./assets/player_medic_sheet.png'),
    loadImage('./assets/player_engineer_sheet.png'),
    loadImage('./assets/player_hazmat_sheet.png'),
    loadImage('./assets/player_ghost_sheet.png'),
    loadImage('./assets/player_specops_sheet.png'),
    loadImage('./assets/stalker_sheet.png'),
    loadImage('./assets/watcher_sheet.png'),
    loadImage('./assets/husk_sheet.png'),
    loadImage('./assets/lurker_sheet.png'),
    loadImage('./assets/warden_sheet.png'),
    loadImage('./assets/fx_sheet.png'),
  ]);

  assets.titleBg = titleBg;
  assets.jumpscares.stalker = jsStalker;
  assets.jumpscares.watcher = jsWatcher;
  assets.jumpscares.husk = jsHusk;
  assets.jumpscares.lurker = jsLurker;
  assets.jumpscares.warden = jsWarden;

  assets.floors.training = flBunker;
  assets.floors.bunker = flBunker;
  assets.floors.hospital = flHospital;
  assets.floors.subway = flSubway;
  assets.floors.reactor = flReactor;

  if (wallTop) {
    assets.wallsTop.training = wallTop;
    assets.wallsTop.bunker = wallTop;
    assets.wallsTop.hospital = wallTopHospital || makeTinted(wallTop, '#0284c7', 0.45, 0.14);
    assets.wallsTop.subway = wallTopSubway || makeTinted(wallTop, '#4f46e5', 0.4, 0.22);
    assets.wallsTop.reactor = wallTopReactor || makeTinted(wallTop, '#10b981', 0.42, 0.18);
  }
  if (wallFront) {
    assets.wallsFront.training = wallFront;
    assets.wallsFront.bunker = wallFront;
    assets.wallsFront.hospital = wallFrontHospital || makeTinted(wallFront, '#0284c7', 0.45, 0.14);
    assets.wallsFront.subway = wallFrontSubway || makeTinted(wallFront, '#4f46e5', 0.4, 0.22);
    assets.wallsFront.reactor = wallFrontReactor || makeTinted(wallFront, '#10b981', 0.42, 0.18);
  }

  assets.propsSheet = propsSheet;
  assets.itemsSheet = itemsSheet;
  assets.playerSuits.scavenger = playerSheet;
  assets.playerSuits.medic = playerMedicSheet;
  assets.playerSuits.engineer = playerEngineerSheet;
  assets.playerSuits.hazmat = playerHazmatSheet;
  assets.playerSuits.ghost = playerGhostSheet;
  assets.playerSuits.specops = playerSpecopsSheet;
  assets.sheets.player = playerSheet;
  assets.sheets.stalker = stalkerSheet;
  assets.sheets.watcher = watcherSheet;
  assets.sheets.husk = huskSheet;
  assets.sheets.lurker = lurkerSheet;
  assets.sheets.warden = wardenSheet;
  assets.sheets.fx = fxSheet;
  assets.loaded = true;
  return assets;
}
