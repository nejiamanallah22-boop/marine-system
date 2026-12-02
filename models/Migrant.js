// models/GuidanceOperation.js
'use strict';
const mongoose = require('mongoose');

const operationSchema = new mongoose.Schema({
    id:            { type: String, required: true, unique: true, index: true },
    title:         { type: String, required: true, trim: true, maxlength: 300 },

    type: {
        type: String,
        enum: ['دورية', 'إنقاذ', 'مرافقة', 'تمشيط', 'تدخل', 'أخرى'],
        default: 'دورية'
    },

    vesselId:      { type: String, trim: true, default: '' },
    vesselName:    { type: String, trim: true, default: '' },

    personIds:     { type: [String], default: [] },
    personNames:   { type: [String], default: [] },

    startDate:     { type: Date, default: Date.now },
    endDate:       { type: Date, default: null },

    region:        { type: String, trim: true, default: '' },
    zone:          { type: String, trim: true, default: '' },

    status: {
        type: String,
        enum: ['مخططة', 'جارية', 'مكتملة', 'ملغاة'],
        default: 'مخططة'
    },

    priority: {
        type: String,
        enum: ['منخفض', 'متوسط', 'عالي', 'عاجل'],
        default: 'متوسط'
    },

    description:   { type: String, maxlength: 5000, default: '' },
    outcome:       { type: String, maxlength: 5000, default: '' },

    // 📎 المرفقات (اختياري)
    attachments: [{
        name:       { type: String, default: '' },
        url:        { type: String, default: '' },
        type:       { type: String, default: '' },
        size:       { type: Number, default: 0 },
        uploadedAt: { type: Date, default: Date.now }
    }],

    createdBy:     { type: String, default: 'system' },
    createdByName: { type: String, default: 'system' },

    createdAt:     { type: Date, default: Date.now },
    updatedAt:     { type: Date, default: Date.now }
}, { collection: 'guidance_operations', timestamps: false });

// ═══════════════════════════════════════════════════════════
// 🔍 Indexes
// ═══════════════════════════════════════════════════════════
operationSchema.index({ title: 'text', description: 'text' });
operationSchema.index({ status: 1, startDate: -1 });
operationSchema.index({ type: 1 });
operationSchema.index({ region: 1 });
operationSchema.index({ createdAt: -1 });

// ═══════════════════════════════════════════════════════════
// 📊 Statics
// ═══════════════════════════════════════════════════════════
operationSchema.statics.getStats = async function() {
    const [total, byStatus, byType] = await Promise.all([
        this.countDocuments(),
        this.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
        this.aggregate([{ $group: { _id: '$type', count: { $sum: 1 } } }])
    ]);
    return {
        total,
        byStatus: Object.fromEntries(byStatus.map(x => [x._id || 'غير محدد', x.count])),
        byType: Object.fromEntries(byType.map(x => [x._id || 'غير محدد', x.count]))
    };
};

// ═══════════════════════════════════════════════════════════
// 🔄 Hooks
// ═══════════════════════════════════════════════════════════
operationSchema.pre('save', function(next) {
    this.updatedAt = new Date();
    next();
});

module.exports = mongoose.models.GuidanceOperation
    || mongoose.model('GuidanceOperation', operationSchema);
