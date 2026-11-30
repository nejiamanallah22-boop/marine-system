// routes/migrantRoutes.js
const express = require('express');
const router = express.Router();
const Migrant = require('../models/Migrant');
const { uploadImage, uploadFile } = require('../config/multer');
const XLSX = require('xlsx');
const cloudinary = require('../config/cloudinary');

// ==========================================================
// 1. الإحصائيات
// ==========================================================
router.get('/api/migrants/stats', async (req, res) => {
    try {
        const [total, wanted, underWatch, detained, highRisk] = await Promise.all([
            Migrant.countDocuments(),
            Migrant.countDocuments({ securityStatus: 'مطلوب أمنياً' }),
            Migrant.countDocuments({ securityStatus: 'تحت المراقبة' }),
            Migrant.countDocuments({ securityStatus: 'محبوس' }),
            Migrant.countDocuments({ riskLevel: { $in: ['عالي', 'حرج'] } })
        ]);
        res.json({ total, wanted, underWatch, detained, highRisk });
    } catch (error) {
        res.status(500).json({ message: 'فشل جلب الإحصائيات', error: error.message });
    }
});

// ==========================================================
// 2. جلب القائمة
// ==========================================================
router.get('/api/migrants', async (req, res) => {
    try {
        let filter = {};
        if (req.query.region)   filter.region = req.query.region;
        if (req.query.district) filter.district = req.query.district;
        if (req.query.status)   filter.securityStatus = req.query.status;
        if (req.query.role)     filter.role = req.query.role;
        if (req.query.risk)     filter.riskLevel = req.query.risk;
        if (req.query.search) {
            filter.$or = [
                { firstName:    { $regex: req.query.search, $options: 'i' } },
                { lastName:     { $regex: req.query.search, $options: 'i' } },
                { idCardNumber: { $regex: req.query.search, $options: 'i' } },
                { phone:        { $regex: req.query.search, $options: 'i' } }
            ];
        }
        const migrants = await Migrant.find(filter).sort({ createdAt: -1 });
        res.json(migrants);
    } catch (error) {
        res.status(500).json({ message: 'حدث خطأ', error: error.message });
    }
});

// ==========================================================
// 3. جلب سجل واحد
// ==========================================================
router.get('/api/migrants/:id', async (req, res) => {
    try {
        const migrant = await Migrant.findById(req.params.id);
        if (!migrant) return res.status(404).json({ message: 'غير موجود' });
        res.json(migrant);
    } catch (error) {
        res.status(500).json({ message: 'خطأ', error: error.message });
    }
});

// ==========================================================
// 4. إضافة سجل
// ==========================================================
router.post('/api/migrants', async (req, res) => {
    try {
        const newMigrant = new Migrant(req.body);
        await newMigrant.save();
        res.status(201).json({ message: '✅ تم الحفظ', data: newMigrant });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(400).json({ message: 'رقم البطاقة مسجل مسبقاً', error: 'Duplicate' });
        }
        res.status(400).json({ message: 'خطأ في البيانات', error: error.message });
    }
});

// ==========================================================
// 5. تحديث سجل
// ==========================================================
router.put('/api/migrants/:id', async (req, res) => {
    try {
        const updated = await Migrant.findByIdAndUpdate(
            req.params.id,
            { ...req.body, lastUpdated: Date.now() },
            { new: true, runValidators: true }
        );
        if (!updated) return res.status(404).json({ message: 'غير موجود' });
        res.json({ message: '✅ تم التحديث', data: updated });
    } catch (error) {
        res.status(400).json({ message: 'خطأ', error: error.message });
    }
});

// ==========================================================
// 6. حذف سجل (مع حذف صوره من Cloudinary)
// ==========================================================
router.delete('/api/migrants/:id', async (req, res) => {
    try {
        const migrant = await Migrant.findById(req.params.id);
        if (!migrant) return res.status(404).json({ message: 'غير موجود' });

        // حذف الصور من Cloudinary
        const deleteImage = async (url) => {
            if (!url) return;
            try {
                const parts = url.split('/');
                const fileWithExt = parts[parts.length - 1];
                const folder = parts[parts.length - 2];
                const publicId = `${folder}/${fileWithExt.split('.')[0]}`;
                await cloudinary.uploader.destroy(publicId);
            } catch (e) { console.warn('Cloudinary delete failed:', e.message); }
        };

        await deleteImage(migrant.photoUrl);
        await deleteImage(migrant.idCardFrontUrl);
        await deleteImage(migrant.idCardBackUrl);

        await Migrant.findByIdAndDelete(req.params.id);
        res.json({ message: '🗑️ تم الحذف' });
    } catch (error) {
        res.status(500).json({ message: 'خطأ', error: error.message });
    }
});

// ==========================================================
// 7. رفع الصور (شخصية + بطاقة أمامي/خلفي)
// ==========================================================
router.post(
    '/api/migrants/:id/upload',
    uploadImage.fields([
        { name: 'photo',       maxCount: 1 },
        { name: 'idCardFront', maxCount: 1 },
        { name: 'idCardBack',  maxCount: 1 }
    ]),
    async (req, res) => {
        try {
            const migrant = await Migrant.findById(req.params.id);
            if (!migrant) return res.status(404).json({ message: 'السجل غير موجود' });

            if (req.files.photo)       migrant.photoUrl       = req.files.photo[0].path;
            if (req.files.idCardFront) migrant.idCardFrontUrl = req.files.idCardFront[0].path;
            if (req.files.idCardBack)  migrant.idCardBackUrl  = req.files.idCardBack[0].path;

            await migrant.save();
            res.json({ message: '✅ تم رفع الصور', data: migrant });
        } catch (error) {
            res.status(500).json({ message: 'فشل رفع الصور', error: error.message });
        }
    }
);

// ==========================================================
// 8. حذف صورة محددة
// ==========================================================
router.delete('/api/migrants/:id/image/:type', async (req, res) => {
    try {
        const { id, type } = req.params;
        const migrant = await Migrant.findById(id);
        if (!migrant) return res.status(404).json({ message: 'السجل غير موجود' });

        const map = {
            photo:       { url: migrant.photoUrl,       field: 'photoUrl' },
            front:       { url: migrant.idCardFrontUrl, field: 'idCardFrontUrl' },
            back:        { url: migrant.idCardBackUrl,  field: 'idCardBackUrl' }
        };
        if (!map[type]) return res.status(400).json({ message: 'نوع الصورة غير صحيح' });

        // حذف من Cloudinary
        if (map[type].url) {
            const parts = map[type].url.split('/');
            const fileWithExt = parts[parts.length - 1];
            const folder = parts[parts.length - 2];
            const publicId = `${folder}/${fileWithExt.split('.')[0]}`;
            try { await cloudinary.uploader.destroy(publicId); } catch (e) {}
        }

        migrant[map[type].field] = '';
        await migrant.save();
        res.json({ message: '🗑️ تم حذف الصورة', data: migrant });
    } catch (error) {
        res.status(500).json({ message: 'خطأ', error: error.message });
    }
});

// ==========================================================
// 9. تصدير Excel
// ==========================================================
router.get('/api/migrants/export/excel', async (req, res) => {
    try {
        const migrants = await Migrant.find().lean();
        const rows = migrants.map(m => ({
            'الاسم':            m.firstName,
            'اللقب':            m.lastName,
            'رقم البطاقة':      m.idCardNumber,
            'الجنس':            m.gender || '',
            'تاريخ الميلاد':    m.birthDate ? new Date(m.birthDate).toLocaleDateString('ar-EG') : '',
            'الهاتف':           m.phone,
            'هاتف بديل':        m.altPhone || '',
            'العنوان':          m.address,
            'الإقليم':          m.region,
            'المنطقة':          m.district,
            'الدور':            m.role,
            'الوضع الأمني':     m.securityStatus,
            'مستوى الخطورة':    m.riskLevel,
            'الشبكات المرتبطة': m.linkedNetworks || '',
            'المركبة':          m.vehicleInfo || '',
            'ملاحظات':          m.notes || '',
            'تاريخ التسجيل':    new Date(m.createdAt).toLocaleDateString('ar-EG')
        }));

        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.json_to_sheet(rows);
        XLSX.utils.book_append_sheet(wb, ws, 'السجلات');

        ws['!cols'] = [
            {wch: 15}, {wch: 15}, {wch: 15}, {wch: 8}, {wch: 12},
            {wch: 15}, {wch: 15}, {wch: 25}, {wch: 15}, {wch: 15},
            {wch: 15}, {wch: 15}, {wch: 12}, {wch: 20}, {wch: 15},
            {wch: 30}, {wch: 12}
        ];

        const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="migrants-${Date.now()}.xlsx"`);
        res.send(buffer);
    } catch (error) {
        res.status(500).json({ message: 'فشل التصدير', error: error.message });
    }
});

// ==========================================================
// 10. تصدير CSV
// ==========================================================
router.get('/api/migrants/export/csv', async (req, res) => {
    try {
        const migrants = await Migrant.find().lean();
        const headers = ['الاسم','اللقب','رقم البطاقة','الجنس','تاريخ الميلاد','الهاتف','هاتف بديل','العنوان','الإقليم','المنطقة','الدور','الوضع الأمني','مستوى الخطورة','الشبكات المرتبطة','المركبة','ملاحظات'];
        
        const csvRows = [headers.join(',')];
        for (const m of migrants) {
            const row = [
                m.firstName, m.lastName, m.idCardNumber, m.gender || '',
                m.birthDate ? new Date(m.birthDate).toLocaleDateString('ar-EG') : '',
                m.phone, m.altPhone || '', m.address, m.region, m.district,
                m.role, m.securityStatus, m.riskLevel,
                m.linkedNetworks || '', m.vehicleInfo || '', m.notes || ''
            ].map(v => `"${String(v).replace(/"/g, '""')}"`);
            csvRows.push(row.join(','));
        }

        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="migrants-${Date.now()}.csv"`);
        res.send('\uFEFF' + csvRows.join('\n')); // BOM لدعم العربية في Excel
    } catch (error) {
        res.status(500).json({ message: 'فشل التصدير', error: error.message });
    }
});

// ==========================================================
// 11. استيراد Excel
// ==========================================================
router.post('/api/migrants/import/excel', uploadFile.single('file'), async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ message: 'لم يتم رفع ملف' });

        const wb = XLSX.read(req.file.buffer, { type: 'buffer' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws);

        let added = 0, skipped = 0, errors = [];

        for (const row of rows) {
            try {
                const idCard = String(row['رقم البطاقة'] || '').trim();
                if (!idCard) { skipped++; continue; }

                const exists = await Migrant.findOne({ idCardNumber: idCard });
                if (exists) { skipped++; continue; }

                await Migrant.create({
                    firstName:      row['الاسم'],
                    lastName:       row['اللقب'],
                    idCardNumber:   idCard,
                    gender:         row['الجنس'] || '',
                    birthDate:      row['تاريخ الميلاد'] ? new Date(row['تاريخ الميلاد']) : null,
                    phone:          String(row['الهاتف'] || ''),
                    altPhone:       row['هاتف بديل'] || '',
                    address:        row['العنوان'] || '',
                    region:         row['الإقليم'] || '',
                    district:       row['المنطقة'] || '',
                    role:           row['الدور'] || 'أخرى',
                    securityStatus: row['الوضع الأمني'] || 'تحت المراقبة',
                    riskLevel:      row['مستوى الخطورة'] || 'متوسط',
                    linkedNetworks: row['الشبكات المرتبطة'] || '',
                    vehicleInfo:    row['المركبة'] || '',
                    notes:          row['ملاحظات'] || ''
                });
                added++;
            } catch (err) {
                errors.push({ row: row['رقم البطاقة'], error: err.message });
            }
        }

        res.json({ message: '✅ تم الاستيراد', added, skipped, errors, total: rows.length });
    } catch (error) {
        res.status(500).json({ message: 'فشل الاستيراد', error: error.message });
    }
});

// ==========================================================
// 12. الأقاليم
// ==========================================================
router.get('/api/regions', (req, res) => {
    res.json([
        { name: "نواكشوط الغربية",  districts: ["تفرغ زينة", "لكصر", "السبخة", "دار النعيم"] },
        { name: "نواكشوط الشمالية", districts: ["تيارت", "توجنين", "دار النعيم"] },
        { name: "نواكشوط الجنوبية", districts: ["عرفات", "الرياض", "الميناء"] },
        { name: "داخلت نواذيبو",    districts: ["نواذيبو", "بولنوار"] },
        { name: "ترارزة",           districts: ["روصو", "بوتلميت", "كرمسين", "المذرذرة"] },
        { name: "آدرار",            districts: ["أطار", "شنقيط", "أوجفت"] },
        { name: "الحوض الشرقي",     districts: ["النعمة", "تمبدغة", "جيكني"] },
        { name: "الحوض الغربي",     districts: ["لعيون", "كوبني", "تامشكط"] },
        { name: "العصابة",          districts: ["كيفه", "كنكوصة"] },
        { name: "البراكنة",         districts: ["ألاك", "بوكي", "مقطع لحجار"] }
    ]);
});

module.exports = router;
