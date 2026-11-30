// models/Migrant.js
const mongoose = require('mongoose');

const migrantSchema = new mongoose.Schema({
    // ============ المعلومات الشخصية ============
    firstName: { 
        type: String, 
        required: [true, 'الاسم مطلوب'], 
        trim: true 
    },
    lastName: { 
        type: String, 
        required: [true, 'اللقب مطلوب'], 
        trim: true 
    },
    idCardNumber: { 
        type: String, 
        required: [true, 'رقم البطاقة مطلوب'], 
        unique: true, 
        trim: true 
    },
    birthDate: { 
        type: Date 
    },
    gender: { 
        type: String, 
        enum: ['ذكر', 'أنثى', ''], 
        default: '' 
    },
    
    // ============ معلومات الاتصال ============
    phone: { 
        type: String, 
        required: [true, 'رقم الهاتف مطلوب'], 
        trim: true 
    },
    altPhone: { 
        type: String, 
        trim: true 
    },
    address: { 
        type: String, 
        required: [true, 'العنوان مطلوب'], 
        trim: true 
    },
    
    // ============ الموقع الجغرافي ============
    region: { 
        type: String, 
        required: [true, 'الإقليم مطلوب'] 
    },
    district: { 
        type: String, 
        required: [true, 'المنطقة مطلوبة'] 
    },
    
    // ============ المعلومات الأمنية ============
    role: { 
        type: String, 
        enum: ['منظم شبكة', 'وسيط', 'ممول', 'مزور وثائق', 'أخرى'], 
        required: [true, 'الدور مطلوب'] 
    },
    securityStatus: { 
        type: String, 
        enum: ['موثوق', 'تحت المراقبة', 'حالة سراح', 'مفتش عنده', 'مطلوب أمنياً', 'محبوس', 'أخرى'], 
        default: 'تحت المراقبة' 
    },
    riskLevel: { 
        type: String, 
        enum: ['منخفض', 'متوسط', 'عالي', 'حرج'], 
        default: 'متوسط' 
    },
    linkedNetworks: { 
        type: String, 
        trim: true 
    },
    vehicleInfo: { 
        type: String, 
        trim: true 
    },
    notes: { 
        type: String, 
        trim: true 
    },
    
    // ============ الوسائط والوثائق ============
    photoUrl: { 
        type: String, 
        default: '' 
    },
    idCardFrontUrl: { 
        type: String, 
        default: '' 
    },
    idCardBackUrl: { 
        type: String, 
        default: '' 
    },
    
    // ============ سجل التتبع ============
    recordedBy: { 
        type: String, 
        default: 'system' 
    },
    lastUpdated: { 
        type: Date, 
        default: Date.now 
    },
    createdAt: { 
        type: Date, 
        default: Date.now 
    }
}, {
    timestamps: true // يضيف createdAt و updatedAt تلقائياً
});

// حساب العمر تلقائياً (Virtual Field)
migrantSchema.virtual('age').get(function () {
    if (!this.birthDate) return null;
    const diff = Date.now() - this.birthDate.getTime();
    return Math.floor(diff / (1000 * 60 * 60 * 24 * 365.25));
});

// التأكد من ظهور الحقول الافتراضية عند التحويل إلى JSON
migrantSchema.set('toJSON', { virtuals: true });
migrantSchema.set('toObject', { virtuals: true });

// فهرس (Index) لتسريع البحث
migrantSchema.index({ firstName: 'text', lastName: 'text', idCardNumber: 'text' });

module.exports = mongoose.model('Migrant', migrantSchema);
