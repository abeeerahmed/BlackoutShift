"""High-Craft Weathered PBR Floor & Wall Texture Atlas Generator for BLACKOUT SHIFT v3.3.

Generates 2x supersampled (512x512 -> LANCZOS -> 256x256, 4x4 64px tile atlases)
with genuine multi-octave fBm surface grain, normal-beveled panel seams, corner bolts,
oil grime, floor cracks, steel grates, and atmospheric biome storytelling:
  - assets/floor_bunker.png   (256x256): Industrial concrete slabs, diamond-plate grates, bolts & oil wear
  - assets/floor_hospital.png (256x256): Cracked clinical teal-slate tiles, grout seams, scuffs & drainage
  - assets/floor_subway.png   (256x256): Damp dark stone slabs, rusted rail seams, drainage & soot grime
  - assets/floor_reactor.png  (256x256): Heavy hex-alloy grating over subtle glowing emerald coolant conduits
  - assets/wall_top.png       (256x256): Reinforced steel ceiling/wall cap plates, rivets & weld seams
  - assets/wall_front.png     (256x64):  Extruded bulkhead wall face w/ steel ribs, conduit pipes & caution stripe
"""

import math
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "assets")


def fbm_noise(h, w, seed=1, octaves=(4, 8, 16, 32, 64)):
    """Seamless periodic multi-octave fBm noise in [0, 1]."""
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 0.5
    tot = 0.0
    for freq in octaves:
        gh = max(2, h // freq)
        gw = max(2, w // freq)
        base = rng.random((gh, gw), dtype=np.float32)
        im = Image.fromarray((base * 255).astype(np.uint8), mode="L").resize((w, h), Image.Resampling.BICUBIC)
        acc += (np.asarray(im, dtype=np.float32) / 255.0) * amp
        tot += amp
        amp *= 0.54
    return np.clip(acc / max(tot, 1e-6), 0.0, 1.0)


def apply_bevel_lighting(rgb: np.ndarray, height: np.ndarray, strength=28.0) -> np.ndarray:
    """Directional top-left PBR normal shading from height map."""
    gx = np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)
    gy = np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)
    lit = (-gx * 0.72 - gy * 0.72) * strength
    out = rgb.astype(np.float32)
    out[:, :, 0] += lit * 1.05
    out[:, :, 1] += lit * 1.00
    out[:, :, 2] += lit * 0.96
    return np.clip(out, 0, 255).astype(np.uint8)


def build_floor_bunker():
    S = 512  # 4x4 tiles of 128x128 -> downsample to 256x256
    n1 = fbm_noise(S, S, seed=11)
    n2 = fbm_noise(S, S, seed=17, octaves=(2, 4, 8, 16))
    grime = fbm_noise(S, S, seed=29, octaves=(16, 32, 64))

    # Base weathered industrial dark slate concrete
    rgb = np.zeros((S, S, 3), dtype=np.float32)
    rgb[:, :, 0] = 36 + n1 * 22 + n2 * 10 - grime * 12
    rgb[:, :, 1] = 43 + n1 * 24 + n2 * 10 - grime * 13
    rgb[:, :, 2] = 52 + n1 * 26 + n2 * 11 - grime * 12
    height = n1 * 0.55 + n2 * 0.35

    img = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB")
    h_img = Image.fromarray(np.clip(height * 255, 0, 255).astype(np.uint8), "L")
    d = ImageDraw.Draw(img)
    hd = ImageDraw.Draw(h_img)
    rng = np.random.default_rng(101)

    for ty in range(4):
        for tx in range(4):
            x0, y0 = tx * 128, ty * 128
            # Recessed slab grout seam
            d.rectangle((x0, y0, x0 + 127, y0 + 127), outline=(20, 25, 32), width=3)
            hd.rectangle((x0, y0, x0 + 127, y0 + 127), outline=35, width=4)
            # Subtle brushed inner bevel highlight
            d.line((x0 + 3, y0 + 3, x0 + 124, y0 + 3), fill=(62, 72, 84), width=2)
            d.line((x0 + 3, y0 + 3, x0 + 3, y0 + 124), fill=(58, 68, 80), width=2)

            variant = (tx * 3 + ty * 5) % 4
            if variant == 0:
                # Steel floor plate with corner bolts & subtle amber wear mark
                d.rectangle((x0 + 10, y0 + 10, x0 + 118, y0 + 118), outline=(28, 34, 42), width=2)
                for bx, by in ((x0 + 16, y0 + 16), (x0 + 112, y0 + 16), (x0 + 16, y0 + 112), (x0 + 112, y0 + 112)):
                    d.ellipse((bx - 4, by - 4, bx + 4, by + 4), fill=(26, 30, 38), outline=(74, 84, 98), width=1)
                    hd.ellipse((bx - 4, by - 4, bx + 4, by + 4), fill=230)
            elif variant == 1:
                # Recessed industrial ventilation grate panel
                d.rectangle((x0 + 18, y0 + 18, x0 + 110, y0 + 110), fill=(24, 29, 36), outline=(56, 66, 78), width=2)
                for gy in range(y0 + 26, y0 + 106, 12):
                    d.rectangle((x0 + 24, gy, x0 + 104, gy + 5), fill=(12, 16, 22))
                    hd.rectangle((x0 + 24, gy, x0 + 104, gy + 5), fill=25)
            elif variant == 2:
                # Concrete hairline crack & subtle warm rust dust
                pts = [(x0 + 18, y0 + 24), (x0 + 52, y0 + 48), (x0 + 68, y0 + 82), (x0 + 106, y0 + 104)]
                d.line(pts, fill=(18, 22, 28), width=2)
                hd.line(pts, fill=20, width=3)
                d.ellipse((x0 + 64, y0 + 28, x0 + 104, y0 + 64), fill=(48, 42, 38))
            else:
                # Subtle worn yellow-amber maintenance floor stripe
                d.rectangle((x0 + 14, y0 + 102, x0 + 114, y0 + 112), fill=(72, 58, 32))
                for _ in range(5):
                    sx = int(rng.integers(x0 + 16, x0 + 110))
                    d.rectangle((sx, y0 + 102, sx + 7, y0 + 112), fill=(42, 48, 56))

    lit = apply_bevel_lighting(np.asarray(img), np.asarray(h_img, dtype=np.float32) / 255.0, strength=34.0)
    out = Image.fromarray(lit, "RGB").resize((256, 256), Image.Resampling.LANCZOS)
    out.save(os.path.join(OUT_DIR, "floor_bunker.png"), optimize=True)
    print("TEX_OK floor_bunker.png")


def build_floor_hospital():
    S = 512
    n1 = fbm_noise(S, S, seed=41)
    grime = fbm_noise(S, S, seed=47, octaves=(16, 32, 64))

    rgb = np.zeros((S, S, 3), dtype=np.float32)
    rgb[:, :, 0] = 30 + n1 * 18 - grime * 10
    rgb[:, :, 1] = 48 + n1 * 24 - grime * 14
    rgb[:, :, 2] = 56 + n1 * 26 - grime * 13
    height = n1 * 0.45

    img = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB")
    h_img = Image.fromarray(np.clip(height * 255, 0, 255).astype(np.uint8), "L")
    d = ImageDraw.Draw(img)
    hd = ImageDraw.Draw(h_img)

    # 8x8 clinical ceramic sub-tiles (2x2 per 128px map tile)
    for sy in range(8):
        for sx in range(8):
            x0, y0 = sx * 64, sy * 64
            alt = (sx + sy) % 2 == 0
            tint = (38, 60, 68) if alt else (30, 48, 56)
            d.rectangle((x0 + 2, y0 + 2, x0 + 61, y0 + 61), fill=tint)
            d.rectangle((x0, y0, x0 + 63, y0 + 63), outline=(16, 26, 32), width=2)
            hd.rectangle((x0, y0, x0 + 63, y0 + 63), outline=35, width=3)
            # Crisp glossy clinical specular highlight on top-left corner
            d.line((x0 + 4, y0 + 4, x0 + 58, y0 + 4), fill=(62, 92, 104), width=2)
            if (sx * 5 + sy * 3) % 7 == 0:
                # Cracked tile corner
                d.line((x0 + 10, y0 + 52, x0 + 34, y0 + 36, x0 + 52, y0 + 14), fill=(14, 22, 28), width=2)
                hd.line((x0 + 10, y0 + 52, x0 + 34, y0 + 36, x0 + 52, y0 + 14), fill=18, width=3)
            if (sx * 3 + sy * 7) % 11 == 0:
                # Faint dark antiseptic / rust stain near grout
                d.ellipse((x0 + 18, y0 + 20, x0 + 46, y0 + 46), fill=(26, 36, 40))

    # Re-blend subtle concrete/scuff micro-grain so ceramic tiles feel lived-in
    arr = np.asarray(img, dtype=np.float32) * 0.78 + rgb * 0.22
    lit = apply_bevel_lighting(arr, np.asarray(h_img, dtype=np.float32) / 255.0, strength=30.0)
    out = Image.fromarray(lit, "RGB").resize((256, 256), Image.Resampling.LANCZOS)
    out.save(os.path.join(OUT_DIR, "floor_hospital.png"), optimize=True)
    print("TEX_OK floor_hospital.png")


def build_floor_subway():
    S = 512
    n1 = fbm_noise(S, S, seed=61)
    n2 = fbm_noise(S, S, seed=67, octaves=(2, 4, 8, 16))
    damp = fbm_noise(S, S, seed=73, octaves=(16, 32, 64))

    rgb = np.zeros((S, S, 3), dtype=np.float32)
    rgb[:, :, 0] = 34 + n1 * 20 + n2 * 8 - damp * 12
    rgb[:, :, 1] = 37 + n1 * 21 + n2 * 8 - damp * 11
    rgb[:, :, 2] = 48 + n1 * 26 + n2 * 10 - damp * 10
    height = n1 * 0.55 + n2 * 0.35

    img = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB")
    h_img = Image.fromarray(np.clip(height * 255, 0, 255).astype(np.uint8), "L")
    d = ImageDraw.Draw(img)
    hd = ImageDraw.Draw(h_img)

    # Staggered weathered metro station stone & recessed rusty drainage strips
    for ty in range(4):
        for tx in range(4):
            x0, y0 = tx * 128, ty * 128
            d.rectangle((x0, y0, x0 + 127, y0 + 127), outline=(18, 20, 28), width=3)
            hd.rectangle((x0, y0, x0 + 127, y0 + 127), outline=30, width=4)
            # Sub-block horizontal masonry seam
            d.line((x0, y0 + 64, x0 + 127, y0 + 64), fill=(22, 24, 34), width=2)
            hd.line((x0, y0 + 64, x0 + 127, y0 + 64), fill=38, width=3)
            if (tx + ty) % 3 == 0:
                # Weathered yellow platform tactile bumps
                for gx in range(x0 + 16, x0 + 114, 20):
                    d.ellipse((gx - 4, y0 + 18, gx + 4, y0 + 26), fill=(92, 72, 34))
                    hd.ellipse((gx - 4, y0 + 18, gx + 4, y0 + 26), fill=225)
            elif (tx * 2 + ty) % 4 == 1:
                # Rusted recessed drainage trench
                d.rectangle((x0 + 52, y0 + 8, x0 + 76, y0 + 120), fill=(26, 22, 24), outline=(66, 46, 36), width=2)
                for sy in range(y0 + 16, y0 + 114, 14):
                    d.rectangle((x0 + 56, sy, x0 + 72, sy + 6), fill=(12, 14, 18))
                    hd.rectangle((x0 + 56, sy, x0 + 72, sy + 6), fill=22)

    lit = apply_bevel_lighting(np.asarray(img), np.asarray(h_img, dtype=np.float32) / 255.0, strength=34.0)
    out = Image.fromarray(lit, "RGB").resize((256, 256), Image.Resampling.LANCZOS)
    out.save(os.path.join(OUT_DIR, "floor_subway.png"), optimize=True)
    print("TEX_OK floor_subway.png")


def build_floor_reactor():
    S = 512
    n1 = fbm_noise(S, S, seed=83)
    glow = fbm_noise(S, S, seed=89, octaves=(16, 32, 64))

    rgb = np.zeros((S, S, 3), dtype=np.float32)
    rgb[:, :, 0] = 20 + n1 * 14
    rgb[:, :, 1] = 36 + n1 * 22 + glow * 14
    rgb[:, :, 2] = 32 + n1 * 18 + glow * 8
    height = n1 * 0.45

    img = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB")
    h_img = Image.fromarray(np.clip(height * 255, 0, 255).astype(np.uint8), "L")
    d = ImageDraw.Draw(img)
    hd = ImageDraw.Draw(h_img)

    for ty in range(4):
        for tx in range(4):
            x0, y0 = tx * 128, ty * 128
            d.rectangle((x0, y0, x0 + 127, y0 + 127), outline=(12, 20, 18), width=3)
            hd.rectangle((x0, y0, x0 + 127, y0 + 127), outline=30, width=4)
            # Heavy steel catwalk diamond-grating over emerald coolant trenches
            if (tx + ty) % 2 == 0:
                d.rectangle((x0 + 12, y0 + 12, x0 + 116, y0 + 116), fill=(12, 28, 24), outline=(42, 68, 60), width=3)
                # Subtle glowing emerald conduit pipe below grate
                d.line((x0 + 20, y0 + 64, x0 + 108, y0 + 64), fill=(24, 118, 86), width=10)
                d.line((x0 + 20, y0 + 64, x0 + 108, y0 + 64), fill=(62, 198, 144), width=3)
                # Steel grate bars across top
                for gx in range(x0 + 18, x0 + 114, 16):
                    d.rectangle((gx, y0 + 14, gx + 5, y0 + 114), fill=(34, 48, 44))
                    hd.rectangle((gx, y0 + 14, gx + 5, y0 + 114), fill=215)
            else:
                # Bolted containment deck plate w/ bio-hazard trim
                for bx, by in ((x0 + 14, y0 + 14), (x0 + 114, y0 + 14), (x0 + 14, y0 + 114), (x0 + 114, y0 + 114)):
                    d.ellipse((bx - 4, by - 4, bx + 4, by + 4), fill=(16, 24, 22), outline=(64, 96, 86), width=1)
                    hd.ellipse((bx - 4, by - 4, bx + 4, by + 4), fill=230)
                d.rectangle((x0 + 24, y0 + 24, x0 + 104, y0 + 104), outline=(28, 56, 48), width=2)

    lit = apply_bevel_lighting(np.asarray(img), np.asarray(h_img, dtype=np.float32) / 255.0, strength=34.0)
    out = Image.fromarray(lit, "RGB").resize((256, 256), Image.Resampling.LANCZOS)
    out.save(os.path.join(OUT_DIR, "floor_reactor.png"), optimize=True)
    print("TEX_OK floor_reactor.png")


def build_walls():
    # 1. wall_top.png (256x256, 4x4 64px tiles)
    S = 512
    n1 = fbm_noise(S, S, seed=131)
    rgb = np.zeros((S, S, 3), dtype=np.float32)
    rgb[:, :, 0] = 22 + n1 * 16
    rgb[:, :, 1] = 28 + n1 * 18
    rgb[:, :, 2] = 36 + n1 * 20
    height = n1 * 0.45

    img = Image.fromarray(np.clip(rgb, 0, 255).astype(np.uint8), "RGB")
    h_img = Image.fromarray(np.clip(height * 255, 0, 255).astype(np.uint8), "L")
    d = ImageDraw.Draw(img)
    hd = ImageDraw.Draw(h_img)

    for ty in range(4):
        for tx in range(4):
            x0, y0 = tx * 128, ty * 128
            d.rectangle((x0, y0, x0 + 127, y0 + 127), outline=(10, 14, 20), width=4)
            hd.rectangle((x0, y0, x0 + 127, y0 + 127), outline=25, width=5)
            d.rectangle((x0 + 8, y0 + 8, x0 + 119, y0 + 119), outline=(42, 52, 66), width=2)
            # Corner rivets & central reinforcement rib
            for bx, by in ((x0 + 16, y0 + 16), (x0 + 112, y0 + 16), (x0 + 16, y0 + 112), (x0 + 112, y0 + 112)):
                d.ellipse((bx - 3, by - 3, bx + 3, by + 3), fill=(58, 70, 86))
                hd.ellipse((bx - 3, by - 3, bx + 3, by + 3), fill=235)
            if (tx + ty) % 2 == 0:
                d.line((x0 + 14, y0 + 64, x0 + 114, y0 + 64), fill=(16, 20, 28), width=4)
                d.line((x0 + 14, y0 + 68, x0 + 114, y0 + 68), fill=(48, 58, 74), width=2)

    lit = apply_bevel_lighting(np.asarray(img), np.asarray(h_img, dtype=np.float32) / 255.0, strength=34.0)
    Image.fromarray(lit, "RGB").resize((256, 256), Image.Resampling.LANCZOS).save(
        os.path.join(OUT_DIR, "wall_top.png"), optimize=True
    )
    print("TEX_OK wall_top.png")

    # 2. wall_front.png (256x64, 4x1 64px extruded bulkhead faces)
    W, H = 512, 128
    nf = fbm_noise(H, W, seed=151, octaves=(4, 8, 16, 32))
    frgb = np.zeros((H, W, 3), dtype=np.float32)
    frgb[:, :, 0] = 30 + nf * 18
    frgb[:, :, 1] = 38 + nf * 20
    frgb[:, :, 2] = 48 + nf * 22
    fh = nf * 0.45

    fimg = Image.fromarray(np.clip(frgb, 0, 255).astype(np.uint8), "RGB")
    fh_img = Image.fromarray(np.clip(fh * 255, 0, 255).astype(np.uint8), "L")
    fd = ImageDraw.Draw(fimg)
    fhd = ImageDraw.Draw(fh_img)

    for tx in range(4):
        x0 = tx * 128
        # Top cap edge highlight & bottom dark floor contact AO
        fd.rectangle((x0, 0, x0 + 127, 8), fill=(68, 80, 96))
        fd.rectangle((x0, 108, x0 + 127, 127), fill=(16, 20, 26))
        # Vertical bulkhead steel ribs
        for rx in (x0 + 6, x0 + 114):
            fd.rectangle((rx, 10, rx + 8, 108), fill=(46, 56, 70), outline=(18, 22, 30), width=2)
            fhd.rectangle((rx, 10, rx + 8, 108), fill=225)
        # Horizontal conduit pipe across mid-wall
        fd.rectangle((x0 + 14, 42, x0 + 114, 54), fill=(26, 32, 42), outline=(64, 78, 94), width=2)
        fhd.rectangle((x0 + 14, 42, x0 + 114, 54), fill=210)
        # Subtle worn amber hazard baseboard stripe on variants 0 and 2
        if tx % 2 == 0:
            fd.rectangle((x0 + 14, 86, x0 + 114, 98), fill=(124, 82, 22))
            for sx in range(x0 + 16, x0 + 112, 22):
                fd.polygon([(sx, 86), (sx + 10, 86), (sx + 4, 98), (sx - 6, 98)], fill=(22, 26, 34))
        elif tx == 1:
            # Tiny glowing amber status indicator panel
            fd.rectangle((x0 + 52, 64, x0 + 76, 80), fill=(18, 22, 30), outline=(56, 68, 84), width=2)
            fd.ellipse((x0 + 60, 68, x0 + 68, 76), fill=(245, 168, 34))

    flit = apply_bevel_lighting(np.asarray(fimg), np.asarray(fh_img, dtype=np.float32) / 255.0, strength=30.0)
    Image.fromarray(flit, "RGB").resize((256, 64), Image.Resampling.LANCZOS).save(
        os.path.join(OUT_DIR, "wall_front.png"), optimize=True
    )
    print("TEX_OK wall_front.png")


if __name__ == "__main__":
    build_floor_bunker()
    build_floor_hospital()
    build_floor_subway()
    build_floor_reactor()
    build_walls()
    print("ALL_HD_TEXTURES_OK")
