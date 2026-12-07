"""Parallelized 3D SDF PBR Raymarcher for Props, Loot Items, Doors & Volumetric FX.

Generates:
  - assets/props_sheet.png (10 frames x 128x128 = 1280x128 RGBA)
      [0] 3D Locker, [1] Horizontal 3D Blast Door, [2] 3D Breaker Pedestal,
      [3] 3D Supply Crate, [4] 3D Shattered Glass, [5] 3D Reflective Water Puddle,
      [6] 3D Steam Vent Grate, [7] 3D Cracked CRT Monitor, [8] 3D Glossy Blood Pool,
      [9] Vertical 3D Blast Door
  - assets/items_sheet.png (5 frames x 128x128 = 640x128 RGBA)
      [0] Data Drive, [1] Fusion Cell, [2] Reactor Core, [3] Prototype Core, [4] Battery Pack
  - assets/fx_sheet.png (8 frames x 128x128 = 1024x128 RGBA)
      [0..3] Volumetric Burning Flare, [4..7] Volumetric Billowing Steam Plumes
"""

from concurrent.futures import ProcessPoolExecutor
import math
import os
import random
import time
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "assets")
os.makedirs(OUT_DIR, exist_ok=True)


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b * (1.0 - h) + a * h - k * h * (1.0 - h)


def sd_box(px, py, pz, cx, cy, cz, sx, sy, sz, round_r=0.0):
    qx = np.abs(px - cx) - sx
    qy = np.abs(py - cy) - sy
    qz = np.abs(pz - cz) - sz
    out_d = np.sqrt(np.maximum(qx, 0.0) ** 2 + np.maximum(qy, 0.0) ** 2 + np.maximum(qz, 0.0) ** 2 + 1e-10)
    in_d = np.minimum(np.maximum(qx, np.maximum(qy, qz)), 0.0)
    return out_d + in_d - round_r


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
    k1 = np.sqrt((nx / rx) ** 2 + (ny / ry) ** 2 + (nz / rz) ** 2 + 1e-10)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-6)


def sd_cylinder_y(px, py, pz, cx, cy, cz, r, hh):
    dx = np.sqrt((px - cx) ** 2 + (pz - cz) ** 2 + 1e-10) - r
    dy = np.abs(py - cy) - hh
    return np.minimum(np.maximum(dx, dy), 0.0) + np.sqrt(np.maximum(dx, 0.0) ** 2 + np.maximum(dy, 0.0) ** 2 + 1e-10)


# Color / Spec / Emit lookup table
# mat id -> (r, g, b, metallic, roughness, emit_r, emit_g, emit_b)
MAT_TABLE = {
    1: (0.20, 0.25, 0.32, 0.72, 0.36, 0.0, 0.0, 0.0),   # Industrial slate steel
    2: (0.07, 0.09, 0.13, 0.45, 0.60, 0.0, 0.0, 0.0),   # Recessed dark steel
    3: (0.95, 0.60, 0.08, 0.15, 0.35, 0.55, 0.32, 0.0), # Amber latch/beacon
    4: (0.48, 0.28, 0.06, 0.30, 0.45, 0.0, 0.0, 0.0),   # Hazard amber stripe
    5: (0.88, 0.20, 0.16, 0.18, 0.32, 0.35, 0.04, 0.02),# Red breaker handle
    6: (0.28, 0.24, 0.20, 0.08, 0.72, 0.0, 0.0, 0.0),   # Crate weathered wood/polymer
    7: (0.14, 0.16, 0.18, 0.85, 0.34, 0.0, 0.0, 0.0),   # Brushed bracket steel
    8: (0.76, 0.90, 0.98, 0.10, 0.08, 0.08, 0.14, 0.18),# Crystalline glass shards
    9: (0.06, 0.26, 0.36, 0.15, 0.06, 0.0, 0.03, 0.05), # Reflective puddle water
    10: (0.16, 0.76, 0.98, 0.10, 0.20, 0.35, 0.85, 1.05),# Cyan CRT/Drive glow
    11: (0.36, 0.03, 0.04, 0.05, 0.06, 0.04, 0.0, 0.0), # Glossy wet blood
    12: (0.98, 0.25, 0.44, 0.20, 0.22, 0.85, 0.16, 0.34),# Reactor/Proto core magenta-crimson
    13: (0.14, 0.56, 0.28, 0.35, 0.42, 0.0, 0.12, 0.04),# Battery olive green
    14: (0.45, 0.96, 0.58, 0.10, 0.22, 0.22, 0.78, 0.36),# Battery charge LED
    15: (0.78, 0.66, 0.30, 0.90, 0.24, 0.0, 0.0, 0.0),  # Brass terminals
    16: (0.95, 0.76, 0.22, 0.85, 0.22, 0.32, 0.22, 0.02),# Gold Keycard / Relic trim
    17: (0.14, 0.92, 0.76, 0.15, 0.15, 0.18, 0.78, 0.68),# Shock/Electric arc glow
}


def prop_sdf(kind: str, px, py, pz, need_mat=False):
    if kind == "locker":
        body = sd_box(px, py, pz, 0.0, 0.52, 0.0, 0.36, 0.52, 0.28, 0.025)
        cut_front = sd_box(px, py, pz, 0.0, 0.52, 0.26, 0.28, 0.44, 0.04, 0.01)
        d_steel = np.maximum(body, -cut_front)
        # Recessed louver vents + handle
        vents = np.full_like(d_steel, 99.0)
        for vy in (0.78, 0.68, 0.58):
            vents = np.minimum(vents, sd_box(px, py, pz, 0.0, vy, 0.23, 0.22, 0.024, 0.02, 0.004))
        d_recess = np.minimum(sd_box(px, py, pz, 0.0, 0.52, 0.21, 0.27, 0.43, 0.02), vents)
        d_amber = sd_box(px, py, pz, 0.21, 0.45, 0.27, 0.032, 0.075, 0.024, 0.008)
        d_min = np.minimum(np.minimum(d_steel, d_recess), d_amber)
        if not need_mat:
            return d_min
        mat = np.where(d_steel <= d_min + 1e-4, 1, 2)
        mat = np.where(d_amber <= d_min + 1e-4, 3, mat)
        return d_min, mat

    if kind in ("door_h", "door_v"):
        horiz = kind == "door_h"
        sx, sz = (0.74, 0.14) if horiz else (0.14, 0.74)
        slab = sd_box(px, py, pz, 0.0, 0.36, 0.0, sx, 0.36, sz, 0.022)
        rim = sd_box(px, py, pz, 0.0, 0.36, 0.0, sx * 0.92, 0.26, sz * 1.06 if horiz else sz * 0.92, 0.01)
        d_steel = np.maximum(slab, -rim * 0.35)
        # Diagonal-like hazard bars along slab
        stripe = np.full_like(d_steel, 99.0)
        for off in (-0.42, -0.14, 0.14, 0.42):
            bx, bz = (off, 0.0) if horiz else (0.0, off)
            bsx, bsz = (0.06, sz * 1.14) if horiz else (sx * 1.14, 0.06)
            stripe = np.minimum(stripe, sd_box(px, py, pz, bx, 0.36, bz, bsx, 0.16, bsz, 0.008))
        d_min = np.minimum(d_steel, stripe)
        if not need_mat:
            return d_min
        mat = np.where(d_steel <= d_min + 1e-4, 1, 4)
        return d_min, mat

    if kind == "breaker":
        pedestal = sd_box(px, py, pz, 0.0, 0.44, 0.0, 0.28, 0.44, 0.24, 0.03)
        panel = sd_box(px, py, pz, 0.0, 0.56, 0.21, 0.20, 0.18, 0.03, 0.01)
        dial = sd_ellipsoid(px, py, pz, 0.0, 0.58, 0.24, 0.075, 0.075, 0.035)
        lever = sd_capsule(px, py, pz, -0.11, 0.26, 0.24, 0.11, 0.26, 0.24, 0.042)
        d_min = np.minimum(np.minimum(pedestal, panel), np.minimum(dial, lever))
        if not need_mat:
            return d_min
        mat = np.where(pedestal <= d_min + 1e-4, 1, 2)
        mat = np.where(panel <= d_min + 1e-4, 2, mat)
        mat = np.where(dial <= d_min + 1e-4, 3, mat)
        mat = np.where(lever <= d_min + 1e-4, 5, mat)
        return d_min, mat

    if kind == "crate":
        outer = sd_box(px, py, pz, 0.0, 0.36, 0.0, 0.36, 0.36, 0.36, 0.025)
        c1 = sd_box(px, py, pz, 0.0, 0.36, 0.0, 0.40, 0.24, 0.24)
        c2 = sd_box(px, py, pz, 0.0, 0.36, 0.0, 0.24, 0.40, 0.24)
        c3 = sd_box(px, py, pz, 0.0, 0.36, 0.0, 0.24, 0.24, 0.40)
        d_frame = outer
        d_core = sd_box(px, py, pz, 0.0, 0.36, 0.0, 0.32, 0.32, 0.32, 0.015)
        d_frame = np.maximum(outer, -np.minimum(c1, np.minimum(c2, c3)))
        # Cross brace on front & top
        d_brace = np.minimum(
            sd_capsule(px, py, pz, -0.26, 0.71, -0.26, 0.26, 0.71, 0.26, 0.038),
            sd_capsule(px, py, pz, 0.26, 0.71, -0.26, -0.26, 0.71, 0.26, 0.038),
        )
        d_min = np.minimum(np.minimum(d_core, d_frame), d_brace)
        if not need_mat:
            return d_min
        mat = np.where(d_core <= d_min + 1e-4, 6, 7)
        return d_min, mat

    if kind == "glass":
        rng = random.Random(31)
        d_min = np.full_like(px, 99.0)
        for i in range(14):
            a = (math.pi * 2 * i) / 14.0 + rng.uniform(-0.2, 0.2)
            rad = rng.uniform(0.08, 0.46)
            gx, gz = math.cos(a) * rad, math.sin(a) * rad
            s = rng.uniform(0.045, 0.095)
            d_min = np.minimum(d_min, sd_ellipsoid(px, py, pz, gx, 0.03, gz, s, 0.025, s * 0.55))
        return (d_min, np.full_like(d_min, 8, dtype=np.int32)) if need_mat else d_min

    if kind == "water":
        ripple = 0.012 * np.sin(px * 18.0) * np.cos(pz * 18.0)
        d_p1 = sd_ellipsoid(px, py, pz, 0.0, 0.015 + ripple, 0.0, 0.54, 0.032, 0.42)
        d_p2 = sd_ellipsoid(px, py, pz, 0.22, 0.015 + ripple, 0.14, 0.32, 0.03, 0.25)
        d_min = smin(d_p1, d_p2, 0.08)
        return (d_min, np.full_like(d_min, 9, dtype=np.int32)) if need_mat else d_min

    if kind == "vent":
        frame = sd_box(px, py, pz, 0.0, 0.04, 0.0, 0.42, 0.04, 0.42, 0.02)
        hole = sd_box(px, py, pz, 0.0, 0.06, 0.0, 0.33, 0.05, 0.33)
        rim = np.maximum(frame, -hole)
        pit = sd_box(px, py, pz, 0.0, 0.01, 0.0, 0.35, 0.015, 0.35)
        slats = np.full_like(frame, 99.0)
        for sz in np.linspace(-0.26, 0.26, 6):
            slats = np.minimum(slats, sd_box(px, py, pz, 0.0, 0.045, sz, 0.33, 0.025, 0.022, 0.005))
        d_min = np.minimum(np.minimum(rim, slats), pit)
        if not need_mat:
            return d_min
        mat = np.where(pit <= d_min + 1e-4, 2, 7)
        return d_min, mat

    if kind == "monitor":
        chassis = sd_box(px, py, pz, 0.0, 0.28, 0.0, 0.36, 0.24, 0.24, 0.03)
        stand = sd_box(px, py, pz, 0.0, 0.05, 0.0, 0.18, 0.05, 0.16, 0.015)
        screen = sd_box(px, py, pz, 0.0, 0.30, 0.25, 0.28, 0.15, 0.04, 0.012)
        d_min = np.minimum(smin(chassis, stand, 0.02), screen)
        if not need_mat:
            return d_min
        mat = np.where(screen <= d_min + 1e-4, 10, 1)
        return d_min, mat

    if kind == "blood":
        b1 = sd_ellipsoid(px, py, pz, -0.08, 0.015, 0.02, 0.40, 0.028, 0.28)
        b2 = sd_ellipsoid(px, py, pz, 0.26, 0.015, -0.06, 0.28, 0.024, 0.14)
        d_min = smin(b1, b2, 0.09)
        return (d_min, np.full_like(d_min, 11, dtype=np.int32)) if need_mat else d_min

    if kind == "terminal":
        ped = sd_box(px, py, pz, 0.0, 0.34, 0.0, 0.30, 0.34, 0.24, 0.03)
        scr = sd_box(px, py, pz, 0.0, 0.50, 0.23, 0.22, 0.16, 0.04, 0.015)
        d_min = np.minimum(ped, scr)
        if not need_mat:
            return d_min
        return d_min, np.where(scr <= d_min + 1e-4, 17, 1)

    if kind == "trap":
        ring = sd_cylinder_y(px, py, pz, 0.0, 0.04, 0.0, 0.38, 0.04)
        hole = sd_cylinder_y(px, py, pz, 0.0, 0.05, 0.0, 0.24, 0.06)
        base = np.maximum(ring, -hole)
        coils = np.minimum(
            sd_ellipsoid(px, py, pz, -0.20, 0.07, 0.0, 0.07, 0.05, 0.07),
            sd_ellipsoid(px, py, pz, 0.20, 0.07, 0.0, 0.07, 0.05, 0.07),
        )
        d_min = np.minimum(base, coils)
        if not need_mat:
            return d_min
        return d_min, np.where(coils <= d_min + 1e-4, 17, 7)

    if kind == "sensor":
        base = sd_cylinder_y(px, py, pz, 0.0, 0.08, 0.0, 0.24, 0.07)
        dome = sd_ellipsoid(px, py, pz, 0.0, 0.16, 0.0, 0.13, 0.10, 0.13)
        d_min = np.minimum(base, dome)
        if not need_mat:
            return d_min
        return d_min, np.where(dome <= d_min + 1e-4, 10, 7)

    if kind == "electric_puddle":
        ripple = 0.014 * np.sin(px * 22.0) * np.cos(pz * 22.0)
        d_p = sd_ellipsoid(px, py, pz, 0.0, 0.015 + ripple, 0.0, 0.56, 0.032, 0.42)
        arcs = np.minimum(
            sd_capsule(px, py, pz, -0.28, 0.05, -0.10, 0.22, 0.05, 0.14, 0.022),
            sd_capsule(px, py, pz, -0.12, 0.05, 0.22, 0.28, 0.05, -0.16, 0.022),
        )
        d_min = np.minimum(d_p, arcs)
        if not need_mat:
            return d_min
        return d_min, np.where(arcs <= d_min + 1e-4, 17, 9)

    if kind == "item_keycard":
        card = sd_box(px, py, pz, 0.0, 0.08, 0.0, 0.36, 0.04, 0.24, 0.02)
        chip = sd_box(px, py, pz, -0.14, 0.12, 0.0, 0.10, 0.025, 0.10, 0.01)
        stripe = sd_box(px, py, pz, 0.16, 0.12, 0.0, 0.08, 0.025, 0.20, 0.008)
        d_min = np.minimum(card, np.minimum(chip, stripe))
        if not need_mat:
            return d_min
        mat = np.where(card <= d_min + 1e-4, 16, 1)
        mat = np.where(chip <= d_min + 1e-4, 10, mat)
        return d_min, mat

    if kind == "item_relic":
        r1 = sd_ellipsoid(px, py, pz, 0.0, 0.32, 0.0, 0.40, 0.09, 0.40)
        r1c = sd_ellipsoid(px, py, pz, 0.0, 0.32, 0.0, 0.29, 0.22, 0.29)
        ring = np.maximum(r1, -r1c)
        orb = sd_ellipsoid(px, py, pz, 0.0, 0.32, 0.0, 0.22, 0.24, 0.22)
        d_min = np.minimum(ring, orb)
        if not need_mat:
            return d_min
        return d_min, np.where(orb <= d_min + 1e-4, 12, 16)

    # Loot Items & Battery
    if kind == "item_drive":
        body = sd_box(px, py, pz, 0.0, 0.14, 0.0, 0.34, 0.11, 0.24, 0.035)
        strip = sd_box(px, py, pz, 0.20, 0.26, 0.0, 0.08, 0.035, 0.18, 0.012)
        d_min = np.minimum(body, strip)
        if not need_mat:
            return d_min
        return d_min, np.where(strip <= d_min + 1e-4, 10, 1)

    if kind == "item_fusion":
        cyl = sd_cylinder_y(px, py, pz, 0.0, 0.24, 0.0, 0.24, 0.20)
        cap_t = sd_cylinder_y(px, py, pz, 0.0, 0.44, 0.0, 0.27, 0.05)
        cap_b = sd_cylinder_y(px, py, pz, 0.0, 0.04, 0.0, 0.27, 0.05)
        core = sd_cylinder_y(px, py, pz, 0.0, 0.24, 0.0, 0.255, 0.09)
        d_metal = np.minimum(cyl, np.minimum(cap_t, cap_b))
        d_min = np.minimum(d_metal, core)
        if not need_mat:
            return d_min
        return d_min, np.where(core <= d_min + 1e-4, 3, 1)

    if kind == "item_reactor":
        shell = sd_box(px, py, pz, 0.0, 0.28, 0.0, 0.22, 0.20, 0.22, 0.07)
        orb = sd_ellipsoid(px, py, pz, 0.0, 0.28, 0.0, 0.33, 0.28, 0.33)
        d_min = np.minimum(shell, orb)
        if not need_mat:
            return d_min
        return d_min, np.where(orb <= d_min + 1e-4, 12, 7)

    if kind == "item_proto":
        ring = sd_ellipsoid(px, py, pz, 0.0, 0.30, 0.0, 0.36, 0.10, 0.36)
        ring_cut = sd_ellipsoid(px, py, pz, 0.0, 0.30, 0.0, 0.25, 0.22, 0.25)
        d_ring = np.maximum(ring, -ring_cut)
        orb = sd_ellipsoid(px, py, pz, 0.0, 0.30, 0.0, 0.22, 0.22, 0.22)
        d_min = np.minimum(d_ring, orb)
        if not need_mat:
            return d_min
        return d_min, np.where(orb <= d_min + 1e-4, 12, 7)

    # item_battery
    body = sd_box(px, py, pz, 0.0, 0.18, 0.0, 0.30, 0.15, 0.22, 0.03)
    term = sd_box(px, py, pz, 0.33, 0.19, 0.0, 0.05, 0.08, 0.11, 0.015)
    led = sd_box(px, py, pz, 0.0, 0.35, 0.0, 0.17, 0.03, 0.08, 0.01)
    d_min = np.minimum(np.minimum(body, term), led)
    if not need_mat:
        return d_min
    mat = np.where(term <= d_min + 1e-4, 15, 13)
    mat = np.where(led <= d_min + 1e-4, 14, mat)
    return d_min, mat


def render_world_cell(args):
    kind, target_y, span, size = args
    elev = math.radians(39.0)
    ce, se = math.cos(elev), math.sin(elev)

    u = np.linspace(-0.5, 0.5, size, dtype=np.float32) * span
    v = np.linspace(0.5, -0.5, size, dtype=np.float32) * span
    uu, vv = np.meshgrid(u, v)

    cam_d = 4.0
    rox = uu
    roy = target_y + cam_d * se + vv * ce
    roz = cam_d * ce - vv * se
    rdx, rdy, rdz = np.zeros_like(uu), np.full_like(uu, -se), np.full_like(uu, -ce)

    dy_c = roy - target_y
    t_c = -(rdx * rox + rdy * dy_c + rdz * roz)
    px_c, py_c, pz_c = rox + rdx * t_c, dy_c + rdy * t_c, roz + rdz * t_c
    active = (px_c * px_c + py_c * py_c + pz_c * pz_c) <= (1.08 * 1.08)
    idx_y, idx_x = np.nonzero(active)

    img_rgba = np.zeros((size, size, 4), dtype=np.uint8)
    if len(idx_y) == 0:
        return img_rgba

    ax_ox, ax_oy, ax_oz = rox[idx_y, idx_x], roy[idx_y, idx_x], roz[idx_y, idx_x]
    ax_dx, ax_dy, ax_dz = rdx[idx_y, idx_x], rdy[idx_y, idx_x], rdz[idx_y, idx_x]

    t = np.maximum(0.4, t_c[idx_y, idx_x] - 1.25)
    t_max = t + 2.6
    hit = np.zeros(len(idx_y), dtype=bool)
    min_d_ever = np.full(len(idx_y), 999.0, dtype=np.float32)

    for _ in range(36):
        wx, wy, wz = ax_ox + ax_dx * t, ax_oy + ax_dy * t, ax_oz + ax_dz * t
        d = prop_sdf(kind, wx, wy, wz, False)
        min_d_ever = np.minimum(min_d_ever, d)
        hit |= (~hit) & (d < 0.0022)
        t += np.where(hit | (t > t_max), 0.0, d * 0.94)
        if np.all(hit | (t > t_max)):
            break

    edge_aa = np.clip(1.0 - min_d_ever / 0.015, 0.0, 1.0)
    mask_keep = hit | (edge_aa > 0.04)
    if not np.any(mask_keep):
        return img_rgba

    ky, kx, kt = idx_y[mask_keep], idx_x[mask_keep], t[mask_keep]
    khit, kaa = hit[mask_keep], edge_aa[mask_keep]
    wx, wy, wz = ax_ox[mask_keep] + ax_dx[mask_keep] * kt, ax_oy[mask_keep] + ax_dy[mask_keep] * kt, ax_oz[mask_keep] + ax_dz[mask_keep] * kt

    _, mat = prop_sdf(kind, wx, wy, wz, True)
    e = 0.004
    nx = prop_sdf(kind, wx + e, wy, wz) - prop_sdf(kind, wx - e, wy, wz)
    ny = prop_sdf(kind, wx, wy + e, wz) - prop_sdf(kind, wx, wy - e, wz)
    nz = prop_sdf(kind, wx, wy, wz + e) - prop_sdf(kind, wx, wy, wz - e)
    nlen = np.sqrt(nx * nx + ny * ny + nz * nz + 1e-10)
    nx, ny, nz = nx / nlen, ny / nlen, nz / nlen

    ao = np.clip(0.30 + 0.70 * (prop_sdf(kind, wx + nx * 0.05, wy + ny * 0.05, wz + nz * 0.05) / 0.05), 0.25, 1.0)
    grain = np.sin(wx * 85.0 + np.sin(wy * 43.0) * 1.8) * np.cos(wz * 79.0) * 0.02

    cr = np.zeros_like(wx)
    cg = np.zeros_like(wx)
    cb = np.zeros_like(wx)
    met = np.zeros_like(wx)
    rough = np.full_like(wx, 0.45)
    er = np.zeros_like(wx)
    eg = np.zeros_like(wx)
    eb = np.zeros_like(wx)

    for mid, (r0, g0, b0, m0, ro0, e0, e1, e2) in MAT_TABLE.items():
        mask = mat == mid
        cr = np.where(mask, np.clip(r0 + grain, 0.0, 1.0), cr)
        cg = np.where(mask, np.clip(g0 + grain, 0.0, 1.0), cg)
        cb = np.where(mask, np.clip(b0 + grain, 0.0, 1.0), cb)
        met = np.where(mask, m0, met)
        rough = np.where(mask, ro0, rough)
        er = np.where(mask, e0, er)
        eg = np.where(mask, e1, eg)
        eb = np.where(mask, e2, eb)

    k1 = np.array([0.46, 0.76, 0.45], dtype=np.float32)
    k1 /= np.linalg.norm(k1)
    ndotl = np.maximum(0.0, nx * k1[0] + ny * k1[1] + nz * k1[2])
    wrap = np.clip((nx * k1[0] + ny * k1[1] + nz * k1[2] + 0.35) / 1.35, 0.0, 1.0)

    vx, vy, vz = -ax_dx[mask_keep], -ax_dy[mask_keep], -ax_dz[mask_keep]
    hx, hy, hz = k1[0] + vx, k1[1] + vy, k1[2] + vz
    hl = np.sqrt(hx * hx + hy * hy + hz * hz + 1e-8)
    ndoth = np.maximum(0.0, (nx * hx + ny * hy + nz * hz) / hl)
    shininess = np.clip(8.0 + (1.0 - rough) * 72.0, 6.0, 80.0)
    spec = (ndoth ** shininess) * (0.18 + 0.65 * met) * (ndotl > 0.0)
    fres = np.power(1.0 - np.clip(nx * vx + ny * vy + nz * vz, 0.0, 1.0), 3.0)

    lr = cr * (0.28 * ao + wrap * 0.85) + spec + fres * 0.16 * ao + er
    lg = cg * (0.28 * ao + wrap * 0.83) + spec + fres * 0.20 * ao + eg
    lb = cb * (0.30 * ao + wrap * 0.80) + spec + fres * 0.24 * ao + eb

    alpha = np.where(khit, 1.0, kaa * 0.85)
    if kind in ("glass", "water"):
        alpha *= 0.84

    img_rgba[ky, kx, 0] = (np.clip(lr, 0.0, 1.0) * 255.0).astype(np.uint8)
    img_rgba[ky, kx, 1] = (np.clip(lg, 0.0, 1.0) * 255.0).astype(np.uint8)
    img_rgba[ky, kx, 2] = (np.clip(lb, 0.0, 1.0) * 255.0).astype(np.uint8)
    img_rgba[ky, kx, 3] = (np.clip(alpha, 0.0, 1.0) * 255.0).astype(np.uint8)
    return img_rgba


def render_volumetric_fx():
    F = 128
    fx = Image.new("RGBA", (F * 8, F), (0, 0, 0, 0))

    # [0..3] Volumetric burning road flare with chaotic turbulent tongues
    for i in range(4):
        hi = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
        d = ImageDraw.Draw(hi, "RGBA")
        # Tilted flare tube
        d.line([(96, 152), (144, 128)], fill=(153, 27, 27, 255), width=16)
        d.line([(134, 132), (148, 126)], fill=(226, 232, 240, 255), width=14)
        # Outer orange corona + flame tongues
        glow = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
        gd = ImageDraw.Draw(glow, "RGBA")
        phase = i * 1.55
        for k in range(5):
            r = 44 + ((k + i) % 3) * 14
            ox = math.sin(phase + k * 1.4) * 18
            oy = -abs(math.cos(phase + k)) * 22
            gd.ellipse((142 + ox - r, 124 + oy - r, 142 + ox + r, 124 + oy + r), fill=(249, 115, 22, 68))
        gd.ellipse((116, 98, 174, 156), fill=(253, 224, 71, 210))
        gd.ellipse((128, 110, 162, 144), fill=(255, 252, 240, 255))
        glow = glow.filter(ImageFilter.GaussianBlur(7))
        hi = Image.alpha_composite(hi, glow)
        # Embers
        rng = random.Random(50 + i)
        ed = ImageDraw.Draw(hi, "RGBA")
        for _ in range(10):
            ex = 144 + rng.uniform(-62, 62)
            ey = 124 + rng.uniform(-76, 38)
            ed.ellipse((ex - 3, ey - 3, ex + 3, ey + 3), fill=(254, 240, 138, 220))
        fx.paste(hi.resize((F, F), Image.Resampling.LANCZOS), (i * F, 0))

    # [4..7] Volumetric multi-puff billowing steam plumes
    for i in range(4):
        hi = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
        d = ImageDraw.Draw(hi, "RGBA")
        rng = random.Random(200 + i * 17)
        for p_idx in range(12):
            a = (math.pi * 2 * p_idx) / 12.0 + i * 0.4
            dist = rng.uniform(12, 56)
            px = 128 + math.cos(a) * dist
            py = 128 + math.sin(a) * dist * 0.85
            r = rng.uniform(30, 54)
            alpha = rng.randint(24, 52)
            d.ellipse((px - r, py - r, px + r, py + r), fill=(203, 213, 225, alpha))
        hi = hi.filter(ImageFilter.GaussianBlur(14))
        fx.paste(hi.resize((F, F), Image.Resampling.LANCZOS), ((4 + i) * F, 0))

    out = os.path.join(OUT_DIR, "fx_sheet.png")
    fx.save(out, optimize=True)
    print(f"FX_3D_OK: {out}")


if __name__ == "__main__":
    t0 = time.time()
    F = 128
    SS = 144

    prop_specs = [
        ("locker", 0.38, 1.50, SS),
        ("door_h", 0.25, 1.82, SS),
        ("breaker", 0.34, 1.40, SS),
        ("crate", 0.28, 1.38, SS),
        ("glass", 0.02, 1.25, SS),
        ("water", 0.02, 1.35, SS),
        ("vent", 0.04, 1.20, SS),
        ("monitor", 0.22, 1.32, SS),
        ("blood", 0.02, 1.25, SS),
        ("door_v", 0.25, 1.82, SS),
        ("terminal", 0.34, 1.40, SS),
        ("trap", 0.05, 1.20, SS),
        ("sensor", 0.12, 1.10, SS),
        ("electric_puddle", 0.02, 1.38, SS),
    ]
    item_specs = [
        ("item_drive", 0.14, 1.15, SS),
        ("item_fusion", 0.18, 1.15, SS),
        ("item_reactor", 0.20, 1.15, SS),
        ("item_proto", 0.22, 1.20, SS),
        ("item_battery", 0.14, 1.15, SS),
        ("item_keycard", 0.10, 1.15, SS),
        ("item_relic", 0.24, 1.24, SS),
    ]

    with ProcessPoolExecutor() as pool:
        prop_imgs = list(pool.map(render_world_cell, prop_specs))
        item_imgs = list(pool.map(render_world_cell, item_specs))

    props_sheet = Image.new("RGBA", (F * len(prop_specs), F), (0, 0, 0, 0))
    for i, arr in enumerate(prop_imgs):
        props_sheet.paste(Image.fromarray(arr, "RGBA").resize((F, F), Image.Resampling.LANCZOS), (i * F, 0))
    props_sheet.save(os.path.join(OUT_DIR, "props_sheet.png"), optimize=True)

    items_sheet = Image.new("RGBA", (F * len(item_specs), F), (0, 0, 0, 0))
    for i, arr in enumerate(item_imgs):
        items_sheet.paste(Image.fromarray(arr, "RGBA").resize((F, F), Image.Resampling.LANCZOS), (i * F, 0))
    items_sheet.save(os.path.join(OUT_DIR, "items_sheet.png"), optimize=True)

    render_volumetric_fx()
    print(f"WORLD_3D_OK ({time.time() - t0:.2f}s)")
