/* ============================================================================
   GODGY — منطقة صاحب الجيم جوه نفس اللوحة
   ----------------------------------------------------------------------------
   اللوحة كانت للأدمن بس. الشاشات دي لصاحب الجيم، والحكم فيها للسيرفر:
   owner_freezes_to_collect / record_freeze_cash / confirm_resale_purchase /
   transfer_subscription كلها بترفض أي حساب مش صاحب الجيم (42501 «الجيم ده مش
   بتاعك»)، فمفيش نسخة للأدمن من الشاشات دي ومحاولة عملها كانت هتطلع رفض.

   قاعدتين ماشيين على كل شاشة هنا:
     ١. قراءة فشلت مش معناها «مفيش حاجة». الحالة بتتقري لوحدها: تحميل،
        «مش قادرين نقرأ» + زرار «جرّب تاني»، أو «السيرفر رد بقايمة فاضية».
     ٢. مفيش نجاح قبل رد السيرفر. الشاشة بتعرض الرد زي ما رجع، ومفيش رقم
        بيتحسب هنا غير المثال التوضيحي في كارت العمولة (ومكتوب عليه مثال).
   ============================================================================ */
(function () {
  'use strict';

  var ME = null; // { id, role, full_name }
  var GYMS = []; // [{ id, name }]
  var GYM = null; // الجيم المختار

  /* ---------- أدوات ---------- */
  function isArabic(s) {
    return /[\u0600-\u06FF]/.test(String(s == null ? '' : s));
  }
  function num(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }
  function egp(n) {
    return n == null ? '—' : Number(n).toLocaleString('en-US') + ' ج.م';
  }
  function rate(n) {
    return n == null
      ? '—'
      : Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }) + '%';
  }
  // التقريب زي السيرفر: مرة واحدة على كل سطر، والنص بعيد عن الصفر
  function roundHalf(x) {
    return x < 0 ? -Math.round(-x) : Math.round(x);
  }
  function pctOf(base, percent) {
    if (base == null || percent == null) return null;
    return roundHalf((base * percent) / 100);
  }

  // أي خطأ من السيرفر: العربي بيعدي زي ما هو، والإنجليزي بيتشرح بالعربي
  // ومعاه نص السيرفر عشان يفضل مرجع.
  function serverError(err) {
    var msg = (err && (err.message || err.error_description || err.details)) || '';
    var code = err && err.code;
    if (isArabic(msg)) return msg;
    if (code === '42501' || /permission denied|not allowed/i.test(msg)) {
      return 'السيرفر رفض العملية للحساب ده (مش من حق الحساب).';
    }
    if (/not signed in|jwt/i.test(msg)) return 'لازم تسجل دخول تاني.';
    if (/Failed to fetch|NetworkError|load failed|fetch/i.test(msg)) {
      return 'مش قادرين نوصل للسيرفر. اتأكد من النت وجرب تاني.';
    }
    if (/uuid/i.test(msg)) return 'فيه رقم ناقص أو غلط في الطلب.';
    return 'السيرفر رد بخطأ: ' + (msg || 'من غير رسالة') + (code ? ' (' + code + ')' : '');
  }

  async function callRpc(name, args) {
    var res = await sb.rpc(name, args);
    if (res.error) throw new Error(serverError(res.error));
    return res.data;
  }

  // رد السيرفر كامل، مطوي تحت زرار. أي شاشة فيها كتابة بتعرضه.
  function rawReply(obj) {
    var d = document.createElement('details');
    d.style.marginTop = '10px';
    var s = document.createElement('summary');
    s.textContent = 'رد السيرفر زي ما رجع';
    s.style.cssText = 'cursor:pointer;font-weight:800;font-size:12px;color:var(--muted)';
    var pre = document.createElement('pre');
    pre.textContent = JSON.stringify(obj, null, 2);
    pre.style.cssText =
      'margin:8px 0 0;padding:10px;border-radius:12px;background:var(--surface2);' +
      'font-size:11px;line-height:1.7;overflow-x:auto;direction:ltr;text-align:left;white-space:pre-wrap';
    d.appendChild(s);
    d.appendChild(pre);
    return d;
  }

  /* ---------- قراءة بحالة ----------
     opts.load  → بيرجع البيانات أو يرمي
     opts.draw  → بيرسم البيانات اللي رجعت
     opts.isEmpty → هل البيانات دي «فاضية» (السيرفر رد ومفيش حاجة)
     opts.emptyText → نص الحالة الفاضية
     فيه كمان حالة «مش قادرين نقرأ» بزرار «جرّب تاني». */
  function readPanel(host, opts) {
    var box = el('div');
    host.appendChild(box);

    async function run() {
      box.innerHTML = '';
      box.appendChild(el('p', 'muted', 'بنجيب من السيرفر…'));
      var data;
      try {
        data = await opts.load();
      } catch (e) {
        box.innerHTML = '';
        box.appendChild(el('p', 'err', 'مش قادرين نقرأ من السيرفر: ' + (e.message || e)));
        var again = btn('جرّب تاني', '', function () {
          run();
        });
        box.appendChild(again);
        return;
      }
      box.innerHTML = '';
      var empty = opts.isEmpty
        ? opts.isEmpty(data)
        : !data || (Array.isArray(data) && data.length === 0);
      if (empty) {
        box.appendChild(el('p', 'muted', opts.emptyText || 'السيرفر رد ومفيش حاجة هنا.'));
        return;
      }
      box.appendChild(opts.draw(data));
    }

    run();
    return { reload: run };
  }

  /* ---------- هيدر المنطقة ---------- */
  function ownerHeader(title) {
    var head = el('div', 'row between');
    head.style.marginBottom = '6px';
    head.appendChild(el('h2', null, title));
    head.appendChild(el('span', 'pill', 'صاحب الجيم'));
    view.appendChild(head);
    var who = el('p', 'muted', (ME && ME.full_name ? ME.full_name : 'صاحب الجيم') + ' — الجيم: ' + gymName(GYM));
    view.appendChild(who);
    if (GYMS.length > 1) {
      var chips = el('div', 'row');
      chips.style.margin = '4px 0 10px';
      GYMS.forEach(function (g) {
        chips.appendChild(
          btn(g.name, GYM === g.id ? 'ok' : '', function () {
            GYM = g.id;
            goOwner(goOwnerName);
          })
        );
      });
      view.appendChild(chips);
    }
  }

  function gymName(id) {
    for (var i = 0; i < GYMS.length; i++) if (GYMS[i].id === id) return GYMS[i].name;
    return '—';
  }

  /* ---------- التنقل ---------- */
  var goOwnerName = 'owFreeze';
  var OWNER_VIEWS = {
    owFreeze: function () {
      return owFreezeView();
    },
    owResale: function () {
      return owResaleView();
    },
    owTransfer: function () {
      return owTransferView();
    },
    owRates: function () {
      return owRatesView();
    },
  };

  var busy = false;
  async function goOwner(name) {
    if (busy) return;
    busy = true;
    goOwnerName = name;
    document.querySelectorAll('.nav[data-owner-view]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.ownerView === name);
    });
    view.innerHTML = '';
    view.appendChild(el('p', 'muted', 'بيحمّل…'));
    try {
      view.innerHTML = '';
      await (OWNER_VIEWS[name] || OWNER_VIEWS.owFreeze)();
    } catch (e) {
      view.innerHTML = '';
      view.appendChild(el('h2', null, 'حصل خطأ'));
      view.appendChild(el('p', 'err', e.message || String(e)));
    } finally {
      busy = false;
    }
  }

  /* ============================================================
     ١. مستحق التحصيل — التجميد
     ============================================================ */
  async function owFreezeView() {
    ownerHeader('مستحق التحصيل');
    view.appendChild(
      el(
        'p',
        'muted',
        'التجميد اللي خلص ومحصلش عليه كاش. الأسماء والأيام والرسوم من دالة السيرفر ' +
          'owner_freezes_to_collect، والتحصيل بيتسجل بـ record_freeze_cash والرد بيتعرض زي ما رجع.'
      )
    );

    var host = el('div');
    view.appendChild(host);

    readPanel(host, {
      load: function () {
        return callRpc('owner_freezes_to_collect', { p_gym_id: GYM });
      },
      isEmpty: function (d) {
        return !d || !Array.isArray(d.items) || d.items.length === 0;
      },
      emptyText: 'السيرفر رد بقايمة فاضية: مفيش تجميد مستحق للتحصيل دلوقتي.',
      draw: function (d) {
        var wrap = el('div');
        var meta = el('p', 'muted', 'السيرفر رجّع ' + (num(d.count) == null ? d.items.length : d.count) + ' عنصر.');
        wrap.appendChild(meta);
        var list = el('div', 'list');
        d.items.forEach(function (it) {
          list.appendChild(freezeRow(it, function () {
            goOwner('owFreeze');
          }));
        });
        wrap.appendChild(list);
        return wrap;
      },
    });
  }

  function freezeRow(it, onDone) {
    var name = (it.member_name == null ? '' : String(it.member_name)).trim() || 'عضو';
    var days = num(it.days);
    var fee = num(it.fee);
    var box = item(
      name + ' — ' + (days == null ? '—' : days + ' يوم'),
      'الرسوم: ' + egp(fee) + '\nرقم التجميد: ' + (it.freeze_id || '—'),
      { text: 'مستحق', cls: 'wait' },
      []
    );

    var zone = el('div');
    box.appendChild(zone);

    var start = btn('سجّل التحصيل', 'ok', function () {
      openCollect(box, zone, it, onDone);
    });
    box.querySelector('.row').appendChild(start);
    return box;
  }

  function openCollect(box, zone, it, onDone) {
    zone.innerHTML = '';
    var fee = num(it.fee);
    var wrap = el('div');
    wrap.style.cssText = 'margin-top:10px;border-top:1px solid var(--border);padding-top:10px';

    var label = el('label', null, 'الكاش اللي حصلته');
    var input = document.createElement('input');
    input.type = 'number';
    input.min = '0';
    input.step = '1';
    input.value = fee == null ? '' : String(fee);
    input.inputMode = 'numeric';

    var msg = el('p', 'err', '');
    var actions = el('div', 'row');
    actions.style.marginTop = '8px';

    var confirmBtn = btn('تأكيد التحصيل', 'primary', async function () {
      msg.textContent = '';
      var cash = num(input.value);
      if (cash == null || cash < 0) {
        msg.textContent = 'اكتب مبلغ الكاش الأول.';
        return;
      }
      confirmBtn.disabled = true;
      try {
        var res = await callRpc('record_freeze_cash', {
          p_freeze_id: it.freeze_id,
          p_cash: Math.round(cash),
        });
        if (!res || res.ok !== true) {
          // رفض السيرفر: بيتعرض زي ما رجع، ومفيش أي كلام نجاح حواليه
          zone.innerHTML = '';
          var refusal = el('div');
          refusal.style.cssText = 'margin-top:10px;border-top:1px solid var(--border);padding-top:10px';
          refusal.appendChild(el('p', 'err', 'السيرفر رفض التحصيل: ' + (res && res.message ? res.message : res && res.error ? res.error : 'من غير رسالة')));
          refusal.appendChild(rawReply(res));
          var again = btn('رجوع', '', function () {
            zone.innerHTML = '';
          });
          refusal.appendChild(again);
          zone.appendChild(refusal);
          return;
        }
        zone.innerHTML = '';
        var done = el('div');
        done.style.cssText = 'margin-top:10px;border-top:1px solid var(--border);padding-top:10px';
        done.appendChild(el('p', 'muted', 'السيرفر أكد التحصيل. الأرقام دي من رده:'));
        done.appendChild(
          item(
            'اتسجل التحصيل',
            'كاش: ' + egp(num(res.cash)) +
              '\nالرسوم: ' + egp(num(res.fee)) +
              '\nالفرق (كاش − الرسوم): ' + egp(num(res.cash_minus_fee)) +
              '\nالأيام اللي اتحسبت: ' + (num(res.paused_days) == null ? '—' : res.paused_days),
            { text: 'تم', cls: 'ok' },
            []
          )
        );
        done.appendChild(rawReply(res));
        var back = btn('تحديث القايمة', '', function () {
          if (onDone) onDone();
        });
        done.appendChild(back);
        zone.appendChild(done);
      } catch (e) {
        // خطأ من السيرفر (استثناء) — نفس المعاملة: مفيش نجاح
        msg.textContent = e.message || String(e);
      } finally {
        confirmBtn.disabled = false;
      }
    });

    var cancel = btn('إلغاء', '', function () {
      zone.innerHTML = '';
    });

    actions.appendChild(confirmBtn);
    actions.appendChild(cancel);
    wrap.appendChild(label);
    wrap.appendChild(input);
    wrap.appendChild(actions);
    wrap.appendChild(msg);
    zone.appendChild(wrap);
    input.focus();
  }

  /* ============================================================
     ٢. كود إعادة البيع
     ============================================================ */
  async function owResaleView() {
    ownerHeader('كود إعادة البيع');
    view.appendChild(
      el(
        'p',
        'muted',
        'اكتب الكود اللي مع المشتري. التأكيد بيتم بدالة السيرفر confirm_resale_purchase، ' +
          'والسعر والعمولة والملكية كلها من ردّه. الرفض بيتعرض بنص السيرفر زي ما هو.'
      )
    );

    var card = el('div', 'item');
    var label = el('label', null, 'كود الشراء');
    var input = document.createElement('input');
    input.type = 'text';
    input.inputMode = 'numeric';
    input.autocomplete = 'off';
    input.placeholder = 'مثال: 248648';
    input.maxLength = 12;
    card.appendChild(label);
    card.appendChild(input);

    var row = el('div', 'row');
    row.style.marginTop = '10px';
    var goBtn = btn('تأكيد الكود', 'primary', async function () {
      await confirmResale(code());
    });
    row.appendChild(goBtn);
    card.appendChild(row);

    var result = el('div');
    card.appendChild(result);
    view.appendChild(card);

    // آخر عمليات على الجيم: قراءة بس، وبتقول لو مش قادرة تقرا
    view.appendChild(el('h2', null, 'آخر عمليات البيع على الجيم'));
    var hist = el('div');
    view.appendChild(hist);
    readPanel(hist, {
      load: function () {
        return q('resale_purchases', function (r) {
          return r
            .select('id,code,status,sale_price,buyer_total,seller_net,commission_total,app_share,code_expires_at,canceled_reason,code_issued_at')
            .eq('gym_id', GYM)
            .order('code_expires_at', { ascending: false })
            .limit(15);
        });
      },
      emptyText: 'السيرفر رد بقايمة فاضية: مفيش عمليات بيع مسجلة على الجيم ده.',
      draw: function (rows) {
        var list = el('div', 'list');
        rows.forEach(function (r) {
          var st = String(r.status || '');
          var pill = st === 'completed'
            ? { text: 'تم', cls: 'ok' }
            : st === 'canceled'
            ? { text: 'ملغي', cls: 'no' }
            : { text: 'مستني', cls: 'wait' };
          list.appendChild(
            item(
              'كود ' + (r.code || '—') + ' — ' + egp(num(r.sale_price)),
              'إجمالي المشتري: ' + egp(num(r.buyer_total)) +
                '\nنصيب البائع: ' + egp(num(r.seller_net)) +
                '\nعمولة التطبيق: ' + egp(num(r.commission_total)) +
                (r.canceled_reason ? '\nسبب الإلغاء: ' + r.canceled_reason : '') +
                '\nينتهي الكود: ' + stamp(r.code_expires_at),
              pill,
              []
            )
          );
        });
        return list;
      },
    });

    function code() {
      return String(input.value || '').replace(/[^0-9]/g, '');
    }

    async function confirmResale(theCode) {
      result.innerHTML = '';
      if (theCode.length < 4) {
        result.appendChild(el('p', 'err', 'اكتب الكود كامل (أرقام بس).'));
        return;
      }
      result.appendChild(el('p', 'muted', 'بنأكد مع السيرفر…'));
      // نفس رقم العملية لكل محاولة على نفس الكود: إعادة المحاولة مش بتخصم تاني
      var opId = 'resale-' + theCode;
      var res;
      try {
        res = await callRpc('confirm_resale_purchase', { p_code: theCode, p_op_id: opId });
      } catch (e) {
        result.innerHTML = '';
        result.appendChild(el('p', 'err', 'مش قادرين نأكد: ' + (e.message || e)));
        var again = btn('جرّب تاني', '', function () {
          confirmResale(theCode);
        });
        result.appendChild(again);
        return;
      }

      result.innerHTML = '';
      if (!res || res.ok !== true) {
        // رفض من السيرفر: النص زي ما هو + كود الخطأ + المحاولات الفاضلة
        var box = el('div', 'item');
        box.style.marginTop = '10px';
        box.appendChild(
          item('الكود ما اتأكدش', '', { text: 'مرفوض', cls: 'no' }, [])
        );
        box.appendChild(
          el('p', 'err', res && res.message ? res.message : res && res.error ? res.error : 'السيرفر رفض من غير رسالة.')
        );
        var bits = [];
        if (res && res.error) bits.push('كود الرفض من السيرفر: ' + res.error);
        if (res && res.attempts_left != null) bits.push('محاولات فاضلة: ' + res.attempts_left);
        if (bits.length) box.appendChild(el('p', 'muted', bits.join('\n')));
        box.appendChild(rawReply(res));
        result.appendChild(box);
        return;
      }

      // نجاح: كل رقم من رد السيرفر، ومفيش رقم محسوب هنا
      var ok = el('div', 'item');
      ok.style.marginTop = '10px';
      ok.appendChild(
        item(
          res.already === true ? 'الشراء ده كان متأكد قبل كده' : 'الشراء اتأكد',
          '',
          { text: res.already === true ? 'متأكد قبل كده' : 'تم', cls: 'ok' },
          []
        )
      );
      var lines = [
        'سعر البيع: ' + egp(num(res.sale_price)),
        'إجمالي المشتري: ' + egp(num(res.buyer_total)),
        'خصم البائع: ' + egp(num(res.seller_deduction)),
        'نصيب البائع: ' + egp(num(res.seller_net)),
        'عمولة التطبيق: ' + egp(num(res.commission_total)),
        'الكاش اللي اتحصل: ' + egp(num(res.cash_amount)),
        'الملكية: ' + (res.resale_status ? 'الإعلان بقى ' + res.resale_status : 'السيرفر مارجّعش حالة الإعلان'),
      ];
      ok.appendChild(el('div', 's', lines.join('\n')));
      var notes = num(res.notifications);
      ok.appendChild(
        el(
          'p',
          'muted',
          notes == null
            ? 'عدد التنبيهات: الرد مافيهوش رقم من السيرفر، فمش بنكتب رقم مش موجود في الرد.'
            : 'التنبيهات اللي السيرفر قال إنه بعتها: ' + notes
        )
      );
      ok.appendChild(rawReply(res));
      result.appendChild(ok);

      input.value = '';
      goBtn.disabled = false;
    }
  }

  /* ============================================================
     ٣. نقل اشتراك بين عضوين في نفس الجيم
     ============================================================ */
  async function owTransferView() {
    ownerHeader('نقل اشتراك');
    view.appendChild(
      el(
        'p',
        'muted',
        'نقل ملكية اشتراك من عضو لعضو تاني في نفس الجيم. التنفيذ بدالة السيرفر ' +
          'transfer_subscription، وبعد ما تنجح بنقرا سطر السجل اللي السيرفر كتبه.'
      )
    );

    var host = el('div');
    view.appendChild(host);

    readPanel(host, {
      load: async function () {
        var members = await callRpc('owner_gym_members');
        var subs = await q('subscriptions', function (r) {
          return r
            .select('id,trainee_id,buyer_name,service_name,status,days,price')
            .eq('gym_id', GYM)
            .limit(200);
        });
        return { members: members || [], subs: subs || [] };
      },
      isEmpty: function (d) {
        return !d || !d.subs || d.subs.length === 0;
      },
      emptyText: 'السيرفر رد ومفيش اشتراكات على الجيم ده، فمفيش حاجة تتنقل.',
      draw: function (d) {
        return transferForm(d.members, d.subs);
      },
    });
  }

  function transferForm(members, subs) {
    var nameOf = {};
    var people = [];
    (members || []).forEach(function (m) {
      var id = m.trainee_id ? String(m.trainee_id) : '';
      if (!id) return;
      var nm = (m.full_name == null ? '' : String(m.full_name)).trim() || 'عضو';
      if (!nameOf[id]) {
        nameOf[id] = nm;
        people.push([id, nm + (m.phone ? ' — ' + m.phone : '')]);
      }
    });

    var subOpts = subs.map(function (s) {
      var who = nameOf[s.trainee_id] || (s.buyer_name ? String(s.buyer_name) : 'عضو');
      return [s.id, who + ' — ' + (s.service_name || 'اشتراك') + ' — ' + (s.status || '')];
    });

    var wrap = el('div');
    var f1 = pick('الاشتراك اللي هيتنقل', subOpts, subOpts.length ? subOpts[0][0] : '');
    var f2 = pick('العضو الجديد', people, people.length ? people[0][0] : '');
    var reason = el('div');
    var rlabel = el('label', null, 'سبب النقل (اختياري)');
    var rinput = document.createElement('input');
    rinput.type = 'text';
    rinput.placeholder = 'مثال: نقل لصاحب الاشتراك الفعلي';
    reason.appendChild(rlabel);
    reason.appendChild(rinput);

    wrap.appendChild(f1);
    wrap.appendChild(f2);
    wrap.appendChild(reason);

    var out = el('div');
    var row = el('div', 'row');
    row.style.marginTop = '10px';
    var goBtn = btn('انقل الاشتراك', 'primary', async function () {
      var subId = f1.input.value;
      var newId = f2.input.value;
      if (!subId || !newId) {
        out.innerHTML = '';
        out.appendChild(el('p', 'err', 'اختار الاشتراك والعضو الجديد الأول.'));
        return;
      }
      var ok = await uiConfirm(
        'هينتقل الاشتراك من ' + labelOf(f1.input) + ' إلى ' + labelOf(f2.input) + '. متأكد؟'
      );
      if (!ok) return;
      out.innerHTML = '';
      out.appendChild(el('p', 'muted', 'بننقل مع السيرفر…'));
      var res;
      try {
        res = await callRpc('transfer_subscription', {
          p_subscription_id: subId,
          p_new_trainee_id: newId,
          p_reason: String(rinput.value || '').trim(),
        });
      } catch (e) {
        out.innerHTML = '';
        out.appendChild(el('p', 'err', 'السيرفر رفض النقل: ' + (e.message || e)));
        out.appendChild(
          btn('جرّب تاني', '', function () {
            goBtn.click();
          })
        );
        return;
      }
      out.innerHTML = '';
      if (!res || res.ok !== true) {
        out.appendChild(el('p', 'err', 'السيرفر رفض النقل: ' + (res && res.message ? res.message : 'من غير رسالة')));
        out.appendChild(rawReply(res));
        return;
      }
      out.appendChild(el('p', 'muted', 'السيرفر أكد النقل. التأكيد الفوري من ردّه:'));

      // سطر النقل من رد السيرفر نفسه: من، إلى، السبب، اللي عملها، الأيام الفاضلة
      var fromName = nameOf[res.from_trainee_id] || res.from_trainee_id || '—';
      var toName = nameOf[res.to_trainee_id] || res.to_trainee_id || '—';
      out.appendChild(
        item(
          'النقل: من ' + fromName + ' إلى ' + toName,
          'السبب: ' + (res.reason || 'من غير سبب') +
            '\nاللي عملها: ' + (res.actor === ME.id ? 'انت (صاحب الجيم)' : res.actor || '—') +
            '\nالأيام الفاضلة بعد النقل: ' + (num(res.days_left) == null ? '—' : res.days_left),
          { text: 'تم', cls: 'ok' },
          []
        )
      );

      out.appendChild(el('h2', null, 'سجل النقل المسجّل'));
      var auditHost = el('div');
      out.appendChild(auditHost);
      readPanel(auditHost, {
        load: function () {
          return q('subscription_transfers', function (r) {
            return r
              .select('from_trainee_id,to_trainee_id,reason,actor,created_at')
              .eq('subscription_id', subId)
              .order('created_at', { ascending: false })
              .limit(5);
          });
        },
        emptyText:
          'الجدول مارجّعش صفوف للحساب ده دلوقتي. النقل نفسه متأكد من رد السيرفر فوق؛ ' +
          'ولو السطر مش ظاهر هنا يبقى صلاحية القراءة على الجدول محتاجة مراجعة.',
        draw: function (rows) {
          var list = el('div', 'list');
          rows.forEach(function (t) {
            list.appendChild(
              item(
                'من ' + (nameOf[t.from_trainee_id] || t.from_trainee_id || '—') +
                  ' إلى ' + (nameOf[t.to_trainee_id] || t.to_trainee_id || '—'),
                'الوقت: ' + stamp(t.created_at) +
                  '\nاللي عملها: ' + (t.actor === ME.id ? 'انت (صاحب الجيم)' : t.actor || '—') +
                  '\nالسبب: ' + (t.reason || 'من غير سبب'),
                { text: 'مسجّل', cls: 'ok' },
                []
              )
            );
          });
          return list;
        },
      });
      out.appendChild(rawReply(res));
    });
    row.appendChild(goBtn);
    wrap.appendChild(row);
    wrap.appendChild(out);
    return wrap;

    function labelOf(sel) {
      var o = sel.options[sel.selectedIndex];
      return o ? o.textContent : '—';
    }
  }

  /* ============================================================
     ٤. كارت العمولة — النسب الحقيقية من السيرفر
     ============================================================ */
  async function owRatesView() {
    ownerHeader('العمولة والفلوس');
    view.appendChild(
      el(
        'p',
        'muted',
        'النسب دي بتتقرا من جدول commission_settings على السيرفر، ومفيش نسبة مكتوبة في الكود. ' +
          'اللي بيطلع من محفظتك مكتوب جمب كل بند، واللي بيتسجل في الدفتر بس مكتوب كده.'
      )
    );

    var host = el('div');
    view.appendChild(host);

    readPanel(host, {
      load: async function () {
        var cs = await sb.from('commission_settings').select('*').maybeSingle();
        if (cs.error) throw new Error(serverError(cs.error));
        if (!cs.data) throw new Error('جدول الإعدادات رجع من غير صف، فمفيش نسب نعرضها.');
        var wallet = await sb.from('wallets').select('balance').eq('owner_id', ME.id).maybeSingle();
        return {
          rates: cs.data,
          balance: wallet.error ? null : wallet.data ? num(wallet.data.balance) : null,
          balanceErr: wallet.error ? serverError(wallet.error) : null,
        };
      },
      draw: function (d) {
        return ratesCard(d);
      },
    });
  }

  function ratesCard(d) {
    var r = d.rates || {};
    var visit = num(r.percent);
    var fApp = num(r.freeze_app_percent);
    var fGym = num(r.freeze_gym_percent);
    var rApp = num(r.resale_app_percent);
    var rMarkup = num(r.resale_buyer_markup_percent);
    var rDeduct = num(r.resale_seller_deduction_percent);

    var wrap = el('div');

    // رصيد المحفظة: قراءة بس، ولو فشلت بتقول كده
    var bal = el('div', 'item');
    bal.appendChild(
      item(
        'رصيد محفظتك',
        d.balanceErr
          ? 'مش قادرين نقرأ الرصيد: ' + d.balanceErr
          : 'الرصيد اللي السيرفر رجّعه دلوقتي',
        { text: egp(d.balance), cls: '' },
        []
      )
    );
    wrap.appendChild(bal);

    // جدول النسب
    var tbl = document.createElement('table');
    tbl.className = 'rates';
    var thead = document.createElement('thead');
    thead.innerHTML =
      '<tr><th>البند</th><th>النسبة</th><th>بتطلع من محفظتك؟</th></tr>';
    tbl.appendChild(thead);
    var tb = document.createElement('tbody');
    function line(name, value, leaves) {
      var tr = document.createElement('tr');
      var td1 = document.createElement('td');
      td1.textContent = name;
      var td2 = document.createElement('td');
      td2.textContent = rate(value);
      var td3 = document.createElement('td');
      td3.textContent = leaves;
      tr.appendChild(td1);
      tr.appendChild(td2);
      tr.appendChild(td3);
      tb.appendChild(tr);
    }
    line('زيارة أو اشتراك (عمولة)', visit, 'ايوه — بتتخصم من المحفظة');
    line('تجميد — نصيب التطبيق', fApp, 'ايوه — الجزء الوحيد اللي بيطلع من المحفظة');
    line('تجميد — نصيبك انت', fGym, 'لأ — بيتسجل في الدفتر بس، وبتاخده كاش من المتدرب');
    line('إعادة بيع — عمولة التطبيق', rApp, 'ايوه — بتتخصم من المحفظة وقت التأكيد');
    line('إعادة بيع — زيادة على المشتري', rMarkup, 'لأ — المشتري بيدفعها كاش في الجيم');
    line('إعادة بيع — خصم من البائع', rDeduct, 'لأ — بتتخصم من نصيب البائع');
    tbl.appendChild(tb);
    wrap.appendChild(tbl);

    var note = el(
      'p',
      'muted',
      'تجميد: اللي بيطلع من محفظتك هو نصيب التطبيق بس (' + rate(fApp) + '). نصيبك (' + rate(fGym) + ') ' +
        'بيتسجل كرقم في السجل، ومش بيتخصم ومش بيتضاف للمحفظة.'
    );
    wrap.appendChild(note);

    // مثال توضيحي بالأرقام الحقيقية — مكتوب عليه مثال
    var ex = el('div', 'item');
    ex.style.marginTop = '14px';
    ex.appendChild(item('مثال بالأرقام اللي فوق (مش عملية حقيقية)', '', { text: 'مثال', cls: 'wait' }, []));

    var fee = 100;
    var sale = 500;
    var feeApp = pctOf(fee, fApp);
    var feeGym = pctOf(fee, fGym);
    var buyer = rMarkup == null ? null : roundHalf(sale * (1 + rMarkup / 100));
    var seller = rDeduct == null ? null : roundHalf(sale * (1 - rDeduct / 100));
    var appCharge = pctOf(sale, rApp);

    var lines = [
      'تجميد برسوم ' + egp(fee) + ':',
      '  نصيب التطبيق ' + rate(fApp) + ' = ' + egp(feeApp) + ' — بيتخصم من محفظتك',
      '  نصيبك ' + rate(fGym) + ' = ' + egp(feeGym) + ' — بيتسجل بس، بتاخده كاش',
      '',
      'بيع بـ ' + egp(sale) + ':',
      '  المشتري بيدفع ' + egp(buyer) + ' (زيادة ' + rate(rMarkup) + ')',
      '  البائع بياخد ' + egp(seller) + ' (خصم ' + rate(rDeduct) + ')',
      '  اللي يفضل كاش في الجيم: ' + egp(buyer != null && seller != null ? buyer - seller : null),
      '  عمولة التطبيق ' + rate(rApp) + ' من سعر البيع = ' + egp(appCharge) + ' — بتتخصم من محفظتك',
    ];
    ex.appendChild(el('div', 's', lines.join('\n')));
    ex.appendChild(
      el('p', 'muted', 'الأرقام الحقيقية لكل عملية بيحسبها السيرفر. المثال ده بس عشان تشوف النسب شغالة إزاي.')
    );
    wrap.appendChild(ex);

    wrap.appendChild(el('p', 'muted', 'آخر تحديث للإعدادات: ' + stamp(r.updated_at)));
    wrap.appendChild(rawReply({ commission_settings: r }));
    return wrap;
  }

  /* ---------- التشغيل ---------- */
  async function start(profile) {
    ME = profile || ME;
    var login = $('#login');
    var app = $('#app');
    if (login) login.classList.add('hidden');
    if (app) app.classList.remove('hidden');

    var adminTabs = $('#tabs');
    if (adminTabs) adminTabs.classList.add('hidden');
    var ownerTabs = $('#ownerTabs');
    if (ownerTabs) ownerTabs.classList.remove('hidden');
    var ownerStrip = document.getElementById('ownerStrip');
    if (ownerStrip) ownerStrip.removeAttribute('hidden');

    var who = document.querySelector('#app .who');
    if (who) who.textContent = (ME && ME.full_name) || 'صاحب الجيم';
    var viewAs = $('#viewAs');
    if (viewAs) viewAs.classList.add('hidden');
    var demoBar = $('#demoBar');
    if (demoBar) demoBar.classList.add('hidden');

    document.querySelectorAll('.nav[data-owner-view]').forEach(function (b) {
      b.onclick = function () {
        goOwner(b.dataset.ownerView);
      };
    });
    var out = $('#signout');
    if (out) {
      out.onclick = async function () {
        await sb.auth.signOut();
        location.reload();
      };
    }

    view.innerHTML = '';
    view.appendChild(el('p', 'muted', 'بنقرا جيماتك من السيرفر…'));
    var gyms;
    try {
      gyms = await q('gyms', function (r) {
        return r.select('id,name').eq('owner_id', ME.id);
      });
    } catch (e) {
      view.innerHTML = '';
      view.appendChild(el('p', 'err', 'مش قادرين نقرا جيماتك: ' + (e.message || e)));
      view.appendChild(
        btn('جرّب تاني', '', function () {
          start(ME);
        })
      );
      return;
    }
    GYMS = gyms || [];
    if (!GYMS.length) {
      view.innerHTML = '';
      view.appendChild(el('h2', null, 'مفيش جيم على الحساب ده'));
      view.appendChild(
        el('p', 'muted', 'السيرفر رجع قايمة جيمات فاضية للحساب ده. لو ده مش متوقع، اتأكد من الحساب اللي دخلت بيه.')
      );
      return;
    }
    GYM = GYMS[0].id;
    goOwner('owFreeze');
  }

  window.__godgyOwnerStart = start;
})();
