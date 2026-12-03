const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/auth.middleware');
const upload = require('../middleware/upload.middleware');
const { uploadImageBuffer } = require('../services/cloudinary.service');

const ALLOWED_FOLDERS = {
  chat: 'nestcu/chat',
  'study-groups': 'nestcu/study-groups',
  coding: 'nestcu/coding',
  books: 'nestcu/books',
  tech: 'nestcu/tech',
  hostels: 'nestcu/hostels',
  rides: 'nestcu/rides',
  uploads: 'nestcu/uploads',
};

const isValidImageBuffer = (buffer) => {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length < 4) return false;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true; // JPEG
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return true; // PNG
  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38) return true; // GIF
  if (
    buffer.length >= 12 &&
    buffer.slice(0, 4).toString('ascii') === 'RIFF' &&
    buffer.slice(8, 12).toString('ascii') === 'WEBP'
  ) {
    return true;
  }
  return false;
};

const imageUploadFields = upload.fields([
  { name: 'photo', maxCount: 1 },
  { name: 'image', maxCount: 1 },
  { name: 'file', maxCount: 1 },
]);

// POST /api/uploads/image - upload a single image file to Cloudinary and return its HTTPS URL
router.post('/image', protect, imageUploadFields, async (req, res) => {
  try {
    const uploadedFile =
      req.file ||
      req.files?.photo?.[0] ||
      req.files?.image?.[0] ||
      req.files?.file?.[0] ||
      null;

    if (!uploadedFile || !uploadedFile.buffer) {
      return res.status(400).json({ error: 'No image file uploaded.' });
    }

    if (!isValidImageBuffer(uploadedFile.buffer)) {
      return res.status(400).json({ error: 'Invalid file type' });
    }

    const rawFolder = typeof req.body?.folder === 'string' ? req.body.folder.trim().toLowerCase() : 'uploads';
    const targetFolder = ALLOWED_FOLDERS[rawFolder] || ALLOWED_FOLDERS.uploads;

    const url = await uploadImageBuffer(uploadedFile.buffer, {
      folder: targetFolder,
      resource_type: 'image',
    });

    if (!url || typeof url !== 'string' || !/^https?:\/\//i.test(url)) {
      return res.status(502).json({ error: 'Upload did not return a valid image URL.' });
    }

    return res.status(200).json({ url, imageUrl: url });
  } catch (err) {
    if (err.code === 'CLOUDINARY_NOT_CONFIGURED' || err.status === 500) {
      return res.status(500).json({ error: 'Image storage (Cloudinary) is not configured on server' });
    }
    if (err.message === 'Invalid image buffer provided' || err.message === 'Invalid file type') {
      return res.status(400).json({ error: 'Invalid file type' });
    }
    console.error('Image upload error:', err);
    return res.status(502).json({ error: 'Photo upload failed, please try again' });
  }
});

module.exports = router;
