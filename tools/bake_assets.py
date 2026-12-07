import argparse
import math
import os
import random
from PIL import Image, ImageDraw, ImageFilter

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "assets")
os.makedirs(OUT_DIR, exist_ok=True)


def draw_layer(base: Image.Image, fn) -> Image.Image:
    """Draw onto a fresh transparent RGBA layer and alpha-composite onto base."""
    layer = Image.new("RGBA", base.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer, "RGBA")
    fn(d, layer)
    return Image.alpha_composite(base, layer)


def flatten_dark(img: Image.Image, bg=(4, 6, 9)) -> Image.Image:
    canvas = Image.new("RGBA", img.size, (*bg, 255))
    return Image.alpha_composite(canvas, img.convert("RGBA")).convert("RGB")


def add_noise(img: Image.Image, amount: int = 12, seed: int = 1) -> Image.Image:
    rng = random.Random(seed)
    w, h = img.size
    noise = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    px = noise.load()
    for y in range(h):
        for x in range(w):
            v = rng.randint(-amount, amount)
            if v >= 0:
                px[x, y] = (255, 255, 255, min(255, v * 2))
            else:
                px[x, y] = (0, 0, 0, min(255, -v * 2))
    return Image.alpha_composite(img.convert("RGBA"), noise)


def radial_glow(size, center, radius, color_rgb, peak_alpha=220, blur=18):
    img = Image.new("RGBA", size, (0, 0, 0, 0))
    d = ImageDraw.Draw(img, "RGBA")
    cx, cy = center
    for i in range(6, 0, -1):
        r = radius * (i / 6.0)
        a = int(peak_alpha * ((1 - (i - 1) / 6.0) ** 1.6) * 0.45)
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(*color_rgb, a))
    if blur > 0:
        img = img.filter(ImageFilter.GaussianBlur(blur))
    return img


def supersample_frame(size: int, draw_fn):
    scale = 2
    hi = Image.new("RGBA", (size * scale, size * scale), (0, 0, 0, 0))
    draw_fn(hi, size * scale)
    return hi.resize((size, size), Image.Resampling.LANCZOS)


def bake_title_bg():
    W, H = 1280, 720
    img = Image.new("RGBA", (W, H), (4, 6, 10, 255))

    # Cold atmospheric haze deep in corridor
    img = Image.alpha_composite(img, radial_glow((W, H), (640, 335), 460, (24, 34, 52), 200, 56))

    # Perspective corridor walls, ceiling, floor
    def draw_corridor(d, _layer):
        d.polygon([(0, 0), (465, 210), (465, 460), (0, 720)], fill=(14, 19, 28, 255))
        d.polygon([(1280, 0), (815, 210), (815, 460), (1280, 720)], fill=(11, 15, 23, 255))
        d.polygon([(0, 0), (1280, 0), (815, 210), (465, 210)], fill=(7, 10, 15, 255))
        d.polygon([(0, 720), (465, 460), (815, 460), (1280, 720)], fill=(15, 21, 30, 255))
        d.rectangle((465, 210, 815, 460), fill=(3, 4, 7, 255))

        # Layered steel ribs & overhead conduits
        for x in (90, 210, 330, 425):
            y_bot = 720 - int(x * 0.56)
            d.line([(x, 0), (x, y_bot)], fill=(25, 34, 48, 255), width=10)
            d.line([(x + 4, 0), (x + 4, y_bot)], fill=(48, 62, 82, 120), width=2)
        for x in (1190, 1070, 950, 855):
            y_bot = 720 - int((1280 - x) * 0.56)
            d.line([(x, 0), (x, y_bot)], fill=(21, 29, 41, 255), width=10)
            d.line([(x - 4, 0), (x - 4, y_bot)], fill=(44, 58, 76, 120), width=2)

        d.line([(0, 145), (465, 265)], fill=(34, 44, 60, 255), width=11)
        d.line([(0, 175), (465, 282)], fill=(22, 30, 42, 255), width=6)
        d.line([(1280, 145), (815, 265)], fill=(30, 40, 54, 255), width=11)
        d.line([(1280, 175), (815, 282)], fill=(20, 28, 40, 255), width=6)

        # Floor hazard threshold stripe & puddle pool
        d.polygon([(140, 720), (480, 495), (800, 495), (1140, 720)], fill=(12, 17, 25, 210))
        d.ellipse((460, 545, 790, 665), fill=(8, 14, 22, 235))

    img = draw_layer(img, draw_corridor)

    # Wet floor reflections
    img = Image.alpha_composite(img, radial_glow((W, H), (635, 585), 230, (245, 158, 11), 105, 30))
    img = Image.alpha_composite(img, radial_glow((W, H), (545, 635), 145, (56, 189, 248), 65, 24))

    # Looming Stalker silhouette in distant threshold
    def draw_entity(d, _layer):
        sx, sy = 660, 336
        # Hunched armored torso + ragged spine
        d.ellipse((sx - 42, sy - 44, sx + 42, sy + 74), fill=(2, 2, 4, 250))
        d.polygon([(sx - 24, sy - 58), (sx, sy - 38), (sx + 24, sy - 58), (sx + 32, sy - 10), (sx - 32, sy - 10)], fill=(4, 3, 6, 250))
        for pts in [
            [(sx - 32, sy - 8), (sx - 92, sy - 48), (sx - 126, sy + 4)],
            [(sx - 36, sy + 14), (sx - 110, sy + 2), (sx - 138, sy + 52)],
            [(sx + 32, sy - 8), (sx + 92, sy - 48), (sx + 126, sy + 4)],
            [(sx + 36, sy + 14), (sx + 110, sy + 2), (sx + 138, sy + 52)],
        ]:
            d.line(pts, fill=(3, 3, 5, 245), width=13)
            d.line(pts[1:], fill=(85, 18, 22, 160), width=4)

    img = draw_layer(img, draw_entity)
    img = Image.alpha_composite(img, radial_glow((W, H), (646, 316), 24, (239, 68, 68), 235, 7))
    img = Image.alpha_composite(img, radial_glow((W, H), (674, 316), 24, (239, 68, 68), 235, 7))

    # Volumetric tungsten flashlight cone
    beam = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    bd = ImageDraw.Draw(beam, "RGBA")
    bd.polygon([(412, 424), (940, 120), (1080, 525)], fill=(245, 158, 11, 56))
    bd.polygon([(415, 424), (885, 195), (960, 465)], fill=(254, 240, 138, 76))
    beam = beam.filter(ImageFilter.GaussianBlur(22))
    img = Image.alpha_composite(img, beam)

    # Foreground scavenger 3/4 rear silhouette with strong amber rim-lighting
    def draw_scavenger(d, _layer):
        px, py = 278, 474
        # Back-rim aura behind coat/hood
        d.ellipse((px - 86, py - 94, px + 96, py + 240), fill=(245, 158, 11, 24))
        # Coat & shoulders
        d.polygon(
            [(px - 72, py + 12), (px + 84, py + 10), (px + 104, py + 250), (px - 82, py + 250)],
            fill=(16, 22, 32, 255),
            outline=(72, 90, 116, 235),
            width=3,
        )
        # Amber rim-light along right shoulder & sleeve facing beam
        d.line([(px + 34, py + 8), (px + 84, py + 14), (px + 98, py + 140)], fill=(251, 191, 36, 190), width=6)

        # Survival backpack + glowing orange rig strip
        d.rounded_rectangle(
            (px - 56, py - 14, px + 26, py + 126),
            radius=12,
            fill=(24, 33, 47, 255),
            outline=(92, 112, 138, 255),
            width=4,
        )
        d.rounded_rectangle((px - 44, py + 12, px + 14, py + 98), radius=6, fill=(17, 24, 36, 255))
        d.rounded_rectangle((px - 28, py + 20, px - 14, py + 76), radius=4, fill=(245, 158, 11, 245))
        # Cyan telemetry LED on pack
        d.ellipse((px + 4, py + 24, px + 14, py + 34), fill=(56, 189, 248, 240))

        # Extended right arm & heavy industrial flashlight
        d.polygon([(px + 44, py + 12), (px + 100, py - 18), (px + 112, py + 4), (px + 54, py + 40)], fill=(30, 41, 59, 255), outline=(245, 158, 11, 150), width=3)
        d.polygon([(px + 86, py - 14), (px + 142, py - 46), (px + 152, py - 24), (px + 96, py + 10)], fill=(51, 65, 85, 255), outline=(226, 232, 240, 220), width=2)
        d.ellipse((px + 136, py - 48, px + 156, py - 22), fill=(254, 249, 195, 255))

        # Hooded helmet + warm visor rim
        d.ellipse((px - 34, py - 92, px + 58, py + 8), fill=(24, 33, 48, 255), outline=(94, 114, 140, 255), width=3)
        d.arc((px - 28, py - 86, px + 54, py + 2), start=-65, end=55, fill=(251, 191, 36, 235), width=7)
        d.chord((px + 4, py - 68, px + 52, py - 14), start=-55, end=45, fill=(253, 230, 138, 215))

    img = draw_layer(img, draw_scavenger)
    img = Image.alpha_composite(img, radial_glow((W, H), (422, 438), 38, (254, 240, 138), 245, 10))

    # Gritty grain + dark cinematic vignette
    img = add_noise(img, 9, seed=42)
    vig = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    vd = ImageDraw.Draw(vig, "RGBA")
    vd.rectangle((0, 0, W, H), outline=(0, 0, 0, 200), width=115)
    vig = vig.filter(ImageFilter.GaussianBlur(44))
    img = Image.alpha_composite(img, vig)
    flatten_dark(img).save(os.path.join(OUT_DIR, "title_bg.png"), optimize=True)


def bake_jumpscares():
    S = 768
    configs = [
        ("jumpscare_stalker.png", (76, 8, 12), "stalker"),
        ("jumpscare_watcher.png", (44, 10, 82), "watcher"),
        ("jumpscare_husk.png", (22, 28, 38), "husk"),
    ]
    for fname, bg_col, kind in configs:
        img = Image.new("RGBA", (S, S), (3, 2, 4, 255))
        img = Image.alpha_composite(img, radial_glow((S, S), (384, 370), 360, bg_col, 245, 42))

        if kind == "stalker":
            # Chiaroscuro sculpted gaunt skull carapace with deep sunken maw & jagged organic fangs
            def draw_stalker_js(d, _layer):
                # Reversed silhouette shadow base
                d.polygon([(140, 768), (165, 220), (260, 70), (384, 48), (508, 70), (603, 220), (628, 768)], fill=(12, 5, 7, 255))
                # Armored cranium plates + cheek ridges
                d.ellipse((170, 95, 598, 635), fill=(18, 7, 10, 255))
                d.chord((186, 108, 582, 340), start=190, end=350, fill=(44, 14, 18, 210))
                d.polygon([(190, 280), (295, 360), (245, 515), (175, 430)], fill=(34, 10, 14, 220))
                d.polygon([(578, 280), (473, 360), (523, 515), (593, 430)], fill=(34, 10, 14, 220))
                # Deep hollow eye pits
                for cx, cy in [(292, 285), (476, 285)]:
                    d.ellipse((cx - 64, cy - 42, cx + 64, cy + 48), fill=(2, 1, 2, 255))
                # Sunken ragged jaw cavity
                d.polygon([(250, 415), (384, 388), (518, 415), (502, 625), (384, 670), (266, 625)], fill=(2, 1, 2, 255))
                d.polygon([(250, 415), (384, 388), (518, 415), (496, 445), (384, 420), (272, 445)], fill=(96, 18, 24, 210))
                # Irregular jagged fangs (curved, varied lengths, shaded bone)
                upper_fangs = [
                    (272, 415, 290, 505, 306, 420),
                    (306, 418, 326, 485, 344, 412),
                    (346, 410, 362, 518, 380, 408),
                    (388, 408, 404, 516, 422, 410),
                    (426, 412, 444, 486, 462, 418),
                    (464, 420, 480, 508, 496, 415),
                ]
                for x1, y1, tx, ty, x2, y2 in upper_fangs:
                    d.polygon([(x1, y1), (tx, ty), (x2, y2)], fill=(198, 186, 174, 245))
                    d.polygon([(x1 + 3, y1), (tx, ty), ((x1 + x2) // 2, y1 + 4)], fill=(235, 228, 218, 220))
                lower_fangs = [
                    (284, 628, 298, 540, 314, 634),
                    (320, 638, 338, 560, 354, 644),
                    (360, 646, 376, 545, 392, 648),
                    (400, 646, 418, 558, 434, 642),
                    (442, 636, 462, 542, 480, 628),
                ]
                for x1, y1, tx, ty, x2, y2 in lower_fangs:
                    d.polygon([(x1, y1), (tx, ty), (x2, y2)], fill=(168, 154, 142, 235))
                # Sinewy claw arms lunging from edges
                for side in (-1, 1):
                    bx = 384 + side * 390
                    for idx_y, ey in enumerate([210, 420, 610]):
                        mid_x = 384 + side * (195 - idx_y * 10)
                        tip_x = 384 + side * (128 - idx_y * 8)
                        d.line([(bx, ey), (mid_x, ey + 52), (tip_x, ey + 96)], fill=(22, 10, 12, 250), width=26)
                        d.polygon([(mid_x, ey + 44), (tip_x, ey + 98), (mid_x + side * 8, ey + 64)], fill=(226, 198, 198, 230))

            img = draw_layer(img, draw_stalker_js)
            for cx, cy in [(292, 285), (476, 285)]:
                img = Image.alpha_composite(img, radial_glow((S, S), (cx, cy), 62, (239, 68, 68), 255, 14))
                img = draw_layer(img, lambda d, _l, px=cx, py=cy: d.ellipse((px - 10, py - 10, px + 10, py + 10), fill=(255, 245, 245, 255)))

        elif kind == "watcher":
            def draw_watcher_js(d, _layer):
                # Layered tattered spectral veil + hollow abyssal face
                d.polygon([(60, 768), (175, 130), (384, 54), (593, 130), (708, 768)], fill=(14, 5, 26, 255))
                d.polygon([(125, 768), (205, 170), (384, 92), (563, 170), (643, 768)], fill=(28, 9, 52, 210))
                d.ellipse((230, 168, 538, 535), fill=(4, 2, 9, 255))
                # Gaunt folds
                for ox in (-92, -46, 46, 92):
                    d.line([(384 + ox, 150), (384 + ox * 1.4, 768)], fill=(76, 29, 149, 105), width=8)
                # Screaming elongated void mouth
                d.ellipse((340, 405, 428, 545), fill=(1, 1, 3, 255), outline=(88, 28, 135, 140), width=4)

            img = draw_layer(img, draw_watcher_js)
            eyes = [(268, 298, 20), (332, 246, 25), (384, 300, 34), (436, 246, 25), (500, 298, 20)]
            for ex, ey, er in eyes:
                img = Image.alpha_composite(img, radial_glow((S, S), (ex, ey), er * 2.1, (253, 224, 71), 255, 10))
                img = Image.alpha_composite(img, radial_glow((S, S), (ex - 6, ey), er * 1.4, (192, 132, 252), 180, 7))
                img = draw_layer(img, lambda d, _l, px=ex, py=ey, r=er: (
                    d.ellipse((px - r * 0.45, py - r * 0.45, px + r * 0.45, py + r * 0.45), fill=(255, 252, 235, 255)),
                    d.ellipse((px - 3, py - r * 0.35, px + 3, py + r * 0.35), fill=(10, 4, 18, 255)),
                ))
        else:
            # Husk: deeply shaded fractured porcelain mannequin head + hollow weeping pitch sockets
            def draw_husk_js(d, _layer):
                # Dark neck & shoulders emerging from blackness
                d.polygon([(140, 768), (225, 530), (543, 530), (628, 768)], fill=(18, 24, 34, 255))
                # Sculpted shaded skull-mask
                d.ellipse((194, 112, 574, 622), fill=(165, 174, 186, 255))
                d.ellipse((212, 126, 540, 588), fill=(214, 222, 232, 245))
                d.chord((220, 128, 530, 360), start=190, end=350, fill=(241, 245, 249, 235))
                # Cheek & brow shadows
                d.polygon([(202, 340), (275, 420), (255, 555), (195, 465)], fill=(100, 112, 128, 175))
                d.polygon([(566, 340), (493, 420), (513, 555), (573, 465)], fill=(90, 102, 118, 185))
                # Deep hollow eye sockets + dark tear fractures
                for cx, cy in [(302, 306), (466, 306)]:
                    d.ellipse((cx - 48, cy - 38, cx + 48, cy + 38), fill=(5, 7, 11, 255))
                    d.polygon([(cx - 8, cy + 30), (cx + 6, cy + 30), (cx - 10, cy + 165)], fill=(15, 23, 42, 230))
                # Jagged porcelain fractures across brow & cheek
                d.line([(278, 148), (348, 268), (318, 410), (366, 540)], fill=(15, 23, 42, 245), width=8)
                d.line([(348, 268), (476, 302)], fill=(15, 23, 42, 225), width=6)
                d.line([(348, 268), (384, 170)], fill=(30, 41, 59, 180), width=4)
                # Gaping hollow mouth void
                d.ellipse((330, 446, 438, 576), fill=(4, 5, 8, 255), outline=(71, 85, 105, 190), width=5)

            img = draw_layer(img, draw_husk_js)
            for cx, cy in [(302, 306), (466, 306)]:
                img = Image.alpha_composite(img, radial_glow((S, S), (cx, cy), 22, (239, 68, 68), 230, 6))

        img = add_noise(img, 14, seed=77)
        flatten_dark(img, (3, 2, 4)).save(os.path.join(OUT_DIR, fname), optimize=True)


def bake_icon():
    S = 512
    img = Image.new("RGBA", (S, S), (7, 10, 16, 255))
    img = draw_layer(
        img,
        lambda d, _l: d.rounded_rectangle((18, 18, S - 18, S - 18), radius=92, outline=(245, 158, 11, 145), width=8),
    )
    beam = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(beam, "RGBA").polygon([(105, 405), (460, 85), (460, 355)], fill=(245, 158, 11, 155))
    beam = beam.filter(ImageFilter.GaussianBlur(14))
    img = Image.alpha_composite(img, beam)
    img = Image.alpha_composite(img, radial_glow((S, S), (350, 210), 58, (239, 68, 68), 255, 12))
    img = draw_layer(
        img,
        lambda d, _l: (
            d.ellipse((334, 194, 366, 226), fill=(255, 255, 255, 255)),
            d.ellipse((84, 384, 126, 426), fill=(245, 158, 11, 255)),
            d.ellipse((95, 395, 115, 415), fill=(254, 249, 195, 255)),
        ),
    )
    flatten_dark(img, (7, 10, 16)).save(os.path.join(OUT_DIR, "icon.png"), optimize=True)


def bake_tiles():
    S = 256
    tiles = [
        ("floor_bunker.png", (24, 29, 38), (9, 12, 16), (138, 66, 20), "bunker"),
        ("floor_hospital.png", (18, 32, 40), (7, 15, 20), (38, 130, 175), "hospital"),
        ("floor_subway.png", (20, 22, 33), (7, 8, 13), (79, 82, 185), "subway"),
    ]
    for fname, base, seam, accent, kind in tiles:
        img = Image.new("RGBA", (S, S), (*base, 255))
        img = add_noise(img, 11, seed=hash(fname) & 0xFFFF)

        def draw_floor_details(d, _layer):
            step = 64
            for y in range(0, S, step):
                for x in range(0, S, step):
                    # Dark recessed tile seam + subtle bevel lip
                    d.rectangle((x, y, x + step - 1, y + step - 1), outline=(*seam, 240), width=2)
                    d.line([(x + 2, y + 2), (x + step - 3, y + 2)], fill=(255, 255, 255, 18), width=1)
                    d.line([(x + 2, y + 2), (x + 2, y + step - 3)], fill=(255, 255, 255, 12), width=1)
                    if kind == "bunker":
                        # Muted iron corner bolts (proper low-alpha, NEVER solid white!)
                        for rx, ry in [(x + 6, y + 6), (x + step - 9, y + 6), (x + 6, y + step - 9), (x + step - 9, y + step - 9)]:
                            d.rectangle((rx, ry, rx + 3, ry + 3), fill=(58, 68, 84, 155))
                            d.rectangle((rx + 2, ry + 2, rx + 3, ry + 3), fill=(10, 14, 20, 190))
                        # Dark recessed steel vent grate (charcoal bars, never bright white)
                        if ((x + y) // step) % 3 == 0:
                            d.rectangle((x + 13, y + 13, x + step - 13, y + step - 13), fill=(7, 9, 13, 210), outline=(42, 50, 64, 160), width=1)
                            for gx in range(x + 17, x + step - 15, 7):
                                d.line([(gx, y + 16), (gx, y + step - 16)], fill=(46, 56, 70, 180), width=3)
                                d.line([(gx + 2, y + 16), (gx + 2, y + step - 16)], fill=(4, 6, 9, 210), width=1)
                        elif (x // step + y // step) % 4 == 2:
                            # Subtle rust/oil stain
                            d.ellipse((x + 18, y + 20, x + 48, y + 44), fill=(92, 46, 18, 42))
                    elif kind == "hospital":
                        d.line([(x + 32, y), (x + 32, y + step)], fill=(*seam, 175), width=1)
                        d.line([(x, y + 32), (x + step, y + 32)], fill=(*seam, 175), width=1)
                        if (x // step + y // step) % 3 == 1:
                            d.line([(x + 10, y + 14), (x + 26, y + 28), (x + 36, y + 48)], fill=(8, 16, 22, 160), width=2)
                    else:
                        d.line([(x, y + 32), (x + step, y + 32)], fill=(*seam, 160), width=1)
                        if (x // step + y // step) % 2 == 1:
                            d.ellipse((x + 10, y + 16, x + step - 10, y + step - 12), fill=(14, 74, 110, 52))

        img = draw_layer(img, draw_floor_details)
        img = Image.alpha_composite(img, radial_glow((S, S), (128, 128), 76, accent, 24, 22))
        flatten_dark(img, base).save(os.path.join(OUT_DIR, fname), optimize=True)

    # Wall top cap 256x256
    wt = Image.new("RGBA", (S, S), (22, 28, 38, 255))
    wt = add_noise(wt, 11, seed=313)

    def draw_wall_top(d, _layer):
        for y in range(0, S, 64):
            for x in range(0, S, 64):
                d.rectangle((x, y, x + 63, y + 63), outline=(7, 9, 14, 255), width=3)
                d.rectangle((x + 3, y + 3, x + 60, y + 6), fill=(56, 68, 88, 210))
                d.rectangle((x + 12, y + 13, x + 52, y + 51), fill=(16, 21, 29, 220), outline=(9, 12, 18, 255), width=2)
                for rx, ry in [(x + 7, y + 8), (x + 54, y + 8), (x + 7, y + 54), (x + 54, y + 54)]:
                    d.rectangle((rx, ry, rx + 3, ry + 3), fill=(68, 82, 102, 185))

    wt = draw_layer(wt, draw_wall_top)
    flatten_dark(wt, (16, 20, 28)).save(os.path.join(OUT_DIR, "wall_top.png"), optimize=True)

    # 2.5D Wall front bulkhead 256x64
    wf = Image.new("RGBA", (S, 64), (18, 24, 33, 255))

    def draw_wall_front(d, _layer):
        for y in range(64):
            t = y / 63.0
            col = (int(34 * (1 - t) + 9 * t), int(42 * (1 - t) + 12 * t), int(56 * (1 - t) + 17 * t), 255)
            d.line([(0, y), (S, y)], fill=col)
        for x in range(0, S, 64):
            d.line([(x, 0), (x, 64)], fill=(6, 8, 12, 255), width=3)
            d.rectangle((x + 8, 10, x + 56, 42), fill=(15, 20, 28, 180), outline=(8, 11, 16, 235), width=2)
        d.rectangle((0, 48, S, 54), fill=(217, 119, 6, 82))
        d.rectangle((0, 58, S, 64), fill=(4, 6, 9, 255))

    wf = draw_layer(wf, draw_wall_front)
    wf = add_noise(wf, 9, seed=414)
    flatten_dark(wf, (12, 16, 22)).save(os.path.join(OUT_DIR, "wall_front.png"), optimize=True)


def bake_player_sheet():
    F = 128
    sheet = Image.new("RGBA", (F * 6, F), (0, 0, 0, 0))
    for i in range(6):
        def draw_p(hi, S, idx=i):
            d = ImageDraw.Draw(hi, "RGBA")
            cx = cy = S // 2
            breath = math.sin(idx * math.pi) * 3 if idx < 2 else 0
            stride = [0, 0, 18, 5, -18, -5][idx]
            sway = [0, 0, 5, 0, -5, 0][idx]

            # Boots with sole tread
            d.rounded_rectangle((cx - 10 + stride, cy - 44, cx + 24 + stride, cy - 22), radius=7, fill=(22, 31, 44, 255), outline=(71, 85, 105, 255), width=3)
            d.rounded_rectangle((cx - 10 - stride, cy + 22, cx + 24 - stride, cy + 44), radius=7, fill=(22, 31, 44, 255), outline=(71, 85, 105, 255), width=3)

            # Survival backpack + shaded strap & amber strip
            d.rounded_rectangle((cx - 66, cy - 38 + sway, cx - 22, cy + 38 + sway), radius=11, fill=(24, 34, 49, 255), outline=(92, 108, 132, 255), width=4)
            d.rounded_rectangle((cx - 56, cy - 22 + sway, cx - 42, cy + 22 + sway), radius=4, fill=(245, 158, 11, 255))

            # Shaded jacket torso & armored shoulder pads
            d.ellipse((cx - 36, cy - 50 + sway - breath, cx + 30, cy + 50 + sway + breath), fill=(44, 58, 78, 255), outline=(132, 148, 170, 255), width=4)
            d.ellipse((cx - 28, cy - 42 + sway - breath, cx + 22, cy + 42 + sway + breath), fill=(58, 74, 96, 180))

            # Gloved arms gripping industrial flashlight
            d.line([(cx + 6, cy - 34), (cx + 46, cy - 10)], fill=(34, 46, 64, 255), width=20)
            d.line([(cx + 4, cy + 34), (cx + 52, cy + 14)], fill=(34, 46, 64, 255), width=20)
            d.rounded_rectangle((cx + 38, cy - 3, cx + 84, cy + 19), radius=5, fill=(71, 85, 105, 255), outline=(226, 232, 240, 255), width=3)
            d.rectangle((cx + 76, cy - 5, cx + 90, cy + 21), fill=(254, 240, 138, 255))

            # Hazmat helmet + recessed visor highlight
            d.ellipse((cx - 30, cy - 30 + sway * 0.4, cx + 34, cy + 34 + sway * 0.4), fill=(202, 108, 6, 255), outline=(253, 230, 138, 255), width=4)
            d.chord((cx - 10, cy - 23 + sway * 0.4, cx + 32, cy + 25 + sway * 0.4), start=-55, end=55, fill=(254, 243, 199, 255))

        sheet.paste(supersample_frame(F, draw_p), (i * F, 0))
    sheet.save(os.path.join(OUT_DIR, "player_sheet.png"), optimize=True)


def bake_stalker_sheet():
    F = 128
    sheet = Image.new("RGBA", (F * 6, F), (0, 0, 0, 0))
    for i in range(6):
        def draw_s(hi, S, idx=i):
            d = ImageDraw.Draw(hi, "RGBA")
            cx = cy = S // 2
            chase = idx >= 3
            phase = idx * 1.15
            reach = 20 if chase else 7

            # 6 articulated dark chitin legs with bone-tipped claws
            for leg_i, base_y in enumerate([-36, -24, -12, 12, 24, 36]):
                sign = -1 if leg_i < 3 else 1
                swing = math.sin(phase + leg_i * 1.45) * (20 if chase else 11)
                kx = cx + 6 + (leg_i % 3) * 18 + swing * 0.55
                ky = cy + base_y * 1.45 + sign * 12
                tx = cx + 48 + (leg_i % 3) * 16 + reach + swing
                ty = cy + base_y * 1.12
                d.line([(cx - 10, cy + base_y * 0.48), (kx, ky), (tx, ty)], fill=(38, 7, 10, 255), width=15)
                d.line([(cx - 10, cy + base_y * 0.48), (kx, ky)], fill=(96, 18, 22, 220), width=7)
                d.line([(kx, ky), (tx, ty)], fill=(214, 152, 152, 245), width=5)

            # Dark armored carapace + segmented dorsal spine ridges (no flat pink ovals)
            outer_col = (128, 18, 24, 255) if chase else (78, 14, 18, 255)
            inner_col = (54, 10, 14, 255)
            d.ellipse((cx - 58, cy - 35, cx + 44, cy + 35), fill=outer_col, outline=(220, 74, 74, 235), width=4)
            d.ellipse((cx - 46, cy - 24, cx + 32, cy + 24), fill=inner_col)
            for rx in (-34, -14, 6):
                d.chord((cx + rx - 8, cy - 20, cx + rx + 8, cy + 20), start=110, end=250, fill=(185, 62, 62, 220))
            # Asymmetric jagged mandibles + glowing red optic slits
            jaw_spread = 6 if chase else 2
            d.polygon([(cx + 34, cy - 16), (cx + 72 + reach * 0.3, cy - 8 - jaw_spread), (cx + 46, cy - 2)], fill=(228, 198, 194, 255))
            d.polygon([(cx + 34, cy + 16), (cx + 72 + reach * 0.3, cy + 8 + jaw_spread), (cx + 46, cy + 2)], fill=(228, 198, 194, 255))
            d.ellipse((cx + 22, cy - 12, cx + 32, cy - 5), fill=(254, 202, 202, 255))
            d.ellipse((cx + 22, cy + 5, cx + 32, cy + 12), fill=(254, 202, 202, 255))

        sheet.paste(supersample_frame(F, draw_s), (i * F, 0))
    sheet.save(os.path.join(OUT_DIR, "stalker_sheet.png"), optimize=True)


def bake_watcher_sheet():
    F = 128
    sheet = Image.new("RGBA", (F * 4, F), (0, 0, 0, 0))
    for i in range(4):
        def draw_w(hi, S, idx=i):
            d = ImageDraw.Draw(hi, "RGBA")
            cx = cy = S // 2
            billow = math.sin(idx * math.pi * 0.5) * 11
            reach = idx * 4

            # Layered obsidian-violet tattered shroud
            pts = [
                (cx - 76, cy - 30 + billow),
                (cx - 24, cy - 50),
                (cx + 38, cy - 36),
                (cx + 54, cy),
                (cx + 38, cy + 36),
                (cx - 24, cy + 50),
                (cx - 76, cy + 30 - billow),
                (cx - 50, cy),
            ]
            d.polygon(pts, fill=(40, 6, 72, 240), outline=(147, 51, 234, 220), width=4)
            d.polygon([(cx - 54, cy - 18), (cx + 28, cy - 26), (cx + 40, cy), (cx + 28, cy + 26), (cx - 54, cy + 18)], fill=(22, 4, 42, 220))

            # Gaunt skeletal arms + claws
            d.line([(cx + 12, cy - 34), (cx + 68 + reach, cy - 24), (cx + 90 + reach, cy - 16)], fill=(216, 196, 250, 255), width=8)
            d.line([(cx + 12, cy + 34), (cx + 68 + reach, cy + 24), (cx + 90 + reach, cy + 16)], fill=(216, 196, 250, 255), width=8)

            # Deep void hood + 5 blinking golden eyes
            d.ellipse((cx - 18, cy - 34, cx + 48, cy + 34), fill=(12, 2, 24, 255), outline=(192, 132, 252, 255), width=4)
            eyes = [(cx + 22, cy - 18), (cx + 32, cy - 9), (cx + 37, cy), (cx + 32, cy + 9), (cx + 22, cy + 18)]
            for ei, (ex, ey) in enumerate(eyes):
                if (ei + idx) % 4 == 3:
                    d.line([(ex - 4, ey), (ex + 4, ey)], fill=(253, 224, 71, 210), width=3)
                else:
                    r = 6.5 if ei == 2 else 4.5
                    d.ellipse((ex - r - 2, ey - r - 2, ex + r + 2, ey + r + 2), fill=(250, 204, 21, 95))
                    d.ellipse((ex - r, ey - r, ex + r, ey + r), fill=(254, 240, 138, 255))

        sheet.paste(supersample_frame(F, draw_w), (i * F, 0))
    sheet.save(os.path.join(OUT_DIR, "watcher_sheet.png"), optimize=True)


def bake_husk_sheet():
    F = 128
    sheet = Image.new("RGBA", (F * 4, F), (0, 0, 0, 0))
    for i in range(4):
        def draw_h(hi, S, idx=i):
            d = ImageDraw.Draw(hi, "RGBA")
            cx = cy = S // 2
            tilt = [0, -11, 13, -7][idx]
            lunge = 0 if idx == 0 else 16

            # Shaded mannequin arms (rigid when frozen, clawing when active)
            arm_col = (182, 194, 208, 255) if idx == 0 else (226, 232, 240, 255)
            d.line([(cx - 4, cy - 42), (cx + 42 + lunge, cy - 38), (cx + 78 + lunge, cy - 18)], fill=arm_col, width=18)
            d.line([(cx - 4, cy + 42), (cx + 42 + lunge, cy + 38), (cx + 78 + lunge, cy + 18)], fill=arm_col, width=18)

            # Shoulders & porcelain skull-mask with shaded rim
            d.ellipse((cx - 42, cy - 54, cx + 28, cy + 54), fill=(148, 163, 184, 255), outline=(51, 65, 85, 255), width=4)
            d.ellipse((cx - 24, cy - 34 + tilt, cx + 44, cy + 34 + tilt), fill=(235, 240, 246, 255), outline=(51, 65, 85, 255), width=4)
            d.chord((cx - 20, cy - 30 + tilt, cx + 40, cy + 30 + tilt), start=120, end=260, fill=(176, 188, 204, 150))

            # Fractures & hollow crimson/void eyes
            d.line([(cx - 8, cy - 22 + tilt), (cx + 12, cy - 2 + tilt), (cx - 2, cy + 22 + tilt)], fill=(15, 23, 42, 255), width=4)
            eye_col = (15, 23, 42, 255) if idx == 0 else (220, 38, 38, 255)
            d.ellipse((cx + 18, cy - 19 + tilt, cx + 34, cy - 5 + tilt), fill=(15, 23, 42, 255))
            d.ellipse((cx + 18, cy + 5 + tilt, cx + 34, cy + 19 + tilt), fill=(15, 23, 42, 255))
            if idx > 0:
                d.ellipse((cx + 22, cy - 15 + tilt, cx + 31, cy - 8 + tilt), fill=eye_col)
                d.ellipse((cx + 22, cy + 8 + tilt, cx + 31, cy + 15 + tilt), fill=eye_col)

        sheet.paste(supersample_frame(F, draw_h), (i * F, 0))
    sheet.save(os.path.join(OUT_DIR, "husk_sheet.png"), optimize=True)


def bake_props_and_fx():
    F = 128
    # props_sheet.png:
    # [0] Locker, [1] Blast Door, [2] Breaker, [3] Crate,
    # [4] Broken Glass, [5] Water Puddle, [6] Steam Vent, [7] Dead Monitor, [8] Blood Smear
    props = Image.new("RGBA", (F * 9, F), (0, 0, 0, 0))

    def draw_locker(hi, S):
        d = ImageDraw.Draw(hi, "RGBA")
        d.rounded_rectangle((46, 32, 210, 224), radius=10, fill=(46, 58, 78, 255), outline=(128, 144, 168, 255), width=5)
        d.rectangle((66, 54, 190, 202), fill=(26, 36, 52, 255), outline=(12, 18, 28, 255), width=4)
        for y in (80, 100, 120):
            d.rectangle((82, y, 174, y + 8), fill=(8, 12, 18, 255))
        d.rectangle((166, 146, 182, 176), fill=(245, 158, 11, 255))

    def draw_door(hi, S):
        d = ImageDraw.Draw(hi, "RGBA")
        d.rounded_rectangle((6, 94, 250, 162), radius=6, fill=(58, 70, 88, 255), outline=(182, 196, 214, 255), width=4)
        d.rectangle((20, 106, 236, 150), fill=(26, 35, 48, 255))
        for x in range(34, 224, 44):
            d.polygon([(x, 106), (x + 18, 106), (x + 6, 150), (x - 12, 150)], fill=(217, 119, 6, 145))

    def draw_breaker(hi, S):
        d = ImageDraw.Draw(hi, "RGBA")
        d.rounded_rectangle((46, 46, 210, 210), radius=12, fill=(28, 38, 54, 255), outline=(234, 88, 12, 255), width=6)
        d.rectangle((72, 72, 184, 148), fill=(12, 18, 28, 255), outline=(68, 82, 102, 255), width=3)
        d.ellipse((108, 90, 148, 130), fill=(245, 158, 11, 255))
        d.rectangle((88, 164, 168, 188), fill=(220, 38, 38, 255))

    def draw_crate(hi, S):
        d = ImageDraw.Draw(hi, "RGBA")
        d.rounded_rectangle((44, 44, 212, 212), radius=10, fill=(64, 58, 52, 255), outline=(112, 104, 96, 255), width=5)
        d.line([(56, 56), (200, 200)], fill=(38, 34, 30, 255), width=12)
        d.line([(200, 56), (56, 200)], fill=(38, 34, 30, 255), width=12)
        d.rectangle((66, 66, 190, 190), outline=(26, 22, 20, 255), width=5)

    def draw_glass(hi, S):
        d = ImageDraw.Draw(hi, "RGBA")
        cx = cy = S // 2
        rng = random.Random(19)
        for k in range(14):
            a = (math.pi * 2 * k) / 14 + rng.uniform(-0.2, 0.2)
            rad = rng.uniform(14, 72)
            px = cx + math.cos(a) * rad
            py = cy + math.sin(a) * rad
            sz = rng.uniform(10, 22)
            ang = rng.uniform(0, math.pi * 2)
            pts = [
                (px + math.cos(ang) * sz, py + math.sin(ang) * sz),
                (px + math.cos(ang + 2.1) * sz * 0.65, py + math.sin(ang + 2.1) * sz * 0.65),
                (px + math.cos(ang + 4.0) * sz * 0.85, py + math.sin(ang + 4.0) * sz * 0.85),
            ]
            d.polygon(pts, fill=(186, 230, 253, 125), outline=(224, 242, 254, 205), width=2)

    def draw_water(hi, S):
        d = ImageDraw.Draw(hi, "RGBA")
        d.ellipse((34, 62, 222, 196), fill=(12, 74, 110, 145), outline=(56, 189, 248, 125), width=3)
        d.ellipse((62, 82, 188, 166), fill=(14, 116, 144, 120))
        d.arc((74, 88, 164, 142), start=200, end=320, fill=(186, 230, 253, 145), width=4)

    def draw_vent(hi, S):
        d = ImageDraw.Draw(hi, "RGBA")
        d.rounded_rectangle((46, 46, 210, 210), radius=8, fill=(18, 24, 34, 255), outline=(71, 85, 105, 255), width=6)
        d.rectangle((64, 64, 192, 192), fill=(7, 9, 13, 255))
        for y in range(74, 190, 18):
            d.line([(68, y), (188, y)], fill=(51, 65, 85, 255), width=7)

    def draw_monitor(hi, S):
        d = ImageDraw.Draw(hi, "RGBA")
        d.rounded_rectangle((46, 62, 210, 194), radius=10, fill=(24, 32, 46, 255), outline=(71, 85, 105, 255), width=5)
        d.rectangle((62, 78, 194, 178), fill=(8, 16, 24, 255))
        d.line([(72, 118), (112, 118), (128, 96), (144, 142), (160, 118), (184, 118)], fill=(56, 189, 248, 220), width=4)
        d.line([(134, 78), (162, 122), (148, 168)], fill=(148, 163, 184, 140), width=3)

    def draw_blood(hi, S):
        d = ImageDraw.Draw(hi, "RGBA")
        d.ellipse((36, 78, 176, 178), fill=(95, 14, 18, 200))
        d.polygon([(126, 110), (228, 96), (218, 132), (140, 150)], fill=(82, 12, 16, 175))
        d.ellipse((62, 98, 144, 154), fill=(127, 29, 29, 190))

    prop_fns = [
        draw_locker,
        draw_door,
        draw_breaker,
        draw_crate,
        draw_glass,
        draw_water,
        draw_vent,
        draw_monitor,
        draw_blood,
    ]
    for idx, fn in enumerate(prop_fns):
        props.paste(supersample_frame(F, fn), (idx * F, 0))
    props.save(os.path.join(OUT_DIR, "props_sheet.png"), optimize=True)

    # items_sheet.png: [0] Data Drive, [1] Fusion Cell, [2] Reactor Core, [3] Prototype Core, [4] Battery Pack
    items = Image.new("RGBA", (F * 5, F), (0, 0, 0, 0))

    def draw_drive(hi, S):
        d = ImageDraw.Draw(hi, "RGBA")
        d.rounded_rectangle((48, 66, 208, 190), radius=10, fill=(15, 23, 42, 255), outline=(56, 189, 248, 255), width=6)
        d.rectangle((66, 86, 152, 170), fill=(30, 41, 59, 255))
        d.rectangle((164, 90, 192, 116), fill=(56, 189, 248, 255))
        d.rectangle((164, 140, 192, 166), fill=(14, 165, 233, 210))

    def draw_fusion(hi, S):
        d = ImageDraw.Draw(hi, "RGBA")
        d.ellipse((52, 52, 204, 204), fill=(30, 41, 59, 255), outline=(245, 158, 11, 255), width=7)
        d.ellipse((78, 78, 178, 178), fill=(180, 83, 9, 230), outline=(253, 224, 71, 220), width=4)
        d.ellipse((100, 100, 156, 156), fill=(254, 240, 138, 255))

    def draw_reactor(hi, S):
        d = ImageDraw.Draw(hi, "RGBA")
        pts = []
        for k in range(8):
            a = (math.pi * 2 * k) / 8
            pts.append((128 + math.cos(a) * 82, 128 + math.sin(a) * 82))
        d.polygon(pts, fill=(38, 14, 22, 255), outline=(251, 113, 133, 255), width=7)
        d.ellipse((80, 80, 176, 176), fill=(159, 18, 57, 235), outline=(253, 224, 71, 230), width=4)
        d.ellipse((104, 104, 152, 152), fill=(255, 241, 242, 255))

    def draw_proto(hi, S):
        d = ImageDraw.Draw(hi, "RGBA")
        d.ellipse((42, 42, 214, 214), fill=(32, 8, 28, 255), outline=(244, 63, 94, 255), width=8)
        d.ellipse((68, 68, 188, 188), fill=(190, 18, 60, 235), outline=(244, 114, 182, 255), width=5)
        d.ellipse((98, 98, 158, 158), fill=(255, 245, 248, 255))

    def draw_battery(hi, S):
        d = ImageDraw.Draw(hi, "RGBA")
        d.rounded_rectangle((46, 68, 198, 188), radius=10, fill=(20, 83, 45, 255), outline=(74, 222, 128, 255), width=6)
        d.rectangle((198, 96, 220, 160), fill=(187, 247, 208, 255))
        d.rectangle((72, 92, 172, 164), fill=(22, 101, 52, 255))
        d.rectangle((108, 100, 136, 156), fill=(134, 239, 172, 235))
        d.rectangle((94, 116, 150, 140), fill=(134, 239, 172, 235))

    for idx, fn in enumerate([draw_drive, draw_fusion, draw_reactor, draw_proto, draw_battery]):
        items.paste(supersample_frame(F, fn), (idx * F, 0))
    items.save(os.path.join(OUT_DIR, "items_sheet.png"), optimize=True)

    # fx_sheet.png: 4 animated flare/spark frames
    fx = Image.new("RGBA", (F * 4, F), (0, 0, 0, 0))
    for i in range(4):
        def draw_fx(hi, S, idx=i):
            d = ImageDraw.Draw(hi, "RGBA")
            cx = cy = S // 2
            r = 26 + (idx % 2) * 8
            d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(251, 146, 60, 190))
            d.ellipse((cx - 12, cy - 12, cx + 12, cy + 12), fill=(254, 240, 138, 255))
            for k in range(6):
                a = (math.pi * 2 * k) / 6 + idx * 0.55
                d.line([(cx + math.cos(a) * 18, cy + math.sin(a) * 18), (cx + math.cos(a) * 54, cy + math.sin(a) * 54)], fill=(253, 224, 71, 220), width=5)

        fx.paste(supersample_frame(F, draw_fx), (i * F, 0))
    fx.save(os.path.join(OUT_DIR, "fx_sheet.png"), optimize=True)


if __name__ == "__main__":
    import subprocess
    import sys

    tools_dir = os.path.dirname(__file__)
    for script in [
        "render_tiles_pbr.py",
        "render_human_25d.py",
        "render_monsters_25d.py",
        "render_world_3d.py",
        "render_cinematics_3d.py",
    ]:
        full = os.path.join(tools_dir, script)
        if os.path.exists(full):
            subprocess.run([sys.executable, full], check=True)
    print("BAKED_ALL_3D_25D_PNGS_OK")
