"""Prepare the Owl Black Cat walk sheet with Pillow, NumPy and SciPy.

Run from the repository root with the Python environment used by Sprite Forge.
The optional review directory receives full-size PNGs for Sprite Forge QA.
"""

import argparse
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import binary_dilation, label


def prepare(source: Path, destination: Path, review: Path | None) -> None:
    sheet = Image.open(source).convert("RGBA")
    if sheet.size != (1774, 887):
        raise ValueError("Expected the original 1774 × 887 walk sheet")
    destination.mkdir(parents=True, exist_ok=True)
    if review:
        review.mkdir(parents=True, exist_ok=True)

    # All cells use the same scale and ground origin. Keep the original
    # antialiased edge around the main connected character.
    xs = (0, 444, 887, 1331, 1774)
    ys = (0, 444, 887)
    # The omitted cells repeat the extended front paw at the loop seam
    # or the preceding pose. Keep the distinct poses in playback order.
    sequence = (0, 1, 2, 4, 5, 6)
    for index, source_index in enumerate(sequence):
        row, col = divmod(source_index, 4)
        cell = sheet.crop((xs[col], ys[row], xs[col + 1], ys[row + 1]))
        pixels = np.array(cell)
        components, count = label(pixels[:, :, 3] > 32, structure=np.ones((3, 3)))
        if not count:
            raise ValueError(f"Empty cell {row}, {col}")
        sizes = np.bincount(components.ravel())
        sizes[0] = 0
        keep = binary_dilation(components == sizes.argmax(), iterations=3)
        pixels[:, :, 3] *= keep
        cell = Image.fromarray(pixels).resize((300, 300), Image.Resampling.LANCZOS)
        frame = Image.new("RGBA", (320, 320))
        frame.alpha_composite(cell, (15, 20))
        frame.save(destination / f"walk-{index}.webp", lossless=True, method=6)
        if review:
            frame.save(review / f"walk-{index}.png")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, default=Path("art/owl-black-cat/walk-source.png"))
    parser.add_argument("--output", type=Path, default=Path("src/assets/animations/owl-black-cat"))
    parser.add_argument("--review", type=Path)
    args = parser.parse_args()
    prepare(args.source, args.output, args.review)
