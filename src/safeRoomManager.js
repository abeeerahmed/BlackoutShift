import {
  RELIC_ART_MAP,
  createIconEl,
  createTriCostRow,
} from './armoryIcons.js';
import { assets, loadOperatorSuitAsset } from './assets.js';
import {
  CUSTOMIZATION_CATEGORIES,
  equipCustomization,
  getCustomizationVisuals,
  isCustomizationUnlocked,
  tryUnlockCustomization,
} from './customization.js';
import { RELIC_AUGMENT_DEFS, getMaxEquippedRelics } from './progressionSystems.js';
import {
  HIDDEN_DOCUMENT_CATALOG,
  RARE_RELIC_CATALOG,
  RARE_VARIANT_LIST,
} from './secretsEncounters.js';
import {
  STORY_CHAPTER_DEFS,
  SUIT_DEFS,
  tryAttuneRelic,
  tryToggleEquipRelic,
  writeSave,
} from './upgrades.js';

const STANDARD_SPECIMENS = [
  {
    id: 'stalker',
    name: 'THE STALKER',
    role: 'Acoustic Hunter · S01+',
    thumb: './assets/jumpscare_stalker.webp',
    counter: 'Completely blind. Sneak, cut sprint noise, or toss a decoy bolt down cross-corridors.',
  },
  {
    id: 'watcher',
    name: 'THE WATCHER',
    role: 'Optical Sentinel · S01+',
    thumb: './assets/jumpscare_watcher.webp',
    counter: 'Tracks flashlight cones and motion. Cut your beam, deploy smoke, or slip inside a locker.',
  },
  {
    id: 'husk',
    name: 'THE HUSK',
    role: 'Photophobic Stalker · S02+',
    thumb: './assets/jumpscare_husk.webp',
    counter: 'Freezes solid under direct beam light or lit flares. Back away without breaking illumination.',
  },
  {
    id: 'lurker',
    name: 'THE LURKER',
    role: 'Ambush Mimic · S03+',
    thumb: './assets/jumpscare_lurker.webp',
    counter: 'Disguised as floor debris until triggered. Circle wide while sneaking or break chase with EMP.',
  },
  {
    id: 'warden',
    name: 'THE WARDEN',
    role: 'Apex Boss · S04 / S08+',
    thumb: './assets/jumpscare_warden.webp',
    counter: 'Locks the Extraction Lift until a Containment Pylon is charged and discharged against it (6.5s stun).',
  },
];

const RELIC_RARITY_META = {
  omega_blackbox: { label: 'LEGENDARY', key: 'legendary' },
  null_prism: { label: 'EPIC', key: 'epic' },
  cryo_resonator: { label: 'EPIC', key: 'epic' },
  warden_cipher: { label: 'APEX', key: 'apex' },
  aegis_prototype: { label: 'EPIC', key: 'epic' },
  site09_ledger: { label: 'LEGENDARY', key: 'legendary' },
};

function makeImg(src, alt, cls) {
  const img = document.createElement('img');
  img.src = src;
  img.alt = alt;
  img.className = cls;
  img.draggable = false;
  img.referrerPolicy = 'no-referrer';
  return img;
}

export function createSafeRoomManager({
  els,
  audio,
  createEl,
  getSave,
  hideAllOverlays,
  openArmory,
  returnToLobby,
  showToast,
  onCustomizationChanged,
}) {
  let activeTab = 'vault';
  let returnTarget = 'title';
  let previewRafId = null;
  let previewStartTs = 0;
  let lastPreviewDrawTs = 0;

  function stopPreview() {
    if (previewRafId !== null) {
      cancelAnimationFrame(previewRafId);
      previewRafId = null;
    }
  }

  function drawCustomizationPreview(nowTs) {
    const canvas = els.safeRoomPreviewCanvas;
    if (!canvas || els.safeRoomOverlay.classList.contains('hidden') || activeTab !== 'customize') {
      previewRafId = null;
      return;
    }
    if (lastPreviewDrawTs && nowTs - lastPreviewDrawTs < 48) {
      previewRafId = requestAnimationFrame(drawCustomizationPreview);
      return;
    }
    lastPreviewDrawTs = nowTs;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      previewRafId = null;
      return;
    }
    const save = getSave();
    const visuals = getCustomizationVisuals(save.customization);
    const suitId = save.equippedSuit || 'scavenger';
    const w = canvas.width;
    const h = canvas.height;
    const t = (nowTs - previewStartTs) / 1000;

    // Dark industrial safe-room inspection bay background
    ctx.fillStyle = '#070b12';
    ctx.fillRect(0, 0, w, h);

    // Subtle concrete floor grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.09)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx <= w; gx += 32) {
      ctx.beginPath();
      ctx.moveTo(gx + 0.5, 0);
      ctx.lineTo(gx + 0.5, h);
      ctx.stroke();
    }
    for (let gy = 0; gy <= h; gy += 32) {
      ctx.beginPath();
      ctx.moveTo(0, gy + 0.5);
      ctx.lineTo(w, gy + 0.5);
      ctx.stroke();
    }

    const cx = Math.round(w * 0.36);
    const cy = Math.round(h * 0.54);

    // Extraction FX preview rings around operator bay
    const ringColor = visuals.extractFx.ringColor || '#4ade80';
    const partColor = visuals.extractFx.particleColor || '#86efac';
    const pulse = (t * 0.85) % 1;
    ctx.save();
    ctx.strokeStyle = ringColor;
    ctx.globalAlpha = 0.24 + 0.14 * Math.sin(t * 3.1);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, 42, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = (1 - pulse) * 0.52;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, 24 + pulse * 44, 0, Math.PI * 2);
    ctx.stroke();

    // Rising extraction spark particles
    ctx.fillStyle = partColor;
    for (let i = 0; i < 6; i++) {
      const pPhase = (t * 0.7 + i * 0.17) % 1;
      const ang = i * 1.05 + t * 0.6;
      const rad = 28 + Math.sin(t * 2 + i) * 6;
      const px = cx + Math.cos(ang) * rad;
      const py = cy + Math.sin(ang) * (rad * 0.65) - pPhase * 22;
      ctx.globalAlpha = (1 - pPhase) * 0.75;
      ctx.fillRect(px - 1.5, py - 1.5, 3, 3);
    }
    ctx.restore();

    // Sweeping Flashlight Beam Skin cone
    const aimAngle = Math.sin(t * 1.15) * 0.28;
    const beamLen = 190;
    const halfFov = 0.36;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(aimAngle);

    const grad = ctx.createRadialGradient(8, 0, 4, 8, 0, beamLen);
    grad.addColorStop(0, visuals.beam.innerRgba);
    grad.addColorStop(0.55, visuals.beam.midRgba);
    grad.addColorStop(1, visuals.beam.outerRgba);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.arc(6, 0, beamLen, -halfFov, halfFov);
    ctx.closePath();
    ctx.fill();

    // Inner concentrated beam shaft
    ctx.fillStyle = visuals.beam.shaftRgba;
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.arc(6, 0, beamLen * 0.72, -halfFov * 0.45, halfFov * 0.45);
    ctx.closePath();
    ctx.fill();

    // Floating illuminated dust motes inside beam
    ctx.fillStyle = visuals.beam.dustColor;
    for (let i = 0; i < 8; i++) {
      const dist = 34 + ((i * 23 + t * 14) % 128);
      const spread = Math.sin(t * 1.4 + i * 2.1) * (dist * 0.24);
      ctx.globalAlpha = 0.3 + 0.35 * Math.abs(Math.sin(t * 2.2 + i));
      ctx.beginPath();
      ctx.arc(dist, spread, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Operator Ground Shadow
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 23, 18, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Suit Rig Trim Ring
    if (visuals.suit.trimColor) {
      ctx.save();
      ctx.strokeStyle = visuals.suit.trimColor;
      ctx.globalAlpha = visuals.suit.color ? 0.72 : 0.35;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy + 4, 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Draw Active Operator Sprite (first idle frame from sprite sheet, fallback to clean silhouette)
    const sheet = assets.playerSuits[suitId] || assets.sheets.player;
    ctx.save();
    if (sheet && sheet.complete && sheet.naturalWidth > 0) {
      const cols = 8;
      const rows = 4;
      const fw = Math.floor(sheet.naturalWidth / cols);
      const fh = Math.floor(sheet.naturalHeight / rows);
      const bob = Math.sin(t * 2.8) * 1.5;
      const drawW = 54;
      const drawH = 54;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sheet, 0, 0, fw, fh, cx - drawW / 2, cy - drawH / 2 - 4 + bob, drawW, drawH);

      if (visuals.suit.color) {
        ctx.globalCompositeOperation = 'source-atop';
        ctx.fillStyle = visuals.suit.color;
        ctx.fillRect(cx - drawW / 2, cy - drawH / 2 - 4 + bob, drawW, drawH);
      }
    } else {
      ctx.fillStyle = visuals.suit.trimColor || '#f59e0b';
      ctx.beginPath();
      ctx.arc(cx, cy, 16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Helmet Visor Optic Glint + Headlamp Glow
    ctx.save();
    const visorX = cx + Math.cos(aimAngle) * 11;
    const visorY = cy - 11 + Math.sin(aimAngle) * 3;
    const vGrad = ctx.createRadialGradient(visorX, visorY, 1, visorX, visorY, 13);
    vGrad.addColorStop(0, visuals.visor.core);
    vGrad.addColorStop(0.45, visuals.visor.glow);
    vGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = vGrad;
    ctx.beginPath();
    ctx.arc(visorX, visorY, 13, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = visuals.visor.core;
    ctx.beginPath();
    ctx.arc(visorX, visorY, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Minimal corner scale telemetry
    ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
    ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('LIVE RIG PREVIEW', 10, 16);
    ctx.fillStyle = visuals.beam.previewHex || '#fde68a';
    ctx.fillText(visuals.beam.name.toUpperCase(), 10, h - 10);

    previewRafId = requestAnimationFrame(drawCustomizationPreview);
  }

  function startPreview() {
    stopPreview();
    const save = getSave();
    loadOperatorSuitAsset(save.equippedSuit || 'scavenger');
    previewStartTs = performance.now();
    lastPreviewDrawTs = 0;
    previewRafId = requestAnimationFrame(drawCustomizationPreview);
  }

  // =========================================================================
  // TAB 1: RELIC AUGMENTS VAULT (Painted Relic Art + Physical Socket Bay)
  // =========================================================================
  function renderVaultTab(save) {
    const recovered = save.recoveredRelics || {};
    const attuned = save.attunedRelics || {};
    const equipped = Array.isArray(save.equippedRelics) ? save.equippedRelics : [];
    const maxSlots = getMaxEquippedRelics(save.threatTierUnlocked || 1);

    if (els.relicAugmentSlotsBar) {
      els.relicAugmentSlotsBar.replaceChildren();
      const head = createEl('div', 'bay-panel-head');
      const titleGrp = createEl('div', 'sr-sockets-title-group');
      titleGrp.append(
        createEl('span', 'arm-kicker', 'ACTIVE RIG AUGMENT SOCKETS'),
        createEl('strong', 'bay-panel-title', `${equipped.length} / ${maxSlots} Sockets Equipped`)
      );
      const hint = createEl(
        'span',
        'armory-section-meta',
        maxSlots >= 2
          ? 'Threat Tier II+ Unlocked: 2 Relic Augments active simultaneously on every shift.'
          : 'Attune recovered Relics with Scrap & Cores. Ascend to Threat Tier II to unlock Socket 02.'
      );
      head.append(titleGrp, hint);

      const socketsRow = createEl('div', 'sr-sockets-grid');
      for (let i = 0; i < 2; i++) {
        const isLockedSlot = i >= maxSlots;
        const rid = !isLockedSlot ? equipped[i] : null;
        const relicMeta = rid ? RARE_RELIC_CATALOG.find((r) => r.id === rid) : null;
        const augDef = rid ? RELIC_AUGMENT_DEFS[rid] : null;

        if (isLockedSlot) {
          const lockedSlot = createEl('div', 'sr-socket-card is-locked');
          lockedSlot.append(
            createIconEl('lock', 'sr-socket-ico'),
            (() => {
              const info = createEl('div', 'sr-socket-info');
              info.append(
                createEl('span', 'arm-kicker', `SOCKET 0${i + 1} · LOCKED`),
                createEl('strong', '', 'Ascend to Threat Tier II'),
                createEl('small', '', 'Unlocks a 2nd simultaneous Relic Augment slot')
              );
              return info;
            })()
          );
          socketsRow.appendChild(lockedSlot);
        } else if (rid && relicMeta && augDef) {
          const filledSlot = document.createElement('button');
          filledSlot.type = 'button';
          filledSlot.className = 'sr-socket-card is-filled';
          filledSlot.style.setProperty('--relic-accent', relicMeta.color);
          filledSlot.title = `Click to unequip ${relicMeta.name}`;
          filledSlot.append(
            makeImg(RELIC_ART_MAP[rid], relicMeta.name, 'sr-socket-thumb'),
            (() => {
              const info = createEl('div', 'sr-socket-info');
              info.append(
                createEl('span', 'arm-kicker', `SOCKET 0${i + 1} · ACTIVE`),
                createEl('strong', '', relicMeta.name),
                createEl('small', '', `${augDef.perkTitle} — Tap to Unequip`)
              );
              return info;
            })()
          );
          filledSlot.addEventListener('click', () => {
            audio.unlock();
            const res = tryToggleEquipRelic(save, rid);
            if (!res.ok) return;
            writeSave(save);
            audio.playClick(false);
            showToast(`Unequipped ${relicMeta.name}.`, 1.8);
            renderSafeRoom();
          });
          socketsRow.appendChild(filledSlot);
        } else {
          const emptySlot = createEl('div', 'sr-socket-card is-empty');
          emptySlot.append(
            createEl('span', 'sr-socket-num', `0${i + 1}`),
            (() => {
              const info = createEl('div', 'sr-socket-info');
              info.append(
                createEl('span', 'arm-kicker', `SOCKET 0${i + 1} · OPEN`),
                createEl('strong', '', 'Empty Augment Socket'),
                createEl('small', '', 'Equip any attuned Relic below to activate its passive')
              );
              return info;
            })()
          );
          socketsRow.appendChild(emptySlot);
        }
      }

      els.relicAugmentSlotsBar.append(head, socketsRow);
    }

    const grid = els.safeVaultGrid;
    if (!grid) return;
    grid.replaceChildren();

    RARE_RELIC_CATALOG.forEach((relic, idx) => {
      const count = recovered[relic.id] || 0;
      const found = count > 0;
      const isAttuned = Boolean(attuned[relic.id]);
      const isEquipped = equipped.includes(relic.id);
      const aug = RELIC_AUGMENT_DEFS[relic.id];
      const rarity = RELIC_RARITY_META[relic.id] || { label: 'EPIC', key: 'epic' };
      const code = `RELIC-0${idx + 1}`;

      const card = createEl(
        'article',
        `sr-relic-card rarity-${rarity.key}${found ? '' : ' is-concealed'}${isEquipped ? ' is-equipped' : ''}`
      );
      card.style.setProperty('--relic-accent', relic.color);

      // Painted Relic Art Stage
      const artStage = createEl('div', 'sr-relic-art-stage');
      const artImg = makeImg(
        RELIC_ART_MAP[relic.id],
        found ? relic.name : 'Unrecovered Relic Silhouette',
        `sr-relic-art-img${found ? '' : ' is-masked'}`
      );
      const rarBadge = createEl('span', `arm-card-rarity arm-rarity-text is-${rarity.key}`, rarity.label);
      const stateBadge = createEl(
        'span',
        `arm-card-tier${isEquipped ? ' is-live' : ''}`,
        !found ? 'UNRECOVERED' : isEquipped ? 'EQUIPPED' : isAttuned ? 'ATTUNED' : `×${count} FOUND`
      );
      artStage.append(artImg, rarBadge, stateBadge);
      if (!found) {
        const lockOverlay = createEl('span', 'sr-relic-lock-mark');
        lockOverlay.appendChild(createIconEl('lock'));
        artStage.appendChild(lockOverlay);
      }

      const body = createEl('div', 'sr-relic-body');
      body.append(
        createEl(
          'span',
          'arm-kicker',
          found ? `${code} · ${relic.sectorHint} · ×${count}` : `${code} · ${relic.sectorHint} · EST. $${relic.value}+`
        ),
        createEl('strong', 'arm-card-title', found ? relic.name : 'Unrecovered Artifact'),
        createEl(
          'p',
          'arm-card-desc',
          found
            ? relic.lore
            : 'Breach cracked secret bulkheads or complete deep prototype objectives and extract safely to log this artifact.'
        )
      );

      if (aug) {
        const augBox = createEl('div', `sr-augment-callout${isEquipped ? ' is-active' : ''}`);
        augBox.append(
          createEl('span', 'arm-kicker', 'PASSIVE AUGMENT'),
          createEl('strong', '', aug.perkTitle),
          createEl('small', '', aug.perkDesc)
        );
        body.appendChild(augBox);

        const foot = createEl('div', 'sr-relic-foot');
        if (found && !isAttuned) {
          const costLine = createEl('div', 'sr-relic-cost-line');
          costLine.append(
            createEl('span', 'arm-kicker', 'ATTUNE COST'),
            createTriCostRow(0, aug.attuneScrap, aug.attuneCores, 'is-compact')
          );
          foot.appendChild(costLine);
        }

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'arm-card-cta';
        if (!found) {
          btn.append(createIconEl('lock', 'arm-btn-ico'), document.createTextNode('Recover Relic to Attune'));
          btn.disabled = true;
        } else if (!isAttuned) {
          const scrapShort = Math.max(0, aug.attuneScrap - (save.salvageScrap || 0));
          const coreShort = Math.max(0, aug.attuneCores - (save.relicCores || 0));
          btn.classList.add('is-core');
          if (scrapShort > 0 || coreShort > 0) {
            const parts = [];
            if (scrapShort > 0) parts.push(`${scrapShort} Scrap`);
            if (coreShort > 0) parts.push(`${coreShort} Cores`);
            btn.textContent = `Need ${parts.join(' · ')}`;
            btn.disabled = true;
          } else {
            btn.textContent = 'Attune Relic Augment';
            btn.addEventListener('click', () => {
              audio.unlock();
              const res = tryAttuneRelic(save, relic.id);
              if (!res.ok) return;
              writeSave(save);
              audio.playExtractSuccess();
              showToast(`${relic.name} Attuned${res.autoEquipped ? ' & Equipped!' : '!'}`, 2.8);
              renderSafeRoom();
            });
          }
        } else if (isEquipped) {
          btn.classList.add('is-pack');
          btn.append(createIconEl('check', 'arm-btn-ico'), document.createTextNode('Equipped — Tap to Unequip'));
          btn.addEventListener('click', () => {
            audio.unlock();
            const res = tryToggleEquipRelic(save, relic.id);
            if (!res.ok) return;
            writeSave(save);
            audio.playClick(false);
            showToast(`Unequipped ${relic.name}.`, 1.8);
            renderSafeRoom();
          });
        } else if (equipped.length >= maxSlots) {
          btn.textContent = `Augment Sockets Full (${equipped.length}/${maxSlots})`;
          btn.disabled = true;
        } else {
          btn.textContent = 'Equip Augment';
          btn.addEventListener('click', () => {
            audio.unlock();
            const res = tryToggleEquipRelic(save, relic.id);
            if (!res.ok) return;
            writeSave(save);
            audio.playPickup(false);
            showToast(`Equipped Relic Augment: ${aug.perkTitle}!`, 2.4);
            renderSafeRoom();
          });
        }

        foot.appendChild(btn);
        body.appendChild(foot);
      }

      card.append(artStage, body);
      grid.appendChild(card);
    });
  }

  // =========================================================================
  // TAB 2: INTEL DESK (Decrypted Field Dossiers & Story Clearances)
  // =========================================================================
  function renderIntelTab(save) {
    const grid = els.safeIntelGrid;
    if (grid) {
      grid.replaceChildren();
      const collected = save.recoveredDocuments || {};
      for (const doc of HIDDEN_DOCUMENT_CATALOG) {
        const found = Boolean(collected[doc.id]);
        const card = createEl('article', `sr-intel-card${found ? ' is-decrypted' : ' is-concealed'}`);
        const head = createEl('div', 'sr-intel-head');
        head.append(
          createEl('span', `arm-rarity-text ${found ? 'is-legendary' : 'is-common'}`, doc.code),
          createEl(
            'span',
            'sr-intel-status',
            found ? `DECRYPTED · +$${doc.cashBonus}` : `${doc.sectorHint} · +$${doc.cashBonus}`
          )
        );
        card.append(
          head,
          createEl('strong', 'arm-card-title', found ? doc.title : '[SIGNAL ENCRYPTED]'),
          createEl(
            'p',
            'arm-card-desc',
            found
              ? doc.excerpt
              : 'Scan glowing amber field folders inside sector rooms to decrypt this Site-09 dossier.'
          )
        );
        grid.appendChild(card);
      }
    }

    if (els.safeStoryStrip) {
      els.safeStoryStrip.replaceChildren();
      const cleared = save.clearedSectors || {};
      for (const ch of STORY_CHAPTER_DEFS) {
        const unlocked = Boolean(cleared[String(ch.reqSector)] || (save.bestSector || 1) > ch.reqSector);
        const item = createEl('div', `sr-story-card${unlocked ? ' is-unlocked' : ''}`);
        item.append(
          createEl('span', 'arm-kicker', `${ch.code} · SECTOR 0${ch.reqSector}`),
          createEl('strong', '', unlocked ? ch.title : 'Clear Sector to Decrypt')
        );
        els.safeStoryStrip.appendChild(item);
      }
    }
  }

  // =========================================================================
  // TAB 3: SPECIMEN WALL (Rare Anomalies & Standard Bestiary)
  // =========================================================================
  function renderSpecimensTab(save) {
    if (els.safeAnomaliesGrid) {
      els.safeAnomaliesGrid.replaceChildren();
      const enc = save.rareEncounters || {};
      for (const variant of RARE_VARIANT_LIST) {
        const rec = enc[variant.variantId] || { seen: 0, survived: 0 };
        const discovered = rec.seen > 0;
        const card = createEl('article', `sr-anomaly-card${discovered ? ' is-logged' : ' is-concealed'}`);
        card.style.setProperty('--anom-accent', discovered ? variant.tint : '#475569');

        const head = createEl('div', 'sr-intel-head');
        head.append(
          createEl('span', 'arm-kicker', `${variant.baseType.toUpperCase()} MUTATION`),
          createEl(
            'span',
            'sr-intel-status',
            discovered ? `SEEN ${rec.seen} · SURVIVED ${rec.survived}` : `BOUNTY +$${variant.bounty}`
          )
        );
        card.append(
          head,
          createEl('strong', 'arm-card-title', discovered ? variant.name : `Unlogged ${variant.baseType} Strain`),
          createEl(
            'p',
            'arm-card-desc',
            discovered
              ? `${variant.desc} Survival Bounty: +$${variant.bounty}.`
              : 'Unusual mutated specimen spotted in deeper shifts. Encounter and extract to bank its anomaly bounty.'
          )
        );
        els.safeAnomaliesGrid.appendChild(card);
      }
    }

    if (els.safeBestiaryGrid) {
      els.safeBestiaryGrid.replaceChildren();
      for (const s of STANDARD_SPECIMENS) {
        const rec = save.bestiary?.[s.id] || { seen: 0, deaths: 0 };
        const card = createEl('article', 'sr-specimen-card');
        card.append(
          makeImg(s.thumb, s.name, 'sr-specimen-thumb'),
          (() => {
            const body = createEl('div', 'sr-specimen-body');
            body.append(
              createEl('span', 'arm-kicker', `${s.role} · SEEN ${rec.seen} · KIA ${rec.deaths}`),
              createEl('strong', 'arm-card-title', s.name),
              createEl('p', 'arm-card-desc', s.counter)
            );
            return body;
          })()
        );
        els.safeBestiaryGrid.appendChild(card);
      }
    }
  }

  // =========================================================================
  // TAB 4: RIG SKINS & CUSTOMIZATION (Live Canvas Preview + Tiered Cosmetics)
  // =========================================================================
  function renderCustomizeTab(save) {
    const visuals = getCustomizationVisuals(save.customization);
    const activeOp = SUIT_DEFS.find((s) => s.id === save.equippedSuit) || SUIT_DEFS[0];

    if (els.safePreviewSummary) {
      els.safePreviewSummary.textContent =
        `${activeOp.codename} · ${visuals.suit.name} · ${visuals.visor.name} · ${visuals.beam.name} · ${visuals.extractFx.name}`;
    }

    const container = els.safeCustomizeControls;
    if (!container) return;
    container.replaceChildren();

    for (const [catKey, cat] of Object.entries(CUSTOMIZATION_CATEGORIES)) {
      const block = createEl('section', 'armory-catalog-block');
      const head = createEl('div', 'armory-section-head');
      head.appendChild(createEl('h3', 'armory-section-title', cat.label));
      const optGrid = createEl('div', 'sr-cosmetic-grid');

      for (const def of cat.defs) {
        const unlocked = isCustomizationUnlocked(save, catKey, def.id);
        const equipped = save.customization?.[catKey] === def.id;
        const swatchHex = def.previewHex || def.badgeHex || def.trimColor || '#94a3b8';

        const card = createEl(
          'article',
          `sr-cosmetic-card${equipped ? ' is-equipped' : unlocked ? '' : ' is-locked'}`
        );
        card.style.setProperty('--cos-accent', swatchHex);

        const top = createEl('div', 'sr-cosmetic-top');
        const swatch = createEl('span', 'sr-cosmetic-swatch');
        swatch.style.backgroundColor = swatchHex;
        top.append(swatch, createEl('strong', 'sr-cosmetic-name', def.name));

        const desc = createEl('p', 'arm-card-desc', def.desc);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'arm-card-cta';

        if (equipped) {
          btn.classList.add('is-pack');
          btn.append(createIconEl('check', 'arm-btn-ico'), document.createTextNode('Equipped'));
          btn.disabled = true;
        } else if (unlocked) {
          btn.textContent = 'Equip Skin';
          btn.addEventListener('click', () => {
            audio.unlock();
            equipCustomization(save, catKey, def.id);
            writeSave(save);
            audio.playPickup(false);
            showToast(`Equipped ${def.name}`, 1.8);
            if (onCustomizationChanged) onCustomizationChanged(save);
            renderSafeRoom();
          });
        } else {
          const needCash = Math.max(0, (def.cost || 0) - (save.bankedCash || 0));
          const needCores = Math.max(0, (def.coreCost || 0) - (save.relicCores || 0));
          if (def.coreCost > 0) btn.classList.add('is-core');
          btn.append(
            document.createTextNode(needCash > 0 || needCores > 0 ? 'Locked · ' : 'Unlock '),
            createTriCostRow(def.cost || 0, 0, def.coreCost || 0, 'is-compact')
          );
          btn.disabled = needCash > 0 || needCores > 0;
          btn.addEventListener('click', () => {
            audio.unlock();
            const res = tryUnlockCustomization(save, catKey, def.id);
            if (!res.ok) return;
            writeSave(save);
            audio.playPurchase();
            showToast(`Unlocked & equipped ${def.name}!`, 2.2);
            if (onCustomizationChanged) onCustomizationChanged(save);
            renderSafeRoom();
          });
        }

        card.append(top, desc, btn);
        optGrid.appendChild(card);
      }

      block.append(head, optGrid);
      container.appendChild(block);
    }
  }

  function switchSafeRoomTab(tab) {
    activeTab = tab;
    const tabs = [
      ['vault', els.tabSafeVault, els.safeVaultPane],
      ['intel', els.tabSafeIntel, els.safeIntelPane],
      ['specimens', els.tabSafeSpecimens, els.safeSpecimensPane],
      ['customize', els.tabSafeCustomize, els.safeCustomizePane],
    ];
    for (const [key, btn, pane] of tabs) {
      const isActive = key === tab;
      if (btn) {
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
      }
      if (pane) pane.classList.toggle('hidden', !isActive);
    }
    if (els.safeRoomScrollBody) els.safeRoomScrollBody.scrollTop = 0;

    if (tab === 'customize' && !els.safeRoomOverlay.classList.contains('hidden')) {
      startPreview();
    } else {
      stopPreview();
    }
  }

  function renderSafeRoom() {
    const save = getSave();
    if (els.safeRoomBank) els.safeRoomBank.textContent = `$${(save.bankedCash || 0).toLocaleString('en-US')}`;
    if (els.safeRoomScrap) els.safeRoomScrap.textContent = `${(save.salvageScrap || 0).toLocaleString('en-US')}`;
    if (els.safeRoomCores) els.safeRoomCores.textContent = `${(save.relicCores || 0).toLocaleString('en-US')}`;

    const relicFound = RARE_RELIC_CATALOG.filter((r) => (save.recoveredRelics?.[r.id] || 0) > 0).length;
    const docFound = HIDDEN_DOCUMENT_CATALOG.filter((d) => Boolean(save.recoveredDocuments?.[d.id])).length;
    const rareSeen = RARE_VARIANT_LIST.filter((v) => (save.rareEncounters?.[v.variantId]?.seen || 0) > 0).length;
    const objDone = save.stats?.objectivesCompleted || 0;
    const secretsFound = save.stats?.secretsFound || 0;
    const pylonsUsed = save.stats?.bossPylonsUsed || 0;

    if (els.safeRoomSubtitle) {
      els.safeRoomSubtitle.textContent =
        `Relics ${relicFound}/${RARE_RELIC_CATALOG.length} · Field Docs ${docFound}/${HIDDEN_DOCUMENT_CATALOG.length} · Anomalies ${rareSeen}/${RARE_VARIANT_LIST.length} · Objectives ${objDone} · Secrets ${secretsFound} · Pylons ${pylonsUsed}`;
    }

    renderVaultTab(save);
    renderIntelTab(save);
    renderSpecimensTab(save);
    renderCustomizeTab(save);
    switchSafeRoomTab(activeTab);
  }

  function openSafeRoom(from = 'title', initialTab = null) {
    returnTarget = from;
    if (initialTab) activeTab = initialTab;
    hideAllOverlays();
    els.safeRoomOverlay.classList.remove('hidden');
    renderSafeRoom();
  }

  function closeSafeRoom() {
    stopPreview();
    els.safeRoomOverlay.classList.add('hidden');
    if (returnTarget === 'shop' && openArmory) {
      openArmory();
    } else if (returnToLobby) {
      returnToLobby();
    }
  }

  return {
    openSafeRoom,
    closeSafeRoom,
    switchSafeRoomTab,
    renderSafeRoom,
    stopPreview,
  };
}
