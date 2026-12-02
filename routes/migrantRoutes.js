// routes/guidance.js
// ═══════════════════════════════════════════════════════════
// ⚓ MARITIME GUIDANCE — الإرشاد البحري (v11.3.0)
// 🔗 مرتبط بـ Migrant.js + GuidanceOperation.js
// ═══════════════════════════════════════════════════════════
'use strict';

module.exports = function registerGuidanceRoutes(app, deps) {
    const {
        Migrant,
        GuidanceOperation,
        authenticateAccessToken,
        csrfProtection,
        requireAdmin,
        hasPermission,
        validateString,
        validateDate,
        buildIdQuery,
        randomId,
        addSystemLog,
        notify,
        normalizeRole
    } = deps;

    console.log('⚓ [GUIDANCE] Registering routes...');

    // ─────────────────────────────────────────────
    // 📊 GET /api/guidance/meta
    // ─────────────────────────────────────────────
    app.get('/api/guidance/meta', authenticateAccessToken, async (req, res) => {
        try {
            if (typeof Migrant === 'undefined' || !Migrant) {
                return res.status(503).json({
                    success: false,
                    error: 'وحدة الإرشاد البحري غير مُفعّلة — Migrant model مفقود'
                });
            }

            const [total, byRisk, byStatus, byRole] = await Promise.all([
                Migrant.countDocuments(),
                Migrant.aggregate([{ $group: { _id: '$riskLevel', count: { $sum: 1 } } }]),
                Migrant.aggregate([{ $group: { _id: '$securityStatus', count: { $sum: 1 } } }]),
                Migrant.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }])
            ]);

            const [regions, districts] = await Promise.all([
                Migrant.distinct('region'),
                Migrant.distinct('district')
            ]);

            let opStats = { total: 0, byStatus: {}, byType: {} };
            if (typeof GuidanceOperation !== 'undefined' && GuidanceOperation) {
                try { opStats = await GuidanceOperation.getStats(); } catch (e) {}
            }

            res.json({
                success: true,
                stats: {
                    total,
                    byRisk: Object.fromEntries(byRisk.map(x => [x._id || 'غير محدد', x.count])),
                    byStatus: Object.fromEntries(byStatus.map(x => [x._id || 'غير محدد', x.count])),
                    byRole: Object.fromEntries(byRole.map(x => [x._id || 'غير محدد', x.count])),
                    operations: opStats
                },
                options: {
                    regions: regions.filter(Boolean),
                    districts: districts.filter(Boolean),
                    roles: ['منظم شبكة', 'وسيط', 'ممول', 'مزور وثائق', 'أخرى'],
                    securityStatuses: ['موثوق', 'تحت المراقبة', 'حالة سراح', 'مفتش عنده', 'مطلوب أمنياً', 'محبوس', 'أخرى'],
                    riskLevels: ['منخفض', 'متوسط', 'عالي', 'حرج'],
                    operationTypes: ['دورية', 'إنقاذ', 'مرافقة', 'تمشيط', 'تدخل', 'أخرى'],
                    operationStatuses: ['مخططة', 'جارية', 'مكتملة', 'ملغاة'],
                    operationPriorities: ['منخفض', 'متوسط', 'عالي', 'عاجل']
                },
                version: '11.3.0',
                timestamp: new Date().toISOString()
            });
        } catch (e) {
            console.error('❌ GET /api/guidance/meta:', e.message);
            res.status(500).json({ success: false, error: 'فشل تحميل البيانات الوصفية' });
        }
    });

    // ─────────────────────────────────────────────
    // 👤 GET /api/guidance/persons
    // ─────────────────────────────────────────────
    app.get('/api/guidance/persons', authenticateAccessToken, async (req, res) => {
        try {
            if (typeof Migrant === 'undefined' || !Migrant) {
                return res.status(503).json({ success: false, error: 'وحدة غير مُفعّلة' });
            }

            const limit  = Math.min(parseInt(req.query.limit) || 100, 500);
            const skip   = Math.max(parseInt(req.query.skip) || 0, 0);
            const search = (req.query.search || '').trim();

            const query = {};
            if (req.query.region)         query.region = req.query.region;
            if (req.query.district)       query.district = req.query.district;
            if (req.query.role)           query.role = req.query.role;
            if (req.query.riskLevel)      query.riskLevel = req.query.riskLevel;
            if (req.query.securityStatus) query.securityStatus = req.query.securityStatus;

            if (search) {
                query.$or = [
                    { firstName: { $regex: search, $options: 'i' } },
                    { lastName:  { $regex: search, $options: 'i' } },
                    { idCardNumber: { $regex: search, $options: 'i' } },
                    { phone: { $regex: search, $options: 'i' } }
                ];
            }

            const [items, total] = await Promise.all([
                Migrant.find(query).sort({ lastUpdated: -1 }).skip(skip).limit(limit).lean(),
                Migrant.countDocuments(query)
            ]);

            const canViewSensitive = hasPermission(req.user, 'sensitive:view');

            res.json({
                success: true,
                total,
                count: items.length,
                persons: items.map(m => ({
                    id: m._id.toString(),
                    _id: m._id.toString(),
                    fullName: `${m.firstName} ${m.lastName}`,
                    firstName: m.firstName,
                    lastName: m.lastName,
                    nationalId: canViewSensitive ? m.idCardNumber : '****',
                    role: m.role,
                    phone: canViewSensitive ? m.phone : '***',
                    altPhone: canViewSensitive ? (m.altPhone || '') : '',
                    address: m.address,
                    region: m.region,
                    district: m.district,
                    securityStatus: m.securityStatus,
                    riskLevel: m.riskLevel,
                    linkedNetworks: m.linkedNetworks || '',
                    vehicleInfo: m.vehicleInfo || '',
                    notes: m.notes || '',
                    photoUrl: m.photoUrl || '',
                    idCardFrontUrl: canViewSensitive ? (m.idCardFrontUrl || '') : '',
                    idCardBackUrl: canViewSensitive ? (m.idCardBackUrl || '') : '',
                    age: m.birthDate ? Math.floor((Date.now() - new Date(m.birthDate).getTime()) / (1000*60*60*24*365.25)) : null,
                    lastUpdated: m.lastUpdated,
                    createdAt: m.createdAt
                })),
                _sensitiveFieldsHidden: !canViewSensitive
            });
        } catch (e) {
            console.error('❌ GET /api/guidance/persons:', e.message);
            res.status(500).json({ success: false, error: 'فشل تحميل الأشخاص' });
        }
    });

    // ─────────────────────────────────────────────
    // ⚓ GET /api/guidance/operations
    // ─────────────────────────────────────────────
    app.get('/api/guidance/operations', authenticateAccessToken, async (req, res) => {
        try {
            if (typeof GuidanceOperation === 'undefined' || !GuidanceOperation) {
                return res.json({
                    success: true, total: 0, count: 0, operations: [],
                    _note: 'GuidanceOperation model غير مُعرّف'
                });
            }

            const limit = Math.min(parseInt(req.query.limit) || 100, 500);
            const skip  = Math.max(parseInt(req.query.skip) || 0, 0);

            const query = {};
            if (req.query.status) query.status = req.query.status;
            if (req.query.type)   query.type   = req.query.type;
            if (req.query.region) query.region = req.query.region;

            const [items, total] = await Promise.all([
                GuidanceOperation.find(query).sort({ startDate: -1 }).skip(skip).limit(limit).lean(),
                GuidanceOperation.countDocuments(query)
            ]);

            res.json({
                success: true, total, count: items.length,
                operations: items.map(o => ({
                    id: o.id || o._id.toString(),
                    _id: o._id.toString(),
                    title: o.title, type: o.type,
                    vesselName: o.vesselName || '',
                    personNames: o.personNames || [],
                    startDate: o.startDate,
                    endDate: o.endDate || null,
                    region: o.region || '',
                    status: o.status, priority: o.priority,
                    description: o.description || '',
                    outcome: o.outcome || '',
                    createdByName: o.createdByName || 'system',
                    createdAt: o.createdAt
                }))
            });
        } catch (e) {
            console.error('❌ GET /api/guidance/operations:', e.message);
            res.status(500).json({ success: false, error: 'فشل تحميل العمليات' });
        }
    });

    // ─────────────────────────────────────────────
    // ➕ POST /api/guidance/persons
    // ─────────────────────────────────────────────
    app.post('/api/guidance/persons', authenticateAccessToken, csrfProtection, async (req, res) => {
        try {
            if (typeof Migrant === 'undefined' || !Migrant) {
                return res.status(503).json({ success: false, error: 'غير متاح' });
            }

            const firstName = validateString(req.body.firstName, { required: true, max: 100 });
            const lastName  = validateString(req.body.lastName,  { required: true, max: 100 });
            const idCardNumber = validateString(req.body.idCardNumber, { required: true, max: 50 });
            const phone = validateString(req.body.phone, { required: true, max: 30 });
            const address = validateString(req.body.address, { required: true, max: 500 });
            const region = validateString(req.body.region, { required: true, max: 100 });
            const district = validateString(req.body.district, { required: true, max: 100 });
            const role = ['منظم شبكة','وسيط','ممول','مزور وثائق','أخرى'].includes(req.body.role)
                ? req.body.role : null;

            if (!firstName || !lastName || !idCardNumber || !phone || !address || !region || !district || !role) {
                return res.status(400).json({ success: false, error: 'الحقول الإلزامية مفقودة' });
            }

            const exists = await Migrant.findOne({ idCardNumber });
            if (exists) return res.status(409).json({ success: false, error: 'رقم البطاقة مسجّل مسبقاً' });

            const m = await Migrant.create({
                firstName, lastName, idCardNumber,
                birthDate: validateDate(req.body.birthDate) || undefined,
                gender: ['ذكر','أنثى',''].includes(req.body.gender) ? req.body.gender : '',
                phone,
                altPhone: validateString(req.body.altPhone, { max: 30 }) || '',
                address, region, district, role,
                securityStatus: ['موثوق','تحت المراقبة','حالة سراح','مفتش عنده','مطلوب أمنياً','محبوس','أخرى'].includes(req.body.securityStatus)
                    ? req.body.securityStatus : 'تحت المراقبة',
                riskLevel: ['منخفض','متوسط','عالي','حرج'].includes(req.body.riskLevel)
                    ? req.body.riskLevel : 'متوسط',
                linkedNetworks: validateString(req.body.linkedNetworks, { max: 500 }) || '',
                vehicleInfo: validateString(req.body.vehicleInfo, { max: 500 }) || '',
                notes: validateString(req.body.notes, { max: 2000 }) || '',
                photoUrl: validateString(req.body.photoUrl, { max: 500 }) || '',
                idCardFrontUrl: validateString(req.body.idCardFrontUrl, { max: 500 }) || '',
                idCardBackUrl: validateString(req.body.idCardBackUrl, { max: 500 }) || '',
                recordedBy: req.user.name || req.user.username
            });

            await addSystemLog({
                userId: req.user.id, userName: req.user.name,
                action: 'create', resource: 'guidance-person',
                resourceId: m._id.toString(), resourceName: `${m.firstName} ${m.lastName}`,
                status: 'success', ip: req.ip, requestId: req.requestId
            });

            res.status(201).json({
                success: true,
                message: 'تمت الإضافة بنجاح',
                person: { id: m._id.toString(), fullName: `${m.firstName} ${m.lastName}`, role: m.role }
            });
        } catch (e) {
            console.error('❌ POST /api/guidance/persons:', e.message);
            if (e.code === 11000) return res.status(409).json({ success: false, error: 'رقم البطاقة مسجّل مسبقاً' });
            res.status(500).json({ success: false, error: 'فشل الإضافة' });
        }
    });

    // ─────────────────────────────────────────────
    // ➕ POST /api/guidance/operations
    // ─────────────────────────────────────────────
    app.post('/api/guidance/operations', authenticateAccessToken, csrfProtection, async (req, res) => {
        try {
            if (typeof GuidanceOperation === 'undefined' || !GuidanceOperation) {
                return res.status(503).json({
                    success: false,
                    error: 'GuidanceOperation غير مُفعّل — أضف models/GuidanceOperation.js'
                });
            }

            const title = validateString(req.body.title, { required: true, max: 300 });
            if (!title) return res.status(400).json({ success: false, error: 'عنوان العملية مطلوب' });

            const op = await GuidanceOperation.create({
                id: randomId(8),
                title,
                type: ['دورية','إنقاذ','مرافقة','تمشيط','تدخل','أخرى'].includes(req.body.type)
                    ? req.body.type : 'دورية',
                vesselId: validateString(req.body.vesselId, { max: 100 }) || '',
                vesselName: validateString(req.body.vesselName, { max: 200 }) || '',
                personIds: Array.isArray(req.body.personIds) ? req.body.personIds.slice(0, 50) : [],
                personNames: Array.isArray(req.body.personNames) ? req.body.personNames.slice(0, 50) : [],
                startDate: validateDate(req.body.startDate) || new Date(),
                endDate: validateDate(req.body.endDate) || null,
                region: validateString(req.body.region, { max: 100 }) || '',
                zone: validateString(req.body.zone, { max: 100 }) || '',
                status: ['مخططة','جارية','مكتملة','ملغاة'].includes(req.body.status)
                    ? req.body.status : 'مخططة',
                priority: ['منخفض','متوسط','عالي','عاجل'].includes(req.body.priority)
                    ? req.body.priority : 'متوسط',
                description: validateString(req.body.description, { max: 5000 }) || '',
                outcome: validateString(req.body.outcome, { max: 5000 }) || '',
                createdBy: req.user.id,
                createdByName: req.user.name || req.user.username
            });

            await addSystemLog({
                userId: req.user.id, userName: req.user.name,
                action: 'create', resource: 'guidance-operation',
                resourceId: op.id, resourceName: op.title,
                status: 'success', ip: req.ip, requestId: req.requestId
            });

            await notify({
                type: 'info', category: 'operation',
                title: '⚓ عملية جديدة',
                message: `تم إنشاء "${op.title}" (${op.type})`,
                link: '/pages/maritime-guidance.html',
                icon: 'anchor',
                actorName: req.user.name || req.user.username
            });

            res.status(201).json({
                success: true,
                message: 'تمت إضافة العملية بنجاح',
                operation: {
                    id: op.id, _id: op._id.toString(),
                    title: op.title, type: op.type,
                    status: op.status, priority: op.priority,
                    startDate: op.startDate, createdAt: op.createdAt
                }
            });
        } catch (e) {
            console.error('❌ POST /api/guidance/operations:', e.message);
            res.status(500).json({ success: false, error: 'فشل إضافة العملية' });
        }
    });

    // ─────────────────────────────────────────────
    // 🔍 GET /api/guidance/persons/:id
    // ─────────────────────────────────────────────
    app.get('/api/guidance/persons/:id', authenticateAccessToken, async (req, res) => {
        try {
            if (typeof Migrant === 'undefined' || !Migrant) {
                return res.status(503).json({ success: false, error: 'غير متاح' });
            }
            const q = buildIdQuery(req.params.id);
            if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });
            const m = await Migrant.findOne(q).lean();
            if (!m) return res.status(404).json({ success: false, error: 'غير موجود' });
            const canViewSensitive = hasPermission(req.user, 'sensitive:view');
            res.json({
                success: true,
                person: {
                    ...m,
                    id: m._id.toString(),
                    fullName: `${m.firstName} ${m.lastName}`,
                    nationalId: canViewSensitive ? m.idCardNumber : '****',
                    phone: canViewSensitive ? m.phone : '***'
                }
            });
        } catch (e) {
            res.status(500).json({ success: false, error: 'فشل' });
        }
    });

    // ─────────────────────────────────────────────
    // 🔍 GET /api/guidance/operations/:id
    // ─────────────────────────────────────────────
    app.get('/api/guidance/operations/:id', authenticateAccessToken, async (req, res) => {
        try {
            if (typeof GuidanceOperation === 'undefined' || !GuidanceOperation) {
                return res.status(503).json({ success: false, error: 'غير متاح' });
            }
            const q = buildIdQuery(req.params.id);
            if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });
            const op = await GuidanceOperation.findOne(q).lean();
            if (!op) return res.status(404).json({ success: false, error: 'العملية غير موجودة' });
            res.json({ success: true, operation: { ...op, _id: op._id.toString() } });
        } catch (e) {
            console.error('❌ GET /api/guidance/operations/:id:', e.message);
            res.status(500).json({ success: false, error: 'فشل' });
        }
    });

    // ─────────────────────────────────────────────
    // ✏️ PUT /api/guidance/persons/:id
    // ─────────────────────────────────────────────
    app.put('/api/guidance/persons/:id', authenticateAccessToken, csrfProtection, async (req, res) => {
        try {
            if (typeof Migrant === 'undefined' || !Migrant) {
                return res.status(503).json({ success: false, error: 'غير متاح' });
            }
            const q = buildIdQuery(req.params.id);
            if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });
            const m = await Migrant.findOne(q);
            if (!m) return res.status(404).json({ success: false, error: 'غير موجود' });

            const allowed = ['firstName','lastName','phone','altPhone','address','region','district',
                'linkedNetworks','vehicleInfo','notes','photoUrl','idCardFrontUrl','idCardBackUrl'];
            for (const k of allowed) {
                if (req.body[k] !== undefined) {
                    const v = validateString(req.body[k], { max: k === 'notes' ? 2000 : 500 });
                    if (v !== null) m[k] = v;
                }
            }
            if (req.body.birthDate !== undefined) m.birthDate = validateDate(req.body.birthDate) || undefined;
            if (['ذكر','أنثى',''].includes(req.body.gender)) m.gender = req.body.gender;
            if (['منظم شبكة','وسيط','ممول','مزور وثائق','أخرى'].includes(req.body.role)) m.role = req.body.role;
            if (['موثوق','تحت المراقبة','حالة سراح','مفتش عنده','مطلوب أمنياً','محبوس','أخرى'].includes(req.body.securityStatus))
                m.securityStatus = req.body.securityStatus;
            if (['منخفض','متوسط','عالي','حرج'].includes(req.body.riskLevel)) m.riskLevel = req.body.riskLevel;

            m.lastUpdated = new Date();
            await m.save();

            await addSystemLog({
                userId: req.user.id, userName: req.user.name,
                action: 'update', resource: 'guidance-person',
                resourceId: m._id.toString(), resourceName: `${m.firstName} ${m.lastName}`,
                status: 'success', ip: req.ip, requestId: req.requestId
            });

            res.json({ success: true, message: 'تم التحديث' });
        } catch (e) {
            res.status(500).json({ success: false, error: 'فشل التحديث' });
        }
    });

    // ─────────────────────────────────────────────
    // ✏️ PUT /api/guidance/operations/:id
    // ─────────────────────────────────────────────
    app.put('/api/guidance/operations/:id', authenticateAccessToken, csrfProtection, async (req, res) => {
        try {
            if (typeof GuidanceOperation === 'undefined' || !GuidanceOperation) {
                return res.status(503).json({ success: false, error: 'غير متاح' });
            }
            const q = buildIdQuery(req.params.id);
            if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });

            const op = await GuidanceOperation.findOne(q);
            if (!op) return res.status(404).json({ success: false, error: 'العملية غير موجودة' });

            if (req.body.title !== undefined) {
                const t = validateString(req.body.title, { required: true, max: 300 });
                if (!t) return res.status(400).json({ success: false, error: 'عنوان غير صالح' });
                op.title = t;
            }
            if (['دورية','إنقاذ','مرافقة','تمشيط','تدخل','أخرى'].includes(req.body.type)) op.type = req.body.type;
            if (['مخططة','جارية','مكتملة','ملغاة'].includes(req.body.status)) op.status = req.body.status;
            if (['منخفض','متوسط','عالي','عاجل'].includes(req.body.priority)) op.priority = req.body.priority;
            if (req.body.vesselName !== undefined) op.vesselName = validateString(req.body.vesselName, { max: 200 }) || '';
            if (req.body.region !== undefined) op.region = validateString(req.body.region, { max: 100 }) || '';
            if (req.body.zone !== undefined) op.zone = validateString(req.body.zone, { max: 100 }) || '';
            if (req.body.description !== undefined) op.description = validateString(req.body.description, { max: 5000 }) || '';
            if (req.body.outcome !== undefined) op.outcome = validateString(req.body.outcome, { max: 5000 }) || '';
            if (req.body.startDate !== undefined) op.startDate = validateDate(req.body.startDate) || op.startDate;
            if (req.body.endDate !== undefined) op.endDate = validateDate(req.body.endDate) || null;
            if (Array.isArray(req.body.personNames)) op.personNames = req.body.personNames.slice(0, 50);

            op.updatedAt = new Date();
            await op.save();

            await addSystemLog({
                userId: req.user.id, userName: req.user.name,
                action: 'update', resource: 'guidance-operation',
                resourceId: op.id, resourceName: op.title,
                status: 'success', ip: req.ip, requestId: req.requestId
            });

            res.json({
                success: true, message: 'تم التحديث',
                operation: { id: op.id, title: op.title, status: op.status, priority: op.priority }
            });
        } catch (e) {
            console.error('❌ PUT /api/guidance/operations/:id:', e.message);
            res.status(500).json({ success: false, error: 'فشل التحديث' });
        }
    });

    // ─────────────────────────────────────────────
    // 🗑️ DELETE /api/guidance/persons/:id
    // ─────────────────────────────────────────────
    app.delete('/api/guidance/persons/:id', authenticateAccessToken, csrfProtection, requireAdmin, async (req, res) => {
        try {
            if (typeof Migrant === 'undefined' || !Migrant) {
                return res.status(503).json({ success: false, error: 'غير متاح' });
            }
            const q = buildIdQuery(req.params.id);
            if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });
            const m = await Migrant.findOne(q);
            if (!m) return res.status(404).json({ success: false, error: 'غير موجود' });
            const name = `${m.firstName} ${m.lastName}`;
            const mid = m._id.toString();
            await Migrant.deleteOne({ _id: m._id });
            await addSystemLog({
                userId: req.user.id, userName: req.user.name,
                action: 'delete', resource: 'guidance-person',
                resourceId: mid, resourceName: name,
                status: 'success', ip: req.ip, requestId: req.requestId
            });
            res.json({ success: true, message: 'تم الحذف' });
        } catch (e) {
            res.status(500).json({ success: false, error: 'فشل' });
        }
    });

    // ─────────────────────────────────────────────
    // 🗑️ DELETE /api/guidance/operations/:id
    // ─────────────────────────────────────────────
    app.delete('/api/guidance/operations/:id', authenticateAccessToken, csrfProtection, requireAdmin, async (req, res) => {
        try {
            if (typeof GuidanceOperation === 'undefined' || !GuidanceOperation) {
                return res.status(503).json({ success: false, error: 'غير متاح' });
            }
            const q = buildIdQuery(req.params.id);
            if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });

            const op = await GuidanceOperation.findOne(q);
            if (!op) return res.status(404).json({ success: false, error: 'العملية غير موجودة' });

            const title = op.title;
            const oid = op.id;
            await GuidanceOperation.deleteOne({ _id: op._id });

            await addSystemLog({
                userId: req.user.id, userName: req.user.name,
                action: 'delete', resource: 'guidance-operation',
                resourceId: oid, resourceName: title,
                status: 'success', ip: req.ip, requestId: req.requestId
            });

            res.json({ success: true, message: 'تم الحذف' });
        } catch (e) {
            console.error('❌ DELETE /api/guidance/operations/:id:', e.message);
            res.status(500).json({ success: false, error: 'فشل الحذف' });
        }
    });

    console.log('✅ [GUIDANCE] Routes registered successfully');
    console.log('   📌 GET    /api/guidance/meta');
    console.log('   📌 GET    /api/guidance/persons');
    console.log('   📌 POST   /api/guidance/persons');
    console.log('   📌 GET    /api/guidance/persons/:id');
    console.log('   📌 PUT    /api/guidance/persons/:id');
    console.log('   📌 DELETE /api/guidance/persons/:id');
    console.log('   📌 GET    /api/guidance/operations');
    console.log('   📌 POST   /api/guidance/operations');
    console.log('   📌 GET    /api/guidance/operations/:id');
    console.log('   📌 PUT    /api/guidance/operations/:id');
    console.log('   📌 DELETE /api/guidance/operations/:id');
};
