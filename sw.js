const CACHE_NAME = 'blackout-shift-v21';

const PRECACHE_URLS = [
  './',
  './index.html',
  './style.css',
  './manifest.json',
  './src/animator.js',
  './src/assets.js',
  './src/audio.js',
  './src/audioSynth.js',
  './src/dailyQuests.js',
  './src/entities.js',
  './src/hudFeedback.js',
  './src/main.js',
  './src/map.js',
  './src/raycast.js',
  './src/renderer.js',
  './src/rng.js',
  './src/spriteEngine.js',
  './src/textures.js',
  './src/upgrades.js',
  './src/worldObjectsGuide.js',
  './assets/icon.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/title_bg.png',
  './assets/bg_bunker.png',
  './assets/bg_hospital.png',
  './assets/bg_subway.png',
  './assets/bg_reactor.png',
  './assets/audio/vo_deploy.wav',
  './assets/audio/vo_lift.wav',
  './assets/audio/vo_shield.wav',
  './assets/audio/vo_vault.wav',
  './assets/audio/vo_boss.wav',
  './assets/audio/vo_extract.wav',
  './assets/audio/music_lobby.wav',
  './assets/audio/music_stealth.wav',
  './assets/audio/music_chase.wav',
  './assets/audio/sfx_jumpscare.wav',
  './assets/audio/sfx_extract_fanfare.wav',
  './assets/jumpscare_stalker.png',
  './assets/jumpscare_watcher.png',
  './assets/jumpscare_husk.png',
  './assets/jumpscare_lurker.png',
  './assets/jumpscare_warden.png',
  './assets/floor_bunker.png',
  './assets/floor_hospital.png',
  './assets/floor_subway.png',
  './assets/floor_reactor.png',
  './assets/wall_top.png',
  './assets/wall_top_hospital.png',
  './assets/wall_top_subway.png',
  './assets/wall_top_reactor.png',
  './assets/wall_front.png',
  './assets/wall_front_hospital.png',
  './assets/wall_front_subway.png',
  './assets/wall_front_reactor.png',
  './assets/props_sheet.png',
  './assets/items_sheet.png',
  './assets/player_sheet.png',
  './assets/player_medic_sheet.png',
  './assets/player_engineer_sheet.png',
  './assets/player_hazmat_sheet.png',
  './assets/player_ghost_sheet.png',
  './assets/player_specops_sheet.png',
  './assets/portrait_scavenger.png',
  './assets/portrait_medic.png',
  './assets/portrait_engineer.png',
  './assets/portrait_hazmat.png',
  './assets/portrait_ghost.png',
  './assets/portrait_specops.png',
  './assets/stalker_sheet.png',
  './assets/watcher_sheet.png',
  './assets/husk_sheet.png',
  './assets/lurker_sheet.png',
  './assets/warden_sheet.png',
  './assets/fx_sheet.png',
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
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isAssetImage = url.pathname.includes('/assets/') && url.pathname.endsWith('.png');
  if (isAssetImage) {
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
      .catch(() => caches.match(req).then((cached) => cached || caches.match('./index.html')))
  );
});
