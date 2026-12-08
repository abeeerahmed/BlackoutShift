"""High-Craft Painterly 2.5D Operator Sprite Sheet Painter (v3.4 — Textured PBR + Secondary Motion).

Generates all 6 playable operator sheets (1024x1024, 8 cols x 8 rows, 128x128/cell)
rendered at 3x supersampling (384x384 -> painterly bevel-normal + cloth-grain shader -> 128x128):
  - Seamless anatomical limbs, tailored jackets, utility pouches, collar lapels & sculpted boots
  - Secondary trailing animations (Vex scarf, Dr. Kira swinging ponytail, Nyx stealth cloak-tail)
  - 3-point directional bevel lighting + cool shadow bounce + crisp rim light + tactical fabric micro-grain
"""

import math
import os
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "assets")

SS = 384
CELL = 128
INK = (8, 11, 18, 250)


def mix_col(c1, c2, t):
    t = max(0.0, min(1.0, t))
    return tuple(int(c1[i] * (1 - t) + c2[i] * t) for i in range(3)) + (255,)


def shade(col, factor):
    return (
        max(0, min(255, int(col[0] * factor))),
        max(0, min(255, int(col[1] * factor))),
        max(0, min(255, int(col[2] * factor))),
        col[3] if len(col) > 3 else 255,
    )


def add_alpha(col, a):
    return (col[0], col[1], col[2], max(0, min(255, int(a))))


def apply_painterly_shader(img: Image.Image, rim_col=(255, 224, 168), seed=7, grain_amt=11.0, bevel_amt=28.0) -> Image.Image:
    """Apply 3-point bevel-normal lighting, cool shadow bounce, silhouette rim-light,
    and fine surface fabric/armor micro-texture grain to any RGBA sprite."""
    arr = np.asarray(img, dtype=np.float32)
    alpha = arr[:, :, 3] / 255.0
    mask = alpha > 0.05
    if not np.any(mask):
        return img

    # Smooth height map from blurred alpha dome + soft luminance contour
    a_im = Image.fromarray((alpha * 255).astype(np.uint8), "L")
    dome = np.asarray(a_im.filter(ImageFilter.GaussianBlur(8)), dtype=np.float32) / 255.0
    lum = (arr[:, :, 0] * 0.299 + arr[:, :, 1] * 0.587 + arr[:, :, 2] * 0.114) / 255.0
    h = dome * 0.68 + lum * 0.32

    gx = np.roll(h, -2, axis=1) - np.roll(h, 2, axis=1)
    gy = np.roll(h, -2, axis=0) - np.roll(h, 2, axis=0)
    key = np.clip(-gx * 1.4 - gy * 1.4, -1.0, 1.0)

    # Fine multi-scale tactical cloth/surface weave grain
    rng = np.random.default_rng(seed)
    gh, gw = arr.shape[0] // 3, arr.shape[1] // 3
    coarse = rng.standard_normal((gh, gw)).astype(np.float32)
    c_im = Image.fromarray(np.clip((coarse * 42 + 128), 0, 255).astype(np.uint8), "L").resize(
        (arr.shape[1], arr.shape[0]), Image.Resampling.BILINEAR
    )
    grain = ((np.asarray(c_im, dtype=np.float32) - 128.0) / 128.0) * grain_amt
    # Subtle diagonal kevlar weave micro-pattern
    yy, xx = np.mgrid[0 : arr.shape[0], 0 : arr.shape[1]]
    weave = (np.sin((xx + yy) * 0.85) * np.sin((xx - yy) * 0.85)) * (grain_amt * 0.35)

    # Don't wash out crisp dark ink outlines (luminance < 0.09)
    non_ink = np.clip((lum - 0.06) / 0.12, 0.0, 1.0) * alpha

    # Warm top-left key highlight + cool deep-indigo shadow bounce
    pos_key = np.maximum(0.0, key) * bevel_amt * non_ink
    neg_key = np.maximum(0.0, -key) * (bevel_amt * 0.72) * non_ink

    # Rim glow along outer top-left silhouette edge
    rim = np.clip((alpha - dome * 0.92) * 3.2, 0.0, 1.0) * np.clip(key + 0.45, 0.0, 1.0) * non_ink

    out = arr.copy()
    out[:, :, 0] += pos_key * 1.06 - neg_key * 1.08 + (grain + weave) * non_ink + rim * (rim_col[0] * 0.24)
    out[:, :, 1] += pos_key * 1.00 - neg_key * 0.96 + (grain + weave) * non_ink + rim * (rim_col[1] * 0.24)
    out[:, :, 2] += pos_key * 0.90 - neg_key * 0.72 + (grain + weave) * non_ink + rim * (rim_col[2] * 0.24)
    out[:, :, :3] = np.clip(out[:, :, :3], 0, 255)
    return Image.fromarray(out.astype(np.uint8), "RGBA")


OPERATORS = {
    "player_sheet.png": {
        "name": "VEX",
        "female": False,
        "skin": (222, 174, 140),
        "hair": (46, 32, 24),
        "hair_hi": (96, 68, 50),
        "hair_style": "messy",
        "jacket": (72, 90, 66),
        "vest": (116, 76, 46),
        "scarf": (188, 72, 40),
        "pants": (50, 56, 66),
        "boots": (66, 46, 34),
        "gloves": (40, 38, 36),
        "pack": (92, 70, 50),
        "accent": (248, 174, 38),
        "visor": None,
        "scarf_tail": True,
        "pouch_col": (84, 58, 38),
    },
    "player_medic_sheet.png": {
        "name": "DR. KIRA",
        "female": True,
        "skin": (234, 190, 160),
        "hair": (36, 22, 22),
        "hair_hi": (88, 56, 56),
        "hair_style": "ponytail",
        "jacket": (228, 234, 242),
        "vest": (204, 36, 50),
        "scarf": (46, 54, 70),
        "pants": (42, 50, 66),
        "boots": (34, 38, 48),
        "gloves": (188, 36, 48),
        "pack": (208, 40, 52),
        "accent": (56, 218, 252),
        "visor": (228, 44, 58),
        "med_cross": True,
        "pouch_col": (166, 32, 44),
    },
    "player_engineer_sheet.png": {
        "name": "JAX",
        "female": False,
        "skin": (178, 126, 90),
        "hair": (28, 24, 26),
        "hair_hi": (72, 62, 66),
        "hair_style": "short_goggles",
        "jacket": (64, 74, 88),
        "vest": (224, 114, 28),
        "scarf": (42, 48, 58),
        "pants": (46, 56, 70),
        "boots": (56, 46, 38),
        "gloves": (44, 48, 54),
        "pack": (78, 88, 106),
        "accent": (56, 222, 252),
        "visor": (248, 168, 32),
        "antenna": True,
        "pouch_col": (144, 82, 32),
    },
    "player_hazmat_sheet.png": {
        "name": "DR. SATO",
        "female": False,
        "skin": (210, 174, 144),
        "hair": (26, 28, 32),
        "hair_hi": (66, 72, 80),
        "hair_style": "hazmat_dome",
        "jacket": (220, 168, 34),
        "vest": (46, 68, 62),
        "scarf": (32, 46, 44),
        "pants": (188, 142, 28),
        "boots": (36, 44, 44),
        "gloves": (38, 48, 46),
        "pack": (50, 76, 68),
        "accent": (52, 238, 156),
        "visor": (26, 164, 150),
        "bio_tanks": True,
        "pouch_col": (40, 56, 52),
    },
    "player_ghost_sheet.png": {
        "name": "NYX",
        "female": True,
        "skin": (216, 182, 164),
        "hair": (24, 28, 38),
        "hair_hi": (58, 72, 98),
        "hair_style": "hood",
        "jacket": (34, 44, 62),
        "vest": (22, 28, 44),
        "scarf": (48, 66, 94),
        "pants": (26, 34, 48),
        "boots": (20, 26, 36),
        "gloves": (24, 30, 42),
        "pack": (30, 40, 56),
        "accent": (56, 228, 255),
        "visor": (56, 234, 255),
        "cloak_tail": True,
        "pouch_col": (34, 46, 66),
    },
    "player_specops_sheet.png": {
        "name": "CMDR. KANE",
        "female": False,
        "skin": (204, 156, 126),
        "hair": (36, 34, 34),
        "hair_hi": (82, 76, 76),
        "hair_style": "tactical_helmet",
        "jacket": (44, 52, 62),
        "vest": (30, 34, 44),
        "scarf": (156, 32, 46),
        "pants": (36, 40, 50),
        "boots": (24, 28, 34),
        "gloves": (30, 32, 38),
        "pack": (40, 46, 56),
        "accent": (248, 64, 96),
        "visor": (248, 64, 96),
        "pouch_col": (46, 50, 60),
    },
}


def project(x, y, z, yaw, cx=192.0, cy=300.0, scale=104.0):
    ca = math.cos(yaw)
    sa = math.sin(yaw)
    wx = z * ca - x * sa
    wy = z * sa + x * ca
    sx = cx + wx * scale
    sy = cy + wy * scale * 0.62 - y * scale * 0.94
    depth = wy + y * 0.14
    return sx, sy, depth


def _ribbon_polygon(points, radii):
    n = len(points)
    left_pts = []
    right_pts = []
    for i in range(n):
        x, y = points[i]
        if i == 0:
            dx, dy = points[1][0] - x, points[1][1] - y
        elif i == n - 1:
            dx, dy = x - points[i - 1][0], y - points[i - 1][1]
        else:
            dx1, dy1 = x - points[i - 1][0], y - points[i - 1][1]
            dx2, dy2 = points[i + 1][0] - x, points[i + 1][1] - y
            l1 = math.hypot(dx1, dy1) or 1.0
            l2 = math.hypot(dx2, dy2) or 1.0
            dx, dy = dx1 / l1 + dx2 / l2, dy1 / l1 + dy2 / l2
        ln = math.hypot(dx, dy) or 1.0
        nx, ny = -dy / ln, dx / ln
        r = radii[i]
        left_pts.append((x + nx * r, y + ny * r))
        right_pts.append((x - nx * r, y - ny * r))
    return left_pts + list(reversed(right_pts))


def draw_seamless_limb(draw, pts, radii, base_col, outline=INK, ow=2.8, cap_start=True, cap_end=False):
    out_r = [r + ow for r in radii]
    draw.polygon(_ribbon_polygon(pts, out_r), fill=outline)
    if cap_start:
        x, y = pts[0]
        r = out_r[0]
        draw.ellipse((x - r, y - r, x + r, y + r), fill=outline)
    if cap_end:
        x, y = pts[-1]
        r = out_r[-1]
        draw.ellipse((x - r, y - r, x + r, y + r), fill=outline)

    dark = shade(base_col, 0.66)
    draw.polygon(_ribbon_polygon(pts, radii), fill=dark)
    if cap_start:
        x, y = pts[0]
        r = radii[0]
        draw.ellipse((x - r, y - r, x + r, y + r), fill=dark)
    if cap_end:
        x, y = pts[-1]
        r = radii[-1]
        draw.ellipse((x - r, y - r, x + r, y + r), fill=dark)

    lit_pts = [(p[0] - 2.2, p[1] - 2.4) for p in pts]
    lit_r = [max(2.0, r * 0.80) for r in radii]
    draw.polygon(_ribbon_polygon(lit_pts, lit_r), fill=shade(base_col, 1.05))

    hi_pts = [(p[0] - radii[i] * 0.42, p[1] - radii[i] * 0.44) for i, p in enumerate(pts)]
    hi_r = [max(1.2, r * 0.25) for r in radii]
    draw.polygon(_ribbon_polygon(hi_pts, hi_r), fill=mix_col(base_col, (255, 248, 232), 0.28))


def draw_sculpted_boot(draw, ankle_pt, toe_pt, boot_col):
    ax, ay = ankle_pt
    tx, ty = toe_pt
    dx, dy = tx - ax, ty - ay
    ln = math.hypot(dx, dy)
    ux, uy = (0.0, 1.0) if ln < 2.0 else (dx / ln, dy / ln)
    hw = 9.5
    if abs(ux) < 0.45:
        pts = [
            (ax - hw, ay - 6),
            (ax + hw, ay - 6),
            (tx + hw + 1.5, ty + 3),
            (tx + hw, ty + 9),
            (tx - hw, ty + 9),
            (tx - hw - 1.5, ty + 3),
        ]
        draw.polygon(pts, fill=shade(boot_col, 0.94))
        draw.line(pts + [pts[0]], fill=INK, width=4)
        # Lace straps & rubber tread sole
        draw.line((ax - 6, ay - 2, ax + 6, ay - 2), fill=(24, 26, 34, 220), width=2)
        draw.line((tx - hw + 2, ty + 2, tx + hw - 2, ty + 2), fill=mix_col(boot_col, (255, 245, 230), 0.28), width=3)
        draw.line((tx - hw, ty + 8, tx + hw, ty + 8), fill=(14, 16, 22, 255), width=4)
    else:
        s = 1.0 if ux > 0 else -1.0
        pts = [
            (ax - s * 8, ay - 7),
            (ax + s * 6, ay - 7),
            (tx + s * 10, ty - 1),
            (tx + s * 11, ty + 6),
            (ax - s * 9, ay + 6),
        ]
        draw.polygon(pts, fill=shade(boot_col, 0.94))
        draw.line(pts + [pts[0]], fill=INK, width=4)
        draw.line((ax, ay - 2, tx + s * 5, ty), fill=mix_col(boot_col, (255, 245, 230), 0.28), width=3)
        draw.line((ax - s * 8, ay + 5, tx + s * 10, ty + 5), fill=(14, 16, 22, 255), width=4)


def draw_tapered_hand(draw, wrist_pt, dir_pt, glove_col):
    wx, wy = wrist_pt
    dx, dy = dir_pt[0] - wx, dir_pt[1] - wy
    ln = math.hypot(dx, dy) or 1.0
    ux, uy = dx / ln, dy / ln
    nx, ny = -uy, ux
    pts = [
        (wx + nx * 6.5, wy + ny * 6.5),
        (wx + ux * 10 + nx * 5.2, wy + uy * 10 + ny * 5.2),
        (wx + ux * 14 + nx * 1.5, wy + uy * 14 + ny * 1.5),
        (wx + ux * 11 - nx * 5.0, wy + uy * 11 - ny * 5.0),
        (wx - nx * 6.0, wy - ny * 6.0),
    ]
    draw.polygon(pts, fill=shade(glove_col, 0.98))
    draw.line(pts + [pts[0]], fill=INK, width=4)


def draw_shaded_poly(draw, pts, base_col, outline=INK, ow=5):
    draw.polygon(pts, fill=shade(base_col, 0.70))
    cx = sum(p[0] for p in pts) / len(pts)
    cy = sum(p[1] for p in pts) / len(pts)
    inner = [((p[0] - cx) * 0.84 + cx - 2.0, (p[1] - cy) * 0.84 + cy - 2.2) for p in pts]
    draw.polygon(inner, fill=shade(base_col, 1.06))
    draw.line(pts + [pts[0]], fill=outline, width=ow)


def draw_shaded_ellipse(draw, cx, cy, rx, ry, base_col, outline=INK):
    ow = 2.8
    draw.ellipse((cx - rx - ow, cy - ry - ow, cx + rx + ow, cy + ry + ow), fill=outline)
    draw.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=shade(base_col, 0.66))
    draw.ellipse((cx - rx * 0.86, cy - ry * 0.88, cx + rx * 0.72, cy + ry * 0.68), fill=shade(base_col, 1.06))
    draw.ellipse((cx - rx * 0.56, cy - ry * 0.66, cx + rx * 0.14, cy - ry * 0.08), fill=mix_col(base_col, (255, 248, 236), 0.30))


def render_operator_cell(args):
    spec, row, col = args
    yaw = row * (math.pi / 4.0)
    img = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img, "RGBA")
    glow_layer = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(glow_layer, "RGBA")

    fem = spec["female"]
    crouch = col >= 6
    if col in (0, 1):
        phase = 0.0
        stride = 0.0
        bob = 0.032 if col == 1 else 0.0
        sway_tail = 0.06 if col == 1 else -0.04
    elif col in (2, 3, 4, 5):
        phase = [0.0, math.pi * 0.5, math.pi, math.pi * 1.5][col - 2]
        stride = 1.0
        bob = abs(math.sin(phase)) * 0.085
        sway_tail = math.cos(phase) * 0.18
    else:
        phase = 0.35 if col == 6 else math.pi + 0.35
        stride = 0.55
        bob = 0.025
        sway_tail = 0.08 if col == 6 else -0.08

    hip_h = (0.68 if crouch else 1.02) + bob
    torso_h = 0.65 if crouch else 0.75
    lean_fwd = 0.27 if crouch else (0.12 if stride > 0 else 0.03)
    sh_w = 0.27 if fem else 0.34
    hip_w = 0.19 if fem else 0.18

    l_swing = math.sin(phase) * 0.38 * stride
    r_swing = -math.sin(phase) * 0.38 * stride
    l_lift = max(0.0, math.cos(phase)) * 0.16 * stride
    r_lift = max(0.0, -math.cos(phase)) * 0.16 * stride

    l_hip = (-hip_w, hip_h, -0.02)
    r_hip = (hip_w, hip_h, -0.02)
    l_knee = (-hip_w * 1.02, hip_h * 0.52 + l_lift * 0.5, l_swing * 0.62 + (0.22 if crouch else 0.08))
    r_knee = (hip_w * 1.02, hip_h * 0.52 + r_lift * 0.5, r_swing * 0.62 + (0.22 if crouch else 0.08))
    l_foot = (-hip_w * 0.94, 0.08 + l_lift, l_swing + (0.04 if crouch else 0.02))
    r_foot = (hip_w * 0.94, 0.08 + r_lift, r_swing + (0.04 if crouch else 0.02))

    pelvis = (0.0, hip_h, 0.0)
    chest = (0.0, hip_h + torso_h * 0.65, lean_fwd * 0.65)
    neck = (0.0, hip_h + torso_h, lean_fwd)
    head = (0.0, hip_h + torso_h + 0.30, lean_fwd + 0.04)

    l_sh = (-sh_w, hip_h + torso_h * 0.88, lean_fwd * 0.85)
    r_sh = (sh_w, hip_h + torso_h * 0.88, lean_fwd * 0.85)

    l_arm_sw = r_swing * 0.88
    l_elbow = (-sh_w - 0.09, hip_h + torso_h * 0.44, lean_fwd * 0.6 + l_arm_sw * 0.45 - 0.04)
    l_hand = (-sh_w - 0.06, hip_h + torso_h * 0.10, lean_fwd * 0.72 + l_arm_sw + 0.08)

    fl_bob = math.sin(phase * 2) * 0.03 * stride if stride > 0 else (0.02 if col == 1 else 0.0)
    r_elbow = (sh_w + 0.08, hip_h + torso_h * 0.46 + fl_bob * 0.5, lean_fwd * 0.85 + 0.16)
    r_hand = (sh_w * 0.60, hip_h + torso_h * 0.44 + fl_bob, lean_fwd + 0.47)
    fl_tip = (sh_w * 0.56, hip_h + torso_h * 0.45 + fl_bob, lean_fwd + 0.74)

    pack_top = (0.0, hip_h + torso_h * 0.80, lean_fwd * 0.4 - 0.25)
    pack_bot = (0.0, hip_h + torso_h * 0.16, lean_fwd * 0.2 - 0.26)

    def P(pt):
        return project(pt[0], pt[1], pt[2], yaw)

    parts = []

    # 1. Seamless Legs + Tactical Thigh Holster/Patch + Sculpted Boots
    pants_c = spec["pants"]
    boots_c = spec["boots"]
    for idx_leg, (hip, knee, foot) in enumerate(((l_hip, l_knee, l_foot), (r_hip, r_knee, r_foot))):
        hx, hy, hd = P(hip)
        kx, ky, kd = P(knee)
        fx, fy, fd = P(foot)
        toe = P((foot[0], foot[1] - 0.02, foot[2] + 0.18))
        leg_d = (hd + kd + fd) / 3.0

        def draw_leg(hx=hx, hy=hy, kx=kx, ky=ky, fx=fx, fy=fy, tx=toe[0], ty=toe[1], idx_leg=idx_leg):
            draw_seamless_limb(
                draw,
                [(hx, hy), (kx, ky), (fx, fy)],
                [14.5 if fem else 16.2, 11.8 if fem else 13.0, 9.2 if fem else 10.0],
                pants_c,
                cap_start=True,
                cap_end=False,
            )
            # Cargo thigh pocket / crimson trim strap
            mx, my = (hx + kx) * 0.5, (hy + ky) * 0.5
            if idx_leg == 1:
                draw.rounded_rectangle((mx - 6, my - 5, mx + 6, my + 5), radius=2, fill=add_alpha(spec["pouch_col"], 220), outline=INK, width=2)
            if spec["name"] == "DR. KIRA":
                draw.line((kx - 8, ky - 2, kx + 8, ky + 1), fill=add_alpha(spec["vest"], 230), width=5)
            else:
                draw.line((kx - 7, ky, kx + 7, ky + 2), fill=add_alpha(shade(pants_c, 0.52), 185), width=3)
            draw_sculpted_boot(draw, (fx, fy), (tx, ty), boots_c)

        parts.append((leg_d, draw_leg))

    # 2. Trailing Scarf / Stealth Cloak-Tail Secondary Motion (Vex & Nyx)
    if spec.get("scarf_tail") or spec.get("cloak_tail"):
        t_col = spec["scarf"]
        t0 = P((0.08, hip_h + torso_h * 0.88, lean_fwd * 0.5 - 0.16))
        t1 = P((0.12 + sway_tail * 0.5, hip_h + torso_h * 0.52, -0.34 - stride * 0.16))
        t2 = P((0.14 + sway_tail * 1.1, hip_h + torso_h * 0.18, -0.46 - stride * 0.28))
        td = (t0[2] + t1[2] + t2[2]) / 3.0 - 0.12
        parts.append((td, lambda t0=t0, t1=t1, t2=t2, t_col=t_col: draw_seamless_limb(
            draw, [(t0[0], t0[1]), (t1[0], t1[1]), (t2[0], t2[1])],
            [11.0 if spec.get("cloak_tail") else 8.0, 9.5 if spec.get("cloak_tail") else 6.5, 4.5],
            t_col, ow=2.5, cap_start=True, cap_end=True,
        )))

    # 3. Detailed Tactical Backpack w/ Straps, Pouches & Glowing Rig Status
    px1, py1, pd1 = P(pack_top)
    px2, py2, pd2 = P(pack_bot)
    pack_d = (pd1 + pd2) * 0.5 - 0.08

    def draw_pack():
        pw = 20.5
        poly = [
            (px1 - pw + 4, py1 - 12),
            (px1 + pw - 4, py1 - 12),
            (px1 + pw, py1 + 2),
            (px2 + pw - 2, py2 + 10),
            (px2 - pw + 2, py2 + 10),
            (px1 - pw, py1 + 2),
        ]
        draw_shaded_poly(draw, poly, spec["pack"])
        mx, my = (px1 + px2) * 0.5, (py1 + py2) * 0.5
        if spec.get("med_cross"):
            draw.rectangle((mx - 10, my - 3, mx + 10, my + 3), fill=(248, 250, 255, 248))
            draw.rectangle((mx - 3, my - 10, mx + 3, my + 10), fill=(248, 250, 255, 248))
            draw.rectangle((px1 - 9, py1 - 5, px1 + 9, py1), fill=add_alpha(spec["accent"], 245))
            gdraw.ellipse((px1 - 14, py1 - 10, px1 + 14, py1 + 6), fill=add_alpha(spec["accent"], 120))
        elif spec.get("bio_tanks"):
            for ox in (-9, 9):
                draw.rounded_rectangle((px1 + ox - 6, py1 - 8, px2 + ox + 6, py2 + 6), radius=5, fill=shade(spec["pack"], 1.12), outline=INK, width=3)
                draw.rectangle((px1 + ox - 3, py1 + 2, px1 + ox + 3, py2 - 2), fill=add_alpha(spec["accent"], 245))
                gdraw.ellipse((px1 + ox - 11, my - 12, px1 + ox + 11, my + 12), fill=add_alpha(spec["accent"], 115))
        else:
            # Rolled top bedroll / utility strap + glowing beacon
            draw.rounded_rectangle((px1 - pw + 3, py1 - 15, px1 + pw - 3, py1 - 5), radius=4, fill=shade(spec["pack"], 0.82), outline=INK, width=3)
            draw.line((px1 - 16, my, px1 + 16, my), fill=(18, 22, 30, 235), width=5)
            draw.rectangle((px1 + 3, py1 - 3, px1 + 12, py1 + 5), fill=add_alpha(spec["accent"], 248))
            gdraw.ellipse((px1 - 3, py1 - 9, px1 + 18, py1 + 11), fill=add_alpha(spec["accent"], 125))
        if spec.get("antenna"):
            ant_sw = sway_tail * 26.0
            draw.line((px1 - 11, py1 - 10, px1 - 14 + ant_sw, py1 - 40), fill=(28, 34, 42, 255), width=4)
            draw.ellipse((px1 - 18 + ant_sw, py1 - 44, px1 - 10 + ant_sw, py1 - 36), fill=add_alpha(spec["accent"], 255))
            gdraw.ellipse((px1 - 24 + ant_sw, py1 - 50, px1 - 4 + ant_sw, py1 - 30), fill=add_alpha(spec["accent"], 140))

    parts.append((pack_d, draw_pack))

    # 4. Tailored Tactical Jacket + Vest + Chest Pouches + Diagonal Bandolier Strap
    tx1, ty1, td1 = P(pelvis)
    tx2, ty2, td2 = P(chest)
    tx3, ty3, td3 = P(neck)
    torso_d = (td1 + td2 + td3) / 3.0

    def draw_torso():
        w_half = 17.0 if fem else 21.8
        s_half = 23.0 if fem else 28.8
        j_poly = [
            (tx3 - s_half, ty3 + 8),
            (tx3, ty3 - 3),
            (tx3 + s_half, ty3 + 8),
            (tx1 + w_half + 2, ty1 - 6),
            (tx1 + w_half + 4, ty1 + 11),
            (tx1, ty1 + 15),
            (tx1 - w_half - 4, ty1 + 11),
            (tx1 - w_half - 2, ty1 - 6),
        ]
        draw_shaded_poly(draw, j_poly, spec["jacket"])

        v_poly = [
            (tx3 - s_half * 0.76, ty3 + 10),
            (tx3 + s_half * 0.76, ty3 + 10),
            (tx1 + w_half * 0.85, ty1 - 6),
            (tx1, ty1 - 1),
            (tx1 - w_half * 0.85, ty1 - 6),
        ]
        draw_shaded_poly(draw, v_poly, spec["vest"], ow=4)

        # Diagonal tactical bandolier strap + belt pouches
        draw.line((tx3 - s_half * 0.65, ty3 + 11, tx1 + w_half * 0.72, ty1 - 3), fill=(22, 26, 34, 215), width=5)
        draw.line((tx1 - w_half - 2, ty1 - 1, tx1 + w_half + 2, ty1 - 1), fill=(18, 22, 28, 250), width=7)
        for ox in (-13, 13):
            draw.rounded_rectangle((tx1 + ox - 5, ty1 - 5, tx1 + ox + 5, ty1 + 5), radius=2, fill=add_alpha(spec["pouch_col"], 240), outline=INK, width=2)
        draw.rectangle((tx1 - 6, ty1 - 5, tx1 + 6, ty1 + 3), fill=add_alpha(spec["accent"], 240), outline=INK, width=2)

        if math.sin(yaw) > -0.35:
            fx = tx2 + math.cos(yaw) * 7.0
            fy = ty2 + 1.0
            if spec.get("med_cross"):
                draw.rectangle((fx - 7, fy - 2, fx + 7, fy + 2), fill=(250, 252, 255, 248))
                draw.rectangle((fx - 2, fy - 7, fx + 2, fy + 7), fill=(250, 252, 255, 248))
            else:
                draw.rectangle((fx - 4, fy - 3, fx + 4, fy + 3), fill=add_alpha(spec["accent"], 245))
                gdraw.ellipse((fx - 10, fy - 9, fx + 10, fy + 9), fill=add_alpha(spec["accent"], 95))

        sc_poly = [
            (tx3 - 18, ty3 + 2),
            (tx3 + 18, ty3 + 2),
            (tx3 + 15, ty3 + 15),
            (tx3, ty3 + 19),
            (tx3 - 15, ty3 + 15),
        ]
        draw_shaded_poly(draw, sc_poly, spec["scarf"], ow=4)

    parts.append((torso_d, draw_torso))

    # 5. Seamless Left Arm + Wrist Cuff + Tapered Gloved Hand
    lax, lay, lad = P(l_sh)
    lex, ley, led = P(l_elbow)
    lhx, lhy, lhd = P(l_hand)
    l_arm_d = (lad + led + lhd) / 3.0 + 0.03

    def draw_left_arm():
        draw_seamless_limb(
            draw,
            [(lax, lay), (lex, ley), (lhx, lhy)],
            [11.4 if fem else 13.2, 9.2 if fem else 10.6, 7.6 if fem else 8.6],
            spec["jacket"],
            cap_start=True,
            cap_end=False,
        )
        draw_tapered_hand(draw, (lhx, lhy), (lhx + (lhx - lex), lhy + (lhy - ley)), spec["gloves"])

    parts.append((l_arm_d, draw_left_arm))

    # 6. Seamless Right Arm + Gloved Hand Gripping Detailed Metallic Flashlight
    rax, ray, rad = P(r_sh)
    rex, rey, red = P(r_elbow)
    rhx, rhy, rhd = P(r_hand)
    ftx, fty, ftd = P(fl_tip)
    r_arm_d = max((rad + red + rhd) / 3.0, ftd) + 0.06

    def draw_right_arm_and_light():
        draw_seamless_limb(
            draw,
            [(rax, ray), (rex, rey), (rhx, rhy)],
            [11.4 if fem else 13.2, 9.2 if fem else 10.6, 7.8 if fem else 8.8],
            spec["jacket"],
            cap_start=True,
            cap_end=False,
        )
        draw_seamless_limb(draw, [(rhx, rhy), (ftx, fty)], [6.4, 8.0], (66, 76, 94), ow=2.4, cap_start=True, cap_end=True)
        draw_tapered_hand(draw, (rhx, rhy), (ftx, fty), spec["gloves"])
        draw.ellipse((ftx - 5.8, fty - 5.8, ftx + 5.8, fty + 5.8), fill=(255, 252, 226, 255))
        gdraw.ellipse((ftx - 20, fty - 20, ftx + 20, fty + 20), fill=(255, 232, 148, 165))

    parts.append((r_arm_d, draw_right_arm_and_light))

    # 7. Head + Layered Hair / Swinging Ponytail / Hood / Ballistic Helmet
    hx, hy, hd = P(head)
    face_dir_x = math.cos(yaw)
    face_dir_y = math.sin(yaw)
    facing_front = face_dir_y > -0.22

    def draw_head():
        hrx = 21.0 if fem else 22.5
        hry = 22.5 if fem else 23.5

        if spec["hair_style"] == "ponytail" and face_dir_y >= -0.15:
            pa = P((head[0], head[1] + 0.05, head[2] - 0.16))
            pb = P((head[0] + sway_tail * 0.45, head[1] - 0.10, head[2] - 0.32 - stride * 0.08))
            pc = P((head[0] + sway_tail * 0.95, head[1] - 0.30, head[2] - 0.40 - stride * 0.14))
            draw_seamless_limb(draw, [(pa[0], pa[1]), (pb[0], pb[1]), (pc[0], pc[1])], [11.2, 8.6, 3.8], spec["hair"], cap_start=True, cap_end=True)

        if spec["hair_style"] == "hazmat_dome":
            draw_shaded_ellipse(draw, hx, hy, hrx + 4, hry + 4, spec["jacket"])
            if facing_front:
                vx = hx + face_dir_x * 9.0
                vy = hy + 3.0
                draw_shaded_ellipse(draw, vx, vy, 16.0, 12.5, spec["visor"])
                draw.arc((vx - 11, vy - 9, vx + 7, vy + 5), 200, 320, fill=(215, 255, 248, 235), width=4)
        elif spec["hair_style"] == "tactical_helmet":
            draw_shaded_ellipse(draw, hx, hy + 2, hrx - 1, hry - 1, spec["skin"])
            draw_shaded_ellipse(draw, hx, hy - 5, hrx + 3.5, hry * 0.80, spec["vest"])
            if facing_front:
                vx = hx + face_dir_x * 10.0
                vy = hy + 2.0
                draw_shaded_ellipse(draw, vx, vy + 8, 12.5, 7.5, (28, 32, 38))
                for ox in (-7, 0, 7):
                    draw.ellipse((vx + ox - 3.8, vy - 4.8, vx + ox + 3.8, vy + 2.8), fill=(255, 78, 108, 255))
                    gdraw.ellipse((vx + ox - 10, vy - 11, vx + ox + 10, vy + 9), fill=(244, 63, 94, 140))
        elif spec["hair_style"] == "hood":
            hood_poly = [
                (hx, hy - hry - 8),
                (hx + hrx + 6, hy - 4),
                (hx + hrx + 2, hy + hry + 2),
                (hx, hy + hry + 6),
                (hx - hrx - 2, hy + hry + 2),
                (hx - hrx - 6, hy - 4),
            ]
            draw_shaded_poly(draw, hood_poly, spec["jacket"])
            if facing_front:
                vx = hx + face_dir_x * 8.0
                vy = hy + 2.0
                draw.ellipse((vx - 14, vy - 11, vx + 14, vy + 11), fill=(10, 14, 24, 255))
                for ox in (-6, 6):
                    draw.ellipse((vx + ox - 4.2, vy - 3.8, vx + ox + 4.2, vy + 3.8), fill=(110, 242, 255, 255))
                    gdraw.ellipse((vx + ox - 12, vy - 11, vx + ox + 12, vy + 11), fill=(56, 224, 255, 155))
        else:
            draw_shaded_ellipse(draw, hx, hy + 1, hrx, hry, spec["skin"])
            if facing_front:
                ex = hx + face_dir_x * 9.5
                ey = hy + 4.0
                draw.ellipse((ex - 7.2, ey - 2.8, ex - 2.5, ey + 2.8), fill=(22, 18, 18, 245))
                draw.ellipse((ex + 2.5, ey - 2.8, ex + 7.2, ey + 2.8), fill=(22, 18, 18, 245))
                draw.ellipse((ex - 5.8, ey - 1.8, ex - 4.0, ey), fill=(248, 250, 255, 220))
                draw.ellipse((ex + 4.0, ey - 1.8, ex + 5.8, ey), fill=(248, 250, 255, 220))
            draw_shaded_ellipse(draw, hx - face_dir_x * 2.5, hy - 8.5, hrx + 2.5, hry * 0.72, spec["hair"])
            # Glossy hair highlight arc
            draw.arc((hx - 14, hy - 20, hx + 12, hy - 4), 205, 325, fill=add_alpha(spec["hair_hi"], 210), width=4)
            if not facing_front:
                draw_shaded_ellipse(draw, hx, hy - 2.0, hrx + 2.0, hry * 0.94, spec["hair"])
            if spec["hair_style"] == "messy":
                draw_shaded_poly(draw, [(hx - 17, hy - 14), (hx - 6, hy - 26), (hx + 4, hy - 16)], spec["hair"], ow=3)
                draw_shaded_poly(draw, [(hx - 2, hy - 16), (hx + 10, hy - 25), (hx + 19, hy - 12)], spec["hair"], ow=3)
            elif spec["hair_style"] == "ponytail":
                if facing_front and spec["visor"]:
                    vx = hx + face_dir_x * 8.0
                    draw.rounded_rectangle((vx - 15, hy - 12, vx + 15, hy - 3), radius=4, fill=add_alpha(spec["visor"], 255), outline=INK, width=3)
                    draw.line((vx - 10, hy - 9, vx + 6, hy - 9), fill=(255, 190, 198, 210), width=2)
                if face_dir_y < -0.15:
                    pa = P((head[0], head[1] + 0.05, head[2] - 0.16))
                    pb = P((head[0] + sway_tail * 0.45, head[1] - 0.10, head[2] - 0.32 - stride * 0.08))
                    pc = P((head[0] + sway_tail * 0.95, head[1] - 0.30, head[2] - 0.40 - stride * 0.14))
                    draw_seamless_limb(draw, [(pa[0], pa[1]), (pb[0], pb[1]), (pc[0], pc[1])], [11.5, 9.0, 4.0], spec["hair"], cap_start=True, cap_end=True)
            elif spec["hair_style"] == "short_goggles" and facing_front:
                gx = hx + face_dir_x * 8.0
                gy = hy - 9.0
                draw.line((hx - 20, gy, hx + 20, gy), fill=(24, 28, 34, 240), width=6)
                for ox in (-7, 7):
                    draw_shaded_ellipse(draw, gx + ox, gy, 6.5, 5.5, spec["visor"])

    parts.append((hd + 0.35, draw_head))
    parts.sort(key=lambda item: item[0])
    for _, fn in parts:
        fn()

    # Apply Painterly 3-Point Bevel Lighting + Cloth Micro-Texture Shader
    img = apply_painterly_shader(img, rim_col=spec["accent"], seed=row * 17 + col * 31 + 11, grain_amt=11.0, bevel_amt=28.0)

    glow_blur = glow_layer.filter(ImageFilter.GaussianBlur(7))
    img = Image.alpha_composite(img, glow_blur)
    return img.resize((CELL, CELL), Image.Resampling.LANCZOS)


def build_all_operators():
    with ProcessPoolExecutor() as pool:
        for fname, spec in OPERATORS.items():
            jobs = [(spec, r, c) for r in range(8) for c in range(8)]
            cells = list(pool.map(render_operator_cell, jobs))
            sheet = Image.new("RGBA", (CELL * 8, CELL * 8), (0, 0, 0, 0))
            for idx, cell in enumerate(cells):
                r, c = divmod(idx, 8)
                sheet.paste(cell, (c * CELL, r * CELL))
            out = os.path.join(OUT_DIR, fname)
            sheet.save(out, optimize=True)
            print(f"OP_HD_V34_OK {fname} ({os.path.getsize(out) // 1024} KB)")


if __name__ == "__main__":
    build_all_operators()
