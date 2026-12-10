import { loadOperatorSuitAsset } from './assets.js';
import { CONTRACT_BY_ID, getBlackMarketOffers } from './blackMarket.js';
import {
  BUNDLE_DEFS,
  CONSUMABLE_DEFS,
  SUIT_DEFS,
  UPGRADE_DEFS,
  getBeltCapacity,
  getBeltRemaining,
  getBeltUsed,
  getBundleQuote,
  getOperatorLevelInfo,
  getUpgradePreview,
  getUpgradeRequirement,
  hasClearedSector,
  tryAcceptBountyContract,
  tryPurchaseBlackMarketGear,
  tryPurchaseBundle,
  tryPurchaseConsumable,
  tryPurchaseInsurance,
  tryPurchaseSuit,
  tryPurchaseUpgrade,
  tryRerollBlackMarket,
  trySellConsumable,
  writeSave,
} from './upgrades.js';

const UPGRADE_ICON_MAP = {
  lens: { sheet: 'ico-fx', idx: 0 },
  boots: { sheet: 'ico-props', idx: 6 },
  exo: { sheet: 'ico-items', idx: 1 },
  belt: { sheet: 'ico-items', idx: 2 },
  decoys: { sheet: 'ico-props', idx: 11 },
  sonar: { sheet: 'ico-props', idx: 12 },
};

const CONSUMABLE_ICON_MAP = {
  flare: { sheet: 'ico-fx', idx: 0 },
  emp: { sheet: 'ico-props', idx: 13 },
  cell: { sheet: 'ico-items', idx: 4 },
  adrenaline: { sheet: 'ico-items', idx: 1 },
  sensor: { sheet: 'ico-props', idx: 12 },
  smoke: { sheet: 'ico-fx', idx: 5 },
};

function formatDualShortfall(cashShort, coreShort) {
  const parts = [];
  if (cashShort > 0) parts.push(`$${cashShort}`);
  if (coreShort > 0) parts.push(`${coreShort}◆`);
  return parts.length > 0 ? `NEED ${parts.join(' + ')}` : '';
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
  let shopActiveTab = 'suits';

  function switchShopTab(tab) {
    shopActiveTab = tab;
    els.tabShopSuits.classList.toggle('active', tab === 'suits');
    els.tabShopUpgrades.classList.toggle('active', tab === 'upgrades');
    els.tabShopGear.classList.toggle('active', tab === 'gear');
    els.shopSuitsPane.classList.toggle('hidden', tab !== 'suits');
    els.shopUpgradesPane.classList.toggle('hidden', tab !== 'upgrades');
    els.shopGearPane.classList.toggle('hidden', tab !== 'gear');
  }

  function createStatBarEl(label, val) {
    const pct = Math.min(100, Math.max(15, (val / 5) * 100));
    const row = createEl('div', 'op-stat-row');
    const track = createEl('div', 'op-stat-track');
    const fill = createEl('div', 'op-stat-fill');
    fill.style.width = `${pct}%`;
    track.appendChild(fill);
    row.append(createEl('span', '', label), track);
    return row;
  }

  function computeRestockPlan() {
    const save = getSave();
    const targets = ['flare', 'cell', 'emp'];
    const plan = [];
    let budget = save.bankedCash;
    let beltLeft = getBeltRemaining(save);
    for (const id of targets) {
      if (beltLeft <= 0) break;
      const def = CONSUMABLE_DEFS.find((c) => c.id === id);
      if (!def) continue;
      const count = save.inventory[id] || 0;
      if (count < def.maxCarry && budget >= def.cost) {
        plan.push(def);
        budget -= def.cost;
        beltLeft -= 1;
      }
    }
    const totalCost = plan.reduce((acc, d) => acc + d.cost, 0);
    const beltFull = getBeltRemaining(save) <= 0;
    const allFull =
      beltFull ||
      targets.every((id) => {
        const def = CONSUMABLE_DEFS.find((c) => c.id === id);
        return (save.inventory[id] || 0) >= (def ? def.maxCarry : 3);
      });
    return { plan, totalCost, allFull, beltFull };
  }

  function quickRestock() {
    const save = getSave();
    audio.unlock();
    const restock = computeRestockPlan();
    if (restock.plan.length === 0 || save.bankedCash < restock.totalCost) return;
    save.bankedCash -= restock.totalCost;
    for (const def of restock.plan) {
      save.inventory[def.id] = Math.min(def.maxCarry, (save.inventory[def.id] || 0) + 1);
    }
    writeSave(save);
    audio.playPurchase();
    showToast(`Packed ${restock.plan.map((d) => d.name).join(', ')} into Belt!`, 2.4);
    renderShop(shopMode, 'gear');
  }

  function rerollMarket() {
    const save = getSave();
    audio.unlock();
    const res = tryRerollBlackMarket(save);
    if (!res.ok) return;
    writeSave(save);
    audio.playPurchase();
    showToast('Black Market broker rotated fresh stock!', 2.4);
    renderShop(shopMode, 'gear');
  }

  function renderShop(mode, initialTab = null) {
    const save = getSave();
    const currentSector = getCurrentSector();
    const lastReport = getLastReport();

    shopMode = mode;
    if (initialTab) shopActiveTab = initialTab;
    hideAllOverlays();
    els.shopOverlay.classList.remove('hidden');
    setGameplayChromeVisible(false);
    audio.setAmbient(false);
    switchShopTab(shopActiveTab);

    els.shopBank.textContent = `$${save.bankedCash}`;
    if (els.shopCores) els.shopCores.textContent = `${save.relicCores || 0}◆`;
    els.btnShareExtract.classList.toggle('hidden', mode !== 'EXTRACTED' || !lastReport);

    if (mode === 'EXTRACTED') {
      const prevSec = lastReport ? lastReport.sector : currentSector - 1;
      els.shopHeadline.textContent = lastReport?.isDaily
        ? `DAILY SHIFT EXTRACTED (+$${lastReport.cash})`
        : prevSec === 0
          ? `TUTORIAL COMPLETE (+$${lastReport?.cash || 0})`
          : `SECTOR ${String(prevSec).padStart(2, '0')} EXTRACTED (+$${lastReport?.cash || 0})`;
      els.shopSubhead.textContent = 'ARMORY & BLACK MARKET';
      const extras = [];
      if (lastReport?.surplusBonus > 0) {
        const tierPrefix =
          (lastReport?.overQuotaTier || 0) >= 2 ? `${lastReport.overQuotaLabel} ` : 'Surplus ';
        extras.push(`${tierPrefix}+$${lastReport.surplusBonus}`);
      }
      if (lastReport?.contractBonus > 0) {
        extras.push(`${lastReport.contractName} +$${lastReport.contractBonus}`);
      }
      if (lastReport?.wagerBonusCash > 0) {
        extras.push(`Wager Won +$${lastReport.wagerBonusCash}`);
      } else if (lastReport?.wagerResult?.active && !lastReport?.wagerResult?.won) {
        extras.push('Wager Forfeited');
      }
      if (lastReport?.streakBonus > 0) extras.push(`Streak +$${lastReport.streakBonus}`);
      if (lastReport?.closeCallBonus > 0) extras.push(`Close Calls +$${lastReport.closeCallBonus}`);
      if (lastReport?.objectiveBonus > 0) extras.push(`Objective +$${lastReport.objectiveBonus}`);
      if (lastReport?.rareBonus > 0) extras.push(`Anomaly +$${lastReport.rareBonus}`);
      if (lastReport?.bossBounty > 0) extras.push(`Warden Bounty +$${lastReport.bossBounty}`);
      if (lastReport?.coresEarned > 0) extras.push(`+${lastReport.coresEarned}◆ Cores`);
      const bonusLine = extras.length > 0 ? ` (${extras.join(', ')})` : '';
      els.shopSummary.textContent = `Base $${lastReport?.baseBag || 0}${bonusLine} • Streak: ${save.streak || 0}. Credits ($) fund gear & rigs; Relic Cores (◆) unlock Specialists & Masterwork tiers.`;
      els.btnNextSector.textContent = `DESCEND TO SECTOR ${String(currentSector).padStart(2, '0')}`;
    } else {
      els.shopHeadline.textContent = 'ARMORY & BLACK MARKET';
      els.shopSubhead.textContent = 'OPERATORS, 5-TIER RIGS & TACTICAL BELT';
      els.shopSummary.textContent =
        'Credits ($) buy gear, insurance, contracts & Tiers 1–3. Relic Cores (◆) + Sector Clears unlock Specialists & Masterwork Tiers 4–5.';
      els.btnNextSector.textContent = `PLAY SECTOR ${String(currentSector).padStart(2, '0')}`;
    }

    // Tab 1: 6 Playable Operators (Sector Clearance + Credits AND Relic Cores)
    els.suitGrid.replaceChildren();
    for (const def of SUIT_DEFS) {
      const owned = Boolean(save.ownedSuits?.[def.id]);
      const equipped = save.equippedSuit === def.id;
      const lvInfo = getOperatorLevelInfo(save.operatorXp?.[def.id] || 0);
      const isStarter = def.cost === 0;
      const sectorUnlocked = hasClearedSector(save, def.reqClearedSector || 0);
      const card = createEl('div', `shop-op-card${equipped ? ' equipped' : ''}${!owned && !sectorUnlocked ? ' locked-tier' : ''}`);
      card.style.setProperty('--op-accent', def.accent || '#f59e0b');

      const opTop = createEl('div', 'shop-op-top');
      const portrait = createEl('img', 'op-portrait-lg');
      portrait.src = `./assets/portrait_${def.id}.png`;
      portrait.alt = def.name;
      const meta = createEl('div', 'shop-op-meta');
      const cardTop = createEl('div', 'op-card-top');
      const code = createEl('div', 'shop-op-code', `${def.codename} • ${def.gender}`);
      if (isStarter) code.appendChild(createEl('span', 'op-starter-tag', 'FREE'));
      else if (!owned && !sectorUnlocked) {
        code.appendChild(createEl('span', 'op-gate-tag', `REQ S0${def.reqClearedSector}`));
      }
      cardTop.append(code, createEl('span', 'op-lv-pill', `LV.${lvInfo.level}/10`));
      const xpTrack = createEl('div', 'op-xp-track');
      const xpFill = createEl('div', 'op-xp-fill');
      xpFill.style.width = `${lvInfo.pct}%`;
      xpTrack.appendChild(xpFill);
      meta.append(
        cardTop,
        createEl('div', 'shop-op-name', def.name),
        createEl('span', 'op-perk-pill', def.perk),
        xpTrack
      );
      opTop.append(portrait, meta);

      const bars = createEl('div', 'op-stat-bars');
      bars.append(
        createStatBarEl('SPD', def.stats.speed),
        createStatBarEl('STLT', def.stats.stealth),
        createStatBarEl('SHLD', def.stats.shield),
        createStatBarEl('BAT', def.stats.battery)
      );
      card.append(opTop, bars, createEl('p', 'upgrade-desc', def.desc));

      if (equipped) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'upgrade-btn';
        btn.textContent = 'EQUIPPED ✓';
        btn.disabled = true;
        card.appendChild(btn);
      } else if (owned) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'upgrade-btn';
        btn.textContent = `EQUIP ${def.codename}`;
        btn.addEventListener('click', () => {
          audio.unlock();
          save.equippedSuit = def.id;
          loadOperatorSuitAsset(def.id);
          writeSave(save);
          audio.playPickup(false);
          renderShop(mode);
        });
        card.appendChild(btn);
      } else {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `upgrade-btn${sectorUnlocked ? ' btn-dual-cost' : ''}`;
        if (!sectorUnlocked) {
          btn.textContent = `LOCKED · CLEAR S0${def.reqClearedSector} ($${def.cost} + ${def.coreCost}◆)`;
          btn.disabled = true;
        } else {
          const cashShort = Math.max(0, def.cost - save.bankedCash);
          const coreShort = Math.max(0, (def.coreCost || 0) - (save.relicCores || 0));
          const shortfall = formatDualShortfall(cashShort, coreShort);
          btn.textContent = shortfall
            ? `${shortfall} ($${def.cost} + ${def.coreCost}◆)`
            : `RECRUIT — $${def.cost} + ${def.coreCost}◆`;
          btn.disabled = cashShort > 0 || coreShort > 0;
          btn.addEventListener('click', () => {
            audio.unlock();
            const res = tryPurchaseSuit(save, def.id);
            if (!res.ok) return;
            loadOperatorSuitAsset(def.id);
            writeSave(save);
            audio.playPurchase();
            showToast(
              `${def.codename} recruited ($${res.spentCash} + ${res.spentCores}◆) & equipped!`,
              2.8
            );
            renderShop(mode);
          });
        }
        card.appendChild(btn);
      }
      els.suitGrid.appendChild(card);
    }

    // Tab 2: 6 Permanent Rig Upgrades (5 Tiers: Standard Lv1-3 + Masterwork/Apex Lv4-5)
    els.upgradeGrid.replaceChildren();
    for (const def of UPGRADE_DEFS) {
      const lvl = save.upgrades[def.id] || 0;
      const req = getUpgradeRequirement(def, lvl);
      const preview = getUpgradePreview(save, def);
      const ico = UPGRADE_ICON_MAP[def.id] || { sheet: 'ico-items', idx: 0 };
      const isMasterworkNext = Boolean(req?.isMasterwork);
      const sectorUnlocked = req ? hasClearedSector(save, req.reqClearedSector) : true;
      const card = createEl(
        'div',
        `upgrade-card${isMasterworkNext ? ' masterwork-card' : ''}${req && !sectorUnlocked ? ' locked-tier' : ''}`
      );
      const body = createEl('div');
      const headRow = createEl('div', 'upgrade-head-row');
      const icoSpan = createEl('span', `sprite-ico sprite-ico-sm ${ico.sheet}`);
      icoSpan.style.setProperty('--idx', String(ico.idx));
      const headBody = createEl('div', 'upgrade-head-body');
      const top = createEl('div', 'upgrade-top');
      top.append(
        createEl('span', 'upgrade-title', def.name),
        createEl('span', 'upgrade-lvl', `LVL ${lvl}/${def.maxLevel}`)
      );
      const pips = createEl('div', 'level-pips');
      for (let i = 0; i < def.maxLevel; i++) {
        const tierCls = i >= 3 ? ' masterwork-pip' : '';
        pips.appendChild(createEl('span', `level-pip${tierCls}${i < lvl ? ' filled' : ''}`));
      }
      headBody.append(top, pips);
      headRow.append(icoSpan, headBody);
      body.append(
        headRow,
        createEl('span', 'upgrade-preview-pill', preview),
        createEl('p', 'upgrade-desc', def.desc)
      );
      card.appendChild(body);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `upgrade-btn${isMasterworkNext && sectorUnlocked ? ' btn-core' : ''}`;
      if (!req) {
        btn.textContent = 'MAX APEX TIER ✓';
        btn.disabled = true;
      } else if (!sectorUnlocked) {
        const coreSuffix = req.coreCost > 0 ? ` + ${req.coreCost}◆` : '';
        btn.textContent = `LOCKED · CLEAR S0${req.reqClearedSector} ($${req.cost}${coreSuffix})`;
        btn.disabled = true;
      } else {
        const cashShort = Math.max(0, req.cost - save.bankedCash);
        const coreShort = Math.max(0, req.coreCost - (save.relicCores || 0));
        const priceLabel = req.coreCost > 0 ? `$${req.cost} + ${req.coreCost}◆` : `$${req.cost}`;
        if (cashShort > 0 || coreShort > 0) {
          btn.textContent = `${formatDualShortfall(cashShort, coreShort)} (${priceLabel})`;
          btn.disabled = true;
        } else {
          btn.textContent = `${req.isMasterwork ? 'MASTERWORK' : 'UPGRADE'} — ${priceLabel}`;
          btn.disabled = false;
          btn.addEventListener('click', () => {
            audio.unlock();
            const res = tryPurchaseUpgrade(save, def.id);
            if (!res.ok) return;
            writeSave(save);
            audio.playPurchase();
            showToast(`${def.name} upgraded to LVL ${res.newLevel}!`, 2.2);
            renderShop(mode);
          });
        }
      }
      card.appendChild(btn);
      els.upgradeGrid.appendChild(card);
    }

    // Tab 3 Top: Tactical Belt Loadout & Policy Status Bar
    const beltUsed = getBeltUsed(save);
    const beltCap = getBeltCapacity(save);
    const beltPct = Math.min(100, Math.round((beltUsed / Math.max(1, beltCap)) * 100));
    if (els.shopBeltBar) {
      els.shopBeltBar.replaceChildren();
      const left = createEl('div', 'belt-meter-group');
      const header = createEl('div', 'belt-meter-head');
      header.append(
        createEl('span', 'belt-title', 'TACTICAL BELT LOADOUT'),
        createEl('strong', `belt-count${beltUsed >= beltCap ? ' full' : ''}`, `${beltUsed} / ${beltCap} SLOTS`)
      );
      const track = createEl('div', 'belt-track');
      const fill = createEl('div', `belt-fill${beltUsed >= beltCap ? ' full' : ''}`);
      fill.style.width = `${beltPct}%`;
      track.appendChild(fill);
      left.append(header, track);

      const badges = createEl('div', 'belt-policy-badges');
      badges.appendChild(
        createEl(
          'span',
          `policy-chip${save.rigInsured ? ' insured' : ' uninsured'}`,
          save.rigInsured ? 'INSURED · KIA PROTECTED' : 'UNINSURED · GEAR LOST ON KIA'
        )
      );
      if (save.activeBountyContract && CONTRACT_BY_ID[save.activeBountyContract]) {
        const activeC = CONTRACT_BY_ID[save.activeBountyContract];
        badges.appendChild(
          createEl(
            'span',
            'policy-chip wager-active',
            `WAGER: ${activeC.shortRule} (+$${activeC.payoutCash} +${activeC.payoutCores}◆)`
          )
        );
      }
      els.shopBeltBar.append(left, badges);
    }

    // Tab 3a: Rotating Black Market (Contraband Deal, Rig Insurance, High-Stakes Bounty Wager)
    const offers = getBlackMarketOffers(save.blackMarket);
    if (els.btnRerollMarket) {
      if (offers.rerolled) {
        els.btnRerollMarket.textContent = 'STOCK REROLLED ✓';
        els.btnRerollMarket.disabled = true;
      } else if (save.bankedCash < offers.rerollCost) {
        els.btnRerollMarket.textContent = `REROLL ($${offers.rerollCost})`;
        els.btnRerollMarket.disabled = true;
      } else {
        els.btnRerollMarket.textContent = `REROLL STOCK — $${offers.rerollCost}`;
        els.btnRerollMarket.disabled = false;
      }
    }

    if (els.blackMarketGrid) {
      els.blackMarketGrid.replaceChildren();

      // Card 1: Contraband Discounted Gear
      const cg = offers.contraband;
      const cgDef = CONSUMABLE_DEFS.find((c) => c.id === cg.itemId);
      const cgCount = save.inventory[cg.itemId] || 0;
      const cgCard = createEl('div', 'upgrade-card market-card');
      const cgBody = createEl('div');
      const cgTop = createEl('div', 'upgrade-top');
      cgTop.append(
        createEl('span', 'upgrade-title', cg.name),
        createEl('span', 'bundle-save-badge market-deal-badge', `-${cg.discountPct}% OFF`)
      );
      cgBody.append(
        cgTop,
        createEl('span', 'upgrade-preview-pill', `Was $${cg.originalCost} → Now $${cg.cost} • Stock: ${cg.sold ? 0 : 1}`),
        createEl('p', 'upgrade-desc', cg.desc)
      );
      cgCard.appendChild(cgBody);
      const cgBtn = document.createElement('button');
      cgBtn.type = 'button';
      cgBtn.className = 'upgrade-btn';
      if (cg.sold) {
        cgBtn.textContent = 'SOLD OUT ✓';
        cgBtn.disabled = true;
      } else if (cgDef && cgCount >= cgDef.maxCarry) {
        cgBtn.textContent = 'ITEM MAXED (3/3)';
        cgBtn.disabled = true;
      } else if (beltUsed >= beltCap) {
        cgBtn.textContent = `BELT FULL (${beltUsed}/${beltCap})`;
        cgBtn.disabled = true;
      } else if (save.bankedCash < cg.cost) {
        cgBtn.textContent = `NEED $${cg.cost - save.bankedCash}`;
        cgBtn.disabled = true;
      } else {
        cgBtn.textContent = `BUY CONTRABAND — $${cg.cost}`;
        cgBtn.addEventListener('click', () => {
          audio.unlock();
          const res = tryPurchaseBlackMarketGear(save);
          if (!res.ok) return;
          writeSave(save);
          audio.playPurchase();
          showToast(`Bought ${cg.name} for $${cg.cost}!`, 2.2);
          renderShop(mode, 'gear');
        });
      }
      cgCard.appendChild(cgBtn);
      els.blackMarketGrid.appendChild(cgCard);

      // Card 2: Rig Loadout Insurance
      const ins = offers.insurance;
      const insCard = createEl('div', `upgrade-card market-card${save.rigInsured ? ' insured-active' : ''}`);
      const insBody = createEl('div');
      const insTop = createEl('div', 'upgrade-top');
      insTop.append(
        createEl('span', 'upgrade-title', ins.name),
        createEl('span', 'bundle-save-badge insurance-badge', save.rigInsured ? 'ACTIVE ✓' : 'KIA COVER')
      );
      insBody.append(
        insTop,
        createEl('span', 'upgrade-preview-pill', 'Drone recovers all unused Belt gear if KIA'),
        createEl('p', 'upgrade-desc', ins.desc)
      );
      insCard.appendChild(insBody);
      const insBtn = document.createElement('button');
      insBtn.type = 'button';
      insBtn.className = 'upgrade-btn';
      if (save.rigInsured) {
        insBtn.textContent = 'POLICY ACTIVE ✓';
        insBtn.disabled = true;
      } else if (save.bankedCash < ins.cost) {
        insBtn.textContent = `NEED $${ins.cost - save.bankedCash}`;
        insBtn.disabled = true;
      } else {
        insBtn.textContent = `INSURE LOADOUT — $${ins.cost}`;
        insBtn.addEventListener('click', () => {
          audio.unlock();
          const res = tryPurchaseInsurance(save);
          if (!res.ok) return;
          writeSave(save);
          audio.playPurchase();
          showToast('Rig Loadout Insurance active — Belt protected on KIA!', 2.6);
          renderShop(mode, 'gear');
        });
      }
      insCard.appendChild(insBtn);
      els.blackMarketGrid.appendChild(insCard);

      // Card 3: High-Stakes Bounty Contract
      const bc = offers.bountyContract;
      const activeId = save.activeBountyContract;
      const activeObj = activeId ? CONTRACT_BY_ID[activeId] : null;
      const displayBc = activeObj || bc;
      const bcCard = createEl('div', `upgrade-card market-card wager-card${activeObj ? ' wager-locked' : ''}`);
      const bcBody = createEl('div');
      const bcTop = createEl('div', 'upgrade-top');
      bcTop.append(
        createEl('span', 'upgrade-title', displayBc.name),
        createEl(
          'span',
          'bundle-save-badge wager-badge',
          activeObj ? 'SIGNED ✓' : `WIN $${displayBc.payoutCash} + ${displayBc.payoutCores}◆`
        )
      );
      bcBody.append(
        bcTop,
        createEl('span', 'upgrade-preview-pill', `Rule: ${displayBc.shortRule} • Buy-in $${displayBc.buyIn}`),
        createEl('p', 'upgrade-desc', displayBc.desc)
      );
      bcCard.appendChild(bcBody);
      const bcBtn = document.createElement('button');
      bcBtn.type = 'button';
      bcBtn.className = 'upgrade-btn btn-core';
      if (activeObj) {
        bcBtn.textContent = 'CONTRACT ACTIVE FOR NEXT SHIFT ✓';
        bcBtn.disabled = true;
      } else if (save.bankedCash < bc.buyIn) {
        bcBtn.textContent = `NEED $${bc.buyIn - save.bankedCash} BUY-IN`;
        bcBtn.disabled = true;
      } else {
        bcBtn.textContent = `SIGN WAGER — $${bc.buyIn} BUY-IN`;
        bcBtn.addEventListener('click', () => {
          audio.unlock();
          const res = tryAcceptBountyContract(save);
          if (!res.ok) return;
          writeSave(save);
          audio.playPurchase();
          showToast(`Signed ${bc.name}! Meet "${bc.shortRule}" on your next extract.`, 3.0);
          renderShop(mode, 'gear');
        });
      }
      bcCard.appendChild(bcBtn);
      els.blackMarketGrid.appendChild(bcCard);
    }

    // Tab 3 Quick 1-Tap Restock Header Button (Belt-Aware)
    if (els.btnQuickRestock) {
      const restock = computeRestockPlan();
      if (restock.beltFull) {
        els.btnQuickRestock.textContent = `BELT FULL (${beltUsed}/${beltCap})`;
        els.btnQuickRestock.disabled = true;
      } else if (restock.allFull) {
        els.btnQuickRestock.textContent = 'CORE GEAR FULL ✓';
        els.btnQuickRestock.disabled = true;
      } else if (restock.plan.length === 0) {
        els.btnQuickRestock.textContent = 'RESTOCK (NEED $80+)';
        els.btnQuickRestock.disabled = true;
      } else {
        els.btnQuickRestock.textContent = `1-TAP RESTOCK (${restock.plan.length}x) — $${restock.totalCost}`;
        els.btnQuickRestock.disabled = false;
      }
    }

    // Tab 3b: Pro-Rated Supply Crate Bundles (Credit-Only, Zero Wasted Cash)
    els.bundleGrid.replaceChildren();
    for (const b of BUNDLE_DEFS) {
      const quote = getBundleQuote(save, b.id);
      const card = createEl('div', 'upgrade-card bundle-card');
      const body = createEl('div');
      const headRow = createEl('div', 'upgrade-head-row');
      const icoSpan = createEl('span', 'sprite-ico sprite-ico-sm ico-items');
      icoSpan.style.setProperty('--idx', '3');
      const headBody = createEl('div', 'upgrade-head-body');
      const top = createEl('div', 'upgrade-top');
      const badgeTxt =
        quote && quote.reason === 'ok'
          ? `SAVE $${quote.savings}${quote.isPartial ? ` (${quote.totalCount}x FIT)` : ''}`
          : b.saveText;
      top.append(createEl('span', 'upgrade-title', b.name), createEl('span', 'bundle-save-badge', badgeTxt));
      const detailLine =
        quote && quote.isPartial
          ? `Fits open Belt: ${quote.fittingItems.map((it) => `${it.qty}x ${it.name}`).join(' + ')} (pro-rated).`
          : b.desc;
      headBody.append(top, createEl('p', 'upgrade-desc', detailLine));
      headRow.append(icoSpan, headBody);
      body.append(headRow);
      card.appendChild(body);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'upgrade-btn';
      if (!quote || quote.reason === 'belt_full') {
        btn.textContent = `BELT FULL (${beltUsed}/${beltCap})`;
        btn.disabled = true;
      } else if (quote.reason === 'full') {
        btn.textContent = 'CRATE ITEMS MAXED';
        btn.disabled = true;
      } else {
        const short = Math.max(0, quote.cost - save.bankedCash);
        btn.textContent =
          short > 0
            ? `NEED $${short} MORE ($${quote.cost})`
            : `${quote.isPartial ? `BUY ${quote.totalCount}x PRORATED` : 'BUY CRATE'} — $${quote.cost}`;
        btn.disabled = short > 0;
        btn.addEventListener('click', () => {
          audio.unlock();
          const res = tryPurchaseBundle(save, b.id);
          if (!res.ok) return;
          writeSave(save);
          audio.playPurchase();
          showToast(
            `Packed ${res.granted.map((g) => `${g.qty}x ${g.name}`).join(', ')} for $${res.cost}!`,
            2.4
          );
          renderShop(mode, 'gear');
        });
      }
      card.appendChild(btn);
      els.bundleGrid.appendChild(card);
    }

    // Tab 3c: Single-Run Consumables (Belt-Aware Buy + Sell 50% Refund)
    els.consumableGrid.replaceChildren();
    for (const def of CONSUMABLE_DEFS) {
      const count = save.inventory[def.id] || 0;
      const sellPrice = Math.round(def.cost * 0.5);
      const ico = CONSUMABLE_ICON_MAP[def.id] || { sheet: 'ico-items', idx: 0 };
      const card = createEl('div', 'upgrade-card');
      const body = createEl('div');
      const headRow = createEl('div', 'upgrade-head-row');
      const icoSpan = createEl('span', `sprite-ico sprite-ico-sm ${ico.sheet}`);
      icoSpan.style.setProperty('--idx', String(ico.idx));
      const headBody = createEl('div', 'upgrade-head-body');
      const top = createEl('div', 'upgrade-top');
      top.append(
        createEl('span', 'upgrade-title', def.name),
        createEl('span', 'upgrade-lvl', `${count}/${def.maxCarry}`)
      );
      headBody.append(top, createEl('p', 'upgrade-desc', def.desc));
      headRow.append(icoSpan, headBody);
      body.append(headRow);
      card.appendChild(body);
      const row = document.createElement('div');
      row.className = 'consumable-actions';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'upgrade-btn';
      if (count >= def.maxCarry) {
        btn.textContent = 'STOCK FULL';
        btn.disabled = true;
      } else if (beltUsed >= beltCap) {
        btn.textContent = `BELT FULL (${beltUsed}/${beltCap})`;
        btn.disabled = true;
      } else {
        const short = Math.max(0, def.cost - save.bankedCash);
        btn.textContent = short > 0 ? `NEED $${short}` : `BUY — $${def.cost}`;
        btn.disabled = short > 0;
        btn.addEventListener('click', () => {
          audio.unlock();
          const res = tryPurchaseConsumable(save, def.id);
          if (!res.ok) return;
          writeSave(save);
          audio.playPurchase();
          renderShop(mode, 'gear');
        });
      }
      row.appendChild(btn);

      if (count > 0) {
        const sellBtn = document.createElement('button');
        sellBtn.type = 'button';
        sellBtn.className = 'upgrade-btn btn-sell';
        sellBtn.textContent = `SELL +$${sellPrice}`;
        sellBtn.addEventListener('click', () => {
          audio.unlock();
          const res = trySellConsumable(save, def.id);
          if (!res.ok) return;
          writeSave(save);
          audio.playPickup(false);
          showToast(`Sold 1x ${def.name} for +$${res.refund}`, 1.8);
          renderShop(mode, 'gear');
        });
        row.appendChild(sellBtn);
      }

      card.appendChild(row);
      els.consumableGrid.appendChild(card);
    }
  }

  return {
    switchShopTab,
    computeRestockPlan,
    quickRestock,
    rerollMarket,
    renderShop,
  };
}
