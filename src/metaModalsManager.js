import { getDailyDateKey } from './rng.js';
import {
  ACHIEVEMENT_DEFS,
  SECTOR_MAP_DEFS,
  STORY_CHAPTER_DEFS,
  writeSave,
} from './upgrades.js';

const MONSTER_CATALOG = [
  {
    id: 'stalker',
    name: 'THE STALKER',
    role: 'Acoustic Hunter (All Sectors)',
    tip: 'Blind but hears running steps, glass, doors & lift sirens. Tap BOLT to lure it away from your path.',
  },
  {
    id: 'watcher',
    name: 'THE WATCHER',
    role: 'Optic Sentinel (All Sectors)',
    tip: 'Scans corridors with violet gaze and jams flashlights. Tap LIGHT off or drop a Smoke Canister.',
  },
  {
    id: 'husk',
    name: 'THE HUSK',
    role: 'Photophobic Ambusher (Sector 02+)',
    tip: 'Freezes solid inside your flashlight cone or a Flare. Never turn your back without dropping a Flare.',
  },
  {
    id: 'lurker',
    name: 'THE LURKER',
    role: 'Camouflaged Pouncer (Sector 03+)',
    tip: 'Curls into a dark shell mimicking salvage. Shocks nearby operators then rushes on all fours. EMP stuns it.',
  },
  {
    id: 'warden',
    name: 'THE WARDEN (BOSS)',
    role: 'Apex Containment Juggernaut (Sector 04, 08+)',
    tip: 'Tracks both sound & light, smashes doors in 2 hits, and unleashes crimson roar shockwaves. Stun with EMP for 5.5s & extract for +$350 Bounty!',
  },
];

export function createMetaModalsManager({ els, audio, createEl, getSave, startSector, showToast }) {
  let activeStoryId = null;

  function getUnlockedStoryChapters() {
    const save = getSave();
    return STORY_CHAPTER_DEFS.filter((ch) => Boolean(save.clearedSectors?.[String(ch.reqSector)]));
  }

  function getUnreadStoryCount() {
    const save = getSave();
    return getUnlockedStoryChapters().filter((ch) => !save.readStory?.[ch.id]).length;
  }

  function renderSectorMap() {
    const save = getSave();
    const biomeColors = {
      bunker: '#f59e0b',
      hospital: '#38bdf8',
      subway: '#818cf8',
      reactor: '#34d399',
    };
    let totalStars = 0;
    for (const def of SECTOR_MAP_DEFS) {
      totalStars += Math.min(3, save.sectorStars?.[String(def.sector)] || 0);
    }
    els.sectorStarsTotal.textContent = `${totalStars} / ${SECTOR_MAP_DEFS.length * 3} ★`;
    els.sectorMapGrid.replaceChildren();

    for (const def of SECTOR_MAP_DEFS) {
      const unlocked = def.sector <= Math.max(1, save.bestSector || 1);
      const stars = Math.min(3, save.sectorStars?.[String(def.sector)] || 0);
      const card = createEl('div', `sector-floor-card${def.boss ? ' boss' : ''}${unlocked ? '' : ' locked'}`);
      card.style.setProperty('--sec-accent', biomeColors[def.biome] || '#f59e0b');

      const body = createEl('div');
      const thumb = createEl('img', 'sector-thumb');
      thumb.src = `./assets/bg_${def.biome}.webp`;
      thumb.alt = def.name;
      const top = createEl('div', 'upgrade-top');
      const title = createEl('span', 'upgrade-title', `${def.code} • ${def.name}`);
      if (def.boss) title.appendChild(createEl('span', 'boss-tag-pill', 'BOSS'));
      const starsSpan = createEl('span', 'sector-stars');
      for (let i = 1; i <= 3; i++) {
        if (i <= stars) starsSpan.appendChild(document.createTextNode('★'));
        else starsSpan.appendChild(createEl('span', 'star-off', '★'));
      }
      top.append(title, starsSpan);
      const desc = createEl('p', 'upgrade-desc', def.threats);
      body.append(thumb, top, desc);
      card.appendChild(body);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'upgrade-btn';
      if (unlocked) {
        btn.textContent = `DEPLOY ${def.code}`;
        btn.addEventListener('click', () => startSector(def.sector, false));
      } else {
        btn.textContent = `LOCKED (CLEAR S0${def.sector - 1})`;
        btn.disabled = true;
      }
      card.appendChild(btn);
      els.sectorMapGrid.appendChild(card);
    }
  }

  function renderCodex(activeTab = 'bestiary') {
    const save = getSave();
    els.tabBestiary.classList.toggle('active', activeTab === 'bestiary');
    els.tabAchievements.classList.toggle('active', activeTab === 'achievements');
    els.bestiaryGrid.classList.toggle('hidden', activeTab !== 'bestiary');
    els.achievementsGrid.classList.toggle('hidden', activeTab !== 'achievements');

    const unlockedCount = ACHIEVEMENT_DEFS.filter((a) => save.achievements?.[a.id]).length;
    els.codexProgress.textContent = `${unlockedCount} / ${ACHIEVEMENT_DEFS.length} BADGES`;

    els.bestiaryGrid.replaceChildren();
    for (const m of MONSTER_CATALOG) {
      const rec = save.bestiary?.[m.id] || { seen: 0, deaths: 0 };
      const card = createEl('div', 'codex-card');
      const thumb = createEl('img', 'codex-thumb');
      thumb.src = `./assets/jumpscare_${m.id}.webp`;
      thumb.alt = m.name;
      const body = createEl('div', 'codex-body');
      body.append(
        createEl('div', 'codex-title', m.name),
        createEl('div', 'codex-meta', `${m.role} • SEEN ${rec.seen} • KIA ${rec.deaths}`),
        createEl('p', 'codex-desc', m.tip)
      );
      card.append(thumb, body);
      els.bestiaryGrid.appendChild(card);
    }

    els.achievementsGrid.replaceChildren();
    for (const a of ACHIEVEMENT_DEFS) {
      const unlocked = Boolean(save.achievements?.[a.id]);
      const card = createEl('div', `codex-card${unlocked ? ' unlocked' : ''}`);
      const body = createEl('div', 'codex-body');
      body.append(
        createEl('div', 'codex-title', a.name),
        createEl('div', 'codex-meta', unlocked ? 'UNLOCKED' : `LOCKED • REWARD +$${a.reward}`),
        createEl('p', 'codex-desc', a.desc)
      );
      card.appendChild(body);
      els.achievementsGrid.appendChild(card);
    }
  }

  function openStoryReader(chId) {
    const save = getSave();
    const unlocked = getUnlockedStoryChapters();
    const ch = unlocked.find((c) => c.id === chId) || unlocked[0];
    if (!ch) return;
    activeStoryId = ch.id;
    if (!save.readStory) save.readStory = {};
    save.readStory[ch.id] = true;
    writeSave(save);

    els.storyChapter.textContent = `${ch.code} • SECTOR 0${ch.reqSector} CLEARED`;
    els.storyBackdrop.style.backgroundImage = `url('${ch.bg}')`;
    els.storyTitle.textContent = ch.title;
    els.storyText.textContent = ch.text;

    const idx = unlocked.findIndex((c) => c.id === ch.id);
    const hasNext = idx >= 0 && idx < unlocked.length - 1;
    els.btnStoryNext.textContent = hasNext ? 'NEXT UNLOCKED ▶' : 'BACK TO ARCHIVE ✓';
    els.storyDots.replaceChildren();
    for (const item of STORY_CHAPTER_DEFS) {
      const isUnl = Boolean(save.clearedSectors?.[String(item.reqSector)]);
      const cls = item.id === ch.id ? 'active' : isUnl ? 'done' : '';
      els.storyDots.appendChild(createEl('span', `coach-dot${cls ? ` ${cls}` : ''}`));
    }

    els.storyArchivePane.classList.add('hidden');
    els.storyReaderPane.classList.remove('hidden');
  }

  function renderStoryArchive() {
    const save = getSave();
    const unlockedCount = getUnlockedStoryChapters().length;
    if (els.storyProgress) els.storyProgress.textContent = `${unlockedCount} / ${STORY_CHAPTER_DEFS.length}`;
    els.storyReaderPane.classList.add('hidden');
    els.storyArchivePane.classList.remove('hidden');
    els.storyGrid.replaceChildren();

    for (const ch of STORY_CHAPTER_DEFS) {
      const unlocked = Boolean(save.clearedSectors?.[String(ch.reqSector)]);
      const isNew = unlocked && !save.readStory?.[ch.id];
      const card = createEl('div', `story-card${unlocked ? ' unlocked' : ' locked'}`);
      const body = createEl('div');
      const thumb = createEl('img', 'story-thumb');
      thumb.src = ch.bg;
      thumb.alt = ch.title;
      const top = createEl('div', 'upgrade-top');
      top.appendChild(createEl('span', 'upgrade-title', ch.code));
      if (isNew) {
        top.appendChild(createEl('span', 'story-new-pill', 'NEW'));
      } else {
        top.appendChild(createEl('span', 'upgrade-lvl', unlocked ? 'DECRYPTED' : `SECTOR 0${ch.reqSector}`));
      }
      const desc = createEl(
        'p',
        'upgrade-desc',
        unlocked ? ch.title : `Encrypted transmission. Extract from Sector 0${ch.reqSector} to unlock this story file.`
      );
      body.append(thumb, top, desc);
      card.appendChild(body);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'upgrade-btn';
      if (unlocked) {
        btn.textContent = 'READ TRANSMISSION ▶';
        btn.addEventListener('click', () => {
          audio.unlock();
          openStoryReader(ch.id);
        });
      } else {
        btn.textContent = `CLEAR SECTOR 0${ch.reqSector} TO UNLOCK`;
        btn.disabled = true;
      }
      card.appendChild(btn);
      els.storyGrid.appendChild(card);
    }
  }

  function nextStoryChapter() {
    const unlocked = getUnlockedStoryChapters();
    const idx = unlocked.findIndex((c) => c.id === activeStoryId);
    if (idx >= 0 && idx < unlocked.length - 1) {
      openStoryReader(unlocked[idx + 1].id);
    } else {
      renderStoryArchive();
    }
  }

  async function shareReportCard(report) {
    if (!report) return;
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 360;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#05070b';
    ctx.fillRect(0, 0, 640, 360);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.lineWidth = 1;
    for (let x = 0; x < 640; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 360);
      ctx.stroke();
    }
    for (let y = 0; y < 360; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(640, y);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
    ctx.fillRect(14, 14, 612, 16);
    ctx.strokeStyle = report.status === 'EXTRACTED' ? '#22c55e' : '#ef4444';
    ctx.lineWidth = 3.5;
    ctx.strokeRect(14, 14, 612, 332);

    ctx.fillStyle = '#f59e0b';
    ctx.font = '900 28px Consolas, monospace';
    ctx.fillText('BLACKOUT SHIFT', 34, 64);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 13px Consolas, monospace';
    ctx.fillText(
      `${report.isDaily ? `DAILY SHIFT (${getDailyDateKey()})` : `SECTOR ${String(report.sector).padStart(2, '0')}`}  //  ${report.biome}`,
      34,
      88
    );

    ctx.fillStyle = report.status === 'EXTRACTED' ? '#4ade80' : '#f87171';
    ctx.font = '900 36px Consolas, monospace';
    ctx.fillText(report.status === 'EXTRACTED' ? 'STATUS: EXTRACTED' : 'STATUS: KIA IN DARK', 34, 152);

    ctx.fillStyle = '#e5e7eb';
    ctx.font = '700 20px Consolas, monospace';
    ctx.fillText(
      report.status === 'EXTRACTED'
        ? `LOOT EXTRACTED: $${report.cash}`
        : `UNEXTRACTED LOST: $${report.cash}`,
      34,
      210
    );
    ctx.fillText(`CLOSE CALLS: ${report.closeCalls}`, 34, 244);

    ctx.fillStyle = '#64748b';
    ctx.font = '700 12px Consolas, monospace';
    ctx.fillText(`FLASHLIGHT STEALTH-HORROR EXTRACTION  •  ${getDailyDateKey()}`, 34, 320);

    c.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], 'blackout-shift-report.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            title: 'BLACKOUT SHIFT Report',
            text: `${report.status} in ${report.biome} ($${report.cash})!`,
            files: [file],
          });
          return;
        } catch {
          // Fallback to download
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'blackout-shift-report.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('Saved Shift Report Card PNG!');
    });
  }

  return {
    getUnlockedStoryChapters,
    getUnreadStoryCount,
    renderSectorMap,
    renderCodex,
    openStoryReader,
    renderStoryArchive,
    nextStoryChapter,
    shareReportCard,
  };
}
