export function getPlayerFrame(player, time) {
  const norm = (((player.aimAngle || 0) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const row = Math.round(norm / (Math.PI / 4)) % 8;
  const speed = Math.hypot(player.vx || 0, player.vy || 0);

  let col = 0;
  if (player.hidingLocker || speed < 8) {
    col = player.crouching ? 6 : Math.floor(time * 2.2) % 2;
  } else if (player.crouching) {
    const stepIdx = Math.floor((player.walkPhase / Math.PI) * 2.2) % 2;
    col = 6 + ((stepIdx + 2) % 2);
  } else {
    const stepIdx = Math.floor((player.walkPhase / Math.PI) * 2.4) % 4;
    col = 2 + ((stepIdx + 4) % 4);
  }
  return { col, row };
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
  const ang = Number.isFinite(monster.visualAngle) ? monster.visualAngle : monster.angle || 0;
  const norm = ((ang % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const row = Math.round(norm / (Math.PI / 4)) % 8;

  let col = 0;
  if (monster.type === 'stalker') {
    col =
      monster.state === 'CHASE' || monster.bashing
        ? 3 + (Math.floor(time * 13) % 3)
        : Math.floor(time * 6.5) % 3;
  } else if (monster.type === 'watcher') {
    col =
      monster.state === 'CHASE'
        ? 3 + (Math.floor(time * 9) % 3)
        : Math.floor(time * 4.5) % 3;
  } else if (monster.type === 'husk') {
    if (monster.frozen || monster.stunTimer > 0) col = 0;
    else if (monster.wakeTimer > 0) col = 1;
    else col = 2 + (Math.floor(time * 13) % 4);
  } else if (monster.type === 'lurker') {
    if (monster.disguised) col = Math.floor(time * 2.4) % 2;
    else if (monster.wakeTimer > 0) col = 2;
    else col = 3 + (Math.floor(time * 12) % 3);
  } else if (monster.type === 'warden') {
    col =
      monster.state === 'CHASE' || monster.bashing
        ? 3 + (Math.floor(time * 10) % 3)
        : Math.floor(time * 5) % 3;
  }
  return { col, row };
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
