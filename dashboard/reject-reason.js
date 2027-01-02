/* ============================================================================
   سبب رفض طلب تعديل الجيم: قاعدة واحدة، والواجهة والاختبار بيقروا منها.
   ----------------------------------------------------------------------------
   الرفض لازم يكون بسببه — صاحب الجيم بيشوف السبب في التطبيق، ومن غيره مش
   عارف يظبط إيه. القاعدة هنا نضيفة (بتاخد النص وترجّع قرار) عشان الاختبار
   يجربها من غير متصفح، والشاشة تستخدمها قبل أي نداء للسيرفر.
   ============================================================================ */

/**
 * @param {*} raw اللي المستخدم كتبه في خانة السبب
 * @returns {{ok: boolean, reason: string, error: string}}
 */
function godgyGymRejectReason(raw) {
  var text = String(raw == null ? '' : raw);
  // بنشيل المسافات من الأول والآخر بس — النص نفسه بيتسجل زي ما اتكتب.
  var reason = text.replace(/^\s+|\s+$/g, '');
  if (!reason) {
    return {
      ok: false,
      reason: '',
      error: 'اكتب سبب الرفض الأول — صاحب الجيم بيشوفه.',
    };
  }
  if (reason.length > 300) {
    return {
      ok: false,
      reason: reason,
      error: 'السبب طويل — خليه ٣٠٠ حرف أو أقل.',
    };
  }
  return { ok: true, reason: reason, error: '' };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { godgyGymRejectReason: godgyGymRejectReason };
}
