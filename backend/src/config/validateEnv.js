/**
 * Production Environment Validation
 * Ensures all required environment variables are set and non-placeholder before booting.
 */

const REQUIRED_PRODUCTION_VARS = [
  'MONGODB_URI',
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'BREVO_SMTP_USER',
  'BREVO_SMTP_KEY',
  'BREVO_FROM_EMAIL',
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET'
];

const PLACEHOLDER_PATTERNS = [
  'supersecretaccesskey12345!@#',
  'supersecretrefreshkey67890!@#',
  '1234567890',
  'your_',
  'placeholder',
  'changeme'
];

const validateEnv = () => {
  const isProduction = process.env.NODE_ENV === 'production';
  const missing = [];
  const placeholders = [];

  for (const varName of REQUIRED_PRODUCTION_VARS) {
    const value = process.env[varName];
    if (!value || value.trim() === '') {
      missing.push(varName);
      continue;
    }

    if (isProduction) {
      const lower = value.toLowerCase();
      const isPlaceholder = PLACEHOLDER_PATTERNS.some(p => lower.includes(p.toLowerCase()));
      if (isPlaceholder) {
        placeholders.push(varName);
      }
    }
  }

  if (isProduction && (missing.length > 0 || placeholders.length > 0)) {
    console.error('\n======================================================');
    console.error('❌ FATAL: PRODUCTION ENVIRONMENT CONFIGURATION ERROR');
    if (missing.length > 0) {
      console.error('Missing required environment variables:');
      missing.forEach(v => console.error(`   - ${v}`));
    }
    if (placeholders.length > 0) {
      console.error('Variables containing insecure placeholder values:');
      placeholders.forEach(v => console.error(`   - ${v}`));
    }
    console.error('Server boot aborted to prevent insecure production deployment.');
    console.error('======================================================\n');
    process.exit(1);
  }

  if (!isProduction && missing.length > 0) {
    console.warn(`[CONFIG WARNING] Missing optional dev variables: ${missing.join(', ')}`);
  }
};

module.exports = { validateEnv, REQUIRED_PRODUCTION_VARS };
