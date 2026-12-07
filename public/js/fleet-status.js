/* fleet-status.js — إجراءات الأسطول + بيان الحالة المطبوع + لوحة الفئات أسفل الصيانة */
(function () {
  if (window.__fleetStatusLoaded) return; window.__fleetStatusLoaded = true;
  var CATS = ['خوافر', 'صقور', 'البروق', 'طوافات', 'زوارق مزدوجة'];
  var WRITE = ['admin', 'manager', 'editor', 'maintenance_unit'];
  var state = { vessels: [], map: {}, loadedAt: 0 };

  function token() { return localStorage.getItem('marine_token') || localStorage.getItem('token') || ''; }
  function csrf() { var m = document.cookie.match(/marine_csrf=([^;]+)/); return m ? decodeURIComponent(m[1]) : ''; }
  function api(method, url, body) {
    var h = { Accept: 'application/json' }, t = token();
    if (t) h.Authorization = 'Bearer ' + t;
    if (method !== 'GET') { h['Content-Type'] = 'application/json'; var c = csrf(); if (c) h['X-CSRF-Token'] = c; }
    return fetch(url, { method: method, headers: h, credentials: 'include', body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status)); return j; }); });
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  // ترتيب المناطق: الشمال أولاً ثم الساحل ثم الوسط ثم الجنوب (ثم البقية)
  var REGION_ORDER = ['الشمال', 'الساحل', 'الوسط', 'الجنوب'];
  var ZONE_ORDER = { // مناطق كل إقليم كما في المنظومة، والمناطق الظاهرة في النموذج الورقي أولاً بترتيبه
    'الشمال': ['طبرقة', 'بنزرت', 'تونس', 'منزل بورقيبة', 'غار الملح', 'رأس الجبل', 'منزل تميم', 'قليبية'],
    'الساحل': ['نابل', 'سوسة', 'المنستير', 'المهدية', 'حمامات', 'قصر هلال', 'هرقلة', 'شربان'],
    'الوسط': ['صفاقس', 'قرقنة', 'الوردانين', 'المزونة', 'جبنيانة', 'العامرة'],
    'الجنوب': ['قابس', 'جربة', 'جرجيس', 'بن قردان', 'مدنين', 'زازيس', 'حومة السوق', 'أجيم']
  };
  var ZONE_REGION = {}; // المناطق المعروفة تُرتَّب بإقليمها الثابت مهما كان إقليم مراكبها
  REGION_ORDER.forEach(function (r, i) { (ZONE_ORDER[r] || []).forEach(function (z) { ZONE_REGION[z] = i; }); });
  var BASE_ZONES = ['طبرقة', 'بنزرت', 'تونس', 'نابل', 'سوسة', 'المنستير', 'المهدية', 'صفاقس', 'قابس', 'جربة', 'جرجيس']; // مناطق النموذج الورقي: تظهر دائماً
  var ZONE_ALIAS = { 'غار الملح': 'بنزرت' }; // مناطق تابعة لمنطقة أخرى تُدمج معها في البيان
  function regionRank(r) {
    r = String(r || '');
    for (var i = 0; i < REGION_ORDER.length; i++) if (r.indexOf(REGION_ORDER[i]) !== -1) return i;
    return REGION_ORDER.length;
  }
  function key(v) { return String(v._id || v.id); }
  function cat(len) {
    var n = parseFloat(len);
    if (isNaN(n)) return 'زوارق مزدوجة'; if (n === 11) return 'البروق';
    if (n >= 8 && n <= 12) return 'صقور'; if (n > 12 && n <= 25) return 'خوافر';
    if (n >= 30) return 'طوافات'; return 'زوارق مزدوجة';
  }
  function fmtDate(s) {
    // يوحّد أي تاريخ إلى يوم/شهر/سنة (dd/mm/yyyy) ويترك النص الحر (مثل: غير محدد) كما هو
    if (s == null || s === '') return '';
    var t = String(s).trim(), m;
    var p2 = function (n) { return n < 10 ? '0' + n : '' + n; };
    if ((m = t.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/))) return p2(+m[3]) + '/' + p2(+m[2]) + '/' + m[1];
    if ((m = t.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/))) return p2(+m[1]) + '/' + p2(+m[2]) + '/' + m[3];
    if (/\d{4}/.test(t) && /(GMT|UTC|T\d{2}:|\d{2}:\d{2}:\d{2})/.test(t)) {
      var d = new Date(t);
      if (!isNaN(d.getTime())) return p2(d.getUTCDate()) + '/' + p2(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
    }
    return t;
  }

  function canWrite() {
    var u = window.currentUser; if (!u) return true; // الخادم يحمي فعلياً
    var r = u.role; return WRITE.indexOf(r) !== -1 || r === 'super_admin' || r === 'مسؤول' || r === 'مدير' || r === 'محرر' || r === 'مشغل';
  }
  function toast(msg, bad) {
    var t = document.createElement('div');
    t.textContent = msg;
    t.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:100000;padding:10px 20px;border-radius:10px;font:700 14px Cairo,Tahoma,sans-serif;color:#fff;background:' + (bad ? '#b91c1c' : '#047857') + ';box-shadow:0 6px 24px #0008';
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, 2800);
  }

  function load(force) {
    if (!force && Date.now() - state.loadedAt < 4000) return Promise.resolve();
    return Promise.all([api('GET', '/api/vessels'), api('GET', '/api/fleet-status').catch(function () { return []; })]).then(function (r) {
      state.vessels = (Array.isArray(r[0]) ? r[0] : (r[0].vessels || [])).filter(function (v) { return v.status !== 'طرح'; });
      state.map = {}; (r[1] || []).forEach(function (x) { state.map[x.vesselKey] = x; });
      state.loadedAt = Date.now();
    });
  }

  /* ───── بناء بيانات الطباعة ───── */
  function buildPrint(cats, dateStr, withStats, withReady) {
    var groups = cats.map(function (c) {
      var vs = state.vessels.filter(function (v) { return cat(v.len) === c; });
      var zm = {};
      vs.forEach(function (v) {
        var z = (v.zone || '—').trim() || '—';
        z = ZONE_ALIAS[z] || z;
        var o = zm[z] || (zm[z] = { zone: z, bad: 0, ok: 0, maint: 0, rows: [], votes: {} });
        var rk = regionRank(v.region || v.reg); o.votes[rk] = (o.votes[rk] || 0) + 1;
        if (v.status === 'معطب') o.bad++; else if (v.status === 'صيانة') o.maint++; else o.ok++;
        if (v.status === 'معطب' || v.status === 'صيانة') {
          var s = state.map[key(v)] || {};
          o.rows.push({ num: v.num || '', name: v.name || '', status: v.status, brk: v.break || '', fDate: fmtDate(v.fDate), proc: s.procedures || '', deadline: fmtDate(v.eDate) || s.deadline || '' });
        }
      });
      BASE_ZONES.forEach(function (bz) { if (!zm[bz]) zm[bz] = { zone: bz, bad: 0, ok: 0, maint: 0, rows: [], votes: {} }; });
      var zrank = function (o) { // إقليم المنطقة = الإقليم الأكثر تكراراً بين مراكبها
        if (ZONE_REGION[o.zone] !== undefined) return ZONE_REGION[o.zone];
        var best = 9, bc = -1; Object.keys(o.votes).forEach(function (r) { if (o.votes[r] > bc || (o.votes[r] === bc && +r < best)) { bc = o.votes[r]; best = +r; } });
        return best;
      };
      var zpos = function (o) { var lst = ZONE_ORDER[REGION_ORDER[zrank(o)]] || [], i = lst.indexOf(o.zone); return i === -1 ? 99 : i; };
      var zones = Object.keys(zm).sort(function (a, b) {
        var A = zm[a], B = zm[b], d = zrank(A) - zrank(B); if (d) return d;
        d = zpos(A) - zpos(B); if (d) return d; return a.localeCompare(b, 'ar');
      }).map(function (k) {
        zm[k].rows.sort(function (a, b) { return String(a.num).localeCompare(String(b.num)); }); return zm[k];
      });
      return { cat: c, zones: zones };
    }).filter(function (g) { return g.zones.length; });
    var out = { date: dateStr || new Date().toISOString().slice(0, 10), groups: groups };
    if (withStats) out.stats = buildStats(cats, out.date);
    if (withReady) out.ready = buildReady();
    return out;
  }
  /* ───── جاهزية الأسطول (الصفحة الأولى) ───── */
  var READY_TYPES = ['النسور (الطوافات)', 'الخوافر', 'زورق سريع 12 متر', 'البروق (زورق سريع 11 متر)', 'زورق سريع صقر', 'زورق مزدوج'];
  function readyType(v) {
    var c = cat(v.len), n = parseFloat(v.len);
    if (c === 'طوافات') return 0; if (c === 'خوافر') return 1;
    if (c === 'البروق') return 3; if (c === 'صقور') return n === 12 ? 2 : 4;
    return 5;
  }
  function buildReady() {
    var mk = function () { return { n: 0, ok: 0, bad: 0 }; };
    var add = function (o, v) { o.n++; if (v.status === 'صالح') o.ok++; else o.bad++; };
    var total = READY_TYPES.map(mk);
    var unitLabel = 'إدارة إسناد الوحدات البحرية (وحدات الصيانة والإسناد البحري بتونس والمنستير وصفاقس وجرجيس)';
    var regNames = REGION_ORDER.concat(['قبيبة', unitLabel]);
    var regs = regNames.map(function () { return READY_TYPES.map(mk); });
    state.vessels.forEach(function (v) {
      var t = readyType(v), r = String(v.region || v.reg || ''), gi;
      add(total[t], v);
      if (r.indexOf('قبيبة') !== -1) gi = 4; else if (r.indexOf('وحدة') !== -1) gi = 5; else { gi = regionRank(r); if (gi > 3) gi = -1; }
      if (gi >= 0) add(regs[gi][t], v);
    });
    var unitList = ['تونس', 'المنستير', 'صفاقس', 'جرجيس'].map(function (c) {
      var n = 0; state.vessels.forEach(function (v) { var r = String(v.region || v.reg || ''); if (r.indexOf('وحدة') !== -1 && r.indexOf(c) !== -1) n++; });
      return { city: c, n: n };
    });
    var sum = function (idx) { var o = mk(); idx.forEach(function (i) { o.n += total[i].n; o.ok += total[i].ok; o.bad += total[i].bad; }); return o; };
    return {
      types: READY_TYPES, total: total,
      groups: [{ label: 'خ', name: 'الوحدات الكبرى (نسور + خوافر)', v: sum([0, 1]) }, { label: 'زس', name: 'الزوارق السريعة', v: sum([2, 3, 4]) }, { label: 'زم', name: 'الزوارق المزدوجة', v: sum([5]) }],
      grand: sum([0, 1, 2, 3, 4, 5]),
      regions: regNames.map(function (nm, i) { return { name: nm, rows: regs[i], units: i === 5 ? unitList : null }; }).filter(function (r) { return r.rows.some(function (x) { return x.n; }); })
    };
  }
  /* ───── إحصائيات الصفحة الأخيرة ───── */
  function buildStats(cats, dateStr) {
    var ref = new Date(dateStr + 'T00:00:00Z'), DAY = 86400000;
    var vs = state.vessels.filter(function (v) { return cats.indexOf(cat(v.len)) !== -1; });
    var isBad = function (v) { return v.status === 'معطب' || v.status === 'صيانة'; };
    var zoneOf = function (v) { var z = (v.zone || '').trim(); return ZONE_ALIAS[z] || z; };
    var rankOf = function (v) { var z = zoneOf(v); return ZONE_REGION[z] !== undefined ? ZONE_REGION[z] : regionRank(v.region || v.reg); };
    var cnt = function (arr) { return { total: arr.length, ok: arr.filter(function (v) { return v.status === 'صالح'; }).length, maint: arr.filter(function (v) { return v.status === 'صيانة'; }).length, bad: arr.filter(function (v) { return v.status === 'معطب'; }).length }; };
    var st = { total: cnt(vs), cats: [], regions: [], aging: [], buckets: [0, 0, 0, 0], top: [], faults: [], proc: { with: 0, without: 0 }, zonesBad: [] };
    cats.forEach(function (c) { var a = vs.filter(function (v) { return cat(v.len) === c; }); if (a.length) { var o = cnt(a); o.name = c; st.cats.push(o); } });
    REGION_ORDER.concat(['أخرى']).forEach(function (r, i) { var a = vs.filter(function (v) { return rankOf(v) === i; }); if (a.length) { var o = cnt(a); o.name = r; st.regions.push(o); } });
    var days = [], fm = {}, zb = {};
    vs.filter(isBad).forEach(function (v) {
      var m = fmtDate(v.fDate).match(/^(\d{2})\/(\d{2})\/(\d{4})$/), d = null;
      if (m) { d = Math.max(0, Math.round((ref - Date.UTC(+m[3], +m[2] - 1, +m[1])) / DAY)); days.push(d); st.buckets[d < 30 ? 0 : d < 90 ? 1 : d < 180 ? 2 : 3]++; }
      st.top.push({ num: v.num || '', name: v.name || '', cat: cat(v.len), zone: zoneOf(v), brk: v.break || '', status: v.status, days: d });
      var f = String(v.break || '').trim(); if (f) fm[f] = (fm[f] || 0) + 1;
      var z = zoneOf(v) || '—'; zb[z] = (zb[z] || 0) + 1;
      var sp = state.map[key(v)]; if (sp && sp.procedures) st.proc.with++; else st.proc.without++;
    });
    st.top = st.top.filter(function (x) { return x.days !== null; }).sort(function (a, b) { return b.days - a.days; }).slice(0, 7);
    st.avgDays = days.length ? Math.round(days.reduce(function (a, b) { return a + b; }, 0) / days.length) : 0;
    st.maxDays = days.length ? Math.max.apply(null, days) : 0;
    st.faults = Object.keys(fm).map(function (k) { return { name: k, n: fm[k] }; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 6);
    st.zonesBad = Object.keys(zb).map(function (k) { return { name: k, n: zb[k] }; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 6);
    st.noDate = vs.filter(isBad).length - days.length;
    // جدول التعزيز: عدد الوحدات لكل مكان تعزيز داخل كل إقليم (موزّعاً على الفئات)
    // إقليم مكان التعزيز يُستنتج من اسم المكان نفسه (مثل «ميناء بنزرت» ← الشمال)، وإلا فإقليم المركب
    var placeRank = function (sp, v) {
      var best = null;
      Object.keys(ZONE_REGION).concat(Object.keys(ZONE_ALIAS)).forEach(function (z) { if (sp.indexOf(z) !== -1 && (!best || z.length > best.length)) best = z; });
      if (best) { var t = ZONE_ALIAS[best] || best; if (ZONE_REGION[t] !== undefined) return ZONE_REGION[t]; }
      return rankOf(v);
    };
    var rn = REGION_ORDER.concat(['أخرى']), rf = { cats: cats.filter(function (c) { return vs.some(function (v) { return cat(v.len) === c; }); }), regions: [], grand: 0 };
    rn.forEach(function (name, ri) {
      var m = {}, tot = 0;
      vs.forEach(function (v) {
        var sp = String(v.supp || v.support_location || '').trim();
        if (!sp || sp === '-' || sp === '—') return;
        if (placeRank(sp, v) !== ri) return;
        var o = m[sp] || (m[sp] = { place: sp, counts: {}, total: 0 }); var c = cat(v.len);
        o.counts[c] = (o.counts[c] || 0) + 1; o.total++; tot++;
      });
      var rows = Object.keys(m).map(function (k) { return m[k]; }).sort(function (x, y) { return y.total - x.total || x.place.localeCompare(y.place, 'ar'); });
      if (rows.length) { rf.regions.push({ name: name, rows: rows, total: tot }); rf.grand += tot; }
    });
    st.reinf = rf;

    return st;
  }
  function doPrint(cats, dateStr, withStats, withReady) {
    var d = buildPrint(cats, dateStr, withStats, withReady);
    if (!d.groups.length) { toast('لا توجد مراكب في الفئات المختارة', true); return; }
    var w = window.open('about:blank', '_blank');
    try { localStorage.setItem('fleet_status_print', JSON.stringify(d)); } catch (e) { toast('تعذر تجهيز الطباعة', true); return; }
    var url = '/public/print-fleet-status.html?key=fleet_status_print';
    if (w) w.location.href = url; else window.open(url, '_blank');
  }

  /* ───── نوافذ ───── */
  var CSS = '.fs-ov{position:fixed;inset:0;z-index:99990;background:#000a;display:flex;align-items:center;justify-content:center;padding:14px;direction:rtl}' +
    '.fs-box{background:#0d1424;color:#e8edf7;border:1px solid #c9a22755;border-radius:16px;width:min(560px,100%);max-height:92vh;overflow:auto;padding:20px;font-family:Cairo,Tahoma,sans-serif;box-shadow:0 20px 60px #000c}' +
    '.fs-box h3{margin:0 0 4px;color:#f2c94c;font-size:18px}.fs-box .sub{color:#8fa0bd;font-size:12.5px;margin-bottom:14px}' +
    '.fs-box label{display:block;font-size:13px;color:#b9c5db;margin:10px 0 5px;font-weight:700}' +
    '.fs-box textarea,.fs-box input[type=text],.fs-box input[type=date]{width:100%;background:#070b16;color:#fff;border:1px solid #2a3a5c;border-radius:10px;padding:10px;font:14px Cairo,Tahoma,sans-serif;box-sizing:border-box}' +
    '.fs-box textarea{min-height:120px;resize:vertical;line-height:1.7}' +
    '.fs-act{display:flex;gap:8px;margin-top:16px;justify-content:flex-start}' +
    '.fs-b{border:0;border-radius:10px;padding:9px 18px;font:800 13.5px Cairo,Tahoma,sans-serif;cursor:pointer}' +
    '.fs-b.p{background:linear-gradient(135deg,#f2c94c,#c9a227);color:#111}.fs-b.s{background:#1b2742;color:#cfd9ee}.fs-b:disabled{opacity:.5}' +
    '.fs-chk{display:flex;align-items:center;gap:8px;padding:8px 10px;background:#111a30;border-radius:9px;margin:5px 0;font-size:14px;cursor:pointer}' +
    '.fs-chk small{margin-inline-start:auto;color:#8fa0bd}' +
    '.fs-rowbtn{width:34px;height:34px;border-radius:10px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;background:rgba(16,185,129,.14);color:#10b981;border:1.5px solid rgba(16,185,129,.4);transition:.25s}' +
    '.fs-rowbtn:hover{background:#10b981;color:#06210f}.fs-rowbtn.has{background:#10b981;color:#06210f}' +
    '.fs-panel{margin:28px 0 40px;direction:rtl;font-family:Cairo,Tahoma,sans-serif;color:#e8edf7}' +
    '.fs-ph{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;margin-bottom:14px}' +
    '.fs-ph h2{margin:0;font-size:20px;color:#f2c94c}.fs-ph p{margin:2px 0 0;color:#8fa0bd;font-size:13px}' +
    '.fs-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:16px}' +
    '.fs-card{background:linear-gradient(160deg,#111a30,#0b1222);border:1px solid #c9a22733;border-radius:18px;padding:16px;position:relative;overflow:hidden}' +
    '.fs-card:before{content:"";position:absolute;inset:0 0 auto 0;height:3px;background:linear-gradient(90deg,#f2c94c,#c9a227,transparent)}' +
    '.fs-card h3{margin:0;font-size:17px;display:flex;justify-content:space-between;align-items:center}' +
    '.fs-pct{font-size:22px;font-weight:900;color:#34d399}.fs-pct.mid{color:#fbbf24}.fs-pct.low{color:#f87171}' +
    '.fs-st{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:12px 0}' +
    '.fs-st div{background:#0a1020;border-radius:10px;padding:8px;text-align:center;font-size:11.5px;color:#9fb0cc}' +
    '.fs-st b{display:block;font-size:20px}.fs-bar{height:7px;background:#1b2742;border-radius:6px;overflow:hidden}.fs-bar i{display:block;height:100%;background:linear-gradient(90deg,#10b981,#34d399)}' +
    '.fs-list{margin-top:12px;max-height:210px;overflow:auto;border-top:1px dashed #2a3a5c;padding-top:8px}' +
    '.fs-it{display:flex;gap:8px;align-items:flex-start;padding:7px 0;border-bottom:1px solid #16213a;font-size:12.5px}' +
    '.fs-it .nm{font-weight:800;white-space:nowrap}.fs-it .ds{color:#9fb0cc;flex:1}.fs-it button{background:#1b2742;color:#f2c94c;border:0;border-radius:8px;padding:4px 9px;cursor:pointer;font:700 11.5px Cairo,Tahoma,sans-serif}' +
    '.fs-cb{display:flex;gap:8px;margin-top:12px}.fs-cb .fs-b{flex:1;padding:8px}';
  function injectCss() { if (document.getElementById('fsCss')) return; var s = document.createElement('style'); s.id = 'fsCss'; s.textContent = CSS; document.head.appendChild(s); }
  function modal(html) {
    injectCss(); var ov = document.createElement('div'); ov.className = 'fs-ov'; ov.innerHTML = '<div class="fs-box">' + html + '</div>';
    ov.addEventListener('mousedown', function (e) { if (e.target === ov) ov.remove(); }); document.body.appendChild(ov); return ov;
  }

  function openEditor(id) {
    load(true).then(function () {
      var v = state.vessels.filter(function (x) { return key(x) === String(id); })[0];
      if (!v) { toast('المركب غير موجود', true); return; }
      var s = state.map[id] || {}, w = canWrite();
      var ov = modal('<h3>إجراءات المركب</h3><div class="sub">' + esc(v.num || '') + ' ' + esc(v.name || '') + ' — ' + esc(v.status || '') + (v.break ? ' — ' + esc(v.break) : '') + '</div>' +
        '<label>الإجراءات المتخذة</label><textarea id="fsProc" ' + (w ? '' : 'readonly') + ' placeholder="مثال: تم توجيه المركب إلى ميناء … لإجراء عملية الإصلاح…">' + esc(s.procedures || '') + '</textarea>' +
        '<div class="fs-act">' + (w ? '<button class="fs-b p" id="fsSave">💾 حفظ</button>' : '') + '<button class="fs-b s" id="fsClose">إغلاق</button></div>');
      ov.querySelector('#fsClose').onclick = function () { ov.remove(); };
      var sv = ov.querySelector('#fsSave');
      if (sv) sv.onclick = function () {
        sv.disabled = true;
        api('PUT', '/api/fleet-status/' + encodeURIComponent(id), { procedures: ov.querySelector('#fsProc').value, deadline: '' })
          .then(function () { toast('تم حفظ الإجراءات'); ov.remove(); return load(true); }).then(refreshUi)
          .catch(function (e) { sv.disabled = false; toast(e.message || 'فشل الحفظ', true); });
      };
    }).catch(function () { toast('تعذر تحميل البيانات', true); });
  }

  function openPrintDialog(pre) {
    load(true).then(function () {
      var rows = CATS.map(function (c) {
        var vs = state.vessels.filter(function (v) { return cat(v.len) === c; });
        var bad = vs.filter(function (v) { return v.status === 'معطب' || v.status === 'صيانة'; }).length;
        return vs.length ? '<label class="fs-chk"><input type="checkbox" class="fsCat" value="' + c + '" ' + (!pre || pre === c ? 'checked' : '') + '> ' + c + '<small>' + vs.length + ' مركب • ' + bad + ' غير صالح</small></label>' : '';
      }).join('');
      var ov = modal('<h3>🖨️ طباعة بيان حالة الأسطول</h3><div class="sub">كل فئة تُطبع في صفحة منفردة بنموذج «بيان في حالة …».</div>' + rows +
        '<label class="fs-chk" style="margin-top:12px"><input type="checkbox" id="fsReady" checked> 🚢 إضافة صفحة جاهزية الأسطول (جدولا الأصناف والأقاليم) في البداية</label>' +
        '<label class="fs-chk" style="margin-top:12px"><input type="checkbox" id="fsStats" checked> 📊 إضافة صفحة الإحصائيات التحليلية في النهاية</label>' +
        '<label>تاريخ البيان</label><input type="date" id="fsDate" value="' + new Date().toISOString().slice(0, 10) + '">' +
        '<div class="fs-act"><button class="fs-b p" id="fsGo">🖨️ معاينة وطباعة</button><button class="fs-b s" id="fsX">إلغاء</button></div>');
      ov.querySelector('#fsX').onclick = function () { ov.remove(); };
      ov.querySelector('#fsGo').onclick = function () {
        var cs = [].slice.call(ov.querySelectorAll('.fsCat:checked')).map(function (x) { return x.value; });
        if (!cs.length) { toast('اختر فئة واحدة على الأقل', true); return; }
        var dv = ov.querySelector('#fsDate').value, ws = ov.querySelector('#fsStats').checked, wr = ov.querySelector('#fsReady').checked; ov.remove(); doPrint(cs, dv, ws, wr);
      };
    }).catch(function () { toast('تعذر تحميل البيانات', true); });
  }

  /* ───── حقن واجهة صفحة الأسطول ───── */
  function decorateFleet() {
    var tb = document.querySelector('#fleetPrintBtn');
    if (tb && !document.getElementById('fsHeadBtn')) {
      var b = document.createElement('button'); b.id = 'fsHeadBtn'; b.className = tb.className;
      b.innerHTML = '<i class="fas fa-file-contract"></i> بيان الحالة'; b.title = 'طباعة بيان حالة الأسطول (صفحة لكل فئة)';
      b.addEventListener('click', function () { openPrintDialog(); }); tb.parentNode.insertBefore(b, tb.nextSibling);
    }
  }

  /* ───── لوحة الفئات أسفل الصيانة ───── */
  function decorateMaint() {
    var host = document.getElementById('page-maintenance');
    if (!host) return;
    var p = document.getElementById('fsMaintPanel');
    if (!p) { injectCss(); p = document.createElement('div'); p.id = 'fsMaintPanel'; p.className = 'fs-panel'; host.appendChild(p); }
    if (p.getAttribute('data-t') === String(state.loadedAt)) return;
    p.setAttribute('data-t', String(state.loadedAt));
    var cards = CATS.map(function (c) {
      var vs = state.vessels.filter(function (v) { return cat(v.len) === c; });
      if (!vs.length) return '';
      var bad = vs.filter(function (v) { return v.status === 'معطب'; }).length, mt = vs.filter(function (v) { return v.status === 'صيانة'; }).length, ok = vs.length - bad - mt;
      var pct = Math.round(ok / vs.length * 100);
      var list = vs.filter(function (v) { return v.status === 'معطب' || v.status === 'صيانة'; }).sort(function (a, b) { return String(a.num).localeCompare(String(b.num)); }).map(function (v) {
        var s = state.map[key(v)] || {};
        return '<div class="fs-it"><span class="nm">' + esc(v.num) + ' ' + esc(v.name) + '</span><span class="ds">' + esc(v.break || v.status) + (s.procedures ? ' — <span style="color:#34d399">' + esc(s.procedures.slice(0, 60)) + (s.procedures.length > 60 ? '…' : '') + '</span>' : '') + '</span><button data-fs-edit="' + esc(key(v)) + '">إجراءات</button></div>';
      }).join('') || '<div class="fs-it" style="color:#34d399">جميع مراكب الفئة صالحة ✅</div>';
      return '<div class="fs-card"><h3>' + c + '<span class="fs-pct ' + (pct < 50 ? 'low' : pct < 80 ? 'mid' : '') + '">' + pct + '%</span></h3>' +
        '<div class="fs-st"><div><b style="color:#f87171">' + bad + '</b>معطب</div><div><b style="color:#fbbf24">' + mt + '</b>صيانة</div><div><b style="color:#34d399">' + ok + '</b>صالح</div></div>' +
        '<div class="fs-bar"><i style="width:' + pct + '%"></i></div><div class="fs-list">' + list + '</div>' +
        '<div class="fs-cb"><button class="fs-b p" data-fs-print="' + c + '">🖨️ طباعة صفحة ' + c + '</button></div></div>';
    }).join('');
    p.innerHTML = '<div class="fs-ph"><div><h2>🗂️ بيان الحالة حسب الفئة</h2><p>لكل فئة صفحة منفردة جاهزة للطباعة بنموذج «بيان في حالة …»</p></div><button class="fs-b p" data-fs-print-all="1">🖨️ طباعة كل الفئات</button></div><div class="fs-grid">' + cards + '</div>';
  }
  document.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-fs-print],[data-fs-print-all],[data-fs-edit]'); if (!t) return;
    if (t.hasAttribute('data-fs-edit')) return openEditor(t.getAttribute('data-fs-edit'));
    if (t.hasAttribute('data-fs-print-all')) return openPrintDialog();
    load(false).then(function () { doPrint([t.getAttribute('data-fs-print')]); });
  });

  function refreshUi() { var p = document.getElementById('fsMaintPanel'); if (p) p.removeAttribute('data-t'); decorateFleet(); decorateMaint(); }
  var busy = false, timer = null;
  function tick() {
    if (busy) return;
    var needF = document.querySelector('#fleetPrintBtn'), needM = document.getElementById('page-maintenance');
    if (!needF && !needM) return;
    var fresh = state.loadedAt && Date.now() - state.loadedAt < 60000;
    if (fresh) { decorateFleet(); decorateMaint(); return; }
    if (!token()) return;
    busy = true; load(true).then(refreshUi).catch(function () {}).then(function () { busy = false; });
  }
  new MutationObserver(function () { clearTimeout(timer); timer = setTimeout(tick, 350); }).observe(document.documentElement, { childList: true, subtree: true });
  setInterval(tick, 20000); setTimeout(tick, 800);
  window.FleetStatus = {
    openEditor: openEditor, print: openPrintDialog,
    get: function (id) { return load(true).then(function () { return state.map[String(id)] || null; }); },
    save: function (id, proc, dl) {
      id = String(id); proc = (proc || '').trim(); dl = (dl || '').trim();
      var ex = state.map[id];
      if (!proc && !dl && !ex) return Promise.resolve();
      return api('PUT', '/api/fleet-status/' + encodeURIComponent(id), { procedures: proc, deadline: dl }).then(function () { return load(true); }).then(refreshUi);
    }
  };
})();
