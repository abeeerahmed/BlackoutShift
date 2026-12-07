"""True 3D Height-Field Normal-Mapped PBR Texture Generator for BLACKOUT SHIFT.

Generates seamless 256x256 floor & wall-top textures and 256x64 2.5D wall front faces:
  - assets/floor_bunker.png
  - assets/floor_hospital.png
  - assets/floor_subway.png
  - assets/wall_top.png
  - assets/wall_front.png
"""

import os
import time
import numpy as np
from PIL import Image

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "assets")
os.makedirs(OUT_DIR, exist_ok=True)


def fbm2d(w: int, h: int, seed: int = 1) -> np.ndarray:
    """Periodic multi-octave value noise for seamless 2D tiling."""
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 0.55
    for freq in (4, 8, 16, 32, 64):
        grid_h = max(2, freq)
        grid_w = max(2, int(freq * w / max(1, h)))
        g = rng.random((grid_h, grid_w), dtype=np.float32)
        im = Image.fromarray((g * 255.0).astype(np.uint8), "L").resize(
            (w, h), Image.Resampling.BICUBIC
        )
        acc += (np.asarray(im, dtype=np.float32) / 255.0 - 0.5) * amp
        amp *= 0.52
    return acc


def pbr_shade(
    height: np.ndarray,
    albedo: np.ndarray,
    roughness: np.ndarray,
    metallic: np.ndarray,
    ao: np.ndarray,
    bump_strength: float = 3.2,
    wrap_z: bool = True,
) -> Image.Image:
    """Shade 2D height + PBR material maps into lit 3D-relief RGB image."""
    if wrap_z:
        dh_dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5
        dh_dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5
    else:
        dh_dy, dh_dx = np.gradient(height)

    nx = -dh_dx * bump_strength
    ny = -dh_dy * bump_strength
    nz = np.ones_like(height, dtype=np.float32)
    nlen = np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    nx /= nlen
    ny /= nlen
    nz /= nlen

    # Key light from top-left-front + cool rim fill from bottom-right
    lx, ly, lz = -0.45, -0.58, 0.68
    llen = math_norm = np.sqrt(lx * lx + ly * ly + lz * lz)
    lx, ly, lz = lx / llen, ly / llen, lz / llen

    rx, ry, rz = 0.52, 0.45, 0.72
    rlen = np.sqrt(rx * rx + ry * ry + rz * rz)
    rx, ry, rz = rx / rlen, ry / rlen, rz / rlen

    ndotl = np.clip(nx * lx + ny * ly + nz * lz, 0.0, 1.0)
    wrap_k = np.clip((nx * lx + ny * ly + nz * lz + 0.32) / 1.32, 0.0, 1.0)
    wrap_r = np.clip((nx * rx + ny * ry + nz * rz + 0.2) / 1.2, 0.0, 1.0)

    # View direction (0, 0, 1) -> Halfway H = normalize((lx, ly, lz+1))
    hx, hy, hz = lx, ly, lz + 1.0
    hlen = np.sqrt(hx * hx + hy * hy + hz * hz)
    hx, hy, hz = hx / hlen, hy / hlen, hz / hlen
    ndoth = np.clip(nx * hx + ny * hy + nz * hz, 0.0, 1.0)

    shininess = np.clip(6.0 + (1.0 - roughness) * 68.0, 4.0, 84.0)
    spec = (ndoth ** shininess) * (0.14 + 0.52 * metallic) * (1.0 - roughness * 0.75) * (ndotl > 0.01)

    diff = albedo * (1.0 - 0.55 * metallic)[..., None]
    lit = np.zeros_like(albedo)
    lit[..., 0] = diff[..., 0] * (0.24 * ao + wrap_k * 0.78 + wrap_r * 0.14) + spec * (0.5 + 0.5 * albedo[..., 0]) * 0.45
    lit[..., 1] = diff[..., 1] * (0.24 * ao + wrap_k * 0.76 + wrap_r * 0.18) + spec * (0.5 + 0.5 * albedo[..., 1]) * 0.43
    lit[..., 2] = diff[..., 2] * (0.26 * ao + wrap_k * 0.74 + wrap_r * 0.24) + spec * (0.5 + 0.5 * albedo[..., 2]) * 0.42

    lit = np.clip(lit * ao[..., None], 0.0, 1.0)
    return Image.fromarray((lit * 255.0).astype(np.uint8), "RGB")


def build_bunker_floor():
    S = 256
    noise = fbm2d(S, S, 101)
    fine = fbm2d(S, S, 202)
    height = 0.52 + noise * 0.16 + fine * 0.05
    albedo = np.zeros((S, S, 3), dtype=np.float32)
    albedo[..., 0] = 0.11 + fine * 0.025
    albedo[..., 1] = 0.13 + fine * 0.025
    albedo[..., 2] = 0.16 + fine * 0.03
    roughness = np.clip(0.62 + noise * 0.22, 0.2, 0.95)
    metallic = np.full((S, S), 0.58, dtype=np.float32)
    ao = np.ones((S, S), dtype=np.float32)

    step = 64
    yy, xx = np.mgrid[0:S, 0:S]
    lx = xx % step
    ly = yy % step
    tx = xx // step
    ty = yy // step

    # Beveled plate seam grooves
    seam = (lx < 2) | (lx >= step - 1) | (ly < 2) | (ly >= step - 1)
    height[seam] -= 0.26
    ao[seam] *= 0.45

    bevel = ((lx == 2) | (ly == 2)) & (~seam)
    height[bevel] += 0.06

    # Subtle diamond-tread bumps inside standard deck plates
    tread = (((lx + ly) % 10 < 2) | ((lx - ly) % 10 < 2)) & (lx > 7) & (lx < step - 7) & (ly > 7) & (ly < step - 7)
    height[tread] += 0.032

    # Corner hex rivets (dark steel)
    riv = (
        ((lx - 7) ** 2 + (ly - 7) ** 2 <= 4.5)
        | ((lx - (step - 8)) ** 2 + (ly - 7) ** 2 <= 4.5)
        | ((lx - 7) ** 2 + (ly - (step - 8)) ** 2 <= 4.5)
        | ((lx - (step - 8)) ** 2 + (ly - (step - 8)) ** 2 <= 4.5)
    )
    height[riv] += 0.12
    albedo[riv] = (0.20, 0.23, 0.28)
    metallic[riv] = 0.85
    roughness[riv] = 0.35

    # Recessed cast-iron drainage grates on select tiles (deep dark pit + steel slats)
    grate_tile = ((tx + ty) % 3 == 0)
    grate_box = grate_tile & (lx >= 13) & (lx <= step - 13) & (ly >= 13) & (ly <= step - 13)
    slat = grate_box & (((lx - 15) % 8) < 3) & (ly >= 15) & (ly <= step - 15)
    pit = grate_box & (~slat)
    height[pit] -= 0.38
    ao[pit] *= 0.24
    albedo[pit] = (0.025, 0.03, 0.04)
    height[slat] -= 0.05
    albedo[slat] = (0.14, 0.16, 0.20)
    metallic[slat] = 0.80
    roughness[slat] = 0.38

    # Rust & oil stains
    rust_mask = np.clip((noise - 0.10) * 3.8, 0.0, 0.75)
    albedo[..., 0] = albedo[..., 0] * (1.0 - rust_mask) + 0.26 * rust_mask
    albedo[..., 1] = albedo[..., 1] * (1.0 - rust_mask) + 0.12 * rust_mask
    albedo[..., 2] = albedo[..., 2] * (1.0 - rust_mask) + 0.07 * rust_mask
    roughness = np.clip(roughness + rust_mask * 0.25, 0.2, 0.96)

    pbr_shade(height, albedo, roughness, metallic, ao, bump_strength=3.6).save(
        os.path.join(OUT_DIR, "floor_bunker.png"), optimize=True
    )


def build_hospital_floor():
    S = 256
    noise = fbm2d(S, S, 303)
    fine = fbm2d(S, S, 404)
    height = 0.55 + noise * 0.10 + fine * 0.04
    albedo = np.zeros((S, S, 3), dtype=np.float32)
    albedo[..., 0] = 0.08 + fine * 0.02
    albedo[..., 1] = 0.15 + fine * 0.025
    albedo[..., 2] = 0.18 + fine * 0.03
    roughness = np.clip(0.32 + noise * 0.28, 0.14, 0.85)
    metallic = np.full((S, S), 0.08, dtype=np.float32)
    ao = np.ones((S, S), dtype=np.float32)

    yy, xx = np.mgrid[0:S, 0:S]
    lx32 = xx % 32
    ly32 = yy % 32
    lx64 = xx % 64
    ly64 = yy % 64

    grout_major = (lx64 < 2) | (ly64 < 2)
    grout_minor = ((lx32 == 0) | (ly32 == 0)) & (~grout_major)
    height[grout_major] -= 0.22
    ao[grout_major] *= 0.42
    height[grout_minor] -= 0.12
    ao[grout_minor] *= 0.65

    # Damp puddle specular sheen
    wet = np.clip((0.06 - noise) * 4.5, 0.0, 1.0)
    roughness = np.clip(roughness * (1.0 - wet * 0.72), 0.10, 0.9)
    albedo[..., 1] += wet * 0.02
    albedo[..., 2] += wet * 0.035

    # Grime patches
    grime = np.clip((noise - 0.12) * 3.5, 0.0, 0.7)
    albedo *= (1.0 - grime[..., None] * 0.45)

    pbr_shade(height, albedo, roughness, metallic, ao, bump_strength=3.0).save(
        os.path.join(OUT_DIR, "floor_hospital.png"), optimize=True
    )


def build_subway_floor():
    S = 256
    noise = fbm2d(S, S, 505)
    fine = fbm2d(S, S, 606)
    height = 0.52 + noise * 0.18 + fine * 0.06
    albedo = np.zeros((S, S, 3), dtype=np.float32)
    albedo[..., 0] = 0.085 + fine * 0.025
    albedo[..., 1] = 0.095 + fine * 0.025
    albedo[..., 2] = 0.14 + fine * 0.03
    roughness = np.clip(0.55 + noise * 0.25, 0.14, 0.92)
    metallic = np.full((S, S), 0.16, dtype=np.float32)
    ao = np.ones((S, S), dtype=np.float32)

    yy, xx = np.mgrid[0:S, 0:S]
    lx = xx % 64
    ly = yy % 64
    seam = (lx < 2) | (ly < 2)
    height[seam] -= 0.24
    ao[seam] *= 0.45

    # Wet concrete standing sheen
    wet = np.clip((0.04 - noise) * 5.0, 0.0, 1.0)
    roughness = np.clip(roughness * (1.0 - wet * 0.8), 0.09, 0.92)
    albedo[..., 0] *= (1.0 - wet * 0.2)
    albedo[..., 2] += wet * 0.04

    pbr_shade(height, albedo, roughness, metallic, ao, bump_strength=3.4).save(
        os.path.join(OUT_DIR, "floor_subway.png"), optimize=True
    )


def build_wall_top():
    S = 256
    noise = fbm2d(S, S, 707)
    fine = fbm2d(S, S, 808)
    height = 0.55 + noise * 0.14 + fine * 0.05
    albedo = np.zeros((S, S, 3), dtype=np.float32)
    albedo[..., 0] = 0.10 + fine * 0.02
    albedo[..., 1] = 0.13 + fine * 0.02
    albedo[..., 2] = 0.17 + fine * 0.025
    roughness = np.clip(0.54 + noise * 0.2, 0.25, 0.9)
    metallic = np.full((S, S), 0.55, dtype=np.float32)
    ao = np.ones((S, S), dtype=np.float32)

    yy, xx = np.mgrid[0:S, 0:S]
    lx = xx % 64
    ly = yy % 64
    outer = (lx < 2) | (lx >= 62) | (ly < 2) | (ly >= 62)
    rim = (lx >= 3) & (lx <= 60) & (ly >= 3) & (ly <= 60) & ((lx < 6) | (ly < 6))
    recess = (lx >= 13) & (lx <= 50) & (ly >= 13) & (ly <= 50)

    height[outer] -= 0.28
    ao[outer] *= 0.35
    height[rim] += 0.08
    height[recess] -= 0.14
    ao[recess] *= 0.72
    albedo[recess] *= 0.84

    pbr_shade(height, albedo, roughness, metallic, ao, bump_strength=4.0).save(
        os.path.join(OUT_DIR, "wall_top.png"), optimize=True
    )


def build_wall_front():
    W, H = 256, 64
    noise = fbm2d(W, H, 909)
    fine = fbm2d(W, H, 959)
    yy, xx = np.mgrid[0:H, 0:W]
    lx = xx % 64
    t = yy.astype(np.float32) / (H - 1)

    height = 0.52 + noise * 0.12 + fine * 0.04 - t * 0.12
    albedo = np.zeros((H, W, 3), dtype=np.float32)
    albedo[..., 0] = 0.11 * (1.0 - t * 0.45) + fine * 0.02
    albedo[..., 1] = 0.14 * (1.0 - t * 0.45) + fine * 0.02
    albedo[..., 2] = 0.19 * (1.0 - t * 0.45) + fine * 0.025
    roughness = np.clip(0.48 + noise * 0.2, 0.22, 0.88)
    metallic = np.full((H, W), 0.62, dtype=np.float32)
    ao = np.clip(1.0 - t * 0.48, 0.45, 1.0)

    seam_v = (lx < 2) | (lx >= 62)
    panel = (lx >= 9) & (lx <= 54) & (yy >= 10) & (yy <= 40)
    rib = panel & ((lx == 31) | (lx == 32))
    stripe = (yy >= 48) & (yy <= 53)

    height[seam_v] -= 0.24
    ao[seam_v] *= 0.42
    height[panel] -= 0.12
    ao[panel] *= 0.78
    height[rib] += 0.14
    albedo[stripe] = (0.48, 0.28, 0.04)
    roughness[stripe] = 0.42

    pbr_shade(height, albedo, roughness, metallic, ao, bump_strength=3.8, wrap_z=False).save(
        os.path.join(OUT_DIR, "wall_front.png"), optimize=True
    )


def build_reactor_floor():
    S = 256
    noise = fbm2d(S, S, 1111)
    fine = fbm2d(S, S, 1212)
    height = 0.52 + noise * 0.14 + fine * 0.05
    albedo = np.zeros((S, S, 3), dtype=np.float32)
    albedo[..., 0] = 0.08 + fine * 0.02
    albedo[..., 1] = 0.13 + fine * 0.025
    albedo[..., 2] = 0.12 + fine * 0.02
    roughness = np.clip(0.45 + noise * 0.25, 0.16, 0.90)
    metallic = np.full((S, S), 0.72, dtype=np.float32)
    ao = np.ones((S, S), dtype=np.float32)

    step = 64
    yy, xx = np.mgrid[0:S, 0:S]
    lx = xx % step
    ly = yy % step
    tx = xx // step
    ty = yy // step

    seam = (lx < 2) | (lx >= step - 1) | (ly < 2) | (ly >= step - 1)
    height[seam] -= 0.28
    ao[seam] *= 0.42

    # Coolant trench along select tiles with subtle glowing emerald-cyan sheen
    trench_tile = ((tx + ty) % 3 == 1)
    trench = trench_tile & (lx >= 18) & (lx <= step - 18) & (ly >= 8) & (ly <= step - 8)
    slats = trench & (((ly - 10) % 9) < 3)
    coolant = trench & (~slats)
    height[coolant] -= 0.36
    ao[coolant] *= 0.30
    albedo[coolant] = (0.04, 0.24, 0.18)
    roughness[coolant] = 0.14
    albedo[slats] = (0.14, 0.18, 0.19)
    metallic[slats] = 0.85

    # Corner heavy bolts
    riv = (
        ((lx - 7) ** 2 + (ly - 7) ** 2 <= 4.5)
        | ((lx - (step - 8)) ** 2 + (ly - 7) ** 2 <= 4.5)
        | ((lx - 7) ** 2 + (ly - (step - 8)) ** 2 <= 4.5)
        | ((lx - (step - 8)) ** 2 + (ly - (step - 8)) ** 2 <= 4.5)
    )
    height[riv] += 0.14
    albedo[riv] = (0.20, 0.26, 0.25)

    pbr_shade(height, albedo, roughness, metallic, ao, bump_strength=3.8).save(
        os.path.join(OUT_DIR, "floor_reactor.png"), optimize=True
    )


if __name__ == "__main__":
    t0 = time.time()
    build_bunker_floor()
    build_hospital_floor()
    build_subway_floor()
    build_wall_top()
    build_wall_front()
    build_reactor_floor()
    print(f"PBR_TILES_OK ({time.time() - t0:.2f}s)")
