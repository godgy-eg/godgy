/* ============================================================================
   لوحة إدارة GODGY — الملف الرئيسي
   ----------------------------------------------------------------------------
   كل شاشة هنا دالة اسمها بينتهي بـ View، وبتتنادى من شريط الأزرار فوق.
   القاعدة اللي بنمشي عليها:
     • السيرفر هو اللي بيقرر أي رقم فيه فلوس (سعر الحجز، مبلغ الشحن، رسوم
       الإعلان، نسبة العمولة، الرصيد) وأي حالة إدارية (موافقة، نشر، حظر).
     • اللوحة بتنادي دالة على السيرفر أو بتكتب صف، والسيرفر بيرفض أو بيصحّح.
     • مفيش رقم ثابت في الكود بيتعرض للمستخدم كأنه حقيقة من السيرفر.
   شرح كل شاشة وكل جدول: dashboard/DASHBOARD-INVENTORY.md
   ============================================================================ */

/* ---------- الريفريش بيبدأ من فوق ----------
   المتصفح بيرجّع مكان التمرير القديم بعد الريفريش، ولما الصفحة تبقى أقصر أو
   الشريط يتأخر في الرسم بيروح لآخر الصفحة. أمرو شاف ده: بيعمل ريفريش
   فالصفحة بتفتح من آخرها. بنلغي الاسترجاع التلقائي وبنبدأ من فوق كل مرة. */
try { if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; } catch (e) {}
window.addEventListener('pageshow', function (e) {
  if (e.persisted) { try { window.scrollTo(0, 0); } catch (err) {} }
});

// لوحة إدارة GODGY — كل الأقسام الستة + المحظورين والصيانة + إعدادات الدفع.
// بتتكلم مع Supabase مباشرة بالـ anon key، والصلاحيات محكومة بسياسات RLS
// (الأدمن بس بيقرا التقارير ويوافق على الطلبات).

const LIB_OK = !!(window.supabase && window.GODGY_SUPABASE);
let sb = LIB_OK
  ? window.supabase.createClient(
      window.GODGY_SUPABASE.url,
      window.GODGY_SUPABASE.anonKey
    )
  : null;
if (!LIB_OK) {
  document.getElementById('loginErr').textContent =
    'مكتبة الاتصال بالسيرفر مش اتحملت — جرّب تحديث الصفحة.';
}

/* ---------- تأكيد كل كتابة من السيرفر ----------
   أي كتابة (update / insert / upsert / delete) بتتقري تاني بنفس الشروط بعد ما
   ترجع، وبتتقارن بالقيم اللي اتبعتت. لو السيرفر ما حفظش (RLS مثلًا) أو حفظ
   قيمة مختلفة، العملية بترجع خطأ بالعربي بدل ما الشاشة تفتكر إنها نجحت.
   القيم الكبيرة (jsonb) مش بتتقارن، والوقت اللي بيتحط تلقائيًا بيتجاهل. */
function hardenClient(client) {
  if (!client || typeof client.from !== 'function') return client;
  var rawFrom = client.from.bind(client);
  // reviewed_at: السيرفر هو اللي بيختم وقت المراجعة، والمتصفح بيبعت وقته هو بصيغة
  // تانية، فالمقارنة بالنص كانت بتفشل على رفض اتحفظ فعلًا.
  var SKIP = { updated_at: true, created_at: true, reviewed_at: true };

  function sameVal(a, b) {
    if (a === b) return true;
    if (a == null || b == null) return a == null && b == null;
    // وقتين بصيغتين مختلفتين (Z و+00:00، ميلي وميكرو) لحظة واحدة: بنقارن اللحظة.
    var isoRe = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/;
    if (typeof a === 'string' && typeof b === 'string' && isoRe.test(a) && isoRe.test(b)) {
      var ta = Date.parse(a.replace(' ', 'T'));
      var tb = Date.parse(b.replace(' ', 'T'));
      if (isFinite(ta) && isFinite(tb)) return Math.abs(ta - tb) < 1;
    }
    var na = Number(a);
    var nb = Number(b);
    if (isFinite(na) && isFinite(nb) && String(a).trim() !== '' && String(b).trim() !== '') {
      return Math.abs(na - nb) < 0.001;
    }
    if (typeof b === 'boolean') return (a === true || a === 'true') === b;
    return String(a) === String(b);
  }

  function makeCheck(table, rec, res) {
    if (!rec.method || rec.method === 'GET' || rec.method === 'HEAD') return res;
    if (!res || res.error) {
      if (res && res.error && !/[\u0600-\u06FF]/.test(String(res.error.message || ''))) {
        var e = new Error('السيرفر رفض العملية: ' + (res.error.code === '42501' ? 'مش مسموح من الحساب ده.' : 'حصل خطأ. جرّب تاني.'));
        e.cause = res.error;
        return { data: res.data, error: e };
      }
      return res;
    }
    var isDelete = rec.method === 'DELETE';
    var body = rec.body;
    if (!isDelete && (!body || typeof body !== 'object' || Array.isArray(body))) return res;
    var want = {};
    if (!isDelete) {
      Object.keys(body).forEach(function (k) {
        if (SKIP[k]) return;
        var v = body[k];
        if (v !== null && typeof v === 'object') return;
        want[k] = v;
      });
    }
    var filters = rec.filters.slice();
    if (!filters.length && !isDelete) {
      Object.keys(want).forEach(function (k) {
        if (want[k] != null) filters.push([k, want[k]]);
      });
    }
    var rq = rawFrom(table).select('*');
    filters.forEach(function (f) { rq = rq.eq(f[0], f[1]); });
    return rq.limit(20).then(function (rb) {
      if (rb && rb.error) {
        return { data: res.data, error: new Error('مش قادرين نتأكد من الحفظ على السيرفر. راجع السطر قبل ما تكمل.') };
      }
      var rows = (rb && rb.data) || [];
      if (isDelete) {
        if (rows.length) return { data: res.data, error: new Error('السيرفر ما حذفش الصف. راجع القايمة قبل ما تكمل.') };
        return res;
      }
      if (!rows.length) {
        return { data: res.data, error: new Error('السيرفر ما أكدش الحفظ: مفيش صف بالبيانات دي.') };
      }
      var keys = Object.keys(want);
      for (var i = 0; i < rows.length; i++) {
        var row = rows[i] || {};
        var allOk = true;
        for (var j = 0; j < keys.length; j++) {
          if (!sameVal(row[keys[j]], want[keys[j]])) { allOk = false; break; }
        }
        if (allOk) return res;
      }
      return { data: res.data, error: new Error('السيرفر ما حفظش القيمة المطلوبة. راجع السطر قبل ما تكمل.') };
    });
  }

  client.from = function (table) {
    var rec = { method: 'GET', body: null, filters: [] };

    function wrap(builder) {
      if (!builder || (typeof builder !== 'object' && typeof builder !== 'function')) return builder;
      if (typeof builder.then !== 'function') return builder;
      return new Proxy(builder, {
        get: function (t, prop) {
          var v = t[prop];
          if (typeof v !== 'function') return v;
          if (prop === 'then') {
            return function (onFulfilled, onRejected) {
              return v.call(t, function (res) {
                var pending;
                try { pending = makeCheck(table, rec, res); } catch (e) { pending = null; }
                if (pending && typeof pending.then === 'function') {
                  pending.then(
                    function (out) { onFulfilled && onFulfilled(out); },
                    function () { onFulfilled && onFulfilled(res); }
                  );
                  return;
                }
                onFulfilled && onFulfilled(res);
              }, onRejected);
            };
          }
          return function () {
            if (prop === 'eq') rec.filters.push([arguments[0], arguments[1]]);
            var out = v.apply(t, arguments);
            return wrap(out);
          };
        }
      });
    }

    var qb = rawFrom(table);
    if (!qb) return qb;
    return new Proxy(qb, {
      get: function (t, prop) {
        var v = t[prop];
        if (typeof v !== 'function') return v;
        return function () {
          if (prop === 'update' || prop === 'insert' || prop === 'upsert' || prop === 'delete') {
            rec.method = prop === 'update' ? 'PATCH' : prop === 'delete' ? 'DELETE' : 'POST';
            rec.body = arguments[0] || null;
          }
          var out = v.apply(t, arguments);
          return wrap(out);
        };
      }
    });
  };
  return client;
}

if (LIB_OK && sb) { sb = hardenClient(sb); window.hardenClient = hardenClient; }

/* ---------- وضع المعاينة (بيانات تجريبية) ---------- */
// يفتح بـ ?demo=1 — للعرض بس: بيقرا من بيانات ثابتة هنا، والأزرار مقفولة.
const DEMO = new URLSearchParams(location.search).has('demo');
const now = new Date().toISOString();
const daysAgo = (n) => new Date(Date.now() - n * 864e5).toISOString();
// الملف التاني (admin-guard) بيقرا الحالة دي قبل ما يرسم شاشة، عشان شاشتين
// مايرسموش في نفس الوقت فوق بعض.
window.__godgyBusy = () => busy;
const DEMO_DATA = {
  profiles: [
    { id: 'u0', full_name: 'مستخدم تجريبي', role: 'admin', phone: '01000000000', created_at: daysAgo(1) },
    { id: 'u1', full_name: 'أحمد فتحي', role: 'owner', phone: '01001234567', created_at: daysAgo(9) },
    { id: 'u2', full_name: 'محمود سيد', role: 'trainee', phone: '01122334455', created_at: daysAgo(6) },
    { id: 'u3', full_name: 'سارة إبراهيم', role: 'trainee', phone: '01233445566', created_at: daysAgo(3) },
  ],
  gyms: [
    { id: 'g1', name: 'جيم النخيل', area: 'الدقي', address: 'شارع التحرير', phone: '01001234567', enabled: true, approval: 'approved', created_at: daysAgo(8) },
    { id: 'g2', name: 'جيم أكتوبر', area: '٦ أكتوبر', address: 'الحي الأول', phone: '01098765432', enabled: false, created_at: daysAgo(5) },
  ],
  branches: [ { id: 'b1', gym_id: 'g1' }, { id: 'b2', gym_id: 'g1' }, { id: 'b3', gym_id: 'g2' } ],
  services: [ { id: 's1', gym_id: 'g1' }, { id: 's2', gym_id: 'g1' }, { id: 's3', gym_id: 'g2' } ],
  payment_requests: [
    { id: 'p1', purpose: 'شحن محفظة', kind: 'topup', amount: 500, method: 'فودافون كاش', receipt_path: 'r/1.jpg', status: 'pending', created_at: now },
    { id: 'p2', purpose: 'نشر إعلان', kind: 'ad', amount: 150, method: 'InstaPay', receipt_path: null, status: 'approved', created_at: daysAgo(1) },
    { id: 'p3', purpose: 'شحن محفظة', kind: 'topup', amount: 200, method: 'فودافون كاش', receipt_path: 'r/2.jpg', status: 'rejected', created_at: daysAgo(2) },
  ],
  commission_settings: [ { id: true, percent: 2, app_share_visit: 1, app_share_subscription: 0.5, app_share_freeze: 1, app_share_resale: 0.5 } ],
  commissions: [
    { id: 'c1', gym_id: 'g1', label: 'تأكيد دخول — محمود سيد', kind: 'visit', total: 4, base: 200, app_share: 4, gym_share: 0, created_at: now },
    { id: 'c2', gym_id: 'g1', label: 'تأكيد اشتراك — سارة إبراهيم', kind: 'subscription', total: 30, base: 1500, app_share: 15, gym_share: 15, created_at: daysAgo(1) },
    { id: 'c3', gym_id: 'g2', label: 'تجميد 3 أيام — محمود سيد', kind: 'freeze', total: 6, base: 300, app_share: 6, gym_share: 0, created_at: daysAgo(2) },
  ],
  ads: [
    { id: 'a1', title: 'خصم ٢٠٪ على الاشتراك الشهري', is_owner: true, price: 150, days: 7, phone: '01001234567', status: 'pending' },
    { id: 'a2', title: 'مدرب خاص جديد في جيم النخيل', is_owner: true, price: 150, days: 5, phone: '01001234567', status: 'published' },
  ],
  offers: [
    { id: 'o1', price: 120, days: 1, status: 'pending', created_at: now },
    { id: 'o2', price: 90, days: 1, status: 'published', created_at: daysAgo(1) },
  ],
  bookings: [ { id: 'bk1' }, { id: 'bk2' }, { id: 'bk3' } ],
  subscriptions: [ { id: 'sb1' }, { id: 'sb2' } ],
  banned_members: [ { id: 'bn1', member_name: 'محمد س.', member_phone: '01112223334', gym_id: 'جيم النخيل', reason: 'إلغاء حجوزات متكرر', active: true } ],
  maintenance_reports: [ { id: 'm1', title: 'جهاز المشي رقم ٣', details: 'الصوت عالي والشاشة بتفصل', status: 'new', created_at: now } ],
  payment_settings: [ { id: true, instapay: '', vodafone_cash: '', bank_account: '' } ],
};

function demoClient() {
  const wrap = (t) => {
    const api = {
      select: () => api,
      eq: () => api,
      order: () => api,
      limit: () => api,
      maybeSingle: () => Promise.resolve({ data: (DEMO_DATA[t] || [])[0] || null, error: null }),
      update: () => ({ eq: () => Promise.resolve({ error: null }) }),
      upsert: () => Promise.resolve({ error: null }),
      then: (res, rej) => Promise.resolve({ data: DEMO_DATA[t] || [], error: null }).then(res, rej),
    };
    return api;
  };
  return {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'u0' } } } }),
      signOut: async () => ({}),
      signInWithPassword: async () => ({ error: null }),
      signUp: async () => ({ data: { session: null } }),
      // المعاينة: عامل تحقق وهمي عشان شاشة «تأمين الحساب» تبان زي الحقيقة.
      mfa: {
        getAuthenticatorAssuranceLevel: async () => ({
          data: { currentLevel: 'aal1', nextLevel: 'aal1' },
          error: null,
        }),
        listFactors: async () => ({ data: { totp: [] }, error: null }),
        enroll: async () => ({
          data: {
            id: 'demo-factor',
            totp: {
              qr_code:
                'data:image/svg+xml;utf8,' +
                encodeURIComponent(
                  '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#fff"/><rect x="20" y="20" width="60" height="60" fill="#111"/><rect x="120" y="20" width="60" height="60" fill="#111"/><rect x="20" y="120" width="60" height="60" fill="#111"/><rect x="100" y="100" width="20" height="20" fill="#111"/><rect x="140" y="140" width="30" height="30" fill="#111"/></svg>'
                ),
              secret: 'DEMO-SECRET-NOT-REAL',
            },
          },
          error: null,
        }),
        challenge: async () => ({ data: { id: 'demo-challenge' }, error: null }),
        verify: async () => ({ data: { access_token: 'demo' }, error: null }),
        unenroll: async () => ({ error: null }),
      },
    },
    from: wrap,
    rpc: (fn, args) => {
      // المعاينة بتجاوب على حالة ظهور الجيم من صفوفها التجريبية عشان الشاشة
      // تبان زي الحقيقة. ده كود معاينة بس — اللوحة الحقيقية بتسأل السيرفر.
      if (fn === 'gym_public_status') {
        const id = args && args.p_gym;
        const g = (DEMO_DATA.gyms || []).find((x) => String(x.id) === String(id));
        const svc = (DEMO_DATA.services || []).filter((x) => g && x.gym_id === g.id);
        const approved = !!(g && g.approval === 'approved');
        const enabled = !!(g && g.enabled);
        const hasLive = svc.length > 0;
        return Promise.resolve({
          data: {
            found: !!g,
            approved,
            enabled,
            governorate_enabled: true,
            has_live_service: hasLive,
            public: approved && enabled && hasLive,
          },
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: new Error('الدالة ' + fn + ' مش موجودة في المعاينة') });
    },
  };
}
if (DEMO) sb = demoClient();

const $ = (s) => document.querySelector(s);
const view = $('#view');
const money = (n) => `${Number(n || 0).toLocaleString('en-US')} ج.م`;

/* ---------- ترجمة القيم اللي جاية من السيرفر ---------- */
const KIND_AR = {
  visit: 'تأكيد دخول',
  subscription: 'تأكيد اشتراك',
  freeze: 'تجميد',
  resale: 'بيع',
  renewal: 'تجديد',
  topup: 'شحن محفظة',
  ad: 'نشر إعلان',
  offer: 'نشر عرض',
};
const kindAr = (k) => KIND_AR[k] || k || '—';

const STATUS_AR = {
  pending: 'بانتظار',
  approved: 'تمت الموافقة',
  rejected: 'مرفوض',
  published: 'منشور',
  new: 'جديد',
  in_progress: 'جاري',
  done: 'خلص',
  booked: 'محجوز',
  confirmed: 'متأكد',
  canceled: 'ملغي',
  // السيرفر بيكتب الحجز الملغي «cancelled» بحرفين l، والاشتراك «canceled»
  // بحرف واحد. من غير السطر ده، سطر «الحالة المسجلة» كان بيطبع الكلمة
  // الإنجليزية، واللون كان بيطلع محايد بدل أحمر.
  cancelled: 'ملغي',
  awaiting_code: 'مستني الكود',
  active: 'شغال',
  paused: 'موقوف',
};
const statusAr = (s) => STATUS_AR[s] || s || '—';
const statusCls = (s) =>
  ['approved', 'published', 'done', 'confirmed', 'active'].includes(s)
    ? 'ok'
    : ['rejected', 'canceled', 'cancelled', 'paused'].includes(s)
    ? 'no'
    : 'wait';

const APPROVAL_AR = { pending: 'قيد المراجعة', approved: 'مقبول', rejected: 'مرفوض' };
const approvalAr = (a) => APPROVAL_AR[a] || 'قيد المراجعة';
const approvalCls = (a) => (a === 'approved' ? 'ok' : a === 'rejected' ? 'no' : 'wait');

const ROLE_AR = { trainee: 'متدرب', owner: 'صاحب جيم', admin: 'أدمن' };
const roleAr = (r) => ROLE_AR[r] || r || '—';

const stamp = (v) =>
  v ? new Date(v).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' }) : '—';
const dayOnly = (v) => (v ? new Date(v).toLocaleDateString('ar-EG') : '—');


/* ---------- الوقت على الشاشة ١٢ ساعة ----------
   قانون أمير (٢٦ ديسمبر ٢٠٢٦): كل وقت بيتعرض في اللوحة ١٢ ساعة بالعربي
   («٢:٠٠ م» / «١٠:٠٠ ص»)، واليوم كله بيتقال «طول اليوم» مش 00:00–23:59.
   أي وقت جاي من السيرفر لازم يعدي من هنا. */
function fmtTime(hhmm) {
  const raw = String(hhmm == null ? '' : hhmm).trim();
  const m = /^(\d{1,2}):(\d{2})/.exec(raw);
  if (!m) return raw;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  if (Number.isNaN(h) || Number.isNaN(mm)) return raw;
  let h12 = h % 12;
  if (h12 === 0) h12 = 12;
  const suffix = h === 12 ? 'ظ' : (h > 12 ? 'م' : 'ص');
  return mm === 0 ? h12 + ' ' + suffix : h12 + ':' + String(mm).padStart(2, '0') + ' ' + suffix;
}
function fmtTimeRange(from, to) {
  const f = String(from == null ? '' : from).trim();
  const t = String(to == null ? '' : to).trim();
  if (!f && !t) return '';
  const wholeDay = /^0?0:00(:00)?$/.test(f) && /^(23:59|24:00)(:00)?$/.test(t);
  if (wholeDay) return 'طول اليوم';
  if (f && t) return 'من ' + fmtTime(f) + ' لـ ' + fmtTime(t);
  return f ? 'من ' + fmtTime(f) : 'لحد ' + fmtTime(t);
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

function item(title, sub, pill, actions) {
  const box = el('div', 'item');
  const row = el('div', 'row between');
  row.appendChild(el('div', 't', title));
  if (pill) row.appendChild(el('span', 'pill ' + (pill.cls || ''), pill.text));
  box.appendChild(row);
  if (sub) box.appendChild(el('div', 's', sub));
  if (actions && actions.length) {
    const bar = el('div', 'row');
    bar.style.marginTop = '10px';
    actions.forEach((a) => bar.appendChild(a));
    box.appendChild(bar);
  }
  return box;
}

// أي زرار اسمه فعل خطير بيسأل «متأكد؟» قبل ما ينفّذ. الحماية هنا في المصنع
// نفسه عشان تبقى على كل الأزرار مرة واحدة، من غير ما يتغيّر شكل أي زرار.
// (٣٠ ديسمبر ٢٠٢٦ — قرار أمير: مفيش فعل بيحذف أو يوافق أو يرفض من دوسة واحدة.)
const DANGER_CONFIRM = {
  'حذف': 'هتحذف العنصر ده نهائي — مفيش رجوع. متأكد؟',
  'إزالة': 'هتشيل العنصر ده. متأكد؟',
  'مسح': 'هتمسح البيانات دي. متأكد؟',
  'رفض': 'هترفض الطلب ده. متأكد؟',
  'موافقة': 'هتوافق على الطلب ده. متأكد؟',
  'حظر': 'هتحظر الحساب ده. متأكد؟',
  'تعطيل': 'هتعطّل الحساب ده. متأكد؟',
  'إرسال': 'هتبعت الرسالة دي للمستخدمين. متأكد؟',
};

// كارت الحالة الفاضية: نفس شكل كروت الشاشة (عنوان + سطر شرح) بدل سطر نص
// عادي كان بيبان كأنه رسالة خطأ أو كأن الشاشة لسه بتحمّل.
function emptyCard(title, body) {
  const c = el('div', 'card');
  c.style.maxWidth = '560px';
  c.appendChild(el('h3', null, title));
  if (body) c.appendChild(el('p', 'muted', body));
  return c;
}

function btn(label, cls, onClick, opts) {
  const b = el('button', cls || '', label);
  b.onclick = async () => {
    // السؤال قبل أي تنفيذ وقبل تعطيل الزرار: لو المستخدم قال لأ، الزرار
    // بيفضل زي ما هو ومفيش أي أثر.
    // الزرار اللي عنده سؤاله الخاص (زي الإشعار العام اللي بيقول الجمهور
    // والعدد) بيتبعت له skipConfirm عشان مايطلعش سؤالين ورا بعض.
    if (!(opts && opts.skipConfirm) && DANGER_CONFIRM[label] && !window.confirm(DANGER_CONFIRM[label])) return;
    b.disabled = true;
    try {
      await onClick();
    } catch (e) {
      toast(e.message || String(e), true);
    } finally {
      b.disabled = false;
    }
  };
  return b;
}


/* ---------- رسايل ونوافذ داخل الصفحة (بدل alert و confirm بتاعة المتصفح) ---------- */
// رسالة قصيرة تحت الشاشة، بتختفي لوحدها. isErr بيخليها حمرا.
// صف فلاتر واحد لكل الشاشات: عنوان صغير فوق الكبسولات، والكبسولات من اليمين.
// كل صف ليه عنوانه، فمش ممكن تتلخبط بين فلتر الحالة وفلتر الجيم.
function filterRow(labelText, chips) {
  const wrap = el('div', 'filters');
  wrap.appendChild(el('div', 'flabel', labelText));
  const row = el('div', 'row fchips');
  chips.forEach((c) => row.appendChild(c));
  wrap.appendChild(row);
  return wrap;
}

// خانة بحث وزرار بحث جنبها في صف واحد. الزرار مش أساسي: البحث أداة،
// مش الفعل الأساسي في الصفحة.
function lookupRow(placeholder, onGo, label) {
  const row = el('div', 'row lookup');
  const inp = document.createElement('input');
  inp.placeholder = placeholder;
  inp.style.maxWidth = '260px';
  const b = btn(label || 'دوّر بالكود', '', async () => onGo(inp.value));
  row.appendChild(inp);
  row.appendChild(b);
  return { row: row, input: inp, button: b };
}

function toast(msg, isErr) {
  // أي رسالة خطأ إنجليزي من قاعدة البيانات بتتحول لعربي. الرسائل العربية
  // اللي جاية من السيرفر بتعدي زي ما هي.
  let shown = msg == null ? '' : String(msg);
  if (isErr && shown && !/[\u0600-\u06FF]/.test(shown)) shown = 'حصل خطأ من السيرفر. جرّب تاني.';
  msg = shown;
  let t = document.getElementById('godgyToast');
  if (!t) {
    t = document.createElement('div');
    t.id = 'godgyToast';
    document.body.appendChild(t);
  }
  t.textContent = String(msg == null ? '' : msg);
  t.style.cssText =
    'position:fixed;inset-inline:12px;bottom:16px;z-index:99;padding:12px 14px;border-radius:14px;' +
    'font-weight:800;font-size:14px;text-align:center;box-shadow:0 8px 24px rgba(0,0,0,.18);' +
    'background:' + (isErr ? '#B91C1C' : '#15803D') + ';color:#fff;display:block';
  clearTimeout(t.__hide);
  t.__hide = setTimeout(() => { t.style.display = 'none'; }, 2800);
}

// نافذة تأكيد بترجع true/false، بنفس شكل اللوحة.
function uiConfirm(msg) {
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.style.cssText =
      'position:fixed;inset:0;z-index:100;background:rgba(0,0,0,.45);display:flex;' +
      'align-items:center;justify-content:center;padding:18px';
    const box = document.createElement('div');
    box.style.cssText =
      'background:var(--surface);color:var(--text);border-radius:16px;padding:18px;' +
      'max-width:380px;width:100%;border:1px solid var(--border)';
    const p = document.createElement('p');
    p.textContent = String(msg == null ? '' : msg);
    p.style.cssText = 'margin:0 0 14px;font-weight:700;font-size:14.5px;line-height:1.7';
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:8px;justify-content:flex-start';
    const yes = document.createElement('button');
    yes.textContent = 'تأكيد';
    yes.style.cssText = 'width:auto;margin:0;padding:9px 18px;background:var(--accent);border-color:var(--accent);color:#fff';
    const no = document.createElement('button');
    no.textContent = 'إلغاء';
    no.style.cssText = 'width:auto;margin:0;padding:9px 18px';
    const close = (v) => { back.remove(); resolve(v); };
    yes.onclick = () => close(true);
    no.onclick = () => close(false);
    back.onclick = (e) => { if (e.target === back) close(false); };
    row.appendChild(yes);
    row.appendChild(no);
    box.appendChild(p);
    box.appendChild(row);
    back.appendChild(box);
    document.body.appendChild(back);
  });
}

async function q(table, build) {
  let req = sb.from(table).select('*');
  if (build) req = build(req);
  const { data, error } = await req;
  if (error) throw error;
  const rows = data || [];
  // صفر صفوف والجلسة راحت = مش قادرين نقرا، مش إن مفيش حاجة
  if (!rows.length && !(await sessionOk())) {
    throw new Error('الجلسة انتهت — سجّل دخول تاني.');
  }
  return rows;
}

/* ---------- استعادة كلمة السر ----------
   لينك الاستعادة بيرجّع جلسة استعادة بس، ومش معنى إن فيه جلسة إن الواحد
   يقدر يدخل اللوحة. عشان كده بنعرض شاشة واحدة بس: كلمة سر جديدة، وبعدها
   بنطلّعه برة ونقوله يسجّل دخول. لو اللينك منتهي أو مفيش جلسة، بنقولها
   بالعربي بدل ما نعرض فورم بايظ. */
var RECOVERY_MODE = false;
var RECOVERY_ERROR = '';
try {
  var h = location.hash || '';
  if (/(^|[#&])type=recovery(&|$)/.test(h)) RECOVERY_MODE = true;
  // اللينك المنتهي أو المستخدم بيرجع بالخطأ في الهاش، مش بجلسة. من غير
  // الحالة دي الواحد بيشوف شاشة دخول عادية ومش فاهم إيه اللي حصل.
  if (/(^|[#&])error_code=otp_expired(&|$)/.test(h)) RECOVERY_ERROR = 'اللينك ده انتهت صلاحيته أو اتستخدم قبل كده. اطلب لينك استعادة جديد من شاشة الدخول.';
  else if (/(^|[#&])error=access_denied(&|$)/.test(h)) RECOVERY_ERROR = 'لينك الاستعادة مش صالح. اطلب لينك جديد من شاشة الدخول.';
  sb.auth.onAuthStateChange(function (ev) {
    if (ev === 'PASSWORD_RECOVERY') { RECOVERY_MODE = true; startRecovery(''); }
  });
} catch (e) {}

function startRecovery(msg) {
  try { hideBooting(); } catch (e) {}
  var app = $('#app'); if (app) app.classList.add('hidden');
  var login = $('#login'); if (login) login.classList.add('hidden');
  var old = document.getElementById('recoveryCard'); if (old) old.remove();
  var card = document.createElement('div');
  card.id = 'recoveryCard';
  card.className = 'card';
  card.style.maxWidth = '420px';
  card.style.margin = '40px auto';
  card.innerHTML =
    '<h2>كلمة سر جديدة</h2>' +
    '<p class="muted">اكتب كلمة السر الجديدة مرتين. بعد الحفظ هنسجّل خروجك وتدخل بيها.</p>' +
    '<label>كلمة السر الجديدة (8 حروف على الأقل)<input type="password" id="recPw1" autocomplete="new-password"></label>' +
    '<label>تأكيد كلمة السر<input type="password" id="recPw2" autocomplete="new-password"></label>' +
    '<p id="recMsg" class="muted">' + (msg || '') + '</p>' +
    '<button class="primary" id="recSave">احفظ كلمة السر</button>';
  document.body.appendChild(card);
  // شاشة كلمة السر الجديدة بتتبني بالكود، فالعين بتتضاف بعد ما العناصر تبقى
  // في الصفحة.
  pwToggle(document.getElementById('recPw1'));
  pwToggle(document.getElementById('recPw2'));
  var btn = document.getElementById('recSave');
  btn.onclick = async function () {
    var p1 = document.getElementById('recPw1').value;
    var p2 = document.getElementById('recPw2').value;
    var m = document.getElementById('recMsg');
    if (p1.length < 8) { m.textContent = 'كلمة السر 8 حروف على الأقل.'; return; }
    if (p1 !== p2) { m.textContent = 'التأكيد مش مطابق.'; return; }
    var ses = await sb.auth.getSession();
    if (!ses || !ses.data || !ses.data.session) {
      m.textContent = 'اللينك ده انتهت صلاحيته أو مش صالح. اطلب لينك استعادة جديد من شاشة الدخول.';
      return;
    }
    m.textContent = 'بنحفظ…';
    btn.disabled = true;
    var upd = await sb.auth.updateUser({ password: p1 });
    btn.disabled = false;
    if (upd.error) { m.textContent = 'السيرفر رفض الحفظ: ' + (upd.error.message || 'سبب غير معروف'); return; }
    try { await sb.auth.signOut(); } catch (e) {}
    card.remove();
    RECOVERY_MODE = false;
    try { history.replaceState(null, '', location.pathname); } catch (e) {}
    showLogin('اتغيرت كلمة السر — سجّل دخول بالجديدة.');
  };
}

/* ---------- الدخول ---------- */
async function boot() {
  if (RECOVERY_ERROR) {
    var m = RECOVERY_ERROR; RECOVERY_ERROR = '';
    try { history.replaceState(null, '', location.pathname); } catch (e) {}
    showLogin(m);
    return;
  }
  if (RECOVERY_MODE) { startRecovery(''); return; }
  if (!LIB_OK && !DEMO) {
    showLogin('مكتبة الاتصال بالسيرفر مش اتحملت — جرّب تحديث الصفحة.');
    return;
  }
  const { data } = await sb.auth.getSession();
  if (data.session) {
    const { data: prof, error: profErr } = await sb
      .from('profiles')
      .select('id, role, full_name')
      .eq('id', data.session.user.id)
      .maybeSingle();
    // قراءة فشلت مش معناها إن الحساب مرفوض: بنقول إننا مش قادرين نقرا
    // ونسيب الجلسة زي ما هي، بدل ما نطرد المستخدم بسبب نتقطعة.
    if (profErr) {
      showLogin('مش قادرين نقرا حسابك من السيرفر — حدّث الصفحة وجرّب تاني.');
      return;
    }
    if (!prof) {
      await sb.auth.signOut();
      showLogin('مفيش حساب بالبيانات دي — سجّل دخول تاني.');
      return;
    }
    if (prof.role !== 'admin' && prof.role !== 'owner') {
      await sb.auth.signOut();
      showLogin('الحساب ده مش أدمن ولا صاحب جيم.');
      return;
    }
    // صاحب الجيم بيشوف منطقته الخاصة، والأدمن بيشوف شاشات الإدارة زي ما هي.
    if (prof.role === 'owner') {
      startOwner(prof);
      return;
    }
    showApp();
  } else {
    showLogin('');
  }
}

// لو التحقق من الجلسة اتعلّق لأي سبب (شبكة مقطوعة مثلاً)، بنطلّع شاشة الدخول
// بعد ١٥ ثانية برسالة، بدل ما الصفحة تفضل واقفة على شاشة الانتظار للأبد.
setTimeout(function () {
  var b = document.getElementById('booting');
  if (b && !b.classList.contains('hidden')) {
    showLogin('التحقق من الجلسة اتأخر — حدّث الصفحة وجرّب تاني.');
  }
}, 15000);

// شاشة الانتظار اللي بتتعرض لحد ما نعرف فيه جلسة ولا لأ. مفيش شاشة دخول
// قبل كده: الصفحة كانت بتفتح على شاشة الدخول وبعد قراءة الحساب تختفي، فاللي
// داخل أصلاً كان بيشوف شاشة دخول تلمع كل مرة يعمل تحديث.
function hideBooting() {
  var b = document.getElementById('booting');
  if (b) b.classList.add('hidden');
}

/* ---------- الجلسة ----------
   قراءة رجعت فاضية مش معناها «مفيش حاجة»: لو الجلسة راحت، السيرفر بيرد
   بصفر صفوف للزائر المجهول بدل ما يرمي خطأ، فالشاشة كانت بتكتب «مفيش حجوزات»
   والجدول فيه ١٥ حجز. الفحص هنا بيحصل قبل أي شاشة، وقبل أي حالة فاضية. */
let sessionGone = false;

async function sessionOk() {
  try {
    const s = await sb.auth.getSession();
    if (!s || !s.data || !s.data.session) {
      sessionGone = true;
      return false;
    }
    sessionGone = false;
    return true;
  } catch (e) {
    // لو الفحص نفسه اتخبط (نتقطعة)، مانقولش إن الجلسة راحت
    return true;
  }
}

function showSessionGone(host) {
  sessionGone = true;
  const box = host || view;
  box.innerHTML = '';
  box.appendChild(el('h2', null, 'الجلسة انتهت'));
  box.appendChild(
    el('p', 'err', 'الجلسة انتهت — سجّل دخول تاني. مفيش أرقام معروضة هنا لأننا مش قادرين نقرا من السيرفر بحسابك، ومش معناها إن مفيش حاجة.')
  );
  box.appendChild(
    btn('تسجيل الدخول', 'primary', async () => {
      try {
        await sb.auth.signOut();
      } catch (e) {}
      showLogin('');
    })
  );
}

function showLogin(msg) {
  hideBooting();
  $('#app').classList.add('hidden');
  $('#login').classList.remove('hidden');
  $('#loginErr').textContent = msg || '';
}

// منطقة صاحب الجيم بتيجي من ملفها المستقل. لو الملف لسه ما اتحملش، بنستنى لحظة
// بدل ما نطلع شاشة فاضية أو نقول إن الحساب مرفوض.
function startOwner(prof) {
  if (window.__godgyOwnerStart) {
    hideBooting();
    window.__godgyOwnerStart(prof);
    return;
  }
  var tries = 0;
  var t = setInterval(function () {
    tries++;
    if (window.__godgyOwnerStart) {
      clearInterval(t);
      hideBooting();
      window.__godgyOwnerStart(prof);
    } else if (tries > 40) {
      clearInterval(t);
      showLogin('منطقة صاحب الجيم مش اتحملت — حدّث الصفحة.');
    }
  }, 50);
}

/* ---------- شريط الأرقام (أول اللوحة) ----------
   خمسة أرقام: متدربين مسجلين، جيمات (وكام ظاهرة للمتدربين)، حجوزات النهارده،
   اشتراكات شغالة، وعمولة الشهر. الرقم والحساب كله جاي من دالة واحدة على
   السيرفر (admin_dashboard_numbers)، واللوحة بترسم اللي رجع زي ما هو.
   مفيش عدّ هنا: العدّ في المتصفح كان بيقف عند آخر 2000 صف ويعطي رقم أقل من
   الحقيقة من غير ما يقول.
   «مقدرناش نقرا» مش «صفر»: لو النداء فشل بنقول كده، ومابنكتبش أصفار. */
const NUM_DEMO = {
  day: 'demo',
  trainees: { total: 2, this_month: 1, last_month: 0 },
  gyms: { total: 2, this_month: 1, last_month: 0 },
  visible_gyms: { total: 1, this_month: 1, last_month: 0 },
  bookings_today: { total: 3, prev_day: 1, same_weekday_last_week: 2 },
  subscriptions: { total: 1, this_month: 1, last_month: 0, ending_this_month: 1 },
  commission: { this_month: 21, last_month: 4 },
};

// أرقام لاتينية في كل مكان بيشوفه المستخدم (قاعدة أمرو): مفيش ٠١٢ هنا.
function numFmt(n) {
  const v = Number(n);
  return Number.isFinite(v) ? v.toLocaleString('en-US') : '—';
}

function numCard(value, label, lines) {
  const c = el('div', 'stat');
  c.appendChild(el('div', 'n', value));
  c.appendChild(el('div', 'l', label));
  (lines || []).forEach((ln) => {
    const d = el('div', 'd' + (ln.cls ? ' ' + ln.cls : ''), ln.text);
    c.appendChild(d);
  });
  return c;
}

// سطرين الحركة: الشهر ده والشهر اللي فات، كل واحد في سطره. سطر واحد طويل
// كان بيتقطع في نص «اللي فات» على الموبايل.
function numDelta(nowN, prevN) {
  const a = Number(nowN) || 0;
  const b = Number(prevN) || 0;
  const cls = a > b ? 'up' : a < b ? 'down' : '';
  return [
    { text: 'الشهر ده +' + numFmt(a), cls },
    { text: 'اللي فات +' + numFmt(b) },
  ];
}

/* ---------- فتح وقفل شريط الأرقام ----------
   الافتراضي مطوي: سطر واحد رفيع بخمسة أرقام. الضغط عليه يفتح الخمسة كروت.
   الاختيار بيتحفظ في الجلسة (sessionStorage) — بيفضل زي ما هو مع التنقل بين
   التابات والريفريش، وبيرجع مطوي في جلسة جديدة. على الديسكتوب الكلاسين
   مالهمش أي تأثير: الخمسة كروت بتظهر دايمًا. */
const STRIP_KEY = 'godgy.numstrip.expanded';
function stripExpanded() {
  try { return sessionStorage.getItem(STRIP_KEY) === '1'; } catch (_) { return false; }
}
function setStripExpanded(v) {
  const host = document.getElementById('numStrip');
  if (!host) return;
  host.classList.toggle('collapsed', !v);
  host.classList.toggle('expanded', v);
  const row = host.querySelector('.numstrip-row');
  if (row) row.setAttribute('aria-expanded', v ? 'true' : 'false');
  try { sessionStorage.setItem(STRIP_KEY, v ? '1' : '0'); } catch (_) {}
}

async function renderNumbers() {
  const host = document.getElementById('numStrip');
  if (!host) return;
  host.classList.remove('hidden');
  host.innerHTML = '';
  host.appendChild(el('p', 'muted', 'بنقرا الأرقام من السيرفر…'));

  let d = null;
  let why = '';
  if (DEMO) {
    d = NUM_DEMO;
  } else {
    try {
      const { data, error } = await sb.rpc('admin_dashboard_numbers');
      if (error) {
        // 404/PGRST202 = الدالة لسه مش على السيرفر. غير كده = النداء نفسه فشل.
        // الكود بيوصل في error.body.code (المكتبة الصغيرة بتحط رمز الحالة في
        // error.status والجسم في error.body)، فبنقرا الاتنين.
        const code = error.code || (error.body && error.body.code) || '';
        const missing = code === 'PGRST202' || code === '42883' || error.status === 404;
        why = missing
          ? 'الشريط ده محتاج تحديث على السيرفر — التحديث لسه مااتطبقش، فمفيش أرقام معروضة.'
          : 'مش قادرين نقرا الأرقام: ' + (error.message || 'سبب غير معروف');
      } else {
        d = data;
      }
    } catch (e) {
      why = 'مش قادرين نوصل للسيرفر — الأرقام مش معروضة.';
    }
  }

  host.innerHTML = '';
  if (!d || typeof d !== 'object') {
    // مفيش أرقام: مفيش صف مطوي ولا كروت — الرسالة لوحدها.
    host.classList.remove('collapsed', 'expanded');
    host.appendChild(el('p', 'err', why || 'الأرقام مش معروضة.'));
    host.appendChild(btn('جرّب تاني', '', () => renderNumbers()));
    return;
  }

  const tr = d.trainees || {};
  const gy = d.gyms || {};
  const vi = d.visible_gyms || {};
  const bk = d.bookings_today || {};
  const su = d.subscriptions || {};
  const cm = d.commission;

  const cards = el('div', 'numstrip-cards');
  // المتدربين أول كارت وأكبرهم: مفيش شاشة في اللوحة بتعرض قايمة المتدربين،
  // فالرقم ده هو المكان الوحيد اللي بيشوفهم فيه.
  const traineesCard = numCard(numFmt(tr.total), 'متدربين مسجلين', numDelta(tr.this_month, tr.last_month));
  traineesCard.className = 'stat lead';
  cards.appendChild(traineesCard);

  // الجيمات: الرقم الكبير هو الظاهر للمتدربين مش عدد الصفوف — القايمة نفسها
  // موجودة في قسم الجيمات، فاللي بيفرق هو اللي المتدرب بيشوفه فعلًا. العلم
  // public جاي من دالة 79 نفسها، فالشريط والقايمة العامة ما يختلفوش.
  cards.appendChild(numCard(numFmt(vi.total), 'جيمات ظاهرة للمتدربين', [
    { text: 'من إجمالي ' + numFmt(gy.total) + ' جيم' },
    { text: 'ظهر الشهر ده +' + numFmt(vi.this_month), cls: (Number(vi.this_month) || 0) > 0 ? 'up' : '' },
    { text: 'اللي فات +' + numFmt(vi.last_month) },
  ]));

  // المقارنة بنفس يوم الأسبوع الأسبوع اللي فات (الخادم بيحسبها بتوقيت القاهرة)،
  // مش بنفس يوم الشهر اللي فات. المفتاح القديم لسه موجود للتوافق ومش مستخدم هنا.
  cards.appendChild(numCard(numFmt(bk.total), 'حجوزات النهارده', [
    {
      text: bk.same_weekday_last_week == null
          ? 'مقارنة الأسبوع اللي فات مش متاحة'
          : 'نفس اليوم من الأسبوع اللي فات: ' + numFmt(bk.same_weekday_last_week),
    },
  ]));

  // الاشتراكات الشغالة اللي خلاصها الشهر ده (بعد التمديد والإيقافات الشخصية)،
  // من الخادم. مش «اتفتحت الشهر ده» — ده مفتاح قديم ومش مستخدم هنا.
  cards.appendChild(numCard(numFmt(su.total), 'اشتراكات شغالة', [
    {
      text: su.ending_this_month == null
          ? 'عدد اللي خلصان الشهر ده مش متاح'
          : 'منهم ' + numFmt(su.ending_this_month) + ' خلصان الشهر ده',
    },
  ]));

  if (cm) {
    const a = Number(cm.this_month) || 0;
    const b = Number(cm.last_month) || 0;
    cards.appendChild(numCard(numFmt(a) + ' ج.م', 'عمولة الشهر', [
      { text: 'الشهر اللي فات: ' + numFmt(b) + ' ج.م', cls: a > b ? 'up' : a < b ? 'down' : '' },
    ]));
  } else {
    // المساعد مالوش فلوس: السيرفر رجّع null، والكارت بيقول كده — مش صفر.
    cards.appendChild(numCard('—', 'عمولة الشهر', [{ text: 'بتظهر للأدمن العام بس' }]));
  }

  // الصف المطوي على الموبايل: خمسة أرقام في سطر واحد رفيع فوق التابات،
  // والضغط عليه يفتح الخمسة كروت اللي اتوافق عليها. الحالة بتتحفظ للجلسة
  // (sessionStorage)، والافتراضي مطوي — الشريط ماياكلش نص الشاشة.
  const row = el('div', 'numstrip-row');
  row.setAttribute('role', 'button');
  row.setAttribute('aria-label', 'افتح الأرقام');
  row.tabIndex = 0;
  const compact = [
    [numFmt(tr.total), 'متدربين مسجلين'],
    [numFmt(vi.total), 'جيمات ظاهرة للمتدربين'],
    [numFmt(bk.total), 'حجوزات النهارده'],
    [numFmt(su.total), 'اشتراكات شغالة'],
    [cm ? numFmt(cm.this_month) + ' ج.م' : '—', 'عمولة الشهر'],
  ];
  row.appendChild(el('span', 'cv', '▾'));
  compact.forEach((pair) => {
    const cell = el('div', 'cell');
    cell.appendChild(el('div', 'cn', pair[0]));
    cell.appendChild(el('div', 'cl', pair[1]));
    row.appendChild(cell);
  });
  const openStrip = () => setStripExpanded(true);
  row.addEventListener('click', openStrip);
  row.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openStrip(); }
  });

  host.appendChild(row);
  host.appendChild(btn('طيّ', 'numstrip-collapse', () => setStripExpanded(false)));
  host.appendChild(cards);
  setStripExpanded(stripExpanded());
}

function showApp() {
  hideBooting();
  $('#login').classList.add('hidden');
  $('#app').classList.remove('hidden');
  if (DEMO) $('#demoBar').classList.remove('hidden');
  // الشريط بيتقرا مع فتح اللوحة، ومش بيوقف عرض الأقسام: لو اتأخر أو فشل،
  // الشاشة اللي تحته بتفتح عادي والخطأ بيبان مكانه في الشريط.
  renderNumbers();
  go('gyms');
}

$('#signin').onclick = async () => {
  $('#loginErr').textContent = '';
  const email = $('#email').value.trim();
  const password = $('#password').value;
  if (!email || password.length < 6) {
    $('#loginErr').textContent = 'اكتب البريد وكلمة سر 6 حروف على الأقل.';
    return;
  }
  const btn = $('#signin');
  btn.disabled = true;
  try {
    const { error } = await sb.auth.signInWithPassword({ email, password });
    if (!error) {
      // تحقق بخطوتين (تعديل ١٦): لو الحساب عنده عامل مسجل، الجلسة بتكون
      // aal1 ولسه محتاجة الكود. لو مفيش عامل، nextLevel مش aal2 — والدخول
      // بيكمل بالباسورد على طول، ومفيش أي قفل لحساب مش مسجل.
      if (await needsSecondStep()) {
        showSecondStep();
        return;
      }
      await boot();
      return;
    }
    // الباسورد غلط أو الحساب مش موجود: بنقولها ونوجّه لـ«نسيت كلمة السر».
    // الزرار ده للدخول بس — مكانش المفروض يعمل حساب، وكان بيعمل حساب جديد
    // لأي باسورد غلط (٣٠ ديسمبر ٢٠٢٦). الحسابات بتتعمل من التطبيق أو من
    // صفحة التسجيل، مش من زرار دخول لوحة الإدارة.
    $('#loginErr').textContent =
      'كلمة السر غلط أو الحساب مش موجود. جرّب تاني، أو اضغط «نسيت كلمة السر؟» تحت عشان توصلك رسالة إعادة التعيين.';
  } catch (e) {
    $('#loginErr').textContent = 'مش قادرين نوصل للسيرفر — جرب تاني.';
  } finally {
    btn.disabled = false;
  }
};

/* ---------- تحقق بخطوتين (تعديل ١٦) ----------
   القاعدة: الحساب اللي مالوش عامل مسجل مايتطلبش منه أي حاجة زيادة.
   بنسأل Supabase عن مستوى التأمين: لو الجلسة aal1 واللي بعدها aal2 يبقى
   فيه عامل مسجل ومحتاج الكود. أي فشل في السؤال = الدخول يكمل عادي
   (مابنقفلش حد بسبب خطأ شبكة). */
async function needsSecondStep() {
  try {
    if (!sb.auth.mfa || !sb.auth.mfa.getAuthenticatorAssuranceLevel) return false;
    const { data, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error || !data) return false;
    return data.currentLevel !== 'aal2' && data.nextLevel === 'aal2';
  } catch (e) {
    return false;
  }
}

function showSecondStep() {
  const step = $('#mfaStep');
  if (step) step.classList.remove('hidden');
  const code = $('#mfaCode');
  if (code) {
    code.value = '';
    code.focus();
  }
}

$('#mfaGo').onclick = async () => {
  const err = $('#mfaErr');
  err.textContent = '';
  const code = ($('#mfaCode').value || '').trim();
  if (!/^[0-9]{6}$/.test(code)) {
    err.textContent = 'الكود ٦ أرقام.';
    return;
  }
  const btn = $('#mfaGo');
  btn.disabled = true;
  try {
    const list = await sb.auth.mfa.listFactors();
    const factors = (list.data && list.data.totp) || [];
    const factor = factors.filter((f) => f.status === 'verified')[0] || factors[0];
    if (!factor) {
      err.textContent = 'مفيش عامل مسجل على الحساب — ادخل عادي.';
      return;
    }
    const ch = await sb.auth.mfa.challenge({ factorId: factor.id });
    if (ch.error) throw ch.error;
    const v = await sb.auth.mfa.verify({
      factorId: factor.id,
      challengeId: ch.data.id,
      code: code,
    });
    if (v.error) throw v.error;
    $('#mfaStep').classList.add('hidden');
    await boot();
  } catch (e) {
    err.textContent = 'الكود مش صح — جرّب الكود اللي ظاهر دلوقتي في التطبيق.';
  } finally {
    btn.disabled = false;
  }
};

$('#signout').onclick = async () => {
  await sb.auth.signOut();
  showLogin('');
};

document.querySelectorAll('.nav[data-view]').forEach((b) => {
  b.onclick = () => go(b.dataset.view);
});

function mark(viewName) {
  document.querySelectorAll('.nav[data-view]').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === viewName);
  });
}

let busy = false;

async function go(name, opts) {
  if (busy) return; // ضغطة تانية أثناء التحميل بتتجاهل بدل ما الصفحتين يتلخبطوا
  if (window.__godgyViewBusy) return; // شاشة من الملف التاني لسه بترسم
  busy = true;
  if (!(await sessionOk())) {
    showSessionGone(view);
    busy = false;
    return;
  }
  if (typeof window.godgyReveal === 'function') window.godgyReveal(name);
  mark(name === 'gym' ? 'gyms' : name);
  view.innerHTML = '';
  view.appendChild(el('p', 'muted', 'بيحمّل…'));
  try {
    const render = {
      gyms: () => gymsView(opts || {}),
      gym: () => gymView(opts || {}),
      members: () => membersView(opts || {}),
      bookings: () => bookingsView(opts || {}),
      queues: () => queuesView(opts || {}),
      wallets: () => walletsView(opts || {}),
      freesale: () => freesaleView(opts || {}),
      payments: paymentsView,
      ratings: ratingsView,
      commission: commissionView,
      ads: adsView,
      users: usersView,
      reports: reportsView,
      areas: areasView,
      ops: opsView,
      requests: requestsView,
      settings: settingsView,
      gympoints: gymPointsView,
      gymedits: gymEditRequestsView,
      presence: presenceAlertsView,
      violations: violationsView,
      audit: auditView,
      security: securityView,
    }[name];
    view.innerHTML = '';
    // الشاشة اللي بتبلع وقت طويل من غير ما ترد بتحبس كل الشريط: كل ضغطة بعدها
    // بتتلغي وهي فاكرة إن فيه شاشة لسه بترسم. بعد 20 ثانية بنسيبها ونقول
    // للزائر إن القراءة مانجحتش وإنه يضغط تاني، بدل ما يفضل شايف نفس الصفحة.
    await Promise.race([
      render(),
      new Promise((_, rej) =>
        setTimeout(() => rej(new Error('الشاشة خدت وقت طويل من غير رد — اضغط على الزرار تاني.')), 20000)
      ),
    ]);
    // الصف بيتزحلق أفقيًا على الموبايل، فالقسم المفتوح لازم يبان في الشريط.
    // بنحرّك الصف نفسه أفقيًا بس — scrollIntoView كان بيرجّع التمرير لفوق
    // عند الشريط، فالشاشة اللي لسه مرسومة تفضل تحت الشاشة ومش تبان.
    try {
      const act = document.querySelector('.nav.active');
      const row = act && act.parentElement;
      if (row && row.scrollWidth > row.clientWidth + 1) {
        const rr = row.getBoundingClientRect();
        const ar = act.getBoundingClientRect();
        row.scrollLeft += ar.left - rr.left - (rr.width - ar.width) / 2;
      }
    } catch (e) {}
    if (DEMO) view.querySelectorAll('button').forEach((b) => (b.disabled = true));
  } catch (e) {
    const msg = (e && (e.message || String(e))) || '';
    if (sessionGone || /jwt|401|403|not signed in|الجلسة/i.test(msg)) {
      showSessionGone(view);
    } else {
      view.innerHTML = '';
      view.appendChild(el('h2', null, 'حصل خطأ'));
      view.appendChild(el('p', 'err', msg));
    }
  } finally {
    busy = false;
  }
}



/* ---------- بلاغات وطلبات حذف الحساب ---------- */
// طلبات حذف الحساب والبلاغات — قراءة وتغيير حالة بس
async function requestsView() {
  const dels = await q('deletion_requests', (r) =>
    r.order('created_at', { ascending: false }).limit(200)
  );
  const reps = await q('reports', (r) =>
    r.order('created_at', { ascending: false }).limit(200)
  );
  view.appendChild(el('h2', null, 'بلاغات وطلبات حذف الحساب'));
  view.appendChild(
    el(
      'p',
      'muted',
      'كلها جاية من التطبيق. «تم الحذف» بينفذ الحذف على السيرفر: البيانات الشخصية بتتمسح، الدخول بيتقفل، والسجلات المالية بتفضل زي ما هي. البلاغ بيتقفل لما تخلص منه.'
    )
  );

  const dList = el('div', 'list');
  dels.forEach((d) => {
    const setStatus = (s) => async () => {
      const { error } = await sb
        .from('deletion_requests')
        .update({ status: s, updated_at: new Date().toISOString() })
        .eq('id', d.id);
      if (error) throw error;
      go('requests');
    };
    const acts = [];
    // الحذف ملك السيرفر (admin_anonymize_account): بيمسح البيانات الشخصية ويقفل الدخول
    // وبيسيب السجلات المالية مربوطة بنفس البروفايل. مفيش حالة بتتكتب من المتصفح هنا.
    const delErr = el('div');
    if (d.status !== 'done') {
      acts.push(
        btn('تم الحذف', 'ok', async () => {
          delErr.innerHTML = '';
          const res = await sb.rpc('admin_anonymize_account', { p_request_id: d.id });
          const msg = res && res.error
            ? (res.error.message || String(res.error))
            : (res && res.data && res.data.ok === true
                ? ''
                : ((res && res.data && (res.data.message || res.data.error)) || 'السيرفر رفض التنفيذ من غير رسالة'));
          if (msg) {
            delErr.appendChild(el('p', 'err', 'السيرفر رفض الحذف: ' + msg));
            return;
          }
          const r = (res && res.data) || {};
          if (typeof toast === 'function') {
            toast(r.already
              ? 'الطلب كان اتنفذ قبل كده — مفيش تغيير'
              : 'اتنفذ: البيانات الشخصية اتمسحت والدخول اتقفل، والسجلات المالية زي ما هي');
          }
          go('requests');
        })
      );
    }
    if (d.status !== 'rejected') acts.push(btn('رفض', 'no', setStatus('rejected')));
    const dueAt = d.due_at ? new Date(d.due_at) : null;
    const overdue = dueAt && d.status !== 'done' && d.status !== 'rejected' && dueAt.getTime() < Date.now();
    const dCard = item(
      'طلب حذف حساب',
      (d.note ? d.note + '\n' : '') +
        'صاحب الحساب: ' +
        (d.owner || '—') +
        '\n' +
        stamp(d.created_at) +
        (dueAt ? '\nمستحق التنفيذ: ' + stamp(d.due_at) + (overdue ? ' — متأخر' : '') : '') +
        (d.done_at ? '\nاتنفذ: ' + stamp(d.done_at) : ''),
      { text: statusAr(d.status || 'new'), cls: statusCls(d.status || 'new') },
      acts
    );
    dCard.appendChild(delErr);
    dList.appendChild(dCard);
  });
  if (!dels.length) dList.appendChild(el('p', 'muted', 'مفيش طلبات حذف.'));
  view.appendChild(el('h2', null, 'طلبات حذف الحساب'));
  view.appendChild(dList);

  const rList = el('div', 'list');
  reps.forEach((r) => {
    const setStatus = (s) => async () => {
      const { error } = await sb
        .from('reports')
        .update({ status: s, updated_at: new Date().toISOString() })
        .eq('id', r.id);
      if (error) throw error;
      go('requests');
    };
    const acts = [];
    if (r.status !== 'done') acts.push(btn('خلص', 'ok', setStatus('done')));
    if (r.status !== 'rejected') acts.push(btn('تجاهل', 'no', setStatus('rejected')));
    rList.appendChild(
      item(
        r.gym_name || 'بلاغ على جيم',
        (r.reason || '') +
          (r.details ? '\n' + r.details : '') +
          '\nمن الحساب: ' +
          (r.owner || '—') +
          '\n' +
          stamp(r.created_at),
        { text: statusAr(r.status || 'new'), cls: statusCls(r.status || 'new') },
        acts
      )
    );
  });
  if (!reps.length) rList.appendChild(el('p', 'muted', 'مفيش بلاغات.'));
  view.appendChild(el('h2', null, 'بلاغات على الجيمات'));
  view.appendChild(rList);
}

/* ---------- سبب رفض الإيصال ----------
   الرفض من غير سبب بيخلّي صاحب الطلب مش عارف يصلّح إيه. الاختيارات دي بتتكتب في
   review_note مع الحالة في نفس التحديث، والسيرفر بيرفض أي رفض من غيره. */
const REJECT_PRESETS = ['الصورة مش واضحة', 'المبلغ مش مطابق', 'إيصال مش بتاعنا'];

function askRejectReason() {
  return new Promise((resolve) => {
    let picked = '';
    const back = el('div', 'godgyModalBack');
    back.style.cssText =
      'position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;' +
      'align-items:center;justify-content:center;z-index:9999;padding:16px';
    const box = el('div', 'card');
    box.style.cssText = 'max-width:420px;width:100%;max-height:90vh;overflow:auto';
    box.appendChild(el('h2', null, 'سبب الرفض'));
    box.appendChild(
      el('p', 'muted', 'السبب بيوصل لصاحب الطلب زي ما هو. لازم تختار أو تكتب سبب قبل التأكيد.')
    );
    const chips = el('div');
    chips.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;margin:10px 0';
    const input = document.createElement('textarea');
    input.rows = 3;
    input.placeholder = 'أو اكتب السبب بنفسك';
    input.style.cssText = 'width:100%;box-sizing:border-box;margin-bottom:10px';
    const confirm = el('button', 'ok', 'تأكيد الرفض');
    confirm.disabled = true;
    function sync() {
      const typed = input.value.trim();
      confirm.disabled = !(picked || typed);
      Array.prototype.forEach.call(chips.children, (c) => {
        c.classList.toggle('ok', c.dataset.preset === picked);
      });
    }
    REJECT_PRESETS.concat(['سبب تاني']).forEach((p) => {
      const c = el('button', '', p);
      c.dataset.preset = p;
      c.onclick = () => {
        picked = p === 'سبب تاني' ? '' : p;
        if (p === 'سبب تاني') input.focus();
        sync();
      };
      chips.appendChild(c);
    });
    input.oninput = sync;
    const cancel = el('button', '', 'إلغاء');
    function close(v) {
      back.remove();
      resolve(v);
    }
    cancel.onclick = () => close(null);
    confirm.onclick = () => {
      const typed = input.value.trim();
      const reason = picked ? (typed ? picked + ' — ' + typed : picked) : typed;
      if (!reason) return;
      close(reason);
    };
    back.onclick = (e) => {
      if (e.target === back) close(null);
    };
    const row = el('div');
    row.style.cssText = 'display:flex;gap:8px;justify-content:flex-start';
    row.appendChild(confirm);
    row.appendChild(cancel);
    box.appendChild(chips);
    box.appendChild(input);
    box.appendChild(row);
    back.appendChild(box);
    document.body.appendChild(back);
    input.focus();
  });
}

/* ---------- طلبات الدفع ---------- */
// طلبات الدفع والإيصالات — الموافقة بتنادي admin_approve_payment على السيرفر
async function paymentsView() {
  const rows = await q('payment_requests', (r) =>
    r.order('created_at', { ascending: false }).limit(200)
  );
  view.appendChild(el('h2', null, 'طلبات الدفع'));
  view.appendChild(
    el('p', 'muted', 'الشحن ورسوم النشر. الموافقة بتتنفذ مرة واحدة، والرفض بيسيب الرصيد زي ما هو.')
  );
  const list = el('div', 'list');
  rows.forEach((p) => {
    // مسار الإيصال الحقيقي جوه payload.receipt_path
    const rp = String((p.payload && p.payload.receipt_path) || p.receipt_path || '').trim();
    const acts = [];
    if (p.status === 'pending') {
      acts.push(
        btn('موافقة', 'ok', async () => {
          // الموافقة على إيصال مش موجود في المخزن كانت بتعدّي وتخفي إن مفيش
          // دليل. بنتأكد من الملف نفسه الأول، والسيرفر بيمنعها كمان (69).
          const path = String((p.payload && p.payload.receipt_path) || p.receipt_path || '').trim();
          if (!path) throw new Error('الطلب ده من غير إيصال — مش هينفع يتوافق من غيره');
          const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
          const base = path.slice(path.lastIndexOf('/') + 1);
          const found = await sb.storage.from('receipts').list(dir, { search: base, limit: 100 });
          if (found && found.error) throw found.error;
          const hit = ((found && found.data) || []).some((o) => o && o.name === base);
          if (!hit) throw new Error('الإيصال مش موجود في المخزن — مش هينفع توافق على طلب من غير إيصال');
          const { error } = await sb.rpc('admin_approve_payment', { p_request: p.id });
          if (error) throw error;
          go('payments');
        }),
        btn('رفض', 'no', async () => {
          const reason = await askRejectReason();
          if (!reason) return;
          // reviewed_by وreviewed_at بيختمهم السيرفر في نفس التحديث (تريجر 68)،
          // والسبب هو اللي بيمشي لصاحب الطلب في الإشعار.
          const { error } = await sb
            .from('payment_requests')
            .update({ status: 'rejected', review_note: reason })
            .eq('id', p.id);
          if (error) throw error;
          go('payments');
        })
      );
    }
    const card = item(
      `${p.purpose || kindAr(p.kind)} — ${money(p.amount)}`,
      `${p.method || ''} • ${stamp(p.created_at)}`,
      {
        text: statusAr(p.status),
        cls: statusCls(p.status),
      },
      acts
    );
    // سبب الرفض ظاهر على الطلب نفسه، مش مخفي في السجل.
    const note = String(p.review_note || '').trim();
    if (note && p.status === 'rejected') {
      const n = el('p', 'muted', 'سبب الرفض: ' + note);
      n.style.margin = '6px 0 0';
      card.appendChild(n);
    }
    list.appendChild(card);

    // بلوك الإيصال بييجي قبل زراير الموافقة/الرفض، عشان ميتوافقش على طلب
    // من غير ما يكون شاف الإيصال (أو شاف إنه مفيش إيصال) الأول.
    const bar = card.querySelector('.row');
    const receiptBox = document.createElement('div');
    receiptBox.style.cssText = 'margin-top:10px';
    if (!rp) {
      const warn = document.createElement('div');
      warn.textContent = 'مفيش إيصال مع الطلب ده — راجعه قبل ما توافق';
      warn.className = 'callout warn';
      receiptBox.appendChild(warn);
    } else {
      const loading = el('p', 'muted', 'بيحمّل صورة الإيصال...');
      receiptBox.appendChild(loading);
      (async () => {
        try {
          const { data, error } = await sb.storage.from('receipts').createSignedUrl(rp, 600);
          if (error || !data || !data.signedUrl) throw error || new Error('مفيش رابط للصورة');
          loading.remove();
          const link = document.createElement('a');
          link.href = data.signedUrl;
          link.target = '_blank';
          link.rel = 'noopener';
          link.style.cssText = 'display:block;text-decoration:none';
          const img = document.createElement('img');
          img.src = data.signedUrl;
          img.alt = 'إيصال الدفع';
          img.style.cssText =
            'width:100%;max-height:260px;object-fit:contain;border-radius:12px;' +
            'border:1px solid var(--border);background:var(--surface2)';
          link.appendChild(img);
          const open = el('div', null, 'اضغط الصورة تفتحها بالحجم الكامل ↗');
          open.className = 'receipt-open';
          receiptBox.appendChild(link);
          receiptBox.appendChild(open);
        } catch (e) {
          loading.remove();
          const bad = document.createElement('div');
          bad.textContent = 'الإيصال مرفوع بس الصورة مش راضية تفتح: ' + (e.message || '');
          bad.className = 'callout danger';
          receiptBox.appendChild(bad);
        }
      })();
    }
    if (bar && bar.parentNode === card) card.insertBefore(receiptBox, bar);
    else card.appendChild(receiptBox);

    // للأدمن: مسح الإيصال لوحده. الطلب نفسه بيفضل بحالته — مش بنمسحه هنا.
    if (rp) {
      const rm = document.createElement('button');
      rm.textContent = 'احذف الإيصال';
      rm.className = 'btn-del-receipt';
      rm.onclick = async () => {
        if (!await uiConfirm('تحذف صورة الإيصال دي نهائيًا من السيرفر؟ الطلب نفسه هيفضل زي ما هو.')) return;
        rm.disabled = true;
        try {
          const { error } = await sb.storage.from('receipts').remove([rp]);
          if (error) throw error;
          const nextPayload = Object.assign({}, p.payload || {});
          delete nextPayload.receipt_path;
          const { error: e2 } = await sb.from('payment_requests').update({ payload: nextPayload }).eq('id', p.id);
          if (e2) throw e2;
          toast('الإيصال اتشال');
          go('payments');
        } catch (e) {
          toast(e.message || String(e), true);
        } finally {
          rm.disabled = false;
        }
      };
      receiptBox.appendChild(rm);
    }
  });
  if (!rows.length) list.appendChild(emptyCard('مفيش طلبات دفع', 'طلبات الشحن ورسوم النشر بتظهر هنا أول ما صاحب جيم يبعت طلب.'));
  view.appendChild(list);
}

/* ---------- تقييمات الجيمات ---------- */
// التقييم بيتحسب من الصفوف نفسها. اللي هنا هو إخفاء تقييم مسيء بسبب مكتوب،
// مش مسحه — الصف بيفضل في قاعدة البيانات والرأي العام بيرجعه لو اتشال الإخفاء.
// تقييمات الجيمات — إخفاء التقييم للأدمن العام بس
async function ratingsView() {
  let rows = [];
  try {
    rows = await q('gym_ratings', (r) => r.order('created_at', { ascending: false }).limit(200));
  } catch (e) {
    view.appendChild(el('h2', null, 'تقييمات الجيمات'));
    view.appendChild(el('p', 'err', 'مش قادر أقرا التقييمات: ' + (e.message || '')));
    return;
  }
  let gymNames = {};
  try {
    const gs = await q('gyms', (r) => r.select('id,name').limit(500));
    gs.forEach((g) => (gymNames[g.id] = g.name));
  } catch (e) {}

  view.appendChild(el('h2', null, 'تقييمات الجيمات'));
  view.appendChild(
    el('p', 'muted', 'الإخفاء بيشيل التقييم من اللي المتدربين بيشوفوه، والصف بيفضل محفوظ بسبب الإخفاء.')
  );

  const shown = rows.filter((r) => !r.hidden).length;
  view.appendChild(el('p', 'muted', rows.length + ' تقييم — ظاهر ' + shown + ' ومخفي ' + (rows.length - shown)));

  if (!rows.length) {
    view.appendChild(el('p', 'muted', 'مفيش تقييمات لسه.'));
    return;
  }

  const list = el('div', 'list');
  rows.forEach((r) => {
    const acts = [];
    let reasonInput = null;
    if (!r.hidden) {
      reasonInput = document.createElement('input');
      reasonInput.placeholder = 'سبب الإخفاء (بيتسجل مع التقييم)';
      reasonInput.style.cssText = 'max-width:220px;margin:0 6px 0 0';
      acts.push(reasonInput);
    }
    acts.push(
      btn(r.hidden ? 'رجّعه' : 'اخفيه', r.hidden ? 'ok' : 'no', async () => {
        if (!r.hidden) {
          const reason = (reasonInput.value || '').trim();
          if (!reason) {
            toast('اكتب سبب الإخفاء الأول', true);
            return;
          }
          const { error } = await sb
            .from('gym_ratings')
            .update({ hidden: true, hidden_reason: reason, hidden_at: new Date().toISOString() })
            .eq('id', r.id);
          if (error) throw error;
        } else {
          const { error } = await sb
            .from('gym_ratings')
            .update({ hidden: false, hidden_reason: null, hidden_at: null })
            .eq('id', r.id);
          if (error) throw error;
        }
        go('ratings');
      })
    );
    list.appendChild(
      item(
        (gymNames[r.gym_id] || 'جيم') + ' — ' + '★'.repeat(Math.max(0, Math.min(5, r.stars || 0))),
        (r.comment ? r.comment + '\n' : '') +
          (r.hidden ? 'مخفي — السبب: ' + (r.hidden_reason || '') : 'ظاهر') +
          ' • ' + stamp(r.created_at),
        { text: r.hidden ? 'مخفي' : 'ظاهر', cls: r.hidden ? 'no' : 'ok' },
        acts
      )
    );
  });
  view.appendChild(list);
}

/* ---------- تنبيهات الحضور ---------- */
// تنبيه «احتيال محتمل»: حجز لسه مش متأكد بعد ما فترته خلصت، وقراية موقع
// من المتدرب جوه نطاق الجيم وقت الميعاد بتظهر هنا. مفيش مخالفة ولا قفل تلقائي:
// الإدارة هي اللي تتجاهل أو تتواصل أو تسجّل مخالفة يدوية.
const CAIRO = 'Africa/Cairo';
function cairoTime(v) {
  if (!v) return '—';
  try {
    return new Date(v).toLocaleTimeString('ar-EG', {
      timeZone: CAIRO, hour: '2-digit', minute: '2-digit',
    });
  } catch (e) {
    return '—';
  }
}
// يوم الزيارة جاي من الخادم بصيغة 2026-12-29، وكان بيظهر لاتيني جانب
// الميعاد اللي بأرقام عربية في نفس الكارت. بيوم واحد بنفس الشكل.
function dayAr(v) {
  if (!v) return '—';
  const d = String(v).slice(0, 10);
  try {
    return new Date(d + 'T12:00:00').toLocaleDateString('ar-EG');
  } catch (e) {
    return d;
  }
}
function cairoDate(v) {
  if (!v) return '—';
  try {
    return new Date(v).toLocaleDateString('ar-EG', { timeZone: CAIRO });
  } catch (e) {
    return '—';
  }
}

async function presenceAlertsView() {
  view.appendChild(el('h2', null, 'احتيال محتمل'));
  view.appendChild(
    el('p', 'muted',
      'تلات شروط مع بعض: (١) الحجز لسه مش متأكد بعد ما فترة الحجز خلصت، ' +
      '(٢) المتدرب بعت قراية موقع جوه نطاق الجيم، (٣) القراية وقتها جوه الميعاد نفسه. ' +
      'يعني الجيم كان المفروض يقفل الحجز ومقفلهوش، والمتدرب كان في المكان. ' +
      'تنبيه مش حكم')
  );

  const wrap = el('div');
  view.appendChild(wrap);

  async function act(id, action, note) {
    const { data, error } = await sb.rpc('admin_presence_alert_act', {
      p_alert_id: id, p_action: action, p_note: note || null,
    });
    if (error) throw error;
    return data;
  }

  async function draw() {
    wrap.innerHTML = '';
    wrap.appendChild(el('p', 'muted', 'بيحمّل…'));
    let res;
    try {
      const out = await sb.rpc('admin_presence_alerts', { p_status: null, p_limit: 200 });
      if (out.error) throw out.error;
      res = out.data || {};
    } catch (e) {
      wrap.innerHTML = '';
      wrap.appendChild(el('p', 'err', 'قراءة التنبيهات فشلت: ' + ((e && e.message) || e)));
      return;
    }
    wrap.innerHTML = '';

    const all = (res && res.alerts) || [];
    const fresh = all.filter((a) => a.status === 'new');
    const decided = all.filter((a) => a.status !== 'new');

    if (!fresh.length) wrap.appendChild(el('p', 'muted', 'مفيش تنبيه احتيال محتمل مستني دلوقتي.'));

    // تنبيه واحد لكل حجز: الحجز الواحد بيبعت كذا قراءة موقع، وكان بيطلع
    // تنبيهين وتلاتة لنفس الحجز بفرق دقيقتين. بنعرض أحدث قراءة بس،
    // وبنقول عدد القراءات، والقرار بيتطبق على كل تنبيهات الحجز.
    const byBooking = {};
    fresh.forEach((a) => {
      const key = String(a.booking_id || a.id);
      const cur = byBooking[key];
      if (!cur) {
        byBooking[key] = { main: a, ids: [a.id], reads: 1 };
        return;
      }
      cur.ids.push(a.id);
      cur.reads += 1;
      const curAt = new Date(cur.main.reading_at || 0).getTime();
      const thisAt = new Date(a.reading_at || 0).getTime();
      if (thisAt > curAt) cur.main = a;
    });
    const groups = Object.keys(byBooking).map((k) => byBooking[k]);

    groups.forEach((grp) => {
      const a = grp.main;
      const card = el('div', 'card');
      card.style.maxWidth = '820px';
      card.appendChild(el('h3', null, 'احتيال محتمل — ' + (a.gym_name || 'جيم') + (a.gym_area ? ' • ' + a.gym_area : '')));
      // حالة الحجز وقت التنبيه (ملغي / لسه محجوز / لم يتم التأكيد): الأدمن
      // بيقرر على دليل كامل. الخادم هو اللي بيبعتها — مفيش تخمين هنا.
      if (a.booking_status) {
        const words = {
          booked: 'الحجز لسه محجوز ومحدش أكده',
          cancelled: 'المتدرب كان ملغي الحجز',
          canceled: 'المتدرب كان ملغي الحجز',
          unconfirmed: 'الحجز وقته عدى ومحدش أكده',
        };
        card.appendChild(el('p', 'muted', words[a.booking_status] || ('حالة الحجز: ' + a.booking_status)));
      }
      // الحقول اللي الأدمن بيقرر بيها، كل واحد باسمه: من غيرها التنبيه مش دليل.
      const facts = el('div', 'facts');
      const fact = (k, v) => {
        const line = el('p', null);
        line.appendChild(el('b', null, k + ': '));
        line.appendChild(document.createTextNode(v));
        facts.appendChild(line);
      };
      // رقم المتدرب مابيتعرضش في أي قايمة (قانون أمير، ٢٦ ديسمبر ٢٠٢٦).
      fact('المتدرب', a.trainee_name || '—');
      fact('يوم الزيارة', dayAr(a.visit_date));
      fact('الميعاد', (a.slot_from ? cairoTime(a.slot_from) : '—') + ' — ' + (a.slot_to ? cairoTime(a.slot_to) : '—'));
      fact('قراية الموقع', cairoTime(a.reading_at) + ' يوم ' + cairoDate(a.reading_at));
      fact('المسافة من الجيم', a.distance_m == null ? '—' : Math.round(a.distance_m) + ' متر');
      fact('دقة القراية', a.accuracy_m == null ? '—' : Math.round(a.accuracy_m) + ' متر');
      // أكتر من قراءة لنفس الحجز: بنقولها عشان الأدمن يعرف إن ده مش تنبيه
      // زيادة، ده نفس الحجز بيتابع مكانه.
      if (grp.reads > 1) fact('قراءات الموقع', grp.reads + ' قراءة لنفس الحجز — المعروض أحدثها');
      fact('اتكتب التنبيه', cairoDate(a.detected_at));
      card.appendChild(facts);

      const row = el('div', 'row');
      row.appendChild(
        btn('تجاهل', '', async () => {
          // تأكيد صريح: الإقفال بيخفي التنبيه من القايمة، ومفيش زرار يرجّعه.
          if (!window.confirm(
            'هتقفل تنبيه الاحتيال للحجز' + (a.booking_code ? ' ' + a.booking_code : '') +
            ' (' + (a.trainee_name || 'متدرب') + ').\n' +
            (grp.reads > 1 ? 'ومعاه ' + grp.reads + ' قراءة موقع لنفس الحجز.\n' : '') +
            '\nمتأكد؟')) return;
          // كل تنبيهات الحجز تتقفل مع بعض، وإلا التنبيه يفضل ظاهر بعد القرار.
          for (let i = 0; i < grp.ids.length; i++) {
            await act(grp.ids[i], 'ignored', i === 0 ? null : 'قراءة مكررة لنفس الحجز');
          }
          toast('التنبيه اتقفل');
          await draw();
        })
      );
      row.appendChild(
        btn('تواصل مع المتدرب', '', async () => {
          const note = window.prompt('اكتب اللي حصل في التواصل (اختياري)', '');
          if (note === null) return;
          await act(a.id, 'contacted', note);
          for (let i = 1; i < grp.ids.length; i++) {
            await act(grp.ids[i], 'ignored', 'قراءة مكررة لنفس الحجز');
          }
          toast('التواصل اتسجل');
          await draw();
        })
      );
      row.appendChild(
        btn('سجّل مخالفة يدوية', 'no', async () => {
          const note = window.prompt('سبب المخالفة اليدوية', '');
          if (note === null) return;
          await act(a.id, 'violation', note);
          // مخالفة واحدة بس للحجز: الباقي بيتقفل كقراءة مكررة عشان مايتسجلش
          // مخالفتين لنفس الواقعة.
          for (let i = 1; i < grp.ids.length; i++) {
            await act(grp.ids[i], 'ignored', 'قراءة مكررة لنفس الحجز');
          }
          toast('المخالفة اتسجلت على الجيم');
          await draw();
        })
      );
      card.appendChild(row);
      wrap.appendChild(card);
    });

    if (decided.length) {
      const card = el('div', 'card');
      card.style.maxWidth = '820px';
      card.appendChild(el('h3', null, 'تنبيهات احتيال اتقرر فيها (' + decided.length + ')'));
      decided.slice(0, 30).forEach((a) => {
        const word = a.status === 'violation'
          ? 'اتسجلت مخالفة'
          : a.status === 'contacted'
            ? 'اتواصل معاه'
            : 'اتجاهل';
        card.appendChild(
          el('p', 'muted',
            (a.gym_name || 'جيم') + ' • ' + (a.trainee_name || '—') + ' • ' + word +
            ' • ' + cairoDate(a.detected_at) + (a.note ? ' • ' + a.note : ''))
        );
      });
      wrap.appendChild(card);
    }
  }

  await draw();
}

/* ---------- طلبات مكان الجيم ---------- */
// صاحب الجيم بيبعت طلب تغيير الدبوس بعد الموافقة (request_gym_point)،
// والقرار من هنا (admin_review_gym_point). الطلب هو المسار الوحيد: التريجر
// بيرفض تعديل الإحداثيات مباشرة بعد الموافقة.
async function gymPointsView() {
  view.appendChild(el('h2', null, 'طلبات مكان الجيم'));
  view.appendChild(
    el('p', 'muted',
      'صاحب الجيم بيثبت دبوسه وقت التسجيل. بعد الموافقة، تغيير المكان بيبقى طلب ' +
      'زي ده، والقرار هنا. الموافقة بتكتب النقطة على الجيم وبتسجّل إن الأدمن هو اللي حددها.')
  );

  const wrap = el('div');
  view.appendChild(wrap);

  async function draw() {
    wrap.innerHTML = '';
    wrap.appendChild(el('p', 'muted', 'بيحمّل…'));

    let reqs = [];
    try {
      reqs = await q('gym_point_requests', (r) =>
        r.select('id,gym_id,owner_id,lat,lng,note,status,reviewed_by,reviewed_at,created_at')
          .order('created_at', { ascending: false })
          .limit(100));
    } catch (e) {
      wrap.innerHTML = '';
      wrap.appendChild(el('p', 'err', 'قراءة الطلبات فشلت: ' + ((e && e.message) || e)));
      return;
    }
    wrap.innerHTML = '';

    const gymIds = [...new Set(reqs.map((r) => r.gym_id))];
    const gyms = {};
    if (gymIds.length) {
      const rows = await q('gyms', (r) => r.select('id,name,area,governorate,lat,lng,point_source').in('id', gymIds));
      rows.forEach((g) => (gyms[g.id] = g));
    }

    const pending = reqs.filter((r) => r.status === 'pending');
    const done = reqs.filter((r) => r.status !== 'pending');

    if (!pending.length) wrap.appendChild(el('p', 'muted', 'مفيش طلب مستني دلوقتي.'));

    pending.forEach((r) => {
      const g = gyms[r.gym_id] || {};
      const card = el('div', 'card');
      card.style.maxWidth = '760px';
      card.appendChild(el('h3', null, (g.name || 'جيم') + (g.area ? ' • ' + g.area : '')));
      card.appendChild(
        el('p', null, 'النقطة المطلوبة: ' + Number(r.lat).toFixed(5) + ', ' + Number(r.lng).toFixed(5))
      );
      if (g.lat != null && g.lng != null) {
        card.appendChild(
          el('p', 'muted', 'النقطة الحالية: ' + Number(g.lat).toFixed(5) + ', ' + Number(g.lng).toFixed(5))
        );
      }
      if (r.note) card.appendChild(el('p', 'muted', 'ملاحظة صاحب الجيم: ' + r.note));
      const link = document.createElement('a');
      link.href = 'https://www.google.com/maps/search/?api=1&query=' + r.lat + ',' + r.lng;
      link.target = '_blank';
      link.rel = 'noopener';
      link.className = 'btn';
      link.textContent = 'افتح النقطة المطلوبة';
      card.appendChild(link);

      const row = el('div', 'row');
      row.appendChild(
        btn('موافق على المكان', 'ok', async () => {
          const { error } = await sb.rpc('admin_review_gym_point', { p_request_id: r.id, p_action: 'approve' });
          if (error) throw error;
          toast('النقطة اتكتبت على الجيم');
          await draw();
        })
      );
      row.appendChild(
        btn('رفض الطلب', 'no', async () => {
          const { error } = await sb.rpc('admin_review_gym_point', { p_request_id: r.id, p_action: 'reject' });
          if (error) throw error;
          toast('الطلب اترفض');
          await draw();
        })
      );
      card.appendChild(row);
      wrap.appendChild(card);
    });

    if (done.length) {
      const card = el('div', 'card');
      card.style.maxWidth = '760px';
      card.appendChild(el('h3', null, 'طلبات اتقرر فيها (' + done.length + ')'));
      done.slice(0, 20).forEach((r) => {
        const g = gyms[r.gym_id] || {};
        card.appendChild(
          el('p', 'muted',
            (g.name || 'جيم') + ' • ' + (r.status === 'approved' ? 'اتوافق عليها' : 'مرفوضة') +
            ' • ' + Number(r.lat).toFixed(4) + ', ' + Number(r.lng).toFixed(4) +
            ' • ' + new Date(r.created_at).toLocaleDateString('ar-EG'))
        );
      });
      wrap.appendChild(card);
    }
  }

  await draw();
}

/* ---------- طلبات تعديل بيانات الجيم ---------- */
// ميجريشن ١٨٠: صاحب الجيم بقى بيعدّل بياناته بطلب، والبيانات ما بتتغيّرش
// لحد ما الإدارة توافق. القرار من هنا (admin_decide_gym_edit): الموافقة
// بتطبّق الحقول اللي اتسجلت وقت الطلب، والرفض لازم يكون بسببه.
const GYM_EDIT_FIELDS = {
  name: 'اسم الجيم',
  governorate: 'المحافظة',
  area: 'المنطقة',
  address: 'العنوان',
  phone: 'رقم موبايل الجيم',
  open_time: 'ميعاد الفتح',
  close_time: 'ميعاد الغلق',
};

function gymEditValue(k, v) {
  if (v == null || v === '') return '—';
  return String(v);
}

async function gymEditRequestsView() {
  view.appendChild(el('h2', null, 'طلبات تعديل الجيمات'));
  view.appendChild(
    el('p', 'muted',
      'صاحب الجيم بيعدّل بياناته من التطبيق، والتعديل بيوصل هنا كطلب. ' +
      'البيانات ما بتتغيّرش قبل الموافقة، والرفض لازم يكون بسببه عشان صاحب الجيم يعرف يظبط إيه.')
  );

  const wrap = el('div');
  view.appendChild(wrap);

  // حالة الرفض: الطلب اللي خانته مفتوحة، اللي اتكتب فيها، ورسالة الخطأ
  // اللي بتظهر جوه الكارت (مش alert) لو حاول يأكد من غير سبب.
  let rejectOpenFor = null;
  const rejectDraft = {};
  const rejectError = {};

  async function draw() {
    wrap.innerHTML = '';
    wrap.appendChild(el('p', 'muted', 'بيحمّل…'));

    let reqs = [];
    try {
      reqs = await q('gym_edit_requests', (r) =>
        r.select('id,gym_id,requested_by,status,changes,created_at,decided_at,decided_by,reject_reason')
          .order('created_at', { ascending: false })
          .limit(100));
    } catch (e) {
      wrap.innerHTML = '';
      wrap.appendChild(el('p', 'err', 'قراءة الطلبات فشلت: ' + ((e && e.message) || e)));
      return;
    }
    wrap.innerHTML = '';

    const gymIds = [...new Set(reqs.map((r) => r.gym_id))];
    const whoIds = [...new Set(reqs.map((r) => r.requested_by).filter(Boolean))];
    const gyms = {};
    if (gymIds.length) {
      const rows = await q('gyms', (r) => r.select('id,name,area,governorate').in('id', gymIds));
      rows.forEach((g) => (gyms[g.id] = g));
    }
    const who = {};
    if (whoIds.length) {
      const rows = await q('profiles', (r) => r.select('id,phone,full_name').in('id', whoIds));
      rows.forEach((p) => (who[p.id] = p));
    }

    const pending = reqs.filter((r) => r.status === 'pending');
    const done = reqs.filter((r) => r.status !== 'pending');

    const stats = el('div', 'row');
    stats.appendChild(el('p', 'muted', 'طلبات مستنية: ' + pending.length));
    wrap.appendChild(stats);

    if (!pending.length) {
      wrap.appendChild(el('p', 'muted', 'مفيش طلب تعديل مستني دلوقتي.'));
    }

    pending.forEach((r) => {
      const g = gyms[r.gym_id] || {};
      const p = who[r.requested_by] || {};
      const card = el('div', 'card');
      card.style.maxWidth = '760px';
      card.appendChild(el('h3', null, g.name || 'جيم'));
      const place = [g.governorate, g.area].filter(Boolean).join(' • ');
      if (place) card.appendChild(el('p', 'muted', place));
      card.appendChild(
        el('p', 'muted',
          'الطلب من: ' + (p.full_name || p.phone || 'صاحب الجيم') +
          (p.phone && p.full_name ? ' • ' + p.phone : '') +
          ' • ' + new Date(r.created_at).toLocaleString('ar-EG'))
      );

      const changes = r.changes && typeof r.changes === 'object' ? r.changes : {};
      const keys = Object.keys(changes);
      if (!keys.length) card.appendChild(el('p', 'muted', 'الطلب من غير حقول.'));
      keys.forEach((k) => {
        const c = changes[k] || {};
        const line = el('div');
        line.appendChild(el('p', null, (GYM_EDIT_FIELDS[k] || k) + ':'));
        line.appendChild(
          el('p', null,
            gymEditValue(k, c.old) + '  ←  ' + gymEditValue(k, c.new))
        );
        card.appendChild(line);
      });

      const row = el('div', 'row');
      row.appendChild(
        btn('موافق على التعديل', 'ok', async () => {
          const { error } = await sb.rpc('admin_decide_gym_edit', {
            p_request: r.id,
            p_approve: true,
            p_reason: null,
          });
          if (error) throw error;
          toast('التعديل اتطبق على الجيم');
          await draw();
        })
      );
      row.appendChild(
        btn('رفض التعديل', 'no', async () => {
          // بنفتح خانة السبب جوه الكارت بدل نافذة المتصفح: السبب بيتكتب
          // وبيبان قبل التأكيد، ومحاولة التأكيد من غيره بتطلع تنبيه جوه الكارت.
          rejectOpenFor = rejectOpenFor === r.id ? null : r.id;
          delete rejectError[r.id];
          await draw();
        })
      );
      card.appendChild(row);

      if (rejectOpenFor === r.id) {
        const box = el('div');
        box.style.cssText = 'margin-top:10px;padding-top:10px;border-top:1px solid var(--border)';

        const reasonInput = document.createElement('input');
        reasonInput.type = 'text';
        reasonInput.id = 'rejectReason-' + r.id;
        reasonInput.placeholder = 'سبب الرفض (لازم — صاحب الجيم بيشوفه)';
        reasonInput.value = rejectDraft[r.id] || '';
        reasonInput.setAttribute('aria-label', 'سبب رفض طلب التعديل');
        reasonInput.oninput = () => {
          rejectDraft[r.id] = reasonInput.value;
          // أي كتابة بتشيل رسالة الخطأ: المستخدم بيصحح اللي اتقال عليه.
          if (rejectError[r.id]) {
            delete rejectError[r.id];
            const e = box.querySelector('.err');
            if (e) e.remove();
          }
        };
        box.appendChild(reasonInput);

        if (rejectError[r.id]) {
          const msg = el('p', 'err', rejectError[r.id]);
          msg.id = 'rejectErr-' + r.id;
          box.appendChild(msg);
        }

        const btns = el('div', 'row');
        btns.style.marginTop = '8px';
        btns.appendChild(
          btn('تأكيد الرفض', 'no', async () => {
            const check = godgyGymRejectReason(rejectDraft[r.id] || '');
            if (!check.ok) {
              // مفيش نداء للسيرفر: السبب إجباري والرسالة جوه الكارت.
              rejectError[r.id] = check.error;
              await draw();
              return;
            }
            const { error } = await sb.rpc('admin_decide_gym_edit', {
              p_request: r.id,
              p_approve: false,
              p_reason: check.reason,
            });
            if (error) throw error;
            delete rejectDraft[r.id];
            delete rejectError[r.id];
            rejectOpenFor = null;
            toast('الطلب اترفض والسبب اتبعت لصاحب الجيم');
            await draw();
          })
        );
        btns.appendChild(
          btn('إلغاء', '', async () => {
            delete rejectDraft[r.id];
            delete rejectError[r.id];
            rejectOpenFor = null;
            await draw();
          })
        );
        box.appendChild(btns);
        card.appendChild(box);
      }

      wrap.appendChild(card);
    });

    if (done.length) {
      const card = el('div', 'card');
      card.style.maxWidth = '760px';
      card.appendChild(el('h3', null, 'طلبات اتقرر فيها (' + done.length + ')'));
      done.slice(0, 20).forEach((r) => {
        const g = gyms[r.gym_id] || {};
        const p = who[r.requested_by] || {};
        const st = r.status === 'approved'
          ? 'اتوافق عليها'
          : r.status === 'rejected' ? 'مرفوضة' : 'اتسحبت (طلب أحدث)';
        card.appendChild(
          el('p', 'muted',
            (g.name || 'جيم') + ' • ' + st +
            ' • ' + (p.full_name || p.phone || '') +
            ' • ' + new Date(r.created_at).toLocaleDateString('ar-EG') +
            (r.reject_reason ? ' • السبب: ' + r.reject_reason : ''))
        );
      });
      wrap.appendChild(card);
    }
  }

  await draw();
}

/* ---------- المخالفات ---------- */
// الشاشة نفسها بترسم في ملف الحماية لأنه هو اللي عارف مين المدير العام ومين المساعد.
async function violationsView() {
  if (typeof window.godgyViolations !== 'function') {
    view.appendChild(el('h2', null, 'المخالفات'));
    view.appendChild(el('p', 'err', 'شاشة المخالفات مش متاحة في النسخة دي.'));
    return;
  }
  view.appendChild(await window.godgyViolations());
}

/* ---------- العمولة ---------- */
// العمولة وقيمة تنبيه الرصيد — التعديل للأدمن العام بس (commission_settings)
async function commissionView() {
  const { data: s } = await sb.from('commission_settings').select('*').maybeSingle();
  const rows = await q('commissions', (r) => r.order('created_at', { ascending: false }).limit(50));
  view.appendChild(el('h2', null, 'العمولة'));
  view.appendChild(
    el(
      'p',
      'muted',
      'النسبة بتتخصم من محفظة صاحب الجيم وقت تأكيد العملية، مرة واحدة، وما بتترجعش. ' +
        'مثال: عملية بـ100 ج.م ونسبة 2% — بيتخصم 2 ج.م من محفظة الجيم، والجيم بياخد باقي فلوس العملية زي ما هي. ' +
        'مفيش جزء من العمولة بيرجع للجيم.'
    )
  );

  // نسبة كل نوع خدمة: هي اللي بتتحسب فعلاً على أي عملية. الكارت نفسه بيترسم من
  // ملف الحماية لأنه هو اللي عارف مين الأدمن العام ومين المساعد.
  if (typeof window.godgyCommissionRates === 'function') {
    view.appendChild(await window.godgyCommissionRates(s));
  } else {
    const fallback = el('div', 'card');
    fallback.style.maxWidth = '560px';
    fallback.appendChild(el('h2', null, 'نسبة كل نوع خدمة'));
    fallback.appendChild(
      el('p', 'muted', 'النسبة العامة الحالية: ' + (s && s.percent != null ? s.percent + '%' : 'مش متحددة') + '. شاشة النسب لكل نوع مش متاحة في النسخة دي.')
    );
    view.appendChild(fallback);
  }

  // فلوس التجميد وإعادة البيع: خمسة أرقام، كل رقم بمثال حي بالجنيه.
  if (typeof window.godgyMoneySettings === 'function') {
    view.appendChild(await window.godgyMoneySettings());
  }

  // صلاحية كود إعادة البيع: صف في app_settings (key = resale_code_hours)،
  // والسيرفر بيقراه وقت توليد الكود. مفيش صف = 24 ساعة افتراضي على السيرفر،
  // وده مش نفس إننا مش قادرين نقرا.
  const codeCard = el('div', 'card');
  codeCard.style.maxWidth = '560px';
  codeCard.appendChild(el('h2', null, 'صلاحية كود إعادة البيع'));
  codeCard.appendChild(
    el('p', 'muted',
      'الكود اللي بيتولد لإعادة بيع الاشتراك بيفضل شغال المدة دي بالساعات وبعدها لازم كود جديد. ' +
      'السيرفر بيقرا الرقم من app_settings.resale_code_hours، ولو الصف مش موجود بيستخدم 24 ساعة.')
  );
  let codeRow = null;
  let codeReadFailed = false;
  try {
    const cr = await q('app_settings', (r) => r.eq('key', 'resale_code_hours').limit(1));
    codeRow = cr[0] || null;
  } catch (e) {
    codeReadFailed = true;
  }
  if (codeReadFailed) {
    codeCard.appendChild(el('p', 'err', 'مش قادرين نقرا الإعداد من السيرفر — مش معناها إنه مش متسجل. حدّث الصفحة وجرّب تاني.'));
  } else if (!codeRow) {
    codeCard.appendChild(el('p', 'muted', 'مفيش صف متسجل، والسيرفر شغال بالافتراضي 24 ساعة. الحفظ هنا بيسجل الرقم بشكل صريح.'));
  }
  codeCard.appendChild(el('label', null, 'المدة بالساعات'));
  const codeIn = document.createElement('input');
  codeIn.type = 'number';
  codeIn.step = '1';
  codeIn.min = '1';
  codeIn.max = '720';
  codeIn.value = codeRow && codeRow.value != null && String(codeRow.value).trim() !== '' ? String(codeRow.value) : '24';
  codeCard.appendChild(codeIn);
  codeCard.appendChild(
    btn('حفظ المدة', 'primary', async () => {
      const raw = String(codeIn.value == null ? '' : codeIn.value).trim();
      const val = raw === '' ? NaN : Number(raw);
      if (!isFinite(val) || val < 1 || val > 720 || Math.round(val) !== val) {
        toast('اكتب عدد ساعات صحيح من 1 لـ 720.', true);
        return;
      }
      const want = Math.round(val);
      const up = await sb.from('app_settings').upsert({ key: 'resale_code_hours', value: String(want), updated_at: new Date().toISOString() });
      if (up.error) throw up.error;
      const rb = await q('app_settings', (r) => r.eq('key', 'resale_code_hours').limit(1));
      const saved = rb[0] && rb[0].value != null ? Number(rb[0].value) : null;
      if (saved == null || saved !== want) {
        toast('السيرفر ما حفظش المدة. راجع الرقم قبل ما تكمل.', true);
        return;
      }
      toast('اتحفظت صلاحية الكود: ' + saved + ' ساعة');
      go('commission');
    })
  );
  view.appendChild(codeCard);

  // تنبيه الرصيد: القيمة اللي عندها بيتعرض تنبيه لصاحب الجيم.
  // الحجز نفسه بيتقفل عند صفر (guard_booking_balance)، مش عند الرقم ده.
  const balCard = el('div', 'card');
  balCard.style.maxWidth = '560px';
  balCard.appendChild(el('h2', null, 'تنبيه رصيد الباقة'));
  balCard.appendChild(
    el(
      'p',
      'muted',
      'لما رصيد محفظة الجيم يوصل للرقم ده، بيتعرض لصاحب الجيم تنبيه إنه لازم يشحن الباقة. ' +
        'الحجز بيتقفل خالص عند صفر، مش عند الرقم ده.'
    )
  );
  balCard.appendChild(el('label', null, 'قيمة التنبيه (ج.م)'));
  const balIn = document.createElement('input');
  balIn.type = 'number';
  balIn.step = '1';
  balIn.min = '0';
  balIn.value = s && s.low_balance_threshold != null ? s.low_balance_threshold : 300;
  balCard.appendChild(balIn);
  balCard.appendChild(
    el(
      'p',
      'muted',
      'القيمة الحالية: ' +
        (s && s.low_balance_threshold != null ? s.low_balance_threshold + ' ج.م' : 'مش متحددة')
    )
  );
  balCard.appendChild(
    btn('حفظ قيمة التنبيه', 'primary', async () => {
      const v = Number(balIn.value);
      if (!isFinite(v) || v < 0) {
        toast('اكتب رقم صحيح، صفر أو أكتر', true);
        return;
      }
      const { error } = await sb
        .from('commission_settings')
        .update({ low_balance_threshold: Math.round(v), updated_at: new Date().toISOString() })
        .eq('id', true);
      if (error) throw error;
      toast('قيمة التنبيه اتحفظت');
      go('commission');
    })
  );
  view.appendChild(balCard);

  const adsCard = el('div', 'card');
  adsCard.style.maxWidth = '560px';
  adsCard.appendChild(el('h2', null, 'الإعلانات والتسويق — مبلغ ثابت بالجنيه'));
  adsCard.appendChild(
    el(
      'p',
      'muted',
      'أول ما توافق على جيم جديد، المبلغ ده بيتحول لمحفظة صاحبه مرة واحدة، كسطر في الكشف اسمه «مكافأة تسجيل»، وبيتصرف بعد كده على عمولات الدخول العادية. صفر يعني مفيش مكافأة، والجيم المرفوض ماياخدش حاجة.'
    )
  );
  adsCard.appendChild(
    el(
      'p',
      'muted',
      'سعر نشر الإعلانات والعروض مش هنا: بيتحدد في شاشة «الأسعار والباقات» حسب عدد الأيام، وهو اللي بيتخصم من محفظة صاحب الإعلان.'
    )
  );
  adsCard.appendChild(el('label', null, 'مكافأة تسجيل الجيم (ج.م)'));
  const welcomeIn = document.createElement('input');
  welcomeIn.type = 'number';
  welcomeIn.step = '50';
  welcomeIn.min = '0';
  welcomeIn.value = s && s.welcome_bonus != null ? s.welcome_bonus : 500;
  adsCard.appendChild(welcomeIn);
  adsCard.appendChild(
    btn('حفظ مكافأة التسجيل', 'primary', async () => {
      const raw = String(welcomeIn.value == null ? '' : welcomeIn.value).trim();
      const val = raw === '' ? NaN : Number(raw);
      if (!isFinite(val) || val < 0) { toast('اكتب مبلغ صحيح، صفر أو أكتر.', true); return; }
      const want = Math.round(val);
      const up = await sb.from('commission_settings').upsert({ id: true, welcome_bonus: want, updated_at: new Date().toISOString() });
      if (up.error) throw up.error;
      const rb = await q('commission_settings', (r) => r.limit(1));
      const saved = rb[0] && rb[0].welcome_bonus != null ? Number(rb[0].welcome_bonus) : null;
      if (saved == null || Math.abs(saved - want) > 0.001) { toast('السيرفر ما حفظش المكافأة. راجع الرقم قبل ما تكمل.', true); return; }
      toast('اتحفظت مكافأة التسجيل: ' + money(saved));
      go('commission');
    })
  );
  view.appendChild(adsCard);

  const list = el('div', 'list');
  rows.forEach((c) => {
    list.appendChild(
      item(
        `${c.label} — ${money(c.total)}`,
        `أساس ${money(c.base)} • العمولة ${money(c.total)} • النسبة ${c.percent}% • ${stamp(c.created_at)}`,
        { text: kindAr(c.kind), cls: '' }
      )
    );
  });
  if (!rows.length) list.appendChild(el('p', 'muted', 'مفيش عمولات مسجلة لسه.'));
  view.appendChild(el('h2', null, 'آخر العمولات'));
  view.appendChild(list);
}

/* ---------- الإعلانات والعروض ---------- */
// الإعلانات — النشر بعد موافقة الدفع، من هنا إيقاف/إرجاع بس. العروض للعرض بس
// (بتتنشر فورًا من التطبيق بعد خصم الرسم، ومفيش موافقة ولا إيقاف من اللوحة).
async function adsView() {
  const ads = await q('ads', (r) => r.order('created_at', { ascending: false }).limit(100));
  const offers = await q('offers', (r) => r.order('created_at', { ascending: false }).limit(100));
  let gyms = [];
  try {
    gyms = await q('gyms');
  } catch (e) {
    gyms = [];
  }
  const gymName = (id) => (gyms.find((g) => g.id === id) || {}).name || '';
  // بيانات اللي قدّم الإعلان: الاسم والتليفون من profiles. من غيرها الإدارة
  // بتوافق على عنوان وأرقام من غير ما تعرف مين صاحب الإعلان.
  let adUsers = [];
  try {
    const adUserIds = [...new Set(ads.map((a) => a.user_id).filter(Boolean))];
    if (adUserIds.length) adUsers = await q('profiles', (r) => r.in('id', adUserIds));
  } catch (e) {
    adUsers = [];
  }
  const adUser = (id) => adUsers.find((u) => u.id === id) || {};
  // صورة الإعلان في بكت عام (ad-images) — المسار من عمود image_path.
  const adImageUrl = (p) =>
    p ? window.GODGY_SUPABASE.url + '/storage/v1/object/public/ad-images/' + p : '';
  view.appendChild(el('h2', null, 'الإعلانات والعروض'));
  view.appendChild(el('p', 'muted', 'المراجعة قبل النشر. المنشور بس هو اللي بيظهر في التطبيق.'));
  // رسوم النشر من الجدول اللي السيرفر بيحصّل منه فعلاً (publish_fees)، والمبلغ
  // اللي اتخصم بيتسجل في fee_paid. مفيش رقم من عندنا هنا.
  let feeRows = [];
  try { feeRows = await q('publish_fees', (r) => r.limit(200)); } catch (e) { feeRows = []; }
  const feeFor = (kind, days) => {
    const row = feeRows.find((f) => f.kind === kind && Number(f.days) === Number(days));
    return row ? Number(row.amount) : null;
  };
  const chargedFor = (row, kind) => (row.fee_paid != null ? Number(row.fee_paid) : feeFor(kind, row.days));
  const feeText = (row, kind) => (chargedFor(row, kind) == null ? '—' : money(chargedFor(row, kind)));
  view.appendChild(
    el(
      'p',
      'muted',
      'الرسوم اللي بتتخصم من صاحب الإعلان هي اللي في شاشة «الأسعار والباقات» حسب عدد الأيام. الرقم اللي تحت كل إعلان هو اللي اتسجل على السيرفر فعلًا.'
    )
  );

  const adsList = el('div', 'list');
  ads.forEach((a) => {
    const acts = [];
    // الموافقة على الإعلان ملك السيرفر (approve_ad): بيتأكد من طلب الدفع والإيصال
    // وبيسجل عمولة ad_fee، وبيحط الحالة approved. مفيش حالة بتتكتب من المتصفح.
    const adErr = el('div');
    if (a.status === 'pending') {
      acts.push(
        btn('نشر', 'ok', async () => {
          adErr.innerHTML = '';
          const res = await sb.rpc('approve_ad', { p_ad_id: a.id });
          const msg = res && res.error
            ? (res.error.message || String(res.error))
            : (res && res.data && res.data.ok === true
                ? ''
                : ((res && res.data && (res.data.message || res.data.error)) || 'السيرفر رفض الموافقة من غير رسالة'));
          if (msg) {
            adErr.appendChild(el('p', 'err', 'السيرفر رفض النشر: ' + msg));
            return;
          }
          const d = (res && res.data) || {};
          if (typeof toast === 'function') {
            toast(d.already
              ? 'الإعلان مقبول بالفعل — مفيش تغيير'
              : 'الإعلان اتقبل — رسوم النشر المسجلة ' + money(d.paid_amount || 0));
          }
          go('ads');
        }),
        btn('رفض', 'no', async () => {
          const { error } = await sb.from('ads').update({ status: 'rejected' }).eq('id', a.id);
          if (error) throw error;
          go('ads');
        })
      );
    } else if (a.status === 'approved' || a.status === 'published') {
      // السيرفر بيحط 'approved' (مش 'published')، فزرار الإيقاف كان مايظهرش
      // خالص. دلوقتي بيظهر على الحالتين، وبيوقف/يشغّل عن طريق دالة السيرفر
      // اللي بتحسب ثواني الإيقاف (قرار أمير، ٢٦ ديسمبر ٢٠٢٦).
      const paused = !!a.paused_at;
      acts.push(
        btn(paused ? 'تشغيل الإعلان' : 'إيقاف الإعلان', paused ? 'ok' : 'no', async () => {
          adErr.innerHTML = '';
          const res = await sb.rpc('admin_set_ad_paused', { p_ad_id: a.id, p_paused: !paused });
          const msg = res && res.error
            ? (res.error.message || String(res.error))
            : ((res && res.data && res.data.ok === true)
                ? ''
                : ((res && res.data && (res.data.message || res.data.error)) || 'السيرفر رفض الإيقاف من غير رسالة'));
          if (msg) { adErr.appendChild(el('p', 'err', 'السيرفر رفض: ' + msg)); return; }
          toast(paused ? 'الإعلان رجع للعرض' : 'الإعلان اتوقف — مش بيظهر للمتدربين');
          go('ads');
        })
      );
    }
    // حذف الإعلان: للإدارة، من أي حالة.
    acts.push(
      btn('حذف الإعلان', 'no', async () => {
        adErr.innerHTML = '';
        if (!(await uiConfirm('حذف الإعلان نهائي؟'))) return;
        const res = await sb.rpc('admin_delete_ad', { p_ad_id: a.id });
        const msg = res && res.error
          ? (res.error.message || String(res.error))
          : ((res && res.data && res.data.ok === true)
              ? ''
              : ((res && res.data && (res.data.message || res.data.error)) || 'السيرفر رفض الحذف من غير رسالة'));
        if (msg) { adErr.appendChild(el('p', 'err', 'السيرفر رفض: ' + msg)); return; }
        toast('الإعلان اتحذف');
        go('ads');
      })
    );
    const who = adUser(a.user_id);
    const adCard = item(
      a.title,
      `${a.is_owner ? 'صاحب جيم' : 'متدرب'} • السعر ${money(a.price)} • المدة ${a.days} يوم` +
        ` • الرسم المسجل للمدة دي: ${feeText(a, 'ad')}`,
      { text: statusAr(a.status), cls: statusCls(a.status) },
      acts
    );
    // صورة الإعلان: القرار على اللي هيتنشر، فلازم الصورة تبان هنا.
    const imgUrl = adImageUrl(a.image_path);
    if (imgUrl) {
      const im = document.createElement('img');
      im.src = imgUrl;
      im.alt = a.title || '';
      im.loading = 'lazy';
      im.style.cssText =
        'width:100%;max-width:320px;border-radius:12px;margin-top:10px;display:block';
      adCard.appendChild(im);
    }
    // نص الإعلان كامل + مين قدّمه: الاسم والتليفون، عشان الموافقة تبقى على معلومة.
    const facts = el('div', 's');
    facts.style.whiteSpace = 'pre-line';
    facts.textContent =
      (a.details ? 'النص: ' + a.details + '\n' : '') +
      'اللي قدّمه: ' + (who.full_name || '—') +
      ' • تليفون: ' + (a.phone || who.phone || '—') +
      '\nاتعمل: ' + stamp(a.created_at);
    adCard.appendChild(facts);
    adCard.appendChild(adErr);
    adsList.appendChild(adCard);
  });
  if (!ads.length) adsList.appendChild(el('p', 'muted', 'مفيش إعلانات.'));
  view.appendChild(el('h2', null, 'الإعلانات'));
  view.appendChild(adsList);

  const offList = el('div', 'list');
  offers.forEach((o) => {
    // العرض بيتنشر فورًا من التطبيق بعد خصم الرسم (owner_publish_offer) — مفيش
    // نشر ولا رفض ولا إيقاف من اللوحة، والقايمة للعرض بس.
    offList.appendChild(
      item(
        `${money(o.price)} — عرض${gymName(o.gym_id) ? ' في ' + gymName(o.gym_id) : ''}`,
        `${o.days} يوم${o.base_price ? ` • قبل العرض ${money(o.base_price)}` : ''} • الرسم المسجل ${feeText(o, 'offer')} • ${stamp(o.created_at)}`,
        { text: statusAr(o.status), cls: statusCls(o.status) }
      )
    );
  });
  if (!offers.length) offList.appendChild(el('p', 'muted', 'مفيش عروض.'));
  view.appendChild(el('h2', null, 'عروض اليوم'));
  view.appendChild(offList);
}

/* ---------- المستخدمين ---------- */
// المستخدمون وصلاحيات المساعدين — إدارة الفريق للأدمن العام
async function usersView() {
  view.appendChild(el('h2', null, 'المستخدمين'));

  let rows = [];
  let emailsOk = true;
  try {
    const { data, error } = await sb.rpc('admin_list_users');
    if (error) throw error;
    rows = (data || []).map((u) => ({
      id: u.id,
      full_name: u.full_name,
      role: u.role,
      phone: u.phone,
      created_at: u.created_at,
      email: u.email,
      gyms: u.gyms,
    }));
  } catch (e) {
    emailsOk = false;
    const profs = await q('profiles', (r) => r.order('created_at', { ascending: false }).limit(300));
    rows = profs.map((p) => ({ ...p, email: '', gyms: '' }));
  }

  const box = el('div', 'row');
  box.style.margin = '10px 0';
  const search = document.createElement('input');
  search.placeholder = 'دوّر بالاسم أو الموبايل أو البريد';
  search.style.maxWidth = '320px';
  box.appendChild(search);
  view.appendChild(box);
  if (!emailsOk) {
    view.appendChild(
      el('p', 'muted', 'عمود البريد مش متاح — دالة admin_list_users لسه متعملتش على السيرفر.')
    );
  }
  const counter = el('p', 'muted', '');
  view.appendChild(counter);

  const table = el('table', 'users-table');
  const head = el('tr');
  ['الاسم', 'البريد', 'الدور', 'الموبايل', 'الجيم', 'تاريخ التسجيل'].forEach((h) =>
    head.appendChild(el('th', null, h))
  );
  table.appendChild(head);
  const body = el('tbody');
  table.appendChild(body);
  view.appendChild(table);
  const cards = el('div', 'list users-cards');
  view.appendChild(cards);

  const roleSel = (u) => {
    const sel = document.createElement('select');
    ['trainee', 'owner', 'admin'].forEach((r) => {
      const o = document.createElement('option');
      o.value = r;
      o.textContent = roleAr(r);
      if (u.role === r) o.selected = true;
      sel.appendChild(o);
    });
    sel.onchange = async () => {
      const next = sel.value;
      if (next === u.role) return;
      const ok = await uiConfirm(`تحويل ${u.full_name || u.email || 'الحساب'} لـ ${roleAr(next)}؟`);
      if (!ok) {
        sel.value = u.role;
        return;
      }
      sel.disabled = true;
      const res = await sb.from('profiles').update({ role: next }).eq('id', u.id).select();
      sel.disabled = false;
      if (res.error) {
        toast('السيرفر رفض تغيير الدور: ' + res.error.message, true);
        sel.value = u.role;
        return;
      }
      if (!res.data || !res.data.length) {
        toast('السيرفر ما حفظش الدور — التعديل للأدمن العام بس.', true);
        sel.value = u.role;
        return;
      }
      // قراءة تانية من السيرفر: اللي بيتعرض هو اللي اتخزن فعلًا، مش اللي اتختار.
      const rb = await sb.from('profiles').select('role').eq('id', u.id).maybeSingle();
      const savedRole = (rb && !rb.error && rb.data) ? rb.data.role : null;
      if (!savedRole) {
        toast('مش قادرين نتأكد من الدور بعد الحفظ — راجع القايمة.', true);
        draw(search.value);
        return;
      }
      if (savedRole !== next) {
        toast('السيرفر خزّن دور مختلف: ' + roleAr(savedRole), true);
      } else {
        toast('بقى ' + roleAr(savedRole) + ' — اتقرا من السيرفر.');
      }
      u.role = savedRole;
      draw(search.value);
    };
    return sel;
  };

  const draw = (filter) => {
    body.innerHTML = '';
    cards.innerHTML = '';
    const f = (filter || '').trim().toLowerCase();
    const list = f
      ? rows.filter((u) =>
          [u.full_name, u.phone, u.email].some((v) => (v || '').toLowerCase().includes(f))
        )
      : rows;
    counter.textContent = list.length === rows.length
      ? rows.length + ' حسابات'
      : list.length + ' من ' + rows.length + ' حسابات';
    list.forEach((u) => {
      const tr = el('tr');
      tr.appendChild(el('td', null, u.full_name || '—'));
      tr.appendChild(el('td', null, u.email || '—'));
      const roleCell = el('td');
      roleCell.appendChild(roleSel(u));
      tr.appendChild(roleCell);
      tr.appendChild(el('td', null, u.phone || '—'));
      const gymCell = el('td');
      if (u.gyms) {
        gymCell.appendChild(
          btn(u.gyms, '', async () => go('gyms', { owner: u.id }))
        );
      } else {
        gymCell.textContent = '—';
      }
      tr.appendChild(gymCell);
      tr.appendChild(el('td', null, dayOnly(u.created_at)));
      body.appendChild(tr);

      const card = el('div', 'item');
      card.appendChild(el('div', 't', u.full_name || u.email || '—'));
      const lines = [];
      if (u.email) lines.push('البريد: ' + u.email);
      lines.push('الدور: ' + roleAr(u.role));
      lines.push('الموبايل: ' + (u.phone || '—'));
      lines.push('الجيم: ' + (u.gyms || '—'));
      lines.push('اتسجل: ' + dayOnly(u.created_at));
      card.appendChild(el('div', 's', lines.join('\n')));
      // السطور فوق هي السجل. التحكم تحت في صف واحد بعنوان واضح، عشان
      // مايبانش كنسخة تانية من نفس البيانات.
      card.appendChild(el('div', 'flabel', 'تغيير الدور أو الجيم'));
      const crow = el('div', 'row');
      crow.style.alignItems = 'center';
      crow.appendChild(roleSel(u));
      if (u.gyms) crow.appendChild(btn(u.gyms, '', async () => go('gyms', { owner: u.id })));
      card.appendChild(crow);
      cards.appendChild(card);
    });
    if (!list.length) {
      const tr = el('tr');
      const td = el('td', null, 'مفيش نتايج.');
      td.colSpan = 6;
      tr.appendChild(td);
      body.appendChild(tr);
    }
  };
  search.oninput = () => draw(search.value);
  draw('');
}

/* ---------- تقارير ---------- */
// الرئيسية والتقارير — أرقام مجمّعة من السيرفر
async function reportsView() {
  const ranges = [
    ['today', 'اليوم', 1],
    ['week', '7 أيام', 7],
    ['month', '30 يوم', 30],
    ['all', 'الكل', 0],
  ];
  let range = 'week';

  view.appendChild(el('h2', null, 'تقارير'));
  const chips = el('div', 'row');
  chips.style.margin = '10px 0';
  const body = el('div');
  view.appendChild(chips);
  view.appendChild(body);

  const draw = async () => {
    body.innerHTML = '';
    body.appendChild(el('p', 'muted', 'بيحمّل…'));
    const commissions = await q('commissions', (r) => r.order('created_at', { ascending: false }).limit(2000));
    const gyms = await q('gyms');
    const bookings = await q('bookings', (r) => r.order('booked_at', { ascending: false }).limit(2000));
    let subs = [];
    try {
      subs = await q('subscriptions', (r) => r.order('confirmed_at', { ascending: false }).limit(2000));
    } catch (e) {
      subs = [];
    }

    const days = (ranges.find((r) => r[0] === range) || ranges[1])[2];
    const since = days ? Date.now() - days * 864e5 : 0;
    const inRange = (v) => (days ? v && new Date(v).getTime() >= since : true);

    // العمولة بتتحسب مرة لكل عملية: نفس op_id ممكن يكون اتخصم مرتين قبل ما
    // حارس التكرار يتعمل، فالتقرير بيعدّ العمليات مش سطور الدفتر.
    const csRaw = commissions.filter((c) => inRange(c.created_at));
    const seenOp = new Set();
    const cs = [];
    csRaw.forEach((c) => {
      // العملية عند السيرفر = اللي الفلوس بتخصه (ref_id: اشتراك أو حجز) + نوعها.
      // محاولة تانية على نفس الاشتراك = خصم واحد؛ اشتراكين = اتنين.
      const key = c.ref_id ? String(c.ref_id) + '|' + String(c.kind || '') : c.op_id || c.id;
      if (seenOp.has(key)) return;
      seenOp.add(key);
      cs.push(c);
    });
    const dupRowsSkipped = csRaw.length - cs.length;
    const bs = bookings.filter((b) => inRange(b.booked_at));
    const ss = subs.filter((s) => inRange(s.confirmed_at));
    const total = cs.reduce((a, c) => a + Number(c.total || 0), 0);
    const appShare = cs.reduce((a, c) => a + Number(c.app_share || 0), 0);
    let adsRows = [];
    try {
      adsRows = await q('ads', (r) => r.order('created_at', { ascending: false }).limit(2000));
    } catch (e) {
      adsRows = [];
    }
    let csetR = null;
    try {
      const { data: cr } = await sb.from('commission_settings').select('*').maybeSingle();
      csetR = cr;
    } catch (e) {
      csetR = null;
    }
    const adsPublished = adsRows.filter((a) => inRange(a.created_at) && a.status === 'published');
    // رسوم الإعلانات: اللي اتسجل فعلاً على كل إعلان (fee_paid)، ولو مش مسجل
    // بنقراه من publish_fees لنفس المدة. مفيش ضرب عدد الإعلانات في رقم ثابت.
    let feeRowsR = [];
    try { feeRowsR = await q('publish_fees', (r) => r.limit(200)); } catch (e) { feeRowsR = []; }
    const feeForR = (kind, days) => {
      const row = feeRowsR.find((f) => f.kind === kind && Number(f.days) === Number(days));
      return row ? Number(row.amount) : 0;
    };
    const adsFees = adsPublished.reduce(
      (sum, a) => sum + (a.fee_paid != null ? Number(a.fee_paid) : feeForR('ad', a.days)),
      0
    );
    const pctR = csetR ? Number(csetR.percent || 0) : 0;
    let fzRows = [];
    try {
      fzRows = await q('freezes', (r) => r.order('created_at', { ascending: false }).limit(2000));
    } catch (e) {
      fzRows = [];
    }
    const fzIn = fzRows.filter((f) => inRange(f.created_at));
    const fzCommissionRows = cs.filter((c) => String(c.kind || '') === 'freeze');
    const fzBase = fzCommissionRows.reduce((a, c) => a + Number(c.base || 0), 0);
    const fzApp = fzCommissionRows.reduce((a, c) => a + Number(c.app_share || 0), 0);
    let ledgerRows = [];
    try {
      ledgerRows = await q('wallet_ledger', (r) => r.order('created_at', { ascending: false }).limit(3000));
    } catch (e) {
      ledgerRows = [];
    }
    const bonusRows = ledgerRows.filter(
      (l) => inRange(l.created_at) && String(l.op_id || '').startsWith('welcome-')
    );
    const bonusTotal = bonusRows.reduce((a, l) => a + Number(l.amount || 0), 0);
    const adminBonusRows = ledgerRows.filter(
      (l) => inRange(l.created_at) && String(l.op_id || '').startsWith('bonus-')
    );
    const adminBonusTotal = adminBonusRows.reduce((a, l) => a + Number(l.amount || 0), 0);

    body.innerHTML = '';
    const stats = el('div', 'stats');
    const stat = (n, l) => {
      const d = el('div', 'stat');
      d.appendChild(el('div', 'n', n));
      d.appendChild(el('div', 'l', l));
      stats.appendChild(d);
    };
    stat(money(total), 'إجمالي العمولات');
    stat(money(appShare), 'العمولة المحصّلة');
    stat(String(cs.length), 'عدد العمليات');
    stat(String(bs.length), 'حجوزات');
    stat(String(ss.length), 'اشتراكات متأكدة');
    stat(String(gyms.filter((g) => g.enabled).length), 'جيمات مفعّلة دلوقتي');
    stat(money(adsFees), 'رسوم إعلانات (المسجل فعلاً)');
    stat(money(fzBase), 'مبلغ التجميد في الفترة');
    stat(money(bonusTotal), 'مكافآت تسجيل (برنامج)');
    stat(money(adminBonusTotal), 'مكافآت من الإدارة (منفردة)');
    body.appendChild(stats);
    if (dupRowsSkipped > 0) {
      body.appendChild(
        el(
          'p',
          'muted',
          'اتجاهلنا ' +
            dupRowsSkipped +
            ' سطر عمولة مكرر لنفس العملية (نفس الاشتراك أو الحجز ونفس النوع، من قبل ما السيرفر يمنع الخصم المكرر). العمليات بتتعد بالعملية مش بالسطر.'
        )
      );
    }
    body.appendChild(
      el(
        'p',
        'muted',
        'مكافآت التسجيل (البرنامج): ' +
          bonusRows.length +
          ' جيم اتقبل في الفترة، بإجمالي ' +
          money(bonusTotal) +
          '.\nمكافآت من الإدارة (منفردة): ' +
          adminBonusRows.length +
          ' مكافأة بإجمالي ' +
          money(adminBonusTotal) +
          '.\nالاتنين فلوس خارجة من جيبك مش عمولة، ومفصولين عشان تفرّق تكلفة البرنامج عن الهدايا.'
      )
    );
    body.appendChild(
      el(
        'p',
        'muted',
        'التجميد: الأرقام دي من سطور العمولات اللي السيرفر كتبها وقت كل عملية، مش حساب على المتصفح. عدد عمليات التجميد في الفترة: ' +
          fzCommissionRows.length +
          ' — إجمالي مبلغ التجميد المسجل ' +
          money(fzBase) +
          '، النسبة عليه ' +
          pctR +
          '% وبتتخصم كاملة للتطبيق: ' +
          money(fzApp) +
          '.'
      )
    );
    body.appendChild(
      el(
        'p',
        'muted',
        'رسوم الإعلانات محسوبة من المبلغ المسجل على كل إعلان منشور: ' +
          adsPublished.length +
          ' إعلان = ' +
          money(adsFees) +
          ' ج.م، والرقم ده جاي من شاشة «الأسعار والباقات». دي الحاجة الوحيدة اللي مبلغ مش نسبة؛ العمولات اللي فوق كلها نسبة مئوية من العملية.'
      )
    );

    // رسم آخر 7 أيام — العمولة المحصّلة كل يوم.
    const bars = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 864e5);
      const key = d.toDateString();
      const sum = commissions
        .filter((c) => c.created_at && new Date(c.created_at).toDateString() === key)
        .reduce((a, c) => a + Number(c.app_share || 0), 0);
      bars.push([d.toLocaleDateString('ar-EG', { weekday: 'short' }), sum]);
    }
    const maxBar = Math.max(1, ...bars.map((b) => b[1]));
    body.appendChild(el('h2', null, 'العمولة المحصّلة — آخر 7 أيام'));
    const chart = el('div', 'chart');
    bars.forEach(([label, v]) => {
      const col = el('div', 'bar-col');
      col.appendChild(el('div', 'bar-val', v ? String(v) : ''));
      const bar = el('div', 'bar');
      bar.style.height = `${8 + (v / maxBar) * 70}px`;
      if (!v) bar.classList.add('empty');
      col.appendChild(bar);
      col.appendChild(el('div', 'bar-lbl', label));
      chart.appendChild(col);
    });
    body.appendChild(chart);

    // تفصيل حسب النوع.
    // التجميع بالنص المعروض نفسه مش بكود النوع: النوع الواحد ممكن يجي
    // بأكتر من كود (عمولة إعادة بيع مثلاً)، وكان بيطلع سطرين متكررين.
    const byKind = {};
    cs.forEach((c) => {
      const shown = String(c.label || '') || kindAr(c.kind || '—');
      const e = (byKind[shown] = byKind[shown] || { n: 0, total: 0, app: 0 });
      e.n += 1;
      e.total += Number(c.total || 0);
      e.app += Number(c.app_share || 0);
    });
    body.appendChild(el('h2', null, 'التفصيل حسب النوع'));
    const kindTable = el('table');
    const kh = el('tr');
    ['النوع', 'عدد العمليات', 'إجمالي العمولة', 'المحصّل للتطبيق'].forEach((h) =>
      kh.appendChild(el('th', null, h))
    );
    kindTable.appendChild(kh);
    Object.entries(byKind)
      .sort((a, b) => b[1].app - a[1].app)
      .forEach(([k, v]) => {
        const tr = el('tr');
        tr.appendChild(el('td', null, k));
        tr.appendChild(el('td', null, String(v.n)));
        tr.appendChild(el('td', null, money(v.total)));
        tr.appendChild(el('td', null, money(v.app)));
        kindTable.appendChild(tr);
      });
    body.appendChild(
      Object.keys(byKind).length ? kindTable : el('p', 'muted', 'مفيش عمليات في الفترة دي.')
    );

    // التجميع باسم الجيم المعروض: جيمين محذوفين كانوا بيطلعوا سطرين
    // «جيم محذوف» — واحد بفلوس وواحد بصفر.
    const byGymName = {};
    cs.forEach((c) => {
      const nm = (gyms.find((g) => g.id === c.gym_id) || {}).name || 'جيم محذوف';
      byGymName[nm] = (byGymName[nm] || 0) + Number(c.total || 0);
    });
    const ranked = Object.entries(byGymName)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);
    body.appendChild(el('h2', null, 'أكتر الجيمات نشاطًا'));
    if (!ranked.length) {
      body.appendChild(el('p', 'muted', 'مفيش بيانات في الفترة دي.'));
      return;
    }
    const table = el('table');
    const head = el('tr');
    head.appendChild(el('th', null, 'الجيم'));
    head.appendChild(el('th', null, 'إجمالي العمولات'));
    table.appendChild(head);
    ranked.forEach(([name, v]) => {
      const tr = el('tr');
      tr.appendChild(el('td', null, name));
      tr.appendChild(el('td', null, money(v)));
      table.appendChild(tr);
    });
    body.appendChild(table);
  };

  const drawChips = () => {
    chips.innerHTML = '';
    ranges.forEach(([key, label]) => {
      const b = btn(label, range === key ? 'ok' : '', async () => {
        range = key;
        drawChips();
        await draw();
      });
      chips.appendChild(b);
    });
  };
  drawChips();
  await draw();
}

/* ---------- محظورين وصيانة ---------- */
// الممنوعون وأعطال الجيم — مراجعة وتغيير حالة
async function opsView() {
  const banned = await q('banned_members');
  const maint = await q('maintenance_reports', (r) => r.order('created_at', { ascending: false }));
  view.appendChild(el('h2', null, 'محظورين وصيانة'));
  view.appendChild(el('p', 'muted', 'الحظر والصيانة بيتبعتوا من التطبيق، وهنا بيتشافوا وبيتغير حالتهم.'));
  // نطاق الحظر: سطر واحد صريح، لأن الشاشة كانت بتوحي بحظر عام.
  view.appendChild(el('p', 'muted', 'الحظر على الجيم ده بس — المحظور مايحجزش ومايعملش اشتراك هنا، ويقدر يحجز ويشترك في أي جيم تاني.'));

  const bList = el('div', 'list');
  banned.forEach((b) => {
    const acts = [
      b.active === false
        ? btn('رجّعه', 'ok', async () => {
            const { error } = await sb.from('banned_members').update({ active: true }).eq('id', b.id);
            if (error) throw error;
            go('ops');
          })
        : btn('فك الحظر', 'ok', async () => {
            const { error } = await sb
              .from('banned_members')
              .update({ active: false })
              .eq('id', b.id);
            if (error) throw error;
            go('ops');
          }),
    ];
    bList.appendChild(
      item(
        b.member_name || 'متدرب',
        `${b.reason || ''}\n${stamp(b.created_at)}`,
        { text: b.active === false ? 'مفكوك' : 'محظور', cls: b.active === false ? 'ok' : 'no' },
        acts
      )
    );
  });
  if (!banned.length) bList.appendChild(el('p', 'muted', 'مفيش محظورين.'));
  view.appendChild(el('h2', null, 'المحظورين'));
  view.appendChild(bList);

  const mList = el('div', 'list');
  maint.forEach((m) => {
    const setStatus = (s) => async () => {
      const { error } = await sb.from('maintenance_reports').update({ status: s }).eq('id', m.id);
      if (error) throw error;
      go('ops');
    };
    const acts = [];
    if (m.status !== 'new') acts.push(btn('جديد', '', setStatus('new')));
    if (m.status !== 'in_progress') acts.push(btn('جاري', 'ok', setStatus('in_progress')));
    if (m.status !== 'done') acts.push(btn('خلص', 'ok', setStatus('done')));
    mList.appendChild(
      item(
        m.title || 'طلب صيانة',
        `${m.details || ''}\n${stamp(m.created_at)}`,
        { text: statusAr(m.status || 'new'), cls: statusCls(m.status || 'new') },
        acts
      )
    );
  });
  if (!maint.length) mList.appendChild(el('p', 'muted', 'مفيش طلبات صيانة.'));
  view.appendChild(el('h2', null, 'الصيانة'));
  view.appendChild(mList);
}

/* ---------- إعدادات الدفع ---------- */
// إعدادات الدفع اللي بتظهر للمتدرب (payment_settings)
async function settingsView() {
  const { data: s } = await sb.from('payment_settings').select('*').maybeSingle();
  view.appendChild(el('h2', null, 'إعدادات الدفع'));
  view.appendChild(
    el('p', 'muted', 'أرقام التحويل اللي التطبيق بيعرضها للمتدرب وصاحب الجيم. مفيش أرقام مكتوبة في الكود.')
  );
  const card = el('div', 'card');
  const fields = [
    ['instapay', 'InstaPay'],
    ['vodafone_cash', 'فودافون كاش'],
    ['bank_account', 'حساب بنكي'],
  ];
  const inputs = {};
  fields.forEach(([k, label]) => {
    card.appendChild(el('label', null, label));
    const i = document.createElement('input');
    i.value = s ? s[k] || '' : '';
    inputs[k] = i;
    card.appendChild(i);
  });
  card.appendChild(
    btn('حفظ الأرقام', 'primary', async () => {
      // تحقق قبل الحفظ: الأرقام دي المتدرب بيحوّل عليها فلوس، ورقم ناقص أو
      // زيادة معناه فلوس بتروح لمكان غلط. كل نوع وله شكله.
      const digits = (v) => String(v || '').replace(/[^0-9]/g, '');
      const mobile = /^01[0125][0-9]{8}$/;
      const vNow = {};
      fields.forEach(([k]) => (vNow[k] = String(inputs[k].value || '').trim()));
      const bad = [];
      if (vNow.vodafone_cash && !mobile.test(digits(vNow.vodafone_cash))) {
        bad.push('فودافون كاش لازم 11 رقم ويبدأ بـ010 أو 011 أو 012 أو 015.');
      }
      if (vNow.instapay && !(mobile.test(digits(vNow.instapay)) || vNow.instapay.indexOf('@') !== -1)) {
        bad.push('InstaPay لازم يكون رقم موبايل 11 رقم أو عنوان فيه @.');
      }
      if (vNow.bank_account) {
        const b = digits(vNow.bank_account);
        if (b.length < 10 || b.length > 24) bad.push('رقم الحساب البنكي لازم من 10 لـ24 رقم.');
      }
      if (bad.length) throw new Error(bad.join(' '));
      // التأكيد بيعرض القديم والجديد: غلطة هنا بتكلّف فلوس.
      const lines = [];
      fields.forEach(([k, label]) => {
        const before = s ? String(s[k] || '') : '';
        if (before !== vNow[k]) lines.push(label + ': ' + (before || '—') + ' ← ' + (vNow[k] || '—'));
      });
      if (!lines.length) { toast('مفيش تغيير نحفظه.'); return; }
      if (!window.confirm('هتحفظ أرقام التحويل دي؟\n' + lines.join('\n') + '\n\nالمتدرب بيحوّل عليها فلوس — متأكد؟')) return;
      const payload = { id: true, updated_at: new Date().toISOString() };
      fields.forEach(([k]) => (payload[k] = vNow[k]));
      const { error } = await sb.from('payment_settings').upsert(payload);
      if (error) throw error;
      toast('اتحفظت.');
    })
  );
  view.appendChild(card);
}

/* ---------- «تأمين الحساب»: تسجيل تطبيق مصادقة (تعديل ١٦) ----------
   الـsecret مابيتكتبش في أي لوج ولا بيتبعت لأي مكان: بيتعرض مرة واحدة
   على الشاشة (QR + نص) عشان المستخدم يضيفه في تطبيقه، وبعد كده السيرفر
   مش بيرجّعه تاني. */
async function securityView() {
  view.appendChild(el('h2', null, 'تأمين الحساب'));
  view.appendChild(
    el('p', 'muted', 'تحقق بخطوتين لتطبيق المصادقة على حسابك في اللوحة. الحساب اللي مالوش عامل مسجل بيدخل بكلمة السر عادي — التسجيل اختياري ومش بيقفل حد.')
  );

  const card = el('div', 'card');
  card.appendChild(el('h3', null, 'العوامل المسجلة'));
  let factors = [];
  try {
    const r = await sb.auth.mfa.listFactors();
    factors = ((r.data && r.data.totp) || []).slice();
  } catch (e) {
    card.appendChild(el('p', 'err', 'مقدرناش نقرا عوامل التحقق — جرّب تحديث الصفحة.'));
  }
  const verified = factors.filter((f) => f.status === 'verified');
  if (!factors.length) {
    card.appendChild(el('p', 'muted', 'مفيش تطبيق مصادقة مسجل على الحساب ده.'));
  }
  factors.forEach((f) => {
    const row = el('div', 'item');
    row.appendChild(el('strong', null, f.friendly_name || 'تطبيق مصادقة'));
    row.appendChild(
      el('span', 'muted', f.status === 'verified' ? 'مسجل وشغال' : 'لسه مش متأكد')
    );
    row.appendChild(
      btn('إلغاء التسجيل', '', async () => {
        if (!confirm('إلغاء التسجيل هيخلي الدخول بكلمة السر بس. متأكد؟')) return;
        const { error } = await sb.auth.mfa.unenroll({ factorId: f.id });
        if (error) throw error;
        toast('اتلغى التسجيل.');
        await go('security');
      })
    );
    card.appendChild(row);
  });
  view.appendChild(card);

  if (verified.length) return; // عامل شغال واحد كفاية

  const add = el('div', 'card');
  add.appendChild(el('h3', null, 'تسجيل تطبيق مصادقة جديد'));
  add.appendChild(
    btn('اعرض QR', 'primary', async () => {
      const { data, error } = await sb.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'GODGY dashboard',
      });
      if (error) throw error;
      const qr = data.totp.qr_code || '';
      const secret = data.totp.secret || '';
      const box = el('div', 'card');
      box.appendChild(
        el('p', 'muted', 'افتح تطبيق المصادقة وامسح الكود ده، وبعدين اكتب الـ٦ أرقام تحت.')
      );
      if (qr) {
        const img = document.createElement('img');
        img.src = qr;
        img.alt = 'QR لتسجيل تطبيق المصادقة';
        img.style.width = '200px';
        img.style.height = '200px';
        img.style.background = '#fff';
        img.style.padding = '8px';
        img.style.borderRadius = '12px';
        box.appendChild(img);
      }
      if (secret) {
        const line = el('p', 'muted', 'أو اكتب المفتاح يدويًا: ');
        const codeEl = document.createElement('code');
        codeEl.textContent = secret;
        line.appendChild(codeEl);
        box.appendChild(line);
      }
      box.appendChild(el('label', null, 'كود التحقق'));
      const input = document.createElement('input');
      input.inputMode = 'numeric';
      input.maxLength = 6;
      input.placeholder = '123456';
      box.appendChild(input);
      const errLine = el('p', 'err', '');
      box.appendChild(
        btn('تأكيد الكود', 'primary', async () => {
          const v = (input.value || '').trim();
          if (!/^[0-9]{6}$/.test(v)) {
            errLine.textContent = 'الكود ٦ أرقام.';
            return;
          }
          const ch = await sb.auth.mfa.challenge({ factorId: data.id });
          if (ch.error) throw ch.error;
          const ver = await sb.auth.mfa.verify({
            factorId: data.id,
            challengeId: ch.data.id,
            code: v,
          });
          if (ver.error) throw ver.error;
          toast('اتسجل تطبيق المصادقة.');
          await go('security');
        })
      );
      box.appendChild(errLine);
      add.appendChild(box);
    })
  );
  add.appendChild(
    el('p', 'muted', 'احفظ المفتاح في مكان آمن (الـvault). لو ضاع ومفيش نسخة، بنلغي التسجيل ونعيده من هنا.')
  );
  view.appendChild(add);
}

boot();

/* ---------- حقول النماذج ---------- */
/* ---------- عين كلمة السر ----------
   زرار إظهار/إخفاء جوه خانة كلمة السر نفسها. مقفول افتراضيًا، وكل زرار بيخص
   خانته بس: دوس على عين «الجديدة» ماتفتحش «التأكيد» ولا «الحالية».
   الزرار مطلق (absolute) جوه الخانة، فظهوره مابيغيّرش ارتفاع الخانة ولا
   بيزحزح اللي تحتها. في RTL الكلام بيبدأ من اليمين، فالعين بتقعد على الشمال
   (inline-end) وبنسيب لها مساحة من نفس الناحية عشان ماتغطّيش آخر حرف. */
function pwToggle(input) {
  if (!input || input.dataset.pwEye === '1') return input;
  if (input.type !== 'password') return input;
  input.dataset.pwEye = '1';
  const wrap = document.createElement('span');
  wrap.className = 'pw-wrap';
  input.parentNode.insertBefore(wrap, input);
  wrap.appendChild(input);
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'pw-eye';
  b.setAttribute('aria-label', 'إظهار كلمة السر');
  b.setAttribute('aria-pressed', 'false');
  b.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M2.6 12S6.2 6.6 12 6.6 21.4 12 21.4 12 17.8 17.4 12 17.4 2.6 12 2.6 12Z"/>' +
    '<circle cx="12" cy="12" r="2.7"/>' +
    '<path class="pw-slash" d="M4 20 20 4"/>' +
    '</svg>';
  b.addEventListener('click', function (e) {
    e.preventDefault();
    const show = input.type === 'password';
    let pos = null;
    try { pos = input.selectionStart; } catch (err) {}
    input.type = show ? 'text' : 'password';
    b.classList.toggle('on', show);
    b.setAttribute('aria-pressed', show ? 'true' : 'false');
    b.setAttribute('aria-label', show ? 'إخفاء كلمة السر' : 'إظهار كلمة السر');
    // المؤشر بيرجع مكانه بعد ما الخانة تتقفل، عشان اللي بيكتب مايلخبطش.
    try {
      input.focus({ preventScroll: true });
      if (pos != null) input.setSelectionRange(pos, pos);
    } catch (err) {}
  });
  wrap.appendChild(b);
  return input;
}

function field(label, value, type) {
  const wrap = el('div');
  wrap.appendChild(el('label', null, label));
  const i = document.createElement('input');
  if (type) i.type = type;
  i.value = value == null ? '' : value;
  wrap.appendChild(i);
  wrap.input = i;
  // كل خانة كلمة سر في اللوحة بتاخد العين من هنا، فمفيش شاشة بتاخدها وشاشة لأ.
  if (type === 'password') pwToggle(i);
  return wrap;
}

function pick(label, options, value) {
  const wrap = el('div');
  wrap.appendChild(el('label', null, label));
  const s = document.createElement('select');
  options.forEach(([v, t]) => {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = t;
    if (String(value) === String(v)) o.selected = true;
    s.appendChild(o);
  });
  wrap.appendChild(s);
  wrap.input = s;
  return wrap;
}

function check(label, on) {
  const wrap = el('div', 'row');
  wrap.style.margin = '8px 0';
  const i = document.createElement('input');
  i.type = 'checkbox';
  i.checked = !!on;
  i.style.width = 'auto';
  wrap.appendChild(i);
  wrap.appendChild(el('span', 'muted', label));
  wrap.input = i;
  return wrap;
}

function formCard(children, onSave, saveLabel) {
  const card = el('div', 'card');
  card.style.maxWidth = '640px';
  card.style.margin = '10px 0';
  children.forEach((c) => card.appendChild(c));
  card.appendChild(btn(saveLabel || 'حفظ', 'primary', onSave));
  return card;
}

// Keep disabled until the matching backend contract is deployed and verified.
const ATOMIC_SERVICE_WRITES = false;
const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

// Read the exact period rows. Do not turn separate periods into an opening range.
async function loadServicePeriods(service) {
  try {
    const slots = await q('service_slots', (r) => r.eq('service_id', service.id).order('from_time'));
    return await Promise.all(slots.map(async (slot) => ({
      ...slot,
      weekdays: await q('slot_days', (r) => r.eq('slot_id', slot.id).order('weekday')),
    })));
  } catch (_) {
    return null;
  }
}

function servicePeriodLines(periods) {
  if (periods === null) return ['مواعيد الفترات ما وصلتش من الخادم.'];
  if (!periods.length) return ['مفيش فترات مسجلة.'];
  return periods.map((p) => {
    const names = p.weekdays.map((d) => WEEKDAYS[Number(d.weekday)]).filter(Boolean);
    const daysText = names.length ? names.join('، ') : 'مفيش أيام محددة للفترة';
    const timeText = p.from_time && p.to_time ? fmtTimeRange(p.from_time, p.to_time) : 'ميعاد مش مكتمل';
    const priceText = Number(p.price) > 0 ? money(p.price) : 'من غير سعر';
    return [(p.label || 'فترة'), daysText, timeText, priceText, p.active ? 'شغالة' : 'موقوفة'].join(' • ');
  });
}

/* ---------- المحافظ ---------- */
// محافظ الجيمات والاشتراكات — الرصيد بيتغيّر من السيرفر بس
async function walletsView(opts) {
  const gyms = await q('gyms', (r) => r.order('created_at', { ascending: false }));
  const wallets = await q('wallets');
  const allLedger = await q('wallet_ledger', (r) =>
    r.order('created_at', { ascending: false }).limit(1000)
  );
  let owners = [];
  try {
    const { data } = await sb.rpc('admin_list_users');
    owners = data || [];
  } catch (e) {
    owners = [];
  }
  const who = (id) => {
    const o = owners.find((x) => x.id === id);
    return o ? o.full_name || o.email || 'حساب بدون اسم' : String(id).slice(0, 8);
  };
  const walletFor = (ownerId) => wallets.find((w) => w.owner_id === ownerId) || null;

  // محافظ المتدربين (رصيد 0 غالبًا) مش محافظ جيمات، وكانت بتتحسب في الإجمالي
  // وبتزوّد عدد «محافظ مفتوحة». بنجمع محافظ اللي بيملكوا جيمات بس.
  const gymOwnerIds = new Set(gyms.map((g) => g.owner_id));
  const gymWallets = wallets.filter((w) => gymOwnerIds.has(w.owner_id));
  const otherWallets = wallets.length - gymWallets.length;
  const total = gymWallets.reduce((a, w) => a + Number(w.balance || 0), 0);
  view.appendChild(el('h2', null, 'المحافظ'));
  view.appendChild(
    el(
      'p',
      'muted',
      'رصيد كل صاحب جيم. عمولة التطبيق بتتخصم منه وقت تأكيد كل عملية، ولو الرصيد ماكفاش العملية بتتقفل في التطبيق («لازم يشحن»). التعديل اليدوي بيسجّل حركة باسم السبب عشان يبقى فيه أثر. الأرقام فوق لمحافظ الجيمات بس — محافظ المتدربين مش داخلة في الحساب.'
    )
  );
  const stats = el('div', 'stats');
  const mk = (n, l) => {
    const d = el('div', 'stat');
    d.appendChild(el('div', 'n', n));
    d.appendChild(el('div', 'l', l));
    stats.appendChild(d);
  };
  mk(money(total), 'إجمالي أرصدة محافظ الجيمات');
  mk(String(gymWallets.length) + ' / ' + gyms.length, 'محافظ جيمات مفتوحة');
  mk(String(otherWallets), 'محافظ متدربين (برة الحساب)');
  view.appendChild(stats);

  const list = el('div', 'list');
  gyms.forEach((g) => {
    const w = walletFor(g.owner_id);
    const bal = w ? Number(w.balance || 0) : 0;
    const box = el('div', 'item');
    const row = el('div', 'row between');
    row.appendChild(el('div', 't', g.name));
    row.appendChild(
      el('span', 'pill ' + (bal <= 0 ? 'no' : bal < 300 ? 'wait' : 'ok'), money(bal))
    );
    box.appendChild(row);
    box.appendChild(
      el('div', 's', 'صاحب الجيم: ' + who(g.owner_id) + '\n' + (w ? 'المحفظة مفتوحة' : 'مفيش محفظة لسه'))
    );

    const form = el('div', 'row');
    form.style.marginTop = '10px';
    const amt = document.createElement('input');
    amt.type = 'number';
    amt.placeholder = '+500 أو -50';
    amt.style.maxWidth = '130px';
    const why = document.createElement('input');
    why.placeholder = 'سبب التعديل';
    why.style.maxWidth = '240px';
    form.appendChild(amt);
    form.appendChild(why);
    form.appendChild(
      btn('تعديل يدوي', 'ok', async () => {
        const d = Number(amt.value || 0);
        const label = (why.value || '').trim();
        if (!d) throw new Error('اكتب المبلغ، موجب للشحن وسالب للخصم.');
        if (!label) throw new Error('اكتب سبب التعديل عشان يتسجل في الكشف.');
        // الحساب كله على السيرفر: قراءة الرصيد وكتابته من المتصفح كان بيخلي
        // أدمنين في نفس اللحظة يضيعوا تعديل بعض (آخر واحد بيكسب) على حقل فلوس.
        if (!window.confirm('تعديل ' + (d > 0 ? '+' : '') + money(d) + ' على محفظة «' + (g.name || 'بدون اسم') + '»\nالسبب: ' + label + '\n\nمتأكد؟')) return;
        const opId = crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + '-' + Math.random().toString(16).slice(2);
        const { data, error } = await sb.rpc('godgy_adjust_wallet', {
          p_gym: g.id,
          p_delta: d,
          p_reason: label,
          p_op_id: opId,
        });
        if (error) throw error;
        if (data && data.already) toast('التعديل ده اتسجل قبل كده — مفيش حاجة اتغيرت', true);
        else if (data && typeof data.balance === 'number') toast('الرصيد بقى ' + money(data.balance) + ' (من السيرفر)');
        go('wallets');
      })
    );
    box.appendChild(form);
    const bf = el('div', 'row');
    bf.style.marginTop = '8px';
    const bAmt2 = document.createElement('input');
    bAmt2.type = 'number';
    bAmt2.min = '1';
    bAmt2.placeholder = 'مكافأة (ج.م)';
    bAmt2.style.maxWidth = '130px';
    const bWhy2 = document.createElement('input');
    bWhy2.placeholder = 'سبب المكافأة';
    bWhy2.style.maxWidth = '220px';
    bf.appendChild(bAmt2);
    bf.appendChild(bWhy2);
    bf.appendChild(
      btn('مكافأة من الإدارة', 'ok', async () => {
        const amt = Number(bAmt2.value || 0);
        const why = (bWhy2.value || '').trim();
        if (!amt || amt <= 0) throw new Error('اكتب مبلغ أكبر من صفر.');
        if (!why) throw new Error('اكتب السبب عشان يتسجل في الكشف.');
        if (!window.confirm('مكافأة ' + money(amt) + ' لجيم «' + (g.name || 'بدون اسم') + '»\nالسبب: ' + why + '\n\nمتأكد؟')) return;
        const opId = crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + '-' + Math.random().toString(16).slice(2);
        const { data, error } = await sb.rpc('grant_bonus', { p_gym: g.id, p_amount: amt, p_reason: why, p_op_id: opId });
        if (error) throw error;
        if (Number(data || 0) === 0) toast('المكافأة دي اتسجلت قبل كده — مفيش حاجة اتضافت', true);
        go('wallets');
      })
    );
    box.appendChild(bf);

    if (w) {
      const lines = allLedger.filter((l) => l.wallet_id === w.id);
      const det = document.createElement('details');
      det.style.marginTop = '10px';
      const sum = document.createElement('summary');
      sum.className = 'muted';
      sum.textContent = 'كشف الحساب — ' + lines.length + ' حركة';
      det.appendChild(sum);
      if (!lines.length) det.appendChild(el('p', 'muted', 'مفيش حركات لسه.'));
      lines.slice(0, 15).forEach((l) => {
        const r = el('div', 'row between');
        r.style.padding = '5px 0';
        r.appendChild(el('div', 's', (l.label || '') + ' • ' + stamp(l.created_at)));
        const v = Number(l.amount || 0);
        r.appendChild(el('span', 'pill ' + (v < 0 ? 'no' : 'ok'), (v > 0 ? '+' : '') + v + ' ج.م'));
        det.appendChild(r);
      });
      box.appendChild(det);
    }
    list.appendChild(box);
  });
  if (!gyms.length) list.appendChild(el('p', 'muted', 'مفيش جيمات لسه، فمفيش محافظ.'));
  view.appendChild(list);
}

/* ---------- الأعضاء والاشتراكات ---------- */
// طابور صغير: كل كارت بيقرا تاريخ نهايته من السيرفر، ومن غير ما نفتح ٢٠٠ طلب مرة واحدة
const subEndQueue = [];
let subEndActive = 0;
function subEndRead(fn) {
  return new Promise((resolve, reject) => {
    subEndQueue.push(async () => {
      try {
        resolve(await fn());
      } catch (e) {
        reject(e);
      }
    });
    pumpSubEnd();
  });
}
function pumpSubEnd() {
  while (subEndActive < 6 && subEndQueue.length) {
    const job = subEndQueue.shift();
    subEndActive++;
    job().finally(() => {
      subEndActive--;
      pumpSubEnd();
    });
  }
}

function subCard(s, gyms, freezes) {
  const g = gyms.find((x) => x.id === s.gym_id) || {};
  // التجميد الشغال دلوقتي بس — نفس الرقم اللي التطبيق بيعرضه من نفس الجدول.
  // المجموع التاريخي مش مكانه هنا جنب تاريخ النهاية، عشان مايتقريش غلط.
  const runningFreeze = freezes.filter(
    (f) => f.subscription_id === s.id && String(f.status) === 'active'
  );
  const runningDays = runningFreeze.length ? Number(runningFreeze[0].days || 0) : 0;

  const box = el('div', 'item');
  const row = el('div', 'row between');
  row.appendChild(el('div', 't', (s.buyer_name || 'بدون اسم') + ' — ' + (s.service_name || '')));
  row.appendChild(el('span', 'pill ' + statusCls(s.status), statusAr(s.status)));
  if (s.cancel_requested && s.status !== 'canceled') {
    row.appendChild(el('span', 'pill wait', 'طلب إلغاء'));
  }
  box.appendChild(row);
  const bits = [
    'الجيم: ' + (g.name || '—'),
    'السعر: ' + money(s.price) + ' • ' + s.days + ' يوم',
    // كود التفعيل مابيتعرضش في قايمة (قانون أمير، ٢٦ ديسمبر ٢٠٢٦):
    // مكانه شيت التأكيد في التطبيق. البحث بالكود لسه شغال (lookupRow).
    'الحساب: ' + (s.trainee_id ? 'متدرب مسجل' : 'شراء كضيف (اسم وموبايل بس)'),
    'التأكيد: ' + (s.confirmed_at ? 'اتأكد ' + stamp(s.confirmed_at) : 'لسه ما اتأكدش'),
  ];
  if (runningDays) bits.push('متجمد دلوقتي: ' + runningDays + ' يوم');
  box.appendChild(el('div', 's', bits.join('\n')));

  // تاريخ النهاية من دالة السيرفر اللي بتحسب أيام التجميد المنقضية —
  // نفس الرقم اللي التطبيق بيعرضه. مفيش حساب تاريخ هنا.
  const endLine = el('div', 's', 'بينتهي: بنقرا من السيرفر…');
  box.appendChild(endLine);
  subEndRead(async () => {
    const e1 = await sb.rpc('subscription_ends_on', { p_sub_id: s.id });
    const e2 = await sb.rpc('subscription_days_left', { p_sub_id: s.id });
    if (e1.error || e2.error) throw new Error((e1.error || e2.error).message);
    return { end: e1.data, left: e2.data };
  })
    .then((r) => {
      if (!r.end) {
        endLine.textContent = 'تاريخ النهاية: مش متحدد على السيرفر.';
        return;
      }
      endLine.textContent =
        'بينتهي: ' + dayOnly(r.end) + (r.left != null ? ' • باقي ' + r.left + ' يوم' : '');
    })
    .catch((e) => {
      endLine.textContent = 'تاريخ النهاية: مش قادرين نقراه من السيرفر — ' + (e.message || e);
    });

  const acts = el('div', 'row');
  acts.style.marginTop = '10px';
  const isCancelled = s.status === 'canceled' || s.status === 'cancelled';
  if (!isCancelled && (!s.confirmed_at || s.status === 'awaiting_code')) {
    acts.appendChild(
      btn('تأكيد', 'ok', async () => {
        const { error } = await sb
          .from('subscriptions')
          .update({ status: 'active', confirmed_at: new Date().toISOString() })
          .eq('id', s.id);
        if (error) throw error;
        go('members', { gym: s.gym_id });
      })
    );
  }
  if (s.cancel_requested && s.status !== 'canceled') {
    acts.appendChild(
      btn('تم الإلغاء', 'no', async () => {
        if (!await uiConfirm('تلغي اشتراك ' + (s.buyer_name || 'العضو') + ' وتقفل الطلب؟')) return;
        const { error } = await sb
          .from('subscriptions')
          .update({ status: 'canceled', cancel_requested: false })
          .eq('id', s.id);
        if (error) throw error;
        go('members', { gym: s.gym_id });
      })
    );
    acts.appendChild(
      btn('رفض طلب الإلغاء', '', async () => {
        const { error } = await sb
          .from('subscriptions')
          .update({ cancel_requested: false })
          .eq('id', s.id);
        if (error) throw error;
        go('members', { gym: s.gym_id });
      })
    );
  }
  if (s.status !== 'canceled') {
    acts.appendChild(
      btn('إلغاء', 'no', async () => {
        if (!await uiConfirm('إلغاء الاشتراك ده؟')) return;
        const { error } = await sb
          .from('subscriptions')
          .update({ status: 'canceled' })
          .eq('id', s.id);
        if (error) throw error;
        go('members', { gym: s.gym_id });
      })
    );
  }
  box.appendChild(acts);

  // تجميد من الإدارة: بيسجل صف في freezes بقيمة الأساس (سعر اليوم × عدد الأيام).
  const frow = el('div', 'row');
  frow.style.marginTop = '8px';
  const dIn = document.createElement('input');
  dIn.type = 'number';
  dIn.min = '1';
  dIn.placeholder = 'أيام التجميد';
  dIn.style.maxWidth = '130px';
  frow.appendChild(dIn);
  const fHint = el('p', 'muted', '');
  fHint.style.margin = '6px 0 0';
  fHint.style.whiteSpace = 'pre-line';
  const perDayOf = () => {
    const md = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
    return Number(s.price || 0) ? Number(s.price || 0) / md : 0;
  };
  const mdNow = () => new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate();
  const paintHint = () => {
    const d = Number(dIn.value || 0);
    const per = perDayOf();
    if (!per) {
      fHint.textContent = 'الاشتراك ده مش مسجل له سعر، فمش ممكن نحسب التجميد.';
      return;
    }
    const md = mdNow();
    const base = Math.round(per * (d > 0 ? d : 0));
    fHint.textContent =
      'قيمة اليوم = ' +
      money(s.price) +
      ' ÷ ' +
      md +
      ' يوم في الشهر = ' +
      money(Math.round(per)) +
      '\nمبلغ التجميد = قيمة اليوم × أيام التجميد' +
      (d > 0 ? ' = ' + money(Math.round(per)) + ' × ' + d + ' يوم = ' + money(base) : '');
  };
  dIn.oninput = paintHint;
  paintHint();
  frow.appendChild(
    btn('تجميد', '', async () => {
      const d = Number(dIn.value || 0);
      if (!d || d < 1) throw new Error('اكتب عدد أيام التجميد.');
      const base = Math.round(perDayOf() * d);
      const { error } = await sb
        .from('freezes')
        .insert({ subscription_id: s.id, gym_id: s.gym_id, days: d, base_amount: base });
      if (error) throw error;
      go('members', { gym: s.gym_id });
    })
  );
  box.appendChild(frow);
  box.appendChild(fHint);
  return box;
}

// المشتركين
async function membersView(opts) {
  const gyms = await q('gyms');
  const subs = await q('subscriptions', (r) =>
    r.order('confirmed_at', { ascending: false }).limit(500)
  );
  const freezes = await q('freezes');
  const bookings = await q('bookings', (r) => r.order('booked_at', { ascending: false }).limit(500));
  const gymFilter = (opts && opts.gym) || '';

  view.appendChild(el('h2', null, 'الأعضاء والاشتراكات'));
  const statBox = (n, l) => {
    const d = el('div', 'stat');
    d.appendChild(el('div', 'n', String(n)));
    d.appendChild(el('div', 'l', l));
    return d;
  };
  // بنعدّ بنفس تصنيف اللي القايمة بتعرضه، فمستحيل العدّاد يخالف الصفوف
  const activeCount = subs.filter((x) => statusCls(x.status) === 'ok').length;
  const cancelPending = subs.filter((x) => x.cancel_requested && x.status !== 'canceled').length;
  const statsRow = el('div', 'stats');
  statsRow.appendChild(statBox(activeCount, 'اشتراك شغال'));
  statsRow.appendChild(statBox(cancelPending, 'طلب إلغاء مستني'));
  view.appendChild(statsRow);
  const found = el('div');
  const lookup = lookupRow('اكتب كود الحجز أو الاشتراك', async (rawCode) => {
      const c = String(rawCode == null ? '' : rawCode).trim().toUpperCase();
      found.innerHTML = '';
      if (!c) return;
      const s = subs.find((x) => String(x.code || '').toUpperCase() === c);
      const b = bookings.find((x) => String(x.code || '').toUpperCase() === c);
      if (!s && !b) {
        found.appendChild(el('p', 'err', 'مفيش حجز ولا اشتراك بالكود ده.'));
        return;
      }
      if (s) found.appendChild(subCard(s, gyms, freezes));
      if (b) {
        found.appendChild(
          item(
            'حجز دخول — كود ' + (b.code || ''),
            'الحالة: ' + statusAr(b.status) + '\nالمبلغ: ' + money(b.amount) +
              '\nالحجز: ' + stamp(b.booked_at) +
              (b.confirmed_at ? '\nاتأكد: ' + stamp(b.confirmed_at) : ''),
            { text: statusAr(b.status), cls: statusCls(b.status) }
          )
        );
      }
  });
  view.appendChild(lookup.row);
  view.appendChild(found);

  const gymChips = [btn('كل الجيمات', gymFilter === '' ? 'ok' : '', async () => go('members', { gym: '' }))];
  gyms.forEach((g) => gymChips.push(btn(g.name, gymFilter === g.id ? 'ok' : '', async () => go('members', { gym: g.id }))));
  view.appendChild(filterRow('الجيم', gymChips));

  const rows = gymFilter ? subs.filter((s) => s.gym_id === gymFilter) : subs;
  view.appendChild(el('p', 'muted', rows.length + ' اشتراك' + (gymFilter ? ' في الجيم ده' : '')));
  const list = el('div', 'list');
  rows.slice(0, 200).forEach((s) => list.appendChild(subCard(s, gyms, freezes)));
  if (!rows.length) list.appendChild(el('p', 'muted', 'مفيش اشتراكات لسه.'));
  view.appendChild(list);
}

/* ---------- حجوزات المتدربين ---------- */
// الحجوزات — السعر والكود ويوم الزيارة من السيرفر
async function bookingsView(opts) {
  const gyms = await q('gyms', (r) => r.order('created_at', { ascending: false }));
  const bookings = await q('bookings', (r) => r.order('booked_at', { ascending: false }).limit(2000));
  let services = [];
  try {
    services = await q('services');
  } catch (e) {
    services = [];
  }
  let users = [];
  try {
    const { data } = await sb.rpc('admin_list_users');
    users = data || [];
  } catch (e) {
    users = [];
  }
  // الاسم بس: رقم المتدرب مابيتعرضش في صف حجز ولا كارت (قانون أمير).
  const who = (id) => {
    const u = users.find((x) => x.id === id);
    if (!u) return { name: 'مش مسجل' };
    return { name: u.full_name || u.email || 'حساب بدون اسم' };
  };
  const svcName = (id) => (services.find((s) => s.id === id) || {}).name || 'خدمة';
  const gymName = (id) => (gyms.find((g) => g.id === id) || {}).name || '—';

  const ACTIVE = ['booked', 'active', 'pending', 'awaiting_code', 'new'];
  const CONFIRMED = ['confirmed', 'done', 'completed', 'used'];
  const CANCELED = ['canceled', 'cancelled', 'rejected', 'expired'];
  const groupOf = (st) => {
    const s = String(st || '').toLowerCase();
    if (CONFIRMED.includes(s)) return 'confirmed';
    if (CANCELED.includes(s)) return 'canceled';
    if (ACTIVE.includes(s)) return 'active';
    return 'active';
  };
  const GROUP_AR = { all: 'الكل', active: 'نشط', confirmed: 'مؤكد', canceled: 'ملغي' };
  const GROUP_CLS = { active: 'wait', confirmed: 'ok', canceled: 'no' };

  const gymFilter = (opts && opts.gym) || '';
  let tab = (opts && opts.tab) || 'all';
  let codeQ = '';

  view.appendChild(el('h2', null, 'الحجوزات'));
  view.appendChild(
    el(
      'p',
      'muted',
      'كل حجز متدرب في الجيمات: الكود والمبلغ والحالة. الحجز بيتأكد بكوده من صاحب الجيم، والملغي مايتحسبش في الإيراد.'
    )
  );

  const inGym = gymFilter ? bookings.filter((b) => b.gym_id === gymFilter) : bookings;
  const counted = (g) => (g === 'all' ? inGym.length : inGym.filter((b) => groupOf(b.status) === g).length);

  const tabChips = ['all', 'active', 'confirmed', 'canceled'].map((g) =>
    btn(GROUP_AR[g] + ' — ' + counted(g), tab === g ? 'ok' : '', async () => go('bookings', { gym: gymFilter, tab: g }))
  );
  // صف الحالة كله في سطر واحد: الكل/نشط/مؤكد/ملغي — بدل ما «ملغي» ينزل لوحده.
  const tabRow = filterRow('الحالة', tabChips);
  tabRow.querySelector('.fchips').classList.add('one-line');
  view.appendChild(tabRow);

  const found = el('div');
  const lookup = lookupRow('اكتب كود الحجز', async (rawCode) => {
      const c = String(rawCode == null ? '' : rawCode).trim().toUpperCase();
      found.innerHTML = '';
      codeQ = c;
      if (!c) {
        go('bookings', { gym: gymFilter, tab });
        return;
      }
      const hits = bookings.filter((b) => String(b.code || '').toUpperCase() === c);
      if (!hits.length) {
        found.appendChild(el('p', 'err', 'مفيش حجز بالكود ده.'));
        return;
      }
      hits.forEach((b) => found.appendChild(bookingCard(b)));
  });
  view.appendChild(lookup.row);
  view.appendChild(found);

  const gymChips = [btn('كل الجيمات', gymFilter === '' ? 'ok' : '', async () => go('bookings', { gym: '', tab }))];
  gyms.forEach((g) =>
    gymChips.push(btn(g.name, gymFilter === g.id ? 'ok' : '', async () => go('bookings', { gym: g.id, tab })))
  );
  view.appendChild(filterRow('الجيم', gymChips));

  function bookingCard(b) {
    // حجز المكتب (source = 'desk') مالوش حساب متدرب: بنعرض الاسم والتليفون
    // اللي صاحب الجيم كتبهم، ومبنقعش على اسم حساب المتدرب لو مش موجود.
    const isDesk = b.source === 'desk';
    const p = isDesk ? { name: '' } : who(b.trainee_id);
    const buyerName = (b.buyer_name || '').trim() || (isDesk ? 'زائر من المكتب' : p.name);
    const g = groupOf(b.status);
    const bits = [
      'الجيم: ' + gymName(b.gym_id),
      'الخدمة: ' + svcName(b.service_id),
      (isDesk ? 'حجز من المكتب: ' : 'المتدرب: ') + buyerName,
      'المبلغ: ' + money(b.amount),
      'الحجز: ' + stamp(b.booked_at),
    ];
    if (b.confirmed_at) bits.push('اتأكد: ' + stamp(b.confirmed_at));
    bits.push('الحالة المسجلة: ' + statusAr(b.status));
    return item(buyerName + ' — ' + svcName(b.service_id), bits.join('\n'), {
      text: GROUP_AR[g],
      cls: GROUP_CLS[g],
    });
  }

  const rows = inGym.filter((b) => tab === 'all' || groupOf(b.status) === tab);
  // السطر ده بيقول كام صف بيتعرض بعد الفلتر — وبس لما يكون فيه فلتر شغال.
  // مش بيكرر رقم الكبسولة، ومش بيظهر في العرض الكامل.
  if (tab !== 'all' || gymFilter) {
    view.appendChild(el('p', 'muted', 'معروض ' + rows.length + ' من ' + inGym.length + ' حجز.'));
  }
  const list = el('div', 'list');
  rows.slice(0, 300).forEach((b) => list.appendChild(bookingCard(b)));
  if (!rows.length) list.appendChild(el('p', 'muted', 'مفيش حجوزات في الحالة دي.'));
  view.appendChild(list);
}

/* ---------- بلاغات وطلبات حذف ---------- */
// طوابير: طلبات الحذف والبلاغات
async function queuesView() {
  let dels = [];
  let reps = [];
  let loadErr = '';
  try {
    dels = await q('deletion_requests', (r) => r.order('created_at', { ascending: false }).limit(300));
  } catch (e) {
    dels = [];
    loadErr = e.message || String(e);
  }
  try {
    reps = await q('reports', (r) => r.order('created_at', { ascending: false }).limit(300));
  } catch (e) {
    reps = [];
    loadErr = loadErr || e.message || String(e);
  }
  let users = [];
  try {
    const { data } = await sb.rpc('admin_list_users');
    users = data || [];
  } catch (e) {
    users = [];
  }
  const who = (id) => {
    const u = users.find((x) => x.id === id);
    if (!u) return String(id || '').slice(0, 8) || 'حساب مش معروف';
    return u.full_name || u.email || String(id).slice(0, 8);
  };
  const ST_AR = {
    pending: 'مستني',
    new: 'جديد',
    done: 'تم',
    completed: 'تم',
    rejected: 'مرفوض',
    ignored: 'اتجاهل',
  };
  const stAr = (s) => ST_AR[String(s || '').toLowerCase()] || s || '—';
  const stCls = (s) => {
    const v = String(s || '').toLowerCase();
    if (v === 'done' || v === 'completed') return 'ok';
    if (v === 'rejected' || v === 'ignored') return 'no';
    return 'wait';
  };

  view.appendChild(el('h2', null, 'بلاغات وطلبات حذف'));
  view.appendChild(
    el(
      'p',
      'muted',
      'طلبات حذف الحساب والبلاغات اللي المتدربين بعتوها من التطبيق. «تم الحذف» بينفذ الحذف على السيرفر (البيانات الشخصية بتتمسح، الدخول بيتقفل، والسجلات المالية بتفضل)، و«رفض» بيقفل الطلب من غير تنفيذ. البلاغ بيتقفل بـ«خلص» أو «تجاهل».'
    )
  );
  if (loadErr) view.appendChild(el('p', 'err', 'مش قادرين نقرأ الطلبات: ' + loadErr));

  const pendingDels = dels.filter((d) => !['done', 'completed', 'rejected'].includes(String(d.status || '').toLowerCase()));
  const pendingReps = reps.filter((r) => !['done', 'completed', 'rejected', 'ignored'].includes(String(r.status || '').toLowerCase()));
  const stats = el('div', 'stats');
  const mk = (n, l) => {
    const d = el('div', 'stat');
    d.appendChild(el('div', 'n', n));
    d.appendChild(el('div', 'l', l));
    stats.appendChild(d);
  };
  mk(String(pendingDels.length), 'طلبات حذف مستنية');
  mk(String(pendingReps.length), 'بلاغات مستنية');
  mk(String(dels.length), 'كل طلبات الحذف');
  mk(String(reps.length), 'كل البلاغات');
  view.appendChild(stats);

  view.appendChild(el('h2', null, 'طلبات حذف الحساب — ' + dels.length));
  const dList = el('div', 'list');
  dels.forEach((d) => {
    const acts = [];
    const st = String(d.status || '').toLowerCase();
    const delErr = el('div');
    if (!['done', 'completed', 'rejected'].includes(st)) {
      acts.push(
        // الحذف ملك السيرفر (admin_anonymize_account): بيمسح البيانات الشخصية ويقفل الدخول
        // وبيسيب السجلات المالية مربوطة بنفس البروفايل. مفيش حالة بتتكتب من المتصفح.
        btn('تم الحذف', 'ok', async () => {
          delErr.innerHTML = '';
          const res = await sb.rpc('admin_anonymize_account', { p_request_id: d.id });
          const msg = res && res.error
            ? (res.error.message || String(res.error))
            : (res && res.data && res.data.ok === true
                ? ''
                : ((res && res.data && (res.data.message || res.data.error)) || 'السيرفر رفض التنفيذ من غير رسالة'));
          if (msg) {
            delErr.appendChild(el('p', 'err', 'السيرفر رفض الحذف: ' + msg));
            return;
          }
          const rr = (res && res.data) || {};
          if (typeof toast === 'function') {
            toast(rr.already ? 'الطلب كان اتنفذ قبل كده — مفيش تغيير' : 'اتنفذ: البيانات الشخصية اتمسحت والدخول اتقفل');
          }
          go('queues');
        }),
        btn('رفض', 'no', async () => {
          const { error } = await sb
            .from('deletion_requests')
            .update({ status: 'rejected', updated_at: new Date().toISOString() })
            .eq('id', d.id);
          if (error) throw error;
          go('queues');
        })
      );
    }
    const bits = [
      'الحساب: ' + who(d.owner),
      d.note ? 'ملاحظة: ' + d.note : 'من غير ملاحظة',
      'اتطلب: ' + stamp(d.created_at),
    ];
    if (d.updated_at && d.updated_at !== d.created_at) bits.push('اتحرّك: ' + stamp(d.updated_at));
    const dueAt = d.due_at ? new Date(d.due_at) : null;
    if (dueAt) {
      const late = dueAt.getTime() < Date.now() && !['done', 'completed', 'rejected'].includes(st);
      bits.push('مستحق التنفيذ: ' + stamp(d.due_at) + (late ? ' — متأخر' : ''));
    }
    if (d.done_at) bits.push('اتنفذ: ' + stamp(d.done_at));
    const dCard = item(who(d.owner) + ' — طلب حذف حساب', bits.join('\n'), { text: stAr(d.status), cls: stCls(d.status) }, acts);
    dCard.appendChild(delErr);
    dList.appendChild(dCard);
  });
  if (!dels.length) dList.appendChild(el('p', 'muted', 'مفيش طلبات حذف حساب.'));
  view.appendChild(dList);

  view.appendChild(el('h2', null, 'بلاغات على الجيمات — ' + reps.length));
  const rList = el('div', 'list');
  reps.forEach((r) => {
    const acts = [];
    const st = String(r.status || '').toLowerCase();
    if (!['done', 'completed', 'rejected', 'ignored'].includes(st)) {
      acts.push(
        btn('خلص', 'ok', async () => {
          const { error } = await sb.from('reports').update({ status: 'done' }).eq('id', r.id);
          if (error) throw error;
          go('queues');
        }),
        btn('تجاهل', 'no', async () => {
          const { error } = await sb.from('reports').update({ status: 'ignored' }).eq('id', r.id);
          if (error) throw error;
          go('queues');
        })
      );
    }
    const bits = [
      'الجيم: ' + (r.gym_name || '—'),
      'السبب: ' + (r.reason || '—'),
      r.details ? 'التفاصيل: ' + r.details : 'من غير تفاصيل',
      'مين بعت: ' + who(r.owner),
      'الوقت: ' + stamp(r.created_at),
    ];
    rList.appendChild(
      item((r.gym_name || 'بلاغ') + ' — ' + (r.reason || ''), bits.join('\n'), {
        text: stAr(r.status),
        cls: stCls(r.status),
      }, acts)
    );
  });
  if (!reps.length) rList.appendChild(el('p', 'muted', 'مفيش بلاغات.'));
  view.appendChild(rList);
}

/* ---------- تجميد وإعادة بيع ---------- */
// التجميد وإعادة البيع
async function freesaleView(opts) {
  const gyms = await q('gyms');
  const freezes = await q('freezes', (r) => r.order('created_at', { ascending: false }).limit(500));
  const resales = await q('resales', (r) => r.order('created_at', { ascending: false }).limit(500));
  const subs = await q('subscriptions');
  const { data: cs } = await sb.from('commission_settings').select('*').maybeSingle();
  const pct = cs ? Number(cs.percent || 0) : 0;
  const gymFilter = (opts && opts.gym) || '';
  const gymName = (id) => (gyms.find((g) => g.id === id) || {}).name || '—';
  const subOf = (id) => subs.find((s) => s.id === id) || {};

  view.appendChild(el('h2', null, 'تجميد وإعادة بيع'));
  view.appendChild(
    el(
      'p',
      'muted',
      'كل تجميد وبيع بياخد عمولة من محفظة صاحب الجيم. رسوم التجميد بتيجي من السيرفر: سعر الاشتراك × أيام التجميد ÷ أيام الاشتراك. اللوحة مابتحسبش حاجة بنفسها. العمولة الحالية ' +
        pct +
        '% وبتتخصم كاملة للتطبيق، من غير أي تقسيم.'
    )
  );
  const chips = el('div', 'row');
  chips.style.margin = '6px 0 10px';
  chips.appendChild(btn('كل الجيمات', gymFilter === '' ? 'ok' : '', async () => go('freesale', { gym: '' })));
  gyms.forEach((g) => chips.appendChild(btn(g.name, gymFilter === g.id ? 'ok' : '', async () => go('freesale', { gym: g.id }))));
  view.appendChild(chips);

  const fs = gymFilter ? freezes.filter((f) => f.gym_id === gymFilter) : freezes;
  const rs = gymFilter ? resales.filter((r) => r.gym_id === gymFilter) : resales;

  view.appendChild(el('h2', null, 'التجميد — ' + fs.length));
  const fList = el('div', 'list');
  // الرسوم من السيرفر بس: base_amount للتجميد اللي اتحصّل، و freeze_quote للّي لسه.
  // مفيش أي حساب في المتصفح، ومفيش تحذير مبني على قاعدة مخترعة.
  const quoteOf = async (subId, days) => {
    try {
      const { data, error } = await sb.rpc('freeze_quote', { p_sub_id: subId, p_days: days });
      if (error) return null;
      return data == null ? null : Number(data);
    } catch (e) {
      return null;
    }
  };
  for (const f of fs) {
    const s = subOf(f.subscription_id);
    const recorded = f.cash_amount != null;
    const serverFee = recorded
      ? Number(f.base_amount || 0)
      : f.actual_days == null
        ? null
        : await quoteOf(f.subscription_id, Number(f.actual_days));
    const lines = ['الجيم: ' + gymName(f.gym_id), 'الاشتراك: ' + (s.service_name || '—') + ' • كود ' + (s.code || '—')];
    if (serverFee == null) {
      lines.push('رسوم التجميد: بتتحسب وقت التحصيل من السيرفر — مفيش رقم هنا');
    } else {
      lines.push('رسوم التجميد' + (recorded ? ' (المسجل)' : ' (المتوقع)') + ': ' + money(serverFee));
      if (pct) {
        lines.push('عمولة ' + pct + '% من ' + money(serverFee) + ' = ' + money(Math.round((serverFee * pct) / 100)) + ' ج.م — بتتخصم كاملة من محفظة صاحب الجيم');
      }
    }
    lines.push(stamp(f.created_at));
    fList.appendChild(
      item((s.buyer_name || 'اشتراك') + ' — ' + f.days + ' يوم', lines.join('\n'), {
        text: f.days + ' يوم',
        cls: '',
      })
    );
  }
  if (!fs.length) fList.appendChild(el('p', 'muted', 'مفيش تجميد في الفترة المعروضة.'));
  view.appendChild(fList);

  view.appendChild(el('h2', null, 'إعادة البيع — ' + rs.length));
  const rList = el('div', 'list');
  rs.forEach((r) => {
    const s = subOf(r.subscription_id);
    const saleTotal = Math.round((Number(r.sale_price || 0) * pct) / 100);
    rList.appendChild(
      item(
        (s.buyer_name || 'اشتراك') + ' — بيع بـ ' + money(r.sale_price),
        'الجيم: ' + gymName(r.gym_id) +
          '\nالمشتري: ' + (r.buyer_name || '—') +
          '\nالاشتراك: ' + (s.service_name || '—') + ' • كود ' + (s.code || '—') +
          '\nالعمولة ' + pct + '% من ' + money(r.sale_price) + ' = ' + money(saleTotal) + ' ج.م — بتتخصم كاملة' +
          '\n' + stamp(r.created_at),
        { text: money(r.sale_price), cls: '' }
      )
    );
  });
  if (!rs.length) rList.appendChild(el('p', 'muted', 'مفيش عمليات بيع.'));
  view.appendChild(rList);
}

/* ---------- جيم واحد: التحرير + الفروع + الفريق + الخدمات ---------- */
// صفحة الجيم: الخدمات والفروع والموظفين وأيام الخدمة
/* ---------- ظهور الجيم للمتدربين ----------
   الحكم بييجي من السيرفر نفسه: gym_public_status (migration 79) هي نسخة حرفية
   من سياسة public_gyms، وفيها شرط «فيه خدمة منشورة». اللوحة كانت بتحسب الحكم
   لوحدها من الموافقة والتفعيل والمحافظة، فجيم من غير أي خدمة منشورة كان بيوصف
   بأنه «ظاهر في التطبيق» وهو مش في كتالوج المتدربين خالص.
   مفيش إعادة حساب للقاعدة هنا: بنقرا الأعلام اللي رجعت وبنترجمها لكلام.
   النتيجة بتتخزن للجلسة عشان الصفحة الواحدة ما تسألش عن نفس الجيم مرتين. */
async function govEnabledMap() {
  const rows = await q('governorates');
  const m = {};
  rows.forEach((g) => { m[g.name] = !!g.enabled; });
  return m;
}

const VIS_CACHE = new Map();

async function gymVisibility(g) {
  if (!g || !g.id) {
    return { visible: false, unknown: false, why: 'الجيم مش موجود.', short: 'الجيم مش موجود' };
  }
  const key = String(g.id);
  if (VIS_CACHE.has(key)) return VIS_CACHE.get(key);
  let flags = null;
  try {
    const { data, error } = await sb.rpc('gym_public_status', { p_gym: key });
    if (error) throw error;
    flags = data && typeof data === 'object' ? data : null;
  } catch (e) {
    flags = null;
  }
  const out = gymVisibilityWords(g, flags);
  VIS_CACHE.set(key, out);
  return out;
}

// ترجمة أعلام السيرفر لكلام. الترتيب: أول شرط ناقص هو اللي بيتقال، لأنه أول
// حاجة تتصلح. ولو كل الشروط تمام والسيرفر لسه بيقول مش عام، بنقول كده من غير
// ما نخترع سبب.
function gymVisibilityWords(g, f) {
  if (!f) {
    // النداء نفسه فشل: ممنوع نقول «ظاهر» من غير دليل.
    return {
      visible: false,
      unknown: true,
      why: 'مش قادرين نتأكد إن الجيم ظاهر — قراءة حالته من السيرفر فشلت',
      short: 'مش قادرين نتأكد',
    };
  }
  if (f.found !== true) {
    // الجيم موجود عندنا ومش موجود في الدالة: تناقض في البيانات، وبنقوله.
    return {
      visible: false,
      unknown: true,
      why: 'مش قادرين نتأكد إن الجيم ظاهر — السيرفر مرجّعش الجيم',
      short: 'مش قادرين نتأكد',
    };
  }
  if (f.public === true) return { visible: true, unknown: false, why: 'ظاهر في التطبيق', short: '' };
  const gov = (g.governorate || '').trim();
  if (!f.approved) {
    return g.approval === 'rejected'
      ? { visible: false, unknown: false, why: 'مش ظاهر: الطلب مرفوض', short: 'الطلب مرفوض' }
      : { visible: false, unknown: false, why: 'مش ظاهر: لسه مستني موافقة', short: 'مستني موافقة' };
  }
  if (!f.enabled) {
    return { visible: false, unknown: false, why: 'مش ظاهر: الجيم متوقف', short: 'الجيم متوقف' };
  }
  if (!f.governorate_enabled) {
    return {
      visible: false,
      unknown: false,
      why: 'مش ظاهر: محافظة «' + (gov || '؟') + '» مقفولة',
      short: 'المحافظة مقفولة',
    };
  }
  if (!f.has_live_service) {
    return { visible: false, unknown: false, why: 'مش ظاهر: مفيش خدمات لسه', short: 'مفيش خدمات لسه' };
  }
  return { visible: false, unknown: false, why: 'مش ظاهر للمتدربين', short: 'مش ظاهر' };
}

/* ---------- حالة نشر الخدمة ----------
   «منشورة» عمود على الخدمة بيحسبه تريجر السيرفر، و«ظاهرة» بتيجي من الدالة
   service_is_public — نفس اللي owner_save_service بيرجّعها في discoverable.
   اللوحة بتقرا الاتنين من السيرفر ومابتحسبش القاعدة بنفسها؛ اللي بتعمله هو
   إنها تقول الناقص بالسطور اللي صاحب الجيم يشوفها. */
// جاهزية الخدمة بتيجي من السيرفر نفسه (service_is_publishable)، مش من إعادة حساب
// للقاعدة هنا، عشان الشارة وسلوك النشر ما يختلفوش.
async function servicePublishable(serviceId) {
  try {
    const { data, error } = await sb.rpc('service_is_publishable', { p_service: serviceId });
    if (error) return null;
    return data === true;
  } catch (e) {
    return null;
  }
}

async function serviceDiscoverable(serviceId) {
  try {
    const { data, error } = await sb.rpc('service_is_public', { p_service: serviceId });
    if (error) return null;
    return data === true;
  } catch (e) {
    return null;
  }
}

function serviceStateLine(svc, periods, discoverable, gymVis) {
  if (discoverable === true) return 'ظاهرة للمتدربين';
  if (discoverable === null) return 'مقدرناش نتأكد إنها ظاهرة';
  if (!svc.active) return 'مخفية — الخدمة موقوفة';
  const act = periods === null ? null : (periods || []).filter((p) => p.active);
  const anySlotPrice = act ? act.some((p) => Number(p.price) > 0) : false;
  if (!(Number(svc.price) > 0) && !anySlotPrice) return 'مخفية — السعر صفر';
  if (act === null) return 'مخفية — مواعيد الفترات ما وصلتش';
  if (!act.length) return 'مخفية — مفيش فترة شغالة';
  if (!act.some((p) => p.from_time && p.to_time && Number(p.price) > 0 && p.weekdays && p.weekdays.length)) {
    return 'مخفية — الفترات ناقصة وقت أو أيام';
  }
  if (gymVis && !gymVis.visible) return 'مخفية — ' + (gymVis.short || 'الجيم مش ظاهر');
  return 'مخفية — مش منشورة على السيرفر';
}

async function gymView(opts) {
  const id = opts && opts.id;
  const gyms = await q('gyms', (r) => r.eq('id', id));
  const gym = gyms[0];
  if (!gym) {
    view.appendChild(el('p', 'err', 'الجيم مش موجود.'));
    return;
  }
  const branches = await q('branches', (r) => r.eq('gym_id', id));
  const staff = await q('staff', (r) => r.eq('gym_id', id));
  const services = await q('services', (r) => r.eq('gym_id', id));
  const days = await q('service_days');
  const periodsByService = new Map(await Promise.all(services.map(async (service) => [service.id, await loadServicePeriods(service)])));
  let owners = [];
  try {
    const { data } = await sb.rpc('admin_list_users');
    owners = data || [];
  } catch (e) {
    owners = [];
  }
  const ownerOpts = owners.map((o) => [o.id, o.full_name || o.email || String(o.id).slice(0, 8)]);

  const govs = await govEnabledMap();
  const vis = await gymVisibility(gym);
  const pageUrl = 'https://godgy-eg.github.io/godgy/dashboard/gym.html?id=' + encodeURIComponent(gym.id);
  // الصفحة العامة (gym.html) بتقرا بمفتاح anon من غير جلسة، فبتخضع لنفس سياسة
  // public_gyms: جيم في محافظة مقفولة بيرجع صفر صفوف والصفحة بتقول «مش متاح».
  const pageLive = vis.visible;
  // لو مقدرناش نتأكد، الأزرار بتفضل موجودة (اللينك نفسه مش مؤذي)، والكلام
  // بيقول إننا مش عارفين — بدل ما ننفي أو نأكد من غير دليل.
  const pageLinkable = vis.visible || !!vis.unknown;
  // الاسم سطر لوحده، والأزرار في صف تحته: الاسم عنوان الصفحة، مش لافتة على زرار.
  view.appendChild(el('h2', null, gym.name));
  const head = el('div', 'row');
  head.style.margin = '0 0 6px';
  head.style.alignItems = 'center';
  if (pageLinkable) {
    const openBtn = btn('افتح صفحة الجيم', 'primary', async () => {
      window.open(pageUrl, '_blank', 'noopener');
    });
    openBtn.style.width = 'auto';
    openBtn.style.marginTop = '0';
    head.appendChild(openBtn);
    head.appendChild(
      btn('انسخ الرابط', '', async () => {
        try {
          await navigator.clipboard.writeText(pageUrl);
          toast('اللينك اتنسخ — ابعته للعميل على واتساب');
        } catch (e) {
          window.prompt('انسخ اللينك ده وابعته للعميل:', pageUrl);
        }
      })
    );
  }
  head.appendChild(btn('رجوع للجيمات', '', async () => go('gyms')));
  view.appendChild(head);
  // أرقام النشاط (قرار أمير، ٢٣ ديسمبر ٢٠٢٦): عمليات مؤكدة، إلغاءات آخر
  // لحظتين، وطلبات اشتراك ملغية. كلها من الخادم — مفيش رقم محسوب هنا،
  // ولو القراية فشلت مفيش أرقام مخترعة (الصفحة بتكمل عادي).
  try {
    const counters = await sb.rpc('gym_activity_counters', { p_gym: id, p_days: 30 });
    const c = counters && counters.data;
    if (!counters.error && c && c.ok) {
      const stats = el('div', 'stats');
      const mk = (n, l) => {
        const d = el('div', 'stat');
        d.appendChild(el('div', 'n', String(n == null ? '—' : n)));
        d.appendChild(el('div', 'l', l));
        stats.appendChild(d);
      };
      mk(c.confirmed_ops, 'عمليات مؤكدة (٣٠ يوم)');
      mk(c.late_cancels, 'إلغاءات آخر لحظتين');
      mk(c.cancelled_sub_requests, 'طلبات اشتراك ملغية');
      view.appendChild(stats);
    }
  } catch (e) {
    // الأرقام مش أساس الصفحة: مفيش رسالة خطأ بتقفل شاشة الجيم.
  }
  view.appendChild(
    el('p', 'muted', pageLive
      ? 'صفحة الجيم العامة شغالة وبتفتح من غير تسجيل دخول — أي حد عنده اللينك يشوف بيانات الجيم.'
      : vis.unknown
        ? 'مش قادرين نتأكد إن صفحة الجيم العامة شغالة دلوقتي — اللينك تحت، ولو فتح ومفيش بيانات يبقى الجيم مش ظاهر.'
        : 'مفيش صفحة عامة هتفتح للجيم ده دلوقتي — ' + vis.why + '.')
  );
  view.appendChild(
    el(
      'p',
      'muted',
      'الموافقة: ' +
        approvalAr(gym.approval) +
        ' • ' +
        (gym.enabled ? 'مفعّل' : 'موقوف') +
        ' • ' +
        (gym.area || 'بدون منطقة') +
        ' • ' +
        (gym.governorate
          ? 'محافظة ' + gym.governorate + ' (' + (govs[gym.governorate] ? 'مفتوحة' : 'مقفولة') + ')'
          : 'من غير محافظة')
    )
  );
  // مكان الجيم: النقطة اللي الحضور بيتقاس عليها، ومن حطها. الجيم من غير
  // دبوس بيبقى مكانه تخمين الجيوكودر من نص العنوان — وده اللي بيتقال هنا.
  const pointCard = el('div', 'card');
  pointCard.style.maxWidth = '760px';
  pointCard.appendChild(el('h3', null, 'مكان الجيم'));
  if (gym.lat != null && gym.lng != null) {
    pointCard.appendChild(
      el('p', null, 'الإحداثيات: ' + Number(gym.lat).toFixed(5) + ', ' + Number(gym.lng).toFixed(5))
    );
    const src = gym.point_source === 'pin'
      ? 'دبوس صاحب الجيم'
      : gym.point_source === 'admin'
        ? 'حدده الأدمن'
        : gym.point_source === 'geocode'
          ? 'من الجيوكودر (من نص العنوان)'
          : 'مصدره مش متسجل';
    pointCard.appendChild(el('p', 'muted', 'المصدر: ' + src));
    const link = document.createElement('a');
    link.href = 'https://www.google.com/maps/search/?api=1&query=' + gym.lat + ',' + gym.lng;
    link.target = '_blank';
    link.rel = 'noopener';
    link.className = 'btn';
    link.textContent = 'افتح المكان على الخريطة';
    pointCard.appendChild(link);
  } else {
    pointCard.appendChild(el('p', 'err', 'الجيم ده مالوش نقطة على الخريطة.'));
    pointCard.appendChild(
      el('p', 'muted',
        'حالة الجيوكودر: ' + (gym.geocode_status || '—') +
        (gym.geocode_note ? ' • اتدوّر عليه بـ: ' + gym.geocode_note : '') +
        ' — من غير نقطة، حضور المتدرب مش بيتقاس على حاجة.')
    );
  }
  view.appendChild(pointCard);

  if (gym.approval !== 'approved') {
    const apRow = el('div', 'row');
    apRow.appendChild(
      btn('قبول الجيم', 'ok', async () => {
        const rawAmt = window.prompt('مكافأة الترحيب (ج.م) — 0 يعني بدون مكافأة', String(bonusDefault));
        if (rawAmt === null) return;
        const amt = Math.max(0, Math.round(Number(rawAmt || 0)));
        if (!Number.isFinite(amt)) throw new Error('مبلغ المكافأة مش رقم.');
        const { error } = await sb.rpc('approve_gym', { p_gym: gym.id, p_bonus: amt });
        if (error) throw error;
        go('gym', { id: gym.id });
      })
    );
    apRow.appendChild(
      btn('رفض الجيم', 'no', async () => {
        const { error } = await sb
          .from('gyms')
          .update({ approval: 'rejected', enabled: false })
          .eq('id', gym.id);
        if (error) throw error;
        go('gym', { id: gym.id });
      })
    );
    view.appendChild(
      el(
        'p',
        'muted',
        'الجيم ده لسه مش ظاهر للمتدربين. القبول بيخليه يظهر في التطبيق' +
          (gym.governorate && !govs[gym.governorate]
            ? ' — بس محافظة «' + gym.governorate + '» مقفولة، فلازم تتفتح كمان قبل ما يظهر'
            : '') +
          '، والرفض بيقفله ويخفيه خالص.'
      )
    );
    view.appendChild(apRow);
  }

  // مكافأة إدارية لجيم معيّن — بتتكرر
  const bAmt = document.createElement('input');
  bAmt.type = 'number';
  bAmt.min = '1';
  bAmt.placeholder = 'المبلغ (ج.م)';
  bAmt.style.maxWidth = '150px';
  const bWhy = document.createElement('input');
  bWhy.placeholder = 'سبب المكافأة';
  bWhy.style.maxWidth = '260px';
  // عنوان ثابت فوق كل خانة: الخانة الفاضية بتقول المطلوب، والعنوان بيفضل
  // موجود بعد ما يتكتب فيها.
  const bAmtWrap = el('div');
  bAmtWrap.appendChild(el('label', null, 'المبلغ (ج.م)'));
  bAmtWrap.appendChild(bAmt);
  const bWhyWrap = el('div');
  bWhyWrap.appendChild(el('label', null, 'سبب المكافأة'));
  bWhyWrap.appendChild(bWhy);
  const bRow = el('div', 'row');
  bRow.style.marginTop = '8px';
  bRow.style.alignItems = 'flex-end';
  bRow.appendChild(bAmtWrap);
  bRow.appendChild(bWhyWrap);
  const bAddBtn = btn('أضف المكافأة', 'primary', async () => {
      const amt = Number(bAmt.value || 0);
      const why = (bWhy.value || '').trim();
      if (!amt || amt <= 0) throw new Error('اكتب مبلغ أكبر من صفر.');
      if (!why) throw new Error('اكتب السبب عشان يتسجل في كشف الحساب.');
      if (!window.confirm('مكافأة ' + money(amt) + ' لجيم «' + (gym.name || 'بدون اسم') + '»\nالسبب: ' + why + '\n\nمتأكد؟')) return;
      const opId = crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + '-' + Math.random().toString(16).slice(2);
      const { data, error } = await sb.rpc('grant_bonus', { p_gym: gym.id, p_amount: amt, p_reason: why, p_op_id: opId });
      if (error) throw error;
      if (Number(data || 0) === 0) toast('المكافأة دي اتسجلت قبل كده — مفيش حاجة اتضافت', true);
      go('gym', { id: gym.id });
  });
  bAddBtn.style.width = 'auto';
  bAddBtn.style.marginTop = '0';
  bRow.appendChild(bAddBtn);
  const bonusCard = el('div', 'card');
  bonusCard.appendChild(el('h2', null, 'مكافأة من الإدارة'));
  bonusCard.appendChild(
    el(
      'p',
      'muted',
      'بتتحول لمحفظة صاحب الجيم كسطر «مكافأة من الإدارة — السبب»، والمبلغ بيتضاف للرصيد في نفس اللحظة. تقدر تديها أكتر من مرة لأسباب مختلفة، والجيم لازم يكون مقبول.'
    )
  );
  bonusCard.appendChild(bRow);
  view.appendChild(bonusCard);

  // تحرير بيانات الجيم
  const fName = field('اسم الجيم', gym.name);
  const fArea = field('المنطقة', gym.area);
  const fAddr = field('العنوان', gym.address);
  const fPhone = field('تليفون', gym.phone);
  const fLat = field('خط العرض', gym.lat);
  const fLng = field('خط الطول', gym.lng);
  const fOwner = pick('صاحب الجيم', ownerOpts, gym.owner_id);
  const fOn = check('الجيم مفعّل', gym.enabled);
  view.appendChild(
    formCard([fName, fArea, fAddr, fPhone, fLat, fLng, fOwner, fOn], async () => {
      const payload = {
        name: fName.input.value.trim(),
        area: fArea.input.value.trim(),
        address: fAddr.input.value.trim(),
        phone: fPhone.input.value.trim(),
        lat: fLat.input.value === '' ? null : Number(fLat.input.value),
        lng: fLng.input.value === '' ? null : Number(fLng.input.value),
        owner_id: fOwner.input.value,
        enabled: fOn.input.checked,
      };
      if (!payload.name) throw new Error('اسم الجيم مطلوب.');
      const { error } = await sb.from('gyms').update(payload).eq('id', id);
      if (error) throw error;
      go('gym', { id: id });
    }, 'حفظ بيانات الجيم')
  );

  // الفروع
  view.appendChild(el('h2', null, 'الفروع — ' + branches.length));
  const bList = el('div', 'list');
  branches.forEach((b) => {
    const box = item(
      b.name || 'فرع',
      (b.address || '—') + ' • ' + (b.phone || 'بدون تليفون') + (b.open_time && b.close_time ? '\nالمواعيد: ' + fmtTimeRange(b.open_time, b.close_time) : (b.hours ? '\nالمواعيد: ' + b.hours : '')),
      null,
      [
        btn('حذف', 'no', async () => {
          if (!await uiConfirm('حذف الفرع ' + (b.name || '') + '؟')) return;
          const { error } = await sb.from('branches').delete().eq('id', b.id);
          if (error) throw error;
          go('gym', { id: id });
        }),
      ]
    );
    bList.appendChild(box);
  });
  if (!branches.length) bList.appendChild(el('p', 'muted', 'مفيش فروع.'));
  view.appendChild(bList);

  const nbName = field('اسم الفرع', '');
  const nbAddr = field('العنوان', '');
  const nbPhone = field('التليفون', '');
  const nbOpen = field('يفتح الساعة', '', 'time');
  const nbClose = field('يقفل الساعة', '', 'time');
  view.appendChild(
    formCard([el('h2', null, 'فرع جديد'), nbName, nbAddr, nbPhone, nbOpen, nbClose], async () => {
      if (!nbName.input.value.trim()) throw new Error('اسم الفرع مطلوب.');
      const { error } = await sb.from('branches').insert({
        gym_id: id,
        name: nbName.input.value.trim(),
        address: nbAddr.input.value.trim(),
        phone: nbPhone.input.value.trim(),
        open_time: nbOpen.input.value || null,
        close_time: nbClose.input.value || null,
      });
      if (error) throw error;
      go('gym', { id: id });
    }, 'إضافة فرع')
  );

  // الفريق
  view.appendChild(el('h2', null, 'الفريق — ' + staff.length));
  const branchOpts = [['', 'كل الفروع']].concat(branches.map((b) => [b.id, b.name || 'فرع']));
  const sList = el('div', 'list');
  staff.forEach((s) => {
    const br = branches.find((b) => b.id === s.branch_id);
    sList.appendChild(
      item(
        s.name || 'موظف',
        (s.phone || 'بدون تليفون') + ' • ' + (br ? br.name : 'كل الفروع') +
          '\n' + (s.can_accept_requests ? 'بيستقبل الطلبات' : 'مش بيستقبل طلبات') +
          ' • ' + (s.can_confirm_payment ? 'بيأكد الدفع' : 'مش بيأكد الدفع'),
        null,
        [
          btn('حذف', 'no', async () => {
            if (!await uiConfirm('حذف الموظف ' + (s.name || '') + '؟')) return;
            const { error } = await sb.from('staff').delete().eq('id', s.id);
            if (error) throw error;
            go('gym', { id: id });
          }),
        ]
      )
    );
  });
  if (!staff.length) sList.appendChild(el('p', 'muted', 'مفيش موظفين.'));
  view.appendChild(sList);

  const stName = field('اسم الموظف', '');
  const stPhone = field('التليفون', '');
  const stBranch = pick('الفرع', branchOpts, '');
  const stAcc = check('بيستقبل الطلبات', true);
  const stPay = check('بيأكد الدفع', false);
  view.appendChild(
    formCard([el('h2', null, 'موظف جديد'), stName, stPhone, stBranch, stAcc, stPay], async () => {
      if (!stName.input.value.trim()) throw new Error('اسم الموظف مطلوب.');
      const { error } = await sb.from('staff').insert({
        gym_id: id,
        name: stName.input.value.trim(),
        phone: stPhone.input.value.trim(),
        branch_id: stBranch.input.value || null,
        can_accept_requests: stAcc.input.checked,
        can_confirm_payment: stPay.input.checked,
      });
      if (error) throw error;
      go('gym', { id: id });
    }, 'إضافة موظف')
  );

  // الخدمات + أيام العمل
  view.appendChild(el('h2', null, 'الخدمات — ' + services.length));
  const svList = el('div', 'list');
  const discByService = new Map(
    await Promise.all(services.map(async (s) => [s.id, await serviceDiscoverable(s.id)]))
  );
  services.forEach((s) => {
    const box = el('div', 'item');
    const row = el('div', 'row between');
    row.appendChild(el('div', 't', s.name || 'خدمة'));
    row.appendChild(el('span', 'pill ' + (s.active ? 'ok' : 'no'), s.active ? 'شغالة' : 'موقوفة'));
    box.appendChild(row);
    box.appendChild(
      el(
        'div',
        's',
        'السعر: ' + money(s.price) + ' • السعة: ' + s.capacity +
          '\n' + servicePeriodLines(periodsByService.get(s.id)).join('\n')
      )
    );
    box.appendChild(
      el('div', 's', 'النشر: ' + serviceStateLine(s, periodsByService.get(s.id), discByService.get(s.id), vis))
    );
    const mine = days.filter((d) => d.service_id === s.id).map((d) => WEEKDAYS[Number(d.weekday)]).filter(Boolean);
    if (mine.length) box.appendChild(el('div', 's', 'الأيام الافتراضية المسجلة: ' + mine.join('، ')));
    const actions = el('div', 'row');
    if (ATOMIC_SERVICE_WRITES) actions.appendChild(
      btn(s.active ? 'إيقاف الخدمة' : 'تشغيل الخدمة', '', async () => {
        const { data, error } = await sb.rpc('owner_save_service', {
          p_service: s.id, p_gym: id, p_active: !s.active, p_slots: null,
        });
        if (error) throw error;
        if (!data || data.service_id !== s.id) throw new Error('الخادم ما أكدش حفظ الخدمة.');
        go('gym', { id: id });
      })
    );
    box.appendChild(actions);
    svList.appendChild(box);
  });
  if (!services.length) svList.appendChild(el('p', 'muted', 'مفيش خدمات.'));
  view.appendChild(svList);

  view.appendChild(el('p', 'muted', 'إضافة الفترات وتعديل جدولها من تطبيق صاحب الجيم.'));
}

/* ---------- الجيمات ---------- */
// قائمة الجيمات والموافقة عليها
async function gymsView(opts) {
  const gyms = await q('gyms', (r) => r.order('created_at', { ascending: false }));
  let bonusDefault = 0;
  let iAmAdmin = false;
  try {
    const cs = await q('commission_settings', (r) => r.limit(1));
    bonusDefault = Number((cs[0] && cs[0].welcome_bonus) || 0);
  } catch (e) {
    bonusDefault = 0;
  }
  try {
    const u = await sb.auth.getUser();
    const uid = u && u.data && u.data.user && u.data.user.id;
    if (uid) {
      const me = await q('profiles', (r) => r.eq('id', uid).limit(1));
      iAmAdmin = !!(me[0] && me[0].role === 'admin');
    }
  } catch (e) {
    iAmAdmin = false;
  }
  // مفيش قراءة لخريطة المحافظات هنا: حالة الظهور بقت من gym_public_status
  // نفسها، فمفيش نسخة تانية من القاعدة في المتصفح.
  const branches = await q('branches');
  const services = await q('services');
  let owners = [];
  try {
    const { data, error } = await sb.rpc('admin_list_users');
    if (error) throw error;
    owners = data || [];
  } catch (e) {
    try {
      owners = await q('profiles');
    } catch (e2) {
      owners = [];
    }
  }
  const ownerName = (id) => {
    const o = owners.find((x) => x.id === id);
    if (!o) return 'مش مسجل';
    return o.full_name || o.email || 'حساب بدون اسم';
  };
  const onlyOwner = opts && opts.owner;
  // الطلبات المستنية موافقة بتظهر في طابور الموافقة فوق بس، مش في القايمة كمان
  const rows = onlyOwner
    ? gyms.filter((g) => g.owner_id === onlyOwner)
    : gyms.filter((g) => (g.approval || 'pending') !== 'pending');

  const head = el('div', 'row between gymhead');
  head.appendChild(el('h2', null, 'الجيمات'));
  // زرار صغير في الهيدر: القايمة هي اللي تاخد العين، مش زرار الإضافة.
  const newBtn = btn('+ جيم جديد', 'small', async () => {
    window.__newGym = !window.__newGym;
    go('gyms', opts);
  });
  newBtn.classList.add('gymnew');
  head.appendChild(newBtn);
  view.appendChild(head);

  if (onlyOwner) {
    const bar = el('div', 'row');
    bar.appendChild(el('p', 'muted', 'بتشوف جيمات ' + (ownerName(onlyOwner) || 'حساب واحد') + ' بس.'));
    bar.appendChild(btn('عرض كل الجيمات', '', async () => go('gyms')));
    view.appendChild(bar);
  } else {
    view.appendChild(
      el('p', 'muted', (gyms.length === 1 ? 'جيم واحد' : gyms.length + ' جيم') + ' — التفعيل والإيقاف من هنا، و«فتح الجيم» بتدخل الفروع والفريق والخدمات.')
    );
  }

  // بلاغات الجيم: بنقراها مرة واحدة للقايمة كلها، وبتتعرض على الكارت
  // حتى لو صفر — المكان موجود دايماً عشان يبان إن فيه حاجة بتتراقب.
  let repsByGym = {};
  try {
    const reps = await q('reports', (r) => r.order('created_at', { ascending: false }).limit(500));
    (reps || []).forEach((r) => {
      if (!r.gym_id) return;
      const st = String(r.status || 'new').toLowerCase();
      const open = !['done', 'completed', 'rejected', 'ignored'].includes(st);
      repsByGym[r.gym_id] = repsByGym[r.gym_id] || { total: 0, open: 0 };
      repsByGym[r.gym_id].total++;
      if (open) repsByGym[r.gym_id].open++;
    });
  } catch (e) {
    repsByGym = {};
  }
  // حالة الظهور لكل جيم من السيرفر نفسه (gym_public_status): نداء واحد لكل
  // جيم في الصفحة، والنتيجة بتتخزن في gymVisibility. بتستخدمها القايمة
  // وطابور الموافقة، فالرقم والحكم ما يختلفوش بينهم.
  const visByGym = new Map();
  await Promise.all(
    (rows || []).map(async (g) => { visByGym.set(g.id, await gymVisibility(g)); })
  );

  // طابور الموافقة: الجيمات اللي مستنية قرار
  const pending = gyms.filter((g) => (g.approval || 'pending') === 'pending');
  if (!onlyOwner && pending.length) {
    const pendingIds = new Set(pending.map((g) => g.id));
    const periodsByService = new Map(await Promise.all(services.filter((sv) => pendingIds.has(sv.gym_id)).map(async (sv) => [sv.id, await loadServicePeriods(sv)])));
    const qcard = el('div', 'card');
    qcard.appendChild(el('h2', null, 'طلبات جيمات مستنية موافقة — ' + pending.length));
    qcard.appendChild(
      el(
        'p',
        'muted',
        'الجيم مايظهرش في التطبيق غير بعد القبول. صاحب الجيم بيظبط خدماته وأسعاره ومواعيده وهو مستني، والخدمات بتظهر هنا بشارة: «جاهزة» يعني السيرفر شايفها قابلة للنشر، و«ناقصة» يعني لسه محتاجة سعر أو ميعاد أو تفعيل. الموافقة على الجيم مرة واحدة، وبعد القبول الجيم بيظهر للمتدربين أول ما يكون فيه خدمة واحدة جاهزة على الأقل — ولو وقف كل خدماته بيرجع يختفي، ويرجع تاني أول ما خدمة تبقى جاهزة، من غير موافقة جديدة.'
      )
    );
    const qlist = el('div', 'list');
    pending.forEach(async (g) => {
      const mine = services.filter((s) => s.gym_id === g.id);
      const box = el('div', 'item');
      const head = el('div', 'row between');
      head.appendChild(el('div', 't', g.name));
      head.appendChild(el('span', 'pill wait', 'قيد المراجعة'));
      box.appendChild(head);
      box.appendChild(
        el(
          'div',
          's',
          (g.area || 'بدون منطقة') +
            ' • ' +
            (g.governorate || 'بدون محافظة') +
            ' • ' +
            (g.address || 'بدون عنوان') +
            '\nصاحب الجيم: ' +
            ownerName(g.owner_id) +
            ' • ' +
            (g.phone || 'بدون تليفون') +
            ' • ' +
            stamp(g.created_at) +
            ' • بلاغات: ' + ((repsByGym[g.id] && repsByGym[g.id].open) || 0) +
            (repsByGym[g.id] && repsByGym[g.id].open ? ' مفتوحة من ' + repsByGym[g.id].total : '')
        )
      );
      qlist.appendChild(box);
      const svBox = el('div');
      svBox.style.marginTop = '8px';
      svBox.appendChild(el('div', 's', 'الخدمات اللي اختارها (' + mine.length + '):'));
      if (!mine.length) svBox.appendChild(el('div', 's', 'ما اختارش خدمات لسه.'));
      const pvis = visByGym.get(g.id) || { visible: false, unknown: true, why: 'مش قادرين نتأكد', short: 'مش قادرين نتأكد' };
      const discMap = new Map(
        await Promise.all(mine.map(async (sv) => [sv.id, await serviceDiscoverable(sv.id)]))
      );
      const pubMap = new Map(
        await Promise.all(mine.map(async (sv) => [sv.id, await servicePublishable(sv.id)]))
      );
      mine.forEach((sv) => {
        const pub = pubMap.get(sv.id);
        const badge = el(
          'span',
          'pill ' + (pub === true ? 'ok' : pub === false ? 'no' : 'wait'),
          pub === true ? 'جاهزة' : pub === false ? 'ناقصة' : 'مش مقروءة'
        );
        badge.style.marginInlineEnd = '6px';
        const line = el(
          'div',
          's',
          (sv.name || 'خدمة') +
            (sv.kind ? ' — ' + kindAr(sv.kind) : '') +
            ' — ' +
            (sv.price > 0 ? money(sv.price) : 'من غير سعر') +
            ' • ' + serviceStateLine(sv, periodsByService.get(sv.id), discMap.get(sv.id), pvis) +
            '\n' + servicePeriodLines(periodsByService.get(sv.id)).join('\n')
        );
        const svRow = el('div', 'row');
        svRow.style.alignItems = 'flex-start';
        svRow.style.gap = '6px';
        svRow.appendChild(badge);
        svRow.appendChild(line);
        svBox.appendChild(svRow);
      });
      box.appendChild(svBox);
      const bonus = field('مكافأة الترحيب (ج.م) — 0 يعني بدون مكافأة', String(iAmAdmin ? bonusDefault : 0));
      bonus.style.marginTop = '10px';
      if (!iAmAdmin) {
        bonus.input.disabled = true;
        box.appendChild(el('div', 's', 'مكافأة الترحيب بتتكتب من الأدمن العام بس.'));
      }
      box.appendChild(bonus);
      const bar = el('div', 'row');
      bar.style.marginTop = '10px';
      bar.appendChild(
        btn('قبول', 'ok', async () => {
          const amt = Math.max(0, Math.round(Number(bonus.input.value || 0)));
          if (!Number.isFinite(amt)) throw new Error('مبلغ المكافأة مش رقم.');
          const { data, error } = await sb.rpc('approve_gym', { p_gym: g.id, p_bonus: amt });
          if (error) throw error;
          const credited = Number(data || 0);
          toast(credited > 0 ? 'اتقبل الجيم واتضاف ' + money(credited) + ' في محفظته' : 'اتقبل الجيم من غير مكافأة', false);
          go('gyms', opts);
        })
      );
      bar.appendChild(
        btn('رفض', 'no', async () => {
          const why = (window.prompt('سبب الرفض (اختياري) — بيظهر لصاحب الجيم') || '').trim();
          const { error } = await sb
            .from('gyms')
            .update({ approval: 'rejected', enabled: false, rejection_reason: why || null })
            .eq('id', g.id);
          if (error) throw error;
          go('gyms', opts);
        })
      );
      bar.appendChild(btn('فتح الجيم', '', async () => go('gym', { id: g.id })));
      box.appendChild(bar);
      qlist.appendChild(box);
    });
    qcard.appendChild(qlist);
    view.appendChild(qcard);
  }

  if (window.__newGym) {
    const ownerOpts = owners.map((o) => [o.id, o.full_name || o.email || String(o.id).slice(0, 8)]);
    const gName = field('اسم الجيم', '');
    const gArea = field('المنطقة', '');
    const gAddr = field('العنوان', '');
    const gPhone = field('التليفون', '');
    const gLat = field('خط العرض', '');
    const gLng = field('خط الطول', '');
    const gOwner = pick('صاحب الجيم', ownerOpts, ownerOpts.length ? ownerOpts[0][0] : '');
    view.appendChild(
      formCard([el('h2', null, 'جيم جديد'), gName, gArea, gAddr, gPhone, gLat, gLng, gOwner], async () => {
        if (!gName.input.value.trim()) throw new Error('اسم الجيم مطلوب.');
        if (!gOwner.input.value) throw new Error('اختار صاحب الجيم.');
        const { error } = await sb.from('gyms').insert({
          name: gName.input.value.trim(),
          area: gArea.input.value.trim(),
          address: gAddr.input.value.trim(),
          phone: gPhone.input.value.trim(),
          lat: gLat.input.value === '' ? null : Number(gLat.input.value),
          lng: gLng.input.value === '' ? null : Number(gLng.input.value),
          owner_id: gOwner.input.value,
        });
        if (error) throw error;
        window.__newGym = false;
        go('gyms');
      }, 'إضافة الجيم')
    );
  }

  const list = el('div', 'list');
  rows.forEach((g) => {
    const br = branches.filter((b) => b.gym_id === g.id).length;
    const sv = services.filter((s) => s.gym_id === g.id).length;
    const ap = g.approval || 'pending';
    const acts = [btn('فتح الجيم', 'ok', async () => go('gym', { id: g.id }))];
    if (ap === 'pending') {
      acts.push(
        btn('قبول', 'ok', async () => {
          const raw = window.prompt('مكافأة الترحيب (ج.م) — 0 يعني بدون مكافأة', String(iAmAdmin ? bonusDefault : 0));
          if (raw === null) return;
          const amt = Math.max(0, Math.round(Number(raw || 0)));
          if (!Number.isFinite(amt)) throw new Error('مبلغ المكافأة مش رقم.');
          const { data, error } = await sb.rpc('approve_gym', { p_gym: g.id, p_bonus: amt });
          if (error) throw error;
          const credited = Number(data || 0);
          toast(credited > 0 ? 'اتضاف ' + money(credited) + ' في محفظة الجيم' : 'اتقبل الجيم من غير مكافأة', false);
          go('gyms', opts);
        }),
        btn('رفض', 'no', async () => {
          const { error } = await sb
            .from('gyms')
            .update({ approval: 'rejected', enabled: false })
            .eq('id', g.id);
          if (error) throw error;
          go('gyms', opts);
        })
      );
    } else if (ap === 'rejected') {
      acts.push(
        btn('قبول الجيم', 'ok', async () => {
          const raw = window.prompt('مكافأة الترحيب (ج.م) — 0 يعني بدون مكافأة', String(iAmAdmin ? bonusDefault : 0));
          if (raw === null) return;
          const amt = Math.max(0, Math.round(Number(raw || 0)));
          if (!Number.isFinite(amt)) throw new Error('مبلغ المكافأة مش رقم.');
          const { data, error } = await sb.rpc('approve_gym', { p_gym: g.id, p_bonus: amt });
          if (error) throw error;
          const credited = Number(data || 0);
          toast(credited > 0 ? 'اتضاف ' + money(credited) + ' في محفظة الجيم' : 'اتقبل الجيم من غير مكافأة', false);
          go('gyms', opts);
        })
      );
    } else {
      acts.push(
        btn(g.enabled ? 'إيقاف الجيم' : 'تفعيل الجيم', g.enabled ? 'no' : 'ok', async () => {
          const { error } = await sb.from('gyms').update({ enabled: !g.enabled }).eq('id', g.id);
          if (error) throw error;
          go('gyms', opts);
        })
      );
    }
    list.appendChild(
      item(
        g.name,
        (g.area || '—') + ' • ' + (g.address || '') +
          '\nصاحب الجيم: ' + ownerName(g.owner_id) +
          '\nفروع: ' + br + ' • خدمات: ' + sv + ' • ' + (g.phone || 'بدون تليفون') +
          '\nانضم في: ' + stamp(g.created_at) +
          ' • بلاغات: ' + ((repsByGym[g.id] && repsByGym[g.id].open) || 0) +
          (repsByGym[g.id] && repsByGym[g.id].open ? ' مفتوحة من ' + repsByGym[g.id].total : '') +
          '\n' + ((visByGym.get(g.id) || {}).why || ''),
        { text: approvalAr(ap), cls: approvalCls(ap) },
        acts
      )
    );
  });
  if (!rows.length) list.appendChild(el('p', 'muted', 'مفيش جيمات مسجلة لسه.'));
  view.appendChild(list);
}

/* ---------- سجل العمليات ----------
   مصدرين، ومصدر واحد منهم هو اللي بيتقري:
   • audit_logs — الصفوف اللي اتكتبت من audit_row_change / _keyed: فيها
     old_data و new_data بصيغة jsonb، فالفرق بينهم هو التغيير الحقيقي.
   • audit_log — الصفوف القديمة اللي log_admin_action كتبها كنص صف واحد.
     مفيش فيها «قبل»، فبتتعرض كقراءة للصف بعد تنضيفه، من غير أقواس.
   الشاشة بتقرا الاتنين وبتعرضهم بنفس الشكل، وبتقول أي نوع كل صف. */
// أسماء بدل الأرقام الطويلة في سجل العمليات: المعرّفات بتتحول لاسم الجيم
// أو الخدمة أو الحساب اللي الأدمن يعرفه. بتتملي قبل الرسم.
var AUDIT_NAMES = {};
var FIELD_AR = {
  enabled: 'مفعّل', active: 'نشط', published: 'منشور', price: 'السعر',
  label: 'الاسم', kind: 'النوع', days: 'الأيام', category: 'الفئة',
  source: 'المصدر', name: 'الاسم', area: 'المنطقة', governorate: 'المحافظة',
  approval: 'الموافقة', bookable: 'متاح للحجز', reason: 'السبب', phone: 'التليفون',
  status: 'الحالة', amount: 'المبلغ', percent: 'النسبة', service_id: 'الخدمة',
  gym_id: 'الجيم', owner_id: 'صاحب الجيم', created_at: 'تاريخ الإنشاء',
  updated_at: 'آخر تحديث', slots: 'الفترات', capacity: 'السعة',
  from_time: 'من', to_time: 'لحد', member_name: 'الاسم', member_phone: 'التليفون',
  suspension_after: 'الوقف بعد', close_after: 'القفل بعد', window_days: 'نافذة الأيام',
  radius_m: 'النطاق', accuracy_max_m: 'دقة القراءة', window_minutes: 'النافذة بالدقايق',
  sweep_delay_minutes: 'تأخير التنبيه', owner_message_template: 'نص الرسالة',
  message: 'الرسالة', audience: 'الجمهور', title: 'العنوان', details: 'التفاصيل'
};

function fieldAr(key) {
  return FIELD_AR[key] || key;
}

/// القيمة معزولة باتجاهها: FSI/PDI حوالين القيمة عشان القيمة اللاتينية
/// (زي old_kind) ما تقلبش مكان النقطتين وتطلع «النوع: old_kind:».
function isolate(v) {
  return '\u2068' + v + '\u2069';
}

function valueAr(v) {
  if (v === null || v === undefined || v === '') return '—';
  if (v === true) return 'نعم';
  if (v === false) return 'لا';
  if (typeof v === 'object') {
    try { return isolate(JSON.stringify(v)); } catch (e) { return '—'; }
  }
  var txt = String(v);
  if (AUDIT_NAMES[txt]) return isolate(AUDIT_NAMES[txt]);
  // الرقم ممكن يكون جوه نص (زي مسار صورة فيه رقم الحساب) — بنستبدل أي
  // معرّف نعرفه باسمه بدل ما نسيب الرقم الطويل.
  if (txt.indexOf('-') !== -1) {
    txt = txt.replace(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
      function (m) { return AUDIT_NAMES[m] || m; });
  }
  return isolate(txt);
}

/// الفرق بين صفين: كل عمود اتغير بس. الإضافة كلها «جديد»، والحذف كله «قديم».
function auditChanges(action, oldData, newData) {
  var o = oldData && typeof oldData === 'object' ? oldData : {};
  var n = newData && typeof newData === 'object' ? newData : {};
  var keys = [];
  var seen = {};
  Object.keys(o).concat(Object.keys(n)).forEach(function (k) {
    if (seen[k]) return;
    seen[k] = 1;
    keys.push(k);
  });
  var out = [];
  keys.forEach(function (k) {
    var ov = o[k];
    var nv = n[k];
    var same = JSON.stringify(ov === undefined ? null : ov) ===
               JSON.stringify(nv === undefined ? null : nv);
    if (same && action !== 'insert' && action !== 'delete') return;
    if (action === 'insert' && (nv === undefined || nv === null)) return;
    if (action === 'delete' && (ov === undefined || ov === null)) return;
    out.push({ field: k, from: ov, to: nv });
  });
  return out;
}

/// صف Postgres كنص: (a,b,"c,d") — بنفكّه باحترام علامات التنصيص والأقواس،
/// مش بتقطيع على الفاصلة، عشان ما يطلعش قوس أو حرف زيادة في الأول.
function parsePgRow(text) {
  if (typeof text !== 'string') return [];
  var s = text.trim();
  if (s.charAt(0) === '(' && s.charAt(s.length - 1) === ')') s = s.slice(1, -1);
  var out = [], cur = '', inQ = false, depth = 0;
  for (var i = 0; i < s.length; i++) {
    var ch = s.charAt(i);
    if (inQ) {
      if (ch === '"') {
        if (s.charAt(i + 1) === '"') { cur += '"'; i++; } else { inQ = false; }
      } else { cur += ch; }
      continue;
    }
    if (ch === '"') { inQ = true; continue; }
    if (ch === '(') { depth++; cur += ch; continue; }
    if (ch === ')') { depth--; cur += ch; continue; }
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur);
  return out.map(function (v) { return v === '' ? null : v; });
}

var AUDIT_ACT = { insert: 'إضافة', update: 'تعديل', delete: 'حذف' };

/// سطور القراءة لصف واحد، جاهزة للعرض. دالة خالصة عشان تتشاف لوحدها.
/// كل سطر: تسمية عربية + قيمة. اسم العمود ما بيظهرش مكان قيمة أبدًا.
// حقول الفلوس بتتعرض بالجنيه زي باقي اللوحة؛ الحقول التانية زي ما هي.
var AUDIT_MONEY_FIELDS = {
  amount: 1, price: 1, share: 1, gym_share: 1, app_share: 1, balance: 1,
  total: 1, fee: 1, cost: 1, paid_amount: 1, wallet_balance: 1,
};
function auditMoney(field, txt) {
  if (!AUDIT_MONEY_FIELDS[field]) return txt;
  var plain = String(txt).replace(/[\u2068\u2069]/g, '');
  if (plain === '—' || plain === '') return txt;
  if (plain.indexOf('ج.م') !== -1) return txt;
  var n = Number(plain);
  if (!isFinite(n)) return txt;
  return isolate(String(n) + ' ج.م');
}
// حقل معرّف مش موجود في الخريطة: يا صف اتشال، يا حساب اتشال. بنقولها
// بكلمة مفهومة بدل ما نسيب رقم طويل الأدمن ما يعرفوش. الحقول اللي هي
// مفاتيح داخلية (id / create_request_id / slot_id) بتفضل زي ما هي.
var AUDIT_GONE = {
  gym_id: 'جيم محذوف',
  owner_id: 'حساب محذوف',
  trainee_id: 'حساب محذوف',
  user_id: 'حساب محذوف',
  created_by: 'حساب محذوف',
  acted_by: 'حساب محذوف',
};
function auditFieldValue(field, v) {
  var txt = valueAr(v);
  var plain = String(txt).replace(/[\u2068\u2069]/g, '');
  if (AUDIT_GONE[field] && /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(plain) && !AUDIT_NAMES[plain]) {
    return isolate(AUDIT_GONE[field]);
  }
  return txt;
}
function auditLines(action, oldData, newData) {
  var ch = auditChanges(action, oldData, newData);
  if (!ch.length) return ['مفيش أعمدة اتغيرت'];
  return ch.map(function (c) {
    if (action === 'insert') return fieldAr(c.field) + ': ' + auditMoney(c.field, auditFieldValue(c.field, c.to));
    if (action === 'delete') return fieldAr(c.field) + ': ' + auditMoney(c.field, auditFieldValue(c.field, c.from));
    return fieldAr(c.field) + ': ' + auditMoney(c.field, auditFieldValue(c.field, c.from)) +
      ' ← ' + auditMoney(c.field, auditFieldValue(c.field, c.to));
  });
}

/// هل قيمة الصف (record_id) مكررة في سطر معروض أصلًا؟ على
/// service_switches المفتاح هو kind، فطباعة الاتنين ضجة.
function auditRowIdIsShown(rid, action, oldData, newData) {
  var key = String(rid || '').trim();
  if (!key || key === '-' || key === 'null') return true;
  var ch = auditChanges(action, oldData, newData);
  for (var i = 0; i < ch.length; i++) {
    var v = action === 'delete' ? ch[i].from : ch[i].to;
    if (v === undefined || v === null) v = ch[i].from;
    if (String(v) === key) return true;
  }
  return false;
}
window.auditRowIdIsShown = auditRowIdIsShown;
window.auditLines = auditLines;
window.auditChanges = auditChanges;
window.parsePgRow = parsePgRow;

async function auditView() {
  view.appendChild(el('h2', null, 'سجل العمليات'));
  view.appendChild(
    el('p', 'muted',
      'كل تغيير في الجداول المسجلة بيتكتب من السيرفر نفسه، مش من المتصفح. ' +
      'الصفوف الجديدة فيها الأعمدة اللي اتغيرت بس، والقديمة بتتعرض كقراءة للصف.')
  );

  var fresh = [];
  var legacy = [];
  try {
    var r1 = await sb.from('audit_logs')
      .select('id,user_id,action,table_name,record_id,old_data,new_data,created_at')
      .order('created_at', { ascending: false }).limit(200);
    if (!r1.error) fresh = r1.data || [];
  } catch (e) {}
  try {
    var r2 = await sb.from('audit_log')
      .select('*').order('created_at', { ascending: false }).limit(200);
    if (!r2.error) legacy = r2.data || [];
  } catch (e) {}

  // الأسماء: الجيم والخدمة والحساب — قراءة واحدة لكل جدول قبل الرسم.
  try {
    var gs = await q('gyms');
    (gs || []).forEach(function (g) { if (g.id && g.name) AUDIT_NAMES[g.id] = g.name; });
    var ss = await q('services');
    (ss || []).forEach(function (sv) { if (sv.id && sv.name) AUDIT_NAMES[sv.id] = sv.name; });
    var bs = await q('bookings', function (r) {
      return r.order('booked_at', { ascending: false }).limit(500);
    });
    (bs || []).forEach(function (b) {
      if (b.id) AUDIT_NAMES[b.id] = 'حجز ' + (b.code || '');
    });
    // الاشتراكات: رقمها الطويل بيتحول لكودها.
    var subs = await q('subscriptions', function (r) {
      return r.order('confirmed_at', { ascending: false }).limit(500);
    });
    (subs || []).forEach(function (x) {
      if (x.id) AUDIT_NAMES[x.id] = 'اشتراك ' + (x.code || '');
    });
    // الفترات: بقت وقتها بدل الرقم.
    var slots = await q('service_slots');
    (slots || []).forEach(function (x) {
      if (x.id) {
        var from = String(x.from_time || '').slice(0, 5);
        var to = String(x.to_time || '').slice(0, 5);
        AUDIT_NAMES[x.id] = (from || to) ? ('فترة ' + from + ' — ' + to) : 'فترة';
      }
    });
    // الإعلانات والعروض: بالعنوان اللي الأدمن يعرفه.
    var ads = await q('ads', function (r) { return r.limit(500); });
    (ads || []).forEach(function (x) {
      if (x.id) AUDIT_NAMES[x.id] = 'إعلان ' + (x.title || '');
    });
    var offers = await q('offers', function (r) { return r.limit(500); });
    (offers || []).forEach(function (x) {
      if (x.id) AUDIT_NAMES[x.id] = 'عرض ' + (x.title || x.name || '');
    });
    var us = await sb.rpc('admin_list_users');
    ((us && us.data) || []).forEach(function (u) {
      if (u.id) AUDIT_NAMES[u.id] = u.full_name || u.email || 'حساب';
    });
  } catch (e) {
    // الأسماء معلومة مساعدة: لو فشلت، الأرقام بتفضل زي ما هي.
  }

  var all = [];
  fresh.forEach(function (r) {
    all.push({ at: r.created_at, kind: 'diff', row: r });
  });
  legacy.forEach(function (r) {
    all.push({ at: r.created_at, kind: 'text', row: r });
  });
  all.sort(function (a, b) { return new Date(b.at) - new Date(a.at); });

  if (!all.length) {
    view.appendChild(el('p', 'muted', 'مفيش حركات مسجلة لسه.'));
    return;
  }

  var list = el('div', 'list');
  all.slice(0, 300).forEach(function (entry) {
    var r = entry.row;
    var act = String(r.action || '').toLowerCase();
    var bits = [];
    if (entry.kind === 'diff') {
      auditLines(act, r.old_data, r.new_data).forEach(function (line) {
        bits.push(line);
      });
    } else {
      // audit_log بيخزن الصف كله في summary (مقصوص عند ٦٠٠ حرف).
      var vals = parsePgRow(r.summary || '');
      if (vals.length) {
        bits.push('قيم الصف: ' + vals.map(valueAr).join(' • '));
      }
    }
    var rid = String(r.record_id || '').trim();
    if (entry.kind === 'diff') {
      if (!auditRowIdIsShown(rid, act, r.old_data, r.new_data)) {
        bits.push('الصف: ' + isolate(AUDIT_NAMES[rid] || rid));
      }
    } else if (rid && rid !== '-' && rid !== 'null') {
      bits.push('الصف: ' + isolate(AUDIT_NAMES[rid] || rid));
    }
    var actor = String(r.user_id || r.actor || '').trim();
    bits.push('الحساب: ' + (actor ? actor.slice(0, 8) + '…' : '—'));
    bits.push('الوقت: ' + stamp(r.created_at));
    list.appendChild(
      item(
        (r.table_name || '—') + ' — ' + (AUDIT_ACT[act] || act || '—'),
        bits.join('\n'),
        { text: AUDIT_ACT[act] || act || '—',
          cls: act === 'insert' ? 'ok' : act === 'delete' ? 'no' : 'wait' }
      )
    );
  });
  view.appendChild(list);
}

/* ---------- الوضع الليلي ---------- */
(function () {
  var KEY = 'godgy-theme';
  var root = document.documentElement;
  try { var saved = localStorage.getItem(KEY); if (saved) root.dataset.theme = saved; } catch (e) {}
  // اللوحة بقت غامقة افتراضيًا زي التطبيق: مفيش اختيار محفوظ = غامق.
  function isDark() {
    return root.dataset.theme ? root.dataset.theme === 'dark' : true;
  }
  function paint() {
    var btn = document.getElementById('themeBtn');
    if (btn) btn.innerHTML = (isDark()
      ? '<svg class="ic" aria-hidden="true"><use href="#i-sun"/></svg>الوضع النهاري'
      : '<svg class="ic" aria-hidden="true"><use href="#i-moon"/></svg>الوضع الليلي');
    var meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.setAttribute('content', isDark() ? '#151412' : '#F7F6F3');
  }
  function toggle() {
    var next = isDark() ? 'light' : 'dark';
    root.dataset.theme = next;
    try { localStorage.setItem(KEY, next); } catch (e) {}
    paint();
  }
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('#themeBtn') : null;
    if (t) { e.preventDefault(); toggle(); }
  });
  try { window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint); } catch (e) {}
  paint();
})();

/* ---------- شريط الأقسام: ثابت فوق، بيتزحلق أفقي بس ----------
   الشريط بيسكرول أفقي (23 زر مش داخلين في 360). التلاشي على الحرف بيقول
   للمستخدم إن فيه أقسام برة الشاشة، وبيتشال لما يوصل لآخر الشريط، عشان
   الكبسولة الأخيرة تبان كاملة ومحدش يفتكر إن فيه حاجة ناقصة. */
(function () {
  var ids = ['tabs', 'ownerTabs'];
  function paintStrip(el) {
    if (!el) return;
    var max = el.scrollWidth - el.clientWidth;
    if (max <= 2) { el.classList.remove('fade-l', 'fade-r'); return; }
    var pos = Math.abs(el.scrollLeft);
    var atStart = pos < 2;
    var atEnd = pos > max - 2;
    var rtl = getComputedStyle(el).direction === 'rtl';
    el.classList.toggle('fade-l', rtl ? !atEnd : !atStart);
    el.classList.toggle('fade-r', rtl ? !atStart : !atEnd);
  }
  function all() {
    ids.forEach(function (id) { paintStrip(document.getElementById(id)); });
  }
  ids.forEach(function (id) {
    var el = document.getElementById(id);
    if (!el || el.dataset.fadeWired) return;
    el.dataset.fadeWired = '1';
    el.addEventListener('scroll', function () { paintStrip(el); }, { passive: true });
  });
  all();
  window.addEventListener('resize', all);
  // أزرار الأقسام بتختفي بعد ما الصلاحيات توصل، فالعرض بيتغير من غير أي حدث
  if (window.ResizeObserver) {
    var ro = new ResizeObserver(function () { all(); });
    ids.forEach(function (id) { var el = document.getElementById(id); if (el) ro.observe(el); });
  }
  setTimeout(all, 400);
  setTimeout(all, 1500);
  document.addEventListener('click', function (e) {
    if (e.target && e.target.closest && e.target.closest('.nav')) setTimeout(all, 60);
  });
})();

/* ---------- المناطق ---------- */
async function areasView() {
  const { data: govs } = await sb.from('governorates').select('name,sort,enabled').order('sort');
  const { data, error } = await sb.from('areas').select('name,governorate,enabled,sort');
  if (error) throw error;
  const rows = data || [];
  // الترتيب: ترتيب المحافظة الأول (زي شاشة المحافظات)، وبعدين ترتيب المنطقة جوه محافظتها
  const govIdx = {};
  (govs || []).forEach((g, i) => { govIdx[g.name] = i; });
  rows.sort((x, y) => {
    const gx = govIdx[x.governorate] == null ? 999 : govIdx[x.governorate];
    const gy = govIdx[y.governorate] == null ? 999 : govIdx[y.governorate];
    if (gx !== gy) return gx - gy;
    return (x.sort || 0) - (y.sort || 0);
  });
  const maxSortIn = (gov) => rows.reduce((m, r) => (r.governorate === gov ? Math.max(m, r.sort || 0) : m), 0);
  const govOn = {};
  (govs || []).forEach((g) => { govOn[g.name] = !!g.enabled; });
  // منطقة مفعّلة جوه محافظة مقفولة مش ظاهرة للمتدرب كمان — العدّاد لازم يقول الحق
  const onCount = rows.filter((r) => r.enabled && govOn[r.governorate]).length;
  const closedGovCount = rows.filter((r) => r.enabled && !govOn[r.governorate]).length;

  view.appendChild(el('h2', null, 'المناطق'));
  view.appendChild(
    el('p', 'muted', 'المنطقة اللي صاحب الجيم بيختارها وقت التسجيل، والمتدرب بيفلتر بيها في التطبيق. المقفول مش بيظهر للمتدربين.')
  );
  view.appendChild(
    el('p', 'muted', rows.length + ' منطقة — ' + onCount + ' ظاهرة في التطبيق' +
      (closedGovCount
        ? '، و' + closedGovCount + ' منطقة مفعّلة جوه محافظة مقفولة فمش ظاهرة للمتدربين.'
        : '.'))
  );

  const addCard = el('div', 'card');
  addCard.appendChild(el('h2', null, 'إضافة منطقة'));
  const govOpts = (govs || []).map((g) => [g.name, g.name + (g.enabled ? '' : ' (مقفولة)')]);
  const fGov = pick('المحافظة', govOpts, govOpts.length ? govOpts[0][0] : '');
  const fName = field('اسم المنطقة', '');
  const fSort = field('الترتيب', String(maxSortIn(govOpts.length ? govOpts[0][0] : '') + 1), 'number');
  fGov.input.addEventListener('change', () => {
    fSort.input.value = String(maxSortIn(fGov.input.value) + 1);
  });
  addCard.appendChild(fGov);
  addCard.appendChild(fName);
  addCard.appendChild(fSort);
  addCard.appendChild(
    btn('إضافة', 'primary', async () => {
      const name = fName.input.value.trim();
      if (!name) {
        toast('اكتب اسم المنطقة الأول.', true);
        return;
      }
      const { error } = await sb.from('areas').insert({
        name: name,
        governorate: fGov.input.value,
        sort: Number(fSort.input.value || 0),
      });
      if (error) throw error;
      toast('اتضافت.');
      go('areas');
    })
  );
  view.appendChild(addCard);

  const byGov = {};
  rows.forEach((r) => {
    (byGov[r.governorate] = byGov[r.governorate] || []).push(r);
  });
  Object.keys(byGov).forEach((gov) => {
    const card = el('div', 'card');
    card.appendChild(el('h2', null, gov));
    const list = el('div', 'list');
    byGov[gov].forEach((r) => {
      const stamp = { updated_at: new Date().toISOString() };
      const acts = [
        btn(r.enabled ? 'إيقاف' : 'تفعيل', r.enabled ? 'no' : 'ok', async () => {
          const { error } = await sb.from('areas').update({ enabled: !r.enabled, ...stamp }).eq('name', r.name);
          if (error) throw error;
          go('areas');
        }),
        btn('تعديل الاسم', '', async () => {
          const nn = window.prompt('الاسم الجديد للمنطقة', r.name);
          if (!nn || !nn.trim() || nn.trim() === r.name) return;
          const { error } = await sb.from('areas').update({ name: nn.trim(), ...stamp }).eq('name', r.name);
          if (error) throw error;
          toast('اتغير الاسم.');
          go('areas');
        }),
        btn('▲', '', async () => {
          const { error } = await sb.from('areas').update({ sort: (r.sort || 0) - 1, ...stamp }).eq('name', r.name);
          if (error) throw error;
          go('areas');
        }),
        btn('▼', '', async () => {
          const { error } = await sb.from('areas').update({ sort: (r.sort || 0) + 1, ...stamp }).eq('name', r.name);
          if (error) throw error;
          go('areas');
        }),
      ];
      list.appendChild(
        item(r.name, 'ترتيب ' + (r.sort || 0), { text: r.enabled ? 'ظاهرة' : 'مقفولة', cls: r.enabled ? 'ok' : 'no' }, acts)
      );
    });
    card.appendChild(list);
    view.appendChild(card);
  });
  if (!rows.length) view.appendChild(el('p', 'muted', 'مفيش مناطق لسه.'));
}

/* عين كلمة السر على خانات كلمة السر الثابتة في index.html (شاشة الدخول):
   مابتتبنيش من field()، فبنمرّ عليها مرة واحدة بعد ما الصفحة تحمّل. */
(function () {
  const add = function () {
    document.querySelectorAll('input[type="password"]').forEach(pwToggle);
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', add);
  } else {
    add();
  }
})();
