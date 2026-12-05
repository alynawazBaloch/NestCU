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
  !['your_cloud_name', 'placeholder', 'demo', 'changeme'].includes(String(process.env.CLOUDINARY_CLOUD_NAME).trim().toLowerCase()) &&
  process.env.CLOUDINARY_API_KEY &&
  process.env.CLOUDINARY_API_SECRET &&
  process.env.CLOUDINARY_API_KEY !== '1234567890' &&
  process.env.CLOUDINARY_API_KEY !== 'your_api_key'
);

const createCloudinaryConfigError = (detail) => {
  const err = new Error('Image storage (Cloudinary) is not configured on server');
  err.status = 500;
  err.code = 'CLOUDINARY_NOT_CONFIGURED';
  if (detail) err.detail = detail;
  return err;
};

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

const uploadBufferToCloudinary = (buffer, { defaultFolder, defaultResourceType, invalidBufferMessage }, options = {}) => {
  return new Promise((resolve, reject) => {
    if (!buffer || !Buffer.isBuffer(buffer)) {
      return reject(new Error(invalidBufferMessage));
    }

    // Mock only when NODE_ENV === 'test'
    if (process.env.NODE_ENV === 'test') {
      const folder = options.folder || defaultFolder;
      const resolvedType = options.resource_type || defaultResourceType;
      if (resolvedType === 'raw') {
        const ext = options.filename ? options.filename.split('.').pop() : 'pdf';
        return resolve(`https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME || 'nestcu'}/raw/upload/${folder}/mock_${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`);
      }
      if (resolvedType === 'video') {
        const ext = options.filename ? options.filename.split('.').pop() : 'm4a';
        return resolve(`https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME || 'nestcu'}/video/upload/${folder}/mock_${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`);
      }
      return resolve(`https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME || 'nestcu'}/image/upload/${folder}/mock_${Date.now()}_${Math.random().toString(36).substring(7)}.jpg`);
    }

    // Never save ephemeral local /uploads paths to MongoDB; require valid Cloudinary configuration
    if (!isConfigured) {
      return reject(createCloudinaryConfigError('Missing or placeholder Cloudinary environment variables'));
    }

    const uploadOptions = {
      folder: options.folder || defaultFolder,
      resource_type: options.resource_type || defaultResourceType,
      secure: true,
      ...options
    };

    const stream = cloudinary.uploader.upload_stream(uploadOptions, (error, result) => {
      if (error) {
        if (isCloudinaryCredentialError(error)) {
          return reject(createCloudinaryConfigError(error.message));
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
 * Uploads an image buffer to Cloudinary using upload_stream
 * @param {Buffer} buffer - File buffer from multer memoryStorage
 * @param {object} options - Options such as { folder: 'nestcu/tech' }
 * @returns {Promise<string>} - Resolves to https secure_url
 */
const uploadImageBuffer = (buffer, options = {}) => {
  return uploadBufferToCloudinary(
    buffer,
    {
      defaultFolder: 'nestcu/uploads',
      defaultResourceType: 'image',
      invalidBufferMessage: 'Invalid image buffer provided'
    },
    options
  );
};

/**
 * Uploads an arbitrary file buffer (e.g. PDF, DOCX) to Cloudinary
 * @param {Buffer} buffer - File buffer from multer memoryStorage
 * @param {object} options - Options such as { folder: 'nestcu/resources', filename: 'test.pdf', resource_type: 'raw' }
 * @returns {Promise<string>} - Resolves to https secure_url
 */
const uploadFileBuffer = (buffer, options = {}) => {
  return uploadBufferToCloudinary(
    buffer,
    {
      defaultFolder: 'nestcu/resources',
      defaultResourceType: options.resource_type || 'auto',
      invalidBufferMessage: 'Invalid file buffer provided'
    },
    options
  );
};

/**
 * Uploads an audio buffer (e.g. voice note .m4a/.aac/.mp3) to Cloudinary using resource_type: 'video'
 * @param {Buffer} buffer - File buffer from multer memoryStorage
 * @param {object} options - Options such as { folder: 'nestcu/voice-notes' }
 * @returns {Promise<string>} - Resolves to https secure_url
 */
const uploadAudioBuffer = (buffer, options = {}) => {
  return uploadBufferToCloudinary(
    buffer,
    {
      defaultFolder: 'nestcu/voice-notes',
      defaultResourceType: 'video',
      invalidBufferMessage: 'Invalid audio buffer provided'
    },
    { resource_type: 'video', ...options }
  );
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
  uploadAudioBuffer,
  deleteCloudinaryImage,
  isConfigured
};
