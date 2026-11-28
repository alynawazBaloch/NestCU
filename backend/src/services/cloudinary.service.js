const cloudinary = require('cloudinary').v2;
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const UPLOADS_ROOT = path.resolve(__dirname, '../../uploads');

const detectImageExtension = (buffer) => {
  if (!buffer || buffer.length < 4) return 'jpg';
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47) return 'png';
  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x38) return 'gif';
  if (buffer.length >= 12 && buffer.slice(0, 4).toString('ascii') === 'RIFF' && buffer.slice(8, 12).toString('ascii') === 'WEBP') return 'webp';
  return 'jpg';
};

const saveLocalDevFile = (buffer, folder, ext) => {
  const safeFolder = String(folder || 'nestcu/uploads').replace(/[^a-zA-Z0-9/_-]/g, '').replace(/^\/+|\/+$/g, '') || 'nestcu/uploads';
  const targetDir = path.resolve(UPLOADS_ROOT, safeFolder);
  if (!targetDir.startsWith(UPLOADS_ROOT)) {
    throw new Error('Invalid upload folder path');
  }
  fs.mkdirSync(targetDir, { recursive: true });
  const filename = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(targetDir, filename), buffer);
  return `/uploads/${safeFolder}/${filename}`;
};

const isConfigured = Boolean(
  process.env.CLOUDINARY_CLOUD_NAME &&
  !['nestcu', 'your_cloud_name', 'placeholder', 'demo'].includes(String(process.env.CLOUDINARY_CLOUD_NAME).trim().toLowerCase()) &&
  process.env.CLOUDINARY_API_KEY &&
  process.env.CLOUDINARY_API_SECRET &&
  process.env.CLOUDINARY_API_KEY !== '1234567890' &&
  process.env.CLOUDINARY_API_KEY !== 'your_api_key'
);

const isCloudinaryCredentialError = (error) => {
  if (!error) return false;
  if (error.http_code === 401) return true;
  return /Invalid cloud_name|Invalid Signature|Unknown API key|Must supply api_key/i.test(error.message || '');
};

const saveLocalImageFallback = (buffer, folder) => {
  const ext = detectImageExtension(buffer);
  return saveLocalDevFile(buffer, folder || 'nestcu/uploads', ext);
};

const saveLocalFileFallback = (buffer, folder, filename) => {
  const ext = (filename ? filename.split('.').pop() : 'pdf').replace(/[^a-zA-Z0-9]/g, '') || 'pdf';
  return saveLocalDevFile(buffer, folder || 'nestcu/resources', ext);
};

if (process.env.NODE_ENV === 'production') {
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
    console.error('FATAL: Cloudinary credentials (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET) are required in production.');
    process.exit(1);
  }
}

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true
});

/**
 * Uploads an image buffer to Cloudinary using upload_stream
 * @param {Buffer} buffer - File buffer from multer memoryStorage
 * @param {object} options - Options such as { folder: 'nestcu/tech' }
 * @returns {Promise<string>} - Resolves to https secure_url
 */
const uploadImageBuffer = (buffer, options = {}) => {
  return new Promise((resolve, reject) => {
    if (!buffer || !Buffer.isBuffer(buffer)) {
      return reject(new Error('Invalid image buffer provided'));
    }

    // In production, mock uploads are strictly refused
    if (process.env.NODE_ENV === 'production') {
      if (!isConfigured) {
        return reject(new Error('Cloudinary is not properly configured. Mock uploads are strictly refused in production.'));
      }
    }

    // Mock only when NODE_ENV === 'test'
    if (process.env.NODE_ENV === 'test') {
      const folder = options.folder || 'nestcu/uploads';
      const mockUrl = `https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME || 'nestcu'}/image/upload/${folder}/mock_${Date.now()}_${Math.random().toString(36).substring(7)}.jpg`;
      return resolve(mockUrl);
    }

    // In local development without real Cloudinary credentials, store the real file locally so images render
    if (!isConfigured && process.env.NODE_ENV !== 'production') {
      try {
        return resolve(saveLocalImageFallback(buffer, options.folder));
      } catch (localErr) {
        return reject(localErr);
      }
    }

    const uploadOptions = {
      folder: options.folder || 'nestcu/uploads',
      resource_type: 'image',
      secure: true,
      ...options
    };

    const stream = cloudinary.uploader.upload_stream(uploadOptions, (error, result) => {
      if (error) {
        if (process.env.NODE_ENV !== 'production' && isCloudinaryCredentialError(error)) {
          try {
            console.warn('Cloudinary credentials invalid in dev, falling back to local storage:', error.message);
            return resolve(saveLocalImageFallback(buffer, options.folder));
          } catch (localErr) {
            return reject(localErr);
          }
        }
        console.error('Cloudinary upload error:', error);
        return reject(error);
      }
      if (!result || !result.secure_url) {
        return reject(new Error('Cloudinary response missing secure_url'));
      }
      resolve(result.secure_url);
    });

    stream.end(buffer);
  });
};

/**
 * Uploads an arbitrary file buffer (e.g. PDF, DOCX) to Cloudinary
 * @param {Buffer} buffer - File buffer from multer memoryStorage
 * @param {object} options - Options such as { folder: 'nestcu/resources', filename: 'test.pdf', resource_type: 'raw' }
 * @returns {Promise<string>} - Resolves to https secure_url
 */
const uploadFileBuffer = (buffer, options = {}) => {
  return new Promise((resolve, reject) => {
    if (!buffer || !Buffer.isBuffer(buffer)) {
      return reject(new Error('Invalid file buffer provided'));
    }

    // In production, mock uploads are strictly refused
    if (process.env.NODE_ENV === 'production') {
      if (!isConfigured) {
        return reject(new Error('Cloudinary is not properly configured. Mock uploads are strictly refused in production.'));
      }
    }

    if (process.env.NODE_ENV === 'test') {
      const folder = options.folder || 'nestcu/resources';
      const ext = options.filename ? options.filename.split('.').pop() : 'pdf';
      const mockUrl = `https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME || 'nestcu'}/raw/upload/${folder}/mock_${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`;
      return resolve(mockUrl);
    }

    if (!isConfigured && process.env.NODE_ENV !== 'production') {
      try {
        return resolve(saveLocalFileFallback(buffer, options.folder, options.filename));
      } catch (localErr) {
        return reject(localErr);
      }
    }

    const uploadOptions = {
      folder: options.folder || 'nestcu/resources',
      resource_type: options.resource_type || 'auto',
      secure: true,
      ...options
    };

    const stream = cloudinary.uploader.upload_stream(uploadOptions, (error, result) => {
      if (error) {
        if (process.env.NODE_ENV !== 'production' && isCloudinaryCredentialError(error)) {
          try {
            console.warn('Cloudinary credentials invalid in dev, falling back to local file storage:', error.message);
            return resolve(saveLocalFileFallback(buffer, options.folder, options.filename));
          } catch (localErr) {
            return reject(localErr);
          }
        }
        console.error('Cloudinary file upload error:', error);
        return reject(error);
      }
      if (!result || !result.secure_url) {
        return reject(new Error('Cloudinary response missing secure_url'));
      }
      resolve(result.secure_url);
    });

    stream.end(buffer);
  });
};

/**
 * Deletes an image from Cloudinary using its secure URL
 * @param {string} imageUrl - Full Cloudinary URL
 */
const deleteCloudinaryImage = async (imageUrl) => {
  if (!imageUrl || typeof imageUrl !== 'string') {
    return;
  }
  if (imageUrl.includes('/uploads/') && process.env.NODE_ENV !== 'production') {
    try {
      const relPart = imageUrl.split('/uploads/')[1]?.split('?')[0];
      if (relPart) {
        const targetPath = path.resolve(UPLOADS_ROOT, relPart);
        if (targetPath.startsWith(UPLOADS_ROOT) && fs.existsSync(targetPath)) {
          fs.unlinkSync(targetPath);
        }
      }
    } catch (err) {
      console.error('Failed to delete old local image:', err.message);
    }
    return;
  }
  if (!imageUrl.includes('res.cloudinary.com')) {
    return;
  }
  try {
    const matches = imageUrl.match(/\/upload\/(?:v\d+\/)?([^\.]+)/);
    if (matches && matches[1]) {
      const publicId = matches[1];
      if (process.env.NODE_ENV !== 'test' && isConfigured) {
        await cloudinary.uploader.destroy(publicId);
      }
    }
  } catch (err) {
    console.error('Failed to delete old image from Cloudinary:', err.message);
  }
};

module.exports = {
  cloudinary,
  uploadImageBuffer,
  uploadFileBuffer,
  deleteCloudinaryImage,
  isConfigured
};
