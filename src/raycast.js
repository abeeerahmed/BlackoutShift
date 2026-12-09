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

const _nearbyScratch = [];
const _relAnglesScratch = [];

function fillNearbySegments(ox, oy, maxDist, segments, out) {
  out.length = 0;
  const r = maxDist + 16;
  const minX = ox - r;
  const maxX = ox + r;
  const minY = oy - r;
  const maxY = oy + r;
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    const sMinX = s.x1 < s.x2 ? s.x1 : s.x2;
    const sMaxX = s.x1 > s.x2 ? s.x1 : s.x2;
    if (sMaxX < minX || sMinX > maxX) continue;
    const sMinY = s.y1 < s.y2 ? s.y1 : s.y2;
    const sMaxY = s.y1 > s.y2 ? s.y1 : s.y2;
    if (sMaxY < minY || sMinY > maxY) continue;
    out.push(s);
  }
  return out;
}

function castRayDist(ox, oy, dx, dy, maxRange, nearbySegments) {
  let best = maxRange;
  for (let i = 0; i < nearbySegments.length; i++) {
    const t = intersectRaySegment(ox, oy, dx, dy, nearbySegments[i]);
    if (t !== null && t < best) {
      best = t;
    }
  }
  return best;
}

export function computeFlashlightCone(ox, oy, aimAngle, halfAngle, maxRange, segments) {
  const nearby = fillNearbySegments(ox, oy, maxRange + 64, segments, _nearbyScratch);
  const relAngles = _relAnglesScratch;
  relAngles.length = 0;

  // Even arc rays so the cone edge curves cleanly
  const arcSteps = 18;
  for (let i = 0; i <= arcSteps; i++) {
    relAngles.push(-halfAngle + (2 * halfAngle * i) / arcSteps);
  }

  // Endpoint rays for razor-sharp shadow corners (zero temporary arrays)
  const eps = 0.0004;
  const maxR2 = (maxRange + 64) * (maxRange + 64);
  const halfPad = halfAngle + 0.01;
  for (let i = 0; i < nearby.length; i++) {
    const s = nearby[i];
    for (let j = 0; j < 2; j++) {
      const px = j === 0 ? s.x1 : s.x2;
      const py = j === 0 ? s.y1 : s.y2;
      const dpx = px - ox;
      const dpy = py - oy;
      if (dpx * dpx + dpy * dpy > maxR2) continue;
      const rel = normalizeAngle(Math.atan2(dpy, dpx) - aimAngle);
      if (rel >= -halfPad && rel <= halfPad) {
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
    const absAngle = aimAngle + rel;
    const dx = Math.cos(absAngle);
    const dy = Math.sin(absAngle);
    const dist = castRayDist(ox, oy, dx, dy, maxRange, nearby);
    vertices.push({ x: ox + dx * dist, y: oy + dy * dist });
  }

  return vertices;
}

export function hasLineOfSight(x1, y1, x2, y2, segments) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist2 = dx * dx + dy * dy;
  if (dist2 < 1e-8) return true;
  const dist = Math.sqrt(dist2);
  const ux = dx / dist;
  const uy = dy / dist;
  const minX = (x1 < x2 ? x1 : x2) - 4;
  const maxX = (x1 > x2 ? x1 : x2) + 4;
  const minY = (y1 < y2 ? y1 : y2) - 4;
  const maxY = (y1 > y2 ? y1 : y2) + 4;
  const limit = dist - 2;

  for (let i = 0; i < segments.length; i++) {
    const s = segments[i];
    const sMinX = s.x1 < s.x2 ? s.x1 : s.x2;
    const sMaxX = s.x1 > s.x2 ? s.x1 : s.x2;
    if (sMaxX < minX || sMinX > maxX) continue;
    const sMinY = s.y1 < s.y2 ? s.y1 : s.y2;
    const sMaxY = s.y1 > s.y2 ? s.y1 : s.y2;
    if (sMaxY < minY || sMinY > maxY) continue;
    const t = intersectRaySegment(x1, y1, ux, uy, s);
    if (t !== null && t < limit) {
      return false;
    }
  }
  return true;
}

export function pointInCone(px, py, ox, oy, aimAngle, halfAngle, maxRange, segments) {
  const dx = px - ox;
  const dy = py - oy;
  const dist2 = dx * dx + dy * dy;
  if (dist2 > maxRange * maxRange) return false;
  if (dist2 < 196) return true;
  const rel = Math.abs(normalizeAngle(Math.atan2(dy, dx) - aimAngle));
  if (rel > halfAngle) return false;
  return hasLineOfSight(ox, oy, px, py, segments);
}
