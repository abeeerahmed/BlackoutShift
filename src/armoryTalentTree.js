// Interactive Connected Hex/Circuit Talent Tree Studio for BLACKOUT SHIFT Operators.
// Preserves all existing talent unlock & Scrap respec rules from upgrades.js / progressionSystems.js.

import { OPERATOR_THEME_META, createCurrencyChip, createIconEl } from './armoryIcons.js';
import { OPERATOR_TALENT_TREES, TALENT_RESPEC_SCRAP_COST } from './progressionSystems.js';
import { getOperatorPortraitUrl, getOperatorTalentPaths } from './tacticalPolish.js';
import {
  SUIT_DEFS,
  getOperatorLevelInfo,
  tryRespecOperatorTalents,
  trySelectOperatorTalent,
  writeSave,
} from './upgrades.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

// Coordinates inside the 680x270 horizontal schematic circuit canvas (CORE -> LV.2 -> LV.5 -> LV.8)
const GRAPH_W = 680;
const GRAPH_H = 270;
const NODE_POS = {
  core: { x: 60, y: 135 },
  '1a': { x: 230, y: 60 },
  '1b': { x: 230, y: 204 },
  '2a': { x: 416, y: 60 },
  '2b': { x: 416, y: 204 },
  '3a': { x: 602, y: 60 },
  '3b': { x: 602, y: 204 },
};

function addSvgPath(svg, d, cls) {
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', d);
  path.setAttribute('class', cls);
  svg.appendChild(path);
}

function addSvgCircle(svg, cx, cy, r, cls) {
  const c = document.createElementNS(SVG_NS, 'circle');
  c.setAttribute('cx', String(cx));
  c.setAttribute('cy', String(cy));
  c.setAttribute('r', String(r));
  c.setAttribute('class', cls);
  svg.appendChild(c);
}

export function renderTalentStudio({
  container,
  save,
  selectedOpId,
  selectedNodeKey,
  onSelectOp,
  onSelectNode,
  onOpenOperator,
  onMutated,
  audio,
  showToast,
  createEl,
}) {
  if (!container) return;
  container.replaceChildren();

  const opDef = SUIT_DEFS.find((s) => s.id === selectedOpId) || SUIT_DEFS[0];
  const theme = OPERATOR_THEME_META[opDef.id] || OPERATOR_THEME_META.scavenger;
  const owned = Boolean(save.ownedSuits?.[opDef.id]);
  const lvInfo = getOperatorLevelInfo(save.operatorXp?.[opDef.id] || 0);
  const tree = OPERATOR_TALENT_TREES[opDef.id] || [];
  const picks = save.operatorTalents?.[opDef.id] || {};
  const pickedCount = Object.keys(picks).length;

  container.style.setProperty('--op-accent', theme.accent);
  container.style.setProperty('--op-accent-soft', theme.accentSoft);

  // Column 1: Left Operator Roster Rail
  const rail = createEl('aside', 'talent-op-rail');
  const railHead = createEl('div', 'talent-rail-head');
  railHead.append(
    createEl('span', 'arm-kicker', 'OPERATORS'),
    createEl('strong', 'talent-rail-title', 'Select Spec Tree')
  );
  rail.appendChild(railHead);

  const railList = createEl('div', 'talent-op-list');
  for (const def of SUIT_DEFS) {
    const tMeta = OPERATOR_THEME_META[def.id] || OPERATOR_THEME_META.scavenger;
    const isOwned = Boolean(save.ownedSuits?.[def.id]);
    const isActiveOp = def.id === opDef.id;
    const opLv = getOperatorLevelInfo(save.operatorXp?.[def.id] || 0);
    const opPicks = save.operatorTalents?.[def.id] || {};
    const opTree = OPERATOR_TALENT_TREES[def.id] || [];
    const opPickedCount = Object.keys(opPicks).length;
    const hasUnspent =
      isOwned &&
      opTree.some((row) => opLv.level >= row.reqLevel && !opPicks[String(row.tier)]);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `talent-op-btn${isActiveOp ? ' active' : ''}${isOwned ? '' : ' is-locked'}`;
    btn.style.setProperty('--op-accent', tMeta.accent);
    btn.setAttribute('aria-pressed', isActiveOp ? 'true' : 'false');

    const img = createEl('img', 'talent-op-thumb');
    img.src = getOperatorPortraitUrl(def.id);
    img.alt = def.codename;
    img.referrerPolicy = 'no-referrer';

    const copy = createEl('div', 'talent-op-copy');
    const nameRow = createEl('div', 'talent-op-name-row');
    nameRow.append(createEl('strong', '', def.codename));
    if (hasUnspent) {
      nameRow.appendChild(createEl('span', 'talent-ready-tag', 'READY'));
    } else if (!isOwned) {
      nameRow.appendChild(createIconEl('lock', 'talent-lock-mini'));
    }

    const metaRow = createEl('div', 'talent-op-meta');
    metaRow.textContent = isOwned
      ? `Lv.${opLv.level} · ${opPickedCount}/${opTree.length}`
      : 'LOCKED';

    const pips = createEl('div', 'talent-mini-pips');
    for (const row of opTree) {
      const done = Boolean(opPicks[String(row.tier)]);
      const avail = isOwned && !done && opLv.level >= row.reqLevel;
      pips.appendChild(
        createEl('span', `talent-mini-pip${done ? ' is-done' : avail ? ' is-avail' : ''}`)
      );
    }

    copy.append(nameRow, metaRow, pips);
    btn.append(img, copy);
    btn.addEventListener('click', () => {
      audio.unlock();
      audio.playClick(true);
      onSelectOp(def.id);
    });
    railList.appendChild(btn);
  }
  rail.appendChild(railList);

  // Column 2: Center Connected Skill Web Canvas
  const canvasCol = createEl('section', 'talent-web-stage');
  const stageBg = createEl('div', 'talent-web-backdrop');
  stageBg.style.backgroundImage = `url('${theme.bg}')`;
  canvasCol.appendChild(stageBg);

  const stageHead = createEl('div', 'talent-web-header');
  const stageIdentity = createEl('div', 'talent-web-id');
  stageIdentity.append(
    createIconEl(theme.crest, 'talent-crest-ico'),
    (() => {
      const wrap = createEl('div');
      wrap.append(
        createEl('strong', 'talent-web-opname', `${opDef.codename} — ${opDef.name}`),
        createEl(
          'div',
          'talent-web-sub',
          `Level ${lvInfo.level}/10 · ${pickedCount}/${tree.length} Specializations Active · ${opDef.role}`
        )
      );
      return wrap;
    })()
  );

  const xpSummary = createEl('div', 'talent-web-xp');
  const xpLbl = createEl(
    'span',
    'talent-xp-lbl',
    lvInfo.level >= 10 ? 'MAX OPERATIVE LEVEL' : `NEXT LEVEL ${lvInfo.pct}%`
  );
  const xpBar = createEl('div', 'arm-meter-track');
  const xpFill = createEl('div', 'arm-meter-fill');
  xpFill.style.width = `${lvInfo.pct}%`;
  xpBar.appendChild(xpFill);
  xpSummary.append(xpLbl, xpBar);

  stageHead.append(stageIdentity, xpSummary);
  canvasCol.appendChild(stageHead);

  // Interactive SVG + Node Coordinate Graph
  const graphWrap = createEl('div', 'talent-graph-wrap');
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'talent-circuit-svg');
  svg.setAttribute('viewBox', `0 0 ${GRAPH_W} ${GRAPH_H}`);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  svg.setAttribute('aria-hidden', 'true');

  const t1Pick = picks['1'] || null;
  const t2Pick = picks['2'] || null;
  const t3Pick = picks['3'] || null;
  const t1Unlocked = owned && lvInfo.level >= (tree[0]?.reqLevel || 2);
  const t2Unlocked = owned && lvInfo.level >= (tree[1]?.reqLevel || 5);
  const t3Unlocked = owned && lvInfo.level >= (tree[2]?.reqLevel || 8);

  const edgeClass = (active, available) =>
    `talent-edge${active ? ' is-active' : available ? ' is-available' : ' is-locked'}`;

  // Core -> Junction 1 (LV.2) -> Tier 1 branches (Top / Bottom)
  addSvgPath(svg, 'M60 135 L146 135 L146 60 L230 60', edgeClass(t1Pick === 'a', t1Unlocked && !t1Pick));
  addSvgPath(svg, 'M60 135 L146 135 L146 204 L230 204', edgeClass(t1Pick === 'b', t1Unlocked && !t1Pick));

  // Tier 1 -> Junction 2 (LV.5)
  addSvgPath(svg, 'M230 60 L324 60 L324 135', edgeClass(t1Pick === 'a' && (t2Unlocked || Boolean(t2Pick)), t1Pick === 'a'));
  addSvgPath(svg, 'M230 204 L324 204 L324 135', edgeClass(t1Pick === 'b' && (t2Unlocked || Boolean(t2Pick)), t1Pick === 'b'));

  // Junction 2 -> Tier 2 branches
  addSvgPath(svg, 'M324 135 L324 60 L416 60', edgeClass(t2Pick === 'a', t2Unlocked && !t2Pick));
  addSvgPath(svg, 'M324 135 L324 204 L416 204', edgeClass(t2Pick === 'b', t2Unlocked && !t2Pick));

  // Tier 2 -> Junction 3 (LV.8)
  addSvgPath(svg, 'M416 60 L510 60 L510 135', edgeClass(t2Pick === 'a' && (t3Unlocked || Boolean(t3Pick)), t2Pick === 'a'));
  addSvgPath(svg, 'M416 204 L510 204 L510 135', edgeClass(t2Pick === 'b' && (t3Unlocked || Boolean(t3Pick)), t2Pick === 'b'));

  // Junction 3 -> Tier 3 Capstone branches
  addSvgPath(svg, 'M510 135 L510 60 L602 60', edgeClass(t3Pick === 'a', t3Unlocked && !t3Pick));
  addSvgPath(svg, 'M510 135 L510 204 L602 204', edgeClass(t3Pick === 'b', t3Unlocked && !t3Pick));

  // Junction milestone sockets along center bus
  addSvgCircle(svg, 146, 135, 5, `talent-junc${t1Unlocked ? ' is-lit' : ''}`);
  addSvgCircle(svg, 324, 135, 5, `talent-junc${t2Unlocked ? ' is-lit' : ''}`);
  addSvgCircle(svg, 510, 135, 5, `talent-junc${t3Unlocked ? ' is-lit' : ''}`);

  graphWrap.appendChild(svg);

  // Layer for Interactive HTML Hex Nodes positioned cleanly over SVG coordinates
  const nodesLayer = createEl('div', 'talent-nodes-layer');

  const placeNode = (el, pos) => {
    el.style.left = `${(pos.x / GRAPH_W) * 100}%`;
    el.style.top = `${(pos.y / GRAPH_H) * 100}%`;
  };

  // Tier milestone labels along the center horizontal spine
  const makeSpineTag = (text, xPx, lit) => {
    const tag = createEl('div', `talent-spine-tag${lit ? ' is-lit' : ''}`, text);
    tag.style.left = `${(xPx / GRAPH_W) * 100}%`;
    tag.style.top = '50%';
    return tag;
  };
  const branchPaths = getOperatorTalentPaths(opDef.id);
  const topPathTag = createEl('div', 'talent-branch-banner is-top', `▲ ${branchPaths.top}`);
  const botPathTag = createEl('div', 'talent-branch-banner is-bottom', `▼ ${branchPaths.bottom}`);
  nodesLayer.append(
    topPathTag,
    botPathTag,
    makeSpineTag('LV.2', 146, t1Unlocked),
    makeSpineTag('LV.5', 324, t2Unlocked),
    makeSpineTag('LV.8', 510, t3Unlocked)
  );

  // Core Operator Origin Node
  const activeKey = selectedNodeKey || '1a';
  const coreBtn = document.createElement('button');
  coreBtn.type = 'button';
  coreBtn.className = `talent-hex-node is-core${owned ? ' is-selected' : ' is-locked'}${activeKey === 'core' ? ' is-focused' : ''}`;
  placeNode(coreBtn, NODE_POS.core);
  coreBtn.setAttribute('aria-label', `${opDef.codename} Core Passive: ${theme.signatureTitle}`);
  coreBtn.append(
    createEl('span', 'talent-hex-ring'),
    createIconEl(theme.crest, 'talent-node-ico'),
    createEl('span', 'talent-node-cap', 'CORE')
  );
  coreBtn.addEventListener('click', () => {
    audio.unlock();
    audio.playClick(true);
    onSelectNode('core');
  });
  nodesLayer.appendChild(coreBtn);

  // 6 Branching Specialization Nodes (3 Tiers x 2 Branches)
  let focusedDetail = null;
  for (const row of tree) {
    const rowUnlocked = owned && lvInfo.level >= row.reqLevel;
    const chosen = picks[String(row.tier)] || null;

    for (const branchKey of ['a', 'b']) {
      const node = row[branchKey];
      const key = `${row.tier}${branchKey}`;
      const isPicked = chosen === branchKey;
      const isAlternate = Boolean(chosen && chosen !== branchKey);
      const isAvailable = rowUnlocked && !chosen;
      const isFocused = activeKey === key;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `talent-hex-node${isPicked ? ' is-selected' : isAvailable ? ' is-available' : isAlternate ? ' is-alternate' : ' is-locked'}${isFocused ? ' is-focused' : ''}`;
      placeNode(btn, NODE_POS[key]);
      btn.setAttribute('aria-pressed', isFocused ? 'true' : 'false');
      btn.setAttribute('aria-label', `${node.name} (Tier ${row.tier}, Level ${row.reqLevel})`);

      btn.append(
        createEl('span', 'talent-hex-ring'),
        createIconEl(node.id, 'talent-node-ico')
      );

      if (isPicked) {
        const badge = createEl('span', 'talent-node-state is-check');
        badge.appendChild(createIconEl('check'));
        btn.appendChild(badge);
      } else if (!rowUnlocked) {
        const badge = createEl('span', 'talent-node-state is-lock');
        badge.appendChild(createIconEl('lock'));
        btn.appendChild(badge);
      }

      btn.appendChild(createEl('span', 'talent-node-label', node.name));
      btn.addEventListener('click', () => {
        audio.unlock();
        audio.playClick(true);
        onSelectNode(key);
      });
      nodesLayer.appendChild(btn);

      if (isFocused) {
        focusedDetail = {
          kind: 'talent',
          row,
          branchKey,
          node,
          otherNode: row[branchKey === 'a' ? 'b' : 'a'],
          isPicked,
          isAlternate,
          isAvailable,
          rowUnlocked,
        };
      }
    }
  }

  graphWrap.appendChild(nodesLayer);
  canvasCol.appendChild(graphWrap);

  // Legend Strip under graph with explicit color-coded status swatches
  const legend = createEl('div', 'talent-legend');
  const makeLeg = (cls, label) => {
    const item = createEl('span', `talent-leg-item ${cls}`);
    item.append(createEl('i', cls), document.createTextNode(label));
    return item;
  };
  legend.append(
    makeLeg('is-selected', 'Active Talent'),
    makeLeg('is-available', 'Ready to Unlock'),
    makeLeg('is-locked', 'Level Locked'),
    makeLeg('is-alternate', 'Alternate Branch')
  );
  canvasCol.appendChild(legend);

  // Column 3: Right Selected Talent Inspector Panel
  const inspector = createEl('aside', 'armory-inspector-panel talent-inspector');

  if (activeKey === 'core' || !focusedDetail) {
    const hero = createEl('div', 'talent-insp-hero');
    const crestWrap = createEl('div', 'talent-insp-hex is-selected');
    crestWrap.appendChild(createIconEl(theme.crest, 'talent-insp-ico'));
    const hCopy = createEl('div');
    hCopy.append(
      createEl('span', 'arm-kicker', `${opDef.codename} · ORIGIN TRAIT`),
      createEl('h3', 'talent-insp-title', theme.signatureTitle),
      createEl('div', 'talent-insp-status is-selected', owned ? 'ACTIVE BY DEFAULT' : 'LOCKED OPERATOR')
    );
    hero.append(crestWrap, hCopy);

    const descBox = createEl('div', 'talent-insp-body');
    descBox.append(
      createEl('p', 'talent-insp-desc', opDef.desc),
      createEl('div', 'talent-insp-perkline', `Signature Bonus: ${opDef.perk}`),
      createEl(
        'p',
        'talent-insp-note',
        'Earn Operator XP by completing shifts with this Operator to unlock specialization tiers at Levels 2, 5, and 8.'
      )
    );

    inspector.append(hero, descBox);
    if (!owned) {
      const goOpBtn = document.createElement('button');
      goOpBtn.type = 'button';
      goOpBtn.className = 'arm-primary-btn';
      goOpBtn.textContent = `Inspect & Recruit ${opDef.codename}`;
      goOpBtn.addEventListener('click', () => {
        audio.unlock();
        audio.playClick(true);
        onOpenOperator(opDef.id);
      });
      inspector.appendChild(goOpBtn);
    }
  } else {
    const { row, branchKey, node, otherNode, isPicked, isAlternate, isAvailable, rowUnlocked } =
      focusedDetail;

    const stateClass = isPicked
      ? 'is-selected'
      : isAvailable
        ? 'is-available'
        : isAlternate
          ? 'is-alternate'
          : 'is-locked';
    const statusLabel = !owned
      ? `RECRUIT ${opDef.codename} FIRST`
      : isPicked
        ? 'SPECIALIZATION ACTIVE'
        : isAvailable
          ? 'AVAILABLE TO UNLOCK'
          : isAlternate
            ? 'ALTERNATE PATH (RESPEC TO SWITCH)'
            : `REQUIRES LEVEL ${row.reqLevel} (CURRENT LV.${lvInfo.level})`;

    const hero = createEl('div', 'talent-insp-hero');
    const hexBox = createEl('div', `talent-insp-hex ${stateClass}`);
    hexBox.appendChild(createIconEl(node.id, 'talent-insp-ico'));
    const hCopy = createEl('div');
    hCopy.append(
      createEl('span', 'arm-kicker', `TIER ${row.tier} · LEVEL ${row.reqLevel} MILESTONE`),
      createEl('h3', 'talent-insp-title', node.name),
      createEl('div', `talent-insp-status ${stateClass}`, statusLabel)
    );
    hero.append(hexBox, hCopy);

    const body = createEl('div', 'talent-insp-body');
    body.append(
      createEl('p', 'talent-insp-desc', node.desc),
      createEl(
        'div',
        'talent-insp-branch-note',
        `Mutually exclusive with ${otherNode.name} (${branchKey === 'a' ? 'Bottom' : 'Top'} Branch).`
      )
    );

    const actionWrap = createEl('div', 'talent-insp-actions');
    if (!owned) {
      const recBtn = document.createElement('button');
      recBtn.type = 'button';
      recBtn.className = 'arm-primary-btn';
      recBtn.textContent = `Go to ${opDef.codename} Roster`;
      recBtn.addEventListener('click', () => {
        audio.unlock();
        audio.playClick(true);
        onOpenOperator(opDef.id);
      });
      actionWrap.appendChild(recBtn);
    } else if (isAvailable) {
      const unlockBtn = document.createElement('button');
      unlockBtn.type = 'button';
      unlockBtn.className = 'arm-primary-btn';
      unlockBtn.append(createIconEl('check', 'arm-btn-ico'), document.createTextNode(`Unlock ${node.name}`));
      unlockBtn.addEventListener('click', () => {
        audio.unlock();
        const res = trySelectOperatorTalent(save, opDef.id, row.tier, branchKey);
        if (!res.ok) return;
        writeSave(save);
        audio.playPurchase();
        showToast(`Unlocked ${opDef.codename} Talent: ${node.name}!`, 2.4);
        onMutated();
      });
      actionWrap.appendChild(unlockBtn);
    } else if (isPicked) {
      const activeBtn = document.createElement('button');
      activeBtn.type = 'button';
      activeBtn.className = 'arm-primary-btn is-confirmed';
      activeBtn.disabled = true;
      activeBtn.append(createIconEl('check', 'arm-btn-ico'), document.createTextNode('Talent Active'));
      actionWrap.appendChild(activeBtn);
    } else if (!rowUnlocked) {
      const lockedBtn = document.createElement('button');
      lockedBtn.type = 'button';
      lockedBtn.className = 'arm-primary-btn is-locked';
      lockedBtn.disabled = true;
      lockedBtn.append(
        createIconEl('lock', 'arm-btn-ico'),
        document.createTextNode(`Reach Lv.${row.reqLevel} with ${opDef.codename}`)
      );
      actionWrap.appendChild(lockedBtn);
    } else {
      const altBtn = document.createElement('button');
      altBtn.type = 'button';
      altBtn.className = 'arm-primary-btn is-locked';
      altBtn.disabled = true;
      altBtn.textContent = 'Respec Tree to Pick This Branch';
      actionWrap.appendChild(altBtn);
    }

    inspector.append(hero, body, actionWrap);
  }

  // Respec footer section inside inspector
  const respecBox = createEl('div', 'talent-respec-box');
  const respecMeta = createEl('div', 'talent-respec-meta');
  respecMeta.append(
    createEl('strong', '', 'Talent Reset'),
    createEl('span', '', `${pickedCount}/${tree.length} nodes allocated`)
  );
  const canRespec = owned && pickedCount > 0 && (save.salvageScrap || 0) >= TALENT_RESPEC_SCRAP_COST;
  const respecBtn = document.createElement('button');
  respecBtn.type = 'button';
  respecBtn.className = 'arm-secondary-btn talent-respec-btn';
  respecBtn.disabled = !canRespec;
  respecBtn.append(
    createIconEl('reroll', 'arm-btn-ico'),
    document.createTextNode(pickedCount === 0 ? 'No Talents Allocated' : 'Respec Tree — '),
    ...(pickedCount > 0 ? [createCurrencyChip('scrap', TALENT_RESPEC_SCRAP_COST)] : [])
  );
  if (canRespec) {
    respecBtn.addEventListener('click', () => {
      audio.unlock();
      const res = tryRespecOperatorTalents(save, opDef.id);
      if (!res.ok) return;
      writeSave(save);
      audio.playClick(true);
      showToast(`${opDef.codename} talent tree reset (-${TALENT_RESPEC_SCRAP_COST} Scrap).`, 2.4);
      onMutated();
    });
  }
  respecBox.append(respecMeta, respecBtn);
  inspector.appendChild(respecBox);

  container.append(rail, canvasCol, inspector);
}
