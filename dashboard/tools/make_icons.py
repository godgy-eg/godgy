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
}


def main() -> None:
    if not SOURCE.exists():
        raise SystemExit(f"مفيش ملف أيقونة في {SOURCE}")

    master = Image.open(SOURCE).convert("RGBA")
    DIST.mkdir(parents=True, exist_ok=True)

    for name, size in SIZES.items():
        master.resize((size, size), Image.LANCZOS).save(DIST / name, format="PNG", optimize=True)

    # أيقونة maskable: نفس الصورة مصغّرة لـ٨٠٪ على خلفية برتقالي بنفس اللون،
    # عشان نظام التشغيل يقصّها بأي شكل وميتقطعش منها حاجة. مفيش تغيير في
    # الشكل ولا في اللون، بس مساحة أمان حوالين العلامة.
    size = 512
    inner = int(size * 0.8)
    canvas = Image.new("RGBA", (size, size), BG)
    art = master.resize((inner, inner), Image.LANCZOS)
    off = (size - inner) // 2
    canvas.alpha_composite(art, (off, off))
    canvas.save(DIST / "icon-maskable-512.png", format="PNG", optimize=True)

    for name in list(SIZES) + ["icon-maskable-512.png"]:
        print("اتولد:", name)


if __name__ == "__main__":
    main()
