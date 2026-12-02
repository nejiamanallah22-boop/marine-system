// middleware/uploadMigrantFiles.js
'use strict';
const multer = require('multer');

const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
    const allowedMimes = [
        'image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'
    ];
    if (allowedMimes.includes(file.mimetype)) {
        cb(null, true);
    } else {
        cb(new Error('نوع الملف غير مسموح. يُسمح فقط بالصور (JPG, PNG, WEBP, GIF)'), false);
    }
};

const uploadMigrantFiles = multer({
    storage,
    fileFilter,
    limits: {
        fileSize: 5 * 1024 * 1024,  // 5 MB
        files: 3                     // 3 صور كحد أقصى
    }
});

module.exports = uploadMigrantFiles;
