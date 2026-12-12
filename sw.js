const CACHE_NAME = 'blackout-shift-v51';

const PRECACHE_URLS = [
  './',
  './index.html',
  './style.css',
  './manifest.json',
  './privacy-policy.html',
  './assets/fonts/barlow-condensed-600.woff2',
  './assets/fonts/barlow-condensed-700.woff2',
  './assets/fonts/barlow-condensed-800.woff2',
  './assets/fonts/jetbrains-mono-500.woff2',
  './assets/fonts/jetbrains-mono-700.woff2',
  './assets/fonts/jetbrains-mono-800.woff2',
  './assets/fonts/plus-jakarta-sans-400.woff2',
  './assets/fonts/plus-jakarta-sans-500.woff2',
  './assets/fonts/plus-jakarta-sans-600.woff2',
  './assets/fonts/plus-jakarta-sans-700.woff2',
  './src/androidBack.js',
  './src/animator.js',
  './src/armoryIcons.js',
  './src/armoryTalentTree.js',
  './src/assets.js',
  './src/audio.js',
  './src/audioSpectrum.js',
  './src/audioSynth.js',
  './src/audioVisualizer.js',
  './src/beamGlitch.js',
  './src/blackMarket.js',
  './src/controlMode.js',
  './src/customization.js',
  './src/dailyQuests.js',
  './src/entities.js',
  './src/extractBannerFx.js',
  './src/facilityObjectives.js',
  './src/fogOfWar.js',
  './src/gameLoop.js',
  './src/gameplayCraft.js',
  './src/gamepad.js',
  './src/hudFeedback.js',
  './src/hudManager.js',
  './src/inputManager.js',
  './src/main.js',
  './src/map.js',
  './src/metaModalsManager.js',
  './src/minimap.js',
  './src/missionsManager.js',
  './src/performanceMonitor.js',
  './src/progressionSystems.js',
  './src/raycast.js',
  './src/renderPerf.js',
  './src/renderer.js',
  './src/rng.js',
  './src/safeRoomManager.js',
  './src/saveBackup.js',
  './src/secretsEncounters.js',
  './src/shopManager.js',
  './src/soundWaves.js',
  './src/spriteEngine.js',
  './src/textures.js',
  './src/upgrades.js',
  './src/weeklyMastery.js',
  './src/worldObjectsGuide.js',
  './src/worldObjectsManager.js',
  './assets/icon.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/title_bg_v2.webp',
  './assets/bg_armory_workbench.jpg',
  './assets/bg_ops_table.jpg',
  './assets/bg_saferoom_vault.jpg',
  './assets/bg_sector_shaft.jpg',
  './assets/vendor/d3.min.js',
  './assets/props_sheet.png',
  './assets/items_sheet.png',
  './assets/player_sheet.png',
  './assets/stalker_sheet.png',
  './assets/watcher_sheet.png',
  './assets/husk_sheet.png',
  './assets/lurker_sheet.png',
  './assets/warden_sheet.png',
  './assets/fx_sheet.png',
  './assets/floor_bunker.webp',
  './assets/wall_top.webp',
  './assets/wall_front.webp',
  './assets/portrait_scavenger.png',
  './assets/portrait_medic.png',
  './assets/portrait_engineer.png',
  './assets/portrait_hazmat.png',
  './assets/portrait_ghost.png',
  './assets/portrait_specops.png',
  './assets/obj_keycard.png',
  './assets/obj_cctv.png',
  './assets/obj_shock_trap.png',
  './assets/obj_steam_vent.png',
  './assets/gadget_flare.png',
  './assets/gadget_emp.png',
  './assets/gadget_cell.png',
  './assets/gadget_adrenaline.png',
  './assets/gadget_sensor.png',
  './assets/gadget_smoke.png',
  './assets/rig_lens.jpg',
  './assets/rig_boots.jpg',
  './assets/rig_exo.jpg',
  './assets/rig_belt.jpg',
  './assets/rig_decoys.jpg',
  './assets/rig_sonar.jpg',
  './assets/relic_omega_blackbox.jpg',
  './assets/relic_null_prism.jpg',
  './assets/relic_cryo_resonator.jpg',
  './assets/relic_warden_cipher.jpg',
  './assets/relic_aegis_prototype.jpg',
  './assets/relic_site09_ledger.jpg',
  './assets/market_scrap_lot.jpg',
  './assets/market_insurance.jpg',
  './assets/market_bounty.jpg',
  './assets/market_contraband_case.jpg',
];

const OPTIONAL_WARM_URLS = [
  './assets/bg_bunker.webp',
  './assets/bg_hospital.webp',
  './assets/bg_subway.webp',
  './assets/bg_reactor.webp',
  './assets/audio/vo_deploy.ogg',
  './assets/audio/vo_lift.ogg',
  './assets/audio/vo_shield.ogg',
  './assets/audio/vo_vault.ogg',
  './assets/audio/vo_boss.ogg',
  './assets/audio/vo_extract.ogg',
  './assets/audio/music_lobby.ogg',
  './assets/audio/music_stealth.ogg',
  './assets/audio/music_chase.ogg',
  './assets/audio/sfx_jumpscare.ogg',
  './assets/audio/sfx_extract_fanfare.ogg',
  './assets/jumpscare_stalker.webp',
  './assets/jumpscare_watcher.webp',
  './assets/jumpscare_husk.webp',
  './assets/jumpscare_lurker.webp',
  './assets/jumpscare_warden.webp',
  './assets/floor_hospital.webp',
  './assets/floor_subway.webp',
  './assets/floor_reactor.webp',
  './assets/wall_top_hospital.webp',
  './assets/wall_top_subway.webp',
  './assets/wall_top_reactor.webp',
  './assets/wall_front_hospital.webp',
  './assets/wall_front_subway.webp',
  './assets/wall_front_reactor.webp',
  './assets/player_medic_sheet.png',
  './assets/player_engineer_sheet.png',
  './assets/player_hazmat_sheet.png',
  './assets/player_ghost_sheet.png',
  './assets/player_specops_sheet.png',
];

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        cache.addAll(PRECACHE_URLS.map((url) => new Request(url, { cache: 'reload' })))
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      .then(() => {
        // Warm optional biome/audio/jumpscare assets non-blockingly in the background
        caches
          .open(CACHE_NAME)
          .then((cache) => Promise.allSettled(OPTIONAL_WARM_URLS.map((u) => cache.add(u))))
          .catch(() => {});
      })
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isStaticMedia =
    url.pathname.includes('/assets/') && /\.(png|webp|jpg|ogg)$/i.test(url.pathname);
  if (isStaticMedia) {
    event.respondWith(
      caches.match(req).then(
        (cached) =>
          cached ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
            }
            return res;
          })
      )
    );
    return;
  }

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      })
      .catch(async () => {
        // ignoreSearch lets cache-busted URLs fall back to the precached copy
        // while offline.
        const cached = await caches.match(req, { ignoreSearch: true });
        if (cached) return cached;
        // Only navigation requests may fall back to the app shell. Serving
        // index.html for a .css/.js/font request would render the game as raw,
        // unstyled HTML (the bug this guard prevents).
        if (req.mode === 'navigate' || req.destination === 'document') {
          return (await caches.match('./index.html', { ignoreSearch: true })) || Response.error();
        }
        return Response.error();
      })
  );
});
