const multer = require('multer');
const path = require('path');

const ALLOWED_MIME_MAP = {
  '.pdf': ['application/pdf'],
  '.doc': ['application/msword'],
  '.docx': [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword'
  ],
  '.ppt': ['application/vnd.ms-powerpoint'],
  '.pptx': [
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-powerpoint'
  ]
};

const resourceFileFilter = (req, file, cb) => {
  if (!file || !file.originalname) {
    const err = new Error('Invalid file type');
    err.status = 400;
    return cb(err, false);
  }

  const ext = path.extname(file.originalname).toLowerCase();
  const allowedMimes = ALLOWED_MIME_MAP[ext];

  if (!allowedMimes) {
    const err = new Error('Invalid file type');
    err.status = 400;
    return cb(err, false);
  }

  // Reject executable or script types regardless of spoofed name
  const isDangerous = file.mimetype.includes('javascript') ||
    file.mimetype.includes('executable') ||
    file.mimetype.includes('x-msdownload') ||
    file.mimetype.startsWith('image/');

  if (isDangerous) {
    const err = new Error('Invalid file type');
    err.status = 400;
    return cb(err, false);
  }

  // Verify MIME type matches allowed set for extension
  if (!allowedMimes.includes(file.mimetype) && file.mimetype !== 'application/octet-stream') {
    const err = new Error('Invalid file type');
    err.status = 400;
    return cb(err, false);
  }

  cb(null, true);
};

const multerResource = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 20 * 1024 * 1024 // 20 MB max
  },
  fileFilter: resourceFileFilter
});

const isExecutableBuffer = (buffer) => {
  if (!buffer || buffer.length < 2) return false;
  // Windows/DOS PE executable header: "MZ" (0x4D, 0x5A)
  if (buffer[0] === 0x4D && buffer[1] === 0x5A) return true;
  // Linux ELF: 0x7F 'E' 'L' 'F'
  if (buffer.length >= 4 && buffer[0] === 0x7F && buffer[1] === 0x45 && buffer[2] === 0x4C && buffer[3] === 0x46) return true;
  return false;
};

const resourceUpload = {
  single: (field) => {
    const handler = multerResource.single(field);
    return (req, res, next) => {
      handler(req, res, (err) => {
        if (err) return next(err);
        if (req.file && isExecutableBuffer(req.file.buffer)) {
          return res.status(400).json({ error: 'Invalid file type' });
        }
        next();
      });
    };
  }
};

module.exports = resourceUpload;

