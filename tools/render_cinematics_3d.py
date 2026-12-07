"""True 3D Perspective Raymarched Horror Cover, Jumpscares & Icon Renderer.

Generates:
  - assets/title_bg.png (1280x720 RGB: real 3D bunker corridor + 3D scavenger + volumetric beam + distant Stalker)
  - assets/jumpscare_stalker.png (768x768 RGB: wide-angle 3D close-up Stalker lunge)
  - assets/jumpscare_watcher.png (768x768 RGB: wide-angle 3D close-up Watcher gaze)
  - assets/jumpscare_husk.png (768x768 RGB: wide-angle 3D close-up Husk porcelain lunge)
  - assets/icon.png (512x512 RGB: 3D bunker icon)
"""

from concurrent.futures import ProcessPoolExecutor
import math
import os
import time
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

import render_human_25d as rh
import render_monsters_25d as rm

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
    k1 = np.sqrt((nx / rx) ** 2 + (ny / ry) ** 2 + (nz / rz) ** 2 + 1e-10)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-6)


# =========================================================================
# 1. 3D BUNKER CORRIDOR KEY ART (title_bg.png)
# =========================================================================
def corridor_sdf(px, py, pz, human_pose, need_mat=False):
    # Hollow 3D tunnel along +Z: floor y=0, ceiling y=2.65, walls x=+-1.95
    d_floor = py
    d_ceil = 2.65 - py
    d_wall_l = px + 1.95
    d_wall_r = 1.95 - px
    d_tunnel = np.minimum(np.minimum(d_floor, d_ceil), np.minimum(d_wall_l, d_wall_r))

    # Repeating structural steel bulkhead ribs every 2.4m along Z
    rz = np.mod(pz + 1.2, 2.4) - 1.2
    rib_side = 1.95 - np.abs(px) - 0.18
    rib_top = 2.65 - py - 0.16
    rib_mask = np.maximum(np.abs(rz) - 0.13, np.minimum(rib_side, rib_top))
    d_ribs = rib_mask

    # Side pipes along walls
    d_pipe1 = np.sqrt((np.abs(px) - 1.82) ** 2 + (py - 1.95) ** 2 + 1e-8) - 0.065
    d_pipe2 = np.sqrt((np.abs(px) - 1.84) ** 2 + (py - 1.72) ** 2 + 1e-8) - 0.045
    d_pipes = np.minimum(d_pipe1, d_pipe2)

    # Human scavenger standing left foreground at (-0.68, 0.0, 2.35), rotated ~ +42 deg (facing down-right)
    hx0, hz0 = -0.68, 2.35
    ca, sa = math.cos(0.75), math.sin(0.75)
    dxh, dzh = px - hx0, pz - hz0
    hlx = dxh * ca - dzh * sa
    hlz = dxh * sa + dzh * ca
    # Cheap bounding sphere cull for human
    h_bound = np.sqrt(hlx * hlx + (py - 0.9) ** 2 + hlz * hlz + 1e-8) - 1.25
    d_human = np.where(h_bound < 0.35, rh.scene_sdf(hlx, py, hlz, human_pose, False), h_bound + 0.2)

    # Distant looming Stalker at (0.38, 0.0, 8.6), facing back toward camera (-Z, yaw=185 deg)
    sx0, sz0 = 0.38, 8.6
    dxs, dzs = px - sx0, pz - sz0
    slx = -dxs * 1.15
    sly = py * 1.12
    slz = -dzs * 1.15
    s_bound = np.sqrt(slx * slx + (sly - 0.9) ** 2 + slz * slz + 1e-8) - 1.4
    d_stalker = np.where(s_bound < 0.35, rm.stalker_sdf(slx, sly, slz, 4, False) * 0.85, s_bound + 0.2)

    d_env = np.minimum(d_tunnel, np.minimum(d_ribs, d_pipes))
    d_min = np.minimum(d_env, np.minimum(d_human, d_stalker))
    if not need_mat:
        return d_min

    # Mat: 1=floor, 2=wall/ceil, 3=ribs/pipes, 4=human, 5=stalker (plus exact human sub-material)
    mat = np.where(d_floor <= d_min + 1e-3, 1, 2)
    mat = np.where(np.minimum(d_ribs, d_pipes) <= d_min + 1e-3, 3, mat)
    h_hit = d_human <= d_min + 1e-3
    s_hit = d_stalker <= d_min + 1e-3
    mat = np.where(h_hit, 4, mat)
    mat = np.where(s_hit, 5, mat)
    h_sub = np.zeros_like(mat)
    if np.any(h_hit):
        _, h_m = rh.scene_sdf(hlx[h_hit], py[h_hit], hlz[h_hit], human_pose, True)
        h_sub[h_hit] = h_m
    return d_min, mat, h_sub


def render_corridor_strip(args):
    y_start, y_end, W, H = args
    pose = rh.get_pose(2)

    cam = np.array([0.05, 1.32, 0.0], dtype=np.float32)
    look = np.array([0.08, 1.08, 7.5], dtype=np.float32)
    fwd = look - cam
    fwd /= np.linalg.norm(fwd)
    right = np.cross(fwd, np.array([0.0, 1.0, 0.0], dtype=np.float32))
    right /= np.linalg.norm(right)
    up = np.cross(right, fwd)

    fov_scale = 0.64
    aspect = W / H
    xs = np.linspace(-1.0, 1.0, W, dtype=np.float32) * aspect * fov_scale
    ys = np.linspace(1.0, -1.0, H, dtype=np.float32)[y_start:y_end] * fov_scale
    uu, vv = np.meshgrid(xs, ys)

    rdx = fwd[0] + uu * right[0] + vv * up[0]
    rdy = fwd[1] + uu * right[1] + vv * up[1]
    rdz = fwd[2] + uu * right[2] + vv * up[2]
    rd_len = np.sqrt(rdx * rdx + rdy * rdy + rdz * rdz)
    rdx /= rd_len
    rdy /= rd_len
    rdz /= rd_len

    # Flashlight spotlight origin & direction (from human right hand into dark corridor!)
    fl_orig = np.array([-0.24, 1.12, 2.58], dtype=np.float32)
    fl_dir = np.array([0.38, -0.05, 0.92], dtype=np.float32)
    fl_dir /= np.linalg.norm(fl_dir)

    t = np.full(uu.shape, 0.25, dtype=np.float32)
    hit = np.zeros(uu.shape, dtype=bool)
    for _ in range(52):
        px = cam[0] + rdx * t
        py = cam[1] + rdy * t
        pz = cam[2] + rdz * t
        d = corridor_sdf(px, py, pz, pose, False)
        hit |= (~hit) & (d < 0.008)
        t += np.where(hit | (t > 18.0), 0.0, np.maximum(0.01, d * 0.92))
        if np.all(hit | (t > 18.0)):
            break

    px = cam[0] + rdx * t
    py = cam[1] + rdy * t
    pz = cam[2] + rdz * t
    _, mat, h_sub = corridor_sdf(px, py, pz, pose, True)

    e = 0.012
    nx = corridor_sdf(px + e, py, pz, pose) - corridor_sdf(px - e, py, pz, pose)
    ny = corridor_sdf(px, py + e, pz, pose) - corridor_sdf(px, py - e, pz, pose)
    nz = corridor_sdf(px, py, pz + e, pose) - corridor_sdf(px, py, pz - e, pose)
    nlen = np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    nx, ny, nz = nx / nlen, ny / nlen, nz / nlen

    # Concrete / puddle surface relief perturbation
    bump = np.sin(px * 19.0 + np.sin(pz * 13.0) * 2.0) * np.cos(pz * 17.0) * 0.08
    puddle = np.clip(0.35 - np.abs(px - 0.15) * 0.45 + np.sin(pz * 1.4) * 0.2, 0.0, 1.0)
    wet = (mat == 1) & (puddle > 0.2)
    ny = np.where(mat == 1, ny + bump * (0.2 if np.any(wet) else 0.7), ny)

    # Flashlight spotlight illumination
    to_pt_x, to_pt_y, to_pt_z = px - fl_orig[0], py - fl_orig[1], pz - fl_orig[2]
    fdist = np.sqrt(to_pt_x * to_pt_x + to_pt_y * to_pt_y + to_pt_z * to_pt_z + 1e-6)
    ux, uy, uz = to_pt_x / fdist, to_pt_y / fdist, to_pt_z / fdist
    spot_cos = ux * fl_dir[0] + uy * fl_dir[1] + uz * fl_dir[2]
    spot = np.clip((spot_cos - 0.80) / 0.17, 0.0, 1.0) ** 1.4
    spot *= np.clip(18.0 / (fdist * fdist + 1.5), 0.0, 2.2)
    ndot_fl = np.maximum(0.0, -(nx * ux + ny * uy + nz * uz))

    # Specular reflection on wet concrete & steel
    hx, hy, hz = -ux - rdx, -uy - rdy, -uz - rdz
    hl = np.sqrt(hx * hx + hy * hy + hz * hz + 1e-8)
    ndoth = np.maximum(0.0, (nx * hx + ny * hy + nz * hz) / hl)
    spec_wet = (ndoth ** np.where(wet, 52.0, 16.0)) * spot * np.where(wet, 0.85, 0.22)

    # Local rim-light on foreground human from flashlight bounce & back blue corridor fill
    human_rim = np.where(mat == 4, np.clip(0.25 + np.maximum(0.0, nx * 0.8 + ny * 0.5) * 1.2, 0.0, 1.5), 0.0)
    stalker_red = np.exp(-((px - 0.38) ** 2 + (py - 1.05) ** 2 + (pz - 8.2) ** 2) * 0.45)

    base_r = np.where(mat == 1, 0.11, np.where(mat == 3, 0.14, np.where(mat == 5, 0.14, 0.09)))
    base_g = np.where(mat == 1, 0.13, np.where(mat == 3, 0.17, np.where(mat == 5, 0.04, 0.12)))
    base_b = np.where(mat == 1, 0.17, np.where(mat == 3, 0.22, np.where(mat == 5, 0.05, 0.16)))

    # Apply true per-material PBR colors on foreground human scavenger!
    h_pal = rh.SUIT_PALETTES["scavenger"]
    for mid, val in h_pal.items():
        if not isinstance(mid, int):
            continue
        cr, cg, cb = val[0], val[1], val[2]
        hm = (mat == 4) & (h_sub == mid)
        base_r = np.where(hm, cr, base_r)
        base_g = np.where(hm, cg, base_g)
        base_b = np.where(hm, cb, base_b)

    beacon_glow = np.where((mat == 4) & (h_sub == rh.MAT_BEACON), 1.0, 0.0)
    lens_glow = np.where((mat == 4) & (h_sub == rh.MAT_LENS), 1.0, 0.0)

    # Lit pixel color with warm rim & cold tunnel fill
    col_r = base_r * (0.17 + spot * ndot_fl * 1.95 + human_rim * 1.15) + spec_wet * 1.2 + stalker_red * 0.45 + beacon_glow * 0.95 + lens_glow * 1.2
    col_g = base_g * (0.19 + spot * ndot_fl * 1.52 + human_rim * 0.85) + spec_wet * 0.98 + stalker_red * 0.06 + beacon_glow * 0.54 + lens_glow * 1.0
    col_b = base_b * (0.28 + spot * ndot_fl * 1.05 + human_rim * 0.52) + spec_wet * 0.72 + stalker_red * 0.08 + beacon_glow * 0.06 + lens_glow * 0.65

    # Volumetric scattering along ray (10 samples through cone!)
    vol = np.zeros(uu.shape, dtype=np.float32)
    max_v = np.minimum(t, 12.0)
    for k in range(1, 11):
        tv = (k / 10.5) * max_v
        vx = cam[0] + rdx * tv
        vy = cam[1] + rdy * tv
        vz = cam[2] + rdz * tv
        dxv, dyv, dzv = vx - fl_orig[0], vy - fl_orig[1], vz - fl_orig[2]
        dv = np.sqrt(dxv * dxv + dyv * dyv + dzv * dzv + 1e-6)
        sc = (dxv * fl_dir[0] + dyv * fl_dir[1] + dzv * fl_dir[2]) / dv
        cone_v = np.clip((sc - 0.85) / 0.13, 0.0, 1.0)
        vol += cone_v * (1.0 / (dv * dv + 1.0)) * 0.24

    # Glowing flashlight bulb flare & Stalker pinpoint eyes!
    eye1 = np.exp(-((px - 0.30) ** 2 + (py - 0.94) ** 2 + (pz - 8.2) ** 2) * 420.0)
    eye2 = np.exp(-((px - 0.46) ** 2 + (py - 0.94) ** 2 + (pz - 8.2) ** 2) * 420.0)

    # Exponential depth fog into abyss
    fog = 1.0 - np.exp(-t * 0.135)
    col_r = col_r * (1.0 - fog) + 0.025 * fog + vol * 1.05 + (eye1 + eye2) * 1.4
    col_g = col_g * (1.0 - fog) + 0.032 * fog + vol * 0.78 + (eye1 + eye2) * 0.15
    col_b = col_b * (1.0 - fog) + 0.050 * fog + vol * 0.35 + (eye1 + eye2) * 0.12

    col_r = np.clip(col_r / (0.85 + col_r * 0.25), 0.0, 1.0)
    col_g = np.clip(col_g / (0.85 + col_g * 0.25), 0.0, 1.0)
    col_b = np.clip(col_b / (0.85 + col_b * 0.25), 0.0, 1.0)

    out = np.stack([col_r, col_g, col_b], axis=-1)
    return y_start, (out * 255.0).astype(np.uint8)


# =========================================================================
# 2. WIDE-ANGLE 3D JUMPSCARE PORTRAITS
# =========================================================================
def render_jumpscare_strip(args):
    kind, y_start, y_end, S = args
    cam = (
        np.array([0.0, 0.94, 1.08], dtype=np.float32)
        if kind == "stalker"
        else np.array([0.0, 1.48, 0.92], dtype=np.float32)
        if kind == "watcher"
        else np.array([0.0, 0.90, 0.95], dtype=np.float32)
        if kind == "lurker"
        else np.array([0.0, 1.56, 0.70], dtype=np.float32)
    )
    look = (
        np.array([0.0, 0.92, 0.25], dtype=np.float32)
        if kind == "stalker"
        else np.array([0.0, 1.42, 0.10], dtype=np.float32)
        if kind == "watcher"
        else np.array([0.0, 0.65, 0.08], dtype=np.float32)
        if kind == "lurker"
        else np.array([0.0, 1.52, 0.08], dtype=np.float32)
    )
    fwd = look - cam
    fwd /= np.linalg.norm(fwd)
    right = np.cross(fwd, np.array([0.0, 1.0, 0.0], dtype=np.float32))
    right /= np.linalg.norm(right)
    up = np.cross(right, fwd)

    fov = 0.72
    xs = np.linspace(-1.0, 1.0, S, dtype=np.float32) * fov
    ys = np.linspace(1.0, -1.0, S, dtype=np.float32)[y_start:y_end] * fov
    uu, vv = np.meshgrid(xs, ys)
    rdx = fwd[0] + uu * right[0] + vv * up[0]
    rdy = fwd[1] + uu * right[1] + vv * up[1]
    rdz = fwd[2] + uu * right[2] + vv * up[2]
    rl = np.sqrt(rdx * rdx + rdy * rdy + rdz * rdz)
    rdx, rdy, rdz = rdx / rl, rdy / rl, rdz / rl

    def js_sdf(px, py, pz, need_mat=False):
        if kind == "stalker":
            # Close-up lunging Stalker with recessed open maw & asymmetrical jagged fangs
            d, mat = rm.stalker_sdf(px, py, pz, 4, True)
            maw = sd_ellipsoid(px, py, pz, 0.0, 0.90, 0.56, 0.12, 0.10, 0.12)
            d = np.maximum(d, -maw)
            fangs = np.full_like(d, 99.0)
            for idx_f, fx_off in enumerate((-0.085, -0.04, 0.0, 0.04, 0.085)):
                flen = 0.055 if idx_f % 2 == 0 else 0.042
                fangs = np.minimum(fangs, sd_capsule(px, py, pz, fx_off, 0.97, 0.57, fx_off * 0.9, 0.97 - flen, 0.61, 0.011))
                fangs = np.minimum(fangs, sd_capsule(px, py, pz, fx_off, 0.83, 0.56, fx_off * 0.9, 0.83 + flen * 0.9, 0.60, 0.010))
            d_all = np.minimum(d, fangs)
            if not need_mat:
                return d_all
            mat = np.where(fangs <= d_all + 1e-4, 2, mat)
            return d_all, mat
        if kind == "watcher":
            return rm.watcher_sdf(px, py, pz, 4, need_mat)
        if kind == "lurker":
            return rm.lurker_sdf(px, py, pz, 2, need_mat)
        return rm.husk_sdf(px, py, pz, 3, need_mat)

    t = np.full(uu.shape, 0.15, dtype=np.float32)
    hit = np.zeros(uu.shape, dtype=bool)
    for _ in range(44):
        px, py, pz = cam[0] + rdx * t, cam[1] + rdy * t, cam[2] + rdz * t
        d = js_sdf(px, py, pz, False)
        hit |= (~hit) & (d < 0.0025)
        t += np.where(hit | (t > 3.2), 0.0, np.maximum(0.003, d * 0.92))
        if np.all(hit | (t > 3.2)):
            break

    px, py, pz = cam[0] + rdx * t, cam[1] + rdy * t, cam[2] + rdz * t
    _, mat = js_sdf(px, py, pz, True)
    e = 0.004
    nx = js_sdf(px + e, py, pz) - js_sdf(px - e, py, pz)
    ny = js_sdf(px, py + e, pz) - js_sdf(px, py - e, pz)
    nz = js_sdf(px, py, pz + e) - js_sdf(px, py, pz - e)
    nl = np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    nx, ny, nz = nx / nl, ny / nl, nz / nl

    ao = np.clip(0.24 + 0.76 * (js_sdf(px + nx * 0.045, py + ny * 0.045, pz + nz * 0.045) / 0.045), 0.2, 1.0)
    crack = np.abs(np.sin(px * 44.0 + np.sin(py * 29.0) * 3.1) * np.cos(py * 37.0 + np.sin(pz * 31.0) * 2.4))

    # Dramatic close-up horror under/front flash lighting
    k = np.array([0.18, -0.35, 0.92], dtype=np.float32)
    k /= np.linalg.norm(k)
    ndotl = np.maximum(0.0, nx * k[0] + ny * k[1] + nz * k[2])
    fres = np.power(1.0 - np.clip(-(nx * rdx + ny * rdy + nz * rdz), 0.0, 1.0), 2.4)

    cr = np.zeros_like(px)
    cg = np.zeros_like(px)
    cb = np.zeros_like(px)
    er = np.zeros_like(px)
    eg = np.zeros_like(px)
    eb = np.zeros_like(px)

    if kind == "stalker":
        cr = np.where(mat == 2, 0.85, 0.36)
        cg = np.where(mat == 2, 0.78, 0.06)
        cb = np.where(mat == 2, 0.72, 0.07)
        er = np.where(mat == 3, 1.4, 0.0)
        eg = np.where(mat == 3, 0.16, 0.0)
        rim = (1.0, 0.12, 0.12)
        bg = (0.08, 0.01, 0.015)
    elif kind == "watcher":
        cr = np.where(mat == 6, 0.70, 0.18)
        cg = np.where(mat == 6, 0.62, 0.06)
        cb = np.where(mat == 6, 0.85, 0.32)
        er = np.where(mat == 7, 1.35, 0.0)
        eg = np.where(mat == 7, 1.08, 0.0)
        eb = np.where(mat == 7, 0.28, 0.0)
        rim = (0.72, 0.32, 1.0)
        bg = (0.04, 0.01, 0.09)
    elif kind == "lurker":
        cr = np.where(mat == 2, 0.72, 0.14)
        cg = np.where(mat == 2, 0.62, 0.16)
        cb = np.where(mat == 2, 0.56, 0.14)
        er = np.where(mat == 10, 1.45, 0.0)
        eg = np.where(mat == 10, 0.55, 0.0)
        eb = np.where(mat == 10, 0.08, 0.0)
        rim = (0.98, 0.48, 0.10)
        bg = (0.06, 0.02, 0.01)
    else:
        cr = np.where(mat == 5, 0.02, np.where(crack < 0.07, 0.07, 0.88))
        cg = np.where(mat == 5, 0.02, np.where(crack < 0.07, 0.08, 0.90))
        cb = np.where(mat == 5, 0.03, np.where(crack < 0.07, 0.12, 0.94))
        er = np.where(mat == 3, 1.5, 0.0)
        eg = np.where(mat == 3, 0.12, 0.0)
        rim = (0.85, 0.18, 0.18)
        bg = (0.02, 0.03, 0.05)

    r_hit = cr * (0.14 * ao + ndotl * 0.95) + fres * rim[0] * 0.45 + er
    g_hit = cg * (0.14 * ao + ndotl * 0.90) + fres * rim[1] * 0.45 + eg
    b_hit = cb * (0.16 * ao + ndotl * 0.88) + fres * rim[2] * 0.45 + eb

    rad_glow = np.exp(-(uu * uu + vv * vv) * 2.2)
    r_bg = bg[0] * rad_glow
    g_bg = bg[1] * rad_glow
    b_bg = bg[2] * rad_glow

    out_r = np.where(hit, r_hit, r_bg)
    out_g = np.where(hit, g_hit, g_bg)
    out_b = np.where(hit, b_hit, b_bg)

    out = np.stack([np.clip(out_r, 0, 1), np.clip(out_g, 0, 1), np.clip(out_b, 0, 1)], axis=-1)
    return y_start, (out * 255.0).astype(np.uint8)


def add_grain_and_vignette(img: Image.Image, amount=10, seed=7) -> Image.Image:
    arr = np.asarray(img, dtype=np.int16)
    rng = np.random.default_rng(seed)
    noise = rng.integers(-amount, amount + 1, size=(arr.shape[0], arr.shape[1], 1), dtype=np.int16)
    arr = np.clip(arr + noise, 0, 255).astype(np.uint8)
    out = Image.fromarray(arr, "RGB")

    # Vignette
    w, h = out.size
    yy, xx = np.mgrid[0:h, 0:w]
    nx = (xx / w - 0.5) * 2.0
    ny = (yy / h - 0.5) * 2.0
    vig = np.clip(1.0 - np.maximum(0.0, np.sqrt(nx * nx + ny * ny) - 0.55) * 0.85, 0.15, 1.0)[..., None]
    arr2 = np.clip(np.asarray(out, dtype=np.float32) * vig, 0, 255).astype(np.uint8)
    return Image.fromarray(arr2, "RGB")


def bake_title():
    t0 = time.time()
    W, H = 640, 360
    strips = 16
    step = H // strips
    tasks = [(i * step, H if i == strips - 1 else (i + 1) * step, W, H) for i in range(strips)]
    buf = np.zeros((H, W, 3), dtype=np.uint8)
    with ProcessPoolExecutor() as pool:
        for y0, arr in pool.map(render_corridor_strip, tasks):
            buf[y0 : y0 + arr.shape[0]] = arr

    im = Image.fromarray(buf, "RGB").resize((1280, 720), Image.Resampling.LANCZOS)
    im = add_grain_and_vignette(im, amount=9, seed=42)
    im.save(os.path.join(OUT_DIR, "title_bg.png"), optimize=True)
    print(f"TITLE_3D_OK ({time.time() - t0:.2f}s)")


def bake_jumpscares():
    S = 384
    strips = 12
    step = S // strips
    for kind in ("stalker", "watcher", "husk", "lurker"):
        t0 = time.time()
        tasks = [(kind, i * step, S if i == strips - 1 else (i + 1) * step, S) for i in range(strips)]
        buf = np.zeros((S, S, 3), dtype=np.uint8)
        with ProcessPoolExecutor() as pool:
            for y0, arr in pool.map(render_jumpscare_strip, tasks):
                buf[y0 : y0 + arr.shape[0]] = arr
        im = Image.fromarray(buf, "RGB").resize((768, 768), Image.Resampling.LANCZOS)
        # Chromatic smear & film grit
        r, g, b = im.split()
        r = ImageChops.offset(r, 4, 0)
        b = ImageChops.offset(b, -4, 0)
        im = Image.merge("RGB", (r, g, b))
        im = add_grain_and_vignette(im, amount=14, seed=77)
        im.save(os.path.join(OUT_DIR, f"jumpscare_{kind}.png"), optimize=True)
        print(f"JUMPSCARE_{kind.upper()}_3D_OK ({time.time() - t0:.2f}s)")


def bake_icon():
    # Crisp 512x512 icon rendered from 3D beam over Stalker silhouette
    S = 512
    title = Image.open(os.path.join(OUT_DIR, "title_bg.png")).crop((280, 120, 1000, 680)).resize((S, S), Image.Resampling.LANCZOS)
    d = ImageDraw.Draw(title, "RGBA")
    d.rounded_rectangle((14, 14, S - 14, S - 14), radius=88, outline=(245, 158, 11, 210), width=12)
    title.save(os.path.join(OUT_DIR, "icon.png"), optimize=True)
    print("ICON_3D_OK")


if __name__ == "__main__":
    bake_title()
    bake_jumpscares()
    bake_icon()
