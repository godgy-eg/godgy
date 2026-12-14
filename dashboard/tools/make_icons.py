"""بيولّد أيقونات اللوحة من أصول الأندرويد نفسها.

السبب: الأيقونة الأصلية موجودة في التطبيق (mipmap)، ومش عايزين نسخة تانية
مرفوعة في الريبو تفرق عنها. السكربت بيركب طبقتين الأيقونة التكيفية
(الخلفية + الشكل) زي ما أندرويد بيركبهم، وبعدين يصغّرهم للمقاسات اللي
اللوحة والـ manifest محتاجينها.

السكربت بيدوّر على مجلد res بنفسه، عشان يشتغل مهما كان مكان التطبيق في الريبو
(app/android أو android على طول).
"""
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent.parent
ROOT = HERE.parent
DIST = HERE / "dist"

SIZES = {
    "favicon-32.png": 32,
    "apple-touch-icon.png": 180,
    "icon-192.png": 192,
    "icon-512.png": 512,
    "icon-maskable-512.png": 512,
}


def find_res() -> Path:
    """يدوّر على مجلد أصول الأندرويد اللي فيه أيقونة عالية الدقة."""
    hits = sorted(ROOT.glob("**/mipmap-xxxhdpi/ic_launcher_foreground.png"))
    hits = [h for h in hits if "/build/" not in h.as_posix() and "/.dart_tool/" not in h.as_posix()]
    if hits:
        return hits[0].parent.parent
    # لو مفيش طبقة أمامية، نجرب الأيقونة الجاهزة
    hits = sorted(ROOT.glob("**/mipmap-xxxhdpi/ic_launcher.png"))
    if hits:
        return hits[0].parent.parent
    raise SystemExit("مفيش أصول أيقونة أندرويد في الريبو")


def compose(size: int, res: Path) -> Image.Image:
    """يركب الأيقونة التكيفية: خلفية كاملة + الشكل فوقها."""
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    bg_path = res / "mipmap-xxxhdpi" / "ic_launcher_background.png"
    fg_path = res / "mipmap-xxxhdpi" / "ic_launcher_foreground.png"
    if bg_path.exists():
        canvas.alpha_composite(Image.open(bg_path).convert("RGBA").resize((size, size), Image.LANCZOS))
    if fg_path.exists():
        canvas.alpha_composite(Image.open(fg_path).convert("RGBA").resize((size, size), Image.LANCZOS))
    return canvas


def main() -> None:
    res = find_res()
    print(f"أصول الأيقونة: {res}")
    DIST.mkdir(parents=True, exist_ok=True)

    master = compose(1024, res)
    for name, size in SIZES.items():
        master.resize((size, size), Image.LANCZOS).save(DIST / name, format="PNG", optimize=True)
        print(f"{name}: {size}x{size}")

    legacy = res / "mipmap-xxxhdpi" / "ic_launcher.png"
    if legacy.exists():
        Image.open(legacy).convert("RGBA").resize((512, 512), Image.LANCZOS).save(
            DIST / "icon-legacy-512.png", format="PNG", optimize=True
        )


if __name__ == "__main__":
    main()
