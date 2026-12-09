export function getPlayerFrame(player, time) {
  const angle = Number.isFinite(player.renderVisualAngle)
    ? player.renderVisualAngle
    : Number.isFinite(player.visualAngle)
      ? player.visualAngle
      : player.renderAngle ?? player.aimAngle ?? 0;
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const speed = Math.hypot(player.vx || 0, player.vy || 0);
  const moving = !player.hidingLocker && speed >= 8;
  const phase = Number.isFinite(player.walkPhase) ? player.walkPhase : 0;

  const flipX = cosA < -0.12;
  const facingBack = !player.crouching && sinA < -0.68 && Math.abs(cosA) < 0.74;

  let row = 0;
  let col = 0;
  if (player.crouching) {
    row = 3;
    if (moving) {
      const idx = Math.floor((phase / Math.PI) * 2.4) % 6;
      col = (idx + 6) % 6;
    } else {
      col = Math.floor(time * 2.2) % 2;
    }
  } else if (facingBack) {
    row = 4;
    if (moving) {
      const idx = Math.floor((phase / Math.PI) * 2.6) % 6;
      col = (idx + 6) % 6;
    } else {
      col = Math.floor(time * 2.4) % 6;
    }
  } else if (!moving) {
    row = 0;
    col = Math.floor(time * 4.2) % 6;
  } else if (player.sprinting) {
    row = 2;
    const idx = Math.floor((phase / Math.PI) * 3.0) % 6;
    col = (idx + 6) % 6;
  } else {
    row = 1;
    const idx = Math.floor((phase / Math.PI) * 2.6) % 6;
    col = (idx + 6) % 6;
  }

  return { col, row, flipX };
}

export function drawSheetCell(
  ctx,
  sheet,
  col,
  row,
  frameSize,
  drawW,
  drawH = drawW,
  anchorX = 0.5,
  anchorY = 0.78
) {
  if (!sheet) return false;
  ctx.drawImage(
    sheet,
    col * frameSize,
    row * frameSize,
    frameSize,
    frameSize,
    -drawW * anchorX,
    -drawH * anchorY,
    drawW,
    drawH
  );
  return true;
}

export function getMonsterFrame(monster, time) {
  const ang = Number.isFinite(monster.renderVisualAngle)
    ? monster.renderVisualAngle
    : Number.isFinite(monster.visualAngle)
      ? monster.visualAngle
      : monster.renderAngle ?? monster.angle ?? 0;
  const cosA = Math.cos(ang);
  const flipX = cosA < -0.12;
  const speed = Math.hypot(monster.vx || 0, monster.vy || 0);
  const moving =
    speed >= 6 ||
    monster.state === 'PATROL' ||
    monster.state === 'INVESTIGATE' ||
    monster.state === 'SEARCH';

  if (monster.type === 'stalker') {
    if (monster.bashing) {
      return { row: 3, col: Math.floor(time * 12) % 6, flipX };
    }
    if (monster.stunTimer > 0) {
      return { row: 4, col: Math.floor(time * 5) % 6, flipX };
    }
    if (monster.state === 'CHASE') {
      return { row: 2, col: Math.floor(time * 12) % 6, flipX };
    }
    if (moving) {
      return { row: 1, col: Math.floor(time * 7.5) % 6, flipX };
    }
    return { row: 0, col: Math.floor(time * 4.5) % 6, flipX };
  }

  if (monster.type === 'husk') {
    if (monster.frozen) {
      return { row: 0, col: 0, flipX };
    }
    if (monster.wakeTimer > 0 || monster.stunTimer > 0) {
      return { row: 4, col: Math.floor(time * 8) % 6, flipX };
    }
    if (monster.bashing) {
      return { row: 3, col: Math.floor(time * 12) % 6, flipX };
    }
    if (monster.state === 'CHASE') {
      return { row: 2, col: Math.floor(time * 13) % 6, flipX };
    }
    return { row: 1, col: Math.floor(time * 7.5) % 6, flipX };
  }

  if (monster.type === 'lurker') {
    if (monster.disguised) {
      return { row: 0, col: Math.floor(time * 3.2) % 6, flipX: false };
    }
    if (monster.wakeTimer > 0) {
      return { row: 1, col: Math.floor(time * 10) % 6, flipX: false };
    }
    if (monster.stunTimer > 0) {
      return { row: 4, col: Math.floor(time * 6) % 6, flipX };
    }
    if (monster.state === 'CHASE' || monster.bashing) {
      return { row: 3, col: Math.floor(time * 13) % 6, flipX };
    }
    return { row: 2, col: Math.floor(time * 8.5) % 6, flipX };
  }

  if (monster.type === 'warden') {
    if (monster.stunTimer > 0) {
      return { row: 4, col: Math.floor(time * 5) % 3, flipX };
    }
    if (monster.roarTimer > 0.25) {
      return { row: 4, col: 3 + (Math.floor(time * 7) % 3), flipX };
    }
    if (monster.bashing) {
      return { row: 3, col: Math.floor(time * 11) % 6, flipX };
    }
    if (monster.state === 'CHASE') {
      return { row: 2, col: Math.floor(time * 10.5) % 6, flipX };
    }
    if (moving) {
      return { row: 1, col: Math.floor(time * 7) % 6, flipX };
    }
    return { row: 0, col: Math.floor(time * 4.5) % 6, flipX };
  }

  // Fallback (Watcher / legacy 8-dir sheets)
  const norm = ((ang % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const row = Math.round(norm / (Math.PI / 4)) % 8;
  const col =
    monster.state === 'CHASE'
      ? 3 + (Math.floor(time * 9) % 3)
      : Math.floor(time * 4.5) % 3;
  return { col, row, flipX };
}

export function drawSheetFrame(ctx, sheet, frameIdx, frameSize, drawSize) {
  if (!sheet) return false;
  const sx = frameIdx * frameSize;
  ctx.drawImage(
    sheet,
    sx,
    0,
    frameSize,
    frameSize,
    -drawSize * 0.5,
    -drawSize * 0.5,
    drawSize,
    drawSize
  );
  return true;
}
