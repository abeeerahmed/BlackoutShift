import { assets, loadOperatorSuitAsset } from './assets.js';
import {
  CUSTOMIZATION_CATEGORIES,
  equipCustomization,
  getCustomizationVisuals,
  isCustomizationUnlocked,
  tryUnlockCustomization,
} from './customization.js';
import {
  HIDDEN_DOCUMENT_CATALOG,
  RARE_RELIC_CATALOG,
  RARE_VARIANT_LIST,
} from './secretsEncounters.js';
import { STORY_CHAPTER_DEFS, SUIT_DEFS, writeSave } from './upgrades.js';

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

  function renderVaultTab(save) {
    const grid = els.safeVaultGrid;
    if (!grid) return;
    grid.replaceChildren();
    const recovered = save.recoveredRelics || {};

    RARE_RELIC_CATALOG.forEach((relic, idx) => {
      const count = recovered[relic.id] || 0;
      const found = count > 0;
      const code = `RELIC-0${idx + 1}`;
      const card = createEl('article', `saferoom-card${found ? '' : ' is-concealed'}`);

      const head = createEl('div', 'saferoom-card-head');
      const swatch = createEl('span', 'saferoom-swatch');
      swatch.style.backgroundColor = found ? relic.color : '#334155';
      if (found) swatch.style.boxShadow = `0 0 10px ${relic.color}66`;

      const titleWrap = createEl('div', 'saferoom-card-titlewrap');
      titleWrap.append(
        createEl('strong', 'saferoom-card-title', found ? `${code} — ${relic.name}` : `${code} — UNRECOVERED SPECIMEN`),
        createEl(
          'div',
          'saferoom-meta-line',
          found
            ? `RECOVERED x${count} · BASE $${relic.value} · ${relic.sectorHint}`
            : `LOCATE IN: ${relic.sectorHint} · EST. $${relic.value}+`
        )
      );
      head.append(swatch, titleWrap);

      const desc = createEl(
        'p',
        'saferoom-card-desc',
        found
          ? relic.lore
          : 'Breach cracked secret bulkheads or complete deep prototype runs and extract safely to log this artifact.'
      );
      card.append(head, desc);
      grid.appendChild(card);
    });
  }

  function renderIntelTab(save) {
    const grid = els.safeIntelGrid;
    if (grid) {
      grid.replaceChildren();
      const collected = save.recoveredDocuments || {};
      for (const doc of HIDDEN_DOCUMENT_CATALOG) {
        const found = Boolean(collected[doc.id]);
        const card = createEl('article', `saferoom-card${found ? '' : ' is-concealed'}`);
        const head = createEl('div', 'saferoom-card-head');
        const titleWrap = createEl('div', 'saferoom-card-titlewrap');
        titleWrap.append(
          createEl('strong', 'saferoom-card-title', found ? `${doc.code} — ${doc.title}` : `${doc.code} — [SIGNAL ENCRYPTED]`),
          createEl(
            'div',
            'saferoom-meta-line',
            found ? `DECRYPTED · FIELD BONUS +$${doc.cashBonus} · ${doc.sectorHint}` : `FOUND IN ${doc.sectorHint} · +$${doc.cashBonus} BONUS`
          )
        );
        head.appendChild(titleWrap);
        const desc = createEl(
          'p',
          'saferoom-card-desc',
          found
            ? doc.excerpt
            : 'Scan glowing amber field folders inside sector rooms to decrypt this Site-09 dossier.'
        );
        card.append(head, desc);
        grid.appendChild(card);
      }
    }

    if (els.safeStoryStrip) {
      els.safeStoryStrip.replaceChildren();
      const cleared = save.clearedSectors || {};
      for (const ch of STORY_CHAPTER_DEFS) {
        const unlocked = Boolean(cleared[String(ch.reqSector)] || (save.bestSector || 1) > ch.reqSector);
        const item = createEl('div', `saferoom-story-chip${unlocked ? ' is-unlocked' : ''}`);
        item.append(
          createEl('strong', '', `${ch.code} · S0${ch.reqSector}`),
          createEl('span', '', unlocked ? ch.title : 'LOCKED')
        );
        els.safeStoryStrip.appendChild(item);
      }
    }
  }

  function renderSpecimensTab(save) {
    if (els.safeAnomaliesGrid) {
      els.safeAnomaliesGrid.replaceChildren();
      const enc = save.rareEncounters || {};
      for (const variant of RARE_VARIANT_LIST) {
        const rec = enc[variant.variantId] || { seen: 0, survived: 0 };
        const discovered = rec.seen > 0;
        const card = createEl('article', `saferoom-card${discovered ? '' : ' is-concealed'}`);
        const head = createEl('div', 'saferoom-card-head');
        const swatch = createEl('span', 'saferoom-swatch');
        swatch.style.backgroundColor = discovered ? variant.tint : '#334155';
        if (discovered) swatch.style.boxShadow = `0 0 10px ${variant.tint}77`;

        const titleWrap = createEl('div', 'saferoom-card-titlewrap');
        titleWrap.append(
          createEl('strong', 'saferoom-card-title', discovered ? variant.name : `UNLOGGED ${variant.baseType.toUpperCase()} MUTATION`),
          createEl(
            'div',
            'saferoom-meta-line',
            discovered
              ? `SEEN ${rec.seen} · SURVIVED ${rec.survived} · BOUNTY +$${variant.bounty}`
              : `SURVIVAL BOUNTY +$${variant.bounty} · RARE SECTOR SPAWN`
          )
        );
        head.append(swatch, titleWrap);
        card.append(
          head,
          createEl(
            'p',
            'saferoom-card-desc',
            discovered
              ? variant.desc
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
        const card = createEl('div', 'codex-card');
        const img = createEl('img', 'codex-thumb');
        img.src = s.thumb;
        img.alt = s.name;
        const body = createEl('div', 'codex-body');
        body.append(
          createEl('div', 'codex-title', s.name),
          createEl('div', 'codex-meta', `${s.role} · SEEN ${rec.seen} · KIA ${rec.deaths}`),
          createEl('p', 'upgrade-desc', s.counter)
        );
        card.append(img, body);
        els.safeBestiaryGrid.appendChild(card);
      }
    }
  }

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
      const block = createEl('div', 'saferoom-cat-block');
      block.appendChild(createEl('h3', 'section-lbl', cat.label));
      const optGrid = createEl('div', 'saferoom-opt-grid');

      for (const def of cat.defs) {
        const unlocked = isCustomizationUnlocked(save, catKey, def.id);
        const equipped = save.customization?.[catKey] === def.id;
        const card = createEl(
          'div',
          `saferoom-opt-card${equipped ? ' equipped' : unlocked ? '' : ' locked'}`
        );

        const top = createEl('div', 'saferoom-opt-top');
        const swatch = createEl('span', 'saferoom-swatch-sm');
        swatch.style.backgroundColor = def.previewHex || def.badgeHex || def.trimColor || '#94a3b8';
        top.append(swatch, createEl('strong', 'saferoom-opt-name', def.name));

        const desc = createEl('p', 'saferoom-opt-desc', def.desc);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'upgrade-btn saferoom-opt-btn';

        if (equipped) {
          btn.textContent = 'EQUIPPED ✓';
          btn.disabled = true;
        } else if (unlocked) {
          btn.textContent = 'EQUIP';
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
          const costParts = [];
          if (def.cost > 0) costParts.push(`$${def.cost}`);
          if (def.coreCost > 0) costParts.push(`${def.coreCost}◆`);
          const costLabel = costParts.join(' + ');
          btn.textContent =
            needCash > 0 || needCores > 0
              ? `LOCKED (${costLabel})`
              : `UNLOCK ${costLabel}`;
          btn.disabled = needCash > 0 || needCores > 0;
          if (def.coreCost > 0) btn.classList.add('btn-core');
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

      block.appendChild(optGrid);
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
    if (els.safeRoomBank) els.safeRoomBank.textContent = `$${save.bankedCash || 0}`;
    if (els.safeRoomCores) els.safeRoomCores.textContent = `${save.relicCores || 0}◆`;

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
