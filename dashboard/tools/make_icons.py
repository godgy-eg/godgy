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

    # أيقونة maskable: نفس الصورة بالمقاس الكامل على خلفية برتقالي بنفس اللون.
    # مفيش تصغير: العلامة في الملف الأصلي واخدة ٥٥٪ من العرض، وده جوه دايرة
    # الأمان بتاعة أندرويد (٨٠٪) بمساحة كافية، فالهامش الزيادة كان بيصغّر
    # العلامة على الهوم سكرين من غير داعي.
    size = 512
    canvas = Image.new("RGBA", (size, size), BG)
    canvas.alpha_composite(master.resize((size, size), Image.LANCZOS))
    canvas.save(DIST / "icon-maskable-512.png", format="PNG", optimize=True)

    for name in list(SIZES) + ["icon-maskable-512.png"]:
        print("اتولد:", name)


if __name__ == "__main__":
    main()
