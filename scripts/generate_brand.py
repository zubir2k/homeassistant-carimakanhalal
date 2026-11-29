"""Generate official Home Assistant brand PNG assets for CariMakanHalal."""
from __future__ import annotations

import math
from pathlib import Path
import cairo

ROOT_DIR = Path(__file__).resolve().parent.parent
BRAND_DIR = ROOT_DIR / "custom_components" / "carimakanhalal" / "brand"

AMBER_RGB = (230 / 255, 176 / 255, 75 / 255)   # #E6B04B
TEAL_RGB = (48 / 255, 68 / 255, 76 / 255)      # #30444C
DARK_RGB = (24 / 255, 34 / 255, 38 / 255)      # #182226
WHITE_RGB = (1.0, 1.0, 1.0)


def draw_squircle(ctx: cairo.Context, x: float, y: float, w: float, h: float, r: float) -> None:
    """Draw a smooth rounded rectangle."""
    ctx.new_sub_path()
    ctx.arc(x + w - r, y + r, r, -math.pi / 2, 0)
    ctx.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    ctx.arc(x + r, y + h - r, r, math.pi / 2, math.pi)
    ctx.arc(x + r, y + r, r, math.pi, 3 * math.pi / 2)
    ctx.close_path()


def draw_cmh_mark(ctx: cairo.Context, color: tuple[float, float, float]) -> None:
    """Draw the CariMakanHalal C-dot mark in 256x256 coordinate space."""
    ctx.save()
    ctx.translate(15, 0)
    ctx.set_source_rgb(*color)

    cx, cy = 128.0, 128.0
    r_outer = 104.0
    r_inner = 54.0
    # Opening on the right: +/- 49.1 degrees
    angle = math.radians(49.1)

    ctx.new_sub_path()
    ctx.arc(cx, cy, r_outer, angle, 2 * math.pi - angle)
    ctx.arc_negative(cx, cy, r_inner, 2 * math.pi - angle, angle)
    ctx.close_path()
    ctx.fill()

    ctx.new_sub_path()
    ctx.arc(168.0, 128.0, 28.0, 0, 2 * math.pi)
    ctx.fill()
    ctx.restore()


def generate_icon(path: Path, size: int, bg_rgb: tuple[float, float, float]) -> None:
    """Generate square icon PNG."""
    surface = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size)
    ctx = cairo.Context(surface)

    scale = size / 512.0
    ctx.save()
    ctx.scale(scale, scale)

    # Background squircle
    draw_squircle(ctx, 24, 24, 464, 464, 108)
    ctx.set_source_rgb(*bg_rgb)
    ctx.fill()

    # Centered C-dot mark (256 -> 340px inside 512x512)
    ctx.save()
    ctx.translate(86, 86)
    ctx.scale(340.0 / 256.0, 340.0 / 256.0)
    draw_cmh_mark(ctx, AMBER_RGB)
    ctx.restore()

    ctx.restore()
    surface.write_to_png(str(path))


def generate_logo(path: Path, height: int, text_rgb: tuple[float, float, float]) -> None:
    """Generate horizontal logo PNG (emblem + wordmark)."""
    width = int(height * 4.35)
    surface = cairo.ImageSurface(cairo.FORMAT_ARGB32, width, height)
    ctx = cairo.Context(surface)

    scale = height / 256.0
    ctx.save()
    ctx.scale(scale, scale)

    # Mark on left
    ctx.save()
    ctx.translate(16, 28)
    ctx.scale(200.0 / 256.0, 200.0 / 256.0)
    draw_cmh_mark(ctx, AMBER_RGB)
    ctx.restore()

    # Wordmark "CariMakanHalal"
    ctx.select_font_face("Segoe UI", cairo.FONT_SLANT_NORMAL, cairo.FONT_WEIGHT_BOLD)
    ctx.set_font_size(106.0)
    ctx.set_source_rgb(*text_rgb)
    extents = ctx.text_extents("CariMakanHalal")
    text_y = 128.0 - (extents.y_bearing + extents.height / 2.0)
    ctx.move_to(244.0, text_y)
    ctx.show_text("CariMakanHalal")

    ctx.restore()
    surface.write_to_png(str(path))


def main() -> None:
    BRAND_DIR.mkdir(parents=True, exist_ok=True)
    generate_icon(BRAND_DIR / "icon.png", 256, TEAL_RGB)
    generate_icon(BRAND_DIR / "icon@2x.png", 512, TEAL_RGB)
    generate_icon(BRAND_DIR / "dark_icon.png", 256, DARK_RGB)
    generate_icon(BRAND_DIR / "dark_icon@2x.png", 512, DARK_RGB)

    generate_logo(BRAND_DIR / "logo.png", 128, TEAL_RGB)
    generate_logo(BRAND_DIR / "logo@2x.png", 256, TEAL_RGB)
    generate_logo(BRAND_DIR / "dark_logo.png", 128, WHITE_RGB)
    generate_logo(BRAND_DIR / "dark_logo@2x.png", 256, WHITE_RGB)
    print(f"Generated 8 brand PNGs in {BRAND_DIR}")


if __name__ == "__main__":
    main()
