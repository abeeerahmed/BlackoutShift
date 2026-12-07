"""High-Craft Illustrated 2.5D Icon, Item, Prop & FX Sheet Painter for BLACKOUT SHIFT v3.2.

Generates crisp 3x supersampled (384x384 -> LANCZOS -> 128x128) illustrated icons & world props:
  - assets/items_sheet.png (896x128, 7 frames):
      [0] Data Drive, [1] Fusion/Adrenaline Cell, [2] Reactor Core, [3] Supply/Proto Crate,
      [4] Spare Battery Cell, [5] Security Keycard, [6] Relic Core
  - assets/props_sheet.png (1792x128, 14 frames):
      [0] Locker, [1] Door-H, [2] Breaker, [3] Crate, [4] Glass, [5] Water, [6] Steam Vent,
      [7] CRT Monitor, [8] Blood Pool, [9] Door-V, [10] CCTV Terminal, [11] Shock Trap,
      [12] Motion Sensor, [13] EMP / Electric Arc Core
  - assets/fx_sheet.png (1024x128, 8 frames):
      [0..3] Luminous Tactical Flare, [4..7] Soft Painterly Smoke / Steam Plumes
"""

import math
import os
import random
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "assets")

SS = 384
CELL = 128
INK = (10, 14, 22, 245)


def new_cell():
    img = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    glow = Image.new("RGBA", (SS, SS), (0, 0, 0, 0))
    return img, ImageDraw.Draw(img, "RGBA"), glow, ImageDraw.Draw(glow, "RGBA")


def finish(img, glow, blur=10):
    if blur > 0:
        img = Image.alpha_composite(img, glow.filter(ImageFilter.GaussianBlur(blur)))
    return img.resize((CELL, CELL), Image.Resampling.LANCZOS)


def rrect(draw, box, r, fill, outline=INK, width=7):
    draw.rounded_rectangle(box, radius=r, fill=fill, outline=outline, width=width)


def paint_items_sheet():
    frames = []

    # [0] Data Drive (Sleek tactical SSD with glowing cyan data bars)
    img, d, g, gd = new_cell()
    rrect(d, (62, 108, 322, 276), 24, (36, 46, 62, 255))
    rrect(d, (78, 122, 306, 260), 16, (22, 30, 44, 255), outline=(66, 84, 110, 255), width=4)
    # Brushed steel bevel top highlight
    d.line((92, 126, 292, 126), fill=(120, 148, 184, 190), width=5)
    # Glowing cyan data strip & circuit traces
    rrect(d, (104, 154, 236, 182), 8, (46, 210, 255, 255), outline=(14, 74, 110, 255), width=4)
    gd.rounded_rectangle((96, 144, 244, 192), radius=12, fill=(56, 212, 255, 130))
    for i, x in enumerate((108, 138, 168, 198)):
        d.rectangle((x, 204, x + 20, 234), fill=(52, 68, 90, 255))
    d.ellipse((254, 152, 286, 184), fill=(74, 242, 148, 255))
    gd.ellipse((242, 140, 298, 196), fill=(74, 242, 148, 135))
    # Connector pins
    for y in (148, 178, 208, 238):
        d.rectangle((48, y, 66, y + 14), fill=(218, 182, 72, 255), outline=INK, width=3)
    frames.append(finish(img, g))

    # [1] Fusion Cell / Adrenaline Ampoule (Glowing amber-gold pressurized glass vial)
    img, d, g, gd = new_cell()
    # End caps
    rrect(d, (124, 52, 260, 108), 18, (54, 64, 80, 255))
    rrect(d, (124, 276, 260, 332), 18, (54, 64, 80, 255))
    # Glass chamber
    rrect(d, (134, 100, 250, 284), 22, (38, 24, 10, 240), outline=INK, width=7)
    rrect(d, (148, 114, 236, 270), 14, (248, 172, 28, 255), outline=(255, 224, 120, 255), width=4)
    d.rounded_rectangle((164, 126, 190, 256), radius=10, fill=(255, 244, 190, 220))
    gd.ellipse((116, 104, 268, 280), fill=(248, 172, 28, 145))
    # Protective side bars
    for x in (116, 254):
        rrect(d, (x, 94, x + 16, 290), 6, (92, 104, 124, 255), width=5)
    frames.append(finish(img, g))

    # [2] Reactor Core (Heavy hexagonal titanium housing with radiant crimson-magenta energy core)
    img, d, g, gd = new_cell()
    pts = [(192 + math.cos(i * math.pi / 3 - math.pi / 6) * 136, 192 + math.sin(i * math.pi / 3 - math.pi / 6) * 136) for i in range(6)]
    d.polygon(pts, fill=(44, 50, 64, 255), outline=INK)
    d.line(pts + [pts[0]], fill=INK, width=10)
    inner_pts = [(192 + math.cos(i * math.pi / 3 - math.pi / 6) * 102, 192 + math.sin(i * math.pi / 3 - math.pi / 6) * 102) for i in range(6)]
    d.polygon(inner_pts, fill=(24, 18, 30, 255), outline=(90, 100, 122, 255))
    # Radiant crimson energy sphere
    d.ellipse((120, 120, 264, 264), fill=(224, 34, 96, 255), outline=(255, 130, 172, 255), width=5)
    d.ellipse((146, 146, 238, 238), fill=(255, 118, 168, 255))
    d.ellipse((164, 158, 206, 198), fill=(255, 240, 246, 240))
    gd.ellipse((96, 96, 288, 288), fill=(244, 52, 118, 155))
    frames.append(finish(img, g))

    # [3] Prototype Core / Tactical Supply Crate (Armored military case w/ amber clasps)
    img, d, g, gd = new_cell()
    rrect(d, (54, 96, 330, 294), 22, (48, 58, 74, 255))
    rrect(d, (66, 108, 318, 282), 16, (34, 42, 56, 255), outline=(88, 104, 128, 255), width=4)
    # Center amber hazard stripe & glowing clasp
    d.rectangle((70, 178, 314, 212), fill=(224, 148, 24, 245))
    for sx in range(84, 300, 44):
        d.polygon([(sx, 178), (sx + 20, 178), (sx + 6, 212), (sx - 14, 212)], fill=(28, 32, 40, 245))
    rrect(d, (152, 156, 232, 234), 14, (64, 76, 96, 255), width=6)
    d.ellipse((174, 178, 210, 214), fill=(56, 224, 255, 255))
    gd.ellipse((158, 162, 226, 230), fill=(56, 224, 255, 140))
    # Top carry handle
    rrect(d, (134, 62, 250, 102), 14, (68, 78, 94, 255))
    rrect(d, (154, 78, 230, 96), 6, (10, 14, 22, 0), outline=INK, width=4)
    frames.append(finish(img, g))

    # [4] Spare Battery Cell (Tactical olive/emerald lithium pack w/ glowing green LEDs)
    img, d, g, gd = new_cell()
    # Brass terminals on top
    rrect(d, (112, 54, 160, 96), 8, (224, 186, 68, 255))
    rrect(d, (224, 54, 272, 96), 8, (224, 186, 68, 255))
    # Main battery casing
    rrect(d, (82, 86, 302, 324), 24, (34, 84, 58, 255))
    rrect(d, (98, 104, 286, 306), 16, (22, 54, 40, 255), outline=(64, 144, 98, 255), width=4)
    # 4 bright glowing charge bars
    for i, y in enumerate((132, 172, 212, 252)):
        rrect(d, (124, y, 260, y + 26), 8, (74, 242, 134, 255), outline=(14, 72, 40, 255), width=4)
    gd.rounded_rectangle((112, 122, 272, 286), radius=18, fill=(52, 232, 126, 125))
    frames.append(finish(img, g))

    # [5] Security Keycard (Gold-trimmed high-clearance access card)
    img, d, g, gd = new_cell()
    rrect(d, (54, 104, 330, 282), 22, (236, 188, 52, 255))
    rrect(d, (68, 118, 316, 268), 14, (24, 30, 44, 255), outline=(255, 224, 112, 255), width=5)
    # Crimson clearance bar
    d.rectangle((72, 134, 312, 168), fill=(224, 42, 64, 255))
    # Glowing gold smart chip
    rrect(d, (96, 192, 168, 244), 10, (250, 206, 68, 255), outline=(120, 82, 14, 255), width=4)
    # Access lines
    for y in (198, 218, 238):
        d.rectangle((190, y, 290, y + 10), fill=(148, 168, 196, 220))
    gd.rounded_rectangle((86, 182, 178, 254), radius=14, fill=(250, 206, 68, 125))
    frames.append(finish(img, g))

    # [6] Relic Core (Radiant crystalline cyan-gold artifact in dark gyro rings)
    img, d, g, gd = new_cell()
    # Gyro rings
    d.ellipse((56, 86, 328, 298), outline=(188, 148, 54, 255), width=12)
    d.ellipse((86, 56, 298, 328), outline=(72, 92, 124, 255), width=10)
    # Faceted glowing diamond crystal
    dia = [(192, 68), (274, 192), (192, 316), (110, 192)]
    d.polygon(dia, fill=(46, 212, 255, 255), outline=INK)
    d.line(dia + [dia[0]], fill=INK, width=8)
    d.polygon([(192, 96), (248, 192), (192, 288), (136, 192)], fill=(154, 244, 255, 255))
    d.polygon([(192, 96), (248, 192), (192, 192)], fill=(255, 255, 255, 210))
    gd.ellipse((94, 94, 290, 290), fill=(56, 222, 255, 160))
    frames.append(finish(img, g))

    sheet = Image.new("RGBA", (CELL * len(frames), CELL), (0, 0, 0, 0))
    for i, fr in enumerate(frames):
        sheet.paste(fr, (i * CELL, 0))
    out = os.path.join(OUT_DIR, "items_sheet.png")
    sheet.save(out, optimize=True)
    print(f"ITEMS_HD_OK {out} ({os.path.getsize(out) // 1024} KB)")


def paint_props_sheet():
    frames = []

    # [0] Locker (Steel industrial locker w/ louvered vents & amber handle)
    img, d, g, gd = new_cell()
    rrect(d, (88, 42, 296, 344), 16, (54, 68, 86, 255))
    rrect(d, (106, 60, 278, 326), 10, (38, 48, 62, 255), outline=(88, 108, 134, 255), width=4)
    for y in (84, 108, 132):
        rrect(d, (132, y, 252, y + 14), 5, (14, 18, 26, 255), outline=None, width=0)
    # Amber handle + status LED
    rrect(d, (242, 182, 266, 232), 6, (245, 166, 35, 255), width=4)
    d.ellipse((128, 174, 146, 192), fill=(56, 212, 248, 255))
    gd.ellipse((116, 162, 158, 204), fill=(56, 212, 248, 110))
    frames.append(finish(img, g))

    # [1] Horizontal Blast Door
    img, d, g, gd = new_cell()
    rrect(d, (24, 128, 360, 256), 14, (58, 70, 86, 255))
    d.rectangle((38, 168, 346, 216), fill=(218, 142, 24, 255))
    for sx in range(44, 340, 48):
        d.polygon([(sx, 168), (sx + 22, 168), (sx + 4, 216), (sx - 18, 216)], fill=(26, 30, 38, 255))
    rrect(d, (162, 142, 222, 242), 8, (36, 44, 56, 255), width=5)
    d.ellipse((182, 182, 202, 202), fill=(245, 166, 35, 255))
    frames.append(finish(img, g))

    # [2] Power Breaker Pedestal
    img, d, g, gd = new_cell()
    rrect(d, (96, 62, 288, 326), 18, (54, 62, 76, 255))
    rrect(d, (118, 84, 266, 216), 10, (22, 28, 38, 255), outline=(92, 108, 130, 255), width=4)
    # Red heavy throw lever
    rrect(d, (148, 114, 236, 146), 10, (232, 48, 56, 255), width=5)
    d.ellipse((136, 242, 168, 274), fill=(245, 174, 32, 255))
    d.ellipse((216, 242, 248, 274), fill=(52, 232, 128, 255))
    gd.ellipse((124, 230, 180, 286), fill=(245, 174, 32, 125))
    frames.append(finish(img, g))

    # [3] Supply Crate
    img, d, g, gd = new_cell()
    rrect(d, (66, 82, 318, 304), 18, (108, 82, 54, 255))
    rrect(d, (84, 100, 300, 286), 10, (82, 60, 38, 255), outline=(44, 32, 20, 255), width=5)
    d.line((88, 104, 296, 282), fill=(124, 96, 64, 255), width=16)
    d.line((296, 104, 88, 282), fill=(124, 96, 64, 255), width=16)
    for cx, cy in ((78, 94), (306, 94), (78, 292), (306, 292)):
        d.rectangle((cx - 14, cy - 14, cx + 14, cy + 14), fill=(62, 70, 82, 255), outline=INK, width=4)
    frames.append(finish(img, g))

    # [4] Shattered Glass Shards
    img, d, g, gd = new_cell()
    rng = random.Random(42)
    for _ in range(18):
        cx = rng.uniform(76, 308)
        cy = rng.uniform(76, 308)
        ang = rng.uniform(0, math.tau)
        s = rng.uniform(18, 44)
        pts = [
            (cx + math.cos(ang) * s, cy + math.sin(ang) * s),
            (cx + math.cos(ang + 2.1) * s * 0.6, cy + math.sin(ang + 2.1) * s * 0.6),
            (cx + math.cos(ang + 4.3) * s * 0.75, cy + math.sin(ang + 4.3) * s * 0.75),
        ]
        d.polygon(pts, fill=(186, 232, 252, 210), outline=(240, 252, 255, 240))
    frames.append(finish(img, g, blur=4))

    # [5] Reflective Water Puddle
    img, d, g, gd = new_cell()
    d.ellipse((46, 76, 338, 308), fill=(16, 68, 94, 195), outline=(56, 148, 186, 150), width=5)
    d.ellipse((90, 114, 294, 266), fill=(26, 96, 128, 170))
    d.arc((114, 134, 264, 242), 200, 320, fill=(180, 236, 255, 190), width=6)
    frames.append(finish(img, g, blur=5))

    # [6] Steam Vent Grate
    img, d, g, gd = new_cell()
    rrect(d, (64, 64, 320, 320), 18, (64, 74, 88, 255))
    rrect(d, (84, 84, 300, 300), 10, (16, 22, 30, 255), outline=(92, 106, 126, 255), width=4)
    for y in range(106, 286, 32):
        rrect(d, (96, y, 288, y + 16), 4, (56, 68, 82, 255), outline=INK, width=3)
    gd.ellipse((116, 116, 268, 268), fill=(180, 215, 235, 70))
    frames.append(finish(img, g))

    # [7] Cracked CRT Monitor
    img, d, g, gd = new_cell()
    rrect(d, (68, 76, 316, 274), 22, (56, 64, 78, 255))
    rrect(d, (92, 98, 292, 244), 14, (16, 94, 126, 255), outline=INK, width=6)
    d.line((142, 104, 196, 174, 258, 228), fill=(190, 245, 255, 220), width=5)
    d.line((196, 174, 266, 126), fill=(190, 245, 255, 190), width=4)
    rrect(d, (144, 274, 240, 316), 8, (42, 48, 60, 255))
    gd.rounded_rectangle((88, 94, 296, 248), radius=16, fill=(56, 202, 248, 100))
    frames.append(finish(img, g))

    # [8] Glossy Blood Pool
    img, d, g, gd = new_cell()
    d.ellipse((68, 98, 304, 286), fill=(116, 12, 22, 230))
    d.ellipse((134, 72, 266, 196), fill=(134, 16, 28, 225))
    d.ellipse((248, 230, 318, 294), fill=(110, 10, 20, 220))
    d.arc((118, 122, 232, 212), 200, 310, fill=(224, 96, 112, 130), width=7)
    frames.append(finish(img, g, blur=3))

    # [9] Vertical Blast Door
    img, d, g, gd = new_cell()
    rrect(d, (128, 24, 256, 360), 14, (58, 70, 86, 255))
    d.rectangle((168, 38, 216, 346), fill=(218, 142, 24, 255))
    for sy in range(44, 340, 48):
        d.polygon([(168, sy), (216, sy - 18), (216, sy + 4), (168, sy + 22)], fill=(26, 30, 38, 255))
    rrect(d, (142, 162, 242, 222), 8, (36, 44, 56, 255), width=5)
    d.ellipse((182, 182, 202, 202), fill=(245, 166, 35, 255))
    frames.append(finish(img, g))

    # [10] CCTV Security Terminal
    img, d, g, gd = new_cell()
    rrect(d, (72, 62, 312, 326), 18, (46, 56, 72, 255))
    rrect(d, (94, 84, 290, 218), 12, (12, 34, 48, 255), outline=(56, 189, 248, 255), width=5)
    # Radar circles on screen
    d.ellipse((142, 104, 242, 204), outline=(56, 220, 255, 220), width=4)
    d.line((192, 154, 236, 126), fill=(74, 248, 148, 255), width=6)
    d.ellipse((166, 132, 180, 146), fill=(244, 63, 94, 255))
    # Keyboard deck
    rrect(d, (96, 236, 288, 304), 10, (30, 38, 52, 255), outline=(82, 98, 120, 255), width=4)
    gd.rounded_rectangle((88, 78, 296, 224), radius=14, fill=(56, 202, 248, 120))
    frames.append(finish(img, g))

    # [11] Shock Trap (Spiked military arc-mine w/ glowing amber-cyan coil)
    img, d, g, gd = new_cell()
    d.ellipse((74, 74, 310, 310), fill=(48, 54, 66, 255), outline=INK, width=8)
    for i in range(6):
        a = i * math.pi / 3
        x1, y1 = 192 + math.cos(a) * 90, 192 + math.sin(a) * 90
        x2, y2 = 192 + math.cos(a) * 142, 192 + math.sin(a) * 142
        d.line((x1, y1, x2, y2), fill=INK, width=18)
        d.line((x1, y1, x2, y2), fill=(224, 152, 28, 255), width=10)
    d.ellipse((134, 134, 250, 250), fill=(20, 30, 42, 255), outline=(56, 220, 255, 255), width=6)
    d.ellipse((160, 160, 224, 224), fill=(96, 242, 255, 255))
    gd.ellipse((124, 124, 260, 260), fill=(56, 222, 255, 145))
    frames.append(finish(img, g))

    # [12] Motion Sensor (Tripod radar beacon w/ glowing cyan sweeping dish)
    img, d, g, gd = new_cell()
    # Tripod legs
    for dx in (-74, 0, 74):
        d.line((192, 212, 192 + dx, 328), fill=INK, width=18)
        d.line((192, 212, 192 + dx, 328), fill=(72, 84, 102, 255), width=10)
    # Sensor head & glowing cyan scanner dome
    rrect(d, (132, 124, 252, 232), 26, (44, 54, 70, 255))
    d.ellipse((152, 142, 232, 214), fill=(56, 224, 255, 255), outline=(14, 76, 106, 255), width=5)
    # Radar arcs above
    d.arc((118, 48, 266, 174), 215, 325, fill=(74, 242, 255, 235), width=8)
    d.arc((144, 74, 240, 162), 215, 325, fill=(170, 252, 255, 245), width=7)
    gd.ellipse((130, 100, 254, 224), fill=(56, 222, 255, 145))
    frames.append(finish(img, g))

    # [13] EMP Charge / Electric Arc Coil (Crackling cyan-white high-voltage EMP core)
    img, d, g, gd = new_cell()
    d.ellipse((78, 78, 306, 306), fill=(26, 36, 52, 245), outline=(56, 218, 255, 255), width=9)
    d.ellipse((118, 118, 266, 266), fill=(18, 78, 114, 255), outline=(140, 244, 255, 255), width=6)
    # Crisp lightning bolt core
    bolt = [(208, 104), (148, 198), (194, 198), (176, 282), (242, 180), (196, 180)]
    d.polygon(bolt, fill=(224, 252, 255, 255), outline=(12, 46, 72, 255))
    gd.ellipse((94, 94, 290, 290), fill=(56, 228, 255, 175))
    frames.append(finish(img, g))

    sheet = Image.new("RGBA", (CELL * len(frames), CELL), (0, 0, 0, 0))
    for i, fr in enumerate(frames):
        sheet.paste(fr, (i * CELL, 0))
    out = os.path.join(OUT_DIR, "props_sheet.png")
    sheet.save(out, optimize=True)
    print(f"PROPS_HD_OK {out} ({os.path.getsize(out) // 1024} KB)")


def paint_fx_sheet():
    frames = []
    # [0..3] Crisp glowing tactical burning flare frames
    for i in range(4):
        img, d, g, gd = new_cell()
        pulse = 1.0 + 0.14 * math.sin(i * math.pi * 0.5)
        # Angled crimson flare stick cylinder
        d.line((104, 288, 216, 182), fill=INK, width=42)
        d.line((104, 288, 216, 182), fill=(208, 36, 48, 255), width=28)
        d.line((124, 268, 144, 248), fill=(245, 200, 72, 255), width=28)
        # Blazing star burst at burning tip
        tx, ty = 228, 166
        r_big = 76 * pulse
        for k in range(8):
            a = k * (math.pi / 4.0) + i * 0.25
            L = r_big if k % 2 == 0 else r_big * 0.55
            d.line((tx, ty, tx + math.cos(a) * L, ty + math.sin(a) * L), fill=(255, 166, 48, 235), width=12)
        d.ellipse((tx - 46 * pulse, ty - 46 * pulse, tx + 46 * pulse, ty + 46 * pulse), fill=(255, 92, 36, 245))
        d.ellipse((tx - 28 * pulse, ty - 28 * pulse, tx + 28 * pulse, ty + 28 * pulse), fill=(255, 242, 186, 255))
        gd.ellipse((tx - 110, ty - 110, tx + 110, ty + 110), fill=(255, 118, 42, 185))
        frames.append(finish(img, g, blur=12))

    # [4..7] Soft billowing tactical smoke / steam plumes
    for i in range(4):
        img, d, g, gd = new_cell()
        rng = random.Random(300 + i * 19)
        for p in range(11):
            a = (p / 11.0) * math.tau + i * 0.45
            dist = rng.uniform(14, 78)
            px = 192 + math.cos(a) * dist
            py = 192 + math.sin(a) * dist * 0.85
            r = rng.uniform(46, 82)
            col = (212, 224, 238, rng.randint(52, 92))
            d.ellipse((px - r, py - r, px + r, py + r), fill=col)
        img = img.filter(ImageFilter.GaussianBlur(14))
        frames.append(img.resize((CELL, CELL), Image.Resampling.LANCZOS))

    sheet = Image.new("RGBA", (CELL * len(frames), CELL), (0, 0, 0, 0))
    for i, fr in enumerate(frames):
        sheet.paste(fr, (i * CELL, 0))
    out = os.path.join(OUT_DIR, "fx_sheet.png")
    sheet.save(out, optimize=True)
    print(f"FX_HD_OK {out} ({os.path.getsize(out) // 1024} KB)")


if __name__ == "__main__":
    paint_items_sheet()
    paint_props_sheet()
    paint_fx_sheet()
    print("ALL_ICONS_HD_OK")
