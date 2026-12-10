import {
  HAZARD_DIRECTIVE_DEFS,
  THREAT_TIER_DEFS,
  computeDirectiveModifiers,
  getThreatTierDef,
} from './progressionSystems.js';
import { getDailyDateKey } from './rng.js';
import {
  ACHIEVEMENT_DEFS,
  SECTOR_MAP_DEFS,
  STORY_CHAPTER_DEFS,
  hasClearedSector,
  setSelectedThreatTier,
  toggleHazardDirective,
  tryAscendThreatTier,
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
    tip: 'Tracks both sound & light, smashes doors in 2 hits, and unleashes crimson roar shockwaves. Charge a Floor Pylon (2 on Threat III+) to stun it & break lockdown!',
  },
];

export function createMetaModalsManager({ els, audio, createEl, getSave, startSector, showToast }) {
  let activeStoryId = null;
  let inspectedThreatTier = null;

  function getUnlockedStoryChapters() {
    const save = getSave();
    return STORY_CHAPTER_DEFS.filter((ch) => Boolean(save.clearedSectors?.[String(ch.reqSector)]));
  }

  function getUnreadStoryCount() {
    const save = getSave();
    return getUnlockedStoryChapters().filter((ch) => !save.readStory?.[ch.id]).length;
  }

  function renderThreatTierBar(save) {
    if (!els.threatTierBar) return;
    els.threatTierBar.replaceChildren();

    const unlockedMax = save.threatTierUnlocked || 1;
    const selected = save.selectedThreatTier || 1;
    const previewTier =
      inspectedThreatTier && inspectedThreatTier >= 1 && inspectedThreatTier <= THREAT_TIER_DEFS.length
        ? inspectedThreatTier
        : selected;
    const viewDef = getThreatTierDef(previewTier);
    const isPreviewingLocked = previewTier > unlockedMax;

    const head = createEl('div', 'threat-bar-head');
    head.append(
      createEl(
        'strong',
        'threat-bar-title',
        `THREAT ASCENSION · ${viewDef.code}: ${viewDef.name}${isPreviewingLocked ? ' (LOCKED PREVIEW)' : ' (ACTIVE)'}`
      ),
      createEl(
        'span',
        'threat-bar-mods',
        `ACTIVE: T${selected} · UNLOCKED: T1–T${unlockedMax}`
      )
    );

    const pills = createEl('div', 'threat-tier-pills');
    for (const def of THREAT_TIER_DEFS) {
      const isUnlocked = def.tier <= unlockedMax;
      const isSelected = def.tier === selected;
      const isInspected = def.tier === previewTier;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `threat-pill${isSelected ? ' active' : ''}${isInspected && !isSelected ? ' inspecting' : ''}${isUnlocked ? '' : ' locked'}`;
      btn.title = `${def.code} ${def.name} — ${def.summary}`;

      const topSpan = createEl('span', 'threat-pill-code', isUnlocked ? def.code : `🔒 ${def.code}`);
      const subSpan = createEl(
        'span',
        'threat-pill-sub',
        `${def.gridW}×${def.gridH} · ${def.cashMult.toFixed(2)}×$`
      );
      btn.append(topSpan, subSpan);

      btn.addEventListener('click', () => {
        audio.unlock();
        inspectedThreatTier = def.tier;
        if (isUnlocked) {
          const res = setSelectedThreatTier(save, def.tier);
          if (!res.ok) return;
          writeSave(save);
          audio.playClick(true);
        } else {
          audio.playClick(false);
        }
        renderSectorMap();
      });
      pills.appendChild(btn);
    }

    // Ascension unlock CTA for next tier
    if (unlockedMax < THREAT_TIER_DEFS.length) {
      const nextDef = getThreatTierDef(unlockedMax + 1);
      const secOk = hasClearedSector(save, nextDef.unlockReqSector);
      const cashOk = (save.bankedCash || 0) >= nextDef.unlockCash;
      const scrapOk = (save.salvageScrap || 0) >= nextDef.unlockScrap;
      const coresOk = (save.relicCores || 0) >= nextDef.unlockCores;
      const canAscend = secOk && cashOk && scrapOk && coresOk;

      const ascBtn = document.createElement('button');
      ascBtn.type = 'button';
      ascBtn.className = 'upgrade-btn threat-ascend-btn btn-core';
      ascBtn.disabled = !canAscend;
      const costStr = `$${nextDef.unlockCash} + ${nextDef.unlockScrap}⚙ + ${nextDef.unlockCores}◆`;
      ascBtn.textContent = !secOk
        ? `ASCEND ${nextDef.code}: CLEAR S0${nextDef.unlockReqSector} (${costStr})`
        : canAscend
          ? `ASCEND TO ${nextDef.code} — ${costStr}`
          : `ASCEND ${nextDef.code} (NEED ${costStr})`;
      if (canAscend) {
        ascBtn.addEventListener('click', () => {
          audio.unlock();
          const res = tryAscendThreatTier(save);
          if (!res.ok) return;
          inspectedThreatTier = res.tierDef.tier;
          writeSave(save);
          audio.playExtractSuccess();
          showToast(`ASCENDED TO ${res.tierDef.code}: ${res.tierDef.name}!`, 3.4);
          renderSectorMap();
        });
      }
      pills.appendChild(ascBtn);
    }

    // 4-cell Threat Scaling Telemetry Strip (Map Size, AI Aggression, Loot Multipliers, Hostile Escalation)
    const speedPct = Math.round((viewDef.aiSpeedMult - 1) * 100);
    const hearPct = Math.round((viewDef.hearingMult - 1) * 100);
    const persistPct = Math.round((viewDef.searchDurationMult - 1) * 100);
    const bashPct = Math.round((viewDef.doorBashMult - 1) * 100);

    const specGrid = createEl('div', 'threat-spec-grid');
    const makeSpecCell = (lbl, val, sub, cls = '') => {
      const cell = createEl('div', `threat-spec-cell${cls ? ` ${cls}` : ''}`);
      cell.append(
        createEl('span', 'threat-spec-lbl', lbl),
        createEl('strong', 'threat-spec-val', val),
        createEl('small', 'threat-spec-sub', sub)
      );
      return cell;
    };

    specGrid.append(
      makeSpecCell(
        'MAP DIMENSIONS',
        `${viewDef.gridW} × ${viewDef.gridH} TILES`,
        `${viewDef.roomMin}–${viewDef.roomMax} rooms · +${Math.round((viewDef.tier - 1) * 12)}% quota`
      ),
      makeSpecCell(
        'AI AGGRESSION',
        `+${speedPct}% SPD · +${hearPct}% HEAR`,
        `+${persistPct}% hunt duration · +${bashPct}% door bash`,
        viewDef.tier >= 3 ? 'is-danger' : ''
      ),
      makeSpecCell(
        'LOOT MULTIPLIERS',
        `${viewDef.cashMult.toFixed(2)}× $ · ${viewDef.scrapMult.toFixed(2)}× ⚙`,
        viewDef.coreBonus > 0
          ? `+${viewDef.coreBonus}◆ Bonus Cores · Early S01-S02 Cores ON`
          : 'Baseline 1.00× · Repeatable Cores S03+ & Bosses',
        'is-reward'
      ),
      makeSpecCell(
        'HOSTILE ESCALATION',
        viewDef.extraMonsters > 0 ? `+${viewDef.extraMonsters} EXTRA HOSTILE${viewDef.extraMonsters > 1 ? 'S' : ''}` : 'STANDARD ROSTER',
        viewDef.requiredPylons > 1
          ? `Boss requires ${viewDef.requiredPylons} Pylons · 2 Relic Slots`
          : viewDef.tier >= 2
            ? 'Unlocks 2nd Safe Room Relic Slot'
            : '1 Boss Pylon · 1 Safe Room Relic Slot'
      )
    );

    const summaryLine = createEl(
      'div',
      'threat-bar-summary',
      isPreviewingLocked
        ? `LOCKED TIER PREVIEW — Clear Sector 0${viewDef.unlockReqSector} and unlock sequentially ($${viewDef.unlockCash} + ${viewDef.unlockScrap}⚙ + ${viewDef.unlockCores}◆). Deploying still uses your active TIER ${selected}.`
        : viewDef.summary
    );
    els.threatTierBar.append(head, pills, specGrid, summaryLine);
  }

  function renderDirectivesBar(save) {
    if (!els.directivesBar) return;
    els.directivesBar.replaceChildren();

    const dirMods = computeDirectiveModifiers(save.activeDirectives || []);
    const activeSet = new Set(dirMods.active);

    const head = createEl('div', 'threat-bar-head');
    head.append(
      createEl('strong', 'threat-bar-title', `HAZARD DIRECTIVES (${dirMods.count}/${HAZARD_DIRECTIVE_DEFS.length} ACTIVE)`),
      createEl(
        'span',
        'threat-bar-mods',
        dirMods.count > 0
          ? `BONUS: +${dirMods.cashBonusPct}% $ · +${dirMods.scrapBonusPct}% ⚙${dirMods.bonusCores > 0 ? ` · +${dirMods.bonusCores}◆ (S03+/T2+)` : ''}`
          : 'OPT-IN RISK MODIFIERS FOR HIGHER PAYOUTS'
      )
    );

    const grid = createEl('div', 'directives-grid');
    for (const def of HAZARD_DIRECTIVE_DEFS) {
      const on = activeSet.has(def.id);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `directive-chip${on ? ' active' : ''}`;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.title = def.desc;

      const top = createEl('div', 'directive-chip-top');
      top.append(
        createEl('strong', '', def.name),
        createEl('span', 'directive-bonus', `+${def.cashBonusPct}%$ +${def.scrapBonusPct}%⚙${def.bonusCores > 0 ? ` +${def.bonusCores}◆` : ''}`)
      );
      btn.append(top, createEl('small', '', def.desc));

      btn.addEventListener('click', () => {
        audio.unlock();
        toggleHazardDirective(save, def.id);
        writeSave(save);
        audio.playToggle(!on);
        renderSectorMap();
      });
      grid.appendChild(btn);
    }

    els.directivesBar.append(head, grid);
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

    renderThreatTierBar(save);
    renderDirectivesBar(save);

    const selectedTier = save.selectedThreatTier || 1;
    const activeTierDef = getThreatTierDef(selectedTier);
    const activeDirMods = computeDirectiveModifiers(save.activeDirectives || []);
    const effectiveCashMult = activeTierDef.cashMult * activeDirMods.cashMult;
    const effectiveScrapMult = activeTierDef.scrapMult * activeDirMods.scrapMult;

    els.sectorMapGrid.replaceChildren();

    const cardsList = SECTOR_MAP_DEFS.slice();
    if (hasClearedSector(save, 6)) {
      const deepTarget = Math.max(7, save.bestSector || 7);
      cardsList.push({
        sector: deepTarget,
        code: `S${String(deepTarget).padStart(2, '0')}+`,
        name: 'ENDLESS ABYSS',
        biome: deepTarget % 2 === 0 ? 'reactor' : 'subway',
        threats: 'All Hostiles • Boss every 4th floor • High Scrap & Repeatable Relic Cores',
        boss: deepTarget % 4 === 0,
        endless: true,
      });
    }

    for (const def of cardsList) {
      const unlocked = def.endless || def.sector <= Math.max(1, save.bestSector || 1);
      const stars = Math.min(3, save.sectorStars?.[String(def.sector)] || 0);
      const coreEligible = def.sector >= 3 || selectedTier >= 2 || Boolean(def.boss);
      const firstCoreClaimed = Boolean(save.firstClearCores?.[String(def.sector)]);
      const lowFarmWarn =
        selectedTier === 1 && (save.bestSector || 1) >= def.sector + 2 && !def.endless;
      const scaledQuota = Math.round((180 + (def.sector - 1) * 115) * (1 + (selectedTier - 1) * 0.12));

      const card = createEl(
        'div',
        `sector-floor-card${def.boss ? ' boss' : ''}${def.endless ? ' endless' : ''}${unlocked ? '' : ' locked'}`
      );
      card.style.setProperty('--sec-accent', biomeColors[def.biome] || '#f59e0b');

      const body = createEl('div');
      const thumb = createEl('img', 'sector-thumb');
      thumb.src = `./assets/bg_${def.biome}.webp`;
      thumb.alt = def.name;
      const top = createEl('div', 'upgrade-top');
      const title = createEl('span', 'upgrade-title', `${def.code} • ${def.name}`);
      if (def.boss) title.appendChild(createEl('span', 'boss-tag-pill', 'BOSS'));
      const starsSpan = createEl('span', 'sector-stars');
      if (def.endless) {
        starsSpan.textContent = 'ENDLESS';
      } else {
        for (let i = 1; i <= 3; i++) {
          if (i <= stars) starsSpan.appendChild(document.createTextNode('★'));
          else starsSpan.appendChild(createEl('span', 'star-off', '★'));
        }
      }
      top.append(title, starsSpan);

      const scaleLine = createEl(
        'div',
        'sector-scale-line',
        `${activeTierDef.gridW}×${activeTierDef.gridH} · QUOTA $${scaledQuota} · ${effectiveCashMult.toFixed(2)}×$ / ${effectiveScrapMult.toFixed(2)}×⚙`
      );
      const metaTag = coreEligible
        ? `CORES: REPEATABLE ◆${activeTierDef.coreBonus > 0 ? ` (+${activeTierDef.coreBonus}◆ T${selectedTier})` : ''}`
        : firstCoreClaimed
          ? 'CORES: 1ST-CLEAR CLAIMED (SCRAP ⚙ ONLY)'
          : 'CORES: 1ST-CLEAR +1◆ BONUS';
      const econNote = lowFarmWarn ? `${metaTag} · 0.65× LOW-SECTOR $` : metaTag;
      const desc = createEl('p', 'upgrade-desc', `${def.threats}`);
      const econEl = createEl('div', `sector-econ-note${coreEligible ? ' is-core' : ''}`, econNote);
      body.append(thumb, top, scaleLine, desc, econEl);
      card.appendChild(body);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'upgrade-btn';
      if (unlocked) {
        btn.textContent = `DEPLOY ${def.code}${selectedTier > 1 ? ` · T${selectedTier}` : ''}`;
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
    const tierTxt = (report.threatTier || 1) > 1 ? ` · THREAT T${report.threatTier}` : '';
    ctx.fillText(
      `${report.isDaily ? `DAILY SHIFT (${getDailyDateKey()})` : `SECTOR ${String(report.sector).padStart(2, '0')}`}${tierTxt}  //  ${report.biome}`,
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
        ? `LOOT EXTRACTED: $${report.cash}${report.scrapEarned ? ` · +${report.scrapEarned}⚙` : ''}${report.coresEarned ? ` · +${report.coresEarned}◆` : ''}`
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
