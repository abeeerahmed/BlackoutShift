#!/usr/bin/env python3
"""Builds gritty, cohesive 160x160 transparent RGBA hardware icons for BLACKOUT SHIFT:
1) Extracts & de-backgrounds the 6 Pack Gadget icons from
   public/assets/aistudio/Gritty_Survival_Tech_Inventory_Icons_8d733fa0.png -> assets/gadget_*.png
2) Renders 4 bespoke 3x-supersampled (480x480 -> LANCZOS -> 160x160) survival-horror
   world-object hardware assets matching the inked weathered industrial direction:
   - assets/obj_keycard.png     (Realistic worn security access card)
   - assets/obj_cctv.png        (Surveillance monitor with camera footage)
   - assets/obj_shock_trap.png  (Physical electrical floor trap)
   - assets/obj_steam_vent.png  (Industrial ventilation mechanism)
"""

import math
import os
import random
import subprocess
from collections import deque

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, 'assets')
PACK_SHEET = 'public/assets/aistudio/Gritty_Survival_Tech_Inventory_Icons_8d733fa0.png'


def load_rgba(rel_path):
    full = os.path.join(ROOT, rel_path)
    out = subprocess.check_output(
        ['identify', '-format', '%w %h', full], text=True
    ).strip().split()
    w, h = int(out[0]), int(out[1])
    raw = bytearray(subprocess.check_output(['convert', full, '-depth', '8', 'rgba:-']))
    return w, h, raw


def save_rgba_png(buf, w, h, rel_out, resize_to=None):
    full = os.path.join(ROOT, rel_out)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    cmd = ['convert', '-size', f'{w}x{h}', '-depth', '8', 'rgba:-']
    if resize_to:
        cmd += ['-filter', 'Lanczos', '-resize', f'{resize_to}x{resize_to}']
    cmd += ['PNG32:' + full]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    proc.communicate(bytes(buf))
    if proc.returncode != 0:
        raise RuntimeError(f'ImageMagick failed writing {rel_out}')


def clamp_byte(v):
    return 0 if v < 0 else (255 if v > 255 else int(v))


def extract_pack_gadgets():
    w, h, raw = load_rgba(PACK_SHEET)
    cols, rows = 3, 2
    cw, ch = w // cols, h // rows
    mapping = [
        (0, 0, 'assets/gadget_flare.png'),
        (1, 0, 'assets/gadget_emp.png'),
        (2, 0, 'assets/gadget_cell.png'),
        (0, 1, 'assets/gadget_adrenaline.png'),
        (1, 1, 'assets/gadget_sensor.png'),
        (2, 1, 'assets/gadget_smoke.png'),
    ]

    for col, row, rel_out in mapping:
        x0, y0 = col * cw, row * ch
        cell = bytearray(cw * ch * 4)
        for y in range(ch):
            src_row = ((y0 + y) * w + x0) * 4
            dst_row = y * cw * 4
            cell[dst_row : dst_row + cw * 4] = raw[src_row : src_row + cw * 4]

        # Flood fill pure/near-white background starting from cell edges
        visited = bytearray(cw * ch)
        bg_mask = bytearray(cw * ch)
        q = deque()

        def is_bg_pixel(idx):
            o = idx * 4
            r, g, b, a = cell[o], cell[o + 1], cell[o + 2], cell[o + 3]
            if a < 16:
                return True
            return r >= 236 and g >= 236 and b >= 236 and max(abs(r - g), abs(g - b), abs(r - b)) <= 18

        for x in range(cw):
            for y in (0, ch - 1):
                idx = y * cw + x
                if not visited[idx] and is_bg_pixel(idx):
                    visited[idx] = 1
                    q.append(idx)
        for y in range(ch):
            for x in (0, cw - 1):
                idx = y * cw + x
                if not visited[idx] and is_bg_pixel(idx):
                    visited[idx] = 1
                    q.append(idx)

        while q:
            idx = q.popleft()
            bg_mask[idx] = 1
            x = idx % cw
            y = idx // cw
            if x > 0:
                n = idx - 1
                if not visited[n] and is_bg_pixel(n):
                    visited[n] = 1
                    q.append(n)
            if x + 1 < cw:
                n = idx + 1
                if not visited[n] and is_bg_pixel(n):
                    visited[n] = 1
                    q.append(n)
            if y > 0:
                n = idx - cw
                if not visited[n] and is_bg_pixel(n):
                    visited[n] = 1
                    q.append(n)
            if y + 1 < ch:
                n = idx + cw
                if not visited[n] and is_bg_pixel(n):
                    visited[n] = 1
                    q.append(n)

        for y in range(ch):
            for x in range(cw):
                idx = y * cw + x
                o = idx * 4
                if bg_mask[idx]:
                    cell[o + 3] = 0
                else:
                    # Check if touching bg_mask
                    touches_bg = False
                    for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                        nx, ny = x + dx, y + dy
                        if 0 <= nx < cw and 0 <= ny < ch and bg_mask[ny * cw + nx]:
                            touches_bg = True
                            break
                    if touches_bg:
                        lum = (cell[o] + cell[o + 1] + cell[o + 2]) / 3.0
                        if lum > 205:
                            alpha_scale = max(0.0, min(1.0, (245.0 - lum) / 40.0))
                            cell[o + 3] = int(cell[o + 3] * alpha_scale)
                            # De-halo white fringe toward charcoal ink
                            cell[o] = clamp_byte(cell[o] * 0.65)
                            cell[o + 1] = clamp_byte(cell[o + 1] * 0.65)
                            cell[o + 2] = clamp_byte(cell[o + 2] * 0.65)
        # Keep only the main connected foreground component (removes bleed specks from neighboring cells)
        fg_vis = bytearray(cw * ch)
        components = []
        for idx in range(cw * ch):
            if not bg_mask[idx] and cell[idx * 4 + 3] > 24 and not fg_vis[idx]:
                comp = []
                cq = deque([idx])
                fg_vis[idx] = 1
                touches_bottom_edge = False
                while cq:
                    cur = cq.popleft()
                    comp.append(cur)
                    cx0 = cur % cw
                    cy0 = cur // cw
                    if cy0 >= ch - 3:
                        touches_bottom_edge = True
                    for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                        nx, ny = cx0 + dx, cy0 + dy
                        if 0 <= nx < cw and 0 <= ny < ch:
                            n = ny * cw + nx
                            if not fg_vis[n] and not bg_mask[n] and cell[n * 4 + 3] > 24:
                                fg_vis[n] = 1
                                cq.append(n)
                components.append((len(comp), touches_bottom_edge, comp))

        if components:
            components.sort(key=lambda item: item[0], reverse=True)
            main_len = components[0][0]
            keep_mask = bytearray(cw * ch)
            for p_idx in components[0][2]:
                keep_mask[p_idx] = 1
            for comp_len, touches_bottom, comp_pixels in components[1:]:
                if comp_len >= main_len * 0.25 and not touches_bottom:
                    for p_idx in comp_pixels:
                        keep_mask[p_idx] = 1
            for idx in range(cw * ch):
                if not keep_mask[idx]:
                    # Keep 1px anti-aliased fringe immediately next to kept component
                    x0 = idx % cw
                    y0 = idx // cw
                    near_kept = False
                    for dx, dy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                        nx, ny = x0 + dx, y0 + dy
                        if 0 <= nx < cw and 0 <= ny < ch and keep_mask[ny * cw + nx]:
                            near_kept = True
                            break
                    if not near_kept:
                        cell[idx * 4 + 3] = 0

        min_x, min_y, max_x, max_y = cw, ch, -1, -1
        for y in range(ch):
            for x in range(cw):
                o = (y * cw + x) * 4
                if cell[o + 3] > 24:
                    if x < min_x: min_x = x
                    if y < min_y: min_y = y
                    if x > max_x: max_x = x
                    if y > max_y: max_y = y

        # Center square crop with balanced padding
        bw = max_x - min_x + 1
        bh = max_y - min_y + 1
        side = int(max(bw, bh) * 1.16)
        side = max(side, 64)
        cx = (min_x + max_x) // 2
        cy = (min_y + max_y) // 2
        sx = cx - side // 2
        sy = cy - side // 2

        sq = bytearray(side * side * 4)
        for y in range(side):
            iy = sy + y
            if iy < 0 or iy >= ch:
                continue
            for x in range(side):
                ix = sx + x
                if ix < 0 or ix >= cw:
                    continue
                so = (iy * cw + ix) * 4
                do = (y * side + x) * 4
                sq[do : do + 4] = cell[so : so + 4]

        save_rgba_png(sq, side, side, rel_out, resize_to=160)
        print(f'Extracted {rel_out} ({side}x{side} -> 160x160)')


# ---------------------------------------------------------------------------
# Supersampled 480x480 painterly/textured hardware Canvas
# ---------------------------------------------------------------------------
class Canvas:
    def __init__(self, w=480, h=480, seed=42):
        self.w = w
        self.h = h
        self.buf = bytearray(w * h * 4)
        self.rng = random.Random(seed)

    def blend_px(self, x, y, r, g, b, a):
        if x < 0 or y < 0 or x >= self.w or y >= self.h or a <= 0:
            return
        o = (y * self.w + x) * 4
        sa = a / 255.0
        da = self.buf[o + 3] / 255.0
        oa = sa + da * (1.0 - sa)
        if oa <= 1e-6:
            return
        self.buf[o] = clamp_byte((r * sa + self.buf[o] * da * (1.0 - sa)) / oa)
        self.buf[o + 1] = clamp_byte((g * sa + self.buf[o + 1] * da * (1.0 - sa)) / oa)
        self.buf[o + 2] = clamp_byte((b * sa + self.buf[o + 2] * da * (1.0 - sa)) / oa)
        self.buf[o + 3] = clamp_byte(oa * 255.0)

    def fill_poly(self, pts, color, noise=0, sheen=0.0):
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        min_x = max(0, int(math.floor(min(xs))))
        max_x = min(self.w - 1, int(math.ceil(max(xs))))
        min_y = max(0, int(math.floor(min(ys))))
        max_y = min(self.h - 1, int(math.ceil(max(ys))))
        cr, cg, cb, ca = color
        n = len(pts)
        span_y = max(1.0, max_y - min_y)
        for y in range(min_y, max_y + 1):
            inter = []
            py = y + 0.5
            for i in range(n):
                x1, y1 = pts[i]
                x2, y2 = pts[(i + 1) % n]
                if (y1 <= py < y2) or (y2 <= py < y1):
                    inter.append(x1 + (py - y1) * (x2 - x1) / (y2 - y1))
            inter.sort()
            t_y = (y - min_y) / span_y
            for k in range(0, len(inter) - 1, 2):
                lx = max(min_x, int(math.ceil(inter[k] - 0.5)))
                rx = min(max_x, int(math.floor(inter[k + 1] - 0.5)))
                for x in range(lx, rx + 1):
                    jitter = self.rng.randint(-noise, noise) if noise else 0
                    # Top-left directional lighting gradient
                    t_x = (x - min_x) / max(1.0, max_x - min_x)
                    lit = (0.5 - (t_x * 0.45 + t_y * 0.55)) * sheen
                    r = clamp_byte(cr + jitter + lit)
                    g = clamp_byte(cg + jitter + lit)
                    b = clamp_byte(cb + jitter + lit)
                    self.blend_px(x, y, r, g, b, ca)

    def fill_rrect_rot(self, cx, cy, rw, rh, rad, angle_deg, color, noise=0, sheen=0.0):
        ang = math.radians(angle_deg)
        ca_v, sa_v = math.cos(ang), math.sin(ang)
        hw, hh = rw * 0.5, rh * 0.5
        bound = int(math.ceil(math.hypot(hw, hh))) + 2
        x0 = max(0, int(cx - bound))
        x1 = min(self.w - 1, int(cx + bound))
        y0 = max(0, int(cy - bound))
        y1 = min(self.h - 1, int(cy + bound))
        cr, cg, cb, calpha = color
        for y in range(y0, y1 + 1):
            dy = y - cy
            for x in range(x0, x1 + 1):
                dx = x - cx
                lx = dx * ca_v + dy * sa_v
                ly = -dx * sa_v + dy * ca_v
                qx = abs(lx) - (hw - rad)
                qy = abs(ly) - (hh - rad)
                d = math.hypot(max(qx, 0.0), max(qy, 0.0)) + min(max(qx, qy), 0.0) - rad
                if d <= 0.75:
                    cov = 1.0 if d <= -0.5 else max(0.0, min(1.0, (0.75 - d) / 1.25))
                    jitter = self.rng.randint(-noise, noise) if noise else 0
                    lit = (-lx / max(1.0, hw) * 0.35 - ly / max(1.0, hh) * 0.65) * sheen
                    self.blend_px(
                        x,
                        y,
                        clamp_byte(cr + jitter + lit),
                        clamp_byte(cg + jitter + lit),
                        clamp_byte(cb + jitter + lit),
                        int(calpha * cov),
                    )

    def fill_circle(self, cx, cy, rad, color, noise=0, sheen=0.0):
        x0 = max(0, int(math.floor(cx - rad - 1)))
        x1 = min(self.w - 1, int(math.ceil(cx + rad + 1)))
        y0 = max(0, int(math.floor(cy - rad - 1)))
        y1 = min(self.h - 1, int(math.ceil(cy + rad + 1)))
        cr, cg, cb, ca = color
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                d = math.hypot(x - cx, y - cy) - rad
                if d <= 0.75:
                    cov = 1.0 if d <= -0.5 else max(0.0, min(1.0, (0.75 - d) / 1.25))
                    jitter = self.rng.randint(-noise, noise) if noise else 0
                    lit = (-(x - cx) * 0.35 - (y - cy) * 0.65) / max(1.0, rad) * sheen
                    self.blend_px(
                        x,
                        y,
                        clamp_byte(cr + jitter + lit),
                        clamp_byte(cg + jitter + lit),
                        clamp_byte(cb + jitter + lit),
                        int(ca * cov),
                    )

    def fill_ellipse(self, cx, cy, rx, ry, color, noise=0, sheen=0.0):
        x0 = max(0, int(math.floor(cx - rx - 1)))
        x1 = min(self.w - 1, int(math.ceil(cx + rx + 1)))
        y0 = max(0, int(math.floor(cy - ry - 1)))
        y1 = min(self.h - 1, int(math.ceil(cy + ry + 1)))
        cr, cg, cb, ca = color
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                nx = (x - cx) / max(1e-4, rx)
                ny = (y - cy) / max(1e-4, ry)
                d = (math.hypot(nx, ny) - 1.0) * min(rx, ry)
                if d <= 0.75:
                    cov = 1.0 if d <= -0.5 else max(0.0, min(1.0, (0.75 - d) / 1.25))
                    jitter = self.rng.randint(-noise, noise) if noise else 0
                    lit = (-nx * 0.35 - ny * 0.65) * sheen
                    self.blend_px(
                        x,
                        y,
                        clamp_byte(cr + jitter + lit),
                        clamp_byte(cg + jitter + lit),
                        clamp_byte(cb + jitter + lit),
                        int(ca * cov),
                    )

    def draw_line(self, x1, y1, x2, y2, width, color):
        r = width * 0.5
        min_x = max(0, int(math.floor(min(x1, x2) - r - 1)))
        max_x = min(self.w - 1, int(math.ceil(max(x1, x2) + r + 1)))
        min_y = max(0, int(math.floor(min(y1, y2) - r - 1)))
        max_y = min(self.h - 1, int(math.ceil(max(y1, y2) + r + 1)))
        dx, dy = x2 - x1, y2 - y1
        len2 = dx * dx + dy * dy
        cr, cg, cb, ca = color
        for y in range(min_y, max_y + 1):
            for x in range(min_x, max_x + 1):
                if len2 < 1e-6:
                    d = math.hypot(x - x1, y - y1)
                else:
                    t = max(0.0, min(1.0, ((x - x1) * dx + (y - y1) * dy) / len2))
                    px, py = x1 + t * dx, y1 + t * dy
                    d = math.hypot(x - px, y - py)
                dist = d - r
                if dist <= 0.75:
                    cov = 1.0 if dist <= -0.4 else max(0.0, min(1.0, (0.75 - dist) / 1.15))
                    self.blend_px(x, y, cr, cg, cb, int(ca * cov))

    def stroke_poly(self, pts, width, color, closed=True):
        n = len(pts)
        limit = n if closed else n - 1
        for i in range(limit):
            x1, y1 = pts[i]
            x2, y2 = pts[(i + 1) % n]
            self.draw_line(x1, y1, x2, y2, width, color)

    def add_scratches(self, x0, y0, x1, y1, count, color=(205, 212, 220, 70)):
        for _ in range(count):
            sx = self.rng.uniform(x0, x1)
            sy = self.rng.uniform(y0, y1)
            ang = self.rng.uniform(-0.8, 0.8)
            ln = self.rng.uniform(10, 42)
            self.draw_line(sx, sy, sx + math.cos(ang) * ln, sy + math.sin(ang) * ln, self.rng.uniform(1.2, 2.4), color)

    def add_grime_specks(self, x0, y0, x1, y1, count, color=(18, 20, 24, 65)):
        for _ in range(count):
            gx = self.rng.uniform(x0, x1)
            gy = self.rng.uniform(y0, y1)
            gr = self.rng.uniform(1.0, 3.8)
            self.fill_circle(gx, gy, gr, color, noise=6)

    def draw_rivet(self, cx, cy, rad=7.0):
        self.fill_circle(cx + 1.5, cy + 1.5, rad + 1.2, (10, 12, 16, 175))
        self.fill_circle(cx, cy, rad, (124, 132, 144, 255), noise=5, sheen=28)
        self.draw_line(cx - rad * 0.55, cy - rad * 0.25, cx + rad * 0.55, cy + rad * 0.25, 2.2, (24, 28, 34, 220))


INK = (16, 19, 24, 255)


def rot_pt(x, y, cx, cy, angle_deg):
    a = math.radians(angle_deg)
    dx, dy = x - cx, y - cy
    return (cx + dx * math.cos(a) - dy * math.sin(a), cy + dx * math.sin(a) + dy * math.cos(a))


def rot_pts(pts, cx, cy, angle_deg):
    return [rot_pt(px, py, cx, cy, angle_deg) for px, py in pts]


def paint_keycard():
    """Realistic worn security access card in 3/4 isometric hardware view."""
    c = Canvas(480, 480, seed=101)

    # Secondary back card edge peeking slightly underneath for physical card thickness/stack cue
    c.fill_rrect_rot(248, 258, 338, 214, 16, -15, (14, 17, 22, 255))
    c.fill_rrect_rot(244, 252, 336, 212, 15, -15, (62, 68, 76, 255), noise=6, sheen=12)

    # Main laminated PVC security card with 3/4 tilt (-17 deg)
    cx, cy, ang = 236, 232, -17
    # Drop shadow / inked thick bevel base
    c.fill_rrect_rot(cx + 5, cy + 9, 348, 224, 18, ang, (14, 17, 22, 255))
    # Card thickness edge (matte slate polymer)
    c.fill_rrect_rot(cx + 2, cy + 4, 344, 220, 17, ang, (92, 98, 108, 255))
    # Ink contour
    c.fill_rrect_rot(cx, cy, 344, 220, 17, ang, INK)
    # Worn cream-slate laminated face
    c.fill_rrect_rot(cx, cy, 330, 206, 13, ang, (186, 184, 172, 255), noise=8, sheen=26)

    # Dark magnetic / security clearance stripe across top third
    stripe = rot_pts(
        [(cx - 163, cy - 68), (cx + 163, cy - 68), (cx + 163, cy - 32), (cx - 163, cy - 32)],
        cx, cy, ang,
    )
    c.fill_poly(stripe, (34, 38, 44, 255), noise=5, sheen=8)

    # Thin aged crimson facility classification band right below magnetic bar
    red_band = rot_pts(
        [(cx - 163, cy - 30), (cx + 163, cy - 30), (cx + 163, cy - 16), (cx - 163, cy - 16)],
        cx, cy, ang,
    )
    c.fill_poly(red_band, (148, 46, 38, 255), noise=5, sheen=10)

    # Subtle grime patch / smudged right edge
    smudge = rot_pts(
        [(cx + 35, cy - 14), (cx + 160, cy - 14), (cx + 160, cy + 96), (cx + 20, cy + 96)],
        cx, cy, ang,
    )
    c.fill_poly(smudge, (132, 128, 116, 65), noise=10)

    # Gold metallic smart-chip contact pad (left-center)
    chip_x, chip_y = rot_pt(cx - 88, cy + 28, cx, cy, ang)
    c.fill_rrect_rot(chip_x, chip_y, 64, 50, 7, ang, (28, 24, 18, 255))
    c.fill_rrect_rot(chip_x, chip_y, 58, 44, 5, ang, (196, 152, 62, 255), noise=6, sheen=32)
    # Etched contact trace lines on chip
    for ox in (-12, 12):
        p1 = rot_pt(cx - 88 + ox, cy + 6, cx, cy, ang)
        p2 = rot_pt(cx - 88 + ox, cy + 50, cx, cy, ang)
        c.draw_line(p1[0], p1[1], p2[0], p2[1], 2.6, (94, 72, 26, 220))
    for oy in (20, 36):
        p1 = rot_pt(cx - 117, cy + oy, cx, cy, ang)
        p2 = rot_pt(cx - 59, cy + oy, cx, cy, ang)
        c.draw_line(p1[0], p1[1], p2[0], p2[1], 2.6, (94, 72, 26, 220))
    # Center chip island
    c.fill_rrect_rot(chip_x, chip_y, 20, 20, 3, ang, (212, 172, 82, 255), noise=3, sheen=16)

    # Stamped dark ID portrait & header block on right half
    box_x, box_y = rot_pt(cx + 84, cy + 30, cx, cy, ang)
    c.fill_rrect_rot(box_x, box_y, 76, 86, 4, ang, (46, 52, 58, 255), noise=4)
    c.fill_rrect_rot(box_x, box_y, 68, 78, 3, ang, (118, 124, 128, 255), noise=7)
    # Faded operator bust silhouette inside ID frame
    head_p = rot_pt(cx + 84, cy + 16, cx, cy, ang)
    c.fill_circle(head_p[0], head_p[1], 14, (54, 60, 68, 220), noise=3)
    shld = rot_pts(
        [(cx + 62, cy + 64), (cx + 68, cy + 36), (cx + 100, cy + 36), (cx + 106, cy + 64)],
        cx, cy, ang,
    )
    c.fill_poly(shld, (54, 60, 68, 220), noise=3)

    # Printed clearance lines & worn barcode strip in middle-bottom
    for i, w_len in enumerate((88, 66, 78)):
        p1 = rot_pt(cx - 38, cy + 6 + i * 16, cx, cy, ang)
        p2 = rot_pt(cx - 38 + w_len, cy + 6 + i * 16, cx, cy, ang)
        c.draw_line(p1[0], p1[1], p2[0], p2[1], 5.5, (52, 58, 64, 210))

    # Barcode strokes at bottom left
    for bx in range(-136, -12, 8):
        thick = 3.2 if (bx % 16 == 0) else 1.8
        p1 = rot_pt(cx + bx, cy + 66, cx, cy, ang)
        p2 = rot_pt(cx + bx, cy + 86, cx, cy, ang)
        c.draw_line(p1[0], p1[1], p2[0], p2[1], thick, (38, 42, 48, 220))

    # Lanyard punch slot at top-center
    slot_x, slot_y = rot_pt(cx, cy - 84, cx, cy, ang)
    c.fill_rrect_rot(slot_x, slot_y, 50, 14, 6, ang, (28, 32, 38, 255))
    c.fill_rrect_rot(slot_x, slot_y, 40, 8, 4, ang, (0, 0, 0, 0))
    # Cut actual transparent lanyard punch hole
    a_rad = math.radians(ang)
    ca_v, sa_v = math.cos(a_rad), math.sin(a_rad)
    for y in range(int(slot_y - 30), int(slot_y + 30)):
        for x in range(int(slot_x - 30), int(slot_x + 30)):
            dx, dy = x - slot_x, y - slot_y
            lx = dx * ca_v + dy * sa_v
            ly = -dx * sa_v + dy * ca_v
            qx = abs(lx) - 16
            qy = abs(ly) - 0.5
            d = math.hypot(max(qx, 0.0), max(qy, 0.0)) + min(max(qx, qy), 0.0) - 3.5
            if d < 0:
                o = (y * c.w + x) * 4
                c.buf[o + 3] = 0

    # Brass/rusted lanyard clip grommet ring hooked slightly at slot
    ring_p = rot_pt(cx, cy - 92, cx, cy, ang)
    c.fill_circle(ring_p[0], ring_p[1], 14, INK)
    c.fill_circle(ring_p[0], ring_p[1], 9.5, (148, 154, 162, 255), noise=4, sheen=24)
    c.fill_circle(ring_p[0], ring_p[1], 4.5, (28, 32, 38, 255))

    # Scratches & corner chip weathering
    c.add_scratches(95, 130, 380, 330, 14, color=(235, 232, 222, 95))
    c.add_scratches(95, 130, 380, 330, 10, color=(45, 42, 36, 75))
    c.add_grime_specks(85, 125, 390, 335, 28, color=(48, 44, 38, 60))

    save_rgba_png(c.buf, 480, 480, 'assets/obj_keycard.png', resize_to=160)
    print('Painted assets/obj_keycard.png')


def paint_cctv():
    """Rugged industrial surveillance monitor with monochrome corridor camera footage."""
    c = Canvas(480, 480, seed=202)

    # Heavy cast-iron desk mount pedestal under cabinet
    ped_ink = [(158, 368), (322, 368), (344, 412), (136, 412)]
    c.fill_poly(ped_ink, INK)
    c.stroke_poly(ped_ink, 10, INK)
    ped = [(164, 372), (316, 372), (334, 404), (146, 404)]
    c.fill_poly(ped, (68, 74, 84, 255), noise=6, sheen=20)
    # Pedestal neck
    neck = [(192, 336), (288, 336), (296, 376), (184, 376)]
    c.fill_poly(neck, (46, 52, 60, 255), noise=5, sheen=14)
    c.stroke_poly(neck, 7, INK)

    # 3/4 isometric CRT/LCD steel housing: side extruded shadow face + front armor face
    # Side depth face (right side)
    side_pts = [(376, 86), (424, 114), (424, 326), (376, 348)]
    c.fill_poly(side_pts, (46, 52, 60, 255), noise=6, sheen=12)
    c.stroke_poly(side_pts, 10, INK)
    # Top depth slant
    top_pts = [(68, 86), (118, 62), (424, 114), (376, 86)]
    c.fill_poly(top_pts, (96, 104, 116, 255), noise=6, sheen=22)
    c.stroke_poly(top_pts, 10, INK)

    # Side cooling louver slits
    for ly in range(138, 286, 22):
        c.draw_line(390, ly, 412, ly + 8, 5.5, (20, 24, 30, 235))

    # Main front chassis armor
    c.fill_rrect_rot(222, 217, 320, 272, 16, 0, INK)
    c.fill_rrect_rot(222, 217, 304, 256, 12, 0, (76, 84, 94, 255), noise=6, sheen=24)

    # Top beveled bezel trim
    c.draw_line(82, 95, 362, 95, 4.0, (148, 158, 170, 140))

    # Four corner chassis rivets
    for rx, ry in ((88, 108), (356, 108), (88, 326), (356, 326)):
        c.draw_rivet(rx, ry, 6.2)

    # Recessed monitor frame
    c.fill_rrect_rot(222, 198, 260, 180, 10, 0, (24, 28, 34, 255))
    c.fill_rrect_rot(222, 198, 244, 164, 7, 0, (18, 24, 22, 255), noise=4)

    # Monochrome cold green-slate corridor CCTV feed inside screen
    sx0, sy0, sx1, sy1 = 104, 120, 340, 276
    c.fill_rrect_rot(222, 198, 236, 156, 5, 0, (34, 48, 44, 255), noise=8, sheen=12)

    # Corridor perspective geometry on feed (vanishing point slightly off-center)
    vx, vy = 228, 186
    # Left & right hallway walls
    c.fill_poly([(sx0, sy0), (vx - 34, vy - 26), (vx - 34, vy + 32), (sx0, sy1)], (50, 68, 62, 255), noise=5)
    c.fill_poly([(sx1, sy0), (vx + 38, vy - 26), (vx + 38, vy + 32), (sx1, sy1)], (42, 58, 52, 255), noise=5)
    # Far bulkhead doorway silhouette
    c.fill_poly([(vx - 16, vy - 18), (vx + 18, vy - 18), (vx + 18, vy + 32), (vx - 16, vy + 32)], (18, 26, 24, 255), noise=3)
    # Overhead dim corridor light fixture
    c.fill_poly([(204, 124), (246, 124), (236, 146), (214, 146)], (156, 186, 174, 190))
    # Subtle floor perspective lines
    c.draw_line(sx0, sy1, vx - 34, vy + 32, 2.4, (74, 98, 90, 200))
    c.draw_line(sx1, sy1, vx + 38, vy + 32, 2.4, (74, 98, 90, 200))
    c.draw_line(sx0, sy0, vx - 34, vy - 26, 2.4, (64, 86, 78, 180))
    c.draw_line(sx1, sy0, vx + 38, vy - 26, 2.4, (64, 86, 78, 180))

    # Subtle scanlines across CRT glass
    for y in range(sy0 + 2, sy1, 5):
        c.draw_line(sx0 + 2, y, sx1 - 2, y, 1.4, (10, 14, 12, 85))

    # Corner camera reticle brackets
    b_col = (182, 214, 198, 210)
    for bx, by, dx, dy in ((114, 130, 16, 14), (330, 130, -16, 14), (114, 266, 16, -14), (330, 266, -16, -14)):
        c.draw_line(bx, by, bx + dx, by, 2.5, b_col)
        c.draw_line(bx, by, bx, by + dy, 2.5, b_col)

    # Small REC dot top-right of footage
    c.fill_circle(314, 136, 5.5, (192, 48, 44, 255))
    c.draw_line(284, 136, 302, 136, 4.0, (190, 212, 200, 200))

    # Diagonal muted glass glare streak
    c.fill_poly([(114, 124), (168, 124), (120, 204), (108, 184)], (210, 228, 224, 34))

    # Lower hardware control panel strip (rocker switches, dial & amber LED)
    c.fill_rrect_rot(222, 312, 256, 36, 5, 0, (44, 48, 56, 255), noise=4)
    for kx in range(114, 218, 22):
        c.fill_rrect_rot(kx, 312, 14, 18, 3, 0, (88, 96, 108, 255), noise=2, sheen=15)
    # Rotary gain knob
    c.fill_circle(272, 312, 12, INK)
    c.fill_circle(272, 312, 9, (112, 120, 132, 255), noise=3, sheen=22)
    c.draw_line(272, 312, 278, 306, 2.6, (28, 32, 38, 240))
    # Restrained amber & muted green status LEDs
    c.fill_circle(306, 312, 5.5, (214, 144, 42, 255))
    c.fill_circle(328, 312, 5.5, (74, 152, 94, 255))

    # Armored umbilical cable looping out bottom right
    c.draw_line(340, 392, 382, 404, 14, INK)
    c.draw_line(382, 404, 418, 382, 14, INK)
    c.draw_line(340, 392, 382, 404, 8, (54, 58, 64, 255))
    c.draw_line(382, 404, 418, 382, 8, (54, 58, 64, 255))

    c.add_scratches(80, 96, 365, 340, 12, color=(196, 206, 216, 55))
    c.add_grime_specks(76, 92, 370, 345, 25, color=(20, 22, 26, 65))

    save_rgba_png(c.buf, 480, 480, 'assets/obj_cctv.png', resize_to=160)
    print('Painted assets/obj_cctv.png')


def paint_shock_trap():
    """Physical bolted steel floor electrical trap with copper/ceramic electrodes & spark arc."""
    c = Canvas(480, 480, seed=303)

    # Armored feed conduit entering left edge
    c.draw_line(38, 286, 108, 272, 24, INK)
    c.draw_line(38, 286, 108, 272, 15, (74, 80, 88, 255))
    c.draw_line(38, 282, 108, 268, 4, (148, 156, 166, 130))

    # Isometric perspective base plate (chamfered octagonal steel floor slab)
    # Thick extruded lower slab bevel for physical 3D floor height
    base_ink = [
        (114, 174), (366, 174), (434, 250), (414, 362), (66, 362), (46, 250)
    ]
    c.fill_poly(base_ink, INK)
    c.stroke_poly(base_ink, 12, INK)

    # Lower metallic skirt / bevel edge
    skirt = [(46, 250), (66, 342), (414, 342), (434, 250), (414, 358), (66, 358)]
    c.fill_poly(skirt, (38, 42, 50, 255), noise=5)

    # Top brushed gunmetal armor deck (angled trapezoid)
    top_deck = [(118, 178), (362, 178), (424, 252), (406, 338), (74, 338), (56, 252)]
    c.fill_poly(top_deck, (72, 78, 88, 255), noise=7, sheen=26)
    c.stroke_poly(top_deck, 6, INK)

    # Worn industrial amber-ochre caution perimeter trim across front/back rails
    front_caution = [(80, 314), (400, 314), (394, 332), (86, 332)]
    c.fill_poly(front_caution, (168, 122, 36, 245), noise=8, sheen=12)
    for hx in range(96, 386, 38):
        c.fill_poly(
            [(hx, 314), (hx + 18, 314), (hx + 10, 332), (hx - 8, 332)],
            (28, 30, 34, 240),
        )

    # Corner floor anchor bolts
    for rx, ry in ((128, 194), (352, 194), (82, 260), (398, 260)):
        c.draw_rivet(rx, ry, 7.5)

    # Recessed central transformer & coil well
    well = [(134, 204), (346, 204), (376, 258), (362, 300), (118, 300), (104, 258)]
    c.fill_poly(well, (24, 28, 34, 255), noise=4)
    c.stroke_poly(well, 6, INK)

    # Scorched carbon burns in center of coil plate
    c.fill_ellipse(240, 254, 88, 34, (14, 14, 16, 130), noise=8)
    # Grated floor trigger mesh inside well
    for gx in range(138, 348, 24):
        c.draw_line(gx, 212, gx - 10, 294, 3.2, (52, 58, 66, 210))
    for gy in (232, 256, 280):
        c.draw_line(118, gy, 362, gy, 3.2, (46, 52, 60, 210))

    # Braided insulated copper jumper bus connecting coils
    c.draw_line(166, 266, 314, 266, 10, INK)
    c.draw_line(166, 266, 314, 266, 5.5, (146, 86, 46, 255))

    # Left & Right High-Voltage Ceramic/Copper Discharge Coils
    for ex in (162, 318):
        # Mounting flange collar
        c.fill_ellipse(ex, 266, 34, 18, INK)
        c.fill_ellipse(ex, 262, 30, 15, (92, 98, 108, 255), noise=4, sheen=22)
        # Ribbed ceramic insulator rings (3 stacked disks)
        for dy, rad_w, col in (
            (246, 24, (132, 138, 144, 255)),
            (226, 22, (144, 148, 152, 255)),
            (206, 20, (132, 138, 144, 255)),
        ):
            c.fill_ellipse(ex, dy, rad_w + 3, 12, INK)
            c.fill_ellipse(ex, dy - 2, rad_w, 10, col, noise=4, sheen=26)
        # Copper core winding visible between disks
        c.fill_rrect_rot(ex, 216, 24, 36, 4, 0, (158, 92, 46, 255), noise=3, sheen=20)
        # Steel spherical discharge electrode dome on top
        c.fill_circle(ex, 178, 22, INK)
        c.fill_circle(ex, 178, 18, (152, 168, 182, 255), noise=4, sheen=42)
        c.fill_circle(ex - 5, 172, 5.5, (226, 238, 248, 220))

    # Physical high-voltage arc filament bridging between electrodes (crisp restrained electric blue/white)
    arc_pts = [
        (178, 178), (200, 162), (218, 186), (242, 154), (264, 182), (284, 166), (302, 178)
    ]
    # Subtle outer arc halo
    c.stroke_poly(arc_pts, 10.0, (96, 178, 236, 95), closed=False)
    c.stroke_poly(arc_pts, 4.8, (176, 224, 252, 235), closed=False)
    c.stroke_poly(arc_pts, 2.0, (242, 250, 255, 255), closed=False)

    # Scratches & floor oil grime
    c.add_scratches(82, 186, 396, 332, 14, color=(190, 198, 206, 65))
    c.add_grime_specks(76, 182, 404, 336, 32, color=(18, 20, 24, 75))

    save_rgba_png(c.buf, 480, 480, 'assets/obj_shock_trap.png', resize_to=160)
    print('Painted assets/obj_shock_trap.png')


def paint_steam_vent():
    """Industrial ventilation duct manifold with turbine louvers, shutoff valve & steam wisps."""
    c = Canvas(480, 480, seed=404)

    # Right-side brass/cast-iron steam pipe & manual red shutoff wheel valve
    c.fill_rrect_rot(372, 238, 66, 46, 6, 0, INK)
    c.fill_rrect_rot(372, 238, 58, 36, 4, 0, (118, 96, 64, 255), noise=5, sheen=24)
    # Pipe collar
    c.fill_rrect_rot(358, 238, 22, 62, 5, 0, INK)
    c.fill_rrect_rot(358, 238, 14, 54, 3, 0, (94, 100, 108, 255), noise=4, sheen=20)
    # Valve stem
    c.fill_rrect_rot(396, 194, 18, 56, 4, 0, INK)
    c.fill_rrect_rot(396, 194, 10, 48, 2, 0, (132, 112, 78, 255), noise=3, sheen=18)
    # Weathered crimson manual handwheel
    vx, vy = 396, 162
    c.fill_ellipse(vx, vy, 40, 20, INK)
    c.fill_ellipse(vx, vy, 34, 16, (152, 46, 38, 255), noise=5, sheen=22)
    c.fill_ellipse(vx, vy, 22, 9, (22, 24, 28, 255))
    c.draw_line(vx - 28, vy, vx + 28, vy, 6.0, (148, 52, 42, 255))
    c.draw_line(vx, vy - 12, vx, vy + 12, 6.0, (148, 52, 42, 255))
    c.fill_circle(vx, vy, 7.5, (84, 88, 96, 255), noise=2, sheen=20)

    # Main 3/4 isometric square steel duct flange & manifold
    # Top perspective collar flush with rounded corner tangent of front faceplate (x=84..338, y=121)
    top_duct = [(84, 124), (124, 92), (376, 92), (338, 124)]
    c.fill_poly(top_duct, (86, 94, 104, 255), noise=6, sheen=24)
    c.stroke_poly(top_duct, 10, INK)
    # Side steel casing face
    side_duct = [(338, 124), (376, 92), (376, 346), (338, 382)]
    c.fill_poly(side_duct, (48, 54, 62, 255), noise=6, sheen=12)
    c.stroke_poly(side_duct, 10, INK)

    # Front bolted exhaust duct faceplate
    c.fill_rrect_rot(208, 254, 272, 266, 14, 0, INK)
    c.fill_rrect_rot(208, 254, 256, 250, 10, 0, (78, 86, 96, 255), noise=7, sheen=26)

    # Eight perimeter hex rivets around vent frame
    for rx, ry in (
        (96, 146), (208, 146), (320, 146),
        (96, 254), (320, 254),
        (96, 362), (208, 362), (320, 362),
    ):
        c.draw_rivet(rx, ry, 6.5)

    # Recessed dark turbine duct chamber
    c.fill_rrect_rot(208, 254, 204, 198, 8, 0, (20, 24, 30, 255), noise=4)
    # Circular fan shroud ring inside chamber
    c.fill_circle(208, 254, 86, (38, 44, 52, 255), noise=4, sheen=14)
    c.fill_circle(208, 254, 76, (16, 20, 26, 255))

    # 6 curved cast-steel turbine fan blades inside housing
    for b_idx in range(6):
        ba = b_idx * 60 + 18
        p1 = rot_pt(208, 254, 208, 254, ba)
        p2 = rot_pt(208 + 68, 254 - 18, 208, 254, ba)
        p3 = rot_pt(208 + 70, 254 + 14, 208, 254, ba)
        p4 = rot_pt(208 + 20, 254 + 12, 208, 254, ba)
        c.fill_poly([p1, p2, p3, p4], (64, 72, 82, 255), noise=4, sheen=18)
        c.stroke_poly([p1, p2, p3, p4], 2.5, (22, 26, 32, 220))
    # Turbine center hub
    c.fill_circle(208, 254, 20, INK)
    c.fill_circle(208, 254, 15, (108, 114, 124, 255), noise=4, sheen=24)

    # Heavy angled horizontal steel louver slats across front grille
    for ly in range(174, 344, 28):
        slat = [(108, ly), (308, ly), (308, ly + 12), (108, ly + 12)]
        c.fill_poly([(108, ly + 10), (308, ly + 10), (308, ly + 16), (108, ly + 16)], (14, 16, 20, 210))
        c.fill_poly(slat, (92, 100, 112, 255), noise=4, sheen=22)
        c.draw_line(112, ly + 2, 304, ly + 2, 2.0, (148, 158, 170, 140))

    # Rust streaks & soot corrosion below slats
    for rx in (128, 186, 264, 294):
        c.fill_poly(
            [(rx - 6, 352), (rx + 6, 352), (rx + 10, 382), (rx - 10, 382)],
            (116, 62, 34, 85),
            noise=8,
        )

    # Subtle pressurized cool-grey steam vapor wisps rising from lower-left slats
    vapor_puffs = [
        (134, 328, 28, 18, (206, 216, 224, 72)),
        (110, 354, 38, 22, (196, 208, 218, 66)),
        (168, 356, 34, 20, (204, 214, 224, 58)),
        (82, 378, 44, 24, (190, 202, 212, 52)),
        (138, 392, 40, 22, (196, 208, 218, 44)),
        (214, 306, 26, 15, (206, 216, 224, 48)),
    ]
    for px, py, prx, pry, col in vapor_puffs:
        c.fill_ellipse(px, py, prx, pry, col, noise=6)

    c.add_scratches(82, 130, 330, 378, 14, color=(190, 198, 208, 60))
    c.add_grime_specks(80, 128, 336, 382, 30, color=(20, 22, 26, 70))

    save_rgba_png(c.buf, 480, 480, 'assets/obj_steam_vent.png', resize_to=160)
    print('Painted assets/obj_steam_vent.png')


if __name__ == '__main__':
    extract_pack_gadgets()
    paint_keycard()
    paint_cctv()
    paint_shock_trap()
    paint_steam_vent()
