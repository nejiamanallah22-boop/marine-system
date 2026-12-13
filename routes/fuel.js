/**
 * routes/fuel.js v8 — محرك التدقيق لوثائق تموين المحروقات
 * - دعم المحرك الواحد والمحركين والثلاثة محركات (أيمن · أوسط · أيسر).
 * - المعيار: لا يُعتمد إلا بعد 3 وثائق سليمة (وسيط Median). المعدل = المستهلك ÷ ساعات العمل؛ ومع محركين أو أكثر ساعات العمل = مجموع عدّادات المحركات (معدل المحرك الواحد).
 * - السرقة: تجاوز المعيار المعتمد فقط (وليس Actual > L).
 * - توازن المعادلة: (بطاقة لتر + خزان + مستهلكة) = (المرحَّل من الوثيقة السابقة + المقرر) — الإضافي لا يدخل المعادلة.
 * - البطاقة تُدخل بالدينار أو باللتر.
 * - اختلال المعادلة وحده لا يمنع تعلّم المعيار ولا يجعل الوثيقة مشبوهة.
 */
const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const Vessel = require('../models/Vessel');
const FuelDocument = require('../models/FuelDocument');

let authenticateAccessToken, csrfProtection, normalizeRole = r => String(r || '');
let addLog = async () => {};
let _app = null; // لصلاحيات الإجراءات التفصيلية (view/edit/delete) — تُقرأ عند كل طلب، بلا اعتماد على ترتيب تحميل الملفات
const csrf = (req, res, next) => csrfProtection(req, res, next);

const SERVER_VERSION = 'fuel-v8-3engines';
console.log('✅ [FUEL] ' + SERVER_VERSION + ' loaded');
const PRICES = { gasoil: 1.998, benzine: 2.525 };
const MAX_SENSIBLE_RATE = 35;

const WRITE_ROLES = ['admin', 'manager', 'editor', 'maintenance_unit'];
const DELETE_ROLES = ['admin', 'manager'];
const PRIVILEGED = ['admin', 'manager'];
const FRAUD_THRESHOLD = 60;
const WARN_THRESHOLD = 30;

const LEARN_MIN_OWN = 3;
const LEARN_MIN_CATEGORY = 3;
const BALANCE_TOLERANCE = 2;

const WEIGHTS = {
  METER_ROLLBACK: 70, TANK_OVERFLOW: 70, PHANTOM_TRIP: 65, TANK_BALANCE: 55,
  CARD_INSUFFICIENT: 50, RATE_THEFT: 70, DOUBLE_DIP: 45,
  VOLUME_INFLATION: 40, HOURS_MISMATCH: 35, CONSUMPTION_GAP: 35,
  BALANCE_MISMATCH: 30, STAT_ANOMALY: 25, METER_GAP: 20
};

const n = v => { const x = Number(v); return Number.isFinite(x) ? x : NaN; };
const r2 = v => Math.round(v * 100) / 100;
const r3 = v => Math.round(v * 1000) / 1000;
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const roleOf = req => normalizeRole(req.user && req.user.role);
const isPrivileged = req => PRIVILEGED.includes(roleOf(req));
const canWrite = req => WRITE_ROLES.includes(roleOf(req));
const canDelete = req => DELETE_ROLES.includes(roleOf(req));
const validId = s => typeof s === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(s);
const isOid = s => typeof s === 'string' && /^[a-f0-9]{24}$/i.test(s);
const fail = (res, err, where) => { console.error('❌ [FUEL] ' + where + ':', err && err.message); res.status(500).json({ error: 'خطأ في الخادم' }); };

// ⚙️ صلاحيات الإجراءات التفصيلية لكل مستخدم — قيد إضافي فوق نظام الأدوار أعلاه
async function actionOk(req, action) {
  const h = _app && _app.locals && _app.locals.pageAccess;
  if (!h || !h.hasAction) return true; // النظام غير محمَّل بعد = لا قيد إضافي
  try { return await h.hasAction(req.user, 'fuel', action); } catch (e) { return true; }
}

async function findVessel(boatId) {
  if (!validId(boatId)) return null;
  const q = isOid(boatId) && mongoose.Types.ObjectId.isValid(boatId)
    ? { $or: [{ id: boatId }, { _id: boatId }] } : { id: boatId };
  return Vessel.findOne(q).lean();
}
const idsOf = v => [v.id, String(v._id)].filter(Boolean);
const allowed = (req, v) => isPrivileged(req) || !req.user.region || v.region === req.user.region;

async function loadVessel(req, res) {
  const v = await findVessel(req.params.boatId);
  if (!v || !allowed(req, v)) { res.status(404).json({ error: 'المركب غير موجود' }); return null; }
  return v;
}

async function siblingsOf(req, v) {
  if (!v.cat) return [];
  const q = { cat: v.cat, _id: { $ne: v._id }, status: { $ne: 'طرح' } };
  if (req && !isPrivileged(req) && req.user.region) q.region = req.user.region;
  return Vessel.find(q).select('id name').lean();
}

async function cleanRates(ids, excludeId) {
  const q = {
    boatId: { $in: ids },
    isFraud: false,
    totalActualRate: { $gt: 0, $lt: MAX_SENSIBLE_RATE },
    // وثيقة سليمة: خطرها منخفض، أو لم تخالف إلا معادلة التوازن (تنبيه إداري لا يمنع التعلّم)
    $or: [{ riskScore: { $lt: WARN_THRESHOLD } }, { violations: { $size: 1, $all: ['BALANCE_MISMATCH'] } }]
  };
  if (excludeId) q._id = { $ne: excludeId };
  const docs = await FuelDocument.find(q).select('totalActualRate').limit(500).lean();
  return docs.map(d => d.totalActualRate);
}

async function effectiveStandard(v, req, excludeId) {
  const manual = Number(v.standardRate) || 0;
  if (manual > 0 && manual < MAX_SENSIBLE_RATE)
    return { rate: manual, source: 'manual', basedOn: 0, minRequired: LEARN_MIN_OWN };

  const own = await cleanRates(idsOf(v), excludeId);
  if (own.length >= LEARN_MIN_OWN)
    return { rate: r2(median(own)), source: 'learned', basedOn: own.length, minRequired: LEARN_MIN_OWN };

  const sibs = await siblingsOf(req, v);
  if (sibs.length) {
    const rs = await cleanRates([].concat(...sibs.map(s => [s.id, String(s._id)].filter(Boolean))), excludeId);
    if (rs.length >= LEARN_MIN_CATEGORY)
      return { rate: r2(median(rs)), source: 'category', basedOn: rs.length, minRequired: LEARN_MIN_CATEGORY };
  }
  return { rate: 0, source: 'learning', basedOn: own.length, minRequired: LEARN_MIN_OWN };
}

const cardLitersOf = d => {
  const price = Number(d.price || d.fuelPrice) || 0;
  if (d.cardLiters != null && Number.isFinite(Number(d.cardLiters))) return Number(d.cardLiters);
  return price > 0 ? (Number(d.cardDinars) || 0) / price : 0;
};

// المعادلة: بطاقة(لتر) + خزان + مستهلك = المرحَّل + المقرر   (الإضافي لا يدخل)
// opening = null عند أول وثيقة (لا مرحَّل معروف) فلا يُفحص التوازن
function checkBalance(d, opening) {
  const cardL = cardLitersOf(d);
  const tank = Number(d.remainingTank) || 0;
  const actual = Number(d.actualConsumedLiters) || 0;
  const quota = Number(d.quota) || 0;
  const known = opening != null;
  const left = r2(cardL + tank + actual);
  const right = r2((known ? opening : 0) + quota);
  const diff = known ? r2(left - right) : 0;
  return { left, right, diff, known, opening: known ? r2(opening) : null, ok: !known || Math.abs(diff) <= BALANCE_TOLERANCE };
}

function readEngine(e, label) {
  const tag = label ? ' المحرك ' + label : ' المحرك';
  if (!e || typeof e !== 'object') return { err: 'بيانات' + tag + ' ناقصة' };
  const s = n(e.startHours), t = n(e.endHours);
  if (!(s >= 0 && s <= 1e7)) return { err: 'عداد بداية' + tag + ' غير صالح' };
  if (!(t >= 0 && t <= 1e7)) return { err: 'عداد نهاية' + tag + ' غير صالح' };
  if (t < s) return { err: 'عداد نهاية' + tag + ' أقل من البداية' };
  return { startHours: r2(s), endHours: r2(t), usedHours: r2(t - s) };
}
const startOf = e => (e && e.startHours != null ? e.startHours : null);
const endOf = e => (e ? (e.endHours != null ? e.endHours : (e.totalHours > 0 ? e.totalHours : null)) : null);

function parseDoc(b, v) {
  const date = new Date(b.date);
  if (isNaN(date) || date.getTime() > Date.now() + 864e5 || date.getTime() < new Date('2000-01-01').getTime()) return { err: 'تاريخ غير صالح' };

  const fuelType = b.fuelType === 'benzine' ? 'benzine' : 'gasoil';
  const price = PRICES[fuelType];

  const Q = n(b.quota);
  if (!(Q >= 0 && Q <= 1e6)) return { err: 'المقرر غير صالح' };

  const Extra = n(b.extraLiters) || 0;
  if (!(Extra >= 0 && Extra <= 1e6)) return { err: 'الكمية الإضافية غير صالحة' };

  const IncomingD = n(b.incomingDinars) || 0;
  if (!(IncomingD >= 0 && IncomingD <= 1e7)) return { err: 'المبلغ الوارد غير صالح' };
  const IncomingL = r2(IncomingD / price);

  const L = n(b.docTotalLiters), H = n(b.docTotalHours), T = n(b.remainingTank);
  let C = n(b.cardDinars);
  const CL = n(b.cardLiters);
  if (!(C >= 0) && CL >= 0) C = r3(CL * price);          // أُدخلت باللتر فقط
  const cardLiters = CL >= 0 ? r2(CL) : (C >= 0 && price > 0 ? r2(C / price) : 0);
  const Actual = n(b.actualConsumedLiters);

  if (!(L > 0 && L <= 1e6)) return { err: 'الكمية المطلوبة غير صالحة' };
  if (!(Actual > 0 && Actual <= 1e6)) return { err: 'الكمية المستهلكة غير صالحة ويجب أن تكون أكبر من صفر' };
  if (!(H > 0 && H <= 1e5)) return { err: 'ساعات العمل غير صالحة' };
  if (!(T >= 0 && T <= v.tankCapacity)) return { err: 'الباقي بالخزان غير صالح (من 0 إلى سعة الخزان)' };
  if (!(C >= 0 && C <= 1e7)) return { err: 'رصيد البطاقة غير صالح' };

  // عدد المحركات يُحدَّد لكل وثيقة (من النموذج)، وإلا يؤخذ من إعدادات المركب
  const nEng = [1, 2, 3].includes(Number(b.engineCount)) ? Number(b.engineCount) : ([1, 2, 3].includes(Number(v.engineCount)) ? Number(v.engineCount) : 1);
  const twin = nEng >= 2;
  const right = readEngine(b.engines && b.engines.right, twin ? 'الأيمن' : '');
  if (right.err) return { err: right.err };

  let center = null;
  if (nEng === 3) { center = readEngine(b.engines && b.engines.center, 'الأوسط'); if (center.err) return { err: center.err }; }
  let left = null;
  if (twin) { left = readEngine(b.engines && b.engines.left, 'الأيسر'); if (left.err) return { err: left.err }; }

  const documentNumber = typeof b.documentNumber === 'string' ? b.documentNumber.replace(/[<>]/g, '').trim().slice(0, 40) : '';

  return {
    input: {
      date, fuelType, quota: Q, extraLiters: Extra,
      incomingDinars: IncomingD, incomingLiters: IncomingL,
      actualConsumedLiters: Actual, docTotalHours: H, docTotalLiters: L,
      remainingTank: T, cardDinars: C, cardLiters, price, documentNumber,
      engines: { right, center, left }, twin, engineCount: nEng
    }
  };
}

const docFields = (d, a) => ({
  date: d.date, documentNumber: d.documentNumber,
  fuelType: d.fuelType, quota: d.quota,
  extraLiters: d.extraLiters, incomingDinars: d.incomingDinars, incomingLiters: d.incomingLiters,
  actualConsumedLiters: d.actualConsumedLiters,
  docTotalLiters: d.docTotalLiters, docTotalHours: d.docTotalHours,
  remainingTank: r2(d.remainingTank), cardDinars: r3(d.cardDinars),
  cardLiters: r2(a.cardL), fuelPrice: d.price, tankAfter: r2(d.remainingTank + d.docTotalLiters),
  engineCount: d.engineCount || (d.twin ? 2 : 1),
  engines: { right: d.engines.right, center: d.engines.center || null, left: d.engines.left || null },
  totalActualRate: r2(a.rate), actualConsumption: a.consumed,
  riskScore: a.score, isFraud: a.isFraud, fraudReason: a.reason, violations: a.rules,
  balanceLeft: a.balance.left, balanceRight: a.balance.right,
  balanceDiff: a.balance.diff, balanceOk: a.balance.ok,
  excessLiters: a.stealInfo ? a.stealInfo.excessLiters : 0,
  excessDinars: a.stealInfo ? a.stealInfo.excessDinars : 0,
  ratePct: a.stealInfo ? a.stealInfo.ratePct : null
});

function computeExcess(rate, std, hours, price) {
  if (!(std > 0) || !(rate > std) || !(hours > 0)) {
    return { excessLiters: 0, excessDinars: 0, ratePct: std > 0 ? r2(rate / std * 100) : null };
  }
  const excessLiters = r2((rate - std) * hours);
  const excessDinars = r3(excessLiters * (price || 0));
  return { excessLiters, excessDinars, ratePct: r2(rate / std * 100) };
}

async function runAudit(vessel, d, opts = {}) {
  const hits = {};
  const add = (rule, msg) => { hits[rule] = hits[rule] ? hits[rule] + ' ؛ ' + msg : msg; };
  const ids = idsOf(vessel);
  const base = { boatId: { $in: ids } };
  if (opts.excludeId) base._id = { $ne: opts.excludeId };
  const std = Number(opts.std) || 0;
  const tank = Number(vessel.tankCapacity) || 0;

  const L = d.docTotalLiters, Actual = d.actualConsumedLiters, H = d.docTotalHours;
  const T = d.remainingTank, C = d.cardDinars, price = d.price;
  const rate = H > 0 ? Actual / H : 0;
  const cardL = cardLitersOf(d);

  const used = [d.engines.right, d.engines.center, d.engines.left].filter(Boolean).map(e => e.usedHours);
  // محرك واحد: ساعات العمل = عدّاده. محركان فأكثر: ساعات العمل = مجموع عدّادات المحركات، فيصبح المعدل = المستهلك ÷ المجموع (معدل المحرك الواحد) وهو أساس المعيار
  const refHours = used.length > 1 ? used.reduce((x, y) => x + y, 0) : (used.length ? used[0] : 0);
  if (Math.abs(refHours - H) > 0.5) add('HOURS_MISMATCH', 'ساعات العمل (' + H + ') لا تطابق ' + (used.length > 1 ? 'مجموع ساعات عدّادات المحركات (' : 'ساعات العدّاد (') + r2(refHours) + ')');

  // ⚠️ تنبيه: حُذف فحص "تجاوز سعة الخزان" لأن سعة الخزان غالباً رقم تقديري يُدخله المستخدم يدوياً
  // وليس قيمة مضبوطة بدقة، فلا يصلح أساساً لرفع علم غش أو عرض رسالة قاطعة.

  if (L * price > C + price) add('CARD_INSUFFICIENT', 'كلفة ' + L + ' لتر = ' + r3(L * price) + ' د.ت تتجاوز رصيد البطاقة ' + r3(C) + ' د.ت (= ' + r2(cardL) + ' لتر)');

  let stealInfo = null;
  if (std > 0 && rate > std * 1.001) {
    stealInfo = computeExcess(rate, std, H, price);
    const pctOver = r2((rate / std - 1) * 100);
    add('RATE_THEFT',
      '🚨 سرقة: المعدل ' + r2(rate) + ' لتر/س يتجاوز المعيار ' + std +
      ' بنسبة ' + pctOver + '% — وقود مُبالغ فيه: ' + stealInfo.excessLiters + ' لتر (' + stealInfo.excessDinars + ' د.ت)');
  }

  if (tank > 0 && L >= 0.9 * tank && H < 10) add('VOLUME_INFLATION', 'تعبئة ≥ 90% من الخزان مقابل أقل من 10 ساعات');

  const t = d.date.getTime();
  if ((vessel.inactivePeriods || []).some(p => p.from && t >= new Date(p.from).getTime() && (!p.to || t <= new Date(p.to).getTime())))
    add('PHANTOM_TRIP', 'الوثيقة داخل فترة توقف مسجلة للمركب');

  const [prev, next] = await Promise.all([
    FuelDocument.findOne(Object.assign({}, base, { date: { $lt: d.date } })).sort({ date: -1 }).lean(),
    FuelDocument.findOne(Object.assign({}, base, { date: { $gt: d.date } })).sort({ date: 1 }).lean()
  ]);

  // معادلة التوازن مع المرحَّل من الوثيقة السابقة (خزان + بطاقة)
  const opening = prev ? (Number(prev.remainingTank) || 0) + cardLitersOf(prev) : null;
  const balance = checkBalance(d, opening);
  if (!balance.ok) {
    const kind = balance.diff > 0 ? 'فائض' : 'نقص';
    add('BALANCE_MISMATCH',
      'هناك ' + kind + ' غير مفسَّر في الكمية مقداره ' + Math.abs(balance.diff) + ' لتر بين ما تمّ الإبلاغ عنه (البطاقة والخزان والمستهلكة) وما يُفترض حسابياً (المرحَّل والمقرر).');
  }
  [['right', 'الأيمن'], ['center', 'الأوسط'], ['left', 'الأيسر']].forEach(([side, label]) => {
    const cur = d.engines[side]; if (!cur) return;
    const pEnd = endOf(prev && prev.engines && prev.engines[side]);
    const qStart = startOf(next && next.engines && next.engines[side]);
    const tagE = (d.engines.left || d.engines.center) ? ' (' + label + ')' : '';
    if (pEnd != null) {
      if (cur.startHours < pEnd - 0.5) add('METER_ROLLBACK', 'بداية العداد' + tagE + ' ' + cur.startHours + ' أقل من نهاية الوثيقة السابقة ' + pEnd);
      else if (cur.startHours > pEnd + 0.5) add('METER_GAP', r2(cur.startHours - pEnd) + ' ساعة غير موثقة منذ الوثيقة السابقة' + tagE);
    }
    if (qStart != null && cur.endHours > qStart + 0.5) add('METER_ROLLBACK', 'نهاية العداد' + tagE + ' ' + cur.endHours + ' أكبر من بداية الوثيقة اللاحقة ' + qStart);
  });

  let consumed = null;
  if (prev && prev.remainingTank != null) {
    let afterPrev = prev.remainingTank + (prev.docTotalLiters || 0);
    if (tank > 0) afterPrev = Math.min(afterPrev, tank);
    consumed = r2(afterPrev - T);
    if (consumed < -1) add('TANK_BALANCE', 'الباقي بالخزان (' + T + ') أكبر مما يسمح به رصيد الوثيقة السابقة (' + r2(afterPrev) + ')');
    else if (std > 0 && H > 0 && consumed > std * H * 1.25)
      add('CONSUMPTION_GAP', 'الاستهلاك المحسوب من الخزان (' + consumed + ' لتر) يتجاوز المتوقع (' + r2(std * H) + ') بأكثر من 25%');
  }

  const dupQ = [{ date: { $gte: d.date, $lt: new Date(t + 864e5) } }];
  if (d.documentNumber) dupQ.push({ documentNumber: d.documentNumber });
  if (await FuelDocument.exists(Object.assign({}, base, { $or: dupQ }))) add('DOUBLE_DIP', 'وثيقة أخرى بنفس التاريخ أو الرقم لهذا المركب');

  const hist = await FuelDocument.find(Object.assign({}, base, { isFraud: false })).sort({ date: -1 }).limit(50).select('totalActualRate').lean();
  const rs = hist.map(h => h.totalActualRate).filter(x => x > 0 && x < MAX_SENSIBLE_RATE);
  if (rs.length >= 5) {
    const m = rs.reduce((a, b) => a + b, 0) / rs.length;
    const sd = Math.sqrt(rs.reduce((a, b) => a + (b - m) ** 2, 0) / rs.length);
    if (sd > 0 && Math.abs(rate - m) / sd > 3) add('STAT_ANOMALY', 'المعدل ' + r2(rate) + ' منحرف إحصائياً عن متوسط المركب ' + r2(m));
  }

  const rules = Object.keys(hits);
  let score = Math.min(100, rules.reduce((s, k) => s + (WEIGHTS[k] || 0), 0));
  if (stealInfo && stealInfo.excessLiters > 0) score = Math.min(100, score + 50);

  return {
    rate, rules, score, consumed, cardL, stealInfo, balance,
    isFraud: score > FRAUD_THRESHOLD,
    reason: rules.map(k => hits[k]).join(' | ')
  };
}

async function reauditFrom(v, req, fromDate) {
  try {
    const std = await effectiveStandard(v, req);
    const docs = await FuelDocument.find({ boatId: { $in: idsOf(v) }, date: { $gte: fromDate } }).sort({ date: 1 }).limit(200).lean();
    for (const d of docs) {
      const e = d.engines || {};
      if (d.remainingTank == null || d.cardDinars == null || !e.right || e.right.startHours == null) continue;
      const input = {
        date: new Date(d.date), fuelType: d.fuelType || 'gasoil', quota: d.quota || 0,
        extraLiters: d.extraLiters || 0, incomingDinars: d.incomingDinars || 0,
        incomingLiters: d.incomingLiters || 0,
        actualConsumedLiters: d.actualConsumedLiters || d.docTotalLiters,
        docTotalHours: d.docTotalHours, docTotalLiters: d.docTotalLiters,
        remainingTank: d.remainingTank, cardDinars: d.cardDinars, cardLiters: d.cardLiters,
        price: d.fuelPrice || PRICES[d.fuelType || 'gasoil'],
        documentNumber: d.documentNumber || '',
        engines: { right: e.right, center: e.center || null, left: e.left || null },
        twin: (d.engineCount || 1) >= 2, engineCount: d.engineCount || 1
      };
      const a = await runAudit(v, input, { std: std.rate, excludeId: d._id });
      await FuelDocument.updateOne({ _id: d._id }, { $set: {
        riskScore: a.score, isFraud: a.isFraud, fraudReason: a.reason,
        violations: a.rules, actualConsumption: a.consumed, totalActualRate: r2(a.rate),
        balanceLeft: a.balance.left, balanceRight: a.balance.right,
        balanceDiff: a.balance.diff, balanceOk: a.balance.ok,
        excessLiters: a.stealInfo ? a.stealInfo.excessLiters : 0,
        excessDinars: a.stealInfo ? a.stealInfo.excessDinars : 0,
        ratePct: a.stealInfo ? a.stealInfo.ratePct : null
      }});
    }
  } catch (e) { console.error('❌ [FUEL] reaudit:', e.message); }
}

async function getDoc(req, res) {
  const id = req.params.docId;
  if (!isOid(id)) { res.status(400).json({ error: 'معرّف غير صالح' }); return null; }
  const doc = await FuelDocument.findOne({ _id: id }).lean();
  const v = doc && await findVessel(doc.boatId);
  if (!doc || !v || !allowed(req, v)) { res.status(404).json({ error: 'الوثيقة غير موجودة' }); return null; }
  return { doc, v };
}
const snapshot = d => ({
  date: d.date, documentNumber: d.documentNumber, fuelType: d.fuelType, quota: d.quota,
  extraLiters: d.extraLiters, incomingDinars: d.incomingDinars,
  actualConsumedLiters: d.actualConsumedLiters, docTotalLiters: d.docTotalLiters,
  docTotalHours: d.docTotalHours, remainingTank: d.remainingTank, cardDinars: d.cardDinars,
  engines: d.engines, riskScore: d.riskScore, isFraud: d.isFraud
});
const logDoc = (req, action, v, d, details) => addLog({
  userId: req.user.id, userName: req.user.name, action, resource: 'fuel-document',
  resourceId: String(d._id), resourceName: v.name + ' — ' + new Date(d.date).toISOString().slice(0, 10),
  status: 'success', ip: req.ip, requestId: req.requestId, details
});

router.get('/standards/:boatId', async (req, res) => {
  try {
    const v = await loadVessel(req, res); if (!v) return;
    const sd = await effectiveStandard(v, req);
    res.json({
      engineCount: v.engineCount || 1, tankCapacity: v.tankCapacity || 0,
      standardRate: sd.rate,
      standardSource: sd.source, standardBasedOn: sd.basedOn,
      standardMinRequired: sd.minRequired,
      vesselName: v.name || '', vesselNum: v.num || '',
      serverVersion: SERVER_VERSION,
      basedOn: sd.basedOn, source: sd.source,
      manualRate: Number(v.standardRate) || 0, fuelPrice: PRICES.gasoil
    });
  } catch (e) { fail(res, e, 'standards'); }
});

router.post('/documents', csrf, async (req, res) => {
  try {
    if (!canWrite(req)) return res.status(403).json({ error: 'ليس لديك صلاحية التسجيل' });
    if (!(await actionOk(req, 'edit'))) return res.status(403).json({ error: 'ليس لديك صلاحية التسجيل (صلاحية مخصّصة)' });
    const b = req.body || {};
    const v = await findVessel(String(b.boatId || ''));
    if (!v || !allowed(req, v)) return res.status(404).json({ error: 'المركب غير موجود' });
    if (!(v.tankCapacity > 0)) return res.status(400).json({ error: 'المركب غير مهيأ: أدخل سعة الخزان أولاً' });
    const p = parseDoc(b, v); if (p.err) return res.status(400).json({ error: p.err });

    const sd = await effectiveStandard(v, req);
    const a = await runAudit(v, p.input, { std: sd.rate });
    const doc = await FuelDocument.create(Object.assign({ boatId: v.id || String(v._id), createdBy: req.user.id }, docFields(p.input, a)));
    res.status(201).json({
      ok: true, id: doc._id, riskScore: a.score, isFraud: a.isFraud,
      fraudReason: a.reason, violations: a.rules,
      standardRate: sd.rate, standardSource: sd.source, standardBasedOn: sd.basedOn,
      excessLiters: a.stealInfo ? a.stealInfo.excessLiters : 0,
      excessDinars: a.stealInfo ? a.stealInfo.excessDinars : 0,
      balanceOk: a.balance.ok, balanceDiff: a.balance.diff
    });
  } catch (e) { fail(res, e, 'create'); }
});

router.put('/documents/:docId', csrf, async (req, res) => {
  try {
    if (!canWrite(req)) return res.status(403).json({ error: 'ليس لديك صلاحية التعديل' });
    if (!(await actionOk(req, 'edit'))) return res.status(403).json({ error: 'ليس لديك صلاحية التعديل (صلاحية مخصّصة)' });
    const found = await getDoc(req, res); if (!found) return;
    const { doc, v } = found;
    const p = parseDoc(req.body || {}, v); if (p.err) return res.status(400).json({ error: p.err });

    const sd = await effectiveStandard(v, req, doc._id);
    const a = await runAudit(v, p.input, { std: sd.rate, excludeId: doc._id });
    const before = snapshot(doc);
    await FuelDocument.updateOne({ _id: doc._id }, {
      $set: Object.assign(docFields(p.input, a), { editedAt: new Date(), editedBy: req.user.id }),
      $inc: { editCount: 1 },
      $push: { history: { $each: [{ at: new Date(), by: req.user.id, byName: req.user.name || req.user.username || '', before }], $slice: -20 } }
    });
    await reauditFrom(v, req, new Date(Math.min(new Date(doc.date).getTime(), p.input.date.getTime())));
    await logDoc(req, 'update', v, doc, { before, after: snapshot(Object.assign({}, p.input, { riskScore: a.score, isFraud: a.isFraud })) });
    res.json({ ok: true, riskScore: a.score, isFraud: a.isFraud, fraudReason: a.reason, violations: a.rules,
      standardRate: sd.rate, standardSource: sd.source, standardBasedOn: sd.basedOn,
      excessLiters: a.stealInfo ? a.stealInfo.excessLiters : 0,
      excessDinars: a.stealInfo ? a.stealInfo.excessDinars : 0,
      balanceOk: a.balance.ok, balanceDiff: a.balance.diff });
  } catch (e) { fail(res, e, 'update'); }
});

router.delete('/documents/:docId', csrf, async (req, res) => {
  try {
    if (!canDelete(req)) return res.status(403).json({ error: 'الحذف للمسؤول والمدير فقط' });
    if (!(await actionOk(req, 'delete'))) return res.status(403).json({ error: 'ليس لديك صلاحية الحذف (صلاحية مخصّصة)' });
    const found = await getDoc(req, res); if (!found) return;
    const { doc, v } = found;
    await FuelDocument.deleteOne({ _id: doc._id });
    await reauditFrom(v, req, new Date(doc.date));
    await logDoc(req, 'delete', v, doc, { deleted: snapshot(doc) });
    res.json({ ok: true });
  } catch (e) { fail(res, e, 'delete'); }
});

router.get('/documents/:boatId', async (req, res) => {
  try {
    const v = await loadVessel(req, res); if (!v) return;
    const q = { boatId: { $in: idsOf(v) } };
    const { start, end } = req.query;
    if (start || end) {
      const s = new Date(String(start || '2000-01-01')), e = new Date(String(end || '2100-01-01'));
      if (isNaN(s) || isNaN(e)) return res.status(400).json({ error: 'تاريخ غير صالح' });
      q.date = { $gte: s, $lt: new Date(e.getTime() + 864e5) };
    }
    res.json(await FuelDocument.find(q).select('-history').sort({ date: -1 }).limit(1000).lean());
  } catch (e) { fail(res, e, 'list'); }
});

// إعادة تدقيق كل وثائق المركب (بعد تغيير المعادلة) — للمسؤول والمدير. تُشغَّل مرتين ليستقر المعيار المتعلَّم
router.post('/reaudit/:boatId', csrf, async (req, res) => {
  try {
    if (!isPrivileged(req)) return res.status(403).json({ error: 'للمسؤول والمدير فقط' });
    const v = await loadVessel(req, res); if (!v) return;
    await reauditFrom(v, req, new Date('2000-01-01'));
    await reauditFrom(v, req, new Date('2000-01-01'));
    const sd = await effectiveStandard(v, req);
    res.json({ ok: true, standardRate: sd.rate, standardSource: sd.source, standardBasedOn: sd.basedOn });
  } catch (e) { fail(res, e, 'reaudit'); }
});

router.get('/audit-report/:boatId', async (req, res) => {
  try {
    const v = await loadVessel(req, res); if (!v) return;
    const docs = await FuelDocument.find({ boatId: { $in: idsOf(v) } }).select('-history').lean();
    let liters = 0, hours = 0, risk = 0, flagged = 0, warned = 0, theftCount = 0, totalExcessL = 0, totalExcessD = 0;
    const byRule = {};
    docs.forEach(d => {
      liters += d.docTotalLiters || 0; hours += d.docTotalHours || 0; risk += d.riskScore || 0;
      if (d.isFraud) flagged++; else if ((d.riskScore || 0) >= WARN_THRESHOLD) warned++;
      if (d.excessLiters > 0) { theftCount++; totalExcessL += d.excessLiters; totalExcessD += d.excessDinars || 0; }
      (d.violations || []).forEach(k => { byRule[k] = (byRule[k] || 0) + 1; });
    });
    const sd = await effectiveStandard(v, req);
    const std = sd.rate, tank = Number(v.tankCapacity) || 0;
    const t = {
      docs: docs.length, totalHours: r2(hours), avgHours: docs.length ? r2(hours / docs.length) : 0,
      requestedLiters: r2(liters), avgRisk: docs.length ? r2(risk / docs.length) : 0, flagged, warned,
      theftCount, totalExcessLiters: r2(totalExcessL), totalExcessDinars: r3(totalExcessD),
      expectedLiters: null, varianceLiters: null, variancePct: null, excessLiters: null,
      balanceLiters: null, balancePct: null,
      lastRemainingTank: null, cardDinars: null, cardLiters: null, fuelPrice: PRICES.gasoil,
      standard: { rate: std, source: sd.source, basedOn: sd.basedOn, minRequired: sd.minRequired }
    };
    if (std > 0 && docs.length) {
      t.expectedLiters = r2(std * hours);
      t.varianceLiters = r2(liters - t.expectedLiters);
      t.variancePct = t.expectedLiters > 0 ? r2(t.varianceLiters / t.expectedLiters * 100) : null;
      t.excessLiters = Math.max(0, t.varianceLiters);
    }
    const latest = docs.slice().sort((a, b) => new Date(b.date) - new Date(a.date))[0];
    if (latest) {
      t.lastRemainingTank = latest.remainingTank != null ? latest.remainingTank : null;
      t.cardDinars = latest.cardDinars != null ? latest.cardDinars : null;
      t.cardLiters = latest.cardLiters != null ? latest.cardLiters : null;
    }
    if (tank > 0) {
      if (latest && latest.tankAfter != null) t.balanceLiters = r2(Math.min(tank, latest.tankAfter));
      else if (t.expectedLiters != null) t.balanceLiters = r2(Math.min(tank, Math.max(0, liters - t.expectedLiters)));
      if (t.balanceLiters != null) t.balancePct = r2(t.balanceLiters / tank * 100);
    }
    res.json({ vessel: { id: v.id || String(v._id), name: v.name }, totals: t, byRule });
  } catch (e) { fail(res, e, 'audit-report'); }
});

router.get('/auto-standard/:boatId', async (req, res) => {
  try {
    const v = await loadVessel(req, res); if (!v) return;
    const sibs = await siblingsOf(req, v);
    const ids = idsOf(v).concat(...sibs.map(s => [s.id, String(s._id)].filter(Boolean)));
    let rs = await cleanRates(ids);
    if (rs.length < LEARN_MIN_OWN) return res.json({
      autoRate: 0,
      message: 'لا توجد بيانات كافية (يلزم ' + LEARN_MIN_OWN + ' وثائق سليمة على الأقل، المتوفر: ' + rs.length + ')',
      basedOn: rs.length, minRequired: LEARN_MIN_OWN
    });
    const stat = a => { const m = a.reduce((x, y) => x + y, 0) / a.length; return { m, sd: Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length) }; };
    let s = stat(rs); const before = rs.length;
    if (s.sd > 0) { rs = rs.filter(x => Math.abs(x - s.m) <= 2 * s.sd); s = stat(rs); }
    res.json({ autoRate: r2(s.m), category: v.cat || 'المركب نفسه', basedOn: rs.length, excluded: before - rs.length, stdDev: r2(s.sd),
      caution: rs.length < 5 ? 'عينة صغيرة، راجع النتيجة قبل الاعتماد' : '' });
  } catch (e) { fail(res, e, 'auto-standard'); }
});

router.get('/compare-vessel/:boatId', async (req, res) => {
  try {
    const v = await loadVessel(req, res); if (!v) return;
    const sibs = await siblingsOf(req, v);
    if (!sibs.length) return res.status(404).json({ success: false, error: 'لا يوجد مركب مشابه' });
    const agg = async ids => {
      const d = await FuelDocument.find({ boatId: { $in: ids } }).select('docTotalHours docTotalLiters').lean();
      const h = d.reduce((x, y) => x + (y.docTotalHours || 0), 0), l = d.reduce((x, y) => x + (y.docTotalLiters || 0), 0);
      return { totalLiters: r2(l), rate: h > 0 ? r2(l / h) : 0, docs: d.length };
    };
    const cur = await agg(idsOf(v));
    let best = null;
    for (const s of sibs.slice(0, 30)) {
      const a = await agg([s.id, String(s._id)].filter(Boolean));
      if (a.docs > 0 && (!best || a.docs > best.docs)) best = Object.assign({ name: s.name }, a);
    }
    if (!best || cur.docs === 0) return res.json({ success: false, reason: 'no_data' });
    res.json({ success: true, current: Object.assign({ name: v.name }, cur), other: best });
  } catch (e) { fail(res, e, 'compare'); }
});

module.exports = function (app, middlewares) {
  _app = app;
  authenticateAccessToken = middlewares.authenticateAccessToken;
  csrfProtection = middlewares.csrfProtection;
  if (typeof middlewares.normalizeRole === 'function') normalizeRole = middlewares.normalizeRole;
  if (typeof middlewares.addSystemLog === 'function') addLog = middlewares.addSystemLog;
  app.use('/api/fuel', authenticateAccessToken, router);
};
module.exports._test = { runAudit, readEngine, parseDoc, effectiveStandard, checkBalance, PRICES };
