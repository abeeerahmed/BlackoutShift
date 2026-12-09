#!/usr/bin/env python3
"""
Builds upgraded pixel-art environment tilesets (floors, biome-specific 2.5D walls,
and upgraded props_sheet.png) directly from the user's attached Bunker, Hospital,
and Subway environment tileset atlases.
"""
import os
import subprocess
from collections import deque

W, H = 1536, 1024
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load_rgba(rel_path):
  full = os.path.join(ROOT, rel_path)
  info = subprocess.check_output(['identify', '-format', '%w %h', full]).decode().strip().split()
  iw, ih = int(info[0]), int(info[1])
  raw = bytearray(subprocess.check_output(['convert', full, '-depth', '8', 'rgba:-']))
  return raw, iw, ih


def save_rgba_png(raw_bytes, w, h, rel_out):
  full = os.path.join(ROOT, rel_out)
  proc = subprocess.Popen(
      ['convert', '-size', f'{w}x{h}', '-depth', '8', 'rgba:-', 'PNG32:' + full],
      stdin=subprocess.PIPE,
  )
  proc.communicate(raw_bytes)
  if proc.returncode != 0:
    raise RuntimeError(f'convert failed writing {rel_out}')


def crop_scale_nearest(src, sw_img, x0, y0, x1, y1, dw, dh, tint=None, darken=1.0):
  rw = max(1, x1 - x0)
  rh = max(1, y1 - y0)
  out = bytearray(dw * dh * 4)
  for y in range(dh):
    sy = y0 + min(rh - 1, int(y * rh / dh))
    for x in range(dw):
      sx = x0 + min(rw - 1, int(x * rw / dw))
      so = (sy * sw_img + sx) * 4
      r, g, b, a = src[so], src[so + 1], src[so + 2], src[so + 3]
      if tint:
        tr, tg, tb, ta = tint
        r = int(r * (1 - ta) + tr * ta)
        g = int(g * (1 - ta) + tg * ta)
        b = int(b * (1 - ta) + tb * ta)
      if darken != 1.0:
        r = max(0, min(255, int(r * darken)))
        g = max(0, min(255, int(g * darken)))
        b = max(0, min(255, int(b * darken)))
      do = (y * dw + x) * 4
      out[do] = r
      out[do + 1] = g
      out[do + 2] = b
      out[do + 3] = a
  return out


def blit(dst, dw_img, src, sw, sh, ox, oy):
  for y in range(sh):
    dy = oy + y
    if dy < 0:
      continue
    for x in range(sw):
      dx = ox + x
      if dx < 0 or dx >= dw_img:
        continue
      so = (y * sw + x) * 4
      if src[so + 3] == 0:
        continue
      do = (dy * dw_img + dx) * 4
      dst[do:do + 4] = src[so:so + 4]


def build_4x4_atlas(src, sw_img, tile_rects_16, out_rel, cell=128, tint=None, darken=1.0, add_wall_bevel=False):
  atlas = bytearray((cell * 4) * (cell * 4) * 4)
  for idx in range(16):
    x0, y0, x1, y1 = tile_rects_16[idx % len(tile_rects_16)]
    tile = crop_scale_nearest(src, sw_img, x0, y0, x1, y1, cell, cell, tint=tint, darken=darken)
    if add_wall_bevel:
      # Subtle structural rim darkening around wall-top cap for clear 2.5D separation from floors
      for y in range(cell):
        for x in range(cell):
          o = (y * cell + x) * 4
          if x < 3 or y < 3 or x >= cell - 3 or y >= cell - 3:
            tile[o] = int(tile[o] * 0.52)
            tile[o + 1] = int(tile[o + 1] * 0.52)
            tile[o + 2] = int(tile[o + 2] * 0.52)
          elif x < 6 or y < 6:
            tile[o] = min(255, int(tile[o] * 1.18 + 8))
            tile[o + 1] = min(255, int(tile[o + 1] * 1.18 + 8))
            tile[o + 2] = min(255, int(tile[o + 2] * 1.18 + 8))
    col = idx % 4
    row = idx // 4
    blit(atlas, cell * 4, tile, cell, cell, col * cell, row * cell)
  save_rgba_png(atlas, cell * 4, cell * 4, out_rel)
  print(f'[OK] 4x4 atlas -> {out_rel}')


def build_wall_front_strip(src, sw_img, panel_rects_4, out_rel, cell_w=128, cell_h=128, tint=None, darken=0.92):
  strip = bytearray((cell_w * 4) * cell_h * 4)
  for idx in range(4):
    x0, y0, x1, y1 = panel_rects_4[idx]
    panel = crop_scale_nearest(src, sw_img, x0, y0, x1, y1, cell_w, cell_h, tint=tint, darken=darken)
    # Darken bottom baseboard edge slightly for crisp floor contact shadow
    for y in range(cell_h - 10, cell_h):
      f = 0.65 - ((y - (cell_h - 10)) / 10.0) * 0.35
      for x in range(cell_w):
        o = (y * cell_w + x) * 4
        panel[o] = int(panel[o] * f)
        panel[o + 1] = int(panel[o + 1] * f)
        panel[o + 2] = int(panel[o + 2] * f)
    blit(strip, cell_w * 4, panel, cell_w, cell_h, idx * cell_w, 0)
  save_rgba_png(strip, cell_w * 4, cell_h, out_rel)
  print(f'[OK] wall front -> {out_rel}')


def extract_transparent_prop(src, sw_img, rx0, ry0, rx1, ry1, bg_tol=14, cell=128, pad=6, rotate_90=False, make_horizontal_door=False):
  rw = rx1 - rx0
  rh = ry1 - ry0
  buf = bytearray(rw * rh * 4)
  for y in range(rh):
    so = ((ry0 + y) * sw_img + rx0) * 4
    do = (y * rw) * 4
    buf[do:do + rw * 4] = src[so:so + rw * 4]

  # Exterior BFS strip of pure black background
  bg = bytearray(rw * rh)
  def is_bg(i):
    o = i * 4
    return buf[o] <= bg_tol and buf[o + 1] <= bg_tol and buf[o + 2] <= bg_tol

  q = deque()
  for x in range(rw):
    for y in (0, rh - 1):
      i = y * rw + x
      if not bg[i] and is_bg(i):
        bg[i] = 1
        q.append((x, y))
  for y in range(rh):
    for x in (0, rw - 1):
      i = y * rw + x
      if not bg[i] and is_bg(i):
        bg[i] = 1
        q.append((x, y))
  while q:
    x, y = q.popleft()
    for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
      if 0 <= nx < rw and 0 <= ny < rh:
        ni = ny * rw + nx
        if not bg[ni] and is_bg(ni):
          bg[ni] = 1
          q.append((nx, ny))

  bx0, by0, bx1, by1 = rw, rh, -1, -1
  for y in range(rh):
    for x in range(rw):
      i = y * rw + x
      if bg[i]:
        buf[i * 4 + 3] = 0
      else:
        buf[i * 4 + 3] = 255
        if x < bx0: bx0 = x
        if x > bx1: bx1 = x
        if y < by0: by0 = y
        if y > by1: by1 = y

  if bx1 < bx0:
    return bytearray(cell * cell * 4)

  bw = bx1 - bx0 + 1
  bh = by1 - by0 + 1

  if make_horizontal_door:
    # Build a crisp horizontal sliding blast door slab from the sampled armored door face
    out = bytearray(cell * cell * 4)
    dw = cell - 8
    dh = 40
    ox = (cell - dw) // 2
    oy = (cell - dh) // 2
    for dy in range(dh):
      sy = by0 + min(bh - 1, int(dy * bh / dh))
      for dx in range(dw):
        sx = bx0 + min(bw - 1, int(dx * bw / dw))
        so = (sy * rw + sx) * 4
        r, g, b = buf[so], buf[so + 1], buf[so + 2]
        # Crisp dark armor frame
        if dx < 3 or dx >= dw - 3 or dy < 3 or dy >= dh - 3:
          r, g, b = 18, 22, 30
        elif dy == 3 or dy == dh - 4:
          r, g, b = 120, 134, 152
        do = ((oy + dy) * cell + (ox + dx)) * 4
        out[do:do + 4] = bytes([r, g, b, 255])
    if rotate_90:
      rot = bytearray(cell * cell * 4)
      for y in range(cell):
        for x in range(cell):
          so = (y * cell + x) * 4
          do = (x * cell + (cell - 1 - y)) * 4
          rot[do:do + 4] = out[so:so + 4]
      return rot
    return out

  scale = min((cell - pad * 2) / bw, (cell - pad * 2) / bh)
  dw = max(1, int(round(bw * scale)))
  dh = max(1, int(round(bh * scale)))
  ox = (cell - dw) // 2
  oy = (cell - dh) // 2
  out = bytearray(cell * cell * 4)
  for dy in range(dh):
    sy = by0 + min(bh - 1, int(dy / scale))
    for dx in range(dw):
      sx = bx0 + min(bw - 1, int(dx / scale))
      so = (sy * rw + sx) * 4
      if buf[so + 3] < 48:
        continue
      do = ((oy + dy) * cell + (ox + dx)) * 4
      out[do:do + 4] = buf[so:so + 4]
  return out


def main():
  bunker, bw, bh = load_rgba('public/assets/aistudio/Bunker_Environment_Tileset_Atlas_dcecb208.png')
  hospital, hw, hh = load_rgba('public/assets/aistudio/Abandoned_Hospital_Tileset_Atlas_0a5d3254.png')
  subway, sw, sh = load_rgba('public/assets/aistudio/Abandoned_Subway_Environment_Tileset_b0ada0d4.png')

  # === 1. BUNKER FLOOR (4x4 = 512x512) & REACTOR FLOOR (Bio-Emerald Industrial Variant) ===
  # Clean bunker floor tiles (inset by 2px so black separator lines never bleed)
  bf_r1 = [
      (16, 320, 108, 406),   # 0: dark steel slab
      (116, 320, 209, 406),  # 1: brushed concrete-steel
      (216, 320, 311, 406),  # 2: diamond metal grate
      (318, 320, 413, 406),  # 3: cross-seam steel plate
      (420, 320, 516, 406),  # 4: reinforced x-brace plate
      (522, 320, 618, 406),  # 5: fine industrial mesh
      (625, 320, 720, 406),  # 6: heavy diamond treadplate
      (727, 320, 823, 406),  # 7: recessed floor drain grate
      (934, 320, 1030, 406), # 8: bolted corner slab
  ]
  bf_r2 = [
      (16, 414, 108, 504),   # 9: clean concrete-steel v2
      (116, 414, 209, 504),  # 10: weathered metal slab
      (318, 414, 413, 504),  # 11: plain smooth bulkhead floor
      (421, 414, 516, 504),  # 12: riveted diagonal plate
      (625, 414, 721, 504),  # 13: dark treadplate v2
  ]
  bunker_floor_16 = [
      bf_r1[0], bf_r1[1], bf_r1[3], bf_r1[6],
      bf_r2[0], bf_r1[4], bf_r2[1], bf_r1[8],
      bf_r1[3], bf_r1[7], bf_r1[0], bf_r2[3],
      bf_r2[2], bf_r1[5], bf_r1[1], bf_r2[4],
  ]
  build_4x4_atlas(bunker, bw, bunker_floor_16, 'assets/floor_bunker.png', cell=128, darken=0.86)
  build_4x4_atlas(
      bunker, bw, bunker_floor_16, 'assets/floor_reactor.png', cell=128,
      tint=(22, 128, 102, 0.30), darken=0.82,
  )

  # === 2. HOSPITAL FLOOR (4x4 = 512x512) ===
  hf_r1 = [
      (18, 276, 88, 342),    # 0: worn clinical tile
      (93, 276, 160, 342),   # 1: clean pale clinical tile
      (166, 276, 230, 342),  # 2: faint blood-flecked clinical tile
      (236, 276, 297, 342),  # 3: blood-spattered tile
      (302, 276, 365, 342),  # 4: clean gridded tile
      (370, 276, 435, 342),  # 5: scratched clinical tile
      (440, 276, 503, 342),  # 6: cracked sterile slab
      (508, 276, 571, 342),  # 7: recessed hospital floor drain grate
      (577, 276, 642, 342),  # 8: clean light clinical slab
      (648, 276, 715, 342),  # 9: aged ward slab
      (722, 276, 792, 342),  # 10: clean grid concrete
  ]
  hf_r2 = [
      (18, 348, 88, 418),    # 0: darkened sterile tile
      (93, 348, 160, 418),   # 1: clean blue-tinted tile
      (166, 348, 230, 418),  # 2: blue clinical tile
      (302, 348, 365, 418),  # 3: subtle stain clinical tile
      (370, 348, 435, 418),  # 4: dark mesh drain tile
      (440, 348, 503, 418),  # 5: clean white-gray clinical tile
      (577, 348, 642, 418),  # 6: clean ward tile
      (722, 348, 792, 418),  # 7: pale gray hospital tile
  ]
  hospital_floor_16 = [
      hf_r1[1], hf_r1[4], hf_r1[8], hf_r2[1],
      hf_r1[5], hf_r2[5], hf_r1[0], hf_r1[9],
      hf_r1[10], hf_r1[7], hf_r1[2], hf_r2[6],
      hf_r2[2], hf_r1[6], hf_r2[7], hf_r2[0],
  ]
  build_4x4_atlas(hospital, hw, hospital_floor_16, 'assets/floor_hospital.png', cell=128, darken=0.80)

  # === 3. SUBWAY FLOOR (4x4 = 512x512) ===
  sf = [
      (18, 312, 64, 382),    # 0: concrete platform slab A
      (68, 312, 114, 382),   # 1: concrete platform slab B
      (118, 312, 163, 382),  # 2: weathered stone slab
      (217, 312, 265, 382),  # 3: dark concrete slab
      (270, 312, 323, 382),  # 4: dark checkered subway tile
      (324, 312, 376, 382),  # 5: bright checkered subway tile
      (382, 312, 445, 382),  # 6: cracked station slab
      (451, 312, 515, 382),  # 7: riveted steel station plate
      (523, 312, 610, 382),  # 8: diamond subway storm grate
      (18, 388, 64, 459),    # 9: lower concrete slab A
      (68, 388, 114, 459),   # 10: lower concrete slab B
      (118, 388, 163, 459),  # 11: lower worn tile
      (217, 388, 265, 459),  # 12: dark slate tile
      (270, 388, 323, 459),  # 13: aged slate tile
      (382, 388, 445, 459),  # 14: smooth station stone
      (451, 388, 515, 459),  # 15: bolted metal deck
  ]
  subway_floor_16 = [
      sf[0], sf[1], sf[4], sf[6],
      sf[9], sf[12], sf[5], sf[14],
      sf[2], sf[8], sf[10], sf[7],
      sf[13], sf[3], sf[15], sf[11],
  ]
  build_4x4_atlas(subway, sw, subway_floor_16, 'assets/floor_subway.png', cell=128, darken=0.84)

  # === 4. BIOME-SPECIFIC 2.5D WALL FRONTS (512x128) & WALL TOPS (512x512) ===
  bunker_wall_fronts = [
      (16, 86, 110, 264),    # riveted bulkhead + rust band
      (118, 86, 260, 264),   # bunker concrete wall + red pipes
      (472, 86, 566, 264),   # lit fluorescent bulkhead wall
      (1275, 86, 1410, 264), # armored electrical junction wall
  ]
  build_wall_front_strip(bunker, bw, bunker_wall_fronts, 'assets/wall_front.png', cell_w=128, cell_h=128, darken=0.92)
  build_wall_front_strip(
      bunker, bw, bunker_wall_fronts, 'assets/wall_front_reactor.png', cell_w=128, cell_h=128,
      tint=(18, 152, 114, 0.34), darken=0.88,
  )

  hospital_wall_fronts = [
      (136, 68, 270, 234),   # clinical blue-tile & blood-smeared plaster wall
      (276, 68, 416, 234),   # stained clinical wall + vent
      (768, 68, 912, 234),   # red-cross hospital bulkhead
      (1074, 68, 1264, 234), # darkened ward glass window + blue tile base
  ]
  build_wall_front_strip(hospital, hw, hospital_wall_fronts, 'assets/wall_front_hospital.png', cell_w=128, cell_h=128, darken=0.90)

  subway_wall_fronts = [
      (118, 108, 344, 266),  # grimy subway wall with full red HELP & fluorescent light
      (362, 108, 540, 266),  # underground station pipes & worn posters
      (544, 108, 728, 266),  # fluorescent-lit tiled tunnel bulkhead
      (736, 108, 920, 266),  # B1 pillar + subway transit map wall
  ]
  build_wall_front_strip(subway, sw, subway_wall_fronts, 'assets/wall_front_subway.png', cell_w=128, cell_h=128, darken=0.92)

  # Dark architectural roof/cap wall tops (distinct dark solid steel so walls pop crisply above floors)
  bunker_wall_top_tiles = [
      bf_r1[0], bf_r2[0], bf_r1[3], bf_r2[1],
      bf_r2[2], bf_r1[0], bf_r2[0], bf_r1[3],
      bf_r1[0], bf_r2[1], bf_r2[2], bf_r1[0],
      bf_r2[0], bf_r1[3], bf_r1[0], bf_r2[1],
  ]
  build_4x4_atlas(
      bunker, bw, bunker_wall_top_tiles, 'assets/wall_top.png', cell=128,
      tint=(14, 18, 26, 0.45), darken=0.52, add_wall_bevel=True,
  )
  build_4x4_atlas(
      hospital, hw, [hf_r2[0], hf_r2[1], hf_r2[2], hf_r2[0]] * 4, 'assets/wall_top_hospital.png', cell=128,
      tint=(10, 26, 38, 0.48), darken=0.46, add_wall_bevel=True,
  )
  build_4x4_atlas(
      subway, sw, [sf[3], sf[12], sf[13], sf[3]] * 4, 'assets/wall_top_subway.png', cell=128,
      tint=(16, 16, 28, 0.48), darken=0.50, add_wall_bevel=True,
  )
  build_4x4_atlas(
      bunker, bw, bunker_wall_top_tiles, 'assets/wall_top_reactor.png', cell=128,
      tint=(10, 48, 38, 0.52), darken=0.48, add_wall_bevel=True,
  )

  # === 5. UPGRADE assets/props_sheet.png (1792x128, 14 x 128x128) ===
  # Load existing props_sheet to preserve tactical hazard icons (glass, water, trap, sensor, shock)
  existing_props, pw, ph = load_rgba('assets/props_sheet.png')
  out_props = bytearray(existing_props)

  def put_prop_slot(slot_idx, cell_buf):
    for y in range(128):
      for x in range(128):
        so = (y * 128 + x) * 4
        do = (y * pw + slot_idx * 128 + x) * 4
        out_props[do:do + 4] = cell_buf[so:so + 4]

  # Frame 0: Tall Metallic Locker (Bunker Props)
  put_prop_slot(0, extract_transparent_prop(bunker, bw, 466, 550, 540, 708, bg_tol=14, pad=6))
  # Frame 1 & Frame 9: Horizontal & Vertical Sliding Steel Blast Doors (from Bunker Hazard Shutter Door)
  put_prop_slot(1, extract_transparent_prop(bunker, bw, 870, 140, 1020, 224, bg_tol=10, make_horizontal_door=True, rotate_90=False))
  put_prop_slot(9, extract_transparent_prop(bunker, bw, 870, 140, 1020, 224, bg_tol=10, make_horizontal_door=True, rotate_90=True))
  # Frame 2: Industrial Red/Steel Power Breaker Box (Bunker Industrial)
  put_prop_slot(2, extract_transparent_prop(bunker, bw, 1396, 616, 1466, 708, bg_tol=14, pad=10))
  # Frame 3: Wooden Supply Crate (Bunker Props)
  put_prop_slot(3, extract_transparent_prop(bunker, bw, 660, 636, 732, 708, bg_tol=14, pad=10))
  # Frame 6: Industrial Steel Exhaust Fan / Steam Vent (Bunker Misc)
  put_prop_slot(6, extract_transparent_prop(bunker, bw, 1354, 886, 1446, 978, bg_tol=14, pad=8))
  # Frame 7: Glowing Dual-Monitor Tactical Desk (Bunker Props)
  put_prop_slot(7, extract_transparent_prop(bunker, bw, 12, 552, 168, 702, bg_tol=14, pad=8))
  # Frame 8: Pixel-Art Crimson Blood Splatter Decal (Bunker Decals)
  put_prop_slot(8, extract_transparent_prop(bunker, bw, 114, 892, 214, 992, bg_tol=14, pad=6))
  # Frame 10: CCTV Security Terminal Console (Bunker Props)
  put_prop_slot(10, extract_transparent_prop(bunker, bw, 360, 566, 456, 708, bg_tol=14, pad=8))

  save_rgba_png(out_props, pw, ph, 'assets/props_sheet.png')
  print('[OK] upgraded props_sheet.png (9 pixel-art props + 5 tactical icons)')


if __name__ == '__main__':
  main()
