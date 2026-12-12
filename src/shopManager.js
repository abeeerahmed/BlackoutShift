import {
  CONSUMABLE_CATEGORY_META,
  GADGET_ART_MAP,
  MARKET_ART_MAP,
  OPERATOR_THEME_META,
  RIG_ART_MAP,
  createCurrencyChip,
  createIconEl,
  createTriCostRow,
} from './armoryIcons.js';
import { renderTalentStudio } from './armoryTalentTree.js';
import { loadOperatorSuitAsset } from './assets.js';
import { CONTRACT_BY_ID, getBlackMarketOffers } from './blackMarket.js';
import { buildExtractionDebriefModel, computeCountUpValue } from './debriefJuice.js';
import { BELT_PRESET_DEFS, applyBeltPreset } from './gameplayCraft.js';
import { getOperatorPortraitUrl } from './tacticalPolish.js';
import {
  GADGET_BLUEPRINT_DEFS,
  OPERATOR_TALENT_TREES,
  STASH_MAX_PER_ITEM,
} from './progressionSystems.js';
import {
  BUNDLE_DEFS,
  CONSUMABLE_DEFS,
  SUIT_DEFS,
  UPGRADE_DEFS,
  getBeltCapacity,
  getBeltUsed,
  getBundleQuote,
  getOperatorLevelInfo,
  getSmartRestockPlan,
  getStashUsed,
  getUpgradePreview,
  getUpgradeRequirement,
  hasClearedSector,
  tryAcceptBountyContract,
  tryAutoPackBelt,
  tryBuyToStash,
  tryCraftBlueprint,
  tryDismantleFromStash,
  tryPackFromStash,
  tryPurchaseBlackMarketGear,
  tryPurchaseBlackMarketScrap,
  tryPurchaseBundle,
  tryPurchaseInsurance,
  tryPurchaseSuit,
  tryPurchaseUpgrade,
  tryRerollBlackMarket,
  trySellFromStash,
  trySmartRestockBelt,
  tryUnpackAllToStash,
  tryUnpackToStash,
  writeSave,
} from './upgrades.js';

function getRigRarity(lvl, isMasterworkNext) {
  if (lvl >= 5) return { label: 'APEX', key: 'apex' };
  if (lvl >= 4 || isMasterworkNext) return { label: 'MASTERWORK', key: 'legendary' };
  if (lvl === 3) return { label: 'EPIC', key: 'epic' };
  if (lvl === 2) return { label: 'RARE', key: 'rare' };
  if (lvl === 1) return { label: 'UNCOMMON', key: 'uncommon' };
  return { label: 'STANDARD', key: 'common' };
}

function formatShortfallText(cashShort = 0, scrapShort = 0, coreShort = 0) {
  const parts = [];
  if (cashShort > 0) parts.push(`$${cashShort}`);
  if (scrapShort > 0) parts.push(`${scrapShort} Scrap`);
  if (coreShort > 0) parts.push(`${coreShort} Cores`);
  return parts.length > 0 ? `Need ${parts.join(' · ')}` : '';
}

function makeImg(src, alt, cls) {
  const img = document.createElement('img');
  img.src = src;
  img.alt = alt;
  img.className = cls;
  img.draggable = false;
  img.referrerPolicy = 'no-referrer';
  return img;
}

export function createShopManager({
  els,
  audio,
  createEl,
  getSave,
  getCurrentSector,
  getLastReport,
  hideAllOverlays,
  setGameplayChromeVisible,
  showToast,
}) {
  let shopMode = 'PREP';
  let shopActiveTab = 'featured';
  let inspectedOpId = null;
  let talentOpId = null;
  let talentNodeKey = '1a';
  let rigsFilter = 'all'; // 'all' | 'rigs' | 'blueprints'
  let inspectedEquipment = { kind: 'rig', id: 'lens' };
  let marketSectionFilter = 'all'; // 'all' | 'black' | 'bundles' | 'gear'
  let gearCategoryFilter = 'all'; // 'all' | 'tactical' | 'stealth' | 'utility'
  let debriefAnimRaf = null;
  let lastAnimatedReportRef = null;

  function switchShopTab(tab) {
    const valid = ['featured', 'suits', 'talents', 'upgrades', 'gear'];
    shopActiveTab = valid.includes(tab) ? tab : 'featured';

    const tabPairs = [
      ['featured', els.tabShopFeatured, els.shopFeaturedPane],
      ['suits', els.tabShopSuits, els.shopSuitsPane],
      ['talents', els.tabShopTalents, els.shopTalentsPane],
      ['upgrades', els.tabShopUpgrades, els.shopUpgradesPane],
      ['gear', els.tabShopGear, els.shopGearPane],
    ];
    for (const [key, btn, pane] of tabPairs) {
      const isOn = key === shopActiveTab;
      if (btn) {
        btn.classList.toggle('active', isOn);
        btn.setAttribute('aria-selected', isOn ? 'true' : 'false');
      }
      if (pane) {
        pane.classList.toggle('hidden', !isOn);
      }
    }

    if (els.armoryDebriefStrip) {
      els.armoryDebriefStrip.classList.toggle('hidden', shopMode !== 'EXTRACTED' && shopActiveTab !== 'featured');
    }

    const stage = els.shopOverlay?.querySelector('.armory-stage');
    if (stage) stage.scrollTop = 0;
  }

  function computeRestockPlan() {
    const save = getSave();
    return getSmartRestockPlan(save);
  }

  function quickRestock() {
    const save = getSave();
    audio.unlock();
    const res = trySmartRestockBelt(save);
    if (!res.ok) {
      if (res.reason === 'insufficient_funds') {
        showToast(`Need $${res.shortfall} more Credits for Smart Restock.`, 2.0);
      }
      return;
    }
    writeSave(save);
    audio.playPurchase();
    const parts = [];
    if (res.packedFromStash > 0) parts.push(`${res.packedFromStash} from Stash ($0)`);
    if (res.boughtCount > 0) parts.push(`${res.boughtCount} bought at 20% off ($${res.cost})`);
    showToast(`Smart Restock: ${parts.join(' + ')}!`, 2.6);
    renderShop(shopMode, shopActiveTab);
  }

  function rerollMarket() {
    const save = getSave();
    audio.unlock();
    const res = tryRerollBlackMarket(save);
    if (!res.ok) return;
    writeSave(save);
    audio.playPurchase();
    showToast(`Black Market rotated fresh stock (-$${res.cost})!`, 2.4);
    renderShop(shopMode, shopActiveTab);
  }

  function createOpStatRow(iconName, label, val) {
    const pct = Math.min(100, Math.max(20, Math.round((val / 5) * 100)));
    const row = createEl('div', 'op-tact-stat');
    const top = createEl('div', 'op-tact-stat-head');
    const lblWrap = createEl('span', 'op-tact-stat-lbl');
    lblWrap.append(createIconEl(iconName, 'op-stat-ico'), document.createTextNode(label));
    top.append(lblWrap, createEl('strong', 'op-tact-stat-val', `${pct}%`));
    const track = createEl('div', 'arm-meter-track');
    const fill = createEl('div', 'arm-meter-fill');
    fill.style.width = `${pct}%`;
    track.appendChild(fill);
    row.append(top, track);
    return row;
  }

  // =========================================================================
  // TAB 1: MAIN ARMORY STOREFRONT (Featured Hero, Daily Deals, Bundles, Hubs)
  // =========================================================================
  function renderFeaturedStorefront(save, mode) {
    if (!els.armoryFeaturedRoot) return;
    els.armoryFeaturedRoot.replaceChildren();

    const offers = getBlackMarketOffers(save.blackMarket, save.inventory);

    // Pick Hero Spotlight: next unowned specialist operator (or top equipped operator if all 6 owned)
    const nextLockedOp = SUIT_DEFS.find((s) => !save.ownedSuits?.[s.id]);
    const spotlightOp =
      nextLockedOp || SUIT_DEFS.find((s) => s.id === save.equippedSuit) || SUIT_DEFS[SUIT_DEFS.length - 1];
    const spotTheme = OPERATOR_THEME_META[spotlightOp.id] || OPERATOR_THEME_META.specops;
    const spotOwned = Boolean(save.ownedSuits?.[spotlightOp.id]);
    const spotSectorOk = hasClearedSector(save, spotlightOp.reqClearedSector || 0);

    // 1. Cinematic Featured Hero Banner
    const hero = createEl('section', 'armory-hero-banner');
    hero.style.setProperty('--hero-accent', spotTheme.accent);
    const heroBg = createEl('div', 'armory-hero-bg');
    heroBg.style.backgroundImage = `url('${spotTheme.bg}')`;
    const heroScrim = createEl('div', 'armory-hero-scrim');

    const heroArtCol = createEl('div', 'armory-hero-art-col');
    heroArtCol.appendChild(makeImg(getOperatorPortraitUrl(spotlightOp.id), spotlightOp.codename, 'armory-hero-portrait'));

    const heroCopyCol = createEl('div', 'armory-hero-copy');
    const heroKicker = createEl('div', 'armory-hero-kicker');
    heroKicker.append(
      createEl('span', `arm-rarity-text is-${spotTheme.rarityKey}`, spotTheme.rarity),
      createEl('span', 'arm-dot-sep', '·'),
      createEl('span', '', spotOwned ? 'ACTIVE SPECIALIST SPOTLIGHT' : 'FEATURED OPERATOR RECRUITMENT')
    );

    const heroTitle = createEl('h3', 'armory-hero-title', `${spotlightOp.codename} — ${spotlightOp.name}`);
    const heroDesc = createEl('p', 'armory-hero-desc', `${spotTheme.tagline} ${spotlightOp.perk}.`);

    // Included Kit / Synergy strip on Hero Banner
    const kitStrip = createEl('div', 'armory-hero-kit');
    const previewItems = [
      { art: GADGET_ART_MAP.emp, label: 'EMP Charge' },
      { art: GADGET_ART_MAP.flare, label: 'Flare Stick' },
      { art: RIG_ART_MAP.exo, label: 'Exo-Frame' },
      { art: RIG_ART_MAP.sonar, label: 'Tactical Sonar' },
    ];
    for (const item of previewItems) {
      const slot = createEl('div', 'armory-hero-kit-slot');
      slot.title = item.label;
      slot.appendChild(makeImg(item.art, item.label, 'armory-hero-kit-img'));
      kitStrip.appendChild(slot);
    }

    const heroActions = createEl('div', 'armory-hero-actions');
    const primaryHeroBtn = document.createElement('button');
    primaryHeroBtn.type = 'button';
    primaryHeroBtn.className = 'arm-primary-btn arm-hero-cta';
    if (spotOwned) {
      primaryHeroBtn.append(
        createIconEl('nav_talents', 'arm-btn-ico'),
        document.createTextNode(`Customize ${spotlightOp.codename} Talents`)
      );
      primaryHeroBtn.addEventListener('click', () => {
        audio.unlock();
        talentOpId = spotlightOp.id;
        switchShopTab('talents');
        renderShop(mode, 'talents');
      });
    } else if (
      spotSectorOk &&
      (save.bankedCash || 0) >= spotlightOp.cost &&
      (save.salvageScrap || 0) >= (spotlightOp.scrapCost || 0) &&
      (save.relicCores || 0) >= (spotlightOp.coreCost || 0)
    ) {
      primaryHeroBtn.append(
        document.createTextNode(`Recruit ${spotlightOp.codename} — `),
        createTriCostRow(spotlightOp.cost, spotlightOp.scrapCost || 0, spotlightOp.coreCost || 0)
      );
      primaryHeroBtn.addEventListener('click', () => {
        audio.unlock();
        const res = tryPurchaseSuit(save, spotlightOp.id);
        if (!res.ok) return;
        loadOperatorSuitAsset(spotlightOp.id);
        writeSave(save);
        audio.playPurchase();
        showToast(`${spotlightOp.codename} recruited & equipped!`, 2.8);
        inspectedOpId = spotlightOp.id;
        renderShop(mode, 'suits');
      });
    } else {
      primaryHeroBtn.append(
        document.createTextNode(`Inspect ${spotlightOp.codename}`),
        createIconEl('chevron_right', 'arm-btn-ico')
      );
      primaryHeroBtn.addEventListener('click', () => {
        audio.unlock();
        inspectedOpId = spotlightOp.id;
        switchShopTab('suits');
        renderShop(mode, 'suits');
      });
    }

    const secHeroBtn = document.createElement('button');
    secHeroBtn.type = 'button';
    secHeroBtn.className = 'arm-secondary-btn';
    secHeroBtn.textContent = 'Browse All 6 Operators';
    secHeroBtn.addEventListener('click', () => {
      audio.unlock();
      switchShopTab('suits');
      renderShop(mode, 'suits');
    });

    heroActions.append(primaryHeroBtn, secHeroBtn);
    if (!spotOwned) {
      const priceNote = createEl('div', 'armory-hero-req');
      priceNote.append(
        createEl(
          'span',
          '',
          spotSectorOk ? 'Recruitment Cost:' : `Clear Sector 0${spotlightOp.reqClearedSector} to Unlock · Cost:`
        ),
        createTriCostRow(spotlightOp.cost, spotlightOp.scrapCost || 0, spotlightOp.coreCost || 0)
      );
      heroCopyCol.append(heroKicker, heroTitle, heroDesc, kitStrip, priceNote, heroActions);
    } else {
      heroCopyCol.append(heroKicker, heroTitle, heroDesc, kitStrip, heroActions);
    }

    hero.append(heroBg, heroScrim, heroArtCol, heroCopyCol);

    // 2. Rotating Daily Deals & Black Market Showcase Row (paired side-by-side in Bento Hero)
    const dealsSection = createEl('section', 'armory-catalog-block armory-bento-deals');
    const dealsHead = createEl('div', 'armory-section-head');
    const dealsTitleWrap = createEl('div');
    dealsTitleWrap.append(
      createEl('h3', 'armory-section-title', 'Daily Rotating Deals'),
      createEl('span', 'armory-section-meta', `Shift Rotation #${offers.rotation + 1} · Delivered to Safe Room Stash`)
    );
    const viewMarketBtn = document.createElement('button');
    viewMarketBtn.type = 'button';
    viewMarketBtn.className = 'arm-link-btn';
    viewMarketBtn.append(document.createTextNode('Open Stash & Market'), createIconEl('chevron_right', 'arm-btn-ico'));
    viewMarketBtn.addEventListener('click', () => {
      audio.unlock();
      switchShopTab('gear');
      renderShop(mode, 'gear');
    });
    dealsHead.append(dealsTitleWrap, viewMarketBtn);

    const dealsGrid = createEl('div', 'armory-featured-deals-grid');
    dealsGrid.append(
      buildContrabandCard(save, offers.contraband, mode),
      buildScrapDealCard(save, offers.scrapDeal, mode),
      buildInsuranceCard(save, offers.insurance, mode),
      buildBountyCard(save, offers.bountyContract, mode)
    );
    dealsSection.append(dealsHead, dealsGrid);

    const bentoHero = createEl('div', 'armory-bento-hero');
    bentoHero.append(hero, dealsSection);
    els.armoryFeaturedRoot.appendChild(bentoHero);

    // 3. Featured Supply Bundles + Armory Progression Shortcuts
    const lowerGrid = createEl('div', 'armory-featured-lower');

    const bundlesCol = createEl('section', 'armory-catalog-block');
    const bHead = createEl('div', 'armory-section-head');
    bHead.append(
      createEl('h3', 'armory-section-title', 'Featured Supply Bundles'),
      createEl('span', 'armory-section-meta', '20% Off Retail · Protected Stash Delivery')
    );
    const bList = createEl('div', 'armory-bundle-grid');
    for (const b of BUNDLE_DEFS) {
      bList.appendChild(buildBundleCard(save, b, mode));
    }
    bundlesCol.append(bHead, bList);

    const hubCol = createEl('section', 'armory-catalog-block');
    const hHead = createEl('div', 'armory-section-head');
    hHead.append(
      createEl('h3', 'armory-section-title', 'Armory Departments'),
      createEl('span', 'armory-section-meta', 'Progression Overview')
    );

    const totalRigLv = UPGRADE_DEFS.reduce((acc, u) => acc + (save.upgrades?.[u.id] || 0), 0);
    const maxRigLv = UPGRADE_DEFS.reduce((acc, u) => acc + u.maxLevel, 0);
    const craftedBp = GADGET_BLUEPRINT_DEFS.filter((bp) => Boolean(save.gadgetBlueprints?.[bp.id])).length;
    const ownedOps = SUIT_DEFS.filter((s) => Boolean(save.ownedSuits?.[s.id])).length;
    const totalTalents = Object.values(save.operatorTalents || {}).reduce(
      (acc, p) => acc + Object.keys(p || {}).length,
      0
    );

    const deptList = createEl('div', 'armory-dept-list');
    const depts = [
      {
        title: 'Permanent Rigs',
        sub: `${totalRigLv} / ${maxRigLv} Tiers Upgraded · Lens, Boots, Exo, Belt, Bolts, Sonar`,
        art: RIG_ART_MAP.lens,
        tab: 'upgrades',
        onOpen: () => {
          rigsFilter = 'rigs';
          inspectedEquipment = { kind: 'rig', id: 'lens' };
        },
      },
      {
        title: 'Mk.II Gadget Blueprints',
        sub: `${craftedBp} / ${GADGET_BLUEPRINT_DEFS.length} Fabricated · Permanent Scrap Upgrades`,
        art: GADGET_ART_MAP.emp,
        tab: 'upgrades',
        onOpen: () => {
          rigsFilter = 'blueprints';
          inspectedEquipment = { kind: 'blueprint', id: 'emp' };
        },
      },
      {
        title: 'Operators & Talent Trees',
        sub: `${ownedOps} / ${SUIT_DEFS.length} Recruited · ${totalTalents} / 18 Talents Active`,
        art: getOperatorPortraitUrl(save.equippedSuit || 'scavenger'),
        tab: 'talents',
        onOpen: () => {
          talentOpId = save.equippedSuit || 'scavenger';
        },
      },
    ];

    for (const d of depts) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'armory-dept-card';
      btn.append(
        makeImg(d.art, d.title, 'armory-dept-thumb'),
        (() => {
          const info = createEl('div', 'armory-dept-copy');
          info.append(createEl('strong', '', d.title), createEl('span', '', d.sub));
          return info;
        })(),
        createIconEl('chevron_right', 'armory-dept-arrow')
      );
      btn.addEventListener('click', () => {
        audio.unlock();
        audio.playClick(true);
        d.onOpen();
        switchShopTab(d.tab);
        renderShop(mode, d.tab);
      });
      deptList.appendChild(btn);
    }

    hubCol.append(hHead, deptList);
    lowerGrid.append(bundlesCol, hubCol);
    els.armoryFeaturedRoot.appendChild(lowerGrid);
  }

  // =========================================================================
  // TAB 2: OPERATORS SHOWCASE (3-Column Character Roster / Stage / Telemetry)
  // =========================================================================
  function renderOperatorsShowcase(save, mode) {
    if (!els.suitGrid) return;
    els.suitGrid.replaceChildren();

    if (!inspectedOpId || !SUIT_DEFS.some((s) => s.id === inspectedOpId)) {
      inspectedOpId = save.equippedSuit || 'scavenger';
    }

    const activeOp = SUIT_DEFS.find((s) => s.id === inspectedOpId) || SUIT_DEFS[0];
    const theme = OPERATOR_THEME_META[activeOp.id] || OPERATOR_THEME_META.scavenger;
    const owned = Boolean(save.ownedSuits?.[activeOp.id]);
    const equipped = save.equippedSuit === activeOp.id;
    const sectorUnlocked = hasClearedSector(save, activeOp.reqClearedSector || 0);
    const lvInfo = getOperatorLevelInfo(save.operatorXp?.[activeOp.id] || 0);
    const opTree = OPERATOR_TALENT_TREES[activeOp.id] || [];
    const opPicks = save.operatorTalents?.[activeOp.id] || {};
    const opPickedCount = Object.keys(opPicks).length;

    els.suitGrid.style.setProperty('--op-accent', theme.accent);
    els.suitGrid.style.setProperty('--op-accent-soft', theme.accentSoft);

    // Col 1: Roster Selector Rail
    const rosterCol = createEl('aside', 'op-roster-rail');
    const rosterHead = createEl('div', 'op-roster-head');
    const ownedCount = SUIT_DEFS.filter((s) => Boolean(save.ownedSuits?.[s.id])).length;
    rosterHead.append(
      createEl('span', 'arm-kicker', 'OPERATIVE ROSTER'),
      createEl('strong', 'op-roster-count', `${ownedCount}/${SUIT_DEFS.length} Unlocked`)
    );
    rosterCol.appendChild(rosterHead);

    const rosterList = createEl('div', 'op-roster-list');
    for (const def of SUIT_DEFS) {
      const defTheme = OPERATOR_THEME_META[def.id] || OPERATOR_THEME_META.scavenger;
      const isDefOwned = Boolean(save.ownedSuits?.[def.id]);
      const isDefEquipped = save.equippedSuit === def.id;
      const isSelected = def.id === activeOp.id;
      const defLv = getOperatorLevelInfo(save.operatorXp?.[def.id] || 0);

      const item = document.createElement('button');
      item.type = 'button';
      item.className = `op-roster-item${isSelected ? ' active' : ''}${isDefEquipped ? ' is-equipped' : ''}${isDefOwned ? '' : ' is-locked'}`;
      item.style.setProperty('--op-accent', defTheme.accent);
      item.setAttribute('aria-pressed', isSelected ? 'true' : 'false');

      const thumbWrap = createEl('div', 'op-roster-thumb-wrap');
      thumbWrap.appendChild(makeImg(getOperatorPortraitUrl(def.id), def.codename, 'op-roster-thumb'));
      if (!isDefOwned) {
        const lockOverlay = createEl('span', 'op-roster-lock');
        lockOverlay.appendChild(createIconEl('lock'));
        thumbWrap.appendChild(lockOverlay);
      } else if (isDefEquipped) {
        const eqMark = createEl('span', 'op-roster-check');
        eqMark.appendChild(createIconEl('check'));
        thumbWrap.appendChild(eqMark);
      }

      const info = createEl('div', 'op-roster-info');
      const topRow = createEl('div', 'op-roster-top');
      topRow.append(
        createEl('strong', 'op-roster-code', def.codename),
        isDefEquipped
          ? createEl('span', 'op-roster-lv-tag', `ACTIVE · LV.${defLv.level}`)
          : createEl('span', `arm-rarity-text is-${defTheme.rarityKey}`, defTheme.rarity === 'LEGENDARY' ? 'LEGEND' : defTheme.rarity)
      );
      const subRow = createEl('div', 'op-roster-sub');
      subRow.textContent = def.role;
      subRow.title = def.role;
      info.append(topRow, subRow);

      item.append(thumbWrap, info);
      item.addEventListener('click', () => {
        audio.unlock();
        audio.playClick(true);
        inspectedOpId = def.id;
        renderOperatorsShowcase(save, mode);
      });
      rosterList.appendChild(item);
    }
    rosterCol.appendChild(rosterList);

    // Col 2: Center Dramatic Character Stage
    const stageCol = createEl('section', 'op-center-stage');
    const stageBg = createEl('div', 'op-stage-bg');
    stageBg.style.backgroundImage = `url('${theme.bg}')`;
    const stageGlow = createEl('div', 'op-stage-glow');

    const stageTop = createEl('div', 'op-stage-top');
    const idMeta = createEl('div', 'op-stage-meta');
    idMeta.append(
      createEl('span', `arm-rarity-text is-${theme.rarityKey}`, theme.rarity),
      createEl('span', 'arm-dot-sep', '·'),
      createIconEl(activeOp.gender === 'FEMALE' ? 'female' : 'male', 'op-gender-ico'),
      createEl('span', '', activeOp.gender),
      createEl('span', 'arm-dot-sep', '·'),
      createEl('span', '', activeOp.role)
    );
    const lvBadge = createEl('div', 'op-stage-lv', `LV.${lvInfo.level} / 10`);
    stageTop.append(idMeta, lvBadge);

    const stageTitleBlock = createEl('div', 'op-stage-titleblock');
    stageTitleBlock.append(
      createEl('h3', 'op-stage-codename', activeOp.codename),
      createEl('div', 'op-stage-fullname', activeOp.name)
    );

    const portraitFrame = createEl('div', 'op-stage-portrait-wrap');
    portraitFrame.appendChild(makeImg(getOperatorPortraitUrl(activeOp.id), activeOp.name, 'op-stage-portrait'));

    const stageFooter = createEl('div', 'op-stage-bio');
    const xpLine = createEl('div', 'op-stage-xp');
    const xpMeta = createEl('div', 'op-stage-xp-head');
    xpMeta.append(
      createEl('span', '', owned ? 'OPERATIVE MASTERY XP' : 'RECRUIT TO EARN OPERATIVE XP'),
      createEl('strong', '', lvInfo.level >= 10 ? 'MAX' : `${lvInfo.pct}%`)
    );
    const xpTrack = createEl('div', 'arm-meter-track');
    const xpFill = createEl('div', 'arm-meter-fill');
    xpFill.style.width = `${lvInfo.pct}%`;
    xpTrack.appendChild(xpFill);
    xpLine.append(xpMeta, xpTrack);

    stageFooter.append(xpLine, createEl('p', 'op-stage-desc', activeOp.desc));
    stageCol.append(stageBg, stageGlow, stageTop, stageTitleBlock, portraitFrame, stageFooter);

    // Col 3: Right Tactical Performance, Signature Ability, Talent Preview & CTA
    const detailCol = createEl('aside', 'armory-inspector-panel op-telemetry-col');

    const statsBlock = createEl('div', 'op-detail-section');
    statsBlock.append(
      createEl('span', 'arm-kicker', 'TACTICAL PERFORMANCE'),
      createOpStatRow('stat_speed', 'Mobility & Speed', activeOp.stats.speed),
      createOpStatRow('stat_stealth', 'Acoustic Stealth', activeOp.stats.stealth),
      createOpStatRow('stat_shield', 'Rig Armor Shield', activeOp.stats.shield),
      createOpStatRow('stat_battery', 'Battery Efficiency', activeOp.stats.battery)
    );

    const abilityBlock = createEl('div', 'op-detail-section');
    abilityBlock.appendChild(createEl('span', 'arm-kicker', 'SIGNATURE ABILITY'));
    const abilityCard = createEl('div', 'op-ability-card');
    abilityCard.append(
      createEl('div', 'op-ability-hex', ''),
      (() => {
        const copy = createEl('div', 'op-ability-copy');
        copy.append(
          createEl('strong', '', theme.signatureTitle),
          createEl('span', '', activeOp.perk)
        );
        return copy;
      })()
    );
    abilityCard.firstChild.appendChild(createIconEl(theme.crest, 'op-ability-ico'));
    abilityBlock.appendChild(abilityCard);

    // Talent Progression Chain Strip (clicks straight into connected Talent Tree)
    const talentBlock = createEl('div', 'op-detail-section');
    const talentHead = createEl('div', 'op-talent-mini-head');
    talentHead.append(
      createEl('span', 'arm-kicker', `TALENT PATH (${opPickedCount}/${opTree.length})`),
      (() => {
        const link = document.createElement('button');
        link.type = 'button';
        link.className = 'arm-link-btn';
        link.append(document.createTextNode('Open Tree'), createIconEl('chevron_right', 'arm-btn-ico'));
        link.addEventListener('click', () => {
          audio.unlock();
          talentOpId = activeOp.id;
          talentNodeKey = '1a';
          switchShopTab('talents');
          renderShop(mode, 'talents');
        });
        return link;
      })()
    );

    const chainRow = createEl('div', 'op-talent-chain');
    for (let i = 0; i < opTree.length; i++) {
      const row = opTree[i];
      const chosenKey = opPicks[String(row.tier)];
      const chosenNode = chosenKey ? row[chosenKey] : null;
      const unlocked = owned && lvInfo.level >= row.reqLevel;

      const stepBtn = document.createElement('button');
      stepBtn.type = 'button';
      stepBtn.className = `op-chain-node${chosenNode ? ' is-selected' : unlocked ? ' is-available' : ' is-locked'}`;
      stepBtn.title = chosenNode
        ? `${chosenNode.name}: ${chosenNode.desc}`
        : `Tier ${row.tier} (Lv.${row.reqLevel}): ${row.a.name} or ${row.b.name}`;
      stepBtn.append(
        createIconEl(chosenNode ? chosenNode.id : unlocked ? row.a.id : 'lock', 'op-chain-ico'),
        createEl('span', 'op-chain-lbl', chosenNode ? chosenNode.name : `Lv.${row.reqLevel}`)
      );
      stepBtn.addEventListener('click', () => {
        audio.unlock();
        talentOpId = activeOp.id;
        talentNodeKey = `${row.tier}${chosenKey || 'a'}`;
        switchShopTab('talents');
        renderShop(mode, 'talents');
      });
      chainRow.appendChild(stepBtn);

      if (i < opTree.length - 1) {
        chainRow.appendChild(createEl('span', `op-chain-link${chosenNode ? ' is-lit' : ''}`));
      }
    }
    talentBlock.append(talentHead, chainRow);

    // Primary Recruit / Equip Action Footer
    const actionBlock = createEl('div', 'op-action-footer');
    if (equipped) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'arm-primary-btn is-confirmed';
      btn.disabled = true;
      btn.append(createIconEl('check', 'arm-btn-ico'), document.createTextNode(`${activeOp.codename} Equipped`));
      actionBlock.appendChild(btn);
    } else if (owned) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'arm-primary-btn';
      btn.textContent = `Equip ${activeOp.codename}`;
      btn.addEventListener('click', () => {
        audio.unlock();
        save.equippedSuit = activeOp.id;
        loadOperatorSuitAsset(activeOp.id);
        writeSave(save);
        audio.playPickup(false);
        showToast(`Equipped Operator: ${activeOp.codename}`, 2.0);
        renderShop(mode, 'suits');
      });
      actionBlock.appendChild(btn);
    } else {
      const costSummary = createEl('div', 'op-recruit-cost-box');
      costSummary.append(
        createEl('span', 'arm-kicker', 'RECRUITMENT COST'),
        createTriCostRow(activeOp.cost, activeOp.scrapCost || 0, activeOp.coreCost || 0)
      );
      actionBlock.appendChild(costSummary);

      const btn = document.createElement('button');
      btn.type = 'button';
      const cashShort = Math.max(0, activeOp.cost - (save.bankedCash || 0));
      const scrapShort = Math.max(0, (activeOp.scrapCost || 0) - (save.salvageScrap || 0));
      const coreShort = Math.max(0, (activeOp.coreCost || 0) - (save.relicCores || 0));
      const canBuy = sectorUnlocked && cashShort === 0 && scrapShort === 0 && coreShort === 0;
      btn.className = `arm-primary-btn${canBuy ? '' : ' is-locked'}`;
      btn.disabled = !canBuy;
      if (!sectorUnlocked) {
        btn.append(
          createIconEl('lock', 'arm-btn-ico'),
          document.createTextNode(`Clear Sector 0${activeOp.reqClearedSector} to Unlock`)
        );
      } else if (!canBuy) {
        btn.textContent = formatShortfallText(cashShort, scrapShort, coreShort);
      } else {
        btn.textContent = `Recruit & Equip ${activeOp.codename}`;
        btn.addEventListener('click', () => {
          audio.unlock();
          const res = tryPurchaseSuit(save, activeOp.id);
          if (!res.ok) return;
          loadOperatorSuitAsset(activeOp.id);
          writeSave(save);
          audio.playPurchase();
          showToast(`${activeOp.codename} recruited & equipped!`, 2.8);
          renderShop(mode, 'suits');
        });
      }
      actionBlock.appendChild(btn);
    }

    detailCol.append(statsBlock, abilityBlock, talentBlock, actionBlock);
    els.suitGrid.append(rosterCol, stageCol, detailCol);
  }

  // =========================================================================
  // TAB 4: RIGS & MK.II BLUEPRINTS (Catalog + Sticky Equipment Inspector)
  // =========================================================================
  function renderRigsAndBlueprints(save, mode) {
    // Filter toolbar
    if (els.armoryRigsToolbar) {
      els.armoryRigsToolbar.replaceChildren();
      const totalRigLv = UPGRADE_DEFS.reduce((acc, u) => acc + (save.upgrades?.[u.id] || 0), 0);
      const craftedBp = GADGET_BLUEPRINT_DEFS.filter((b) => Boolean(save.gadgetBlueprints?.[b.id])).length;

      const tabsWrap = createEl('div', 'armory-seg-group');
      const filters = [
        { id: 'all', label: `All Systems (${UPGRADE_DEFS.length + GADGET_BLUEPRINT_DEFS.length})` },
        { id: 'rigs', label: `Permanent Rigs (${totalRigLv}/30)` },
        { id: 'blueprints', label: `Mk.II Blueprints (${craftedBp}/6)` },
      ];
      for (const f of filters) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `armory-seg-btn${rigsFilter === f.id ? ' active' : ''}`;
        btn.textContent = f.label;
        btn.addEventListener('click', () => {
          audio.unlock();
          audio.playClick(true);
          rigsFilter = f.id;
          if (f.id === 'rigs' && inspectedEquipment.kind !== 'rig') {
            inspectedEquipment = { kind: 'rig', id: UPGRADE_DEFS[0].id };
          } else if (f.id === 'blueprints' && inspectedEquipment.kind !== 'blueprint') {
            inspectedEquipment = { kind: 'blueprint', id: GADGET_BLUEPRINT_DEFS[0].id };
          }
          renderRigsAndBlueprints(save, mode);
        });
        tabsWrap.appendChild(btn);
      }
      els.armoryRigsToolbar.append(
        tabsWrap,
        createEl('span', 'armory-filter-note', 'Select any item to inspect full tier stats and cost breakdown')
      );
    }

    if (els.rigsSectionBlock) {
      els.rigsSectionBlock.classList.toggle('hidden', rigsFilter === 'blueprints');
    }
    if (els.blueprintsSectionBlock) {
      els.blueprintsSectionBlock.classList.toggle('hidden', rigsFilter === 'rigs');
    }

    // Permanent Rigs Grid
    els.upgradeGrid.replaceChildren();
    for (const def of UPGRADE_DEFS) {
      const lvl = save.upgrades[def.id] || 0;
      const req = getUpgradeRequirement(def, lvl);
      const preview = getUpgradePreview(save, def);
      const isMasterworkNext = Boolean(req?.isMasterwork);
      const sectorUnlocked = req ? hasClearedSector(save, req.reqClearedSector) : true;
      const threatUnlocked = req ? (save.threatTierUnlocked || 1) >= (req.reqThreatTier || 1) : true;
      const isGateLocked = Boolean(req && (!sectorUnlocked || !threatUnlocked));
      const rarity = getRigRarity(lvl, isMasterworkNext);
      const isFocused = inspectedEquipment.kind === 'rig' && inspectedEquipment.id === def.id;

      const card = createEl(
        'article',
        `arm-product-card rarity-${rarity.key}${isFocused ? ' is-selected' : ''}${isGateLocked ? ' is-gate-locked' : ''}`
      );
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-pressed', isFocused ? 'true' : 'false');

      const artStage = createEl('div', 'arm-card-art-stage');
      artStage.append(
        makeImg(RIG_ART_MAP[def.id], def.name, 'arm-card-art-img'),
        createEl('span', `arm-card-rarity is-${rarity.key}`, rarity.label),
        createEl('span', 'arm-card-tier', `LV.${lvl}/${def.maxLevel}`)
      );

      const pips = createEl('div', 'arm-tier-bar');
      for (let i = 0; i < def.maxLevel; i++) {
        const seg = createEl(
          'span',
          `arm-tier-seg${i >= 3 ? ' is-master' : ''}${i < lvl ? ' is-filled' : ''}`
        );
        pips.appendChild(seg);
      }

      const body = createEl('div', 'arm-card-body');
      body.append(
        createEl('strong', 'arm-card-title', def.name),
        pips,
        createEl('div', 'arm-card-delta', preview)
      );

      const foot = createEl('div', 'arm-card-foot');
      if (!req) {
        foot.appendChild(createEl('span', 'arm-card-maxed', 'APEX MAXED'));
      } else if (!sectorUnlocked) {
        const lockSpan = createEl('span', 'arm-card-gate');
        lockSpan.append(createIconEl('lock', 'arm-mini-ico'), document.createTextNode(`Clear S0${req.reqClearedSector}`));
        foot.appendChild(lockSpan);
      } else if (!threatUnlocked) {
        const lockSpan = createEl('span', 'arm-card-gate');
        lockSpan.append(createIconEl('lock', 'arm-mini-ico'), document.createTextNode(`Threat Tier ${req.reqThreatTier}`));
        foot.appendChild(lockSpan);
      } else {
        foot.appendChild(createTriCostRow(req.cost, req.scrapCost || 0, req.coreCost || 0));
      }

      const selectCard = () => {
        audio.unlock();
        audio.playClick(true);
        inspectedEquipment = { kind: 'rig', id: def.id };
        renderRigsAndBlueprints(save, mode);
      };
      card.addEventListener('click', selectCard);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectCard();
        }
      });

      card.append(artStage, body, foot);
      els.upgradeGrid.appendChild(card);
    }

    // Mk.II Blueprints Grid
    if (els.blueprintGrid) {
      els.blueprintGrid.replaceChildren();
      for (const bp of GADGET_BLUEPRINT_DEFS) {
        const crafted = Boolean(save.gadgetBlueprints?.[bp.id]);
        const sectorUnlocked = hasClearedSector(save, bp.reqClearedSector || 0);
        const rarityKey = crafted ? 'legendary' : bp.coreCost > 0 ? 'epic' : 'rare';
        const isFocused = inspectedEquipment.kind === 'blueprint' && inspectedEquipment.id === bp.id;

        const card = createEl(
          'article',
          `arm-product-card arm-blueprint-card rarity-${rarityKey}${crafted ? ' is-crafted' : ''}${isFocused ? ' is-selected' : ''}${!crafted && !sectorUnlocked ? ' is-gate-locked' : ''}`
        );
        card.tabIndex = 0;
        card.setAttribute('role', 'button');
        card.setAttribute('aria-pressed', isFocused ? 'true' : 'false');

        const artStage = createEl('div', 'arm-card-art-stage is-blueprint');
        artStage.append(
          makeImg(GADGET_ART_MAP[bp.id], bp.name, 'arm-card-art-img is-gadget'),
          createEl('span', `arm-card-rarity is-${rarityKey}`, crafted ? 'MK.II ACTIVE' : 'BLUEPRINT'),
          createEl('span', 'arm-card-tier', `S0${bp.reqClearedSector}+`)
        );

        const body = createEl('div', 'arm-card-body');
        body.append(
          createEl('strong', 'arm-card-title', bp.name),
          createEl('p', 'arm-card-desc', bp.desc)
        );

        const foot = createEl('div', 'arm-card-foot');
        if (crafted) {
          foot.appendChild(createEl('span', 'arm-card-maxed', 'FABRICATED'));
        } else if (!sectorUnlocked) {
          const lockSpan = createEl('span', 'arm-card-gate');
          lockSpan.append(createIconEl('lock', 'arm-mini-ico'), document.createTextNode(`Clear S0${bp.reqClearedSector}`));
          foot.appendChild(lockSpan);
        } else {
          foot.appendChild(createTriCostRow(bp.cashCost, bp.scrapCost, bp.coreCost || 0));
        }

        const selectBp = () => {
          audio.unlock();
          audio.playClick(true);
          inspectedEquipment = { kind: 'blueprint', id: bp.id };
          renderRigsAndBlueprints(save, mode);
        };
        card.addEventListener('click', selectBp);
        card.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            selectBp();
          }
        });

        card.append(artStage, body, foot);
        els.blueprintGrid.appendChild(card);
      }
    }

    renderUpgradeInspector(save, mode);
  }

  function renderUpgradeInspector(save, mode) {
    const panel = els.armoryUpgradeInspector;
    if (!panel) return;
    panel.replaceChildren();

    if (inspectedEquipment.kind === 'blueprint') {
      const bp = GADGET_BLUEPRINT_DEFS.find((b) => b.id === inspectedEquipment.id) || GADGET_BLUEPRINT_DEFS[0];
      const baseDef = CONSUMABLE_DEFS.find((c) => c.id === bp.id);
      const crafted = Boolean(save.gadgetBlueprints?.[bp.id]);
      const sectorUnlocked = hasClearedSector(save, bp.reqClearedSector || 0);
      const rarityKey = crafted ? 'legendary' : bp.coreCost > 0 ? 'epic' : 'rare';

      const artBox = createEl('div', `insp-art-showcase rarity-${rarityKey} is-blueprint`);
      artBox.append(
        makeImg(GADGET_ART_MAP[bp.id], bp.name, 'insp-art-img is-gadget'),
        createEl('span', `arm-card-rarity is-${rarityKey}`, crafted ? 'MK.II FABRICATED' : 'MK.II SCHEMATIC')
      );

      const header = createEl('div', 'insp-header');
      header.append(
        createEl('span', 'arm-kicker', `PERMANENT BLUEPRINT · SECTOR 0${bp.reqClearedSector}+`),
        createEl('h3', 'insp-title', bp.name)
      );

      const compare = createEl('div', 'insp-compare-box');
      compare.append(
        createEl('div', 'insp-compare-row', `Standard: ${baseDef?.desc || ''}`),
        createEl('div', 'insp-compare-row is-upgraded', `Mk.II Upgrade: ${bp.desc}`)
      );

      const costWrap = createEl('div', 'insp-cost-block');
      costWrap.append(
        createEl('span', 'arm-kicker', 'FABRICATION COST'),
        createTriCostRow(bp.cashCost, bp.scrapCost, bp.coreCost || 0)
      );

      const btn = document.createElement('button');
      btn.type = 'button';
      if (crafted) {
        btn.className = 'arm-primary-btn is-confirmed';
        btn.disabled = true;
        btn.append(createIconEl('check', 'arm-btn-ico'), document.createTextNode('Mk.II Permanently Active'));
      } else if (!sectorUnlocked) {
        btn.className = 'arm-primary-btn is-locked';
        btn.disabled = true;
        btn.append(createIconEl('lock', 'arm-btn-ico'), document.createTextNode(`Clear Sector 0${bp.reqClearedSector} to Craft`));
      } else {
        const cashShort = Math.max(0, bp.cashCost - (save.bankedCash || 0));
        const scrapShort = Math.max(0, bp.scrapCost - (save.salvageScrap || 0));
        const coreShort = Math.max(0, (bp.coreCost || 0) - (save.relicCores || 0));
        const canCraft = cashShort === 0 && scrapShort === 0 && coreShort === 0;
        btn.className = `arm-primary-btn${canCraft ? ' is-scrap' : ' is-locked'}`;
        btn.disabled = !canCraft;
        btn.textContent = canCraft
          ? `Craft ${bp.name}`
          : formatShortfallText(cashShort, scrapShort, coreShort);
        if (canCraft) {
          btn.addEventListener('click', () => {
            audio.unlock();
            const res = tryCraftBlueprint(save, bp.id);
            if (!res.ok) return;
            writeSave(save);
            audio.playPurchase();
            showToast(`Crafted ${bp.name}! All future uses permanently upgraded.`, 2.8);
            renderShop(mode, 'upgrades');
          });
        }
      }

      panel.append(artBox, header, compare, costWrap, btn);
      return;
    }

    // Permanent Rig Inspector
    const def = UPGRADE_DEFS.find((u) => u.id === inspectedEquipment.id) || UPGRADE_DEFS[0];
    const lvl = save.upgrades?.[def.id] || 0;
    const req = getUpgradeRequirement(def, lvl);
    const preview = getUpgradePreview(save, def);
    const isMasterworkNext = Boolean(req?.isMasterwork);
    const rarity = getRigRarity(lvl, isMasterworkNext);
    const sectorUnlocked = req ? hasClearedSector(save, req.reqClearedSector) : true;
    const threatUnlocked = req ? (save.threatTierUnlocked || 1) >= (req.reqThreatTier || 1) : true;

    const artBox = createEl('div', `insp-art-showcase rarity-${rarity.key}`);
    artBox.append(
      makeImg(RIG_ART_MAP[def.id], def.name, 'insp-art-img'),
      createEl('span', `arm-card-rarity is-${rarity.key}`, rarity.label)
    );

    const header = createEl('div', 'insp-header');
    header.append(
      createEl('span', 'arm-kicker', `PERMANENT RIG · TIER ${lvl} / ${def.maxLevel}`),
      createEl('h3', 'insp-title', def.name),
      createEl('p', 'insp-desc', def.desc)
    );

    const deltaBox = createEl('div', 'insp-delta-box');
    deltaBox.append(
      createEl('span', 'arm-kicker', 'STAT PROGRESSION'),
      createEl('strong', 'insp-delta-val', preview)
    );

    // 5-Tier Roadmap
    const roadmap = createEl('div', 'insp-roadmap');
    for (let t = 0; t < def.maxLevel; t++) {
      const done = t < lvl;
      const isNext = t === lvl;
      const row = createEl('div', `insp-road-row${done ? ' is-done' : isNext ? ' is-next' : ''}`);
      const tierTag = t === 4 ? 'LV.5 APEX' : t === 3 ? 'LV.4 MASTERWORK' : `LV.${t + 1}`;
      const gateStr =
        def.reqThreatTier[t] > 1
          ? `S0${def.reqClearedSector[t]} · T${def.reqThreatTier[t]}`
          : def.reqClearedSector[t] > 0
            ? `S0${def.reqClearedSector[t]}`
            : 'Open';

      const head = createEl('div', 'insp-road-head');
      const lvEl = createEl('strong', 'insp-road-lv', tierTag);
      if (t === 4) lvEl.classList.add('is-apex');
      else if (t === 3) lvEl.classList.add('is-masterwork');

      const gateEl = createEl('span', `insp-road-gate${done ? ' is-installed' : ''}`);
      if (done) {
        gateEl.append(createIconEl('check', 'arm-mini-ico is-done'), document.createTextNode('Installed'));
      } else {
        gateEl.textContent = gateStr;
      }
      head.append(lvEl, gateEl);
      row.appendChild(head);

      if (!done) {
        const costWrap = createEl('div', 'insp-road-cost');
        costWrap.appendChild(
          createTriCostRow(def.costs[t], def.scrapCosts[t] || 0, def.coreCosts[t] || 0, 'is-compact')
        );
        row.appendChild(costWrap);
      }

      roadmap.appendChild(row);
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    if (!req) {
      btn.className = 'arm-primary-btn is-confirmed';
      btn.disabled = true;
      btn.append(createIconEl('check', 'arm-btn-ico'), document.createTextNode('Max Apex Tier Reached'));
    } else if (!sectorUnlocked) {
      btn.className = 'arm-primary-btn is-locked';
      btn.disabled = true;
      btn.append(createIconEl('lock', 'arm-btn-ico'), document.createTextNode(`Clear Sector 0${req.reqClearedSector} First`));
    } else if (!threatUnlocked) {
      btn.className = 'arm-primary-btn is-locked';
      btn.disabled = true;
      btn.append(createIconEl('lock', 'arm-btn-ico'), document.createTextNode(`Ascend to Threat Tier ${req.reqThreatTier}`));
    } else {
      const cashShort = Math.max(0, req.cost - (save.bankedCash || 0));
      const scrapShort = Math.max(0, (req.scrapCost || 0) - (save.salvageScrap || 0));
      const coreShort = Math.max(0, (req.coreCost || 0) - (save.relicCores || 0));
      const canUpgrade = cashShort === 0 && scrapShort === 0 && coreShort === 0;
      btn.className = `arm-primary-btn${canUpgrade ? (req.isMasterwork ? ' is-core' : '') : ' is-locked'}`;
      btn.disabled = !canUpgrade;
      if (canUpgrade) {
        btn.append(
          document.createTextNode(`${req.isMasterwork ? 'Forge Masterwork' : `Upgrade to LV.${lvl + 1}`} — `),
          createTriCostRow(req.cost, req.scrapCost || 0, req.coreCost || 0)
        );
        btn.addEventListener('click', () => {
          audio.unlock();
          const res = tryPurchaseUpgrade(save, def.id);
          if (!res.ok) return;
          writeSave(save);
          audio.playPurchase();
          showToast(`${def.name} upgraded to LV.${res.newLevel}!`, 2.2);
          renderShop(mode, 'upgrades');
        });
      } else {
        btn.textContent = formatShortfallText(cashShort, scrapShort, coreShort);
      }
    }

    panel.append(artBox, header, deltaBox, roadmap, btn);
  }

  // =========================================================================
  // SHARED MARKETPLACE CARD BUILDERS (Used on both Featured & Stash/Market)
  // =========================================================================
  function buildContrabandCard(save, cg, mode) {
    const cgStash = save.stash?.[cg.itemId] || 0;
    const card = createEl('article', 'arm-market-card is-contraband');
    const artStage = createEl('div', 'arm-market-art is-photo is-contraband-stage');
    artStage.append(
      makeImg(MARKET_ART_MAP.contraband_case, 'Contraband Smuggling Case', 'arm-market-cover arm-contraband-bg'),
      makeImg(GADGET_ART_MAP[cg.itemId], cg.name, 'arm-market-img arm-contraband-item'),
      createEl('span', 'arm-deal-tag is-red', `-${cg.discountPct}% OFF`)
    );

    const body = createEl('div', 'arm-market-body');
    const priceCompare = createEl('div', 'arm-price-compare');
    priceCompare.append(
      createEl('span', 'arm-strike', `$${cg.originalCost}`),
      createCurrencyChip('credit', cg.cost),
      createEl('span', 'arm-stash-mini', `Stash ${cgStash}/${STASH_MAX_PER_ITEM}`)
    );
    body.append(
      createEl('span', 'arm-kicker', 'BLACK MARKET CONTRABAND'),
      createEl('strong', 'arm-card-title', cg.name),
      priceCompare,
      createEl('p', 'arm-card-desc', cg.desc)
    );

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'arm-card-cta';
    if (cg.sold) {
      btn.textContent = 'Sold Out';
      btn.disabled = true;
    } else if (cgStash >= STASH_MAX_PER_ITEM) {
      btn.textContent = `Stash Full (${STASH_MAX_PER_ITEM})`;
      btn.disabled = true;
    } else if (save.bankedCash < cg.cost) {
      btn.textContent = `Need $${cg.cost - save.bankedCash}`;
      btn.disabled = true;
    } else {
      btn.textContent = `Buy to Stash — $${cg.cost}`;
      btn.addEventListener('click', () => {
        audio.unlock();
        const res = tryPurchaseBlackMarketGear(save);
        if (!res.ok) return;
        writeSave(save);
        audio.playPurchase();
        showToast(`Smuggled ${cg.name} stored in Safe Room Stash!`, 2.2);
        renderShop(mode, shopActiveTab);
      });
    }

    card.append(artStage, body, btn);
    return card;
  }

  function buildScrapDealCard(save, sd, mode) {
    const card = createEl('article', 'arm-market-card is-scrap');
    const artStage = createEl('div', 'arm-market-art is-photo');
    artStage.append(
      makeImg(MARKET_ART_MAP.scrap_lot, sd.name, 'arm-market-cover'),
      createEl('span', 'arm-deal-tag is-scrap', `+${sd.scrapQty} SCRAP`)
    );

    const body = createEl('div', 'arm-market-body');
    const yieldRow = createEl('div', 'arm-price-compare');
    yieldRow.append(createCurrencyChip('credit', sd.cost), createEl('span', 'arm-dot-sep', '→'), createCurrencyChip('scrap', sd.scrapQty));
    body.append(
      createEl('span', 'arm-kicker', 'SALVAGE BROKER LOT'),
      createEl('strong', 'arm-card-title', sd.name),
      yieldRow,
      createEl('p', 'arm-card-desc', sd.desc)
    );

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'arm-card-cta is-scrap';
    if (sd.sold) {
      btn.textContent = 'Lot Claimed';
      btn.disabled = true;
    } else if (save.bankedCash < sd.cost) {
      btn.textContent = `Need $${sd.cost - save.bankedCash}`;
      btn.disabled = true;
    } else {
      btn.textContent = `Buy +${sd.scrapQty} Scrap — $${sd.cost}`;
      btn.addEventListener('click', () => {
        audio.unlock();
        const res = tryPurchaseBlackMarketScrap(save);
        if (!res.ok) return;
        writeSave(save);
        audio.playPurchase();
        showToast(`Acquired +${res.scrapGained} Salvage Scrap!`, 2.2);
        renderShop(mode, shopActiveTab);
      });
    }

    card.append(artStage, body, btn);
    return card;
  }

  function buildInsuranceCard(save, ins, mode) {
    const card = createEl('article', `arm-market-card is-insurance${save.rigInsured ? ' is-active-policy' : ''}`);
    const artStage = createEl('div', 'arm-market-art is-photo');
    artStage.append(
      makeImg(MARKET_ART_MAP.insurance, ins.name, 'arm-market-cover'),
      createEl('span', 'arm-deal-tag is-blue', save.rigInsured ? 'ACTIVE' : `${ins.ratePct}% RATE`)
    );

    const body = createEl('div', 'arm-market-body');
    body.append(
      createEl('span', 'arm-kicker', 'PROPORTIONAL COVERAGE'),
      createEl('strong', 'arm-card-title', ins.name),
      createEl(
        'div',
        'arm-card-delta',
        ins.itemCount > 0
          ? `${ins.itemCount} Belt Item(s) · $${ins.retailValue} Value`
          : 'Pack Belt items to quote policy'
      ),
      createEl('p', 'arm-card-desc', ins.desc)
    );

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'arm-card-cta';
    if (save.rigInsured) {
      btn.textContent = 'Policy Active';
      btn.disabled = true;
    } else if (ins.itemCount <= 0) {
      btn.textContent = 'Pack Belt to Insure';
      btn.disabled = true;
    } else if (save.bankedCash < ins.cost) {
      btn.textContent = `Need $${ins.cost - save.bankedCash}`;
      btn.disabled = true;
    } else {
      btn.textContent = `Insure Belt — $${ins.cost}`;
      btn.addEventListener('click', () => {
        audio.unlock();
        const res = tryPurchaseInsurance(save);
        if (!res.ok) return;
        writeSave(save);
        audio.playPurchase();
        showToast(`Insured ${res.itemCount} Belt item(s) for $${res.cost}!`, 2.6);
        renderShop(mode, shopActiveTab);
      });
    }

    card.append(artStage, body, btn);
    return card;
  }

  function buildBountyCard(save, bc, mode) {
    const activeId = save.activeBountyContract;
    const activeObj = activeId ? CONTRACT_BY_ID[activeId] : null;
    const displayBc = activeObj || bc;

    const card = createEl('article', `arm-market-card is-wager${activeObj ? ' is-active-policy' : ''}`);
    const artStage = createEl('div', 'arm-market-art is-photo');
    artStage.append(
      makeImg(MARKET_ART_MAP.bounty, displayBc.name, 'arm-market-cover'),
      createEl('span', 'arm-deal-tag is-core', activeObj ? 'SIGNED' : 'HIGH STAKES')
    );

    const body = createEl('div', 'arm-market-body');
    const payoutRow = createEl('div', 'arm-price-compare');
    payoutRow.append(
      createEl('span', 'arm-kicker', 'WIN'),
      createCurrencyChip('credit', displayBc.payoutCash),
      createCurrencyChip('scrap', displayBc.payoutScrap || 12),
      createCurrencyChip('core', displayBc.payoutCores || 1)
    );
    body.append(
      createEl('span', 'arm-kicker', `RULE · ${displayBc.shortRule.toUpperCase()}`),
      createEl('strong', 'arm-card-title', displayBc.name),
      payoutRow,
      createEl('p', 'arm-card-desc', displayBc.desc)
    );

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'arm-card-cta is-core';
    if (activeObj) {
      btn.textContent = 'Contract Active for Next Shift';
      btn.disabled = true;
    } else if (save.bankedCash < bc.buyIn) {
      btn.textContent = `Need $${bc.buyIn - save.bankedCash} Buy-In`;
      btn.disabled = true;
    } else {
      btn.textContent = `Sign Wager — $${bc.buyIn} Buy-In`;
      btn.addEventListener('click', () => {
        audio.unlock();
        const res = tryAcceptBountyContract(save);
        if (!res.ok) return;
        writeSave(save);
        audio.playPurchase();
        showToast(`Signed ${bc.name}! Meet "${bc.shortRule}" on your next extract.`, 3.0);
        renderShop(mode, shopActiveTab);
      });
    }

    card.append(artStage, body, btn);
    return card;
  }

  function buildBundleCard(save, b, mode) {
    const quote = getBundleQuote(save, b.id, { target: 'stash' });
    const card = createEl('article', 'arm-bundle-card');

    const head = createEl('div', 'arm-bundle-head');
    const titleWrap = createEl('div', 'arm-bundle-title-wrap');
    titleWrap.append(
      createEl('span', 'arm-kicker', 'TACTICAL SUPPLY CRATE'),
      createEl('strong', 'arm-card-title', b.name)
    );
    const badgeTxt =
      quote && quote.reason === 'ok'
        ? `SAVE $${quote.savings}${quote.isPartial ? ` · ${quote.totalCount}× FIT` : ''}`
        : b.saveText;
    head.append(titleWrap, createEl('span', 'arm-deal-tag is-gold', badgeTxt));

    const SHORT_GADGET_LABELS = {
      flare: 'FLARE',
      emp: 'EMP',
      cell: 'SPARE CELL',
      battery: 'SPARE CELL',
      smoke: 'SMOKE',
      sensor: 'SENSOR',
      adrenaline: 'ADRENALINE',
    };
    const previewStrip = createEl('div', 'arm-bundle-items');
    for (const [itemId, qty] of Object.entries(b.items)) {
      const def = CONSUMABLE_DEFS.find((c) => c.id === itemId);
      const shortName = SHORT_GADGET_LABELS[itemId] || (def ? def.name.split(' ')[0] : itemId);
      const slot = createEl('div', 'arm-bundle-slot');
      slot.append(
        makeImg(GADGET_ART_MAP[itemId], def ? def.name : itemId, 'arm-bundle-img'),
        createEl('span', 'arm-bundle-slot-name', shortName),
        createEl('span', 'arm-bundle-qty', `×${qty}`)
      );
      previewStrip.appendChild(slot);
    }

    const body = createEl('div', 'arm-bundle-body');
    const detailLine =
      quote && quote.isPartial
        ? `Fits Safe Room Stash: ${quote.fittingItems.map((it) => `${it.qty}× ${it.name}`).join(' + ')} (pro-rated).`
        : `${b.desc}`;
    body.append(createEl('p', 'arm-card-desc', detailLine));

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'arm-card-cta';
    if (!quote || quote.reason === 'stash_full' || quote.reason === 'full') {
      btn.textContent = 'Stash Maxed for Crate';
      btn.disabled = true;
    } else {
      const short = Math.max(0, quote.cost - save.bankedCash);
      btn.textContent =
        short > 0
          ? `Need $${short} More ($${quote.cost})`
          : `${quote.isPartial ? `Buy ${quote.totalCount}× to Stash` : 'Buy Crate to Stash'} — $${quote.cost}`;
      btn.disabled = short > 0;
      btn.addEventListener('click', () => {
        audio.unlock();
        const res = tryPurchaseBundle(save, b.id, { target: 'stash' });
        if (!res.ok) return;
        writeSave(save);
        audio.playPurchase();
        showToast(
          `Stored ${res.granted.map((g) => `${g.qty}× ${g.name}`).join(', ')} in Safe Room Stash!`,
          2.4
        );
        renderShop(mode, shopActiveTab);
      });
    }

    card.append(head, previewStrip, body, btn);
    return card;
  }

  // =========================================================================
  // TAB 5: STASH, ACTIVE BELT & BLACK MARKET
  // =========================================================================
  function renderBeltAndStashBay(save, mode) {
    const beltUsed = getBeltUsed(save);
    const beltCap = getBeltCapacity(save);
    const stashTotal = getStashUsed(save);

    // Visual Active Tactical Belt Slot Rack
    if (els.shopBeltBar) {
      els.shopBeltBar.replaceChildren();
      const head = createEl('div', 'bay-panel-head');
      const titleGrp = createEl('div', 'bay-panel-heading');
      titleGrp.append(
        createEl('span', 'arm-kicker', 'ACTIVE FIELD BELT · RISKED ON KIA'),
        createEl('strong', 'bay-panel-title', `${beltUsed} / ${beltCap} Tactical Slots Packed`)
      );

      const statusRow = createEl('div', 'bay-status-group');
      const insTag = createEl(
        'span',
        `bay-status-tag${save.rigInsured ? ' is-safe' : beltUsed > 0 ? ' is-risk' : ' is-idle'}`,
        save.rigInsured ? 'Insured · Belt Protected' : beltUsed > 0 ? 'Uninsured · Lost on KIA' : 'Belt Empty · Zero Risk'
      );
      statusRow.appendChild(insTag);
      if (save.activeBountyContract && CONTRACT_BY_ID[save.activeBountyContract]) {
        const activeC = CONTRACT_BY_ID[save.activeBountyContract];
        statusRow.appendChild(
          createEl('span', 'bay-status-tag is-wager', `Wager: ${activeC.shortRule}`)
        );
      }
      head.append(titleGrp, statusRow);

      // Expand packed items into individual physical belt slots (tap any slot to unpack back to Stash!)
      const packedUnits = [];
      for (const def of CONSUMABLE_DEFS) {
        const qty = save.inventory?.[def.id] || 0;
        for (let i = 0; i < qty; i++) {
          packedUnits.push(def);
        }
      }

      const BELT_SHORT_LABELS = {
        flare: 'FLARE',
        emp: 'EMP',
        cell: 'CELL',
        adrenaline: 'ADREN',
        sensor: 'RADAR',
        smoke: 'SMOKE',
      };

      const slotsRow = createEl('div', 'belt-visual-slots');
      for (let i = 0; i < beltCap; i++) {
        const unit = packedUnits[i] || null;
        if (unit) {
          const slotBtn = document.createElement('button');
          slotBtn.type = 'button';
          slotBtn.className = `belt-socket is-filled${save.gadgetBlueprints?.[unit.id] ? ' is-mk2' : ''}`;
          slotBtn.title = `Click to move 1× ${unit.name} back to Safe Room Stash`;
          slotBtn.append(
            createEl('span', 'belt-socket-hint', '×'),
            makeImg(GADGET_ART_MAP[unit.id], unit.name, 'belt-socket-img'),
            createEl('span', 'belt-socket-name', BELT_SHORT_LABELS[unit.id] || unit.name.split(' ')[0])
          );
          slotBtn.addEventListener('click', () => {
            audio.unlock();
            const res = tryUnpackToStash(save, unit.id);
            if (!res.ok) {
              if (res.reason === 'stash_full') {
                showToast(`Stash full (${STASH_MAX_PER_ITEM}/${STASH_MAX_PER_ITEM}) for ${unit.name}.`, 2.0);
              }
              return;
            }
            writeSave(save);
            audio.playClick(false);
            renderShop(mode, 'gear');
          });
          slotsRow.appendChild(slotBtn);
        } else {
          const emptySlot = createEl('div', 'belt-socket is-empty');
          emptySlot.append(
            createEl('span', 'belt-socket-num', `0${i + 1}`),
            createEl('span', 'belt-socket-empty-lbl', 'EMPTY')
          );
          slotsRow.appendChild(emptySlot);
        }
      }

      const presetsBar = createEl('div', 'belt-presets-bar');
      presetsBar.appendChild(createEl('span', 'belt-presets-lbl', '1-TAP PRESETS'));
      const presetBtns = createEl('div', 'belt-presets-btns');
      for (const preset of BELT_PRESET_DEFS) {
        const pBtn = document.createElement('button');
        pBtn.type = 'button';
        pBtn.className = 'belt-preset-btn';
        pBtn.dataset.preset = preset.id;
        pBtn.title = `${preset.name}: ${preset.desc} (packs from owned Stash)`;
        pBtn.append(
          createEl('strong', 'belt-preset-name', preset.name),
          createEl('span', 'belt-preset-sub', preset.desc)
        );
        pBtn.addEventListener('click', () => {
          audio.unlock();
          const res = applyBeltPreset(save, preset.id);
          if (!res.ok) return;
          writeSave(save);
          audio.playClick(true);
          showToast(
            res.beltUsed > 0
              ? `${preset.name} kit loaded (${res.beltUsed}/${res.beltCap} slots).`
              : `No matching gadgets in Stash for ${preset.name}.`,
            2.1
          );
          renderShop(mode, 'gear');
        });
        presetBtns.appendChild(pBtn);
      }
      presetsBar.appendChild(presetBtns);

      els.shopBeltBar.append(head, slotsRow, presetsBar);
    }

    // Safe Room Stash Staging Dock
    if (els.shopStashDeck) {
      els.shopStashDeck.replaceChildren();
      const head = createEl('div', 'bay-panel-head');
      const titleGrp = createEl('div', 'bay-panel-heading');
      titleGrp.append(
        createEl('span', 'arm-kicker', 'SAFE ROOM STASH · 100% PROTECTED'),
        createEl('strong', 'bay-panel-title', `${stashTotal} Stored Gadget${stashTotal === 1 ? '' : 's'}`)
      );

      const actions = createEl('div', 'stash-dock-actions');
      const autoBtn = document.createElement('button');
      autoBtn.type = 'button';
      autoBtn.className = 'arm-action-btn arm-btn-gold';
      autoBtn.append(createIconEl('pack', 'arm-btn-ico'), document.createTextNode('Auto-Pack Belt'));
      autoBtn.disabled = beltUsed >= beltCap || stashTotal <= 0;
      autoBtn.addEventListener('click', () => {
        audio.unlock();
        const res = tryAutoPackBelt(save);
        if (!res.ok) return;
        writeSave(save);
        audio.playPickup(false);
        showToast(`Auto-packed ${res.packed} gadget(s) from Stash onto Belt ($0)!`, 2.2);
        renderShop(mode, 'gear');
      });

      const unpackBtn = document.createElement('button');
      unpackBtn.type = 'button';
      unpackBtn.className = 'arm-action-btn arm-btn-subtle';
      unpackBtn.append(createIconEl('unpack', 'arm-btn-ico'), document.createTextNode('Unpack All'));
      unpackBtn.disabled = beltUsed <= 0;
      unpackBtn.addEventListener('click', () => {
        audio.unlock();
        const res = tryUnpackAllToStash(save);
        if (!res.ok) return;
        writeSave(save);
        audio.playClick(false);
        showToast(`Moved ${res.moved} gadget(s) safely into Stash.`, 2.0);
        renderShop(mode, 'gear');
      });
      actions.append(autoBtn, unpackBtn);
      head.append(titleGrp, actions);

      // Quick Stash Stock Strip (1-tap Pack onto Belt!)
      const stashStrip = createEl('div', 'stash-stock-strip');
      let anyStash = false;
      for (const def of CONSUMABLE_DEFS) {
        const qty = save.stash?.[def.id] || 0;
        if (qty <= 0) continue;
        anyStash = true;
        const beltCount = save.inventory?.[def.id] || 0;
        const canPack = beltUsed < beltCap && beltCount < def.maxCarry;
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'stash-item-tile';
        chip.disabled = !canPack;
        chip.title = canPack ? `Tap to pack 1× ${def.name} onto Active Belt` : 'Belt full or item max carry reached';
        chip.append(
          makeImg(GADGET_ART_MAP[def.id], def.name, 'stash-tile-img'),
          createEl('span', 'stash-tile-qty', `×${qty}`),
          createEl('span', 'stash-tile-act', canPack ? '+ BELT' : 'MAX')
        );
        if (canPack) {
          chip.addEventListener('click', () => {
            audio.unlock();
            const res = tryPackFromStash(save, def.id);
            if (!res.ok) return;
            writeSave(save);
            audio.playPickup(false);
            renderShop(mode, 'gear');
          });
        }
        stashStrip.appendChild(chip);
      }
      if (!anyStash) {
        stashStrip.appendChild(
          createEl('span', 'stash-empty-copy', 'Safe Room Stash is empty. Buy Field Gear or discounted Supply Crates below.')
        );
      }

      els.shopStashDeck.append(head, stashStrip);
    }
  }

  function renderStashAndMarket(save, mode) {
    renderBeltAndStashBay(save, mode);

    // Marketplace Section Filter Bar
    if (els.armoryMarketToolbar) {
      els.armoryMarketToolbar.replaceChildren();
      const seg = createEl('div', 'armory-seg-group');
      const secOpts = [
        { id: 'all', label: 'All Marketplace' },
        { id: 'black', label: 'Black Market' },
        { id: 'bundles', label: 'Supply Crates' },
        { id: 'gear', label: 'Field Gear (6)' },
      ];
      for (const opt of secOpts) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `armory-seg-btn${marketSectionFilter === opt.id ? ' active' : ''}`;
        btn.textContent = opt.label;
        btn.addEventListener('click', () => {
          audio.unlock();
          audio.playClick(true);
          marketSectionFilter = opt.id;
          renderStashAndMarket(save, mode);
        });
        seg.appendChild(btn);
      }
      els.armoryMarketToolbar.appendChild(seg);
    }

    if (els.marketBlackSection) {
      els.marketBlackSection.classList.toggle(
        'hidden',
        marketSectionFilter !== 'all' && marketSectionFilter !== 'black'
      );
    }
    if (els.marketBundlesSection) {
      els.marketBundlesSection.classList.toggle(
        'hidden',
        marketSectionFilter !== 'all' && marketSectionFilter !== 'bundles'
      );
    }
    if (els.marketGearSection) {
      els.marketGearSection.classList.toggle(
        'hidden',
        marketSectionFilter !== 'all' && marketSectionFilter !== 'gear'
      );
    }

    // Black Market Reroll CTA + 4 Offers
    const offers = getBlackMarketOffers(save.blackMarket, save.inventory);
    if (els.btnRerollMarket) {
      els.btnRerollMarket.replaceChildren();
      els.btnRerollMarket.appendChild(createIconEl('reroll', 'arm-btn-ico'));
      if (offers.rerolled || offers.rerollCost === null) {
        els.btnRerollMarket.appendChild(
          document.createTextNode(`Max Rerolls (${offers.rerollCount}/${offers.maxRerolls})`)
        );
        els.btnRerollMarket.disabled = true;
      } else if (save.bankedCash < offers.rerollCost) {
        els.btnRerollMarket.appendChild(
          document.createTextNode(`Reroll #${offers.rerollCount + 1} ($${offers.rerollCost})`)
        );
        els.btnRerollMarket.disabled = true;
      } else {
        els.btnRerollMarket.appendChild(
          document.createTextNode(`Reroll #${offers.rerollCount + 1} — $${offers.rerollCost}`)
        );
        els.btnRerollMarket.disabled = false;
      }
    }

    if (els.blackMarketGrid) {
      els.blackMarketGrid.replaceChildren();
      els.blackMarketGrid.append(
        buildContrabandCard(save, offers.contraband, mode),
        buildScrapDealCard(save, offers.scrapDeal, mode),
        buildInsuranceCard(save, offers.insurance, mode),
        buildBountyCard(save, offers.bountyContract, mode)
      );
    }

    // Smart Restock Header Button + Supply Crates
    const beltUsed = getBeltUsed(save);
    const beltCap = getBeltCapacity(save);
    if (els.btnQuickRestock) {
      const plan = getSmartRestockPlan(save);
      if (beltUsed >= beltCap) {
        els.btnQuickRestock.textContent = `Belt Full (${beltUsed}/${beltCap})`;
        els.btnQuickRestock.disabled = true;
      } else if (plan.totalItems <= 0) {
        els.btnQuickRestock.textContent = 'Core Kit Packed';
        els.btnQuickRestock.disabled = true;
      } else if (plan.totalCost === 0) {
        els.btnQuickRestock.textContent = `Smart Restock (${plan.fromStash.length}× Stash) — $0`;
        els.btnQuickRestock.disabled = false;
      } else if (save.bankedCash < plan.totalCost) {
        els.btnQuickRestock.textContent = `Smart Restock (Need $${plan.totalCost - save.bankedCash})`;
        els.btnQuickRestock.disabled = true;
      } else {
        const tag =
          plan.fromStash.length > 0
            ? `${plan.fromStash.length} Stash + ${plan.toBuy.length} Buy`
            : `${plan.toBuy.length}× -20%`;
        els.btnQuickRestock.textContent = `Smart Restock (${tag}) — $${plan.totalCost}`;
        els.btnQuickRestock.disabled = false;
      }
    }

    els.bundleGrid.replaceChildren();
    for (const b of BUNDLE_DEFS) {
      els.bundleGrid.appendChild(buildBundleCard(save, b, mode));
    }

    // Field Gear Category Sub-filters
    if (els.armoryGearSubfilters) {
      els.armoryGearSubfilters.replaceChildren();
      const cats = [
        { id: 'all', label: 'All' },
        { id: 'tactical', label: 'Tactical' },
        { id: 'stealth', label: 'Stealth' },
        { id: 'utility', label: 'Utility' },
      ];
      for (const c of cats) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `armory-subfilter-btn${gearCategoryFilter === c.id ? ' active' : ''}`;
        btn.textContent = c.label;
        btn.addEventListener('click', () => {
          audio.unlock();
          audio.playClick(true);
          gearCategoryFilter = c.id;
          renderStashAndMarket(save, mode);
        });
        els.armoryGearSubfilters.appendChild(btn);
      }
    }

    // Field Gear Marketplace Catalog
    els.consumableGrid.replaceChildren();
    for (const def of CONSUMABLE_DEFS) {
      const catMeta = CONSUMABLE_CATEGORY_META[def.id] || {
        category: 'tactical',
        rarity: 'COMMON',
        rarityKey: 'common',
        statA: '',
        statB: '',
      };
      if (gearCategoryFilter !== 'all' && catMeta.category !== gearCategoryFilter) continue;

      const beltCount = save.inventory?.[def.id] || 0;
      const stashCount = save.stash?.[def.id] || 0;
      const sellPrice = Math.round(def.cost * 0.5);
      const scrapYield = def.scrapValue || Math.max(5, Math.round(def.cost * 0.08));
      const hasMk2 = Boolean(save.gadgetBlueprints?.[def.id]);
      const rarityKey = hasMk2 ? 'legendary' : catMeta.rarityKey;
      const rarityLbl = hasMk2 ? 'MK.II MASTERWORK' : catMeta.rarity;

      const card = createEl('article', `arm-gear-card rarity-${rarityKey}${hasMk2 ? ' has-mk2' : ''}`);

      const topStage = createEl('div', 'arm-gear-top');
      const artWrap = createEl('div', 'arm-gear-art-wrap');
      artWrap.append(
        makeImg(GADGET_ART_MAP[def.id], def.name, 'arm-gear-img'),
        createEl('span', 'arm-gear-key', `KEY ${def.key}`)
      );

      const headerInfo = createEl('div', 'arm-gear-info');
      headerInfo.append(
        createEl('span', `arm-rarity-text is-${rarityKey}`, rarityLbl),
        createEl('strong', 'arm-card-title', hasMk2 ? `${def.name} Mk.II` : def.name),
        createEl('div', 'arm-gear-specs', `${catMeta.statA} · ${catMeta.statB}`),
        createEl('div', 'arm-gear-counts', `Stash ${stashCount}/${STASH_MAX_PER_ITEM} · Belt ${beltCount}/${def.maxCarry}`)
      );
      topStage.append(artWrap, headerInfo);

      const desc = createEl('p', 'arm-card-desc', def.desc);

      const primaryRow = createEl('div', 'arm-gear-actions');
      const buyBtn = document.createElement('button');
      buyBtn.type = 'button';
      buyBtn.className = 'arm-card-cta';
      if (stashCount >= STASH_MAX_PER_ITEM) {
        buyBtn.textContent = 'Stash Full';
        buyBtn.disabled = true;
      } else {
        const short = Math.max(0, def.cost - save.bankedCash);
        buyBtn.textContent = short > 0 ? `Need $${short}` : `Buy → Stash $${def.cost}`;
        buyBtn.disabled = short > 0;
        buyBtn.addEventListener('click', () => {
          audio.unlock();
          const res = tryBuyToStash(save, def.id);
          if (!res.ok) return;
          writeSave(save);
          audio.playPurchase();
          renderShop(mode, 'gear');
        });
      }

      const packBtn = document.createElement('button');
      packBtn.type = 'button';
      packBtn.className = 'arm-card-cta is-pack';
      if (stashCount <= 0) {
        packBtn.textContent = 'No Stash';
        packBtn.disabled = true;
      } else if (beltCount >= def.maxCarry) {
        packBtn.textContent = 'Item Max';
        packBtn.disabled = true;
      } else if (beltUsed >= beltCap) {
        packBtn.textContent = 'Belt Full';
        packBtn.disabled = true;
      } else {
        packBtn.textContent = 'Pack → Belt';
        packBtn.addEventListener('click', () => {
          audio.unlock();
          const res = tryPackFromStash(save, def.id);
          if (!res.ok) return;
          writeSave(save);
          audio.playPickup(false);
          renderShop(mode, 'gear');
        });
      }
      primaryRow.append(buyBtn, packBtn);

      card.append(topStage, desc, primaryRow);

      if (stashCount > 0 || beltCount > 0) {
        const secRow = createEl('div', 'arm-gear-subactions');
        if (beltCount > 0) {
          const unpBtn = document.createElement('button');
          unpBtn.type = 'button';
          unpBtn.className = 'arm-sub-btn is-unpack';
          unpBtn.textContent = 'Unpack → Stash';
          unpBtn.disabled = stashCount >= STASH_MAX_PER_ITEM;
          unpBtn.addEventListener('click', () => {
            audio.unlock();
            const res = tryUnpackToStash(save, def.id);
            if (!res.ok) return;
            writeSave(save);
            audio.playClick(false);
            renderShop(mode, 'gear');
          });
          secRow.appendChild(unpBtn);
        }
        if (stashCount > 0) {
          const sellBtn = document.createElement('button');
          sellBtn.type = 'button';
          sellBtn.className = 'arm-sub-btn is-sell';
          sellBtn.textContent = `Sell +$${sellPrice}`;
          sellBtn.addEventListener('click', () => {
            audio.unlock();
            const res = trySellFromStash(save, def.id);
            if (!res.ok) return;
            writeSave(save);
            audio.playPickup(false);
            showToast(`Sold 1× ${def.name} from Stash for +$${res.refund}`, 1.8);
            renderShop(mode, 'gear');
          });

          const dismBtn = document.createElement('button');
          dismBtn.type = 'button';
          dismBtn.className = 'arm-sub-btn is-dismantle';
          dismBtn.textContent = `Dismantle +${scrapYield} Scrap`;
          dismBtn.addEventListener('click', () => {
            audio.unlock();
            const res = tryDismantleFromStash(save, def.id);
            if (!res.ok) return;
            writeSave(save);
            audio.playClick(true);
            showToast(`Dismantled 1× ${def.name} into +${res.scrapYield} Salvage Scrap!`, 2.0);
            renderShop(mode, 'gear');
          });
          secRow.append(sellBtn, dismBtn);
        }
        card.appendChild(secRow);
      }

      els.consumableGrid.appendChild(card);
    }
  }

  // =========================================================================
  // MASTER RENDER ENTRYPOINT
  // =========================================================================
  function renderShop(mode, initialTab = null) {
    const save = getSave();
    const currentSector = getCurrentSector();
    const lastReport = getLastReport();

    shopMode = mode;
    if (initialTab) shopActiveTab = initialTab;
    else if (mode === 'EXTRACTED' && !shopActiveTab) shopActiveTab = 'featured';

    if (!inspectedOpId) inspectedOpId = save.equippedSuit || 'scavenger';
    if (!talentOpId) talentOpId = save.equippedSuit || 'scavenger';

    hideAllOverlays();
    els.shopOverlay.classList.remove('hidden');
    setGameplayChromeVisible(false);
    audio.setAmbient(false);
    switchShopTab(shopActiveTab);

    // Top Wallet Currency Readouts (paired with custom SVG icons in index.html)
    els.shopBank.textContent = `$${(save.bankedCash || 0).toLocaleString('en-US')}`;
    if (els.shopScrap) els.shopScrap.textContent = `${(save.salvageScrap || 0).toLocaleString('en-US')}`;
    if (els.shopCores) els.shopCores.textContent = `${(save.relicCores || 0).toLocaleString('en-US')}`;
    els.btnShareExtract.classList.toggle('hidden', mode !== 'EXTRACTED' || !lastReport);

    if (mode === 'EXTRACTED') {
      const prevSec = lastReport ? lastReport.sector : currentSector - 1;
      const chainTag =
        (lastReport?.deepFloorsCleared || 1) > 1 ? ` · ${lastReport.deepFloorsCleared}-Floor Deep Shift` : '';
      els.shopHeadline.textContent = lastReport?.isDaily
        ? `DAILY SHIFT EXTRACTED (+$${lastReport.cash})`
        : prevSec === 0
          ? `TUTORIAL COMPLETE (+$${lastReport?.cash || 0})`
          : `SECTOR ${String(prevSec).padStart(2, '0')} EXTRACTED${chainTag}`;
      els.shopSubhead.textContent = `Extraction Payout: +$${lastReport?.cash || 0} Credits`;
      const extras = [];
      if (lastReport?.scrapEarned > 0) extras.push(`+${lastReport.scrapEarned} Scrap`);
      if (lastReport?.coresEarned > 0) extras.push(`+${lastReport.coresEarned} Cores`);
      if (lastReport?.firstClearCoreAwarded) extras.push('First-Clear Core');
      if (lastReport?.surplusBonus > 0) {
        const tierPrefix = (lastReport?.overQuotaTier || 0) >= 2 ? `${lastReport.overQuotaLabel} ` : 'Surplus ';
        extras.push(`${tierPrefix}+$${lastReport.surplusBonus}`);
      }
      if (lastReport?.contractBonus > 0) extras.push(`${lastReport.contractName} +$${lastReport.contractBonus}`);
      if (lastReport?.wagerBonusCash > 0) extras.push(`Wager Won +$${lastReport.wagerBonusCash}`);
      else if (lastReport?.wagerResult?.active && !lastReport?.wagerResult?.won) extras.push('Wager Forfeited');
      if (lastReport?.streakBonus > 0) extras.push(`Streak +$${lastReport.streakBonus}`);
      if (lastReport?.objectiveBonus > 0) extras.push(`Objective +$${lastReport.objectiveBonus}`);
      if (lastReport?.rareBonus > 0) extras.push(`Anomaly +$${lastReport.rareBonus}`);
      if (lastReport?.bossBounty > 0) extras.push(`Warden Bounty +$${lastReport.bossBounty}`);
      if ((lastReport?.threatTier || 1) > 1) extras.push(`Threat T${lastReport.threatTier}`);
      if (lastReport?.farmingPenaltyApplied) extras.push('Low-Sector 0.65× Credits');
      const bonusLine = extras.length > 0 ? ` · ${extras.join(' · ')}` : '';
      els.shopSummary.textContent = `Base $${lastReport?.baseBag || 0}${bonusLine} · Streak ${save.streak || 0}`;
      els.btnNextSector.textContent = `Deploy Sector ${String(currentSector).padStart(2, '0')}`;
      if (els.btnRestockRedeploy) {
        const canQuickRestock = getBeltUsed(save) < getBeltCapacity(save) && getStashUsed(save) > 0;
        els.btnRestockRedeploy.classList.toggle('hidden', !canQuickRestock);
      }
      if (els.armoryDebriefStrip) {
        els.armoryDebriefStrip.classList.remove('is-browse');
        els.armoryDebriefStrip.classList.add('is-extracted');
        els.armoryDebriefStrip.classList.remove('hidden');
      }

      const juiceHost = els.armoryDebriefStrip?.querySelector('#armoryDebriefJuice');
      if (juiceHost) {
        if (debriefAnimRaf) {
          cancelAnimationFrame(debriefAnimRaf);
          debriefAnimRaf = null;
        }
        const model = buildExtractionDebriefModel(lastReport, save);
        juiceHost.replaceChildren();
        juiceHost.classList.remove('hidden');

        // 1. Stamped Sector Mastery Stars (non-tutorial runs)
        if (!model.isTutorial && model.stars > 0) {
          const starsWrap = createEl('div', 'debrief-stars-stamp');
          starsWrap.setAttribute('aria-label', `${model.stars} of 3 Mastery Stars Earned`);
          for (let i = 1; i <= 3; i++) {
            const star = createEl('span', `debrief-star${i <= model.stars ? ' is-earned' : ''}`, '★');
            star.style.setProperty('--star-idx', String(i - 1));
            starsWrap.appendChild(star);
          }
          juiceHost.appendChild(starsWrap);
        }

        // 2. Animated Tally Counter Chips (Credits, Scrap, Cores, Operator XP)
        const talliesRow = createEl('div', 'debrief-tallies-row');
        const counters = [];
        for (const m of model.metrics) {
          const chip = createEl('div', `debrief-tally-chip is-${m.accent}`);
          const lbl = createEl('span', 'debrief-tally-lbl', m.label);
          const valEl = createEl('strong', 'debrief-tally-val', `${m.prefix}${m.target.toLocaleString('en-US')}${m.suffix}`);
          chip.append(lbl, valEl);
          talliesRow.appendChild(chip);
          counters.push({ el: valEl, metric: m });
        }
        juiceHost.appendChild(talliesRow);

        // 3. Operator Level-Up Stamp Badge (clickable jump straight to Talents)
        if (model.leveledUp) {
          const lvBtn = document.createElement('button');
          lvBtn.type = 'button';
          lvBtn.className = 'debrief-lvup-stamp';
          lvBtn.textContent = model.talentReady
            ? `${model.operatorCodename} LV.${model.newLevel} · TALENT READY ▸`
            : `${model.operatorCodename} LEVEL UP · LV.${model.newLevel}`;
          lvBtn.addEventListener('click', () => {
            audio.unlock();
            audio.playClick(true);
            talentOpId = model.suitKey;
            renderShop(mode, 'talents');
          });
          juiceHost.appendChild(lvBtn);
        }

        // Smooth 650ms ease-out count-up animation once per extraction report
        const shouldAnimate =
          lastReport &&
          lastAnimatedReportRef !== lastReport &&
          !(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
        if (shouldAnimate) {
          lastAnimatedReportRef = lastReport;
          const startTs = performance.now();
          const durMs = 680;
          const stepTally = (now) => {
            const p = Math.min(1, (now - startTs) / durMs);
            for (const c of counters) {
              const cur = computeCountUpValue(c.metric.target, p);
              c.el.textContent = `${c.metric.prefix}${cur.toLocaleString('en-US')}${c.metric.suffix}`;
            }
            if (p < 1) {
              debriefAnimRaf = requestAnimationFrame(stepTally);
            } else {
              debriefAnimRaf = null;
            }
          };
          debriefAnimRaf = requestAnimationFrame(stepTally);
        }
      }
    } else {
      els.shopHeadline.textContent = 'SITE-09 ARMORY';
      els.shopSubhead.textContent = 'Armory, Operators & Black Market';
      els.shopSummary.textContent =
        'Credits fund gear, crates & insurance · Salvage Scrap crafts Rigs & Mk.II Blueprints · Relic Cores unlock Specialists & Masterwork Tiers';
      els.btnNextSector.textContent = `Play Sector ${String(currentSector).padStart(2, '0')}`;
      if (els.btnRestockRedeploy) {
        const canQuickRestock = getBeltUsed(save) < getBeltCapacity(save) && getStashUsed(save) > 0;
        els.btnRestockRedeploy.classList.toggle('hidden', !canQuickRestock);
      }
      if (els.armoryDebriefStrip) {
        els.armoryDebriefStrip.classList.remove('is-extracted');
        els.armoryDebriefStrip.classList.add('is-browse');
        els.armoryDebriefStrip.classList.toggle('hidden', shopActiveTab !== 'featured');
      }
      const juiceHost = els.armoryDebriefStrip?.querySelector('#armoryDebriefJuice');
      if (juiceHost) {
        if (debriefAnimRaf) {
          cancelAnimationFrame(debriefAnimRaf);
          debriefAnimRaf = null;
        }
        juiceHost.replaceChildren();
        juiceHost.classList.add('hidden');
      }
    }

    // Render all 5 Armory Panes
    renderFeaturedStorefront(save, mode);
    renderOperatorsShowcase(save, mode);
    renderTalentStudio({
      container: els.armoryTalentRoot,
      save,
      selectedOpId: talentOpId,
      selectedNodeKey: talentNodeKey,
      onSelectOp: (id) => {
        talentOpId = id;
        talentNodeKey = '1a';
        renderShop(mode, 'talents');
      },
      onSelectNode: (key) => {
        talentNodeKey = key;
        renderShop(mode, 'talents');
      },
      onOpenOperator: (id) => {
        inspectedOpId = id;
        switchShopTab('suits');
        renderShop(mode, 'suits');
      },
      onMutated: () => renderShop(mode, 'talents'),
      audio,
      showToast,
      createEl,
    });
    renderRigsAndBlueprints(save, mode);
    renderStashAndMarket(save, mode);
  }

  return {
    switchShopTab,
    computeRestockPlan,
    quickRestock,
    rerollMarket,
    renderShop,
  };
}
