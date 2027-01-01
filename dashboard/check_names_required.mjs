#!/usr/bin/env node
// بوابة: أسماء المنصة (أنواع الخدمة + الفترات) لازم عربي وإنجليزي.
// بتتأكد من الترتيب فى الكود نفسه: التحقق من الإنجليزي لازم يحصل **قبل**
// أى إرسال للسيرفر، وإلا كان ممكن يتحفظ صف من غير إنجليزي لو الشبكة رجعت
// خطأ فى اللحظة الغلط. مفيش هنا أى اتصال بالسيرفر — قراءة كود بس.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('./admin-guard.js', import.meta.url), 'utf8');
const fails = [];
const at = (needle) => {
  const i = src.indexOf(needle);
  if (i < 0) fails.push(`مش لاقي: ${needle}`);
  return i;
};

// ١) أنواع الخدمة: فورم الإضافة
const kindEnCheck = at("if (!labelEn) {");
const kindInsert = at("sb.from('service_switches').insert(payload)");
if (kindEnCheck >= 0 && kindInsert >= 0 && kindEnCheck > kindInsert) {
  fails.push('فورم النوع: التحقق من الإنجليزي بعد الإرسال — لازم قبله');
}
at('اسم النوع بالإنجليزي (إجباري)');
at("toast('اكتب اسم النوع بالإنجليزي كمان");
at("var payload = { kind: key, label: label, name_en: labelEn");
at("var labelEn = cleanLabel(nameEnIn.value);");

// ٢) الفترات
const periodEnCheck = at("if (!en) {");
// نقطة الإرسال هى الـupdate نفسها (القراءة قبلها مش إرسال)
const periodUpdate = at(".update({ label: ar, name_en: en })");
if (periodEnCheck >= 0 && periodUpdate >= 0 && periodEnCheck > periodUpdate) {
  fails.push('كارت الفترات: التحقق من الإنجليزي بعد الإرسال — لازم قبله');
}
at("'الاسم بالإنجليزي (إجباري)'");
at("toast('اكتب اسم الفترة بالإنجليزي كمان");
at("update({ label: ar, name_en: en })");
at("(rb.data.name_en || '') !== en");

// ٣) عمود updated_at مش موجود فى period_labels — أى كتابة بيه هتترفض
if (/from\('period_labels'\)[\s\S]{0,200}updated_at/.test(src)) {
  fails.push('period_labels مفيهاش updated_at — الكتابة بيه هتترفض');
}

if (fails.length) {
  console.error('فشل:\n- ' + fails.join('\n- '));
  process.exit(1);
}
console.log('تمام: الأسماء الإنجليزي إجبارية قبل أى إرسال، وأنواع الخدمة والفترات الاتنين متغطيين.');
