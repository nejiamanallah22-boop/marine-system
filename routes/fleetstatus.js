
// routes/fleetstatus.js — إجراءات الأسطول (مجموعة مستقلة لا تمسّ نموذج Vessel)
const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  vesselKey: { type: String, required: true, unique: true, index: true },
  procedures: { type: String, default: '' },
  deadline: { type: String, default: '' },   // نص حر: تاريخ أو "غير محدد" أو "نهاية الأسبوع"
  updatedBy: { type: String, default: '' }
}, { timestamps: true, collection: 'fleet_status' });
const FS = mongoose.models.FleetStatus || mongoose.model('FleetStatus', schema);
const WRITE = ['admin', 'manager', 'editor', 'maintenance_unit'];

module.exports = function (app, { authenticateAccessToken, csrfProtection, normalizeRole, addSystemLog }) {
  app.get('/api/fleet-status', authenticateAccessToken, async (req, res) => {
    try {
      const rows = await FS.find({}).lean();
      res.json(rows.map(r => ({ vesselKey: r.vesselKey, procedures: r.procedures, deadline: r.deadline, updatedAt: r.updatedAt })));
    } catch (e) { res.status(500).json({ error: 'تعذر تحميل الإجراءات' }); }
  });

  app.put('/api/fleet-status/:key', authenticateAccessToken, csrfProtection, async (req, res) => {
    try {
      const role = normalizeRole ? normalizeRole(req.user && req.user.role) : (req.user && req.user.role);
      if (!WRITE.includes(role)) return res.status(403).json({ error: 'غير مصرح' });
      const key = String(req.params.key || '').slice(0, 80);
      if (!key) return res.status(400).json({ error: 'مفتاح غير صالح' });
      const procedures = String((req.body || {}).procedures || '').slice(0, 3000).trim();
      const deadline = String((req.body || {}).deadline || '').slice(0, 100).trim();
      if (!procedures && !deadline) {
        await FS.deleteOne({ vesselKey: key });
        return res.json({ ok: true, deleted: true });
      }
      const doc = await FS.findOneAndUpdate({ vesselKey: key },
        { $set: { procedures, deadline, updatedBy: (req.user && (req.user.username || req.user.name)) || '' } },
        { upsert: true, new: true }).lean();
      try { addSystemLog && addSystemLog(req, 'تحديث إجراءات مركب', key); } catch (_) {}
      res.json({ ok: true, item: { vesselKey: doc.vesselKey, procedures: doc.procedures, deadline: doc.deadline } });
    } catch (e) { res.status(500).json({ error: 'تعذر الحفظ' }); }
  });
};
