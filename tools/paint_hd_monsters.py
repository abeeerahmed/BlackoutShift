"""High-Craft Illustrated 2.5D Monster Sprite Sheet Painter (v3.3 — Seamless Limbs).

Generates all 5 horror monster sheets (768x1024, 6 cols x 8 rows, 128x128/cell)
rendered at 3x supersampling (384x384 -> LANCZOS -> 128x128) using unified seamless
multi-segment limb silhouettes (ZERO ball-joint circles!).
"""

import math
import os
from concurrent.futures import ProcessPoolExecutor
from PIL import Image, ImageDraw, ImageFilter

from paint_hd_operators import (
    INK,
    add_alpha,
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
    stride = 1.15 if chase else 0.72
    hunch = 0.56 if chase else 0.36
    bob = abs(math.sin(phase)) * (0.11 if chase else 0.05)

    skin = (58, 48, 52)
    rib = (118, 96, 94)
    crimson = (239, 52, 62)

    def P(pt):
        return project(pt[0], pt[1], pt[2], yaw, cy=300.0, scale=104.0)

    parts = []
    hip_h = 0.88 + bob
    pelvis = (0.0, hip_h, -0.10)
    mid_spine = (0.0, hip_h + 0.42, hunch * 0.45)
    chest = (0.0, hip_h + 0.68, hunch * 0.85)
    head = (0.0, hip_h + 0.62, hunch + 0.34)

    # Seamless digitigrade predator legs (zero knee/ankle circles!)
    for side in (-1, 1):
        sw = math.sin(phase + (0 if side < 0 else math.pi)) * 0.38 * stride
        lift = max(0.0, math.cos(phase + (0 if side < 0 else math.pi))) * 0.16 * stride
        p_hip = P((side * 0.22, hip_h, -0.10))
        p_knee = P((side * 0.28, hip_h * 0.55 + lift * 0.5, sw * 0.6 + 0.16))
        p_ank = P((side * 0.24, 0.28 + lift, sw * 0.8 - 0.14))
        p_foot = P((side * 0.24, 0.05 + lift * 0.5, sw + 0.12))
        d_avg = (p_hip[2] + p_knee[2] + p_ank[2] + p_foot[2]) * 0.25
        parts.append((d_avg, lambda pts=[(p_hip[0], p_hip[1]), (p_knee[0], p_knee[1]), (p_ank[0], p_ank[1]), (p_foot[0], p_foot[1])]: draw_seamless_limb(draw, pts, [13.0, 9.8, 7.6, 5.8], skin, cap_start=True, cap_end=True)))

    # Gaunt ribbed torso
    px1, py1, pd1 = P(pelvis)
    px2, py2, pd2 = P(mid_spine)
    px3, py3, pd3 = P(chest)

    def draw_body():
        draw_seamless_limb(draw, [(px1, py1), (px2, py2), (px3, py3)], [14.0, 18.5, 23.0], skin, cap_start=True, cap_end=True)
        for t_i in (0.28, 0.52, 0.76):
            rx = px2 + (px3 - px2) * t_i
            ry = py2 + (py3 - py2) * t_i
            draw.arc((rx - 18, ry - 8, rx + 18, ry + 10), 10, 170, fill=add_alpha(rib, 225), width=5)
            draw.ellipse((rx - 4, ry - 14, rx + 4, ry - 6), fill=add_alpha(crimson, 240))
            gdraw.ellipse((rx - 11, ry - 21, rx + 11, ry + 1), fill=add_alpha(crimson, 115))

    parts.append(((pd1 + pd2 + pd3) / 3.0, draw_body))

    # Seamless jagged clawed arms
    for side in (-1, 1):
        arm_sw = -math.sin(phase + (0 if side < 0 else math.pi)) * 0.34 * stride
        reach = 0.45 if chase else 0.18
        p_sh = P((side * 0.30, hip_h + 0.64, hunch * 0.85))
        p_el = P((side * 0.46, hip_h + 0.30, hunch * 0.7 + arm_sw * 0.4 + reach * 0.4))
        p_hand = P((side * 0.38, hip_h - 0.08 + (0.22 if chase else 0.0), hunch * 0.9 + arm_sw + reach))
        p_tip = P((side * 0.40, hip_h - 0.22 + (0.22 if chase else 0.0), hunch * 0.9 + arm_sw + reach + 0.28))
        d_arm = (p_sh[2] + p_el[2] + p_hand[2]) / 3.0 + 0.06

        def draw_arm(p_sh=p_sh, p_el=p_el, p_hand=p_hand, p_tip=p_tip):
            draw_seamless_limb(draw, [(p_sh[0], p_sh[1]), (p_el[0], p_el[1]), (p_hand[0], p_hand[1])], [10.5, 8.0, 5.8], skin, cap_start=True, cap_end=False)
            for off in (-7, 0, 7):
                draw.line((p_hand[0] + off * 0.4, p_hand[1], p_tip[0] + off, p_tip[1]), fill=(12, 10, 12, 255), width=6)
                draw.line((p_hand[0] + off * 0.4, p_hand[1], p_tip[0] + off, p_tip[1]), fill=(178, 42, 48, 255) if chase else (150, 140, 145, 255), width=2)

        parts.append((d_arm, draw_arm))

    # Blind eyeless predator skull + crimson acoustic maw
    hx, hy, hd = P(head)
    fdx, fdy = math.cos(yaw), math.sin(yaw)

    def draw_skull():
        draw_shaded_ellipse(draw, hx, hy, 22.0, 20.0, shade(skin, 1.08))
        draw_shaded_ellipse(draw, hx - fdx * 5, hy - 8, 17.0, 11.0, rib)
        if fdy > -0.35:
            mx = hx + fdx * 11.0
            my = hy + 5.0
            jaw_open = 13.0 if chase else 7.5
            draw.ellipse((mx - 12, my - jaw_open * 0.6, mx + 12, my + jaw_open), fill=(18, 4, 8, 255))
            draw.ellipse((mx - 8, my - jaw_open * 0.35, mx + 8, my + jaw_open * 0.7), fill=add_alpha(crimson, 245))
            for tx in (-7, -2, 3, 7):
                draw.polygon([(mx + tx - 2, my - jaw_open * 0.45), (mx + tx + 2, my - jaw_open * 0.45), (mx + tx, my + 1)], fill=(235, 225, 215, 255))
            gdraw.ellipse((mx - 22, my - 18, mx + 22, my + 22), fill=add_alpha(crimson, 170 if chase else 100))

    parts.append((hd + 0.25, draw_skull))
    parts.sort(key=lambda x: x[0])
    for _, fn in parts:
        fn()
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
    bob = math.sin(phase) * 0.12

    cloak = (36, 26, 58)
    trim = (92, 62, 138)
    violet = (216, 114, 255) if chase else (178, 96, 246)
    core_col = (255, 196, 255) if chase else (228, 170, 255)

    def P(pt):
        return project(pt[0], pt[1], pt[2], yaw, cy=300.0, scale=102.0)

    base_y = 0.62 + bob
    top_x, top_y, _ = P((0.0, base_y + 1.12, 0.0))
    mid_x, mid_y, _ = P((0.0, base_y + 0.55, 0.0))
    hem_pts = []
    for i in range(7):
        t_h = -1.0 + 2.0 * (i / 6.0)  # Left (-1) to Right (+1) directly in screen space!
        sway = math.sin(phase + i * 1.1) * 9.0
        hx = top_x + t_h * 48.0 + sway
        hy = top_y + 132.0 + (18.0 if i % 2 == 1 else 0.0)
        hem_pts.append((hx, hy))

    poly = [(top_x - 36, top_y + 10), (top_x + 36, top_y + 10)] + list(reversed(hem_pts))
    draw_shaded_poly(draw, poly, cloak, ow=6)
    draw_shaded_ellipse(draw, top_x, top_y - 8, 40.0, 34.0, trim)
    draw_shaded_ellipse(draw, top_x, top_y - 4, 32.0, 27.0, (18, 12, 32))

    fdx, fdy = math.cos(yaw), math.sin(yaw)
    ex = top_x + fdx * 16.0
    ey = top_y - 2.0 + fdy * 6.0
    if fdy > -0.55:
        r_outer = 24.0 if chase else 20.0
        draw.ellipse((ex - r_outer - 4, ey - r_outer - 4, ex + r_outer + 4, ey + r_outer + 4), fill=(18, 10, 32, 255))
        draw.ellipse((ex - r_outer, ey - r_outer, ex + r_outer, ey + r_outer), fill=add_alpha(violet, 245))
        draw.ellipse((ex - r_outer * 0.62, ey - r_outer * 0.62, ex + r_outer * 0.62, ey + r_outer * 0.62), fill=add_alpha(core_col, 255))
        draw.ellipse((ex - 4, ey - r_outer * 0.5, ex + 4, ey + r_outer * 0.5), fill=(26, 6, 44, 255))
        draw.ellipse((ex - 11, ey - 12, ex - 4, ey - 5), fill=(255, 255, 255, 245))
        gdraw.ellipse((ex - 48, ey - 48, ex + 48, ey + 48), fill=add_alpha(violet, 175 if chase else 115))

    for k in range(3):
        oa = phase + k * (math.pi * 2.0 / 3.0)
        sx, sy, _ = P((math.cos(oa) * 0.56, base_y + 0.92 + math.sin(oa * 2) * 0.12, math.sin(oa) * 0.35))
        draw.polygon([(sx, sy - 12), (sx + 7, sy), (sx, sy + 12), (sx - 7, sy)], fill=(20, 14, 34, 255))
        draw.polygon([(sx, sy - 8), (sx + 4, sy), (sx, sy + 8), (sx - 4, sy)], fill=add_alpha(violet, 240))
        gdraw.ellipse((sx - 12, sy - 12, sx + 12, sy + 12), fill=add_alpha(violet, 95))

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
    stride = 0.0 if frozen else (0.35 if waking else 1.25)

    porcelain = (224, 228, 236)
    crack_col = (24, 28, 36, 245)

    def P(pt):
        return project(pt[0], pt[1], pt[2], yaw, cy=298.0, scale=104.0)

    parts = []
    hip_h = 1.00 + (abs(math.sin(phase)) * 0.09 if col >= 2 else 0.0)
    lean = 0.04 if frozen else (0.18 if waking else 0.34)
    head_tilt = 0.24 if frozen else (-0.28 if waking else 0.12)

    # Seamless porcelain mannequin legs (zero knee bubbles!)
    for side in (-1, 1):
        sw = math.sin(phase + (0 if side < 0 else math.pi)) * 0.42 * stride
        lift = max(0.0, math.cos(phase + (0 if side < 0 else math.pi))) * 0.18 * stride
        p_hip = P((side * 0.17, hip_h, 0.0))
        p_knee = P((side * 0.18, hip_h * 0.50 + lift * 0.5, sw * 0.65 + 0.06))
        p_foot = P((side * 0.16, 0.05 + lift, sw))
        d_avg = (p_hip[2] + p_knee[2] + p_foot[2]) / 3.0
        parts.append((d_avg, lambda pts=[(p_hip[0], p_hip[1]), (p_knee[0], p_knee[1]), (p_foot[0], p_foot[1])]: draw_seamless_limb(draw, pts, [11.8, 9.0, 6.5], porcelain, cap_start=True, cap_end=True)))

    # Slender fractured porcelain torso
    tx1, ty1, td1 = P((0.0, hip_h, 0.0))
    tx2, ty2, td2 = P((0.0, hip_h + 0.72, lean))

    def draw_torso():
        poly = [
            (tx2 - 21, ty2 - 6),
            (tx2 + 21, ty2 - 6),
            (tx1 + 14, ty1 + 4),
            (tx1 - 14, ty1 + 4),
        ]
        draw_shaded_poly(draw, poly, porcelain)
        draw.line((tx2 - 12, ty2 - 4, tx2 - 2, ty2 + 10, tx2 + 9, ty2 + 20), fill=crack_col, width=4)
        draw.line((tx2 - 2, ty2 + 10, tx2 + 12, ty2 + 4), fill=crack_col, width=3)

    parts.append(((td1 + td2) * 0.5, draw_torso))

    # Seamless contorted reaching arms
    for side in (-1, 1):
        sh = (side * 0.26, hip_h + 0.68, lean)
        if frozen:
            el = (side * 0.38, hip_h + 0.45, lean + 0.12)
            hand = (side * 0.24, hip_h + 0.85, lean + 0.28)
        else:
            reach = 0.55 if col >= 2 else 0.30
            sw = -math.sin(phase + (0 if side < 0 else math.pi)) * 0.28 * stride
            el = (side * 0.34, hip_h + 0.48, lean + reach * 0.45 + sw * 0.4)
            hand = (side * 0.28, hip_h + 0.56, lean + reach + sw)
        p_sh, p_el, p_hand = P(sh), P(el), P(hand)
        d_arm = (p_sh[2] + p_el[2] + p_hand[2]) / 3.0 + 0.06
        parts.append((d_arm, lambda pts=[(p_sh[0], p_sh[1]), (p_el[0], p_el[1]), (p_hand[0], p_hand[1])]: draw_seamless_limb(draw, pts, [8.8, 6.8, 4.8], porcelain, cap_start=True, cap_end=True)))

    hx, hy, hd = P((head_tilt * 0.25, hip_h + 1.02, lean + 0.08))
    fdx, fdy = math.cos(yaw), math.sin(yaw)

    def draw_head():
        draw_shaded_ellipse(draw, hx, hy, 22.0, 26.0, porcelain)
        if fdy > -0.30:
            fx = hx + fdx * 9.0
            draw.ellipse((fx - 11, hy - 7, fx - 3, hy + 4), fill=(10, 12, 18, 255))
            draw.ellipse((fx + 3, hy - 7, fx + 11, hy + 4), fill=(10, 12, 18, 255))
            draw.line((fx - 7, hy + 3, fx - 9, hy + 16), fill=(26, 30, 42, 210), width=3)
            draw.line((fx + 7, hy + 3, fx + 9, hy + 16), fill=(26, 30, 42, 210), width=3)
            if not frozen:
                draw.ellipse((fx - 6, hy + 8, fx + 6, hy + 20), fill=(10, 12, 18, 255))
            draw.line((fx - 10, hy - 22, fx - 2, hy - 12, fx + 4, hy - 16), fill=crack_col, width=3)
        if frozen:
            gdraw.ellipse((hx - 30, hy - 30, hx + 30, hy + 30), fill=(140, 210, 255, 70))

    parts.append((hd + 0.30, draw_head))
    parts.sort(key=lambda x: x[0])
    for _, fn in parts:
        fn()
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

    chitin = (42, 34, 30)
    shell = (76, 56, 40)
    amber = (245, 162, 28)

    def P(pt):
        return project(pt[0], pt[1], pt[2], yaw, cy=286.0, scale=102.0)

    cx, cy, _ = P((0.0, 0.30 if disguised else 0.48, 0.0))
    if disguised:
        pulse = 1.0 if col == 1 else 0.55
        draw_shaded_ellipse(draw, cx, cy, 38.0, 28.0, chitin)
        draw_shaded_ellipse(draw, cx, cy - 5, 29.0, 20.0, shell)
        draw.arc((cx - 22, cy - 14, cx + 22, cy + 12), 190, 350, fill=add_alpha(amber, int(210 * pulse)), width=5)
        gdraw.ellipse((cx - 26, cy - 20, cx + 26, cy + 16), fill=add_alpha(amber, int(95 * pulse)))
    else:
        parts = []
        # 6 seamless tapered arachnid spider legs
        for side in (-1, 1):
            for idx, z_off in enumerate((-0.34, 0.0, 0.34)):
                sw = math.sin(phase + idx * 1.4 + (0 if side < 0 else math.pi)) * (0.24 if not waking else 0.08)
                p_r = P((side * 0.22, 0.44, z_off * 0.65))
                p_k = P((side * 0.62, 0.78 if not waking else 0.62, z_off + sw * 0.6))
                p_f = P((side * 0.84, 0.04, z_off * 1.25 + sw))
                d_leg = (p_r[2] + p_k[2] + p_f[2]) / 3.0
                parts.append((d_leg, lambda pts=[(p_r[0], p_r[1]), (p_k[0], p_k[1]), (p_f[0], p_f[1])]: draw_seamless_limb(draw, pts, [9.2, 6.8, 3.2], chitin, cap_start=True, cap_end=True)))

        abx, aby, abd = P((0.0, 0.52, -0.26))
        thx, thy, thd = P((0.0, 0.50, 0.22))

        def draw_carapace():
            draw_shaded_ellipse(draw, abx, aby, 32.0, 25.0, shell)
            draw_shaded_ellipse(draw, thx, thy, 26.0, 22.0, chitin)
            for ox, oy in ((-10, -6), (0, -10), (10, -6)):
                draw.ellipse((abx + ox - 5, aby + oy - 5, abx + ox + 5, aby + oy + 5), fill=add_alpha(amber, 245))
                gdraw.ellipse((abx + ox - 12, aby + oy - 12, abx + ox + 12, aby + oy + 12), fill=add_alpha(amber, 120))
            fdx, fdy = math.cos(yaw), math.sin(yaw)
            mx, my = thx + fdx * 18.0, thy + fdy * 10.0 + 4.0
            for s in (-1, 1):
                draw_seamless_limb(draw, [(mx + s * 8, my), (mx + fdx * 16 + s * 13, my + fdy * 12 + 4)], [5.2, 2.2], (210, 175, 110), ow=2.2, cap_start=True, cap_end=True)
            for ox in (-9, -3, 3, 9):
                draw.ellipse((mx + ox - 3, my - 8, mx + ox + 3, my - 2), fill=(255, 215, 72, 255))
            gdraw.ellipse((mx - 20, my - 18, mx + 20, my + 12), fill=add_alpha(amber, 130))

        parts.append((max(abd, thd) + 0.15, draw_carapace))
        parts.sort(key=lambda x: x[0])
        for _, fn in parts:
            fn()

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
    stride = 1.0 if charge else 0.65
    bob = abs(math.sin(phase)) * 0.08

    armor = (44, 48, 58)
    dark_steel = (28, 30, 38)
    hazard = (224, 152, 28)
    crimson = (248, 48, 72)

    def P(pt):
        return project(pt[0], pt[1], pt[2], yaw, cy=306.0, scale=104.0)

    parts = []
    hip_h = 0.96 + bob
    lean = 0.24 if charge else 0.08

    # Seamless armored juggernaut legs + heavy flat-soled mech boots
    for side in (-1, 1):
        sw = math.sin(phase + (0 if side < 0 else math.pi)) * 0.30 * stride
        lift = max(0.0, math.cos(phase + (0 if side < 0 else math.pi))) * 0.12 * stride
        p_hip = P((side * 0.26, hip_h, 0.0))
        p_knee = P((side * 0.28, hip_h * 0.50 + lift * 0.4, sw * 0.6 + 0.08))
        p_foot = P((side * 0.28, 0.06 + lift, sw + 0.06))
        p_toe = P((side * 0.28, 0.04 + lift, sw + 0.26))
        d_leg = (p_hip[2] + p_knee[2] + p_foot[2]) / 3.0

        def draw_wleg(p_hip=p_hip, p_knee=p_knee, p_foot=p_foot, p_toe=p_toe):
            draw_seamless_limb(draw, [(p_hip[0], p_hip[1]), (p_knee[0], p_knee[1]), (p_foot[0], p_foot[1])], [18.5, 16.0, 14.5], armor, cap_start=True, cap_end=False)
            draw_sculpted_boot(draw, (p_foot[0], p_foot[1]), (p_toe[0], p_toe[1]), dark_steel)

        parts.append((d_leg, draw_wleg))

    # Heavy angular armored juggernaut torso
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
        fdx, fdy = math.cos(yaw), math.sin(yaw)
        if fdy > -0.40:
            fx = tx2 + fdx * 12.0
            fy = ty2 + 10.0
            draw.rounded_rectangle((fx - 14, fy - 10, fx + 14, fy + 10), radius=5, fill=(24, 6, 12, 255), outline=INK, width=3)
            draw.rounded_rectangle((fx - 10, fy - 6, fx + 10, fy + 6), radius=3, fill=add_alpha(crimson, 250))
            gdraw.ellipse((fx - 28, fy - 22, fx + 28, fy + 22), fill=add_alpha(crimson, 160 if charge else 105))

    parts.append(((td1 + td2) * 0.5, draw_chest))

    # Seamless armored arms + angular hazard pauldrons + squared hydraulic gauntlets
    for side in (-1, 1):
        sw = -math.sin(phase + (0 if side < 0 else math.pi)) * 0.28 * stride
        p_sh = P((side * 0.48, hip_h + 0.86, lean * 0.9))
        p_el = P((side * 0.56, hip_h + 0.42, lean + sw * 0.5 + (0.20 if charge else 0.0)))
        p_fist = P((side * 0.48, hip_h + 0.04 + (0.28 if charge else 0.0), lean + sw + (0.45 if charge else 0.14)))
        d_arm = (p_sh[2] + p_el[2] + p_fist[2]) / 3.0 + 0.10

        def draw_warm(p_sh=p_sh, p_el=p_el, p_fist=p_fist):
            draw_seamless_limb(draw, [(p_sh[0], p_sh[1]), (p_el[0], p_el[1]), (p_fist[0], p_fist[1])], [16.0, 14.5, 16.5], dark_steel, cap_start=True, cap_end=False)
            # Angular armored shoulder pauldron
            sx, sy = p_sh[0], p_sh[1]
            pauld = [(sx - 22, sy - 14), (sx + 22, sy - 14), (sx + 24, sy + 12), (sx - 24, sy + 12)]
            draw_shaded_poly(draw, pauld, armor, ow=4)
            draw.line((sx - 16, sy - 3, sx + 16, sy + 4), fill=add_alpha(hazard, 240), width=6)
            # Squared hydraulic gauntlet fist
            fx, fy = p_fist[0], p_fist[1]
            draw.rounded_rectangle((fx - 15, fy - 14, fx + 15, fy + 14), radius=6, fill=shade(armor, 1.05), outline=INK, width=4)
            draw.rectangle((fx - 6, fy - 4, fx + 6, fy + 4), fill=add_alpha(crimson, 245))
            gdraw.ellipse((fx - 16, fy - 16, fx + 16, fy + 16), fill=add_alpha(crimson, 115 if charge else 65))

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
            gdraw.ellipse((vx - 28, vy - 18, vx + 28, vy + 18), fill=add_alpha(crimson, 185 if charge else 125))

    parts.append((hd + 0.35, draw_helm))
    parts.sort(key=lambda x: x[0])
    for _, fn in parts:
        fn()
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
            print(f"MONSTER_HD_V33_OK {k}_sheet.png ({os.path.getsize(out) // 1024} KB)")


if __name__ == "__main__":
    build_all_monsters()
