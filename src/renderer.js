import { drawSheetCell, drawSheetFrame, getMonsterFrame, getPlayerFrame } from './animator.js';
import { assets } from './assets.js';
import { computeFlashlightGlitchState } from './beamGlitch.js';
import { getBeamParams } from './entities.js';
import { GRID_W, GRID_H, TILE, getActiveSegments } from './map.js';
import { computeFlashlightCone, hasLineOfSight, pointInCone } from './raycast.js';
import {
  computeCameraBounds,
  computeClampedBlitRect,
  createSpatialGrid,
  getDprForQuality,
  getQualityProfile,
  isInCameraBounds,
  makeFlashlightConeKey,
  shouldRebuildStaticMapLayer,
  shouldReuseFlashlightCone,
} from './renderPerf.js';
import { computeWaveCrests, getMonsterSoundRippleSpec } from './soundWaves.js';
import { drawArticulatedMonster, drawArticulatedPlayer } from './spriteEngine.js';
import {
  getBiomeTextures,
  getFilmGrainCanvas,
  getHazardChevronPattern,
} from './textures.js';
import { getCustomizationVisuals } from './customization.js';
import { computeExtractionTensionFx } from './tacticalPolish.js';
import { computeDirectionalThreatCues, getActiveAnomalyModifiers } from './gameplayCraft.js';

export class GameRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.darkCanvas = document.createElement('canvas');
    this.darkCtx = this.darkCanvas.getContext('2d');
    this.exploredCanvas = document.createElement('canvas');
    this.exploredCtx = this.exploredCanvas.getContext('2d');
    this._exploredMapRef = null;
    this._exploredCache = null;
    this.floorStaticCanvas = document.createElement('canvas');
    this.floorStaticCtx = this.floorStaticCanvas.getContext('2d');
    this.wallStaticCanvas = document.createElement('canvas');
    this.wallStaticCtx = this.wallStaticCanvas.getContext('2d');
    this._staticMapCache = null;
    this._playerConeCache = null;
    this.flareGrid = createSpatialGrid(TILE * 4);
    this.ceilingGrid = createSpatialGrid(TILE * 4);
    this.qualityProfile = getQualityProfile('high');
    this.darkScale = this.qualityProfile.darkScale;
    this.quality = this.qualityProfile.id;
    this.showFps = false;
    this.devPerfOverlay = false;
    this.perfSummary = null;
    this.fpsSmooth = 60;
    this.frameStats = {
      quality: this.quality,
      viewW: 1280,
      viewH: 720,
      canvasWidth: 1280,
      canvasHeight: 720,
      darkWidth: 640,
      darkHeight: 360,
      dpr: 1,
      darkScale: this.darkScale,
      visibleMonsters: 0,
      ySortCount: 0,
      gradientAllocs: 0,
      activeLights: 0,
      particles: 0,
      flares: 0,
      smokes: 0,
      ripples: 0,
    };
    this.camX = 0;
    this.camY = 0;
    this.camInit = false;
    this.dpr = 1;
    this.viewW = 1280;
    this.viewH = 720;
    this.zoom = 1;
    this.hudSafeTop = 94;
    this.showMinimap = true;
    this.useExternalMinimap = false;
    this.hazardPattern = null;
    this.grainPattern = null;
    this.floatingTexts = [];
    this.footPuffs = [];
    this._puffTimer = 0;

    this.dustMotes = Array.from({ length: 64 }, () => ({
      dx: (Math.random() - 0.5) * 900,
      dy: (Math.random() - 0.5) * 900,
      vx: (Math.random() - 0.5) * 16,
      vy: (Math.random() - 0.5) * 16,
      r: 0.8 + Math.random() * 1.5,
      a: 0.14 + Math.random() * 0.24,
    }));
    this.mistClouds = Array.from({ length: 14 }, () => ({
      x: Math.random() * 1400,
      y: Math.random() * 1100,
      r: 90 + Math.random() * 90,
      vx: 6 + Math.random() * 10,
      a: 0.045 + Math.random() * 0.04,
    }));
    this.resize();
  }

  resize() {
    this.dpr = getDprForQuality(this.quality, window.devicePixelRatio || 1);
    this.viewW = window.innerWidth;
    this.viewH = window.innerHeight;
    const isPortrait = this.viewH > this.viewW;
    this.zoom = isPortrait
      ? Math.max(0.88, Math.min(1.18, this.viewW / 430))
      : this.viewH < 480
        ? Math.max(0.76, Math.min(1.0, this.viewH / 480))
        : Math.max(0.84, Math.min(1.18, Math.min(this.viewW, this.viewH) / 620));
    this.canvas.width = Math.floor(this.viewW * this.dpr);
    this.canvas.height = Math.floor(this.viewH * this.dpr);

    // Quality-scaled soft darkness lighting buffer
    this.darkCanvas.width = Math.max(1, Math.floor(this.viewW * this.darkScale));
    this.darkCanvas.height = Math.max(1, Math.floor(this.viewH * this.darkScale));
  }

  setQuality(q) {
    const profile = getQualityProfile(q);
    this.qualityProfile = profile;
    this.quality = profile.id;
    this.darkScale = profile.darkScale;
    this.resize();
  }

  _syncExploredMask(map, gw, gh) {
    if (
      this._exploredMapRef !== map ||
      this.exploredCanvas.width !== gw ||
      this.exploredCanvas.height !== gh ||
      !this._exploredCache ||
      this._exploredCache.length !== gw * gh
    ) {
      this._exploredMapRef = map;
      this.exploredCanvas.width = gw;
      this.exploredCanvas.height = gh;
      this.exploredCtx.clearRect(0, 0, gw, gh);
      this._exploredCache = new Uint8Array(gw * gh);
    }

    const ectx = this.exploredCtx;
    ectx.fillStyle = 'rgba(0, 0, 0, 0.16)';
    for (let ty = 0; ty < gh; ty++) {
      const rowOffset = ty * gw;
      for (let tx = 0; tx < gw; tx++) {
        const idx = rowOffset + tx;
        if (map.explored[idx] && !this._exploredCache[idx]) {
          this._exploredCache[idx] = 1;
          if (map.grid[ty][tx] === 0) {
            ectx.fillRect(tx, ty, 1, 1);
          }
        }
      }
    }
  }

  _syncStaticMapLayers(map, gw, gh, biome, procTex, floorImg, wallTopImg, wallFrontImg) {
    const mapRevision = map.revision || 0;
    if (
      !shouldRebuildStaticMapLayer(
        this._staticMapCache,
        map,
        floorImg,
        wallTopImg,
        wallFrontImg,
        assets.propsSheet,
        mapRevision
      )
    ) {
      return;
    }

    const mapW = gw * TILE;
    const mapH = gh * TILE;
    this.floorStaticCanvas.width = mapW;
    this.floorStaticCanvas.height = mapH;
    this.wallStaticCanvas.width = mapW;
    this.wallStaticCanvas.height = mapH;

    // 1. Bake static floor tiles, contact shadows, grime decals, and floor-level props
    const fctx = this.floorStaticCtx;
    fctx.clearRect(0, 0, mapW, mapH);
    fctx.imageSmoothingEnabled = false;
    const floorCellW = floorImg ? Math.max(64, Math.floor(floorImg.width / 4)) : 64;
    const floorCellH = floorImg ? Math.max(64, Math.floor(floorImg.height / 4)) : 64;

    for (let ty = 0; ty < gh; ty++) {
      for (let tx = 0; tx < gw; tx++) {
        if (map.grid[ty][tx] !== 0) continue;
        const x = tx * TILE;
        const y = ty * TILE;
        if (floorImg) {
          const sx = (tx % 4) * floorCellW;
          const sy = (ty % 4) * floorCellH;
          fctx.drawImage(floorImg, sx, sy, floorCellW, floorCellH, x, y, TILE, TILE);
        } else if (procTex) {
          fctx.drawImage(procTex.floors[(tx * 7 + ty * 13) & 3], x, y);
        } else {
          fctx.fillStyle = (tx + ty) % 2 === 0 ? biome.floorA : biome.floorB;
          fctx.fillRect(x, y, TILE, TILE);
        }

        // 4-sided smooth wall-to-floor ambient occlusion + corner grounding
        const wallN = ty > 0 && map.grid[ty - 1][tx] === 1;
        const wallS = ty < gh - 1 && map.grid[ty + 1][tx] === 1;
        const wallW = tx > 0 && map.grid[ty][tx - 1] === 1;
        const wallE = tx < gw - 1 && map.grid[ty][tx + 1] === 1;
        if (wallN) {
          const sg = fctx.createLinearGradient(x, y, x, y + 18);
          sg.addColorStop(0, 'rgba(0,0,0,0.66)');
          sg.addColorStop(0.55, 'rgba(0,0,0,0.22)');
          sg.addColorStop(1, 'rgba(0,0,0,0)');
          fctx.fillStyle = sg;
          fctx.fillRect(x, y, TILE, 18);
          fctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
          fctx.fillRect(x, y, TILE, 1.5);
        }
        if (wallS) {
          const sg = fctx.createLinearGradient(x, y + TILE, x, y + TILE - 10);
          sg.addColorStop(0, 'rgba(0,0,0,0.36)');
          sg.addColorStop(1, 'rgba(0,0,0,0)');
          fctx.fillStyle = sg;
          fctx.fillRect(x, y + TILE - 10, TILE, 10);
        }
        if (wallW) {
          const sg = fctx.createLinearGradient(x, y, x + 11, y);
          sg.addColorStop(0, 'rgba(0,0,0,0.44)');
          sg.addColorStop(1, 'rgba(0,0,0,0)');
          fctx.fillStyle = sg;
          fctx.fillRect(x, y, 11, TILE);
        }
        if (wallE) {
          const sg = fctx.createLinearGradient(x + TILE, y, x + TILE - 11, y);
          sg.addColorStop(0, 'rgba(0,0,0,0.44)');
          sg.addColorStop(1, 'rgba(0,0,0,0)');
          fctx.fillStyle = sg;
          fctx.fillRect(x + TILE - 11, y, 11, TILE);
        }
        // Subtle inner corner AO dabs for exposed diagonal wall corners
        const drawCornerAo = (cx, cy) => {
          const cg = fctx.createRadialGradient(cx, cy, 1, cx, cy, 10);
          cg.addColorStop(0, 'rgba(0,0,0,0.34)');
          cg.addColorStop(1, 'rgba(0,0,0,0)');
          fctx.fillStyle = cg;
          fctx.fillRect(cx - 10, cy - 10, 20, 20);
        };
        if (!wallN && !wallW && ty > 0 && tx > 0 && map.grid[ty - 1][tx - 1] === 1) drawCornerAo(x, y);
        if (!wallN && !wallE && ty > 0 && tx < gw - 1 && map.grid[ty - 1][tx + 1] === 1) drawCornerAo(x + TILE, y);
        if (!wallS && !wallW && ty < gh - 1 && tx > 0 && map.grid[ty + 1][tx - 1] === 1) drawCornerAo(x, y + TILE);
        if (!wallS && !wallE && ty < gh - 1 && tx < gw - 1 && map.grid[ty + 1][tx + 1] === 1) drawCornerAo(x + TILE, y + TILE);

        // Architectural Floor Detailing: bolted decking seams, corridor guide stripes, recessed grates
        const tileHash = ((tx * 73856093) ^ (ty * 19349663)) >>> 0;
        fctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
        fctx.fillRect(x, y, TILE, 1);
        fctx.fillRect(x, y, 1, TILE);
        fctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
        fctx.fillRect(x + 1, y + 1, TILE - 2, 1);

        // Corridor safety guide dashes (horizontal or vertical hallways)
        const stripeCol =
          biome.id === 'hospital'
            ? 'rgba(56, 189, 248, 0.16)'
            : biome.id === 'reactor'
              ? 'rgba(52, 211, 153, 0.17)'
              : biome.id === 'subway'
                ? 'rgba(165, 180, 252, 0.17)'
                : 'rgba(245, 158, 11, 0.17)';
        if (wallN && wallS && !wallW && !wallE && tx % 2 === 0) {
          fctx.fillStyle = stripeCol;
          fctx.fillRect(x + 6, y + TILE * 0.5 - 1.5, TILE - 12, 3);
        } else if (wallW && wallE && !wallN && !wallS && ty % 2 === 0) {
          fctx.fillStyle = stripeCol;
          fctx.fillRect(x + TILE * 0.5 - 1.5, y + 6, 3, TILE - 12);
        } else if (!wallN && !wallS && !wallW && !wallE && (tileHash % 19 === 0)) {
          // Recessed metallic floor drain grate
          fctx.fillStyle = 'rgba(2, 6, 12, 0.52)';
          fctx.fillRect(x + 12, y + 12, 24, 24);
          fctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
          fctx.lineWidth = 1;
          fctx.strokeRect(x + 12.5, y + 12.5, 23, 23);
          fctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
          for (let g = 0; g < 4; g++) {
            fctx.fillRect(x + 15, y + 15 + g * 5, 18, 2);
          }
        } else if (!wallN && !wallS && !wallW && !wallE && (tileHash % 23 === 0)) {
          // Subtle bolted access hatch plate
          fctx.strokeStyle = 'rgba(255, 255, 255, 0.065)';
          fctx.lineWidth = 1;
          fctx.strokeRect(x + 8.5, y + 8.5, TILE - 17, TILE - 17);
          fctx.fillStyle = 'rgba(203, 213, 225, 0.16)';
          fctx.fillRect(x + 10, y + 10, 2, 2);
          fctx.fillRect(x + TILE - 12, y + 10, 2, 2);
          fctx.fillRect(x + 10, y + TILE - 12, 2, 2);
          fctx.fillRect(x + TILE - 12, y + TILE - 12, 2, 2);
        }
      }
    }

    // Subtle industrial room zone floor stencils (LIFT BAY / WING A..F)
    if (Array.isArray(map.rooms) && map.rooms.length > 0) {
      fctx.save();
      fctx.font = '800 9px Consolas, monospace';
      fctx.textAlign = 'center';
      fctx.textBaseline = 'middle';
      for (let idx = 0; idx < map.rooms.length; idx++) {
        const rm = map.rooms[idx];
        if (!rm || rm.w < 4 || rm.h < 4) continue;
        const rx = (rm.cx + 0.5) * TILE;
        const ry = (rm.cy + 0.5) * TILE;
        const tag = idx === 0 ? 'BAY-01 // LIFT' : `ZONE-${String.fromCharCode(65 + (idx % 26))}${idx}`;
        fctx.fillStyle = 'rgba(226, 232, 240, 0.09)';
        fctx.fillText(tag, rx, ry + 18);
      }
      fctx.restore();
    }

    if (map.decals) {
      for (const d of map.decals) {
        fctx.fillStyle = `rgba(0, 0, 0, ${d.alpha})`;
        fctx.beginPath();
        fctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        fctx.fill();
      }
    }

    if (map.props) {
      for (const pr of map.props) {
        if (pr.kind !== 'blood' && pr.kind !== 'monitor') continue;
        if (pr.kind === 'blood') {
          if (!this._drawPropFrame(fctx, 8, pr.x, pr.y, 38, pr.angle)) {
            fctx.save();
            fctx.translate(pr.x, pr.y);
            fctx.rotate(pr.angle);
            fctx.fillStyle = 'rgba(127, 29, 29, 0.45)';
            fctx.beginPath();
            fctx.ellipse(0, 0, 14, 6, 0, 0, Math.PI * 2);
            fctx.fill();
            fctx.restore();
          }
        } else if (pr.kind === 'monitor') {
          if (!this._drawPropFrame(fctx, 7, pr.x, pr.y, 30, 0)) {
            fctx.fillStyle = '#1e293b';
            fctx.fillRect(pr.x - 10, pr.y - 7, 20, 14);
          }
        }
      }
    }

    // 2. Bake 2.5D extruded walls, front bulkhead faces, and biome-tinted top bevel rim
    const wctx = this.wallStaticCtx;
    wctx.clearRect(0, 0, mapW, mapH);
    wctx.imageSmoothingEnabled = false;
    const wallTopCellW = wallTopImg ? Math.max(64, Math.floor(wallTopImg.width / 4)) : 64;
    const wallTopCellH = wallTopImg ? Math.max(64, Math.floor(wallTopImg.height / 4)) : 64;
    const wallFrontCellW = wallFrontImg ? Math.max(64, Math.floor(wallFrontImg.width / 4)) : 64;
    const wallFrontCellH = wallFrontImg ? wallFrontImg.height : 64;
    const wallFrontDrawH = 22;
    const rimTint =
      biome.id === 'hospital'
        ? 'rgba(186, 230, 253, 0.24)'
        : biome.id === 'reactor'
          ? 'rgba(167, 243, 208, 0.24)'
          : biome.id === 'subway'
            ? 'rgba(199, 210, 254, 0.24)'
            : 'rgba(253, 230, 138, 0.22)';

    for (let ty = 0; ty < gh; ty++) {
      for (let tx = 0; tx < gw; tx++) {
        if (map.grid[ty][tx] !== 1) continue;
        const x = tx * TILE;
        const y = ty * TILE;
        const hasFloorBelow = ty < gh - 1 && map.grid[ty + 1][tx] === 0;
        const hasFloorAbove = ty > 0 && map.grid[ty - 1][tx] === 0;
        const hasFloorLeft = tx > 0 && map.grid[ty][tx - 1] === 0;
        const hasFloorRight = tx < gw - 1 && map.grid[ty][tx + 1] === 0;
        if (wallTopImg) {
          const sx = (tx % 4) * wallTopCellW;
          const sy = (ty % 4) * wallTopCellH;
          wctx.drawImage(wallTopImg, sx, sy, wallTopCellW, wallTopCellH, x, y, TILE, TILE);
          if (hasFloorBelow && wallFrontImg) {
            const fsx = (tx % 4) * wallFrontCellW;
            wctx.drawImage(
              wallFrontImg,
              fsx,
              0,
              wallFrontCellW,
              wallFrontCellH,
              x,
              y + TILE - wallFrontDrawH,
              TILE,
              wallFrontDrawH
            );
            // Depth gradient down the front bulkhead face + industrial trim stripe + steel seams
            const frontY = y + TILE - wallFrontDrawH;
            const fg = wctx.createLinearGradient(x, frontY, x, y + TILE);
            fg.addColorStop(0, 'rgba(255, 255, 255, 0.11)');
            fg.addColorStop(0.5, 'rgba(0, 0, 0, 0.08)');
            fg.addColorStop(1, 'rgba(0, 0, 0, 0.44)');
            wctx.fillStyle = fg;
            wctx.fillRect(x, frontY, TILE, wallFrontDrawH);

            // Biome safety conduit trim band + bottom steel kickplate
            const trimColor =
              biome.id === 'hospital'
                ? 'rgba(56, 189, 248, 0.28)'
                : biome.id === 'reactor'
                  ? 'rgba(52, 211, 153, 0.28)'
                  : biome.id === 'subway'
                    ? 'rgba(129, 140, 248, 0.26)'
                    : 'rgba(245, 158, 11, 0.26)';
            wctx.fillStyle = trimColor;
            wctx.fillRect(x, frontY + 11, TILE, 2.5);
            wctx.fillStyle = 'rgba(2, 6, 12, 0.56)';
            wctx.fillRect(x, y + TILE - 3, TILE, 3);
            // Vertical structural panel seam + rivets
            wctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
            wctx.fillRect(x, frontY, 1.5, wallFrontDrawH);
            wctx.fillStyle = 'rgba(255, 255, 255, 0.11)';
            wctx.fillRect(x + 3, frontY + 4, 2, 2);
            wctx.fillRect(x + TILE - 5, frontY + 4, 2, 2);
            // Subtle wall-mounted industrial sconce LED every 5th bulkhead tile
            if (((tx * 7 + ty * 3) & 7) === 0) {
              wctx.fillStyle = 'rgba(9, 13, 20, 0.85)';
              wctx.fillRect(x + TILE * 0.5 - 4, frontY + 4, 8, 4);
              wctx.fillStyle = biome.id === 'hospital' ? '#7dd3fc' : '#fbbf24';
              wctx.fillRect(x + TILE * 0.5 - 1.5, frontY + 5, 3, 2);
            }
            // Crisp beveled upper bulkhead lip
            wctx.fillStyle = rimTint;
            wctx.fillRect(x, frontY, TILE, 1.8);
          }
        } else if (procTex) {
          wctx.drawImage(procTex.wall, x, y);
          if (hasFloorBelow && procTex.wallFront) {
            wctx.drawImage(procTex.wallFront, x, y + TILE - 16);
          }
        }
        // Subtle architectural rim bevel + crisp dark outer shadow on exposed edges facing corridors
        wctx.fillStyle = rimTint;
        if (hasFloorAbove) {
          wctx.fillRect(x, y, TILE, 1.6);
          wctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
          wctx.fillRect(x, y + 1.6, TILE, 1.2);
          wctx.fillStyle = rimTint;
        }
        if (hasFloorLeft) wctx.fillRect(x, y, 1.6, hasFloorBelow ? TILE - wallFrontDrawH : TILE);
        if (hasFloorRight) wctx.fillRect(x + TILE - 1.6, y, 1.6, hasFloorBelow ? TILE - wallFrontDrawH : TILE);
      }
    }

    this._staticMapCache = {
      mapRef: map,
      mapRevision,
      floorImg,
      wallTopImg,
      wallFrontImg,
      propsSheet: assets.propsSheet,
    };
  }

  screenToWorld(sx, sy) {
    return {
      x: this.camX + sx / this.zoom,
      y: this.camY + sy / this.zoom,
    };
  }

  _drawPropFrame(ctx, frameIdx, x, y, drawSize, angle = 0) {
    if (!assets.propsSheet) return false;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.imageSmoothingEnabled = false;
    drawSheetFrame(ctx, assets.propsSheet, frameIdx, 128, drawSize);
    ctx.restore();
    return true;
  }

  addFloatingText(x, y, text, color = '#4ade80') {
    const nearby = this.floatingTexts.filter((f) => Math.hypot(f.x - x, f.y - (y - 34)) < 55).length;
    this.floatingTexts.push({ x, y: y - 34 - nearby * 15, text, color, life: 1.15, maxLife: 1.15 });
    if (this.floatingTexts.length > 24) this.floatingTexts.shift();
  }

  _drawPlayerSprite(ctx, p, beamActive, time, suitId, custVis = null) {
    const px = p.renderX ?? p.x;
    const py = p.renderY ?? p.y;
    const pAim = p.renderAngle ?? p.aimAngle ?? 0;
    const speed = Math.hypot(p.vx || 0, p.vy || 0);
    const moving = speed > 8;
    const stride = moving ? Math.sin(p.walkPhase) : 0;
    const walkBob = moving ? Math.abs(stride) * (p.sprinting ? 3.8 : p.crouching ? 1.4 : 2.8) : 0;
    const breath = !moving ? Math.sin(time * 3.0) * 0.022 : 0;
    const squashX = moving
      ? 1 - Math.abs(stride) * (p.sprinting ? 0.05 : 0.032) + (p.crouching ? 0.035 : 0)
      : 1 - breath * 0.65 + (p.crouching ? 0.03 : 0);
    const squashY = moving
      ? 1 + Math.abs(stride) * (p.sprinting ? 0.062 : 0.042) - (p.crouching ? 0.045 : 0)
      : 1 + breath - (p.crouching ? 0.04 : 0);
    const tilt = moving ? Math.max(-0.11, Math.min(0.11, (p.vx || 0) / (p.sprinting ? 1100 : 1450))) : 0;

    // Subtle sprint / fast-step dust puffs behind combat boots
    if (p.sprinting && moving && time - this._puffTimer > 0.14) {
      this._puffTimer = time;
      this.footPuffs.push({
        x: px - Math.cos(pAim) * 10 + (Math.random() - 0.5) * 6,
        y: py + 6 + (Math.random() - 0.5) * 4,
        r: 4.5,
        maxR: 13,
        life: 0.38,
        maxLife: 0.38,
        col: 'rgba(148, 163, 184, 0.34)',
      });
      if (this.footPuffs.length > 28) this.footPuffs.shift();
    }

    if (p.crouching) {
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(px, py + 5, 21, 11.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    // Grounded elliptical shadow at player's feet (scales subtly with stride bounce)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
    ctx.beginPath();
    ctx.ellipse(px, py + 7, (p.crouching ? 17 : 15) * (1 - walkBob * 0.025), (p.crouching ? 9 : 7.5), 0, 0, Math.PI * 2);
    ctx.fill();

    // Custom Suit Colorway ground telemetry trim ring (when non-default suit rig equipped)
    if (custVis?.suit?.color) {
      ctx.save();
      ctx.strokeStyle = custVis.suit.trimColor || '#f59e0b';
      ctx.globalAlpha = 0.52;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(px, py + 6, 17, 9.2, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Pixel-art operator sprite sheet (with seamless fallback to articulated rig before load)
    const suitSheet = assets.playerSuits[suitId] || assets.sheets.player;
    ctx.save();
    ctx.translate(px, py + 8 - walkBob * 0.35);
    ctx.rotate(tilt * 0.45);
    if (suitSheet && suitSheet.width >= 768 && suitSheet.height >= 640) {
      const { col, row, flipX } = getPlayerFrame(p, time);
      ctx.scale((flipX ? -1 : 1) * squashX, squashY);
      const prevSmooth = ctx.imageSmoothingEnabled;
      ctx.imageSmoothingEnabled = false;
      drawSheetCell(ctx, suitSheet, col, row, 128, 56, 56, 0.5, 0.92);
      ctx.imageSmoothingEnabled = prevSmooth;
    } else {
      ctx.scale(squashX, squashY);
      drawArticulatedPlayer(ctx, p, beamActive, time, suitId);
    }
    ctx.restore();

    // Subtle Suit Rig color glaze over torso when custom rig tint is active
    if (custVis?.suit?.color) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = custVis.suit.color;
      ctx.beginPath();
      ctx.ellipse(px, py - 14 - walkBob * 0.35, 9.5, 11.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Custom Helmet Visor Optic Glint
    if (custVis?.visor) {
      const vx = px + Math.cos(pAim) * 5.2;
      const vy = py - (p.crouching ? 16 : 24) + Math.sin(pAim) * 2.2 - walkBob * 0.35;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const vg = ctx.createRadialGradient(vx, vy, 0.5, vx, vy, 6.5);
      vg.addColorStop(0, custVis.visor.core || '#fde68a');
      vg.addColorStop(0.55, custVis.visor.glow || 'rgba(251,191,36,0.55)');
      vg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = vg;
      ctx.beginPath();
      ctx.arc(vx, vy, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (p.invulnTimer > 0) {
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.42 + Math.abs(Math.sin(time * 22)) * 0.55})`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(px, py - 6, 22, 17, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (p.carryWeight > 0.14) {
      ctx.fillStyle = p.carryWeight > 0.35 ? '#ef4444' : '#f59e0b';
      ctx.beginPath();
      ctx.arc(px - Math.cos(pAim) * 10, py - 18 - walkBob * 0.5, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    if (beamActive) {
      const hx = px + Math.cos(pAim) * 17;
      const hy = py - (p.crouching ? 10 : 17) + Math.sin(pAim) * 8 - walkBob * 0.4;
      const lampMid = custVis?.beam?.lampGlow || 'rgba(253, 224, 130, 0.4)';
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const lg = ctx.createRadialGradient(hx, hy, 1, hx, hy, p.beamMode === 'high' ? 15 : 11);
      lg.addColorStop(0, 'rgba(255, 252, 240, 0.94)');
      lg.addColorStop(0.5, lampMid);
      lg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(hx, hy, p.beamMode === 'high' ? 15 : 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  _drawMonsterSprite(ctx, m, time) {
    const mx = m.renderX ?? m.x;
    const my = m.renderY ?? m.y;
    const mAng = m.renderAngle ?? m.angle ?? 0;
    const hoverBob = m.type === 'watcher' ? Math.sin(time * 3.5 + mx) * 2.2 : 0;
    const shakeX =
      (m.type === 'husk' || m.type === 'lurker') && m.wakeTimer > 0
        ? (Math.random() - 0.5) * 4.5
        : 0;
    const lungeY = m.bashing ? Math.abs(Math.sin(time * 18)) * -4 : 0;
    const mSheet = assets.sheets[m.type];
    const usePixelSheet = Boolean(mSheet && mSheet.width === 768 && mSheet.height === 640);
    const drawSize =
      m.type === 'warden'
        ? 88
        : m.type === 'lurker'
          ? (m.disguised ? 52 : 64)
          : 66;
    const anchorY = m.type === 'warden' ? 0.94 : 0.92;

    // Ghost afterimage trails for Husk / chasing predators
    if (m.trail && m.trail.length > 0 && (m.type === 'husk' || m.state === 'CHASE')) {
      for (let i = 0; i < m.trail.length; i++) {
        const tr = m.trail[i];
        const a = ((i + 1) / (m.trail.length + 1)) * 0.24;
        const trTime = time - (m.trail.length - i) * 0.04;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.translate(tr.x, tr.y + 8);
        if (usePixelSheet) {
          const { col, row, flipX } = getMonsterFrame(m, trTime);
          ctx.scale((flipX ? -1 : 1) * 0.95, 0.95);
          ctx.imageSmoothingEnabled = false;
          drawSheetCell(ctx, mSheet, col, row, 128, drawSize, drawSize, 0.5, anchorY);
        } else {
          ctx.scale(0.95, 0.95);
          drawArticulatedMonster(ctx, m, trTime);
        }
        ctx.restore();
      }
    }

    ctx.save();
    ctx.fillStyle = m.type === 'watcher' ? 'rgba(20, 6, 36, 0.52)' : 'rgba(0, 0, 0, 0.62)';
    ctx.beginPath();
    ctx.ellipse(mx, my + 7, m.radius + 5, (m.radius + 3) * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();

    if (m.type === 'warden') {
      const wPulse = 0.5 + 0.5 * Math.sin(time * (m.overdrive ? 14 : 8));
      ctx.strokeStyle = m.overdrive
        ? `rgba(251, 113, 133, ${0.65 + 0.35 * wPulse})`
        : `rgba(244, 63, 94, ${0.45 + 0.45 * wPulse})`;
      ctx.lineWidth = m.overdrive ? 3.2 : 2.4;
      ctx.beginPath();
      ctx.ellipse(mx, my + 5, m.radius + 12 + wPulse * (m.overdrive ? 7 : 4), (m.radius + 9) * 0.62, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (m.isRareVariant) {
      const vPulse = 0.5 + 0.5 * Math.sin(time * 9 + mx);
      ctx.save();
      ctx.strokeStyle = m.variantTint || '#fbbf24';
      ctx.globalAlpha = 0.55 + vPulse * 0.35;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(mx, my + 5, m.radius + 11 + vPulse * 3, (m.radius + 7) * 0.62, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = m.variantAura || 'rgba(251, 191, 36, 0.25)';
      ctx.globalAlpha = 0.28 + vPulse * 0.14;
      ctx.beginPath();
      ctx.ellipse(mx, my + 5, m.radius + 9, (m.radius + 6) * 0.58, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (m.type === 'stalker' && m.state === 'CHASE') {
      ctx.fillStyle = 'rgba(239, 68, 68, 0.24)';
      ctx.beginPath();
      ctx.ellipse(mx, my + 4, m.radius + 11, (m.radius + 8) * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (m.type === 'watcher') {
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.52)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(mx, my + 5, m.radius + 8 + Math.sin(time * 9) * 2, (m.radius + 5) * 0.58, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (m.type === 'husk' && m.frozen) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(mx, my + 5, m.radius + 7, (m.radius + 5) * 0.6, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (m.type === 'lurker' && !m.disguised) {
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.68)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(mx, my + 5, m.radius + 9, (m.radius + 6) * 0.6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Warden roar shockwave ring + overdrive furnace aura
    if (m.type === 'warden' && (m.roarTimer || 0) > 0) {
      const rp = Math.max(0, Math.min(1, 1 - m.roarTimer / 0.85));
      ctx.save();
      ctx.strokeStyle = `rgba(251, 113, 133, ${(1 - rp) * 0.9})`;
      ctx.lineWidth = 3.2 - rp * 1.6;
      ctx.beginPath();
      ctx.ellipse(mx, my + 2, m.radius + 14 + rp * 54, (m.radius + 10 + rp * 42) * 0.65, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(254, 205, 211, ${(1 - rp) * 0.55})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(mx, my + 2, m.radius + 6 + rp * 34, (m.radius + 4 + rp * 26) * 0.65, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Attack lunge windup telegraph arc (brief readable strike anticipation)
    const lungeFrac = Math.min(1, (m.lungeTimer || 0) / 0.22);
    if (lungeFrac > 0.1 && m.stunTimer <= 0 && !m.frozen && !m.disguised) {
      ctx.save();
      ctx.translate(mx, my + 2);
      ctx.rotate(mAng);
      ctx.strokeStyle = `rgba(244, 63, 94, ${0.45 + lungeFrac * 0.5})`;
      ctx.lineWidth = 2.4 + lungeFrac * 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, m.radius + 9 + lungeFrac * 6, -0.68, 0.68);
      ctx.stroke();
      ctx.restore();
    }

    const chasePulse = m.state === 'CHASE' && m.stunTimer <= 0 && !m.frozen ? Math.sin(time * 13 + mx) : 0;
    const lungeBoost = lungeFrac * 0.08;
    const mScaleX = 1 - Math.abs(chasePulse) * 0.035 + lungeBoost * 0.6;
    const mScaleY = 1 + Math.abs(chasePulse) * 0.05 + lungeBoost;
    const mTilt = m.state === 'CHASE' && m.stunTimer <= 0 && !m.frozen ? Math.cos(mAng) * 0.06 : 0;
    ctx.translate(mx + shakeX, my + 8 + hoverBob + lungeY - Math.abs(chasePulse) * 1.8);
    ctx.rotate(mTilt);

    if (usePixelSheet) {
      const { col, row, flipX } = getMonsterFrame(m, time);
      ctx.save();
      ctx.scale((flipX ? -1 : 1) * mScaleX, mScaleY);
      ctx.imageSmoothingEnabled = false;
      drawSheetCell(ctx, mSheet, col, row, 128, drawSize, drawSize, 0.5, anchorY);
      ctx.restore();
    } else {
      ctx.scale(mScaleX, mScaleY);
      drawArticulatedMonster(ctx, m, time);
    }

    // Rising furnace ember sparks for The Warden (intensifies in Phase 2 Overdrive)
    if (m.type === 'warden' && this.quality !== 'low') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const emberCount = m.overdrive ? 5 : 3;
      for (let i = 0; i < emberCount; i++) {
        const ep = (time * (m.overdrive ? 2.1 : 1.6) + i * (1 / emberCount)) % 1;
        ctx.fillStyle = m.overdrive
          ? `rgba(253, 186, 116, ${(1 - ep) * 0.92})`
          : `rgba(251, 113, 133, ${(1 - ep) * 0.85})`;
        ctx.beginPath();
        ctx.arc(Math.sin(time * 4.5 + i * 2.1) * (m.overdrive ? 15 : 10), -24 - ep * 26, (m.overdrive ? 2.2 : 1.8) * (1 - ep * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Frozen Husk crystalline stasis lock + wake-up fracture sparks
    if (m.type === 'husk' && m.frozen) {
      ctx.save();
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.82)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -34);
      ctx.lineTo(10, -24);
      ctx.lineTo(0, -14);
      ctx.lineTo(-10, -24);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    } else if (m.type === 'husk' && m.wakeTimer > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(254, 215, 170, 0.9)';
      ctx.lineWidth = 1.6;
      for (let k = 0; k < 4; k++) {
        const a = time * 10 + (k * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 6, -22 + Math.sin(a) * 6);
        ctx.lineTo(Math.cos(a) * 16, -22 + Math.sin(a) * 16);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Watcher High-Beam dazzle interference sparks
    if (m.type === 'watcher' && m.dazzled && m.stunTimer <= 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
      ctx.lineWidth = 1.5;
      for (let d = 0; d < 3; d++) {
        const ang = time * 16 + d * 2.1;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * 7, -24 + Math.sin(ang) * 7);
        ctx.lineTo(Math.cos(ang + 0.3) * 16, -24 + Math.sin(ang + 0.3) * 14);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Crackling EMP Stun Arcs
    if (m.stunTimer > 0) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(0, -14, m.radius + 8, m.radius + 4, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 1.4;
      for (let a = 0; a < 3; a++) {
        const ang = time * 14 + a * 2.1;
        const rx = Math.cos(ang) * (m.radius + 6);
        const ry = -14 + Math.sin(ang) * (m.radius + 2);
        ctx.beginPath();
        ctx.moveTo(rx * 0.5, ry - 4);
        ctx.lineTo(rx, ry);
        ctx.lineTo(rx * 0.8 + (Math.random() - 0.5) * 6, ry + 6);
        ctx.stroke();
      }
    }

    // Diegetic AI awareness cues (! on spot/chase, ? on investigate/search)
    if (!m.disguised && m.stunTimer <= 0) {
      const topY = m.type === 'warden' ? -72 : -52;
      if ((m.alertCueTimer || 0) > 0 || m.state === 'CHASE') {
        const cueBoost = (m.alertCueTimer || 0) > 0 ? 1 : 0.62;
        const bob = Math.sin(time * 14) * 1.5;
        ctx.save();
        ctx.globalAlpha = cueBoost;
        ctx.font = '900 13px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(4, 6, 10, 0.92)';
        ctx.strokeText('!', 0, topY + bob);
        ctx.fillStyle = m.type === 'warden' ? '#fb7185' : '#ef4444';
        ctx.fillText('!', 0, topY + bob);
        ctx.restore();
      } else if (m.state === 'INVESTIGATE' || m.state === 'SEARCH') {
        const bob = Math.sin(time * 6) * 1.5;
        ctx.save();
        ctx.globalAlpha = 0.78;
        ctx.font = '800 12px Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(4, 6, 10, 0.9)';
        ctx.strokeText('?', 0, topY + bob);
        ctx.fillStyle = '#fbbf24';
        ctx.fillText('?', 0, topY + bob);
        ctx.restore();
      }
    }
    ctx.restore();
  }

  _drawLootItem(ctx, item, time) {
    const pulse = 1 + Math.sin(time * 4.5 + item.id) * 0.1;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(item.x, item.y, 2, item.x, item.y, item.radius * 2.5);
    g.addColorStop(0, `${item.color}66`);
    g.addColorStop(1, `${item.color}00`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(item.x, item.y, item.radius * 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.scale(pulse, pulse);
    if (assets.itemsSheet) {
      const frameMap = {
        'Data Drive': 0,
        'Encrypted Ledger': 0,
        'Fusion Cell': 1,
        'Bio-Sample Canister': 1,
        'Reactor Core': 2,
        'Relic Fragment': 3,
        'Prototype Core': 3,
        'Relic Core': 6,
      };
      const fIdx = frameMap[item.name] ?? 1;
      drawSheetFrame(ctx, assets.itemsSheet, fIdx, 128, item.radius * 2.3);
    } else if (item.name === 'Data Drive' || item.name === 'Encrypted Ledger') {
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.8;
      ctx.fillRect(-8, -6, 16, 12);
      ctx.strokeRect(-8, -6, 16, 12);
      ctx.fillStyle = Math.sin(time * 8 + item.id) > 0 ? '#38bdf8' : '#0284c7';
      ctx.fillRect(2, -3, 3, 3);
    } else if (item.name === 'Fusion Cell') {
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#1f1218';
      ctx.strokeStyle = item.color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI * 2 * i) / 8 + time * 0.6;
        const px = Math.cos(a) * item.radius;
        const py = Math.sin(a) * item.radius;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawDiegeticPrompt(ctx, state) {
    // Draw circular channel ring if actively channeling Heavy Core / Breaker
    const ch = state.player.channel;
    if (ch && ch.target) {
      const pct = Math.min(1, ch.progress / ch.duration);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(ch.target.x, ch.target.y, 24, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = '#4ade80';
      ctx.beginPath();
      ctx.arc(ch.target.x, ch.target.y, 24, -Math.PI * 0.5, -Math.PI * 0.5 + pct * Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (!state.prompt || !state.prompt.target) return;
    const pr = state.prompt;
    if (state.map.isTutorial && pr.kind === 'quota_locked' && (state.tutorialStep || 0) < 5) {
      return;
    }
    let tx = pr.target.x;
    let ty = pr.target.y;
    if (pr.kind === 'call_lift' || pr.kind === 'quota_locked' || pr.kind === 'boss_locked') {
      tx = pr.target.consoleX;
      ty = pr.target.consoleY;
    }
    if (!Number.isFinite(tx) || !Number.isFinite(ty)) return;

    let shortTag = 'USE';
    let ringCol = '#f59e0b';
    if (pr.kind === 'loot') shortTag = `GRAB $${pr.target.value}`;
    else if (pr.kind === 'keycard') {
      shortTag = 'KEYCARD';
      ringCol = '#fbbf24';
    } else if (pr.kind === 'document') {
      shortTag = `INTEL ${pr.target.code || ''}`.trim();
      ringCol = '#38bdf8';
    } else if (pr.kind === 'objective_node') {
      shortTag = state.facilityObjective?.promptVerb || 'OBJECTIVE';
      ringCol = state.facilityObjective?.accent || '#38bdf8';
    } else if (pr.kind === 'secret_wall') {
      shortTag = 'BREACH WALL';
      ringCol = '#fbbf24';
    } else if (pr.kind === 'boss_pylon') {
      shortTag = 'ARM PYLON';
      ringCol = '#38bdf8';
    } else if (pr.kind === 'boss_locked') {
      shortTag = 'ARM 1 PYLON';
      ringCol = '#f43f5e';
    } else if (pr.kind === 'trap') {
      shortTag = `DISARM +$${state.stats?.trapScrapBonus || 45}`;
      ringCol = '#4ade80';
    } else if (pr.kind === 'terminal') {
      shortTag = 'HACK CCTV';
      ringCol = '#38bdf8';
    } else if (pr.kind === 'unlock_door_keycard') {
      shortTag = 'KEYCARD UNLOCK';
      ringCol = '#4ade80';
    } else if (pr.kind === 'battery') {
      shortTag = '+55% CELL';
      ringCol = '#4ade80';
    } else if (pr.kind === 'enter_locker') {
      shortTag = 'HIDE';
      ringCol = '#38bdf8';
    } else if (pr.kind === 'exit_locker') {
      shortTag = 'EXIT';
      ringCol = '#38bdf8';
    } else if (pr.kind === 'door') {
      shortTag = pr.target.open ? 'CLOSE' : 'OPEN';
    } else if (pr.kind === 'locked_door') {
      shortTag = 'LOCKED';
      ringCol = '#ef4444';
    } else if (pr.kind === 'breaker') {
      shortTag = 'FLIP BREAKER';
    } else if (pr.kind === 'call_lift') {
      shortTag = 'CALL LIFT';
      ringCol = '#4ade80';
    } else if (pr.kind === 'quota_locked') {
      shortTag = `NEED $${state.sectorConfig.quota - state.player.bagValue}`;
      ringCol = '#ef4444';
    }

    const pulseR = 19 + Math.sin(state.time * 7) * 3;
    ctx.save();
    ctx.strokeStyle = ringCol;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(tx, ty, pulseR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.font = '800 10px Consolas, monospace';
    const w = Math.max(46, ctx.measureText(shortTag).width + 14);
    ctx.fillStyle = 'rgba(6, 9, 14, 0.9)';
    ctx.strokeStyle = ringCol;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(tx - w * 0.5, ty - 38, w, 18, 9);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = ringCol;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(shortTag, tx, ty - 29);
    ctx.restore();
  }

  _drawMinimap(ctx, state) {
    if (!this.showMinimap) return;
    const map = state.map;
    const gw = map.gridW || GRID_W;
    const gh = map.gridH || GRID_H;
    const cell = this.viewW < 640 || this.viewH < 480 ? 2.4 : 3.4;
    const w = gw * cell;
    const h = gh * cell;
    const mx = 10;
    const maxSafeY = Math.max(58, this.viewH - 166 - h);
    const my = Math.min(maxSafeY, Math.max(58, this.hudSafeTop));

    ctx.save();
    ctx.fillStyle = 'rgba(6, 9, 14, 0.8)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.fillRect(mx - 4, my - 4, w + 8, h + 8);
    ctx.strokeRect(mx - 4, my - 4, w + 8, h + 8);

    for (let ty = 0; ty < gh; ty++) {
      for (let tx = 0; tx < gw; tx++) {
        if (!map.explored[ty * gw + tx]) continue;
        ctx.fillStyle = map.grid[ty][tx] === 0 ? 'rgba(148, 163, 184, 0.36)' : 'rgba(15, 23, 42, 0.92)';
        ctx.fillRect(mx + tx * cell, my + ty * cell, cell, cell);
      }
    }

    ctx.fillStyle = state.extraction.active ? '#ef4444' : '#22c55e';
    ctx.fillRect(mx + (map.lift.tx - 1) * cell, my + (map.lift.ty - 1) * cell, cell * 3, cell * 3);

    if (map.breaker && !map.breaker.activated && map.explored[map.breaker.ty * gw + map.breaker.tx]) {
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(mx + map.breaker.tx * cell, my + map.breaker.ty * cell, cell, cell);
    }

    // Facility Objective Nodes (pulsing beacons on minimap)
    if (map.objectiveNodes) {
      for (const node of map.objectiveNodes) {
        if (node.completed) continue;
        ctx.fillStyle = node.accent || '#38bdf8';
        ctx.fillRect(mx + node.tx * cell - 0.5, my + node.ty * cell - 0.5, cell + 1, cell + 1);
      }
    }

    // Boss Containment Pylons (always visible on Boss sectors for tactical kiting)
    if (map.bossPylons) {
      for (const pylon of map.bossPylons) {
        if (pylon.discharged) continue;
        ctx.fillStyle = pylon.armed ? '#38bdf8' : '#fbbf24';
        ctx.fillRect(mx + pylon.tx * cell - 0.5, my + pylon.ty * cell - 0.5, cell + 1, cell + 1);
      }
    }

    // Hidden Lore Documents when explored or revealed by CCTV
    if (map.documents) {
      ctx.fillStyle = '#38bdf8';
      for (const doc of map.documents) {
        if (doc.collected) continue;
        if (state.cctvRevealTimer > 0 || map.explored[doc.ty * gw + doc.tx]) {
          ctx.fillRect(mx + doc.tx * cell, my + doc.ty * cell, cell, cell);
        }
      }
    }

    if (state.cctvRevealTimer > 0) {
      ctx.fillStyle = '#fbbf24';
      for (const item of map.loot) {
        if (item.collected || item.inSecretRoom) continue;
        ctx.fillRect(mx + (item.x / TILE) * cell - 1, my + (item.y / TILE) * cell - 1, 2.6, 2.6);
      }
      if (map.keycards) {
        ctx.fillStyle = '#38bdf8';
        for (const kc of map.keycards) {
          if (kc.collected) continue;
          ctx.fillRect(mx + (kc.x / TILE) * cell - 1, my + (kc.y / TILE) * cell - 1, 2.8, 2.8);
        }
      }
    }

    for (const m of state.monsters) {
      if (m.pingTimer <= 0) continue;
      ctx.fillStyle =
        m.variantTint ||
        (m.type === 'stalker'
          ? '#ef4444'
          : m.type === 'husk'
            ? '#ffffff'
            : m.type === 'lurker'
              ? '#f59e0b'
              : m.type === 'warden'
                ? '#f43f5e'
                : '#c084fc');
      ctx.beginPath();
      ctx.arc(mx + (m.x / TILE) * cell, my + (m.y / TILE) * cell, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(mx + (state.player.x / TILE) * cell, my + (state.player.y / TILE) * cell, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawJumpscare(ctx, state) {
    const prog = Math.max(0, Math.min(1, 1 - state.deathTimer / 0.62));
    const rush = Math.pow(prog, 0.72);
    const scale = 1.04 + rush * 0.68;
    const killerType = state.killer?.type || 'stalker';
    const jsImg = assets.jumpscares[killerType] || assets.jumpscares.stalker;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#030102';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    if (jsImg) {
      const base = Math.max(this.viewW, this.viewH) * scale;
      const jitter = 20 + prog * 28;
      const jx = (this.viewW - base) * 0.5 + (Math.random() - 0.5) * jitter;
      const jy = (this.viewH - base) * 0.5 + (Math.random() - 0.5) * jitter;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(jsImg, jx, jy, base, base);

      // Subtle red chromatic offset echo during peak lunge
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.22 + prog * 0.16;
      const shift = (Math.random() - 0.5) * 18;
      ctx.drawImage(jsImg, jx + shift, jy, base, base);
      ctx.restore();
    }

    // Dark horror tunnel vignette to focus terror directly on the monster's face
    const vig = ctx.createRadialGradient(
      this.viewW * 0.5,
      this.viewH * 0.48,
      Math.min(this.viewW, this.viewH) * 0.18,
      this.viewW * 0.5,
      this.viewH * 0.5,
      Math.max(this.viewW, this.viewH) * 0.72
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(0.68, 'rgba(30, 2, 6, 0.42)');
    vig.addColorStop(1, 'rgba(4, 0, 2, 0.92)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Impact white-red strobe on first 90ms + crimson horror tint
    if (prog < 0.14) {
      ctx.fillStyle = `rgba(255, 228, 230, ${(1 - prog / 0.14) * 0.42})`;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }
    ctx.fillStyle = `rgba(220, 38, 38, ${0.14 + prog * 0.22})`;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    for (let i = 0; i < 12; i++) {
      const y = Math.random() * this.viewH;
      const h = 2 + Math.random() * 11;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(239, 68, 68, 0.34)' : 'rgba(56, 189, 248, 0.18)';
      ctx.fillRect(0, y, this.viewW, h);
    }
    ctx.restore();
  }

  renderAttractBackdrop(time) {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#040609';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    if (assets.titleBg) {
      const scale = Math.max(this.viewW / 1280, this.viewH / 720) * (1.03 + Math.sin(time * 0.25) * 0.025);
      const dw = 1280 * scale;
      const dh = 720 * scale;
      const dx = (this.viewW - dw) * 0.5 + Math.cos(time * 0.18) * 14;
      const dy = (this.viewH - dh) * 0.5;
      ctx.drawImage(assets.titleBg, dx, dy, dw, dh);
    }

    ctx.save();
    for (let i = 0; i < 24; i++) {
      const px = ((i * 173 + time * 18) % (this.viewW + 40)) - 20;
      const py = ((i * 97 - time * 12) % (this.viewH + 40) + this.viewH) % this.viewH;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(253, 224, 130, 0.35)' : 'rgba(239, 68, 68, 0.25)';
      ctx.beginPath();
      ctx.arc(px, py, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  render(state, dt = 0.016) {
    if (!state) return;
    if (dt > 0.0005 && dt < 0.5) {
      this.fpsSmooth += (1 / dt - this.fpsSmooth) * 0.08;
    }
    const ctx = this.ctx;
    const dctx = this.darkCtx;
    const p = state.player;
    const map = state.map;
    const biome = map.biome;
    const gw = map.gridW || GRID_W;
    const gh = map.gridH || GRID_H;
    const activeSegs = getActiveSegments(map);
    const procTex = getBiomeTextures(biome.id);
    const floorImg = assets.floors[biome.id];
    const wallTopImg = assets.wallsTop[biome.id];
    const wallFrontImg = assets.wallsFront[biome.id];
    const custVis = getCustomizationVisuals(state.customization);

    const viewWorldW = this.viewW / this.zoom;
    const viewWorldH = this.viewH / this.zoom;
    const isPortrait = this.viewH > this.viewW;
    const camAnchorY = isPortrait ? 0.42 : 0.5;

    const px = p.renderX ?? p.x;
    const py = p.renderY ?? p.y;
    const pAim = p.renderAngle ?? p.aimAngle ?? 0;

    const leadX = p.hidingLocker ? 0 : Math.cos(pAim) * 46;
    const leadY = p.hidingLocker ? 0 : Math.sin(pAim) * 46;
    const targetCamX = px + leadX - viewWorldW * 0.5;
    const targetCamY = py + leadY - viewWorldH * camAnchorY;
    if (!this.camInit) {
      this.camX = targetCamX;
      this.camY = targetCamY;
      this.camInit = true;
    } else {
      const camBlend = 1 - Math.exp(-9 * Math.max(0.001, dt));
      this.camX += (targetCamX - this.camX) * camBlend;
      this.camY += (targetCamY - this.camY) * camBlend;
    }

    const shakeX = state.shake > 0.2 ? (Math.random() - 0.5) * state.shake * 2 : 0;
    const shakeY = state.shake > 0.2 ? (Math.random() - 0.5) * state.shake * 2 : 0;
    const ox = -this.camX + shakeX;
    const oy = -this.camY + shakeY;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#040609';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    ctx.save();
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(ox, oy);

    const camBounds = computeCameraBounds(this.camX, this.camY, viewWorldW, viewWorldH, 72);
    this._syncStaticMapLayers(map, gw, gh, biome, procTex, floorImg, wallTopImg, wallFrontImg);
    const blitRect = computeClampedBlitRect(
      this.camX,
      this.camY,
      viewWorldW,
      viewWorldH,
      gw * TILE,
      gh * TILE,
      64
    );

    // Pre-baked Static Floor, Contact Shadows, Decals & Floor Props (single cropped blit)
    if (blitRect.sw > 0 && blitRect.sh > 0) {
      const prevFloorSmooth = ctx.imageSmoothingEnabled;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        this.floorStaticCanvas,
        blitRect.sx,
        blitRect.sy,
        blitRect.sw,
        blitRect.sh,
        blitRect.sx,
        blitRect.sy,
        blitRect.sw,
        blitRect.sh
      );
      ctx.imageSmoothingEnabled = prevFloorSmooth;
    }

    if (this.footPuffs.length > 0) {
      for (let i = this.footPuffs.length - 1; i >= 0; i--) {
        const pf = this.footPuffs[i];
        pf.life -= dt;
        if (pf.life <= 0) {
          this.footPuffs.splice(i, 1);
          continue;
        }
        if (!isInCameraBounds(pf.x, pf.y, pf.maxR, camBounds)) continue;
        const prog = 1 - pf.life / pf.maxLife;
        const rad = pf.r + (pf.maxR - pf.r) * prog;
        ctx.save();
        ctx.globalAlpha = (1 - prog) * 0.72;
        ctx.fillStyle = pf.col;
        ctx.beginPath();
        ctx.arc(pf.x, pf.y, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    if (state.footprints) {
      for (const fp of state.footprints) {
        if (!isInCameraBounds(fp.x, fp.y, 8, camBounds)) continue;
        ctx.save();
        ctx.globalAlpha = Math.max(0, (fp.life / fp.maxLife) * 0.48);
        ctx.translate(fp.x, fp.y);
        ctx.rotate(fp.angle);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(-3, -5, 5, 3);
        ctx.fillRect(1, 2, 5, 3);
        ctx.restore();
      }
    }

    // Sound Hazards (PNG Sprites)
    if (map.hazards) {
      for (const h of map.hazards) {
        if (!isInCameraBounds(h.x, h.y, h.r + 8, camBounds)) continue;
        if (h.type === 'glass') {
          if (!this._drawPropFrame(ctx, 4, h.x, h.y, h.r * 2.1, h.id)) {
            ctx.fillStyle = 'rgba(226, 232, 240, 0.45)';
            for (let i = 0; i < 7; i++) {
              const a = (Math.PI * 2 * i) / 7 + h.id;
              const px = h.x + Math.cos(a) * (h.r * 0.55);
              const py = h.y + Math.sin(a) * (h.r * 0.55);
              ctx.beginPath();
              ctx.moveTo(px, py - 4);
              ctx.lineTo(px + 5, py + 3);
              ctx.lineTo(px - 3, py + 4);
              ctx.closePath();
              ctx.fill();
            }
          }
        } else if (h.type === 'electric') {
          if (!this._drawPropFrame(ctx, 13, h.x, h.y, h.r * 2.2, h.id)) {
            ctx.fillStyle = 'rgba(16, 185, 129, 0.38)';
            ctx.beginPath();
            ctx.ellipse(h.x, h.y, h.r, h.r * 0.72, h.id, 0, Math.PI * 2);
            ctx.fill();
          }
          if (Math.sin(state.time * 11 + h.id) > 0.4) {
            ctx.strokeStyle = 'rgba(110, 231, 183, 0.65)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.ellipse(h.x, h.y, h.r * 0.78, h.r * 0.55, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        } else {
          if (!this._drawPropFrame(ctx, 5, h.x, h.y, h.r * 2.2, h.id)) {
            ctx.fillStyle = 'rgba(14, 116, 144, 0.34)';
            ctx.strokeStyle = 'rgba(125, 211, 252, 0.34)';
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.ellipse(h.x, h.y, h.r, h.r * 0.72, h.id, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }
      }
    }

    // Steam Vents (3D Grate + Animated Volumetric Steam Plumes)
    if (map.steamVents) {
      for (const v of map.steamVents) {
        if (!isInCameraBounds(v.x, v.y, v.r + 18, camBounds)) continue;
        if (!this._drawPropFrame(ctx, 6, v.x, v.y, 30, 0)) {
          ctx.fillStyle = '#0f172a';
          ctx.strokeStyle = '#475569';
          ctx.lineWidth = 1.5;
          ctx.fillRect(v.x - 10, v.y - 10, 20, 20);
          ctx.strokeRect(v.x - 10, v.y - 10, 20, 20);
        }
        if (v.active) {
          if (assets.sheets.fx) {
            const sFrame = 4 + (Math.floor(state.time * 6 + v.id) % 4);
            const puffScale = v.r * (1.85 + Math.sin(state.time * 5 + v.id) * 0.25);
            ctx.save();
            ctx.globalAlpha = 0.62;
            ctx.translate(v.x, v.y - 4);
            drawSheetFrame(ctx, assets.sheets.fx, sFrame, 128, puffScale);
            ctx.restore();
          } else {
            const puff = 0.5 + 0.5 * Math.sin(state.time * 8 + v.id);
            ctx.fillStyle = `rgba(226, 232, 240, ${0.15 + puff * 0.1})`;
            ctx.beginPath();
            ctx.arc(v.x, v.y, v.r * (0.75 + puff * 0.2), 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    // Lift Bay (Cached Pattern)
    const lift = map.lift;
    const lx = lift.x - lift.halfSize;
    const ly = lift.y - lift.halfSize;
    const lSize = lift.halfSize * 2;
    if (!this.hazardPattern) this.hazardPattern = getHazardChevronPattern(ctx);
    if (this.hazardPattern) {
      ctx.fillStyle = this.hazardPattern;
      ctx.fillRect(lx - 4, ly - 4, lSize + 8, lSize + 8);
    }
    ctx.fillStyle = state.extraction.active
      ? 'rgba(127, 29, 29, 0.45)'
      : p.bagValue >= state.sectorConfig.quota
        ? 'rgba(20, 83, 45, 0.42)'
        : 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(lx + 4, ly + 4, lSize - 8, lSize - 8);
    ctx.strokeStyle = state.extraction.active
      ? '#ef4444'
      : p.bagValue >= state.sectorConfig.quota
        ? '#22c55e'
        : '#f59e0b';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(lx, ly, lSize, lSize);

    // Smoothly Animated Blast Doors + Living Facility Pressurized Lift Steam Mist
    const doorOpenGap = (state.extraction.doorAnim || 0) * 22;
    ctx.fillStyle = 'rgba(51, 65, 85, 0.72)';
    ctx.fillRect(lx + 8, ly + 8, Math.max(4, lSize * 0.5 - 10 - doorOpenGap), 6);
    ctx.fillRect(lift.x + 2 + doorOpenGap, ly + 8, Math.max(4, lSize * 0.5 - 10 - doorOpenGap), 6);
    if (doorOpenGap > 3 && this.quality !== 'low') {
      ctx.save();
      for (let i = 0; i < 4; i++) {
        const drift = ((state.time * 22 + i * 17) % 36);
        const a = Math.max(0, 1 - drift / 36) * 0.28;
        ctx.fillStyle = `rgba(186, 230, 253, ${a})`;
        ctx.beginPath();
        ctx.arc(lift.x + Math.sin(state.time * 3 + i * 2) * 18, ly + 14 + drift * 0.6, 8 + drift * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.fillStyle = state.extraction.active && state.extraction.stage === 'OPEN'
      ? '#4ade80'
      : state.bossLockdown?.active
        ? '#fb7185'
        : 'rgba(241, 245, 249, 0.88)';
    ctx.font = '800 10px Consolas, monospace';
    ctx.textAlign = 'center';
    const liftLabel = !state.extraction.active
      ? (state.bossLockdown?.active ? 'LOCKDOWN: ARM PYLON' : 'EXTRACTION LIFT')
      : state.extraction.stage === 'OPEN'
        ? 'BOARD LIFT NOW!'
        : `HOLD BAY ${state.extraction.timer.toFixed(1)}s`;
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
    ctx.shadowBlur = 4;
    ctx.fillText(liftLabel, lift.x, lift.y - 4);
    ctx.restore();

    // Subtle 4-corner Lift Bay status beacon lamps
    const cornerCol = state.extraction.active
      ? (state.extraction.stage === 'OPEN' ? '#4ade80' : '#ef4444')
      : state.bossLockdown?.active
        ? '#f43f5e'
        : p.bagValue >= state.sectorConfig.quota
          ? '#4ade80'
          : '#f59e0b';
    const cornerOffsets = [
      [lx + 7, ly + 7],
      [lx + lSize - 7, ly + 7],
      [lx + 7, ly + lSize - 7],
      [lx + lSize - 7, ly + lSize - 7],
    ];
    ctx.fillStyle = cornerCol;
    for (const [cx, cy] of cornerOffsets) {
      ctx.beginPath();
      ctx.arc(cx, cy, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }

    if (state.extraction.active) {
      const totalDur = Math.max(1, state.sectorConfig.extractDuration || 10);
      const prog = Math.max(0, Math.min(1, 1 - state.extraction.timer / totalDur));
      const isOpen = state.extraction.stage === 'OPEN';
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(lift.x, lift.y + 8, 22, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = isOpen ? '#4ade80' : state.extraction.stage === 'FINAL_HOLD' ? '#fb7185' : '#ef4444';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(lift.x, lift.y + 8, 22, -Math.PI * 0.5, -Math.PI * 0.5 + prog * Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Beveled Lift Console Terminal + Pulsing Beacon
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = state.extraction.active ? '#ef4444' : p.bagValue >= state.sectorConfig.quota ? '#4ade80' : '#f59e0b';
    ctx.lineWidth = 1.8;
    ctx.fillRect(lift.consoleX - 10, lift.consoleY - 10, 20, 20);
    ctx.strokeRect(lift.consoleX - 10, lift.consoleY - 10, 20, 20);
    ctx.fillStyle = state.extraction.active ? '#ef4444' : p.bagValue >= state.sectorConfig.quota ? '#4ade80' : '#fbbf24';
    ctx.beginPath();
    ctx.arc(lift.consoleX, lift.consoleY, 3.8 + Math.sin(state.time * 6) * 0.8, 0, Math.PI * 2);
    ctx.fill();

    // Smooth Sliding Blast Doors (Dedicated Horizontal Frame 1 / Vertical Frame 9 3D Sprites)
    if (map.doors) {
      for (const d of map.doors) {
        if (d.broken || !isInCameraBounds(d.x, d.y, TILE, camBounds)) continue;
        ctx.save();
        ctx.translate(d.x, d.y);
        const slideDist = d.openAnim * (TILE * 0.72);
        if (d.horizontal) ctx.translate(slideDist, 0);
        else ctx.translate(0, slideDist);
        const doorFrame = d.horizontal ? 1 : 9;
        if (!this._drawPropFrame(ctx, doorFrame, 0, 0, TILE * 1.15, 0)) {
          if (!d.horizontal) ctx.rotate(Math.PI / 2);
          ctx.fillStyle = d.locked ? '#991b1b' : '#475569';
          ctx.fillRect(-TILE * 0.5 + 2, -5.5, TILE - 4, 11);
        }
        if (d.locked) {
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(-5, -4, 10, 8);
        } else if (d.hp < d.maxHp) {
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(-10, -4);
          ctx.lineTo(2, 4);
          ctx.lineTo(12, -3);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Loot & Batteries (camera-culled)
    for (const item of map.loot) {
      if (!item.collected && isInCameraBounds(item.x, item.y, item.radius * 2.5, camBounds)) {
        this._drawLootItem(ctx, item, state.time);
      }
    }
    for (const bat of map.batteries) {
      if (bat.collected || !isInCameraBounds(bat.x, bat.y, 16, camBounds)) continue;
      if (assets.itemsSheet) {
        ctx.save();
        ctx.translate(bat.x, bat.y);
        drawSheetFrame(ctx, assets.itemsSheet, 4, 128, 22);
        ctx.restore();
      } else {
        ctx.fillStyle = '#15803d';
        ctx.strokeStyle = '#86efac';
        ctx.lineWidth = 1.4;
        ctx.fillRect(bat.x - 8, bat.y - 6, 16, 12);
        ctx.strokeRect(bat.x - 8, bat.y - 6, 16, 12);
        ctx.fillStyle = '#bbf7d0';
        ctx.fillRect(bat.x + 8, bat.y - 3, 3, 6);
      }
    }

    if (map.keycards) {
      for (const kc of map.keycards) {
        if (kc.collected || !isInCameraBounds(kc.x, kc.y, 16, camBounds)) continue;
        const kPulse = 1 + Math.sin(state.time * 6) * 0.08;
        ctx.save();
        ctx.translate(kc.x, kc.y);
        ctx.scale(kPulse, kPulse);
        if (assets.itemsSheet) {
          drawSheetFrame(ctx, assets.itemsSheet, 5, 128, 24);
        } else {
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(-8, -5, 16, 10);
        }
        ctx.restore();
      }
    }

    if (map.traps) {
      for (const tr of map.traps) {
        if (!tr.armed || !isInCameraBounds(tr.x, tr.y, 20, camBounds)) continue;
        this._drawPropFrame(ctx, 11, tr.x, tr.y, 26, 0);
        ctx.strokeStyle = `rgba(239, 68, 68, ${0.38 + Math.sin(state.time * 10 + tr.x) * 0.25})`;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, 13, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    if (state.sensors) {
      for (const s of state.sensors) {
        if (!isInCameraBounds(s.x, s.y, 60, camBounds)) continue;
        this._drawPropFrame(ctx, 12, s.x, s.y, 24, 0);
        const pulse = (state.time * 2.2) % 1;
        ctx.strokeStyle = `rgba(34, 211, 238, ${(1 - pulse) * 0.55})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(s.x, s.y, 10 + pulse * 48, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Hidden Lore Documents on Floor
    if (map.documents) {
      for (const doc of map.documents) {
        if (doc.collected || !isInCameraBounds(doc.x, doc.y, 18, camBounds)) continue;
        const dPulse = 0.72 + 0.28 * Math.sin(state.time * 5 + doc.tx);
        ctx.save();
        ctx.translate(doc.x, doc.y);
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = `rgba(56, 189, 248, ${dPulse})`;
        ctx.lineWidth = 1.5;
        ctx.fillRect(-7, -9, 14, 18);
        ctx.strokeRect(-7, -9, 14, 18);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(-4, -5, 8, 1.5);
        ctx.fillRect(-4, -1.5, 6, 1.5);
        ctx.fillRect(-4, 2, 7, 1.5);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(2, -8, 4, 4);
        ctx.restore();
      }
    }

    // Armed Boss Containment Pylon Floor Arc Fields
    if (map.bossPylons) {
      for (const pylon of map.bossPylons) {
        if (!pylon.armed || pylon.discharged || !isInCameraBounds(pylon.x, pylon.y, pylon.radius + 16, camBounds)) continue;
        const aPulse = 0.5 + 0.5 * Math.sin(state.time * 10 + pylon.id);
        ctx.save();
        ctx.strokeStyle = `rgba(56, 189, 248, ${0.42 + aPulse * 0.42})`;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(pylon.x, pylon.y, pylon.radius || 138, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = `rgba(56, 189, 248, ${0.06 + aPulse * 0.05})`;
        ctx.beginPath();
        ctx.arc(pylon.x, pylon.y, pylon.radius || 138, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Pre-baked 2.5D Extruded Pixel-Art Biome Walls + Front Bulkhead Faces (single cropped blit)
    if (blitRect.sw > 0 && blitRect.sh > 0) {
      const prevWallSmooth = ctx.imageSmoothingEnabled;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(
        this.wallStaticCanvas,
        blitRect.sx,
        blitRect.sy,
        blitRect.sw,
        blitRect.sh,
        blitRect.sx,
        blitRect.sy,
        blitRect.sw,
        blitRect.sh
      );
      ctx.imageSmoothingEnabled = prevWallSmooth;
    }

    // Hairline Cracked Secret Bulkhead Overlay (subtle visual tell under beam or proximity)
    if (map.secretWalls) {
      for (const sw of map.secretWalls) {
        if (sw.breached || !isInCameraBounds(sw.x, sw.y, TILE, camBounds)) continue;
        const wx = sw.tx * TILE;
        const wy = sw.ty * TILE;
        const glint = 0.35 + 0.3 * Math.sin(state.time * 4.5 + sw.tx);
        ctx.save();
        ctx.strokeStyle = 'rgba(2, 6, 14, 0.85)';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(wx + 8, wy + 7);
        ctx.lineTo(wx + 20, wy + 18);
        ctx.lineTo(wx + 16, wy + 31);
        ctx.lineTo(wx + 32, wy + 40);
        ctx.moveTo(wx + 20, wy + 18);
        ctx.lineTo(wx + 37, wy + 13);
        ctx.stroke();
        ctx.strokeStyle = `rgba(251, 191, 36, ${glint})`;
        ctx.lineWidth = 1.1;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Drifting Atmospheric Mist (profile + camera-culled)
    if (this.qualityProfile.allowMist && this.fpsSmooth >= 26) {
      for (const mc of this.mistClouds) {
        const mx = (mc.x + state.time * mc.vx) % map.width;
        if (!isInCameraBounds(mx, mc.y, mc.r, camBounds)) continue;
        const mg = ctx.createRadialGradient(mx, mc.y, 10, mx, mc.y, mc.r);
        mg.addColorStop(0, `rgba(148, 163, 184, ${mc.a})`);
        mg.addColorStop(1, 'rgba(148, 163, 184, 0)');
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.arc(mx, mc.y, mc.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Flashlight Cone (cached while player pose, beam params, and segments are unchanged)
    const beamGlitch = computeFlashlightGlitchState(state, state.time || 0);
    state._beamGlitch = beamGlitch;
    const flickerNoise = beamGlitch.active ? beamGlitch.flickerGain : 1;

    const beamParams = getBeamParams(state);
    const isLockerPeek = Boolean(p.hidingLocker);
    const beamActive = (p.flashlightOn && !p.hidingLocker && p.battery > 0) || isLockerPeek;
    const effectiveRange = isLockerPeek
      ? 188
      : beamParams.range * (beamGlitch.active ? beamGlitch.rangeScale : 1);
    const effectiveHalfAngle = isLockerPeek ? 0.33 : beamParams.halfAngle;
    const pMoveSpd = Math.hypot(p.vx || 0, p.vy || 0);
    const beamSway = pMoveSpd > 12 && !p.crouching ? Math.sin(p.walkPhase) * (p.sprinting ? 0.026 : 0.014) : 0;
    const coneAngle = pAim + beamSway + (beamGlitch.active && !isLockerPeek ? beamGlitch.angleJitter : 0);
    let coneVerts = null;
    if (beamActive) {
      if (
        shouldReuseFlashlightCone(
          this._playerConeCache,
          px,
          py,
          coneAngle,
          effectiveHalfAngle,
          effectiveRange,
          activeSegs
        )
      ) {
        coneVerts = this._playerConeCache.verts;
      } else {
        coneVerts = computeFlashlightCone(
          px,
          py,
          coneAngle,
          effectiveHalfAngle,
          effectiveRange,
          activeSegs
        );
        this._playerConeCache = {
          key: makeFlashlightConeKey(px, py, coneAngle, effectiveHalfAngle, effectiveRange),
          segsRef: activeSegs,
          verts: coneVerts,
        };
      }
    }

    // 2.5D Y-Sorted Upright Actors & Props (Crates, Lockers, Breaker, Monsters, Player — culled before sort)
    const yDrawList = [];

    if (map.props) {
      for (const pr of map.props) {
        if (pr.kind !== 'crate') continue;
        if (!isInCameraBounds(pr.x, pr.y, 28, camBounds)) continue;
        yDrawList.push({
          y: pr.y,
          draw: () => {
            if (!this._drawPropFrame(ctx, 3, pr.x, pr.y, 36, 0)) {
              ctx.fillStyle = '#44403c';
              ctx.fillRect(pr.x - 10, pr.y - 10, 20, 20);
            }
          },
        });
      }
    }

    if (map.breaker && isInCameraBounds(map.breaker.x, map.breaker.y, 30, camBounds)) {
      const brk = map.breaker;
      yDrawList.push({
        y: brk.y,
        draw: () => {
          ctx.save();
          ctx.translate(brk.x, brk.y + 6);
          if (assets.propsSheet) {
            ctx.imageSmoothingEnabled = false;
            drawSheetCell(ctx, assets.propsSheet, 2, 0, 128, 38, 38, 0.5, 0.78);
          } else {
            ctx.fillStyle = brk.activated ? '#14532d' : '#7c2d12';
            ctx.fillRect(-10, -16, 20, 20);
          }
          ctx.fillStyle = brk.activated ? '#4ade80' : '#fbbf24';
          ctx.beginPath();
          ctx.arc(0, -14, 3.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        },
      });
    }

    if (map.terminals) {
      for (const tm of map.terminals) {
        if (!isInCameraBounds(tm.x, tm.y, 30, camBounds)) continue;
        yDrawList.push({
          y: tm.y,
          draw: () => {
            ctx.save();
            ctx.translate(tm.x, tm.y + 6);
            if (assets.propsSheet) {
              ctx.imageSmoothingEnabled = false;
              drawSheetCell(ctx, assets.propsSheet, 10, 0, 128, 36, 36, 0.5, 0.78);
            } else {
              ctx.fillStyle = '#0f172a';
              ctx.fillRect(-10, -16, 20, 20);
            }
            ctx.fillStyle = tm.used ? '#64748b' : '#38bdf8';
            ctx.beginPath();
            ctx.arc(0, -14, 3.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          },
        });
      }
    }

    for (const l of map.lockers) {
      if (!isInCameraBounds(l.x, l.y, 32, camBounds)) continue;
      yDrawList.push({
        y: l.y,
        draw: () => {
          ctx.save();
          ctx.translate(l.x, l.y + 8);
          if (assets.propsSheet) {
            ctx.imageSmoothingEnabled = false;
            drawSheetCell(ctx, assets.propsSheet, 0, 0, 128, 42, 42, 0.5, 0.78);
          } else {
            ctx.fillStyle = p.hidingLocker === l ? '#0ea5e9' : '#334155';
            ctx.fillRect(-13, -22, 26, 30);
          }
          ctx.restore();
          if (p.hidingLocker === l) {
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 2;
            ctx.strokeRect(l.x - 14, l.y - 14, 28, 28);
          }
        },
      });
    }

    // Facility Objective Nodes (Y-Sorted Industrial Consoles / Relays / Prototype Cases)
    if (map.objectiveNodes) {
      for (const node of map.objectiveNodes) {
        if (!isInCameraBounds(node.x, node.y, 34, camBounds)) continue;
        yDrawList.push({
          y: node.y,
          draw: () => {
            const col = node.completed ? '#4ade80' : node.accent || '#38bdf8';
            const pulse = 0.65 + 0.35 * Math.sin(state.time * 6 + node.id);
            ctx.save();
            ctx.translate(node.x, node.y);
            ctx.fillStyle = '#0f172a';
            ctx.strokeStyle = col;
            ctx.lineWidth = 2;
            ctx.fillRect(-12, -16, 24, 24);
            ctx.strokeRect(-12, -16, 24, 24);
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(-8, -12, 16, 8);
            ctx.fillStyle = col;
            ctx.globalAlpha = node.completed ? 0.9 : pulse;
            ctx.beginPath();
            ctx.arc(0, -8, 3.2, 0, Math.PI * 2);
            ctx.fill();
            if (!node.completed) {
              ctx.globalAlpha = 0.7 * pulse;
              ctx.strokeStyle = col;
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.moveTo(0, -28);
              ctx.lineTo(6, -22);
              ctx.lineTo(0, -16);
              ctx.lineTo(-6, -22);
              ctx.closePath();
              ctx.stroke();
            }
            ctx.restore();
          },
        });
      }
    }

    // Boss Containment Overload Pylons (Y-Sorted High-Voltage Coils)
    if (map.bossPylons) {
      for (const pylon of map.bossPylons) {
        if (!isInCameraBounds(pylon.x, pylon.y, 38, camBounds)) continue;
        yDrawList.push({
          y: pylon.y,
          draw: () => {
            const col = pylon.discharged ? '#475569' : pylon.armed ? '#38bdf8' : '#fbbf24';
            ctx.save();
            ctx.translate(pylon.x, pylon.y);
            ctx.fillStyle = '#111827';
            ctx.strokeStyle = col;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(0, 0, 12, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(-5, -22, 10, 22);
            ctx.strokeRect(-5, -22, 10, 22);
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.arc(0, -23, pylon.armed ? 5.2 + Math.sin(state.time * 16) * 1.2 : 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          },
        });
      }
    }

    // Populate spatial hash grids once per frame for O(1) light proximity queries
    this.flareGrid.clear();
    for (const f of state.flares) {
      this.flareGrid.insertCircle(f.x, f.y, f.radius, f);
    }
    this.ceilingGrid.clear();
    const ceilingActive = Boolean(
      map.ceilingLights && (state.powerRestored || state.sectorConfig.contract?.id !== 'blackout')
    );
    if (ceilingActive) {
      for (const cl of map.ceilingLights) {
        if (cl.lit > 0.22) {
          this.ceilingGrid.insertCircle(cl.x, cl.y, cl.r * 0.9, cl);
        }
      }
    }

    // Visibility-gated Monsters (includes Spatial-Grid Ceiling Light / Flare reveal + Cached Watcher Gaze)
    this.frameStats.visibleMonsters = 0;
    for (const m of state.monsters) {
      const mx = m.renderX ?? m.x;
      const my = m.renderY ?? m.y;
      if (!isInCameraBounds(mx, my, 260, camBounds) && m.pingTimer <= 0) continue;

      const mAng = m.renderAngle ?? m.angle ?? 0;
      const dist = Math.hypot(mx - px, my - py);
      const inCloseHalo = dist < 66 && hasLineOfSight(px, py, mx, my, activeSegs);
      const inCone =
        beamActive &&
        pointInCone(
          mx,
          my,
          px,
          py,
          pAim,
          effectiveHalfAngle,
          effectiveRange,
          activeSegs
        );
      const nearFlares = this.flareGrid.queryCell(mx, my);
      let inFlare = false;
      for (let i = 0; i < nearFlares.length; i++) {
        const f = nearFlares[i];
        if (Math.hypot(mx - f.x, my - f.y) <= f.radius && hasLineOfSight(f.x, f.y, mx, my, activeSegs)) {
          inFlare = true;
          break;
        }
      }
      let underCeiling = false;
      if (ceilingActive && !inCloseHalo && !inCone && !inFlare) {
        const nearLights = this.ceilingGrid.queryCell(mx, my);
        for (let i = 0; i < nearLights.length; i++) {
          const cl = nearLights[i];
          if (cl.lit > 0.22 && Math.hypot(mx - cl.x, my - cl.y) <= cl.r * 0.9) {
            underCeiling = true;
            break;
          }
        }
      }

      const visible = inCloseHalo || inCone || inFlare || underCeiling || m.pingTimer > 0;
      if (visible && m.type === 'watcher' && m.stunTimer <= 0 && isInCameraBounds(mx, my, 360, camBounds)) {
        // Draw Watcher's exact AI-synced raycast gaze cone with animated scan arcs
        const gazeHalf = m.gazeHalfAngle || 0.58;
        const gazeRange = m.gazeRange || 250;
        let gazeVerts;
        if (shouldReuseFlashlightCone(m._gazeCache, mx, my, mAng, gazeHalf, gazeRange, activeSegs)) {
          gazeVerts = m._gazeCache.verts;
        } else {
          gazeVerts = computeFlashlightCone(mx, my, mAng, gazeHalf, gazeRange, activeSegs);
          m._gazeCache = {
            key: makeFlashlightConeKey(mx, my, mAng, gazeHalf, gazeRange),
            segsRef: activeSegs,
            verts: gazeVerts,
          };
        }
        if (gazeVerts.length > 2) {
          ctx.save();
          const isAlert = m.state === 'CHASE';
          const isDazzled = Boolean(m.dazzled);
          const gazeRgb = isAlert
            ? '244, 63, 94'
            : isDazzled
              ? '125, 211, 252'
              : '192, 132, 252';
          const baseA = isDazzled ? 0.18 + Math.sin(state.time * 24) * 0.06 : isAlert ? 0.32 : 0.25;
          const wg = ctx.createRadialGradient(mx, my, 10, mx, my, gazeRange);
          wg.addColorStop(0, `rgba(${gazeRgb}, ${baseA})`);
          wg.addColorStop(0.68, `rgba(${gazeRgb}, ${baseA * 0.42})`);
          wg.addColorStop(1, `rgba(${gazeRgb}, 0)`);
          ctx.fillStyle = wg;
          ctx.beginPath();
          ctx.moveTo(gazeVerts[0].x, gazeVerts[0].y);
          for (let k = 1; k < gazeVerts.length; k++) ctx.lineTo(gazeVerts[k].x, gazeVerts[k].y);
          ctx.closePath();
          ctx.fill();

          // Subtle radar-like scan arcs clipped inside the exact raycast cone
          ctx.clip();
          ctx.strokeStyle = `rgba(${gazeRgb}, ${isAlert ? 0.44 : 0.28})`;
          ctx.lineWidth = 1.25;
          for (let s = 0; s < 2; s++) {
            const sweep = ((state.time * (isAlert ? 0.85 : 0.5) + s * 0.5) % 1) * gazeRange;
            ctx.beginPath();
            ctx.arc(mx, my, sweep, mAng - gazeHalf, mAng + gazeHalf);
            ctx.stroke();
          }
          ctx.restore();
        }
      }
      if (!visible || !isInCameraBounds(mx, my, 76, camBounds)) continue;
      this.frameStats.visibleMonsters++;
      yDrawList.push({
        y: my,
        draw: () => this._drawMonsterSprite(ctx, m, state.time),
      });
    }

    if (!p.hidingLocker) {
      yDrawList.push({
        y: py,
        draw: () => this._drawPlayerSprite(ctx, p, beamActive, state.time, state.suitId, custVis),
      });
    }

    this.frameStats.ySortCount = yDrawList.length;
    yDrawList.sort((a, b) => a.y - b.y);
    for (let i = 0; i < yDrawList.length; i++) {
      yDrawList[i].draw();
    }

    // Animated PNG Flare Fire (camera-culled)
    const fxFrame = Math.floor(state.time * 12) % 4;
    for (const f of state.flares) {
      if (!isInCameraBounds(f.x, f.y, 24, camBounds)) continue;
      if (assets.sheets.fx) {
        ctx.save();
        ctx.translate(f.x, f.y);
        drawSheetFrame(ctx, assets.sheets.fx, fxFrame, 128, 30);
        ctx.restore();
      } else {
        ctx.fillStyle = '#fb923c';
        ctx.beginPath();
        ctx.arc(f.x, f.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (state.smokes && state.smokes.length > 0) {
      for (const sm of state.smokes) {
        if (!isInCameraBounds(sm.x, sm.y, sm.radius * 1.4, camBounds)) continue;
        const sAlpha = Math.min(0.88, (sm.life / Math.max(1, sm.maxLife)) * 1.15);
        ctx.save();
        ctx.globalAlpha = sAlpha;
        const puffs = 5;
        for (let i = 0; i < puffs; i++) {
          const ang = (Math.PI * 2 * i) / puffs + state.time * 0.4;
          const dist = i === 0 ? 0 : sm.radius * 0.36;
          const sxp = sm.x + Math.cos(ang) * dist;
          const syp = sm.y + Math.sin(ang) * dist;
          if (assets.sheets.fx) {
            ctx.save();
            ctx.translate(sxp, syp);
            drawSheetFrame(ctx, assets.sheets.fx, 4 + ((i + Math.floor(state.time * 4)) % 4), 128, sm.radius * 1.15);
            ctx.restore();
          } else {
            ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
            ctx.beginPath();
            ctx.arc(sxp, syp, sm.radius * 0.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }
    }

    for (const pt of state.particles) {
      if (!isInCameraBounds(pt.x, pt.y, pt.size + 4, camBounds)) continue;
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    this.frameStats.quality = this.quality;
    this.frameStats.viewW = this.viewW;
    this.frameStats.viewH = this.viewH;
    this.frameStats.canvasWidth = this.canvas.width;
    this.frameStats.canvasHeight = this.canvas.height;
    this.frameStats.darkWidth = this.darkCanvas.width;
    this.frameStats.darkHeight = this.darkCanvas.height;
    this.frameStats.dpr = this.dpr;
    this.frameStats.darkScale = this.darkScale;
    this.frameStats.particles = state.particles ? state.particles.length : 0;
    this.frameStats.flares = state.flares ? state.flares.length : 0;
    this.frameStats.smokes = state.smokes ? state.smokes.length : 0;
    this.frameStats.ripples = state.ripples ? state.ripples.length : 0;
    this.frameStats.activeLights =
      (beamActive ? 1 : 0) +
      (state.flares ? state.flares.length : 0) +
      (state.map?.ceilingLights ? state.map.ceilingLights.length : 0);
    // Count current baseline radial gradients created per frame (measured for Phase 2 optimization)
    this.frameStats.gradientAllocs =
      3 + // player halo + vignette/beam base
      (beamActive ? 2 : 0) +
      (state.flares ? state.flares.length * 2 : 0) +
      this.frameStats.visibleMonsters +
      (state.map?.ceilingLights ? Math.min(8, state.map.ceilingLights.length) : 0);

    // === SOFT VOLUMETRIC DARKNESS MASK (Biome-tinted atmospheric shadows) ===
    const darkTint =
      biome.id === 'hospital'
        ? 'rgba(3, 8, 13, 0.992)'
        : biome.id === 'subway'
          ? 'rgba(5, 6, 14, 0.992)'
          : biome.id === 'reactor'
            ? 'rgba(2, 9, 8, 0.992)'
            : 'rgba(3, 5, 8, 0.992)';
    dctx.setTransform(this.darkScale, 0, 0, this.darkScale, 0, 0);
    dctx.globalCompositeOperation = 'source-over';
    dctx.clearRect(0, 0, this.viewW, this.viewH);
    dctx.fillStyle = darkTint;
    dctx.fillRect(0, 0, this.viewW, this.viewH);

    dctx.save();
    dctx.scale(this.zoom, this.zoom);
    dctx.translate(ox, oy);
    dctx.globalCompositeOperation = 'destination-out';

    this._syncExploredMask(map, gw, gh);
    const prevDarkSmooth = dctx.imageSmoothingEnabled;
    dctx.imageSmoothingEnabled = true;
    dctx.drawImage(this.exploredCanvas, 0, 0, gw * TILE, gh * TILE);
    dctx.imageSmoothingEnabled = prevDarkSmooth;

    if (ceilingActive) {
      for (const cl of map.ceilingLights) {
        if (!cl.lit || cl.lit <= 0 || !isInCameraBounds(cl.x, cl.y, cl.r + 8, camBounds)) continue;
        const cg = dctx.createRadialGradient(cl.x, cl.y, 6, cl.x, cl.y, cl.r);
        cg.addColorStop(0, `rgba(0, 0, 0, ${cl.lit})`);
        cg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        dctx.fillStyle = cg;
        dctx.beginPath();
        dctx.arc(cl.x, cl.y, cl.r, 0, Math.PI * 2);
        dctx.fill();
      }
    }

    const haloRad = p.hidingLocker ? 56 : 98;
    const haloGrad = dctx.createRadialGradient(px, py, 12, px, py, haloRad);
    haloGrad.addColorStop(0, 'rgba(0, 0, 0, 0.96)');
    haloGrad.addColorStop(0.58, 'rgba(0, 0, 0, 0.62)');
    haloGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    dctx.fillStyle = haloGrad;
    dctx.beginPath();
    dctx.arc(px, py, haloRad, 0, Math.PI * 2);
    dctx.fill();

    for (const f of state.flares) {
      if (!isInCameraBounds(f.x, f.y, f.radius + 8, camBounds)) continue;
      const fPulse = 0.9 + Math.sin(state.time * 18 + f.x) * 0.08;
      const fg = dctx.createRadialGradient(f.x, f.y, 10, f.x, f.y, f.radius * fPulse);
      fg.addColorStop(0, 'rgba(0, 0, 0, 0.95)');
      fg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      dctx.fillStyle = fg;
      dctx.beginPath();
      dctx.arc(f.x, f.y, f.radius * fPulse, 0, Math.PI * 2);
      dctx.fill();
    }

    if (map.terminals) {
      for (const tm of map.terminals) {
        if (tm.used || !isInCameraBounds(tm.x, tm.y, 50, camBounds)) continue;
        const tg = dctx.createRadialGradient(tm.x, tm.y, 4, tm.x, tm.y, 46);
        tg.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
        tg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        dctx.fillStyle = tg;
        dctx.beginPath();
        dctx.arc(tm.x, tm.y, 46, 0, Math.PI * 2);
        dctx.fill();
      }
    }

    if (map.objectiveNodes) {
      for (const node of map.objectiveNodes) {
        if (node.completed || !isInCameraBounds(node.x, node.y, 58, camBounds)) continue;
        const og = dctx.createRadialGradient(node.x, node.y, 5, node.x, node.y, 54);
        og.addColorStop(0, 'rgba(0, 0, 0, 0.76)');
        og.addColorStop(1, 'rgba(0, 0, 0, 0)');
        dctx.fillStyle = og;
        dctx.beginPath();
        dctx.arc(node.x, node.y, 54, 0, Math.PI * 2);
        dctx.fill();
      }
    }

    if (map.bossPylons) {
      for (const pylon of map.bossPylons) {
        if (pylon.discharged || !isInCameraBounds(pylon.x, pylon.y, 110, camBounds)) continue;
        const pr = pylon.armed ? 105 : 54;
        const pg = dctx.createRadialGradient(pylon.x, pylon.y, 6, pylon.x, pylon.y, pr);
        pg.addColorStop(0, pylon.armed ? 'rgba(0, 0, 0, 0.88)' : 'rgba(0, 0, 0, 0.68)');
        pg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        dctx.fillStyle = pg;
        dctx.beginPath();
        dctx.arc(pylon.x, pylon.y, pr, 0, Math.PI * 2);
        dctx.fill();
      }
    }

    if (coneVerts && coneVerts.length > 2) {
      const coneGrad = dctx.createRadialGradient(px, py, 12, px, py, effectiveRange);
      coneGrad.addColorStop(0, `rgba(0, 0, 0, ${0.99 * flickerNoise})`);
      coneGrad.addColorStop(0.68, `rgba(0, 0, 0, ${0.88 * flickerNoise})`);
      coneGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      dctx.fillStyle = coneGrad;
      dctx.beginPath();
      dctx.moveTo(coneVerts[0].x, coneVerts[0].y);
      for (let i = 1; i < coneVerts.length; i++) dctx.lineTo(coneVerts[i].x, coneVerts[i].y);
      dctx.closePath();
      dctx.fill();
    }
    dctx.restore();

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.darkCanvas, 0, 0, this.viewW, this.viewH);

    // Unified Multi-Layer Volumetric Flashlight Beam + Core Shaft + Dual-Pass Wall-Bounce Glow + Dust Motes
    if (coneVerts && coneVerts.length > 2) {
      ctx.save();
      ctx.scale(this.zoom, this.zoom);
      ctx.translate(ox, oy);
      ctx.beginPath();
      ctx.moveTo(coneVerts[0].x, coneVerts[0].y);
      for (let i = 1; i < coneVerts.length; i++) ctx.lineTo(coneVerts[i].x, coneVerts[i].y);
      ctx.closePath();
      ctx.clip();

      ctx.globalCompositeOperation = 'lighter';
      const beamSkin = custVis.beam;
      const isPowerSurge = state.envEvent?.kind === 'power_surge';
      const modeAlpha = isLockerPeek
        ? 0.44
        : beamParams.mode === 'high'
          ? 1.22
          : beamParams.mode === 'stealth'
            ? 0.56
            : 0.94;
      ctx.globalAlpha = Math.min(1, modeAlpha * flickerNoise);

      // 1. Wide volumetric atmospheric cone gradient
      const tint = ctx.createRadialGradient(px, py, 6, px, py, effectiveRange);
      if (beamParams.mode === 'stealth' && !isLockerPeek) {
        tint.addColorStop(0, 'rgba(186, 230, 253, 0.24)');
        tint.addColorStop(0.5, 'rgba(148, 163, 184, 0.11)');
        tint.addColorStop(1, 'rgba(0, 0, 0, 0)');
      } else {
        tint.addColorStop(0, beamSkin.innerRgba);
        tint.addColorStop(0.45, beamSkin.midRgba);
        tint.addColorStop(1, beamSkin.outerRgba);
      }
      ctx.fillStyle = tint;
      ctx.fillRect(px - effectiveRange, py - effectiveRange, effectiveRange * 2, effectiveRange * 2);

      // 2. Focused hot inner beam shaft (authentic tactical flashlight hotspot)
      if (!isLockerPeek && this.quality !== 'low') {
        const coreHalf = effectiveHalfAngle * (beamParams.mode === 'high' ? 0.54 : 0.44);
        const coreRange = effectiveRange * (beamParams.mode === 'high' ? 0.92 : 0.78);
        const coreGrad = ctx.createRadialGradient(px, py, 4, px, py, coreRange);
        coreGrad.addColorStop(
          0,
          isPowerSurge
            ? 'rgba(224, 242, 254, 0.34)'
            : beamParams.mode === 'high'
              ? 'rgba(255, 253, 240, 0.32)'
              : 'rgba(254, 243, 199, 0.18)'
        );
        coreGrad.addColorStop(0.65, isPowerSurge ? 'rgba(56, 189, 248, 0.10)' : 'rgba(254, 243, 199, 0.06)');
        coreGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = coreGrad;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.arc(px, py, coreRange, coneAngle - coreHalf, coneAngle + coreHalf);
        ctx.closePath();
        ctx.fill();

        // Subtle hot lens emitter bloom at torch head
        const emitX = px + Math.cos(coneAngle) * 10;
        const emitY = py + Math.sin(coneAngle) * 10;
        const lensGrad = ctx.createRadialGradient(emitX, emitY, 1, emitX, emitY, beamParams.mode === 'high' ? 28 : 18);
        lensGrad.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
        lensGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = lensGrad;
        ctx.beginPath();
        ctx.arc(emitX, emitY, beamParams.mode === 'high' ? 28 : 18, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3. Dual-pass wall-hit specular bounce rim glow where flashlight rays terminate on bulkheads
      if (this.quality !== 'low') {
        const wallThreshold = effectiveRange * 0.94;
        const traceWallHits = () => {
          ctx.beginPath();
          let penDown = false;
          for (let i = 1; i < coneVerts.length; i++) {
            const v = coneVerts[i];
            const prev = coneVerts[i - 1];
            const dCur = Math.hypot(v.x - px, v.y - py);
            const dPrev = Math.hypot(prev.x - px, prev.y - py);
            const segGap = Math.hypot(v.x - prev.x, v.y - prev.y);
            if (i > 1 && dCur < wallThreshold && dPrev < wallThreshold && segGap < 44) {
              if (!penDown) {
                ctx.moveTo(prev.x, prev.y);
                penDown = true;
              }
              ctx.lineTo(v.x, v.y);
            } else {
              penDown = false;
            }
          }
        };
        ctx.strokeStyle = isPowerSurge ? 'rgba(125, 211, 252, 0.72)' : (beamSkin.dustColor || 'rgba(254, 243, 199, 0.62)');
        ctx.lineCap = 'round';
        ctx.lineWidth = 7.5;
        ctx.globalAlpha = 0.16 * modeAlpha * flickerNoise;
        traceWallHits();
        ctx.stroke();

        ctx.lineWidth = 2.2;
        ctx.globalAlpha = 0.38 * modeAlpha * flickerNoise;
        traceWallHits();
        ctx.stroke();
      }

      // 4. Sparkling airborne dust motes inside the live light cone
      ctx.fillStyle = isPowerSurge ? 'rgba(186, 230, 253, 0.75)' : (beamSkin.dustColor || 'rgba(254, 243, 199, 0.62)');
      for (const m of this.dustMotes) {
        const mx = px + (((m.dx + state.time * m.vx) % 600 + 600) % 600) - 300;
        const my = py + (((m.dy + state.time * m.vy) % 600 + 600) % 600) - 300;
        const twinkle = 0.7 + 0.3 * Math.sin(state.time * 4.5 + m.dx);
        ctx.globalAlpha = m.a * twinkle * flickerNoise;
        ctx.beginPath();
        ctx.arc(mx, my, m.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Dynamic Low-Battery (<15%) & Electromagnetic Anomaly Beam Glitch FX (strictly clipped to coneVerts)
      if (beamGlitch.active) {
        const gt = state.time || 0;
        const gi = beamGlitch.intensity;
        const burst = beamGlitch.burstStrength;
        const isEm = beamGlitch.cause === 'em_anomaly' || beamGlitch.cause === 'both';
        const perpX = -Math.sin(coneAngle);
        const perpY = Math.cos(coneAngle);

        // 1. Chromatic aberration split-edge ghosts along the beam
        const shift = beamGlitch.chromaOffset;
        if (shift > 0.6) {
          const splitAlpha = Math.min(0.44, (0.14 + burst * 0.34) * gi);
          const cyanGrad = ctx.createRadialGradient(
            px + perpX * shift,
            py + perpY * shift,
            8,
            px + perpX * shift,
            py + perpY * shift,
            effectiveRange
          );
          cyanGrad.addColorStop(0, isEm ? 'rgba(56, 189, 248, 0.55)' : 'rgba(251, 191, 36, 0.42)');
          cyanGrad.addColorStop(0.55, isEm ? 'rgba(34, 211, 238, 0.24)' : 'rgba(245, 158, 11, 0.16)');
          cyanGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.globalAlpha = splitAlpha;
          ctx.fillStyle = cyanGrad;
          ctx.fillRect(px - effectiveRange, py - effectiveRange, effectiveRange * 2, effectiveRange * 2);

          const redGrad = ctx.createRadialGradient(
            px - perpX * shift,
            py - perpY * shift,
            8,
            px - perpX * shift,
            py - perpY * shift,
            effectiveRange
          );
          redGrad.addColorStop(0, isEm ? 'rgba(192, 132, 252, 0.48)' : 'rgba(239, 68, 68, 0.52)');
          redGrad.addColorStop(0.55, isEm ? 'rgba(244, 63, 94, 0.22)' : 'rgba(220, 38, 38, 0.2)');
          redGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.globalAlpha = splitAlpha * 0.92;
          ctx.fillStyle = redGrad;
          ctx.fillRect(px - effectiveRange, py - effectiveRange, effectiveRange * 2, effectiveRange * 2);
        }

        // 2. Sweeping static interference scan-slices & dark voltage dropout bands inside the beam
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(coneAngle);
        const slices = beamGlitch.sliceCount;
        for (let s = 0; s < slices; s++) {
          const seed = Math.sin(gt * (19.3 + s * 6.7) + s * 12.17);
          const prog = (((gt * (1.8 + s * 0.42) + s * 0.27) % 1) + 1) % 1;
          const dist = 16 + prog * (effectiveRange * 0.88);
          const halfSpan = Math.tan(effectiveHalfAngle) * dist + 14;
          const thick = 2 + Math.abs(seed) * (3 + gi * 4.5);
          const jitterY = seed * (6 + burst * 14);

          if (s % 2 === 0 && (beamGlitch.dropout || burst > 0.22)) {
            // Dark signal dropout tear band
            ctx.globalCompositeOperation = 'source-over';
            ctx.globalAlpha = Math.min(0.68, 0.24 + burst * 0.42 + (beamGlitch.dropout ? 0.18 : 0));
            ctx.fillStyle = '#03050a';
            ctx.fillRect(dist - thick * 0.5, -halfSpan + jitterY, thick, halfSpan * 2);
          } else {
            // Bright static noise filament band
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = Math.min(0.58, 0.16 + gi * 0.24 + burst * 0.26);
            ctx.fillStyle = isEm
              ? s % 3 === 0
                ? '#67e8f9'
                : '#c084fc'
              : s % 3 === 0
                ? '#fde68a'
                : '#fb7185';
            ctx.fillRect(dist, -halfSpan * 0.85 + jitterY, Math.max(1.4, thick * 0.45), halfSpan * 1.7);
          }
        }

        // 3. Micro electric arcs crackling off the emitter lens during heavy glitch bursts
        if (burst > 0.24 || beamGlitch.dropout || gi > 0.55) {
          ctx.globalCompositeOperation = 'lighter';
          const arcCount = beamGlitch.dropout ? 3 : 2;
          for (let a = 0; a < arcCount; a++) {
            const arcPhase = gt * (34 + a * 17) + a * 4.1;
            const arcLen = 22 + (0.35 + 0.65 * Math.abs(Math.sin(arcPhase))) * Math.min(110, effectiveRange * 0.38);
            const spread = (Math.sin(arcPhase * 1.7) * 0.55) * effectiveHalfAngle;
            ctx.strokeStyle = isEm ? 'rgba(103, 232, 249, 0.85)' : 'rgba(253, 224, 71, 0.78)';
            ctx.lineWidth = 1.2 + gi * 0.7;
            ctx.globalAlpha = Math.min(0.75, 0.28 + burst * 0.5);
            ctx.beginPath();
            ctx.moveTo(6, 0);
            const segs = 4;
            for (let k = 1; k <= segs; k++) {
              const frac = k / segs;
              const ax = 6 + arcLen * frac;
              const ay = Math.tan(spread) * ax + Math.sin(arcPhase * 2.9 + k * 5.3) * (5 + gi * 8);
              ctx.lineTo(ax, ay);
            }
            ctx.stroke();
          }
        }
        ctx.restore();
      }
      ctx.restore();
    }

    // Colored Additive Lighting Pools (Med / High / Ultra quality, camera-culled)
    if (this.qualityProfile.allowAdditivePools) {
      ctx.save();
      ctx.scale(this.zoom, this.zoom);
      ctx.translate(ox, oy);
      ctx.globalCompositeOperation = 'lighter';
      if (ceilingActive) {
        for (const cl of map.ceilingLights) {
          if (!cl.lit || cl.lit <= 0.15 || !isInCameraBounds(cl.x, cl.y, cl.r, camBounds)) continue;
          const cg = ctx.createRadialGradient(cl.x, cl.y, 4, cl.x, cl.y, cl.r * 0.82);
          cg.addColorStop(0, cl.color || 'rgba(253, 224, 130, 0.16)');
          cg.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.globalAlpha = Math.min(0.45, cl.lit * 0.42);
          ctx.fillStyle = cg;
          ctx.beginPath();
          ctx.arc(cl.x, cl.y, cl.r * 0.82, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      for (const f of state.flares) {
        if (!isInCameraBounds(f.x, f.y, f.radius, camBounds)) continue;
        const fg = ctx.createRadialGradient(f.x, f.y, 6, f.x, f.y, f.radius * 0.9);
        fg.addColorStop(0, 'rgba(251, 146, 60, 0.24)');
        fg.addColorStop(1, 'rgba(251, 146, 60, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      if (map.terminals) {
        for (const tm of map.terminals) {
          if (tm.used || !isInCameraBounds(tm.x, tm.y, 46, camBounds)) continue;
          const tg = ctx.createRadialGradient(tm.x, tm.y, 4, tm.x, tm.y, 42);
          tg.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
          tg.addColorStop(1, 'rgba(56, 189, 248, 0)');
          ctx.fillStyle = tg;
          ctx.beginPath();
          ctx.arc(tm.x, tm.y, 42, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (map.objectiveNodes) {
        for (const node of map.objectiveNodes) {
          if (node.completed || !isInCameraBounds(node.x, node.y, 56, camBounds)) continue;
          const og = ctx.createRadialGradient(node.x, node.y, 4, node.x, node.y, 50);
          og.addColorStop(0, `${node.accent || '#38bdf8'}38`);
          og.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = og;
          ctx.beginPath();
          ctx.arc(node.x, node.y, 50, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (map.bossPylons) {
        for (const pylon of map.bossPylons) {
          if (pylon.discharged || !isInCameraBounds(pylon.x, pylon.y, 115, camBounds)) continue;
          const pr = pylon.armed ? 105 : 46;
          const pg = ctx.createRadialGradient(pylon.x, pylon.y, 6, pylon.x, pylon.y, pr);
          pg.addColorStop(0, pylon.armed ? 'rgba(56, 189, 248, 0.34)' : 'rgba(251, 191, 36, 0.18)');
          pg.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = pg;
          ctx.beginPath();
          ctx.arc(pylon.x, pylon.y, pr, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (map.hazards) {
        for (const h of map.hazards) {
          if (h.type !== 'electric' || !isInCameraBounds(h.x, h.y, h.r * 1.5, camBounds)) continue;
          const eg = ctx.createRadialGradient(h.x, h.y, 4, h.x, h.y, h.r * 1.45);
          eg.addColorStop(0, 'rgba(16, 185, 129, 0.22)');
          eg.addColorStop(1, 'rgba(16, 185, 129, 0)');
          ctx.fillStyle = eg;
          ctx.beginPath();
          ctx.arc(h.x, h.y, h.r * 1.45, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    // === ABOVE-DARKNESS ELEMENTS ===
    ctx.save();
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(ox, oy);

    // Eerie Monster Eye / Optic Glints Piercing the Shadows (with line-of-sight)
    for (const m of state.monsters) {
      if (m.disguised || m.stunTimer > 0) continue;
      const mx = m.renderX ?? m.x;
      const my = m.renderY ?? m.y;
      const mAng = m.renderAngle ?? m.angle ?? 0;
      const md = Math.hypot(mx - px, my - py);
      if (md > 240 || !hasLineOfSight(px, py, mx, my, activeSegs)) continue;
      const alpha = Math.min(0.9, (1 - md / 240) * (m.state === 'CHASE' ? 1.25 : 0.72));
      const glintCol =
        m.type === 'watcher'
          ? `rgba(216, 114, 255, ${alpha})`
          : m.type === 'lurker'
            ? `rgba(251, 191, 36, ${alpha})`
            : m.type === 'husk'
              ? `rgba(226, 232, 240, ${alpha * 0.55})`
              : `rgba(244, 63, 94, ${alpha})`;
      const gx = mx + Math.cos(mAng) * 6;
      const gy = my - (m.type === 'warden' ? 24 : 16);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const eg = ctx.createRadialGradient(gx, gy, 1, gx, gy, m.type === 'warden' ? 16 : 11);
      eg.addColorStop(0, glintCol);
      eg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.arc(gx, gy, m.type === 'warden' ? 16 : 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Floating World-Space Action & Loot Popups (Tactical Badge with Pop-in Scale)
    if (this.floatingTexts.length > 0) {
      ctx.save();
      ctx.font = '800 11px Consolas, "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.life -= dt;
        const elapsed = ft.maxLife - ft.life;
        ft.y -= (elapsed < 0.18 ? 38 : 22) * dt;
        if (ft.life <= 0) {
          this.floatingTexts.splice(i, 1);
          continue;
        }
        const a = Math.min(1, (ft.life / ft.maxLife) * 1.65);
        const pop = elapsed < 0.12 ? 0.86 + (elapsed / 0.12) * 0.2 : Math.max(1, 1.06 - ((elapsed - 0.12) / 0.14) * 0.06);
        const tw = ctx.measureText(ft.text).width;
        const bw = tw + 12;
        const bh = 16;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.translate(ft.x, ft.y);
        ctx.scale(pop, pop);
        ctx.fillStyle = 'rgba(6, 9, 14, 0.84)';
        ctx.strokeStyle = ft.color || '#fbbf24';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.rect(-bw * 0.5, -bh * 0.5, bw, bh);
        ctx.fill();
        ctx.globalAlpha = a * 0.6;
        ctx.stroke();
        ctx.globalAlpha = a;
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, 0, 0.5);
        ctx.restore();
      }
      ctx.restore();
    }

    if (state.extraction.active) {
      const rot = state.time * 4.8;
      for (let s = 0; s < 2; s++) {
        const ang = rot + s * Math.PI;
        const beamPoly = computeFlashlightCone(lift.x, lift.y, ang, 0.36, 195, activeSegs);
        if (beamPoly.length > 2) {
          const ag = ctx.createRadialGradient(lift.x, lift.y, 8, lift.x, lift.y, 195);
          ag.addColorStop(0, 'rgba(239, 68, 68, 0.36)');
          ag.addColorStop(1, 'rgba(239, 68, 68, 0)');
          ctx.fillStyle = ag;
          ctx.beginPath();
          ctx.moveTo(beamPoly[0].x, beamPoly[0].y);
          for (let i = 1; i < beamPoly.length; i++) ctx.lineTo(beamPoly[i].x, beamPoly[i].y);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    if (state.extraction.active && custVis.extractFx) {
      const efx = custVis.extractFx;
      const ringProg = (state.time * 1.4) % 1;
      ctx.save();
      ctx.strokeStyle = efx.ringColor;
      ctx.globalAlpha = (1 - ringProg) * 0.72;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(lift.x, lift.y, 16 + ringProg * (lift.halfSize + 18), 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = efx.particleColor;
      for (let i = 0; i < 6; i++) {
        const ang = state.time * 2.6 + (i * Math.PI * 2) / 6;
        const rad = 28 + Math.sin(state.time * 4 + i) * 8;
        ctx.globalAlpha = 0.75;
        ctx.beginPath();
        ctx.arc(lift.x + Math.cos(ang) * rad, lift.y + Math.sin(ang) * rad, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (p.bagValue >= state.sectorConfig.quota || state.extraction.active) {
      const beaconAlpha = 0.25 + 0.25 * Math.sin(state.time * 5);
      const liftLockedByBoss = !state.extraction.active && state.bossLockdown?.active;
      ctx.strokeStyle = state.extraction.active
        ? (custVis.extractFx?.ringColor || `rgba(239, 68, 68, ${beaconAlpha + 0.3})`)
        : liftLockedByBoss
          ? `rgba(244, 63, 94, ${beaconAlpha + 0.3})`
          : `rgba(34, 197, 94, ${beaconAlpha + 0.2})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(lift.x, lift.y, 24 + Math.sin(state.time * 4) * 5, 0, Math.PI * 2);
      ctx.stroke();

      const dx = lift.x - p.x;
      const dy = lift.y - p.y;
      if (Math.hypot(dx, dy) > 140) {
        const a = Math.atan2(dy, dx);
        ctx.save();
        ctx.translate(p.x + Math.cos(a) * 52, p.y + Math.sin(a) * 52);
        ctx.rotate(a);
        ctx.fillStyle = state.extraction.active ? '#ef4444' : liftLockedByBoss ? '#f43f5e' : '#4ade80';
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-5, -5);
        ctx.lineTo(-5, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Play-Store Interactive Tutorial 3D World Waypoint Chevrons & Target Diamond
    if (state.map.isTutorial && state.tutorialObj && typeof state.tutorialObj.targetX === 'number') {
      const tx = state.tutorialObj.targetX;
      const ty = state.tutorialObj.targetY;
      const dx = tx - p.x;
      const dy = ty - p.y;
      const dist = Math.hypot(dx, dy);
      const pulse = 0.65 + 0.35 * Math.sin(state.time * 7);

      if (dist > 44) {
        const ang = Math.atan2(dy, dx);
        const step = 36;
        const offset = (state.time * 48) % step;
        const maxSteps = Math.min(12, Math.floor((dist - 28) / step));
        ctx.save();
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let i = 0; i <= maxSteps; i++) {
          const d = 28 + i * step + offset;
          if (d >= dist - 22) continue;
          const fade = Math.min(1, (d - 24) / 36) * Math.min(1, (dist - 18 - d) / 42);
          ctx.globalAlpha = Math.max(0.18, fade * 0.85);
          const cx = p.x + Math.cos(ang) * d;
          const cy = p.y + Math.sin(ang) * d;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(ang);
          ctx.beginPath();
          ctx.moveTo(-5, -6);
          ctx.lineTo(4, 0);
          ctx.lineTo(-5, 6);
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      }

      // Pulsing golden target beacon + floating diamond
      ctx.save();
      ctx.strokeStyle = `rgba(251, 191, 36, ${0.45 + 0.45 * pulse})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(tx, ty, 18 + Math.sin(state.time * 6) * 5, 0, Math.PI * 2);
      ctx.stroke();

      const bobY = ty - 26 + Math.sin(state.time * 5.5) * 4;
      ctx.translate(tx, bobY);
      ctx.fillStyle = '#fbbf24';
      ctx.strokeStyle = '#090b0f';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(7, 0);
      ctx.lineTo(0, 9);
      ctx.lineTo(-7, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

      // Living Facility FX: Flickering Electrical Conduit Sparks & Wet-Floor Flashlight Sheen
      if (this.quality !== 'low') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        if (map.breaker && !map.breaker.activated) {
          const sparkPhase = (state.time * 2.6) % 1;
          if (sparkPhase < 0.28) {
            for (let s = 0; s < 3; s++) {
              const ang = s * 2.2 + Math.floor(state.time * 2.6) * 1.7;
              const dist = sparkPhase * 42;
              const sx = map.breaker.x + Math.cos(ang) * dist;
              const sy = map.breaker.y + Math.sin(ang) * dist + sparkPhase * 18;
              ctx.fillStyle = `rgba(253, 224, 71, ${1 - sparkPhase / 0.28})`;
              ctx.beginPath();
              ctx.arc(sx, sy, 1.8, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
        if (map.hazards && beamActive) {
          for (const h of map.hazards) {
            if (h.type !== 'water' && h.type !== 'electric') continue;
            if (Math.hypot(h.x - p.x, h.y - p.y) > effectiveRange) continue;
            const sg = ctx.createRadialGradient(h.x, h.y, 2, h.x, h.y, h.r * 0.9);
            sg.addColorStop(0, h.type === 'electric' ? 'rgba(52, 211, 153, 0.34)' : 'rgba(254, 243, 199, 0.22)');
            sg.addColorStop(1, 'rgba(255, 255, 255, 0)');
            ctx.fillStyle = sg;
            ctx.beginPath();
            ctx.arc(h.x, h.y, h.r * 0.9, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // Biome-Tinted Floating Ambient Embers / Spores (with frame-headroom protection)
    if (this.qualityProfile.allowSpores && this.fpsSmooth >= 26) {
      const biomeId = state.sectorConfig?.biome?.id || 'bunker';
      const sporeCol =
        biomeId === 'hospital'
          ? 'rgba(56, 189, 248, 0.28)'
          : biomeId === 'subway'
            ? 'rgba(129, 140, 248, 0.28)'
            : biomeId === 'reactor'
              ? 'rgba(52, 211, 153, 0.32)'
              : 'rgba(251, 191, 36, 0.24)';
      const spanW = this.viewW / this.zoom + 120;
      const spanH = this.viewH / this.zoom + 120;
      const baseX = this.camX - spanW * 0.5;
      const baseY = this.camY - spanH * 0.5;
      ctx.save();
      ctx.fillStyle = sporeCol;
      for (let i = 0; i < 18; i++) {
        const seedX = (i * 197.3 + state.time * (8 + (i % 4) * 3)) % spanW;
        const seedY = (i * 131.7 - state.time * (5 + (i % 3) * 2.5)) % spanH;
        const spx = baseX + ((seedX + spanW) % spanW);
        const spy = baseY + ((seedY + spanH) % spanH);
        const r = 1.1 + (i % 3) * 0.55;
        ctx.globalAlpha = 0.22 + 0.18 * Math.sin(state.time * 2.2 + i);
        ctx.beginPath();
        ctx.arc(spx, spy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const r of state.ripples) {
      if (!isInCameraBounds(r.x, r.y, (r.maxRadius || 160) + 16, camBounds)) continue;
      const waveView = computeWaveCrests(r, this.quality);
      if (
        waveView.crests.length === 0 &&
        !waveView.epicenter &&
        !waveView.propagationRing &&
        !waveView.shockwaveFill
      ) {
        continue;
      }
      ctx.save();
      ctx.strokeStyle = r.color;
      ctx.fillStyle = r.color;
      ctx.lineCap = 'round';

      if (waveView.shockwaveFill) {
        const sf = waveView.shockwaveFill;
        const innerR = Math.max(2, sf.radius * sf.innerRatio);
        const outerR = Math.max(innerR + 4, sf.radius);
        const fillGrad = ctx.createRadialGradient(r.x, r.y, innerR, r.x, r.y, outerR);
        fillGrad.addColorStop(0, 'rgba(0,0,0,0)');
        fillGrad.addColorStop(0.74, r.color);
        fillGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.save();
        ctx.globalAlpha = sf.alpha;
        ctx.fillStyle = fillGrad;
        ctx.beginPath();
        ctx.arc(r.x, r.y, outerR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (waveView.propagationRing) {
        const pb = waveView.propagationRing;
        ctx.save();
        ctx.globalAlpha = pb.alpha;
        ctx.lineWidth = 1.1;
        ctx.setLineDash(pb.dash);
        ctx.beginPath();
        ctx.arc(r.x, r.y, pb.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        const tickLen = 5;
        ctx.beginPath();
        ctx.moveTo(r.x - pb.radius - tickLen, r.y);
        ctx.lineTo(r.x - pb.radius + 2, r.y);
        ctx.moveTo(r.x + pb.radius - 2, r.y);
        ctx.lineTo(r.x + pb.radius + tickLen, r.y);
        ctx.moveTo(r.x, r.y - pb.radius - tickLen);
        ctx.lineTo(r.x, r.y - pb.radius + 2);
        ctx.moveTo(r.x, r.y + pb.radius - 2);
        ctx.lineTo(r.x, r.y + pb.radius + tickLen);
        ctx.stroke();
        ctx.restore();
      }

      for (const crest of waveView.crests) {
        if (crest.dash) ctx.setLineDash(crest.dash);
        else ctx.setLineDash([]);

        const traceCrestPath = () => {
          ctx.beginPath();
          if (crest.wobble) {
            const steps = 44;
            const phase = waveView.progress * 11 * (crest.wobble.phaseSign || 1);
            for (let s = 0; s <= steps; s++) {
              const ang = (s / steps) * Math.PI * 2;
              const mod = Math.sin(ang * crest.wobble.lobes + phase) * crest.wobble.amplitude;
              const rr = Math.max(2, crest.radius + mod);
              const wx = r.x + Math.cos(ang) * rr;
              const wy = r.y + Math.sin(ang) * rr;
              if (s === 0) ctx.moveTo(wx, wy);
              else ctx.lineTo(wx, wy);
            }
            ctx.closePath();
          } else {
            ctx.arc(r.x, r.y, crest.radius, 0, Math.PI * 2);
          }
        };

        if (crest.glowAlpha > 0) {
          ctx.globalAlpha = crest.glowAlpha;
          ctx.lineWidth = crest.lineWidth * (r.waveform === 'roar' ? 3.4 : 2.8);
          ctx.strokeStyle = r.color;
          traceCrestPath();
          ctx.stroke();
        }

        ctx.globalAlpha = crest.alpha;
        ctx.lineWidth = crest.lineWidth;
        ctx.strokeStyle = crest.index === 0 && r.accentColor ? r.accentColor : r.color;
        traceCrestPath();
        ctx.stroke();
      }

      if (waveView.epicenter) {
        const ep = waveView.epicenter;
        ctx.setLineDash([]);
        ctx.strokeStyle = r.accentColor || r.color;
        ctx.globalAlpha = ep.alpha;
        ctx.lineWidth = ep.showBurst ? 1.8 : 1.5;
        ctx.beginPath();
        ctx.arc(r.x, r.y, ep.radius, 0, Math.PI * 2);
        ctx.stroke();
        if (ep.showCrosshair) {
          const tick = ep.radius + 4;
          ctx.beginPath();
          ctx.moveTo(r.x - tick, r.y);
          ctx.lineTo(r.x - ep.radius * 0.55, r.y);
          ctx.moveTo(r.x + ep.radius * 0.55, r.y);
          ctx.lineTo(r.x + tick, r.y);
          ctx.moveTo(r.x, r.y - tick);
          ctx.lineTo(r.x, r.y - ep.radius * 0.55);
          ctx.moveTo(r.x, r.y + ep.radius * 0.55);
          ctx.lineTo(r.x, r.y + tick);
          ctx.stroke();
        }
        if (ep.showBurst && this.quality !== 'low') {
          ctx.strokeStyle = r.color;
          ctx.lineWidth = 1.65;
          ctx.globalAlpha = ep.alpha * 0.85;
          const spokeInner = ep.radius + 2;
          const spokeOuter = ep.radius + 9;
          ctx.beginPath();
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2 + waveView.progress * 0.8;
            ctx.moveTo(r.x + Math.cos(a) * spokeInner, r.y + Math.sin(a) * spokeInner);
            ctx.lineTo(r.x + Math.cos(a) * spokeOuter, r.y + Math.sin(a) * spokeOuter);
          }
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Continuous concentric acoustic cadence collar radiating from running player
    if (
      state.player &&
      !state.player.hidingLocker &&
      state.player.sprinting &&
      Math.hypot(state.player.vx || 0, state.player.vy || 0) > 20
    ) {
      const px = state.player.renderX ?? state.player.x;
      const py = state.player.renderY ?? state.player.y;
      ctx.save();
      ctx.strokeStyle = '#fbbf24';
      for (let i = 0; i < 2; i++) {
        const phase = (state.time * 2.4 + i * 0.5) % 1;
        const eased = 1 - Math.pow(1 - phase, 1.45);
        const rad = 14 + eased * 44;
        ctx.globalAlpha = (1 - phase) * 0.42;
        ctx.lineWidth = 1.75 - phase * 0.85;
        ctx.beginPath();
        ctx.arc(px, py, rad, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Live colored acoustic shockwave & cadence collars radiating from roaring or pursuing monsters
    if (this.quality !== 'low' && state.monsters && state.monsters.length > 0) {
      for (const m of state.monsters) {
        if (m.stunTimer > 0 || m.frozen || m.disguised) continue;
        const roaring = (m.roarTimer || 0) > 0;
        const alerting = (m.alertCueTimer || 0) > 0.35;
        const pursuing = m.state === 'CHASE' && Math.hypot(m.vx || 0, m.vy || 0) > 10;
        if (!roaring && !alerting && !pursuing) continue;
        const mx = m.renderX ?? m.x;
        const my = m.renderY ?? m.y;
        if (!isInCameraBounds(mx, my, 96, camBounds)) continue;

        const mSpec = getMonsterSoundRippleSpec(m.type, roaring ? 'roar' : 'step', {
          chasing: pursuing,
          overdrive: Boolean(m.overdrive),
          variantColor: m.variantRipple,
        });
        ctx.save();
        const ringTotal = roaring ? 2 : 2;
        const cycleSpeed = roaring ? 3.2 : 2.35;
        const maxExpand = roaring ? 68 : 42;
        for (let i = 0; i < ringTotal; i++) {
          const phase = (state.time * cycleSpeed + i * 0.5) % 1;
          const eased = 1 - Math.pow(1 - phase, 1.4);
          const rad = 16 + eased * maxExpand;
          ctx.globalAlpha = (1 - phase) * (roaring ? 0.62 : 0.4);
          ctx.lineWidth = (roaring ? 2.4 : 1.75) - phase * 0.9;
          ctx.strokeStyle = i === 0 ? mSpec.accentColor : mSpec.color;
          ctx.beginPath();
          if (roaring) {
            const steps = 32;
            const amp = 3.2 * (1 - phase * 0.6);
            for (let s = 0; s <= steps; s++) {
              const ang = (s / steps) * Math.PI * 2;
              const rr = rad + Math.sin(ang * 10 + state.time * 14 + i * 2) * amp;
              const wx = mx + Math.cos(ang) * rr;
              const wy = my + Math.sin(ang) * rr;
              if (s === 0) ctx.moveTo(wx, wy);
              else ctx.lineTo(wx, wy);
            }
            ctx.closePath();
          } else {
            ctx.arc(mx, my, rad, 0, Math.PI * 2);
          }
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    for (const e of state.empRings) {
      if (!isInCameraBounds(e.x, e.y, e.radius + 8, camBounds)) continue;
      ctx.save();
      ctx.globalAlpha = e.alpha;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const w of state.sonarWaves) {
      if (!isInCameraBounds(w.x, w.y, w.radius + 8, camBounds)) continue;
      ctx.save();
      ctx.globalAlpha = w.alpha * 0.85;
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const m of state.monsters) {
      if (m.pingTimer <= 0) continue;
      const mx = m.renderX ?? m.x;
      const my = m.renderY ?? m.y;
      if (!isInCameraBounds(mx, my, 48, camBounds)) continue;
      ctx.save();
      ctx.globalAlpha = Math.min(1, m.pingTimer / 1.5);
      const col =
        m.variantTint ||
        (m.type === 'warden'
          ? '#f43f5e'
          : m.type === 'stalker'
            ? '#ef4444'
            : m.type === 'husk'
              ? '#e2e8f0'
              : m.type === 'lurker'
                ? '#f59e0b'
                : '#c084fc');
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(mx, my, m.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.font = '700 10px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText((m.variantName || m.type).toUpperCase(), mx, my - 22);
      ctx.restore();
    }

    // Emergency Lockdown Sweeping Crimson Strobe Beacons (when Lift is inbound)
    if (state.extraction?.active && this.quality !== 'low') {
      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const strobePhase = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(state.time * 7.2);
      const liftX = map.lift.x;
      const liftY = map.lift.y;
      if (isInCameraBounds(liftX, liftY, 240, camBounds)) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const rot = reducedMotion ? 0.4 : state.time * 3.4;
        for (let b = 0; b < 2; b++) {
          const ang = rot + b * Math.PI;
          const sg = ctx.createRadialGradient(liftX, liftY, 8, liftX, liftY, 210);
          sg.addColorStop(0, `rgba(239, 68, 68, ${(0.24 + strobePhase * 0.16).toFixed(3)})`);
          sg.addColorStop(1, 'rgba(239, 68, 68, 0)');
          ctx.fillStyle = sg;
          ctx.beginPath();
          ctx.moveTo(liftX, liftY);
          ctx.arc(liftX, liftY, 210, ang - 0.36, ang + 0.36);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
      if (map.ceilingLights) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (const cl of map.ceilingLights) {
          if (!isInCameraBounds(cl.x, cl.y, 130, camBounds)) continue;
          const clTx = Math.floor(cl.x / TILE);
          const clTy = Math.floor(cl.y / TILE);
          if (!map.explored[clTy * gw + clTx]) continue;
          const localPulse = reducedMotion ? 0.35 : 0.5 + 0.5 * Math.sin(state.time * 6.5 + cl.phase);
          if (localPulse < 0.25) continue;
          const rg = ctx.createRadialGradient(cl.x, cl.y, 4, cl.x, cl.y, 118);
          rg.addColorStop(0, `rgba(239, 68, 68, ${(localPulse * 0.2).toFixed(3)})`);
          rg.addColorStop(1, 'rgba(239, 68, 68, 0)');
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.arc(cl.x, cl.y, 118, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // Power Surge salvage glints & Vault Override golden world marker
    const activeAnomMods = getActiveAnomalyModifiers(state.envEvent);
    if (activeAnomMods.revealLootGlints && Array.isArray(map.loot)) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const item of map.loot) {
        if (item.collected || item.inSecretRoom || (item.value || 0) < 55) continue;
        if (!isInCameraBounds(item.x, item.y, 24, camBounds)) continue;
        const gl = 0.45 + 0.55 * Math.sin(state.time * 9 + item.x * 0.1);
        ctx.strokeStyle = `rgba(253, 224, 71, ${(gl * 0.85).toFixed(2)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(item.x - 9, item.y);
        ctx.lineTo(item.x + 9, item.y);
        ctx.moveTo(item.x, item.y - 9);
        ctx.lineTo(item.x, item.y + 9);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (activeAnomMods.vaultMarker) {
      const vm = activeAnomMods.vaultMarker;
      if (isInCameraBounds(vm.x, vm.y, 40, camBounds)) {
        const vp = 0.55 + 0.45 * Math.sin(state.time * 7);
        ctx.save();
        ctx.strokeStyle = `rgba(251, 191, 36, ${vp.toFixed(2)})`;
        ctx.lineWidth = 2;
        ctx.translate(vm.x, vm.y);
        ctx.rotate(Math.PI / 4);
        ctx.strokeRect(-11, -11, 22, 22);
        ctx.restore();
      }
    }

    // Active Decoy Lure Beacons (lingering landing marker showing Stalker bait point)
    if (Array.isArray(state.lureBeacons)) {
      for (const lb of state.lureBeacons) {
        if (!isInCameraBounds(lb.x, lb.y, 44, camBounds)) continue;
        const frac = Math.max(0, Math.min(1, lb.life / Math.max(0.1, lb.maxLife)));
        const pulse = (state.time * 2.8) % 1;
        ctx.save();
        ctx.strokeStyle = `rgba(56, 189, 248, ${(frac * 0.88).toFixed(2)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(lb.x, lb.y, 6 + pulse * 22, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = `rgba(253, 224, 71, ${(frac * 0.92).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(lb.x, lb.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Tactile Parabolic Decoy Bolts with Ground Shadow, Ribbon Trail & Spinning Metallic Nut
    for (const b of state.bolts) {
      const bx = b.renderX ?? b.x;
      const by = b.renderY ?? b.y;
      const bz = b.z || 0;
      if (!isInCameraBounds(bx, by, 36, camBounds)) continue;
      const ang = Math.atan2(b.vy || 0, b.vx || 1);
      ctx.save();

      // 1. Grounded drop shadow showing airborne arc height
      const shadowScale = Math.max(0.45, 1 - bz / 34);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.beginPath();
      ctx.ellipse(bx, by + 3, 5.2 * shadowScale, 2.8 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();

      // 2. Glowing parabolic flight ribbon trail
      if (Array.isArray(b.trail) && b.trail.length > 1) {
        ctx.lineCap = 'round';
        for (let ti = 1; ti < b.trail.length; ti++) {
          const prev = b.trail[ti - 1];
          const cur = b.trail[ti];
          const segFrac = ti / b.trail.length;
          ctx.strokeStyle = b.bounces > 0 ? 'rgba(253, 224, 71, 0.72)' : 'rgba(56, 189, 248, 0.72)';
          ctx.globalAlpha = segFrac * 0.72;
          ctx.lineWidth = 1.4 + segFrac * 2.4;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y - (prev.z || 0));
          ctx.lineTo(cur.x, cur.y - (cur.z || 0));
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      } else {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.65)';
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.moveTo(bx - Math.cos(ang) * 18, by - bz - Math.sin(ang) * 18);
        ctx.lineTo(bx, by - bz);
        ctx.stroke();
      }

      // 3. Spinning steel hex-bolt silhouette + bright glint core
      ctx.translate(bx, by - bz);
      ctx.rotate(b.spin || ang);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-5.5, -3.2, 11, 6.4);
      ctx.fillStyle = b.bounces > 0 ? '#fde047' : '#bae6fd';
      ctx.fillRect(-4.2, -2.1, 8.4, 4.2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-1.6, -1.2, 3.2, 2.4);
      ctx.restore();
    }

    this._drawDiegeticPrompt(ctx, state);

    if (state.floaters) {
      ctx.font = '800 11px Consolas, monospace';
      ctx.textAlign = 'center';
      for (const fl of state.floaters) {
        if (!isInCameraBounds(fl.x, fl.y, 48, camBounds)) continue;
        ctx.save();
        ctx.globalAlpha = Math.max(0, fl.life / fl.maxLife);
        ctx.fillStyle = 'rgba(0,0,0,0.75)';
        ctx.fillText(fl.text, fl.x + 1, fl.y + 1);
        ctx.fillStyle = fl.color;
        ctx.fillText(fl.text, fl.x, fl.y);
        ctx.restore();
      }
    }

    ctx.restore();

    // === SCREEN-SPACE OVERLAYS ===
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    if (!this.grainPattern) {
      const grain = getFilmGrainCanvas();
      if (grain) this.grainPattern = ctx.createPattern(grain, 'repeat');
    }
    if (this.grainPattern) {
      ctx.fillStyle = this.grainPattern;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }

    if (state.envEvent) {
      if (state.envEvent.kind === 'emergency_lights') {
        const emPulse = 0.05 + 0.04 * Math.sin(state.time * 5);
        ctx.fillStyle = `rgba(245, 158, 11, ${emPulse})`;
        ctx.fillRect(0, 0, this.viewW, this.viewH);
      } else if (state.envEvent.kind === 'breaker_interference' && Math.random() < 0.32) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.09)';
        const iy = Math.random() * this.viewH;
        ctx.fillRect(0, iy, this.viewW, 2 + Math.random() * 5);
      }
    }

    if (state.watcherFlicker > 0.2 && Math.random() < state.watcherFlicker * 0.6) {
      ctx.fillStyle = `rgba(192, 132, 252, ${0.14 * state.watcherFlicker})`;
      const gy = Math.random() * this.viewH;
      ctx.fillRect(0, gy, this.viewW, 3 + Math.random() * 8);
    }

    if (p.hidingLocker) {
      const slitGap = 62;
      const nearThreat = Math.max(0, Math.min(1, 1 - (state.closestMonsterDist || 999) / 260));
      for (let y = 0; y < this.viewH; y += slitGap) {
        // Leave central peek-slit slightly wider so player can read the corridor through louvers
        const isCenterSlit = Math.abs(y - this.viewH * 0.48) < slitGap * 1.1;
        const barH = isCenterSlit ? slitGap - 26 : slitGap - 16;
        ctx.fillStyle = 'rgba(2, 4, 8, 0.86)';
        ctx.fillRect(0, y, this.viewW, barH);
        ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.fillRect(0, y + barH - 2, this.viewW, 2);
      }
      const hbSpeed = 2.6 + nearThreat * 7.5;
      const breathAlpha = 0.05 + (0.06 + nearThreat * 0.12) * Math.sin(state.time * hbSpeed);
      const bg = ctx.createRadialGradient(
        this.viewW * 0.5,
        this.viewH * 0.55,
        24,
        this.viewW * 0.5,
        this.viewH * 0.55,
        Math.max(this.viewW, this.viewH) * 0.52
      );
      bg.addColorStop(0, `rgba(226, 232, 240, ${Math.max(0.02, breathAlpha).toFixed(3)})`);
      bg.addColorStop(1, `rgba(${nearThreat > 0.25 ? '220, 38, 38' : '2, 6, 12'}, ${(0.22 + nearThreat * 0.28).toFixed(3)})`);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }

    if (state.closestMonsterDist < 240) {
      const danger = Math.pow(1 - state.closestMonsterDist / 240, 1.4);
      const pulse = 0.65 + 0.35 * Math.sin(state.time * 10);
      const vGrad = ctx.createRadialGradient(
        this.viewW * 0.5,
        this.viewH * 0.5,
        Math.min(this.viewW, this.viewH) * 0.28,
        this.viewW * 0.5,
        this.viewH * 0.5,
        Math.max(this.viewW, this.viewH) * 0.72
      );
      vGrad.addColorStop(0, 'rgba(220, 38, 38, 0)');
      vGrad.addColorStop(1, `rgba(220, 38, 38, ${danger * 0.45 * pulse})`);
      ctx.fillStyle = vGrad;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }

    // Subtle low-HP heartbeat vignette when down to final Rig Shield pip
    if ((p.hp ?? 2) <= 1 && state.phase === 'PLAYING') {
      const hpPulse = 0.55 + 0.45 * Math.sin(state.time * 5.2);
      const lowGrad = ctx.createRadialGradient(
        this.viewW * 0.5,
        this.viewH * 0.5,
        Math.min(this.viewW, this.viewH) * 0.34,
        this.viewW * 0.5,
        this.viewH * 0.5,
        Math.max(this.viewW, this.viewH) * 0.74
      );
      lowGrad.addColorStop(0, 'rgba(185, 28, 28, 0)');
      lowGrad.addColorStop(1, `rgba(185, 28, 28, ${0.22 * hpPulse})`);
      ctx.fillStyle = lowGrad;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }

    // Rig Shield discharge impact flash (brief cyan-crimson perimeter arc)
    if ((state.shieldFlashTimer || 0) > 0) {
      const sf = Math.max(0, Math.min(1, state.shieldFlashTimer / 0.48));
      const sGrad = ctx.createRadialGradient(
        this.viewW * 0.5,
        this.viewH * 0.5,
        Math.min(this.viewW, this.viewH) * 0.22,
        this.viewW * 0.5,
        this.viewH * 0.5,
        Math.max(this.viewW, this.viewH) * 0.72
      );
      sGrad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      sGrad.addColorStop(0.7, `rgba(56, 189, 248, ${sf * 0.24})`);
      sGrad.addColorStop(1, `rgba(244, 63, 94, ${sf * 0.46})`);
      ctx.fillStyle = sGrad;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }

    // Final-10-second Extraction Lift crimson perimeter urgency & subtle radio-static scanlines
    if (state.phase === 'PLAYING' && state.extraction?.active) {
      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const fx = computeExtractionTensionFx(state.extraction, state.time, reducedMotion);
      if (fx.finalTenSec && fx.edgeAlpha > 0) {
        const exGrad = ctx.createRadialGradient(
          this.viewW * 0.5,
          this.viewH * 0.5,
          Math.min(this.viewW, this.viewH) * 0.32,
          this.viewW * 0.5,
          this.viewH * 0.5,
          Math.max(this.viewW, this.viewH) * 0.72
        );
        exGrad.addColorStop(0, 'rgba(220, 38, 38, 0)');
        exGrad.addColorStop(1, `rgba(220, 38, 38, ${fx.edgeAlpha})`);
        ctx.fillStyle = exGrad;
        ctx.fillRect(0, 0, this.viewW, this.viewH);

        if (fx.scanlineAlpha > 0.005) {
          ctx.save();
          ctx.fillStyle = `rgba(255, 210, 210, ${fx.scanlineAlpha})`;
          const bandY = ((state.time * 240) % (this.viewH + 36)) - 18;
          ctx.fillRect(0, bandY, this.viewW, 2);
          ctx.fillRect(0, (bandY + this.viewH * 0.43) % this.viewH, this.viewW, 1);
          ctx.restore();
        }
      }
    }

    if (!this.useExternalMinimap) {
      this._drawMinimap(ctx, state);
    }

    // Archetype-Coded Peripheral Directional Threat Arcs (fair, tense off-screen spatial radar cues)
    if (state.phase === 'PLAYING') {
      const threatCues = computeDirectionalThreatCues(
        state,
        this.viewW,
        this.viewH,
        this.camX,
        this.camY,
        this.zoom
      );
      if (threatCues.length > 0) {
        const cx = this.viewW * 0.5;
        const cy = this.viewH * 0.5;
        const rx = Math.max(120, this.viewW * 0.43);
        const ry = Math.max(96, this.viewH * 0.41);
        for (const cue of threatCues) {
          const pulse = 0.62 + 0.38 * Math.sin(state.time * cue.pulseSpeed);
          const alpha = Math.min(0.86, (0.22 + cue.urgency * 0.58) * pulse);
          const halfSpan = cue.arcSpan * 0.5;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.scale(1, ry / rx);
          // Outer soft glow arc
          ctx.strokeStyle = `rgba(${cue.rgb}, ${(alpha * 0.34).toFixed(3)})`;
          ctx.lineWidth = cue.isChasing ? 12 : 8;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(0, 0, rx, cue.angle - halfSpan, cue.angle + halfSpan);
          ctx.stroke();
          // Crisp inner directional needle arc
          ctx.strokeStyle = cue.color;
          ctx.globalAlpha = alpha;
          ctx.lineWidth = cue.isChasing ? 3.2 : 2.2;
          ctx.beginPath();
          ctx.arc(0, 0, rx, cue.angle - halfSpan * 0.72, cue.angle + halfSpan * 0.72);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // Off-screen directional threat chevrons (alerted Stalker / Watcher / door bash)
    if (state.threatPings && state.threatPings.length > 0) {
      const margin = 28;
      const cx = this.viewW * 0.5;
      const cy = this.viewH * 0.5;
      for (const tp of state.threatPings) {
        const sx = (tp.x - this.camX) * this.zoom;
        const sy = (tp.y - this.camY) * this.zoom;
        if (sx >= margin && sx <= this.viewW - margin && sy >= margin && sy <= this.viewH - margin) {
          continue;
        }
        const ang = Math.atan2(sy - cy, sx - cx);
        const ix = Math.max(margin, Math.min(this.viewW - margin, sx));
        const iy = Math.max(margin + 54, Math.min(this.viewH - margin, sy));
        ctx.save();
        ctx.globalAlpha = Math.max(0.15, (tp.life / tp.maxLife) * 0.9);
        ctx.translate(ix, iy);
        ctx.rotate(ang);
        ctx.fillStyle = tp.color || '#ef4444';
        ctx.beginPath();
        ctx.moveTo(11, 0);
        ctx.lineTo(-7, -7);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-7, 7);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    if (state.phase === 'DYING') {
      this._drawJumpscare(ctx, state);
    }

    if (this.showFps) {
      const fx = this.viewW - 76;
      const fy = Math.max(76, this.hudSafeTop - 10);
      ctx.save();
      ctx.font = '700 11px Consolas, monospace';
      ctx.fillStyle = 'rgba(6, 9, 14, 0.78)';
      ctx.fillRect(fx, fy, 66, 20);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.strokeRect(fx, fy, 66, 20);
      ctx.fillStyle = this.fpsSmooth >= 50 ? '#4ade80' : this.fpsSmooth >= 30 ? '#fbbf24' : '#ef4444';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${Math.round(this.fpsSmooth)} FPS`, fx + 33, fy + 10);
      ctx.restore();
    }

    if (this.devPerfOverlay && this.perfSummary) {
      this._drawDevPerfOverlay(ctx, this.perfSummary);
    }
  }

  _drawDevPerfOverlay(ctx, s) {
    const pad = 8;
    const w = 248;
    const lines = [
      `DEV PERF [${String(s.quality || this.quality).toUpperCase()}] ${s.avgFps} FPS`,
      `FRAME p50:${s.frameMs.p50} p95:${s.frameMs.p95} max:${s.frameMs.max}ms`,
      `SIM:${s.simMs.avg}ms  RND:${s.renderMs.avg}ms  HUD:${s.hudMs.avg}ms`,
      `RES:${s.canvasWidth}x${s.canvasHeight} (DPR ${s.dpr})`,
      `DARK:${s.darkWidth}x${s.darkHeight} (${s.darkScale}x) SPK:${s.windowSpikes}`,
      `OBJ ySort:${s.ySortCount} mon:${s.visibleMonsters} pt:${s.particles} smk:${s.smokes}`,
      `MEM:${s.memoryMB !== null ? `${s.memoryMB} MB` : 'n/a'}  GRADS~${s.gradientAllocs}/f`,
    ];
    const lineH = 14;
    const h = pad * 2 + lines.length * lineH;
    const x = 10;
    const y = Math.max(92, this.hudSafeTop + 118);

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = 'rgba(5, 8, 13, 0.86)';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    ctx.font = '600 10px Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    for (let i = 0; i < lines.length; i++) {
      ctx.fillStyle = i === 0 ? '#38bdf8' : '#e2e8f0';
      ctx.fillText(lines[i], x + pad, y + pad + i * lineH);
    }
    ctx.restore();
  }
}
