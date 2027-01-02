#!/usr/bin/env python3
"""يبني نسخة صفحة واحدة (dist/index.html) فيها كل حاجة جوه:
CSS + config + مكتبة Supabase + كود اللوحة. مفيش أي ملف خارجي ولا CDN،
عشان الصفحة تشتغل من أي هوست (Netlify أو Supabase Storage) من غير طلبات زيادة.
"""
import pathlib
import sys

here = pathlib.Path(__file__).parent
html = (here / 'index.html').read_text(encoding='utf-8')
css = (here / 'styles.css').read_text(encoding='utf-8')
brand = (here / 'brand.css').read_text(encoding='utf-8')
# الألوان مصدرها brand.css؛ بيتحط مكان الاستيراد عشان الصفحة
# تفضل ملف واحد من غير أي طلب خارجي.
css = css.replace('@import url("brand.css");', brand)
config = (here / 'config.js').read_text(encoding='utf-8')
lib = (here / 'shim.js').read_text(encoding='utf-8')
app = (here / 'app.js').read_text(encoding='utf-8')
recovery = (here / 'recovery.js').read_text(encoding='utf-8')
reject_reason = (here / 'reject-reason.js').read_text(encoding='utf-8')
# منطقة صاحب الجيم: ملف لوحده، بيتحط جوه الصفحة زي الباقي
owner = (here / 'owner.js').read_text(encoding='utf-8')
# حماية شاشة الفلوس: ملف صغير بيتحط جوه الصفحة زي الباقي
guard = (here / 'admin-guard.js').read_text(encoding='utf-8')

out = html
out = out.replace('<link rel="stylesheet" href="styles.css" />', '<style>\n' + css + '\n</style>')
out = out.replace('<script src="shim.js"></script>', '<script>\n' + lib + '\n</script>')
out = out.replace('<script src="config.js"></script>', '<script>\n' + config + '\n</script>')
out = out.replace('<script src="recovery.js"></script>', '<script>\n' + recovery + '\n</script>')
out = out.replace('<script src="reject-reason.js"></script>', '<script>\n' + reject_reason + '\n</script>')
out = out.replace('<script src="app.js"></script>', '<script>\n' + app + '\n</script>')
out = out.replace('<script src="owner.js"></script>', '<script>\n' + owner + '\n</script>')
out = out.replace('<script src="admin-guard.js"></script>', '<script>\n' + guard + '\n</script>')

for marker in ('styles.css', 'brand.css', 'shim.js', 'config.js', 'recovery.js', 'reject-reason.js', 'app.js', 'owner.js', 'admin-guard.js'):
    if marker in out:
        sys.exit(f'لسه فيه مرجع خارجي: {marker}')

dist = here / 'dist'
dist.mkdir(exist_ok=True)
(dist / 'index.html').write_text(out, encoding='utf-8')
print(f'dist/index.html {len(out.encode("utf-8"))} bytes')
# كل زر في الشريط لازم يكون له شاشة مكتوبة أو يكون في قايمة المخفي.
# الزر اللي بيوعد بشاشة مش موجودة بيطلع «حصل خطأ» للمستخدم، فبنفشل البناء بدل ما ينشر.
import re
pill_views = set(re.findall(r'data-view="([A-Za-z0-9_]+)"', out))
block = re.search(r'const render = \{(.*?)\}\s*\[name\]', out, re.S)
if not block:
    sys.exit('مش لاقي خريطة الرسم في الصفحة')
render_views = set(re.findall(r'(\w+):\s*\(?\)?\s*=>|(\w+):\s*\w+View', block.group(1)))
render_views = {a or b for a, b in render_views}
dead = re.search(r'DEAD_VIEWS = \[(.*?)\]', out, re.S)
dead_views = set(re.findall(r"'([A-Za-z0-9_]+)'", dead.group(1))) if dead else set()
extra = re.search(r'EXTRA_VIEWS = \[(.*?)\]', out, re.S)
extra_views = set(re.findall(r"'([A-Za-z0-9_]+)'", extra.group(1))) if extra else set()
missing = sorted(v for v in pill_views if v not in render_views and v not in dead_views and v not in extra_views)
if missing:
    sys.exit('أزرار من غير شاشة: ' + ', '.join(missing))
print(f'nav pills: {len(pill_views)} — كلها لها شاشة أو مخفية')

# أزرار منطقة صاحب الجيم لازم يكون لها شاشة في OWNER_VIEWS
owner_pills = set(re.findall(r'data-owner-view="([A-Za-z0-9_]+)"', out))
owner_views = set(re.findall(r'(ow[A-Za-z0-9_]+):\s*function', owner))
owner_missing = sorted(owner_pills - owner_views)
if owner_missing:
    sys.exit('أزرار صاحب الجيم من غير شاشة: ' + ', '.join(owner_missing))
print(f'owner pills: {len(owner_pills)} — كلها لها شاشة')
