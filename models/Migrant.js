// models/Migrant.js
const mongoose = require('mongoose');

const migrantSchema = new mongoose.Schema({
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, required: true, trim: true },
    idCardNumber: { type: String, required: true, unique: true, trim: true },
    birthDate: { type: Date },
    gender: { type: String, enum: ['ذكر', 'أنثى', ''], default: '' },
    phone: { type: String, required: true, trim: true },
    altPhone: { type: String, trim: true },
    address: { type: String, required: true, trim: true },
    region: { type: String, required: true },
    district: { type: String, required: true },
    role: { type: String, enum: ['منظم شبكة', 'وسيط', 'ممول', 'مزور وثائق', 'أخرى'], required: true },
    securityStatus: { type: String, enum: ['موثوق', 'تحت المراقبة', 'حالة سراح', 'مفتش عنده', 'مطلوب أمنياً', 'محبوس', 'أخرى'], default: 'تحت المراقبة' },
    riskLevel: { type: String, enum: ['منخفض', 'متوسط', 'عالي', 'حرج'], default: 'متوسط' },
    linkedNetworks: { type: String, trim: true },
    vehicleInfo: { type: String, trim: true },
    notes: { type: String, trim: true },
    photoUrl: { type: String, default: '' },
    idCardFrontUrl: { type: String, default: '' },
    idCardBackUrl: { type: String, default: '' },
    recordedBy: { type: String, default: 'system' },
    lastUpdated: { type: Date, default: Date.now }
}, { timestamps: true });

migrantSchema.virtual('age').get(function () {
    if (!this.birthDate) return null;
    const diff = Date.now() - this.birthDate.getTime();
    return Math.floor(diff / (1000 * 60 * 60 * 24 * 365.25));
});
migrantSchema.set('toJSON', { virtuals: true });
migrantSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Migrant', migrantSchema);
