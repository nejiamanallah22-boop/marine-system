// config/multer.js
const multer = require('multer');
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const cloudinary = require('./cloudinary');

// --- Storage للصور (Cloudinary) ---
const imageStorage = new CloudinaryStorage({
    cloudinary: cloudinary,
    params: {
        folder: 'maritime-guidance',
        allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
        transformation: [{ width: 800, height: 800, crop: 'limit', quality: 'auto' }]
    }
});

// --- Storage للملفات (ذاكرة مؤقتة - للاستيراد) ---
const memoryStorage = multer.memoryStorage();

// --- Multer للصور ---
const uploadImage = multer({ 
    storage: imageStorage,
    limits: { fileSize: 5 * 1024 * 1024 }
});

// --- Multer للاستيراد ---
const uploadFile = multer({ 
    storage: memoryStorage,
    limits: { fileSize: 10 * 1024 * 1024 }
});

module.exports = { uploadImage, uploadFile };
