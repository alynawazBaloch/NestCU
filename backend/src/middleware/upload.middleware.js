const multer = require('multer');

const isExecutableBuffer = (buffer) => {
  if (!buffer || buffer.length < 2) return false;
  // Windows/DOS PE executable header: "MZ" (0x4D, 0x5A)
  if (buffer[0] === 0x4D && buffer[1] === 0x5A) return true;
  // Linux ELF: 0x7F 'E' 'L' 'F'
  if (buffer.length >= 4 && buffer[0] === 0x7F && buffer[1] === 0x45 && buffer[2] === 0x4C && buffer[3] === 0x46) return true;
  // Java class / Mach-O Fat: 0xCA 0xFE 0xBA 0xBE
  if (buffer.length >= 4 && buffer[0] === 0xCA && buffer[1] === 0xFE && buffer[2] === 0xBA && buffer[3] === 0xBE) return true;
  return false;
};

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/m4a',
  'audio/mp4',
  'audio/aac',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/webm',
  'audio/x-m4a',
  'audio/3gpp',
  'audio/ogg',
]);

const fileFilter = (req, file, cb) => {
  const filename = (file.originalname || '').toLowerCase();
  const mimetype = (file.mimetype || '').toLowerCase();
  const isExe = filename.endsWith('.exe') || mimetype === 'application/x-msdownload';
  const isJs = filename.endsWith('.js') || mimetype === 'application/javascript';
  
  if (isExe || isJs) {
    const err = new Error('Invalid file type');
    err.status = 400;
    return cb(err, false);
  }

  // Audio field check (for voice notes in conversations)
  if (file.fieldname === 'audio') {
    const hasAudioExt = /\.(m4a|mp4|aac|mp3|wav|webm|3gp|ogg)$/i.test(filename);
    if (ALLOWED_AUDIO_MIME_TYPES.has(mimetype) || (mimetype.startsWith('audio/') && hasAudioExt)) {
      return cb(null, true);
    }
    const err = new Error('Invalid audio file type');
    err.status = 400;
    return cb(err, false);
  }

  // General image check
  if (!mimetype.startsWith('image/')) {
    const err = new Error('Invalid file type');
    err.status = 400;
    return cb(err, false);
  }

  cb(null, true);
};

const multerUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024 // 5MB
  },
  fileFilter: fileFilter
});

const upload = {
  single: (field) => {
    const handler = multerUpload.single(field);
    return (req, res, next) => {
      handler(req, res, (err) => {
        if (err) return next(err);
        if (req.file && isExecutableBuffer(req.file.buffer)) {
          return res.status(400).json({ error: 'Invalid file type' });
        }
        next();
      });
    };
  },
  array: (field, maxCount) => {
    const handler = multerUpload.array(field, maxCount);
    return (req, res, next) => {
      handler(req, res, (err) => {
        if (err) return next(err);
        if (req.files && Array.isArray(req.files)) {
          for (const file of req.files) {
            if (isExecutableBuffer(file.buffer)) {
              return res.status(400).json({ error: 'Invalid file type' });
            }
          }
        }
        next();
      });
    };
  },
  fields: (fields) => {
    const handler = multerUpload.fields(fields);
    return (req, res, next) => {
      handler(req, res, (err) => {
        if (err) return next(err);
        if (req.files) {
          const filesArr = Array.isArray(req.files) ? req.files : Object.values(req.files).flat();
          for (const file of filesArr) {
            if (isExecutableBuffer(file.buffer)) {
              return res.status(400).json({ error: 'Invalid file type' });
            }
          }
        }
        next();
      });
    };
  },
  none: () => multerUpload.none()
};

module.exports = upload;

