import { loadOperatorSuitAsset } from './assets.js';
import {
  BUNDLE_DEFS,
  CONSUMABLE_DEFS,
  SUIT_DEFS,
  UPGRADE_DEFS,
  getOperatorLevelInfo,
  getUpgradeCost,
  getUpgradePreview,
  tryPurchaseBundle,
  tryPurchaseConsumable,
  tryPurchaseSuit,
  tryPurchaseUpgrade,
  trySellConsumable,
  writeSave,
} from './upgrades.js';

const UPGRADE_ICON_MAP = {
  lens: { sheet: 'ico-fx', idx: 0 },
  boots: { sheet: 'ico-props', idx: 6 },
  exo: { sheet: 'ico-items', idx: 1 },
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
    for (const id of targets) {
      const def = CONSUMABLE_DEFS.find((c) => c.id === id);
      if (!def) continue;
      const count = save.inventory[id] || 0;
      if (count < def.maxCarry && budget >= def.cost) {
        plan.push(def);
        budget -= def.cost;
      }
    }
    const totalCost = plan.reduce((acc, d) => acc + d.cost, 0);
    const allFull = targets.every((id) => {
      const def = CONSUMABLE_DEFS.find((c) => c.id === id);
      return (save.inventory[id] || 0) >= (def ? def.maxCarry : 3);
    });
    return { plan, totalCost, allFull };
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
    showToast(`Restocked ${restock.plan.map((d) => d.name).join(', ')}!`, 2.4);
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
      els.shopSubhead.textContent = 'ARMORY & OPERATORS';
      const extras = [];
      if (lastReport?.surplusBonus > 0) extras.push(`Surplus +$${lastReport.surplusBonus}`);
      if (lastReport?.contractBonus > 0) {
        extras.push(`${lastReport.contractName} +$${lastReport.contractBonus}`);
      }
      if (lastReport?.streakBonus > 0) extras.push(`Streak +$${lastReport.streakBonus}`);
      if (lastReport?.closeCallBonus > 0) extras.push(`Close Calls +$${lastReport.closeCallBonus}`);
      if (lastReport?.objectiveBonus > 0) extras.push(`Objective +$${lastReport.objectiveBonus}`);
      if (lastReport?.rareBonus > 0) extras.push(`Anomaly +$${lastReport.rareBonus}`);
      if (lastReport?.bossBounty > 0) extras.push(`Warden Bounty +$${lastReport.bossBounty}`);
      if (lastReport?.coresEarned > 0) extras.push(`+${lastReport.coresEarned}◆ Cores`);
      const bonusLine = extras.length > 0 ? ` (${extras.join(', ')})` : '';
      els.shopSummary.textContent = `Base $${lastReport?.baseBag || 0}${bonusLine} • Streak: ${save.streak || 0}. Spend Credits ($) or Relic Cores (◆) below.`;
      els.btnNextSector.textContent = `DESCEND TO SECTOR ${String(currentSector).padStart(2, '0')}`;
    } else {
      els.shopHeadline.textContent = 'ARMORY & STORE';
      els.shopSubhead.textContent = 'OPERATORS, UPGRADES & GEAR';
      els.shopSummary.textContent = 'Vex (Male) & Dr. Kira (Female) are FREE starters. Recruit specialists with Credits ($) or Relic Cores (◆).';
      els.btnNextSector.textContent = `PLAY SECTOR ${String(currentSector).padStart(2, '0')}`;
    }

    // Tab 1: 6 Playable Operators (Dual-Currency Recruit: Credits OR Relic Cores)
    els.suitGrid.replaceChildren();
    for (const def of SUIT_DEFS) {
      const owned = Boolean(save.ownedSuits?.[def.id]);
      const equipped = save.equippedSuit === def.id;
      const lvInfo = getOperatorLevelInfo(save.operatorXp?.[def.id] || 0);
      const isStarter = def.cost === 0;
      const card = createEl('div', `shop-op-card${equipped ? ' equipped' : ''}`);
      card.style.setProperty('--op-accent', def.accent || '#f59e0b');

      const opTop = createEl('div', 'shop-op-top');
      const portrait = createEl('img', 'op-portrait-lg');
      portrait.src = `./assets/portrait_${def.id}.png`;
      portrait.alt = def.name;
      const meta = createEl('div', 'shop-op-meta');
      const cardTop = createEl('div', 'op-card-top');
      const code = createEl('div', 'shop-op-code', `${def.codename} • ${def.gender}`);
      if (isStarter) code.appendChild(createEl('span', 'op-starter-tag', 'FREE'));
      cardTop.append(code, createEl('span', 'op-lv-pill', `LV.${lvInfo.level}`));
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
        const row = document.createElement('div');
        row.className = 'op-dual-actions';

        const cashBtn = document.createElement('button');
        cashBtn.type = 'button';
        cashBtn.className = 'upgrade-btn';
        const cashShort = Math.max(0, def.cost - save.bankedCash);
        cashBtn.textContent = cashShort > 0 ? `NEED $${cashShort}` : `RECRUIT $${def.cost}`;
        cashBtn.disabled = cashShort > 0;
        cashBtn.addEventListener('click', () => {
          audio.unlock();
          const res = tryPurchaseSuit(save, def.id, 'cash');
          if (!res.ok) return;
          loadOperatorSuitAsset(def.id);
          writeSave(save);
          audio.playPurchase();
          showToast(`${def.codename} (${def.name}) recruited & equipped!`, 2.6);
          renderShop(mode);
        });

        const coreBtn = document.createElement('button');
        coreBtn.type = 'button';
        coreBtn.className = 'upgrade-btn btn-core';
        const coreNeed = def.coreCost || 4;
        const coreShort = Math.max(0, coreNeed - (save.relicCores || 0));
        coreBtn.textContent = coreShort > 0 ? `NEED ${coreShort}◆` : `UNLOCK ${coreNeed}◆`;
        coreBtn.disabled = coreShort > 0;
        coreBtn.addEventListener('click', () => {
          audio.unlock();
          const res = tryPurchaseSuit(save, def.id, 'cores');
          if (!res.ok) return;
          loadOperatorSuitAsset(def.id);
          writeSave(save);
          audio.playPurchase();
          showToast(`${def.codename} unlocked with ${coreNeed}◆ Relic Cores!`, 2.6);
          renderShop(mode);
        });

        row.appendChild(cashBtn);
        row.appendChild(coreBtn);
        card.appendChild(row);
      }
      els.suitGrid.appendChild(card);
    }

    // Tab 2: 5 Permanent Upgrades
    els.upgradeGrid.replaceChildren();
    for (const def of UPGRADE_DEFS) {
      const lvl = save.upgrades[def.id] || 0;
      const cost = getUpgradeCost(def, lvl);
      const preview = getUpgradePreview(save, def);
      const ico = UPGRADE_ICON_MAP[def.id] || { sheet: 'ico-items', idx: 0 };
      const card = createEl('div', 'upgrade-card');
      const body = createEl('div');
      const headRow = createEl('div', 'upgrade-head-row');
      const icoSpan = createEl('span', `sprite-ico sprite-ico-sm ${ico.sheet}`);
      icoSpan.style.setProperty('--idx', String(ico.idx));
      const headBody = createEl('div', 'upgrade-head-body');
      const top = createEl('div', 'upgrade-top');
      top.append(createEl('span', 'upgrade-title', def.name), createEl('span', 'upgrade-lvl', `LVL ${lvl}/${def.maxLevel}`));
      const pips = createEl('div', 'level-pips');
      for (let i = 0; i < def.maxLevel; i++) {
        pips.appendChild(createEl('span', `level-pip${i < lvl ? ' filled' : ''}`));
      }
      headBody.append(top, pips);
      headRow.append(icoSpan, headBody);
      body.append(headRow, createEl('span', 'upgrade-preview-pill', preview), createEl('p', 'upgrade-desc', def.desc));
      card.appendChild(body);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'upgrade-btn';
      if (cost === null) {
        btn.textContent = 'MAXED OUT ✓';
        btn.disabled = true;
      } else {
        const short = Math.max(0, cost - save.bankedCash);
        btn.textContent = short > 0 ? `NEED $${short} MORE ($${cost})` : `UPGRADE — $${cost}`;
        btn.disabled = short > 0;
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
      card.appendChild(btn);
      els.upgradeGrid.appendChild(card);
    }

    // Tab 3 Quick 1-Tap Restock Header Button
    if (els.btnQuickRestock) {
      const restock = computeRestockPlan();
      if (restock.allFull) {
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

    // Tab 3a: Discounted Supply Crate Bundles
    els.bundleGrid.replaceChildren();
    for (const b of BUNDLE_DEFS) {
      const isCoreCrate = (b.coreCost || 0) > 0;
      const card = createEl('div', 'upgrade-card bundle-card');
      const body = createEl('div');
      const headRow = createEl('div', 'upgrade-head-row');
      const icoSpan = createEl('span', 'sprite-ico sprite-ico-sm ico-items');
      icoSpan.style.setProperty('--idx', String(isCoreCrate ? 5 : 3));
      const headBody = createEl('div', 'upgrade-head-body');
      const top = createEl('div', 'upgrade-top');
      top.append(createEl('span', 'upgrade-title', b.name), createEl('span', 'bundle-save-badge', b.saveText));
      headBody.append(top, createEl('p', 'upgrade-desc', b.desc));
      headRow.append(icoSpan, headBody);
      body.appendChild(headRow);
      card.appendChild(body);
      const canFit = Object.entries(b.items).some(([id]) => {
        const cdef = CONSUMABLE_DEFS.find((c) => c.id === id);
        return (save.inventory[id] || 0) < (cdef ? cdef.maxCarry : 3);
      });
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `upgrade-btn${isCoreCrate ? ' btn-core' : ''}`;
      if (!canFit) {
        btn.textContent = 'PACK STOCK FULL';
        btn.disabled = true;
      } else if (isCoreCrate) {
        const shortC = Math.max(0, b.coreCost - (save.relicCores || 0));
        btn.textContent = shortC > 0 ? `NEED ${shortC}◆ CORE` : `OPEN CRATE — ${b.coreCost}◆`;
        btn.disabled = shortC > 0;
        btn.addEventListener('click', () => {
          audio.unlock();
          const res = tryPurchaseBundle(save, b.id);
          if (!res.ok) return;
          writeSave(save);
          audio.playPurchase();
          showToast(`Opened ${b.name}!`, 2.2);
          renderShop(mode);
        });
      } else {
        const short = Math.max(0, b.cost - save.bankedCash);
        btn.textContent = short > 0 ? `NEED $${short} MORE` : `BUY CRATE — $${b.cost}`;
        btn.disabled = short > 0;
        btn.addEventListener('click', () => {
          audio.unlock();
          const res = tryPurchaseBundle(save, b.id);
          if (!res.ok) return;
          writeSave(save);
          audio.playPurchase();
          showToast(`Purchased ${b.name}!`, 2.2);
          renderShop(mode);
        });
      }
      card.appendChild(btn);
      els.bundleGrid.appendChild(card);
    }

    // Tab 3b: Single-Run Consumables (Buy + Sell 50% Refund)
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
      top.append(createEl('span', 'upgrade-title', def.name), createEl('span', 'upgrade-lvl', `${count}/${def.maxCarry}`));
      headBody.append(top, createEl('p', 'upgrade-desc', def.desc));
      headRow.append(icoSpan, headBody);
      body.appendChild(headRow);
      card.appendChild(body);
      const row = document.createElement('div');
      row.className = 'consumable-actions';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'upgrade-btn';
      if (count >= def.maxCarry) {
        btn.textContent = 'STOCK FULL';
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
          renderShop(mode);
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
          renderShop(mode);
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
    renderShop,
  };
}
