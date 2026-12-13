"""Generate the labelled placeholder images for the cat slots and the app icons.

Each placeholder is a flat image with its slot name and pixel size written on it, so the
user can see which photo goes where and replace it with a file of the same name and size.
Run from the repository root:  py -3.13 scripts/make_placeholders.py
"""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
CATS = ROOT / "public" / "cats"
PUBLIC = ROOT / "public"

MOODS = ["proud", "waiting", "thoughtful", "dozing"]
# Same order as MILESTONE_IDS in src/domain/cat.ts.
MILESTONES = [
    "first_contribution",
    "months_3",
    "months_6",
    "months_12",
    "months_24",
    "first_diversified",
    "year_no_panic",
    "first_reason",
    "held_6_months",
    "rebalanced_once",
    "plan_increase",
    "year_complete",
]
EMPTY_STATES = ["no-portfolio", "no-prices", "offline"]

# Flat background and text colour per slot group.
COLOURS = {
    "mood": ("#d9e2ea", "#2b3a4a"),
    "milestone": ("#e6dfef", "#3b2f4f"),
    "empty": ("#e3e8df", "#2f3d2c"),
    "icon": ("#334155", "#f8fafc"),
}


def label(img: Image.Image, lines: list[str], colour: str, top: float = 0.5, scale: float = 1.0) -> None:
    """Write the lines centred horizontally, as a block centred at `top` of the height."""
    draw = ImageDraw.Draw(img)
    w, h = img.size
    size = max(12, round(min(w, h) / 14 * scale))
    font = ImageFont.load_default(size=size)
    gap = size // 3
    boxes = [draw.textbbox((0, 0), line, font=font) for line in lines]
    total = sum(b[3] - b[1] for b in boxes) + gap * (len(lines) - 1)
    y = h * top - total / 2
    for line, b in zip(lines, boxes):
        draw.text(((w - (b[2] - b[0])) / 2 - b[0], y - b[1]), line, font=font, fill=colour)
        y += b[3] - b[1] + gap


def placeholder(path: Path, size: tuple[int, int], group: str) -> None:
    bg, fg = COLOURS[group]
    img = Image.new("RGB", size, bg)
    draw = ImageDraw.Draw(img)
    inset = min(size) // 40
    draw.rectangle((inset, inset, size[0] - inset - 1, size[1] - inset - 1), outline=fg, width=max(2, inset // 4))
    label(img, [path.stem, f"{size[0]} x {size[1]}"], fg)
    img.save(path, quality=85)


def paw(draw: ImageDraw.ImageDraw, s: int, scale: float, colour: str) -> None:
    """The paw of favicon.svg (drawn on a 512 grid), scaled around the centre by `scale`."""

    def ellipse(cx: float, cy: float, rx: float, ry: float) -> None:
        k = s / 512
        cx, cy = 256 + (cx - 256) * scale, 256 + (cy - 256) * scale
        rx, ry = rx * scale, ry * scale
        draw.ellipse(((cx - rx) * k, (cy - ry) * k, (cx + rx) * k, (cy + ry) * k), fill=colour)

    ellipse(256, 330, 100, 84)
    for cx, cy in [(136, 230), (216, 162), (296, 162), (376, 230)]:
        ellipse(cx, cy, 38, 52)


def icon(path: Path, s: int, maskable: bool = False) -> None:
    """An app icon: the favicon paw, with the slot name and size under it.

    The maskable icon keeps paw and text inside the central safe zone (a circle of 40% radius),
    because launchers crop the rest.
    """
    bg, fg = COLOURS["icon"]
    img = Image.new("RGB", (s, s), bg)
    draw = ImageDraw.Draw(img)
    paw(draw, s, 0.55 if maskable else 0.75, fg)
    if maskable:
        label(img, [path.stem, f"{s} x {s}"], fg, top=0.76, scale=0.7)
    else:
        label(img, [path.stem, f"{s} x {s}"], fg, top=0.86)
    img.save(path)


def main() -> None:
    CATS.mkdir(parents=True, exist_ok=True)
    for mood in MOODS:
        placeholder(CATS / f"mood-{mood}.jpg", (1080, 1080), "mood")
    for milestone in MILESTONES:
        placeholder(CATS / f"milestone-{milestone}.jpg", (800, 800), "milestone")
    for state in EMPTY_STATES:
        placeholder(CATS / f"empty-{state}.jpg", (1200, 800), "empty")
    icon(PUBLIC / "icon-512.png", 512)
    icon(PUBLIC / "icon-maskable-512.png", 512, maskable=True)
    icon(PUBLIC / "icon-192.png", 192)
    icon(PUBLIC / "apple-touch-icon.png", 180)


if __name__ == "__main__":
    main()
