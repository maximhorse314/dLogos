"""Draws the cause-backdrop presets: soft colour fields, 1600x800 (the card window is 2:1).

Each is a base gradient plus a few large blurred blobs and fine grain, with the centre kept
calm because the organization's round logo sits there. Deterministic per palette.
Usage: python3 -I gen.py <out_dir>
"""
import sys
import numpy as np
from PIL import Image

W, H = 1600, 800

PALETTES = [
    # slug, label, base top-left, base bottom-right, blob colours
    ("violet", "Violet", "#2a1f5c", "#826bff", ["#a594ff", "#5b41d6", "#c9bdff"]),
    ("midnight", "Midnight", "#0b1230", "#1f2f6b", ["#3a55b4", "#141c45", "#5a6fd0"]),
    ("ocean", "Ocean", "#06333d", "#0f7c8c", ["#34b3c4", "#0a4f5c", "#7fd6de"]),
    ("forest", "Forest", "#0f2a1c", "#2f6b45", ["#4f9a63", "#173d28", "#8cc59a"]),
    ("sage", "Sage", "#cfdac8", "#8fa98a", ["#b9cbb0", "#6f8a6b", "#e4ecdd"]),
    ("amber", "Amber", "#5a3a08", "#e0a032", ["#ffcc5f", "#a86a12", "#ffe2a3"]),
    ("coral", "Coral", "#6b2418", "#f07a5a", ["#ffb199", "#c24a32", "#ffd3c4"]),
    ("crimson", "Crimson", "#3d0a14", "#a8203a", ["#d94a64", "#6b1224", "#f08a9c"]),
    ("rose", "Rose", "#f4d3dc", "#d97a98", ["#f0a9bd", "#b8566f", "#fbe6ec"]),
    ("plum", "Plum", "#2a0f2e", "#7a2f7f", ["#a65aac", "#4a1a50", "#d39ad8"]),
    ("sky", "Sky", "#cfe6f7", "#5aa5dc", ["#8ac4ec", "#3a7fb8", "#e6f2fb"]),
    ("slate", "Slate", "#1c2128", "#4a5563", ["#6b7787", "#2b323c", "#9aa5b4"]),
    ("sand", "Sand", "#f3e8d6", "#cfae82", ["#e6cfa8", "#b08a5c", "#fbf3e6"]),
    ("lagoon", "Lagoon", "#073a35", "#1aa38c", ["#4fd1b0", "#0c5c52", "#2f9fd0"]),
    ("ember", "Ember", "#1a0f0a", "#7a2e12", ["#d0602a", "#3d180b", "#f0a050"]),
]


def hex_rgb(h):
    h = h.lstrip("#")
    return np.array([int(h[i : i + 2], 16) for i in (0, 2, 4)], dtype=np.float64) / 255.0


def render(slug, top, bottom, blobs, seed):
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:H, 0:W].astype(np.float64)
    u, v = x / W, y / H

    # Diagonal base gradient.
    t = np.clip(0.55 * u + 0.45 * v, 0, 1)[..., None]
    img = hex_rgb(top) * (1 - t) + hex_rgb(bottom) * t

    # Large soft blobs, kept toward the edges so the centre stays calm.
    for i, colour in enumerate(blobs * 2):
        angle = rng.uniform(0, 2 * np.pi)
        r = rng.uniform(0.32, 0.5)
        cx = 0.5 + np.cos(angle) * r * 1.1
        cy = 0.5 + np.sin(angle) * r * 0.9
        sx = rng.uniform(0.28, 0.42)
        sy = sx * rng.uniform(0.7, 1.3)
        d = ((u - cx) / sx) ** 2 + ((v - cy) / (sy * 2)) ** 2 * 4
        a = np.exp(-d)[..., None] * rng.uniform(0.45, 0.75)
        img = img * (1 - a) + hex_rgb(colour) * a

    # A gentle glow at the centre, under the logo.
    d = ((u - 0.5) / 0.32) ** 2 + ((v - 0.5) / 0.55) ** 2
    lum = img.mean(axis=2, keepdims=True)
    # Lifts a dark field and softens a light one, continuously in lum (a threshold draws an edge).
    img = img + np.exp(-d)[..., None] * 0.12 * (0.45 - lum)

    # Fine grain, so wide flat gradients do not band.
    img = img + rng.normal(0, 0.012, img.shape)
    return Image.fromarray((np.clip(img, 0, 1) * 255).round().astype(np.uint8), "RGB")


if __name__ == "__main__":
    out = sys.argv[1]
    for i, (slug, _label, top, bottom, blobs) in enumerate(PALETTES):
        render(slug, top, bottom, blobs, seed=1000 + i).save(f"{out}/{slug}.png")
        print(slug)
