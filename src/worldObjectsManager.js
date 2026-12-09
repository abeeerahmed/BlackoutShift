import { writeSave } from './upgrades.js';
import {
  VALID_WORLD_OBJECT_IDS,
  getDiscoveredCount,
  resolveWorldObjectStates,
} from './worldObjectsGuide.js';

export function createWorldObjectsManager({
  els,
  audio,
  createEl,
  getSave,
  getRunState,
  hideAllOverlays,
}) {
  let selectedWorldObjectId = null;
  let worldObjectContext = 'all';
  let guideReturnTo = 'title';

  function markWorldObjectDiscovered(objectId) {
    const save = getSave();
    if (!VALID_WORLD_OBJECT_IDS.includes(objectId)) return;
    if (!save.discoveredObjects || typeof save.discoveredObjects !== 'object') {
      save.discoveredObjects = {};
    }
    if (!save.discoveredObjects[objectId]) {
      save.discoveredObjects[objectId] = true;
      writeSave(save);
      if (els.guideOverlay && !els.guideOverlay.classList.contains('hidden')) {
        renderWorldObjectsPanel();
      }
    }
  }

  function renderWorldObjectsPanel() {
    if (!els.worldObjectsGrid) return;
    const save = getSave();
    const runState = getRunState();
    const liveRunMap = runState && runState.phase === 'PLAYING' ? runState.map : null;
    const contextMode = worldObjectContext === 'all' && liveRunMap ? 'live' : worldObjectContext;
    const items = resolveWorldObjectStates({
      discoveredObjects: save.discoveredObjects,
      sectorContext: contextMode,
      runMap: liveRunMap,
    });

    if (els.worldObjLogCount) {
      els.worldObjLogCount.textContent = `${getDiscoveredCount(save.discoveredObjects)} / ${VALID_WORLD_OBJECT_IDS.length} LOGGED`;
    }
    if (els.btnWorldCtxAll) {
      const active = worldObjectContext === 'all';
      els.btnWorldCtxAll.classList.toggle('active', active);
      els.btnWorldCtxAll.setAttribute('aria-pressed', String(active));
    }
    if (els.btnWorldCtxTraining) {
      const active = worldObjectContext === 'training';
      els.btnWorldCtxTraining.classList.toggle('active', active);
      els.btnWorldCtxTraining.setAttribute('aria-pressed', String(active));
    }

    els.worldObjectsGrid.replaceChildren();
    for (const obj of items) {
      const isExpanded = selectedWorldObjectId === obj.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `world-obj-card is-${obj.status}${isExpanded ? ' is-expanded' : ''}`;
      btn.dataset.objId = obj.id;
      btn.dataset.status = obj.status;
      btn.setAttribute('aria-expanded', String(isExpanded));

      const art = createEl('span', 'world-obj-art');
      const img = document.createElement('img');
      img.src = obj.icon;
      img.alt = obj.iconAlt;
      art.appendChild(img);
      if (obj.status === 'undiscovered') {
        const sealed = createEl('span', 'world-obj-sealed-badge', 'CLASSIFIED');
        sealed.setAttribute('aria-hidden', 'true');
        art.appendChild(sealed);
      }

      const body = createEl('span', 'world-obj-body');
      const meta = createEl('span', 'world-obj-meta');
      meta.append(
        createEl('span', 'world-obj-code', obj.code),
        createEl('span', 'world-obj-status', obj.statusLabel)
      );
      const title = createEl('span', 'world-obj-title', obj.name);
      const desc = createEl(
        'span',
        'world-obj-desc',
        obj.status === 'disabled' ? obj.disabledReason : obj.displayDesc
      );

      const effectsRow = createEl('span', 'world-obj-effects');
      obj.effects.forEach((eff, idx) => {
        if (idx > 0) effectsRow.appendChild(createEl('span', 'spec-sep', '/'));
        effectsRow.appendChild(createEl('span', '', eff));
      });

      body.append(meta, title, desc, effectsRow);
      btn.append(art, body);
      btn.addEventListener('click', () => {
        audio.unlock();
        audio.playClick(true);
        selectedWorldObjectId = selectedWorldObjectId === obj.id ? null : obj.id;
        renderWorldObjectsPanel();
        if (selectedWorldObjectId && els.worldObjDrawer) {
          els.worldObjDrawer.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      });
      els.worldObjectsGrid.appendChild(btn);
    }

    if (!els.worldObjDrawer) return;
    const selected = items.find((o) => o.id === selectedWorldObjectId);
    if (!selected) {
      els.worldObjDrawer.classList.add('hidden');
      els.worldObjDrawer.replaceChildren();
      return;
    }

    els.worldObjDrawer.classList.remove('hidden');
    els.worldObjDrawer.classList.toggle('is-disabled-drawer', selected.status === 'disabled');
    els.worldObjDrawer.replaceChildren();

    const head = createEl('div', 'world-drawer-head');
    const lead = createEl('div', 'world-drawer-lead');
    const dArt = createEl('div', 'world-drawer-art');
    const dImg = document.createElement('img');
    dImg.src = selected.icon;
    dImg.alt = selected.iconAlt;
    dArt.appendChild(dImg);

    const headText = createEl('div');
    headText.appendChild(createEl('div', 'world-drawer-title', `${selected.code} // ${selected.name}`));
    const subText =
      selected.status === 'disabled'
        ? `${selected.statusLabel} — ${selected.disabledReason}`
        : selected.status === 'undiscovered'
          ? 'UNVERIFIED FIELD ENTRY — BRIEFING SPEC UNSEALED'
          : 'VERIFIED FIELD ENTRY — ACTIVE SECTOR HARDWARE';
    headText.appendChild(createEl('div', 'world-drawer-sub', subText));
    lead.append(dArt, headText);

    const actions = createEl('div', 'world-drawer-actions');
    if (selected.status === 'undiscovered') {
      const verifyBtn = document.createElement('button');
      verifyBtn.type = 'button';
      verifyBtn.className = 'world-drawer-verify';
      verifyBtn.textContent = 'LOG AS VERIFIED';
      verifyBtn.addEventListener('click', () => {
        audio.unlock();
        audio.playPickup('keycard');
        markWorldObjectDiscovered(selected.id);
        renderWorldObjectsPanel();
      });
      actions.appendChild(verifyBtn);
    }
    const closeDrawerBtn = document.createElement('button');
    closeDrawerBtn.type = 'button';
    closeDrawerBtn.className = 'world-drawer-close';
    closeDrawerBtn.textContent = 'COLLAPSE';
    closeDrawerBtn.addEventListener('click', () => {
      selectedWorldObjectId = null;
      renderWorldObjectsPanel();
    });
    actions.appendChild(closeDrawerBtn);
    head.append(lead, actions);

    const specs = createEl('div', 'world-drawer-specs');
    const specEntries = [
      ['INTERACTION', selected.promptSpec],
      ['OUTPUT / DURATION', selected.outputSpec],
      ['RISK / COUNTER', selected.riskSpec],
    ];
    for (const [label, val] of specEntries) {
      const cell = createEl('div', 'world-spec-cell');
      cell.append(createEl('span', '', label), createEl('strong', '', val));
      specs.appendChild(cell);
    }

    const note = createEl('p', 'world-drawer-note', selected.tacticalNote);
    els.worldObjDrawer.append(head, specs, note);
  }

  function switchGuideTab(tab) {
    els.tabGuideBasics.classList.toggle('active', tab === 'basics');
    els.tabGuideItems.classList.toggle('active', tab === 'items');
    els.tabGuideThreats.classList.toggle('active', tab === 'threats');
    els.guideBasicsPane.classList.toggle('hidden', tab !== 'basics');
    els.guideItemsPane.classList.toggle('hidden', tab !== 'items');
    els.guideThreatsPane.classList.toggle('hidden', tab !== 'threats');
    if (tab === 'items') {
      renderWorldObjectsPanel();
    }
    if (els.guideScrollBody) {
      els.guideScrollBody.scrollTop = 0;
    }
  }

  function openGuideModal(returnTo) {
    const runState = getRunState();
    guideReturnTo = returnTo;
    selectedWorldObjectId = null;
    worldObjectContext = runState && runState.phase === 'PLAYING' && runState.map?.isTutorial ? 'training' : 'all';
    switchGuideTab('basics');
    if (returnTo === 'title') hideAllOverlays();
    else els.pauseOverlay.classList.add('hidden');
    els.guideOverlay.classList.remove('hidden');
  }

  function setContext(ctx) {
    worldObjectContext = ctx;
    renderWorldObjectsPanel();
  }

  function getGuideReturnTo() {
    return guideReturnTo;
  }

  return {
    markWorldObjectDiscovered,
    renderWorldObjectsPanel,
    switchGuideTab,
    openGuideModal,
    setContext,
    getGuideReturnTo,
  };
}
