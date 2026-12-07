export function normalizeAngle(a) {
  let angle = a;
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

function intersectRaySegment(ox, oy, dx, dy, seg) {
  const sx = seg.x2 - seg.x1;
  const sy = seg.y2 - seg.y1;
  const denom = dx * sy - dy * sx;
  if (Math.abs(denom) < 1e-9) return null;

  const qpx = seg.x1 - ox;
  const qpy = seg.y1 - oy;
  const t = (qpx * sy - qpy * sx) / denom;
  if (t < 0) return null;

  const u = (qpx * dy - qpy * dx) / denom;
  if (u < -0.0001 || u > 1.0001) return null;

  return t;
}

function getNearbySegments(ox, oy, maxDist, segments) {
  const r = maxDist + 16;
  const minX = ox - r;
  const maxX = ox + r;
  const minY = oy - r;
  const maxY = oy + r;
  const nearby = [];
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    if (
      Math.max(s.x1, s.x2) < minX ||
      Math.min(s.x1, s.x2) > maxX ||
      Math.max(s.y1, s.y2) < minY ||
      Math.min(s.y1, s.y2) > maxY
    ) {
      continue;
    }
    nearby.push(s);
  }
  return nearby;
}

function castRay(ox, oy, absAngle, maxRange, nearbySegments) {
  const dx = Math.cos(absAngle);
  const dy = Math.sin(absAngle);
  let best = maxRange;

  for (let i = 0; i < nearbySegments.length; i++) {
    const t = intersectRaySegment(ox, oy, dx, dy, nearbySegments[i]);
    if (t !== null && t < best) {
      best = t;
    }
  }

  return {
    x: ox + dx * best,
    y: oy + dy * best,
    dist: best,
  };
}

export function computeFlashlightCone(ox, oy, aimAngle, halfAngle, maxRange, segments) {
  const nearby = getNearbySegments(ox, oy, maxRange + 64, segments);
  const relAngles = [];

  // Even arc rays so the cone edge curves cleanly
  const arcSteps = 18;
  for (let i = 0; i <= arcSteps; i++) {
    const rel = -halfAngle + (2 * halfAngle * i) / arcSteps;
    relAngles.push(rel);
  }

  // Endpoint rays for razor-sharp shadow corners
  const eps = 0.0004;
  for (let i = 0; i < nearby.length; i++) {
    const s = nearby[i];
    const pts = [
      [s.x1, s.y1],
      [s.x2, s.y2],
    ];
    for (let j = 0; j < 2; j++) {
      const px = pts[j][0];
      const py = pts[j][1];
      const d2 = (px - ox) * (px - ox) + (py - oy) * (py - oy);
      if (d2 > (maxRange + 64) * (maxRange + 64)) continue;
      const absA = Math.atan2(py - oy, px - ox);
      const rel = normalizeAngle(absA - aimAngle);
      if (rel >= -halfAngle - 0.01 && rel <= halfAngle + 0.01) {
        if (rel - eps >= -halfAngle) relAngles.push(rel - eps);
        if (rel >= -halfAngle && rel <= halfAngle) relAngles.push(rel);
        if (rel + eps <= halfAngle) relAngles.push(rel + eps);
      }
    }
  }

  relAngles.sort((a, b) => a - b);

  const vertices = [{ x: ox, y: oy }];
  let lastRel = -Infinity;
  for (let i = 0; i < relAngles.length; i++) {
    const rel = relAngles[i];
    if (rel - lastRel < 1e-5) continue;
    lastRel = rel;
    const hit = castRay(ox, oy, aimAngle + rel, maxRange, nearby);
    vertices.push({ x: hit.x, y: hit.y });
  }

  return vertices;
}

export function hasLineOfSight(x1, y1, x2, y2, segments) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-4) return true;
  const ux = dx / dist;
  const uy = dy / dist;
  const nearby = getNearbySegments((x1 + x2) * 0.5, (y1 + y2) * 0.5, dist * 0.6 + 32, segments);

  for (let i = 0; i < nearby.length; i++) {
    const t = intersectRaySegment(x1, y1, ux, uy, nearby[i]);
    if (t !== null && t < dist - 2) {
      return false;
    }
  }
  return true;
}

export function pointInCone(px, py, ox, oy, aimAngle, halfAngle, maxRange, segments) {
  const dx = px - ox;
  const dy = py - oy;
  const dist = Math.hypot(dx, dy);
  if (dist > maxRange) return false;
  if (dist < 14) return true;
  const rel = Math.abs(normalizeAngle(Math.atan2(dy, dx) - aimAngle));
  if (rel > halfAngle) return false;
  return hasLineOfSight(ox, oy, px, py, segments);
}
