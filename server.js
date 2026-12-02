// ============================================================
// 🚢 MARINE SYSTEM - PROFESSIONAL SERVER v11.1.0
// 🔐 JWT + REFRESH + CSRF + SESSION + RBAC + MongoDB
// 🤖 AI + IMPORT + SETTINGS + LOGO
// 📌 OWNERSHIP + 👤 USER BADGE
// 📍 AUTO GPS (silent mode — no prompt)
// 🚛 + VEHICLES (LAND) ROUTES
// 🎨 + STATIC CSS/JS SERVING
// 🛡️ + SECURITY HARDENING (v11.0.0)
// 🏛️ + OFFICIAL PRINT HEADER
// 🚨 + HIDE BLUE BOXES (JS auto-detect)
// ✂️ + PRINT ORIENTATION BUTTONS REMOVED
// 🎫 + TICKET ROUTES MODULE + SOCKET.IO SCREEN SHARE (v11.1.0)
// 🚢 + VESSEL IMAGE UPLOAD (v11.2.0)
// ============================================================
'use strict';
require('dotenv').config();
const fs = require('fs');
const path = require('path');

console.log('=========================================');
console.log('🚢 MARINE SYSTEM v11.2.0 - STARTING');
console.log('=========================================');
console.log('🔍 __dirname:', __dirname);
console.log('🔍 Node version:', process.version);

// ═══════════════════════════════════════════════════════════
// 🛡️ SECURITY: منع تسريب الملفات الحساسة
// ═══════════════════════════════════════════════════════════
const SENSITIVE_FILES = [
    '.env', '.env.local', '.env.production', '.env.development',
    'server.js', 'package.json', 'package-lock.json',
    '.git', '.gitignore', '.npmrc', 'yarn.lock'
];
function isSensitivePath(urlPath) {
    const clean = decodeURIComponent(urlPath).replace(/\\/g, '/').toLowerCase();
    for (const s of SENSITIVE_FILES) {
        if (clean === '/' + s || clean.startsWith('/' + s + '/') ||
            clean.includes('/' + s + '/') || clean.endsWith('/' + s)) {
            return true;
        }
    }
    return false;
}

// ✅ hash صالح لـ bcrypt rounds=12 لكلمة "dummy"
const DUMMY_BCRYPT_HASH = '$2a$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQJqhN8/LewKyZOKZ8qP5TlHy';
function validateString(v, { min = 0, max = 255, required = false, trim = true } = {}) {
    if (v === undefined || v === null) return required ? null : '';
    if (typeof v !== 'string') return null;
    const s = trim ? v.trim() : v;
    if (s.length < min || s.length > max) return null;
    if (required && !s) return null;
    return s;
}
function validateEmail(v) {
    if (typeof v !== 'string') return null;
    const s = v.trim().toLowerCase();
    if (s.length > 254) return null;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return null;
    return s;
}
function validateDate(v) {
    if (!v) return null;
    try {
        const d = new Date(v);
        if (isNaN(d.getTime())) return null;
        if (d.getTime() > Date.now() + 365 * 24 * 60 * 60 * 1000) return null;
        if (d.getTime() < new Date('1900-01-01').getTime()) return null;
        return d;
    } catch (e) { return null; }
}
function validateNumber(v, { min = 0, max = 1e9 } = {}) {
    const n = Number(v);
    if (!Number.isFinite(n)) return null;
    if (n < min || n > max) return null;
    return n;
}

function findModelsPath() {
    const candidates = [
        path.join(__dirname, 'models'), path.join(__dirname, '..', 'models'),
        path.join(process.cwd(), 'models'), path.join(process.cwd(), 'src', 'models'),
        '/opt/render/project/src/models', '/opt/render/project/models', './models'
    ];
    const REQUIRED = ['index.js', 'User.js', 'Vessel.js', 'Maintenance.js'];
    for (const c of candidates) {
        try {
            const r = path.resolve(c);
            if (!fs.existsSync(r)) continue;
            const files = fs.readdirSync(r);
            if (REQUIRED.every(f => files.includes(f))) { console.log(`✅ Models: ${r}`); return r; }
        } catch (e) {}
    }
    return null;
}
function loadModels() {
    const p = findModelsPath();
    if (!p) { console.error('❌ FATAL: models dir missing'); process.exit(1); }
    try {
        const m = require(p);
        if (!m.User || !m.Vessel || !m.Maintenance) throw new Error('Missing models');
        console.log('✅ Models loaded'); return m;
    } catch (e) { console.error('❌ Models:', e.message); process.exit(1); }
}

let User, Vessel, Vehicle, Driver, Maintenance, Log, Ticket, Note,
    Notification, UserSettings, SystemLogo,
    Migrant, GuidancePerson, GuidanceOperation;
//    
try {
    const m = loadModels();
    User = m.User; Vessel = m.Vessel; Maintenance = m.Maintenance; Log = m.Log; Ticket = m.Ticket;
    Note = m.Note || null; Notification = m.Notification || null;
    UserSettings = m.UserSettings || null; SystemLogo = m.SystemLogo || null;
    Vehicle = m.Vehicle || null;
    Driver = m.Driver || null;
    Migrant = m.Migrant || null;
    GuidancePerson = m.GuidancePerson || null;
    GuidanceOperation = m.GuidanceOperation || null;

    console.log('📦 Optional:', 'Note=' + (Note?'✅':'❌'), 'Notif=' + (Notification?'✅':'❌'),
        'Settings=' + (UserSettings?'✅':'❌'), 'Logo=' + (SystemLogo?'✅':'❌'));
    console.log('🚛 Vehicle:', Vehicle ? '✅' : '❌');
    console.log('👨‍✈️ Driver:', Driver ? '✅' : '❌');
    console.log('👤 Migrant:', Migrant ? '✅' : '❌');
    console.log('⚓ GuidancePerson:', GuidancePerson ? '✅' : '❌');
    console.log('⚓ GuidanceOperation:', GuidanceOperation ? '✅' : '❌');
} catch (e) { console.error('❌', e.message); process.exit(1); }
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const session = require('express-session');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const crypto = require('crypto');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const hpp = require('hpp');
const compression = require('compression');
const nodemailer = require('nodemailer');

const fetchSafe = (() => {
    if (typeof globalThis.fetch === 'function') return globalThis.fetch;
    try { return require('node-fetch'); } catch (e) { return null; }
})();

const aiAndImportRoutes = require('./routes/ai-and-import');
const settingsRoutes = require('./routes/settings');
const vehiclesRoutes = require('./routes/vehicles');

let ticketRoutesModule = null;
try {
    ticketRoutesModule = require('./routes/ticket');
    console.log('✅ Ticket routes module found');
} catch (e) {
    console.warn('⚠️ routes/ticket.js not found — using inline routes only');
}

let createDOMPurify = null;
try { createDOMPurify = require('isomorphic-dompurify'); } catch (e) {}

// ═══════════════════════════════════════════════════════════
// 💾 REDIS
// ═══════════════════════════════════════════════════════════
let redisClient = null, RedisStore = null, redisAvailable = false, redisInitPromise = null;

function normalizeRedisUrl(u) {
    if (!u || typeof u !== 'string') return u;
    if (u.startsWith('rediss://')) return u;
    const tls = ['upstash.io','redislabs.com','redis-cloud.com','aivencloud.com','digitalocean.com'];
    if (tls.some(h => u.includes(h)) && u.startsWith('redis://')) return u.replace(/^redis:\/\//,'rediss://');
    return u;
}
async function initRedis() {
    if (redisInitPromise) return redisInitPromise;
    redisInitPromise = (async () => {
        if (!process.env.REDIS_URL) { console.log('ℹ️ REDIS_URL unset — Memory'); return null; }
        try {
            const { createClient } = require('redis');
            let CR; try { CR = require('connect-redis'); } catch (e) {}
            RedisStore = CR ? (CR.default || CR) : null;
            const url = normalizeRedisUrl(process.env.REDIS_URL);
            const isTLS = url.startsWith('rediss://');
            redisClient = createClient({
                url,
                socket: {
                    tls: isTLS, rejectUnauthorized: false,
                    reconnectStrategy: (r) => r > 10 ? new Error('limit') : Math.min(r*200,3000),
                    connectTimeout: 8000, keepAlive: 5000
                }
            });
            redisClient.on('error', () => { redisAvailable = false; });
            redisClient.on('ready', () => { console.log('✅ Redis ready'); redisAvailable = true; });
            redisClient.on('end', () => { redisAvailable = false; });

            let timeoutId;
            const timeoutPromise = new Promise((_, rej) => {
                timeoutId = setTimeout(() => rej(new Error('timeout')), 15000);
                if (timeoutId.unref) timeoutId.unref();
            });
            try {
                await Promise.race([redisClient.connect(), timeoutPromise]);
                clearTimeout(timeoutId);
            } catch (e) {
                clearTimeout(timeoutId);
                throw e;
            }
            redisAvailable = true; return redisClient;
        } catch (e) {
            console.warn('⚠️ Redis:', e.message); redisAvailable = false;
            try { if (redisClient?.isOpen) await redisClient.quit(); } catch(_) {}
            redisClient = null; return null;
        }
        })();
    return redisInitPromise;
}
function getRedisClient() { return redisAvailable ? redisClient : null; }
function isRedisAvailable() { return !!(redisAvailable && redisClient); }
async function redisSafe(fn, fallback = null) {
    if (!isRedisAvailable()) return fallback;
    try { return await fn(redisClient); } catch (e) { return fallback; }
}

// ═══════════════════════════════════════════════════════════
// 🌐 EXPRESS APP
// ═══════════════════════════════════════════════════════════
const app = express();
const PORT = Number(process.env.PORT) || 5000;
const isProduction = process.env.NODE_ENV === 'production';
const COOKIE_SAMESITE = process.env.SESSION_COOKIE_SAMESITE || 'lax';

// ═══════════════════════════════════════════════════════════
// 🎥 Socket.IO — إعلان مسبق (لتجنب TDZ)
// ═══════════════════════════════════════════════════════════
let httpServer = null;
let io = null;
const onlineUsers = new Map();
const screenSessions = new Map();
// 🧹 تنظيف جلسات مشاركة الشاشة المنتهية (منع Memory Leak)
setInterval(() => {
    const now = Date.now();
    const MAX_AGE = 10 * 60 * 1000;
    for (const [id, s] of screenSessions) {
        if (now - s.createdAt > MAX_AGE) screenSessions.delete(id);
    }
}, 60000).unref();

app.disable('x-powered-by');
app.set('trust proxy', isProduction ? 1 : 0);

app.use((req, res, next) => {
    if (isSensitivePath(req.path)) {
        return res.status(404).json({ success: false, error: 'Not Found' });
    }
    next();
});

// ═══════════════════════════════════════════════════════════
// 🛡️ DEV TOOLS BLOCKER — إغلاق أدوات التطوير
// ═══════════════════════════════════════════════════════════
// ═══ DEV TOOLS BLOCKER (hardened) ═══
const DEV_BLOCKED_PATHS = [
    '/phpinfo', '/phpinfo.php', '/info.php',
    '/_debugbar', '/debugbar', '/telescope', '/horizon',
    '/__clockwork', '/_profiler', '/pma', '/adminer.php',
    '/.git', '/.svn', '/.hg', '/.ds_store'
];
const DANGEROUS_PARAMS = new Set(['debug','dev','test','demo','trace','profiler','xdebug']);

function normalizePath(p) {
    if (typeof p !== 'string') return '';
    let s = p;
    try { s = decodeURIComponent(p); } catch (e) {}
    return s.replace(/\\/g, '/').replace(/\/+/g, '/').toLowerCase().replace(/\/$/, '') || '/';
}
function isBlockedPath(rawPath) {
    const p = normalizePath(rawPath);
    for (const bp of DEV_BLOCKED_PATHS) {
        if (p === bp || p.startsWith(bp + '/')) return true;
    }
    return false;
}

app.use((req, res, next) => {
    if (process.env.DEV_TOOLS === 'true') return next();

    if (isBlockedPath(req.path)) {
        console.warn(`🚫 Blocked path: ${req.method} ${req.originalUrl} from ${req.ip}`);
        return res.status(404).json({ success: false, error: 'Not Found' });
    }

    if (req.query && typeof req.query === 'object') {
        const cleaned = {};
        let hasDangerous = false;
        for (const [k, v] of Object.entries(req.query)) {
            if (DANGEROUS_PARAMS.has(String(k).toLowerCase())) hasDangerous = true;
            else cleaned[k] = v;
        }
        if (hasDangerous) {
            console.warn(`🚫 Stripped query: ${req.originalUrl} from ${req.ip}`);
            try {
                Object.defineProperty(req, 'query', {
                    value: cleaned, writable: true, configurable: true, enumerable: true
                });
            } catch (e) { req.query = cleaned; }
        }
    }
    next();
});
app.use((req, res, next) => {
    res.setHeader('X-System-Name', 'Marine System');
    res.setHeader('X-System-Version', '11.2.0');
    res.setHeader('X-Developer', 'Aman Allah Naji');
    res.setHeader('X-Organization', 'Direction des Moyens Maritimes - Garde Nationale Tunisienne');
    res.setHeader('X-Copyright', 'Copyright 2024-' + new Date().getFullYear() + ' Aman Allah Naji');
    next();
});

// ═══════════════════════════════════════════════════════════
// 🛡️ BLOCK FAKE ACCOUNTS — منع الحسابات الوهمية
// ═══════════════════════════════════════════════════════════
const ALLOW_REGISTRATION = process.env.ALLOW_REGISTRATION === 'true';
const ALLOW_DEMO = process.env.ALLOW_DEMO_ACCOUNTS === 'true';
const ALLOW_GUEST = process.env.ALLOW_GUEST_LOGIN === 'true';

app.use((req, res, next) => {
    const method = req.method.toUpperCase();
    if (method !== 'POST') return next();

    const path = (req.path || '').toLowerCase();

    if (!ALLOW_REGISTRATION) {
        const registerPaths = ['/register', '/signup', '/sign-up', '/api/register', '/api/signup'];
        for (const rp of registerPaths) {
            if (path === rp || path.startsWith(rp + '/')) {
                return res.status(403).json({
                    success: false,
                    error: 'Registration is disabled'
                });
            }
        }
    }

    if (!ALLOW_DEMO) {
        const demoPaths = ['/demo', '/demo-login', '/api/demo'];
        for (const dp of demoPaths) {
            if (path === dp || path.startsWith(dp + '/')) {
                return res.status(403).json({
                    success: false,
                    error: 'Demo accounts disabled'
                });
            }
        }
    }

    if (!ALLOW_GUEST) {
        const guestPaths = ['/guest', '/guest-login', '/api/guest'];
        for (const gp of guestPaths) {
            if (path === gp || path.startsWith(gp + '/')) {
                return res.status(403).json({
                    success: false,
                    error: 'Guest access disabled'
                });
            }
        }
    }

    next();
});

// ═══════════════════════════════════════════════════════════
// 🔐 SECURITY: Secret Generator
// ═══════════════════════════════════════════════════════════
function generateSecret(b = 64) {
    return crypto.randomBytes(b).toString('hex');
}

// ═══════════════════════════════════════════════════════════
// 🔐 SECURITY: JWT Secrets — إلزامية في الإنتاج
// ═══════════════════════════════════════════════════════════
const REQUIRED_SECRETS = [
    'JWT_SECRET',
    'JWT_REFRESH_SECRET',
    'SESSION_SECRET',
    'ENCRYPTION_KEY'
];

const WEAK_SECRET_PATTERNS = [
    'dev-secret', 'dev_secret',
    'secret', 'mysecret', 'my-secret',
    'your-secret', 'your_secret',
    'changeme', 'change-me',
    'default', 'test', 'password',
    '123456', 'abcdef', 'qwerty',
    'admin', 'marine', 'test123'
];

if (isProduction) {
    // ─────────────────────────────────────────────────────
    // 1. التحقق من وجود جميع الأسرار
    // ─────────────────────────────────────────────────────
    const missing = REQUIRED_SECRETS.filter(k => {
        const v = process.env[k];
        return !v || v.length < 32;
    });

    if (missing.length) {
        console.error('');
        console.error('╔══════════════════════════════════════════════════╗');
        console.error('║  ❌ FATAL: Missing or weak production secrets     ║');
        console.error('╚══════════════════════════════════════════════════╝');
        console.error('');
        console.error('   Missing/weak:', missing.join(', '));
        console.error('');
        console.error('   Generate strong secrets with:');
        console.error('   ┌────────────────────────────────────────────────────');
        console.error('   │ node -e "console.log(require(\'crypto\').randomBytes(64).toString(\'hex\'))"');
        console.error('   └────────────────────────────────────────────────────');
        console.error('');
        console.error('   Then add them to .env.production or your hosting dashboard.');
        console.error('');
        process.exit(1);
    }

    // ─────────────────────────────────────────────────────
    // 2. التحقق من عدم وجود أسرار ضعيفة
    // ─────────────────────────────────────────────────────
    const weakFound = REQUIRED_SECRETS.filter(k => {
        const v = String(process.env[k] || '').toLowerCase();
        return WEAK_SECRET_PATTERNS.some(pattern => v.includes(pattern));
    });

    if (weakFound.length) {
        console.error('');
        console.error('╔══════════════════════════════════════════════════╗');
        console.error('║  ❌ FATAL: Weak secrets detected                  ║');
        console.error('╚══════════════════════════════════════════════════╝');
        console.error('');
        console.error('   Weak secrets:', weakFound.join(', '));
        console.error('');
        console.error('   These secrets contain common patterns that are insecure.');
        console.error('   Generate strong random secrets instead.');
        console.error('');
        process.exit(1);
    }

    // ─────────────────────────────────────────────────────
    // 3. التحقق من عدم تكرار الأسرار
    // ─────────────────────────────────────────────────────
    const values = REQUIRED_SECRETS.map(k => process.env[k]);
    const uniqueValues = new Set(values);
    
    if (uniqueValues.size !== values.length) {
        console.error('');
        console.error('╔══════════════════════════════════════════════════╗');
        console.error('║  ❌ FATAL: Duplicate secrets detected             ║');
        console.error('╚══════════════════════════════════════════════════╝');
        console.error('');
        console.error('   Each secret must be unique.');
        console.error('   JWT_SECRET ≠ JWT_REFRESH_SECRET ≠ SESSION_SECRET ≠ ENCRYPTION_KEY');
        console.error('');
        process.exit(1);
    }

    // ─────────────────────────────────────────────────────
    // 4. التحقق من ENCRYPTION_KEY (يجب أن يكون 64 hex = 32 bytes)
    // ─────────────────────────────────────────────────────
    if (!/^[a-f0-9]{64}$/i.test(process.env.ENCRYPTION_KEY)) {
        console.error('');
        console.error('╔══════════════════════════════════════════════════╗');
        console.error('║  ❌ FATAL: ENCRYPTION_KEY format invalid          ║');
        console.error('╚══════════════════════════════════════════════════╝');
        console.error('');
        console.error('   ENCRYPTION_KEY must be exactly 64 hex characters (32 bytes).');
        console.error('   Generate with:');
        console.error('   node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"');
        console.error('');
        process.exit(1);
    }
}

// ═══════════════════════════════════════════════════════════
// 🔐 SECURITY: Secret Assignment
// ✅ في الإنتاج: إلزامي من ENV (لا توليد عشوائي)
// ✅ في التطوير: توليد عشوائي مقبول (مع تحذير)
// ═══════════════════════════════════════════════════════════

const JWT_SECRET = isProduction
    ? process.env.JWT_SECRET
    : (process.env.JWT_SECRET || generateSecret(64));

const JWT_REFRESH_SECRET = isProduction
    ? process.env.JWT_REFRESH_SECRET
    : (process.env.JWT_REFRESH_SECRET || generateSecret(64));

const SESSION_SECRET = isProduction
    ? process.env.SESSION_SECRET
    : (process.env.SESSION_SECRET || generateSecret(64));

if (!isProduction) {
    const generated = [];
    if (!process.env.JWT_SECRET) generated.push('JWT_SECRET');
    if (!process.env.JWT_REFRESH_SECRET) generated.push('JWT_REFRESH_SECRET');
    if (!process.env.SESSION_SECRET) generated.push('SESSION_SECRET');

    if (generated.length) {
        console.warn('');
        console.warn('╔══════════════════════════════════════════════════╗');
        console.warn('║  ⚠️  DEV MODE: Ephemeral secrets generated        ║');
        console.warn('╚══════════════════════════════════════════════════╝');
        console.warn('   Generated:', generated.join(', '));
        console.warn('   ⚠️  Sessions will NOT persist across restarts.');
        console.warn('   💡 Add these to .env for stable dev sessions:');
        console.warn('   ─────────────────────────────────────────────────');
        console.warn('   JWT_SECRET=' + JWT_SECRET.substring(0, 16) + '... (truncated)');
        console.warn('   JWT_REFRESH_SECRET=' + JWT_REFRESH_SECRET.substring(0, 16) + '... (truncated)');
        console.warn('   SESSION_SECRET=' + SESSION_SECRET.substring(0, 16) + '... (truncated)');
        console.warn('   ─────────────────────────────────────────────────');
        console.warn('');
    }
}
const ACCESS_TOKEN_EXPIRES = '2h';
const REFRESH_TOKEN_EXPIRES = '30d';
const ACCESS_TOKEN_MAX_AGE = 2*60*60*1000;
const REFRESH_TOKEN_MAX_AGE = 30*24*60*60*1000;
const CSRF_MAX_AGE = 8*60*60*1000;
const RESET_TOKEN_TTL = 60*60*1000;

const MAX_MEMORY_SESSIONS = 10000;
const MAX_MEMORY_RESET_TOKENS = 5000;
const MAX_MEMORY_REVOKED = 50000;
const MAX_MEMORY_LOCATIONS = 5000;

function isStrongPassword(p) {
    if (typeof p !== 'string' || p.length < 12) return false;
    const c = [/[A-Z]/.test(p), /[a-z]/.test(p), /\d/.test(p),
        /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(p)];
    return c.filter(Boolean).length >= 3;
}
function generateStrongPassword(len=20) {
    const U='ABCDEFGHIJKLMNOPQRSTUVWXYZ', L='abcdefghijklmnopqrstuvwxyz',
        N='0123456789', S='!@#$%^&*()_+-=', A=U+L+N+S;
    const c = [U[crypto.randomInt(U.length)], L[crypto.randomInt(L.length)],
        N[crypto.randomInt(N.length)], S[crypto.randomInt(S.length)]];
    while (c.length < len) c.push(A[crypto.randomInt(A.length)]);
    for (let i=c.length-1;i>0;i--) { const j=crypto.randomInt(i+1); [c[i],c[j]]=[c[j],c[i]]; }
    return c.join('');
}

const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'admin';
const ADMIN_NAME = process.env.ADMIN_NAME || 'أمان الله ناجي';
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'nejiamanallah22@gmail.com';
const ALLOW_ADMIN_RESET = process.env.ALLOW_ADMIN_RESET === 'true';

let ADMIN_PASSWORD, ADMIN_PASSWORD_GENERATED = false;
if (process.env.ADMIN_PASSWORD) {
    if (!isStrongPassword(process.env.ADMIN_PASSWORD)) {
        console.error('❌ ADMIN_PASSWORD weak');
        if (isProduction) process.exit(1);
        ADMIN_PASSWORD = generateStrongPassword(); ADMIN_PASSWORD_GENERATED = true;
    } else ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
} else {
    if (isProduction) { console.error('❌ ADMIN_PASSWORD required'); process.exit(1); }
    ADMIN_PASSWORD = generateStrongPassword(); ADMIN_PASSWORD_GENERATED = true;
    if (!isProduction) console.log('🔑 DEV PASSWORD: [REDACTED — set ADMIN_PASSWORD in .env]');
}
if (isProduction && (!process.env.ENCRYPTION_KEY || process.env.ENCRYPTION_KEY.length !== 64)) {
    console.error('❌ ENCRYPTION_KEY must be 64 hex'); process.exit(1);
}
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex');

function randomId(b=32) { return crypto.randomBytes(b).toString('hex'); }
function hashToken(t) { return crypto.createHash('sha256').update(t).digest('hex'); }
function safeEqual(a,b) {
    if (typeof a !== 'string' || typeof b !== 'string') return false;
    const A = Buffer.from(a), B = Buffer.from(b);
    return A.length === B.length && crypto.timingSafeEqual(A,B);
}

function buildIdQuery(idParam) {
    if (!idParam || typeof idParam !== 'string') return null;
    const t = idParam.trim();
    if (!t || t.length > 100) return null;
    if (/^[a-f0-9]{24}$/i.test(t) && mongoose.Types.ObjectId.isValid(t)) return { _id: t };
    if (/^[a-zA-Z0-9_-]{1,64}$/.test(t)) return { id: t };
    return null;
}

const PURIFY_CONFIG = { ALLOWED_TAGS: [], ALLOWED_ATTR: [], KEEP_CONTENT: true };
function sanitizeString(v) {
    if (typeof v !== 'string') return v;
    if (createDOMPurify) { try { return createDOMPurify.sanitize(v, PURIFY_CONFIG).trim(); } catch (e) {} }
    return v.replace(/[<>]/g,'').replace(/javascript:/gi,'').replace(/on\w+=/gi,'').trim();
}
function sanitizeDeep(o, d=0) {
    if (d > 10) return o;
    if (o == null) return o;
    if (typeof o === 'string') return sanitizeString(o);
    if (typeof o !== 'object') return o;
    if (Array.isArray(o)) return o.map(x => sanitizeDeep(x, d+1));
    const c = {};
    for (const k of Object.keys(o)) {
        if (['__proto__','constructor','prototype'].includes(k)) continue;
        c[k] = sanitizeDeep(o[k], d+1);
    }
    return c;
}
function xssSanitizer(req, res, next) {
    try {
        if (req.body && typeof req.body === 'object') req.body = sanitizeDeep(req.body);
        if (req.query && typeof req.query === 'object') req.query = sanitizeDeep(req.query);
        if (req.params && typeof req.params === 'object') req.params = sanitizeDeep(req.params);
    } catch (e) {}
    next();
}

let emailTransporter = null, emailInitPromise = null;
function isValidEmail(e) {
    return typeof e === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254;
}
async function setupEmailService() {
    if (process.env.MAILJET_API_KEY && process.env.MAILJET_SECRET_KEY) {
        console.log('✅ Mailjet API'); return null;
    }
    try {
        if (process.env.EMAIL_HOST && process.env.EMAIL_USER && process.env.EMAIL_PASS) {
            const t = nodemailer.createTransport({
                host: process.env.EMAIL_HOST, port: Number(process.env.EMAIL_PORT) || 587,
                secure: process.env.EMAIL_SECURE === 'true',
                auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
                tls: { rejectUnauthorized: false }, connectionTimeout: 10000,
                pool: true, maxConnections: 3
            });
            await t.verify(); console.log('✅ SMTP ready'); return t;
        }
        if (isProduction) return null;
        const acc = await nodemailer.createTestAccount();
        const t = nodemailer.createTransport({
            host:'smtp.ethereal.email', port:587, secure:false,
            auth:{user:acc.user, pass:acc.pass}
        });
        await t.verify(); console.log('✅ Ethereal'); return t;
    } catch (e) { console.error('❌ Email:', e.message); return null; }
}
async function initEmailService() {
    if (emailInitPromise) return emailInitPromise;
    emailInitPromise = setupEmailService(); return emailInitPromise;
}
async function withRetry(fn, n=3, d=500) {
    let last;
    for (let i=0;i<n;i++) { try { return await fn(); } catch(e) {
        last = e; if (i < n-1) await new Promise(r => setTimeout(r, d*Math.pow(2,i)));
    }}
    throw last;
}
async function sendEmail(to, subj, html) {
    if (!isValidEmail(to)) { console.warn('⚠️ Invalid email:', to); return null; }

    // ✅ 1. Resend API (الأولوية القصوى - يعمل على Render)
    const resendApiKey = process.env.RESEND_KEY_NEW || process.env.RESEND_API_KEY;
    if (resendApiKey && fetchSafe) {
        try {
            const r = await withRetry(async () => {
                const resp = await fetchSafe('https://api.resend.com/emails', {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${resendApiKey}`,
                        'Content-Type': 'application/json'
                    },
                    body: JSON.stringify({
                        from: 'Marine System <onboarding@resend.dev>',
                        to: [to],
                        subject: subj,
                        html: html
                    })
                });
                if (!resp.ok) {
                    const err = await resp.text();
                    throw new Error(`Resend ${resp.status}: ${err.substring(0, 200)}`);
                }
                return resp.json();
            });
            console.log('📧 Resend sent successfully to:', to);
            return r;
        } catch (e) { 
            console.error('❌ Resend Error:', e.message); 
        }
    }

    // ✅ 2. Mailjet (احتياطي)
    const k1 = process.env.MAILJET_API_KEY, k2 = process.env.MAILJET_SECRET_KEY;
    if (k1 && k2 && fetchSafe) {
        try {
            const auth = Buffer.from(`${k1}:${k2}`).toString('base64');
            return await withRetry(async () => {
                const r = await fetchSafe('https://api.mailjet.com/v3.1/send', {
                    method: 'POST',
                    headers: { 'Authorization': `Basic ${auth}`, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ Messages: [{
                        From: { Email: process.env.EMAIL_FROM || 'nejiamanallah222@gmail.com',
                                Name: process.env.EMAIL_FROM_NAME || 'منظومة الوسائل البحرية' },
                        To: [{ Email: to }], Subject: subj, HTMLPart: html
                    }]})
                });
                if (!r.ok) throw new Error(`${r.status}`);
                return r.json();
            });
        } catch (e) { console.error('❌ Mailjet:', e.message); return null; }
    }

    // ✅ 3. SMTP (احتياطي أخير)
    if (!emailTransporter) emailTransporter = await initEmailService();
    if (!emailTransporter) return null;
    try {
        const from = process.env.EMAIL_FROM || 'no-reply@marine-system.local';
        return await withRetry(() => emailTransporter.sendMail({ from, to, subject: subj, html }));
    } catch (e) { console.error('❌ SMTP:', e.message); return null; }
}
  setTimeout(() => { initEmailService().then(t => { emailTransporter = t; }).catch(()=>{}); }, 100);

app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'","'unsafe-inline'",'https://unpkg.com','https://cdnjs.cloudflare.com','https://cdn.jsdelivr.net','https://fonts.googleapis.com','https://www.clarity.ms','https://scripts.clarity.ms'],
            styleSrc: ["'self'","'unsafe-inline'",'https://unpkg.com','https://cdnjs.cloudflare.com','https://cdn.jsdelivr.net','https://fonts.googleapis.com'],
            imgSrc: ["'self'",'data:','blob:','https:','https://unpkg.com','https://res.cloudinary.com','https://*.clarity.ms','https://c.bing.com'],
            connectSrc: ["'self'",'wss:','ws:','https://*.onrender.com','https://unpkg.com','https://*.googleapis.com','https://*.leafletjs.com','https://cdn.jsdelivr.net','https://*.clarity.ms','https://c.bing.com'],
            fontSrc: ["'self'",'https:','data:','https://fonts.gstatic.com'],
            scriptSrcAttr: ["'unsafe-inline'"],
            objectSrc: ["'none'"], frameSrc: ["'none'"],
            baseUri: ["'self'"], formAction: ["'self'"],
            ...(isProduction ? { upgradeInsecureRequests: [] } : {})
        }
    },
    hsts: isProduction ? { maxAge: 31536000, includeSubDomains: true, preload: true } : false,
    frameguard: { action: 'deny' }, noSniff: true,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    hidePoweredBy: true, crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'same-origin' },
    crossOriginOpenerPolicy: { policy: 'same-origin' }
}));
const allowedOrigins = (process.env.FRONTEND_URL ||
    'http://localhost:5000,http://localhost:3000,https://marine-system-71eo.onrender.com')
    .split(',').map(v => v.trim()).filter(Boolean);

app.use(cors({
    origin(o, cb) {
        if (!o) return cb(null, true);
        if (allowedOrigins.includes(o)) return cb(null, true);
        return cb(new Error('CORS origin denied'));
    },
    credentials: true,
    methods: ['GET','POST','PUT','PATCH','DELETE','OPTIONS'],
    allowedHeaders: ['Content-Type','Authorization','X-CSRF-Token','X-Request-ID'],
    exposedHeaders: ['X-CSRF-Token','X-Session-Expiry','X-Request-ID']
}));
// 🛡️ في الإنتاج: امنع طلبات الكتابة بدون Origin (curl/Postman/أدوات خارجية)
// للسماح بها مؤقتاً: ALLOW_NO_ORIGIN_WRITES=true
app.use((req, res, next) => {
    if (!isProduction || process.env.ALLOW_NO_ORIGIN_WRITES === 'true') return next();
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    if (!req.headers.origin) {
        console.warn(`🚫 No-origin write blocked: ${req.method} ${req.originalUrl} from ${req.ip}`);
        return res.status(403).json({ success: false, error: 'Origin required' });
    }
    next();
});

const apiLimiter = rateLimit({
    windowMs: 15*60*1000, max: 2000, standardHeaders: true, legacyHeaders: false,
    keyGenerator: (req) => (req.user && req.user.id) ? req.user.id : (req.ip || 'unknown'),
    message: { success: false, error: 'Too many requests.' }
});
const authLimiter = rateLimit({ windowMs: 15*60*1000, max: 20, standardHeaders: true, legacyHeaders: false,
    message: { success: false, error: 'Too many authentication attempts.' } });
const forgotPasswordLimiter = rateLimit({ windowMs: 60*60*1000, max: 5, standardHeaders: true, legacyHeaders: false,
    message: { success: false, error: 'Too many password reset attempts.' } });

app.use('/api', (req, res, next) => {
    if (req.path === '/health' || req.path === '/csrf-token') return next();
    return apiLimiter(req, res, next);
});
app.use('/api/auth/login', authLimiter);
app.use(compression());
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: false, limit: '5mb' }));
app.use(cookieParser());
app.use(hpp({ whitelist: ['status','type','category','priority','region','role'] }));
app.use(xssSanitizer);

app.use((req, res, next) => {
    req.requestId = randomId(16).substring(0, 32);
    res.setHeader('X-Request-ID', req.requestId);
    next();
});
app.use((req, res, next) => {
    const t = Date.now();
    res.on('finish', () => {
        if (!req.path.match(/\.(css|js|png|jpg|jpeg|gif|svg|ico|woff|woff2|ttf)$/)) {
            console.log(`[${new Date().toISOString()}] ${req.method} ${req.path} ${res.statusCode} ${Date.now()-t}ms RID=${req.requestId}`);
        }
    });
    next();
});

async function registerOwnershipSignature() {
    try {
        if (!SystemLogo) return;
        const ex = await SystemLogo.findOne({ key: 'developer_signature' });
        if (ex) return;
        await SystemLogo.create({
            key: 'developer_signature',
            developer: 'أمان الله ناجي',
            organization: 'إدارة إسناد الوحدات البحرية',
            organizationFull: 'الحرس الوطني التونسي - الإدارة العامة لحرس الحدود',
            systemName: 'منظومة الوسائل البحرية',
            version: '11.2.0',
            firstDeployment: new Date(),
            signature: 'AMAN-ALLAH-NAJI-MARINE-SYSTEM-' + new Date().getFullYear()
        });
        console.log('📌 Signature registered');
    } catch (e) { console.warn('⚠️ Signature:', e.message); }
}

let mongoConnected = false;
async function connectMongoDB() {
    const uri = process.env.MONGODB_URI;
    if (!uri) { console.error('❌ MONGODB_URI unset'); return false; }
    try {
        await mongoose.connect(uri, {
            serverSelectionTimeoutMS: 15000, socketTimeoutMS: 45000,
            connectTimeoutMS: 15000, maxPoolSize: 10, minPoolSize: 2
        });
        mongoConnected = true;
        console.log('✅ MongoDB:', mongoose.connection.name, '@', mongoose.connection.host);
        mongoose.connection.on('error', e => { console.error('❌ Mongo:', e.message); mongoConnected = false; });
        mongoose.connection.on('disconnected', () => { mongoConnected = false; });
        mongoose.connection.on('reconnected', () => { console.log('✅ Mongo reconnected'); mongoConnected = true; });
        await createIndexes();
        await ensureAdminExists();
        await registerOwnershipSignature();
        await cleanupLegacyDemoVessels();
        return true;
    } catch (e) { console.error('❌ Mongo:', e.message); mongoConnected = false; return false; }
}

async function createIndexes() {
    const tasks = [
        { col:'users', spec:{ id:1 }, opts:{ unique:true, sparse:true, background:true } },
        { col:'users', spec:{ username:1 }, opts:{ unique:true, sparse:true, background:true } },
        { col:'users', spec:{ email:1 }, opts:{ sparse:true, background:true } },
        { col:'vessels', spec:{ id:1 }, opts:{ unique:true, sparse:true, background:true } },
        { col:'vessels', spec:{ status:1 }, opts:{ background:true } },
        { col:'maintenances', spec:{ id:1 }, opts:{ sparse:true, background:true } },
        { col:'maintenances', spec:{ vesselId:1 }, opts:{ background:true } },
        { col:'maintenances', spec:{ status:1 }, opts:{ background:true } },
        { col:'logs', spec:{ createdAt:-1 }, opts:{ background:true } },
        { col:'logs', spec:{ action:1, resource:1 }, opts:{ background:true } },
        { col:'vehicles', spec:{ id:1 }, opts:{ unique:true, sparse:true, background:true } },
        { col:'vehicles', spec:{ plateNumber:1 }, opts:{ unique:true, sparse:true, background:true } },
        { col:'vehicles', spec:{ status:1 }, opts:{ background:true } },
        { col:'vehicles', spec:{ type:1 }, opts:{ background:true } },
        { col:'vehicles', spec:{ region:1 }, opts:{ background:true } },
        { col:'vehicles', spec:{ center:1 }, opts:{ background:true } },
        { col:'vehicles', spec:{ supplyPlace:1 }, opts:{ background:true } }
    ];
    for (const t of tasks) {
        try {
            if (mongoose.connection.collections[t.col]) {
                await mongoose.connection.collections[t.col].createIndex(t.spec, t.opts);
            }
        } catch (e) { if (!/already exists|duplicate/i.test(e.message)) console.warn('⚠️ idx', e.message); }
    }
    console.log('✅ Indexes ensured');
}

async function ensureAdminExists() {
    try {
        console.log('');
        console.log('🔍 ================ ADMIN CHECK ================');
        console.log(`   Username: ${ADMIN_USERNAME}`);
        console.log(`   Auto reset: ${ALLOW_ADMIN_RESET ? 'ENABLED' : 'DISABLED'}`);
        console.log('================================================');
        const ex = await User.findOne({ username: ADMIN_USERNAME });
        if (ex) {
            console.log(`✅ Admin "${ADMIN_USERNAME}" exists`);
            const upd = {};
            if (ex.lockedUntil) upd.lockedUntil = null;
            if (ex.loginAttempts > 0) upd.loginAttempts = 0;
            if (ex.isActive === false) upd.isActive = true;
            if (String(ex.role||'').trim() !== 'admin') upd.role = 'admin';
            // ═══════════════════════════════════════════════════════════
// 🔐 SECURITY: Admin Reset — يتطلب تأكيد صريح
// ═══════════════════════════════════════════════════════════
const CONFIRM_ADMIN_RESET = process.env.CONFIRM_ADMIN_RESET === 'yes-i-am-sure';

if (ALLOW_ADMIN_RESET && CONFIRM_ADMIN_RESET) {
    let ok = false;
    try { ok = await bcrypt.compare(ADMIN_PASSWORD, ex.password); } catch(e) {}
    
    if (!ok) {
        upd.password = await bcrypt.hash(ADMIN_PASSWORD, 12);
        upd.tokenVersion = (ex.tokenVersion || 0) + 1;
        
        console.warn('╔══════════════════════════════════════════╗');
        console.warn('║  ⚠️  ADMIN PASSWORD RESET TRIGGERED       ║');
        console.warn('╚══════════════════════════════════════════╝');
        console.warn('   Username:', ADMIN_USERNAME);
        console.warn('   Time:', new Date().toISOString());
        console.warn('   Reason: ALLOW_ADMIN_RESET + CONFIRM_ADMIN_RESET');
        
        // ✅ تسجيل الحدث
        try {
            await Log.create({
                action: 'security',
                resource: 'admin',
                resourceName: ADMIN_USERNAME,
                status: 'warning',
                details: {
                    reason: 'admin_password_reset',
                    timestamp: new Date().toISOString(),
                    environment: process.env.NODE_ENV
                }
            });
        } catch(e) {}
        
        // ✅ إشعار الأدمن عبر البريد
        if (ex.email) {
            try {
                await sendEmail(ex.email, '⚠️ تنبيه أمني: تغيير كلمة مرور الأدمن',
                    `<div dir="rtl" style="font-family:Arial">
                        <h2>⚠️ تنبيه أمني</h2>
                        <p>تم <strong>تغيير كلمة مرور حساب الأدمن</strong> تلقائياً.</p>
                        <p><strong>السبب:</strong> ALLOW_ADMIN_RESET + CONFIRM_ADMIN_RESET</p>
                        <p><strong>الوقت:</strong> ${new Date().toLocaleString('ar-EG')}</p>
                    </div>`);
            } catch(e) {}
        }
    }
} else if (ALLOW_ADMIN_RESET && !CONFIRM_ADMIN_RESET) {
    console.warn('⚠️  ALLOW_ADMIN_RESET=true but CONFIRM_ADMIN_RESET≠"yes-i-am-sure" — reset skipped');
}
            if (Object.keys(upd).length) {
                upd.updatedAt = new Date();
                await User.updateOne({ _id: ex._id }, { $set: upd });
                console.log(`✅ Admin updated (${Object.keys(upd).length} fields)`);
            }
            return;
        }
        console.log(`⚠️ Creating admin "${ADMIN_USERNAME}"...`);
        const a = await User.create({
            username: ADMIN_USERNAME, password: ADMIN_PASSWORD, name: ADMIN_NAME,
            email: ADMIN_EMAIL, role: 'admin', region: '', isActive: true,
            tokenVersion: 0, loginAttempts: 0, lockedUntil: null
        });
        console.log('✅ Admin created:', a.username);
    } catch (e) { console.error('❌ Admin:', e.message); }
}

const LEGACY_DEMO = ['الوحدة 101','الوحدة 205','الوحدة 312'];
const CLEANUP_MARKER = 'legacy-demo-vessels-removed-v2';
async function cleanupLegacyDemoVessels() {
    try {
        const already = await Log.findOne({
            action: 'cleanup', resource: 'system', resourceName: CLEANUP_MARKER
        }).lean();
        if (already) { console.log('ℹ️ Legacy cleanup done'); return; }

        const demo = await Vessel.find({
            name: { $in: LEGACY_DEMO },
            createdBy: 'system',
            createdAt: { $lt: new Date('2024-01-01T00:00:00Z') }
        }).lean();
        if (!demo.length) {
            try { await Log.create({ action:'cleanup', resource:'system',
                resourceName: CLEANUP_MARKER, status:'success',
                details:{ removed:0, reason:'none-found' } }); } catch(e) {}
            console.log('ℹ️ No legacy demo vessels');
            return;
        }
        console.log(`🧹 Removing ${demo.length} legacy demo vessels...`);
        const ids = demo.map(v => v.id).filter(Boolean);
        const oids = demo.map(v => v._id).filter(Boolean);
        const vr = await Vessel.deleteMany({ _id: { $in: oids } });
        const mr = await Maintenance.deleteMany({ vesselId: { $in: ids } });
        try { await Log.create({ action:'cleanup', resource:'system',
            resourceName: CLEANUP_MARKER, status:'success',
            details:{ removedVessels: vr.deletedCount, removedLogs: mr.deletedCount,
                timestamp: new Date().toISOString() } }); } catch(e) {}
        console.log(`✅ Removed ${vr.deletedCount} vessels + ${mr.deletedCount} logs`);
    } catch (e) { console.warn('⚠️ Cleanup:', e.message); }
}

let sessionStore = undefined;
async function buildSessionStore() {
    await initRedis();
    if (redisAvailable && redisClient && RedisStore) {
        try {
            sessionStore = new RedisStore({ client: redisClient, prefix: 'marine:sess:', ttl: 30*24*60*60 });
            console.log('✅ Redis session store');
        } catch (e) { sessionStore = undefined; }
    } else {
        console.log('ℹ️ Session store: Memory');
    }
    if (isProduction && !redisAvailable && process.env.REQUIRE_REDIS_IN_PROD === 'true') {
        console.error('❌ FATAL: Redis required in prod'); process.exit(1);
    }
}

function ensureCsrfToken(req, res) {
    if (!req.session) return null;
    const now = Date.now();
    if (!req.session.csrfToken || now > (req.session.csrfExpiry || 0)) {
        req.session.csrfToken = randomId(32);
        req.session.csrfExpiry = now + CSRF_MAX_AGE;
    }
    const t = req.session.csrfToken;
    res.setHeader('X-CSRF-Token', t);
    res.setHeader('X-Session-Expiry', req.session.csrfExpiry);
    try { res.cookie('marine_csrf', t, {
        httpOnly: false, secure: isProduction, sameSite: COOKIE_SAMESITE,
        maxAge: CSRF_MAX_AGE, path: '/'
    }); } catch(e) {}
    return t;
}

const csrfExcluded = new Set([
    '/api/auth/login',
    '/api/auth/forgot-password',
    '/api/auth/reset-password',
    '/api/auth/verify-reset-token',
    '/api/csrf-token',
    '/api/health',
    '/api/injection-check'
    // ❌ /api/auth/refresh — محمي بـ CSRF الآن
]);
function looksLikeClientCsrfToken(t) {
    return typeof t === 'string' && t.length >= 20 && t.length <= 200 &&
        /^\d{10,16}\.[a-z0-9]{5,30}\.[a-z0-9]{5,20}$/i.test(t);
}

async function csrfProtection(req, res, next) {
    if (['GET','HEAD','OPTIONS'].includes(req.method)) return next();
    if (csrfExcluded.has(req.path)) return next();

    const provided = req.headers['x-csrf-token'] || req.body?.csrf_token || req.cookies?.marine_csrf;
    const sTok = req.session?.csrfToken || null;
    const cTok = req.cookies?.marine_csrf || null;

    if (provided && sTok && safeEqual(String(provided), String(sTok))) return next();

    if (provided && cTok && safeEqual(String(provided), String(cTok))) {
        if (!sTok || safeEqual(String(cTok), String(sTok))) return next();
    }

    if (!isProduction && !sTok && looksLikeClientCsrfToken(provided)) return next();

    if (req.auth && req.user && req.auth.sid && req.auth.sub === req.user.id) {
        try {
            const rec = await getRefreshSession(req.auth.sid);
            if (rec && rec.userId === req.user.id) return next();
        } catch (e) {}
    }

    return res.status(403).json({ success: false, error: 'CSRF token غير صالح أو مفقود', code: 'CSRF_INVALID' });
}

function generateAccessToken(user, sid) {
    return jwt.sign({
        sub: user.id, id: user.id, username: user.username, role: user.role,
        name: user.name, sid, ver: user.tokenVersion || 0, type: 'access'
    }, JWT_SECRET, { expiresIn: ACCESS_TOKEN_EXPIRES, issuer: 'marine-system',
        audience: 'marine-system-client', jwtid: randomId(16) });
}
function generateRefreshToken(user, sid) {
    return jwt.sign({ sub: user.id, id: user.id, sid, type: 'refresh' },
        JWT_REFRESH_SECRET, { expiresIn: REFRESH_TOKEN_EXPIRES, issuer: 'marine-system',
            audience: 'marine-system-client', jwtid: randomId(32) });
}

const refreshSessionsMemory = new Map();
async function saveRefreshSession({ sessionId, userId, refreshToken }) {
    const rec = {
        userId, tokenHash: hashToken(refreshToken),
        createdAt: Date.now(), lastUsedAt: Date.now(),
        expiresAt: Date.now() + REFRESH_TOKEN_MAX_AGE
    };
    const ok = await redisSafe(async c => {
        await c.setEx(`marine:refresh:${sessionId}`, Math.floor(REFRESH_TOKEN_MAX_AGE/1000), JSON.stringify(rec));
        return true;
    }, false);
    if (!ok) {
        if (refreshSessionsMemory.size >= MAX_MEMORY_SESSIONS) {
            const sorted = [...refreshSessionsMemory.entries()].sort((a,b) => a[1].lastUsedAt - b[1].lastUsedAt);
            const toDelete = sorted.slice(0, Math.max(1, Math.floor(MAX_MEMORY_SESSIONS * 0.1)));
            for (const [k] of toDelete) refreshSessionsMemory.delete(k);
        }
        refreshSessionsMemory.set(sessionId, rec);
    }
}
async function getRefreshSession(sessionId) {
    if (!sessionId) return null;
    const r = await redisSafe(async c => {
        const d = await c.get(`marine:refresh:${sessionId}`);
        return d ? JSON.parse(d) : null;
    }, undefined);
    if (r !== undefined) {
        if (!r) return null;
        if (Date.now() > r.expiresAt) { await redisSafe(c => c.del(`marine:refresh:${sessionId}`)); return null; }
        return r;
    }
    const rec = refreshSessionsMemory.get(sessionId);
    if (!rec) return null;
    if (Date.now() > rec.expiresAt) { refreshSessionsMemory.delete(sessionId); return null; }
    return rec;
}
async function revokeRefreshSession(sessionId) {
    if (!sessionId) return;
    await redisSafe(c => c.del(`marine:refresh:${sessionId}`));
    refreshSessionsMemory.delete(sessionId);
}
async function revokeAllUserSessions(userId) {
    for (const [k, v] of refreshSessionsMemory) if (v.userId === userId) refreshSessionsMemory.delete(k);
    if (isRedisAvailable()) {
        try {
            let cursor = 0;
            do {
                const r = await redisClient.scan(cursor, { MATCH: 'marine:refresh:*', COUNT: 200 });
                cursor = Number(r.cursor) || 0;
                for (const key of (r.keys || [])) {
                    const d = await redisClient.get(key);
                    if (!d) continue;
                    try { if (JSON.parse(d).userId === userId) await redisClient.del(key); } catch(e) {}
                }
            } while (cursor !== 0);
        } catch(e) {}
    }
}

const revokedAccessTokensMemory = new Map();
async function revokeAccessToken(decoded) {
    if (!decoded?.jti) return;
    const ttl = decoded.exp ? Math.max(1, decoded.exp - Math.floor(Date.now()/1000)) : 15*60;
    const ok = await redisSafe(c => c.setEx(`marine:revoked:${decoded.jti}`, ttl, '1'), false);
    if (!ok) {
        if (revokedAccessTokensMemory.size >= MAX_MEMORY_REVOKED) {
            const sorted = [...revokedAccessTokensMemory.entries()].sort((a,b) => a[1] - b[1]);
            const toDelete = sorted.slice(0, Math.max(1, Math.floor(MAX_MEMORY_REVOKED * 0.1)));
            for (const [k] of toDelete) revokedAccessTokensMemory.delete(k);
        }
        revokedAccessTokensMemory.set(decoded.jti, Date.now() + ttl*1000);
    }
}
async function isAccessTokenRevoked(jti) {
    if (!jti) return false;
    const r = await redisSafe(c => c.exists(`marine:revoked:${jti}`), null);
    if (r !== null) return r > 0;
    const exp = revokedAccessTokensMemory.get(jti);
    if (!exp) return false;
    if (Date.now() > exp) { revokedAccessTokensMemory.delete(jti); return false; }
    return true;
}

setInterval(() => {
    const now = Date.now();
    for (const [k, v] of revokedAccessTokensMemory) if (now > v) revokedAccessTokensMemory.delete(k);
    for (const [k, v] of refreshSessionsMemory) if (now > v.expiresAt) refreshSessionsMemory.delete(k);
    pruneResetMem();
    if (app.locals.__locMem) {
        for (const [uid, loc] of app.locals.__locMem) {
            if (now - new Date(loc.timestamp).getTime() > 24*60*60*1000) {
                app.locals.__locMem.delete(uid);
            }
        }
    }
}, 60*1000).unref();

const resetTokensMemory = [];
function pruneResetMem() {
    const now = Date.now();
    for (let i = resetTokensMemory.length-1; i >= 0; i--)
        if (resetTokensMemory[i].expiresAt < now) resetTokensMemory.splice(i,1);
    if (resetTokensMemory.length > MAX_MEMORY_RESET_TOKENS)
        resetTokensMemory.splice(0, resetTokensMemory.length - MAX_MEMORY_RESET_TOKENS);
}
async function createPasswordResetToken(email) {
    const token = randomId(32);
    const tokenHash = hashToken(token);
    const expiresAt = Date.now() + RESET_TOKEN_TTL;
    const ok = await redisSafe(async c => {
        await c.setEx(`marine:reset:${tokenHash}`, Math.floor(RESET_TOKEN_TTL/1000),
            JSON.stringify({ email, expiresAt }));
        return true;
    }, false);
    if (!ok) {
        pruneResetMem();
        const i = resetTokensMemory.findIndex(x => x.email === email);
        if (i !== -1) resetTokensMemory.splice(i,1);
        resetTokensMemory.push({ email, tokenHash, expiresAt });
    }
    return token;
}
async function findResetTokenRecord(token) {
    if (typeof token !== 'string' || !token) return null;
    const h = hashToken(token);
    const r = await redisSafe(async c => {
        const d = await c.get(`marine:reset:${h}`);
        return d ? JSON.parse(d) : null;
    }, undefined);
    if (r !== undefined) {
        if (!r) return null;
        if (Date.now() > r.expiresAt) { await redisSafe(c => c.del(`marine:reset:${h}`)); return null; }
        return { email: r.email, tokenHash: h, expiresAt: r.expiresAt };
    }
    pruneResetMem();
    const rec = resetTokensMemory.find(x => safeEqual(x.tokenHash, h));
    if (!rec || Date.now() > rec.expiresAt) return null;
    return rec;
}
async function consumeResetToken(token) {
    if (typeof token !== 'string') return;
    const h = hashToken(token);
    await redisSafe(c => c.del(`marine:reset:${h}`));
    const i = resetTokensMemory.findIndex(x => safeEqual(x.tokenHash, h));
    if (i !== -1) resetTokensMemory.splice(i,1);
}
async function verifyResetToken(email, token) {
    const r = await findResetTokenRecord(token);
    return !!(r && r.email === email);
}

async function addSystemLog({ userId=null, action='view', resource='system',
    resourceId=null, resourceName='', userName='', userEmail='', ip=null,
    requestId=null, status='success', details={}, error=null }) {
    try {
        if (!mongoConnected) return;
        await Log.create({ action, resource, resourceId, resourceModel: null,
            resourceName, userName, userEmail, ipAddress: ip, userAgent: null,
            details: { ...details, requestId }, status, error });
    } catch (e) {}
}
async function notify({ userId=null, type='info', category='system', title,
    message='', link=null, icon='bell', actorName=null, metadata={} }) {
    try {
        if (!mongoConnected || !Notification || !title) return null;
        const n = new Notification({ id: randomId(8), userId, type, category,
            title, message, link, icon, actorName, metadata, isRead: false });
        return await n.save();
    } catch (e) { return null; }
}

function extractBearerToken(req) {
    const h = req.headers.authorization;
    if (!h || !h.startsWith('Bearer ')) return null;
    return h.slice(7).trim() || null;
}
function authenticateAccessToken(req, res, next) {
    const token = extractBearerToken(req);
    if (!token) return res.status(401).json({ success: false, error: 'غير مصرح' });
    try {
        const decoded = jwt.verify(token, JWT_SECRET, {
            issuer: 'marine-system', audience: 'marine-system-client'
        });
        if (decoded.type !== 'access')
            return res.status(401).json({ success: false, error: 'نوع التوكن غير صالح' });
        isAccessTokenRevoked(decoded.jti).then(revoked => {
            if (revoked) return res.status(401).json({ success: false, error: 'التوكن ملغى' });
            User.findOne({ id: decoded.sub }).then(user => {
                if (!user || user.isActive !== true)
                    return res.status(401).json({ success: false, error: 'المستخدم غير موجود أو غير نشط' });
                if (typeof decoded.ver !== 'number' || decoded.ver !== (user.tokenVersion || 0))
                    return res.status(401).json({ success: false, error: 'جلسة منتهية', code: 'TOKEN_VERSION_MISMATCH' });
                if (!decoded.sid)
                    return res.status(401).json({ success: false, error: 'جلسة غير صالحة', code: 'SESSION_ID_MISSING' });
                req.user = user; req.auth = decoded; next();
            }).catch(() => res.status(500).json({ success: false, error: 'خطأ في الخادم' }));
        }).catch(() => res.status(500).json({ success: false, error: 'خطأ' }));
    } catch (e) {
        if (e.name === 'TokenExpiredError')
            return res.status(401).json({ success: false, error: 'انتهت صلاحية التوكن' });
        return res.status(401).json({ success: false, error: 'توكن غير صالح' });
    }
}

const ROLE_PERMISSIONS = {
    admin: ['*'],
    manager: ['dashboard:view','vessels:read','vessels:create','vessels:update',
        'maintenance:read','maintenance:create','maintenance:update','maintenance:delete',
        'notes:read','notes:create','notes:update','notes:delete',
        'notifications:read','logs:read'],
    editor: ['dashboard:view','vessels:read','vessels:create','vessels:update',
        'maintenance:read','maintenance:create','maintenance:update',
        'notes:read','notes:create','notes:update','notifications:read'],
    maintenance_unit: ['dashboard:view','vessels:read','vessels:create','vessels:update',
        'maintenance:read','maintenance:create','maintenance:update',
        'notes:read','notes:create','notes:update','notifications:read'],
    viewer: ['dashboard:view','vessels:read','maintenance:read','notes:read','notifications:read']
};
const SENSITIVE_PERMISSIONS = {
    'users:manage': ['admin'],
    'monitoring:view': ['admin','manager','maintenance_unit'],
    'settings:manage': ['admin'],
    'sensitive:view': ['admin','manager'],
    'ready:view': ['admin','manager']
};
const ROLE_LABELS = {
    admin: 'مسؤول النظام', manager: 'مدير الأسطول', editor: 'محرر',
    maintenance_unit: 'وحدة الصيانة', viewer: 'مشاهد'
};
const LEGACY_ROLE_MAP = {
    'مسؤول':'admin','مدير':'manager','محرر':'editor','مشغل':'maintenance_unit',
    'مشاهد':'viewer','operator':'maintenance_unit','super_admin':'admin'
};
function normalizeRole(r) {
    if (!r) return 'viewer';
    const t = String(r).trim();
    if (ROLE_PERMISSIONS[t]) return t;
    return LEGACY_ROLE_MAP[t] || 'viewer';
}
function hasPermission(user, perm) {
    if (!user) return false;
    const role = normalizeRole(user.role);
    if (SENSITIVE_PERMISSIONS[perm]) return SENSITIVE_PERMISSIONS[perm].includes(role);
    const p = ROLE_PERMISSIONS[role] || [];
    if (p.includes('*') || p.includes(perm)) return true;
    const [res] = perm.split(':');
    return p.includes(`${res}:*`);
}
function requirePermission(perm) {
    return (req, res, next) => {
        if (!req.user || !hasPermission(req.user, perm))
            return res.status(403).json({ success: false, error: 'ليس لديك الصلاحية',
                code: 'PERMISSION_DENIED', required: perm });
        next();
    };
}
function requireOneOf(...perms) {
    return (req, res, next) => {
        if (!req.user) return res.status(401).json({ success: false, error: 'غير مصرح' });
        if (!perms.some(p => hasPermission(req.user, p)))
            return res.status(403).json({ success: false, error: 'ليس لديك الصلاحية',
                code: 'PERMISSION_DENIED', required: perms });
        next();
    };
}
function isAdminUser(u) { return u && normalizeRole(u.role) === 'admin'; }
function requireAdmin(req, res, next) {
    if (!isAdminUser(req.user))
        return res.status(403).json({ success: false, error: 'للمسؤول فقط', code: 'ADMIN_ONLY' });
    next();
}

function formatUser(u) {
    if (!u) return null;
    const role = normalizeRole(u.role);
    return {
        id: u.id, _id: u._id ? u._id.toString() : null,
        username: u.username, name: u.name, email: u.email,
        role, roleLabel: ROLE_LABELS[role] || role,
        region: u.region || '', active: u.isActive, isActive: u.isActive,
        lastLogin: u.lastLogin, createdAt: u.createdAt
    };
}
function formatVessel(v) {
    if (!v) return null;
    const obj = v.toObject ? v.toObject() : v;
    const images = Array.isArray(obj.images) ? obj.images.map(img => ({
        _id: img._id ? img._id.toString() : null,
        filename: img.filename || '',
        originalName: img.originalName || '',
        url: img.url || '',
        size: img.size || 0,
        mimetype: img.mimetype || '',
        caption: img.caption || '',
        isPrimary: !!img.isPrimary,
        source: img.source || 'upload',
        uploadedAt: img.uploadedAt || null,
        uploadedBy: img.uploadedBy || 'system'
    })) : [];
   const primary = images.find(i => i.isPrimary) || images[0] || null;
    return {
        id: obj.id, _id: obj._id ? obj._id.toString() : null,
        name: obj.name, num: obj.num || '', len: obj.len || 0,
        region: obj.region || '', zone: obj.zone || '', port: obj.port || '',
        supp: obj.supp || '', status: obj.status || obj.stat || 'صالح',
        stat: obj.stat || obj.status || 'صالح', break: obj.break || '',
        fDate: obj.fDate || null, eDate: obj.eDate || null,
        ref: obj.ref || '', repairUnit: obj.repairUnit || '',
        cat: obj.cat || '', category: obj.cat || obj.category || '',
        type: obj.type || '', location: obj.location || '',

        // ⛽ إعدادات المحروقات
        engineCount: obj.engineCount || 1,
        tankCapacity: obj.tankCapacity || 0,
        standardRate: obj.standardRate || 0,
        engineRight: obj.engineRight || '',
        engineLeft: obj.engineLeft || '',

        images: images,
        primaryImage: primary,
        imagesCount: images.length,
        disposalDate: obj.disposalDate || null,
        disposalReason: obj.disposalReason || '',
        disposalDecision: obj.disposalDecision || '',
        disposedBy: obj.disposedBy || '',
        disposalNotes: obj.disposalNotes || '',
        disposedAt: obj.disposedAt || null,
        createdAt: obj.createdAt, updatedAt: obj.updatedAt
    };
}
function formatMaintenance(log) {
    if (!log) return null;
    const iso = log.date || log.startDate || log.createdAt || new Date().toISOString();
    let disp = iso;
    try { const d = new Date(iso); if (!isNaN(d.getTime())) disp = d.toLocaleDateString('ar-EG'); } catch(e) {}
    const raw = log.partsUsed || log.parts || [];
    const parts = (Array.isArray(raw) ? raw : []).map(p => ({
        name: p.partName || p.name || '', quantity: Number(p.quantity) || 1,
        price: Number(p.cost || p.price) || 0,
        total: (Number(p.cost || p.price) || 0) * (Number(p.quantity) || 1)
    }));
    return {
        id: log.id, _id: log._id ? log._id.toString() : null,
        vesselId: log.vesselId || '', vesselName: log.vesselName || '—',
        vessel: log.vesselName || '—', vesselNum: log.vesselNum || '',
        repairUnit: log.repairUnit || '—', unit: log.repairUnit || '—',
        technician: log.supervisorName || log.supervisor || 'غير محدد',
        supervisorName: log.supervisorName || '',
        phone: typeof log.supervisor === 'string' ? log.supervisor : '',
        type: log.type || 'صيانة دورية', interventionType: log.type || 'صيانة دورية',
        faultType: log.faultType || 'أخرى', priority: log.priority || 'متوسط',
        date: disp, isoDate: iso, startDate: log.startDate, endDate: log.endDate,
        createdAt: log.createdAt, updatedAt: log.updatedAt,
        cost: Number(log.cost) || 0, parts, partsUsed: parts,
        description: log.description || '', notes: log.notes || '',
        status: log.status || 'قيد الانتظار'
    };
}

// ============ STARTUP ============
(async () => {
    const mongoOk = await connectMongoDB();
    if (!mongoOk && isProduction) { console.error('❌ Mongo required in prod'); process.exit(1); }
    await buildSessionStore();

    app.use(session({
        secret: SESSION_SECRET, resave: false, saveUninitialized: false,
        ...(sessionStore ? { store: sessionStore } : {}),
        name: isProduction ? '__Secure-marine.sid' : 'marine.sid',
        cookie: {
            httpOnly: true, secure: isProduction, sameSite: COOKIE_SAMESITE,
            maxAge: 30*24*60*60*1000, path: '/'
        },
        rolling: true, proxy: isProduction
    }));

    app.use((req, res, next) => { ensureCsrfToken(req, res); next(); });

    // 📁 STATIC FILES
    const publicDir = path.join(__dirname, 'public');
    const pagesDir = path.join(__dirname, 'pages');
    const publicPagesDir = path.join(__dirname, 'public', 'pages');

    const cssPaths = [
        path.join(publicDir, 'css'),
        path.join(__dirname, 'css'),
        path.join(__dirname, 'assets', 'css')
    ];
    let cssMounted = false;
    cssPaths.forEach(p => {
        if (fs.existsSync(p)) {
            app.use('/css', express.static(p, {
                maxAge: isProduction ? '7d' : 0,
                etag: true,
                setHeaders: (res) => {
                    res.setHeader('Content-Type', 'text/css; charset=utf-8');
                    res.setHeader('Cache-Control',
                        isProduction ? 'public, max-age=604800' : 'no-cache');
                }
            }));
            console.log('✅ CSS served from:', p);
            cssMounted = true;
        }
    });
    if (!cssMounted) console.warn('⚠️ No CSS directory found');

    const jsPaths = [
        path.join(publicDir, 'js'),
        path.join(__dirname, 'js'),
        path.join(__dirname, 'assets', 'js')
    ];
    let jsMounted = false;
    jsPaths.forEach(p => {
        if (fs.existsSync(p)) {
            app.use('/js', express.static(p, {
                maxAge: isProduction ? '7d' : 0,
                etag: true,
                setHeaders: (res) => {
                    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
                }
            }));
            console.log('✅ JS served from:', p);
            jsMounted = true;
        }
    });
    if (!jsMounted) console.warn('⚠️ No JS directory found');

    const assetsPaths = [
        path.join(publicDir, 'assets'),
        path.join(__dirname, 'assets')
    ];
    assetsPaths.forEach(p => {
        if (fs.existsSync(p)) {
            app.use('/assets', express.static(p));
            console.log('✅ Assets served from:', p);
        }
    });

    app.get('/favicon.ico', (req, res) => {
        const fp = path.join(publicDir, 'favicon.ico');
        if (fs.existsSync(fp)) return res.sendFile(fp);
        res.status(204).end();
    });

    app.get('/sw.js', (req, res) => {
        const fp = path.join(publicDir, 'sw.js');
        if (!fs.existsSync(fp)) return res.status(404).end();
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.setHeader('Service-Worker-Allowed', '/');
        return res.sendFile(fp);
    });

    if (fs.existsSync(publicDir)) {
        app.use('/public', express.static(publicDir));
    }

    const uploadsDir = path.join(__dirname, 'uploads');
    if (!fs.existsSync(uploadsDir)) {
        fs.mkdirSync(uploadsDir, { recursive: true });
    }
    app.use('/uploads', express.static(uploadsDir, {
        maxAge: isProduction ? '30d' : 0,
        etag: true,
        fallthrough: true,
        setHeaders: (res, filePath) => {
            if (/\.(jpe?g|png|webp|gif)$/i.test(filePath)) {
                res.setHeader('X-Content-Type-Options', 'nosniff');
                res.setHeader('Cache-Control',
                    isProduction ? 'public, max-age=2592000, immutable' : 'no-cache');
            } else {
                res.setHeader('Content-Disposition', 'attachment');
                res.setHeader('X-Content-Type-Options', 'nosniff');
            }
        }
    }));
    console.log('✅ Uploads served from:', uploadsDir);

    // ============ PUBLIC API ============
    app.get('/api/csrf-token', (req, res) => {
        const t = ensureCsrfToken(req, res);
        return res.json({ success: true, token: t || null, expiresIn: CSRF_MAX_AGE });
    });

    app.get('/api/injection-check', (req, res) => {
        res.json({
            success: true,
            version: '11.2.0',
            hasInjectionMiddleware: true,
            ticketRoutes: !!ticketRoutesModule,
            socketIO: !!io,
            timestamp: new Date().toISOString()
        });
    });

    app.get('/api/health', (req, res) => {
        res.json({
            success: true, status: 'online', service: 'Marine System', version: '11.2.0',
            developer: 'أمان الله ناجي', organization: 'إدارة إسناد الوحدات البحرية',
            timestamp: new Date().toISOString(),
            mongodb: mongoConnected ? 'connected' : 'disconnected',
            redis: redisAvailable ? 'connected' : 'memory',
            socketIO: !!io ? 'enabled' : 'disabled',
            ticketModule: !!ticketRoutesModule ? 'loaded' : 'fallback',
            models: { User: !!User, Vessel: !!Vessel, Vehicle: !!Vehicle,
                Maintenance: !!Maintenance, Log: !!Log, Ticket: !!Ticket, Note: !!Note,
                Notification: !!Notification, UserSettings: !!UserSettings, SystemLogo: !!SystemLogo }
        });
    });
        // ============ LOGIN ============
    app.post('/api/auth/login', async (req, res) => {
        try {
            const { username, password } = req.body;
            const ip = req.ip || req.socket.remoteAddress;
            if (typeof username !== 'string' || typeof password !== 'string' || !username || !password)
                return res.status(400).json({ success: false, error: 'بيانات غير صالحة' });

            const user = await User.findOne({ username: username.trim() });
            const hashToCheck = user ? user.password : DUMMY_BCRYPT_HASH;
            const ok = await bcrypt.compare(password, hashToCheck);

            if (!user || !ok) {
                if (user) {
                    user.loginAttempts = (user.loginAttempts || 0) + 1;
                    if (user.loginAttempts >= 5) {
                        user.lockedUntil = new Date(Date.now() + 30*60*1000);
                        await user.save();
                        await addSystemLog({ action: 'login', resource: 'user', status: 'error',
                            ip, requestId: req.requestId, details: { reason: 'locked', username } });
                        return res.status(403).json({ success: false, error: 'الحساب مقفل لمدة 30 دقيقة' });
                    }
                    await user.save();
                }
                await addSystemLog({ action: 'login', resource: 'user', status: 'error',
                    ip, requestId: req.requestId,
                    details: { reason: user ? 'bad_password' : 'not_found', username } });
                return res.status(401).json({ success: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة' });
            }

            if (user.lockedUntil && Date.now() < user.lockedUntil.getTime()) {
                const m = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
                return res.status(403).json({ success: false, error: `الحساب مقفل. حاول بعد ${m} دقيقة` });
            }
            if (user.isActive === false)
                return res.status(403).json({ success: false, error: 'الحساب معطّل' });

            user.loginAttempts = 0; user.lockedUntil = null;
            user.lastLogin = new Date(); await user.save();

            const sid = randomId(32);
            const at = generateAccessToken(user, sid);
            const rt = generateRefreshToken(user, sid);
            await saveRefreshSession({ sessionId: sid, userId: user.id, refreshToken: rt });

            await new Promise((resolve) => {
                if (!req.session || typeof req.session.regenerate !== 'function') {
                    if (req.session) {
                        req.session.userId = user.id;
                        req.session.sessionId = sid;
                    }
                    return resolve();
                }
                req.session.regenerate((err) => {
                    if (err) {
                        console.warn('⚠️ Session regenerate failed:', err.message);
                        if (req.session) {
                            req.session.userId = user.id;
                            req.session.sessionId = sid;
                        }
                        return resolve();
                    }
                    req.session.userId = user.id;
                    req.session.sessionId = sid;
                    req.session.save(() => resolve());
                });
            });

            const csrf = ensureCsrfToken(req, res);
            const rcn = isProduction ? '__Secure-marine.refresh' : 'marine.refresh';
            res.cookie(rcn, rt, { httpOnly: true, secure: isProduction,
                sameSite: COOKIE_SAMESITE, maxAge: REFRESH_TOKEN_MAX_AGE, path: '/api/auth' });

            await addSystemLog({ userId: user.id, userName: user.name, userEmail: user.email,
                action: 'login', resource: 'user', status: 'success', ip, requestId: req.requestId });

            res.json({ success: true, token: at, expiresIn: ACCESS_TOKEN_MAX_AGE,
                csrfToken: csrf,
                session: { csrfToken: csrf, csrfExpiry: req.session?.csrfExpiry || (Date.now()+CSRF_MAX_AGE) },
                user: formatUser(user) });
        } catch (e) {
            console.error('❌ Login error:', e.message);
            res.status(500).json({ success: false, error: 'خطأ في الخادم' });
        }
    });

    // ============ REFRESH ============
    app.post('/api/auth/refresh', authLimiter, async (req, res) => {
        try {
            const cn = isProduction ? '__Secure-marine.refresh' : 'marine.refresh';
            const rt = req.cookies[cn];
            if (!rt) return res.status(401).json({ success: false, error: 'Refresh غير موجود' });
            const decoded = jwt.verify(rt, JWT_REFRESH_SECRET, {
                issuer: 'marine-system', audience: 'marine-system-client' });
            if (decoded.type !== 'refresh')
                return res.status(401).json({ success: false, error: 'Refresh غير صالح' });
            const rec = await getRefreshSession(decoded.sid);
            if (!rec) return res.status(401).json({ success: false, error: 'جلسة غير موجودة' });
            if (rec.userId !== decoded.sub) {
                await revokeRefreshSession(decoded.sid);
                return res.status(401).json({ success: false, error: 'جلسة غير صالحة' });
            }
            if (!safeEqual(rec.tokenHash, hashToken(rt))) {
                await revokeRefreshSession(decoded.sid);
                const u = await User.findOne({ id: decoded.sub });
                if (u) { u.tokenVersion = (u.tokenVersion || 0) + 1; await u.save(); }
                return res.status(401).json({ success: false, error: 'Refresh غير صالح' });
            }
            const user = await User.findOne({ id: decoded.sub });
            if (!user || !user.isActive) {
                await revokeRefreshSession(decoded.sid);
                return res.status(401).json({ success: false, error: 'المستخدم غير نشط' });
            }
            const nsid = randomId(32);
            const nrt = generateRefreshToken(user, nsid);
            const nat = generateAccessToken(user, nsid);
            await revokeRefreshSession(decoded.sid);
            await saveRefreshSession({ sessionId: nsid, userId: user.id, refreshToken: nrt });
            if (req.session) { req.session.userId = user.id; req.session.sessionId = nsid; }
            await new Promise(r => { if (!req.session) return r(); req.session.save(() => r()); });
            const csrf = ensureCsrfToken(req, res);
            res.cookie(cn, nrt, { httpOnly: true, secure: isProduction,
                sameSite: COOKIE_SAMESITE, maxAge: REFRESH_TOKEN_MAX_AGE, path: '/api/auth' });
            res.json({ success: true, token: nat, expiresIn: ACCESS_TOKEN_MAX_AGE,
                csrfToken: csrf,
                session: { csrfToken: csrf, csrfExpiry: req.session?.csrfExpiry || (Date.now()+CSRF_MAX_AGE) },
                user: formatUser(user) });
        } catch (e) { res.status(401).json({ success: false, error: 'Refresh غير صالح أو منتهي' }); }
    });

    // ============ ME ============
    app.get('/api/auth/me', authenticateAccessToken, (req, res) => {
        res.json({ success: true, user: formatUser(req.user) });
    });

    // ============ PERMISSIONS ============
    app.get('/api/auth/permissions', authenticateAccessToken, (req, res) => {
        const role = normalizeRole(req.user.role);
        res.json({
            success: true, role, roleLabel: ROLE_LABELS[role] || role,
            permissions: ROLE_PERMISSIONS[role] || [],
            capabilities: {
                canViewVessels: hasPermission(req.user, 'vessels:read'),
                canCreateVessels: hasPermission(req.user, 'vessels:create'),
                canUpdateVessels: hasPermission(req.user, 'vessels:update'),
                canDeleteVessels: hasPermission(req.user, 'vessels:delete'),
                canViewMaintenance: hasPermission(req.user, 'maintenance:read'),
                canCreateMaintenance: hasPermission(req.user, 'maintenance:create'),
                canUpdateMaintenance: hasPermission(req.user, 'maintenance:update'),
                canDeleteMaintenance: hasPermission(req.user, 'maintenance:delete'),
                canViewNotes: hasPermission(req.user, 'notes:read'),
                canCreateNotes: hasPermission(req.user, 'notes:create'),
                canUpdateNotes: hasPermission(req.user, 'notes:update'),
                canDeleteNotes: hasPermission(req.user, 'notes:delete'),
                canViewNotifications: true,
                canManageUsers: hasPermission(req.user, 'users:manage'),
                canViewMonitoring: hasPermission(req.user, 'monitoring:view'),
                canViewLogs: hasPermission(req.user, 'logs:read'),
                canManageSettings: hasPermission(req.user, 'settings:manage'),
                canViewSensitive: hasPermission(req.user, 'sensitive:view'),
                canViewReady: hasPermission(req.user, 'ready:view')
            }
        });
    });

    // ============ LOGOUT ============
    app.post('/api/auth/logout', authenticateAccessToken, csrfProtection, async (req, res) => {
        try {
            const ip = req.ip || req.socket.remoteAddress;
            if (req.auth?.jti) await revokeAccessToken(req.auth);
            const sids = new Set();
            if (req.auth?.sid) sids.add(req.auth.sid);
            if (req.session?.sessionId) sids.add(req.session.sessionId);
            for (const s of sids) await revokeRefreshSession(s);
            await addSystemLog({ userId: req.user?.id || null, userName: req.user?.name || '',
                action: 'logout', resource: 'user', status: 'success', ip, requestId: req.requestId });
            await new Promise(r => { if (!req.session) return r(); req.session.destroy(() => r()); });
            const rcn = isProduction ? '__Secure-marine.refresh' : 'marine.refresh';
            const scn = isProduction ? '__Secure-marine.sid' : 'marine.sid';
            res.clearCookie(rcn, { httpOnly: true, secure: isProduction, sameSite: COOKIE_SAMESITE, path: '/api/auth' });
            res.clearCookie(scn, { httpOnly: true, secure: isProduction, sameSite: COOKIE_SAMESITE, path: '/' });
            res.clearCookie('marine_csrf', { httpOnly: false, secure: isProduction, sameSite: COOKIE_SAMESITE, path: '/' });
            res.json({ success: true, message: 'تم تسجيل الخروج بنجاح' });
        } catch (e) { res.status(500).json({ success: false, error: 'خطأ أثناء الخروج' }); }
    });

    // ============ PASSWORD RESET ============
    app.post('/api/auth/forgot-password', forgotPasswordLimiter, async (req, res) => {
        try {
            const { email } = req.body;
            if (typeof email !== 'string' || !email.trim())
                return res.status(400).json({ success: false, error: 'البريد مطلوب' });
            const user = await User.findOne({ email: email.trim().toLowerCase() });
            if (!user) return res.json({ success: true, message: 'إذا كان البريد مسجلاً فسيتم الإرسال' });
            const token = await createPasswordResetToken(user.email);
            const link = `${req.protocol}://${req.get('host')}/reset-password?token=${encodeURIComponent(token)}&email=${encodeURIComponent(user.email)}`;
            const html = `<div dir="rtl" style="font-family:Arial"><h2>🔐 إعادة تعيين كلمة المرور</h2><p>مرحباً <strong>${String(user.name || user.username)}</strong></p><p>استخدم الرابط:</p><p><a href="${link}">إعادة تعيين</a></p><p>صالح لمدة ساعة.</p></div>`;
            await sendEmail(user.email, 'إعادة تعيين كلمة المرور', html);
            const p = { success: true, message: 'إذا كان البريد مسجلاً فسيتم الإرسال' };
            if (!isProduction) { p.resetLink = link; p.devNote = 'DEV ONLY'; }
            res.json(p);
        } catch (e) { res.status(500).json({ success: false, error: 'خطأ' }); }
    });
    app.post('/api/auth/verify-reset-token', async (req, res) => {
        try {
            const { email, token } = req.body;
            const valid = typeof email === 'string' && typeof token === 'string'
                && await verifyResetToken(email, token);
            res.json({ success: true, valid });
        } catch (e) { res.status(500).json({ success: false, error: 'خطأ' }); }
    });
    app.post('/api/auth/reset-password', async (req, res) => {
        try {
            const { email, token, newPassword } = req.body;
            if (!email || !token || !newPassword)
                return res.status(400).json({ success: false, error: 'جميع الحقول مطلوبة' });
            if (!await verifyResetToken(email, token))
                return res.status(400).json({ success: false, error: 'رابط غير صالح أو منتهي' });
            if (!isStrongPassword(newPassword))
                return res.status(400).json({ success: false, error: 'كلمة المرور ضعيفة' });
            const user = await User.findOne({ email: email.toLowerCase() });
            if (!user) return res.status(404).json({ success: false, error: 'المستخدم غير موجود' });
            user.password = newPassword;
            user.tokenVersion = (user.tokenVersion || 0) + 1;
            await user.save();
            await revokeAllUserSessions(user.id);
            await consumeResetToken(token);
            res.json({ success: true, message: 'تم إعادة التعيين بنجاح' });
        } catch (e) { res.status(500).json({ success: false, error: 'خطأ' }); }
    });
        // ============================================================
    // 📝 NOTES (الملاحظات النصية) + 📄 NOTE VERBALE (الوثائق)
    // ============================================================

    // ═══════════════════════════════════════════════════════════
    // 📝 الملاحظات النصية — TEXT NOTES (الموجودة + فلترة)
    // ═══════════════════════════════════════════════════════════

    app.get('/api/notes', authenticateAccessToken, async (req, res) => {
        try {
            if (!Note) return res.json([]);
            // ✅ فلترة: الملاحظات النصية فقط (استثناء الوثائق)
            const notes = await Note.find({ noteType: 'text' })
                .sort({ createdAt: -1 })
                .limit(500)
                .lean();
            res.json(notes.map(n => ({
                id: n._id.toString(),
                title: n.title,
                content: n.content,
                type: n.type,
                number: n.number,
                status: n.status,
                weekNumber: n.weekNumber,
                year: n.year,
                createdByName: n.createdByName || 'مستخدم',
                createdAt: n.createdAt,
                updatedAt: n.updatedAt
            })));
        } catch (e) {
            res.status(500).json({ success: false, error: 'فشل التحميل' });
        }
    });

    // ═══════════════════════════════════════════════════════════
    // 📄 NOTE VERBALE — الوثائق (جديد) — يجب أن يكون قبل /api/notes/:id
    // ═══════════════════════════════════════════════════════════

    // 🟢 GET /api/notes/current — الوثيقة الحالية
    app.get('/api/notes/current', authenticateAccessToken, async (req, res) => {
        try {
            if (!Note) return res.json({ success: true, hasCurrent: false, note: null });

            const current = await Note.getCurrent();

            if (!current) {
                return res.json({ success: true, hasCurrent: false, note: null });
            }

            res.json({
                success: true,
                hasCurrent: true,
                note: {
                    id: current._id.toString(),
                    _id: current._id.toString(),
                    title: current.title,
                    description: current.description || '',
                    weekNumber: current.weekNumber || null,
                    year: current.year || null,
                    weekOf: current.weekOf || null,
                    file: {
                        url: current.uploadedFile?.url || '',
                        originalName: current.uploadedFile?.originalName || '',
                        filename: current.uploadedFile?.filename || '',
                        size: current.uploadedFile?.size || 0,
                        sizeFormatted: current.fileSizeFormatted || '0 B',
                        mimetype: current.uploadedFile?.mimetype || '',
                        uploadedAt: current.uploadedFile?.uploadedAt || null
                    },
                    uploadedBy: current.uploadedBy || null,
                    createdByName: current.createdByName || 'مستخدم',
                    createdAt: current.createdAt,
                    publishedAt: current.publishedAt,
                    views: current.views || 0
                }
            });
        } catch (e) {
            console.error('❌ GET /api/notes/current:', e.message);
            res.status(500).json({ success: false, error: 'فشل التحميل' });
        }
    });

    // 📚 GET /api/notes/archive — الأرشيف
    app.get('/api/notes/archive', authenticateAccessToken, async (req, res) => {
        try {
            if (!Note) return res.json({ success: true, count: 0, notes: [], stats: {}, uploaders: [], years: [] });

            const limit = Math.min(parseInt(req.query.limit) || 100, 500);
            const skip = Math.max(parseInt(req.query.skip) || 0, 0);
            const year = req.query.year ? parseInt(req.query.year) : null;
            const uploadedBy = req.query.uploadedBy || null;

            const [items, stats, uploaders, years] = await Promise.all([
                Note.getArchive({ limit, skip, year, uploadedBy }),
                Note.getArchiveStats(),
                Note.getUploaders(),
                Note.getAvailableYears()
            ]);

            res.json({
                success: true,
                count: items.length,
                notes: items.map(n => ({
                    id: n._id.toString(),
                    _id: n._id.toString(),
                    title: n.title,
                    description: n.description || '',
                    weekNumber: n.weekNumber || null,
                    year: n.year || null,
                    weekOf: n.weekOf || null,
                    file: {
                        url: n.uploadedFile?.url || '',
                        originalName: n.uploadedFile?.originalName || '',
                        filename: n.uploadedFile?.filename || '',
                        size: n.uploadedFile?.size || 0,
                        sizeFormatted: n.fileSizeFormatter || '0 B',
                        mimetype: n.uploadedFile?.mimetype || '',
                        uploadedAt: n.uploadedFile?.uploadedAt || null
                    },
                    uploadedBy: n.uploadedBy || null,
                    createdByName: n.createdByName || 'مستخدم',
                    createdAt: n.createdAt,
                    archivedAt: n.archivedAt,
                    views: n.views || 0
                })),
                stats: stats,
                uploaders: uploaders,
                years: years
            });
        } catch (e) {
            console.error('❌ GET /api/notes/archive:', e.message);
            res.status(500).json({ success: false, error: 'فشل التحميل' });
        }
    });

    // 📤 POST /api/notes/upload — رفع وثيقة جديدة
    app.post('/api/notes/upload',
        authenticateAccessToken,
        csrfProtection,
        async (req, res) => {
            try {
                // ✅ التحقق من الصلاحية
                const role = normalizeRole(req.user.role);
                if (role === 'viewer') {
                    return res.status(403).json({ success: false, error: 'ليس لديك صلاحية الرفع' });
                }

                if (!Note) return res.status(500).json({ success: false, error: 'النموذج غير متاح' });

                // ✅ تحميل Multer
                let uploadNoteFiles;
                try {
                    uploadNoteFiles = require('./middleware/uploadNoteFiles');
                } catch (err) {
                    console.error('❌ uploadNoteFiles missing:', err.message);
                    return res.status(500).json({
                        success: false,
                        error: 'نظام رفع الملفات غير مُفعّل على الخادم'
                    });
                }

                // ✅ Cloudinary
                let cloudinaryNote;
                try {
                    cloudinaryNote = require('cloudinary').v2;
                } catch (err) {
                    return res.status(500).json({ success: false, error: 'Cloudinary غير متاح' });
                }

                // ✅ تنفيذ Multer يدوياً لالتقاط الأخطاء
                uploadNoteFiles.array('files', 5)(req, res, async (err) => {
                    if (err) {
                        console.error('❌ Multer error:', err.message);
                        return res.status(400).json({
                            success: false,
                            error: err.message || 'فشل رفع الملف'
                        });
                    }

                    try {
                        // ✅ التحقق من الملفات
                        if (!req.files || req.files.length === 0) {
                            return res.status(400).json({
                                success: false,
                                error: 'لم يتم رفع أي ملف'
                            });
                        }

                        // ✅ التحقق من العنوان
                        const title = validateString(req.body.title, { required: true, max: 200 });
                        if (!title) {
                            return res.status(400).json({
                                success: false,
                                error: 'عنوان الوثيقة مطلوب'
                            });
                        }

                        const description = validateString(req.body.description, { max: 1000 }) || '';

                        // ✅ الملف الرئيسي = أول ملف
                        const mainFile = req.files[0];

                        // ✅ رفع الملف الرئيسي
                        function uploadToCloudinary(file) {
                            return new Promise((resolve, reject) => {
                                let resourceType = 'raw';
                                if (file.mimetype && file.mimetype.startsWith('image/')) {
                                    resourceType = 'image';
                                }

                                const options = {
                                    folder: 'marine/note-verbale',
                                    resource_type: resourceType,
                                    use_filename: true,
                                    unique_filename: true
                                };

                                if (resourceType === 'image') {
                                    options.transformation = [
                                        { width: 2000, height: 2000, crop: 'limit' },
                                        { quality: 'auto:good' }
                                    ];
                                }

                                const stream = cloudinaryNote.uploader.upload_stream(
                                    options,
                                    (error, result) => {
                                        if (error) return reject(error);
                                        resolve(result);
                                    }
                                );
                                stream.end(file.buffer);
                            });
                        }

                        let cloudResult;
                        try {
                            cloudResult = await uploadToCloudinary(mainFile);
                        } catch (uploadErr) {
                            console.error('❌ Cloudinary:', uploadErr.message);
                            return res.status(500).json({
                                success: false,
                                error: 'فشل رفع الملف: ' + uploadErr.message
                            });
                        }

                        // ✅ رفع الملفات الإضافية
                        const extraAttachments = [];
                        for (let i = 1; i < req.files.length; i++) {
                            try {
                                const result = await uploadToCloudinary(req.files[i]);
                                extraAttachments.push({
                                    name: req.files[i].originalname,
                                    url: result.secure_url,
                                    type: req.files[i].mimetype,
                                    size: result.bytes || req.files[i].size
                                });
                            } catch (e) {
                                console.warn('⚠️ Extra file failed:', e.message);
                            }
                        }

                        // ✅ createdBy
                        let createdById;
                        try {
                            createdById = mongoose.Types.ObjectId.isValid(req.user._id)
                                ? req.user._id
                                : new mongoose.Types.ObjectId();
                        } catch (e) {
                            createdById = new mongoose.Types.ObjectId();
                        }

                        // ✅ إنشاء الوثيقة
                        const newNote = await Note.create({
                            noteType: 'document',
                            title: title,
                            description: description,
                            content: description || title,
                            type: 'دورية',
                            status: 'منشورة',
                            isCurrent: true,
                            publishedAt: new Date(),
                            weekOf: new Date(),
                            uploadedFile: {
                                filename: cloudResult.public_id,
                                originalName: mainFile.originalname,
                                url: cloudResult.secure_url,
                                cloudinaryId: cloudResult.public_id,
                                size: cloudResult.bytes || mainFile.size,
                                mimetype: mainFile.mimetype,
                                uploadedAt: new Date()
                            },
                            uploadedBy: {
                                id: req.user.id,
                                name: req.user.name || req.user.username,
                                username: req.user.username,
                                role: role,
                                uploadedAt: new Date()
                            },
                            attachments: extraAttachments,
                            createdBy: createdById,
                            createdByName: req.user.name || req.user.username
                        });

                        // ✅ أرشفة الوثيقة السابقة
                        try {
                            await Note.updateMany(
                                {
                                    _id: { $ne: newNote._id },
                                    noteType: 'document',
                                    isCurrent: true
                                },
                                {
                                    $set: {
                                        isCurrent: false,
                                        status: 'مؤرشفة',
                                        archivedAt: new Date(),
                                        archiveReason: 'استُبدلت بوثيقة أحدث'
                                    }
                                }
                            );
                        } catch (archiveErr) {
                            console.warn('⚠️ Archive previous failed:', archiveErr.message);
                        }

                        // ✅ تسجيل
                        await addSystemLog({
                            userId: req.user.id,
                            userName: req.user.name,
                            action: 'upload',
                            resource: 'note-verbale',
                            resourceId: newNote._id.toString(),
                            resourceName: title,
                            status: 'success',
                            ip: req.ip,
                            requestId: req.requestId,
                            details: {
                                fileName: mainFile.originalname,
                                fileSize: mainFile.size,
                                fileType: mainFile.mimetype
                            }
                        });

                        // ✅ إشعار
                        try {
                            await notify({
                                type: 'success',
                                category: 'system',
                                title: '📄 Note Verbale جديدة',
                                message: 'تم رفع "' + title + '" بواسطة ' + (req.user.name || req.user.username),
                                link: '/pages/notes.html',
                                icon: 'file-upload',
                                actorName: req.user.name || req.user.username,
                                metadata: {
                                    noteId: newNote._id.toString(),
                                    fileName: mainFile.originalname
                                }
                            });
                        } catch (notifErr) {
                            console.warn('⚠️ Notify failed:', notifErr.message);
                        }

                        console.log('✅ [NOTE VERBALE] Uploaded: "' + title + '" by ' + req.user.username);

                        res.status(201).json({
                            success: true,
                            message: 'تم رفع الوثيقة بنجاح',
                            note: {
                                id: newNote._id.toString(),
                                title: newNote.title,
                                description: newNote.description,
                                weekNumber: newNote.weekNumber,
                                year: newNote.year,
                                file: {
                                    url: cloudResult.secure_url,
                                    originalName: mainFile.originalname,
                                    size: cloudResult.bytes || mainFile.size,
                                    sizeFormatted: newNote.fileSizeFormatted,
                                    mimetype: mainFile.mimetype
                                },
                                uploadedBy: newNote.uploadedBy,
                                createdAt: newNote.createdAt
                            }
                        });

                    } catch (e) {
                        console.error('❌ [NOTE VERBALE] upload:', e.message);
                        res.status(500).json({
                            success: false,
                            error: 'فشل رفع الوثيقة: ' + e.message
                        });
                    }
                });

            } catch (e) {
                console.error('❌ [NOTE VERBALE] upload route:', e.message);
                res.status(500).json({ success: false, error: 'فشل رفع الوثيقة' });
            }
        }
    );

    // 📥 GET /api/notes/verbale/:id/download — تحميل مباشر
    app.get('/api/notes/verbale/:id/download', authenticateAccessToken, async (req, res) => {
        try {
            if (!Note) return res.status(404).json({ success: false, error: 'غير متاح' });
            const q = buildIdQuery(req.params.id);
            if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });

            const note = await Note.findOne(q);
            if (!note || note.noteType !== 'document' || !note.uploadedFile?.url) {
                return res.status(404).json({ success: false, error: 'الملف غير موجود' });
            }

            try { await note.incrementViews(); } catch (e) {}

            const url = note.uploadedFile.url;
            const separator = url.includes('?') ? '&' : '?';
            const downloadUrl = url + separator + 'fl_attachment=' +
                encodeURIComponent(note.uploadedFile.originalName || 'document');

            res.redirect(downloadUrl);
        } catch (e) {
            console.error('❌ [NOTE VERBALE] download:', e.message);
            res.status(500).json({ success: false, error: 'فشل التحميل' });
        }
    });

    // ⭐ PUT /api/notes/verbale/:id/set-current — تعيين كوثيقة حالية
    app.put('/api/notes/verbale/:id/set-current',
        authenticateAccessToken,
        csrfProtection,
        async (req, res) => {
            try {
                const role = normalizeRole(req.user.role);
                if (role !== 'admin' && role !== 'manager') {
                    return res.status(403).json({ success: false, error: 'للمسؤول فقط' });
                }

                if (!Note) return res.status(500).json({ success: false, error: 'غير متاح' });

                const q = buildIdQuery(req.params.id);
                if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });

                const note = await Note.findOne(q);
                if (!note || note.noteType !== 'document') {
                    return res.status(404).json({ success: false, error: 'الوثيقة غير موجودة' });
                }

                await note.promoteToCurrent();

                await addSystemLog({
                    userId: req.user.id,
                    userName: req.user.name,
                    action: 'update',
                    resource: 'note-verbale',
                    resourceId: note._id.toString(),
                    resourceName: note.title,
                    status: 'success',
                    ip: req.ip,
                    requestId: req.requestId,
                    details: { action: 'set-current' }
                });

                res.json({
                    success: true,
                    message: 'تم تعيين الوثيقة كحالية',
                    note: { id: note._id.toString(), isCurrent: true }
                });
            } catch (e) {
                console.error('❌ [NOTE VERBALE] set-current:', e.message);
                res.status(500).json({ success: false, error: 'فشل التعيين' });
            }
        }
    );

    // 🗑️ DELETE /api/notes/verbale/:id — حذف وثيقة (admin/manager)
    app.delete('/api/notes/verbale/:id',
        authenticateAccessToken,
        csrfProtection,
        async (req, res) => {
            try {
                const role = normalizeRole(req.user.role);
                if (role !== 'admin' && role !== 'manager') {
                    return res.status(403).json({ success: false, error: 'للمسؤول فقط' });
                }

                if (!Note) return res.status(500).json({ success: false, error: 'غير متاح' });

                const q = buildIdQuery(req.params.id);
                if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });

                const note = await Note.findOne(q);
                if (!note || note.noteType !== 'document') {
                    return res.status(404).json({ success: false, error: 'الوثيقة غير موجودة' });
                }

                // ✅ حذف الملف من Cloudinary
                if (note.uploadedFile && note.uploadedFile.cloudinaryId) {
                    try {
                        const cloudinaryNote = require('cloudinary').v2;
                        await cloudinaryNote.uploader.destroy(
                            note.uploadedFile.cloudinaryId,
                            { resource_type: 'auto', invalidate: true }
                        );
                    } catch (cErr) {
                        console.warn('⚠️ Cloudinary delete failed:', cErr.message);
                    }
                }

                const title = note.title;
                const noteId = note._id.toString();
                const wasCurrent = note.isCurrent;

                await Note.deleteOne({ _id: note._id });

                // ✅ إذا كانت الحالية، رقّي أحدث أرشيف
                if (wasCurrent) {
                    try {
                        const nextCurrent = await Note.findOne({
                            noteType: 'document',
                            status: { $ne: 'مسودة' }
                        }).sort({ createdAt: -1 });

                        if (nextCurrent) {
                            nextCurrent.isCurrent = true;
                            nextCurrent.status = 'منشورة';
                            await nextCurrent.save();
                            console.log('✅ Promoted next archive as current');
                        }
                    } catch (promErr) {
                        console.warn('⚠️ Promote next failed:', promErr.message);
                    }
                }

                await addSystemLog({
                    userId: req.user.id,
                    userName: req.user.name,
                    action: 'delete',
                    resource: 'note-verbale',
                    resourceId: noteId,
                    resourceName: title,
                    status: 'success',
                    ip: req.ip,
                    requestId: req.requestId
                });

                res.json({ success: true, message: 'تم حذف الوثيقة بنجاح' });
            } catch (e) {
                console.error('❌ [NOTE VERBALE] delete:', e.message);
                res.status(500).json({ success: false, error: 'فشل الحذف' });
            }
        }
    );

    // 📊 GET /api/notes/verbale/stats — إحصائيات
    app.get('/api/notes/verbale/stats', authenticateAccessToken, async (req, res) => {
        try {
            if (!Note) return res.json({ success: true, stats: {} });

            const stats = await Note.getArchiveStats();
            const uploaders = await Note.getUploaders();
            const current = await Note.getCurrent();

            res.json({
                success: true,
                stats: {
                    total: stats.total || 0,
                    current: stats.current || 0,
                    thisYear: stats.thisYear || 0,
                    thisMonth: stats.thisMonth || 0,
                    hasCurrent: !!current,
                    topUploaders: uploaders.slice(0, 5).map(u => ({
                        name: u.name || u.username,
                        count: u.count
                    }))
                }
            });
        } catch (e) {
            console.error('❌ [NOTE VERBALE] stats:', e.message);
            res.status(500).json({ success: false, error: 'فشل' });
        }
    });

    // ═══════════════════════════════════════════════════════════
    // 📝 NOTES/:id و CRUD (Text Notes فقط)
    // ═══════════════════════════════════════════════════════════

    app.get('/api/notes/:id', authenticateAccessToken, async (req, res) => {
        try {
            if (!Note) return res.status(404).json({ success: false, error: 'غير متاح' });
            const q = buildIdQuery(req.params.id);
            if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });
            const note = await Note.findOne(q);
            if (!note) return res.status(404).json({ success: false, error: 'غير موجودة' });
            note.views = (note.views || 0) + 1;
            await note.save();
            res.json({
                success: true,
                note: {
                    id: note._id.toString(),
                    title: note.title,
                    content: note.content,
                    type: note.type,
                    number: note.number,
                    status: note.status,
                    noteType: note.noteType || 'text',
                    createdByName: note.createdByName,
                    createdAt: note.createdAt,
                    views: note.views
                }
            });
        } catch (e) {
            res.status(500).json({ success: false, error: 'فشل' });
        }
    });

    app.post('/api/notes', authenticateAccessToken, csrfProtection, async (req, res) => {
        try {
            if (!Note) return res.status(500).json({ success: false, error: 'غير متاح' });

            const title = validateString(req.body.title, { required: true, max: 200 });
            const content = validateString(req.body.content, { required: true, max: 5000 });
            if (!title) return res.status(400).json({ success: false, error: 'العنوان مطلوب' });
            if (!content) return res.status(400).json({ success: false, error: 'المحتوى مطلوب' });

            const { date, priority, type, weekNumber } = req.body;
            let nt = type || 'عام';
            if (priority === 'عاجل') nt = 'عاجلة';
            else if (priority === 'مهم') nt = 'مهمة';

            let wn = weekNumber;
            if (!wn) {
                try {
                    const d = date ? new Date(date) : new Date();
                    const s = new Date(d.getFullYear(), 0, 1);
                    const diff = Math.floor((d - s) / 86400000);
                    wn = Math.ceil((diff + s.getDay() + 1) / 7);
                    wn = Math.max(1, Math.min(53, wn));
                } catch (e) {
                    wn = 1;
                }
            }

            let cid;
            try {
                cid = mongoose.Types.ObjectId.isValid(req.user._id)
                    ? req.user._id
                    : new mongoose.Types.ObjectId();
            } catch (e) {
                cid = new mongoose.Types.ObjectId();
            }

            const note = await Note.create({
                noteType: 'text',
                title,
                content,
                type: nt,
                weekNumber: wn,
                year: new Date().getFullYear(),
                status: 'مسودة',
                createdBy: cid,
                createdByName: req.user.name || req.user.username
            });

            await addSystemLog({
                userId: req.user.id,
                userName: req.user.name,
                action: 'create',
                resource: 'note',
                resourceId: note._id.toString(),
                resourceName: note.title,
                status: 'success',
                ip: req.ip,
                requestId: req.requestId
            });

            await notify({
                type: 'success',
                category: 'system',
                title: 'ملاحظة جديدة',
                message: 'تم إضافة "' + note.title + '"',
                link: '/pages/notes.html',
                icon: 'sticky-note',
                actorName: req.user.name || req.user.username
            });

            res.status(201).json({
                success: true,
                message: 'تمت الإضافة',
                note: {
                    id: note._id.toString(),
                    title: note.title,
                    content: note.content,
                    type: note.type,
                    status: note.status,
                    createdByName: note.createdByName,
                    createdAt: note.createdAt
                }
            });
        } catch (e) {
            res.status(500).json({ success: false, error: 'فشل', details: e.message });
        }
    });

    app.put('/api/notes/:id', authenticateAccessToken, csrfProtection, async (req, res) => {
        try {
            if (!Note) return res.status(500).json({ success: false, error: 'غير متاح' });
            const q = buildIdQuery(req.params.id);
            if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });
            const note = await Note.findOne(q);
            if (!note) return res.status(404).json({ success: false, error: 'غير موجودة' });

            const { title, content, priority, type } = req.body;
            if (title !== undefined) {
                const t = validateString(title, { required: true, max: 200 });
                if (!t) return res.status(400).json({ success: false, error: 'عنوان غير صالح' });
                note.title = t;
            }
            if (content !== undefined) {
                const c = validateString(content, { required: true, max: 5000 });
                if (!c) return res.status(400).json({ success: false, error: 'محتوى غير صالح' });
                note.content = c;
            }
            if (type !== undefined) note.type = type;
            else if (priority !== undefined) {
                note.type = priority === 'عاجل' ? 'عاجلة' : (priority === 'مهم' ? 'مهمة' : 'عام');
            }
            await note.save();

            await addSystemLog({
                userId: req.user.id,
                userName: req.user.name,
                action: 'update',
                resource: 'note',
                resourceId: note._id.toString(),
                resourceName: note.title,
                status: 'success',
                ip: req.ip,
                requestId: req.requestId
            });

            await notify({
                type: 'info',
                category: 'system',
                title: 'تعديل ملاحظة',
                message: 'تم تعديل "' + note.title + '"',
                link: '/pages/notes.html',
                icon: 'edit',
                actorName: req.user.name || req.user.username
            });

            res.json({
                success: true,
                message: 'تم التحديث',
                note: {
                    id: note._id.toString(),
                    title: note.title,
                    content: note.content,
                    type: note.type,
                    status: note.status,
                    createdAt: note.createdAt
                }
            });
        } catch (e) {
            res.status(500).json({ success: false, error: 'فشل', details: e.message });
        }
    });

    app.delete('/api/notes/:id', authenticateAccessToken, csrfProtection, async (req, res) => {
        try {
            if (!Note) return res.status(500).json({ success: false, error: 'غير متاح' });
            const q = buildIdQuery(req.params.id);
            if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });
            const note = await Note.findOne(q);
            if (!note) return res.status(404).json({ success: false, error: 'غير موجودة' });

            // ⚠️ حماية: لا تحذف الوثائق من هذا المسار
            if (note.noteType === 'document') {
                return res.status(400).json({
                    success: false,
                    error: 'استخدم /api/notes/verbale/:id لحذف الوثائق'
                });
            }

            const title = note.title;
            const nid = note._id.toString();
            await Note.deleteOne({ _id: note._id });

            await addSystemLog({
                userId: req.user.id,
                userName: req.user.name,
                action: 'delete',
                resource: 'note',
                resourceId: nid,
                resourceName: title,
                status: 'success',
                ip: req.ip,
                requestId: req.requestId
            });

            await notify({
                type: 'warning',
                category: 'system',
                title: 'حذف ملاحظة',
                message: 'تم حذف "' + title + '"',
                link: '/pages/notes.html',
                icon: 'trash',
                actorName: req.user.name || req.user.username
            });

            res.json({ success: true, message: 'تم الحذف' });
        } catch (e) {
            res.status(500).json({ success: false, error: 'فشل', details: e.message });
        }
    });
    // ============ NOTIFICATIONS ============
    app.get('/api/notifications', authenticateAccessToken, async (req, res) => {
        try {
            if (!Notification) return res.json({ success: true, notifications: [], unreadCount: 0, total: 0 });
            const limit = Math.min(parseInt(req.query.limit) || 20, 100);
            const uid = req.user.id;
            const items = await Notification.find({ $or: [{ userId: uid }, { userId: null }] })
                .sort({ createdAt: -1 }).limit(limit).lean();
            const unread = await Notification.countDocuments({ $or: [{ userId: uid }, { userId: null }], isRead: false });
            res.json({ success: true, notifications: items.map(n => ({
                id: n._id.toString(), type: n.type, category: n.category,
                title: n.title, message: n.message, link: n.link, icon: n.icon,
                isRead: n.isRead, actorName: n.actorName, createdAt: n.createdAt
            })), unreadCount: unread, total: items.length });
        } catch (e) { res.status(500).json({ success: false, error: 'فشل' }); }
    });
    app.get('/api/notifications/unread-count', authenticateAccessToken, async (req, res) => {
        try {
            if (!Notification) return res.json({ success: true, unreadCount: 0 });
            const c = await Notification.countDocuments({ $or: [{ userId: req.user.id }, { userId: null }], isRead: false });
            res.json({ success: true, unreadCount: c });
        } catch (e) { res.status(500).json({ success: false, error: 'فشل' }); }
    });
    app.put('/api/notifications/:id/read', authenticateAccessToken, csrfProtection, async (req, res) => {
        try {
            if (!Notification) return res.json({ success: true, updated: 0 });
            const q = buildIdQuery(req.params.id);
            if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });
            const r = await Notification.updateOne(q, { $set: { isRead: true } });
            res.json({ success: true, updated: r.modifiedCount });
        } catch (e) { res.status(500).json({ success: false, error: 'فشل' }); }
    });
    app.put('/api/notifications/read-all', authenticateAccessToken, csrfProtection, async (req, res) => {
        try {
            if (!Notification) return res.json({ success: true, updated: 0 });
            const r = await Notification.updateMany(
                { $or: [{ userId: req.user.id }, { userId: null }], isRead: false },
                { $set: { isRead: true } });
            res.json({ success: true, updated: r.modifiedCount });
        } catch (e) { res.status(500).json({ success: false, error: 'فشل' }); }
    });
    app.delete('/api/notifications/:id', authenticateAccessToken, csrfProtection, async (req, res) => {
        try {
            if (!Notification) return res.json({ success: true });
            const q = buildIdQuery(req.params.id);
            if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });
            await Notification.deleteOne(q);
            res.json({ success: true });
        } catch (e) { res.status(500).json({ success: false, error: 'فشل' }); }
    });
    app.delete('/api/notifications', authenticateAccessToken, csrfProtection, async (req, res) => {
        try {
            if (!Notification) return res.json({ success: true, deleted: 0 });
            const r = await Notification.deleteMany({ $or: [{ userId: req.user.id }, { userId: null }] });
            res.json({ success: true, deleted: r.deletedCount });
        } catch (e) { res.status(500).json({ success: false, error: 'فشل' }); }
    });

    // ============ MONITORING ============
    app.get('/api/monitoring/users', authenticateAccessToken, requirePermission('monitoring:view'), async (req, res) => {
        try {
            const users = await User.find().sort({ createdAt: -1 }).limit(500);
            const total = await User.countDocuments();
            const active = await User.countDocuments({ isActive: true });
            res.json({ success: true, users: users.map(formatUser),
                stats: { total, active, inactive: total - active } });
        } catch (e) { res.status(500).json({ success: false, error: 'فشل' }); }
    });
    app.get('/api/monitoring/sessions', authenticateAccessToken, requirePermission('monitoring:view'), async (req, res) => {
        try {
            const sessions = [];
            if (isRedisAvailable()) {
                try {
                    let cursor = 0;
                    do {
                        const r = await redisClient.scan(cursor, { MATCH: 'marine:refresh:*', COUNT: 200 });
                        cursor = Number(r.cursor) || 0;
                        for (const key of (r.keys || [])) {
                            const d = await redisClient.get(key);
                            if (!d) continue;
                            const rec = JSON.parse(d);
                            if (rec.expiresAt > Date.now()) {
                                const u = await User.findOne({ id: rec.userId });
                                sessions.push({
                                    sessionId: key.replace('marine:refresh:', '').substring(0, 12) + '...',
                                    userId: rec.userId, username: u?.username || 'unknown',
                                    name: u?.name || 'unknown', role: u?.role || 'unknown',
                                    createdAt: rec.createdAt, lastUsedAt: rec.lastUsedAt, expiresAt: rec.expiresAt
                                });
                            }
                        }
                    } while (cursor !== 0);
                } catch (e) {}
            }
            for (const [sid, rec] of refreshSessionsMemory) {
                if (rec.expiresAt > Date.now()) {
                    const u = await User.findOne({ id: rec.userId });
                    sessions.push({
                        sessionId: sid.substring(0, 12) + '...',
                        userId: rec.userId, username: u?.username || 'unknown',
                        name: u?.name || 'unknown', role: u?.role || 'unknown',
                        createdAt: rec.createdAt, lastUsedAt: rec.lastUsedAt, expiresAt: rec.expiresAt
                    });
                }
            }
            res.json({ success: true, sessions, stats: { total: sessions.length } });
        } catch (e) { res.status(500).json({ success: false, error: 'فشل' }); }
    });

    // ============ TICKETS ============
    if (!ticketRoutesModule) {
        console.log('ℹ️ Using legacy inline ticket routes (routes/ticket.js not found)');
        app.get('/api/support/tickets', authenticateAccessToken, async (req, res) => {
            try {
                let tickets;
                if (isAdminUser(req.user))
                    tickets = await Ticket.find().sort({ createdAt: -1 }).limit(200);
                else
                    tickets = await Ticket.find({ createdByName: req.user.name }).sort({ createdAt: -1 }).limit(100);
                res.json(tickets.map(t => ({
                    id: t._id.toString(), title: t.title, subject: t.title,
                    description: t.description, message: t.description,
                    category: t.category, priority: t.priority, status: t.status,
                    user: t.createdByName || 'مستخدم', username: t.createdByName || 'user',
                    userId: t.createdBy?.toString() || null,
                    assignedTo: t.assignedToName || null,
                    replies: t.replies || [], createdAt: t.createdAt,
                    closedAt: t.closedAt, resolution: t.resolution
                })));
            } catch (e) { res.status(500).json({ success: false, error: 'فشل' }); }
        });
        app.post('/api/support/tickets', authenticateAccessToken, csrfProtection, async (req, res) => {
            try {
                const subject = validateString(req.body.subject || req.body.title, { required: true, max: 200 });
                const message = validateString(req.body.message || req.body.description, { required: true, max: 5000 });
                if (!subject) return res.status(400).json({ success: false, error: 'الموضوع مطلوب' });
                if (!message) return res.status(400).json({ success: false, error: 'الرسالة مطلوبة' });
                const { priority, category } = req.body;
                const pr = ['منخفضة','متوسطة','عالية','عاجلة','منخفض','متوسط','عالي','حرج'].includes(priority) ? priority : 'متوسط';
                const ct = ['فني','لوجستي','إداري','تشغيلي','أمني','أخرى'].includes(category) ? category : 'فني';
                let cid;
                try { cid = mongoose.Types.ObjectId.isValid(req.user._id) ? req.user._id : new mongoose.Types.ObjectId(); }
                catch(e) { cid = new mongoose.Types.ObjectId(); }
                const t = await Ticket.create({
                    title: subject, description: message, category: ct, priority: pr,
                    status: 'مفتوح', createdBy: cid, createdByName: req.user.name || req.user.username
                });
                res.status(201).json({ success: true, message: 'تم الإرسال',
                    ticket: { id: t._id.toString(), title: t.title, subject: t.title,
                        description: t.description, message: t.description,
                        category: t.category, priority: t.priority, status: t.status,
                        user: t.createdByName, createdAt: t.createdAt } });
            } catch (e) { res.status(500).json({ success: false, error: 'فشل' }); }
        });
    } else {
        try {
            ticketRoutesModule(app, {
                Ticket, User, authenticateAccessToken, csrfProtection,
                randomId, addSystemLog, notify, isAdminUser,
                validateString, normalizeRole, buildIdQuery
            });
            console.log('✅ Ticket routes module registered');
        } catch (e) {
            console.error('❌ Ticket routes module error:', e.message);
        }
    }
    // ═══════════════════════════════════════════════════════════
    // ⚓ MARITIME GUIDANCE — الإرشاد البحري (v11.3.0)
    // 🔗 مرتبط بـ Migrant.js (سجل شبكات التهريب)
    // ═══════════════════════════════════════════════════════════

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

            res.json({
                success: true,
                stats: {
                    total,
                    byRisk: Object.fromEntries(byRisk.map(x => [x._id || 'غير محدد', x.count])),
                    byStatus: Object.fromEntries(byStatus.map(x => [x._id || 'غير محدد', x.count])),
                    byRole: Object.fromEntries(byRole.map(x => [x._id || 'غير محدد', x.count]))
                },
                options: {
                    regions: regions.filter(Boolean),
                    districts: districts.filter(Boolean),
                    roles: ['منظم شبكة', 'وسيط', 'ممول', 'مزور وثائق', 'أخرى'],
                    securityStatuses: ['موثوق', 'تحت المراقبة', 'حالة سراح', 'مفتش عنده', 'مطلوب أمنياً', 'محبوس', 'أخرى'],
                    riskLevels: ['منخفض', 'متوسط', 'عالي', 'حرج']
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
            if (!Migrant) return res.status(503).json({ success: false, error: 'وحدة غير مُفعّلة' });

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
                    address: m.address,
                    region: m.region,
                    district: m.district,
                    securityStatus: m.securityStatus,
                    riskLevel: m.riskLevel,
                    linkedNetworks: m.linkedNetworks || '',
                    notes: m.notes || '',
                    photoUrl: m.photoUrl || '',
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
            if (!GuidanceOperation) {
                return res.json({
                    success: true,
                    total: 0,
                    count: 0,
                    operations: [],
                    _note: 'GuidanceOperation model غير مُعرّف — أضفه إلى models/'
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
                success: true,
                total,
                count: items.length,
                operations: items.map(o => ({
                    id: o.id || o._id.toString(),
                    _id: o._id.toString(),
                    title: o.title,
                    type: o.type,
                    vesselName: o.vesselName || '',
                    personNames: o.personNames || [],
                    startDate: o.startDate,
                    endDate: o.endDate || null,
                    region: o.region || '',
                    status: o.status,
                    priority: o.priority,
                    description: o.description || '',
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
            if (!Migrant) return res.status(503).json({ success: false, error: 'غير متاح' });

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
    // 🔍 GET /api/guidance/persons/:id
    // ─────────────────────────────────────────────
    app.get('/api/guidance/persons/:id', authenticateAccessToken, async (req, res) => {
        try {
            if (!Migrant) return res.status(503).json({ success: false, error: 'غير متاح' });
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
    // ✏️ PUT /api/guidance/persons/:id
    // ─────────────────────────────────────────────
    app.put('/api/guidance/persons/:id', authenticateAccessToken, csrfProtection, async (req, res) => {
        try {
            if (!Migrant) return res.status(503).json({ success: false, error: 'غير متاح' });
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
    // 🗑️ DELETE /api/guidance/persons/:id
    // ─────────────────────────────────────────────
    app.delete('/api/guidance/persons/:id', authenticateAccessToken, csrfProtection, requireAdmin, async (req, res) => {
        try {
            if (!Migrant) return res.status(503).json({ success: false, error: 'غير متاح' });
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

    console.log('✅ Maritime guidance routes registered (linked to Migrant)');
    
        // ═══════════════════════════════════════════════════════════
    // 📸 MIGRANT FILE UPLOAD — رفع صور المهاجرين (v11.3.0)
    // ═══════════════════════════════════════════════════════════
    (function registerMigrantUploadRoutes() {
        let migrantUpload;
        try {
            migrantUpload = require('./middleware/uploadMigrantFiles');
            console.log('✅ [MIGRANT] Multer loaded');
        } catch (e) {
            console.error('❌ [MIGRANT] Multer FAILED:', e.message);
            return;
        }

        let cloudinaryMigrant;
        try {
            cloudinaryMigrant = require('cloudinary').v2;
            console.log('✅ [MIGRANT] Cloudinary SDK loaded');
        } catch (e) {
            console.error('❌ [MIGRANT] Cloudinary FAILED:', e.message);
            return;
        }

        // helper: رفع ملف إلى Cloudinary
        function uploadToCloudinary(file, folder = 'marine/migrants') {
            return new Promise((resolve, reject) => {
                const stream = cloudinaryMigrant.uploader.upload_stream(
                    {
                        folder,
                        resource_type: 'image',
                        transformation: [
                            { width: 1600, height: 1600, crop: 'limit' },
                            { quality: 'auto:good' }
                        ]
                    },
                    (error, result) => {
                        if (error) return reject(error);
                        resolve(result);
                    }
                );
                stream.end(file.buffer);
            });
        }

        // ─────────────────────────────────────────────
        // 📤 POST /api/guidance/persons/:id/upload
        //    رفع صورة / بطاقة هوية لمهاجر
        //    Body: form-data
        //      - file: image (مطلوب)
        //      - type: 'photo' | 'idCardFront' | 'idCardBack' (افتراضي: photo)
        // ─────────────────────────────────────────────
        app.post('/api/guidance/persons/:id/upload',
            authenticateAccessToken,
            csrfProtection,
            migrantUpload.single('file'),
            async (req, res) => {
                try {
                    if (typeof Migrant === 'undefined' || !Migrant) {
                        return res.status(503).json({ success: false, error: 'Migrant غير متاح' });
                    }

                    const q = buildIdQuery(req.params.id);
                    if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });

                    const m = await Migrant.findOne(q);
                    if (!m) return res.status(404).json({ success: false, error: 'الشخص غير موجود' });

                    if (!req.file) {
                        return res.status(400).json({ success: false, error: 'لم يتم رفع أي ملف' });
                    }

                    const uploadType = ['photo', 'idCardFront', 'idCardBack'].includes(req.body.type)
                        ? req.body.type : 'photo';

                    // حذف الصورة القديمة إن وجدت
                    const oldUrl = m[`${uploadType}Url`];
                    if (oldUrl && oldUrl.includes('cloudinary')) {
                        try {
                            const parts = oldUrl.split('/upload/');
                            if (parts[1]) {
                                const publicId = parts[1].replace(/^v\d+\//, '').replace(/\.[^.]+$/, '');
                                await cloudinaryMigrant.uploader.destroy(publicId);
                            }
                        } catch (e) { /* تجاهل */ }
                    }

                    // رفع جديد
                    const result = await uploadToCloudinary(req.file, `marine/migrants/${uploadType}`);

                    m[`${uploadType}Url`] = result.secure_url;
                    m.lastUpdated = new Date();
                    await m.save();

                    await addSystemLog({
                        userId: req.user.id, userName: req.user.name,
                        action: 'upload', resource: 'migrant',
                        resourceId: m._id.toString(), resourceName: `${m.firstName} ${m.lastName}`,
                        status: 'success', ip: req.ip, requestId: req.requestId,
                        details: { uploadType, size: result.bytes }
                    });

                    res.json({
                        success: true,
                        message: 'تم رفع الصورة بنجاح',
                        url: result.secure_url,
                        type: uploadType,
                        publicId: result.public_id
                    });
    // ═══════════════════════════════════════════════════════════
    // ⚓ MARITIME GUIDANCE — الإرشاد البحري (v11.3.0)
    // يستخدم ملف routes/guidance.js منفصل
    // ═══════════════════════════════════════════════════════════
    try {
        const guidanceRoutes = require('./routes/guidance');
        guidanceRoutes(app, {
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
        });
    } catch (e) {
        console.error('❌ Guidance routes module failed:', e.message);
        console.error('   Stack:', e.stack);
    }
                        // ═══════════════════════════════════════════════════════════
    // 📸 MIGRANT FILE UPLOAD — رفع صور المهاجرين (v11.3.0)
    // ═══════════════════════════════════════════════════════════
    (function registerMigrantUploadRoutes() {
        let migrantUpload;
        try {
            migrantUpload = require('./middleware/uploadMigrantFiles');
        } catch (e) {
            console.warn('⚠️ [MIGRANT] Multer not found:', e.message);
            return;
        }

        let cloudinaryMigrant;
        try {
            cloudinaryMigrant = require('cloudinary').v2;
        } catch (e) {
            console.warn('⚠️ [MIGRANT] Cloudinary not found:', e.message);
            return;
        }

        function uploadToCloudinary(file, folder = 'marine/migrants') {
            return new Promise((resolve, reject) => {
                const stream = cloudinaryMigrant.uploader.upload_stream(
                    {
                        folder,
                        resource_type: 'image',
                        transformation: [
                            { width: 1600, height: 1600, crop: 'limit' },
                            { quality: 'auto:good' }
                        ]
                    },
                    (error, result) => error ? reject(error) : resolve(result)
                );
                stream.end(file.buffer);
            });
        }

        app.post('/api/guidance/persons/:id/upload',
            authenticateAccessToken,
            csrfProtection,
            migrantUpload.single('file'),
            async (req, res) => {
                try {
                    if (typeof Migrant === 'undefined' || !Migrant) {
                        return res.status(503).json({ success: false, error: 'Migrant غير متاح' });
                    }
                    const q = buildIdQuery(req.params.id);
                    if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });
                    const m = await Migrant.findOne(q);
                    if (!m) return res.status(404).json({ success: false, error: 'غير موجود' });
                    if (!req.file) return res.status(400).json({ success: false, error: 'لا ملف' });

                    const uploadType = ['photo', 'idCardFront', 'idCardBack'].includes(req.body.type)
                        ? req.body.type : 'photo';

                    const oldUrl = m[`${uploadType}Url`];
                    if (oldUrl && oldUrl.includes('cloudinary')) {
                        try {
                            const parts = oldUrl.split('/upload/');
                            if (parts[1]) {
                                const pid = parts[1].replace(/^v\d+\//, '').replace(/\.[^.]+$/, '');
                                await cloudinaryMigrant.uploader.destroy(pid);
                            }
                        } catch (e) {}
                    }

                    const result = await uploadToCloudinary(req.file, `marine/migrants/${uploadType}`);
                    m[`${uploadType}Url`] = result.secure_url;
                    m.lastUpdated = new Date();
                    await m.save();

                    await addSystemLog({
                        userId: req.user.id, userName: req.user.name,
                        action: 'upload', resource: 'migrant',
                        resourceId: m._id.toString(),
                        resourceName: `${m.firstName} ${m.lastName}`,
                        status: 'success', ip: req.ip, requestId: req.requestId,
                        details: { uploadType, size: result.bytes }
                    });

                    res.json({
                        success: true,
                        message: 'تم رفع الصورة',
                        url: result.secure_url,
                        type: uploadType,
                        publicId: result.public_id
                    });
                } catch (e) {
                    console.error('❌ migrant upload:', e.message);
                    res.status(500).json({ success: false, error: 'فشل الرفع' });
    // ═══════════════════════════════════════════════════════════
    // ⚓ MARITIME GUIDANCE — الإرشاد البحري (v11.3.0)
    // 🔗 مرتبط بـ Migrant.js + GuidanceOperation.js
    // ═══════════════════════════════════════════════════════════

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

    console.log('✅ Maritime guidance routes registered (linked to Migrant + GuidanceOperation)');

    // ═══════════════════════════════════════════════════════════
    // 📸 MIGRANT FILE UPLOAD — رفع صور المهاجرين (v11.3.0)
    // ═══════════════════════════════════════════════════════════
    (function registerMigrantUploadRoutes() {
        let migrantUpload;
        try {
            migrantUpload = require('./middleware/uploadMigrantFiles');
        } catch (e) {
            console.warn('⚠️ [MIGRANT] Multer not found:', e.message);
            return;
        }

        let cloudinaryMigrant;
        try {
            cloudinaryMigrant = require('cloudinary').v2;
        } catch (e) {
            console.warn('⚠️ [MIGRANT] Cloudinary not found:', e.message);
            return;
        }

        function uploadToCloudinary(file, folder = 'marine/migrants') {
            return new Promise((resolve, reject) => {
                const stream = cloudinaryMigrant.uploader.upload_stream(
                    {
                        folder,
                        resource_type: 'image',
                        transformation: [
                            { width: 1600, height: 1600, crop: 'limit' },
                            { quality: 'auto:good' }
                        ]
                    },
                    (error, result) => error ? reject(error) : resolve(result)
                );
                stream.end(file.buffer);
            });
        }

        app.post('/api/guidance/persons/:id/upload',
            authenticateAccessToken,
            csrfProtection,
            migrantUpload.single('file'),
            async (req, res) => {
                try {
                    if (typeof Migrant === 'undefined' || !Migrant) {
                        return res.status(503).json({ success: false, error: 'Migrant غير متاح' });
                    }
                    const q = buildIdQuery(req.params.id);
                    if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });
                    const m = await Migrant.findOne(q);
                    if (!m) return res.status(404).json({ success: false, error: 'غير موجود' });
                    if (!req.file) return res.status(400).json({ success: false, error: 'لا ملف' });

                    const uploadType = ['photo', 'idCardFront', 'idCardBack'].includes(req.body.type)
                        ? req.body.type : 'photo';

                    const oldUrl = m[`${uploadType}Url`];
                    if (oldUrl && oldUrl.includes('cloudinary')) {
                        try {
                            const parts = oldUrl.split('/upload/');
                            if (parts[1]) {
                                const pid = parts[1].replace(/^v\d+\//, '').replace(/\.[^.]+$/, '');
                                await cloudinaryMigrant.uploader.destroy(pid);
                            }
                        } catch (e) {}
                    }

                    const result = await uploadToCloudinary(req.file, `marine/migrants/${uploadType}`);
                    m[`${uploadType}Url`] = result.secure_url;
                    m.lastUpdated = new Date();
                    await m.save();

                    await addSystemLog({
                        userId: req.user.id, userName: req.user.name,
                        action: 'upload', resource: 'migrant',
                        resourceId: m._id.toString(),
                        resourceName: `${m.firstName} ${m.lastName}`,
                        status: 'success', ip: req.ip, requestId: req.requestId,
                        details: { uploadType, size: result.bytes }
                    });

                    res.json({
                        success: true,
                        message: 'تم رفع الصورة',
                        url: result.secure_url,
                        type: uploadType,
                        publicId: result.public_id
                    });
                } catch (e) {
                    console.error('❌ migrant upload:', e.message);
                    res.status(500).json({ success: false, error: 'فشل الرفع' });
                }
            }
        );

        app.delete('/api/guidance/persons/:id/photo',
            authenticateAccessToken,
            csrfProtection,
            async (req, res) => {
                try {
                    if (typeof Migrant === 'undefined' || !Migrant) {
                        return res.status(503).json({ success: false, error: 'Migrant غير متاح' });
                    }
                    const q = buildIdQuery(req.params.id);
                    if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });
                    const m = await Migrant.findOne(q);
                    if (!m) return res.status(404).json({ success: false, error: 'غير موجود' });

                    const uploadType = ['photo', 'idCardFront', 'idCardBack'].includes(req.query.type)
                        ? req.query.type : 'photo';
                    const url = m[`${uploadType}Url`];
                    if (!url) return res.status(404).json({ success: false, error: 'لا صورة' });

                    if (url.includes('cloudinary')) {
                        try {
                            const parts = url.split('/upload/');
                            if (parts[1]) {
                                const pid = parts[1].replace(/^v\d+\//, '').replace(/\.[^.]+$/, '');
                                await cloudinaryMigrant.uploader.destroy(pid);
                            }
                        } catch (e) {}
                    }

                    m[`${uploadType}Url`] = '';
                    m.lastUpdated = new Date();
                    await m.save();
                    res.json({ success: true, message: 'تم الحذف' });
                } catch (e) {
                    console.error('❌ migrant delete:', e.message);
                    res.status(500).json({ success: false, error: 'فشل' });
                }
            }
        );

        console.log('✅ [MIGRANT] Upload routes registered');
    })();

    // ============ 🚢 VESSEL IMAGE UPLOAD (v11.2.0 — جديد) ============
    (function registerVesselImageRoutes() {
        console.log('🚢 [VESSELS] Registering image routes...');

        let vesselUpload;
        try {
            vesselUpload = require('./middleware/uploadVesselImages');
            console.log('✅ [VESSELS] Multer loaded');
        } catch (e) {
            console.error('❌ [VESSELS] Multer FAILED:', e.message);
            return;
        }

        let vesselCloudinary;
        try {
            vesselCloudinary = require('cloudinary').v2;
            console.log('✅ [VESSELS] Cloudinary SDK loaded');
        } catch (e) {
            console.error('❌ [VESSELS] Cloudinary FAILED:', e.message);
            return;
        }

        const VESSEL_MAX_IMAGES = 10;

        function uploadToCloudinary(file) {
            return new Promise((resolve, reject) => {
                const stream = vesselCloudinary.uploader.upload_stream(
                    {
                        folder: 'marine/vessels',
                        resource_type: 'image',
                        transformation: [
                            { width: 1600, height: 1600, crop: 'limit' },
                            { quality: 'auto:good' }
                        ]
                    },
                    (error, result) => {
                        if (error) return reject(error);
                        resolve(result);
                    }
                );
                stream.end(file.buffer);
            });
        }

        app.post('/api/vessels/:id/images',
            authenticateAccessToken,
            csrfProtection,
            vesselUpload.array('images', VESSEL_MAX_IMAGES),
            async (req, res) => {
                try {
                    const q = buildIdQuery(req.params.id);
                    if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });

                    const v = await Vessel.findOne(q);
                    if (!v) return res.status(404).json({ success: false, error: 'المركب غير موجود' });

                    if (!req.files || req.files.length === 0) {
                        return res.status(400).json({ success: false, error: 'لم يتم رفع أي صورة' });
                    }

                    const remaining = VESSEL_MAX_IMAGES - (v.images ? v.images.length : 0);
                    if (remaining <= 0) {
                        return res.status(400).json({ success: false, error: 'الحد الأقصى ' + VESSEL_MAX_IMAGES + ' صور' });
                    }

                    const filesToAdd = req.files.slice(0, remaining);
                    const source = req.body.source === 'camera' ? 'camera' : 'upload';

                    const uploadedImages = [];
                    for (let i = 0; i < filesToAdd.length; i++) {
                        const file = filesToAdd[i];
                        const result = await uploadToCloudinary(file);
                        uploadedImages.push({
                            filename: result.public_id,
                            originalName: file.originalname,
                            url: result.secure_url,
                            size: result.bytes || file.size,
                            mimetype: file.mimetype,
                            caption: '',
                            isPrimary: (!v.images || v.images.length === 0) && i === 0,
                            source: source,
                            uploadedAt: new Date(),
                            uploadedBy: req.user.name || req.user.username || 'system'
                        });
                    }

                    v.images.push(...uploadedImages);
                    await v.save();

                    console.log('✅ [VESSELS] Uploaded ' + uploadedImages.length + ' image(s) to "' + v.name + '"');

                    res.json({
                        success: true,
                        message: 'تم رفع ' + uploadedImages.length + ' صورة',
                        images: v.images,
                        vessel: formatVessel(v)
                    });
                } catch (e) {
                    console.error('❌ [VESSELS] upload error:', e.message);
                    res.status(500).json({ success: false, error: 'خطأ: ' + e.message });
                }
            }
        );

        app.delete('/api/vessels/:id/images/:imageId',
            authenticateAccessToken,
            csrfProtection,
            async (req, res) => {
                try {
                    const q = buildIdQuery(req.params.id);
                    if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });

                    const v = await Vessel.findOne(q);
                    if (!v) return res.status(404).json({ success: false, error: 'المركب غير موجود' });

                    const img = v.images.id(req.params.imageId);
                    if (!img) return res.status(404).json({ success: false, error: 'الصورة غير موجودة' });

                    if (img.filename) {
                        try { await vesselCloudinary.uploader.destroy(img.filename); } catch (e) {}
                    }

                    v.removeImage(req.params.imageId);
                    await v.save();

                    res.json({ success: true, message: 'تم حذف الصورة', images: v.images });
                } catch (e) {
                    console.error('❌ [VESSELS] delete error:', e.message);
                    res.status(500).json({ success: false, error: 'خطأ' });
                }
            }
        );

        app.patch('/api/vessels/:id/images/:imageId/primary',
            authenticateAccessToken,
            csrfProtection,
            async (req, res) => {
                try {
                    const q = buildIdQuery(req.params.id);
                    if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });

                    const v = await Vessel.findOne(q);
                    if (!v) return res.status(404).json({ success: false, error: 'المركب غير موجود' });

                    const img = v.images.id(req.params.imageId);
                    if (!img) return res.status(404).json({ success: false, error: 'الصورة غير موجودة' });

                    v.setPrimaryImage(req.params.imageId);
                    await v.save();

                    res.json({ success: true, message: 'تم تعيين الصورة الرئيسية', images: v.images });
                } catch (e) {
                    console.error('❌ [VESSELS] primary error:', e.message);
                    res.status(500).json({ success: false, error: 'خطأ' });
                }
            }
        );

        console.log('✅ [VESSELS] Image routes registered successfully');
        console.log('   📌 POST   /api/vessels/:id/images (Cloudinary)');
        console.log('   📌 DELETE /api/vessels/:id/images/:imageId');
        console.log('   📌 PATCH  /api/vessels/:id/images/:imageId/primary');
    })();

     // ============ VESSELS ============
    app.get('/api/vessels', authenticateAccessToken, requirePermission('vessels:read'), async (req, res) => {
        try {
            const includeDisposed = req.query.includeDisposed === 'true';
            
            // 1. الفلتر الأساسي
            let filter = includeDisposed ? {} : { status: { $ne: 'طرح' } };

            // 2. 🔒 تطبيق حماية الأقاليم (Row-Level Security)
            const userRole = normalizeRole(req.user.role);
            const isAdminOrManager = ['admin', 'manager'].includes(userRole);
            
            // إذا لم يكن المستخدم أدمن أو مدير، أضف شرط الإقليم
            if (!isAdminOrManager && req.user.region) {
                filter.region = req.user.region;
                console.log(`🔒 Filtering vessels for user ${req.user.username} (region: ${req.user.region})`);
            }

            const vessels = await Vessel.find(filter).sort({ createdAt: -1 }).limit(500);
            res.json(vessels.map(formatVessel));
        } catch (e) { res.status(500).json({ success: false, error: 'فشل' }); }
    });

    app.get('/api/vessels/disposed',
        authenticateAccessToken,
        requirePermission('vessels:read'),
        async (req, res) => {
        try {
            const limit = Math.min(parseInt(req.query.limit) || 500, 1000);
            
            // 1. الفلتر الأساسي (المطروحة فقط)
            let filter = { status: 'طرح' };

            // 2. 🔒 تطبيق حماية الأقاليم (Row-Level Security)
            const userRole = normalizeRole(req.user.role);
            const isAdminOrManager = ['admin', 'manager'].includes(userRole);
            
            if (!isAdminOrManager && req.user.region) {
                filter.region = req.user.region;
                console.log(`🔒 Filtering disposed vessels for user ${req.user.username} (region: ${req.user.region})`);
            }

            const disposed = await Vessel.find(filter)
                .sort({ disposalDate: -1, updatedAt: -1 })
                .limit(limit);
            res.json({ success: true, count: disposed.length, vessels: disposed.map(formatVessel) });
        } catch (e) {
            console.error('❌ GET /api/vessels/disposed:', e.message);
            res.status(500).json({ success: false, error: 'فشل التحميل' });
        }
    });

    app.post('/api/vessels/:id/restore',
        authenticateAccessToken,
        csrfProtection,
        async (req, res) => {
        try {
            if (normalizeRole(req.user.role) !== 'admin') {
                return res.status(403).json({ success: false, error: 'للمسؤول فقط' });
            }

            const q = buildIdQuery(req.params.id);
            if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });

            const vessel = await Vessel.findOne(q);
            if (!vessel) return res.status(404).json({ success: false, error: 'غير موجود' });

            if (vessel.status !== 'طرح') {
                return res.status(400).json({ success: false, error: 'المركب ليس مطروحاً' });
            }

            const { newStatus } = req.body;
            const allowed = ['صالح', 'صيانة', 'معطب', 'احتياط'];
            const target = allowed.includes(newStatus) ? newStatus : 'صالح';

            if (typeof vessel.restore === 'function') {
                await vessel.restore({ newStatus: target });
            } else {
                vessel.status = target;
                vessel.stat = target;
                vessel.disposalDate = null;
                vessel.disposedAt = null;
                vessel.disposalReason = '';
                vessel.disposalDecision = '';
                vessel.disposedBy = '';
                vessel.disposalNotes = '';
                vessel.break = '';
                vessel.updatedAt = new Date();
                await vessel.save();
            }

            await addSystemLog({
                userId: req.user.id, userName: req.user.name,
                action: 'restore', resource: 'vessel',
                resourceId: vessel.id, resourceName: vessel.name,
                status: 'success', ip: req.ip, requestId: req.requestId
            });

            res.json({ success: true, message: 'تم إلغاء الطرح', vessel: formatVessel(vessel) });
        } catch (e) {
            console.error('❌ POST /api/vessels/:id/restore:', e.message);
            res.status(500).json({ success: false, error: 'فشل إلغاء الطرح' });
        }
    });

    app.post('/api/vessels', authenticateAccessToken, requirePermission('vessels:create'), csrfProtection, async (req, res) => {
        try {
            const b = req.body;
            const name = validateString(b.name, { required: true, max: 100 });
            if (!name) return res.status(400).json({ success: false, error: 'اسم المركب مطلوب' });
            const nv = await Vessel.create({
                id: randomId(8), name, num: validateString(b.num, { max: 50 }) || '',
                len: validateNumber(b.len, { min: 0, max: 1000 }) || 0,
                region: validateString(b.region, { max: 100 }) || '',
                zone: validateString(b.zone, { max: 100 }) || '',
                port: validateString(b.port, { max: 100 }) || '',
                supp: validateString(b.supp, { max: 100 }) || '',
                status: ['صالح','معطب','صيانة'].includes(b.status) ? b.status : 'صالح',
                stat: ['صالح','معطب','صيانة'].includes(b.status) ? b.status : 'صالح',
                break: validateString(b.break, { max: 500 }) || '',
                fDate: validateDate(b.fDate),
                eDate: validateDate(b.eDate),
                ref: validateString(b.ref, { max: 100 }) || '',
                repairUnit: validateString(b.repairUnit, { max: 200 }) || '',
                cat: validateString(b.cat, { max: 100 }) || '',
                createdBy: req.user.id
            });
            if (nv.status === 'معطب' || nv.status === 'صيانة') {
                await Maintenance.create({
                    id: randomId(8), vesselId: nv.id, vesselName: nv.name, vesselNum: nv.num,
                    type: b.break || 'صيانة دورية',
                    status: nv.status === 'معطب' ? 'متأخرة' : 'قيد التنفيذ',
                    date: b.fDate || new Date().toISOString(),
                    startDate: b.fDate ? new Date(b.fDate) : new Date(),
                    repairUnit: b.repairUnit || '—', cost: 0,
                    notes: b.break ? `عطب: ${b.break}` : 'صيانة دورية', createdBy: req.user.id
                });
            }
            await addSystemLog({ userId: req.user.id, userName: req.user.name,
                action: 'create', resource: 'vessel', resourceId: nv.id, resourceName: nv.name,
                status: 'success', ip: req.ip, requestId: req.requestId });
            await notify({ type: 'success', category: 'vessel', title: 'مركب جديد',
                message: 'تم إضافة "' + nv.name + '"', link: '/pages/fleet.html',
                icon: 'ship', actorName: req.user.name || req.user.username });
            res.status(201).json({ success: true, message: 'تمت الإضافة', vessel: formatVessel(nv) });
        } catch (e) { res.status(500).json({ success: false, error: 'خطأ' }); }
    });

app.put('/api/vessels/:id', authenticateAccessToken, requirePermission('vessels:update'), csrfProtection, async (req, res) => {
    try {
        const q = buildIdQuery(req.params.id);
        if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });

        const v = await Vessel.findOne(q);
        if (!v) return res.status(404).json({ success: false, error: 'غير موجود' });

        const b = req.body, old = v.status || v.stat;

        if (b.name !== undefined) {
            const n = validateString(b.name, { required: true, max: 100 });
            if (!n) return res.status(400).json({ success: false, error: 'اسم غير صالح' });
            v.name = n;
        }

        if (b.num !== undefined) v.num = validateString(b.num, { max: 50 }) || '';
        if (b.len !== undefined) v.len = validateNumber(b.len, { min: 0, max: 1000 }) || 0;
        if (b.region !== undefined) v.region = validateString(b.region, { max: 100 }) || '';
        if (b.zone !== undefined) v.zone = validateString(b.zone, { max: 100 }) || '';
        if (b.port !== undefined) v.port = validateString(b.port, { max: 100 }) || '';
        if (b.supp !== undefined) v.supp = validateString(b.supp, { max: 100 }) || '';

        if (b.status !== undefined && ['صالح', 'معطب', 'صيانة'].includes(b.status)) {
            v.status = b.status;
            v.stat = b.status;
        } else if (b.stat !== undefined && ['صالح', 'معطب', 'صيانة'].includes(b.stat)) {
            v.status = b.stat;
            v.stat = b.stat;
        }

        if (b.break !== undefined) v.break = validateString(b.break, { max: 500 }) || '';
        if (b.fDate !== undefined) v.fDate = validateDate(b.fDate);
        if (b.eDate !== undefined) v.eDate = validateDate(b.eDate);
        if (b.ref !== undefined) v.ref = validateString(b.ref, { max: 100 }) || '';
        if (b.repairUnit !== undefined) v.repairUnit = validateString(b.repairUnit, { max: 200 }) || '';
        if (b.cat !== undefined) v.cat = validateString(b.cat, { max: 100 }) || '';

               // إعدادات المحروقات
        if (b.engineCount !== undefined) v.engineCount = Number(b.engineCount) || 1;
        if (b.tankCapacity !== undefined) v.tankCapacity = validateNumber(b.tankCapacity, { min: 0, max: 10000 }) || 0;
        if (b.standardRate !== undefined) v.standardRate = validateNumber(b.standardRate, { min: 0, max: 100 }) || 0;
        if (b.engineRight !== undefined) v.engineRight = validateString(b.engineRight, { max: 100 }) || '';
        if (b.engineLeft !== undefined) v.engineLeft = validateString(b.engineLeft, { max: 100 }) || '';

        v.updatedAt = new Date();
        await v.save();

        // ⛽ كتابة مباشرة لحقول المحروقات (تتجاوز أي schema ناقص)
        const fuelSet = {};
        if (b.engineCount !== undefined) fuelSet.engineCount = [1, 2].includes(Number(b.engineCount)) ? Number(b.engineCount) : 1;
        if (b.tankCapacity !== undefined) fuelSet.tankCapacity = validateNumber(b.tankCapacity, { min: 0, max: 10000 }) || 0;
        if (b.standardRate !== undefined) fuelSet.standardRate = validateNumber(b.standardRate, { min: 0, max: 100 }) || 0;
        if (b.engineRight !== undefined) fuelSet.engineRight = validateString(b.engineRight, { max: 100 }) || '';
        if (b.engineLeft !== undefined) fuelSet.engineLeft = validateString(b.engineLeft, { max: 100 }) || '';
        if (Object.keys(fuelSet).length) {
            await Vessel.collection.updateOne({ _id: v._id }, { $set: fuelSet });
        }

        if (v.status && (v.status === 'معطب' || v.status === 'صيانة') && old !== v.status) {
            await Maintenance.create({
                id: randomId(8),
                vesselId: v.id,
                vesselName: v.name,
                vesselNum: v.num,
                type: b.break || 'صيانة دورية',
                status: v.status === 'معطب' ? 'متأخرة' : 'قيد التنفيذ',
                date: b.fDate || new Date().toISOString(),
                startDate: b.fDate ? new Date(b.fDate) : new Date(),
                repairUnit: b.repairUnit || '—',
                cost: 0,
                notes: b.break ? `عطب: ${b.break}` : 'صيانة دورية',
                createdBy: req.user.id
            });
        }

        await addSystemLog({
            userId: req.user.id,
            userName: req.user.name,
            action: 'update',
            resource: 'vessel',
            resourceId: v.id,
            resourceName: v.name,
            status: 'success',
            ip: req.ip,
            requestId: req.requestId
        });

        await notify({
            type: 'info',
            category: 'vessel',
            title: 'تعديل مركب',
            message: 'تم تعديل "' + v.name + '"',
            link: '/pages/fleet.html',
            icon: 'edit',
            actorName: req.user.name || req.user.username
        });

        res.json({
            success: true,
            message: 'تم التحديث',
            vessel: formatVessel(v)
        });

    } catch (e) {
        res.status(500).json({ success: false, error: 'خطأ' });
    }
});

 

    app.delete('/api/vessels/:id', authenticateAccessToken, requirePermission('vessels:delete'), csrfProtection, async (req, res) => {
        try {
            const q = buildIdQuery(req.params.id);
            if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });
            const v = await Vessel.findOne(q);
            if (!v) return res.status(404).json({ success: false, error: 'غير موجود' });
            const name = v.name, id = v.id;
            await Vessel.deleteOne({ _id: v._id });
            await addSystemLog({ userId: req.user.id, userName: req.user.name,
                action: 'delete', resource: 'vessel', resourceId: id, resourceName: name,
                status: 'success', ip: req.ip, requestId: req.requestId });
            await notify({ type: 'warning', category: 'vessel', title: 'حذف مركب',
                message: 'تم حذف "' + name + '"', link: '/pages/fleet.html',
                icon: 'trash', actorName: req.user.name || req.user.username });
            res.json({ success: true, message: 'تم الحذف' });
        } catch (e) { res.status(500).json({ success: false, error: 'خطأ' }); }
    });

        // ============ MAINTENANCE ============
    async function handleGetMaint(req, res) {
        try {
            // 1. الفلتر الأساسي
            let filter = {};

            // 2. 🔒 تطبيق حماية الأقاليم (Row-Level Security)
            const userRole = normalizeRole(req.user.role);
            const isAdminOrManager = ['admin', 'manager'].includes(userRole);
            
            if (!isAdminOrManager && req.user.region) {
                filter.region = req.user.region;
                console.log(`🔒 Filtering maintenance for user ${req.user.username} (region: ${req.user.region})`);
            }

            const logs = await Maintenance.find(filter).sort({ createdAt: -1 }).limit(500);
            const recs = logs.map(formatMaintenance);
            
            res.json({ success: true, records: recs, data: recs, total: recs.length,
                stats: {
                    total: recs.length,
                    completed: recs.filter(r => r.status === 'مكتملة').length,
                    pending: recs.filter(r => r.status === 'قيد الانتظار' || r.status === 'معلقة').length,
                    overdue: recs.filter(r => r.status === 'متأخرة').length,
                    inProgress: recs.filter(r => r.status === 'قيد التنفيذ' || r.status === 'قيد الإنجاز').length
                }});
        } catch (e) { res.status(500).json({ success: false, error: 'فشل' }); }
    }
    app.get('/api/maintenance', authenticateAccessToken, requirePermission('maintenance:read'), handleGetMaint);
    app.get('/api/maintenance-logs', authenticateAccessToken, requirePermission('maintenance:read'), handleGetMaint);
    async function handleCreateMaint(req, res) {
        try {
            const b = req.body;
            const vesselName = validateString(b.vesselName, { required: true, max: 100 });
            if (!vesselName) return res.status(400).json({ success: false, error: 'اسم المركب مطلوب' });
            const raw = b.partsUsed || b.parts || [];
            const parts = (Array.isArray(raw) ? raw : []).slice(0, 50).map(p => ({
                partName: validateString(p.partName || p.name, { max: 200 }) || '',
                quantity: validateNumber(p.quantity, { min: 1, max: 10000 }) || 1,
                cost: validateNumber(p.cost || p.price, { min: 0, max: 1e9 }) || 0
            })).filter(p => p.partName);
            const le = await Maintenance.create({
                id: randomId(8), vesselId: validateString(b.vesselId, { max: 100 }) || '',
                vesselName, vesselNum: validateString(b.vesselNum, { max: 50 }) || '',
                type: validateString(b.type, { max: 100 }) || 'صيانة دورية',
                priority: validateString(b.priority, { max: 50 }) || 'متوسط',
                status: validateString(b.status, { max: 50 }) || 'قيد التنفيذ',
                date: b.date || new Date().toISOString(),
                startDate: b.startDate ? new Date(b.startDate) : new Date(),
                endDate: b.endDate ? new Date(b.endDate) : null,
                repairUnit: validateString(b.repairUnit || b.unit, { max: 200 }) || '—',
                cost: validateNumber(b.cost, { min: 0, max: 1e9 }) || 0,
                description: validateString(b.description, { max: 2000 }) || '',
                notes: validateString(b.notes, { max: 2000 }) || '',
                supervisorName: validateString(b.supervisorName || b.technician, { max: 200 }) || '',
                supervisor: b.supervisor || null,
                faultType: validateString(b.faultType, { max: 200 }) || 'أخرى',
                partsUsed: parts, createdBy: req.user.id
            });
            await addSystemLog({ userId: req.user.id, userName: req.user.name,
                action: 'create', resource: 'maintenance', resourceId: le.id,
                resourceName: le.vesselName, status: 'success', ip: req.ip, requestId: req.requestId });
            await notify({ type: 'info', category: 'maintenance', title: 'مهمة صيانة',
                message: 'تم إضافة "' + le.vesselName + '"', link: '/pages/maintenance.html',
                icon: 'wrench', actorName: req.user.name || req.user.username });
            const f = formatMaintenance(le);
            res.status(201).json({ success: true, message: 'تمت الإضافة', log: f, record: f, data: f });
        } catch (e) { res.status(500).json({ success: false, error: 'خطأ', details: e.message }); }
    }
    app.post('/api/maintenance', authenticateAccessToken, requirePermission('maintenance:create'), csrfProtection, handleCreateMaint);
    app.post('/api/maintenance-logs', authenticateAccessToken, requirePermission('maintenance:create'), csrfProtection, handleCreateMaint);

    async function handleUpdateMaint(req, res) {
        try {
            const q = buildIdQuery(req.params.id);
            if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });
            const l = await Maintenance.findOne(q);
            if (!l) return res.status(404).json({ success: false, error: 'غير موجود' });
            const allowed = ['status','cost','notes','description','endDate','priority','repairUnit','supervisorName','type','faultType'];
            allowed.forEach(f => {
                if (req.body[f] !== undefined) {
                    if (typeof req.body[f] === 'string') {
                        l[f] = validateString(req.body[f], { max: 2000 }) || l[f];
                    } else l[f] = req.body[f];
                }
            });
            if (req.body.partsUsed || req.body.parts) {
                const raw = req.body.partsUsed || req.body.parts;
                l.partsUsed = (Array.isArray(raw) ? raw : []).slice(0, 50).map(p => ({
                    partName: validateString(p.partName || p.name, { max: 200 }) || '',
                    quantity: validateNumber(p.quantity, { min: 1, max: 10000 }) || 1,
                    cost: validateNumber(p.cost || p.price, { min: 0, max: 1e9 }) || 0
                })).filter(p => p.partName);
            }
            l.updatedAt = new Date(); await l.save();
            await notify({ type: 'info', category: 'maintenance', title: 'تعديل صيانة',
                message: 'تم تعديل "' + l.vesselName + '"', link: '/pages/maintenance.html',
                icon: 'edit', actorName: req.user.name || req.user.username });
            const f = formatMaintenance(l);
            res.json({ success: true, message: 'تم التحديث', log: f, record: f, data: f });
        } catch (e) { res.status(500).json({ success: false, error: 'خطأ' }); }
    }
    app.put('/api/maintenance/:id', authenticateAccessToken, requirePermission('maintenance:update'), csrfProtection, handleUpdateMaint);
    app.put('/api/maintenance-logs/:id', authenticateAccessToken, requirePermission('maintenance:update'), csrfProtection, handleUpdateMaint);

    async function handleDeleteMaint(req, res) {
        try {
            const q = buildIdQuery(req.params.id);
            if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });
            const l = await Maintenance.findOne(q);
            if (!l) return res.status(404).json({ success: false, error: 'غير موجود' });
            const name = l.vesselName, id = l.id;
            await Maintenance.deleteOne({ _id: l._id });
            await addSystemLog({ userId: req.user.id, userName: req.user.name,
                action: 'delete', resource: 'maintenance', resourceId: id, resourceName: name,
                status: 'success', ip: req.ip, requestId: req.requestId });
            res.json({ success: true, message: 'تم الحذف' });
        } catch (e) { res.status(500).json({ success: false, error: 'خطأ' }); }
    }
    app.delete('/api/maintenance/:id', authenticateAccessToken, requirePermission('maintenance:delete'), csrfProtection, handleDeleteMaint);
    app.delete('/api/maintenance-logs/:id', authenticateAccessToken, requirePermission('maintenance:delete'), csrfProtection, handleDeleteMaint);

    async function handleCompleteMaint(req, res) {
        try {
            const q = buildIdQuery(req.params.id);
            if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });
            const l = await Maintenance.findOne(q);
            if (!l) return res.status(404).json({ success: false, error: 'غير موجود' });
            l.status = 'مكتملة'; l.endDate = new Date(); await l.save();
            let vUpdated = false;
            try {
                const vq = buildIdQuery(l.vesselId);
                if (vq) {
                    const v = await Vessel.findOne(vq);
                    if (v) {
                        v.status = 'صالح'; v.stat = 'صالح'; v.break = '';
                        v.fDate = null; v.eDate = new Date().toISOString().split('T')[0];
                        v.updatedAt = new Date(); await v.save();
                        vUpdated = true;
                    }
                }
            } catch (e) {}
            await addSystemLog({ userId: req.user.id, userName: req.user.name,
                action: 'complete', resource: 'maintenance', resourceId: l.id,
                resourceName: l.vesselName, status: 'success', ip: req.ip, requestId: req.requestId });
            await notify({ type: 'success', category: 'maintenance', title: 'إكمال صيانة',
                message: 'تم إكمال "' + l.vesselName + '"', link: '/pages/maintenance.html',
                icon: 'check', actorName: req.user.name || req.user.username });
            res.json({ success: true,
                message: 'تم الإكمال' + (vUpdated ? ' وتحديث حالة المركب' : ''),
                log: formatMaintenance(l), record: formatMaintenance(l), vesselUpdated: vUpdated });
        } catch (e) { res.status(500).json({ success: false, error: e.message }); }
    }
    app.post('/api/maintenance/:id/complete', authenticateAccessToken, requirePermission('maintenance:update'), csrfProtection, handleCompleteMaint);
    app.post('/api/maintenance-logs/:id/complete', authenticateAccessToken, requirePermission('maintenance:update'), csrfProtection, handleCompleteMaint);

    // ============ USERS ============
    app.get('/api/users', authenticateAccessToken, requirePermission('users:manage'), async (req, res) => {
        try {
            const users = await User.find().sort({ createdAt: -1 }).limit(500);
            res.json(users.map(formatUser));
        } catch (e) { res.status(500).json({ success: false, error: 'فشل' }); }
    });
    app.post('/api/users', authenticateAccessToken, requirePermission('users:manage'), csrfProtection, async (req, res) => {
        try {
            const { username, password, email, role, region, active } = req.body;
            const un = validateString(username, { required: true, min: 3, max: 50 });
            if (!un) return res.status(400).json({ success: false, error: 'اسم المستخدم مطلوب' });
            if (!isStrongPassword(password))
                return res.status(400).json({ success: false, error: 'كلمة المرور ضعيفة' });
            if (await User.findOne({ username: un }))
                return res.status(400).json({ success: false, error: 'اسم المستخدم موجود' });
            const roles = ['admin','manager','editor','maintenance_unit','viewer','مسؤول','مدير','مشغل','مشاهد','operator','super_admin'];
            const r = roles.includes(role) ? normalizeRole(role) : 'viewer';
            const em = email ? validateEmail(email) : `${un.toLowerCase()}@marine.com`;
            if (!em) return res.status(400).json({ success: false, error: 'بريد غير صالح' });
            if (await User.findOne({ email: em }))
                return res.status(400).json({ success: false, error: 'البريد موجود' });
            const u = await User.create({
                id: randomId(8), username: un, password, email: em, name: un, role: r,
                region: validateString(region, { max: 100 }) || '',
                isActive: active !== undefined ? Boolean(active) : true, tokenVersion: 0
            });
            await addSystemLog({ userId: req.user.id, userName: req.user.name,
                action: 'create', resource: 'user', resourceId: u.id, resourceName: u.username,
                status: 'success', ip: req.ip, requestId: req.requestId });
            await notify({ type: 'success', category: 'user', title: 'مستخدم جديد',
                message: 'تم إضافة "' + u.username + '"', link: '/pages/users.html',
                icon: 'user-plus', actorName: req.user.name || req.user.username });
            res.status(201).json({ success: true, message: 'تمت الإضافة', user: formatUser(u) });
        } catch (e) { res.status(500).json({ success: false, error: 'خطأ' }); }
    });
    app.put('/api/users/:id', authenticateAccessToken, requirePermission('users:manage'), csrfProtection, async (req, res) => {
        try {
            const q = buildIdQuery(req.params.id);
            if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });
            const u = await User.findOne(q);
            if (!u) return res.status(404).json({ success: false, error: 'غير موجود' });
            const { username, email, role, region, active, password } = req.body;
            if (u.username === 'admin' && username && username !== 'admin')
                return res.status(403).json({ success: false, error: 'لا يمكن تغيير الاسم الرئيسي' });
            if (normalizeRole(u.role) === 'admin' && active === false) {
                const a = await User.countDocuments({ role: 'admin', isActive: true });
                if (a <= 1) return res.status(403).json({ success: false, error: 'لا يمكن تعطيل آخر مسؤول' });
            }
            if (username) {
                const un = validateString(username, { min: 3, max: 50 });
                if (!un) return res.status(400).json({ success: false, error: 'اسم غير صالح' });
                u.username = un;
            }
            if (email) {
                const em = validateEmail(email);
                if (!em) return res.status(400).json({ success: false, error: 'بريد غير صالح' });
                u.email = em;
            }
            if (role) {
                const roles = ['admin','manager','editor','maintenance_unit','viewer','مسؤول','مدير','مشغل','مشاهد','operator','super_admin'];
                if (!roles.includes(role)) return res.status(400).json({ success: false, error: 'صلاحية غير صالحة' });
                u.role = normalizeRole(role);
            }
            if (region !== undefined) u.region = validateString(region, { max: 100 }) || '';
            if (active !== undefined) u.isActive = Boolean(active);
            if (password) {
                if (!isStrongPassword(password)) return res.status(400).json({ success: false, error: 'كلمة ضعيفة' });
                u.password = password;
                u.tokenVersion = (u.tokenVersion || 0) + 1;
                await revokeAllUserSessions(u.id);
            }
            if (active === false) {
                u.tokenVersion = (u.tokenVersion || 0) + 1;
                await revokeAllUserSessions(u.id);
            }
            u.updatedAt = new Date(); await u.save();
            await addSystemLog({ userId: req.user.id, userName: req.user.name,
                action: 'update', resource: 'user', resourceId: u.id, resourceName: u.username,
                status: 'success', ip: req.ip, requestId: req.requestId });
            await notify({ type: 'info', category: 'user', title: 'تعديل مستخدم',
                message: 'تم تعديل "' + u.username + '"', link: '/pages/users.html',
                icon: 'user-edit', actorName: req.user.name || req.user.username });
            res.json({ success: true, message: 'تم التحديث', user: formatUser(u) });
        } catch (e) { res.status(500).json({ success: false, error: 'خطأ' }); }
    });
    app.delete('/api/users/:id', authenticateAccessToken, requirePermission('users:manage'), csrfProtection, async (req, res) => {
        try {
            const q = buildIdQuery(req.params.id);
            if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });
            const u = await User.findOne(q);
            if (!u) return res.status(404).json({ success: false, error: 'غير موجود' });
            if (u.username === 'admin') return res.status(403).json({ success: false, error: 'لا يمكن حذف الرئيسي' });
            if (normalizeRole(u.role) === 'admin') {
                const c = await User.countDocuments({ role: 'admin' });
                if (c <= 1) return res.status(403).json({ success: false, error: 'لا يمكن حذف آخر مسؤول' });
            }
            const un = u.username, uid = u.id;
            await revokeAllUserSessions(u.id);
            await User.deleteOne({ _id: u._id });
            await addSystemLog({ userId: req.user.id, userName: req.user.name,
                action: 'delete', resource: 'user', resourceId: uid, resourceName: un,
                status: 'success', ip: req.ip, requestId: req.requestId });
            await notify({ type: 'warning', category: 'user', title: 'حذف مستخدم',
                message: 'تم حذف "' + un + '"', link: '/pages/users.html',
                icon: 'user-times', actorName: req.user.name || req.user.username });
            res.json({ success: true, message: 'تم الحذف' });
        } catch (e) { res.status(500).json({ success: false, error: 'خطأ' }); }
    });
    app.put('/api/users-status/:id', authenticateAccessToken, requirePermission('users:manage'), csrfProtection, async (req, res) => {
        try {
            const { active } = req.body;
            const q = buildIdQuery(req.params.id);
            if (!q) return res.status(400).json({ success: false, error: 'معرّف غير صالح' });
            const u = await User.findOne(q);
            if (!u) return res.status(404).json({ success: false, error: 'غير موجود' });
            if (normalizeRole(u.role) === 'admin' && active === false) {
                const c = await User.countDocuments({ role: 'admin', isActive: true });
                if (c <= 1) return res.status(403).json({ success: false, error: 'لا يمكن تعطيل آخر مسؤول' });
            }
            u.isActive = Boolean(active); u.updatedAt = new Date();
            if (!u.isActive) {
                u.tokenVersion = (u.tokenVersion || 0) + 1;
                await revokeAllUserSessions(u.id);
            }
            await u.save();
            await notify({ type: 'info', category: 'user',
                title: u.isActive ? 'تفعيل مستخدم' : 'تعطيل مستخدم',
                message: (u.isActive ? 'تم تفعيل "' : 'تم تعطيل "') + u.username + '"',
                link: '/pages/users.html', icon: 'user-cog',
                actorName: req.user.name || req.user.username });
            res.json({ success: true,
                message: `تم ${u.isActive ? 'تفعيل' : 'تعطيل'} المستخدم`,
                user: { id: u.id, username: u.username, active: u.isActive } });
        } catch (e) { res.status(500).json({ success: false, error: 'خطأ' }); }
    });

    // ============ LOGS ============
    app.get('/api/logs', authenticateAccessToken, requirePermission('logs:read'), async (req, res) => {
        try {
            const logs = await Log.find({ action: { $nin: ['seed','cleanup'] } })
                .sort({ createdAt: -1 }).limit(200);
            res.json(logs.map(l => ({
                id: l._id.toString(), userId: l.user?.toString() || null,
                userName: l.userName || null, action: l.action, resource: l.resource,
                resourceName: l.resourceName || null, details: l.details,
                status: l.status, timestamp: l.createdAt
            })));
        } catch (e) { res.status(500).json({ success: false, error: 'فشل' }); }
    });

    // ============ SESSION STATUS ============
    app.get('/api/session-status', authenticateAccessToken, (req, res) => {
        res.json({ success: true, hasSession: !!req.session, userId: req.user.id,
            sessionId: (req.session && req.session.sessionId) || (req.auth && req.auth.sid) || null });
    });

    // ============ LIVE LOCATIONS ============
    const LOCATION_MAX_AGE = 24*60*60*1000;
    const LOCATION_PREFIX = 'marine:loc:';

    app.get('/api/locations', authenticateAccessToken, async (req, res) => {
        try {
            const now = Date.now();
            const list = [];
            if (isRedisAvailable()) {
                try {
                    let cursor = 0;
                    do {
                        const r = await redisClient.scan(cursor, { MATCH: `${LOCATION_PREFIX}*`, COUNT: 200 });
                        cursor = Number(r.cursor) || 0;
                        for (const key of (r.keys || [])) {
                            const d = await redisClient.get(key);
                            if (!d) continue;
                            try {
                                const loc = JSON.parse(d);
                                if (now - new Date(loc.timestamp).getTime() > LOCATION_MAX_AGE) {
                                    await redisClient.del(key);
                                    continue;
                                }
                                list.push(loc);
                            } catch (e) {}
                        }
                    } while (cursor !== 0);
                } catch (e) {}
            } else if (app.locals.__locMem) {
                for (const [uid, loc] of app.locals.__locMem) {
                    if (now - new Date(loc.timestamp).getTime() <= LOCATION_MAX_AGE) list.push(loc);
                }
            }
            list.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
            res.json({ success: true, count: list.length, locations: list,
                viewer: { id: req.user.id, username: req.user.username,
                    role: normalizeRole(req.user.role) } });
        } catch (e) { res.status(500).json({ success: false, error: 'فشل' }); }
    });

    app.post('/api/locations', authenticateAccessToken, csrfProtection, async (req, res) => {
        try {
            const { latitude, longitude, accuracy, vesselId } = req.body;
            const lat = Number(latitude), lng = Number(longitude);
            if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180)
                return res.status(400).json({ success: false, error: 'إحداثيات غير صالحة' });
            const role = normalizeRole(req.user.role);
            const loc = {
                id: randomId(8), userId: req.user.id, username: req.user.username,
                name: req.user.name || req.user.username, role,
                roleLabel: ROLE_LABELS[role] || role,
                region: req.user.region || '',
                vesselId: validateString(vesselId, { max: 100 }) || null,
                latitude: lat, longitude: lng,
                accuracy: validateNumber(accuracy, { min: 0, max: 100000 }) || null,
                timestamp: new Date().toISOString()
            };
            const ok = await redisSafe(async c => {
                await c.setEx(`${LOCATION_PREFIX}${req.user.id}`,
                    Math.floor(LOCATION_MAX_AGE/1000), JSON.stringify(loc));
                return true;
            }, false);
            if (!ok) {
                if (!app.locals.__locMem) app.locals.__locMem = new Map();
                if (app.locals.__locMem.size >= MAX_MEMORY_LOCATIONS) {
                    const sorted = [...app.locals.__locMem.entries()]
                        .sort((a,b) => new Date(a[1].timestamp) - new Date(b[1].timestamp));
                    const toDelete = sorted.slice(0, Math.max(1, Math.floor(MAX_MEMORY_LOCATIONS * 0.1)));
                    for (const [k] of toDelete) app.locals.__locMem.delete(k);
                }
                app.locals.__locMem.set(req.user.id, loc);
            }
            res.status(201).json({ success: true, location: loc });
        } catch (e) { res.status(500).json({ success: false, error: 'فشل' }); }
    });

    app.delete('/api/locations/me', authenticateAccessToken, csrfProtection, async (req, res) => {
        await redisSafe(c => c.del(`${LOCATION_PREFIX}${req.user.id}`));
        if (app.locals.__locMem) app.locals.__locMem.delete(req.user.id);
        res.json({ success: true });
    });

    // ============ VEHICLES (LAND) ============
    vehiclesRoutes(app, {
        Vehicle,
        authenticateAccessToken,
        csrfProtection,
        requirePermission,
        randomId,
        addSystemLog,
        notify,
        buildIdQuery
      });
        // ═══════════════════════════════════════════════════════════
    // 👨‍✈️ DRIVERS ROUTES — سائقو الوسائل البرية (جديد)
    // ═══════════════════════════════════════════════════════════
    try {
        require('./routes/drivers')(app, {
            Driver,                    // ← النموذج الجديد
            Vehicle,                   // ← للتحقق من وجود الوسيلة
            authenticateAccessToken,
            csrfProtection,
            requirePermission,
            randomId,
            addSystemLog,
            buildIdQuery
        });
        console.log('✅ [DRIVERS] Routes registered');
    } catch (e) {
        console.error('❌ [DRIVERS] Failed to load:', e.message);
    }

    // ═══════════════════════════════════════════════════════════
    // 👥 CREW ROUTES — طاقم الوسائل (جديد)
    // ═══════════════════════════════════════════════════════════
    try {
        require('./routes/crew')(app, { authenticateAccessToken, csrfProtection });
    } catch (e) {
        console.error('❌ [CREW] Failed to load:', e.message);
    }
        // ⛽ FUEL ROUTES — إدارة المحروقات
    try {
        require('./routes/fuel')(app, {
            authenticateAccessToken,
            csrfProtection
        });
                app.set('guidance-mounted', true);
        console.log('✅ [GUIDANCE] Routes registered');
    } catch (e) {
        console.error('❌ [GUIDANCE] Failed to load:', e.message);
    }
    // اختبار سريع: افتح /api/guidance-build في المتصفح
    app.get('/api/guidance-build', (req, res) => res.json({ build: 'G-2026-12-02', guidanceMounted: !!app.get('guidance-mounted') }));
        
    // 🧭 GUIDANCE ROUTES — الإرشاد البحري
    try {
        require('./routes/guidance')(app, {
            authenticateAccessToken,
            csrfProtection,
            normalizeRole,
            addSystemLog
        });
        console.log('✅ [GUIDANCE] Routes registered');
    } catch (e) {
        console.error('❌ [GUIDANCE] Failed to load:', e.message);
    }
    // ============ AI + IMPORT ============
    aiAndImportRoutes(app, {
        User, Vessel, Maintenance, Notification,
        authenticateAccessToken, csrfProtection,
        requirePermission, hasPermission,
        randomId, addSystemLog, notify
    });

    // ============ SETTINGS + LOGO ============
    if (UserSettings && SystemLogo) {
        try {
            settingsRoutes(app, {
                UserSettings, SystemLogo,
                authenticateAccessToken, requireAdmin, requirePermission,
                csrfProtection, addSystemLog, notify
            });
        } catch (e) { console.error('❌ Settings routes:', e.message); }
    } else {
        console.warn('⚠️ Settings disabled (models missing)');
    }

    // ═══════════════════════════════════════════════════════════
    // 🖼️ FALLBACK: مسارات الشعار الاحتياطية
    // تعمل حتى لو كان SystemLogo غير محمّل
    // ═══════════════════════════════════════════════════════════
    
    // GET — قراءة الشعار
    app.get('/api/settings/logo', authenticateAccessToken, async (req, res) => {
        try {
            if (!SystemLogo) {
                return res.json({
                    success: true,
                    logo: null,
                    source: 'no_model',
                    message: 'SystemLogo model not loaded'
                });
            }
            const logo = await SystemLogo.findOne({ key: 'main_logo' }).lean();
            if (!logo || !logo.url) {
                return res.json({
                    success: true,
                    logo: null,
                    source: 'not_uploaded'
                });
            }
            res.json({
                success: true,
                logo: {
                    url: logo.url,
                    filename: logo.filename || '',
                    uploadedAt: logo.uploadedAt || logo.createdAt
                },
                source: 'db'
            });
        } catch (e) {
            console.error('❌ GET /api/settings/logo:', e.message);
            res.status(500).json({ success: false, error: 'فشل تحميل الشعار' });
        }
    });

    // POST — تحديث الشعار (admin فقط)
    app.post('/api/settings/logo', authenticateAccessToken, csrfProtection, async (req, res) => {
        try {
            if (!isAdminUser(req.user)) {
                return res.status(403).json({ success: false, error: 'للمسؤول فقط' });
            }
            if (!SystemLogo) {
                return res.status(503).json({ success: false, error: 'SystemLogo model غير متاح' });
            }
            const { url, filename } = req.body || {};
            if (!url || typeof url !== 'string') {
                return res.status(400).json({ success: false, error: 'URL مطلوب' });
            }
            const updated = await SystemLogo.findOneAndUpdate(
                { key: 'main_logo' },
                {
                    key: 'main_logo',
                    url: String(url).substring(0, 500),
                    filename: String(filename || '').substring(0, 200),
                    uploadedAt: new Date(),
                    uploadedBy: req.user.id
                },
                { upsert: true, new: true }
            );
            res.json({ success: true, logo: { url: updated.url, filename: updated.filename } });
        } catch (e) {
            console.error('❌ POST /api/settings/logo:', e.message);
            res.status(500).json({ success: false, error: 'فشل التحديث' });
        }
    });

    console.log('✅ [LOGO] Fallback routes registered');
    // ============================================================
    // 🎥 SOCKET.IO
    // ============================================================
      try {
        const http = require('http');
        const socketIO = require('socket.io');

        httpServer = http.createServer(app);

        io = socketIO(httpServer, {
            cors: {
                origin: allowedOrigins,
                credentials: true,
                methods: ['GET', 'POST']
            },
            path: '/socket.io',
            transports: ['websocket', 'polling'],
            pingTimeout: 60000,
            pingInterval: 25000,
            maxHttpBufferSize: 1e6
        });

        io.on('connection', (socket) => {
            console.log('🔌 Socket connected:', socket.id);

            socket.on('register', async ({ userId, role, name, username, token }) => {
                try {
                    if (!token || !userId) {
                        socket.emit('error', { message: 'بيانات ناقصة' });
                        return socket.disconnect(true);
                    }

                    const decoded = jwt.verify(token, JWT_SECRET, {
                        issuer: 'marine-system',
                        audience: 'marine-system-client'
                    });

                    if (decoded.type !== 'access' || decoded.sub !== userId) {
                        socket.emit('error', { message: 'توكن غير صالح' });
                        return socket.disconnect(true);
                    }

                    const revoked = await isAccessTokenRevoked(decoded.jti);
                    if (revoked) {
                        socket.emit('error', { message: 'التوكن ملغى' });
                        return socket.disconnect(true);
                    }

                    const user = await User.findOne({ id: decoded.sub });
                    if (!user || !user.isActive) {
                        socket.emit('error', { message: 'المستخدم غير نشط' });
                        return socket.disconnect(true);
                    }

                    if (typeof decoded.ver === 'number' && decoded.ver !== (user.tokenVersion || 0)) {
                        socket.emit('error', { message: 'جلسة منتهية' });
                        return socket.disconnect(true);
                    }

                    socket.userId = userId;
                    socket.userRole = normalizeRole(user.role);
                    socket.userName = user.name || user.username;
                    socket.userUsername = user.username;

                    onlineUsers.set(userId, {
                        socketId: socket.id,
                        role: socket.userRole,
                        name: socket.userName,
                        username: socket.userUsername
                    });

                    socket.emit('registered', { success: true, userId });
                    io.emit('users:online-count', { count: onlineUsers.size });
                    console.log(`✅ Socket registered: ${user.username} (${socket.userRole})`);

                } catch (err) {
                    console.error('❌ Socket register error:', err.message);
                    socket.emit('error', { message: 'فشل التحقق' });
                    socket.disconnect(true);
                }
            });

            socket.on('screen:request', async (data, callback) => {
                try {
                    const cb = typeof callback === 'function' ? callback : () => {};
                    const { targetUserId, ticketId, reason } = data || {};

                    if (socket.userRole !== 'admin') {
                        return cb({ success: false, error: 'للمسؤول فقط' });
                    }
                    if (!targetUserId || !ticketId) {
                        return cb({ success: false, error: 'بيانات ناقصة' });
                    }

                    const q = buildIdQuery(ticketId);
                    if (!q) return cb({ success: false, error: 'معرّف غير صالح' });

                    const ticket = await Ticket.findOne(q);
                    if (!ticket) return cb({ success: false, error: 'التذكرة غير موجودة' });

                    const sessionId = randomId(16);

                    ticket.screenShareSessions = ticket.screenShareSessions || [];
                    ticket.screenShareSessions.push({
                        sessionId,
                        requestedBy: mongoose.Types.ObjectId.isValid(socket.userId)
                            ? socket.userId : null,
                        requestedByName: String(socket.userName || '').substring(0, 200),
                        requestedByUsername: String(socket.userUsername || '').substring(0, 100),
                        reason: String(reason || '').substring(0, 500),
                        status: 'معلّق',
                        requestedAt: new Date(),
                        ipAddress: String(socket.handshake.address || '').substring(0, 100),
                        userAgent: String(socket.handshake.headers['user-agent'] || '').substring(0, 500)
                    });
                    await ticket.save();

                    screenSessions.set(sessionId, {
                        sessionId,
                        ticketId,
                        requesterId: socket.userId,
                        requesterSocketId: socket.id,
                        targetUserId,
                        status: 'pending',
                        createdAt: Date.now()
                    });

                    const target = onlineUsers.get(targetUserId);
                    if (target) {
                        io.to(target.socketId).emit('screen:incoming', {
                            sessionId,
                            ticketId,
                            requestedByName: socket.userName,
                            reason: String(reason || '').substring(0, 500),
                            requesterSocketId: socket.id,
                            timestamp: new Date().toISOString()
                        });
                        cb({ success: true, sessionId });
                        console.log(`📺 Screen request: ${socket.userUsername} → ${target.username}`);
                    } else {
                        cb({ success: false, error: 'المستخدم غير متصل حالياً' });
                    }
                } catch (err) {
                    console.error('❌ screen:request:', err.message);
                    if (typeof callback === 'function') {
                        callback({ success: false, error: 'خطأ في الخادم' });
                    }
                }
            });

            socket.on('screen:accept', async ({ sessionId }, callback) => {
                try {
                    const cb = typeof callback === 'function' ? callback : () => {};
                    const session = screenSessions.get(sessionId);

                    if (!session || session.targetUserId !== socket.userId) {
                        return cb({ success: false, error: 'جلسة غير صالحة' });
                    }

                    session.status = 'accepted';
                    session.acceptedAt = Date.now();
                    session.userSocketId = socket.id;

                    const q = buildIdQuery(session.ticketId);
                    if (q) {
                        const ticket = await Ticket.findOne(q);
                        if (ticket) {
                            const s = (ticket.screenShareSessions || [])
                                .find(x => x.sessionId === sessionId);
                            if (s) {
                                s.status = 'مقبول';
                                s.respondedAt = new Date();
                                s.startedAt = new Date();
                                await ticket.save();
                            }
                        }
                    }

                    io.to(session.requesterSocketId).emit('screen:accepted', {
                        sessionId,
                        userSocketId: socket.id,
                        userName: socket.userName
                    });

                    cb({ success: true });
                    console.log(`✅ Screen accepted: ${socket.userUsername}`);
                } catch (err) {
                    console.error('❌ screen:accept:', err.message);
                    if (typeof callback === 'function') {
                        callback({ success: false, error: 'خطأ' });
                    }
                }
            });

            socket.on('screen:reject', async ({ sessionId, reason }, callback) => {
                try {
                    const cb = typeof callback === 'function' ? callback : () => {};
                    const session = screenSessions.get(sessionId);

                    if (!session || session.targetUserId !== socket.userId) {
                        return cb({ success: false, error: 'جلسة غير صالحة' });
                    }

                    session.status = 'rejected';

                    const q = buildIdQuery(session.ticketId);
                    if (q) {
                        const ticket = await Ticket.findOne(q);
                        if (ticket) {
                            const s = (ticket.screenShareSessions || [])
                                .find(x => x.sessionId === sessionId);
                            if (s) {
                                s.status = 'مرفوض';
                                s.respondedAt = new Date();
                                s.rejectionReason = String(reason || '').substring(0, 500);
                                await ticket.save();
                            }
                        }
                    }

                    io.to(session.requesterSocketId).emit('screen:rejected', {
                        sessionId,
                        reason: String(reason || 'بدون سبب').substring(0, 500)
                    });

                    screenSessions.delete(sessionId);
                    cb({ success: true });
                    console.log(`❌ Screen rejected: ${socket.userUsername}`);
                } catch (err) {
                    console.error('❌ screen:reject:', err.message);
                    if (typeof callback === 'function') {
                        callback({ success: false, error: 'خطأ' });
                    }
                }
            });

            socket.on('screen:offer', ({ sessionId, targetSocketId, offer }) => {
                const session = screenSessions.get(sessionId);
                if (!session || session.status !== 'accepted') return;
                io.to(targetSocketId).emit('screen:offer', {
                    sessionId, offer, fromSocketId: socket.id
                });
            });

            socket.on('screen:answer', ({ sessionId, targetSocketId, answer }) => {
                const session = screenSessions.get(sessionId);
                if (!session || session.status !== 'accepted') return;
                io.to(targetSocketId).emit('screen:answer', {
                    sessionId, answer, fromSocketId: socket.id
                });
            });

            socket.on('screen:ice-candidate', ({ sessionId, targetSocketId, candidate }) => {
                const session = screenSessions.get(sessionId);
                if (!session || session.status !== 'accepted') return;
                io.to(targetSocketId).emit('screen:ice-candidate', {
                    sessionId, candidate, fromSocketId: socket.id
                });
            });

            socket.on('screen:end', async ({ sessionId }, callback) => {
                try {
                    const cb = typeof callback === 'function' ? callback : () => {};
                    const session = screenSessions.get(sessionId);
                    if (!session) return cb({ success: true });

                    const q = buildIdQuery(session.ticketId);
                    if (q) {
                        const ticket = await Ticket.findOne(q);
                        if (ticket) {
                            const s = (ticket.screenShareSessions || [])
                                .find(x => x.sessionId === sessionId);
                            if (s) {
                                s.status = 'منتهي';
                                s.endedAt = new Date();
                                if (s.startedAt) {
                                    s.duration = Math.round(
                                        (s.endedAt.getTime() - new Date(s.startedAt).getTime()) / 1000
                                    );
                                }
                                await ticket.save();
                            }
                        }
                    }

                    const other = session.requesterId === socket.userId
                        ? onlineUsers.get(session.targetUserId)
                        : { socketId: session.requesterSocketId };

                    if (other && other.socketId) {
                        io.to(other.socketId).emit('screen:ended', { sessionId });
                    }

                    screenSessions.delete(sessionId);
                    cb({ success: true });
                } catch (err) {
                    console.error('❌ screen:end:', err.message);
                    if (typeof callback === 'function') {
                        callback({ success: false, error: 'خطأ' });
                    }
                }
            });

            socket.on('disconnect', () => {
                if (socket.userId) {
                    onlineUsers.delete(socket.userId);
                    io.emit('users:online-count', { count: onlineUsers.size });
                    console.log('❌ Socket disconnected:', socket.userUsername);

                    for (const [sessionId, session] of screenSessions) {
                        if (session.requesterId === socket.userId) {
                            const target = onlineUsers.get(session.targetUserId);
                            if (target) io.to(target.socketId).emit('screen:ended', { sessionId });
                        } else if (session.targetUserId === socket.userId) {
                            io.to(session.requesterSocketId).emit('screen:ended', { sessionId });
                        }
                    }
                }
            });
        });

        app.get('/api/online-users',
            authenticateAccessToken,
            requirePermission('monitoring:view'),
            (req, res) => {
                const users = Array.from(onlineUsers.entries()).map(([id, info]) => ({
                    userId: id,
                    username: info.username,
                    name: info.name,
                    role: info.role
                }));
                res.json({ success: true, count: users.length, users });
            }
        );

        console.log('✅ Socket.IO ready for screen share');
    } catch (e) {
        console.warn('⚠️ Socket.IO disabled:', e.message);
        httpServer = null;
        io = null;
    }

    // ============================================================
    // 📄 HTML INJECTION SYSTEM
    // ============================================================

    const OWNERSHIP_META = `
<meta name="author" content="أمان الله ناجي">
<meta name="creator" content="أمان الله ناجي">
<meta name="developer" content="أمان الله ناجي">
<meta name="publisher" content="إدارة إسناد الوحدات البحرية">
<meta name="owner" content="إدارة إسناد الوحدات البحرية - الحرس الوطني التونسي">
<meta name="copyright" content="© ${new Date().getFullYear()} أمان الله ناجي - جميع الحقوق محفوظة">
<meta name="application-name" content="منظومة الوسائل البحرية">
<meta name="generator" content="Marine System v11.2.0 - Aman Allah Naji">
`;
 const OWNERSHIP_CSS = `
<style id="ownership-signature-style">
#dev-signature{position:fixed!important;bottom:6px!important;left:50%!important;transform:translateX(-50%)!important;padding:4px 12px!important;background:rgba(6,9,17,0.55)!important;backdrop-filter:blur(8px)!important;border:1px solid rgba(230,179,30,0.2)!important;border-radius:20px!important;font-family:'Cairo','Segoe UI',Tahoma,sans-serif!important;z-index:1!important;pointer-events:none!important;user-select:none!important;opacity:0.7!important;direction:rtl!important;line-height:1.3!important;white-space:nowrap!important;display:flex!important;align-items:center!important;gap:6px!important;box-shadow:0 2px 12px rgba(0,0,0,0.3)!important;}
#dev-signature:hover{opacity:1!important;}
#dev-signature .sig-icon{color:#e6b31e!important;font-size:10px!important;}
#dev-signature .sig-name{color:#f7d774!important;font-weight:700!important;font-size:10px!important;}
#dev-signature .sig-role{color:#60a5fa!important;font-weight:600!important;font-size:9px!important;}
#dev-signature .sig-copyright{color:#f7d774!important;font-weight:700!important;font-size:9.5px!important;padding-right:6px!important;border-right:1px solid rgba(230,179,30,0.3)!important;}
@media (max-width:1024px){#dev-signature{display:none!important;}}
@media print{#dev-signature{display:none!important;}}
</style>`;
    const OWNERSHIP_HTML = `
<div id="dev-signature" role="contentinfo" aria-label="توقيع المطور">
    <span class="sig-icon">⚓</span>
    <span class="sig-name">أمان الله ناجي</span>
    <span class="sig-role">إدارة إسناد الوحدات البحرية</span>
</div>`;
    const OWNERSHIP_CONSOLE = `
<script>(function(){try{
console.log('%c⚓ منظومة الوسائل البحرية','background:linear-gradient(135deg,#060911,#0a1020);color:#f7d774;font-size:20px;font-weight:900;padding:12px 24px;border-radius:8px;');
console.log('%c👨‍💻 أمان الله ناجي — إدارة إسناد الوحدات البحرية','background:#0a1020;color:#e6b31e;font-size:13px;font-weight:700;padding:8px 24px;');
}catch(e){}})();<\/script>`;
// ═══════════════════════════════════════════════════════════
// 📊 CLARITY ANALYTICS
// ═══════════════════════════════════════════════════════════
const CLARITY_SCRIPT = `
<script type="text/javascript">
    (function(c,l,a,r,i,t,y){
        c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
        t=l.createElement(r);t.async=1;
        t.src="https://www.clarity.ms/tag/"+i;
        y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
    })(window, document, "clarity", "script", "yrndm4iz3l");
<\/script>`;
    const USER_BADGE_CSS = `
<style id="user-info-badge-style">
#user-info-badge{position:fixed!important;top:42px!important;left:20px!important;display:none;align-items:center!important;gap:10px!important;padding:8px 14px!important;background:rgba(6,9,17,0.88)!important;backdrop-filter:blur(14px)!important;border:1px solid rgba(230,179,30,0.3)!important;border-radius:12px!important;font-family:'Cairo','Segoe UI',Tahoma,sans-serif!important;z-index:9998!important;pointer-events:none!important;user-select:none!important;box-shadow:0 6px 24px rgba(0,0,0,0.45)!important;direction:rtl!important;max-width:360px!important;}
#user-info-badge.uib-visible{display:flex!important;}
#user-info-badge .uib-avatar{width:34px!important;height:34px!important;border-radius:50%!important;background:linear-gradient(135deg,#f7d774 0%,#e6b31e 50%,#b8860b 100%)!important;display:flex!important;align-items:center!important;justify-content:center!important;color:#060911!important;font-weight:900!important;font-size:15px!important;flex-shrink:0!important;}
#user-info-badge .uib-info{display:flex!important;flex-direction:column!important;line-height:1.35!important;min-width:0!important;}
#user-info-badge .uib-name{color:#f7d774!important;font-weight:800!important;font-size:12.5px!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;}
#user-info-badge .uib-meta{display:flex!important;align-items:center!important;gap:8px!important;flex-wrap:wrap!important;font-size:10.5px!important;}
#user-info-badge .uib-role{color:#e6b31e!important;font-weight:700!important;}
#user-info-badge .uib-role::before{content:'👤 '!important;font-size:10px!important;}
#user-info-badge .uib-region{color:#60a5fa!important;font-weight:700!important;}
#user-info-badge .uib-region::before{content:'📍 '!important;font-size:10px!important;}
@media print{#user-info-badge{display:none!important;}}
@media (max-width:768px){#user-info-badge{top:36px!important;left:10px!important;padding:6px 10px!important;max-width:260px!important;}}
</style>`;
    const USER_BADGE_HTML = `
<div id="user-info-badge" role="status" aria-label="معلومات المستخدم">
    <div class="uib-avatar">م</div>
    <div class="uib-info">
        <span class="uib-name">—</span>
        <span class="uib-meta"><span class="uib-role"></span><span class="uib-region"></span></span>
    </div>
</div>`;
    const USER_BADGE_SCRIPT = `
<script>(function(){'use strict';
function readUser(){
 var ks=['marine_user','currentUser','user','marine_current_user'];
 var st=[window.localStorage,window.sessionStorage];
 for(var s=0;s<st.length;s++){var store=st[s];if(!store)continue;
  for(var i=0;i<ks.length;i++){try{var r=store.getItem(ks[i]);
   if(r){var p=JSON.parse(r);if(p&&(p.name||p.username||p.role))return p;}}catch(e){}}}
 return null;
}
function updateBadge(){try{
 var b=document.getElementById('user-info-badge');if(!b)return;
 var u=readUser();if(!u){b.classList.remove('uib-visible');return;}
 var n=u.name||u.username||'مستخدم';
 var rl=u.roleLabel||u.role||'';
 var rg=u.region||'';
 var av=b.querySelector('.uib-avatar');if(av)av.textContent=(String(n).trim().charAt(0)||'م').toUpperCase();
 var ne=b.querySelector('.uib-name');if(ne)ne.textContent=n;
 var re=b.querySelector('.uib-role');if(re){re.textContent=rl;re.style.display=rl?'':'none';}
 var ge=b.querySelector('.uib-region');if(ge){ge.textContent=rg;ge.style.display=rg?'':'none';}
 b.classList.add('uib-visible');
}catch(e){}}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',updateBadge);
else updateBadge();
setInterval(updateBadge,1500);
})();<\/script>`;

const CLARITY_IDENTIFY_SCRIPT = `
<script>(function(){
    'use strict';
    
    // ═══════════════════════════════════════════════════════════
    // 🎬 Clarity Identify — تسمية المستخدمين في الفيديوهات
    // ═══════════════════════════════════════════════════════════
    
    var IDENTIFY_INTERVAL = null;
    var lastIdentifiedId = null;
    
    function getCurrentUser() {
        try {
            var keys = ['marine_user', 'currentUser', 'user', 'marine_current_user'];
            var stores = [localStorage, sessionStorage];
            
            for (var s = 0; s < stores.length; s++) {
                for (var i = 0; i < keys.length; i++) {
                    var raw = stores[s].getItem(keys[i]);
                    if (raw) {
                        var u = JSON.parse(raw);
                        if (u && (u.id || u.username)) return u;
                    }
                }
            }
            
            var token = localStorage.getItem('marine_auth_token')
                     || localStorage.getItem('marine_token')
                     || localStorage.getItem('token');
            
            if (token) {
                var parts = token.split('.');
                if (parts.length === 3) {
                    var payload = JSON.parse(atob(parts[1]));
                    if (payload && (payload.sub || payload.id)) {
                        return {
                            id: payload.sub || payload.id,
                            username: payload.username || '',
                            name: payload.name || payload.username || '',
                            role: payload.role || 'viewer',
                            roleLabel: payload.roleLabel || payload.role || ''
                        };
                    }
                }
            }
        } catch(e) {}
        return null;
    }
    
    function identifyUser() {
        if (typeof window.clarity !== 'function') return false;
        
        var user = getCurrentUser();
        if (!user || !user.id) return false;
        if (lastIdentifiedId === user.id) return true;
        
        try {
            var identifyData = {
                name: user.name || user.username || 'مستخدم',
                username: user.username || '',
                role: user.roleLabel || user.role || 'مستخدم',
                region: user.region || 'غير محددة',
                device: /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) 
                    ? 'هاتف' 
                    : 'حاسوب'
            };
            
            clarity("identify", String(user.id), identifyData);
            clarity("set", "username", user.username || '');
            clarity("set", "user_role", user.roleLabel || user.role || '');
            clarity("set", "user_region", user.region || 'غير محددة');
            clarity("set", "user_name", user.name || user.username || '');
            clarity("event", "user_identified_" + (user.role || 'unknown'));
            
            lastIdentifiedId = user.id;
            
            console.log('%c🎬 Clarity: تم تسمية المستخدم', 
                'background: #a78bfa; color: white; padding: 4px 8px; border-radius: 4px; font-weight: bold;');
            console.log('   👤 الاسم:', identifyData.name);
            console.log('   🎭 الدور:', identifyData.role);
            console.log('   📍 المنطقة:', identifyData.region);
            
            return true;
        } catch(e) {
            console.warn('⚠️ Clarity identify error:', e.message);
            return false;
        }
    }
    
    var originalFetch = window.fetch;
    window.fetch = function(url, options) {
        var promise = originalFetch.apply(this, arguments);
        if (typeof url === 'string' && url.includes('/api/auth/login')) {
            promise.then(function(r) {
                if (r.ok) {
                    setTimeout(function() {
                        identifyUser();
                        if (typeof clarity === 'function') {
                            try { clarity("event", "user_login"); } catch(e) {}
                        }
                    }, 1500);
                }
            }).catch(function() {});
        }
        return promise;
    };
    
    function startWatching() {
        IDENTIFY_INTERVAL = setInterval(function() {
            if (typeof window.clarity === 'function') identifyUser();
        }, 3000);
    }
    
    function init() {
        console.log('%c🎬 Clarity Identify — بدء التشغيل', 
            'background: #a78bfa; color: white; padding: 4px 8px; font-weight: bold;');
        
        var checkClarity = setInterval(function() {
            if (typeof window.clarity === 'function') {
                clearInterval(checkClarity);
                identifyUser();
                startWatching();
            }
        }, 500);
        
        setTimeout(function() { clearInterval(checkClarity); }, 30000);
    }
    
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();<\/script>`;
   const AUTO_GPS_SCRIPT = `
<script>(function(){
    'use strict';
    var INTERVAL = 30000;
    var lastSent = 0;
    var watchId = null;
    var verified = false;
    var lastVerify = 0;
    var asking = false;
    var promptShown = false;
    var authFailed = false;

    function getToken() {
        try {
            return localStorage.getItem('marine_auth_token')
                || localStorage.getItem('marine_token')
                || localStorage.getItem('token')
                || '';
        } catch(e) { return ''; }
    }

    function getCsrf() {
        try {
            var m = document.cookie.match(/marine_csrf=([^;]+)/);
            return m ? decodeURIComponent(m[1]) : '';
        } catch(e) { return ''; }
    }

    function isTokenValid() {
        var t = getToken();
        if (!t || t.length < 20) return false;
        try {
            var parts = t.split('.');
            if (parts.length !== 3) return false;
            var payload = JSON.parse(atob(parts[1]));
            if (!payload.exp) return true;
            return (payload.exp * 1000) > (Date.now() + 60000);
        } catch(e) { return false; }
    }

    function verifyLogin(cb) {
        if (authFailed) { cb(false); return; }
        var t = getToken();
        if (!t) { cb(false); return; }
        if (verified && (Date.now() - lastVerify < 60000)) { cb(true); return; }
        var x = new XMLHttpRequest();
        x.open('GET', '/api/auth/me', true);
        x.setRequestHeader('Authorization', 'Bearer ' + t);
        x.setRequestHeader('Accept', 'application/json');
        x.withCredentials = true;
        x.onreadystatechange = function() {
            if (x.readyState !== 4) return;
            if (x.status === 200) { verified = true; lastVerify = Date.now(); cb(true); }
            else {
                verified = false;
                if (x.status === 401) {
                    authFailed = true;
                    console.warn('%c🔒 GPS: التوكن منتهي — إيقاف الإرسال', 'background:#ef4444;color:white;padding:6px 12px;font-weight:bold;');
                }
                cb(false);
            }
        };
        x.onerror = function() { cb(false); };
        x.send();
    }

    function postLoc(coords) {
        if (authFailed) return Promise.resolve({ ok: false, reason: 'auth_failed' });
        if (!isTokenValid()) {
            return Promise.resolve({ ok: false, reason: 'invalid_token' });
        }
        var t = getToken();
        var c = getCsrf();
        return fetch('/api/locations', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': 'Bearer ' + t,
                'X-CSRF-Token': c || ''
            },
            credentials: 'include',
            body: JSON.stringify({
                latitude: coords.latitude,
                longitude: coords.longitude,
                accuracy: coords.accuracy || null
            })
        }).then(function(r) {
            if (r.ok) { lastSent = Date.now(); return { ok: true }; }
            if (r.status === 401) {
                authFailed = true;
                verified = false;
                console.error('%c🔒 GPS: 401 — إيقاف الإرسال نهائياً', 'background:#ef4444;color:white;padding:6px 12px;font-weight:bold;');
            }
            return { ok: false, status: r.status };
        }).catch(function(e) { return { ok: false, status: 0, error: e.message }; });
    }

    function startWatch() {
        if (watchId !== null || !navigator.geolocation || authFailed) return;
        try {
            watchId = navigator.geolocation.watchPosition(
                function(p) {
                    if (!verified || authFailed) return;
                    if (Date.now() - lastSent < INTERVAL) return;
                    postLoc(p.coords);
                },
                function() {},
                { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
            );
        } catch(e) {}
    }

    function requestLocation() {
        if (asking || authFailed) return;
        asking = true;
        if (!navigator.geolocation) { asking = false; return; }
        verifyLogin(function(ok) {
            if (!ok) { asking = false; return; }
            navigator.geolocation.getCurrentPosition(
                function(p) {
                    postLoc(p.coords).then(function(r) {
                        asking = false;
                        if (r.ok) {
                            console.log('%c📍 تم تسجيل موقعك تلقائياً', 'background: #10b981; color: white; padding: 4px 8px; font-weight: bold;');
                            startWatch();
                        }
                    });
                },
                function(err) {
                    asking = false;
                    if (err.code === 1 && !promptShown) {
                        promptShown = true;
                        console.warn('%c📍 ⚠️ يجب السماح بالوصول إلى الموقع', 'background: #ef4444; color: white; padding: 6px 12px; font-size: 14px; font-weight: bold;');
                    }
                },
                { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
            );
        });
    }

    function startPeriodicSend() {
        setInterval(function() {
            if (authFailed) return;
            if (watchId === null) return;
            if (Date.now() - lastSent < INTERVAL) return;
            if (!navigator.geolocation || !verified) return;
            navigator.geolocation.getCurrentPosition(
                function(p) { postLoc(p.coords); },
                function() {},
                { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
            );
        }, INTERVAL);
    }

    function init() {
        setTimeout(requestLocation, 800);
        setInterval(function() {
            if (authFailed) return;
            if (!verified) return;
            if (lastSent > 0) return;
            requestLocation();
        }, 30000);
        startPeriodicSend();
        console.log('%c📍 Auto GPS ready (silent mode)', 'background: #60a5fa; color: white; padding: 3px 6px;');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();<\/script>`;

   const PRINT_HEADER_CSS = `
<style id="official-print-header-style">
/* ═══════════════════════════════════════════════════════ */
/* 🖨️ إخفاء الترويسة افتراضياً */
/* ═══════════════════════════════════════════════════════ */
#official-print-header { display: none !important; }

/* ═══════════════════════════════════════════════════════ */
/* 🖨️ إعدادات الطباعة */
/* ═══════════════════════════════════════════════════════ */
@media print {
    
    /* ═══ إعداد الصفحة ═══ */
    @page {
        size: A4 portrait;
        margin: 5mm 8mm 8mm 8mm;
    }
    
    /* ═══ إخفاء العناصر المزعجة ═══ */
    #user-info-badge,
    #dev-signature,
    .uib-avatar,
    .uib-info,
    .no-print,
    nav, aside,
    .sidebar, .navbar, .topbar,
    button, .btn, .fab,
    .toast, .modal,
    .search-box, .toolbar {
        display: none !important;
        visibility: hidden !important;
        opacity: 0 !important;
        height: 0 !important;
        width: 0 !important;
        overflow: hidden !important;
    }
    
    /* ═══ الترويسة الرسمية — ارتفاع ثابت وواضح ═══ */
    #official-print-header {
        display: block !important;
        visibility: visible !important;
        position: relative !important;
        width: 100% !important;
        /* ✅ الارتفاع ثابت ومدروس */
        height: 40mm !important;
        min-height: 40mm !important;
        max-height: 40mm !important;
        margin: 0 0 3mm 0 !important;
        padding: 0 !important;
        background: #ffffff !important;
        border-bottom: 0.7pt solid #12121a !important;
        page-break-after: avoid !important;
        break-after: avoid !important;
        page-break-inside: avoid !important;
        break-inside: avoid !important;
        direction: rtl !important;
        z-index: 99999 !important;
        box-sizing: border-box !important;
    }
    
    #official-print-header .official-header-print {
        position: relative !important;
        width: 100% !important;
        height: 100% !important;
        padding: 0 !important;
        margin: 0 !important;
        background: #ffffff !important;
        box-sizing: border-box !important;
    }
    
    /* ✅ النص الأيسر */
    #official-print-header .official-header-left-text {
        position: absolute !important;
        top: 0 !important;
        left: 0 !important;
        right: auto !important;
        bottom: auto !important;
        display: block !important;
        direction: rtl !important;
        text-align: left !important;
        font-family: 'Cairo', 'Segoe UI', sans-serif !important;
        font-size: 10pt !important;
        font-weight: 700 !important;
        color: #0a0a12 !important;
        -webkit-text-fill-color: #0a0a12 !important;
        line-height: 1.3 !important;
        white-space: nowrap !important;
        z-index: 10 !important;
    }
    
    /* ✅ النص الأيمن */
    #official-print-header .official-header-right-text {
        position: absolute !important;
        top: 0 !important;
        right: 0 !important;
        left: auto !important;
        bottom: auto !important;
        display: block !important;
        direction: rtl !important;
        text-align: right !important;
        font-family: 'Cairo', 'Segoe UI', sans-serif !important;
        font-size: 9pt !important;
        font-weight: 700 !important;
        color: #0a0a12 !important;
        -webkit-text-fill-color: #0a0a12 !important;
        line-height: 1.35 !important;
        z-index: 10 !important;
    }
    
    /* ✅ العنوان — من الأسفل بدون margin عشوائي */
    #official-print-header .official-header-title-print {
        position: absolute !important;
        bottom: 2mm !important;              /* ← من الأسفل */
        left: 0 !important;
        right: 0 !important;
        top: auto !important;
        width: 100% !important;
        text-align: center !important;
        font-family: 'Cairo', 'Segoe UI', sans-serif !important;
        font-size: 14pt !important;
        font-weight: 900 !important;
        color: #0a0a12 !important;
        -webkit-text-fill-color: #0a0a12 !important;
        direction: rtl !important;
        margin: 0 !important;                /* ← لا margin */
        padding: 0 !important;
        z-index: 10 !important;
    }
    
    /* ═══ تصغير الجداول ═══ */
    table {
        width: 100% !important;
        border-collapse: collapse !important;
        font-size: 7pt !important;
        margin: 2mm 0 !important;
        page-break-inside: auto !important;
    }
    
    thead {
        display: table-header-group !important;
    }
    
    thead th {
        padding: 1mm 1mm !important;
        font-size: 7.5pt !important;
        font-weight: 700 !important;
        border: 0.3pt solid #666 !important;
        background: #e8e8e8 !important;
        text-align: center !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
    }
    
    tbody tr {
        page-break-inside: avoid !important;
        break-inside: avoid !important;
    }
    
    tbody td {
        padding: 0.8mm 1mm !important;
        font-size: 6.5pt !important;
        border: 0.3pt solid #ccc !important;
        vertical-align: middle !important;
        line-height: 1.2 !important;
    }
    
    tbody tr:nth-child(even) td {
        background: #f5f5f5 !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
    }
    
    /* ═══ صور صغيرة ═══ */
    table img {
        max-width: 8mm !important;
        max-height: 8mm !important;
        width: auto !important;
        height: auto !important;
        object-fit: cover !important;
    }
    
    /* ═══ إخفاء placeholder "لا توجد صورة" ═══ */
    img[alt*="لا توجد"],
    img[alt*="no image"],
    .no-image-placeholder,
    .image-placeholder {
        display: none !important;
    }
    
    /* ═══ ضمان طباعة الألوان ═══ */
    * {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        color-adjust: exact !important;
        box-shadow: none !important;
        text-shadow: none !important;
    }
}
</style>`;
    const PRINT_HEADER_SCRIPT = `
<script>(function(){
    'use strict';
    function injectPrintHeader() {
        var body = document.body;
        if (!body) return;
        var existing = document.getElementById('official-print-header');
        if (existing) existing.remove();
        
        var headerDiv = document.createElement('div');
        headerDiv.id = 'official-print-header';
        headerDiv.innerHTML = 
            '<div class="official-header-print">' +
                '<div class="official-header-left-text">العوينة في: ______________</div>' +
                '<div class="official-header-right-text">' +
                    'الجمهورية التونسية<br>' +
                    'وزارة الداخلية<br>' +
                    'كتابة الدولة للأمن<br>' +
                    'الإدارة العامة للحرس الوطني<br>' +
                    'الإدارة العامة لحرس الحدود<br>' +
                    'إدارة إسناد الوحدات البحرية<br>' +
                    'ع/ ______ /دد' +
                '</div>' +
                '<div class="official-header-title-print"></div>' +
            '</div>';
        body.insertBefore(headerDiv, body.firstChild);
    }
    
    function setTitle() {
        var titleEl = document.querySelector('#official-print-header .official-header-title-print');
        if (!titleEl) return;
        var pageId = '';
        var pageEl = document.querySelector('[id^="page-"]:not(#pageContainer):not(#pageLoader)');
        if (pageEl) pageId = pageEl.id;
        var titles = {
            'page-fleet': 'السجل العام للأسطول',
            'page-vehicles': 'الوسائل البرية - الحرس البحري',
            'page-efficiency': 'جاهزية الأسطول',
            'page-maintenance': 'سجل الصيانة والتدخلات',
            'page-logs': 'سجل الصيانة',
            'page-notes': 'المذكرات',
            'page-users': 'إدارة المستخدمين',
            'page-monitoring': 'المراقبة',
            'page-support': 'مركز الدعم الفني'
        };
        titleEl.textContent = titles[pageId] || document.title || 'منظومة الوسائل البحرية';
    }
    
    window.addEventListener('beforeprint', setTitle);
    
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function() {
            injectPrintHeader(); setTitle();
        });
    } else {
        injectPrintHeader(); setTitle();
    }
    
    var count = 0;
    var interval = setInterval(function() {
        count++;
        if (count > 5) { clearInterval(interval); return; }
        if (!document.getElementById('official-print-header')) {
            injectPrintHeader(); setTitle();
        }
    }, 2000);
})();<\/script>`;

  const HIDE_BLUE_BOXES_SCRIPT = `
<script>(function(){
    'use strict';
    
    // ═══════════════════════════════════════════════════════
    // 🖨️ PRINT OVERRIDE — الإصلاح الشامل
    // ═══════════════════════════════════════════════════════
    
    // 1️⃣ إجبار الوضع الفاتح + إخفاء العناصر غير الضرورية
    function preparePrint() {
        console.log('%c🖨️ تجهيز الطباعة...', 'background:#2563eb;color:white;padding:4px 8px;border-radius:4px;');
        
        // ✅ إخفاء العناصر غير الضرورية
     const HIDE_SELECTORS = [
    '#user-info-badge', '#dev-signature',
    '.navbar', '.topbar',
    '.btn', '.fab', '.toast',
    '.pagination', '.search-box', '.filter-bar'
];
        
        HIDE_SELECTORS.forEach(sel => {
            document.querySelectorAll(sel).forEach(el => {
                if (el.id === 'official-print-header') return;
                if (el.closest('#official-print-header')) return;
                el.setAttribute('data-print-hidden', '1');
                el.style.setProperty('display', 'none', 'important');
            });
        });
        
        // ✅ فرض الوضع الفاتح
        const style = document.getElementById('force-light-mode-style') || document.createElement('style');
        style.id = 'force-light-mode-style';
        style.textContent = \`
            @media print {
                * { 
                    background-color: #ffffff !important; 
                    background-image: none !important;
                    color: #000000 !important;
                    box-shadow: none !important;
                    text-shadow: none !important;
                }
                html, body, table, tr, td, th { 
                    background: #ffffff !important; 
                    color: #000000 !important;
                }
                thead, th {
                    background-color: #f0f0f0 !important;
                    color: #000000 !important;
                }
                tbody tr:nth-child(even) td {
                    background-color: #fafafa !important;
                }
                .badge, [class*="status"] {
                    border: 0.5pt solid currentColor !important;
                }
            }
        \`;
        if (!style.parentNode) document.head.appendChild(style);
        
        // ✅ إظهار كل الصور
        document.querySelectorAll('img').forEach(img => {
            img.loading = 'eager';
            img.style.setProperty('display', 'inline-block', 'important');
            img.style.setProperty('visibility', 'visible', 'important');
            img.style.setProperty('opacity', '1', 'important');
            img.style.setProperty('width', '10mm', 'important');
            img.style.setProperty('height', '10mm', 'important');
            img.style.setProperty('object-fit', 'cover', 'important');
        });
        
        // ✅ إصلاح الجداول
        document.querySelectorAll('table').forEach(table => {
            table.style.setProperty('table-layout', 'fixed', 'important');
            table.style.setProperty('width', '100%', 'important');
            table.style.setProperty('border-collapse', 'collapse', 'important');
            
            // ضبط خلايا الجدول
            table.querySelectorAll('td, th').forEach(cell => {
                cell.style.setProperty('border', '0.3pt solid #999', 'important');
                cell.style.setProperty('padding', '0.8mm 1mm', 'important');
                cell.style.setProperty('word-break', 'keep-all', 'important');
                cell.style.setProperty('overflow-wrap', 'break-word', 'important');
                cell.style.setProperty('white-space', 'normal', 'important');
                cell.style.setProperty('line-height', '1.15', 'important');
                cell.style.setProperty('font-size', '6.5pt', 'important');
                cell.style.setProperty('text-align', 'center', 'important');
            });
        });
        
        console.log('%c✅ تم تجهيز الطباعة', 'background:#16a34a;color:white;padding:4px 8px;border-radius:4px;');
    }
    
    // 2️⃣ الاسترجاع بعد الطباعة
    function restoreAfterPrint() {
        document.querySelectorAll('[data-print-hidden]').forEach(el => {
            el.style.removeProperty('display');
            el.style.removeProperty('visibility');
            el.style.removeProperty('opacity');
            el.removeAttribute('data-print-hidden');
        });
    }
    
    // 3️⃣ ربط الأحداث
    window.addEventListener('beforeprint', preparePrint);
    window.addEventListener('afterprint', restoreAfterPrint);
    
    // 4️⃣ دعم matchMedia
    if (window.matchMedia) {
        const mql = window.matchMedia('print');
        if (mql.addEventListener) {
            mql.addEventListener('change', m => {
                if (m.matches) preparePrint();
                else restoreAfterPrint();
            });
        }
    }
    
    // 5️⃣ دعم Ctrl+P / Cmd+P
    document.addEventListener('keydown', e => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'p') {
            preparePrint();
        }
    });
})();<\/script>`;
    const INJECTION_SKIP_REGEX = /\.(js|css|png|jpg|jpeg|gif|svg|ico|woff|woff2|ttf|map|json|xml|txt)$/i;
function injectAll(html) {
    if (typeof html !== 'string' || !html.includes('</body>')) return html;
    
    // 🚫 EXCEPTION: print.html — لا حقن
    if (html.includes('<!-- PRINT_PAGE_NO_INJECT -->')) {
        return html;
    }
    
    if (!html.includes('ownership-signature-style')) {
    
        if (html.includes('</head>')) html = html.replace('</head>', OWNERSHIP_META + OWNERSHIP_CSS + OWNERSHIP_CONSOLE + '\n</head>');
        else html = OWNERSHIP_META + OWNERSHIP_CSS + OWNERSHIP_CONSOLE + html;
        html = html.replace('</body>', OWNERSHIP_HTML + '\n</body>');
    }
    
    if (!html.includes('user-info-badge-style')) {
        if (html.includes('</head>')) html = html.replace('</head>', USER_BADGE_CSS + '\n</head>');
        if (/<body[^>]*>/i.test(html)) html = html.replace(/(<body[^>]*>)/i, '$1' + USER_BADGE_HTML);
        html = html.replace('</body>', USER_BADGE_SCRIPT + '\n</body>');
    }
    
    if (!html.includes('AUTO_GPS_INJECTED')) {
        html = html.replace('</body>', '<!-- AUTO_GPS_INJECTED -->\n' + AUTO_GPS_SCRIPT + '\n</body>');
    }
    
    if (!html.includes('official-print-header-style')) {
        if (html.includes('</head>')) html = html.replace('</head>', PRINT_HEADER_CSS + '\n</head>');
        html = html.replace('</body>', PRINT_HEADER_SCRIPT + '\n</body>');
    }
    
   if (!html.includes('HIDE_BLUE_BOXES_INJECTED')) {
    html = html.replace('</body>', '<!-- HIDE_BLUE_BOXES_INJECTED -->\n' + HIDE_BLUE_BOXES_SCRIPT + '\n</body>');
}

// ✅ Clarity Identify — تسمية المستخدمين
if (!html.includes('CLARITY_IDENTIFY_INJECTED')) {
    html = html.replace('</body>', '<!-- CLARITY_IDENTIFY_INJECTED -->\n' + CLARITY_IDENTIFY_SCRIPT + '\n</body>');
}

return html;
}
app.use((req, res, next) => {
            if (req.path.startsWith('/api/') || INJECTION_SKIP_REGEX.test(req.path)) return next();
        const originalSend = res.send;
        const originalSendFile = res.sendFile;
        res.send = function (body) {
            try {
                if (typeof body === 'string' && body.includes('</body>')) {
                    body = injectAll(body);
                }
            } catch (e) {}
            return originalSend.call(this, body);
        };
        res.sendFile = function (filePath, options, callback) {
            if (typeof options === 'function') { callback = options; options = {}; }
            try {
                if (typeof filePath === 'string' && /\.html?$/i.test(filePath) && fs.existsSync(filePath)) {
                    let content = fs.readFileSync(filePath, 'utf8');
                    content = injectAll(content);
                    res.setHeader('Content-Type', 'text/html; charset=utf-8');
                    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
                    res.setHeader('Pragma', 'no-cache');
                    res.setHeader('Expires', '0');
                    return originalSend.call(this, content);
                }
            } catch (e) {}
            return originalSendFile.call(this, filePath, options, callback);
        };
        next();
    });
    // ═══════════════════════════════════════════════════════════
    // 🖨️ PRINT PAGE — Unified Print Page (بدون حقن)
    // ═══════════════════════════════════════════════════════════
    app.get('/print.html', (req, res) => {
        const printPath = path.join(publicDir, 'print.html');
        if (!fs.existsSync(printPath)) {
            console.error('❌ print.html not found at:', printPath);
            return res.status(404).send('Print page not found');
        }
        try {
            const content = fs.readFileSync(printPath, 'utf8');
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
            res.send(content);
        } catch (e) {
            console.error('❌ print.html read error:', e.message);
            res.status(500).send('Error loading print page');
        }
    });

      // ============ PAGE ROUTES ============
    function findPageFile(name) {
        const paths = [
            path.join(publicPagesDir, name + '.html'),
            path.join(pagesDir, name + '.html'),
            path.join(publicDir, name + '.html'),
            path.join(__dirname, name + '.html')
        ];
        for (const p of paths) if (fs.existsSync(p)) return p;
        return null;
    }

    if (!fs.existsSync(pagesDir)) fs.mkdirSync(pagesDir, { recursive: true });
    if (!fs.existsSync(publicPagesDir)) fs.mkdirSync(publicPagesDir, { recursive: true });

    app.get('/pages/:page', (req, res, next) => {
        let page = String(req.params.page || '');
        if (page.includes('..') || page.includes('\\')) return next();
        const baseName = page.replace(/\.html?$/i, '');
        const fp = findPageFile(baseName);
        if (!fp) return next();
        return res.sendFile(fp);
    });

   // منع تخزين صفحات HTML في الكاش
const noCacheOptions = {
    index: false,
    setHeaders: (res) => {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
    }
};
app.use('/pages', express.static(pagesDir, noCacheOptions));
app.use('/pages', express.static(publicPagesDir, noCacheOptions));
    app.get('/', (req, res) => {
        const possible = [
            path.join(__dirname, 'index.html'),
            path.join(publicDir, 'index.html'),
            path.join(pagesDir, 'index.html'),
            path.join(publicPagesDir, 'index.html')
        ];
        for (const p of possible) if (fs.existsSync(p)) return res.sendFile(p);
        res.send('<h1>🚢 Marine System v11.2.0</h1><p>Running</p>');
    });

    app.get('/:page', (req, res, next) => {
        const skip = ['api','pages','public','css','js','assets','favicon.ico','sw.js'];
        if (skip.includes(req.params.page)) return next();
        const fp = findPageFile(req.params.page);
        if (fp) return res.sendFile(fp);
        next();
    });

// ============ 404 ============
app.use((req, res) => {
    if (req.path.startsWith('/api')) {
        return res.status(404).json({ success: false, error: 'API not found' });
    }
    // ✅ لا redirect — أرجع 404 صريح
    res.status(404).send(`
        <!DOCTYPE html>
        <html lang="ar" dir="rtl">
        <head>
            <meta charset="UTF-8">
            <title>404 - غير موجود</title>
        </head>
        <body style="font-family:Arial;text-align:center;padding:50px;background:#0a0e1a;color:#e8edf5;">
            <h1 style="font-size:80px;color:#e6b31e;margin:0;">404</h1>
            <p>الصفحة المطلوبة غير موجودة</p>
            <a href="/" style="color:#e6b31e;text-decoration:none;">→ العودة للرئيسية</a>
        </body>
        </html>
    `);
});

    // ============ ERROR ============
    app.use((err, req, res, next) => {
        console.error('❌ Global:', err.message);
        if (err.message === 'CORS origin denied') return res.status(403).json({ success: false, error: 'CORS origin denied' });
        res.status(err.status || 500).json({ success: false,
            error: isProduction ? 'حدث خطأ في الخادم' : err.message });
    });

    // ============ LISTEN ============
    const server = (httpServer || app).listen(PORT, '0.0.0.0', () => {
        console.log('=========================================');
        console.log('🚢 MARINE SYSTEM v11.2.0');
        console.log('🔐 JWT + REFRESH + CSRF + SESSION + RBAC');
        console.log('🛡️  Security hardening: ENABLED');
        console.log('🍃 MongoDB Atlas');
        console.log('📦 NO SEED — NO FAKE VESSELS');
        console.log('💾 Redis-first Maps');
        console.log('📍 Auto GPS (silent mode): ENABLED');
        console.log('🚛 Vehicles (Land) routes: ENABLED');
        console.log('🚢 Vessels Image routes: ENABLED');
        console.log('🎨 Static CSS/JS: FIXED');
        console.log('🏛️  Print Header Injection: ENABLED');
        console.log('🚨 Hide Blue Boxes: ENABLED');
        console.log('✂️  Print Orientation Bar: REMOVED');
        console.log('🎫 Ticket Module: ' + (ticketRoutesModule ? 'LOADED' : 'FALLBACK'));
        console.log('🎥 Socket.IO Screen Share: ' + (io ? 'ENABLED' : 'DISABLED'));
        console.log('=========================================');
        console.log(`📍 Port: ${PORT}`);
        console.log(`🌍 Env: ${process.env.NODE_ENV || 'development'}`);
        console.log(`👤 Admin: ${ADMIN_USERNAME}`);
        console.log(`🍃 MongoDB: ${mongoConnected ? 'CONNECTED' : 'DISCONNECTED'}`);
        console.log(`💾 Redis: ${redisAvailable ? 'CONNECTED' : 'MEMORY'}`);
        console.log(`🚛 Vehicle Model: ${Vehicle ? 'LOADED' : 'NOT LOADED'}`);
        console.log(`🚢 Vessel Model: ${Vessel ? 'LOADED' : 'NOT LOADED'}`);
        console.log(`🎨 CSS: ${cssMounted ? 'ENABLED' : 'DISABLED'}`);
        console.log(`📜 JS:  ${jsMounted ? 'ENABLED' : 'DISABLED'}`);
        console.log('=========================================');
        console.log('👨‍💻 أمان الله ناجي');
        console.log('🏛️  إدارة إسناد الوحدات البحرية');
        console.log('=========================================');
    });

    // ============ GRACEFUL SHUTDOWN ============
    async function shutdown(signal) {
        console.log(`\n⚠️ ${signal} received — shutting down...`);
        try {
            if (io) {
                io.close();
                console.log('✅ Socket.IO closed');
            }
        } catch (e) {}
        server.close(async () => {
            try { if (mongoose.connection.readyState === 1) await mongoose.connection.close(); } catch (e) {}
            try { if (redisClient && redisClient.isOpen) await redisClient.quit(); } catch (e) {}
            console.log('✅ Shutdown complete');
            process.exit(0);
        });
        setTimeout(() => { console.error('❌ Forced exit'); process.exit(1); }, 10000).unref();
    }
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT',  () => shutdown('SIGINT'));
    process.on('unhandledRejection', (r) => console.error('❌ Unhandled rejection:', r));
    process.on('uncaughtException', (e) => { console.error('❌ Uncaught:', e); shutdown('uncaughtException'); });
        // ═══════════════════════════════════════════════════════════
    // 📤 EXPOSE MIDDLEWARE (قبل نهاية IIFE)
    // ═══════════════════════════════════════════════════════════
    app.locals.csrfProtection = csrfProtection;
    app.locals.authenticateAccessToken = authenticateAccessToken;
    app.locals.requirePermission = requirePermission;
    app.locals.requireOneOf = requireOneOf;
    app.locals.requireAdmin = requireAdmin;
    app.locals.hasPermission = hasPermission;
    app.locals.normalizeRole = normalizeRole;
    app.locals.addSystemLog = addSystemLog;
    app.locals.getRedisClient = getRedisClient;
    app.locals.isRedisAvailable = isRedisAvailable;
})();


// ═══════════════════════════════════════════════════════════
// 📤 MODULE EXPORTS (آمن — يعتمد على app.locals)
// ═══════════════════════════════════════════════════════════
module.exports = app;

module.exports.csrfProtection = (req, res, next) =>
    app.locals.csrfProtection(req, res, next);

module.exports.authenticateAccessToken = (req, res, next) =>
    app.locals.authenticateAccessToken(req, res, next);

module.exports.requirePermission = (perm) => (req, res, next) =>
    app.locals.requirePermission(perm)(req, res, next);

module.exports.requireOneOf = (...perms) => (req, res, next) =>
    app.locals.requireOneOf(...perms)(req, res, next);

module.exports.requireAdmin = (req, res, next) =>
    app.locals.requireAdmin(req, res, next);

module.exports.hasPermission = (...args) =>
    app.locals.hasPermission(...args);

module.exports.normalizeRole = (...args) =>
    app.locals.normalizeRole(...args);

module.exports.addSystemLog = (...args) =>
    app.locals.addSystemLog(...args);

module.exports.getRedisClient = (...args) =>
    app.locals.getRedisClient(...args);

module.exports.isRedisAvailable = (...args) =>
    app.locals.isRedisAvailable(...args);
   
