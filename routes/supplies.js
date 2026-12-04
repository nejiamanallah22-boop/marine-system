'use strict';
/**
 * routes/supplies.js — التجهيز: مخزون المواد المكتبية والمستلزمات (ورق، أقلام، حبر، أظرف…)
 *
 *  GET  /api/supplies/meta · /stats · /items · /moves
 *  POST /api/supplies/items · /items/:id/move · /issue (صرف عدّة مواد بوصل واحد) · /seed
 *  PUT  /api/supplies/items/:id      DELETE /api/supplies/items/:id
 *
 * الكميات لا تُعدَّل إلا عبر الحركات (وارد / صادر / تسوية) فيبقى لكل تغيير أثر في السجل.
 * القراءة: كل مستخدم له صفحة «التجهيز» · الكتابة admin/manager/editor/maintenance_unit · الحذف admin/manager.
 * التسجيل في server.js (بعد access):
 *     require('./routes/supplies')(app, { authenticateAccessToken, csrfProtection, normalizeRole, addSystemLog });
 */
const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();

let authenticateAccessToken, csrfProtection, normalizeRole = r => String(r || ''), addLog = async () => {};
let appRef = null;
const csrf = (req, res, next) => csrfProtection(req, res, next);
const SERVER_VERSION = 'supplies-v6';

const WRITE_ROLES = ['admin', 'manager', 'editor', 'maintenance_unit'];
const DELETE_ROLES = ['admin', 'manager'];
const roleOf = req => normalizeRole(req.user && req.user.role);
const canWrite = req => WRITE_ROLES.includes(roleOf(req));
const canDelete = req => DELETE_ROLES.includes(roleOf(req));

const CATEGORIES = ['الورق', 'الأقلام والكتابة', 'الطباعة والحبر', 'التدبيس والتثبيت', 'الأدوات المكتبية', 'الأظرف', 'الملفات والحفظ', 'الملابس والأزياء', 'أخرى'];
const UNITS = ['قطعة', 'علبة', 'رزمة', 'كرتونة', 'لفّة', 'خرطوشة', 'زوج', 'دفتر', 'لتر', 'بدلة', 'طقم'];
const MOVE_TYPES = ['وارد', 'صادر', 'تسوية'];

/* مواد جاهزة للإضافة بضغطة واحدة: [الاسم، الصنف، النوع/المقاس، الوحدة، الحدّ الأدنى] */
const DEFAULTS = [
  ['ورق طباعة A4 (500 ورقة)', 'الورق', 'A4', 'رزمة', 10], ['ورق طباعة A3', 'الورق', 'A3', 'رزمة', 3], ['ورق مقوّى', 'الورق', '', 'رزمة', 2], ['ورق ملوّن', 'الورق', '', 'رزمة', 2], ['دفتر مراسلات', 'الورق', '', 'دفتر', 10],
  ['قلم حبر جاف', 'الأقلام والكتابة', 'أزرق', 'قطعة', 50], ['قلم حبر جاف', 'الأقلام والكتابة', 'أحمر', 'قطعة', 20], ['قلم حبر جاف', 'الأقلام والكتابة', 'أسود', 'قطعة', 30],
  ['قلم رصاص', 'الأقلام والكتابة', '', 'قطعة', 30], ['قلم تحديد (فلوماستر)', 'الأقلام والكتابة', '', 'قطعة', 20], ['ممحاة', 'الأقلام والكتابة', '', 'قطعة', 20], ['مبراة', 'الأقلام والكتابة', '', 'قطعة', 10], ['سائل مصحّح', 'الأقلام والكتابة', '', 'قطعة', 5],
  ['حبر طابعة (خرطوشة)', 'الطباعة والحبر', 'أسود', 'خرطوشة', 4], ['حبر طابعة (خرطوشة)', 'الطباعة والحبر', 'ملوّن', 'خرطوشة', 3], ['تونر طابعة ليزر', 'الطباعة والحبر', 'أسود', 'قطعة', 3], ['أسطوانة طابعة', 'الطباعة والحبر', '', 'قطعة', 2],
  ['دبّاسة (قرافاز)', 'التدبيس والتثبيت', '', 'قطعة', 5], ['أسلاك تدبيس (أقراف)', 'التدبيس والتثبيت', '', 'علبة', 20], ['مشابك أوراق', 'التدبيس والتثبيت', '', 'علبة', 10], ['مثقّب أوراق', 'التدبيس والتثبيت', '', 'قطعة', 3], ['ملقط أوراق', 'التدبيس والتثبيت', '', 'علبة', 5],
  ['مسطرة 30 سم', 'الأدوات المكتبية', '', 'قطعة', 10], ['مقص', 'الأدوات المكتبية', '', 'قطعة', 5], ['شريط لاصق', 'الأدوات المكتبية', '', 'لفّة', 20], ['صمغ', 'الأدوات المكتبية', '', 'قطعة', 10], ['ختّام / وسادة حبر', 'الأدوات المكتبية', '', 'قطعة', 3],
  ['ظرف', 'الأظرف', 'كبير', 'علبة', 5], ['ظرف', 'الأظرف', 'متوسط', 'علبة', 5], ['ظرف', 'الأظرف', 'صغير', 'علبة', 5],
  ['ملف بلاستيكي', 'الملفات والحفظ', '', 'قطعة', 50], ['حافظة أرشيف (Classeur)', 'الملفات والحفظ', '', 'قطعة', 10], ['علبة أرشيف', 'الملفات والحفظ', '', 'قطعة', 10],
  ['بدلة عمل (زي ميداني)', 'الملابس والأزياء', '', 'بدلة', 5], ['قميص', 'الملابس والأزياء', '', 'قطعة', 10], ['سروال', 'الملابس والأزياء', '', 'قطعة', 10],
  ['سترة', 'الملابس والأزياء', '', 'قطعة', 5], ['معطف مطر', 'الملابس والأزياء', '', 'قطعة', 5], ['سترة نجاة', 'الملابس والأزياء', '', 'قطعة', 5],
  ['قبعة (كاسكيت)', 'الملابس والأزياء', '', 'قطعة', 10], ['حذاء', 'الملابس والأزياء', '', 'زوج', 10], ['جوارب', 'الملابس والأزياء', '', 'زوج', 20],
  ['حزام', 'الملابس والأزياء', '', 'قطعة', 10], ['قفازات', 'الملابس والأزياء', '', 'زوج', 10], ['ربطة عنق', 'الملابس والأزياء', '', 'قطعة', 5]
];

const itemSchema = new mongoose.Schema({
  code: { type: String, unique: true, index: true },
  name: { type: String, required: true, maxlength: 120 },
  category: { type: String, default: 'أخرى', maxlength: 60 },
  variant: { type: String, default: '', maxlength: 60 },
  unit: { type: String, default: 'قطعة', maxlength: 30 },
  qty: { type: Number, default: 0, min: 0 },
  minQty: { type: Number, default: 0, min: 0 },
  location: { type: String, default: '', maxlength: 100 },
  supplier: { type: String, default: '', maxlength: 120 },
  note: { type: String, default: '', maxlength: 300 },
  createdBy: String, updatedBy: String
}, { timestamps: true, collection: 'supply_items' });

const moveSchema = new mongoose.Schema({
  item: { type: mongoose.Schema.Types.ObjectId, index: true },
  itemCode: String, itemName: String, itemUnit: String,
  type: { type: String, enum: MOVE_TYPES, index: true },
  qty: Number, qtyBefore: Number, qtyAfter: Number,
  recipient: { type: String, default: '', maxlength: 150 },
  docNo: { type: String, default: '', maxlength: 60 },
  rcvName: { type: String, default: '', maxlength: 60 }, rcvSurname: { type: String, default: '', maxlength: 60 },
  rcvId: { type: String, default: '', maxlength: 30 }, rcvUnit: { type: String, default: '', maxlength: 120 },
  date: { type: Date, default: Date.now, index: true },
  note: { type: String, default: '', maxlength: 300 },
  edited: { type: Boolean, default: false },
  edits: { type: [{ at: Date, by: String, what: String, _id: false }], default: [] },
  by: String, byId: String
}, { timestamps: true, collection: 'supply_moves' });

const Item = mongoose.models.SupplyItem || mongoose.model('SupplyItem', itemSchema);
const Move = mongoose.models.SupplyMove || mongoose.model('SupplyMove', moveSchema);

/* ───────────── مساعدات ───────────── */
const str = (v, n) => String(v == null ? '' : v).replace(/[<>]/g, '').trim().slice(0, n);
const num = (v, max = 1e7) => { const x = Number(v); return Number.isFinite(x) ? Math.min(Math.max(x, 0), max) : NaN; };
const isOid = id => /^[a-f0-9]{24}$/i.test(String(id));
const fail = (res, err, where) => { console.error('❌ [SUPPLIES] ' + where + ':', err && err.message); res.status(500).json({ error: 'خطأ في الخادم' }); };
const esc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const parseDate = v => { if (!v) return new Date(); const d = new Date(v); return isNaN(d) || d.getFullYear() < 2000 || d > new Date(Date.now() + 864e5 * 2) ? null : d; };
const logAct = (req, action, resource, id, name, details) => addLog({
  userId: req.user && req.user.id, userName: req.user && req.user.name, action, resource, resourceId: String(id),
  resourceName: name, status: 'success', ip: req.ip, requestId: req.requestId, details
}).catch(() => {});

async function nextCode() {
  const last = await Item.findOne().sort({ code: -1 }).select('code').lean();
  const n = last && /^TJ-(\d+)$/.exec(last.code) ? parseInt(RegExp.$1, 10) : 0;
  return 'TJ-' + String(n + 1).padStart(4, '0');
}
async function createItem(req, d) {
  for (let i = 0; i < 5; i++) {
    try { return await Item.create({ ...d, code: await nextCode(), createdBy: req.user.name || req.user.username }); }
    catch (e) { if (!(e && e.code === 11000)) throw e; }
  }
  throw new Error('code generation failed');
}
const byUser = req => (req.user && (req.user.name || req.user.username)) || '';

/* ───────────── حماية الصفحة ───────────── */
router.use(async (req, res, next) => {
  try {
    const pa = appRef && appRef.locals && appRef.locals.pageAccess;
    if (!pa || await pa.canAccessPage(req.user, 'supplies')) return next();
    return res.status(403).json({ error: 'ليس لديك صلاحية الوصول إلى صفحة التجهيز', code: 'PAGE_DENIED' });
  } catch (e) { return res.status(500).json({ error: 'خطأ في التحقق من الصلاحية' }); }
});

router.get('/meta', (req, res) => res.json({
  version: SERVER_VERSION, categories: CATEGORIES, units: UNITS, moveTypes: MOVE_TYPES, canWrite: canWrite(req), canDelete: canDelete(req),
  defaultsCount: DEFAULTS.length
}));

/* ───────────── المواد ───────────── */
router.get('/items', async (req, res) => {
  try {
    const q = {};
    if (req.query.category) q.category = str(req.query.category, 60);
    if (req.query.q) { const r = new RegExp(esc(str(req.query.q, 60)), 'i'); q.$or = [{ name: r }, { variant: r }, { code: r }, { location: r }]; }
    let list = await Item.find(q).sort({ category: 1, name: 1, variant: 1 }).limit(2000).lean();
    const st = req.query.status;
    if (st === 'out') list = list.filter(i => i.qty <= 0);
    else if (st === 'low') list = list.filter(i => i.qty > 0 && i.qty <= i.minQty);
    else if (st === 'ok') list = list.filter(i => i.qty > i.minQty);
    res.json(list);
  } catch (e) { fail(res, e, 'items list'); }
});

function parseItem(b) {
  const name = str(b.name, 120); if (!name) return { err: 'اسم المادة مطلوب' };
  const minQty = b.minQty === undefined || b.minQty === '' ? 0 : num(b.minQty); if (Number.isNaN(minQty)) return { err: 'الحدّ الأدنى غير صالح' };
  return { data: { name, category: CATEGORIES.includes(b.category) ? b.category : 'أخرى', variant: str(b.variant, 60), unit: str(b.unit, 30) || 'قطعة', minQty, location: str(b.location, 100), supplier: str(b.supplier, 120), note: str(b.note, 300) } };
}

router.post('/items', csrf, async (req, res) => {
  try {
    if (!canWrite(req)) return res.status(403).json({ error: 'ليس لديك صلاحية الإضافة' });
    const p = parseItem(req.body || {}); if (p.err) return res.status(400).json({ error: p.err });
    const open = (req.body.qty === undefined || req.body.qty === '') ? 0 : num(req.body.qty); if (Number.isNaN(open)) return res.status(400).json({ error: 'الكمية غير صالحة' });
    const dup = await Item.findOne({ name: p.data.name, variant: p.data.variant }).lean();
    if (dup) return res.status(409).json({ error: 'المادة «' + p.data.name + (p.data.variant ? ' — ' + p.data.variant : '') + '» موجودة مسبقاً (' + dup.code + '). لإضافة مقاس أو نوع آخر بنفس الاسم غيّر خانة النوع/المقاس، أو اكتب عدّة مقاسات مفصولة بفاصلة.' });
    const doc = await createItem(req, { ...p.data, qty: open });
    if (open > 0) await Move.create({ item: doc._id, itemCode: doc.code, itemName: doc.name + (doc.variant ? ' — ' + doc.variant : ''), itemUnit: doc.unit, type: 'وارد', qty: open, qtyBefore: 0, qtyAfter: open, note: 'رصيد افتتاحي', by: byUser(req), byId: req.user.id });
    await logAct(req, 'create', 'supply-item', doc._id, doc.code + ' ' + doc.name);
    res.status(201).json({ ok: true, id: doc._id, code: doc.code });
  } catch (e) { fail(res, e, 'item create'); }
});

/* إضافة مادة بعدّة أنواع/مقاسات دفعة واحدة: مادة واحدة لكل مقاس (تتجاوز الموجود) */
router.post('/items/bulk', csrf, async (req, res) => {
  try {
    if (!canWrite(req)) return res.status(403).json({ error: 'ليس لديك صلاحية الإضافة' });
    const b = req.body || {}; const list = Array.isArray(b.variants) ? b.variants : [];
    if (!list.length) return res.status(400).json({ error: 'أدخل مقاساً واحداً على الأقل' });
    if (list.length > 60) return res.status(400).json({ error: 'الحد الأقصى 60 مقاساً في المرة الواحدة' });
    const base = parseItem({ ...b, variant: '' }); if (base.err) return res.status(400).json({ error: base.err });
    const defQty = (b.qty === undefined || b.qty === '') ? 0 : num(b.qty); if (Number.isNaN(defQty) || defQty < 0) return res.status(400).json({ error: 'الكمية غير صالحة' });
    const seen = new Set(), created = [], skipped = [];
    for (const row of list) {
      const variant = str(row && row.variant !== undefined ? row.variant : row, 60);
      if (!variant || seen.has(variant)) continue; seen.add(variant);
      let q = row && row.qty !== undefined && row.qty !== '' && row.qty !== null ? num(row.qty) : defQty;
      if (Number.isNaN(q) || q < 0) q = defQty;
      if (await Item.findOne({ name: base.data.name, variant }).lean()) { skipped.push(variant); continue; }
      let mq = base.data.minQty;
      if (row && row.minQty !== undefined && row.minQty !== '' && row.minQty !== null) { const x = num(row.minQty); if (!Number.isNaN(x) && x >= 0) mq = x; }
      const doc = await createItem(req, { ...base.data, variant, qty: q, minQty: mq });
      if (q > 0) await Move.create({ item: doc._id, itemCode: doc.code, itemName: doc.name + ' — ' + variant, itemUnit: doc.unit, type: 'وارد', qty: q, qtyBefore: 0, qtyAfter: q, note: 'رصيد افتتاحي', by: byUser(req), byId: req.user.id, date: new Date() });
      created.push({ variant, code: doc.code });
    }
    if (!created.length) return res.status(409).json({ error: 'كل هذه المقاسات موجودة مسبقاً بنفس الاسم (' + skipped.join('، ') + ')' });
    await logAct(req, 'create', 'supply-item', '', base.data.name + ' × ' + created.length);
    res.status(201).json({ ok: true, created, skipped });
  } catch (e) { fail(res, e, 'item bulk'); }
});

router.put('/items/:id', csrf, async (req, res) => {
  try {
    if (!canWrite(req)) return res.status(403).json({ error: 'ليس لديك صلاحية التعديل' });
    if (!isOid(req.params.id)) return res.status(400).json({ error: 'معرّف غير صالح' });
    const p = parseItem(req.body || {}); if (p.err) return res.status(400).json({ error: p.err });
    const dup = await Item.findOne({ name: p.data.name, variant: p.data.variant, _id: { $ne: req.params.id } }).lean();
    if (dup) return res.status(409).json({ error: 'توجد مادة بنفس الاسم والنوع (' + dup.code + ')' });
    const doc = await Item.findByIdAndUpdate(req.params.id, { ...p.data, updatedBy: byUser(req) }, { new: true });
    if (!doc) return res.status(404).json({ error: 'المادة غير موجودة' });
    await logAct(req, 'update', 'supply-item', doc._id, doc.code + ' ' + doc.name);
    res.json({ ok: true });
  } catch (e) { fail(res, e, 'item update'); }
});

router.delete('/items/:id', csrf, async (req, res) => {
  try {
    if (!canDelete(req)) return res.status(403).json({ error: 'الحذف للمسؤول والمدير فقط' });
    if (!isOid(req.params.id)) return res.status(400).json({ error: 'معرّف غير صالح' });
    const doc = await Item.findByIdAndDelete(req.params.id);
    if (!doc) return res.status(404).json({ error: 'المادة غير موجودة' });
    await logAct(req, 'delete', 'supply-item', doc._id, doc.code + ' ' + doc.name, { qty: doc.qty });
    res.json({ ok: true });
  } catch (e) { fail(res, e, 'item delete'); }
});

/* ───────────── الحركات ───────────── */
async function applyMove(req, item, type, qty, extra) {
  let upd;
  if (type === 'وارد') upd = await Item.findOneAndUpdate({ _id: item._id }, { $inc: { qty }, $set: { updatedBy: byUser(req) } }, { new: true });
  else if (type === 'صادر') upd = await Item.findOneAndUpdate({ _id: item._id, qty: { $gte: qty } }, { $inc: { qty: -qty }, $set: { updatedBy: byUser(req) } }, { new: true });
  else upd = await Item.findOneAndUpdate({ _id: item._id }, { $set: { qty, updatedBy: byUser(req) } }, { new: false });
  if (!upd) return null;
  let before, after;
  if (type === 'وارد') { after = upd.qty; before = after - qty; }
  else if (type === 'صادر') { after = upd.qty; before = after + qty; }
  else { before = upd.qty; after = qty; }
  const mv = await Move.create({
    item: item._id, itemCode: item.code, itemName: item.name + (item.variant ? ' — ' + item.variant : ''), itemUnit: item.unit, type,
    qty: type === 'تسوية' ? Math.abs(after - before) : qty, qtyBefore: before, qtyAfter: after, ...extra, by: byUser(req), byId: req.user.id
  });
  return { move: mv, qtyAfter: after };
}

router.post('/items/:id/move', csrf, async (req, res) => {
  try {
    if (!canWrite(req)) return res.status(403).json({ error: 'ليس لديك صلاحية تسجيل الحركات' });
    if (!isOid(req.params.id)) return res.status(400).json({ error: 'معرّف غير صالح' });
    const b = req.body || {}; const type = b.type;
    if (!MOVE_TYPES.includes(type)) return res.status(400).json({ error: 'نوع الحركة غير صالح' });
    const qty = num(b.qty); if (Number.isNaN(qty) || (type !== 'تسوية' && qty <= 0)) return res.status(400).json({ error: 'الكمية غير صالحة' });
    const date = parseDate(b.date); if (!date) return res.status(400).json({ error: 'التاريخ غير صالح' });
    if (type === 'صادر' && !str(b.recipient, 150)) return res.status(400).json({ error: 'الجهة المستفيدة مطلوبة عند الصرف' });
    const item = await Item.findById(req.params.id).lean(); if (!item) return res.status(404).json({ error: 'المادة غير موجودة' });
    const r = await applyMove(req, item, type, qty, { recipient: str(b.recipient, 150), docNo: str(b.docNo, 60), date, note: str(b.note, 300) });
    if (!r) return res.status(409).json({ error: 'الكمية المطلوبة أكبر من الرصيد المتوفر' });
    await logAct(req, 'move', 'supply-item', item._id, item.code + ' ' + item.name, { type, qty, after: r.qtyAfter });
    res.status(201).json({ ok: true, qty: r.qtyAfter, moveId: r.move._id });
  } catch (e) { fail(res, e, 'item move'); }
});

/* صرف عدّة مواد بوصل واحد لجهة مستفيدة */
router.post('/issue', csrf, async (req, res) => {
  const done = [];
  try {
    if (!canWrite(req)) return res.status(403).json({ error: 'ليس لديك صلاحية الصرف' });
    const b = req.body || {};
    /* بيانات المتسلِّم: الاسم + اللقب + الرقم الشخصي + الوحدة الحالية (كلها إلزامية) */
    const rcv = { rcvName: str(b.firstName, 60), rcvSurname: str(b.lastName, 60), rcvId: str(b.personalId, 30).replace(/\s+/g, ''), rcvUnit: str(b.unit, 120) };
    const hasRcv = rcv.rcvName || rcv.rcvSurname || rcv.rcvId || rcv.rcvUnit;
    let recipient;
    if (hasRcv) {
      if (!rcv.rcvName) return res.status(400).json({ error: 'الاسم مطلوب' });
      if (!rcv.rcvSurname) return res.status(400).json({ error: 'اللقب مطلوب' });
      if (!rcv.rcvId) return res.status(400).json({ error: 'الرقم الشخصي مطلوب' });
      if (!rcv.rcvUnit) return res.status(400).json({ error: 'الوحدة الحالية مطلوبة' });
      recipient = (rcv.rcvName + ' ' + rcv.rcvSurname + ' — ' + rcv.rcvUnit).slice(0, 150);
    } else {
      recipient = str(b.recipient, 150); if (!recipient) return res.status(400).json({ error: 'بيانات المتسلِّم مطلوبة (الاسم، اللقب، الرقم الشخصي، الوحدة)' });
    }
    const date = parseDate(b.date); if (!date) return res.status(400).json({ error: 'التاريخ غير صالح' });
    const lines = (Array.isArray(b.lines) ? b.lines : []).slice(0, 60).filter(l => l && isOid(l.itemId) && num(l.qty) > 0);
    if (!lines.length) return res.status(400).json({ error: 'أضف مادة واحدة على الأقل' });
    const ids = lines.map(l => l.itemId); if (new Set(ids).size !== ids.length) return res.status(400).json({ error: 'مادة مكرّرة في الوصل' });
    const items = await Item.find({ _id: { $in: ids } }).lean(); const map = new Map(items.map(i => [String(i._id), i]));
    for (const l of lines) { const it = map.get(String(l.itemId)); if (!it) return res.status(404).json({ error: 'مادة غير موجودة' }); if (it.qty < num(l.qty)) return res.status(409).json({ error: 'الرصيد غير كافٍ: ' + it.name + (it.variant ? ' — ' + it.variant : '') + ' (المتوفر ' + it.qty + ')' }); }
    const docNo = str(b.docNo, 60) || ('ص-' + String(date.getFullYear()).slice(2) + '-' + Date.now().toString().slice(-6));
    for (const l of lines) {
      const it = map.get(String(l.itemId));
      const r = await applyMove(req, it, 'صادر', num(l.qty), { recipient, ...rcv, docNo, date, note: str(b.note, 300) });
      if (!r) throw Object.assign(new Error('stock changed'), { stock: it.name });
      done.push({ it, qty: num(l.qty), mv: r.move._id });
    }
    await logAct(req, 'issue', 'supply-issue', docNo, docNo + ' → ' + recipient, { lines: done.length });
    res.status(201).json({ ok: true, docNo, count: done.length });
  } catch (e) {
    for (const d of done) { await Item.updateOne({ _id: d.it._id }, { $inc: { qty: d.qty } }).catch(() => {}); await Move.deleteOne({ _id: d.mv }).catch(() => {}); }
    if (e && e.stock) return res.status(409).json({ error: 'تغيّر الرصيد أثناء العملية: ' + e.stock + ' — أعد المحاولة' });
    fail(res, e, 'issue');
  }
});

router.get('/moves', async (req, res) => {
  try {
    const q = {};
    if (isOid(req.query.item)) q.item = req.query.item;
    if (MOVE_TYPES.includes(req.query.type)) q.type = req.query.type;
    if (req.query.from || req.query.to) { q.date = {}; if (req.query.from) q.date.$gte = new Date(req.query.from); if (req.query.to) { const t = new Date(req.query.to); t.setHours(23, 59, 59, 999); q.date.$lte = t; } }
    if (req.query.q) { const r = new RegExp(esc(str(req.query.q, 60)), 'i'); q.$or = [{ itemName: r }, { recipient: r }, { docNo: r }, { itemCode: r }]; }
    res.json(await Move.find(q).sort({ date: -1, createdAt: -1 }).limit(Math.min(parseInt(req.query.limit, 10) || 500, 2000)).lean());
  } catch (e) { fail(res, e, 'moves list'); }
});

/* ───────────── تعديل / حذف الحركات والوصولات (مع إعادة حساب الرصيد) ───────────── */
/** أثر الحركة على الرصيد (موجب = زاد المخزون) */
const effectOf = m => m.type === 'وارد' ? m.qty : (m.type === 'صادر' ? -m.qty : (m.qtyAfter - m.qtyBefore));
/** تعديل رصيد مادة بمقدار delta بشكل ذرّي، ولا يسمح بالسالب */
async function adjustStock(req, itemId, delta) {
  if (!itemId || !delta) return true;
  const cond = delta < 0 ? { _id: itemId, qty: { $gte: -delta } } : { _id: itemId };
  const r = await Item.findOneAndUpdate(cond, { $inc: { qty: delta }, $set: { updatedBy: byUser(req) } }, { new: true });
  return !!r;
}
async function itemExists(id) { return !!(id && await Item.exists({ _id: id })); }
const snap = m => ({ type: m.type, item: m.itemName, code: m.itemCode, qty: m.qty, docNo: m.docNo, recipient: m.recipient, date: m.date });
function rcvFrom(b) {
  const r = { rcvName: str(b.firstName, 60), rcvSurname: str(b.lastName, 60), rcvId: str(b.personalId, 30).replace(/\s+/g, ''), rcvUnit: str(b.unit, 120) };
  if (!(r.rcvName || r.rcvSurname || r.rcvId || r.rcvUnit)) return { none: true };
  if (!r.rcvName) return { err: 'الاسم مطلوب' }; if (!r.rcvSurname) return { err: 'اللقب مطلوب' };
  if (!r.rcvId) return { err: 'الرقم الشخصي مطلوب' }; if (!r.rcvUnit) return { err: 'الوحدة الحالية مطلوبة' };
  return { data: { ...r, recipient: (r.rcvName + ' ' + r.rcvSurname + ' — ' + r.rcvUnit).slice(0, 150) } };
}
const editMark = (req, what) => ({ at: new Date(), by: byUser(req), what });

/* تعديل حركة واحدة: الكمية، التاريخ، الملاحظة، رقم الوصل، بيانات المتسلِّم */
router.put('/moves/:id', csrf, async (req, res) => {
  try {
    if (!canWrite(req)) return res.status(403).json({ error: 'ليس لديك صلاحية التعديل' });
    if (!isOid(req.params.id)) return res.status(400).json({ error: 'معرّف غير صالح' });
    const m = await Move.findById(req.params.id).lean(); if (!m) return res.status(404).json({ error: 'الحركة غير موجودة' });
    const b = req.body || {}, set = {}, notes = [];
    if (b.date !== undefined) { const d = parseDate(b.date); if (!d) return res.status(400).json({ error: 'التاريخ غير صالح' }); set.date = d; notes.push('التاريخ'); }
    if (b.note !== undefined) { set.note = str(b.note, 300); notes.push('الملاحظة'); }
    if (b.docNo !== undefined) { set.docNo = str(b.docNo, 60); notes.push('رقم الوصل'); }
    const rc = rcvFrom(b);
    if (rc.err) return res.status(400).json({ error: rc.err });
    if (rc.data) { Object.assign(set, rc.data); notes.push('بيانات المتسلِّم'); }
    else if (b.recipient !== undefined) {
      const r = str(b.recipient, 150); if (m.type === 'صادر' && !r) return res.status(400).json({ error: 'الجهة المستفيدة مطلوبة' });
      set.recipient = r; notes.push('الجهة');
    }
    let delta = 0;
    if (b.qty !== undefined && Number(b.qty) !== m.qty) {
      if (m.type === 'تسوية') return res.status(400).json({ error: 'لا يمكن تعديل كمية حركة تسوية — احذفها وسجّل تسوية جديدة' });
      const q = num(b.qty); if (Number.isNaN(q) || q <= 0) return res.status(400).json({ error: 'الكمية غير صالحة' });
      delta = m.type === 'وارد' ? (q - m.qty) : -(q - m.qty);
      if (!(await itemExists(m.item))) return res.status(409).json({ error: 'المادة المرتبطة بهذه الحركة لم تعد موجودة، لا يمكن تعديل الكمية' });
      if (!(await adjustStock(req, m.item, delta))) return res.status(409).json({ error: m.type === 'صادر' ? 'الرصيد الحالي لا يكفي لزيادة الكمية المصروفة' : 'لا يمكن تخفيض الكمية الواردة: الرصيد الحالي أقل من الفرق' });
      set.qty = q; set.qtyAfter = m.type === 'وارد' ? m.qtyBefore + q : m.qtyBefore - q; notes.push('الكمية ' + m.qty + '←' + q);
    }
    if (!notes.length) return res.json({ ok: true, unchanged: true });
    try {
      await Move.updateOne({ _id: m._id }, { $set: { ...set, edited: true }, $push: { edits: editMark(req, notes.join('، ')) } });
    } catch (e) { if (delta) await adjustStock(req, m.item, -delta).catch(() => {}); throw e; }
    await logAct(req, 'update', 'supply-move', m._id, (m.docNo || '') + ' ' + m.itemName, { before: snap(m), changed: notes, qtyDelta: delta });
    res.json({ ok: true });
  } catch (e) { fail(res, e, 'move update'); }
});

/* حذف حركة واحدة مع عكس أثرها على الرصيد */
router.delete('/moves/:id', csrf, async (req, res) => {
  try {
    if (!canDelete(req)) return res.status(403).json({ error: 'الحذف للمسؤول أو المدير فقط' });
    if (!isOid(req.params.id)) return res.status(400).json({ error: 'معرّف غير صالح' });
    const m = await Move.findById(req.params.id).lean(); if (!m) return res.status(404).json({ error: 'الحركة غير موجودة' });
    if (await itemExists(m.item)) {
      if (!(await adjustStock(req, m.item, -effectOf(m)))) return res.status(409).json({ error: 'لا يمكن حذف هذه الحركة: عكس أثرها يجعل رصيد المادة سالباً (تمّ صرف الكمية بحركات لاحقة)' });
    }
    await Move.deleteOne({ _id: m._id });
    await logAct(req, 'delete', 'supply-move', m._id, (m.docNo || '') + ' ' + m.itemName, { deleted: snap(m), stockReverted: effectOf(m) * -1 });
    res.json({ ok: true });
  } catch (e) { fail(res, e, 'move delete'); }
});

/* تعديل وصل سحب كامل: بيانات المتسلِّم، التاريخ، الملاحظة، رقم الوصل، كميات الأسطر، حذف أسطر */
router.put('/vouchers/:docNo', csrf, async (req, res) => {
  const applied = [];
  try {
    if (!canWrite(req)) return res.status(403).json({ error: 'ليس لديك صلاحية التعديل' });
    const docNo = str(req.params.docNo, 60); const b = req.body || {};
    const lines = await Move.find({ docNo, type: 'صادر' }).lean(); if (!lines.length) return res.status(404).json({ error: 'الوصل غير موجود' });
    const rc = rcvFrom(b); if (rc.err) return res.status(400).json({ error: rc.err }); if (rc.none) return res.status(400).json({ error: 'بيانات المتسلِّم مطلوبة' });
    const date = b.date !== undefined ? parseDate(b.date) : null; if (b.date !== undefined && !date) return res.status(400).json({ error: 'التاريخ غير صالح' });
    const newNo = b.newDocNo !== undefined ? str(b.newDocNo, 60) : docNo; if (!newNo) return res.status(400).json({ error: 'رقم الوصل مطلوب' });
    if (newNo !== docNo && await Move.exists({ docNo: newNo })) return res.status(409).json({ error: 'رقم الوصل «' + newNo + '» مستعمل في وصل آخر' });
    const byId = new Map(lines.map(l => [String(l._id), l]));
    const remove = (Array.isArray(b.remove) ? b.remove : []).map(String).filter(id => byId.has(id));
    const qtys = new Map((Array.isArray(b.lines) ? b.lines : []).filter(l => l && byId.has(String(l.id)) && !remove.includes(String(l.id))).map(l => [String(l.id), num(l.qty)]));
    if (remove.length >= lines.length) return res.status(400).json({ error: 'لا يمكن حذف كل الأسطر — استعمل «حذف الوصل»' });
    for (const [, q] of qtys) if (Number.isNaN(q) || q <= 0) return res.status(400).json({ error: 'كمية غير صالحة' });
    const changes = [], delMoves = [], updMoves = [];
    /* المرحلة 1: كل تعديلات المخزون (مع إمكانية التراجع) — لا نلمس الحركات قبل نجاحها كلها */
    for (const id of remove) {
      const l = byId.get(id);
      if (await itemExists(l.item)) { if (!(await adjustStock(req, l.item, l.qty))) throw Object.assign(new Error('x'), { rollback: true, msg: 'تعذّر إرجاع الكمية للمخزون' }); applied.push({ item: l.item, delta: l.qty }); }
      delMoves.push(l._id); changes.push('حذف سطر: ' + l.itemName);
    }
    for (const [id, q] of qtys) {
      const l = byId.get(id); if (q === l.qty) continue;
      const delta = -(q - l.qty);
      if (!(await itemExists(l.item))) throw Object.assign(new Error('x'), { rollback: true, msg: 'المادة «' + l.itemName + '» لم تعد موجودة' });
      if (!(await adjustStock(req, l.item, delta))) throw Object.assign(new Error('x'), { rollback: true, msg: 'الرصيد لا يكفي لزيادة كمية «' + l.itemName + '»' });
      applied.push({ item: l.item, delta }); updMoves.push({ id: l._id, qty: q, qtyAfter: l.qtyBefore - q }); changes.push(l.itemName + ': ' + l.qty + '←' + q);
    }
    /* المرحلة 2: كتابة الحركات */
    for (const id of delMoves) await Move.deleteOne({ _id: id });
    for (const u of updMoves) await Move.updateOne({ _id: u.id }, { $set: { qty: u.qty, qtyAfter: u.qtyAfter } });
    const hdr = { ...rc.data, docNo: newNo, note: b.note !== undefined ? str(b.note, 300) : undefined }; if (date) hdr.date = date; if (hdr.note === undefined) delete hdr.note;
    await Move.updateMany({ docNo, type: 'صادر' }, { $set: { ...hdr, edited: true }, $push: { edits: editMark(req, 'تعديل الوصل') } });
    await logAct(req, 'update', 'supply-voucher', newNo, newNo, { before: lines.map(snap), changed: changes, header: { ...rc.data, docNo: newNo } });
    res.json({ ok: true, docNo: newNo });
  } catch (e) {
    for (const a of applied.reverse()) await adjustStock(req, a.item, -a.delta).catch(() => {});
    if (e && e.rollback) return res.status(409).json({ error: e.msg });
    fail(res, e, 'voucher update');
  }
});

/* حذف وصل كامل مع إرجاع كل الكميات للمخزون */
router.delete('/vouchers/:docNo', csrf, async (req, res) => {
  const applied = [];
  try {
    if (!canDelete(req)) return res.status(403).json({ error: 'الحذف للمسؤول أو المدير فقط' });
    const docNo = str(req.params.docNo, 60);
    const lines = await Move.find({ docNo, type: 'صادر' }).lean(); if (!lines.length) return res.status(404).json({ error: 'الوصل غير موجود' });
    for (const l of lines) {
      if (!(await itemExists(l.item))) continue;
      if (!(await adjustStock(req, l.item, l.qty))) throw new Error('stock revert failed');
      applied.push({ item: l.item, delta: l.qty });
    }
    await Move.deleteMany({ docNo, type: 'صادر' });
    await logAct(req, 'delete', 'supply-voucher', docNo, docNo, { deleted: lines.map(snap) });
    res.json({ ok: true, removed: lines.length });
  } catch (e) {
    for (const a of applied.reverse()) await adjustStock(req, a.item, -a.delta).catch(() => {});
    fail(res, e, 'voucher delete');
  }
});

router.get('/stats', async (req, res) => {
  try {
    const items = await Item.find().select('category qty minQty').lean();
    const m0 = new Date(); m0.setDate(1); m0.setHours(0, 0, 0, 0);
    const mv = await Move.find({ date: { $gte: m0 } }).select('type qty itemName').lean();
    const issued = {}; mv.filter(x => x.type === 'صادر').forEach(x => { issued[x.itemName] = (issued[x.itemName] || 0) + x.qty; });
    const byCat = {}; items.forEach(i => { byCat[i.category] = (byCat[i.category] || 0) + 1; });
    res.json({
      items: items.length, out: items.filter(i => i.qty <= 0).length, low: items.filter(i => i.qty > 0 && i.qty <= i.minQty).length,
      movesMonth: mv.length, issuedMonth: mv.filter(x => x.type === 'صادر').length, receivedMonth: mv.filter(x => x.type === 'وارد').length,
      top: Object.keys(issued).map(k => ({ name: k, qty: issued[k] })).sort((a, b) => b.qty - a.qty).slice(0, 8),
      byCategory: Object.keys(byCat).map(k => ({ name: k, n: byCat[k] }))
    });
  } catch (e) { fail(res, e, 'stats'); }
});

/* إضافة المواد الجاهزة (بكمية صفر) — تتجاوز الموجود منها */
router.post('/seed', csrf, async (req, res) => {
  try {
    if (!canWrite(req)) return res.status(403).json({ error: 'ليس لديك صلاحية الإضافة' });
    let added = 0;
    for (const [name, category, variant, unit, minQty] of DEFAULTS) {
      if (await Item.findOne({ name, variant }).lean()) continue;
      await createItem(req, { name, category, variant, unit, minQty, qty: 0 }); added++;
    }
    await logAct(req, 'create', 'supply-seed', 'seed', 'المواد الجاهزة', { added });
    res.json({ ok: true, added });
  } catch (e) { fail(res, e, 'seed'); }
});

module.exports = function (app, mw) {
  appRef = app;
  authenticateAccessToken = mw.authenticateAccessToken;
  csrfProtection = mw.csrfProtection;
  if (typeof mw.normalizeRole === 'function') normalizeRole = mw.normalizeRole;
  if (typeof mw.addSystemLog === 'function') addLog = mw.addSystemLog;
  app.use('/api/supplies', authenticateAccessToken, router);
  console.log('✅ [SUPPLIES] ' + SERVER_VERSION + ' loaded');
};
module.exports._test = { DEFAULTS, CATEGORIES, parseItem };
