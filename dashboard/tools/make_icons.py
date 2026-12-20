"""بيولّد أيقونات لوحة الإدارة من ملف الأيقونة المرفوع في الريبو.

قرار أمير (٢٠ ديسمبر ٢٠٢٦): الداش بورد بياخد الأيقونة البرتقالي/الأبيض،
وأيقونة التطبيق تفضل زي ما هي. عشان كده اللوحة بقت مستقلة عن أصول الأندرويد
اللي كانت بتتركّب قبل كده: المصدر هنا ملف واحد مرفوع مع اللوحة، وبيتصغّر
بس — مفيش أي تعديل في الشكل أو اللون.

ملف المصدر: dashboard/icon-src/dashboard-icon-512.png (٥١٢×٥١٢).
"""
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent.parent      # dashboard/
DIST = HERE / "dist"
SOURCE = HERE / "icon-src" / "dashboard-icon-512.png"

# لون خلفية الأيقونة زي ما هو في الملف نفسه (بناخده من بكسل جوه البرتقالي)
BG = (255, 94, 0, 255)

SIZES = {
    "favicon-32.png": 32,
    "apple-touch-icon.png": 180,
    "icon-192.png": 192,
    "icon-512.png": 512,
    "icon-maskable-512.png": 512,
}

# نسبة العلامة (الدايرة + الـG + الشرطة) من طول الأيقونة.
# أمير طلب ٧٨٪: الحد الآمن في الأيقونات القابلة للقص دايرة قطرها ٨٠٪،
# فـ٧٨٪ بتسيب هامش بكسلين وميتقصش منها حاجة.
MARK_RATIO = 0.78


def mark_box(im: Image.Image):
    """أول وآخر بكسل أبيض = حدود العلامة."""
    w, h = im.size
    px = im.load()
    minx, miny, maxx, maxy = w, h, -1, -1
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a > 128 and r > 200 and g > 200 and b > 200:
                minx = min(minx, x); miny = min(miny, y)
                maxx = max(maxx, x); maxy = max(maxy, y)
    if maxx < 0:
        raise SystemExit("مفيش علامة بيضاء في الملف")
    return (minx, miny, maxx + 1, maxy + 1)


def build(size: int, mark: Image.Image, ratio: float) -> Image.Image:
    """خلفية برتقالي + العلامة في النص بنسبة محددة من طول الأيقونة."""
    canvas = Image.new("RGBA", (size, size), BG)
    side = max(1, int(round(size * ratio)))
    art = mark.resize((side, side), Image.LANCZOS)
    off = (size - side) // 2
    canvas.alpha_composite(art, (off, off))
    return canvas


def main() -> None:
    if not SOURCE.exists():
        raise SystemExit(f"مفيش ملف أيقونة في {SOURCE}")

    master = Image.open(SOURCE).convert("RGBA")
    mark = master.crop(mark_box(master))   # العلامة لوحدها على خلفية برتقالي
    DIST.mkdir(parents=True, exist_ok=True)

    for name, size in SIZES.items():
        build(size, mark, MARK_RATIO).save(DIST / name, format="PNG", optimize=True)
        print("اتولد:", name, size)


if __name__ == "__main__":
    main()
