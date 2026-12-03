'use strict';
/**
 * routes/access.js — صلاحيات الصفحات لكل مستخدم
 * ------------------------------------------------
 * - المسؤول (admin) يدخل كل الصفحات دائماً.
 * - مستخدم بلا سجل: يدخل الصفحات العادية فقط (restricted:false)، ولا يدخل الصفحات الحسّاسة.
 * - mode = 'all'    : كل الصفحات بما فيها الحسّاسة.
 * - mode = 'custom' : الصفحات المختارة فقط.
 * التسجيل في server.js (قبل GUIDANCE):
 *   require('./routes/access')(app, { authenticateAccessToken, csrfProtection, normalizeRole, addSystemLog });
 */
const express = require('express');
const mongoose = require('mongoose');
const router = express.Router();

let UserModel = null;
const getUser = () => UserModel || mongoose.models.User || mongoose.models.user || mongoose.models.Users;
let authenticateAccessToken, csrfProtection, normalizeRole = r => String(r || ''), addLog = async () => {};
const csrf = (req, res, next) => csrfProtection(req, res, next);

/* ── سجل الصفحات: أضف هنا أي صفحة جديدة ── */
const PAGES = [
  { key: 'dashboard',   label: 'لوحة التحكم',        path: '/pages/dashboard.html',         restricted: false },
  { key: 'fleet',       label: 'الأسطول البحري',     path: '/pages/fleet.html',             restricted: false },
  { key: 'vehicles',    label: 'الوسائل البرية',     path: '/pages/vehicles.html',          restricted: false },
  { key: 'efficiency',  label: 'الجاهزية',           path: '/pages/efficiency.html',        restricted: false },
  { key: 'maintenance', label: 'الصيانة',            path: '/pages/maintenance.html',       restricted: false },
  { key: 'logs',        label: 'سجلات الصيانة',      path: '/pages/logs.html',              restricted: false },
  { key: 'notes',       label: 'Note Verbale',       path: '/pages/notes.html',             restricted: false },
  { key: 'monitoring',  label: 'المراقبة الشاملة',   path: '/pages/monitoring.html',        restricted: false },
  { key: 'support',     label: 'الدعم',              path: '/pages/support.html',           restricted: false },
  { key: 'ai',          label: 'المساعد الذكي',      path: '/pages/ai.html',                restricted: false },
  { key: 'supplies',    label: 'التجهيز',            path: '/pages/supplies.html',          restricted: false },
  { key: 'fuel',        label: 'المحروقات',          path: '/pages/fuel.html',              restricted: false },
  { key: 'crew',        label: 'الطاقم',             path: '/pages/crew.html',              restricted: false },
  { key: 'drivers',     label: 'سائقو الوسائل البرية', path: '/pages/drivers.html',         restricted: false },
  { key: 'guidance',    label: 'الإرشاد البحري',     path: '/pages/maritime-guidance.html', restricted: true  }
];
const KEYS = PAGES.map(p => p.key);

/* ── الوحدات / الإدارات: أضف هنا أي وحدة جديدة ── */
const UNIT_GROUP = 'الإدارة المركزية بتونس';
const UNITS = [
  { label: 'إدارة إسناد الوحدات البحرية', group: UNIT_GROUP },
  { label: 'إدارة الأبحاث والاستعلامات',  group: UNIT_GROUP },
  { label: 'إدارة الأمن العمومي',          group: UNIT_GROUP },
  { label: 'الإدارة المركزية بتونس (مكتب الإدارة العامة)', group: UNIT_GROUP },
  { label: 'وحدة جهوية / ميدانية', group: 'الوحدات الجهوية' }
];

const schema = new mongoose.Schema({
  userId: { type: String, required: true, unique: true, index: true },
  username: { type: String, default: '' },
  mode: { type: String, enum: ['all', 'custom', 'default'], default: 'default' },
  unit: { type: String, default: '', maxlength: 120 },
  pages: { type: [String], default: [] },
  updatedBy: { type: String, default: '' },
  updatedAt: { type: Date, default: Date.now }
}, { collection: 'page_access' });
const Access = mongoose.models.PageAccess || mongoose.model('PageAccess', schema);

const roleOf = u => normalizeRole(u && u.role);

/** الصفحات المسموحة لمستخدم (مصفوفة مفاتيح) */
async function allowedPages(user) {
  if (!user) return [];
  if (roleOf(user) === 'admin') return KEYS.slice();
  const rec = await Access.findOne({ userId: String(user.id || user._id) }).lean();
  if (!rec || rec.mode === 'default') return PAGES.filter(p => !p.restricted).map(p => p.key);
  if (rec.mode === 'all') return KEYS.slice();
  return (rec.pages || []).filter(k => KEYS.includes(k));
}
async function canAccessPage(user, key) { return (await allowedPages(user)).includes(key); }
function requirePage(key) {
  return async (req, res, next) => {
    try {
      if (await canAccessPage(req.user, key)) return next();
      return res.status(403).json({ success: false, error: 'ليس لديك صلاحية الوصول إلى هذه الصفحة', code: 'PAGE_DENIED', page: key });
    } catch (e) { return res.status(500).json({ success: false, error: 'خطأ في التحقق من الصلاحية' }); }
  };
}
const adminOnly = (req, res, next) =>
  roleOf(req.user) === 'admin' ? next() : res.status(403).json({ success: false, error: 'للمسؤول فقط' });

/* ── صلاحياتي (لإخفاء القوائم وحماية الصفحات في المتصفح) ── */
router.get('/me', async (req, res) => {
  try {
    const rec = await Access.findOne({ userId: String(req.user.id || req.user._id) }).lean();
    res.json({ success: true, pages: await allowedPages(req.user), all: PAGES, unit: (rec && rec.unit) || '' });
  }
  catch (e) { res.status(500).json({ success: false, error: 'خطأ' }); }
});

/* ── للمسؤول: كل المستخدمين مع صلاحياتهم ── */
router.get('/users', adminOnly, async (req, res) => {
  try {
    const User = getUser();
    const users = await User.find().sort({ createdAt: -1 }).limit(500).lean();
    const recs = await Access.find().lean();
    const map = new Map(recs.map(r => [r.userId, r]));
    res.json({
      success: true, pages: PAGES, units: UNITS,
      users: users.map(u => {
        const id = String(u.id || u._id);
        const r = map.get(id);
        const isAdmin = normalizeRole(u.role) === 'admin';
        return {
          id, username: u.username, name: u.name || '', role: normalizeRole(u.role), active: u.isActive !== false,
          unit: (r && r.unit) || '',
          mode: isAdmin ? 'all' : (r ? r.mode : 'default'),
          pages: isAdmin ? KEYS : ((!r || r.mode === 'default') ? PAGES.filter(p => !p.restricted).map(p => p.key) : (r.mode === 'all' ? KEYS : r.pages)),
          locked: isAdmin
        };
      })
    });
  } catch (e) { console.error('❌ [ACCESS] users:', e.message); res.status(500).json({ success: false, error: 'خطأ' }); }
});

/* ── للمسؤول: حفظ وحدة المستخدم وصلاحيات صفحاته ── */
router.put('/users/:id', adminOnly, csrf, async (req, res) => {
  try {
    const id = String(req.params.id), body = req.body || {};
    const mode = body.mode;
    if (mode !== undefined && !['all', 'custom', 'default'].includes(mode)) return res.status(400).json({ success: false, error: 'نمط غير صالح' });
    const User = getUser();
    const u = await User.findOne({ $or: [{ id }, ...(/^[a-f0-9]{24}$/i.test(id) ? [{ _id: id }] : [])] }).lean();
    if (!u) return res.status(404).json({ success: false, error: 'مستخدم غير موجود' });
    const isAdmin = normalizeRole(u.role) === 'admin';
    if (isAdmin && mode !== undefined && mode !== 'all') return res.status(400).json({ success: false, error: 'المسؤول يملك كل الصفحات دائماً' });
    const uid = String(u.id || u._id);
    const cur = await Access.findOne({ userId: uid }).lean();
    const upd = { userId: uid, username: u.username, updatedBy: req.user.username || req.user.name || '', updatedAt: new Date() };
    upd.unit = body.unit !== undefined ? String(body.unit || '').replace(/[<>]/g, '').trim().slice(0, 120) : ((cur && cur.unit) || '');
    if (isAdmin) { upd.mode = 'all'; upd.pages = []; }
    else if (mode === undefined) { upd.mode = (cur && cur.mode) || 'default'; upd.pages = (cur && cur.pages) || []; }
    else {
      upd.mode = mode;
      upd.pages = mode === 'custom' ? [...new Set((Array.isArray(body.pages) ? body.pages : []).filter(k => KEYS.includes(k)))] : [];
    }
    await Access.findOneAndUpdate({ userId: uid }, upd, { upsert: true, new: true, setDefaultsOnInsert: true });
    await addLog({ userId: req.user.id, userName: req.user.name, action: 'update', resource: 'page-access',
      resourceId: uid, resourceName: u.username, status: 'success', ip: req.ip, requestId: req.requestId,
      details: { mode: upd.mode, pages: upd.pages, unit: upd.unit } });
    res.json({ success: true });
  } catch (e) { console.error('❌ [ACCESS] save:', e.message); res.status(500).json({ success: false, error: 'خطأ' }); }
});

module.exports = function (app, mw) {
  if (mw.User) UserModel = mw.User;
  authenticateAccessToken = mw.authenticateAccessToken;
  csrfProtection = mw.csrfProtection;
  if (typeof mw.normalizeRole === 'function') normalizeRole = mw.normalizeRole;
  if (typeof mw.addSystemLog === 'function') addLog = mw.addSystemLog;
  app.locals.pageAccess = { allowedPages, canAccessPage, requirePage, PAGES };
  app.use('/api/access', authenticateAccessToken, router);
  console.log('✅ [ACCESS] page-access loaded');
};
module.exports.PAGES = PAGES;
