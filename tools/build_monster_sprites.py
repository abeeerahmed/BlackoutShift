#!/usr/bin/env python3
"""
Slices the 4 user-provided pixel-art monster sprite sheets in public/assets/aistudio/
into clean transparent 768x640 (6 cols x 5 rows x 128x128) game sprite atlases
and 512x512 horror Codex/jumpscare portraits in assets/.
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
  return bytearray(subprocess.check_output(['convert', full, '-depth', '8', 'rgba:-']))


def save_rgba_png(raw_bytes, w, h, rel_out):
  full = os.path.join(ROOT, rel_out)
  proc = subprocess.Popen(
      ['convert', '-size', f'{w}x{h}', '-depth', '8', 'rgba:-', 'PNG32:' + full],
      stdin=subprocess.PIPE,
  )
  proc.communicate(raw_bytes)
  if proc.returncode != 0:
    raise RuntimeError(f'convert failed writing {rel_out}')


def extract_region_rgba(src, rx0, ry0, rx1, ry1, bg_rgb=(0, 0, 0), tol=14, use_alpha=False, alpha_thresh=48):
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
      if buf[i * 4 + 3] < alpha_thresh:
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

  # Strip enclosed pure-black leg/tendril gaps cleanly
  tight = max(4, tol - 6)
  for i in range(rw * rh):
    if bg[i]:
      buf[i * 4 + 3] = 0
    else:
      o = i * 4
      if abs(buf[o] - br) <= tight and abs(buf[o + 1] - bgc) <= tight and abs(buf[o + 2] - bb) <= tight:
        x = i % rw
        y = i // rw
        if 1 <= x < rw - 1 and 1 <= y < rh - 1:
          near_cnt = 0
          for ni in (i - 1, i + 1, i - rw, i + rw):
            no = ni * 4
            if bg[ni] or (
                abs(buf[no] - br) <= tight
                and abs(buf[no + 1] - bgc) <= tight
                and abs(buf[no + 2] - bb) <= tight
            ):
              near_cnt += 1
          if near_cnt >= 3:
            bg[i] = 1
            buf[o + 3] = 0
      else:
        buf[o + 3] = 255

  return buf, bg, rw, rh


def find_sprite_boxes_in_region(bg, rw, rh, min_area=550, merge_x_gap=14, fixed_cols=None):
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

  raw_boxes.sort(key=lambda b: b[0])
  merged = []
  for b in raw_boxes:
    if not merged:
      merged.append(b)
      continue
    prev = merged[-1]
    overlap = min(prev[2], b[2]) - max(prev[0], b[0])
    if overlap >= -merge_x_gap and (overlap > 8 or (b[2] - b[0]) < 48 or (prev[2] - prev[0]) < 48):
      prev[0] = min(prev[0], b[0])
      prev[1] = min(prev[1], b[1])
      prev[2] = max(prev[2], b[2])
      prev[3] = max(prev[3], b[3])
      prev[4] += b[4]
    else:
      merged.append(b)
  return merged


def blit_sprite_into_cell(atlas, cell_col, cell_row, reg_buf, rw, rh, box, target_h, foot_y=118):
  bx0, by0, bx1, by1, _ = box
  sw = max(1, bx1 - bx0 + 1)
  sh = max(1, by1 - by0 + 1)
  scale = min(target_h / sh, (CELL - 8) / sw)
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
  out = list(boxes)
  i = 0
  while len(out) < n:
    out.append(boxes[i % len(boxes)])
    i += 1
  return out


def build_horror_portrait(pbuf, prw, prh, pbox, out_rel, glow_rgb=(110, 18, 28), focus_y=0.0, crop_ratio=0.82):
  """Creates a 512x512 dark atmospheric horror portrait/jumpscare strictly from the isolated portrait box."""
  bx0, by0, bx1, by1, _ = pbox
  bw = bx1 - bx0 + 1
  bh = by1 - by0 + 1
  side = max(int(bw * 1.04), int(bh * crop_ratio))
  cx = (bx0 + bx1) // 2
  px0 = cx - side // 2
  py0 = by0 + int(bh * focus_y) - 8

  out_size = 512
  out = bytearray(out_size * out_size * 4)
  gr, gg, gb = glow_rgb
  for y in range(out_size):
    ny = (y / out_size) - 0.44
    sy = py0 + int(y * side / out_size)
    for x in range(out_size):
      nx = (x / out_size) - 0.5
      d = min(1.0, (nx * nx + ny * ny) ** 0.5 * 1.48)
      inv = (1.0 - d) ** 1.45
      br = int(gr * inv + 6 * (1 - inv))
      bgc = int(gg * inv + 4 * (1 - inv))
      bb = int(gb * inv + 8 * (1 - inv))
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


def build_monster(m_id, src_rel, sheet_out, portrait_out, bg_rgb, tol, use_alpha, alpha_thresh, glow_rgb, portrait_spec, row_specs):
  src = load_rgba(src_rel)
  atlas = bytearray(ATLAS_W * ATLAS_H * 4)

  # Portrait
  px0, py0, px1, py1, crop_ratio, mask_fn = portrait_spec
  pbuf, pbg, prw, prh = extract_region_rgba(src, px0, py0, px1, py1, bg_rgb=bg_rgb, tol=tol, use_alpha=use_alpha, alpha_thresh=alpha_thresh)
  if mask_fn:
    for y in range(prh):
      for x in range(prw):
        if mask_fn(x, y):
          idx = y * prw + x
          pbg[idx] = 1
          pbuf[idx * 4 + 3] = 0
  pboxes = find_sprite_boxes_in_region(pbg, prw, prh, min_area=4000, merge_x_gap=80)
  pbox = max(pboxes, key=lambda b: b[4]) if pboxes else [0, 0, prw - 1, prh - 1, prw * prh]
  build_horror_portrait(pbuf, prw, prh, pbox, portrait_out, glow_rgb=glow_rgb, crop_ratio=crop_ratio)

  summary = []
  for row_idx, key, target_h, foot_y, subregions in row_specs:
    row_frames = []
    for sub in subregions:
      rx0, ry0, rx1, ry1, slice_spec, fixed_cols, want_n = sub
      rbuf, rbg, rw, rh = extract_region_rgba(src, rx0, ry0, rx1, ry1, bg_rgb=bg_rgb, tol=tol, use_alpha=use_alpha, alpha_thresh=alpha_thresh)
      boxes = find_sprite_boxes_in_region(rbg, rw, rh, min_area=450, merge_x_gap=14, fixed_cols=fixed_cols)
      if slice_spec is not None:
        s0, s1 = slice_spec
        boxes = boxes[s0:s1]
      chosen = pick_n_frames(boxes, want_n)
      for b in chosen:
        row_frames.append((rbuf, rw, rh, b))
    for ci, (rbuf, rw, rh, box) in enumerate(row_frames[:COLS]):
      blit_sprite_into_cell(atlas, ci, row_idx, rbuf, rw, rh, box, target_h, foot_y)
    summary.append(f'{key}:{len(row_frames)}')

  save_rgba_png(atlas, ATLAS_W, ATLAS_H, sheet_out)
  print(f'[OK] {m_id:10s} -> {sheet_out} & {portrait_out} ({", ".join(summary)})')


def main():
  # 1. STALKER (true alpha PNG)
  build_monster(
      'stalker',
      'public/assets/aistudio/Stalker_Monster_Pixel_Art_Sprite_Sheet_6f848012.png',
      'assets/stalker_sheet.png',
      'assets/jumpscare_stalker.png',
      bg_rgb=(0, 0, 0),
      tol=0,
      use_alpha=True,
      alpha_thresh=48,
      glow_rgb=(128, 18, 28),
      portrait_spec=(6, 8, 322, 480, 0.72, None),
      row_specs=[
          (0, 'idle',   108, 120, [(340, 14, 1530, 210, None, None, 6)]),
          (1, 'walk',   104, 120, [(335, 224, 1530, 384, None, None, 6)]),
          (2, 'chase',   98, 120, [(265, 392, 1530, 530, None, None, 6)]),
          (3, 'attack', 102, 120, [(8, 534, 1530, 678, None, None, 6)]),
          (4, 'prowl',   86, 120, [(8, 682, 1530, 822, (0, 6), None, 6)]),
      ],
  )

  # 2. HUSK (pure black background)
  build_monster(
      'husk',
      'public/assets/aistudio/Husk__Grim_Pixel_Horror_Sprite_Sheet_292cf143.png',
      'assets/husk_sheet.png',
      'assets/jumpscare_husk.png',
      bg_rgb=(1, 1, 1),
      tol=12,
      use_alpha=False,
      alpha_thresh=48,
      glow_rgb=(105, 16, 32),
      portrait_spec=(8, 8, 372, 628, 0.68, None),
      row_specs=[
          (0, 'frozen', 110, 120, [(395, 18, 1345, 240, (0, 6), None, 6)]),
          (1, 'walk',   106, 120, [(390, 250, 1530, 434, None, None, 6)]),
          (2, 'chase',  102, 120, [(360, 448, 1530, 616, None, None, 6)]),
          (3, 'attack', 104, 120, [(8, 622, 1530, 788, None, None, 6)]),
          (4, 'wake',    76, 120, [(8, 796, 1240, 898, (0, 5), 6, 6)]),
      ],
  )

  # 3. LURKER (Pod Form + Spider Form on pure black background)
  build_monster(
      'lurker',
      'public/assets/aistudio/Lurker_Pod_and_Spider_Forms_6c4f8430.png',
      'assets/lurker_sheet.png',
      'assets/jumpscare_lurker.png',
      bg_rgb=(1, 1, 1),
      tol=12,
      use_alpha=False,
      alpha_thresh=48,
      glow_rgb=(112, 22, 64),
      portrait_spec=(6, 560, 448, 888, 1.0, None),
      row_specs=[
          (0, 'pod',      96, 120, [(408, 28, 1532, 186, None, None, 6)]),
          (1, 'wake',     98, 120, [(395, 204, 1532, 344, None, None, 6)]),
          (2, 'spider',   98, 120, [(458, 526, 1532, 680, None, None, 6)]),
          (3, 'chase',    96, 120, [(462, 680, 1532, 816, None, None, 6)]),
          (4, 'skitter',  88, 120, [(426, 822, 1390, 932, None, None, 6)]),
      ],
  )

  # 4. WARDEN (true alpha PNG; mask out top-left "WARDEN - Boss Monster" text in portrait)
  build_monster(
      'warden',
      'public/assets/aistudio/WARDEN__Eldritch_Boss_Sprite_Atlas_ad456fb8.png',
      'assets/warden_sheet.png',
      'assets/jumpscare_warden.png',
      bg_rgb=(0, 0, 0),
      tol=0,
      use_alpha=True,
      alpha_thresh=90,
      glow_rgb=(135, 16, 48),
      portrait_spec=(6, 4, 535, 675, 0.78, lambda x, y: x < 208 and y < 78),
      row_specs=[
          (0, 'idle',    114, 122, [(546, 44, 1532, 204, None, 6, 6)]),
          (1, 'walk',    110, 122, [(548, 232, 1532, 364, None, 6, 6)]),
          (2, 'chase',   108, 122, [(548, 392, 1532, 512, None, 6, 6)]),
          (3, 'attack',  112, 122, [(512, 538, 1532, 676, None, 6, 6)]),
          (4, 'special', 102, 122, [
              (698, 722, 1126, 826, None, 3, 3),
              (708, 864, 1532, 1004, None, 3, 3),
          ]),
      ],
  )


if __name__ == '__main__':
  main()
