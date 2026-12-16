/* ============================================================================
   لينك استعادة كلمة السر: صفحة اللوحة مش مكانها.
   ----------------------------------------------------------------------------
   لما التطبيق يبعت «نسيت كلمة السر»، Supabase بتبعت إيميل فيه لينك بيرجّع
   على الصفحة اللي التطبيق طلبها (dashboard/reset.html). لو الـredirect ده
   مش مضاف في Redirect URLs في إعدادات المشروع، Supabase بتتجاهله وترجّع
   اللينك على Site URL — يعني على /godgy/dashboard/ — واللوحة هناك بتقرا
   الهاش وبتعمل جلسة، فالمستخدم بيدخل اللوحة بدل ما يغيّر كلمة السر.
   ده حصل مع عمرو أكتر من مرة، وكل مرة كان بيتصلّح في إعدادات المشروع
   (برّه git) ويرجع تاني.

   الحل هنا: أول حاجة اللوحة بتعملها إنها تشوف اللينك. لو فيه أي علامة
   استعادة، بتحوّله على reset.html بالـquery والهاش زي ما هم، قبل أي جلسة.
   كده مهما رجع الـredirect على اللوحة، المستخدم ما بيدخلش اللوحة بلينك
   استعادة أبدًا.

   الدالة دي نضيفة (بتاخد اللي بتقراه من location كوسائط) عشان الاختبار
   يجربها على كل شكل لينك من غير متصفح.
   ============================================================================ */

/** أشكال لينك الاستعادة اللي بتوصل من Supabase. */
function godgyIsRecoveryLink(hash, search) {
  var h = String(hash || '');
  var q = String(search || '');
  // الهاش (التدفق الافتراضي): #access_token=...&type=recovery
  if (/(^|[#&?])type=recovery(&|$)/.test(h)) return true;
  if (/(^|[#&?])type=recovery(&|$)/.test(q)) return true;
  // اللينك المنتهي أو المرفوض: الحالة دي كمان لازم تروح صفحة تقولها بالنص.
  if (/(^|[#&?])error_code=/.test(h)) return true;
  if (/(^|[#&?])error=access_denied(&|$)/.test(h)) return true;
  // قالب الإيميل الجديد: ?token_hash=...&type=recovery
  if (/(^|[?&])token_hash=/.test(q)) return true;
  // تدفق PKCE: ?code=... — بس مش لما يكون فيه state، عشان تسجيل الدخول
  // بجوجل ما يتحوّلش بالغلط على صفحة الاستعادة.
  if (/(^|[?&])code=/.test(q) && !/(^|[?&])state=/.test(q)) return true;
  return false;
}

/** الصفحة اللي المفروض اللينك يروحها، أو null لو مش لينك استعادة. */
function godgyRecoveryTarget(hash, search, pathname) {
  if (!godgyIsRecoveryLink(hash, search)) return null;
  var path = String(pathname || '');
  if (/reset\.html$/.test(path)) return null; // إحنا فيها خلاص
  return 'reset.html' + String(search || '') + String(hash || '');
}

/** عنوان صفحة إعادة التعيين جنب الصفحة الحالية، على أي هوست. */
function godgyResetUrl(pathname) {
  var path = String(pathname || '/');
  var dir = path.replace(/[^/]*$/, '');
  if (!dir) dir = '/';
  return dir + 'reset.html';
}

/** لينك الإيميل لازم يوصّل على صفحة إعادة التعيين نفسها، مش على اللوحة. */
function godgyRecoveryRedirectTo(origin, pathname) {
  return String(origin || '') + godgyResetUrl(pathname);
}

if (typeof window !== 'undefined' && typeof window.location !== 'undefined') {
  try {
    var target = godgyRecoveryTarget(
        window.location.hash, window.location.search, window.location.pathname);
    if (target) window.location.replace(target);
  } catch (e) {}
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    godgyIsRecoveryLink: godgyIsRecoveryLink,
    godgyRecoveryTarget: godgyRecoveryTarget,
    godgyResetUrl: godgyResetUrl,
    godgyRecoveryRedirectTo: godgyRecoveryRedirectTo,
  };
}
