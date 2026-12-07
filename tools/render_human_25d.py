"""Vectorized 3D SDF PBR renderer for BLACKOUT SHIFT 2.5D upright human survivor.

Generates:
  - assets/player_25d_preview.png (--preview mode: 512x256 hero inspection grid)
  - assets/player_sheet.png (1024x1024: 8 directional rows x 8 animation columns, 128x128/cell)
"""

from concurrent.futures import ProcessPoolExecutor
import argparse
import math
import os
import time
import numpy as np
from PIL import Image, ImageDraw

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "assets")
os.makedirs(OUT_DIR, exist_ok=True)


# Material IDs
MAT_SKIN = 1
MAT_HAIR = 2
MAT_JACKET = 3
MAT_PANTS = 4
MAT_BOOTS = 5
MAT_PACK = 6
MAT_BEACON = 7
MAT_METAL = 8
MAT_LENS = 9
MAT_EYES = 10
MAT_STRAP = 11
MAT_SCARF = 12
MAT_ACCENT = 13


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b * (1.0 - h) + a * h - k * h * (1.0 - h)


def sd_capsule(px, py, pz, ax, ay, az, bx, by, bz, r):
    bax = bx - ax
    bay = by - ay
    baz = bz - az
    pax = px - ax
    pay = py - ay
    paz = pz - az
    baba = bax * bax + bay * bay + baz * baz + 1e-8
    h = np.clip((pax * bax + pay * bay + paz * baz) / baba, 0.0, 1.0)
    dx = pax - bax * h
    dy = pay - bay * h
    dz = paz - baz * h
    return np.sqrt(dx * dx + dy * dy + dz * dz + 1e-10) - r


def sd_box(px, py, pz, cx, cy, cz, sx, sy, sz, round_r=0.0):
    qx = np.abs(px - cx) - sx
    qy = np.abs(py - cy) - sy
    qz = np.abs(pz - cz) - sz
    ox = np.maximum(qx, 0.0)
    oy = np.maximum(qy, 0.0)
    oz = np.maximum(qz, 0.0)
    out_d = np.sqrt(ox * ox + oy * oy + oz * oz + 1e-10)
    in_d = np.minimum(np.maximum(qx, np.maximum(qy, qz)), 0.0)
    return out_d + in_d - round_r


def sd_ellipsoid(px, py, pz, cx, cy, cz, rx, ry, rz):
    nx = (px - cx) / rx
    ny = (py - cy) / ry
    nz = (pz - cz) / rz
    k0 = np.sqrt(nx * nx + ny * ny + nz * nz + 1e-10)
    nx2 = nx / rx
    ny2 = ny / ry
    nz2 = nz / rz
    k1 = np.sqrt(nx2 * nx2 + ny2 * ny2 + nz2 * nz2 + 1e-10)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-6)


def get_pose(col: int):
    """Return articulated 3D joint positions in human local space (x=right, y=up, z=forward)."""
    crouch = col >= 6
    breath = 0.015 if col == 1 else 0.0

    # Stride phases:
    # 0,1: idle; 2: R step forward; 3: R pass; 4: L step forward; 5: L pass; 6: crouch A; 7: crouch B
    if col in (0, 1):
        stride_r = 0.03
        stride_l = -0.03
        lift_r = 0.0
        lift_l = 0.0
        l_arm_swing = -0.02
        bob = 0.0 if col == 0 else 0.012
    elif col == 2:
        stride_r = 0.24
        stride_l = -0.22
        lift_r = 0.02
        lift_l = 0.03
        l_arm_swing = 0.20
        bob = -0.02
    elif col == 3:
        stride_r = 0.06
        stride_l = 0.08
        lift_r = 0.0
        lift_l = 0.14
        l_arm_swing = 0.04
        bob = 0.025
    elif col == 4:
        stride_r = -0.22
        stride_l = 0.24
        lift_r = 0.03
        lift_l = 0.02
        l_arm_swing = -0.22
        bob = -0.02
    elif col == 5:
        stride_r = 0.08
        stride_l = 0.06
        lift_r = 0.14
        lift_l = 0.0
        l_arm_swing = -0.04
        bob = 0.025
    elif col == 6:
        stride_r = 0.14
        stride_l = -0.14
        lift_r = 0.0
        lift_l = 0.02
        l_arm_swing = 0.10
        bob = 0.0
    else:  # col == 7 crouch step
        stride_r = -0.14
        stride_l = 0.15
        lift_r = 0.06
        lift_l = 0.0
        l_arm_swing = -0.10
        bob = -0.015

    if crouch:
        hip_y = 0.64 + bob
        pelvis_z = -0.04
        torso_lean = 0.14
        shoulder_y = 1.07 + bob
        head_y = 1.32 + bob
        head_z = 0.16
        knee_bias = 0.18
        light_y = 0.86 + bob
        light_z = 0.36
    else:
        hip_y = 0.90 + bob
        pelvis_z = 0.0
        torso_lean = 0.03
        shoulder_y = 1.39 + bob + breath
        head_y = 1.65 + bob + breath * 0.6
        head_z = 0.03
        knee_bias = 0.06
        light_y = 1.14 + bob
        light_z = 0.34

    # Right & Left legs
    r_hip = (0.115, hip_y, pelvis_z)
    l_hip = (-0.115, hip_y, pelvis_z)

    r_foot = (0.125, 0.065 + lift_r, stride_r)
    l_foot = (-0.125, 0.065 + lift_l, stride_l)

    r_knee_y = hip_y * 0.52 + lift_r * 0.45
    l_knee_y = hip_y * 0.52 + lift_l * 0.45
    r_knee = (0.13, r_knee_y, (pelvis_z + stride_r) * 0.5 + knee_bias)
    l_knee = (-0.13, l_knee_y, (pelvis_z + stride_l) * 0.5 + knee_bias)

    # Torso shoulders
    r_sh = (0.24, shoulder_y, torso_lean)
    l_sh = (-0.24, shoulder_y, torso_lean)

    # Right arm aims flashlight steadily forward
    r_elbow = (0.29, shoulder_y - 0.21, torso_lean + 0.08)
    r_hand = (0.21, light_y, light_z)
    light_tip = (0.21, light_y + 0.02, light_z + 0.22)
    light_tail = (0.21, light_y - 0.01, light_z - 0.07)

    # Left arm swings in walk or braces chest in crouch
    if crouch:
        l_elbow = (-0.29, shoulder_y - 0.20, torso_lean + 0.08)
        l_hand = (-0.17, light_y - 0.04, light_z - 0.07)
    else:
        l_elbow = (-0.29, shoulder_y - 0.23, torso_lean + l_arm_swing * 0.45)
        l_hand = (-0.26, shoulder_y - 0.43, torso_lean + l_arm_swing * 1.1)

    return {
        "crouch": crouch,
        "hip_y": hip_y,
        "pelvis_z": pelvis_z,
        "torso_lean": torso_lean,
        "shoulder_y": shoulder_y,
        "head_y": head_y,
        "head_z": head_z,
        "r_hip": r_hip,
        "l_hip": l_hip,
        "r_knee": r_knee,
        "l_knee": l_knee,
        "r_foot": r_foot,
        "l_foot": l_foot,
        "r_sh": r_sh,
        "l_sh": l_sh,
        "r_elbow": r_elbow,
        "r_hand": r_hand,
        "l_elbow": l_elbow,
        "l_hand": l_hand,
        "light_tip": light_tip,
        "light_tail": light_tail,
    }


def scene_sdf(px, py, pz, pose, need_mat=False, suit="scavenger"):
    """Evaluate signed distance (and optional material ID) for stylized AAA 3D operator."""
    hy = pose["hip_y"]
    pz0 = pose["pelvis_z"]
    sy = pose["shoulder_y"]
    tle = pose["torso_lean"]
    hdy = pose["head_y"]
    hdz = pose["head_z"]

    # 1. Athletic V-Tapered Torso & Layered Tactical Jacket
    chest_cy = (hy + sy) * 0.57
    chest_cz = (pz0 + tle) * 0.62
    d_chest = sd_ellipsoid(px, py, pz, 0.0, chest_cy + 0.05, chest_cz + 0.01, 0.195, (sy - hy) * 0.38, 0.122)
    d_waist = sd_ellipsoid(px, py, pz, 0.0, hy + 0.06, pz0, 0.148, 0.125, 0.106)
    d_jacket = smin(d_chest, d_waist, 0.075)

    # Crisp articulated arms (sleeker, athletic, not balloon-like)
    r_sh, l_sh = pose["r_sh"], pose["l_sh"]
    r_el, l_el = pose["r_elbow"], pose["l_elbow"]
    r_hd, l_hd = pose["r_hand"], pose["l_hand"]

    d_r_arm = smin(
        sd_capsule(px, py, pz, r_sh[0] * 0.92, r_sh[1], r_sh[2], r_el[0] * 0.94, r_el[1], r_el[2], 0.056),
        sd_capsule(px, py, pz, r_el[0] * 0.94, r_el[1], r_el[2], r_hd[0], r_hd[1], r_hd[2], 0.046),
        0.024,
    )
    d_l_arm = smin(
        sd_capsule(px, py, pz, l_sh[0] * 0.92, l_sh[1], l_sh[2], l_el[0] * 0.94, l_el[1], l_el[2], 0.056),
        sd_capsule(px, py, pz, l_el[0] * 0.94, l_el[1], l_el[2], l_hd[0], l_hd[1], l_hd[2], 0.046),
        0.024,
    )
    d_jacket = smin(d_jacket, np.minimum(d_r_arm, d_l_arm), 0.032)

    # Sculpted neck scarf / high tactical collar (distinct material!)
    d_scarf = smin(
        sd_capsule(px, py, pz, -0.095, sy + 0.055, tle - 0.015, 0.095, sy + 0.055, tle - 0.015, 0.072),
        sd_ellipsoid(px, py, pz, 0.0, sy + 0.02, tle + 0.078, 0.115, 0.068, 0.055),
        0.025,
    )

    # Sculpted angular armor shoulder pauldrons & chest armor plate (MAT_ACCENT)
    d_pauldron_r = sd_box(px, py, pz, r_sh[0] * 0.95 + 0.015, r_sh[1] + 0.012, r_sh[2], 0.055, 0.036, 0.068, 0.022)
    d_pauldron_l = sd_box(px, py, pz, l_sh[0] * 0.95 - 0.015, l_sh[1] + 0.012, l_sh[2], 0.055, 0.036, 0.068, 0.022)
    d_chest_plate = sd_box(px, py, pz, 0.0, chest_cy + 0.05, chest_cz + 0.11, 0.125, 0.10, 0.026, 0.018)
    d_accent = np.minimum(np.minimum(d_pauldron_r, d_pauldron_l), d_chest_plate)

    # Tactical belt, pouches, harness straps & fingerless gloves
    d_belt = sd_box(px, py, pz, 0.0, hy + 0.02, pz0, 0.156, 0.026, 0.112, 0.014)
    d_pouches = np.minimum(
        sd_box(px, py, pz, 0.105, hy + 0.01, pz0 + 0.095, 0.032, 0.042, 0.025, 0.008),
        sd_box(px, py, pz, -0.105, hy + 0.01, pz0 + 0.095, 0.032, 0.042, 0.025, 0.008),
    )
    d_strap_r = sd_capsule(px, py, pz, 0.095, sy + 0.03, tle - 0.02, 0.085, hy + 0.04, pz0 + 0.105, 0.018)
    d_strap_l = sd_capsule(px, py, pz, -0.095, sy + 0.03, tle - 0.02, -0.085, hy + 0.04, pz0 + 0.105, 0.018)
    d_gloves = np.minimum(
        sd_ellipsoid(px, py, pz, r_hd[0], r_hd[1], r_hd[2], 0.044, 0.042, 0.048),
        sd_ellipsoid(px, py, pz, l_hd[0], l_hd[1], l_hd[2], 0.042, 0.042, 0.042),
    )
    d_strap = np.minimum(np.minimum(np.minimum(d_belt, d_pouches), np.minimum(d_strap_r, d_strap_l)), d_gloves)

    # 2. Tactical Backpack & Glowing Rig Status Core
    pack_cy = chest_cy + 0.03
    pack_cz = chest_cz - 0.165
    d_pack_main = sd_box(px, py, pz, 0.0, pack_cy, pack_cz, 0.132, 0.165, 0.068, 0.026)
    d_pack_roll = sd_capsule(px, py, pz, -0.11, pack_cy + 0.16, pack_cz, 0.11, pack_cy + 0.16, pack_cz, 0.042)
    d_pack = smin(d_pack_main, d_pack_roll, 0.02)
    d_beacon = sd_box(px, py, pz, 0.0, pack_cy + 0.02, pack_cz - 0.078, 0.034, 0.085, 0.014, 0.008)

    # 3. Stylized Heroic Head & Per-Operator Sculpted Hair / Helmet / Goggles!
    d_neck = sd_capsule(px, py, pz, 0.0, sy, tle, 0.0, hdy - 0.05, hdz, 0.056)
    d_skull = sd_ellipsoid(px, py, pz, 0.0, hdy + 0.015, hdz, 0.112, 0.132, 0.120)
    d_jaw = sd_ellipsoid(px, py, pz, 0.0, hdy - 0.058, hdz + 0.030, 0.074, 0.072, 0.082)
    d_skin = smin(d_neck, smin(d_skull, d_jaw, 0.035), 0.025)

    # Expressive eyes / glowing optics
    d_eyes = np.minimum(
        sd_ellipsoid(px, py, pz, 0.040, hdy + 0.008, hdz + 0.104, 0.020, 0.013, 0.014),
        sd_ellipsoid(px, py, pz, -0.040, hdy + 0.008, hdz + 0.104, 0.020, 0.013, 0.014),
    )

    # Operator-specific 3D headgear / hair silhouette!
    d_hair_base = sd_ellipsoid(px, py, pz, 0.0, hdy + 0.058, hdz - 0.016, 0.122, 0.110, 0.128)
    if suit == "scavenger":
        # VEX: Swept spiky windswept hair locks
        s1 = sd_capsule(px, py, pz, -0.02, hdy + 0.12, hdz + 0.02, 0.09, hdy + 0.165, hdz - 0.05, 0.048)
        s2 = sd_capsule(px, py, pz, 0.04, hdy + 0.10, hdz + 0.04, 0.13, hdy + 0.12, hdz - 0.04, 0.042)
        s3 = sd_capsule(px, py, pz, -0.07, hdy + 0.10, hdz + 0.01, -0.12, hdy + 0.13, hdz - 0.06, 0.042)
        d_hair = smin(d_hair_base, np.minimum(s1, np.minimum(s2, s3)), 0.025)
        d_cut = (hdy + 0.032 - py) + 0.14 * (pz - hdz)
        d_hair = np.maximum(d_hair, d_cut * 0.7)
    elif suit == "medic":
        # DR. KIRA: Sleek dark high ponytail + glowing cyan forehead goggles
        d_pony = smin(
            sd_capsule(px, py, pz, 0.0, hdy + 0.09, hdz - 0.10, 0.0, hdy + 0.02, hdz - 0.22, 0.056),
            sd_capsule(px, py, pz, 0.0, hdy + 0.02, hdz - 0.22, 0.0, hdy - 0.10, hdz - 0.24, 0.036),
            0.025,
        )
        d_hair = smin(d_hair_base, d_pony, 0.025)
        d_cut = (hdy + 0.035 - py) + 0.14 * (pz - hdz)
        d_hair = np.maximum(d_hair, d_cut * 0.7)
        d_gog = sd_box(px, py, pz, 0.0, hdy + 0.075, hdz + 0.095, 0.088, 0.032, 0.032, 0.014)
        d_accent = np.minimum(d_accent, d_gog)
        d_eyes = np.minimum(d_eyes, sd_box(px, py, pz, 0.0, hdy + 0.075, hdz + 0.118, 0.068, 0.020, 0.012, 0.006))
    elif suit == "engineer":
        # JAX: Spiky hair + chunky amber brass goggles + glowing shoulder holo-module
        s1 = sd_capsule(px, py, pz, 0.0, hdy + 0.12, hdz, 0.05, hdy + 0.20, hdz - 0.04, 0.046)
        s2 = sd_capsule(px, py, pz, -0.06, hdy + 0.11, hdz, -0.11, hdy + 0.17, hdz - 0.05, 0.040)
        s3 = sd_capsule(px, py, pz, 0.06, hdy + 0.10, hdz, 0.12, hdy + 0.15, hdz - 0.04, 0.040)
        d_hair = smin(d_hair_base, np.minimum(s1, np.minimum(s2, s3)), 0.025)
        d_cut = (hdy + 0.032 - py) + 0.14 * (pz - hdz)
        d_hair = np.maximum(d_hair, d_cut * 0.7)
        g_l = sd_ellipsoid(px, py, pz, -0.048, hdy + 0.078, hdz + 0.108, 0.036, 0.032, 0.028)
        g_r = sd_ellipsoid(px, py, pz, 0.048, hdy + 0.078, hdz + 0.108, 0.036, 0.032, 0.028)
        d_accent = np.minimum(d_accent, np.minimum(g_l, g_r))
        d_beacon = np.minimum(d_beacon, sd_box(px, py, pz, -0.13, sy + 0.09, tle - 0.11, 0.036, 0.052, 0.016, 0.008))
    elif suit == "hazmat":
        # DR. SATO: Sealed domed bio-helmet + glowing twin emerald chest canisters
        d_hair = sd_ellipsoid(px, py, pz, 0.0, hdy + 0.02, hdz - 0.01, 0.138, 0.148, 0.142)
        d_visor = sd_ellipsoid(px, py, pz, 0.0, hdy + 0.018, hdz + 0.088, 0.095, 0.082, 0.065)
        d_eyes = np.minimum(d_eyes, d_visor)
        c_l = sd_capsule(px, py, pz, -0.065, chest_cy + 0.08, chest_cz + 0.135, -0.065, chest_cy - 0.03, chest_cz + 0.135, 0.028)
        c_r = sd_capsule(px, py, pz, 0.065, chest_cy + 0.08, chest_cz + 0.135, 0.065, chest_cy - 0.03, chest_cz + 0.135, 0.028)
        d_beacon = np.minimum(d_beacon, np.minimum(c_l, c_r))
    elif suit == "ghost":
        # NYX: Side-swept cyber dreadlocks + high glowing collar + cyan ear optic
        dr1 = sd_capsule(px, py, pz, -0.03, hdy + 0.11, hdz, -0.11, hdy - 0.02, hdz + 0.04, 0.045)
        dr2 = sd_capsule(px, py, pz, 0.02, hdy + 0.12, hdz - 0.02, -0.09, hdy + 0.02, hdz - 0.04, 0.048)
        d_hair = smin(d_hair_base, np.minimum(dr1, dr2), 0.022)
        d_cut = (hdy + 0.035 - py) + 0.14 * (pz - hdz)
        d_hair = np.maximum(d_hair, d_cut * 0.7)
        d_optic = sd_box(px, py, pz, 0.115, hdy + 0.01, hdz + 0.045, 0.024, 0.022, 0.048, 0.008)
        d_beacon = np.minimum(d_beacon, d_optic)
    else:
        # CMDR. KANE: Matte ballistic tactical helmet + 4 glowing crimson quad-NVG lenses
        d_hair = smin(
            sd_ellipsoid(px, py, pz, 0.0, hdy + 0.055, hdz - 0.012, 0.132, 0.118, 0.138),
            sd_box(px, py, pz, 0.0, hdy + 0.09, hdz + 0.105, 0.108, 0.028, 0.038, 0.010),
            0.018,
        )
        d_cut = (hdy + 0.025 - py) + 0.10 * (pz - hdz)
        d_hair = np.maximum(d_hair, d_cut * 0.7)
        nvg = np.minimum(
            np.minimum(
                sd_ellipsoid(px, py, pz, -0.072, hdy + 0.088, hdz + 0.138, 0.020, 0.020, 0.018),
                sd_ellipsoid(px, py, pz, -0.025, hdy + 0.088, hdz + 0.142, 0.020, 0.020, 0.018),
            ),
            np.minimum(
                sd_ellipsoid(px, py, pz, 0.025, hdy + 0.088, hdz + 0.142, 0.020, 0.020, 0.018),
                sd_ellipsoid(px, py, pz, 0.072, hdy + 0.088, hdz + 0.138, 0.020, 0.020, 0.018),
            ),
        )
        d_beacon = np.minimum(d_beacon, nvg)

    # 4. Athletic Cargo Pants, Armored Kneepads & Chunky Sci-Fi Boots
    rh, rk, rf = pose["r_hip"], pose["r_knee"], pose["r_foot"]
    lh, lk, lf = pose["l_hip"], pose["l_knee"], pose["l_foot"]

    d_r_leg = smin(
        sd_capsule(px, py, pz, rh[0], rh[1], rh[2], rk[0], rk[1], rk[2], 0.068),
        sd_capsule(px, py, pz, rk[0], rk[1], rk[2], rf[0], rf[1] + 0.05, rf[2], 0.056),
        0.025,
    )
    d_l_leg = smin(
        sd_capsule(px, py, pz, lh[0], lh[1], lh[2], lk[0], lk[1], lk[2], 0.068),
        sd_capsule(px, py, pz, lk[0], lk[1], lk[2], lf[0], lf[1] + 0.05, lf[2], 0.056),
        0.025,
    )
    d_pants = smin(d_r_leg, d_l_leg, 0.024)

    # Armored kneepads
    d_knees = np.minimum(
        sd_box(px, py, pz, rk[0], rk[1], rk[2] + 0.055, 0.042, 0.048, 0.022, 0.012),
        sd_box(px, py, pz, lk[0], lk[1], lk[2] + 0.055, 0.042, 0.048, 0.022, 0.012),
    )
    d_accent = np.minimum(d_accent, d_knees)

    # Chunky tactical combat boots
    d_r_boot = smin(
        sd_box(px, py, pz, rf[0], rf[1], rf[2] + 0.045, 0.056, 0.052, 0.095, 0.020),
        sd_capsule(px, py, pz, rf[0], rf[1] + 0.02, rf[2], rf[0], rf[1] + 0.11, rf[2], 0.055),
        0.018,
    )
    d_l_boot = smin(
        sd_box(px, py, pz, lf[0], lf[1], lf[2] + 0.045, 0.056, 0.052, 0.095, 0.020),
        sd_capsule(px, py, pz, lf[0], lf[1] + 0.02, lf[2], lf[0], lf[1] + 0.11, lf[2], 0.055),
        0.018,
    )
    d_boots = np.minimum(d_r_boot, d_l_boot)

    # 5. Heavy Metallic Tactical Flashlight + Bright Lens
    lt, lb = pose["light_tip"], pose["light_tail"]
    d_light_body = sd_capsule(px, py, pz, lb[0], lb[1], lb[2], lt[0], lt[1], lt[2], 0.027)
    d_light_head = sd_capsule(px, py, pz, lt[0], lt[1] - 0.004, lt[2] - 0.03, lt[0], lt[1], lt[2] + 0.015, 0.042)
    d_metal = np.minimum(d_light_body, d_light_head)
    d_lens = sd_ellipsoid(px, py, pz, lt[0], lt[1], lt[2] + 0.046, 0.033, 0.033, 0.018)

    d_min = np.minimum(d_jacket, d_scarf)
    d_min = np.minimum(d_min, d_accent)
    d_min = np.minimum(d_min, d_strap)
    d_min = np.minimum(d_min, d_pack)
    d_min = np.minimum(d_min, d_beacon)
    d_min = np.minimum(d_min, d_skin)
    d_min = np.minimum(d_min, d_eyes)
    d_min = np.minimum(d_min, d_hair)
    d_min = np.minimum(d_min, d_pants)
    d_min = np.minimum(d_min, d_boots)
    d_min = np.minimum(d_min, d_metal)
    d_min = np.minimum(d_min, d_lens)

    if not need_mat:
        return d_min

    mat = np.zeros_like(d_min, dtype=np.int32)
    pairs = [
        (d_jacket, MAT_JACKET),
        (d_scarf, MAT_SCARF),
        (d_accent, MAT_ACCENT),
        (d_strap, MAT_STRAP),
        (d_pack, MAT_PACK),
        (d_beacon, MAT_BEACON),
        (d_skin, MAT_SKIN),
        (d_eyes, MAT_EYES),
        (d_hair, MAT_HAIR),
        (d_pants, MAT_PANTS),
        (d_boots, MAT_BOOTS),
        (d_metal, MAT_METAL),
        (d_lens, MAT_LENS),
    ]
    eps_pick = 1e-4
    for d_part, mid in pairs:
        mask = d_part <= d_min + eps_pick
        mat = np.where(mask, mid, mat)
    return d_min, mat


SUIT_PALETTES = {
    "scavenger": {
        MAT_SKIN: (0.86, 0.64, 0.49, 22.0, 0.14),
        MAT_HAIR: (0.12, 0.10, 0.10, 18.0, 0.18),
        MAT_JACKET: (0.30, 0.36, 0.29, 14.0, 0.12),   # Weathered olive survival jacket
        MAT_SCARF: (0.86, 0.38, 0.14, 14.0, 0.12),    # Iconic orange-amber neck scarf!
        MAT_ACCENT: (0.34, 0.22, 0.15, 24.0, 0.22),   # Rugged brown leather shoulder pads
        MAT_PANTS: (0.18, 0.21, 0.26, 12.0, 0.10),
        MAT_BOOTS: (0.14, 0.10, 0.08, 28.0, 0.24),
        MAT_PACK: (0.20, 0.24, 0.28, 18.0, 0.16),
        MAT_STRAP: (0.12, 0.11, 0.10, 28.0, 0.22),
        MAT_METAL: (0.52, 0.58, 0.64, 52.0, 0.72),
        MAT_EYES: (0.06, 0.05, 0.05, 64.0, 0.35),
        MAT_BEACON: (0.98, 0.62, 0.08, 16.0, 0.20),
        MAT_LENS: (1.00, 0.96, 0.74, 16.0, 0.20),
        "beacon_emit": (0.95, 0.56, 0.08),
        "rim_tint": (0.98, 0.66, 0.22),
    },
    "medic": {
        MAT_SKIN: (0.88, 0.67, 0.54, 22.0, 0.14),
        MAT_HAIR: (0.16, 0.10, 0.08, 22.0, 0.20),     # Dark chestnut high ponytail
        MAT_JACKET: (0.86, 0.89, 0.94, 24.0, 0.24),   # Matte ceramic white armor
        MAT_SCARF: (0.16, 0.18, 0.22, 18.0, 0.16),    # Dark undersuit collar
        MAT_ACCENT: (0.80, 0.14, 0.18, 32.0, 0.30),   # Crimson trauma chest & shoulder plates
        MAT_PANTS: (0.16, 0.20, 0.26, 14.0, 0.12),
        MAT_BOOTS: (0.16, 0.16, 0.20, 32.0, 0.26),
        MAT_PACK: (0.82, 0.14, 0.18, 24.0, 0.26),
        MAT_STRAP: (0.16, 0.16, 0.18, 28.0, 0.24),
        MAT_METAL: (0.64, 0.70, 0.76, 56.0, 0.75),
        MAT_EYES: (0.14, 0.95, 0.92, 52.0, 0.45),     # Cyan glowing goggles
        MAT_BEACON: (0.18, 0.94, 0.92, 18.0, 0.24),
        MAT_LENS: (1.00, 0.96, 0.78, 16.0, 0.20),
        "beacon_emit": (0.18, 0.94, 0.92),
        "eye_emit": (0.16, 0.92, 0.88),
        "rim_tint": (0.95, 0.26, 0.34),
    },
    "engineer": {
        MAT_SKIN: (0.86, 0.64, 0.50, 20.0, 0.14),
        MAT_HAIR: (0.10, 0.10, 0.12, 20.0, 0.18),     # Messy spiky dark hair
        MAT_JACKET: (0.94, 0.44, 0.08, 18.0, 0.16),   # Vivid safety-orange adventure jacket!
        MAT_SCARF: (0.20, 0.22, 0.24, 14.0, 0.12),    # Dark charcoal neck scarf
        MAT_ACCENT: (0.82, 0.62, 0.22, 42.0, 0.45),   # Brass goggles & tactical kneepads
        MAT_PANTS: (0.24, 0.20, 0.18, 14.0, 0.12),
        MAT_BOOTS: (0.18, 0.14, 0.12, 30.0, 0.24),
        MAT_PACK: (0.28, 0.32, 0.38, 28.0, 0.34),
        MAT_STRAP: (0.15, 0.15, 0.16, 30.0, 0.24),
        MAT_METAL: (0.68, 0.72, 0.76, 58.0, 0.76),
        MAT_EYES: (0.10, 0.10, 0.10, 64.0, 0.38),
        MAT_BEACON: (0.18, 0.88, 1.00, 18.0, 0.24),   # Cyan glowing holo-scanner!
        MAT_LENS: (1.00, 0.96, 0.74, 16.0, 0.20),
        "beacon_emit": (0.18, 0.88, 1.05),
        "rim_tint": (0.98, 0.58, 0.18),
    },
    "ghost": {
        MAT_SKIN: (0.68, 0.48, 0.36, 22.0, 0.16),     # Stylized warm skin tone
        MAT_HAIR: (0.10, 0.09, 0.12, 22.0, 0.18),     # Side-swept dark dreadlocks
        MAT_JACKET: (0.12, 0.16, 0.28, 24.0, 0.24),   # Midnight navy cyber coat
        MAT_SCARF: (0.10, 0.78, 0.96, 32.0, 0.35),    # Neon cyan glowing high collar!
        MAT_ACCENT: (0.44, 0.28, 0.62, 34.0, 0.34),   # Matte violet armor pauldrons
        MAT_PANTS: (0.10, 0.12, 0.20, 16.0, 0.14),
        MAT_BOOTS: (0.14, 0.12, 0.24, 34.0, 0.30),
        MAT_PACK: (0.12, 0.16, 0.28, 24.0, 0.24),
        MAT_STRAP: (0.08, 0.26, 0.38, 32.0, 0.28),
        MAT_METAL: (0.42, 0.52, 0.62, 56.0, 0.74),
        MAT_EYES: (0.12, 0.10, 0.10, 64.0, 0.40),
        MAT_BEACON: (0.14, 0.94, 1.00, 18.0, 0.26),
        MAT_LENS: (0.86, 0.98, 1.00, 16.0, 0.20),
        "beacon_emit": (0.14, 0.94, 1.08),
        "rim_tint": (0.22, 0.86, 1.00),
    },
    "hazmat": {
        MAT_SKIN: (0.80, 0.62, 0.48, 20.0, 0.14),
        MAT_HAIR: (0.82, 0.62, 0.16, 36.0, 0.36),     # Yellow-ochre titanium bio-helmet
        MAT_JACKET: (0.78, 0.58, 0.14, 24.0, 0.24),   # Yellow-ochre exosuit
        MAT_SCARF: (0.16, 0.18, 0.20, 32.0, 0.30),    # Dark ribbed pressure hoses
        MAT_ACCENT: (0.26, 0.30, 0.32, 40.0, 0.40),   # Dark titanium chest armor
        MAT_PANTS: (0.62, 0.46, 0.12, 20.0, 0.18),
        MAT_BOOTS: (0.14, 0.15, 0.16, 34.0, 0.30),
        MAT_PACK: (0.28, 0.32, 0.34, 34.0, 0.32),
        MAT_STRAP: (0.14, 0.15, 0.16, 30.0, 0.24),
        MAT_METAL: (0.54, 0.60, 0.66, 52.0, 0.68),
        MAT_EYES: (0.10, 0.82, 0.58, 56.0, 0.55),     # Glossy emerald HUD visor!
        MAT_BEACON: (0.14, 0.98, 0.58, 18.0, 0.26),   # Glowing emerald bio-canisters
        MAT_LENS: (1.00, 0.96, 0.74, 16.0, 0.20),
        "beacon_emit": (0.14, 0.98, 0.58),
        "eye_emit": (0.10, 0.72, 0.46),
        "rim_tint": (0.20, 0.95, 0.58),
    },
    "specops": {
        MAT_SKIN: (0.80, 0.58, 0.45, 20.0, 0.14),
        MAT_HAIR: (0.10, 0.11, 0.14, 34.0, 0.32),     # Matte carbon tactical helmet
        MAT_JACKET: (0.13, 0.15, 0.19, 22.0, 0.22),   # Carbon ballistic vest
        MAT_SCARF: (0.16, 0.17, 0.20, 14.0, 0.12),    # Dark tactical scarf
        MAT_ACCENT: (0.18, 0.19, 0.23, 44.0, 0.42),   # Heavy carbon armor plates
        MAT_PANTS: (0.10, 0.12, 0.16, 14.0, 0.12),
        MAT_BOOTS: (0.08, 0.09, 0.11, 34.0, 0.30),
        MAT_PACK: (0.12, 0.14, 0.18, 22.0, 0.20),
        MAT_STRAP: (0.08, 0.09, 0.10, 32.0, 0.26),
        MAT_METAL: (0.42, 0.48, 0.56, 58.0, 0.76),
        MAT_EYES: (0.08, 0.08, 0.08, 64.0, 0.38),
        MAT_BEACON: (0.98, 0.16, 0.22, 18.0, 0.26),   # Glowing crimson quad-NVG optics!
        MAT_LENS: (1.00, 0.96, 0.74, 16.0, 0.20),
        "beacon_emit": (1.05, 0.16, 0.24),
        "rim_tint": (0.98, 0.22, 0.32),
    },
}


def render_cell(aim_deg: float, col: int, size: int = 144, suit: str = "scavenger") -> Image.Image:
    """Render one 2.5D upright human pose at world yaw `aim_deg` and return `size x size` RGBA."""
    pose = get_pose(col)
    ang = math.radians(aim_deg)
    fx = math.cos(ang)
    fz = math.sin(ang)

    # Camera looking from South-Above (+Z, +Y, ~39 deg pitch down) toward (0, 0.62, 0)
    # Orthogonal projection scaled so full upright human + crouch maps cleanly with feet around v=0.78
    elev = math.radians(39.0)
    ce = math.cos(elev)
    se = math.sin(elev)

    # Forward = (0, -se, -ce); Right = (1, 0, 0); Up_cam = (0, ce, -se)
    target_y = 0.72
    span = 2.24

    u = np.linspace(-0.5, 0.5, size, dtype=np.float32) * span
    v = np.linspace(0.5, -0.5, size, dtype=np.float32) * span
    uu, vv = np.meshgrid(u, v)

    # Ray origin in world space at cam_dist = 4.0 back along -forward
    cam_d = 4.0
    rox = uu
    roy = target_y + cam_d * se + vv * ce
    roz = cam_d * ce - vv * se

    rdx = np.zeros_like(uu)
    rdy = np.full_like(uu, -se)
    rdz = np.full_like(uu, -ce)

    # Pre-cull rays with generous cylinder/box around character center (0, 0.9, 0), radius 0.92
    # Closest t along ray to origin (0, 0.9, 0)
    dy_c = roy - 0.9
    t_center = -(rdx * rox + rdy * dy_c + rdz * roz)
    px_c = rox + rdx * t_center
    py_c = dy_c + rdy * t_center
    pz_c = roz + rdz * t_center
    dist2_c = px_c * px_c + py_c * py_c + pz_c * pz_c

    active = dist2_c <= (0.86 * 0.86)
    idx_y, idx_x = np.nonzero(active)

    img_rgba = np.zeros((size, size, 4), dtype=np.uint8)
    if len(idx_y) == 0:
        return Image.fromarray(img_rgba, "RGBA")

    ax_ox = rox[idx_y, idx_x]
    ax_oy = roy[idx_y, idx_x]
    ax_oz = roz[idx_y, idx_x]
    ax_dx = rdx[idx_y, idx_x]
    ax_dy = rdy[idx_y, idx_x]
    ax_dz = rdz[idx_y, idx_x]

    # World -> Local helper: z_loc = wx*fx + wz*fz; x_loc = -wx*fz + wz*fx; y_loc = wy
    def to_local(wx, wy, wz):
        return -wx * fz + wz * fx, wy, wx * fx + wz * fz

    t = np.maximum(0.5, t_center[idx_y, idx_x] - 1.15)
    t_max = t + 2.4
    hit = np.zeros(len(idx_y), dtype=bool)
    min_d_ever = np.full(len(idx_y), 999.0, dtype=np.float32)

    for _ in range(36):
        wx = ax_ox + ax_dx * t
        wy = ax_oy + ax_dy * t
        wz = ax_oz + ax_dz * t
        lx, ly, lz = to_local(wx, wy, wz)
        d = scene_sdf(lx, ly, lz, pose, need_mat=False, suit=suit)
        min_d_ever = np.minimum(min_d_ever, d)
        newly = (~hit) & (d < 0.0022)
        hit |= newly
        step = np.where(hit | (t > t_max), 0.0, d * 0.94)
        t += step
        if np.all(hit | (t > t_max)):
            break

    # Anti-aliased silhouette alpha from min_d_ever near grazing edge
    edge_aa = np.clip(1.0 - min_d_ever / 0.013, 0.0, 1.0)
    mask_keep = hit | (edge_aa > 0.04)
    if not np.any(mask_keep):
        return Image.fromarray(img_rgba, "RGBA")

    ky = idx_y[mask_keep]
    kx = idx_x[mask_keep]
    kt = t[mask_keep]
    khit = hit[mask_keep]
    kaa = edge_aa[mask_keep]

    wx = ax_ox[mask_keep] + ax_dx[mask_keep] * kt
    wy = ax_oy[mask_keep] + ax_dy[mask_keep] * kt
    wz = ax_oz[mask_keep] + ax_dz[mask_keep] * kt
    lx, ly, lz = to_local(wx, wy, wz)

    _, mat = scene_sdf(lx, ly, lz, pose, need_mat=True, suit=suit)

    # Central-difference normals in local space
    e = 0.0035
    nx_l = scene_sdf(lx + e, ly, lz, pose, False, suit) - scene_sdf(lx - e, ly, lz, pose, False, suit)
    ny_l = scene_sdf(lx, ly + e, lz, pose, False, suit) - scene_sdf(lx, ly - e, lz, pose, False, suit)
    nz_l = scene_sdf(lx, ly, lz + e, pose, False, suit) - scene_sdf(lx, ly, lz - e, pose, False, suit)
    nlen = np.sqrt(nx_l * nx_l + ny_l * ny_l + nz_l * nz_l + 1e-10)
    nx_l /= nlen
    ny_l /= nlen
    nz_l /= nlen

    # Local normal -> World normal: wx = -lx*fz + lz*fx, wy = ly, wz = lx*fx + lz*fz
    nwx = -nx_l * fz + nz_l * fx
    nwy = ny_l
    nwz = nx_l * fx + nz_l * fz

    # Fast 2-step SDF Ambient Occlusion
    ao_d1 = scene_sdf(lx + nx_l * 0.042, ly + ny_l * 0.042, lz + nz_l * 0.042, pose, False, suit) / 0.042
    ao_d2 = scene_sdf(lx + nx_l * 0.10, ly + ny_l * 0.10, lz + nz_l * 0.10, pose, False, suit) / 0.10
    ao = np.clip(0.32 + 0.68 * (0.55 * ao_d1 + 0.45 * ao_d2), 0.28, 1.0)

    # Clean smooth stylized PBR surface (zero wavy artifacts)
    grain = np.zeros_like(lx)

    # Material base colors + roughness/spec
    col_r = np.zeros_like(lx)
    col_g = np.zeros_like(lx)
    col_b = np.zeros_like(lx)
    spec_pow = np.full_like(lx, 18.0)
    spec_str = np.full_like(lx, 0.15)
    emit = np.zeros((len(lx), 3), dtype=np.float32)

    palette = SUIT_PALETTES.get(suit, SUIT_PALETTES["scavenger"])
    for mid, val in palette.items():
        if not isinstance(mid, int):
            continue
        cr, cg, cb, sp, ss = val
        m = mat == mid
        col_r = np.where(m, np.clip(cr + grain, 0.0, 1.0), col_r)
        col_g = np.where(m, np.clip(cg + grain, 0.0, 1.0), col_g)
        col_b = np.where(m, np.clip(cb + grain, 0.0, 1.0), col_b)
        spec_pow = np.where(m, sp, spec_pow)
        spec_str = np.where(m, ss, spec_str)

    emit[mat == MAT_BEACON] = palette["beacon_emit"]
    if "eye_emit" in palette:
        emit[mat == MAT_EYES] = palette["eye_emit"]
    elif suit == "specops":
        emit[mat == MAT_EYES] = (0.98, 0.28, 0.18)
    elif suit == "hazmat":
        emit[mat == MAT_EYES] = (0.12, 0.78, 0.62)
    emit[mat == MAT_LENS] = (1.15, 1.02, 0.68)

    # Lighting:
    # 1. Warm tungsten overhead/front key light (top-front-right) + 6-step soft raymarched self-shadow
    k1 = np.array([0.46, 0.76, 0.46], dtype=np.float32)
    k1 /= np.linalg.norm(k1)
    k1lx = -k1[0] * fz + k1[2] * fx
    k1ly = k1[1]
    k1lz = k1[0] * fx + k1[2] * fz
    sh = np.ones_like(lx)
    for step_t in (0.04, 0.08, 0.14, 0.22, 0.32, 0.44):
        sd_s = scene_sdf(lx + k1lx * step_t, ly + k1ly * step_t, lz + k1lz * step_t, pose, False, suit)
        sh = np.minimum(sh, np.clip(8.0 * sd_s / step_t, 0.0, 1.0))
    sh = 0.35 + 0.65 * sh

    ndotl1 = np.maximum(0.0, nwx * k1[0] + nwy * k1[1] + nwz * k1[2])
    wrap1 = np.clip((nwx * k1[0] + nwy * k1[1] + nwz * k1[2] + 0.35) / 1.35, 0.0, 1.0) * sh

    # 2. Cool cyan-slate bunker rim/fill light from rear-left
    k2 = np.array([-0.68, 0.45, -0.58], dtype=np.float32)
    k2 /= np.linalg.norm(k2)
    wrap2 = np.maximum(0.0, nwx * k2[0] + nwy * k2[1] + nwz * k2[2])

    # 3. Local warm flashlight glow from handheld flashlight lens!
    lt = pose["light_tip"]
    dlx = lt[0] - lx
    dly = lt[1] - ly
    dlz = lt[2] + 0.08 - lz
    ldist2 = dlx * dlx + dly * dly + dlz * dlz + 0.04
    ldist = np.sqrt(ldist2)
    flash_diff = np.maximum(0.0, (nx_l * dlx + ny_l * dly + nz_l * dlz) / ldist)
    flash_atten = np.clip(0.32 / ldist2, 0.0, 1.2) * (0.25 + 0.75 * flash_diff)

    # View vector & Blinn-Phong + Fresnel rim
    vx, vy, vz = -ax_dx[mask_keep], -ax_dy[mask_keep], -ax_dz[mask_keep]
    hx1, hy1, hz1 = k1[0] + vx, k1[1] + vy, k1[2] + vz
    hl1 = np.sqrt(hx1 * hx1 + hy1 * hy1 + hz1 * hz1 + 1e-8)
    ndoth1 = np.maximum(0.0, (nwx * hx1 + nwy * hy1 + nwz * hz1) / hl1)
    spec1 = spec_str * (ndoth1 ** spec_pow) * (ndotl1 > 0.0)

    ndotv = np.clip(nwx * vx + nwy * vy + nwz * vz, 0.0, 1.0)
    fresnel = np.power(1.0 - ndotv, 2.8)

    # Combine lighting with operator accent Fresnel rim for AAA mobile readability
    rt = palette.get("rim_tint", (0.5, 0.75, 1.0))
    amb = 0.27 * ao
    lr = col_r * (amb + wrap1 * 0.90 + wrap2 * 0.20 + flash_atten * 0.55) + spec1 * 1.05 + fresnel * (0.28 * rt[0]) * ao + emit[:, 0]
    lg = col_g * (amb + wrap1 * 0.84 + wrap2 * 0.28 + flash_atten * 0.44) + spec1 * 0.96 + fresnel * (0.28 * rt[1]) * ao + emit[:, 1]
    lb = col_b * (amb + wrap1 * 0.78 + wrap2 * 0.38 + flash_atten * 0.20) + spec1 * 0.86 + fresnel * (0.28 * rt[2]) * ao + emit[:, 2]

    # Subtle ground bounce near boots
    bounce = np.clip(1.0 - ly / 0.5, 0.0, 1.0) * 0.06
    lr += bounce
    lg += bounce * 0.9
    lb += bounce * 0.8

    # ACES-like gentle tone curve so warm highlights never clip ugly
    lr = np.clip(lr / (0.85 + lr * 0.25), 0.0, 1.0)
    lg = np.clip(lg / (0.85 + lg * 0.25), 0.0, 1.0)
    lb = np.clip(lb / (0.85 + lb * 0.25), 0.0, 1.0)

    alpha = np.where(khit, 1.0, kaa * 0.85)
    img_rgba[ky, kx, 0] = (lr * 255.0).astype(np.uint8)
    img_rgba[ky, kx, 1] = (lg * 255.0).astype(np.uint8)
    img_rgba[ky, kx, 2] = (lb * 255.0).astype(np.uint8)
    img_rgba[ky, kx, 3] = (np.clip(alpha, 0.0, 1.0) * 255.0).astype(np.uint8)

    return Image.fromarray(img_rgba, "RGBA")


def bake_preview():
    t0 = time.time()
    # 4 views + crouch preview: SE (45), S (90), E (0), N (270), SE Crouch (45, col=6)
    views = [
        ("SE", 45, 0),
        ("S (FRONT)", 90, 2),
        ("E (RIGHT)", 0, 4),
        ("N (BACK)", 270, 0),
        ("SE CROUCH", 45, 6),
    ]
    sheet = Image.new("RGBA", (128 * len(views), 160), (14, 18, 25, 255))
    d = ImageDraw.Draw(sheet, "RGBA")
    for idx, (label, deg, col) in enumerate(views):
        cell = render_cell(deg, col, size=192).resize((128, 128), Image.Resampling.LANCZOS)
        # Checkerboard floor line reference
        d.rectangle((idx * 128 + 4, 4, (idx + 1) * 128 - 4, 156), outline=(56, 189, 248, 80), width=1)
        d.line([(idx * 128 + 20, 100), ((idx + 1) * 128 - 20, 100)], fill=(245, 158, 11, 90), width=1)
        sheet.alpha_composite(cell, (idx * 128, 0))
        d.text((idx * 128 + 10, 136), label, fill=(226, 232, 240, 255))

    out = os.path.join(OUT_DIR, "player_25d_preview.png")
    sheet.convert("RGB").save(out, optimize=True)
    print(f"PREVIEW_OK ({time.time() - t0:.2f}s): {out}")


def render_portrait(suit: str = "scavenger", size: int = 256) -> Image.Image:
    """Render a high-craft Play-Store 3D studio bust portrait with dramatic rim lighting."""
    pose = get_pose(0)
    ang = math.radians(66.0)
    fx = math.cos(ang)
    fz = math.sin(ang)

    elev = math.radians(14.0)
    ce = math.cos(elev)
    se = math.sin(elev)

    target_y = 1.18
    span = 1.08

    u = np.linspace(-0.5, 0.5, size, dtype=np.float32) * span
    v = np.linspace(0.5, -0.5, size, dtype=np.float32) * span
    uu, vv = np.meshgrid(u, v)

    # Studio backdrop gradient + subtle grid scanlines + character accent rim glow
    accent_map = {
        "scavenger": (245, 158, 11),
        "medic": (239, 68, 68),
        "engineer": (251, 146, 60),
        "hazmat": (52, 211, 153),
        "ghost": (56, 189, 248),
        "specops": (244, 63, 94),
    }
    ac = accent_map.get(suit, (245, 158, 11))
    ny_bg = np.linspace(-1.0, 1.0, size, dtype=np.float32)
    nx_bg = np.linspace(-1.0, 1.0, size, dtype=np.float32)
    bx, by = np.meshgrid(nx_bg, ny_bg)
    rad = np.sqrt(bx * bx + (by + 0.1) ** 2)
    glow = np.exp(-rad * rad * 2.4)
    bg_r = np.clip(10.0 + glow * (ac[0] * 0.24), 0, 255)
    bg_g = np.clip(14.0 + glow * (ac[1] * 0.24), 0, 255)
    bg_b = np.clip(22.0 + glow * (ac[2] * 0.24), 0, 255)
    img_rgb = np.stack([bg_r, bg_g, bg_b], axis=-1).astype(np.uint8)

    cam_d = 3.6
    rox = uu
    roy = target_y + cam_d * se + vv * ce
    roz = cam_d * ce - vv * se
    rdx = np.zeros_like(uu)
    rdy = np.full_like(uu, -se)
    rdz = np.full_like(uu, -ce)

    def to_local(wx, wy, wz):
        return -wx * fz + wz * fx, wy, wx * fx + wz * fz

    dy_c = roy - 1.15
    t_center = -(rdx * rox + rdy * dy_c + rdz * roz)
    px_c = rox + rdx * t_center
    py_c = dy_c + rdy * t_center
    pz_c = roz + rdz * t_center
    active = (px_c * px_c + py_c * py_c + pz_c * pz_c) <= (0.72 * 0.72)
    idx_y, idx_x = np.nonzero(active)
    if len(idx_y) == 0:
        return Image.fromarray(img_rgb, "RGB")

    ax_ox, ax_oy, ax_oz = rox[idx_y, idx_x], roy[idx_y, idx_x], roz[idx_y, idx_x]
    ax_dx, ax_dy, ax_dz = rdx[idx_y, idx_x], rdy[idx_y, idx_x], rdz[idx_y, idx_x]
    t = np.maximum(0.5, t_center[idx_y, idx_x] - 0.95)
    t_max = t + 2.0
    hit = np.zeros(len(idx_y), dtype=bool)
    min_d_ever = np.full(len(idx_y), 999.0, dtype=np.float32)

    for _ in range(42):
        wx, wy, wz = ax_ox + ax_dx * t, ax_oy + ax_dy * t, ax_oz + ax_dz * t
        lx, ly, lz = to_local(wx, wy, wz)
        d = scene_sdf(lx, ly, lz, pose, need_mat=False)
        min_d_ever = np.minimum(min_d_ever, d)
        hit |= (~hit) & (d < 0.0018)
        t += np.where(hit | (t > t_max), 0.0, d * 0.94)
        if np.all(hit | (t > t_max)):
            break

    edge_aa = np.clip(1.0 - min_d_ever / 0.009, 0.0, 1.0)
    keep = hit | (edge_aa > 0.04)
    if not np.any(keep):
        return Image.fromarray(img_rgb, "RGB")

    ky, kx = idx_y[keep], idx_x[keep]
    kt, khit, kaa = t[keep], hit[keep], edge_aa[keep]
    wx, wy, wz = ax_ox[keep] + ax_dx[keep] * kt, ax_oy[keep] + ax_dy[keep] * kt, ax_oz[keep] + ax_dz[keep] * kt
    lx, ly, lz = to_local(wx, wy, wz)
    _, mat = scene_sdf(lx, ly, lz, pose, need_mat=True)

    e = 0.003
    nx_l = scene_sdf(lx + e, ly, lz, pose) - scene_sdf(lx - e, ly, lz, pose)
    ny_l = scene_sdf(lx, ly + e, lz, pose) - scene_sdf(lx, ly - e, lz, pose)
    nz_l = scene_sdf(lx, ly, lz + e, pose) - scene_sdf(lx, ly, lz - e, pose)
    nlen = np.sqrt(nx_l * nx_l + ny_l * ny_l + nz_l * nz_l + 1e-10)
    nx_l, ny_l, nz_l = nx_l / nlen, ny_l / nlen, nz_l / nlen
    nwx, nwy, nwz = -nx_l * fz + nz_l * fx, ny_l, nx_l * fx + nz_l * fz

    ao1 = scene_sdf(lx + nx_l * 0.04, ly + ny_l * 0.04, lz + nz_l * 0.04, pose) / 0.04
    ao2 = scene_sdf(lx + nx_l * 0.10, ly + ny_l * 0.10, lz + nz_l * 0.10, pose) / 0.10
    ao = np.clip(0.30 + 0.70 * (0.55 * ao1 + 0.45 * ao2), 0.25, 1.0)
    grain = np.sin(lx * 110.0 + np.sin(ly * 60.0) * 2.0) * np.cos(lz * 90.0) * 0.018

    col_r = np.zeros_like(lx)
    col_g = np.zeros_like(lx)
    col_b = np.zeros_like(lx)
    spec_pow = np.full_like(lx, 18.0)
    spec_str = np.full_like(lx, 0.15)
    emit = np.zeros((len(lx), 3), dtype=np.float32)

    palette = SUIT_PALETTES.get(suit, SUIT_PALETTES["scavenger"])
    for mid, val in palette.items():
        if not isinstance(mid, int):
            continue
        cr, cg, cb, sp, ss = val
        m = mat == mid
        col_r = np.where(m, np.clip(cr + grain, 0.0, 1.0), col_r)
        col_g = np.where(m, np.clip(cg + grain, 0.0, 1.0), col_g)
        col_b = np.where(m, np.clip(cb + grain, 0.0, 1.0), col_b)
        spec_pow = np.where(m, sp, spec_pow)
        spec_str = np.where(m, ss, spec_str)

    emit[mat == MAT_BEACON] = palette["beacon_emit"]
    if "eye_emit" in palette:
        emit[mat == MAT_EYES] = palette["eye_emit"]
    elif suit == "specops":
        emit[mat == MAT_EYES] = (0.98, 0.28, 0.18)
    elif suit == "hazmat":
        emit[mat == MAT_EYES] = (0.12, 0.78, 0.62)
    emit[mat == MAT_LENS] = (1.15, 1.02, 0.68)

    k1 = np.array([0.52, 0.62, 0.58], dtype=np.float32)
    k1 /= np.linalg.norm(k1)
    k2 = np.array([-0.75, 0.35, -0.55], dtype=np.float32)
    k2 /= np.linalg.norm(k2)
    ndotl1 = np.maximum(0.0, nwx * k1[0] + nwy * k1[1] + nwz * k1[2])
    wrap1 = np.clip((nwx * k1[0] + nwy * k1[1] + nwz * k1[2] + 0.35) / 1.35, 0.0, 1.0)
    wrap2 = np.maximum(0.0, nwx * k2[0] + nwy * k2[1] + nwz * k2[2])

    vx, vy, vz = -ax_dx[keep], -ax_dy[keep], -ax_dz[keep]
    hx1, hy1, hz1 = k1[0] + vx, k1[1] + vy, k1[2] + vz
    hl1 = np.sqrt(hx1 * hx1 + hy1 * hy1 + hz1 * hz1 + 1e-8)
    spec1 = spec_str * (np.maximum(0.0, (nwx * hx1 + nwy * hy1 + nwz * hz1) / hl1) ** spec_pow) * (ndotl1 > 0)
    fresnel = np.power(1.0 - np.clip(nwx * vx + nwy * vy + nwz * vz, 0.0, 1.0), 2.4)

    amb = 0.26 * ao
    acr, acg, acb = ac[0] / 255.0, ac[1] / 255.0, ac[2] / 255.0
    lr = col_r * (amb + wrap1 * 0.92 + wrap2 * 0.22) + spec1 * 1.05 + fresnel * (0.28 * acr + 0.08) + emit[:, 0]
    lg = col_g * (amb + wrap1 * 0.86 + wrap2 * 0.28) + spec1 * 0.98 + fresnel * (0.28 * acg + 0.10) + emit[:, 1]
    lb = col_b * (amb + wrap1 * 0.80 + wrap2 * 0.38) + spec1 * 0.92 + fresnel * (0.28 * acb + 0.14) + emit[:, 2]

    lr = np.clip(lr / (0.84 + lr * 0.24), 0.0, 1.0) * 255.0
    lg = np.clip(lg / (0.84 + lg * 0.24), 0.0, 1.0) * 255.0
    lb = np.clip(lb / (0.84 + lb * 0.24), 0.0, 1.0) * 255.0

    alpha = np.where(khit, 1.0, kaa * 0.85)
    img_rgb[ky, kx, 0] = (img_rgb[ky, kx, 0] * (1.0 - alpha) + lr * alpha).astype(np.uint8)
    img_rgb[ky, kx, 1] = (img_rgb[ky, kx, 1] * (1.0 - alpha) + lg * alpha).astype(np.uint8)
    img_rgb[ky, kx, 2] = (img_rgb[ky, kx, 2] * (1.0 - alpha) + lb * alpha).astype(np.uint8)
    return Image.fromarray(img_rgb, "RGB")


def bake_portrait(suit: str):
    t0 = time.time()
    im = render_portrait(suit, size=256)
    out = os.path.join(OUT_DIR, f"portrait_{suit}.png")
    im.save(out, optimize=True)
    print(f"PORTRAIT_{suit.upper()}_OK ({time.time() - t0:.2f}s): {out}")


def _render_job(args):
    row, col, size, suit = args
    im = render_cell(row * 45.0, col, size=size, suit=suit).resize((128, 128), Image.Resampling.LANCZOS)
    return row, col, np.asarray(im, dtype=np.uint8)


def bake_full_sheet(suit: str = "scavenger"):
    t0 = time.time()
    F = 128
    SS = 144
    tasks = [(r, c, SS, suit) for r in range(8) for c in range(8)]
    sheet = Image.new("RGBA", (F * 8, F * 8), (0, 0, 0, 0))
    with ProcessPoolExecutor() as pool:
        for row, col, arr in pool.map(_render_job, tasks):
            sheet.paste(Image.fromarray(arr, "RGBA"), (col * F, row * F))
    fname = "player_sheet.png" if suit == "scavenger" else f"player_{suit}_sheet.png"
    out = os.path.join(OUT_DIR, fname)
    sheet.save(out, optimize=True)
    print(f"PLAYER_{suit.upper()}_25D_OK ({time.time() - t0:.2f}s): {out}")


ALL_SUITS = ("scavenger", "medic", "engineer", "hazmat", "ghost", "specops")

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--preview", action="store_true")
    parser.add_argument("--suit", choices=ALL_SUITS, default="scavenger")
    parser.add_argument("--all-suits", action="store_true")
    parser.add_argument("--all-sheets-only", action="store_true")
    parser.add_argument("--new-roster", action="store_true")
    args = parser.parse_args()
    if args.preview:
        bake_preview()
    elif args.all_sheets_only:
        for s in ALL_SUITS:
            bake_full_sheet(s)
    elif args.all_suits:
        for s in ALL_SUITS:
            bake_full_sheet(s)
            bake_portrait(s)
    elif args.new_roster:
        for s in ("medic", "engineer", "ghost"):
            bake_full_sheet(s)
        for s in ALL_SUITS:
            bake_portrait(s)
    else:
        bake_full_sheet(args.suit)
        bake_portrait(args.suit)
