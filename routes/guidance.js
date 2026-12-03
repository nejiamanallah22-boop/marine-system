/**
 * routes/guidance.js — الإرشاد البحري: سجل المنظِّمين والوسطاء وملفات عمليات الهجرة
 *
 * - الأشخاص:   GET/POST /api/guidance/persons  ·  PUT/DELETE /api/guidance/persons/:id
 * - العمليات:  GET/POST /api/guidance/operations  ·  PUT/DELETE /api/guidance/operations/:id
 * - القوائم:   GET /api/guidance/meta
 *
 * الصلاحيات: القراءة لكل مستخدم موثَّق · الكتابة admin/manager/editor/maintenance_unit · الحذف admin/manager.
 * النطاق: غير المسؤول (إن كان له إقليم) يرى ويكتب في إقليمه فقط.
 * التسجيل في server.js — بجانب سطر routes/fuel:
 *     require('./routes/guidance')(app, { authenticateAccessToken, csrfProtection, normalizeRole, addSystemLog });
 */
const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');

let authenticateAccessToken, csrfProtection, normalizeRole = r => String(r || '');
let addLog = async () => {};
const csrf = (req, res, next) => csrfProtection(req, res, next);

const SERVER_VERSION = 'guidance-v3';

/* ── حماية الوصول: صلاحية صفحة «guidance» (routes/access.js)، وإن لم يُحمَّل فالمسؤول والمدير فقط ── */
let appRef = null;
router.use(async (req, res, next) => {
  try {
    const pa = appRef && appRef.locals && appRef.locals.pageAccess;
    const ok = pa ? await pa.canAccessPage(req.user, 'guidance')
                  : ['admin', 'manager'].includes(normalizeRole(req.user && req.user.role));
    if (ok) return next();
    return res.status(403).json({ error: 'ليس لديك صلاحية الوصول إلى الإرشاد البحري', code: 'PAGE_DENIED' });
  } catch (e) { return res.status(500).json({ error: 'خطأ في التحقق من الصلاحية' }); }
});

const WRITE_ROLES = ['admin', 'manager', 'editor', 'maintenance_unit'];
const DELETE_ROLES = ['admin', 'manager'];
const PRIVILEGED = ['admin', 'manager'];

const ROLES = ['منظّم', 'وسيط', 'ممّول', 'ناقل برّي', 'مزوّد وسيلة بحرية', 'مرشد / قبطان', 'أخرى'];
const STATUSES = ['نشط', 'موقوف', 'مبحوث عنه', 'مفرج عنه', 'محال على القضاء', 'مجهول المكان', 'متوفى'];
const DANGERS = ['منخفض', 'متوسط', 'مرتفع'];
/* السوابق: قائمة مقترحة، ويمكن إضافة أي سابقة بخط اليد */
const PRIOR_STATUSES = ['منتهية (منفّذة)', 'جارية', 'مع تأجيل التنفيذ', 'عفو', 'براءة / حفظ', 'غير محدد'];
const PRIORS = ['تعاطي المخدرات', 'الاتجار بالمخدرات', 'سرقة', 'عنف', 'إرهاب / تطرّف', 'تهريب', 'الاتجار بالبشر', 'حيازة سلاح', 'لا سوابق'];
const RELIABILITY = ['مؤكدة', 'محتملة', 'غير مؤكدة'];
const OUTCOMES = ['اعتراض في البحر', 'إنقاذ', 'إحباط قبل الإبحار', 'غرق / حادث', 'وصول للوجهة', 'أخرى'];
const GENDERS = ['ذكر', 'أنثى'];
const CIRC_SCOPES = ['وطني', 'دولي', 'محلي'];
const CIRC_STATUSES = ['ساري', 'منفّذ', 'ملغى'];
// الصورة: Data URL مضغوطة من المتصفح (jpeg/png/webp). حدود صارمة حتى لا تتضخم القاعدة
const IMG_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/;
const MAX_PHOTO = 150000, MAX_THUMB = 20000;

/* ───────────── النماذج ───────────── */
const S = mongoose.Schema;
const personSchema = new S({
  fileNo: { type: String, index: true, unique: true, sparse: true },
  firstName: { type: String, required: true, trim: true, maxlength: 60 },
  lastName: { type: String, required: true, trim: true, maxlength: 60 },
  alias: { type: String, default: '', maxlength: 80 },
  fatherName: { type: String, default: '', maxlength: 60 },
  motherName: { type: String, default: '', maxlength: 80 },
  gender: { type: String, enum: GENDERS.concat(['']), default: '' },
  birthDate: Date,
  birthPlace: { type: String, default: '', maxlength: 80 },
  nationality: { type: String, default: 'تونسية', maxlength: 40 },
  cin: { type: String, default: '', index: true, maxlength: 30 },
  passportNo: { type: String, default: '', maxlength: 30 },
  phones: [String],
  address: { type: String, default: '', maxlength: 200 },
  profession: { type: String, default: '', maxlength: 80 },
  role: { type: String, enum: ROLES, required: true },
  roleDetail: { type: String, default: '', maxlength: 300 },
  networkName: { type: String, default: '', maxlength: 100 },
  region: { type: String, default: '', index: true, maxlength: 80 },
  zone: { type: String, default: '', maxlength: 80 },
  departurePoint: { type: String, default: '', maxlength: 120 },
  status: { type: String, enum: STATUSES, default: 'نشط' },
  danger: { type: String, enum: DANGERS, default: 'متوسط' },
  wanted: { type: Boolean, default: false },
  caseNumber: { type: String, default: '', maxlength: 60 },
  court: { type: String, default: '', maxlength: 100 },
  arrestDate: Date,
  vehiclesUsed: { type: String, default: '', maxlength: 300 },
  accounts: { type: String, default: '', maxlength: 300 },
  sourceInfo: { type: String, default: '', maxlength: 300 },
  reliability: { type: String, enum: RELIABILITY.concat(['']), default: '' },
  links: [{ personId: { type: String, maxlength: 40 }, relation: { type: String, maxlength: 60 }, _id: false }],
  priors: { type: [String], default: [] },
  priorRecords: [{
    type: { type: String, maxlength: 60 }, date: Date, court: { type: String, maxlength: 100 }, verdict: { type: String, maxlength: 150 },
    duration: { type: String, maxlength: 40 }, status: { type: String, enum: PRIOR_STATUSES, default: 'غير محدد' }, note: { type: String, maxlength: 300 }, _id: false
  }],
  priorsNote: { type: String, maxlength: 300, default: '' },
  circulars: [{
    no: { type: String, maxlength: 40 }, date: Date, issuer: { type: String, maxlength: 100 },
    scope: { type: String, enum: CIRC_SCOPES, default: 'وطني' }, status: { type: String, enum: CIRC_STATUSES, default: 'ساري' },
    charge: { type: String, maxlength: 200 }, note: { type: String, maxlength: 500 }, _id: false
  }],
  photo: { type: String, default: '' },
  thumb: { type: String, default: '' },
  notes: { type: String, default: '', maxlength: 3000 },
  createdBy: String, createdByName: String,
  editedBy: String, editedByName: String, editedAt: Date, editCount: { type: Number, default: 0 },
  history: { type: Array, default: [] }
}, { timestamps: true, minimize: false });

const opSchema = new S({
  opNo: { type: String, index: true, unique: true, sparse: true },
  date: { type: Date, required: true, index: true },
  region: { type: String, default: '', index: true, maxlength: 80 },
  zone: { type: String, default: '', maxlength: 80 },
  departurePoint: { type: String, default: '', maxlength: 120 },
  destination: { type: String, default: '', maxlength: 80 },
  craftType: { type: String, default: '', maxlength: 80 },
  enginesCount: { type: Number, default: 0, min: 0, max: 20 },
  migrantsTotal: { type: Number, default: 0, min: 0, max: 100000 },
  intercepted: { type: Number, default: 0, min: 0, max: 100000 },
  rescued: { type: Number, default: 0, min: 0, max: 100000 },
  deceased: { type: Number, default: 0, min: 0, max: 100000 },
  missing: { type: Number, default: 0, min: 0, max: 100000 },
  nationalities: { type: String, default: '', maxlength: 200 },
  outcome: { type: String, enum: OUTCOMES, default: 'اعتراض في البحر' },
  unit: { type: String, default: '', maxlength: 120 },
  participants: [{ personId: { type: String, maxlength: 40 }, role: { type: String, maxlength: 40 }, _id: false }],
  notes: { type: String, default: '', maxlength: 3000 },
  createdBy: String, createdByName: String,
  editedBy: String, editedAt: Date, editCount: { type: Number, default: 0 }
}, { timestamps: true });

const Person = mongoose.models.GuidancePerson || mongoose.model('GuidancePerson', personSchema);
const Operation = mongoose.models.GuidanceOperation || mongoose.model('GuidanceOperation', opSchema);

/* ───────────── مساعدات ───────────── */
const roleOf = req => normalizeRole(req.user && req.user.role);
const isPrivileged = req => PRIVILEGED.includes(roleOf(req));
const canWrite = req => WRITE_ROLES.includes(roleOf(req));
const canDelete = req => DELETE_ROLES.includes(roleOf(req));
const isOid = s => typeof s === 'string' && /^[a-f0-9]{24}$/i.test(s);
const fail = (res, err, where) => { console.error('❌ [GUIDANCE] ' + where + ':', err && err.message); res.status(500).json({ error: 'خطأ في الخادم' }); };

// غير المسؤول المرتبط بإقليم يرى إقليمه فقط
const scope = req => (!isPrivileged(req) && req.user && req.user.region) ? { region: req.user.region } : {};
const inScope = (req, doc) => isPrivileged(req) || !(req.user && req.user.region) || doc.region === req.user.region;

const str = (v, max) => (typeof v === 'string' ? v : (v == null ? '' : String(v))).replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const long = (v, max) => (typeof v === 'string' ? v : '').replace(/[<>]/g, '').trim().slice(0, max);
const oneOf = (v, list, dflt) => (list.includes(v) ? v : dflt);
const num = (v, max) => { const x = Math.floor(Number(v)); return Number.isFinite(x) && x >= 0 ? Math.min(x, max) : 0; };
function date(v, { min = '1900-01-01', allowFuture = false } = {}) {
  if (v == null || v === '') return { value: null };
  const d = new Date(v);
  if (isNaN(d) || d.getTime() < new Date(min).getTime() || (!allowFuture && d.getTime() > Date.now() + 864e5)) return { err: true };
  return { value: d };
}

function parsePerson(b) {
  const firstName = str(b.firstName, 60), lastName = str(b.lastName, 60);
  if (!firstName) return { err: 'الاسم مطلوب' };
  if (!lastName) return { err: 'اللقب مطلوب' };
  if (!ROLES.includes(b.role)) return { err: 'دور الشخص غير صالح' };
  const bd = date(b.birthDate); if (bd.err) return { err: 'تاريخ الولادة غير صالح' };
  const ad = date(b.arrestDate, { min: '2000-01-01' }); if (ad.err) return { err: 'تاريخ الإيقاف غير صالح' };
  const phones = (Array.isArray(b.phones) ? b.phones : String(b.phones || '').split(/[,;،\n]+/))
    .map(p => String(p).replace(/[^\d+]/g, '').slice(0, 20)).filter(p => p.length >= 6).slice(0, 6);
  const links = (Array.isArray(b.links) ? b.links : []).slice(0, 30)
    .map(l => ({ personId: str(l && l.personId, 40), relation: str(l && l.relation, 60) })).filter(l => l.personId);
  const status = oneOf(b.status, STATUSES, 'نشط');
  const circulars = [];
  for (const c of (Array.isArray(b.circulars) ? b.circulars : []).slice(0, 10)) {
    if (!c || typeof c !== 'object') continue;
    const no = str(c.no, 40), cd = date(c.date, { min: '1990-01-01' });
    const hasOther = c.date || c.issuer || c.charge || c.note;
    if (!no) { if (hasOther) return { err: 'عدد (رقم) منشور التفتيش مطلوب' }; continue; }
    if (cd.err) return { err: 'تاريخ منشور التفتيش غير صالح' };
    circulars.push({ no, date: cd.value, issuer: str(c.issuer, 100), scope: oneOf(c.scope, CIRC_SCOPES, 'وطني'), status: oneOf(c.status, CIRC_STATUSES, 'ساري'), charge: str(c.charge, 200), note: long(c.note, 500) });
  }
  let priors = [];
  const priorRecords = [];
  if (Array.isArray(b.priorRecords)) {
    for (const r of b.priorRecords.slice(0, 40)) {
      if (!r || typeof r !== 'object') continue;
      const type = str(r.type, 60); if (!type) continue;
      const rd = date(r.date, { min: '1950-01-01' }); if (rd.err) return { err: 'تاريخ السابقة غير صالح' };
      priorRecords.push({ type, date: rd.value, court: str(r.court, 100), verdict: str(r.verdict, 150), duration: str(r.duration, 40), status: oneOf(r.status, PRIOR_STATUSES, 'غير محدد'), note: long(r.note, 300) });
    }
    for (const r of priorRecords) if (!priors.includes(r.type)) priors.push(r.type);
    if (!priors.length && (b.noPriors === true || b.noPriors === 'true')) priors = ['لا سوابق'];
  } else {
    for (const x of (Array.isArray(b.priors) ? b.priors : []).slice(0, 20)) { const t = str(x, 60); if (t && !priors.includes(t)) priors.push(t); }
  }
  const activeCirc = circulars.some(c => c.status === 'ساري');
  const out = {
    data: {
      firstName, lastName, alias: str(b.alias, 80), fatherName: str(b.fatherName, 60), motherName: str(b.motherName, 80),
      gender: oneOf(b.gender, GENDERS, ''), birthDate: bd.value, birthPlace: str(b.birthPlace, 80),
      nationality: str(b.nationality, 40) || 'تونسية', cin: str(b.cin, 30), passportNo: str(b.passportNo, 30),
      phones, address: str(b.address, 200), profession: str(b.profession, 80),
      role: b.role, roleDetail: long(b.roleDetail, 300), networkName: str(b.networkName, 100),
      region: str(b.region, 80), zone: str(b.zone, 80), departurePoint: str(b.departurePoint, 120),
      status, danger: oneOf(b.danger, DANGERS, 'متوسط'),
      wanted: b.wanted === true || b.wanted === 'true' || status === 'مبحوث عنه' || activeCirc, circulars, priors, priorRecords, priorsNote: long(b.priorsNote, 300),
      caseNumber: str(b.caseNumber, 60), court: str(b.court, 100), arrestDate: ad.value,
      vehiclesUsed: long(b.vehiclesUsed, 300), accounts: long(b.accounts, 300),
      sourceInfo: long(b.sourceInfo, 300), reliability: oneOf(b.reliability, RELIABILITY, ''),
      links, notes: long(b.notes, 3000)
    }
  };
  // الصورة: لا تُلمس إلا إذا أُرسل الحقل (photo === '' يعني الحذف)
  if (Object.prototype.hasOwnProperty.call(b, 'photo')) {
    if (b.photo === '' || b.photo == null) { out.data.photo = ''; out.data.thumb = ''; }
    else if (typeof b.photo === 'string' && IMG_RE.test(b.photo) && b.photo.length <= MAX_PHOTO) {
      const th = typeof b.thumb === 'string' && IMG_RE.test(b.thumb) && b.thumb.length <= MAX_THUMB ? b.thumb : '';
      if (!th) return { err: 'الصورة المصغّرة غير صالحة' };
      out.data.photo = b.photo; out.data.thumb = th;
    } else return { err: 'الصورة غير صالحة أو كبيرة جداً' };
  }
  return out;
}

function parseOperation(b) {
  const d = date(b.date, { min: '2000-01-01' });
  if (d.err || !d.value) return { err: 'تاريخ العملية مطلوب وغير صالح' };
  const participants = (Array.isArray(b.participants) ? b.participants : []).slice(0, 60)
    .map(p => ({ personId: str(p && p.personId, 40), role: str(p && p.role, 40) })).filter(p => p.personId);
  const migrantsTotal = num(b.migrantsTotal, 1e5);
  return {
    data: {
      date: d.value, region: str(b.region, 80), zone: str(b.zone, 80), departurePoint: str(b.departurePoint, 120),
      destination: str(b.destination, 80), craftType: str(b.craftType, 80), enginesCount: num(b.enginesCount, 20),
      migrantsTotal, intercepted: num(b.intercepted, 1e5), rescued: num(b.rescued, 1e5),
      deceased: num(b.deceased, 1e5), missing: num(b.missing, 1e5),
      nationalities: str(b.nationalities, 200), outcome: oneOf(b.outcome, OUTCOMES, 'اعتراض في البحر'),
      unit: str(b.unit, 120), participants, notes: long(b.notes, 3000)
    }
  };
}

const personSnap = p => ({ firstName: p.firstName, lastName: p.lastName, role: p.role, status: p.status, danger: p.danger, region: p.region, zone: p.zone, cin: p.cin, networkName: p.networkName });
const log = (req, action, resource, doc, name, details) => addLog({
  userId: req.user.id, userName: req.user.name, action, resource, resourceId: String(doc._id),
  resourceName: name, status: 'success', ip: req.ip, requestId: req.requestId, details
});

async function nextNo(Model, field, prefix) {
  const y = new Date().getFullYear();
  const n0 = await Model.countDocuments({ createdAt: { $gte: new Date(y + '-01-01') } });
  return { y, n0, make: n => prefix + y + '-' + String(n).padStart(4, '0') };
}
async function createWithNo(Model, field, prefix, data) {
  const { n0, make } = await nextNo(Model, field, prefix);
  for (let i = 1; i <= 8; i++) {
    try { return await Model.create(Object.assign({}, data, { [field]: make(n0 + i) })); }
    catch (e) { if (!(e && e.code === 11000)) throw e; }
  }
  throw new Error('تعذّر توليد رقم الملف');
}

/* ───────────── المسارات ───────────── */
router.get('/meta', (req, res) => res.json({ version: SERVER_VERSION, priors: PRIORS, priorStatuses: PRIOR_STATUSES, circScopes: CIRC_SCOPES, circStatuses: CIRC_STATUSES, roles: ROLES, statuses: STATUSES, dangers: DANGERS, reliability: RELIABILITY, outcomes: OUTCOMES, canWrite: canWrite(req), canDelete: canDelete(req), privileged: isPrivileged(req), region: (req.user && req.user.region) || '' }));

router.get('/persons', async (req, res) => {
  try {
    const q = Object.assign({}, scope(req));
    ['role', 'status', 'danger', 'region'].forEach(k => { if (typeof req.query[k] === 'string' && req.query[k]) q[k] = req.query[k]; });
    if (!isPrivileged(req) && req.user && req.user.region) q.region = req.user.region;
    res.json(await Person.find(q).select('-history -photo').sort({ createdAt: -1 }).limit(5000).lean());
  } catch (e) { fail(res, e, 'persons list'); }
});

// البطاقة الكاملة (مع الصورة بدقتها الأعلى)
router.get('/persons/:id', async (req, res) => {
  try {
    if (!isOid(req.params.id)) return res.status(400).json({ error: 'معرّف غير صالح' });
    const doc = await Person.findOne({ _id: req.params.id }).select('-history').lean();
    if (!doc || !inScope(req, doc)) return res.status(404).json({ error: 'السجل غير موجود' });
    res.json(doc);
  } catch (e) { fail(res, e, 'person get'); }
});

router.post('/persons', csrf, async (req, res) => {
  try {
    if (!canWrite(req)) return res.status(403).json({ error: 'ليس لديك صلاحية التسجيل' });
    const p = parsePerson(req.body || {}); if (p.err) return res.status(400).json({ error: p.err });
    if (!isPrivileged(req) && req.user.region) p.data.region = req.user.region;
    if (p.data.cin) {
      const dup = await Person.findOne({ cin: p.data.cin }).select('firstName lastName fileNo').lean();
      if (dup) return res.status(409).json({ error: 'رقم البطاقة مسجَّل مسبقاً: ' + dup.firstName + ' ' + dup.lastName + ' (' + dup.fileNo + ')', existingId: String(dup._id) });
    }
    const doc = await createWithNo(Person, 'fileNo', 'IB-', Object.assign(p.data, { createdBy: req.user.id, createdByName: req.user.name || req.user.username || '' }));
    await log(req, 'create', 'guidance-person', doc, p.data.firstName + ' ' + p.data.lastName, { after: personSnap(p.data) });
    res.status(201).json({ ok: true, id: doc._id, fileNo: doc.fileNo });
  } catch (e) { fail(res, e, 'person create'); }
});

async function getPerson(req, res) {
  if (!isOid(req.params.id)) { res.status(400).json({ error: 'معرّف غير صالح' }); return null; }
  const doc = await Person.findOne({ _id: req.params.id }).lean();
  if (!doc || !inScope(req, doc)) { res.status(404).json({ error: 'السجل غير موجود' }); return null; }
  return doc;
}

router.put('/persons/:id', csrf, async (req, res) => {
  try {
    if (!canWrite(req)) return res.status(403).json({ error: 'ليس لديك صلاحية التعديل' });
    const doc = await getPerson(req, res); if (!doc) return;
    const p = parsePerson(req.body || {}); if (p.err) return res.status(400).json({ error: p.err });
    if (!isPrivileged(req) && req.user.region) p.data.region = req.user.region;
    p.data.links = p.data.links.filter(l => l.personId !== String(doc._id));
    if (p.data.cin && p.data.cin !== doc.cin) {
      const dup = await Person.findOne({ cin: p.data.cin, _id: { $ne: doc._id } }).select('firstName lastName fileNo').lean();
      if (dup) return res.status(409).json({ error: 'رقم البطاقة مسجَّل مسبقاً: ' + dup.firstName + ' ' + dup.lastName + ' (' + dup.fileNo + ')', existingId: String(dup._id) });
    }
    const before = personSnap(doc);
    await Person.updateOne({ _id: doc._id }, {
      $set: Object.assign(p.data, { editedAt: new Date(), editedBy: req.user.id, editedByName: req.user.name || req.user.username || '' }),
      $inc: { editCount: 1 },
      $push: { history: { $each: [{ at: new Date(), by: req.user.id, byName: req.user.name || req.user.username || '', before }], $slice: -20 } }
    });
    await log(req, 'update', 'guidance-person', doc, doc.firstName + ' ' + doc.lastName, { before, after: personSnap(p.data) });
    res.json({ ok: true });
  } catch (e) { fail(res, e, 'person update'); }
});

router.delete('/persons/:id', csrf, async (req, res) => {
  try {
    if (!canDelete(req)) return res.status(403).json({ error: 'الحذف للمسؤول والمدير فقط' });
    const doc = await getPerson(req, res); if (!doc) return;
    const id = String(doc._id);
    await Person.deleteOne({ _id: doc._id });
    await Operation.updateMany({ 'participants.personId': id }, { $pull: { participants: { personId: id } } });
    await Person.updateMany({ 'links.personId': id }, { $pull: { links: { personId: id } } });
    await log(req, 'delete', 'guidance-person', doc, doc.firstName + ' ' + doc.lastName, { deleted: personSnap(doc) });
    res.json({ ok: true });
  } catch (e) { fail(res, e, 'person delete'); }
});

router.get('/operations', async (req, res) => {
  try {
    res.json(await Operation.find(Object.assign({}, scope(req))).sort({ date: -1 }).limit(5000).lean());
  } catch (e) { fail(res, e, 'operations list'); }
});

router.post('/operations', csrf, async (req, res) => {
  try {
    if (!canWrite(req)) return res.status(403).json({ error: 'ليس لديك صلاحية التسجيل' });
    const p = parseOperation(req.body || {}); if (p.err) return res.status(400).json({ error: p.err });
    if (!isPrivileged(req) && req.user.region) p.data.region = req.user.region;
    const doc = await createWithNo(Operation, 'opNo', 'OP-', Object.assign(p.data, { createdBy: req.user.id, createdByName: req.user.name || req.user.username || '' }));
    await log(req, 'create', 'guidance-operation', doc, doc.opNo, { after: { date: p.data.date, region: p.data.region, outcome: p.data.outcome } });
    res.status(201).json({ ok: true, id: doc._id, opNo: doc.opNo });
  } catch (e) { fail(res, e, 'operation create'); }
});

async function getOp(req, res) {
  if (!isOid(req.params.id)) { res.status(400).json({ error: 'معرّف غير صالح' }); return null; }
  const doc = await Operation.findOne({ _id: req.params.id }).lean();
  if (!doc || !inScope(req, doc)) { res.status(404).json({ error: 'العملية غير موجودة' }); return null; }
  return doc;
}

router.put('/operations/:id', csrf, async (req, res) => {
  try {
    if (!canWrite(req)) return res.status(403).json({ error: 'ليس لديك صلاحية التعديل' });
    const doc = await getOp(req, res); if (!doc) return;
    const p = parseOperation(req.body || {}); if (p.err) return res.status(400).json({ error: p.err });
    if (!isPrivileged(req) && req.user.region) p.data.region = req.user.region;
    await Operation.updateOne({ _id: doc._id }, { $set: Object.assign(p.data, { editedAt: new Date(), editedBy: req.user.id }), $inc: { editCount: 1 } });
    await log(req, 'update', 'guidance-operation', doc, doc.opNo, { before: { date: doc.date, outcome: doc.outcome }, after: { date: p.data.date, outcome: p.data.outcome } });
    res.json({ ok: true });
  } catch (e) { fail(res, e, 'operation update'); }
});

router.delete('/operations/:id', csrf, async (req, res) => {
  try {
    if (!canDelete(req)) return res.status(403).json({ error: 'الحذف للمسؤول والمدير فقط' });
    const doc = await getOp(req, res); if (!doc) return;
    await Operation.deleteOne({ _id: doc._id });
    await log(req, 'delete', 'guidance-operation', doc, doc.opNo, { deleted: { date: doc.date, region: doc.region } });
    res.json({ ok: true });
  } catch (e) { fail(res, e, 'operation delete'); }
});

module.exports = function (app, middlewares) {
  appRef = app;
  authenticateAccessToken = middlewares.authenticateAccessToken;
  csrfProtection = middlewares.csrfProtection;
  if (typeof middlewares.normalizeRole === 'function') normalizeRole = middlewares.normalizeRole;
  if (typeof middlewares.addSystemLog === 'function') addLog = middlewares.addSystemLog;
  app.use('/api/guidance', authenticateAccessToken, router);
  console.log('✅ [GUIDANCE] ' + SERVER_VERSION + ' loaded');
};
module.exports._test = { PRIORS, parsePerson, parseOperation, ROLES, STATUSES, DANGERS, OUTCOMES, CIRC_SCOPES, CIRC_STATUSES };
