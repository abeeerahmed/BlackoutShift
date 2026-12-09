// High-Craft 2.5D Articulated Character & Horror Monster Sprite Engine
// Renders all 6 playable operators and 5 horror entities with pre-baked procedural
// surface materials (kevlar, canvas, brushed metal, scarred flesh, cracked marble,
// insect chitin, void-cloth), continuous 360° 2.5D projection, depth-sorted limbs,
// secondary cloth/hair/tendril physics, and dynamic directional lighting.

const MATERIAL_CACHE = new Map();

function seededRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getMaterialPattern(ctx, kind) {
  if (typeof document === 'undefined') return null;
  if (MATERIAL_CACHE.has(kind)) return MATERIAL_CACHE.get(kind);

  const size = 48;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  const rng = seededRng(
    kind.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 17)
  );

  g.clearRect(0, 0, size, size);

  if (kind === 'kevlar') {
    // High-contrast diagonal ballistic tactical weave
    for (let y = 0; y < size; y += 4) {
      for (let x = 0; x < size; x += 4) {
        if (((x + y) / 4) % 2 === 0) {
          g.fillStyle = 'rgba(255,255,255,0.11)';
          g.fillRect(x, y, 2, 2);
        } else {
          g.fillStyle = 'rgba(0,0,0,0.22)';
          g.fillRect(x, y, 2, 2);
        }
      }
    }
  } else if (kind === 'canvas') {
    // Rugged woven cloth + weathered grime speckles
    for (let i = 0; i < 200; i++) {
      const x = Math.floor(rng() * size);
      const y = Math.floor(rng() * size);
      g.fillStyle = rng() > 0.45 ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.18)';
      g.fillRect(x, y, 2, 1);
    }
    g.strokeStyle = 'rgba(0,0,0,0.14)';
    g.lineWidth = 1;
    for (let y = 0; y < size; y += 5) {
      g.beginPath();
      g.moveTo(0, y + 0.5);
      g.lineTo(size, y + 0.5);
      g.stroke();
    }
  } else if (kind === 'metal') {
    // Brushed gunmetal steel micro-scratches & pitted edge patina
    for (let i = 0; i < 48; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const len = 6 + rng() * 14;
      g.strokeStyle = rng() > 0.42 ? 'rgba(226,232,240,0.18)' : 'rgba(0,0,0,0.26)';
      g.lineWidth = 0.85;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + len, y + (rng() - 0.5) * 3);
      g.stroke();
    }
    for (let i = 0; i < 34; i++) {
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.fillRect(rng() * size, rng() * size, 1.6, 1.6);
    }
  } else if (kind === 'flesh') {
    // Mottled bruised sinew & scarred organic striations
    for (let i = 0; i < 70; i++) {
      const x = rng() * size;
      const y = rng() * size;
      g.strokeStyle = rng() > 0.48 ? 'rgba(220,38,58,0.26)' : 'rgba(0,0,0,0.34)';
      g.lineWidth = 1.15;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + 4, y + 3, x + 9, y - 1);
      g.stroke();
    }
  } else if (kind === 'marble') {
    // Aged weathered stone grain, soot mottling & deep hairline cracks
    for (let i = 0; i < 130; i++) {
      g.fillStyle = rng() > 0.4 ? 'rgba(15,23,42,0.18)' : 'rgba(255,255,255,0.18)';
      g.fillRect(rng() * size, rng() * size, 2, 2);
    }
    g.strokeStyle = 'rgba(15,23,42,0.55)';
    g.lineWidth = 1.05;
    for (let i = 0; i < 7; i++) {
      let cx = rng() * size;
      let cy = rng() * size;
      g.beginPath();
      g.moveTo(cx, cy);
      for (let s = 0; s < 4; s++) {
        cx += (rng() - 0.5) * 14;
        cy += rng() * 10;
        g.lineTo(cx, cy);
      }
      g.stroke();
    }
  } else if (kind === 'chitin') {
    // Glossy mottled exoskeleton micro-pitting & amber sheen flecks
    for (let i = 0; i < 85; i++) {
      g.fillStyle = rng() > 0.35 ? 'rgba(0,0,0,0.24)' : 'rgba(251,191,36,0.18)';
      g.beginPath();
      g.arc(rng() * size, rng() * size, 0.8 + rng() * 1.4, 0, Math.PI * 2);
      g.fill();
    }
  } else if (kind === 'voidcloth') {
    // Billowing spectral tatters & dim violet static weave
    for (let i = 0; i < 80; i++) {
      g.strokeStyle = rng() > 0.48 ? 'rgba(192,132,252,0.2)' : 'rgba(0,0,0,0.38)';
      g.lineWidth = 1.25;
      const x = rng() * size;
      const y = rng() * size;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (rng() - 0.5) * 4, y + 8 + rng() * 8);
      g.stroke();
    }
  }

  const pat = ctx.createPattern(c, 'repeat');
  MATERIAL_CACHE.set(kind, pat);
  return pat;
}

// 2.5D Oblique Camera Projection (continuous 360° yaw)
// Local coords: lx = right (+), ly = height above ground (+), lz = forward (+)
function project3D(lx, ly, lz, yaw, scale = 18.5) {
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  // World forward = (cos, sin), right = (-sin, cos)
  const wx = lz * cos - lx * sin;
  const wy = lz * sin + lx * cos;
  return {
    x: wx * scale,
    y: wy * scale * 0.56 - ly * scale * 0.96,
    z: wy, // depth for painter's sort (higher = closer to camera / south)
  };
}

function shadeHex(hex, mult) {
  const h = hex.replace('#', '');
  const r = Math.max(0, Math.min(255, Math.round(parseInt(h.slice(0, 2), 16) * mult)));
  const g = Math.max(0, Math.min(255, Math.round(parseInt(h.slice(2, 4), 16) * mult)));
  const b = Math.max(0, Math.min(255, Math.round(parseInt(h.slice(4, 6), 16) * mult)));
  return `rgb(${r},${g},${b})`;
}

// Tapered 3D-shaded capsule limb with outline, key highlight, shadow & optional material overlay
function drawTaperedLimb(ctx, pts, widths, baseColor, material = null, outline = '#070a10') {
  if (pts.length < 2) return;

  const drawRibbon = (extraW) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const wA = widths[i] + extraW;
      const wB = widths[i + 1] + extraW;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 0.001;
      const nx = -dy / len;
      const ny = dx / len;

      ctx.beginPath();
      ctx.moveTo(a.x + nx * wA, a.y + ny * wA);
      ctx.lineTo(b.x + nx * wB, b.y + ny * wB);
      ctx.lineTo(b.x - nx * wB, b.y - ny * wB);
      ctx.lineTo(a.x - nx * wA, a.y - ny * wA);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.arc(a.x, a.y, wA, 0, Math.PI * 2);
      ctx.fill();
      if (i === pts.length - 2) {
        ctx.beginPath();
        ctx.arc(b.x, b.y, wB, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  // 1. Crisp atmospheric dark silhouette (0.95px so sprites integrate into PBR floors)
  ctx.fillStyle = outline;
  drawRibbon(0.95);

  // 2. Sculpted directional gradient fill
  const p0 = pts[0];
  const pLast = pts[pts.length - 1];
  const grad = ctx.createLinearGradient(p0.x - 4, p0.y - 5, pLast.x + 5, pLast.y + 5);
  grad.addColorStop(0, shadeHex(baseColor, 1.28));
  grad.addColorStop(0.55, baseColor);
  grad.addColorStop(1, shadeHex(baseColor, 0.58));
  ctx.fillStyle = grad;
  drawRibbon(0);

  // 3. Procedural material micro-texture overlay
  if (material) {
    const pat = getMaterialPattern(ctx, material);
    if (pat) {
      ctx.fillStyle = pat;
      drawRibbon(0);
    }
  }

  // 4. Subtle top-left specular bevel highlight along upper edge
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = Math.max(0.75, (widths[0] || 3) * 0.25);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0].x - 0.9, pts[0].y - 0.9);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x - 0.9, pts[i].y - 0.9);
  }
  ctx.stroke();
}

function drawShadedEllipse(ctx, x, y, rx, ry, baseColor, rot = 0, material = null, outline = '#080c14') {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);

  ctx.fillStyle = outline;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx + 0.95, ry + 0.95, 0, 0, Math.PI * 2);
  ctx.fill();

  const grad = ctx.createRadialGradient(-rx * 0.32, -ry * 0.35, Math.min(rx, ry) * 0.12, 0, 0, Math.max(rx, ry) * 1.15);
  grad.addColorStop(0, shadeHex(baseColor, 1.34));
  grad.addColorStop(0.56, baseColor);
  grad.addColorStop(1, shadeHex(baseColor, 0.52));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  if (material) {
    const pat = getMaterialPattern(ctx, material);
    if (pat) {
      ctx.fillStyle = pat;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Subtle rim crescent
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.ellipse(-rx * 0.08, -ry * 0.1, rx * 0.78, ry * 0.72, 0, Math.PI * 1.05, Math.PI * 1.85);
  ctx.stroke();
  ctx.restore();
}

function drawShadedRoundedBox(ctx, x, y, w, h, r, baseColor, material = null, outline = '#080c14') {
  ctx.save();
  ctx.translate(x, y);

  ctx.fillStyle = outline;
  ctx.beginPath();
  ctx.roundRect(-w * 0.5 - 0.9, -h * 0.5 - 0.9, w + 1.8, h + 1.8, r + 0.8);
  ctx.fill();

  const grad = ctx.createLinearGradient(-w * 0.5, -h * 0.5, w * 0.5, h * 0.5);
  grad.addColorStop(0, shadeHex(baseColor, 1.28));
  grad.addColorStop(0.5, baseColor);
  grad.addColorStop(1, shadeHex(baseColor, 0.54));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(-w * 0.5, -h * 0.5, w, h, r);
  ctx.fill();

  if (material) {
    const pat = getMaterialPattern(ctx, material);
    if (pat) {
      ctx.fillStyle = pat;
      ctx.beginPath();
      ctx.roundRect(-w * 0.5, -h * 0.5, w, h, r);
      ctx.fill();
    }
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(-w * 0.42, -h * 0.5 + 1.1);
  ctx.lineTo(w * 0.42, -h * 0.5 + 1.1);
  ctx.stroke();
  ctx.restore();
}

// === ALL 6 PLAYABLE OPERATORS (MATCHING AAA PORTRAITS) ===
const OPERATOR_THEMES = {
  scavenger: {
    name: 'VEX',
    skin: '#d9a47e',
    hair: '#2a1d16',
    hairHi: '#5e4332',
    hairStyle: 'messy',
    jacket: '#4c5f44',
    jacketMat: 'canvas',
    vest: '#6e492e',
    vestMat: 'canvas',
    scarf: '#bd4a28',
    pants: '#323842',
    boots: '#422e22',
    gloves: '#292726',
    pack: '#5c4632',
    accent: '#f59e0b',
    headgear: null,
    scarfTail: true,
    cloakTails: false,
  },
  medic: {
    name: 'DR. KIRA',
    skin: '#e6b89a',
    hair: '#241616',
    hairHi: '#583838',
    hairStyle: 'ponytail',
    jacket: '#d6dde8',
    jacketMat: 'canvas',
    vest: '#b92030',
    vestMat: 'kevlar',
    scarf: '#2c3647',
    pants: '#253042',
    boots: '#242a35',
    gloves: '#38bdf8',
    pack: '#d6dde8',
    accent: '#34d399',
    headgear: 'medic_band',
    medicCross: true,
    scarfTail: false,
    cloakTails: false,
  },
  engineer: {
    name: 'ROOK',
    skin: '#c9936e',
    hair: '#2a2420',
    hairHi: '#524840',
    hairStyle: 'short',
    jacket: '#353c48',
    jacketMat: 'kevlar',
    vest: '#b46916',
    vestMat: 'metal',
    scarf: '#262b34',
    pants: '#282d36',
    boots: '#3b2c1e',
    gloves: '#443a2e',
    pack: '#474f5c',
    accent: '#fbbf24',
    headgear: 'hardhat',
    cablePack: true,
    scarfTail: false,
    cloakTails: false,
  },
  hazmat: {
    name: 'ASH',
    skin: '#c89a78',
    hair: '#222222',
    hairHi: '#444444',
    hairStyle: 'covered',
    jacket: '#c9971c',
    jacketMat: 'canvas',
    vest: '#3b414a',
    vestMat: 'metal',
    scarf: '#272c33',
    pants: '#b38314',
    boots: '#20242b',
    gloves: '#262a30',
    pack: '#525a66',
    accent: '#4ade80',
    headgear: 'hazmat_hood',
    airTanks: true,
    scarfTail: false,
    cloakTails: false,
  },
  ghost: {
    name: 'NYX',
    skin: '#d2a896',
    hair: '#1a1d26',
    hairHi: '#3d4558',
    hairStyle: 'covered',
    jacket: '#1c222e',
    jacketMat: 'kevlar',
    vest: '#283244',
    vestMat: 'kevlar',
    scarf: '#141923',
    pants: '#181d26',
    boots: '#12151c',
    gloves: '#18202c',
    pack: '#1f2836',
    accent: '#38bdf8',
    headgear: 'stealth_hood',
    scarfTail: false,
    cloakTails: true,
  },
  specops: {
    name: 'VANCE',
    skin: '#cc9878',
    hair: '#1a1a1d',
    hairHi: '#383840',
    hairStyle: 'covered',
    jacket: '#232730',
    jacketMat: 'kevlar',
    vest: '#181b22',
    vestMat: 'metal',
    scarf: '#7f1d1d',
    pants: '#1d2028',
    boots: '#14161c',
    gloves: '#181a20',
    pack: '#262a33',
    accent: '#ef4444',
    headgear: 'tactical_helmet',
    pauldrons: true,
    antenna: true,
    scarfTail: false,
    cloakTails: false,
  },
};

export function drawArticulatedPlayer(ctx, p, beamActive, time, suitId = 'scavenger') {
  const theme = OPERATOR_THEMES[suitId] || OPERATOR_THEMES.scavenger;
  const speed = Math.hypot(p.vx || 0, p.vy || 0);
  const moving = speed > 8;
  const sprinting = Boolean(p.sprinting && moving);
  const crouching = Boolean(p.crouching);
  const channeling = Boolean(p.channel);

  const aimYaw = Number.isFinite(p.renderVisualAngle)
    ? p.renderVisualAngle
    : Number.isFinite(p.visualAngle)
      ? p.visualAngle
      : p.renderAngle ?? p.aimAngle ?? 0;
  const moveYaw = moving ? Math.atan2(p.vy, p.vx) : aimYaw;
  // Blend lower-body facing smoothly between walk velocity and aim direction
  const legYaw = moving ? moveYaw : aimYaw;

  const phase = moving ? p.walkPhase : time * 2.4;
  const strideAmp = !moving ? 0 : sprinting ? 0.56 : crouching ? 0.28 : 0.42;
  const bounce = moving
    ? Math.abs(Math.sin(phase)) * (sprinting ? 0.14 : crouching ? 0.04 : 0.085)
    : Math.sin(time * 2.8) * 0.025;
  const crouchDrop = crouching ? 0.32 : channeling ? 0.22 : 0;
  const forwardLean = sprinting ? 0.24 : crouching ? 0.18 : channeling ? 0.28 : moving ? 0.08 : 0;

  const S = 18.2;
  const P = (lx, ly, lz, yaw = aimYaw) => project3D(lx, ly, lz, yaw, S);

  const hipY = 0.88 - crouchDrop + bounce;
  const chestY = hipY + 0.62;
  const headY = chestY + 0.40;
  const facingCos = Math.cos(aimYaw);
  const facingSin = Math.sin(aimYaw);

  const parts = [];

  // Adrenaline golden motion echo
  if (p.adrenalineTimer > 0 && moving) {
    ctx.save();
    ctx.globalAlpha = 0.24;
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.ellipse(-Math.cos(moveYaw) * 9, -12 - Math.sin(moveYaw) * 5, 11, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // --- 1. ARTICULATED LEGS & SCULPTED TACTICAL BOOTS ---
  for (const side of [-1, 1]) {
    const legPhase = phase + (side < 0 ? 0 : Math.PI);
    const sw = Math.sin(legPhase) * strideAmp;
    const lift = moving ? Math.max(0, Math.cos(legPhase)) * (sprinting ? 0.22 : 0.13) : 0;
    const kneeBend = crouching ? 0.28 : channeling ? 0.2 : Math.max(0.06, lift * 1.15);

    const pHip = P(side * 0.20, hipY, -0.02, legYaw);
    const pKnee = P(side * 0.22, hipY * 0.52 + lift * 0.45, sw * 0.55 + kneeBend, legYaw);
    const pAnk = P(side * 0.21, 0.16 + lift, sw * 0.95 - (sprinting && sw < 0 ? 0.08 : 0), legYaw);
    const pToe = P(side * 0.21, 0.05 + lift * 0.4, sw * 0.95 + 0.24, legYaw);
    const depth = (pHip.z + pKnee.z + pAnk.z) / 3;

    parts.push({
      z: depth,
      draw: () => {
        drawTaperedLimb(ctx, [pHip, pKnee, pAnk], [4.9, 4.1, 3.3], theme.pants, theme.jacketMat);
        // Knee pad detail
        if (suitId === 'specops' || suitId === 'engineer' || suitId === 'ghost') {
          drawShadedEllipse(ctx, pKnee.x, pKnee.y, 3.1, 2.4, '#11151d', 0, 'metal');
        }
        // Sculpted tactical combat boot
        drawTaperedLimb(ctx, [pAnk, pToe], [3.5, 2.9], theme.boots, 'canvas');
        ctx.fillStyle = 'rgba(255,255,255,0.16)';
        ctx.beginPath();
        ctx.arc(pToe.x - 0.6, pToe.y - 0.8, 1.1, 0, Math.PI * 2);
        ctx.fill();
      },
    });
  }

  // --- 2. BACKPACK / TACTICAL RIG / AIR TANKS ---
  const packCenter = P(0, chestY - 0.08, -0.34 + forwardLean * 0.4);
  const packWeightScale = 1 + Math.min(0.28, (p.carryWeight || 0) * 0.55);
  parts.push({
    z: packCenter.z - 0.08,
    draw: () => {
      if (theme.airTanks) {
        // Hazmat twin pressurized oxygen cylinders
        for (const side of [-1, 1]) {
          const tk = P(side * 0.16, chestY - 0.06, -0.34 + forwardLean * 0.4);
          drawShadedRoundedBox(ctx, tk.x, tk.y, 5.8, 12.5, 2.8, '#64748b', 'metal');
          ctx.fillStyle = '#eab308';
          ctx.fillRect(tk.x - 2.4, tk.y - 3.5, 4.8, 2);
        }
      } else {
        drawShadedRoundedBox(
          ctx,
          packCenter.x,
          packCenter.y,
          10.8 * packWeightScale,
          12.8 * packWeightScale,
          3.2,
          theme.pack,
          theme.cablePack ? 'metal' : 'canvas'
        );
        // Straps / pocket flap
        ctx.strokeStyle = 'rgba(7,10,16,0.75)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(packCenter.x - 4.2, packCenter.y - 1.5);
        ctx.lineTo(packCenter.x + 4.2, packCenter.y - 1.5);
        ctx.stroke();

        // Class-specific pack signature
        if (theme.medicCross) {
          ctx.fillStyle = '#dc2626';
          ctx.fillRect(packCenter.x - 1.2, packCenter.y - 3.6, 2.4, 7.2);
          ctx.fillRect(packCenter.x - 3.6, packCenter.y - 1.2, 7.2, 2.4);
        } else if (theme.cablePack) {
          // Pulsing amber capacitor core
          const pulse = 0.65 + 0.35 * Math.sin(time * 5.5);
          ctx.fillStyle = `rgba(251,191,36,${pulse})`;
          ctx.beginPath();
          ctx.arc(packCenter.x, packCenter.y + 1, 2.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (theme.antenna) {
          const antBase = P(-0.22, chestY + 0.2, -0.34);
          const sway = Math.sin(time * 7 + p.walkPhase) * 2.2;
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(antBase.x, antBase.y);
          ctx.lineTo(antBase.x + sway * 0.4, antBase.y - 14);
          ctx.stroke();
          ctx.fillStyle = Math.sin(time * 5) > 0 ? '#ef4444' : '#7f1d1d';
          ctx.beginPath();
          ctx.arc(antBase.x + sway * 0.4, antBase.y - 14, 1.5, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Rolled tactical tarp on top of scavenger pack
          drawShadedRoundedBox(ctx, packCenter.x, packCenter.y - 6.5, 11.4, 3.8, 1.8, '#3f4a3c', 'canvas');
        }
      }
    },
  });

  // --- 3. SECONDARY CLOTH PHYSICS (VEX DRAPED SCARF / NYX STEALTH CLOAK TAILS) ---
  if (theme.scarfTail) {
    const scStart = P(-0.18, chestY + 0.14, -0.1 + forwardLean * 0.5);
    const wind = sprinting ? 1.35 : moving ? 0.9 : 0.3;
    const tailPts = [];
    for (let i = 0; i < 4; i++) {
      const t = i / 3;
      const flutter = Math.sin(time * (sprinting ? 12 : 6) - i * 1.15) * (1.8 + t * 2.8) * wind;
      // Natural gravity-draped shoulder sash instead of sticking straight out
      const trailX = -Math.cos(moveYaw) * t * (5.5 + wind * 5.2);
      const trailY = t * 11.5 - Math.sin(moveYaw) * t * 2.5;
      tailPts.push({
        x: scStart.x + trailX + (-Math.sin(moveYaw) * flutter * 0.45),
        y: scStart.y + trailY + flutter * 0.25,
      });
    }
    parts.push({
      z: scStart.z - 0.12,
      draw: () => {
        drawTaperedLimb(ctx, tailPts, [2.8, 2.5, 2.2, 1.5], theme.scarf, 'canvas');
        // Woven scarf fringe tips
        const tip = tailPts[3];
        ctx.strokeStyle = '#9a3412';
        ctx.lineWidth = 0.9;
        for (const ox of [-1.2, 0, 1.2]) {
          ctx.beginPath();
          ctx.moveTo(tip.x + ox, tip.y);
          ctx.lineTo(tip.x + ox * 1.4, tip.y + 2.4);
          ctx.stroke();
        }
      },
    });
  }

  if (theme.cloakTails) {
    const clOrigin = P(0, chestY + 0.1, -0.26 + forwardLean * 0.4);
    const wind = sprinting ? 1.6 : moving ? 1.05 : 0.4;
    parts.push({
      z: clOrigin.z - 0.15,
      draw: () => {
        for (const rib of [-1, 0, 1]) {
          const pts = [];
          for (let i = 0; i < 4; i++) {
            const t = i / 3;
            const wave = Math.sin(time * (sprinting ? 12 : 5.5) - i * 1.0 + rib * 1.3) * (2.5 + t * 3.6) * wind;
            pts.push({
              x: clOrigin.x + rib * (3.2 + t * 3.4) - Math.cos(moveYaw) * t * (8 + wind * 7) + wave * 0.4,
              y: clOrigin.y + t * 15 - Math.sin(moveYaw) * t * 4 + Math.abs(wave) * 0.15,
            });
          }
          drawTaperedLimb(ctx, pts, [3.6, 3.1, 2.3, 1.1], '#141926', 'kevlar');
        }
      },
    });
  }

  // --- 4. SCULPTED TORSO, TACTICAL VEST, COLLAR & BELT ---
  const pPelvis = P(0, hipY + 0.05, 0);
  const pChest = P(0, chestY, forwardLean);
  const pNeck = P(0, chestY + 0.22, forwardLean * 1.05);
  parts.push({
    z: (pPelvis.z + pChest.z) * 0.5,
    draw: () => {
      // Main sculpted jacket torso
      drawTaperedLimb(ctx, [pPelvis, pChest], [7.2, 8.6], theme.jacket, theme.jacketMat);

      // Tactical vest / chest armor overlay
      const vMid = { x: (pPelvis.x + pChest.x) * 0.5, y: (pPelvis.y + pChest.y) * 0.5 - 0.5 };
      drawShadedRoundedBox(ctx, vMid.x, vMid.y, 13.8, 10.6, 3.8, theme.vest, theme.vestMat);

      // Cross-chest harness straps & metallic buckle
      ctx.strokeStyle = 'rgba(10,14,22,0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(vMid.x - 5.2, vMid.y - 4.4);
      ctx.lineTo(vMid.x - 3.2, vMid.y + 4.4);
      ctx.moveTo(vMid.x + 5.2, vMid.y - 4.4);
      ctx.lineTo(vMid.x + 3.2, vMid.y + 4.4);
      ctx.stroke();

      // Center chest accent / buckle / med insignia
      if (facingSin > -0.45) {
        if (theme.medicCross) {
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(vMid.x - 1, vMid.y - 3, 2, 6);
          ctx.fillRect(vMid.x - 3, vMid.y - 1, 6, 2);
        } else {
          ctx.fillStyle = '#94a3b8';
          ctx.fillRect(vMid.x - 2.2, vMid.y - 1.2, 4.4, 2.4);
          ctx.fillStyle = theme.accent;
          ctx.fillRect(vMid.x - 0.8, vMid.y - 0.6, 1.6, 1.2);
        }
      }

      // Utility belt + hip pouches
      ctx.strokeStyle = '#181412';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(pPelvis.x - 6.8, pPelvis.y + 0.5);
      ctx.lineTo(pPelvis.x + 6.8, pPelvis.y + 0.5);
      ctx.stroke();

      // Neck scarf / collar ring
      drawShadedEllipse(ctx, pNeck.x, pNeck.y + 1.5, 6.2, 3.2, theme.scarf, 0, 'canvas');
    },
  });

  // --- 5. LEFT ARM (OFF-HAND BALANCE / CHANNELING WORK / SPRINT PUMP) ---
  {
    const offSw = moving ? -Math.sin(phase) * (sprinting ? 0.52 : 0.24) : Math.sin(time * 2.2) * 0.04;
    const pSh = P(-0.42, chestY + 0.08, forwardLean);
    const pEl = channeling
      ? P(-0.34, chestY - 0.16, forwardLean + 0.36 + Math.sin(time * 18) * 0.06)
      : P(-0.48, chestY - 0.24, forwardLean + offSw * 0.5 - 0.06);
    const pHand = channeling
      ? P(-0.16, chestY - 0.18, forwardLean + 0.68 + Math.cos(time * 18) * 0.06)
      : P(-0.40, chestY - 0.44 + (sprinting ? 0.12 : 0), forwardLean + offSw + (sprinting ? 0.24 : 0.12));

    parts.push({
      z: (pSh.z + pEl.z + pHand.z) / 3 + 0.04,
      draw: () => {
        if (theme.pauldrons) {
          drawShadedEllipse(ctx, pSh.x, pSh.y, 4.8, 3.6, '#272c36', 0, 'metal');
        }
        drawTaperedLimb(ctx, [pSh, pEl, pHand], [4.1, 3.4, 2.7], theme.jacket, theme.jacketMat);
        drawShadedEllipse(ctx, pHand.x, pHand.y, 2.6, 2.4, theme.gloves, 0, 'kevlar');
      },
    });
  }

  // --- 6. RIGHT ARM (TACTICAL FLASHLIGHT AIM / CHANNELING ACTION) ---
  {
    const aimLift = channeling ? -0.14 : crouching ? -0.06 : 0.02;
    const chJiggle = channeling ? Math.sin(time * 22) * 0.06 : 0;
    const pSh = P(0.42, chestY + 0.08, forwardLean);
    const pEl = P(0.46, chestY - 0.16, forwardLean + 0.32);
    const pHand = P(0.32, chestY - 0.08 + aimLift, forwardLean + 0.68 + chJiggle);
    const pTip = P(0.32, chestY - 0.06 + aimLift, forwardLean + 0.98 + chJiggle);

    parts.push({
      z: (pSh.z + pEl.z + pHand.z + pTip.z) / 4 + 0.08,
      draw: () => {
        if (theme.pauldrons) {
          drawShadedEllipse(ctx, pSh.x, pSh.y, 4.8, 3.6, '#272c36', 0, 'metal');
        }
        drawTaperedLimb(ctx, [pSh, pEl, pHand], [4.1, 3.4, 2.8], theme.jacket, theme.jacketMat);
        drawShadedEllipse(ctx, pHand.x, pHand.y, 2.7, 2.5, theme.gloves, 0, 'kevlar');

        // Detailed brushed-steel tactical flashlight barrel
        drawTaperedLimb(ctx, [pHand, pTip], [2.1, 2.5], '#475569', 'metal');
        if (beamActive) {
          ctx.fillStyle = '#fef9c3';
          ctx.beginPath();
          ctx.arc(pTip.x, pTip.y, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        if (channeling) {
          // Working sparks during heavy loot / breaker / terminal channel
          ctx.fillStyle = '#38bdf8';
          for (let s = 0; s < 3; s++) {
            const ang = time * 14 + s * 2.1;
            ctx.beginPath();
            ctx.arc(pTip.x + Math.cos(ang) * 5, pTip.y + Math.sin(ang) * 5, 1.3, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      },
    });
  }

  // --- 7. SCULPTED HEAD, HAIR / HELMET / VISOR / PONYTAIL ---
  const headScan = !moving ? Math.sin(time * 1.4) * 0.1 : 0;
  const pHead = P(0, headY, forwardLean * 1.15);
  parts.push({
    z: pHead.z + 0.14,
    draw: () => {
      // Dr. Kira animated ponytail trailing behind head
      if (theme.hairStyle === 'ponytail') {
        const ponyBase = P(0, headY + 0.05, forwardLean * 1.15 - 0.34);
        const swing = Math.sin(phase + 0.8) * (moving ? 3.8 : 1.2);
        const ponyPts = [
          ponyBase,
          { x: ponyBase.x - facingCos * 4 + swing * 0.4, y: ponyBase.y + 4.5 },
          { x: ponyBase.x - facingCos * 7 + swing, y: ponyBase.y + 10.5 },
        ];
        drawTaperedLimb(ctx, ponyPts, [3.4, 2.8, 1.5], theme.hair, null);
      }

      if (theme.headgear === 'hazmat_hood') {
        drawShadedEllipse(ctx, pHead.x, pHead.y, 7.8, 8.2, theme.jacket, 0, 'canvas');
        if (facingSin > -0.55) {
          // Curved smoked-glass panoramic respirator visor
          const vx = pHead.x + facingCos * 3.4;
          const vy = pHead.y + 0.4;
          drawShadedEllipse(ctx, vx, vy, 5.4, 4.0, '#1e293b', 0, 'metal');
          // Specular glass sheen
          ctx.strokeStyle = 'rgba(186,230,253,0.65)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(vx - 1.2, vy - 0.8, 2.4, Math.PI * 1.1, Math.PI * 1.75);
          ctx.stroke();
          // Twin cheek filter cartridges
          drawShadedEllipse(ctx, vx - 3.6, vy + 3.2, 2.1, 1.8, '#334155', 0, 'metal');
          drawShadedEllipse(ctx, vx + 3.6, vy + 3.2, 2.1, 1.8, '#334155', 0, 'metal');
        }
      } else if (theme.headgear === 'stealth_hood') {
        drawShadedEllipse(ctx, pHead.x, pHead.y, 7.6, 8.0, '#161b26', 0, 'kevlar');
        if (facingSin > -0.55) {
          const vx = pHead.x + facingCos * 3.6;
          const vy = pHead.y + 0.2;
          // Glowing cyan tri-optic NVG lenses
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.roundRect(vx - 4.8, vy - 2.2, 9.6, 4.2, 1.8);
          ctx.fill();
          ctx.fillStyle = '#38bdf8';
          for (const ox of [-2.8, 0, 2.8]) {
            ctx.beginPath();
            ctx.arc(vx + ox, vy - (ox === 0 ? 0.6 : -0.4), 1.25, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = '#e0f2fe';
          ctx.beginPath();
          ctx.arc(vx, vy - 0.6, 0.55, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (theme.headgear === 'tactical_helmet') {
        drawShadedEllipse(ctx, pHead.x, pHead.y, 8.0, 8.0, '#1c2028', 0, 'metal');
        if (facingSin > -0.55) {
          const vx = pHead.x + facingCos * 3.8;
          const vy = pHead.y + 0.3;
          ctx.fillStyle = '#090b10';
          ctx.beginPath();
          ctx.roundRect(vx - 5.2, vy - 2.0, 10.4, 3.8, 1.6);
          ctx.fill();
          // Glowing crimson SpecOps tactical visor slit
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(vx - 4.2, vy - 0.8, 8.4, 1.6);
          ctx.fillStyle = '#fecaca';
          ctx.fillRect(vx - 2.2, vy - 0.5, 4.4, 0.8);
        }
      } else {
        // Organic sculpted head (Vex / Dr. Kira / Rook)
        drawShadedEllipse(ctx, pHead.x, pHead.y, 6.8, 7.2, theme.skin, headScan * 0.2);

        // Facial features when oriented toward camera
        if (facingSin > -0.35) {
          const fx = pHead.x + facingCos * 2.8;
          const fy = pHead.y + 1.0;
          ctx.fillStyle = '#141115';
          ctx.beginPath();
          ctx.arc(fx - 2.0, fy - 0.4, 0.95, 0, Math.PI * 2);
          ctx.arc(fx + 2.0, fy - 0.4, 0.95, 0, Math.PI * 2);
          ctx.fill();
          // Subtle jaw / brow contour
          ctx.strokeStyle = 'rgba(40,22,16,0.45)';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(fx - 3.0, fy - 1.8);
          ctx.lineTo(fx - 1.0, fy - 1.5);
          ctx.moveTo(fx + 1.0, fy - 1.5);
          ctx.lineTo(fx + 3.0, fy - 1.8);
          ctx.stroke();
        }

        if (theme.headgear === 'hardhat') {
          // Rook's armored industrial hard-hat + amber welding goggles
          drawShadedEllipse(ctx, pHead.x, pHead.y - 2.4, 7.8, 5.4, '#d97706', 0, 'metal');
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(pHead.x - 7.5, pHead.y - 2.2, 15, 2.2);
          if (facingSin > -0.45) {
            const gx = pHead.x + facingCos * 3.2;
            const gy = pHead.y - 1.2;
            drawShadedEllipse(ctx, gx - 2.2, gy, 2.1, 1.7, '#38bdf8', 0, 'metal');
            drawShadedEllipse(ctx, gx + 2.2, gy, 2.1, 1.7, '#38bdf8', 0, 'metal');
          }
        } else {
          // Layered sculpted hair crown
          drawShadedEllipse(ctx, pHead.x - facingCos * 1.2, pHead.y - 2.8, 7.0, 4.8, theme.hair);
          // Tousled hair tufts & warm rim sheen
          ctx.fillStyle = theme.hairHi;
          ctx.beginPath();
          ctx.ellipse(pHead.x - 1.5, pHead.y - 5.2, 3.6, 1.6, -0.25, 0, Math.PI * 2);
          ctx.fill();
          if (theme.hairStyle === 'messy') {
            ctx.fillStyle = theme.hair;
            ctx.beginPath();
            ctx.moveTo(pHead.x - 5, pHead.y - 5);
            ctx.lineTo(pHead.x - 2, pHead.y - 9.2);
            ctx.lineTo(pHead.x + 1, pHead.y - 6);
            ctx.lineTo(pHead.x + 4.5, pHead.y - 8.4);
            ctx.lineTo(pHead.x + 6.2, pHead.y - 4.2);
            ctx.closePath();
            ctx.fill();
          }
        if (theme.headgear === 'medic_band') {
            ctx.strokeStyle = '#f8fafc';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.arc(pHead.x, pHead.y - 1.8, 6.4, Math.PI * 1.08, Math.PI * 1.92);
            ctx.stroke();
          }
        }
      }

      // Warm flashlight bounce rim catchlight on the beam-facing side of helmet/head
      if (beamActive) {
        ctx.strokeStyle = 'rgba(254, 240, 138, 0.42)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(pHead.x + facingCos * 1.6, pHead.y + facingSin * 0.8, 5.6, aimYaw - 0.7, aimYaw + 0.7);
        ctx.stroke();
      }
    },
  });

  parts.sort((a, b) => a.z - b.z);
  for (let i = 0; i < parts.length; i++) {
    parts[i].draw();
  }
}

// === ALL 5 ARTICULATED HORROR MONSTERS ===

function drawStalker(ctx, m, time) {
  const yaw = Number.isFinite(m.renderVisualAngle)
    ? m.renderVisualAngle
    : Number.isFinite(m.visualAngle)
      ? m.visualAngle
      : m.renderAngle ?? m.angle ?? 0;
  const chase = m.state === 'CHASE' || m.bashing;
  const speed = chase ? 13.5 : 6.2;
  const phase = time * speed + (m.x + m.y) * 0.03;
  const stride = chase ? 0.64 : 0.36;
  const hunch = chase ? 0.72 : 0.46;
  const bob = Math.abs(Math.sin(phase)) * (chase ? 0.16 : 0.06);

  const S = 19.8;
  const P = (lx, ly, lz) => project3D(lx, ly, lz, yaw, S);
  const skin = '#312026';
  const bruised = '#4a212b';
  const bone = '#b8a89d';
  const crimson = '#f42c3a';
  const hipY = 0.94 + bob;

  const parts = [];

  // Digitigrade sinewy predator hind legs with splayed talons
  for (const side of [-1, 1]) {
    const lp = phase + (side < 0 ? 0 : Math.PI);
    const sw = Math.sin(lp) * stride;
    const lift = Math.max(0, Math.cos(lp)) * (chase ? 0.25 : 0.12);
    const pHip = P(side * 0.24, hipY, -0.16);
    const pKnee = P(side * 0.33, hipY * 0.58 + lift * 0.5, sw * 0.5 + 0.22);
    const pHock = P(side * 0.26, 0.26 + lift, sw * 0.7 - 0.18);
    const pClaw = P(side * 0.26, 0.04 + lift * 0.4, sw + 0.2);
    parts.push({
      z: (pHip.z + pKnee.z + pHock.z) / 3,
      draw: () => {
        drawTaperedLimb(ctx, [pHip, pKnee, pHock, pClaw], [4.5, 3.2, 2.4, 1.8], skin, 'flesh');
        // Exposed tendon strip on thigh
        ctx.strokeStyle = 'rgba(220,38,58,0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pHip.x, pHip.y);
        ctx.lineTo(pKnee.x, pKnee.y);
        ctx.stroke();
      },
    });
  }

  // Arched spine, protruding curved bone ribcage & serrated dorsal crest
  const pPel = P(0, hipY, -0.16);
  const pMid = P(0, hipY + 0.44, hunch * 0.48);
  const pChest = P(0, hipY + 0.70, hunch * 0.94);
  parts.push({
    z: (pPel.z + pMid.z + pChest.z) / 3,
    draw: () => {
      drawTaperedLimb(ctx, [pPel, pMid, pChest], [4.8, 6.6, 8.2], skin, 'flesh');
      // Protruding curved bone ribs + ragged dorsal blade spikes
      for (const [idx, t] of [0.22, 0.46, 0.70, 0.92].entries()) {
        const rx = pMid.x + (pChest.x - pMid.x) * t;
        const ry = pMid.y + (pChest.y - pMid.y) * t;
        ctx.strokeStyle = bone;
        ctx.lineWidth = 1.9;
        ctx.beginPath();
        ctx.arc(rx, ry + 1.5, 5.8 + idx * 0.5, 0.25, Math.PI - 0.25);
        ctx.stroke();

        // Swept predatory dorsal bone spike
        const spikeLen = 7.5 + (idx === 2 ? 4.5 : idx * 1.4);
        ctx.fillStyle = bone;
        ctx.strokeStyle = '#090408';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(rx - 1.8, ry - 3.5);
        ctx.lineTo(rx + 1.8, ry - 3.5);
        ctx.lineTo(rx - Math.cos(yaw) * 4.2, ry - 3.5 - spikeLen);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Pulsing crimson acoustic nerve node
        ctx.fillStyle = crimson;
        ctx.beginPath();
        ctx.arc(rx, ry - 4.0, chase ? 2.0 : 1.35, 0, Math.PI * 2);
        ctx.fill();
      }
    },
  });

  // Elongated gaunt scythe-clawed predator arms
  for (const side of [-1, 1]) {
    const ap = phase + (side < 0 ? Math.PI : 0);
    const armSw = Math.sin(ap) * stride * 0.9;
    const slam = m.bashing ? Math.sin(time * 20) * 0.48 : 0;
    const reach = chase ? 0.58 : 0.24;
    const pSh = P(side * 0.35, hipY + 0.66, hunch * 0.92);
    const pEl = P(side * 0.54, hipY + 0.28 + slam * 0.5, hunch * 0.76 + armSw * 0.4 + reach * 0.45);
    const pWr = P(side * 0.42, hipY - 0.10 + (chase ? 0.28 : 0) + slam, hunch * 0.98 + armSw + reach);
    const pTip = P(side * 0.46, hipY - 0.28 + (chase ? 0.28 : 0) + slam, hunch * 0.98 + armSw + reach + 0.48);
    parts.push({
      z: (pSh.z + pEl.z + pWr.z) / 3 + 0.06,
      draw: () => {
        drawTaperedLimb(ctx, [pSh, pEl, pWr], [3.9, 2.9, 2.0], bruised, 'flesh');
        // Curved crimson-stained scythe talons
        for (const off of [-3.6, 0, 3.6]) {
          ctx.strokeStyle = '#090305';
          ctx.lineWidth = 2.4;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pWr.x + off * 0.25, pWr.y);
          ctx.quadraticCurveTo(
            (pWr.x + pTip.x) * 0.5 + off * 0.75,
            (pWr.y + pTip.y) * 0.5 - 2.2,
            pTip.x + off,
            pTip.y + 1.2
          );
          ctx.stroke();

          ctx.strokeStyle = chase ? '#f43f5e' : '#e2e8f0';
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(pWr.x + off * 0.25, pWr.y);
          ctx.quadraticCurveTo(
            (pWr.x + pTip.x) * 0.5 + off * 0.75,
            (pWr.y + pTip.y) * 0.5 - 2.2,
            pTip.x + off,
            pTip.y + 1.2
          );
          ctx.stroke();
        }
      },
    });
  }

  // Elongated eyeless bone-crested acoustic skull & splitting crimson fang maw
  const pHead = P(0, hipY + 0.64, hunch + 0.42);
  const fdx = Math.cos(yaw);
  const fdy = Math.sin(yaw);
  parts.push({
    z: pHead.z + 0.14,
    draw: () => {
      // Swept elongated predator cranium
      drawShadedEllipse(ctx, pHead.x - fdx * 1.5, pHead.y - 1.2, 8.8, 6.4, '#3d242c', Math.atan2(fdy, fdx) * 0.25, 'flesh');
      // Sculpted pale bone acoustic crest plate
      drawShadedEllipse(ctx, pHead.x - fdx * 3.0, pHead.y - 3.6, 6.6, 3.6, bone, -fdx * 0.25, 'marble');
      if (fdy > -0.45) {
        const mx = pHead.x + fdx * 4.8;
        const my = pHead.y + 2.0;
        const jaw = chase ? 5.8 + Math.sin(time * 24) * 1.4 : 2.8;
        // Split lower mandible shadow
        ctx.fillStyle = '#120206';
        ctx.beginPath();
        ctx.ellipse(mx, my, 5.4, jaw, 0, 0, Math.PI * 2);
        ctx.fill();
        // Glowing throat chasm
        ctx.fillStyle = crimson;
        ctx.beginPath();
        ctx.ellipse(mx, my, 3.5, jaw * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
        // Upper & lower needle fangs
        ctx.fillStyle = '#f8fafc';
        for (const tx of [-3.2, -1.2, 1.2, 3.2]) {
          ctx.beginPath();
          ctx.moveTo(mx + tx - 0.85, my - jaw * 0.7);
          ctx.lineTo(mx + tx + 0.85, my - jaw * 0.7);
          ctx.lineTo(mx + tx, my + 0.6);
          ctx.closePath();
          ctx.fill();
        }
        if (chase) {
          for (const tx of [-2.2, 0, 2.2]) {
            ctx.beginPath();
            ctx.moveTo(mx + tx - 0.75, my + jaw * 0.7);
            ctx.lineTo(mx + tx + 0.75, my + jaw * 0.7);
            ctx.lineTo(mx + tx, my + 0.5);
            ctx.closePath();
            ctx.fill();
          }
        }
      }
    },
  });

  parts.sort((a, b) => a.z - b.z);
  for (let i = 0; i < parts.length; i++) parts[i].draw();
}

function drawWatcher(ctx, m, time) {
  const yaw = Number.isFinite(m.renderVisualAngle)
    ? m.renderVisualAngle
    : Number.isFinite(m.visualAngle)
      ? m.visualAngle
      : m.renderAngle ?? m.angle ?? 0;
  const chase = m.state === 'CHASE';
  const hover = Math.sin(time * 3.6 + m.x * 0.05) * 4.5;
  const fdx = Math.cos(yaw);
  const fdy = Math.sin(yaw);

  ctx.save();
  ctx.translate(0, hover - 22);

  // 1. Billowing asymmetric tattered void-wraith shroud ribbons (no smooth egg!)
  const ribOffsets = [-11, -6.5, -2.5, 2.5, 6.5, 11];
  for (let idx = 0; idx < ribOffsets.length; idx++) {
    const topX = ribOffsets[idx];
    const wave = Math.sin(time * (chase ? 9.0 : 4.4) + idx * 1.2) * (chase ? 5.2 : 2.8);
    const len = 24 + (idx % 2 === 0 ? 7 : 2) + (idx === 2 || idx === 3 ? 5 : 0);
    const pts = [
      { x: topX * 0.85, y: -5 },
      { x: topX * 1.08 + wave * 0.45, y: 10 },
      { x: topX * 1.28 + wave, y: len },
    ];
    drawTaperedLimb(ctx, pts, [3.9, 2.8, 0.85], idx % 2 === 0 ? '#160926' : '#0d0518', 'voidcloth');
  }

  // Angular draped wraith mantle & shadowed hollow chest abyss
  ctx.save();
  ctx.fillStyle = '#07030f';
  ctx.beginPath();
  ctx.moveTo(0, -24);
  ctx.lineTo(15, -8);
  ctx.lineTo(13, 12);
  ctx.lineTo(5, 8);
  ctx.lineTo(0, 16);
  ctx.lineTo(-5, 8);
  ctx.lineTo(-13, 12);
  ctx.lineTo(-15, -8);
  ctx.closePath();
  ctx.fill();

  const cloakGrad = ctx.createLinearGradient(0, -24, 0, 16);
  cloakGrad.addColorStop(0, '#2a124a');
  cloakGrad.addColorStop(0.45, '#17092a');
  cloakGrad.addColorStop(1, '#090312');
  ctx.fillStyle = cloakGrad;
  ctx.beginPath();
  ctx.moveTo(0, -22.5);
  ctx.lineTo(13.8, -7.5);
  ctx.lineTo(11.8, 10.5);
  ctx.lineTo(4.5, 6.8);
  ctx.lineTo(0, 14.5);
  ctx.lineTo(-4.5, 6.8);
  ctx.lineTo(-11.8, 10.5);
  ctx.lineTo(-13.8, -7.5);
  ctx.closePath();
  ctx.fill();

  const vcPat = getMaterialPattern(ctx, 'voidcloth');
  if (vcPat) {
    ctx.fillStyle = vcPat;
    ctx.fill();
  }
  // Arcane stitched shoulder trim
  ctx.strokeStyle = chase ? 'rgba(232,121,249,0.72)' : 'rgba(168,85,247,0.45)';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.restore();

  // 2. Skeletal clawed wraith arms emerging from tattered cloak sleeves
  for (const side of [-1, 1]) {
    const reach = chase ? 1.0 : 0.45;
    const armWave = Math.sin(time * (chase ? 8 : 3.5) + side * 1.4) * 2.5;
    const pSh = { x: side * 11, y: -3 };
    const pEl = { x: side * (15 + reach * 2), y: 4 + armWave * 0.5 };
    const pWr = { x: side * (13 + reach * 3) + fdx * 3, y: 1 + armWave + fdy * 2 };
    drawTaperedLimb(ctx, [pSh, pEl, pWr], [2.4, 1.8, 1.3], '#3b1c5a', 'voidcloth');
    // Long ghostly violet-tipped fingers
    ctx.strokeStyle = chase ? '#f0abfc' : '#a855f7';
    ctx.lineWidth = 1.0;
    for (const f of [-2.4, 0, 2.4]) {
      ctx.beginPath();
      ctx.moveTo(pWr.x, pWr.y);
      ctx.lineTo(pWr.x + side * 4.5 + fdx * 2, pWr.y + f + 1.5);
      ctx.stroke();
    }
  }

  // 3. Orbiting jagged obsidian psychic runes (back & front split)
  const orbiters = [0, 1, 2].map((idx) => {
    const a = time * (chase ? 4.0 : 1.8) + (idx * Math.PI * 2) / 3;
    return {
      x: Math.cos(a) * 20.5,
      y: -7 + Math.sin(a) * 6.5,
      z: Math.sin(a),
    };
  });

  const drawOrbiter = (o) => {
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.fillStyle = '#090412';
    ctx.beginPath();
    ctx.moveTo(0, -5.5);
    ctx.lineTo(2.8, 0);
    ctx.lineTo(0, 5.5);
    ctx.lineTo(-2.8, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = chase ? '#f0abfc' : '#c084fc';
    ctx.beginPath();
    ctx.moveTo(0, -3.5);
    ctx.lineTo(1.5, 0);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-1.5, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  for (const o of orbiters) if (o.z < 0) drawOrbiter(o);

  // 4. Jagged fractured obsidian crown spires (5 eldritch shards, not cat-ears!)
  const spires = [
    { x: -10, h: 10, tilt: -5 },
    { x: -5, h: 15, tilt: -2 },
    { x: 0, h: 18, tilt: 0 },
    { x: 5, h: 15, tilt: 2 },
    { x: 10, h: 10, tilt: 5 },
  ];
  for (const sp of spires) {
    ctx.fillStyle = '#120722';
    ctx.strokeStyle = chase ? '#d946ef' : '#7e22ce';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(sp.x - 2.2, -16);
    ctx.lineTo(sp.x + sp.tilt, -16 - sp.h);
    ctx.lineTo(sp.x + 2.2, -16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // Deep pointed executioner cowl & black recessed face void
  ctx.fillStyle = '#1b0b30';
  ctx.strokeStyle = '#07030f';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -25);
  ctx.quadraticCurveTo(13, -18, 11.5, -5);
  ctx.lineTo(0, 0);
  ctx.lineTo(-11.5, -5);
  ctx.quadraticCurveTo(-13, -18, 0, -25);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Hollow shadow abyss inside cowl
  ctx.fillStyle = '#05010a';
  ctx.beginPath();
  ctx.ellipse(fdx * 2.2, -11.5, 8.2, 8.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // 5. Sinister living cyclopean eldritch eye inside the dark cowl
  if (fdy > -0.65) {
    const ex = fdx * 3.8;
    const ey = -11.5 + fdy * 2.0;

    // Outer hypnotic aura
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const eg = ctx.createRadialGradient(ex, ey, 1.5, ex, ey, chase ? 18 : 12);
    eg.addColorStop(0, chase ? 'rgba(232,121,249,0.82)' : 'rgba(192,132,252,0.52)');
    eg.addColorStop(1, 'rgba(168,85,247,0)');
    ctx.fillStyle = eg;
    ctx.beginPath();
    ctx.arc(ex, ey, chase ? 18 : 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Almond-shaped sinister sclera (NOT a cute round circle!)
    ctx.save();
    ctx.fillStyle = '#e9d5ff';
    ctx.beginPath();
    ctx.moveTo(ex - 7.8, ey);
    ctx.quadraticCurveTo(ex, ey - 6.6, ex + 7.8, ey);
    ctx.quadraticCurveTo(ex, ey + 6.6, ex - 7.8, ey);
    ctx.closePath();
    ctx.fill();
    ctx.clip();

    // Bloodshot purple/crimson capillaries at corners
    ctx.strokeStyle = 'rgba(190,24,93,0.45)';
    ctx.lineWidth = 0.7;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(ex + s * 7.2, ey);
      ctx.lineTo(ex + s * 4.5, ey - 1.5);
      ctx.moveTo(ex + s * 7.2, ey);
      ctx.lineTo(ex + s * 4.8, ey + 1.6);
      ctx.stroke();
    }

    // Concentric radiant hypnotic iris
    const ix = ex + fdx * 1.1;
    const iy = ey + fdy * 0.6;
    const irisR = chase ? 4.8 : 4.1;
    const irisGrad = ctx.createRadialGradient(ix, iy, 0.8, ix, iy, irisR);
    irisGrad.addColorStop(0, '#fdf4ff');
    irisGrad.addColorStop(0.35, '#e879f9');
    irisGrad.addColorStop(0.75, '#7e22ce');
    irisGrad.addColorStop(1, '#2e1065');
    ctx.fillStyle = irisGrad;
    ctx.beginPath();
    ctx.arc(ix, iy, irisR, 0, Math.PI * 2);
    ctx.fill();

    // Razor vertical predatory slit pupil
    ctx.fillStyle = '#07020d';
    ctx.beginPath();
    ctx.ellipse(ix + fdx * 0.4, iy, chase ? 0.95 : 1.4, 3.9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Wet specular catchlight
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ix - 1.8, iy - 1.6, 1.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Dark eyelid rim
    ctx.strokeStyle = '#3b0764';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(ex - 7.8, ey);
    ctx.quadraticCurveTo(ex, ey - 6.6, ex + 7.8, ey);
    ctx.quadraticCurveTo(ex, ey + 6.6, ex - 7.8, ey);
    ctx.stroke();
  }

  for (const o of orbiters) if (o.z >= 0) drawOrbiter(o);
  ctx.restore();
}

function drawHusk(ctx, m, time) {
  const yaw = Number.isFinite(m.renderVisualAngle)
    ? m.renderVisualAngle
    : Number.isFinite(m.visualAngle)
      ? m.visualAngle
      : m.renderAngle ?? m.angle ?? 0;
  const frozen = Boolean(m.frozen || m.stunTimer > 0);
  const waking = m.wakeTimer > 0;
  const phase = frozen ? 0 : time * 15.5 + m.x * 0.04;
  const stride = frozen ? 0 : 0.56;
  const S = 18.8;
  const P = (lx, ly, lz) => project3D(lx, ly, lz, yaw, S);

  // Aged weathered stone marble palette (never flat marshmallow white!)
  const stone = frozen ? '#94a3b8' : '#b2bcc8';
  const drapeStone = frozen ? '#7a8899' : '#94a0ae';
  const darkCrack = '#0f172a';
  const hipY = 0.92;
  const chestY = 1.58;
  const headY = 2.02;
  const parts = [];

  // Chiseled statue legs with stone tunic/drapery skirt folds
  for (const side of [-1, 1]) {
    const lp = phase + (side < 0 ? 0 : Math.PI);
    const sw = Math.sin(lp) * stride;
    const lift = frozen ? 0 : Math.max(0, Math.cos(lp)) * 0.16;
    const pHip = P(side * 0.18, hipY, 0);
    const pKnee = P(side * 0.19, hipY * 0.5 + lift * 0.4, sw * 0.5 + (frozen ? 0.04 : 0.16));
    const pFoot = P(side * 0.18, 0.05 + lift, sw * 0.9);
    parts.push({
      z: (pHip.z + pKnee.z + pFoot.z) / 3,
      draw: () => {
        drawTaperedLimb(ctx, [pHip, pKnee, pFoot], [4.2, 3.2, 2.3], stone, 'marble');
        // Vertical chisel fracture on shin
        ctx.strokeStyle = 'rgba(15,23,42,0.55)';
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.moveTo(pKnee.x, pKnee.y - 1);
        ctx.lineTo(pFoot.x + side * 0.8, pFoot.y - 2);
        ctx.stroke();
      },
    });
  }

  // Sculpted classical torso + draped stone mantle folds + deep jagged fractures
  const pPel = P(0, hipY, 0);
  const pCh = P(0, chestY, frozen ? 0.05 : 0.26);
  parts.push({
    z: (pPel.z + pCh.z) * 0.5,
    draw: () => {
      drawTaperedLimb(ctx, [pPel, pCh], [5.8, 8.0], stone, 'marble');
      // Draped pleated classical statue sash across chest & hips
      const midX = (pPel.x + pCh.x) * 0.5;
      const midY = (pPel.y + pCh.y) * 0.5;
      drawShadedRoundedBox(ctx, midX, midY + 1.5, 13.6, 12.2, 3.0, drapeStone, 'marble');
      // Chiseled pleat shadow ridges
      ctx.strokeStyle = 'rgba(15,23,42,0.48)';
      ctx.lineWidth = 1.0;
      for (const ox of [-4.2, -1.2, 2.0, 4.5]) {
        ctx.beginPath();
        ctx.moveTo(midX + ox, midY - 4.5);
        ctx.lineTo(midX + ox * 0.75, midY + 7.2);
        ctx.stroke();
      }
      // Deep jagged diagonal crack across statue chest
      ctx.strokeStyle = darkCrack;
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      ctx.moveTo(pCh.x - 5.0, pCh.y - 3.5);
      ctx.lineTo(pCh.x - 1.2, pCh.y + 0.5);
      ctx.lineTo(pCh.x + 2.2, pCh.y + 2.0);
      ctx.lineTo(pCh.x - 0.5, pCh.y + 7.5);
      ctx.stroke();
      // Secondary moss/soot stain in crevice
      ctx.strokeStyle = 'rgba(30,41,59,0.5)';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(pCh.x - 4.5, pCh.y - 3.0);
      ctx.lineTo(pCh.x + 1.8, pCh.y + 1.8);
      ctx.stroke();
    },
  });

  // Arms: frozen covers weeping face, hunting lunges outward with spread skeletal stone claws!
  for (const side of [-1, 1]) {
    const pSh = P(side * 0.38, chestY + 0.04, frozen ? 0.05 : 0.24);
    const pEl = frozen
      ? P(side * 0.34, chestY - 0.02, 0.32)
      : P(side * 0.42, chestY - 0.04, 0.58 + Math.sin(phase + side) * 0.12);
    const pHand = frozen
      ? P(side * 0.16, headY - 0.06, 0.36)
      : P(side * 0.30, chestY + 0.08, 1.06 + Math.cos(phase + side) * 0.14);
    const pFing = P(side * 0.30, chestY + 0.06, 1.28 + Math.cos(phase + side) * 0.14);
    parts.push({
      z: (pSh.z + pEl.z + pHand.z) / 3 + 0.06,
      draw: () => {
        drawTaperedLimb(ctx, [pSh, pEl, pHand], [3.5, 2.7, 2.0], stone, 'marble');
        if (!frozen) {
          // Spread jagged stone fingers clawing forward
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = 1.6;
          for (const f of [-2.4, 0, 2.4]) {
            ctx.beginPath();
            ctx.moveTo(pHand.x, pHand.y);
            ctx.lineTo(pFing.x + f, pFing.y + Math.abs(f) * 0.35);
            ctx.stroke();
          }
          ctx.strokeStyle = stone;
          ctx.lineWidth = 0.8;
          for (const f of [-2.4, 0, 2.4]) {
            ctx.beginPath();
            ctx.moveTo(pHand.x, pHand.y);
            ctx.lineTo(pFing.x + f, pFing.y + Math.abs(f) * 0.35);
            ctx.stroke();
          }
        }
      },
    });
  }

  // Chiseled cracked marble weeping angel head
  const headTilt = waking ? Math.sin(time * 48) * 0.34 : frozen ? 0.14 : -0.22;
  const pHead = P(0, headY, frozen ? 0.06 : 0.32);
  const fdx = Math.cos(yaw);
  const fdy = Math.sin(yaw);
  parts.push({
    z: pHead.z + 0.12,
    draw: () => {
      // Sculpted stone hair/laurel crown behind brow
      drawShadedEllipse(ctx, pHead.x - fdx * 1.4, pHead.y - 2.6, 7.6, 5.8, drapeStone, headTilt, 'marble');
      // Angular chiseled stone skull/face
      drawShadedEllipse(ctx, pHead.x, pHead.y, 6.8, 8.2, stone, headTilt, 'marble');

      // Deep brow fracture across forehead
      ctx.strokeStyle = darkCrack;
      ctx.lineWidth = 1.15;
      ctx.beginPath();
      ctx.moveTo(pHead.x - 4.5, pHead.y - 5.2);
      ctx.lineTo(pHead.x - 1.2, pHead.y - 2.2);
      ctx.lineTo(pHead.x + 1.5, pHead.y - 1.0);
      ctx.stroke();

      if (fdy > -0.45) {
        const fx = pHead.x + fdx * 2.9;
        const fy = pHead.y + 0.6;
        // Sunken dark hollowed eye sockets
        ctx.fillStyle = '#070a12';
        ctx.beginPath();
        ctx.ellipse(fx - 2.2, fy - 1.3, 1.5, 2.2, 0.15, 0, Math.PI * 2);
        ctx.ellipse(fx + 2.2, fy - 1.3, 1.5, 2.2, -0.15, 0, Math.PI * 2);
        ctx.fill();
        // Bleeding dark soot weeping streaks down carved cheeks
        ctx.strokeStyle = 'rgba(15,23,42,0.82)';
        ctx.lineWidth = 1.35;
        ctx.beginPath();
        ctx.moveTo(fx - 2.2, fy + 0.7);
        ctx.lineTo(fx - 2.8, fy + 5.6);
        ctx.moveTo(fx + 2.2, fy + 0.7);
        ctx.lineTo(fx + 2.8, fy + 5.6);
        ctx.stroke();
        // Chiseled nose bridge shadow
        ctx.strokeStyle = 'rgba(51,65,85,0.65)';
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.moveTo(fx, fy - 1.2);
        ctx.lineTo(fx, fy + 1.2);
        ctx.stroke();
        // Stretched hollow agonized stone scream
        ctx.fillStyle = '#070a12';
        ctx.beginPath();
        ctx.ellipse(fx, fy + 3.6, 2.0, frozen ? 1.4 : 3.2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Cold cyan petrification rim when frozen by flashlight
      if (frozen) {
        ctx.strokeStyle = 'rgba(56,189,248,0.72)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.ellipse(pHead.x, pHead.y, 8.0, 9.2, headTilt, 0, Math.PI * 2);
        ctx.stroke();
      }
    },
  });

  parts.sort((a, b) => a.z - b.z);
  for (let i = 0; i < parts.length; i++) parts[i].draw();
}

function drawLurker(ctx, m, time) {
  const yaw = Number.isFinite(m.renderVisualAngle)
    ? m.renderVisualAngle
    : Number.isFinite(m.visualAngle)
      ? m.visualAngle
      : m.renderAngle ?? m.angle ?? 0;

  // Disguised state: deceptive industrial salvage pod with subtle living pulse tell
  if (m.disguised) {
    const breath = 1 + Math.sin(time * 2.8 + m.x) * 0.045;
    ctx.save();
    ctx.translate(0, -10);
    ctx.scale(breath, 2 - breath);
    drawShadedEllipse(ctx, 0, 0, 12.8, 9.4, '#3d2b18', 0, 'metal');
    // Armored lid rim & seam line
    ctx.strokeStyle = '#140c06';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, -1.5, 9.8, 6.0, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, -1.5, 8.2, 4.8, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Side industrial clasp latches + rivets
    for (const side of [-1, 1]) {
      drawShadedRoundedBox(ctx, side * 9.5, -0.5, 3.6, 5.2, 1.1, '#52525b', 'metal');
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.beginPath();
      ctx.arc(side * 5.2, 4.2, 1.0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Subtle glowing amber tell-slit (peeking eye inside crate)
    const glint = 0.45 + 0.55 * Math.sin(time * 4.5 + m.y);
    ctx.fillStyle = '#090603';
    ctx.beginPath();
    ctx.ellipse(0, -1.5, 4.2, 1.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(251,191,36,${glint})`;
    ctx.beginPath();
    ctx.arc(0, -1.5, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  // Unfolded Ambush Arachnid: 8 IK-scuttling chitin legs + segmented carapace + snapping mandibles
  const phase = time * 16 + m.x * 0.05;
  const S = 18.2;
  const P = (lx, ly, lz) => project3D(lx, ly, lz, yaw, S);
  const chitin = '#2a1d13';
  const amber = '#f59e0b';
  const bodyY = 0.62 + Math.sin(phase * 0.5) * 0.06;
  const parts = [];

  // 8 individually articulated alternating tetrapod spider legs with joint spurs
  const legDefs = [
    { zOff: 0.42, spread: 1.08, pOff: 0 },
    { zOff: 0.16, spread: 1.28, pOff: Math.PI },
    { zOff: -0.14, spread: 1.25, pOff: 0.4 },
    { zOff: -0.44, spread: 1.04, pOff: Math.PI + 0.4 },
  ];
  for (const side of [-1, 1]) {
    legDefs.forEach((ld, idx) => {
      const lp = phase + ld.pOff + (side < 0 ? 0 : Math.PI);
      const sw = Math.sin(lp) * 0.28;
      const lift = Math.max(0, Math.cos(lp)) * 0.22;
      const pRoot = P(side * 0.34, bodyY, ld.zOff * 0.6);
      const pKnee = P(side * (ld.spread * 0.72), bodyY + 0.54 + lift * 0.5, ld.zOff + sw * 0.5);
      const pTip = P(side * ld.spread, 0.03 + lift, ld.zOff * 1.1 + sw);
      parts.push({
        z: (pRoot.z + pKnee.z + pTip.z) / 3 + (idx === 0 ? 0.05 : 0),
        draw: () => {
          drawTaperedLimb(ctx, [pRoot, pKnee, pTip], [3.0, 2.2, 1.1], chitin, 'chitin');
          // Amber joint band & razor chitin knee spur
          ctx.fillStyle = amber;
          ctx.beginPath();
          ctx.arc(pKnee.x, pKnee.y, 1.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#78350f';
          ctx.lineWidth = 1.0;
          ctx.beginPath();
          ctx.moveTo(pKnee.x, pKnee.y);
          ctx.lineTo(pKnee.x + side * 2.4, pKnee.y - 3.4);
          ctx.stroke();
        },
      });
    });
  }

  // Bulbous segmented armored abdomen with glowing bio-amber hazard chevrons
  const pAbd = P(0, bodyY + 0.24, -0.48);
  parts.push({
    z: pAbd.z - 0.04,
    draw: () => {
      drawShadedEllipse(ctx, pAbd.x, pAbd.y, 10.8, 8.9, '#342213', 0, 'chitin');
      // Segmented chitin armor plates
      ctx.strokeStyle = 'rgba(10,6,2,0.65)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(pAbd.x, pAbd.y - 2, 8.2, 0.3, Math.PI - 0.3);
      ctx.stroke();
      // Glowing bio-amber hourglass mark
      ctx.fillStyle = amber;
      ctx.beginPath();
      ctx.moveTo(pAbd.x, pAbd.y - 4.6);
      ctx.lineTo(pAbd.x + 3.8, pAbd.y);
      ctx.lineTo(pAbd.x, pAbd.y + 4.6);
      ctx.lineTo(pAbd.x - 3.8, pAbd.y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(pAbd.x, pAbd.y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    },
  });

  // Armored cephalothorax, spider eye cluster & snapping venomous mandibles
  const pHead = P(0, bodyY + 0.08, 0.36);
  const fdx = Math.cos(yaw);
  const fdy = Math.sin(yaw);
  parts.push({
    z: pHead.z + 0.1,
    draw: () => {
      drawShadedEllipse(ctx, pHead.x, pHead.y, 7.4, 6.2, '#22170e', 0, 'chitin');
      // Snapping curved pincer mandibles
      const snap = Math.sin(time * 22) * 0.24;
      for (const side of [-1, 1]) {
        const pM1 = P(side * 0.24, bodyY, 0.58);
        const pM2 = P(side * (0.14 + snap * 0.42), bodyY - 0.06, 1.0);
        drawTaperedLimb(ctx, [pM1, pM2], [2.3, 1.0], '#d97706', 'metal');
        // Venomous glowing fang tip
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(pM2.x, pM2.y, 1.0, 0, Math.PI * 2);
        ctx.fill();
      }
      // 6 glowing golden arachnid eyes
      if (fdy > -0.55) {
        const ex = pHead.x + fdx * 3.2;
        const ey = pHead.y - 1.2;
        ctx.fillStyle = '#fde047';
        for (const [ox, oy, r] of [
          [-2.8, -0.4, 1.4],
          [2.8, -0.4, 1.4],
          [-1.0, -2.0, 1.15],
          [1.0, -2.0, 1.15],
          [-3.8, -1.8, 0.85],
          [3.8, -1.8, 0.85],
        ]) {
          ctx.beginPath();
          ctx.arc(ex + ox, ey + oy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },
  });

  parts.sort((a, b) => a.z - b.z);
  for (let i = 0; i < parts.length; i++) parts[i].draw();
}

function drawWarden(ctx, m, time) {
  const yaw = Number.isFinite(m.renderVisualAngle)
    ? m.renderVisualAngle
    : Number.isFinite(m.visualAngle)
      ? m.visualAngle
      : m.renderAngle ?? m.angle ?? 0;
  const chase = m.state === 'CHASE' || m.bashing;
  const phase = time * (chase ? 9.5 : 4.6) + m.x * 0.02;
  const stride = chase ? 0.48 : 0.28;
  const stomp = Math.abs(Math.sin(phase)) * (chase ? 0.14 : 0.06);
  const lean = chase ? 0.22 : 0.06;
  const S = 23.0; // Towering Boss Scale
  const P = (lx, ly, lz) => project3D(lx, ly, lz, yaw, S);

  const armor = '#262c38';
  const darkIron = '#151820';
  const furnace = '#f43f5e';
  const hazard = '#eab308';
  const hipY = 0.96 + stomp;
  const chestY = hipY + 0.72;
  const headY = chestY + 0.44;
  const fdx = Math.cos(yaw);
  const fdy = Math.sin(yaw);
  const parts = [];

  // Heavy hydraulic piston exo-legs
  for (const side of [-1, 1]) {
    const lp = phase + (side < 0 ? 0 : Math.PI);
    const sw = Math.sin(lp) * stride;
    const lift = Math.max(0, Math.cos(lp)) * (chase ? 0.18 : 0.1);
    const pHip = P(side * 0.28, hipY, 0);
    const pKnee = P(side * 0.30, hipY * 0.5 + lift * 0.4, sw * 0.5 + 0.14);
    const pBoot = P(side * 0.30, 0.08 + lift, sw * 0.85);
    parts.push({
      z: (pHip.z + pKnee.z + pBoot.z) / 3,
      draw: () => {
        drawTaperedLimb(ctx, [pHip, pKnee, pBoot], [6.6, 5.8, 5.4], darkIron, 'metal');
        // Hydraulic chrome piston strut
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(pHip.x + side * 2, pHip.y);
        ctx.lineTo(pKnee.x + side * 2.5, pKnee.y);
        ctx.stroke();
        drawShadedRoundedBox(ctx, pKnee.x, pKnee.y, 7.8, 5.8, 1.8, armor, 'metal');
      },
    });
  }

  // Twin rear furnace exhaust stacks with heat vents
  const pBack = P(0, chestY + 0.1, -0.44 + lean * 0.4);
  parts.push({
    z: pBack.z - 0.1,
    draw: () => {
      for (const side of [-1, 1]) {
        const st = P(side * 0.25, chestY + 0.18, -0.42 + lean * 0.4);
        drawShadedRoundedBox(ctx, st.x, st.y, 6.0, 16.5, 2, darkIron, 'metal');
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.1;
        ctx.strokeRect(st.x - 2.4, st.y - 5, 4.8, 3);
        // Glowing furnace vent tip
        const glow = 0.55 + 0.45 * Math.sin(time * 9 + side);
        ctx.fillStyle = `rgba(244,63,94,${glow})`;
        ctx.beginPath();
        ctx.arc(st.x, st.y - 8.0, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    },
  });

  // Colossal riveted chest chassis + recessed glowing blast-furnace core
  const pPel = P(0, hipY + 0.05, 0);
  const pCh = P(0, chestY, lean);
  parts.push({
    z: (pPel.z + pCh.z) * 0.5,
    draw: () => {
      const cy = (pPel.y + pCh.y) * 0.5;
      drawShadedRoundedBox(ctx, pCh.x, cy, 25.0, 22.0, 5.0, armor, 'metal');
      // Battle-scarred diagonal weld seam & rivets
      ctx.strokeStyle = 'rgba(226,232,240,0.22)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(pCh.x - 10, cy - 6);
      ctx.lineTo(pCh.x - 4, cy - 1);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      for (const [rx, ry] of [[-9.5, -7.5], [9.5, -7.5], [-9.5, 7.5], [9.5, 7.5], [0, -8.5]]) {
        ctx.beginPath();
        ctx.arc(pCh.x + rx, cy + ry, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
      // Glowing blast-furnace chest grille
      if (fdy > -0.5) {
        const fx = pCh.x + fdx * 4.6;
        const fy = cy + 1;
        const fPulse = 0.72 + 0.28 * Math.sin(time * (chase ? 14 : 6));
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const fg = ctx.createRadialGradient(fx, fy, 1, fx, fy, 13);
        fg.addColorStop(0, `rgba(251,113,133,${0.8 * fPulse})`);
        fg.addColorStop(1, 'rgba(244,63,94,0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(fx, fy, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.fillStyle = '#120407';
        ctx.fillRect(fx - 6.0, fy - 4.6, 12, 9.2);
        ctx.fillStyle = furnace;
        for (let bar = -3.0; bar <= 3.0; bar += 3.0) {
          ctx.fillRect(fx - 4.8, fy + bar - 0.85, 9.6, 1.65);
        }
        ctx.fillStyle = '#ffe4e6';
        ctx.fillRect(fx - 2.6, fy - 0.5, 5.2, 1.0);
      }
    },
  });

  // Massive chevron hazard pauldrons & clawed hydraulic crusher gauntlets
  for (const side of [-1, 1]) {
    const ap = phase + (side < 0 ? Math.PI : 0);
    const armSw = Math.sin(ap) * stride * 0.9;
    const slam = m.bashing ? Math.sin(time * 18) * 0.5 : 0;
    const reach = chase ? 0.54 : 0.14;
    const pSh = P(side * 0.58, chestY + 0.12, lean);
    const pEl = P(side * 0.66, chestY - 0.24 + slam * 0.4, lean + armSw * 0.45 + reach * 0.4);
    const pFist = P(side * 0.56, chestY - 0.44 + (chase ? 0.2 : 0) + slam, lean + armSw + reach);
    parts.push({
      z: (pSh.z + pEl.z + pFist.z) / 3 + 0.08,
      draw: () => {
        // Colossal riveted pauldron with black/yellow hazard chevron band
        drawShadedRoundedBox(ctx, pSh.x, pSh.y - 1, 12.6, 9.2, 2.8, '#2d3442', 'metal');
        ctx.fillStyle = hazard;
        ctx.fillRect(pSh.x - 4.8, pSh.y - 4.4, 9.6, 2.4);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(pSh.x - 3.2, pSh.y - 4.4, 2.0, 2.4);
        ctx.fillRect(pSh.x + 1.2, pSh.y - 4.4, 2.0, 2.4);

        drawTaperedLimb(ctx, [pSh, pEl, pFist], [5.8, 5.2, 5.6], darkIron, 'metal');
        // Glowing heated crusher gauntlet knuckles & steel prongs
        drawShadedRoundedBox(ctx, pFist.x, pFist.y, 9.6, 8.6, 2.4, '#33121a', 'metal');
        ctx.fillStyle = chase ? '#fb7185' : '#e11d48';
        ctx.fillRect(pFist.x - 3.5, pFist.y - 1.3, 7.0, 2.6);
        ctx.fillStyle = '#94a3b8';
        for (const ox of [-3.2, 0, 3.2]) {
          ctx.fillRect(pFist.x + ox - 0.7, pFist.y + 3.4, 1.4, 2.4);
        }
      },
    });
  }

  // Heavy welded juggernaut helmet + angled steel faceplate + searing furnace visor
  const pHead = P(0, headY, lean * 1.15);
  parts.push({
    z: pHead.z + 0.14,
    draw: () => {
      drawShadedRoundedBox(ctx, pHead.x, pHead.y, 13.6, 14.0, 3.6, '#2a303c', 'metal');
      // Helmet crest rib
      ctx.fillStyle = '#3f4859';
      ctx.fillRect(pHead.x - 2.0, pHead.y - 7.0, 4.0, 5.0);
      if (fdy > -0.55) {
        const vx = pHead.x + fdx * 4.2;
        const vy = pHead.y - 0.8;
        ctx.fillStyle = '#090406';
        ctx.fillRect(vx - 5.4, vy - 2.3, 10.8, 4.6);
        // Searing crimson visor glow
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const vg = ctx.createRadialGradient(vx, vy, 1, vx, vy, chase ? 13.5 : 9.5);
        vg.addColorStop(0, 'rgba(251,113,133,0.92)');
        vg.addColorStop(1, 'rgba(244,63,94,0)');
        ctx.fillStyle = vg;
        ctx.beginPath();
        ctx.arc(vx, vy, chase ? 13.5 : 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        ctx.fillStyle = '#f43f5e';
        ctx.fillRect(vx - 4.5, vy - 0.95, 9.0, 1.95);
        ctx.fillStyle = '#ffe4e6';
        ctx.fillRect(vx - 2.4, vy - 0.5, 4.8, 0.9);
      }
    },
  });

  parts.sort((a, b) => a.z - b.z);
  for (let i = 0; i < parts.length; i++) parts[i].draw();
}

export function drawArticulatedMonster(ctx, m, time) {
  if (m.type === 'stalker') {
    drawStalker(ctx, m, time);
  } else if (m.type === 'watcher') {
    drawWatcher(ctx, m, time);
  } else if (m.type === 'husk') {
    drawHusk(ctx, m, time);
  } else if (m.type === 'lurker') {
    drawLurker(ctx, m, time);
  } else if (m.type === 'warden') {
    drawWarden(ctx, m, time);
  }
}
