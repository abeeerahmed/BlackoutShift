#!/usr/bin/env python3
"""
Slices the 6 user-provided pixel-art operator sprite sheets in public/assets/aistudio/
into clean transparent 768x640 (6 cols x 5 rows x 128x128) game sprite atlases
and 256x256 tactical portraits in assets/.
"""
import os
import subprocess
from collections import deque

W, H = 1536, 1024
CELL = 128
COLS = 6
ROWS = 5
ATLAS_W = CELL * COLS
ATLAS_H = CELL * ROWS

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load_rgba(rel_path):
  full = os.path.join(ROOT, rel_path)
  raw = bytearray(subprocess.check_output(['convert', full, '-depth', '8', 'rgba:-']))
  return raw


def save_rgba_png(raw_bytes, w, h, rel_out):
  full = os.path.join(ROOT, rel_out)
  proc = subprocess.Popen(
      ['convert', '-size', f'{w}x{h}', '-depth', '8', 'rgba:-', 'PNG32:' + full],
      stdin=subprocess.PIPE,
  )
  proc.communicate(raw_bytes)
  if proc.returncode != 0:
    raise RuntimeError(f'convert failed writing {rel_out}')


def extract_region_rgba(src, rx0, ry0, rx1, ry1, bg_rgb=None, tol=16, use_alpha=False):
  """Crops [rx0..rx1, ry0..ry1) and strips exterior background via border BFS flood-fill."""
  rw = rx1 - rx0
  rh = ry1 - ry0
  buf = bytearray(rw * rh * 4)
  for y in range(rh):
    src_off = ((ry0 + y) * W + rx0) * 4
    dst_off = (y * rw) * 4
    buf[dst_off:dst_off + rw * 4] = src[src_off:src_off + rw * 4]

  bg = bytearray(rw * rh)
  if use_alpha:
    for i in range(rw * rh):
      if buf[i * 4 + 3] < 48:
        bg[i] = 1
        buf[i * 4 + 3] = 0
    return buf, bg, rw, rh

  br, bgc, bb = bg_rgb

  def is_near(idx):
    o = idx * 4
    return (
        abs(buf[o] - br) <= tol
        and abs(buf[o + 1] - bgc) <= tol
        and abs(buf[o + 2] - bb) <= tol
    )

  q = deque()
  for x in range(rw):
    for y in (0, rh - 1):
      idx = y * rw + x
      if not bg[idx] and is_near(idx):
        bg[idx] = 1
        q.append((x, y))
  for y in range(rh):
    for x in (0, rw - 1):
      idx = y * rw + x
      if not bg[idx] and is_near(idx):
        bg[idx] = 1
        q.append((x, y))

  while q:
    x, y = q.popleft()
    for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
      if 0 <= nx < rw and 0 <= ny < rh:
        nidx = ny * rw + nx
        if not bg[nidx] and is_near(nidx):
          bg[nidx] = 1
          q.append((nx, ny))

  # Also remove enclosed background gaps between legs/arms (only pixels matching bg VERY tightly)
  tight = max(5, tol - 6)
  for i in range(rw * rh):
    if bg[i]:
      buf[i * 4 + 3] = 0
    else:
      o = i * 4
      if (
          abs(buf[o] - br) <= tight
          and abs(buf[o + 1] - bgc) <= tight
          and abs(buf[o + 2] - bb) <= tight
      ):
        # Check if surrounded on >= 2 sides by similar bg pixels (tiny leg gap)
        x = i % rw
        y = i // rw
        if 1 <= x < rw - 1 and 1 <= y < rh - 1:
          near_cnt = 0
          for ni in (i - 1, i + 1, i - rw, i + rw):
            no = ni * 4
            if (
                bg[ni]
                or (
                    abs(buf[no] - br) <= tight
                    and abs(buf[no + 1] - bgc) <= tight
                    and abs(buf[no + 2] - bb) <= tight
                )
            ):
              near_cnt += 1
          if near_cnt >= 3:
            bg[i] = 1
            buf[o + 3] = 0
      else:
        buf[o + 3] = 255

  return buf, bg, rw, rh


def find_sprite_boxes_in_region(bg, rw, rh, min_area=550, merge_x_gap=10, fixed_cols=None):
  """Finds connected foreground islands in a region and merges split fragments belonging to the same character."""
  if fixed_cols:
    boxes = []
    col_w = rw / fixed_cols
    for c in range(fixed_cols):
      cx0 = int(round(c * col_w))
      cx1 = int(round((c + 1) * col_w)) - 1
      bx0, by0, bx1, by1, cnt = rw, rh, -1, -1, 0
      for y in range(rh):
        row_off = y * rw
        for x in range(cx0, cx1 + 1):
          if not bg[row_off + x]:
            cnt += 1
            if x < bx0: bx0 = x
            if x > bx1: bx1 = x
            if y < by0: by0 = y
            if y > by1: by1 = y
      if cnt >= min_area and bx1 >= bx0:
        boxes.append([bx0, by0, bx1, by1, cnt])
    return boxes

  vis = bytearray(rw * rh)
  raw_boxes = []
  for y in range(0, rh, 2):
    for x in range(0, rw, 2):
      idx = y * rw + x
      if bg[idx] or vis[idx]:
        continue
      q = deque([(x, y)])
      vis[idx] = 1
      bx0 = bx1 = x
      by0 = by1 = y
      cnt = 0
      while q:
        cx, cy = q.popleft()
        cnt += 1
        if cx < bx0: bx0 = cx
        if cx > bx1: bx1 = cx
        if cy < by0: by0 = cy
        if cy > by1: by1 = cy
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
          if 0 <= nx < rw and 0 <= ny < rh:
            nidx = ny * rw + nx
            if not bg[nidx] and not vis[nidx]:
              vis[nidx] = 1
              q.append((nx, ny))
      if cnt >= min_area:
        raw_boxes.append([bx0, by0, bx1, by1, cnt])

  # Merge vertically-stacked or overlapping x-range fragments (e.g., separated boot/head pixels)
  raw_boxes.sort(key=lambda b: b[0])
  merged = []
  for b in raw_boxes:
    if not merged:
      merged.append(b)
      continue
    prev = merged[-1]
    overlap = min(prev[2], b[2]) - max(prev[0], b[0])
    # Merge if x-ranges substantially overlap (same column sprite split by a 1px dark line)
    if overlap >= -merge_x_gap and (overlap > 12 or (b[2] - b[0]) < 45 or (prev[2] - prev[0]) < 45):
      prev[0] = min(prev[0], b[0])
      prev[1] = min(prev[1], b[1])
      prev[2] = max(prev[2], b[2])
      prev[3] = max(prev[3], b[3])
      prev[4] += b[4]
    else:
      merged.append(b)
  return merged


def blit_sprite_into_cell(atlas, cell_col, cell_row, reg_buf, rw, rh, box, target_h, foot_y=118):
  """Scales sprite box with nearest-neighbor crisp pixel art into (cell_col, cell_row)."""
  bx0, by0, bx1, by1, _ = box
  sw = max(1, bx1 - bx0 + 1)
  sh = max(1, by1 - by0 + 1)
  scale = min(target_h / sh, (CELL - 12) / sw)
  dw = max(1, int(round(sw * scale)))
  dh = max(1, int(round(sh * scale)))
  ox = cell_col * CELL + (CELL - dw) // 2
  oy = cell_row * CELL + (foot_y - dh)

  for dy in range(dh):
    sy = by0 + min(sh - 1, int(dy / scale))
    ay = oy + dy
    if ay < cell_row * CELL or ay >= (cell_row + 1) * CELL:
      continue
    for dx in range(dw):
      sx = bx0 + min(sw - 1, int(dx / scale))
      ax = ox + dx
      if ax < cell_col * CELL or ax >= (cell_col + 1) * CELL:
        continue
      so = (sy * rw + sx) * 4
      if reg_buf[so + 3] < 48:
        continue
      ao = (ay * ATLAS_W + ax) * 4
      atlas[ao:ao + 4] = reg_buf[so:so + 4]


def pick_n_frames(boxes, n=6):
  if not boxes:
    return []
  if len(boxes) == n:
    return boxes
  if len(boxes) > n:
    return [boxes[int(round(i * (len(boxes) - 1) / (n - 1)))] for i in range(n)]
  # Ping-pong / loop pad cleanly when fewer than n frames
  out = list(boxes)
  i = 0
  while len(out) < n:
    out.append(boxes[i % len(boxes)])
    i += 1
  return out


def build_portrait(pbuf, prw, prh, pbox, out_rel):
  """Creates a crisp 256x256 operator bust portrait strictly from the isolated portrait buffer."""
  bx0, by0, bx1, by1, _ = pbox
  bw = bx1 - bx0 + 1
  bh = by1 - by0 + 1
  side = max(bw + 16, int(bh * 0.58))
  cx = (bx0 + bx1) // 2
  px0 = cx - side // 2
  py0 = by0 - 6

  out_size = 256
  out = bytearray(out_size * out_size * 4)
  for y in range(out_size):
    ny = (y / out_size) - 0.42
    sy = py0 + int(y * side / out_size)
    for x in range(out_size):
      nx = (x / out_size) - 0.5
      d = min(1.0, (nx * nx + ny * ny) ** 0.5 * 1.45)
      br = int(34 * (1 - d) + 10 * d)
      bgc = int(42 * (1 - d) + 13 * d)
      bb = int(56 * (1 - d) + 18 * d)
      sx = px0 + int(x * side / out_size)
      o = (y * out_size + x) * 4
      if bx0 <= sx <= bx1 and by0 <= sy <= by1:
        so = (sy * prw + sx) * 4
        sa = pbuf[so + 3] / 255.0
        out[o] = int(pbuf[so] * sa + br * (1 - sa))
        out[o + 1] = int(pbuf[so + 1] * sa + bgc * (1 - sa))
        out[o + 2] = int(pbuf[so + 2] * sa + bb * (1 - sa))
        out[o + 3] = 255
      else:
        out[o] = br
        out[o + 1] = bgc
        out[o + 2] = bb
        out[o + 3] = 255
  save_rgba_png(out, out_size, out_size, out_rel)


def build_standard_operator(op_id, src_rel, sheet_out, portrait_out, bg_rgb, tol, use_alpha, regions):
  src = load_rgba(src_rel)
  atlas = bytearray(ATLAS_W * ATLAS_H * 4)

  # Portrait (strictly masked to portrait region so adjacent idle sprites can never bleed in)
  px0, py0, px1, py1 = regions['portrait']
  pbuf, pbg, prw, prh = extract_region_rgba(src, px0, py0, px1, py1, bg_rgb=bg_rgb, tol=tol, use_alpha=use_alpha)
  pboxes = find_sprite_boxes_in_region(pbg, prw, prh, min_area=5000, merge_x_gap=60)
  pbox = max(pboxes, key=lambda b: b[4]) if pboxes else [0, 0, prw - 1, prh - 1, prw * prh]
  build_portrait(pbuf, prw, prh, pbox, portrait_out)

  row_specs = [
      (0, 'idle', 102, 118),
      (1, 'walk', 100, 118),
      (2, 'run', 96, 118),
      (3, 'crouch', 74, 118),
      (4, 'back', 102, 118),
  ]

  summary = []
  for row_idx, key, target_h, foot_y in row_specs:
    spec = regions[key]
    rx0, ry0, rx1, ry1, slice_spec = spec[:5]
    fixed_cols = spec[5] if len(spec) > 5 else None
    rbuf, rbg, rw, rh = extract_region_rgba(src, rx0, ry0, rx1, ry1, bg_rgb=bg_rgb, tol=tol, use_alpha=use_alpha)
    boxes = find_sprite_boxes_in_region(rbg, rw, rh, min_area=550, merge_x_gap=10, fixed_cols=fixed_cols)
    if slice_spec is not None:
      s0, s1 = slice_spec
      boxes = boxes[s0:s1]
    chosen = pick_n_frames(boxes, COLS)
    for ci, box in enumerate(chosen):
      blit_sprite_into_cell(atlas, ci, row_idx, rbuf, rw, rh, box, target_h, foot_y)
    summary.append(f'{key}:{len(boxes)}->{len(chosen)}')

  save_rgba_png(atlas, ATLAS_W, ATLAS_H, sheet_out)
  print(f'[OK] {op_id:10s} -> {sheet_out} & {portrait_out} ({", ".join(summary)})')


def main():
  # 1. ENGINEER (amber/orange goggles)
  build_standard_operator(
      'engineer',
      'public/assets/aistudio/Pixel_Engineer_Sprite_Atlas_a73815d8.png',
      'assets/player_engineer_sheet.png',
      'assets/portrait_engineer.png',
      bg_rgb=(22, 23, 27),
      tol=15,
      use_alpha=False,
      regions={
          'portrait': (0, 0, 355, 625),
          'idle':     (360, 10, 1530, 235, (0, 6)),
          'walk':     (360, 238, 1530, 440, (0, 8)),
          'run':      (350, 445, 1530, 635, (0, 8)),
          'crouch':   (10, 635, 630, 810, (0, 4)),
          'back':     (900, 812, 1530, 1015, (0, 5)),
      },
  )

  # 2. GHOST / NYX (black & cyan cyber stealth)
  build_standard_operator(
      'ghost',
      'public/assets/aistudio/Nyx_Cyber_Stealth_Sprite_Sheet_f6616cbf.png',
      'assets/player_ghost_sheet.png',
      'assets/portrait_ghost.png',
      bg_rgb=(21, 22, 26),
      tol=15,
      use_alpha=False,
      regions={
          'portrait': (0, 0, 330, 665),
          'idle':     (335, 10, 1300, 250, (0, 6)),
          'walk':     (330, 255, 1530, 465, (0, 8)),
          'run':      (325, 475, 1530, 670, (0, 8)),
          'crouch':   (10, 670, 740, 830, (0, 5)),
          'back':     (1220, 835, 1530, 1020, (0, 3)),
      },
  )

  # 3. SPEC-OPS (black & crimson tactical rig)
  build_standard_operator(
      'specops',
      'public/assets/aistudio/Pixel_Art_SpecOps_Soldier_Sprite_Sheet_974f7680.png',
      'assets/player_specops_sheet.png',
      'assets/portrait_specops.png',
      bg_rgb=(18, 19, 22),
      tol=14,
      use_alpha=False,
      regions={
          'portrait': (0, 0, 335, 665),
          'idle':     (340, 10, 1280, 255, (0, 6)),
          'walk':     (340, 260, 1530, 470, (0, 8)),
          'run':      (335, 475, 1530, 675, (0, 8)),
          'crouch':   (10, 675, 760, 830, (0, 5)),
          'back':     (1200, 830, 1530, 1020, (0, 3)),
      },
  )

  # 4. HAZMAT (yellow biohazard suit)
  build_standard_operator(
      'hazmat',
      'public/assets/aistudio/Hazmat_Operative_Pixel_Sprite_Sheet_2a5f1413.png',
      'assets/player_hazmat_sheet.png',
      'assets/portrait_hazmat.png',
      bg_rgb=(20, 21, 24),
      tol=14,
      use_alpha=False,
      regions={
          'portrait': (0, 0, 325, 665),
          'idle':     (335, 20, 1340, 260, (0, 6)),
          'walk':     (335, 270, 1530, 475, (0, 8)),
          'run':      (320, 495, 1530, 690, (0, 8)),
          'crouch':   (10, 690, 720, 845, (0, 5)),
          'back':     (1180, 845, 1530, 1020, (0, 3)),
      },
  )

  # 5. MEDIC / DR. KIRA (true transparent PNG)
  build_standard_operator(
      'medic',
      'public/assets/aistudio/Dr._Kira_Medic_Sprite_Sheet_8656d253.png',
      'assets/player_medic_sheet.png',
      'assets/portrait_medic.png',
      bg_rgb=(0, 0, 0),
      tol=0,
      use_alpha=True,
      regions={
          'portrait': (0, 0, 305, 600),
          'idle':     (330, 10, 1320, 240, (0, 6)),
          'walk':     (330, 245, 1535, 445, (0, 8)),
          'run':      (305, 455, 1530, 640, (0, 8)),
          'crouch':   (10, 640, 740, 795, (0, 5)),
          'back':     (730, 800, 1215, 1020, (0, 4)),
      },
  )

  # 6. SCAVENGER / VEX (labeled dark panels)
  build_standard_operator(
      'scavenger',
      'public/assets/aistudio/VEX_Scavenger_Pixel_Art_Sprite_Sheet_3da285af.png',
      'assets/player_sheet.png',
      'assets/portrait_scavenger.png',
      bg_rgb=(19, 21, 27),
      tol=13,
      use_alpha=False,
      regions={
          'portrait': (18, 12, 260, 368),
          'idle':     (280, 56, 875, 222, (0, 6)),
          'walk':     (280, 278, 875, 440, (0, 7)),
          'run':      (902, 278, 1515, 440, (0, 6)),
          'crouch':   (26, 514, 582, 624, (0, 5)),
          'back':     (1200, 56, 1515, 222, (0, 3)),
      },
  )


if __name__ == '__main__':
  main()
