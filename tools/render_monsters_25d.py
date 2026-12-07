"""Parallelized 3D SDF PBR Raymarcher for 8-Directional 2.5D Monsters.

Generates 768x1024 (8 directional rows x 6 animation cols, 128x128/cell) RGBA sheets:
  - assets/stalker_sheet.png
  - assets/watcher_sheet.png
  - assets/husk_sheet.png
"""

import argparse
from concurrent.futures import ProcessPoolExecutor
import math
import os
import time
import numpy as np
from PIL import Image

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "assets")
os.makedirs(OUT_DIR, exist_ok=True)


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b * (1.0 - h) + a * h - k * h * (1.0 - h)


def sd_capsule(px, py, pz, ax, ay, az, bx, by, bz, r):
    bax, bay, baz = bx - ax, by - ay, bz - az
    pax, pay, paz = px - ax, py - ay, pz - az
    baba = bax * bax + bay * bay + baz * baz + 1e-8
    h = np.clip((pax * bax + pay * bay + paz * baz) / baba, 0.0, 1.0)
    dx, dy, dz = pax - bax * h, pay - bay * h, paz - baz * h
    return np.sqrt(dx * dx + dy * dy + dz * dz + 1e-10) - r


def sd_ellipsoid(px, py, pz, cx, cy, cz, rx, ry, rz):
    nx, ny, nz = (px - cx) / rx, (py - cy) / ry, (pz - cz) / rz
    k0 = np.sqrt(nx * nx + ny * ny + nz * nz + 1e-10)
    nx2, ny2, nz2 = nx / rx, ny / ry, nz / rz
    k1 = np.sqrt(nx2 * nx2 + ny2 * ny2 + nz2 * nz2 + 1e-10)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-6)


# =========================================================================
# 1. STALKER (Blind Hunched Predator: Col 0-2 prowl, Col 3-5 chase/lunge)
# =========================================================================
def stalker_sdf(px, py, pz, col: int, need_mat: bool = False):
    chase = col >= 3
    phase = col * 1.15
    lunge = 0.16 if chase else 0.02
    jaw = 0.075 if chase else 0.032

    # Hunched spine & ribcage
    torso_y = 0.88 if chase else 0.80
    d_body = smin(
        sd_ellipsoid(px, py, pz, 0.0, torso_y, -0.04 + lunge * 0.3, 0.25, 0.21, 0.34),
        sd_ellipsoid(px, py, pz, 0.0, torso_y - 0.12, -0.26, 0.18, 0.16, 0.22),
        0.09,
    )
    # Spine vertebrae ridges tucked anatomically along back
    d_bone = sd_capsule(px, py, pz, 0.0, torso_y + 0.11, -0.26, 0.0, torso_y + 0.14, 0.10 + lunge * 0.3, 0.036)
    for rz in (-0.18, -0.05, 0.08):
        rib = sd_capsule(px, py, pz, -0.22, torso_y - 0.02, rz, 0.22, torso_y - 0.02, rz, 0.028)
        d_bone = np.minimum(d_bone, np.maximum(rib, -(py - (torso_y + 0.05))))

    # Forward crouched eyeless head + recessed split maw when chasing
    hy = torso_y + 0.06
    hz = 0.32 + lunge * 0.5
    d_head = sd_ellipsoid(px, py, pz, 0.0, hy, hz, 0.15, 0.13, 0.18)
    if chase:
        maw = sd_ellipsoid(px, py, pz, 0.0, hy - 0.03, hz + 0.15, 0.09, 0.065, 0.09)
        d_head = np.maximum(d_head, -maw)
    d_body = smin(d_body, d_head, 0.05)

    # Split bone mandibles + crimson optic/sensory pits
    d_jaw_r = sd_capsule(px, py, pz, 0.06, hy - 0.03, hz + 0.08, 0.08 + jaw, hy - 0.07, hz + 0.26, 0.030)
    d_jaw_l = sd_capsule(px, py, pz, -0.06, hy - 0.03, hz + 0.08, -0.08 - jaw, hy - 0.07, hz + 0.26, 0.030)
    d_bone = np.minimum(d_bone, np.minimum(d_jaw_r, d_jaw_l))

    d_glow = np.minimum(
        sd_ellipsoid(px, py, pz, 0.07, hy + 0.03, hz + 0.13, 0.024, 0.018, 0.022),
        sd_ellipsoid(px, py, pz, -0.07, hy + 0.03, hz + 0.13, 0.024, 0.018, 0.022),
    )

    # 2 Hind Legs + 4 Articulated Predator Claws
    d_limbs = np.full_like(d_body, 99.0)
    for side in (-1.0, 1.0):
        sw_h = math.sin(phase + (0.0 if side > 0 else math.pi)) * (0.16 if chase else 0.09)
        knee_h = (side * 0.26, 0.44, -0.22 + sw_h * 0.5)
        foot_h = (side * 0.22, 0.06, -0.28 + sw_h)
        leg_h = smin(
            sd_capsule(px, py, pz, side * 0.15, torso_y - 0.12, -0.24, *knee_h, 0.065),
            sd_capsule(px, py, pz, *knee_h, *foot_h, 0.052),
            0.03,
        )
        d_limbs = np.minimum(d_limbs, leg_h)

        # Front 2 pairs of sweeping mantis-like predator claws
        for pair_i, z_off in enumerate((0.12, -0.02)):
            sw_f = math.sin(phase * 1.2 + pair_i * 1.8 + (0.0 if side > 0 else 2.2)) * (0.18 if chase else 0.10)
            sh = (side * 0.22, torso_y - 0.02, z_off + lunge * 0.2)
            elb = (side * (0.44 - pair_i * 0.05), torso_y + 0.16 - pair_i * 0.12, z_off + 0.22 + sw_f * 0.5)
            tip = (side * (0.34 - pair_i * 0.04), 0.18 + (0.35 if chase and pair_i == 0 else 0.0), z_off + 0.42 + lunge + sw_f)
            arm = sd_capsule(px, py, pz, *sh, *elb, 0.054)
            claw = sd_capsule(px, py, pz, *elb, *tip, 0.036)
            d_limbs = np.minimum(d_limbs, arm)
            d_bone = np.minimum(d_bone, claw)

    d_body = smin(d_body, d_limbs, 0.04)
    d_min = np.minimum(np.minimum(d_body, d_bone), d_glow)
    if not need_mat:
        return d_min
    # Mat 1=carapace, 2=bone/claw, 3=crimson glow
    mat = np.where(d_body <= d_min + 1e-4, 1, 0)
    mat = np.where(d_bone <= d_min + 1e-4, 2, mat)
    mat = np.where(d_glow <= d_min + 1e-4, 3, mat)
    return d_min, mat


# =========================================================================
# 2. WATCHER (Levitating Eldritch Hooded Specter: Col 0-2 hover, Col 3-5 gaze)
# =========================================================================
def watcher_sdf(px, py, pz, col: int, need_mat: bool = False):
    chase = col >= 3
    hover = math.sin(col * 1.1) * 0.045 + (0.04 if chase else 0.0)
    lean = 0.14 if chase else 0.03
    reach = 0.22 if chase else 0.06

    cy = 0.92 + hover
    # Flowing tapered void shroud + billowing cloak hem
    ripple = 0.035 * np.sin(px * 11.0 + col * 1.5) * np.cos(pz * 11.0 - col * 1.2)
    d_cloak = smin(
        sd_ellipsoid(px, py, pz, 0.0, cy + 0.08, lean * 0.4, 0.26, 0.54, 0.23),
        sd_ellipsoid(px, py, pz, 0.0, cy - 0.34, lean * 0.1, 0.32 + ripple, 0.34, 0.28 + ripple),
        0.09,
    )
    # Trim bottom ragged cloak edge smoothly
    d_cloak = np.maximum(d_cloak, (0.20 + hover * 0.5 - py + ripple * 0.6) * 0.85)

    # Sculpted overhanging cowl/hood around hollow dark void
    hdy = 1.46 + hover
    hdz = lean * 0.8
    d_hood_outer = sd_ellipsoid(px, py, pz, 0.0, hdy, hdz, 0.20, 0.23, 0.22)
    d_hood_cut = sd_ellipsoid(px, py, pz, 0.0, hdy - 0.03, hdz + 0.15, 0.135, 0.15, 0.14)
    d_hood = np.maximum(d_hood_outer, -d_hood_cut)
    d_cloak = smin(d_cloak, d_hood, 0.04)

    # Dark inner head core
    d_void = sd_ellipsoid(px, py, pz, 0.0, hdy - 0.02, hdz + 0.02, 0.125, 0.14, 0.13)

    # 5 glowing golden eyes (blinking pattern across frames!)
    eye_specs = [
        (-0.072, hdy + 0.025, hdz + 0.125, 0.017),
        (-0.036, hdy + 0.055, hdz + 0.138, 0.020),
        (0.0, hdy + 0.018, hdz + 0.145, 0.026),
        (0.036, hdy + 0.055, hdz + 0.138, 0.020),
        (0.072, hdy + 0.025, hdz + 0.125, 0.017),
    ]
    d_eyes = np.full_like(d_cloak, 99.0)
    for ei, (ex, ey, ez, er) in enumerate(eye_specs):
        if (not chase) and ((ei + col) % 4 == 3):
            continue  # brief asynchronous blink
        r_scale = 1.18 if chase else 1.0
        d_eyes = np.minimum(d_eyes, sd_ellipsoid(px, py, pz, ex, ey, ez, er * r_scale, er * r_scale, er))

    # Gaunt pale skeletal reaching arms + long claws
    d_arms = np.full_like(d_cloak, 99.0)
    for side in (-1.0, 1.0):
        sh = (side * 0.21, cy + 0.28, lean * 0.5)
        elb = (side * (0.32 + reach * 0.3), cy + 0.10, 0.18 + reach * 0.5)
        hand = (side * (0.24 + reach * 0.2), cy + 0.16, 0.36 + reach)
        arm = smin(sd_capsule(px, py, pz, *sh, *elb, 0.042), sd_capsule(px, py, pz, *elb, *hand, 0.032), 0.02)
        claw = sd_capsule(px, py, pz, *hand, hand[0] * 0.92, hand[1] - 0.04, hand[2] + 0.12, 0.018)
        d_arms = np.minimum(d_arms, np.minimum(arm, claw))

    d_min = np.minimum(np.minimum(np.minimum(d_cloak, d_void), d_eyes), d_arms)
    if not need_mat:
        return d_min
    mat = np.where(d_cloak <= d_min + 1e-4, 4, 0)  # 4=shroud
    mat = np.where(d_void <= d_min + 1e-4, 5, mat)  # 5=void
    mat = np.where(d_arms <= d_min + 1e-4, 6, mat)  # 6=pale arms
    mat = np.where(d_eyes <= d_min + 1e-4, 7, mat)  # 7=gold glowing eyes
    return d_min, mat


# =========================================================================
# 3. HUSK (Cracked Porcelain Mannequin: Col 0 frozen, 1 twitch, 2-5 rush)
# =========================================================================
def husk_sdf(px, py, pz, col: int, need_mat: bool = False):
    frozen = col == 0
    twitch = col == 1
    head_tilt = 0.0 if frozen else (0.14 if twitch else (-0.11 if col % 2 == 0 else 0.12))
    lunge = 0.0 if frozen else (0.06 if twitch else 0.20)
    stride = 0.0 if frozen else (0.04 if twitch else math.sin((col - 2) * 1.65) * 0.24)

    hy = 0.88 if frozen else (0.86 if twitch else 0.83)
    sy = 1.38 if frozen else (1.35 if twitch else 1.30)
    hdy = 1.64 if frozen else (1.60 if twitch else 1.54)
    hdz = 0.02 + lunge * 0.45

    # Segmented mannequin torso
    d_body = smin(
        sd_ellipsoid(px, py, pz, 0.0, (hy + sy) * 0.55, lunge * 0.25, 0.20, 0.27, 0.13),
        sd_ellipsoid(px, py, pz, 0.0, hy, 0.0, 0.15, 0.10, 0.11),
        0.05,
    )
    # Sculpted porcelain head (snapped sideways tilt when active)
    d_head = sd_ellipsoid(px, py, pz, head_tilt * 0.35, hdy, hdz, 0.12, 0.148, 0.13)
    d_neck = sd_capsule(px, py, pz, 0.0, sy, lunge * 0.2, head_tilt * 0.35, hdy - 0.08, hdz, 0.054)
    d_porcelain = smin(d_body, smin(d_head, d_neck, 0.025), 0.03)

    # Dark porcelain fracture cracks + hollow eye sockets
    eye_l = sd_ellipsoid(px, py, pz, head_tilt * 0.35 - 0.045, hdy + 0.015, hdz + 0.112, 0.026, 0.022, 0.025)
    eye_r = sd_ellipsoid(px, py, pz, head_tilt * 0.35 + 0.045, hdy + 0.015, hdz + 0.112, 0.026, 0.022, 0.025)
    mouth = sd_ellipsoid(px, py, pz, head_tilt * 0.35, hdy - 0.068, hdz + 0.106, 0.024, 0.036, 0.024)
    d_void = np.minimum(np.minimum(eye_l, eye_r), mouth)

    # Crimson eye pinpoints ONLY when not frozen!
    d_crimson = np.full_like(d_porcelain, 99.0)
    if not frozen:
        d_crimson = np.minimum(
            sd_ellipsoid(px, py, pz, head_tilt * 0.35 - 0.045, hdy + 0.015, hdz + 0.128, 0.011, 0.011, 0.014),
            sd_ellipsoid(px, py, pz, head_tilt * 0.35 + 0.045, hdy + 0.015, hdz + 0.128, 0.011, 0.011, 0.014),
        )

    # Mannequin articulated legs + reaching rigid arms
    for side, s_dir in ((-1.0, -stride), (1.0, stride)):
        hip = (side * 0.105, hy, 0.0)
        knee = (side * 0.115, hy * 0.52, s_dir * 0.5 + 0.06)
        foot = (side * 0.115, 0.06, s_dir)
        leg = smin(sd_capsule(px, py, pz, *hip, *knee, 0.066), sd_capsule(px, py, pz, *knee, *foot, 0.052), 0.02)
        d_porcelain = np.minimum(d_porcelain, leg)

        arm_reach = 0.08 if frozen else (0.28 + lunge * 0.7 + (0.08 if col % 2 == 1 and side > 0 else -0.04))
        sh = (side * 0.22, sy, lunge * 0.2)
        elb = (side * 0.25, sy - 0.16, 0.14 + arm_reach * 0.5)
        hd = (side * 0.19, sy - 0.08 + (0.12 if not frozen else -0.22), 0.22 + arm_reach)
        arm = smin(sd_capsule(px, py, pz, *sh, *elb, 0.050), sd_capsule(px, py, pz, *elb, *hd, 0.042), 0.02)
        d_porcelain = np.minimum(d_porcelain, arm)

    d_min = np.minimum(np.minimum(d_porcelain, d_void), d_crimson)
    if not need_mat:
        return d_min
    mat = np.where(d_porcelain <= d_min + 1e-4, 8, 0)  # 8=cracked porcelain
    mat = np.where(d_void <= d_min + 1e-4, 5, mat)
    mat = np.where(d_crimson <= d_min + 1e-4, 3, mat)
    return d_min, mat


# =========================================================================
# 4. LURKER (4th Monster: Curled Ambush Shell Col 0-1, Unfurl 2, Chase 3-5)
# =========================================================================
def lurker_sdf(px, py, pz, col: int, need_mat: bool = False):
    disguised = col <= 1
    unfurl = col == 2
    chase = col >= 3

    shell_h = 0.34 if disguised else (0.62 if unfurl else 0.72)
    spread = 0.24 if disguised else (0.42 if unfurl else 0.56)

    # Armored dark-slate/chitin shell carapace
    d_shell = sd_ellipsoid(px, py, pz, 0.0, shell_h, 0.0, 0.34 if disguised else 0.28, 0.26 if disguised else 0.20, 0.36 if disguised else 0.30)
    for rz in (-0.16, 0.0, 0.16):
        ridge = sd_capsule(px, py, pz, -0.24, shell_h + 0.14, rz, 0.24, shell_h + 0.14, rz, 0.032)
        d_shell = smin(d_shell, ridge, 0.03)

    # Faint glowing amber-orange ambush slit eyes peeking under shell or flaring forward
    ez = 0.32 if disguised else 0.30
    ey = shell_h - 0.04 if disguised else shell_h + 0.03
    d_eyes = np.minimum(
        sd_ellipsoid(px, py, pz, -0.075, ey, ez, 0.024, 0.014, 0.02),
        sd_ellipsoid(px, py, pz, 0.075, ey, ez, 0.024, 0.014, 0.02),
    )

    d_claws = np.full_like(d_shell, 99.0)
    if not disguised:
        phase = col * 1.3
        for side in (-1.0, 1.0):
            for idx_l, z0 in enumerate((-0.12, 0.12)):
                sw = math.sin(phase + idx_l * 1.9 + (0.0 if side > 0 else math.pi)) * (0.18 if chase else 0.05)
                sh = (side * 0.22, shell_h - 0.04, z0)
                elb = (side * spread, shell_h + (0.28 if unfurl else 0.14), z0 + 0.14 + sw * 0.5)
                tip = (side * (spread * 0.92), 0.06 if chase else 0.24, z0 + 0.32 + sw)
                limb = sd_capsule(px, py, pz, *sh, *elb, 0.048)
                blade = sd_capsule(px, py, pz, *elb, *tip, 0.032)
                d_shell = smin(d_shell, limb, 0.03)
                d_claws = np.minimum(d_claws, blade)

    d_min = np.minimum(np.minimum(d_shell, d_claws), d_eyes)
    if not need_mat:
        return d_min
    mat = np.where(d_shell <= d_min + 1e-4, 9, 0)  # 9=lurker obsidian-olive chitin
    mat = np.where(d_claws <= d_min + 1e-4, 2, mat)
    mat = np.where(d_eyes <= d_min + 1e-4, 10, mat)  # 10=amber-orange ambush eyes
    return d_min, mat


# =========================================================================
# 5. THE WARDEN (Sector Boss Juggernaut: Hulking Black Titanium + Crimson Cyclops)
# =========================================================================
def warden_sdf(px, py, pz, col: int, need_mat: bool = False):
    chase = col >= 3
    phase = col * 1.15
    stomp = math.sin(phase) * (0.24 if chase else 0.14)
    bob = abs(math.cos(phase)) * (0.04 if chase else 0.02)

    # Massive armored chest & waist
    d_body = smin(
        sd_ellipsoid(px, py, pz, 0.0, 1.18 + bob, 0.02, 0.34, 0.36, 0.24),
        sd_ellipsoid(px, py, pz, 0.0, 0.78 + bob, 0.0, 0.24, 0.22, 0.18),
        0.08,
    )
    # Huge angular riot shoulder pauldrons + steel spikes
    d_p_r = sd_ellipsoid(px, py, pz, 0.36, 1.44 + bob, 0.02, 0.17, 0.15, 0.18)
    d_p_l = sd_ellipsoid(px, py, pz, -0.36, 1.44 + bob, 0.02, 0.17, 0.15, 0.18)
    d_body = smin(d_body, np.minimum(d_p_r, d_p_l), 0.04)

    # Spikes on pauldrons & back containment pack
    d_spikes = np.minimum(
        sd_capsule(px, py, pz, 0.38, 1.54 + bob, 0.0, 0.48, 1.72 + bob, -0.05, 0.032),
        sd_capsule(px, py, pz, -0.38, 1.54 + bob, 0.0, -0.48, 1.72 + bob, -0.05, 0.032),
    )
    # Armored riot helmet + heavy chin guard
    d_helm = sd_ellipsoid(px, py, pz, 0.0, 1.66 + bob, 0.05, 0.18, 0.20, 0.19)
    d_body = smin(d_body, d_helm, 0.03)

    # Blazing Crimson Cyclops Visor + Glowing Reactor Chest Core
    d_visor = sd_capsule(px, py, pz, -0.10, 1.67 + bob, 0.21, 0.10, 1.67 + bob, 0.21, 0.042)
    d_core = sd_ellipsoid(px, py, pz, 0.0, 1.18 + bob, 0.24, 0.095, 0.095, 0.045)
    d_glow = np.minimum(d_visor, d_core)

    # Heavy piston arms & claws reaching forward
    arm_reach = 0.38 if chase else 0.18
    r_arm = smin(
        sd_capsule(px, py, pz, 0.36, 1.38 + bob, 0.02, 0.42, 1.02 + bob, 0.16 + stomp * 0.4, 0.095),
        sd_capsule(px, py, pz, 0.42, 1.02 + bob, 0.16 + stomp * 0.4, 0.34, 0.72 + bob, arm_reach + stomp * 0.6, 0.085),
        0.035,
    )
    l_arm = smin(
        sd_capsule(px, py, pz, -0.36, 1.38 + bob, 0.02, -0.42, 1.02 + bob, 0.16 - stomp * 0.4, 0.095),
        sd_capsule(px, py, pz, -0.42, 1.02 + bob, 0.16 - stomp * 0.4, -0.34, 0.72 + bob, arm_reach - stomp * 0.6, 0.085),
        0.035,
    )
    d_body = smin(d_body, np.minimum(r_arm, l_arm), 0.03)

    # Heavy armored legs
    r_leg = smin(
        sd_capsule(px, py, pz, 0.17, 0.76 + bob, 0.0, 0.19, 0.40, stomp * 0.5 + 0.06, 0.105),
        sd_capsule(px, py, pz, 0.19, 0.40, stomp * 0.5 + 0.06, 0.20, 0.08, stomp, 0.098),
        0.03,
    )
    l_leg = smin(
        sd_capsule(px, py, pz, -0.17, 0.76 + bob, 0.0, -0.19, 0.40, -stomp * 0.5 + 0.06, 0.105),
        sd_capsule(px, py, pz, -0.19, 0.40, -stomp * 0.5 + 0.06, -0.20, 0.08, -stomp, 0.098),
        0.03,
    )
    d_body = smin(d_body, np.minimum(r_leg, l_leg), 0.035)

    d_min = np.minimum(np.minimum(d_body, d_spikes), d_glow)
    if not need_mat:
        return d_min
    mat = np.where(d_body <= d_min + 1e-4, 11, 0)    # 11=black rusted titanium riot armor
    mat = np.where(d_spikes <= d_min + 1e-4, 2, mat) # 2=pale bone/steel spikes
    mat = np.where(d_glow <= d_min + 1e-4, 3, mat)   # 3=blazing crimson optic & core
    return d_min, mat


SDF_FUNCS = {
    "stalker": stalker_sdf,
    "watcher": watcher_sdf,
    "husk": husk_sdf,
    "lurker": lurker_sdf,
    "warden": warden_sdf,
}


def render_monster_cell(args):
    kind, row, col, size = args
    sdf_fn = SDF_FUNCS[kind]
    aim_deg = row * 45.0
    ang = math.radians(aim_deg)
    fx, fz = math.cos(ang), math.sin(ang)

    elev = math.radians(39.0)
    ce, se = math.cos(elev), math.sin(elev)
    target_y = 0.72
    span = 2.34

    u = np.linspace(-0.5, 0.5, size, dtype=np.float32) * span
    v = np.linspace(0.5, -0.5, size, dtype=np.float32) * span
    uu, vv = np.meshgrid(u, v)

    cam_d = 4.0
    rox = uu
    roy = target_y + cam_d * se + vv * ce
    roz = cam_d * ce - vv * se
    rdx = np.zeros_like(uu)
    rdy = np.full_like(uu, -se)
    rdz = np.full_like(uu, -ce)

    dy_c = roy - 0.88
    t_center = -(rdx * rox + rdy * dy_c + rdz * roz)
    px_c = rox + rdx * t_center
    py_c = dy_c + rdy * t_center
    pz_c = roz + rdz * t_center
    active = (px_c * px_c + py_c * py_c + pz_c * pz_c) <= (0.98 * 0.98)
    idx_y, idx_x = np.nonzero(active)

    img_rgba = np.zeros((size, size, 4), dtype=np.uint8)
    if len(idx_y) == 0:
        return row, col, img_rgba

    ax_ox, ax_oy, ax_oz = rox[idx_y, idx_x], roy[idx_y, idx_x], roz[idx_y, idx_x]
    ax_dx, ax_dy, ax_dz = rdx[idx_y, idx_x], rdy[idx_y, idx_x], rdz[idx_y, idx_x]

    def to_local(wx, wy, wz):
        return -wx * fz + wz * fx, wy, wx * fx + wz * fz

    t = np.maximum(0.5, t_center[idx_y, idx_x] - 1.2)
    t_max = t + 2.5
    hit = np.zeros(len(idx_y), dtype=bool)
    min_d_ever = np.full(len(idx_y), 999.0, dtype=np.float32)

    for _ in range(34):
        wx, wy, wz = ax_ox + ax_dx * t, ax_oy + ax_dy * t, ax_oz + ax_dz * t
        lx, ly, lz = to_local(wx, wy, wz)
        d = sdf_fn(lx, ly, lz, col, False)
        min_d_ever = np.minimum(min_d_ever, d)
        hit |= (~hit) & (d < 0.0025)
        t += np.where(hit | (t > t_max), 0.0, d * 0.95)
        if np.all(hit | (t > t_max)):
            break

    edge_aa = np.clip(1.0 - min_d_ever / 0.015, 0.0, 1.0)
    mask_keep = hit | (edge_aa > 0.04)
    if not np.any(mask_keep):
        return row, col, img_rgba

    ky, kx, kt = idx_y[mask_keep], idx_x[mask_keep], t[mask_keep]
    khit, kaa = hit[mask_keep], edge_aa[mask_keep]
    wx, wy, wz = ax_ox[mask_keep] + ax_dx[mask_keep] * kt, ax_oy[mask_keep] + ax_dy[mask_keep] * kt, ax_oz[mask_keep] + ax_dz[mask_keep] * kt
    lx, ly, lz = to_local(wx, wy, wz)

    _, mat = sdf_fn(lx, ly, lz, col, True)
    e = 0.004
    nx_l = sdf_fn(lx + e, ly, lz, col) - sdf_fn(lx - e, ly, lz, col)
    ny_l = sdf_fn(lx, ly + e, lz, col) - sdf_fn(lx, ly - e, lz, col)
    nz_l = sdf_fn(lx, ly, lz + e, col) - sdf_fn(lx, ly, lz - e, col)
    nlen = np.sqrt(nx_l * nx_l + ny_l * ny_l + nz_l * nz_l + 1e-10)
    nx_l, ny_l, nz_l = nx_l / nlen, ny_l / nlen, nz_l / nlen

    nwx = -nx_l * fz + nz_l * fx
    nwy = ny_l
    nwz = nx_l * fx + nz_l * fz

    ao_d1 = sdf_fn(lx + nx_l * 0.05, ly + ny_l * 0.05, lz + nz_l * 0.05, col) / 0.05
    ao = np.clip(0.28 + 0.72 * ao_d1, 0.24, 1.0)

    # Organic surface grit + multi-harmonic porcelain fractures for Husk
    grain = np.sin(lx * 85.0 + np.sin(ly * 47.0) * 2.0) * np.cos(lz * 73.0) * 0.025
    crack_val = np.abs(np.sin(lx * 38.0 + np.sin(ly * 27.0) * 3.1) * np.cos(ly * 34.0 + np.sin(lz * 29.0) * 2.3))

    col_r = np.zeros_like(lx)
    col_g = np.zeros_like(lx)
    col_b = np.zeros_like(lx)
    spec_pow = np.full_like(lx, 18.0)
    spec_str = np.full_like(lx, 0.18)
    emit = np.zeros((len(lx), 3), dtype=np.float32)

    palette = {
        1: (0.28, 0.06, 0.07, 36.0, 0.34),  # Stalker wet dark-crimson carapace
        2: (0.64, 0.56, 0.50, 28.0, 0.28),  # Pale bone claws/ribs/fangs
        3: (0.95, 0.16, 0.14, 16.0, 0.20),  # Crimson sensory glow
        4: (0.16, 0.05, 0.28, 14.0, 0.14),  # Watcher dark violet shroud
        5: (0.02, 0.01, 0.03, 8.0, 0.05),   # Deep void sockets
        6: (0.68, 0.60, 0.78, 22.0, 0.22),  # Watcher skeletal violet-pale arms
        7: (1.00, 0.88, 0.28, 16.0, 0.20),  # Watcher golden eyes
        8: (0.82, 0.84, 0.88, 32.0, 0.32),  # Husk cracked porcelain
        9: (0.14, 0.16, 0.14, 24.0, 0.26),  # Lurker dark armored chitin
        10: (0.98, 0.45, 0.08, 16.0, 0.20), # Lurker amber-orange eyes
        11: (0.13, 0.12, 0.14, 42.0, 0.44), # Warden heavy black titanium riot armor
    }

    for mid, (cr, cg, cb, sp, ss) in palette.items():
        m = mat == mid
        col_r = np.where(m, np.clip(cr + grain, 0.0, 1.0), col_r)
        col_g = np.where(m, np.clip(cg + grain, 0.0, 1.0), col_g)
        col_b = np.where(m, np.clip(cb + grain, 0.0, 1.0), col_b)
        spec_pow = np.where(m, sp, spec_pow)
        spec_str = np.where(m, ss, spec_str)

    # Darken fracture lines across Husk porcelain
    if kind == "husk":
        is_crack = (mat == 8) & (crack_val < 0.055)
        col_r = np.where(is_crack, 0.08, col_r)
        col_g = np.where(is_crack, 0.10, col_g)
        col_b = np.where(is_crack, 0.14, col_b)

    emit[mat == 3] = (1.05, 0.14, 0.12)
    emit[mat == 7] = (1.15, 0.94, 0.26)
    emit[mat == 10] = (1.10, 0.42, 0.08)

    # Dramatic chiaroscuro horror lighting + 5-step soft raymarched self-shadow
    k1 = np.array([0.45, 0.74, 0.50], dtype=np.float32)
    k1 /= np.linalg.norm(k1)
    k1lx, k1ly, k1lz = -k1[0] * fz + k1[2] * fx, k1[1], k1[0] * fx + k1[2] * fz
    sh = np.ones_like(lx)
    for st in (0.04, 0.09, 0.16, 0.25, 0.36):
        sh = np.minimum(sh, np.clip(7.5 * sdf_fn(lx + k1lx * st, ly + k1ly * st, lz + k1lz * st, col) / st, 0.0, 1.0))
    sh = 0.36 + 0.64 * sh

    ndotl1 = np.maximum(0.0, nwx * k1[0] + nwy * k1[1] + nwz * k1[2])
    wrap1 = np.clip((nwx * k1[0] + nwy * k1[1] + nwz * k1[2] + 0.3) / 1.3, 0.0, 1.0) * sh

    k2 = np.array([-0.68, 0.42, -0.60], dtype=np.float32)
    k2 /= np.linalg.norm(k2)
    wrap2 = np.maximum(0.0, nwx * k2[0] + nwy * k2[1] + nwz * k2[2])

    vx, vy, vz = -ax_dx[mask_keep], -ax_dy[mask_keep], -ax_dz[mask_keep]
    hx1, hy1, hz1 = k1[0] + vx, k1[1] + vy, k1[2] + vz
    hl1 = np.sqrt(hx1 * hx1 + hy1 * hy1 + hz1 * hz1 + 1e-8)
    ndoth1 = np.maximum(0.0, (nwx * hx1 + nwy * hy1 + nwz * hz1) / hl1)
    spec1 = spec_str * (ndoth1 ** spec_pow) * (ndotl1 > 0.0)

    ndotv = np.clip(nwx * vx + nwy * vy + nwz * vz, 0.0, 1.0)
    fresnel = np.power(1.0 - ndotv, 2.5)
    rim_col = (
        (0.98, 0.14, 0.18)
        if kind == "warden"
        else (0.75, 0.18, 0.18)
        if kind == "stalker"
        else (0.55, 0.28, 0.95)
        if kind == "watcher"
        else (0.92, 0.45, 0.12)
        if kind == "lurker"
        else (0.55, 0.72, 0.92)
    )

    amb = 0.22 * ao
    lr = col_r * (amb + wrap1 * 0.85 + wrap2 * 0.22) + spec1 + fresnel * rim_col[0] * 0.34 * ao + emit[:, 0]
    lg = col_g * (amb + wrap1 * 0.80 + wrap2 * 0.26) + spec1 * 0.94 + fresnel * rim_col[1] * 0.34 * ao + emit[:, 1]
    lb = col_b * (amb + wrap1 * 0.76 + wrap2 * 0.36) + spec1 * 0.90 + fresnel * rim_col[2] * 0.34 * ao + emit[:, 2]

    lr = np.clip(lr / (0.86 + lr * 0.24), 0.0, 1.0)
    lg = np.clip(lg / (0.86 + lg * 0.24), 0.0, 1.0)
    lb = np.clip(lb / (0.86 + lb * 0.24), 0.0, 1.0)

    alpha = np.where(khit, 1.0, kaa * 0.85)
    img_rgba[ky, kx, 0] = (lr * 255.0).astype(np.uint8)
    img_rgba[ky, kx, 1] = (lg * 255.0).astype(np.uint8)
    img_rgba[ky, kx, 2] = (lb * 255.0).astype(np.uint8)
    img_rgba[ky, kx, 3] = (np.clip(alpha, 0.0, 1.0) * 255.0).astype(np.uint8)
    return row, col, img_rgba


def bake_monster(kind: str):
    t0 = time.time()
    F = 128
    SS = 144
    tasks = [(kind, r, c, SS) for r in range(8) for c in range(6)]
    sheet = Image.new("RGBA", (F * 6, F * 8), (0, 0, 0, 0))
    with ProcessPoolExecutor() as pool:
        for row, col, arr in pool.map(render_monster_cell, tasks):
            cell = Image.fromarray(arr, "RGBA").resize((F, F), Image.Resampling.LANCZOS)
            sheet.paste(cell, (col * F, row * F))
    out = os.path.join(OUT_DIR, f"{kind}_sheet.png")
    sheet.save(out, optimize=True)
    print(f"MONSTER_{kind.upper()}_OK ({time.time() - t0:.2f}s): {out}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--kind", choices=["stalker", "watcher", "husk", "lurker", "warden", "all"], default="all")
    args = parser.parse_args()
    targets = ["stalker", "watcher", "husk", "lurker", "warden"] if args.kind == "all" else [args.kind]
    for t in targets:
        bake_monster(t)
