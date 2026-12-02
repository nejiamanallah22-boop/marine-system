// ============================================================
// 📦 models/index.js - v3.0 (SAFE + Vehicle + Driver + Migrant + Guidance)
// ============================================================

console.log('');
console.log('📦 ============================================');
console.log('📦 [MODELS] تحميل الموديلات...');
console.log('📦 ============================================');

function tryLoad(name, path, required = true) {
    try {
        const mod = require(path);
        console.log(`✅ [MODELS] ${name} (${typeof mod})`);
        return mod;
    } catch (err) {
        if (required) {
            console.error(`❌ [MODELS] فشل تحميل ${name}: ${err.message}`);
            throw err;
        } else {
            console.warn(`⚠️ [MODELS] ${name} غير موجود — سيتم تجاهله`);
            return null;
        }
    }
}

// ✅ الموديلات المطلوبة
let Vessel, User, Ticket, Log, Maintenance, Note;

// ✅ الموديلات الاختيارية
let Vehicle, Driver, Notification, UserSettings, SystemLogo;
let Migrant;        // ← جديد: سجل المهاجرين
let GuidancePerson, GuidanceOperation;  // ← جديد: الإرشاد البحري (إن وُجد)

try {
    // ============================================================
    // 🔴 المطلوبة
    // ============================================================
    Vessel      = tryLoad('Vessel', './Vessel', true);
    User        = tryLoad('User', './User', true);
    Ticket      = tryLoad('Ticket', './Ticket', true);
    Log         = tryLoad('Log', './Log', true);
    Maintenance = tryLoad('Maintenance', './Maintenance', true);
    Note        = tryLoad('Note', './Note', true);

    // ============================================================
    // 🟢 الاختيارية
    // ============================================================
    Vehicle      = tryLoad('Vehicle', './Vehicle', false);
    Driver       = tryLoad('Driver', './Driver', false);
    Notification = tryLoad('Notification', './Notification', false);
    UserSettings = tryLoad('UserSettings', './UserSettings', false);
    SystemLogo   = tryLoad('SystemLogo', './SystemLogo', false);

    // ============================================================
    // 👤 Migrant — سجل المهاجرين / شبكات التهريب
    // ============================================================
    Migrant = tryLoad('Migrant', './Migrant', false);

    // ============================================================
    // ⚓ Guidance — الإرشاد البحري (ملفان منفصلان أو ملف واحد)
    // ============================================================
    try {
        const guidance = require('./Guidance');
        if (guidance && guidance.Person && guidance.Operation) {
            GuidancePerson    = guidance.Person;
            GuidanceOperation = guidance.Operation;
            console.log('✅ [MODELS] Guidance (Person + Operation)');
        } else if (guidance && guidance.Person) {
            GuidancePerson = guidance.Person;
            console.log('✅ [MODELS] GuidancePerson');
        } else if (guidance && guidance.Operation) {
            GuidanceOperation = guidance.Operation;
            console.log('✅ [MODELS] GuidanceOperation');
        }
    } catch (e) {
        // جرّب ملفين منفصلين
        GuidancePerson    = tryLoad('GuidancePerson',    './GuidancePerson',    false);
        GuidanceOperation = tryLoad('GuidanceOperation', './GuidanceOperation', false);
    }

    console.log('📦 [MODELS] ✅ جميع الموديلات تم تحميلها بنجاح');
    console.log('📦 ============================================');
    console.log('');

} catch (err) {
    console.error('');
    console.error('🔴 ============================================');
    console.error('🔴 [MODELS] توقف التحميل بسبب خطأ حرج');
    console.error(`🔴 ${err.message}`);
    console.error('🔴 ============================================');
    console.error('');
    throw err;
}

// ============================================================
// ✅ التحقق النهائي
// ============================================================
if (!Vessel)      throw new Error('❌ Model "Vessel" is not loaded');
if (!User)        throw new Error('❌ Model "User" is not loaded');
if (!Ticket)      throw new Error('❌ Model "Ticket" is not loaded');
if (!Log)         throw new Error('❌ Model "Log" is not loaded');
if (!Maintenance) throw new Error('❌ Model "Maintenance" is not loaded');
if (!Note)        throw new Error('❌ Model "Note" is not loaded');

console.log('✅ [MODELS] جميع الموديلات المطلوبة جاهزة للاستخدام');
console.log(`   🚢 Vessel: ${Vessel ? '✅' : '❌'}`);
console.log(`   👤 User: ${User ? '✅' : '❌'}`);
console.log(`   🎫 Ticket: ${Ticket ? '✅' : '❌'}`);
console.log(`   📝 Note: ${Note ? '✅' : '❌'}`);
console.log(`   🔧 Maintenance: ${Maintenance ? '✅' : '❌'}`);
console.log(`   📊 Log: ${Log ? '✅' : '❌'}`);
console.log(`   🚛 Vehicle: ${Vehicle ? '✅' : '❌'} (optional)`);
console.log(`   👨‍✈️ Driver: ${Driver ? '✅' : '❌'} (optional)`);
console.log(`   🔔 Notification: ${Notification ? '✅' : '❌'} (optional)`);
console.log(`   ⚙️  UserSettings: ${UserSettings ? '✅' : '❌'} (optional)`);
console.log(`   🖼️  SystemLogo: ${SystemLogo ? '✅' : '❌'} (optional)`);
console.log(`   👤 Migrant: ${Migrant ? '✅' : '❌'} (optional)`);
console.log(`   ⚓ GuidancePerson: ${GuidancePerson ? '✅' : '❌'} (optional)`);
console.log(`   ⚓ GuidanceOperation: ${GuidanceOperation ? '✅' : '❌'} (optional)`);
console.log('');

module.exports = {
    Vessel,
    User,
    Ticket,
    Log,
    Maintenance,
    Note,
    Vehicle,
    Driver,
    Notification,
    UserSettings,
    SystemLogo,
    Migrant,
    GuidancePerson,
    GuidanceOperation
};
