"""High-Craft Painterly 2.5D Monster Sprite Sheet Painter (v3.4 — Organic Textures + Horror Detail).

Generates all 5 horror monster sheets (768x1024, 6 cols x 8 rows, 128x128/cell)
rendered at 3x supersampling (384x384 -> painterly bevel-normal + organic texture shader -> 128x128)
with seamless limbs, rich horror silhouettes, glowing bioluminescence, and zero circular joints.
"""

import math
import os
from concurrent.futures import ProcessPoolExecutor
from PIL import Image, ImageDraw, ImageFilter

from paint_hd_operators import (
    INK,
    add_alpha,
    apply_painterly_shader,
    draw_sculpted_boot,
    draw_seamless_limb,
    draw_shaded_ellipse,
    draw_shaded_poly,
    project,
    shade,
)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "assets")

SS = 384
CELL = 128


def render_stalker_cell(row, col):
    yaw = row * (math.pi / 4.0)
    img = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img, "RGBA")
    glow = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow, "RGBA")

    chase = col >= 3
    phase = (col % 3) * (math.pi * 2.0 / 3.0)
    stride = 1.18 if chase else 0.74
    hunch = 0.58 if chase else 0.36
    bob = abs(math.sin(phase)) * (0.12 if chase else 0.05)

    skin = (54, 42, 46)
    rib = (134, 108, 102)
    crimson = (244, 44, 58)

    def P(pt):
        return project(pt[0], pt[1], pt[2], yaw, cy=300.0, scale=104.0)

    parts = []
    hip_h = 0.88 + bob
    pelvis = (0.0, hip_h, -0.10)
    mid_spine = (0.0, hip_h + 0.42, hunch * 0.45)
    chest = (0.0, hip_h + 0.68, hunch * 0.85)
    head = (0.0, hip_h + 0.62, hunch + 0.35)

    for side in (-1, 1):
        sw = math.sin(phase + (0 if side < 0 else math.pi)) * 0.40 * stride
        lift = max(0.0, math.cos(phase + (0 if side < 0 else math.pi))) * 0.17 * stride
        p_hip = P((side * 0.22, hip_h, -0.10))
        p_knee = P((side * 0.28, hip_h * 0.55 + lift * 0.5, sw * 0.6 + 0.16))
        p_ank = P((side * 0.24, 0.28 + lift, sw * 0.8 - 0.14))
        p_foot = P((side * 0.24, 0.05 + lift * 0.5, sw + 0.12))
        d_avg = (p_hip[2] + p_knee[2] + p_ank[2] + p_foot[2]) * 0.25
        parts.append((d_avg, lambda pts=[(p_hip[0], p_hip[1]), (p_knee[0], p_knee[1]), (p_ank[0], p_ank[1]), (p_foot[0], p_foot[1])]: draw_seamless_limb(draw, pts, [13.2, 9.8, 7.6, 5.6], skin, cap_start=True, cap_end=True)))

    px1, py1, pd1 = P(pelvis)
    px2, py2, pd2 = P(mid_spine)
    px3, py3, pd3 = P(chest)

    def draw_body():
        draw_seamless_limb(draw, [(px1, py1), (px2, py2), (px3, py3)], [14.2, 19.0, 24.0], skin, cap_start=True, cap_end=True)
        for t_i in (0.24, 0.48, 0.72, 0.90):
            rx = px2 + (px3 - px2) * t_i
            ry = py2 + (py3 - py2) * t_i
            # Protruding curved bone ribs + jagged dorsal spine fin
            draw.arc((rx - 20, ry - 9, rx + 20, ry + 11), 8, 172, fill=add_alpha(rib, 232), width=5)
            draw.polygon([(rx - 4, ry - 12), (rx + 4, ry - 12), (rx, ry - 26)], fill=add_alpha(rib, 240), outline=INK)
            draw.ellipse((rx - 4, ry - 14, rx + 4, ry - 6), fill=add_alpha(crimson, 245))
            gdraw.ellipse((rx - 12, ry - 22, rx + 12, ry + 2), fill=add_alpha(crimson, 120))

    parts.append(((pd1 + pd2 + pd3) / 3.0, draw_body))

    for side in (-1, 1):
        arm_sw = -math.sin(phase + (0 if side < 0 else math.pi)) * 0.36 * stride
        reach = 0.48 if chase else 0.18
        p_sh = P((side * 0.30, hip_h + 0.64, hunch * 0.85))
        p_el = P((side * 0.46, hip_h + 0.30, hunch * 0.7 + arm_sw * 0.4 + reach * 0.4))
        p_hand = P((side * 0.38, hip_h - 0.08 + (0.24 if chase else 0.0), hunch * 0.9 + arm_sw + reach))
        p_tip = P((side * 0.40, hip_h - 0.24 + (0.24 if chase else 0.0), hunch * 0.9 + arm_sw + reach + 0.32))
        d_arm = (p_sh[2] + p_el[2] + p_hand[2]) / 3.0 + 0.06

        def draw_arm(p_sh=p_sh, p_el=p_el, p_hand=p_hand, p_tip=p_tip):
            draw_seamless_limb(draw, [(p_sh[0], p_sh[1]), (p_el[0], p_el[1]), (p_hand[0], p_hand[1])], [10.8, 8.2, 5.8], skin, cap_start=True, cap_end=False)
            for off in (-8, 0, 8):
                draw.line((p_hand[0] + off * 0.4, p_hand[1], p_tip[0] + off, p_tip[1]), fill=(12, 8, 10, 255), width=6)
                draw.line((p_hand[0] + off * 0.4, p_hand[1], p_tip[0] + off, p_tip[1]), fill=(204, 42, 52, 255) if chase else (164, 152, 156, 255), width=2)

        parts.append((d_arm, draw_arm))

    hx, hy, hd = P(head)
    fdx, fdy = math.cos(yaw), math.sin(yaw)

    def draw_skull():
        draw_shaded_ellipse(draw, hx, hy, 23.0, 21.0, shade(skin, 1.08))
        draw_shaded_ellipse(draw, hx - fdx * 5, hy - 9, 18.0, 12.0, rib)
        if fdy > -0.35:
            mx = hx + fdx * 11.5
            my = hy + 5.5
            jaw_open = 15.0 if chase else 8.0
            draw.ellipse((mx - 14, my - jaw_open * 0.65, mx + 14, my + jaw_open), fill=(18, 4, 8, 255))
            draw.ellipse((mx - 9, my - jaw_open * 0.38, mx + 9, my + jaw_open * 0.72), fill=add_alpha(crimson, 250))
            for tx in (-8, -3, 2, 8):
                draw.polygon([(mx + tx - 2, my - jaw_open * 0.5), (mx + tx + 2, my - jaw_open * 0.5), (mx + tx, my + 2)], fill=(242, 232, 222, 255))
                if chase:
                    draw.polygon([(mx + tx - 2, my + jaw_open * 0.75), (mx + tx + 2, my + jaw_open * 0.75), (mx + tx, my + 2)], fill=(242, 232, 222, 255))
            if chase:
                # Crimson acoustic drool strands
                draw.line((mx - 4, my + jaw_open * 0.6, mx - 6, my + jaw_open + 12), fill=add_alpha(crimson, 210), width=3)
                draw.line((mx + 5, my + jaw_open * 0.6, mx + 7, my + jaw_open + 9), fill=add_alpha(crimson, 185), width=2)
            gdraw.ellipse((mx - 24, my - 20, mx + 24, my + 24), fill=add_alpha(crimson, 185 if chase else 110))

    parts.append((hd + 0.25, draw_skull))
    parts.sort(key=lambda x: x[0])
    for _, fn in parts:
        fn()
    img = apply_painterly_shader(img, rim_col=crimson, seed=row * 19 + col * 7 + 3, grain_amt=14.0, bevel_amt=32.0)
    img = Image.alpha_composite(img, glow.filter(ImageFilter.GaussianBlur(8)))
    return img.resize((CELL, CELL), Image.Resampling.LANCZOS)


def render_watcher_cell(row, col):
    yaw = row * (math.pi / 4.0)
    img = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img, "RGBA")
    glow = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow, "RGBA")

    chase = col >= 3
    phase = (col % 3) * (math.pi * 2.0 / 3.0)
    bob = math.sin(phase) * 0.14

    cloak = (34, 24, 58)
    cloak_inner = (22, 14, 38)
    trim = (102, 68, 152)
    violet = (224, 118, 255) if chase else (182, 98, 248)
    core_col = (255, 206, 255) if chase else (232, 178, 255)

    def P(pt):
        return project(pt[0], pt[1], pt[2], yaw, cy=300.0, scale=102.0)

    base_y = 0.62 + bob
    top_x, top_y, _ = P((0.0, base_y + 1.12, 0.0))

    # Multi-layered ragged shadow robe (outer smoky mantle + tattered inner hem)
    hem_outer = []
    hem_inner = []
    for i in range(9):
        t_h = -1.0 + 2.0 * (i / 8.0)
        sway = math.sin(phase + i * 1.15) * 10.0
        hem_outer.append((top_x + t_h * 52.0 + sway, top_y + 136.0 + (22.0 if i % 2 == 1 else -4.0)))
        hem_inner.append((top_x + t_h * 38.0 - sway * 0.6, top_y + 124.0 + (16.0 if i % 2 == 0 else -4.0)))

    poly_out = [(top_x - 38, top_y + 8), (top_x + 38, top_y + 8)] + list(reversed(hem_outer))
    poly_in = [(top_x - 28, top_y + 16), (top_x + 28, top_y + 16)] + list(reversed(hem_inner))
    draw_shaded_poly(draw, poly_out, cloak, ow=6)
    draw_shaded_poly(draw, poly_in, cloak_inner, ow=3)
    # Ornate glowing violet hem rune trim
    draw.line(hem_inner[1:-1], fill=add_alpha(trim, 185), width=3)

    draw_shaded_ellipse(draw, top_x, top_y - 8, 42.0, 35.0, trim)
    draw_shaded_ellipse(draw, top_x, top_y - 4, 34.0, 28.0, (16, 10, 30))

    fdx, fdy = math.cos(yaw), math.sin(yaw)
    ex = top_x + fdx * 16.0
    ey = top_y - 2.0 + fdy * 6.0
    if fdy > -0.55:
        r_outer = 25.0 if chase else 21.0
        draw.ellipse((ex - r_outer - 5, ey - r_outer - 5, ex + r_outer + 5, ey + r_outer + 5), fill=(16, 8, 28, 255))
        draw.ellipse((ex - r_outer, ey - r_outer, ex + r_outer, ey + r_outer), fill=add_alpha(violet, 248))
        # Radial iris veins
        for vi in range(8):
            va = vi * (math.pi / 4.0) + phase * 0.3
            draw.line((ex + math.cos(va) * 8, ey + math.sin(va) * 8, ex + math.cos(va) * (r_outer - 2), ey + math.sin(va) * (r_outer - 2)), fill=(120, 32, 180, 190), width=2)
        draw.ellipse((ex - r_outer * 0.62, ey - r_outer * 0.62, ex + r_outer * 0.62, ey + r_outer * 0.62), fill=add_alpha(core_col, 255))
        draw.ellipse((ex - 4, ey - r_outer * 0.52, ex + 4, ey + r_outer * 0.52), fill=(22, 4, 40, 255))
        draw.ellipse((ex - 11, ey - 12, ex - 4, ey - 5), fill=(255, 255, 255, 250))
        gdraw.ellipse((ex - 52, ey - 52, ex + 52, ey + 52), fill=add_alpha(violet, 190 if chase else 125))

    for k in range(3):
        oa = phase + k * (math.pi * 2.0 / 3.0)
        sx, sy, _ = P((math.cos(oa) * 0.58, base_y + 0.92 + math.sin(oa * 2) * 0.14, math.sin(oa) * 0.36))
        draw.polygon([(sx, sy - 13), (sx + 8, sy), (sx, sy + 13), (sx - 8, sy)], fill=(20, 12, 34, 255))
        draw.polygon([(sx, sy - 9), (sx + 4, sy), (sx, sy + 9), (sx - 4, sy)], fill=add_alpha(violet, 248))
        gdraw.ellipse((sx - 14, sy - 14, sx + 14, sy + 14), fill=add_alpha(violet, 110))

    img = apply_painterly_shader(img, rim_col=violet, seed=row * 23 + col * 11 + 5, grain_amt=12.0, bevel_amt=28.0)
    img = Image.alpha_composite(img, glow.filter(ImageFilter.GaussianBlur(9)))
    return img.resize((CELL, CELL), Image.Resampling.LANCZOS)


def render_husk_cell(row, col):
    yaw = row * (math.pi / 4.0)
    img = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img, "RGBA")
    glow = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow, "RGBA")

    frozen = col == 0
    waking = col == 1
    phase = (col - 2) * (math.pi * 0.5) if col >= 2 else 0.0
    stride = 0.0 if frozen else (0.35 if waking else 1.28)

    porcelain = (226, 228, 232)
    crack_col = (22, 24, 32, 245)

    def P(pt):
        return project(pt[0], pt[1], pt[2], yaw, cy=298.0, scale=104.0)

    parts = []
    hip_h = 1.00 + (abs(math.sin(phase)) * 0.10 if col >= 2 else 0.0)
    lean = 0.04 if frozen else (0.20 if waking else 0.36)
    head_tilt = 0.26 if frozen else (-0.30 if waking else 0.14)

    for side in (-1, 1):
        sw = math.sin(phase + (0 if side < 0 else math.pi)) * 0.44 * stride
        lift = max(0.0, math.cos(phase + (0 if side < 0 else math.pi))) * 0.19 * stride
        p_hip = P((side * 0.17, hip_h, 0.0))
        p_knee = P((side * 0.18, hip_h * 0.50 + lift * 0.5, sw * 0.65 + 0.06))
        p_foot = P((side * 0.16, 0.05 + lift, sw))
        d_avg = (p_hip[2] + p_knee[2] + p_foot[2]) / 3.0
        parts.append((d_avg, lambda pts=[(p_hip[0], p_hip[1]), (p_knee[0], p_knee[1]), (p_foot[0], p_foot[1])]: (
            draw_seamless_limb(draw, pts, [12.0, 9.0, 6.5], porcelain, cap_start=True, cap_end=True),
            draw.line((pts[1][0] - 5, pts[1][1] - 4, pts[1][0] + 4, pts[1][1] + 6), fill=crack_col, width=2),
        )))

    tx1, ty1, td1 = P((0.0, hip_h, 0.0))
    tx2, ty2, td2 = P((0.0, hip_h + 0.72, lean))

    def draw_torso():
        poly = [
            (tx2 - 22, ty2 - 6),
            (tx2 + 22, ty2 - 6),
            (tx1 + 14, ty1 + 4),
            (tx1 - 14, ty1 + 4),
        ]
        draw_shaded_poly(draw, poly, porcelain)
        # Spiderweb porcelain stress fractures
        draw.line((tx2 - 14, ty2 - 4, tx2 - 2, ty2 + 12, tx2 + 10, ty2 + 22), fill=crack_col, width=4)
        draw.line((tx2 - 2, ty2 + 12, tx2 + 14, ty2 + 4), fill=crack_col, width=3)
        draw.line((tx2 - 2, ty2 + 12, tx2 - 11, ty2 + 28), fill=crack_col, width=2)

    parts.append(((td1 + td2) * 0.5, draw_torso))

    for side in (-1, 1):
        sh = (side * 0.26, hip_h + 0.68, lean)
        if frozen:
            el = (side * 0.38, hip_h + 0.45, lean + 0.12)
            hand = (side * 0.24, hip_h + 0.85, lean + 0.28)
        else:
            reach = 0.58 if col >= 2 else 0.32
            sw = -math.sin(phase + (0 if side < 0 else math.pi)) * 0.30 * stride
            el = (side * 0.34, hip_h + 0.48, lean + reach * 0.45 + sw * 0.4)
            hand = (side * 0.28, hip_h + 0.56, lean + reach + sw)
        p_sh, p_el, p_hand = P(sh), P(el), P(hand)
        d_arm = (p_sh[2] + p_el[2] + p_hand[2]) / 3.0 + 0.06
        parts.append((d_arm, lambda pts=[(p_sh[0], p_sh[1]), (p_el[0], p_el[1]), (p_hand[0], p_hand[1])]: draw_seamless_limb(draw, pts, [9.0, 6.8, 4.8], porcelain, cap_start=True, cap_end=True)))

    hx, hy, hd = P((head_tilt * 0.25, hip_h + 1.02, lean + 0.08))
    fdx, fdy = math.cos(yaw), math.sin(yaw)

    def draw_head():
        draw_shaded_ellipse(draw, hx, hy, 22.5, 26.5, porcelain)
        if fdy > -0.30:
            fx = hx + fdx * 9.0
            draw.ellipse((fx - 12, hy - 8, fx - 3, hy + 5), fill=(8, 10, 16, 255))
            draw.ellipse((fx + 3, hy - 8, fx + 12, hy + 5), fill=(8, 10, 16, 255))
            draw.line((fx - 7, hy + 4, fx - 10, hy + 19), fill=(22, 26, 38, 225), width=3)
            draw.line((fx + 7, hy + 4, fx + 10, hy + 19), fill=(22, 26, 38, 225), width=3)
            if not frozen:
                draw.ellipse((fx - 6.5, hy + 8, fx + 6.5, hy + 21), fill=(8, 10, 16, 255))
            draw.line((fx - 11, hy - 23, fx - 2, hy - 11, fx + 5, hy - 16), fill=crack_col, width=3)
            draw.line((fx - 2, hy - 11, fx + 10, hy - 6), fill=crack_col, width=2)
        if frozen:
            gdraw.ellipse((hx - 32, hy - 32, hx + 32, hy + 32), fill=(140, 214, 255, 78))

    parts.append((hd + 0.30, draw_head))
    parts.sort(key=lambda x: x[0])
    for _, fn in parts:
        fn()
    img = apply_painterly_shader(img, rim_col=(186, 224, 255), seed=row * 29 + col * 13 + 7, grain_amt=12.0, bevel_amt=28.0)
    img = Image.alpha_composite(img, glow.filter(ImageFilter.GaussianBlur(7)))
    return img.resize((CELL, CELL), Image.Resampling.LANCZOS)


def render_lurker_cell(row, col):
    yaw = row * (math.pi / 4.0)
    img = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img, "RGBA")
    glow = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow, "RGBA")

    disguised = col <= 1
    waking = col == 2
    phase = (col - 3) * (math.pi * 2.0 / 3.0) if col >= 3 else 0.0

    chitin = (40, 32, 28)
    shell = (80, 58, 40)
    amber = (248, 166, 26)

    def P(pt):
        return project(pt[0], pt[1], pt[2], yaw, cy=286.0, scale=102.0)

    cx, cy, _ = P((0.0, 0.30 if disguised else 0.48, 0.0))
    if disguised:
        pulse = 1.0 if col == 1 else 0.55
        draw_shaded_ellipse(draw, cx, cy, 38.0, 28.0, chitin)
        draw_shaded_ellipse(draw, cx, cy - 5, 29.0, 20.0, shell)
        draw.arc((cx - 22, cy - 14, cx + 22, cy + 12), 190, 350, fill=add_alpha(amber, int(215 * pulse)), width=5)
        gdraw.ellipse((cx - 26, cy - 20, cx + 26, cy + 16), fill=add_alpha(amber, int(105 * pulse)))
    else:
        parts = []
        for side in (-1, 1):
            for idx, z_off in enumerate((-0.36, 0.0, 0.36)):
                sw = math.sin(phase + idx * 1.4 + (0 if side < 0 else math.pi)) * (0.26 if not waking else 0.08)
                p_r = P((side * 0.22, 0.44, z_off * 0.65))
                p_k = P((side * 0.64, 0.80 if not waking else 0.62, z_off + sw * 0.6))
                p_f = P((side * 0.86, 0.04, z_off * 1.28 + sw))
                d_leg = (p_r[2] + p_k[2] + p_f[2]) / 3.0
                parts.append((d_leg, lambda pts=[(p_r[0], p_r[1]), (p_k[0], p_k[1]), (p_f[0], p_f[1])]: draw_seamless_limb(draw, pts, [9.4, 7.0, 3.0], chitin, cap_start=True, cap_end=True)))

        abx, aby, abd = P((0.0, 0.52, -0.26))
        thx, thy, thd = P((0.0, 0.50, 0.22))

        def draw_carapace():
            draw_shaded_ellipse(draw, abx, aby, 33.0, 26.0, shell)
            draw_shaded_ellipse(draw, thx, thy, 27.0, 23.0, chitin)
            for ox, oy in ((-11, -6), (0, -11), (11, -6), (0, 2)):
                draw.ellipse((abx + ox - 5.5, aby + oy - 5.5, abx + ox + 5.5, aby + oy + 5.5), fill=add_alpha(amber, 248))
                gdraw.ellipse((abx + ox - 13, aby + oy - 13, abx + ox + 13, aby + oy + 13), fill=add_alpha(amber, 130))
            fdx, fdy = math.cos(yaw), math.sin(yaw)
            mx, my = thx + fdx * 18.0, thy + fdy * 10.0 + 4.0
            for s in (-1, 1):
                draw_seamless_limb(draw, [(mx + s * 8, my), (mx + fdx * 18 + s * 14, my + fdy * 12 + 5)], [5.5, 2.2], (222, 184, 112), ow=2.2, cap_start=True, cap_end=True)
            for ox, oy in ((-10, -8), (-4, -10), (4, -10), (10, -8), (-5, -4), (5, -4)):
                draw.ellipse((mx + ox - 2.6, my + oy - 2.6, mx + ox + 2.6, my + oy + 2.6), fill=(255, 224, 82, 255))
            gdraw.ellipse((mx - 22, my - 20, mx + 22, my + 12), fill=add_alpha(amber, 145))

        parts.append((max(abd, thd) + 0.15, draw_carapace))
        parts.sort(key=lambda x: x[0])
        for _, fn in parts:
            fn()

    img = apply_painterly_shader(img, rim_col=amber, seed=row * 31 + col * 17 + 9, grain_amt=14.0, bevel_amt=30.0)
    img = Image.alpha_composite(img, glow.filter(ImageFilter.GaussianBlur(8)))
    return img.resize((CELL, CELL), Image.Resampling.LANCZOS)


def render_warden_cell(row, col):
    yaw = row * (math.pi / 4.0)
    img = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img, "RGBA")
    glow = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow, "RGBA")

    charge = col >= 3
    phase = (col % 3) * (math.pi * 2.0 / 3.0)
    stride = 1.05 if charge else 0.68
    bob = abs(math.sin(phase)) * 0.09

    armor = (44, 50, 62)
    dark_steel = (26, 28, 36)
    hazard = (232, 156, 24)
    crimson = (252, 46, 72)

    def P(pt):
        return project(pt[0], pt[1], pt[2], yaw, cy=306.0, scale=104.0)

    parts = []
    hip_h = 0.96 + bob
    lean = 0.25 if charge else 0.08

    for side in (-1, 1):
        sw = math.sin(phase + (0 if side < 0 else math.pi)) * 0.32 * stride
        lift = max(0.0, math.cos(phase + (0 if side < 0 else math.pi))) * 0.13 * stride
        p_hip = P((side * 0.26, hip_h, 0.0))
        p_knee = P((side * 0.28, hip_h * 0.50 + lift * 0.4, sw * 0.6 + 0.08))
        p_foot = P((side * 0.28, 0.06 + lift, sw + 0.06))
        p_toe = P((side * 0.28, 0.04 + lift, sw + 0.26))
        d_leg = (p_hip[2] + p_knee[2] + p_foot[2]) / 3.0

        def draw_wleg(p_hip=p_hip, p_knee=p_knee, p_foot=p_foot, p_toe=p_toe):
            draw_seamless_limb(draw, [(p_hip[0], p_hip[1]), (p_knee[0], p_knee[1]), (p_foot[0], p_foot[1])], [18.5, 16.0, 14.5], armor, cap_start=True, cap_end=False)
            draw_sculpted_boot(draw, (p_foot[0], p_foot[1]), (p_toe[0], p_toe[1]), dark_steel)

        parts.append((d_leg, draw_wleg))

    tx1, ty1, td1 = P((0.0, hip_h, 0.0))
    tx2, ty2, td2 = P((0.0, hip_h + 0.88, lean))

    def draw_chest():
        poly = [
            (tx2 - 42, ty2 - 8),
            (tx2 + 42, ty2 - 8),
            (tx1 + 30, ty1 + 10),
            (tx1 - 30, ty1 + 10),
        ]
        draw_shaded_poly(draw, poly, dark_steel, ow=6)
        plate = [
            (tx2 - 34, ty2 - 4),
            (tx2 + 34, ty2 - 4),
            (tx1 + 22, ty1 - 2),
            (tx1 - 22, ty1 - 2),
        ]
        draw_shaded_poly(draw, plate, armor, ow=4)
        # Armor rivets & diagonal battle scratch
        for rx, ry in ((tx2 - 26, ty2 + 2), (tx2 + 26, ty2 + 2), (tx1 - 16, ty1 - 6), (tx1 + 16, ty1 - 6)):
            draw.ellipse((rx - 3, ry - 3, rx + 3, ry + 3), fill=(96, 108, 126, 235))
        draw.line((tx2 - 22, ty2 + 12, tx2 - 4, ty2 + 28), fill=(116, 126, 142, 200), width=3)

        fdx, fdy = math.cos(yaw), math.sin(yaw)
        if fdy > -0.40:
            fx = tx2 + fdx * 12.0
            fy = ty2 + 10.0
            draw.rounded_rectangle((fx - 15, fy - 11, fx + 15, fy + 11), radius=5, fill=(24, 6, 12, 255), outline=INK, width=3)
            draw.rounded_rectangle((fx - 11, fy - 7, fx + 11, fy + 7), radius=3, fill=add_alpha(crimson, 252))
            # Furnace heat grille bars
            for gx in (-5, 0, 5):
                draw.line((fx + gx, fy - 7, fx + gx, fy + 7), fill=(26, 6, 10, 220), width=2)
            gdraw.ellipse((fx - 30, fy - 24, fx + 30, fy + 24), fill=add_alpha(crimson, 175 if charge else 115))

    parts.append(((td1 + td2) * 0.5, draw_chest))

    for side in (-1, 1):
        sw = -math.sin(phase + (0 if side < 0 else math.pi)) * 0.30 * stride
        p_sh = P((side * 0.48, hip_h + 0.86, lean * 0.9))
        p_el = P((side * 0.56, hip_h + 0.42, lean + sw * 0.5 + (0.22 if charge else 0.0)))
        p_fist = P((side * 0.48, hip_h + 0.04 + (0.30 if charge else 0.0), lean + sw + (0.48 if charge else 0.14)))
        d_arm = (p_sh[2] + p_el[2] + p_fist[2]) / 3.0 + 0.10

        def draw_warm(p_sh=p_sh, p_el=p_el, p_fist=p_fist):
            draw_seamless_limb(draw, [(p_sh[0], p_sh[1]), (p_el[0], p_el[1]), (p_fist[0], p_fist[1])], [16.0, 14.5, 16.5], dark_steel, cap_start=True, cap_end=False)
            sx, sy = p_sh[0], p_sh[1]
            pauld = [(sx - 23, sy - 15), (sx + 23, sy - 15), (sx + 25, sy + 12), (sx - 25, sy + 12)]
            draw_shaded_poly(draw, pauld, armor, ow=4)
            # Weathered hazard stripes + heavy shoulder bolts
            draw.line((sx - 17, sy - 4, sx + 17, sy + 4), fill=add_alpha(hazard, 242), width=6)
            draw.ellipse((sx - 15, sy - 10, sx - 10, sy - 5), fill=(116, 128, 148, 240))
            draw.ellipse((sx + 10, sy - 10, sx + 15, sy - 5), fill=(116, 128, 148, 240))
            fx, fy = p_fist[0], p_fist[1]
            draw.rounded_rectangle((fx - 15, fy - 14, fx + 15, fy + 14), radius=6, fill=shade(armor, 1.05), outline=INK, width=4)
            draw.rectangle((fx - 7, fy - 4, fx + 7, fy + 4), fill=add_alpha(crimson, 250))
            gdraw.ellipse((fx - 18, fy - 18, fx + 18, fy + 18), fill=add_alpha(crimson, 130 if charge else 75))

        parts.append((d_arm, draw_warm))

    hx, hy, hd = P((0.0, hip_h + 1.24, lean + 0.08))
    fdx, fdy = math.cos(yaw), math.sin(yaw)

    def draw_helm():
        helm = [(hx - 23, hy - 22), (hx + 23, hy - 22), (hx + 25, hy + 16), (hx + 14, hy + 24), (hx - 14, hy + 24), (hx - 25, hy + 16)]
        draw_shaded_poly(draw, helm, armor, ow=5)
        if fdy > -0.35:
            vx = hx + fdx * 11.0
            vy = hy + 1.0
            draw.rectangle((vx - 16, vy - 5, vx + 16, vy + 5), fill=(20, 4, 8, 255))
            draw.rectangle((vx - 13, vy - 3, vx + 13, vy + 3), fill=(255, 62, 88, 255))
            gdraw.ellipse((vx - 30, vy - 20, vx + 30, vy + 20), fill=add_alpha(crimson, 200 if charge else 135))

    parts.append((hd + 0.35, draw_helm))
    parts.sort(key=lambda x: x[0])
    for _, fn in parts:
        fn()
    img = apply_painterly_shader(img, rim_col=crimson, seed=row * 37 + col * 19 + 13, grain_amt=13.0, bevel_amt=32.0)
    img = Image.alpha_composite(img, glow.filter(ImageFilter.GaussianBlur(9)))
    return img.resize((CELL, CELL), Image.Resampling.LANCZOS)


def _dispatch(args):
    kind, r, c = args
    if kind == "stalker":
        return render_stalker_cell(r, c)
    if kind == "watcher":
        return render_watcher_cell(r, c)
    if kind == "husk":
        return render_husk_cell(r, c)
    if kind == "lurker":
        return render_lurker_cell(r, c)
    return render_warden_cell(r, c)


def build_all_monsters():
    kinds = ["stalker", "watcher", "husk", "lurker", "warden"]
    with ProcessPoolExecutor() as pool:
        for k in kinds:
            jobs = [(k, r, c) for r in range(8) for c in range(6)]
            cells = list(pool.map(_dispatch, jobs))
            sheet = Image.new("RGBA", (CELL * 6, CELL * 8), (0, 0, 0, 0))
            for idx, cell in enumerate(cells):
                r, c = divmod(idx, 6)
                sheet.paste(cell, (c * CELL, r * CELL))
            out = os.path.join(OUT_DIR, f"{k}_sheet.png")
            sheet.save(out, optimize=True)
            print(f"MONSTER_HD_V34_OK {k}_sheet.png ({os.path.getsize(out) // 1024} KB)")


if __name__ == "__main__":
    build_all_monsters()
