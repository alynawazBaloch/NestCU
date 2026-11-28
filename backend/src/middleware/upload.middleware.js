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

const fileFilter = (req, file, cb) => {
  const isExe = file.originalname.toLowerCase().endsWith('.exe') || file.mimetype === 'application/x-msdownload';
  const isJs = file.originalname.toLowerCase().endsWith('.js') || file.mimetype === 'application/javascript';
  
  if (isExe || isJs) {
    const err = new Error('Invalid file type');
    err.status = 400;
    return cb(err, false);
  }

  // General image check
  if (!file.mimetype.startsWith('image/')) {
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

