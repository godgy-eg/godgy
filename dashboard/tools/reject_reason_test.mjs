// اختبار قاعدة سبب رفض طلب تعديل الجيم: السبب إجباري، وبيتسجل زي ما اتكتب.
// شغّله بـ: node dashboard/tools/reject_reason_test.mjs
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { godgyGymRejectReason } = require(path.join(here, '..', 'reject-reason.js'));

let failed = 0;
function ok(name, actual, expected) {
  const pass = JSON.stringify(actual) === JSON.stringify(expected);
  if (!pass) {
    failed++;
    console.log(`FAIL ${name}\n  expected: ${JSON.stringify(expected)}\n  actual:   ${JSON.stringify(actual)}`);
  } else {
    console.log(`ok   ${name}`);
  }
}

// ١) من غير سبب: مرفوض برسالة واضحة، ومفيش نص بيتبعت للسيرفر.
const empty = godgyGymRejectReason('');
ok('سبب فاضي مرفوض', [empty.ok, empty.reason], [false, '']);
ok('رسالة السبب الفاضي', empty.error, 'اكتب سبب الرفض الأول — صاحب الجيم بيشوفه.');

// ٢) مسافات بس = فاضي.
ok('مسافات بس مرفوضة', godgyGymRejectReason('   \n\t ').ok, false);

// ٣) null/undefined من غير ما الكود يقع.
ok('null مرفوض', godgyGymRejectReason(null).ok, false);
ok('undefined مرفوض', godgyGymRejectReason(undefined).ok, false);

// ٤) سبب حقيقي: بيتقبل، والمسافات الطرفية بتتشال، والنص نفسه زي ما اتكتب.
const good = godgyGymRejectReason('  المنطقة مش موجودة  ');
ok('سبب صحيح مقبول', good.ok, true);
ok('السبب اتسجل زي ما اتكتب', good.reason, 'المنطقة مش موجودة');
ok('مفيش رسالة خطأ', good.error, '');

// ٥) نص جواه مسافات زيادة بيتسجل زي ما هو (مفيش تنضيف في النص).
ok('المسافات جوه النص بتفضل', godgyGymRejectReason('الاسم  طويل  قوي').reason, 'الاسم  طويل  قوي');

// ٦) السبب الطويل: مرفوض، والحد ٣٠٠ حرف.
ok('٣٠٠ حرف مقبول', godgyGymRejectReason('ا'.repeat(300)).ok, true);
ok('٣٠١ حرف مرفوض', godgyGymRejectReason('ا'.repeat(301)).ok, false);
ok('رسالة الطول', godgyGymRejectReason('ا'.repeat(301)).error, 'السبب طويل — خليه ٣٠٠ حرف أو أقل.');

if (failed) {
  console.log(`\n${failed} فشل`);
  process.exit(1);
}
console.log('\nكل الاختبارات نجحت');
