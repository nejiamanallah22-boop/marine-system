// routes/migrantRoutes.js
const express = require('express');
const router = express.Router();
const Migrant = require('../models/Migrant');

// ==========================================================
// 1. إحصائيات لوحة التحكم (KPIs)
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
        res.status(500).json({ 
            message: 'فشل جلب الإحصائيات', 
            error: error.message 
        });
    }
});

// ==========================================================
// 2. جلب كل السجلات مع الفلترة والبحث
// ==========================================================
router.get('/api/migrants', async (req, res) => {
    try {
        let filter = {};

        // فلترة حسب الحقول
        if (req.query.region)   filter.region = req.query.region;
        if (req.query.district) filter.district = req.query.district;
        if (req.query.status)   filter.securityStatus = req.query.status;
        if (req.query.role)     filter.role = req.query.role;
        if (req.query.risk)     filter.riskLevel = req.query.risk;

        // البحث (اسم، لقب، بطاقة، هاتف)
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
        res.status(500).json({ 
            message: 'حدث خطأ في جلب البيانات', 
            error: error.message 
        });
    }
});

// ==========================================================
// 3. جلب سجل واحد بالتفصيل (بواسطة ID)
// ==========================================================
router.get('/api/migrants/:id', async (req, res) => {
    try {
        const migrant = await Migrant.findById(req.params.id);
        if (!migrant) {
            return res.status(404).json({ message: 'السجل غير موجود' });
        }
        res.json(migrant);
    } catch (error) {
        res.status(500).json({ 
            message: 'خطأ في جلب السجل', 
            error: error.message 
        });
    }
});

// ==========================================================
// 4. إضافة سجل جديد
// ==========================================================
router.post('/api/migrants', async (req, res) => {
    try {
        const newMigrant = new Migrant(req.body);
        await newMigrant.save();
        
        res.status(201).json({ 
            message: '✅ تم الحفظ بنجاح', 
            data: newMigrant 
        });
    } catch (error) {
        // معالجة خطأ التكرار (رقم بطاقة موجود مسبقاً)
        if (error.code === 11000) {
            return res.status(400).json({ 
                message: 'رقم البطاقة مسجل مسبقاً', 
                error: 'Duplicate idCardNumber' 
            });
        }
        res.status(400).json({ 
            message: 'خطأ في البيانات المدخلة', 
            error: error.message 
        });
    }
});

// ==========================================================
// 5. تحديث سجل موجود
// ==========================================================
router.put('/api/migrants/:id', async (req, res) => {
    try {
        const updated = await Migrant.findByIdAndUpdate(
            req.params.id, 
            { ...req.body, lastUpdated: Date.now() },
            { new: true, runValidators: true }
        );
        
        if (!updated) {
            return res.status(404).json({ message: 'السجل غير موجود' });
        }
        res.json({ message: '✅ تم التحديث', data: updated });
    } catch (error) {
        res.status(400).json({ 
            message: 'خطأ في التحديث', 
            error: error.message 
        });
    }
});

// ==========================================================
// 6. حذف سجل
// ==========================================================
router.delete('/api/migrants/:id', async (req, res) => {
    try {
        const deleted = await Migrant.findByIdAndDelete(req.params.id);
        if (!deleted) {
            return res.status(404).json({ message: 'السجل غير موجود' });
        }
        res.json({ message: '🗑️ تم الحذف بنجاح' });
    } catch (error) {
        res.status(500).json({ 
            message: 'خطأ في الحذف', 
            error: error.message 
        });
    }
});

// ==========================================================
// 7. جلب الأقاليم والمناطق (للفلترة)
// ==========================================================
router.get('/api/regions', (req, res) => {
    res.json([
        { name: "نواكشوط الغربية",   districts: ["تفرغ زينة", "لكصر", "السبخة", "دار النعيم"] },
        { name: "نواكشوط الشمالية",  districts: ["تيارت", "توجنين", "دار النعيم"] },
        { name: "نواكشوط الجنوبية",  districts: ["عرفات", "الرياض", "الميناء"] },
        { name: "داخلت نواذيبو",     districts: ["نواذيبو", "بولنوار"] },
        { name: "ترارزة",            districts: ["روصو", "بوتلميت", "كرمسين", "المذرذرة"] },
        { name: "آدرار",             districts: ["أطار", "شنقيط", "أوجفت"] },
        { name: "الحوض الشرقي",      districts: ["النعمة", "تمبدغة", "جيكني"] },
        { name: "الحوض الغربي",      districts: ["لعيون", "كوبني", "تامشكط"] },
        { name: "العصابة",           districts: ["كيفه", "كنكوصة"] },
        { name: "البراكنة",          districts: ["ألاك", "بوكي", "مقطع لحجار"] }
    ]);
});

module.exports = router;
