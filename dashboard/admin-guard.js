/* ============================================================================
   حماية شاشة الفلوس — ملف صغير بيتحمّل بعد ملف اللوحة
   ----------------------------------------------------------------------------
   الفلوس (نسبة العمولة، قيمة تنبيه الرصيد، مبلغ الإعلان) بتتعدل من الأدمن العام
   بس على السيرفر. الملف ده بيمنع الأدمن المساعد من إنه يشوف حقول الحفظ أصلًا،
   عشان مايضغطش حفظ ويفتكر إنه حفظ والسيرفر رافض في صمت.
   الطريقة: بيقرا profiles.main_admin للمستخدم اللي داخل، ولو مش الأدمن العام
   بيخفي كروت الفلوس ويحط مكانها سطر واضح. بيشتغل مع كل رسم للشاشة.
   ============================================================================ */
(function () {
  var cfg = window.GODGY_SUPABASE || {};
  if (!window.supabase || !cfg.url) return;

  var MARKERS = ['حفظ النسبة', 'تنبيه رصيد الباقة', 'مبلغ ثابت بالجنيه'];
  // أقسام لسه ملهاش شاشة مكتوبة: الضغط عليها بيطلع «حصل خطأ: render is not a function»
  // فبنخفيها لحد ما تتعمل، بدل ما تفضل أزرار بتوعد بحاجة مش موجودة.
  // شاشات بتتضاف من الملف ده مش من خريطة اللوحة — البناء بيقرا السطر ده
  var EXTRA_VIEWS = ['broadcast', 'prices', 'support', 'password', 'governorates', 'switches', 'periods', 'services', 'team'];
  // مفيش أزرار مخفية من غير شاشة: الخمسة اللي كانوا هنا (نظرة عامة، أرباح
  // التطبيق، سجل التغييرات، الفريق، المساعدون) اتشالوا من القايمة نفسها،
  // و«سجل العمليات» بقى له شاشة حقيقية. القايمة فاضية عن قصد.
  var DEAD_VIEWS = [];
  // أقسام الفريق: نفس المفاتيح اللي admin_can() بتقراها في قاعدة البيانات
  // (السياسات ودوال السيرفر). الشاشة بتحفظ المفاتيح دي في admin_permissions،
  // ومفيش مفتاح مخترع هنا.
  var TEAM_SECTIONS = {
    gyms: 'الجيمات والحجوزات',
    bookings: 'الحجوزات',
    receipts: 'الإيصالات والمدفوعات',
    commission: 'العمولات',
    prices: 'الأسعار والباقات',
    switches: 'مفاتيح الخدمات',
    users: 'المستخدمون',
    tickets: 'تذاكر الدعم',
    broadcast: 'إشعار عام',
    earnings: 'أرباح التطبيق',
    audit: 'سجل العمليات',
    assistants: 'المساعدون'
  };
  // كل شاشة في اللوحة بتنتمي لقسم واحد. الأدمن المساعد مايشوفش غير شاشات
  // الأقسام اللي متعلمة له.
  var VIEW_SECTION = {
    gyms: 'gyms', gympoints: 'gyms', governorates: 'gyms', areas: 'gyms', ratings: 'gyms',
    members: 'users', users: 'users', freesale: 'gyms',
    bookings: 'bookings',
    wallets: 'receipts', payments: 'receipts', settings: 'receipts',
    presence: 'audit', violations: 'audit',
    commission: 'commission', prices: 'prices', ads: 'prices',
    switches: 'switches', services: 'switches', periods: 'switches',
    support: 'tickets', queues: 'tickets', ops: 'tickets',
    broadcast: 'broadcast', reports: 'earnings', audit: 'audit',
    team: 'assistants'
  };
  // null = مفيش تقييد (أدمن عام)، أو مصفوفة أقسام الأدمن المساعد
  var MY_SECTIONS = null;
  var SECTIONS_LOADED = false;
  // القراءة نفسها فشلت (نت قطع) — مش معناها إن مفيش صلاحية
  var ROLE_READ_FAILED = false;
  var IS_MAIN = null; // null = لسه بنسأل، false = أدمن مساعد، true = الأدمن العام
  var RESOLVED_UID = null; // الحساب اللي قريتله الصلاحية (عشان لو اتغير الحساب نقرا تاني)
  // اسم اللي داخل ودوره — بيتقروا من نفس صف profiles اللي بنقرا منه الصلاحية،
  // عشان الشيب ما تقولش حاجة والسيرفر يسمح بحاجة تانية.
  var WHO_NAME = null;
  var WHO_ROLE = null;
  var busy = false;
  var switchesGymFilter = ''; // فلتر الجيم في قسم الخدمات جوه شاشة المفاتيح

  var sb = window.supabase.createClient(cfg.url, cfg.anonKey);
  // نفس تأكيد الكتابة اللي في الملف الكبير: كل حفظ بيتقرا تاني من السيرفر.
  if (typeof window.hardenClient === 'function') sb = window.hardenClient(sb);

  function hideMoneyCards() {
    if (IS_MAIN !== false) return;
    var view = document.getElementById('view');
    if (!view) return;
    var cards = Array.prototype.slice.call(view.querySelectorAll('.card'));
    var hiddenAny = false;
    cards.forEach(function (c) {
      if (c.getAttribute('data-money-note')) return;
      var t = c.textContent || '';
      var isMoney = MARKERS.some(function (m) { return t.indexOf(m) !== -1; });
      if (isMoney && !c.getAttribute('data-money-guard')) {
        c.setAttribute('data-money-guard', '1');
        c.style.display = 'none';
        hiddenAny = true;
      }
    });
    if (hiddenAny && !view.querySelector('[data-money-note]')) {
      var note = document.createElement('div');
      note.className = 'card';
      note.setAttribute('data-money-note', '1');
      note.style.maxWidth = '560px';
      var h = document.createElement('h2');
      h.textContent = 'التعديل للأدمن العام بس';
      var p = document.createElement('p');
      p.className = 'muted';
      p.textContent = 'نسبة العمولة وقيمة تنبيه الرصيد ومبلغ الإعلان بيتعدلوا من حساب الأدمن العام. سجل العمولات تحت للعرض.';
      note.appendChild(h);
      note.appendChild(p);
      var firstCard = view.querySelector('.card');
      if (firstCard && firstCard.parentNode === view) view.insertBefore(note, firstCard);
      else view.appendChild(note);
    }
  }

  /* ---------- شاشة المناطق ----------
     بتتضاف من هنا مؤقتًا: ملف اللوحة الكبير مالوش مكان في خريطة الرسم
     لشاشة «المناطق»، وتعديله من المتصفح مش عملي. لحد ما تتضاف جواه، بنوصلها
     من الملف ده بنفس الطريقة اللي بنخفي بيها الأزرار الميتة. */
  var GO_PATCHED = false;
  // كل شاشة بتتفتح من غير ما تفضّي المكان: بنحط سطر تحميل الأول، عشان
  // الضغط مايبانش كإن الصفحة فصلت ورجعت وهي بتقرا من السيرفر.
  function paintLoading(host) {
    if (!host) return;
    host.innerHTML = '';
    var p = document.createElement('p');
    p.className = 'muted';
    p.setAttribute('data-loading', '1');
    p.textContent = 'بيحمّل…';
    host.appendChild(p);
  }
  function clearLoading(host) {
    if (!host) return;
    var l = host.querySelector('[data-loading]');
    if (l) l.remove();
  }
  // بنرسم الشاشة وبعدين بنشيل سطر التحميل — نجح الرسم ولا فشل.
  function withLoading(host, fn) {
    var out;
    window.__godgyViewBusy = true;
    var guard = setTimeout(function () {
      clearLoading(host);
      window.__godgyViewBusy = false;
    }, 20000);
    try {
      out = fn();
    } catch (e) {
      clearTimeout(guard);
      clearLoading(host);
      window.__godgyViewBusy = false;
      throw e;
    }
    return Promise.resolve(out).then(function (r) {
      clearTimeout(guard);
      clearLoading(host);
      window.__godgyViewBusy = false;
      return r;
    }, function (e) {
      clearTimeout(guard);
      clearLoading(host);
      window.__godgyViewBusy = false;
      throw e;
    });
  }
  // الشريط بقى 836 بكسل على 360 — أطول من شاشة الموبايل نفسها. فأول الشاشة
  // بيبقى تحت الشريط خالص: الزائر بيضغط زرار وكل اللي بيشوفه هو نفس الشريط،
  // فيحس إن مفيش حاجة فتحت. القاعدة دي بتودّي التمرير لأول الشاشة نفسها بعد
  // أي تغيير شاشة، وبتتطبق على كل الشاشات من مكان واحد.
  var LAST_REVEAL = null;
  // بنفرّق بين ضغطة من الزائر وبين رسم بيحصل لوحده (أول تحميل، أو إعادة رسم
  // بعد حفظ). من غير التفريق ده، أول رسم بعد الريفريش كان بيودّي التمرير
  // لآخر الصفحة، فالريفريش يفتح الصفحة من آخرها.
  var LAST_GESTURE = 0;
  ['pointerdown', 'mousedown', 'touchstart', 'keydown'].forEach(function (t) {
    window.addEventListener(t, function () { LAST_GESTURE = Date.now(); }, true);
  });
  function revealView(name) {
    if (!name || name === LAST_REVEAL) return;
    if (Date.now() - LAST_GESTURE > 1500) { LAST_REVEAL = name; return; }
    LAST_REVEAL = name;
    var host = document.getElementById('view');
    if (!host) return;
    try {
      var y = host.getBoundingClientRect().top + window.pageYOffset - 8;
      window.scrollTo(0, y > 0 ? y : 0);
      host.scrollTop = 0;
    } catch (e) {}
  }

  // الشاشات اللي بتترسم من الملف الرئيسي بتنادي الدالة دي بنفسها بعد ما تتأكد
  // إن الضغطة هتتنفذ. الضغطة اللي بتتلغي (شاشة لسه بترسم) مابتحرقش التمرير.
  window.godgyReveal = revealView;

  function patchGo() {
    if (GO_PATCHED || typeof window.go !== 'function') return;
    GO_PATCHED = true;
    var orig = window.go;
    var routes = {
      governorates: function () { return governoratesView(); },
      password: function () { return passwordView(); },
      support: function () { return supportView(); },
      prices: function () { return pricesView(); },
      switches: function () { return switchesView(); },
      periods: function () { return periodsView(); },
      services: function () { return servicesView(); },
      team: function () { return teamView(); },
      broadcast: function () { return broadcastsView(); }
    };
    window.go = async function (name, opts) {
      try { await resolveRole(); } catch (e) {}
      if (!sectionAllowed(name)) {
        var host0 = document.getElementById('view');
        if (host0) {
          host0.innerHTML = '';
          var c0 = document.createElement('div');
          c0.className = 'card';
          var h0 = document.createElement('h2');
          h0.textContent = ROLE_READ_FAILED ? 'مش قادرين نتأكد من صلاحياتك' : 'مش من صلاحياتك';
          var p0 = document.createElement('p');
          p0.className = 'muted';
          p0.textContent = ROLE_READ_FAILED
            ? 'النت قطع وإحنا بنقرا حسابك، فمش عارفين نوريك إيه. اضغط تحديث وجرب تاني — مفيش حاجة اتغيرت في حسابك.'
            : 'الشاشة دي في قسم مش متعلم ليك. لو محتاجها، الأدمن العام هو اللي بيضيفها.';
          c0.appendChild(h0); c0.appendChild(p0); host0.appendChild(c0);
        }
        revealView(name);
        return;
      }
      if (routes[name]) {
        // الجلسة الأول: شاشة فاضية بسبب جلسة راحت مش «مفيش حاجة»
        if (typeof window.sessionOk === 'function' && !(await window.sessionOk())) {
          window.showSessionGone(document.getElementById('view'));
          return;
        }
        // شاشة تانية لسه بترسم؟ بنتجاهل الضغطة بدل ما نرسم فوقها ونلاقي
        // محتوى الشاشتين فوق بعض.
        if (typeof window.__godgyBusy === 'function' && window.__godgyBusy()) return;
        revealView(name);
        try { if (typeof window.mark === 'function') window.mark(name); } catch (e) {}
        var host = document.getElementById('view');
        paintLoading(host);
        return withLoading(host, routes[name]);
      }
      return orig.apply(this, arguments);
    };
  }

  /* ---------- إشعار عام ----------
     البث بيتعمل على السيرفر عبر send_broadcast: هي اللي بتتحقق من الجمهور
     والمنطقة والنص، وهي اللي بتكتب صف البث وبتوزع الإشعار على المستخدمين
     وبتنده push_kick مرة واحدة. الشاشة دي بتجمع المدخلات وبتعرض اللي اتبعت. */
  async function broadcastsView() {
    var v = document.getElementById('view');
    var el = window.el, btn = window.btn, item = window.item, pick = window.pick, toast = window.toast;
    var b = await sb.from('broadcasts').select('id,audience,area,message,created_at').order('created_at', { ascending: false }).limit(50);
    if (b.error) throw b.error;
    var rows = b.data || [];
    var rd = await sb.from('broadcast_reads').select('broadcast_id');
    var readCount = {};
    (rd.data || []).forEach(function (r) { readCount[r.broadcast_id] = (readCount[r.broadcast_id] || 0) + 1; });
    var ar = await sb.from('areas').select('name').eq('enabled', true).order('name');
    var areaNames = (ar.data || []).map(function (x) { return x.name; });

    v.appendChild(el('h2', null, 'إشعار عام'));
    v.appendChild(el('p', 'muted', 'الإشعار بيوصل في التطبيق، وبيتبعت منه إشعار على الموبايل. المنطقة اختيارية: لو اخترتها بيوصل لناس المنطقة دي بس.'));

    var card = el('div', 'card');
    card.appendChild(el('h2', null, 'إشعار جديد'));
    var fAud = pick('الجمهور', [['all', 'الكل'], ['trainees', 'المتدربين'], ['gym_owners', 'أصحاب الجيمات']], 'all');
    var areaOpts = [['', 'كل المناطق']].concat(areaNames.map(function (n) { return [n, n]; }));
    var fArea = pick('المنطقة', areaOpts, '');
    var wrap = el('div');
    wrap.appendChild(el('label', null, 'نص الإشعار'));
    var ta = document.createElement('textarea');
    ta.rows = 4;
    ta.maxLength = 500;
    ta.style.width = '100%';
    wrap.appendChild(ta);
    wrap.appendChild(el('p', 'muted', 'أقصى ٥٠٠ حرف.'));
    card.appendChild(fAud);
    card.appendChild(fArea);
    card.appendChild(wrap);
    card.appendChild(
      btn('إرسال', 'primary', async function () {
        var msg = (ta.value || '').trim();
        if (!msg) { toast('اكتب نص الإشعار الأول.', true); return; }
        var area = fArea.input.value || null;
        var r = await sb.rpc('send_broadcast', { p_audience: fAud.input.value, p_message: msg, p_area: area });
        if (r.error) throw r.error;
        var n = r.data && r.data.targets;
        toast('اتبعت لـ ' + n + ' حساب.');
        go('broadcast');
      })
    );
    v.appendChild(card);

    var listCard = el('div', 'card');
    listCard.appendChild(el('h2', null, 'اللي اتبعت — ' + rows.length));
    var list = el('div', 'list');
    rows.forEach(function (r) {
      var aud = r.audience === 'trainees' ? 'متدربين' : r.audience === 'gym_owners' ? 'أصحاب جيمات' : 'الكل';
      var when = new Date(r.created_at);
      var sub = aud + (r.area ? ' • ' + r.area : ' • كل المناطق') + '\n' + when.toLocaleString('ar-EG') + ' • قرأه ' + (readCount[r.id] || 0);
      list.appendChild(item(r.message.length > 70 ? r.message.slice(0, 70) + '…' : r.message, sub, { text: 'مبعت', cls: 'ok' }, []));
    });
    if (!rows.length) list.appendChild(el('p', 'muted', 'مفيش إشعارات اتبعتت لسه.'));
    listCard.appendChild(list);
    v.appendChild(listCard);
  }

  /* ---------- الأسعار والباقات ----------
     مصدر واحد للفلوس: publish_fees (نوع + عدد أيام + مبلغ). ده الجدول اللي
     التطبيق بيقرا منه المدد والأسعار، وده اللي تريجر الشحن (guard_ad_price /
     guard_offer_price) بياخد منه الرسوم. جدولا الأسعار القديمان
     (ad_day_prices / offer_day_prices) اتشالوا من قاعدة البيانات، فمفيش
     مصدر تاني للأسعار ومفيش رقمين ممكن يختلفوا.
     كل حفظ بيتقرا تاني من السيرفر وبنقول اللي رجع. الشريط الأحمر للرفض الحقيقي
     بس، ومفيش رسالة إنجليزي من قاعدة البيانات بتوصل للمستخدم. */
  async function pricesView() {
    var v = document.getElementById('view');
    var el = window.el, btn = window.btn, item = window.item, toast = window.toast;
    var money = window.money || function (n) { return n + ' ج.م'; };
    await resolveRole();

    function kindAr(k) { return k === 'offer' ? 'عرض' : 'إعلان'; }
    function arErr(e) {
      var m = (e && e.message) ? String(e.message) : '';
      if (/[\u0600-\u06FF]/.test(m)) return m;
      if (e && (e.code === '23505' || /duplicate key/i.test(m))) return 'المدة دي متسجلة بالفعل.';
      if (e && (e.code === '42501' || /row-level security/i.test(m))) return 'مش مسموح بالتعديل من الحساب ده.';
      return 'حصل خطأ من السيرفر. جرّب تاني.';
    }
    function isDup(e) { return !!(e && (e.code === '23505' || /duplicate key/i.test(String(e.message || '')))); }
    function amountOf(raw) {
      var t = String(raw == null ? '' : raw).trim();
      if (t === '') return null;
      var n = Number(t);
      if (!isFinite(n) || n < 0 || Math.round(n) !== n) return null;
      return Math.round(n);
    }
    function daysOf(raw) {
      var t = String(raw == null ? '' : raw).trim();
      if (t === '') return null;
      var n = Number(t);
      if (!isFinite(n) || n <= 0 || Math.round(n) !== n) return null;
      return Math.round(n);
    }

    var r = await sb.from('publish_fees').select('kind,days,amount');
    if (r.error) throw r.error;
    var rows = (r.data || []).slice().sort(function (a, b) {
      return a.kind === b.kind ? a.days - b.days : (a.kind < b.kind ? -1 : 1);
    });

    v.appendChild(el('h2', null, 'الأسعار والباقات'));
    v.appendChild(
      el('p', 'muted', 'دي الأسعار اللي التطبيق بيحصّل بيها فعلاً: لكل نوع (إعلان أو عرض) ولكل عدد أيام مبلغ ثابت بالجنيه. المبلغ بيتخصم من محفظة صاحب الجيم قبل النشر. مفيش أرقام في الكود.')
    );
    if (IS_MAIN !== true) {
      var note = el('div', 'card');
      note.setAttribute('data-money-note', '1');
      note.style.maxWidth = '560px';
      note.appendChild(el('h2', null, 'التعديل للأدمن العام بس'));
      note.appendChild(el('p', 'muted', 'أسعار الإعلانات والعروض بتتعدل من حساب الأدمن العام. الأرقام تحت للعرض.'));
      v.appendChild(note);
    }

    var card = el('div', 'card');
    card.appendChild(el('h2', null, 'أسعار النشر — ' + rows.length + ' مدد'));

    /* كل صف: المبلغ مكتوب، وجنبه «تعديل». التعديل بيفتح السالب والموجب والخانة
       في الصف ده بس، والحفظ واحد تحت الجدول بيكتب الصفوف اللي اتغيرت. */
    var st = {};
    var saveBtn = null;
    var hint = el('p', 'muted', '');
    hint.style.margin = '10px 0 0';
    function keyOf(kind, days) { return String(kind) + '|' + String(days); }

    function changes() {
      var out = [];
      Object.keys(st).forEach(function (k) {
        var s = st[k];
        if (s.bad) return;
        if (Math.abs(Number(s.value) - Number(s.original)) > 0.001) {
          out.push({ kind: s.kind, days: s.days, val: Number(s.value) });
        }
      });
      return out;
    }
    function badCount() {
      var n = 0;
      Object.keys(st).forEach(function (k) { if (st[k].bad) n++; });
      return n;
    }
    function refresh() {
      if (IS_MAIN !== true) return;
      var ch = changes(), bad = badCount();
      Object.keys(st).forEach(function (k) {
        var s = st[k];
        if (s.field) s.field.style.borderColor = s.bad ? 'var(--danger)' : '';
      });
      if (saveBtn) saveBtn.disabled = (ch.length === 0 || bad > 0);
      hint.textContent = bad > 0
        ? 'في ' + bad + ' خانة فيها مبلغ مش صحيح — المبلغ لازم يكون رقم صحيح، صفر أو أكتر.'
        : (ch.length > 0 ? 'في ' + ch.length + ' تغيير مش متحفظ.' : 'مفيش تغيير — دوس «تعديل» على أي مدة والحفظ بيتفعّل.');
    }

    function paintRow(row) {
      var s = st[keyOf(row.kind, row.days)];
      var slot = s.slot;
      slot.innerHTML = '';
      s.field = null;
      if (IS_MAIN !== true) {
        slot.appendChild(el('span', null, money(row.amount)));
        return;
      }
      if (!s.editing) {
        var box = el('div', 'row');
        box.style.gap = '8px';
        box.style.alignItems = 'center';
        box.appendChild(el('span', null, money(s.value)));
        box.appendChild(btn('تعديل', '', function () {
          s.editing = true;
          paintRow(row);
          refresh();
        }));
        slot.appendChild(box);
        return;
      }
      var wrap = el('div', 'row');
      wrap.style.gap = '6px';
      wrap.style.alignItems = 'center';
      var field = document.createElement('input');
      field.type = 'number';
      field.min = '0';
      field.step = '5';
      field.inputMode = 'numeric';
      field.style.width = '100px';
      field.value = String(s.value);
      s.field = field;
      var minus = btn('−', '', function () {
        s.value = Math.max(0, Math.round((Number(s.value) || 0) - 5));
        s.bad = false;
        field.value = String(s.value);
        refresh();
      });
      var plus = btn('+', '', function () {
        s.value = Math.round((Number(s.value) || 0) + 5);
        s.bad = false;
        field.value = String(s.value);
        refresh();
      });
      field.oninput = function () {
        var raw = String(field.value == null ? '' : field.value).trim();
        var n = raw === '' ? NaN : Number(raw);
        if (raw === '' || !isFinite(n) || n < 0 || Math.round(n) !== n) {
          s.bad = true;
        } else {
          s.bad = false;
          s.value = Math.round(n);
        }
        refresh();
      };
      var done = btn('تم', '', function () {
        s.editing = false;
        paintRow(row);
        refresh();
      });
      wrap.appendChild(minus);
      wrap.appendChild(field);
      wrap.appendChild(el('span', 'muted', 'ج.م'));
      wrap.appendChild(plus);
      wrap.appendChild(done);
      slot.appendChild(wrap);
    }

    // صيغ العدد العربي: «يوم واحد»، «يومين»، «3 أيام»، «14 يومًا» — و«مدة واحدة»،
    // «مدتين»، «3 مدد». الرقم بيفضل ظاهر زي ما هو.
    function daysAr(n) {
      n = Number(n) || 0;
      if (n === 1) return 'يوم واحد';
      if (n === 2) return 'يومين';
      if (n <= 10) return n + ' أيام';
      return n + ' يومًا';
    }
    function madaAr(n) {
      n = Number(n) || 0;
      if (n === 1) return 'مدة واحدة';
      if (n === 2) return 'مدتين';
      if (n <= 10) return n + ' مدد';
      return n + ' مدة';
    }
    var sections = [['ad', 'إعلان'], ['offer', 'عرض']];
    sections.forEach(function (sec) {
      var kind = sec[0];
      var list = rows.filter(function (x) { return x.kind === kind; });
      card.appendChild(el('h3', null, sec[1] + ' — ' + madaAr(list.length)));
      if (!list.length) {
        card.appendChild(el('p', 'muted', 'مفيش مدد مسجلة للنوع ده. ضيفها من تحت.'));
        return;
      }
      var box = el('div', 'list');
      list.forEach(function (row) {
        var line = el('div', 'item');
        var top = el('div', 'row between');
        top.appendChild(el('div', 't', daysAr(row.days)));
        var slot = el('div');
        top.appendChild(slot);
        line.appendChild(top);
        box.appendChild(line);
        var k = keyOf(kind, row.days);
        st[k] = { kind: kind, days: row.days, original: row.amount, value: Number(row.amount), bad: false, editing: false, slot: slot, field: null };
        paintRow(row);
      });
      card.appendChild(box);
    });

    if (IS_MAIN === true) {
      card.appendChild(hint);
      saveBtn = btn('حفظ', 'primary', async function () {
        var bad = badCount();
        if (bad > 0) { toast('في ' + bad + ' خانة فيها مبلغ مش صحيح.', true); return; }
        var ch = changes();
        if (!ch.length) { toast('مفيش تغيير نحفظه.', true); return; }
        var done = 0;
        for (var i = 0; i < ch.length; i++) {
          var c = ch[i];
          var w = await sb.from('publish_fees')
            .update({ amount: c.val, updated_at: new Date().toISOString() })
            .eq('kind', c.kind)
            .eq('days', c.days);
          if (w.error) {
            toast('السيرفر رفض حفظ ' + kindAr(c.kind) + ' ' + c.days + ' يوم بعد ' + done + ' صف: ' + arErr(w.error), true);
            go('prices');
            return;
          }
          var rb = await sb.from('publish_fees').select('amount').eq('kind', c.kind).eq('days', c.days).limit(1);
          var saved = (rb.data && rb.data.length) ? Number(rb.data[0].amount) : null;
          if (saved == null || Math.abs(saved - c.val) > 0.001) {
            toast('مش قادرين نتأكد من حفظ ' + kindAr(c.kind) + ' ' + c.days + ' يوم بعد ' + done + ' صف.', true);
            go('prices');
            return;
          }
          done++;
        }
        toast('اتحفظت ' + madaAr(done) + '.');
        go('prices');
      });
      saveBtn.disabled = true;
      card.appendChild(saveBtn);
      refresh();
    }
    v.appendChild(card);

    /* ── إضافة مدة: صف واحد — النوع، الأيام، المبلغ، إضافة ── */
    if (IS_MAIN === true) {
      var addCard = el('div', 'card');
      addCard.appendChild(el('h2', null, 'إضافة مدة'));
      addCard.appendChild(el('p', 'muted', 'اختار النوع، واكتب عدد الأيام والمبلغ بالجنيه، وبعدها إضافة.'));
      var addLine = el('div', 'row');
      addLine.style.alignItems = 'flex-end';

      var kindWrap = el('div');
      kindWrap.appendChild(el('label', null, 'النوع'));
      var kindSel = document.createElement('select');
      [['ad', 'إعلان'], ['offer', 'عرض']].forEach(function (o) {
        var op = document.createElement('option');
        op.value = o[0];
        op.textContent = o[1];
        kindSel.appendChild(op);
      });
      kindSel.style.width = '120px';
      kindWrap.appendChild(kindSel);
      addLine.appendChild(kindWrap);

      var daysWrap = el('div');
      daysWrap.appendChild(el('label', null, 'عدد الأيام'));
      var dInp = document.createElement('input');
      dInp.type = 'number';
      dInp.min = '1';
      dInp.step = '1';
      dInp.placeholder = 'عدد الأيام';
      dInp.style.width = '110px';
      daysWrap.appendChild(dInp);
      addLine.appendChild(daysWrap);

      var amtWrap = el('div');
      amtWrap.appendChild(el('label', null, 'المبلغ'));
      var amtLine = el('div', 'row');
      amtLine.style.gap = '6px';
      amtLine.style.alignItems = 'center';
      var aInp = document.createElement('input');
      aInp.type = 'number';
      aInp.min = '0';
      aInp.step = '1';
      aInp.placeholder = 'المبلغ';
      aInp.style.width = '110px';
      amtLine.appendChild(aInp);
      amtLine.appendChild(el('span', 'muted', 'ج.م'));
      amtWrap.appendChild(amtLine);
      addLine.appendChild(amtWrap);

      addLine.appendChild(btn('إضافة', '', async function () {
        var days = daysOf(dInp.value);
        if (days == null) { toast('عدد الأيام لازم يكون رقم صحيح، 1 أو أكتر.', true); return; }
        var amt = amountOf(aInp.value);
        if (amt == null) { toast('المبلغ لازم يكون رقم صحيح، صفر أو أكتر.', true); return; }
        var kind = kindSel.value;
        var ins = await sb.from('publish_fees').insert({ kind: kind, days: days, amount: amt, updated_at: new Date().toISOString() });
        if (ins.error) {
          toast(isDup(ins.error) ? 'المدة دي متسجلة بالفعل. عدّل مبلغها من الصف اللي فوق.' : 'السيرفر رفض الإضافة: ' + arErr(ins.error), true);
          return;
        }
        var rb = await sb.from('publish_fees').select('amount').eq('kind', kind).eq('days', days).limit(1);
        var saved = (rb.data && rb.data.length) ? Number(rb.data[0].amount) : null;
        if (saved == null) { toast('مش قادرين نتأكد من الإضافة. راجع القايمة قبل ما تكمل.', true); return; }
        if (Math.abs(saved - amt) > 0.001) { toast('الخادم رجع مبلغ مختلف: ' + money(saved), true); return; }
        toast('اتضاف: ' + kindAr(kind) + ' ' + days + ' يوم = ' + money(saved));
        go('prices');
      }));
      addCard.appendChild(addLine);
      v.appendChild(addCard);
    }

    // publish_fees هو المصدر الوحيد لأسعار النشر. جداول الأسعار القديمة
    // (ad_day_prices / offer_day_prices) اتشالت من قاعدة البيانات، فمفيش
    // شاشة بتقراها ومفيش رقم تاني ممكن يختلف مع الجدول الأساسي.

    /* ── باقات الشحن ──
       gym_packages هي اللي التطبيق بيقرا منها شاشة «اشحن باقة»
       (gym_package_options: مفعّلة بس، مرتبة). المبلغ والبونص من الصف،
       والرصيد اللي بيتشحن = المبلغ + البونص، والسيرفر بياخده من الصف نفسه
       (guard_payment_amount) مش من التطبيق. كل حفظ بيتقرا تاني من السيرفر. */
    var pk = await sb.from('gym_packages').select('id,label,amount,bonus,enabled,sort,updated_at').order('sort').order('amount');
    var pkCard = el('div', 'card');
    pkCard.appendChild(el('h2', null, 'باقات الشحن'));
    pkCard.appendChild(el('p', 'muted',
      'دي الباقات اللي صاحب الجيم بيشحن بيها رصيده من التطبيق. الرصيد اللي بيوصل = المبلغ + البونص. ' +
      'لو الباقة متقفلة، مش بتظهر في التطبيق خالص.'));

    if (pk.error) {
      pkCard.appendChild(el('p', 'muted', 'مش قادرين نقرا الباقات من السيرفر: ' + arErr(pk.error) + ' — القايمة مش معروضة، وده مش إن مفيش باقات.'));
      pkCard.appendChild(btn('حاول تاني', '', function () { go('prices'); }));
      v.appendChild(pkCard);
    } else {
      var pkRows = (pk.data || []).slice().sort(function (a, b) {
        return (Number(a.sort) || 0) - (Number(b.sort) || 0) || (Number(a.amount) || 0) - (Number(b.amount) || 0);
      });

      if (!pkRows.length) {
        pkCard.appendChild(el('p', 'muted',
          'الجدول موجود على السيرفر ورجع فاضي — يعني مفيش باقة متسجلة دلوقتي (وده مش خطأ في القراءة). أضف أول باقة من تحت.'));
      }

      var pkList = el('div', 'list');
      pkRows.forEach(function (p) {
        var on = p.enabled !== false;
        var acts = [];
        if (IS_MAIN === true) {
          var wrap = el('div', 'row');
          wrap.style.gap = '6px';
          wrap.style.alignItems = 'center';
          var aIn = document.createElement('input');
          aIn.type = 'number'; aIn.min = '0'; aIn.step = '1'; aIn.style.width = '100px';
          aIn.value = String(p.amount == null ? '' : p.amount);
          aIn.placeholder = 'المبلغ';
          var bIn = document.createElement('input');
          bIn.type = 'number'; bIn.min = '0'; bIn.step = '1'; bIn.style.width = '100px';
          bIn.value = String(p.bonus == null ? '' : p.bonus);
          bIn.placeholder = 'البونص';
          wrap.appendChild(aIn);
          wrap.appendChild(bIn);
          wrap.appendChild(btn('حفظ', '', async function () {
            var amt = amountOf(aIn.value);
            var bon = amountOf(bIn.value == null ? '' : bIn.value);
            if (amt == null || amt <= 0) { toast('المبلغ لازم يكون رقم صحيح أكبر من صفر.', true); return; }
            if (bon == null) { toast('البونص لازم يكون رقم صحيح، صفر أو أكتر.', true); return; }
            var up = await sb.from('gym_packages')
              .update({ amount: amt, bonus: bon, updated_at: new Date().toISOString() })
              .eq('id', p.id).select('id,amount,bonus');
            if (up.error) { toast('السيرفر رفض: ' + arErr(up.error), true); return; }
            if (!up.data || !up.data.length) { toast('السيرفر ما حفظش التغيير.', true); return; }
            if (Number(up.data[0].amount) !== amt || Number(up.data[0].bonus) !== bon) {
              toast('السيرفر حفظ أرقام مختلفة: ' + up.data[0].amount + ' / ' + up.data[0].bonus, true); return;
            }
            toast('اتحفظت: ' + p.label + ' — ' + money(amt) + (bon > 0 ? ' + ' + bon + ' بونص' : ''));
            go('prices');
          }));
          acts.push(wrap);

          acts.push(btn(on ? 'إيقاف' : 'تشغيل', on ? 'no' : 'ok', async function () {
            var up = await sb.from('gym_packages')
              .update({ enabled: !on, updated_at: new Date().toISOString() })
              .eq('id', p.id).select('id,enabled');
            if (up.error) { toast('السيرفر رفض: ' + arErr(up.error), true); return; }
            if (!up.data || !up.data.length) { toast('السيرفر ما حفظش التغيير.', true); return; }
            if (Boolean(up.data[0].enabled) !== !on) { toast('السيرفر رجع حالة مختلفة — راجع القايمة.', true); return; }
            toast((!on ? 'اتفتحت: ' : 'اتقفلت: ') + p.label);
            go('prices');
          }));
        }
        pkList.appendChild(item(p.label, 'المبلغ ' + money(Number(p.amount) || 0) +
          ' • البونص ' + (Number(p.bonus) || 0) + ' ج.م • الرصيد اللي بيوصل ' +
          money((Number(p.amount) || 0) + (Number(p.bonus) || 0)) +
          '\nالترتيب ' + (Number(p.sort) || 0),
          { text: on ? 'مفتوحة' : 'مقفولة', cls: on ? 'ok' : 'no' }, acts));
      });
      pkCard.appendChild(pkList);

      if (IS_MAIN === true) {
        var addPk = el('div', 'card');
        addPk.appendChild(el('h3', null, 'أضف باقة'));
        addPk.appendChild(el('label', null, 'اسم الباقة'));
        var lIn = document.createElement('input');
        lIn.type = 'text';
        lIn.placeholder = 'مثال: ٥٠٠ ج.م';
        addPk.appendChild(lIn);
        var addRow = el('div', 'row');
        addRow.style.gap = '6px';
        addRow.style.alignItems = 'center';
        var pAmt = document.createElement('input');
        pAmt.type = 'number'; pAmt.min = '1'; pAmt.step = '1'; pAmt.style.width = '110px'; pAmt.placeholder = 'المبلغ';
        var pBon = document.createElement('input');
        pBon.type = 'number'; pBon.min = '0'; pBon.step = '1'; pBon.style.width = '110px'; pBon.placeholder = 'البونص';
        pBon.value = '0';
        addRow.appendChild(pAmt);
        addRow.appendChild(pBon);
        addRow.appendChild(btn('إضافة', 'primary', async function () {
          var label = cleanLabel(lIn.value);
          if (!label) { toast('اكتب اسم الباقة.', true); return; }
          var amt = amountOf(pAmt.value);
          var bon = amountOf(pBon.value);
          if (amt == null || amt <= 0) { toast('المبلغ لازم يكون رقم صحيح أكبر من صفر.', true); return; }
          if (bon == null) { toast('البونص لازم يكون رقم صحيح، صفر أو أكتر.', true); return; }
          var maxSort = 0;
          pkRows.forEach(function (x) { maxSort = Math.max(maxSort, Number(x.sort) || 0); });
          var ins = await sb.from('gym_packages')
            .insert({ label: label, amount: amt, bonus: bon, enabled: true, sort: maxSort + 1 })
            .select('id,label,amount,bonus,enabled');
          if (ins.error) { toast('السيرفر رفض الإضافة: ' + arErr(ins.error), true); return; }
          if (!ins.data || !ins.data.length) { toast('السيرفر ما رجّعش صف بعد الإضافة — الإضافة مش مؤكدة.', true); return; }
          var rb = await sb.from('gym_packages').select('id,label,amount,bonus,enabled').eq('label', label).limit(1);
          if (rb.error || !rb.data || !rb.data.length) { toast('الباقة مش ظاهرة في القراءة التانية — راجع القايمة.', true); return; }
          toast('اتضافت: ' + rb.data[0].label + ' — ' + money(Number(rb.data[0].amount)) + ' + ' + Number(rb.data[0].bonus) + ' بونص');
          go('prices');
        }));
        addPk.appendChild(addRow);
        addPk.appendChild(el('p', 'muted', 'الرصيد اللي بيوصل لصاحب الجيم = المبلغ + البونص. السيرفر بياخد الرقمين من الصف، مش من التطبيق.'));
        pkCard.appendChild(addPk);
      } else {
        pkCard.appendChild(el('p', 'muted', 'الإضافة والتعديل للأدمن العام بس — القايمة فوق للعرض.'));
      }
      v.appendChild(pkCard);
    }
  }

  /* ---------- الفريق والصلاحيات ----------
     نفس نموذج قاعدة البيانات اللي كان في اللوحة القديمة (commit 9b1d6b8):
     admin_assistants = مين في الفريق، admin_permissions = أي قسم لكل واحد.
     كل قراءة وكتابة من دوال السيرفر team_list / team_add / team_save /
     team_remove، وكلها main-admin بس على السيرفر — الأزرار هنا مش الحماية.
     الأدمن المساعد بيشوف القايمة لو عنده قسم «المساعدون»، ومايقدرش يعدّل. */
  async function teamView() {
    var v = document.getElementById('view');
    var el = window.el, btn = window.btn, toast = window.toast;
    await resolveRole();

    v.appendChild(el('h2', null, 'الفريق والصلاحيات'));
    v.appendChild(el('p', 'muted',
      'الأدمن الرئيسي بس اللي بيضيف ويعدل ويشيل. الصلاحيات متطبقة في قاعدة البيانات مش في الأزرار: ' +
      'الأدمن المساعد مابيشوفش غير الأقسام اللي متعلمة له، والسيرفر بيرفض أي حاجة برّه صلاحياته.'));

    var r = await sb.rpc('team_list');
    if (r.error) {
      var ec = el('div', 'card');
      ec.appendChild(el('h2', null, 'مش قادرين نقرا الفريق'));
      ec.appendChild(el('p', 'muted', 'السيرفر رفض القراءة: ' + String(r.error.message || r.error.details || 'خطأ مش معروف') +
        ' — القايمة مش معروضة، وده مش إن مفيش فريق.'));
      ec.appendChild(btn('حاول تاني', '', function () { go('team'); }));
      v.appendChild(ec);
      return;
    }
    var rows = r.data || [];

    function sectionBoxes(preselected) {
      var wrap = el('div');
      var boxes = {};
      Object.keys(TEAM_SECTIONS).forEach(function (k) {
        var lab = document.createElement('label');
        lab.style.display = 'flex';
        lab.style.alignItems = 'center';
        lab.style.gap = '6px';
        lab.style.margin = '2px 0';
        var cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = (preselected || []).indexOf(k) !== -1;
        boxes[k] = cb;
        var sp = el('span', null, TEAM_SECTIONS[k]);
        sp.style.whiteSpace = 'nowrap';
        lab.appendChild(cb);
        lab.appendChild(sp);
        wrap.appendChild(lab);
      });
      return { el: wrap, boxes: boxes };
    }

    if (IS_MAIN === true) {
      var add = el('div', 'card');
      add.appendChild(el('h3', null, 'ضيف واحد للفريق'));
      add.appendChild(el('p', 'muted', 'الإيميل لازم يكون حساب مسجل في المنصة بالفعل. لو مش مسجل، الحساب بيتعمل من التطبيق الأول.'));
      add.appendChild(el('label', null, 'الإيميل'));
      var eIn = document.createElement('input');
      eIn.type = 'email';
      eIn.dir = 'ltr';
      eIn.placeholder = 'name@example.com';
      add.appendChild(eIn);
      add.appendChild(el('label', null, 'الاسم'));
      var nIn = document.createElement('input');
      nIn.type = 'text';
      add.appendChild(nIn);
      add.appendChild(el('p', 'muted', 'الأقسام المسموحة'));
      var addBoxes = sectionBoxes([]);
      add.appendChild(addBoxes.el);
      add.appendChild(btn('أضف', 'primary', async function () {
        var email = String(eIn.value || '').trim();
        if (!email) { toast('اكتب الإيميل.', true); return; }
        var secs = Object.keys(addBoxes.boxes).filter(function (k) { return addBoxes.boxes[k].checked; });
        var res = await sb.rpc('team_add', { p_email: email, p_name: String(nIn.value || '').trim(), p_sections: secs });
        if (res.error) { toast('السيرفر رفض الإضافة: ' + String(res.error.message || ''), true); return; }
        var back = await sb.rpc('team_list');
        var got = (back.data || []).filter(function (x) { return String(x.email || '').toLowerCase() === email.toLowerCase(); });
        if (!got.length) { toast('الإضافة مش ظاهرة في القراءة التانية — راجع القايمة.', true); return; }
        var savedSecs = (got[0].sections || []).slice().sort().join(',');
        if (savedSecs !== secs.slice().sort().join(',')) { toast('السيرفر حفظ أقسام مختلفة: ' + (savedSecs || 'ولا قسم'), true); return; }
        toast('اتضاف: ' + (got[0].email || email) + ' — ' + (secs.length ? secs.length + ' قسم' : 'ولا قسم'));
        go('team');
      }));
      v.appendChild(add);
    }

    var listCard = el('div', 'card');
    listCard.appendChild(el('h2', null, 'الفريق — ' + rows.length));
    if (!rows.length) {
      listCard.appendChild(el('p', 'muted', 'القراءة رجعت فاضية: مفيش حد متسجل في الفريق دلوقتي. أضف أول واحد من فوق.'));
    }
    rows.forEach(function (x) {
      var on = x.active !== false;
      var secs = x.sections || [];
      var isMainRow = x.main_admin === true;
      var card = el('div', 'card');
      card.appendChild(el('h3', null, (x.name || x.email || x.user_id) + (isMainRow ? ' — الأدمن العام' : '')));
      card.appendChild(el('p', 'muted',
        'الإيميل: ' + (x.email || '—') + '\n' +
        'الأقسام: ' + (secs.length ? secs.map(function (k) { return TEAM_SECTIONS[k] || k; }).join('، ') : 'ولا قسم') + '\n' +
        'آخر دخول: ' + (x.last_sign_in_at ? String(x.last_sign_in_at).slice(0, 16).replace('T', ' ') : '—')));
      if (IS_MAIN === true && !isMainRow) {
        var boxes = sectionBoxes(secs);
        card.appendChild(boxes.el);
        var acts = el('div', 'row');
        acts.style.gap = '6px';
        acts.appendChild(btn('حفظ الصلاحيات', '', async function () {
          var want = Object.keys(boxes.boxes).filter(function (k) { return boxes.boxes[k].checked; });
          var res = await sb.rpc('team_save', { p_user_id: x.user_id, p_name: x.name || '', p_active: on, p_sections: want });
          if (res.error) { toast('السيرفر رفض: ' + String(res.error.message || ''), true); return; }
          var back = await sb.rpc('team_list');
          var got = (back.data || []).filter(function (y) { return y.user_id === x.user_id; });
          if (!got.length) { toast('التغيير مش ظاهر في القراءة التانية.', true); return; }
          var savedSecs = (got[0].sections || []).slice().sort().join(',');
          if (savedSecs !== want.slice().sort().join(',')) { toast('السيرفر حفظ أقسام مختلفة: ' + (savedSecs || 'ولا قسم'), true); return; }
          toast('اتحفظت: ' + (x.email || '') + ' — ' + (want.length ? want.length + ' قسم' : 'ولا قسم'));
          go('team');
        }));
        acts.appendChild(btn(on ? 'إيقاف' : 'تشغيل', on ? 'no' : 'ok', async function () {
          var res = await sb.rpc('team_save', { p_user_id: x.user_id, p_name: x.name || '', p_active: !on, p_sections: secs });
          if (res.error) { toast('السيرفر رفض: ' + String(res.error.message || ''), true); return; }
          var back = await sb.rpc('team_list');
          var got = (back.data || []).filter(function (y) { return y.user_id === x.user_id; });
          if (!got.length) { toast('مش قادرين نتأكد من التغيير.', true); return; }
          if (Boolean(got[0].active) !== !on) { toast('السيرفر رجع حالة مختلفة — راجع القايمة.', true); return; }
          toast((!on ? 'اتفتح: ' : 'اتقفل: ') + (x.email || ''));
          go('team');
        }));
        acts.appendChild(btn('شيل', 'no', async function () {
          var res = await sb.rpc('team_remove', { p_user_id: x.user_id });
          if (res.error) { toast('السيرفر رفض الشيل: ' + String(res.error.message || ''), true); return; }
          var back = await sb.rpc('team_list');
          var still = (back.data || []).filter(function (y) { return y.user_id === x.user_id; });
          if (still.length) { toast('الصف لسه موجود بعد الشيل — راجع القايمة.', true); return; }
          toast('اتشال: ' + (x.email || ''));
          go('team');
        }));
        card.appendChild(acts);
      } else if (!isMainRow) {
        card.appendChild(el('p', 'muted', 'التعديل للأدمن العام بس — الصلاحيات فوق للعرض.'));
      }
      card.appendChild(el('p', 'muted', on ? 'الحساب شغال.' : 'الحساب متوقف — مابيشوفش ولا شاشة.'));
      listCard.appendChild(card);
    });
    v.appendChild(listCard);
  }

  /* ---------- تذاكر الدعم ----------
     التذكرة بيكتبها المستخدم من التطبيق، والأدمن بيرد ويقفل. الرد بيكتب
     reply و replied_by و replied_at وبينقل الحالة لـ answered، والقفل لـ closed.
     المستخدم بيوصله إشعار بالرد (support_reply في push_queue). */
  async function supportView() {
    var v = document.getElementById('view');
    var el = window.el, btn = window.btn, item = window.item, pick = window.pick, toast = window.toast;
    var f = await sb.from('support_tickets').select('id,user_id,gym_id,category,details,status,reply,replied_at,created_at').order('created_at', { ascending: false }).limit(100);
    if (f.error) throw f.error;
    var rows = f.data || [];
    var ids = rows.map(function (r) { return r.user_id; });
    var ppl = {};
    if (ids.length) {
      var p = await sb.from('profiles').select('id,full_name,phone').in('id', ids);
      (p.data || []).forEach(function (x) { ppl[x.id] = x; });
    }
    var counts = { open: 0, answered: 0, closed: 0 };
    rows.forEach(function (r) { counts[r.status] = (counts[r.status] || 0) + 1; });

    v.appendChild(el('h2', null, 'تذاكر الدعم'));
    v.appendChild(el('p', 'muted', 'اللي المستخدمين بيكتبوه من التطبيق. الرد بيتبعتلهم إشعار، والقفل بيقفل التذكرة.'));
    // الفلتر هو الأرقام نفسها: كل رقم زرار، والنشط منهم واضح. مفيش قائمة
    // اختيار تحته بتقول نفس الكلام، وفي زرار «الكل» عشان الرجوع لكل التذاكر.
    var curFilter = window.__supTkFilter || 'open';
    var filterRowEl = window.filterRow || null;
    var chips = [
      btn('الكل — ' + rows.length, curFilter === 'all' ? 'ok' : '', function () {
        window.__supTkFilter = 'all';
        go('support');
      }),
      btn('مفتوحة — ' + counts.open, curFilter === 'open' ? 'ok' : '', function () {
        window.__supTkFilter = 'open';
        go('support');
      }),
      btn('متجاوب عليها — ' + counts.answered, curFilter === 'answered' ? 'ok' : '', function () {
        window.__supTkFilter = 'answered';
        go('support');
      }),
      btn('مقفولة — ' + counts.closed, curFilter === 'closed' ? 'ok' : '', function () {
        window.__supTkFilter = 'closed';
        go('support');
      })
    ];
    if (filterRowEl) v.appendChild(filterRowEl('الحالة', chips));
    else v.appendChild((function () { var r = el('div', 'row'); chips.forEach(function (c) { r.appendChild(c); }); return r; })());

    var catAr = { booking_payment: 'حجز ودفع', package_balance: 'باقة ورصيد', account: 'الحساب', suggestion: 'اقتراح', other: 'حاجة تانية' };
    var shown = rows.filter(function (r) { return curFilter === 'all' || r.status === curFilter; });

    var card = el('div', 'card');
    card.appendChild(el('h2', null, 'التذاكر — ' + shown.length));
    var list = el('div', 'list');
    shown.forEach(function (r) {
      var who = ppl[r.user_id] || {};
      var sub = (catAr[r.category] || r.category) + ' • ' + (who.full_name || 'بدون اسم') + (who.phone ? ' • ' + who.phone : '') + '\n' + new Date(r.created_at).toLocaleString('ar-EG') + '\n\n' + r.details + (r.reply ? '\n\nالرد: ' + r.reply : '');
      var acts = [];
      if (r.status !== 'closed') {
        acts.push(btn('رد', 'primary', async function () {
          var txt = window.prompt('الرد على التذكرة', r.reply || '');
          if (!txt || !txt.trim()) return;
          var res = await sb.from('support_tickets').update({ reply: txt.trim(), replied_by: (await sb.auth.getUser()).data.user.id, replied_at: new Date().toISOString(), status: 'answered' }).eq('id', r.id).select();
          if (res.error) throw res.error;
          if (!res.data || !res.data.length) { toast('السيرفر رفض الحفظ — الرد للأدمن بس.', true); return; }
          toast('اتبعت الرد.');
          go('support');
        }));
        acts.push(btn('قفل', 'no', async function () {
          var res = await sb.from('support_tickets').update({ status: 'closed' }).eq('id', r.id).select();
          if (res.error) throw res.error;
          if (!res.data || !res.data.length) { toast('السيرفر رفض الحفظ.', true); return; }
          toast('اتقفلت.');
          go('support');
        }));
      }
      list.appendChild(item((catAr[r.category] || r.category) + ' — ' + (r.status === 'open' ? 'مفتوحة' : r.status === 'answered' ? 'متجاوب' : 'مقفولة'), sub, { text: r.status === 'open' ? 'مفتوحة' : r.status === 'answered' ? 'متجاوب' : 'مقفولة', cls: r.status === 'open' ? 'no' : 'ok' }, acts));
    });
    if (!shown.length) list.appendChild(el('p', 'muted', 'مفيش تذاكر في الحالة دي.'));
    card.appendChild(list);
    v.appendChild(card);
  }

  /* ---------- كلمة السر ---------- */
  async function passwordView() {
    var v = document.getElementById('view');
    var el = window.el, btn = window.btn, field = window.field, toast = window.toast;
    var s = await sb.auth.getSession();
    var email = s && s.data && s.data.session && s.data.session.user && s.data.session.user.email;

    v.appendChild(el('h2', null, 'كلمة السر'));
    v.appendChild(el('p', 'muted', 'الحساب: ' + (email || '—')));
    v.appendChild(el('p', 'muted', 'اكتب كلمة السر الحالية الأول، وبعدها الجديدة. لو الحالية غلط، مفيش تغيير.'));

    var card = el('div', 'card');
    var fOld = field('كلمة السر الحالية', '', 'password');
    var fNew = field('كلمة السر الجديدة (8 حروف على الأقل)', '', 'password');
    var fNew2 = field('تأكيد كلمة السر الجديدة', '', 'password');
    card.appendChild(fOld);
    card.appendChild(fNew);
    card.appendChild(fNew2);
    card.appendChild(
      btn('تغيير كلمة السر', 'primary', async function () {
        var oldPw = fOld.input.value;
        var newPw = fNew.input.value;
        if (!oldPw) { toast('اكتب كلمة السر الحالية.', true); return; }
        if (newPw.length < 8) { toast('كلمة السر الجديدة 8 حروف على الأقل.', true); return; }
        if (newPw !== fNew2.input.value) { toast('التأكيد مش مطابق.', true); return; }
        var check = await sb.auth.signInWithPassword({ email: email, password: oldPw });
        if (check.error) { toast('كلمة السر الحالية غلط — مفيش تغيير.', true); return; }
        var upd = await sb.auth.updateUser({ password: newPw });
        if (upd.error) { toast('السيرفر رفض التغيير: ' + upd.error.message, true); return; }
        toast('اتغيرت. استخدم الجديدة من المرة الجاية.');
        fOld.input.value = ''; fNew.input.value = ''; fNew2.input.value = '';
      })
    );
    v.appendChild(card);
  }

  /* زر «نسيت كلمة السر؟» في صفحة الدخول كان مش موصول بأي حاجة. */
  var FORGOT_WIRED = false;
  function wireForgot() {
    if (FORGOT_WIRED) return;
    var b = document.getElementById('forgot');
    if (!b) return;
    FORGOT_WIRED = true;
    b.addEventListener('click', async function () {
      var em = document.getElementById('email');
      var err = document.getElementById('loginErr');
      var addr = em && em.value ? em.value.trim() : '';
      if (!addr) { if (err) err.textContent = 'اكتب بريدك الأول.'; return; }
      if (err) err.textContent = 'بنبعت اللينك…';
      // اللينك لازم يوصّل على صفحة إعادة التعيين نفسها، مش على اللوحة.
      var redirectTo = (typeof godgyRecoveryRedirectTo === 'function')
        ? godgyRecoveryRedirectTo(location.origin, location.pathname)
        : location.origin + '/godgy/dashboard/reset.html';
      var r = await sb.auth.resetPasswordForEmail(addr, { redirectTo: redirectTo });
      // «Failed to fetch» معناها إن الطلب عمره ما وصل للسيرفر (شبكة أو VPN أو
      // حجب)، مش إن السيرفر رفض. بنحاول مرة تانية، وبعدها بنقولها بالنص
      // وبنعطي طريق تاني بدل ما نسيب اللي قدام الشاشة واقف.
      if (r && r.error && /failed to fetch|networkerror|load failed/i.test(r.error.message || '')) {
        r = await sb.auth.resetPasswordForEmail(addr, { redirectTo: redirectTo });
      }
      if (err) {
        if (r.error) {
          // 429 = السيرفر رفض يبعت خالص. قبل كده كنا بنقول «اللينك في الطريق»
          // والرسالة عمرها ما اتبعتت — اللي قدام الشاشة كان بيستنى حاجة مش موجودة.
          var st = r.error.status || 0;
          var code = r.error.code || '';
          if (st === 429 || code === 'over_email_send_rate_limit') {
            err.textContent = 'السيرفر رفض يبعت اللينك: تعدّينا حد الرسائل المسموح في الساعة. حاول تاني بعد ساعة.';
          } else if (/failed to fetch|networkerror|load failed/i.test(r.error.message || '')) {
            // الطلب ما وصلش للسيرفر خالص.
            err.textContent = 'الطلب ما وصلش للسيرفر من الشبكة دي (مش رفض من السيرفر). جرّب شبكة تانية أو اقفل الـVPN، أو افتح صفحة إعادة التعيين من هنا: ' + redirectTo;
          } else {
            err.textContent = 'السيرفر رفض يبعت اللينك: ' + (r.error.message || 'سبب غير معروف') + ' — جرّب تاني.';
          }
          return;
        }
        err.textContent = 'لو البريد ده مسجل، اللينك في الطريق. لو ماجاش في دقيقتين، البريد الآلي للمشروع لسه مش متظبط — كلّم الأدمن.';
      }
    });
  }

  /* ---------- المحافظات ----------
     القايمة اللي التطبيق بيقراها عشان صاحب الجيم يختار محافظته، والسيرفر
     بيرفض الحجز في محافظة مقفولة. الكتابة للأدمن العام بس (سياسة الجدول).
     كل كتابة بتتقري تاني من السيرفر — لو رفض، بنقوله، مش بنقول «اتحفظ». */
  async function governoratesView() {
    var v = document.getElementById('view');
    var el = window.el, btn = window.btn, field = window.field, toast = window.toast;
    var g = await sb.from('governorates').select('name,enabled,sort').order('sort');
    if (g.error) throw g.error;
    var govs = g.data || [];
    var ar = await sb.from('areas').select('governorate,enabled');
    var onAreas = {};
    var allAreas = {};
    (ar.data || []).forEach(function (a) {
      allAreas[a.governorate] = (allAreas[a.governorate] || 0) + 1;
      if (a.enabled) onAreas[a.governorate] = (onAreas[a.governorate] || 0) + 1;
    });

    v.appendChild(el('h2', null, 'المحافظات'));
    v.appendChild(el('p', 'muted', 'المحافظة اللي صاحب الجيم بيختارها. المحافظة المقفولة السيرفر بيرفض أي حجز فيها، وده بيمنع كل مناطقها.'));
    v.appendChild(el('p', 'muted', 'عدد المناطق جنب كل محافظة هو عدد المناطق المتظبطة تحتها. «0 منطقة مفتوحة» معناها إن مفيش منطقة جاهزة للحجز جوه المحافظة، مش إن المحافظة نفسها مقفولة.'));
    v.appendChild(el('p', 'muted', 'الأسهم ▲ ▼ بتغيّر ترتيب المحافظة في قايمة الاختيار اللي صاحب الجيم بيشوفها.'));
    var countLine = el('p', 'muted', '');
    v.appendChild(countLine);

    var card = el('div', 'card');
    var cardHead = el('h2', null, '');
    card.appendChild(cardHead);
    var list = el('div', 'list');
    card.appendChild(list);
    v.appendChild(card);

    /* كل زرار بيعدّل صفه هو بس. بعد أي كتابة بنقرا المحافظات تاني من السيرفر
       وبنعيد ترتيب نفس العناصر مكانها — من غير ما نفضّي الشاشة، عشان الضغط
       مايبانش كإن الصفحة فصلت ورجعت. */
    var nodes = {};       // name -> {box, title, badge, sub, bar, data}
    var current = [];     // آخر قراءة من السيرفر، بالترتيب

    function paintCount() {
      var onCount = current.filter(function (x) { return x.enabled; }).length;
      countLine.textContent = current.length + ' محافظة — ' + onCount + ' مفتوحة.';
      cardHead.textContent = 'القايمة — ' + current.length;
    }

    function paintNode(n) {
      var r = n.data;
      var openA = onAreas[r.name] || 0;
      var totA = allAreas[r.name] || 0;
      n.title.textContent = r.name;
      n.badge.textContent = r.enabled ? 'مفتوحة' : 'مقفولة';
      n.badge.className = 'pill ' + (r.enabled ? 'ok' : 'no');
      // الرقم ده عن المناطق المتظبطة، مش عن الحجز: القفل على مستوى المحافظة
      // بيمنع الحجز في كل مناطقها، فالكتابة لازم تقول ده صريح.
      // الصياغة واحدة في الحالتين: بتقول حالة المحافظة، وبعدها حالة المناطق.
      // الرقم دايمًا عن المناطق المتظبطة، عشان مايتقريش كتناقض مع القفل.
      n.sub.textContent = (r.enabled
        ? 'المحافظة مفتوحة'
        : 'المحافظة مقفولة — الحجز ممنوع في كل مناطقها') +
        ' • ' +
        (totA
          ? (openA > 0
              ? openA + ' من ' + totA + ' منطقة مفتوحة'
              : 'مفيش منطقة مفتوحة من ' + totA + ' متظبطة')
          : 'مفيش مناطق متظبطة تحتها');
      n.bar.innerHTML = '';
      // الكارت كله شكل واحد: الأزرار في خانة، والسهمين في خانة تانية ثابتة
      // على نفس السطر. قبل كده السهمين كانوا بيلفّوا لسطر لوحدهم لما الكارت
      // يبقى فيه «تفعيل» (زرار أساسي) بدل «إيقاف»، فمكانهم كان بيتغير.
      var acts = el('div', 'govacts');
      var tgl = btn(r.enabled ? 'إيقاف' : 'تفعيل', r.enabled ? 'no' : 'primary', function () {
        return toggle(n);
      });
      acts.appendChild(tgl);
      acts.appendChild(btn('تعديل الاسم', '', function () {
        return rename(n);
      }));
      var arrows = el('div', 'govarrows');
      arrows.appendChild(btn('▲', '', function () {
        return move(n, -1);
      }));
      arrows.appendChild(btn('▼', '', function () {
        return move(n, 1);
      }));
      n.bar.appendChild(acts);
      n.bar.appendChild(arrows);
    }

    function buildNode(r) {
      var box = el('div', 'item');
      var top = el('div', 'row between');
      var title = el('div', 't', r.name);
      var badge = el('span', 'pill', '');
      top.appendChild(title);
      top.appendChild(badge);
      box.appendChild(top);
      var sub = el('div', 's', '');
      box.appendChild(sub);
      var bar = el('div', 'govbar');
      box.appendChild(bar);
      var n = { box: box, title: title, badge: badge, sub: sub, bar: bar, data: r };
      paintNode(n);
      return n;
    }

    async function syncList() {
      var rr = await sb.from('governorates').select('name,enabled,sort').order('sort');
      if (rr.error) { toast('مش قادرين نقرا المحافظات بعد الحفظ: ' + rr.error.message, true); return; }
      current = rr.data || [];
      var seen = {};
      current.forEach(function (row) {
        seen[row.name] = true;
        var n = nodes[row.name];
        if (!n) { n = buildNode(row); nodes[row.name] = n; }
        n.data = row;
        paintNode(n);
        list.appendChild(n.box);
      });
      Object.keys(nodes).forEach(function (name) {
        if (!seen[name]) { nodes[name].box.remove(); delete nodes[name]; }
      });
      if (!current.length) {
        var empty = el('p', 'muted', 'مفيش محافظات لسه.');
        list.appendChild(empty);
      }
      paintCount();
    }

    async function toggle(n) {
      var r = n.data;
      var res = await sb.from('governorates')
        .update({ enabled: !r.enabled, updated_at: new Date().toISOString() })
        .eq('name', r.name).select();
      if (res.error) { toast('السيرفر رفض: ' + res.error.message, true); return; }
      if (!res.data || !res.data.length) { toast('السيرفر رفض الحفظ — التعديل للأدمن العام بس.', true); return; }
      toast((res.data[0].enabled ? 'اتفتحت: ' : 'اتقفلت: ') + r.name);
      await syncList();
    }

    async function rename(n) {
      var r = n.data;
      var nn = window.prompt('الاسم الجديد للمحافظة', r.name);
      if (!nn || !nn.trim() || nn.trim() === r.name) return;
      var res = await sb.from('governorates')
        .update({ name: nn.trim(), updated_at: new Date().toISOString() })
        .eq('name', r.name).select();
      if (res.error) { toast('مش ممكن تغيير الاسم: ' + res.error.message, true); return; }
      if (!res.data || !res.data.length) { toast('السيرفر رفض التغيير.', true); return; }
      toast('اتغير الاسم لـ ' + res.data[0].name);
      await syncList();
    }

    async function move(n, dir) {
      var r = n.data;
      var i = -1;
      for (var k = 0; k < current.length; k++) if (current[k].name === r.name) i = k;
      var j = i + dir;
      if (i < 0 || j < 0 || j >= current.length) { toast('مفيش محافظة في الاتجاه ده.', true); return; }
      var other = current[j];
      var sa = Number(r.sort) || 0;
      var sbSort = Number(other.sort) || 0;
      var stamp = new Date().toISOString();
      if (sa === sbSort) {
        // ترتيب متساوي: بنبعد الصف خطوة في اتجاه الحركة بدل ما نتبادل رقمين زي بعض
        var only = await sb.from('governorates').update({ sort: sa + dir, updated_at: stamp }).eq('name', r.name).select();
        if (only.error || !only.data || !only.data.length) { toast('السيرفر رفض الترتيب.', true); return; }
      } else {
        var a1 = await sb.from('governorates').update({ sort: sbSort, updated_at: stamp }).eq('name', r.name).select();
        if (a1.error || !a1.data || !a1.data.length) { toast('السيرفر رفض الترتيب: ' + (a1.error ? a1.error.message : 'مفيش صف اتغير'), true); await syncList(); return; }
        var a2 = await sb.from('governorates').update({ sort: sa, updated_at: stamp }).eq('name', other.name).select();
        if (a2.error || !a2.data || !a2.data.length) { toast('السيرفر رفض ترتيب ' + other.name + ' — راجع القايمة.', true); await syncList(); return; }
      }
      toast('اتغيّر ترتيب ' + r.name + '.');
      await syncList();
    }

    current = govs.slice().sort(function (a, b) {
      var d = (Number(a.sort) || 0) - (Number(b.sort) || 0);
      return d !== 0 ? d : (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    });
    if (!current.length) list.appendChild(el('p', 'muted', 'مفيش محافظات لسه.'));
    current.forEach(function (row) {
      var n = buildNode(row);
      nodes[row.name] = n;
      list.appendChild(n.box);
    });
    paintCount();

    var addCard = el('div', 'card');
    addCard.appendChild(el('h2', null, 'إضافة محافظة'));
    var fName = field('اسم المحافظة', '');
    var maxSort = govs.reduce(function (m, r) { return Math.max(m, r.sort || 0); }, 0);
    var fSort = field('الترتيب', String(maxSort + 1), 'number');
    addCard.appendChild(fName);
    addCard.appendChild(fSort);
    addCard.appendChild(btn('إضافة', 'primary', async function () {
      var name = fName.input.value.trim();
      if (!name) { toast('اكتب اسم المحافظة.', true); return; }
      var res = await sb.from('governorates').insert({ name: name, sort: Number(fSort.input.value || 0), enabled: false }).select();
      if (res.error) { toast('مش ممكن الإضافة: ' + res.error.message, true); return; }
      if (!res.data || !res.data.length) { toast('السيرفر رفض الإضافة.', true); return; }
      toast('اتضافت مقفولة — افتحها لما تكون جاهزة.');
      fName.input.value = '';
      await syncList();
    }));
    v.appendChild(addCard);
  }

  /* ---------- مفاتيح الخدمات والنسبة لكل نوع ----------
     المفتاح في service_switches.enabled: السيرفر بيرفض أي حجز أو اشتراك أو
     عرض أو تجميد أو إعادة بيع جديد لنوع مقفول (خمس تريجرز BEFORE INSERT)،
     والصفوف القديمة بتكمل. النسبة في service_commissions.percent: نسبة من
     سعر الخدمة بتتخصم من محفظة الجيم وقت تأكيد الحضور (godgy_charge_visit →
     godgy_charge_core)، مش من المتدرب. النوع اللي مالوش صف نسبة بياخد
     النسبة العامة من commission_settings. الكتابة للأدمن العام بس على
     السيرفر، وكل كتابة بتتقري تاني: لو رجع صفر صفوف بنقوله رفض. */
  /* ---------- أنواع الخدمات: قراءة الصفوف وإعداد السيرفر ----------
     السيرفر بياخد عمودين جداد على service_switches: category (service / feature)
     و days (مدة الاشتراك بالأيام). لحد ما يتضافوا، القراءة بالعمودين هترجع خطأ،
     فبنقرا الأعمدة القديمة وبصنّف الأنواع المميزة بقايمة معروفة. الشاشة تفضل
     شغالة في الحالتين، و«مش قادر أقرا» بتفضل مختلفة عن «مفيش صفوف». */
  var FEATURE_KINDS = ['freeze', 'resale', 'offers'];
  var SW_SCHEMA = { category: false, days: false, name_en: false, checked: false, note: '' };
  var LAST_ADDED_KIND = '';
  // شاشة إضافة الأنواع وشاشة الفترات اتفعّلوا: جدول period_labels وعمودي
  // category و days بقوا على السيرفر (ترحيل 16). لو السيرفر رجّع خطأ، الشاشة
  // بتقول «مش قادرين نقرا» — مابتقولش «مفيش» ولا بتوعد بزر مش موجود.
  var KIND_AUTHORING_LIVE = true;

  // اسم عربي نظيف: مسافات زيادة، مسافة غير فاصلة، وحروف مخفية
  function cleanLabel(v) {
    return String(v == null ? '' : v)
      .replace(/[\u200b-\u200f\u200e\ufeff]/g, '')
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  async function readSwitchRows() {
    // source: المفتاح جاي من خدمة (اتولد معاها) ولا من قايمة المنصة.
    var withSource = await sb.from('service_switches')
      .select('kind,label,name_en,enabled,category,days,source,service_id,mode').order('kind');
    if (!withSource.error) {
      SW_SCHEMA = { category: true, days: true, name_en: true, checked: true, source: true, mode: true, note: '' };
      return withSource.data || [];
    }
    var full = await sb.from('service_switches')
      .select('kind,label,name_en,enabled,category,days').order('kind');
    if (!full.error) {
      SW_SCHEMA = { category: true, days: true, name_en: true, checked: true, source: false, note: '' };
      return full.data || [];
    }
    // عمود الاسم الإنجليزي لسه مش على السيرفر؟ بنقرا من غيره بدل ما الشاشة تقع.
    var withEn = await sb.from('service_switches')
      .select('kind,label,enabled,category,days').order('kind');
    if (!withEn.error) {
      SW_SCHEMA = { category: true, days: true, name_en: false, checked: true, source: false, note: '' };
      return withEn.data || [];
    }
    var base = await sb.from('service_switches').select('kind,label,enabled').order('kind');
    if (base.error) throw base.error;
    SW_SCHEMA = {
      category: false, days: false, name_en: false, checked: true,
      note: String((withEn.error && (withEn.error.message || withEn.error.details)) || (withEn.error && withEn.error.code) || '')
    };
    return base.data || [];
  }

  function kindCategory(r) {
    if (SW_SCHEMA.category && r.category) return r.category === 'feature' ? 'feature' : 'service';
    return FEATURE_KINDS.indexOf(r.kind) === -1 ? 'service' : 'feature';
  }

  function nextKindKey(mode, rows) {
    var prefix = mode === 'sub' ? 'sub_' : 'visit_';
    var taken = {};
    rows.forEach(function (r) { taken[r.kind] = true; });
    var n = 1;
    while (taken[prefix + n]) n++;
    return prefix + n;
  }

  /* ---------- إضافة نوع خدمة ----------
     المفتاح الإنجليزي بيتولد هنا ومش بيتكتب من المستخدم. الاشتراك لازم يبدأ
     بـ sub_ لأن ده الحاجة الوحيدة اللي التطبيق بيفرّق بيها، والزيارة بـ visit_.
     مفيش صف نسبة هنا: النوع الجديد بياخد النسبة العامة لحد ما تتحدد له نسبة
     من شاشة العمولات. */
  function addKindCard(rows) {
    var el = window.el, btn = window.btn, toast = window.toast;
    var card = el('div', 'card');
    card.appendChild(el('h2', null, 'أضف نوع خدمة'));

    if (!SW_SCHEMA.category) {
      card.appendChild(el('p', 'muted',
        'الإضافة مستنية تحديث على السيرفر: تصنيف الأنواع (نوع خدمة / مفتاح منصة) لسه مش متسجل في جدول المفاتيح، ' +
        'فأي نوع جديد هيتسجل من غير تصنيف وهيتلخبط مع مفاتيح المنصة. الفورم هيظهر هنا أول ما التحديث يوصل.'));
      card.appendChild(el('p', 'muted',
        'اللي هيتعمل وقتها: اسم عربي، زيارة ولا اشتراك، ومدة بالأيام للاشتراك. المفتاح الإنجليزي بيتولد لوحده ومش هتكتبه.'));
      return card;
    }

    if (IS_MAIN !== true) {
      card.appendChild(el('p', 'muted', 'إضافة الأنواع للأدمن العام بس.'));
      return card;
    }

    card.appendChild(el('p', 'muted',
      'الاسم اللي بتكتبه هنا هو اللي هيظهر لصاحب الجيم في التطبيق جوه اختيار «نوع الخدمة». ' +
      'المفتاح الإنجليزي بيتولد لوحده — مش هتكتبه، ومش هيتغير بعد كده.'));

    card.appendChild(el('label', null, 'اسم النوع بالعربي'));
    var nameIn = document.createElement('input');
    nameIn.type = 'text';
    nameIn.placeholder = 'مثال: بادل';
    card.appendChild(nameIn);

    // الاسم الإنجليزي: اختياري. فاضي = الوضع الإنجليزي في التطبيق بيعرض العربي.
    card.appendChild(el('label', null, 'الاسم الإنجليزي (اختياري)'));
    var nameEnIn = document.createElement('input');
    nameEnIn.type = 'text';
    nameEnIn.placeholder = 'Example: Padel';
    nameEnIn.dir = 'ltr';
    card.appendChild(nameEnIn);

    card.appendChild(el('label', null, 'النوع'));
    var modeSel = document.createElement('select');
    [['visit', 'زيارة — الحجز بمرة'], ['sub', 'اشتراك — بفترة أيام']].forEach(function (o) {
      var op = document.createElement('option');
      op.value = o[0];
      op.textContent = o[1];
      modeSel.appendChild(op);
    });
    card.appendChild(modeSel);

    var daysWrap = el('div');
    daysWrap.style.display = 'none';
    daysWrap.appendChild(el('label', null, 'مدة الاشتراك بالأيام'));
    var daysIn = document.createElement('input');
    daysIn.type = 'number';
    daysIn.min = '1';
    daysIn.step = '1';
    daysIn.placeholder = '30';
    daysWrap.appendChild(daysIn);
    modeSel.onchange = function () { daysWrap.style.display = modeSel.value === 'sub' ? '' : 'none'; };
    card.appendChild(daysWrap);

    var out = el('p', 'muted', '');
    out.style.margin = '8px 0 0';
    card.appendChild(out);

    card.appendChild(btn('أضف النوع', 'primary', async function () {
      var label = cleanLabel(nameIn.value);
      if (!label) { toast('اكتب اسم النوع بالعربي الأول.', true); return; }
      var mode = modeSel.value === 'sub' ? 'sub' : 'visit';
      var days = null;
      if (mode === 'sub') {
        var raw = String(daysIn.value == null ? '' : daysIn.value).trim();
        var n = Number(raw);
        if (raw === '' || !isFinite(n) || n <= 0 || Math.round(n) !== n) {
          toast('مدة الاشتراك لازم تكون عدد أيام صحيح، أكبر من صفر.', true);
          return;
        }
        days = Math.round(n);
      }
      var dup = null;
      rows.forEach(function (r) {
        if (cleanLabel(r.label) === label) dup = r;
      });
      if (dup) { toast('فيه نوع بنفس الاسم بالفعل: ' + dup.label, true); return; }

      var key = nextKindKey(mode, rows);
      var payload = { kind: key, label: label, enabled: true, category: 'service' };
      if (days != null) payload.days = days;
      var nameEn = cleanLabel(nameEnIn.value);
      if (nameEn && SW_SCHEMA.name_en) payload.name_en = nameEn;
      payload.updated_at = new Date().toISOString();

      var res = await sb.from('service_switches').insert(payload).select();
      if (res.error) { toast('السيرفر رفض الإضافة: ' + res.error.message, true); return; }
      if (!res.data || !res.data.length) {
        toast('السيرفر ما رجّعش صف بعد الإضافة — الإضافة مش مؤكدة.', true);
        return;
      }
      // قراءة تانية: الصف اللي على السيرفر هو اللي إحنا بعتاه؟
      var rb = await sb.from('service_switches')
        .select(SW_SCHEMA.name_en
          ? 'kind,label,name_en,enabled,category,days'
          : 'kind,label,enabled,category,days').eq('kind', key).maybeSingle();
      if (rb.error || !rb.data) {
        toast('الصف مش ظاهر في القراءة التانية — راجع القايمة قبل ما تعتمد.', true);
        return;
      }
      LAST_ADDED_KIND = key;
      toast('السيرفر خزّن النوع: ' + rb.data.label + ' — المفتاح ' + rb.data.kind);
      nameIn.value = '';
      daysIn.value = '';
      go('switches');
    }));
    return card;
  }

  async function switchesView() {
    var v = document.getElementById('view');
    var el = window.el, btn = window.btn, item = window.item, toast = window.toast;
    await resolveRole();

    var rows = await readSwitchRows();
    // صف العروض ليه كارت خاص تحت (قفل كل العروض بشرح المستويات)، فمش بيتكرر
    var offersRow = null;
    var kindRows = [];   // أنواع الخدمات بس
    var featureRows = []; // تجميد / إعادة بيع / عروض: مفاتيح منصة مش أنواع
    rows.forEach(function (r) {
      if (r.kind === 'offers') { offersRow = r; return; }
      if (kindCategory(r) === 'feature') featureRows.push(r);
      else kindRows.push(r);
    });
    var cm = await sb.from('service_commissions').select('kind,percent');
    if (cm.error) throw cm.error;
    var pct = {};
    (cm.data || []).forEach(function (x) { pct[x.kind] = x.percent; });
    var gs = await sb.from('commission_settings').select('percent').limit(1);
    var globalPct = (gs.data && gs.data.length) ? gs.data[0].percent : null;
    var openCount = kindRows.filter(function (r) { return r.enabled; }).length;
    // حجم التأثير: كام خدمة وكام جيم هيتأثروا لو النوع ده اتقفل
    var svcs = await sb.from('services').select('id,gym_id,name,kind,active');
    if (svcs.error) throw svcs.error;
    var gymsRes = await sb.from('gyms').select('id,name');
    if (gymsRes.error) throw gymsRes.error;
    var svcRows = svcs.data || [];
    var gymRows = gymsRes.data || [];
    var gymName = function (id) {
      for (var i = 0; i < gymRows.length; i++) if (gymRows[i].id === id) return gymRows[i].name;
      return '—';
    };
    var perKind = {};
    svcRows.forEach(function (x) {
      var k = x.kind || '(بدون نوع)';
      if (!perKind[k]) perKind[k] = { services: 0, gyms: {} };
      perKind[k].services++;
      perKind[k].gyms[x.gym_id] = true;
    });
    var blast = function (k) {
      var b = perKind[k];
      if (!b) return 'مفيش خدمات على المنصة بالنوع ده دلوقتي';
      var ng = Object.keys(b.gyms).length;
      return 'هيأثر على ' + b.services + ' خدمة في ' + ng + ' جيم';
    };
    var pctText = function (x) {
      if (x == null) return '—';
      var n = Number(x);
      if (!isFinite(n)) return '—';
      return String(n.toFixed(2)).replace(/\.00$/, '') + '%';
    };

    v.appendChild(el('h2', null, 'مفاتيح الخدمات'));
    v.appendChild(el('p', 'muted', 'المفتاح بيقفل الخدمة على كل الجيمات: مفيش حجز أو اشتراك أو عرض أو تجميد أو إعادة بيع جديد للنوع ده. اللي متسجل قبل القفل بيكمل زي ما هو.'));
    v.appendChild(el('p', 'muted', 'المفتاح هنا بيقفل النوع على كل الجيمات. النسب بقت في شاشة العمولات — لكل نوع نسبته، والنسبة العامة احتياطية.'));
    v.appendChild(el('p', 'muted', kindRows.length + ' نوع خدمة — ' + openCount + ' مفتوح.'));

    if (KIND_AUTHORING_LIVE) v.appendChild(addKindCard(rows));

    if (IS_MAIN !== true) {
      var note = el('div', 'card');
      note.setAttribute('data-money-note', '1');
      note.appendChild(el('h2', null, 'التعديل للأدمن العام بس'));
      note.appendChild(el('p', 'muted', 'المفاتيح والنسب بتتعدل من حساب الأدمن العام. القايمة تحت للعرض.'));
      v.appendChild(note);
    }

    var card = el('div', 'card');
    card.appendChild(el('h2', null, 'أنواع الخدمات — ' + kindRows.length));
    var list = el('div', 'list');

    kindRows.forEach(function (r) {
      var own = (pct[r.kind] != null) ? pct[r.kind] : null;
      var fromService = SW_SCHEMA.source && r.source === 'service';
      var sub = (fromService ? 'مفتاح متولّد مع خدمة' : 'مفتاح من قايمة المنصة') + '\n' +
        'التصنيف: ' + (r.mode === 'subscription' ? 'اشتراكات' : 'حجوزات') + '\n' +
        'مفتاح الدعم: ' + r.kind + ' • النسبة ' + pctText(own == null ? globalPct : own) +
        (own == null ? ' (العامة)' : '') + '\n' + blast(r.kind) +
        (r.kind === LAST_ADDED_KIND ? '\nده النوع اللي لسه اتضاف — المفتاح ده هو اللي تقوله للدعم، وثابت مش بيتغير.' : '') +
        (SW_SCHEMA.name_en ? '\nالإنجليزي: ' + (r.name_en || '— (هيرجع للعربي)') : '');
      var acts = [];

      // الاسم الإنجليزي لنوع الخدمة: الأدمن العام بس. فاضي = الوضع الإنجليزي بيرجع للعربي.
      if (IS_MAIN === true && SW_SCHEMA.name_en) {
        var enWrap = el('div', 'row');
        enWrap.style.gap = '6px';
        var enIn = document.createElement('input');
        enIn.type = 'text';
        enIn.dir = 'ltr';
        enIn.style.width = '150px';
        enIn.placeholder = 'English name';
        enIn.value = r.name_en || '';
        enWrap.appendChild(enIn);
        enWrap.appendChild(btn('حفظ الإنجليزي', '', async function () {
          var val = cleanLabel(enIn.value);
          var up = await sb.from('service_switches')
            .update({ name_en: val || null, updated_at: new Date().toISOString() })
            .eq('kind', r.kind).select('kind,name_en');
          if (up.error) { toast('السيرفر رفض: ' + up.error.message, true); return; }
          if (!up.data || !up.data.length) { toast('السيرفر ما حفظش الاسم الإنجليزي.', true); return; }
          if (String(up.data[0].name_en || '') !== val) {
            toast('السيرفر حفظ قيمة مختلفة: ' + (up.data[0].name_en || '—'), true); return;
          }
          toast('الإنجليزي بقى: ' + (val || '— (هيرجع للعربي)'));
          go('switches');
        }));
        acts.push(enWrap);
      }


      acts.push(btn(r.enabled ? 'إيقاف' : 'تفعيل', r.enabled ? 'no' : 'primary', async function () {
        var res = await sb.from('service_switches')
          .update({ enabled: !r.enabled, updated_at: new Date().toISOString() })
          .eq('kind', r.kind).select();
        if (res.error) { toast('السيرفر رفض: ' + res.error.message, true); return; }
        if (!res.data || !res.data.length) { toast('السيرفر رفض الحفظ — التعديل للأدمن العام بس.', true); return; }
        toast(r.enabled ? ('اتقفل: ' + r.label) : ('اتفتح: ' + r.label));
        go('switches');
      }));

      list.appendChild(item(r.label, sub,
        r.kind === LAST_ADDED_KIND
          ? { text: 'اتضاف دلوقتي', cls: 'ok' }
          : { text: r.enabled ? 'مفتوح' : 'مقفول', cls: r.enabled ? 'ok' : 'no' }, acts));
    });

    if (!kindRows.length) {
      list.appendChild(el('p', 'muted',
        'حاول تاني'));
      list.appendChild(btn('حاول تاني', '', function () { go('switches'); }));
    }
    card.appendChild(list);
    v.appendChild(card);

    /* ── مفاتيح المنصة: التجميد وإعادة البيع (مش أنواع خدمات) ── */
    var featCard = el('div', 'card');
    featCard.appendChild(el('h2', null, 'مفاتيح المنصة — مش أنواع خدمات'));
    featCard.appendChild(el('p', 'muted',
      'التلاتة دول (التجميد، إعادة البيع، العروض) مش أنواع يقدر صاحب الجيم يختارها لخدمة. ' +
      'دول مفاتيح على المنصة كلها، ومكانهم هنا عشان مايتلخبطوش مع أنواع الخدمات اللي فوق.'));
    var FEAT_AR = { freeze: 'تجميد الاشتراك', resale: 'إعادة بيع الاشتراك' };
    var FEAT_WHAT = {
      freeze: 'بيقفل طلبات التجميد الجديدة على كل الجيمات. التجميدات المسجلة قبل القفل بتكمل زي ما هي.',
      resale: 'بيقفل طلبات إعادة البيع الجديدة على كل الجيمات. الأكواد اللي اتولدت قبل القفل بتشتغل.'
    };
    var featList = el('div', 'list');
    featureRows.forEach(function (r) {
      if (!FEAT_AR[r.kind]) return;
      var on = r.enabled !== false;
      var acts = [];
      if (IS_MAIN === true) {
        acts.push(btn(on ? 'إيقاف' : 'تفعيل', on ? 'no' : 'primary', async function () {
          var res = await sb.from('service_switches')
            .update({ enabled: !on, updated_at: new Date().toISOString() })
            .eq('kind', r.kind).select();
          if (res.error) { toast('السيرفر رفض: ' + res.error.message, true); return; }
          if (!res.data || !res.data.length) { toast('السيرفر ما حفظش التغيير.', true); return; }
          toast((res.data[0].enabled ? 'اتفتح: ' : 'اتقفل: ') + (FEAT_AR[r.kind] || r.label));
          go('switches');
        }));
      }
      featList.appendChild(item(FEAT_AR[r.kind] || r.label,
        FEAT_WHAT[r.kind] + '\n' + blast(r.kind),
        { text: on ? 'مفتوح' : 'مقفول', cls: on ? 'ok' : 'no' }, acts));
    });
    if (!featureRows.length) {
      featList.appendChild(el('p', 'muted',
        'مفيش صفوف تجميد أو إعادة بيع في القراءة دي. العروض ليها كارت لوحده تحت.'));
    }
    featCard.appendChild(featList);
    featCard.appendChild(el('p', 'muted', 'العروض ليها كارت لوحده تحت، فيه مفتاحها وشرح المستويات التلاتة.'));
    if (IS_MAIN !== true) featCard.appendChild(el('p', 'muted', 'التعديل للأدمن العام بس — القايمة فوق للعرض.'));
    v.appendChild(featCard);

    /* ── مفاتيح التطبيق: app_switches → godgy_app_switch ── */
    var appSw = await sb.from('app_switches').select('*').maybeSingle();
    if (appSw.error) throw appSw.error;
    var appCard = el('div', 'card');
    appCard.appendChild(el('h2', null, 'مفاتيح التطبيق'));
    appCard.appendChild(el('p', 'muted',
      'دي مفاتيح عامة على التطبيق كله، مش على نوع خدمة: طلبات العضوية (الاشتراكات الجديدة) والشحن. الشحن في التطبيق تحويل بإيصال بس — مفيش شحن فوري، فمفيش مفتاح ليه.'));
    if (!appSw.data) {
      appCard.appendChild(el('p', 'muted', 'السيرفر رجّع من غير صف مفاتيح تطبيق — مفيش حاجة نعرضها، وده مش نفس إن المفاتيح كلها شغالة.'));
    } else {
      var appRow = appSw.data;
      // مفاتيح الفلوس: الاتنين دول مش زي باقي المفاتيح. القيمة true معناها إن
      // النشر مجاني — يعني GODGY مش بياخد رسوم. عشان كده الشارة بتقول المعنى
      // بالفلوس مش «شغال/مقفول»، والزرار بيقول اللي هيحصل.
      var APP_AR = {
        membership_requests: 'استقبال طلبات العضوية (اشتراكات جديدة)',
        topup_manual: 'الشحن اليدوي (تحويل وإيصال)',
        offer_publish_free: 'نشر العروض مجاني',
        ad_publish_free: 'نشر الإعلانات مجاني'
      };
      var MONEY_KEYS = { offer_publish_free: 'العرض', ad_publish_free: 'الإعلان' };
      var appList = el('div', 'list');
      Object.keys(APP_AR).forEach(function (k) {
        var on = appRow[k] !== false;
        var isMoney = Object.prototype.hasOwnProperty.call(MONEY_KEYS, k);
        var what = MONEY_KEYS[k];
        var acts = [];
        if (IS_MAIN === true) {
          acts.push(btn(isMoney ? (on ? 'رجّعه مدفوع' : 'خليه مجاني') : (on ? 'إيقاف' : 'تفعيل'), on ? 'no' : 'primary', async function () {
            var patch = {};
            patch[k] = !on;
            patch.updated_at = new Date().toISOString();
            var res = await sb.from('app_switches').update(patch).eq('id', true).select();
            if (res.error) { toast('السيرفر رفض: ' + res.error.message, true); return; }
            if (!res.data || !res.data.length) { toast('السيرفر ما حفظش التغيير.', true); return; }
            var saved = res.data[0][k] !== false;
            if (isMoney) {
              toast(saved
                ? 'السيرفر خزّن: ' + what + ' بقى مجاني — مفيش رسوم هتتخصم'
                : 'السيرفر خزّن: ' + what + ' بقى مدفوع — الرسوم هتتخصم من المحفظة');
            } else {
              toast('السيرفر خزّن: ' + (saved ? 'شغال' : 'مقفول'));
            }
            go('switches');
          }));
        }
        var pill;
        if (isMoney) {
          pill = on
            ? { text: 'مجاني — مفيش رسوم', cls: 'no' }
            : { text: 'مدفوع — بيتخصم من المحفظة', cls: 'ok' };
        } else {
          pill = { text: on ? 'شغال' : 'مقفول', cls: on ? 'ok' : 'no' };
        }
        var sub = isMoney
          ? (on
              ? 'مفتاح ' + k + ': ' + what + ' بيتنشر من غير رسوم — GODGY مش بياخد حاجة لحد ما ترجّعه مدفوع.'
              : 'مفتاح ' + k + ': ' + what + ' بيتحاسب بسعر أيام النشر من شاشة «الأسعار والباقات»، والرسوم بتتخصم من محفظة صاحبه.')
          : 'مفتاح الدعم: ' + k + ' — ده اللي تقوله للدعم لو احتاج يشوف المفتاح.';
        appList.appendChild(item(APP_AR[k], sub, pill, acts));
      });
      appCard.appendChild(appList);
      if (IS_MAIN !== true) appCard.appendChild(el('p', 'muted', 'التعديل للأدمن العام بس — القايمة فوق للعرض.'));
    }
    v.appendChild(appCard);

    /* ── خدمة واحدة بعينها: services.active (الأداة الضيقة) ── */
    var sCard = el('div', 'card');
    sCard.appendChild(el('h2', null, 'خدمة واحدة بعينها'));
    sCard.appendChild(el('p', 'muted',
      'ده المفتاح الضيق: بيقفل الخدمة دي في الجيم بتاعها بس. باقي الجيمات وباقي الخدمات زي ما هي.'));
    var chips = el('div', 'row');
    chips.style.margin = '6px 0 10px';
    chips.appendChild(btn('كل الجيمات', switchesGymFilter === '' ? 'ok' : '', async function () {
      switchesGymFilter = '';
      go('switches');
    }));
    gymRows.forEach(function (g2) {
      chips.appendChild(btn(g2.name, switchesGymFilter === g2.id ? 'ok' : '', async function () {
        switchesGymFilter = g2.id;
        go('switches');
      }));
    });
    sCard.appendChild(chips);

    var shown = switchesGymFilter ? svcRows.filter(function (x) { return x.gym_id === switchesGymFilter; }) : svcRows;
    if (!shown.length) {
      sCard.appendChild(el('p', 'muted', 'مفيش خدمات في الاختيار ده (السيرفر رجّع قايمة فاضية للاختيار).'));
    } else {
      var sList = el('div', 'list');
      shown.forEach(function (x) {
        var on = x.active !== false;
        var acts = [];
        if (IS_MAIN === true) {
          acts.push(btn(on ? 'إيقاف الخدمة' : 'تشغيل الخدمة', on ? 'no' : 'primary', async function () {
            var res = await sb.from('services').update({ active: !on }).eq('id', x.id).select();
            if (res.error) { toast('السيرفر رفض: ' + res.error.message, true); return; }
            if (!res.data || !res.data.length) { toast('السيرفر ما حفظش التغيير.', true); return; }
            toast('السيرفر خزّن: ' + (res.data[0].active ? 'شغالة' : 'موقوفة'));
            go('switches');
          }));
        }
        sList.appendChild(item(x.name + ' — ' + gymName(x.gym_id),
          'الجيم: ' + gymName(x.gym_id) + '\nمفتاح الدعم: ' + (x.kind || '—') +
            '\nالقفل هنا على الخدمة دي بس، مش على النوع',
          { text: on ? 'شغالة' : 'موقوفة', cls: on ? 'ok' : 'no' }, acts));
      });
      sCard.appendChild(sList);
      if (IS_MAIN !== true) sCard.appendChild(el('p', 'muted', 'التعديل للأدمن العام بس — القايمة فوق للعرض.'));
    }
    v.appendChild(sCard);

    /* ── العروض: مفتاح المنصة + شرح المستويات التلاتة ── */
    var offs = await sb.from('offers').select('id,gym_id,status');
    if (offs.error) throw offs.error;
    var liveOffers = (offs.data || []).filter(function (o) { return o.status === 'published'; });
    var liveGyms = {};
    liveOffers.forEach(function (o) { liveGyms[o.gym_id] = true; });
    var liveGymCount = Object.keys(liveGyms).length;

    var offCard = el('div', 'card');
    offCard.appendChild(el('h2', null, 'العروض — كل العروض على المنصة'));
    offCard.appendChild(el('p', 'muted',
      'المفتاح ده بيقفل العروض في كل الجيمات على المنصة. الأداة الضيقة بتقفل نوع خدمة، وصاحب الجيم بيوقف عرضه لوحده من غير ما يتحذف.'));

    if (!offersRow) {
      offCard.appendChild(el('p', 'muted',
        'مفيش صف «offers» في مفاتيح الأنواع على السيرفر دلوقتي، فمفيش مفتاح عام للعروض نعرضه. ' +
        'قفل العروض حالياً بيحصل بنوع الخدمة اللي العرض مربوط بيها بس.'));
    } else {
      var offOn = offersRow.enabled !== false;
      var offActs = [];
      if (IS_MAIN === true) {
        offActs.push(btn(offOn ? 'إيقاف كل العروض' : 'تفعيل العروض', offOn ? 'no' : 'primary', async function () {
          var res = await sb.from('service_switches')
            .update({ enabled: !offOn, updated_at: new Date().toISOString() })
            .eq('kind', 'offers').select();
          if (res.error) { toast('السيرفر رفض: ' + res.error.message, true); return; }
          if (!res.data || !res.data.length) { toast('السيرفر ما حفظش التغيير.', true); return; }
          toast('السيرفر خزّن: ' + (res.data[0].enabled ? 'العروض مفتوحة' : 'العروض مقفولة'));
          go('switches');
        }));
      }
      offCard.appendChild(item(
        (offersRow.label || 'العروض') + ' — ' + (offOn ? 'مفتوح' : 'مقفول'),
        'مفتاح الدعم: offers — المفتاح ده بيقفل إنشاء أي عرض جديد، والحجز بعرض، وقراءة العروض للمتدرب\n' +
          (liveOffers.length
            ? 'هيأثر على ' + liveOffers.length + ' عرض منشور في ' + liveGymCount + ' جيم'
            : 'مفيش عروض منشورة دلوقتي (0 عرض)، فالقفل مش هيأثر على حاجة قايمة'),
        { text: offOn ? 'مفتوح' : 'مقفول', cls: offOn ? 'ok' : 'no' },
        offActs));
      if (IS_MAIN !== true) offCard.appendChild(el('p', 'muted', 'التعديل للأدمن العام بس — الصف فوق للعرض.'));

      offCard.appendChild(el('p', 'muted',
        'الترتيب اللي بيتنفذ بيه: أولاً مفتاح العروض العام، بعده مفتاح نوع الخدمة، وأخيراً إيقاف صاحب الجيم لعرضه. ' +
        'يعني لو المفتاح العام مقفول، صاحب الجيم بيشوف «العروض مقفولة حاليًا من إدارة GODGY» مهما كانت حالته.'));
      offCard.appendChild(el('p', 'muted',
        'التلات مستويات: (١) المفتاح العام ده بيقفل كل عرض في كل جيم. (٢) مفتاح نوع الخدمة بيقفل العروض اللي على الخدمات من النوع ده. ' +
        '(٣) إيقاف صاحب الجيم بيوقف عرضه هو بس من غير ما يتحذف.'));
    }
    v.appendChild(offCard);
  }

  /* ---------- نسبة كل نوع خدمة (شاشة العمولة) ----------
     القرار: نسبة النوع هي اللي بتتحسب فعلاً على أي عملية (service_commissions)،
     والنسبة العامة (commission_settings) احتياطية للنوع اللي مالوش نسبة لوحده.
     القواعد: كل نوع بيوريه النسبة الفعلية اللي الحجز بيستخدمها؛ النسبة العامة
     بتتعرض لوحدها ومكتوب عليها إنها احتياطية؛ ومفيش خانتين بيتعدلوا ويختلفوا في
     صمت — لو الأدمن غيّر العامة، الشاشة بتقول كام نوع مش هيتأثر. كل حفظ بيتقرا
     تاني من السيرفر، والرفض بيظهر بدل ما نقول «اتحفظ».
     الشغل كله في دالة واحدة عشان لو الموديل اتغير لحاجة تانية يتشال لوحده. */
  window.godgyCommissionRates = async function (settings) {
    var el = window.el, btn = window.btn, item = window.item, toast = window.toast;
    await resolveRole();

    var swRowsForRates = await readSwitchRows();
    var sw = { data: swRowsForRates.filter(function (r) { return kindCategory(r) === 'service'; }) };
    var cm = await sb.from('service_commissions').select('kind,percent');
    if (cm.error) throw cm.error;
    var gs = await sb.from('commission_settings').select('percent').limit(1);
    var globalPct = (gs.data && gs.data.length) ? Number(gs.data[0].percent)
      : (settings && settings.percent != null ? Number(settings.percent) : null);
    var own = {};
    (cm.data || []).forEach(function (x) { own[x.kind] = Number(x.percent); });
    var kinds = sw.data || [];
    var ownCount = kinds.filter(function (r) { return own[r.kind] != null; }).length;
    var pctText = function (x) {
      if (x == null || !isFinite(Number(x))) return '—';
      var t = Number(x).toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
      return t + '%';
    };
    var frag = document.createDocumentFragment();

    var card = el('div', 'card');
    card.appendChild(el('h2', null, 'نسب ' + kinds.length + ' نوع خدمة'));
    card.appendChild(el('p', 'muted', 'دي النسبة اللي بتتحسب فعلاً على أي حجز أو اشتراك أو تجميد أو إعادة بيع من النوع ده. بتتخصم من محفظة صاحب الجيم، مش من المتدرب.'));
    card.appendChild(el('p', 'muted', 'أي نوع جديد بيظهر هنا فوراً بالنسبة العامة، وتقدر تحدد له نسبة لوحده وقت ما تحب.'));
    if (IS_MAIN !== true) {
      card.appendChild(el('p', 'muted', 'التعديل للأدمن العام بس. الأرقام تحت للعرض.'));
    }
    var list = el('div', 'list');
    kinds.forEach(function (r) {
      var hasOwn = own[r.kind] != null;
      var effective = hasOwn ? own[r.kind] : globalPct;
      // السبب الأول والنسبة بعده: السطر القديم كان بيقول «النسبة الحالية 2% —
      // مالهاش نسبة لوحدها»، اللي بيبان كإنه بيناقض نفسه.
      var sub = hasOwn
        ? 'ليها نسبة لوحدها: ' + pctText(effective)
        : 'مالهاش نسبة لوحدها، واخدة النسبة العامة ' + pctText(effective);
      var acts = [];
      if (IS_MAIN === true) {
        // زرار واحد في الصف. الضغط عليه بيفتح السالب والموجب والخانة والحفظ
        // في الصف ده بس، وبعد الحفظ الصف بيرجع لنسبة مكتوبة من غير أي خانة.
        var editBtn = btn('تعديل', '', function () {
          var bar = editBtn.parentNode;
          if (!bar) return;
          bar.innerHTML = '';
          var val = (effective == null || !isFinite(Number(effective))) ? 0 : Number(effective);
          var field = document.createElement('input');
          field.type = 'number';
          field.inputMode = 'decimal';
          field.min = '0';
          field.max = '100';
          field.step = '0.5';
          field.style.width = '88px';
          field.value = String(val);
          field.oninput = function () {
            var n = Number(field.value);
            if (isFinite(n)) val = n;
          };
          var minus = btn('−', '', function () {
            val = Math.max(0, Math.round((val - 0.5) * 100) / 100);
            field.value = String(val);
          });
          var plus = btn('+', '', function () {
            val = Math.min(100, Math.round((val + 0.5) * 100) / 100);
            field.value = String(val);
          });
          var save = btn('حفظ', 'ok', async function () {
            var raw = String(field.value == null ? '' : field.value).trim();
            if (raw === '') { toast('اكتب النسبة الأول.', true); return; }
            var want = Number(raw);
            if (!isFinite(want)) { toast('النسبة لازم تكون رقم.', true); return; }
            if (want < 0) { toast('النسبة ما ينفعش تكون أقل من صفر.', true); return; }
            if (want > 100) { toast('النسبة لازم تكون بين 0 و 100.', true); return; }
            want = Math.round(want * 100) / 100;
            var res = await sb.from('service_commissions')
              .upsert({ kind: r.kind, percent: want, updated_at: new Date().toISOString() }, { onConflict: 'kind' })
              .select();
            if (res.error) { toast('السيرفر رفض: ' + res.error.message, true); return; }
            if (!res.data || !res.data.length) { toast('السيرفر رفض الحفظ — التعديل للأدمن العام بس.', true); return; }
            var saved = Number(res.data[0].percent);
            if (!isFinite(saved) || Math.abs(saved - want) > 0.001) {
              toast('السيرفر حفظ رقم مختلف: ' + pctText(saved), true);
              return;
            }
            toast('اتحفظت ' + pctText(saved) + ' على ' + r.label + ' — دي النسبة اللي هتتحسب.');
            go('commission');
          });
          var cancel = btn('إلغاء', '', function () { go('commission'); });
          bar.appendChild(minus);
          bar.appendChild(field);
          bar.appendChild(plus);
          bar.appendChild(save);
          bar.appendChild(cancel);
        });
        acts.push(editBtn);
      }
      list.appendChild(item(r.label, sub, null, acts));
    });
    if (!kinds.length) list.appendChild(el('p', 'muted', 'مفيش أنواع لسه.'));
    card.appendChild(list);
    frag.appendChild(card);

    var fb = el('div', 'card');
    fb.style.maxWidth = '560px';
    fb.appendChild(el('h2', null, 'النسبة العامة (احتياطية)'));
    fb.appendChild(el('p', 'muted', 'بتتحسب بس للنوع اللي مالوش نسبة لوحده. النسبة العامة دلوقتي ' + pctText(globalPct) + '.'));
    fb.appendChild(el('p', 'muted', ownCount + ' نوع من ' + kinds.length + ' ليه نسبة لوحده — تغيير الرقم ده مش بيأثر عليهم.'));
    if (IS_MAIN === true) {
      var gin = document.createElement('input');
      gin.type = 'number';
      gin.min = '0';
      gin.max = '100';
      gin.step = '0.01';
      gin.style.width = '110px';
      gin.value = globalPct == null ? '' : String(globalPct);
      fb.appendChild(gin);
      fb.appendChild(btn('حفظ النسبة العامة', 'primary', async function () {
        var val = Number(String(gin.value == null ? '' : gin.value).trim());
        if (!isFinite(val) || val < 0 || val > 100) { toast('النسبة لازم تكون رقم بين 0 و 100.', true); return; }
        var res = await sb.from('commission_settings').upsert({ id: true, percent: val, updated_at: new Date().toISOString() });
        if (res.error) { toast('السيرفر رفض: ' + res.error.message, true); return; }
        var rb = await sb.from('commission_settings').select('percent').limit(1);
        var saved = (rb.data && rb.data.length) ? Number(rb.data[0].percent) : null;
        if (saved == null || Math.abs(saved - val) > 0.001) { toast('السيرفر ما حفظش النسبة العامة.', true); return; }
        toast('النسبة العامة بقت ' + pctText(saved) + ' — ' + ownCount + ' نوع ليه نسبة لوحده مش هيتأثر.');
        go('commission');
      }));
    }
    frag.appendChild(fb);
    return frag;
  };

  // ===== فلوس التجميد وإعادة البيع: أربعة أرقام في مكان واحد =====
  // كل رقم بيتحفظ لوحده، وكل حفظ بيقرا اللي الخادم حفظه فعلاً وبيقول الرقم
  // اللي رجع. السطر اللي تحت كل رقم بيتحسب من القيم اللي في الخانات دلوقتي،
  // بنفس تقريب الخادم (نص بعيد عن الصفر)، ومش بيتحفظ — مثال بس.
  window.godgyMoneySettings = async function () {
    var el = window.el, btn = window.btn, toast = window.toast;
    await resolveRole();

    var rows = [
      { key: 'freeze_day_percent', label: 'نسبة سعر التجميد من سعر اليوم',
        hint: 'سعر يوم التجميد = (سعر الاشتراك ÷ أيام الاشتراك) × النسبة دي. 30 يعني 30%.' },
      { key: 'freeze_app_percent', label: 'نسبة التطبيق في التجميد',
        hint: 'دي الوحيدة اللي بتخرج من محفظة الجيم.' },
      { key: 'resale_buyer_markup_percent', label: 'الزيادة على المشتري في إعادة البيع',
        hint: 'بتتضاف على سعر البيع، والمشتري بيدفعها كاش في الجيم.' },
      { key: 'resale_seller_deduction_percent', label: 'الخصم من البائع في إعادة البيع',
        hint: 'بتتخصم من سعر البيع، والبائع بياخد الباقي كاش.' },
      { key: 'resale_app_percent', label: 'نسبة التطبيق في إعادة البيع',
        hint: 'بتتحسب على سعر البيع نفسه، وبتتخصم من محفظة الجيم وقت التأكيد.' }
    ];

    var sel = rows.map(function (x) { return x.key; }).join(',');
    var read = await sb.from('commission_settings').select(sel).limit(1);
    if (read.error) throw read.error;
    var saved = (read.data && read.data.length) ? read.data[0] : {};
    var cur = {};
    rows.forEach(function (x) {
      cur[x.key] = (saved[x.key] == null) ? null : Number(saved[x.key]);
    });

    var inputs = {};
    var examples = {};
    function pctOf(key) {
      var inp = inputs[key];
      var raw = inp ? String(inp.value == null ? '' : inp.value).trim() : '';
      var n = raw === '' ? NaN : Number(raw);
      if (!isFinite(n)) n = cur[key] == null ? 0 : cur[key];
      return n;
    }
    function money(n) { return n + ' ج.م'; }
    // نفس تقريب الخادم: round على numeric، نص بعيد عن الصفر. الأرقام كلها موجبة هنا.
    function rnd(x) { return Math.round(x); }
    function draw() {
      var fa = pctOf('freeze_app_percent');
      var bm = pctOf('resale_buyer_markup_percent'), sd = pctOf('resale_seller_deduction_percent');
      var ap = pctOf('resale_app_percent');
      var fbase = 60;            // 300 ج.م اشتراك في شهر 30 يوم × 6 أيام تجميد
      var sale = 500;            // مثال إعادة البيع
      var buyer = rnd(sale * (1 + bm / 100));
      var seller = rnd(sale * (1 - sd / 100));
      var appCharge = rnd(sale * ap / 100);
      var holds = buyer - seller;
      function bad(v) { return !isFinite(v) || v < 0 || v > 100; }
      var out = {
        freeze_day_percent: 'مثال: اشتراك 600 ج.م في شهر 30 يوم — سعر اليوم 20 ج.م، ويوم التجميد ' + money(rnd(20 * pctOf('freeze_day_percent') / 100)) + '.',
        freeze_app_percent: 'مثال: اشتراك 300 ج.م في شهر 30 يوم و6 أيام تجميد = 60 ج.م. التطبيق بياخد ' + money(rnd(fbase * fa / 100)) + ' من محفظة الجيم.',
        resale_buyer_markup_percent: 'مثال: بيع بـ 500 ج.م — المشتري بيدفع ' + money(buyer) + '.',
        resale_seller_deduction_percent: 'نفس المثال: البائع بياخد ' + money(seller) + '.',
        resale_app_percent: 'نفس المثال: التطبيق بياخد ' + money(appCharge) + ' من محفظة الجيم؛ الجيم بيمسك ' + money(holds) + ' كاش وبيفضل معاه ' + money(holds - appCharge) + '.'
      };
      var vals = {
        freeze_day_percent: pctOf('freeze_day_percent'),
        freeze_app_percent: fa, resale_buyer_markup_percent: bm,
        resale_seller_deduction_percent: sd, resale_app_percent: ap
      };
      Object.keys(out).forEach(function (k) {
        if (!examples[k]) return;
        examples[k].textContent = bad(vals[k])
          ? 'الرقم لازم بين 0 و 100 — المثال بيتحسب من أرقام صح.'
          : out[k];
      });
    }

    var frag = document.createDocumentFragment();
    var card = el('div', 'card');
    card.appendChild(el('h2', null, 'فلوس التجميد وإعادة البيع — خمسة أرقام'));
    card.appendChild(el('p', 'muted',
      'التجميد: المتدرب بيدفع رسوم التجميد كاش في الجيم، والتطبيق بياخد نسبته من محفظة الجيم. ' +
      'إعادة البيع: المشتري بيدفع سعر البيع + زيادته، والبائع بياخد سعر البيع − خصمه، والجيم بيمسك الفرق كاش، ' +
      'ونسبة التطبيق بتتحسب على سعر البيع وبتتخصم من محفظة الجيم وقت التأكيد. ' +
      'التقريب: مرة واحدة لكل سطر، نص بعيد عن الصفر.'));
    if (IS_MAIN !== true) {
      card.appendChild(el('p', 'muted', 'التعديل للأدمن العام بس. الأرقام تحت للعرض.'));
    }

    var list = el('div', 'list');
    rows.forEach(function (x) {
      var acts = [];
      var ex = el('p', 'muted', '');
      ex.style.margin = '6px 0 0';
      examples[x.key] = ex;
      if (IS_MAIN === true) {
        var wrap = el('div', 'row');
        wrap.style.gap = '6px';
        var inp = document.createElement('input');
        inp.type = 'number';
        inp.min = '0';
        inp.max = '100';
        inp.step = '0.01';
        inp.style.width = '96px';
        inp.value = cur[x.key] == null ? '' : String(cur[x.key]);
        inp.placeholder = '—';
        inp.oninput = draw;
        inputs[x.key] = inp;
        wrap.appendChild(inp);
        wrap.appendChild(btn('حفظ', '', async function () {
          var raw = String(inp.value == null ? '' : inp.value).trim();
          if (raw === '') { toast('اكتب الرقم الأول.', true); return; }
          var val = Number(raw);
          if (!isFinite(val)) { toast('لازم رقم.', true); return; }
          if (val < 0 || val > 100) { toast('لازم بين 0 و 100.', true); return; }
          var upd = {};
          upd[x.key] = val;
          upd.updated_at = new Date().toISOString();
          upd.id = true;
          var res = await sb.from('commission_settings').upsert(upd);
          if (res.error) { toast('السيرفر رفض: ' + res.error.message, true); return; }
          var rb = await sb.from('commission_settings').select(x.key).limit(1);
          if (rb.error) { toast('السيرفر رفض القراءة: ' + rb.error.message, true); return; }
          var got = (rb.data && rb.data.length) ? Number(rb.data[0][x.key]) : null;
          if (got == null || !isFinite(got) || Math.abs(got - val) > 0.001) {
            toast('السيرفر حفظ رقم مختلف: ' + (got == null ? 'مفيش' : got + '%'), true);
            return;
          }
          toast('اتحفظ: ' + x.label + ' = ' + got + '% — وده اللي الخادم بيرجعه دلوقتي.');
          go('commission');
        }));
        acts.push(wrap);
      } else {
        acts.push(el('p', 'muted', cur[x.key] == null ? '—' : cur[x.key] + '%'));
      }
      var it = item(x.label, x.hint, { text: cur[x.key] == null ? '—' : cur[x.key] + '%', cls: 'ok' }, acts);
      if (it && it.appendChild) it.appendChild(ex);
      list.appendChild(it);
    });
    card.appendChild(list);
    frag.appendChild(card);
    draw();
    return frag;
  };

  function hideDeadNav() {
    var navs = document.querySelectorAll('button.nav[data-view]');
    for (var i = 0; i < navs.length; i++) {
      var v = navs[i].getAttribute('data-view');
      if (DEAD_VIEWS.indexOf(v) !== -1 && !navs[i].getAttribute('data-dead')) {
        navs[i].setAttribute('data-dead', '1');
        navs[i].style.display = 'none';
      }
    }
    // مجموعة كل أزرارها مخفية مالهاش لازمة: عنوان فاضي في نص الصفحة بيبان
    // كخطأ. بنخفي المجموعة نفسها، ولو رجع فيها زر ظاهر بترجع تبان.
    var groups = document.querySelectorAll('.navgroup');
    for (var j = 0; j < groups.length; j++) {
      var live = groups[j].querySelectorAll('button.nav:not([data-dead])');
      groups[j].hidden = live.length === 0;
    }
  }

  // صف أخير فيه زرار واحد بس بيبان ناقص. بنخلي الزرار ده ياخد عرض الصف
  // كله، فالشكل يبقى متوازن من غير ما نغيّر أي زرار في أي مجموعة.
  function evenNavRows() {
    var grids = document.querySelectorAll('#tabs .navgrid');
    for (var g = 0; g < grids.length; g++) {
      var grid = grids[g];
      var items = [];
      for (var i = 0; i < grid.children.length; i++) {
        if (getComputedStyle(grid.children[i]).display !== 'none') items.push(grid.children[i]);
      }
      for (var j = 0; j < items.length; j++) items[j].style.gridColumn = '';
      var cols = getComputedStyle(grid).gridTemplateColumns.split(' ').filter(function (x) { return x; }).length;
      if (cols > 1 && items.length % cols === 1) {
        items[items.length - 1].style.gridColumn = '1 / -1';
      }
    }
  }

  function enforce() {
    if (busy) return;
    busy = true;
    try {
      patchGo();
      wireForgot();
      hideDeadNav();
      evenNavRows();
      hideMoneyCards();
      resolveRole(); // لو الحساب اتغير (خروج/دخول) بنقرا الصلاحية من جديد
    } finally { setTimeout(function () { busy = false; }, 0); }
  }

  var resizeT = null;
  function watch() {
    if (window.MutationObserver && document.body) {
      new MutationObserver(enforce).observe(document.body, { childList: true, subtree: true });
    }
    window.addEventListener('resize', function () {
      if (resizeT) clearTimeout(resizeT);
      resizeT = setTimeout(evenNavRows, 120);
    });
    enforce();
    // شبكة أمان: بعض الشاشات بترسم متأخر بعد ما الطلب يرجع
    setInterval(enforce, 1200);
  }

  /* ---------- شيب الهوية: مين داخل ودوره ----------
     مصدرها هو نفسه مصدر الصلاحيات: نفس الجلسة ونفس صف profiles.
     لو الدور مش معروف (مفيش جلسة، أو مفيش صف، أو القراءة فشلت) الشيب بتتفضّى
     وتختفي — سطر فاضي أهون من سطر غلط على شاشة إدارة. */
  function paintWho() {
    var box = document.getElementById('who');
    if (!box) return;
    var name = WHO_NAME ? String(WHO_NAME).trim() : '';
    var role = WHO_ROLE ? String(WHO_ROLE).trim() : '';
    var label = '';
    if (role === 'admin') label = IS_MAIN ? 'أدمن عام' : 'أدمن مساعد';
    else if (role === 'owner') label = 'صاحب جيم';
    else if (role === 'trainee') label = 'متدرب';
    if (!label) { box.textContent = ''; box.classList.add('hidden'); return; }
    box.textContent = name ? name + ' · ' + label : label;
    box.title = box.textContent;
    box.classList.remove('hidden');
  }

  // الأقسام اللي الحساب ده مسموح له بيها، من admin_permissions نفسه.
  // الأدمن العام (main_admin) مش متقيد بحاجة. الأدمن المساعد اللي مش active
  // أو مش مسجل في admin_assistants = ولا قسم.
  async function loadMySections() {
    if (IS_MAIN === true) { MY_SECTIONS = null; SECTIONS_LOADED = true; return; }
    MY_SECTIONS = [];
    try {
      var s = await sb.auth.getSession();
      var uid = s && s.data && s.data.session && s.data.session.user && s.data.session.user.id;
      if (uid) {
        var a = await sb.from('admin_assistants').select('user_id,active').eq('user_id', uid).maybeSingle();
        var active = !!(a && a.data && a.data.active !== false);
        var pr = await sb.from('admin_permissions').select('section,allowed').eq('user_id', uid);
        if (active && !pr.error) {
          MY_SECTIONS = (pr.data || [])
            .filter(function (x) { return x.allowed !== false; })
            .map(function (x) { return String(x.section); });
        }
      }
    } catch (e) { MY_SECTIONS = []; }
    SECTIONS_LOADED = true;
  }

  function sectionAllowed(name) {
    if (IS_MAIN === true) return true;
    var sec = VIEW_SECTION[name];
    if (!sec) return true;                 // زي «كلمة السر»: شاشة الحساب نفسه
    if (!SECTIONS_LOADED) return false;    // لسه بنقرا: مابنفتحش شاشة قبل ما نعرف
    return (MY_SECTIONS || []).indexOf(sec) !== -1;
  }

  // الشاشات اللي مش من أقسامه بتختفي من الشريط نفسه، والمجموعة اللي كلها
  // مخفية بتختفي معاها.
  function applySectionGate() {
    try {
      var navs = document.querySelectorAll('.nav[data-view]');
      Array.prototype.forEach.call(navs, function (b) {
        b.style.display = sectionAllowed(b.dataset.view) ? '' : 'none';
      });
      // الشاشة اللي فتحت مش من أقسامه؟ بنوديه على أول شاشة مسموحة بدل ما
      // يقف على «مش من صلاحياتك» وهو لسه داخل.
      try {
        var active = document.querySelector('.nav[data-view].on, .nav[data-view].active, .nav[data-view][aria-current="page"]');
        if (active && active.style.display === 'none') {
          var first = Array.prototype.find.call(document.querySelectorAll('.nav[data-view]'), function (b) { return b.style.display !== 'none'; });
          if (first) first.click();
        }
      } catch (e) {}
      var groups = document.querySelectorAll('.navgroup');
      Array.prototype.forEach.call(groups, function (g) {
        var any = Array.prototype.some.call(g.querySelectorAll('.nav[data-view]'), function (b) {
          return b.style.display !== 'none';
        });
        g.style.display = any ? '' : 'none';
      });
    } catch (e) {}
  }

  async function resolveRole() {
    try {
      var s = await sb.auth.getSession();
      var user = s && s.data && s.data.session && s.data.session.user;
      var uid = user && user.id;
      if (!uid) { RESOLVED_UID = null; IS_MAIN = null; WHO_NAME = null; WHO_ROLE = null; paintWho(); return; }
      if (uid === RESOLVED_UID) { paintWho(); return; }
      var r = await sb.from('profiles').select('main_admin, role, full_name').eq('id', uid).maybeSingle();
      if (r && r.error) {
        r = await sb.from('profiles').select('main_admin, role, full_name').eq('id', uid).maybeSingle();
      }
      ROLE_READ_FAILED = !!(r && r.error);
      IS_MAIN = !!(r && r.data && r.data.main_admin);
      // الاسم من صف البروفايل، ولو فاضي من بيانات حساب الدخول نفسه (جوجل/إيميل).
      // الاتنين مقروءين من الجلسة — مفيش اسم مكتوب بالإيد هنا.
      var meta = (user && user.user_metadata) || {};
      WHO_NAME = (r && r.data && r.data.full_name) || meta.full_name || meta.name || null;
      WHO_ROLE = (r && r.data && r.data.role) || null;
      paintWho();
      await loadMySections();
      RESOLVED_UID = uid;
      applySectionGate();
      enforce();
    } catch (e) {
      // لو القراءة فشلت، مفيش إخفاء — السيرفر لسه بيرفض الحفظ — والشيب بتفضل فاضية
      WHO_NAME = null; WHO_ROLE = null; paintWho();
    }
  }


  // شاشة المخالفات: كل مخالفة بدليلها، والإجراء للمدير الأساسي بس.
  // المساعد بيشوف ومش بيقدر يلغي ولا يفتح — والسيرفر كمان بيرفضه.
  /* ---------- رأس شاشة المخالفات ----------
     الشرح والأرقام و«مابقتش بتتنفذ» والرسالة المطوية. منفصلة عن باقي الشاشة
     عشان تتشاف لوحدها (ومعاها بيانات الإعدادات بس)، وعشان الشاشة تفضل
     تبنى من نفس الكود بالظبط. */
  function violationsHeader(s, isMain) {
    var el = window.el, btn = window.btn;
    var host = el('div');
    host.setAttribute('data-violations-header', '1');

    // ١) الشرح في تلات نقط: إيه المخالفة، مين بيسجلها، وبعدها إيه.
    var intro = el('div');
    intro.style.display = 'grid';
    intro.style.gap = '6px';
    intro.style.margin = '0 0 14px';
    [
      'المخالفة: المتدرب يبقى جوه نطاق الجيم في ميعاده، والحجز لسه مش متأكد.',
      'اللي بيسجلها: الإدارة. القراية بتظهر في «تنبيهات الحضور»، والمدير يقرر: تجاهل، اتواصل، أو سجّل مخالفة.',
      'اللي بيحصل بعدها: مفيش تحذير ولا وقف ولا قفل تلقائي، ومفيش غرامة مالية.',
    ].forEach(function (line) {
      var row = el('div');
      row.style.display = 'flex';
      row.style.gap = '8px';
      var dot = el('span', null, '•');
      dot.style.color = 'var(--accent)';
      dot.style.fontWeight = '900';
      row.appendChild(dot);
      row.appendChild(el('span', 'muted', line));
      intro.appendChild(row);
    });
    host.appendChild(intro);

    // ٢) الأرقام اللي بتتقرا فعلًا: كل رقم في سطر لوحده.
    var nums = el('div');
    nums.style.margin = '0 0 12px';
    function numRow(label, value) {
      var r = el('div');
      r.style.display = 'flex';
      r.style.justifyContent = 'space-between';
      r.style.alignItems = 'baseline';
      r.style.gap = '12px';
      r.style.padding = '8px 0';
      r.style.borderTop = '1px solid var(--border)';
      r.appendChild(el('span', 'muted', label));
      var v = el('span', null, value);
      v.style.fontWeight = '900';
      v.style.whiteSpace = 'nowrap';
      r.appendChild(v);
      return r;
    }
    var m = function (v) { return v == null ? '—' : v; };
    nums.appendChild(numRow('النطاق', m(s.radius_m) + ' متر'));
    nums.appendChild(numRow('دقة القراءة', m(s.accuracy_max_m) + ' متر'));
    nums.appendChild(numRow('النافذة', m(s.window_minutes) + ' دقيقة قبل وبعد الميعاد'));
    nums.appendChild(numRow('التنبيه بيتكتب', 'بعد ' + m(s.sweep_delay_minutes) + ' دقيقة من نهاية الميعاد'));
    host.appendChild(nums);

    // ٣) أهم سطر في الشاشة، في صندوق لوحده: الأرقام متسجلة ومش شغالة.
    var warn = el('div');
    warn.style.margin = '0 0 12px';
    warn.style.padding = '12px 14px';
    warn.style.borderRadius = '14px';
    warn.style.border = '1px solid var(--warn)';
    warn.style.background = 'var(--warn-soft)';
    var warnLine = el('div', null, 'الأرقام دي متسجلة بس مابقتش بتتنفذ — مفيش وقف ولا قفل تلقائي لأي جيم.');
    warnLine.style.fontWeight = '900';
    warnLine.style.color = 'var(--warn)';
    warn.appendChild(warnLine);
    warn.appendChild(el('div', 'muted',
      'الوقف التلقائي بعد ' + m(s.suspend_after) + ' مخالفة، والقفل التلقائي بعد ' +
      m(s.close_after) + '، خلال ' + m(s.window_days) + ' يوم.'));
    host.appendChild(warn);

    // ٤) قالب الرسالة والمكانات: مقفولين افتراضيًا ورا زرار.
    var msg = el('div');
    msg.setAttribute('data-violations-message', '1');
    msg.className = 'hidden';

    // المكانات بتتحط جوه bdi: من غيرها الأقواس في نص عربي بتتقلب وتطلع «gym}».
    function withPlaceholders(text) {
      var frag = document.createDocumentFragment();
      String(text).split(/(\{[a-z_]+\})/gi).forEach(function (part) {
        if (!part) return;
        if (/^\{[a-z_]+\}$/i.test(part)) {
          var b = document.createElement('bdi');
          b.textContent = part;
          b.style.fontWeight = '900';
          b.style.color = 'var(--accent)';
          frag.appendChild(b);
        } else {
          frag.appendChild(document.createTextNode(part));
        }
      });
      return frag;
    }
    var tplLine = el('p', 'muted');
    tplLine.appendChild(document.createTextNode('نص رسالة صاحب الجيم (قالب): '));
    tplLine.appendChild(withPlaceholders(s.owner_message_template || '—'));
    msg.appendChild(tplLine);
    if (s.owner_message_template) {
      var legLine = el('p', 'muted');
      legLine.appendChild(document.createTextNode('الأقواس دي بتتملى لوحدها وقت تسجيل المخالفة: '));
      legLine.appendChild(withPlaceholders('{gym}'));
      legLine.appendChild(document.createTextNode(' = اسم الجيم، '));
      legLine.appendChild(withPlaceholders('{date}'));
      legLine.appendChild(document.createTextNode(' = تاريخ قراءة الموقع، '));
      legLine.appendChild(withPlaceholders('{time}'));
      legLine.appendChild(document.createTextNode(' = وقت القراءة، '));
      legLine.appendChild(withPlaceholders('{booking}'));
      legLine.appendChild(document.createTextNode(' = كود الحجز، '));
      legLine.appendChild(withPlaceholders('{count}'));
      legLine.appendChild(document.createTextNode(' = رقم المخالفة في نافذة الأيام.'));
      msg.appendChild(legLine);
    }
    var toggle = btn('اعرض الرسالة', '', function () {
      var open = msg.classList.toggle('hidden') === false;
      toggle.textContent = open ? 'اخفي الرسالة' : 'اعرض الرسالة';
    });
    toggle.style.marginTop = '2px';
    host.appendChild(toggle);
    host.appendChild(msg);
    return host;
  }
  window.godgyViolationsHeader = violationsHeader;

  window.godgyViolations = async function () {
    var el = window.el, btn = window.btn, toast = window.toast;
    await resolveRole();

    var card = el('div', 'card');
    card.style.maxWidth = '900px';
    card.style.marginInline = 'auto';
    card.appendChild(el('h2', null, 'المخالفات'));
    if (IS_MAIN !== true) {
      card.appendChild(el('p', 'muted', 'انت داخل كأدمن مساعد: بتشوف المخالفات، والإلغاء والفتح والتصفير للمدير العام بس.'));
    }

    var st = await sb.from('violation_settings').select('*').maybeSingle();
    if (st.error) {
      card.appendChild(el('p', 'err', 'إعدادات المخالفات مش متاحة: ' + (st.error.message || '')));
      return card;
    }
    var s = st.data || {};
    // الرأس (الشرح + الأرقام + صندوق «مابقتش بتتنفذ» + الرسالة المطوية) في
    // دالة لوحدها: الشاشة كلها بتتبني منها، وتقدر تتشاف لوحدها من غير
    // بيانات المخالفات نفسها.
    card.appendChild(violationsHeader(s, IS_MAIN === true));

    var msgBox = card.querySelector('[data-violations-message]');
    if (!msgBox) { msgBox = el('div'); card.appendChild(msgBox); }

    var vres = await sb.from('violations')
      .select('id,gym_id,booking_id,reading_at,distance_m,count_at_time,action_taken,status,owner_message,cancel_reason,cancelled_at,created_at')
      .order('created_at', { ascending: false }).limit(200);
    if (vres.error) {
      card.appendChild(el('p', 'err', 'قراءة المخالفات فشلت: ' + (vres.error.message || '')));
      return card;
    }
    var list = vres.data || [];
    // مثال حقيقي بدل ما المدير يتخيل: آخر مخالفة ليها رسالة متسجلة بالسيرفر.
    var sample = list.filter(function (v) { return v.owner_message; })[0];
    msgBox.appendChild(el('p', 'muted', sample
      ? 'آخر رسالة فعلية اتبعتت لصاحب جيم: ' + sample.owner_message
      : 'لسه مفيش مخالفة اتسجلت، فمفيش رسالة متملية تتبص عليها — القالب فوق هو اللي هيتبعت.'));
    var gres = await sb.from('gyms').select('id,name,bookings_blocked,closed_by_violations');
    var gyms = {};
    (gres.data || []).forEach(function (g) { gyms[g.id] = g; });

    function when(v) { return v ? new Date(v).toLocaleString('ar-EG') : '—'; }
    function actionAr(a) {
      return a === 'closed' ? 'قفل الحساب' : a === 'suspended' ? 'وقف الحجز' : a === 'warning' ? 'تحذير' : '—';
    }

    card.appendChild(el('h3', null, 'المخالفات المسجلة (' + list.length + ')'));
    if (!list.length) {
      card.appendChild(el('p', 'muted', 'مفيش مخالفات مسجلة.'));
    }

    list.forEach(function (v) {
      var g = gyms[v.gym_id] || {};
      var row = el('div');
      row.style.borderTop = '1px solid #eee';
      row.style.padding = '8px 0';
      row.appendChild(el('div', null,
        (g.name || 'جيم مش معروف') + ' • ' + actionAr(v.action_taken) +
        ' • المخالفة رقم ' + (v.count_at_time == null ? '—' : v.count_at_time) +
        (v.status === 'cancelled' ? ' • ملغية' : '')));
      row.appendChild(el('div', 'muted',
        'قراءة الموقع ' + when(v.reading_at) + ' • المسافة ' +
        (v.distance_m == null ? '—' : Math.round(Number(v.distance_m)) + ' متر') +
        ' • الحجز ' + (v.booking_id || '—')));
      row.appendChild(el('div', 'muted', 'الرسالة اللي اتبعتت: ' + (v.owner_message || '—')));
      if (v.status === 'cancelled') {
        row.appendChild(el('div', 'muted', 'اتلغت بسبب: ' + (v.cancel_reason || '—') + ' • ' + when(v.cancelled_at)));
      } else if (IS_MAIN === true) {
        var why = document.createElement('input');
        why.placeholder = 'سبب الإلغاء (إلزامي)';
        why.style.marginLeft = '6px';
        var b = btn('إلغاء المخالفة', '', async function () {
          var reason = String(why.value || '').trim();
          if (!reason) { toast('اكتب سبب الإلغاء'); return; }
          var r = await sb.rpc('godgy_violation_cancel', { p_violation_id: v.id, p_reason: reason });
          if (r.error) { toast('السيرفر رفض: ' + r.error.message); return; }
          toast('اتلغت المخالفة، والسبب اتسجل');
          var host = card.parentNode; card.remove();
          if (host) host.appendChild(await window.godgyViolations());
        });
        row.appendChild(why);
        row.appendChild(b);
      }
      card.appendChild(row);
    });

    // حالة الجيمات: مين موقوف ومين مقفول، والفتح والتصفير للمدير العام بس
    var affected = Object.keys(gyms).map(function (k) { return gyms[k]; })
      .filter(function (g) { return g.bookings_blocked || g.closed_by_violations; });
    card.appendChild(el('h3', null, 'جيمات موقوفة أو مقفولة (' + affected.length + ')'));
    if (!affected.length) {
      card.appendChild(el('p', 'muted', 'مفيش جيم موقوف دلوقتي.'));
    }
    affected.forEach(function (g) {
      var row = el('div');
      row.style.borderTop = '1px solid #eee';
      row.style.padding = '8px 0';
      row.appendChild(el('div', null, g.name + ' • ' +
        (g.closed_by_violations ? 'مقفول بسبب المخالفات' : 'موقوف عن الحجز الجديد')));
      if (IS_MAIN === true) {
        var why = document.createElement('input');
        why.placeholder = 'سبب الفتح';
        why.style.marginLeft = '6px';
        var open = btn('فتح الجيم', '', async function () {
          var reason = String(why.value || '').trim();
          if (!reason) { toast('اكتب سبب الفتح'); return; }
          var r = await sb.rpc('godgy_gym_reopen', { p_gym_id: g.id, p_reason: reason });
          if (r.error) { toast('السيرفر رفض: ' + r.error.message); return; }
          toast('اتفتح الجيم');
          var host = card.parentNode; card.remove();
          if (host) host.appendChild(await window.godgyViolations());
        });
        var reset = btn('تصفير العداد', '', async function () {
          var reason = String(why.value || '').trim();
          if (!reason) { toast('اكتب سبب التصفير'); return; }
          var r = await sb.rpc('godgy_gym_reset_counter', { p_gym_id: g.id, p_reason: reason });
          if (r.error) { toast('السيرفر رفض: ' + r.error.message); return; }
          toast('اتصفّر العداد');
        });
        row.appendChild(why);
        row.appendChild(open);
        row.appendChild(reset);
      }
      card.appendChild(row);
    });

    return card;
  };

  /* ---------- الفترات: أسماء تقسيمات اليوم اللي بتظهر في التطبيق ----------
     جدول period_labels بيتضاف على السيرفر. لحد ما يوصل:
     - لو القراءة رجعت بخطأ، بنقولها صريحة: مش قادرين نقرا (ومش «مفيش فترات»)،
       وبنفرّق بين «الجدول لسه مش موجود» وباقي الأخطاء، وبنعرض زرار محاولة تانية.
     - لو الجدول موجود ورجع صفر صفوف، بنقول إنه موجود وفاضي.
     كل كتابة بتتقري تاني من السيرفر قبل ما نقول إنها اتخفظت. */
  function periodTableMissing(err) {
    var txt = String((err && (err.message || err.details || err.hint)) || '') + ' ' +
      String((err && err.code) || '');
    return /does not exist|schema cache|relation|42P01|PGRST20|could not find the table/i.test(txt);
  }

  async function readPeriodRows() {
    var r = await sb.from('period_labels').select('id,label,name_en,position,active').order('position');
    if (!r.error) return { rows: r.data || [], err: null, missing: false };
    // عمود الاسم الإنجليزي لسه مش على السيرفر؟ بنقرا من غيره بدل ما الشاشة تقع.
    var r2 = await sb.from('period_labels').select('id,label,position,active').order('position');
    if (r2.error) return { rows: null, err: r.error, missing: periodTableMissing(r.error) };
    return { rows: r2.data || [], err: null, missing: false };
  }

  /* ---------- الخدمات: الأدمن بيعملها، صاحب الجيم بيظبطها ----------
     كل خدمة نوعها واحد من اتنين: حجز أو اشتراك. ده أول سؤال، وكل نوع ليه
     فورم بتاعه. صاحب الجيم بيكمّل المواعيد والأسعار من التطبيق، والخدمة ما
     بتوصلش للمتدرب قبل ما يكمّلها (published بيفضل false). */
  async function servicesView() {
    var v = document.getElementById('view');
    var el = window.el, btn = window.btn, item = window.item, toast = window.toast;
    await resolveRole();

    v.appendChild(el('h2', null, 'الخدمات'));
    v.appendChild(el('p', 'muted',
      'من هنا بتضيف الخدمة اللي بتظهر لصاحب الجيم: اسمها ونوعها. ' +
      'صاحب الجيم بيظبط بعدها المواعيد والأسعار والأيام، ' +
      'والخدمة ما بتظهرش للمتدرب قبل ما يظبطها.'));

    var gymRows = null;
    try {
      gymRows = await q('gyms', function (r) { return r.select('id,name').order('name').limit(500); });
    } catch (e) {
      var errCard = el('div', 'card');
      errCard.appendChild(el('h2', null, 'مش قادرين نقرا الجيمات'));
      errCard.appendChild(el('p', 'muted', String((e && e.message) || e)));
      errCard.appendChild(btn('حاول تاني', '', function () { go('services'); }));
      v.appendChild(errCard);
      return;
    }


    if (!(gymRows || []).length) {
      v.appendChild(el('p', 'muted', 'مفيش جيمات لسه — الخدمة بتتضاف لجيم معيّن.'));
      return;
    }

    function formCard(mode) {
      var isSub = mode === 'subscription';
      var card = el('div', 'card');
      card.appendChild(el('h2', null, isSub ? 'أضف خدمة اشتراك' : 'أضف خدمة حجز'));
      card.appendChild(el('p', 'muted', isSub
        ? 'خدمة بتتباع مدة: صاحب الجيم بيحدد سعرها، والمتدرب بيستلم كود اشتراك. مالهاش مواعيد تتحدد للحجز.'
        : 'خدمة بتتحجز ميعاد: صاحب الجيم بيحدد الفترات والمواعيد والأسعار والأيام.'));

      card.appendChild(el('label', null, 'الجيم'));
      var gymSel = document.createElement('select');
      (gymRows || []).forEach(function (g) {
        var o = document.createElement('option');
        o.value = g.id;
        o.textContent = g.name || '(بدون اسم)';
        gymSel.appendChild(o);
      });
      card.appendChild(gymSel);

      card.appendChild(el('label', null, 'اسم الخدمة'));
      var nameIn = document.createElement('input');
      nameIn.type = 'text';
      nameIn.placeholder = isSub ? 'مثال: اشتراك شهر' : 'مثال: وجع دماغ';
      card.appendChild(nameIn);

      card.appendChild(el('p', 'muted',
        'كل نوع خدمة ليه مفتاح في «مفاتيح الخدمات»، وأي خدمة بتتعمل بتاخد مفتاح نوعها.'));

      var daysIn = null;
      if (isSub) {
        card.appendChild(el('label', null, 'مدة الاشتراك بالأيام'));
        daysIn = document.createElement('input');
        daysIn.type = 'number';
        daysIn.min = '1';
        daysIn.value = '30';
        daysIn.placeholder = '30';
        card.appendChild(daysIn);
      }

      var out = el('p', 'muted', '');
      out.style.margin = '8px 0 0';

      if (IS_MAIN !== true) {
        card.appendChild(el('p', 'muted', 'الإضافة للأدمن العام بس.'));
        return card;
      }

      card.appendChild(btn(isSub ? 'أنشئ خدمة الاشتراك' : 'أنشئ خدمة الحجز', 'primary', async function () {
        var name = String(nameIn.value || '').trim();
        if (!name) { toast('اكتب اسم الخدمة.', true); return; }
        var args = { p_gym: gymSel.value, p_name: name, p_mode: mode };
        if (isSub) {
          var d = parseInt(String(daysIn.value || ''), 10);
          if (!(d > 0)) { toast('حدد مدة الاشتراك بالأيام.', true); return; }
          args.p_days = d;
        }
        var res = await sb.rpc('admin_create_service', args);
        if (res.error) { toast('السيرفر رفض الإنشاء: ' + res.error.message, true); return; }
        var row = res.data || {};
        if (!row.service_id) {
          toast('السيرفر ما رجّعش رقم الخدمة — الإنشاء مش مؤكد.', true);
          return;
        }
        var back = await sb.from('services').select('id,name,mode,kind,published,periods_configured').eq('id', row.service_id);
        if (back.error || !back.data || !back.data.length) {
          toast('الخدمة اتعملت بس مش ظاهرة في القراءة التانية — راجعها قبل ما تعتمد.', true);
          return;
        }
        var srow = back.data[0];
        out.textContent = 'اتعملت: ' + srow.name + ' — ' + (srow.mode === 'subscription' ? 'اشتراك' : 'حجز') +
          ' • ' + (srow.published ? 'ظاهرة' : 'مستنية صاحب الجيم يظبطها') + ' • ' + srow.id;
        toast('اتعملت الخدمة: ' + srow.name);
        nameIn.value = '';
      }));
      card.appendChild(out);
      return card;
    }

    v.appendChild(formCard('booking'));
    v.appendChild(formCard('subscription'));

    /* الخدمات اللي اتعملت: حالتها، وهل وصلت للمتدرب */
    var listCard = el('div', 'card');
    var services = [];
    try {
      services = await q('services', function (r) {
        return r.select('id,gym_id,name,mode,kind,published,periods_configured,active')
          .order('name').limit(60);
      });
    } catch (e) {
      services = null;
    }
    if (services === null) {
      listCard.appendChild(el('h2', null, 'آخر الخدمات'));
      listCard.appendChild(el('p', 'muted', 'مقدرناش نقرا الخدمات دلوقتي — جرّب تحديث الشاشة.'));
      v.appendChild(listCard);
      return;
    }
    var gymName = {};
    (gymRows || []).forEach(function (g) { gymName[g.id] = g.name || '(بدون اسم)'; });
    listCard.appendChild(el('h2', null, 'آخر الخدمات — ' + services.length));
    if (!services.length) {
      listCard.appendChild(el('p', 'muted', 'مفيش خدمات لسه.'));
    }
    var list = el('div', 'list');
    services.forEach(function (s) {
      var state = s.published ? 'ظاهرة للمتدربين' : (s.periods_configured ? 'مظبوطة ومستنية النشر' : 'مستنية صاحب الجيم يظبطها');
      list.appendChild(item(
        (s.name || '(بدون اسم)') + ' — ' + (gymName[s.gym_id] || ''),
        (s.mode === 'subscription' ? 'اشتراك' : 'حجز') + ' • ' + state,
        { text: s.published ? 'ظاهرة' : 'مخفية', cls: s.published ? 'ok' : 'wait' },
        []));
    });
    listCard.appendChild(list);
    listCard.appendChild(el('p', 'muted',
      'الخدمة ما بتظهرش للمتدرب غير لما صاحب الجيم يظبط فتراتها وأسعارها. ' +
      'صاحب الجيم ما بيعملش خدمات بنفسه دلوقتي — لو عايز تفتحها له، ده مفتاح في السيرفر (owner_service_create) لسه مقفول.'));
    v.appendChild(listCard);
  }

  async function periodsView() {
    var v = document.getElementById('view');
    var el = window.el, btn = window.btn, item = window.item, toast = window.toast;
    await resolveRole();

    v.appendChild(el('h2', null, 'الفترات'));
    v.appendChild(el('p', 'muted',
      'الفترة هي تقسيم اليوم اللي صاحب الجيم بيحط عليه سعر ومواعيد: نشاط، مزاج، حماس، أي وقت. ' +
      'الاسم اللي بيتضاف هنا بيظهر لصاحب الجيم كاسم فترة جوه الخدمة، مش كخدمة. ' +
      'الخدمات نفسها بتتضاف من «الخدمات» في الشريط: اسم الخدمة ونوعها حجز ولا اشتراك.'));

    var read = await readPeriodRows();

    if (read.rows === null) {
      var errCard = el('div', 'card');
      errCard.appendChild(el('h2', null, 'مش قادرين نقرا الفترات'));
      errCard.appendChild(el('p', 'muted', read.missing
        ? 'مكان تخزين الفترات لسه مش موجود على السيرفر، فالقراءة رجعت بخطأ. ده مش إن مفيش فترات — ده إنه لسه بيتعمل. أول ما يوصل، القايمة هتظهر هنا.'
        : 'السيرفر رفض القراءة: ' + String((read.err && read.err.message) || 'خطأ مش معروف') + '. القايمة مش معروضة، وده مش إن مفيش فترات.'));
      errCard.appendChild(btn('حاول تاني', '', function () { go('periods'); }));
      v.appendChild(errCard);
      return;
    }

    var rows = read.rows.slice().sort(function (a, b) {
      return (Number(a.position) || 0) - (Number(b.position) || 0);
    });

    /* ── إضافة فترة ── */
    var addCard = el('div', 'card');
    addCard.appendChild(el('h2', null, 'أضف فترة'));
    addCard.appendChild(el('p', 'muted',
      'اسم الفترة اللي بتضيفه هنا هو اللي هيظهر لصاحب الجيم كاسم تقسيمة جوه الخدمة، بيحط عليها سعر ومواعيد. ' +
      'ده مش اسم خدمة — الخدمة بتتضاف من شاشة «الخدمات».'));
    addCard.appendChild(el('label', null, 'اسم الفترة'));
    var nameIn = document.createElement('input');
    nameIn.type = 'text';
    nameIn.placeholder = 'مثال: بادل';
    addCard.appendChild(nameIn);

    // الاسم الإنجليزي للفترة: اختياري. فاضي = الوضع الإنجليزي بيعرض العربي.
    addCard.appendChild(el('label', null, 'الاسم الإنجليزي (اختياري)'));
    var nameEnIn = document.createElement('input');
    nameEnIn.type = 'text';
    nameEnIn.dir = 'ltr';
    nameEnIn.placeholder = 'Example: Padel';
    addCard.appendChild(nameEnIn);
    var addOut = el('p', 'muted', '');
    addOut.style.margin = '8px 0 0';
    if (IS_MAIN !== true) {
      addCard.appendChild(el('p', 'muted', 'الإضافة والتعديل للأدمن العام بس.'));
    } else {
      addCard.appendChild(btn('أضف الفترة', 'primary', async function () {
        var label = cleanLabel(nameIn.value);
        if (!label) { toast('اكتب اسم الفترة الأول.', true); return; }
        var dup = null;
        rows.forEach(function (r) { if (cleanLabel(r.label) === label) dup = r; });
        if (dup) { toast('فيه فترة بنفس الاسم بالفعل: ' + dup.label, true); return; }
        var maxPos = 0;
        rows.forEach(function (r) { maxPos = Math.max(maxPos, Number(r.position) || 0); });
        var res = await sb.from('period_labels')
          .insert({ label: label, name_en: cleanLabel(nameEnIn.value) || null, position: maxPos + 1, active: true }).select();
        if (res.error) { toast('السيرفر رفض الإضافة: ' + res.error.message, true); return; }
        if (!res.data || !res.data.length) { toast('السيرفر ما رجّعش صف بعد الإضافة — الإضافة مش مؤكدة.', true); return; }
        var rb = await sb.from('period_labels').select('id,label,name_en,position,active').eq('label', label);
        if (rb.error || !rb.data || !rb.data.length) {
          toast('الفترة مش ظاهرة في القراءة التانية — راجع القايمة قبل ما تعتمد.', true);
          return;
        }
        toast('اتضافت الفترة: ' + label + ' — الترتيب ' + rb.data[0].position);
        go('periods');
      }));
    }
    addCard.appendChild(addOut);
    v.appendChild(addCard);

    /* ── القايمة ── */
    var listCard = el('div', 'card');
    listCard.appendChild(el('h2', null, 'الفترات — ' + rows.length));

    if (!rows.length) {
      listCard.appendChild(el('p', 'muted',
        'الجدول موجود على السيرفر ورجع فاضي — يعني مفيش ولا فترة متسجلة دلوقتي (وده مش خطأ في القراءة). ' +
        'أضف أول فترة من فوق.'));
      v.appendChild(listCard);
      return;
    }

    // ترتيب جديد: بنرقّم من 1 بالترتيب الظاهر، وبنسجل اللي رقمه اتغير بس
    async function applyOrder(ordered) {
      var changed = [];
      ordered.forEach(function (r, i) {
        if (Number(r.position) !== i + 1) changed.push({ id: r.id, want: i + 1, label: r.label });
      });
      if (!changed.length) return { ok: true, n: 0 };
      for (var i = 0; i < changed.length; i++) {
        var up = await sb.from('period_labels')
          .update({ position: changed[i].want }).eq('id', changed[i].id).select();
        if (up.error) return { ok: false, err: up.error.message };
        if (!up.data || !up.data.length) {
          return { ok: false, err: 'السيرفر ما حفظش ترتيب «' + changed[i].label + '»' };
        }
        if (Number(up.data[0].position) !== changed[i].want) {
          return { ok: false, err: 'السيرفر حفظ رقم ترتيب مختلف لـ «' + changed[i].label + '»' };
        }
      }
      var check = await readPeriodRows();
      if (check.rows === null) return { ok: false, err: 'القراءة بعد الحفظ فشلت' };
      var got = check.rows.slice().sort(function (a, b) {
        return (Number(a.position) || 0) - (Number(b.position) || 0);
      }).map(function (r) { return String(r.label); }).join('|');
      var want = ordered.map(function (r) { return String(r.label); }).join('|');
      if (got !== want) return { ok: false, err: 'الترتيب اللي رجع من السيرفر مش زي اللي طلبناه' };
      return { ok: true, n: changed.length };
    }

    var list = el('div', 'list');
    rows.forEach(function (r, idx) {
      var on = r.active !== false;
      var acts = [];
      if (IS_MAIN === true) {
        var wrap = el('div', 'row');
        wrap.style.gap = '6px';
        var rin = document.createElement('input');
        rin.type = 'text';
        rin.value = r.label || '';
        rin.style.width = '150px';
        wrap.appendChild(rin);
        wrap.appendChild(btn('حفظ الاسم', '', async function () {
          var label = cleanLabel(rin.value);
          if (!label) { toast('الاسم ما ينفعش يبقى فاضي.', true); return; }
          if (label === r.label) { toast('الاسم زي ما هو.'); return; }
          var dup = null;
          rows.forEach(function (x) { if (x.id !== r.id && cleanLabel(x.label) === label) dup = x; });
          if (dup) { toast('فيه فترة تانية بنفس الاسم: ' + dup.label, true); return; }
          var up = await sb.from('period_labels').update({ label: label }).eq('id', r.id).select();
          if (up.error) { toast('السيرفر رفض: ' + up.error.message, true); return; }
          if (!up.data || !up.data.length) { toast('السيرفر ما حفظش الاسم.', true); return; }
          if (String(up.data[0].label) !== label) { toast('السيرفر حفظ اسماً مختلفاً: ' + up.data[0].label, true); return; }
          toast('الاسم بقى: ' + label);
          go('periods');
        }));
        acts.push(wrap);

        // الاسم الإنجليزي: فاضي = الوضع الإنجليزي بيرجع للعربي.
        var enWrap = el('div', 'row');
        enWrap.style.gap = '6px';
        var rinEn = document.createElement('input');
        rinEn.type = 'text';
        rinEn.dir = 'ltr';
        rinEn.style.width = '150px';
        rinEn.placeholder = 'English name';
        rinEn.value = r.name_en || '';
        enWrap.appendChild(rinEn);
        enWrap.appendChild(btn('حفظ الإنجليزي', '', async function () {
          var val = cleanLabel(rinEn.value);
          var up = await sb.from('period_labels')
            .update({ name_en: val || null }).eq('id', r.id).select('id,name_en');
          if (up.error) { toast('السيرفر رفض: ' + up.error.message, true); return; }
          if (!up.data || !up.data.length) { toast('السيرفر ما حفظش الاسم الإنجليزي.', true); return; }
          if (String(up.data[0].name_en || '') !== val) {
            toast('السيرفر حفظ قيمة مختلفة: ' + (up.data[0].name_en || '—'), true); return;
          }
          toast('الإنجليزي بقى: ' + (val || '— (هيرجع للعربي)'));
          go('periods');
        }));
        acts.push(enWrap);

        acts.push(btn(on ? 'إخفاء' : 'إظهار', on ? 'no' : 'ok', async function () {
          var up = await sb.from('period_labels').update({ active: !on }).eq('id', r.id).select();
          if (up.error) { toast('السيرفر رفض: ' + up.error.message, true); return; }
          if (!up.data || !up.data.length) { toast('السيرفر ما حفظش التغيير.', true); return; }
          toast((up.data[0].active ? 'بقت ظاهرة: ' : 'اتخفت: ') + r.label);
          go('periods');
        }));

        if (idx > 0) {
          var upBtn = btn('▲', 'arrow', async function () {
            var ordered = rows.slice();
            var tmp = ordered[idx - 1];
            ordered[idx - 1] = ordered[idx];
            ordered[idx] = tmp;
            var res = await applyOrder(ordered);
            if (!res.ok) { toast('الترتيب ما اتحفظش: ' + res.err, true); return; }
            toast('اتغيّر الترتيب — ' + r.label + ' بقت رقم ' + idx);
            go('periods');
          });
          upBtn.title = 'لفوق — ترتيب أقل';
          upBtn.setAttribute('aria-label', 'لفوق — ترتيب أقل');
          acts.push(upBtn);
        }
        if (idx < rows.length - 1) {
          var downBtn = btn('▼', 'arrow', async function () {
            var ordered = rows.slice();
            var tmp = ordered[idx + 1];
            ordered[idx + 1] = ordered[idx];
            ordered[idx] = tmp;
            var res = await applyOrder(ordered);
            if (!res.ok) { toast('الترتيب ما اتحفظش: ' + res.err, true); return; }
            toast('اتغيّر الترتيب — ' + r.label + ' بقت رقم ' + (idx + 2));
            go('periods');
          });
          downBtn.title = 'لتحت — ترتيب أعلى';
          downBtn.setAttribute('aria-label', 'لتحت — ترتيب أعلى');
          acts.push(downBtn);
        }
      }
      list.appendChild(item(r.label || '(بدون اسم)',
        'الترتيب في التطبيق: ' + (idx + 1) + '\n' + (on ? 'ظاهرة في التطبيق' : 'مخفية — مش هتظهر لصاحب الجيم') +
        '\nالإنجليزي: ' + (r.name_en || '— (هيرجع للعربي)'),
        { text: on ? 'ظاهرة' : 'مخفية', cls: on ? 'ok' : 'no' }, acts));
    });
    listCard.appendChild(list);
    listCard.appendChild(el('p', 'muted', 'الأسهم ▲ ▼ بتغيّر ترتيب الفترة في التطبيق. الترتيب اللي هنا هو اللي صاحب الجيم بيشوفه.'));
    if (IS_MAIN !== true) listCard.appendChild(el('p', 'muted', 'التعديل للأدمن العام بس — القايمة فوق للعرض.'));
    listCard.appendChild(el('p', 'muted',
      'الإخفاء بيشيل الاسم من الاختيار الجديد. الخدمات اللي اتسجلت قبل كده باسم الفترة بتفضل زي ما هي.'));
    v.appendChild(listCard);
  }

  // الجلسة بتترجع بعد ما اللوحة الكبيرة تقراها، فبنعيد القراءة كل ما حالة الدخول تتغير
  try {
    sb.auth.onAuthStateChange(function () { setTimeout(resolveRole, 200); });
  } catch (e) {}

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { watch(); resolveRole(); });
  else { watch(); resolveRole(); }
})();
