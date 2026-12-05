const path = require('path');
if (process.env.NODE_ENV === 'test') {
  require('dotenv').config({ path: path.resolve(__dirname, '../.env.test'), override: true });
} else {
  require('dotenv').config();
}
const dns = require('dns');
// Use public DNS to ensure SRV records for MongoDB Atlas resolve properly on all networks
try {
  dns.setServers(['8.8.8.8', '1.1.1.1']);
} catch (e) {
  // Ignore if custom dns servers cannot be set
}
const crypto = require('crypto');
const { validateEnv } = require('./config/validateEnv');
const logger = require('./utils/logger');

// Validate environment on boot
validateEnv();

const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const mongoSanitize = require('express-mongo-sanitize');
const xss = require('xss-clean');
const authRoutes = require('./routes/auth.routes');
const User = require('./models/User');
require('./services/cloudinary.service');

const app = express();

// Trust reverse proxy (Render, Railway, Fly, Nginx) so client IP is accurately extracted
app.set('trust proxy', 1);

// Attach unique request ID
app.use((req, res, next) => {
  req.id = req.headers['x-request-id'] || crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
});

// Standard middlewares
app.use(compression());
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' }
}));
const configuredOrigins = process.env.CLIENT_ORIGINS
  ? process.env.CLIENT_ORIGINS.split(',').map(o => o.trim()).filter(Boolean)
  : (process.env.CLIENT_URL ? [process.env.CLIENT_URL] : []);

app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (configuredOrigins.length === 0 || configuredOrigins.includes('*') || configuredOrigins.includes(origin)) {
      return callback(null, true);
    }
    if (process.env.NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
      return callback(null, true);
    }
    return callback(new Error('Not allowed by CORS'));
  },
  credentials: true
}));
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));

// Sanitize inputs against NoSQL injection
app.use(mongoSanitize());

// Sanitize inputs against XSS attacks
app.use(xss());

// Serve local dev uploaded assets when Cloudinary is not configured in development
if (process.env.NODE_ENV !== 'production') {
  app.use('/uploads', express.static(path.join(__dirname, '../uploads')));
}

// Connect to MongoDB without silent local fallback
const MONGODB_URI = process.env.MONGODB_URI;
const ALLOW_LOCAL_DB_FALLBACK = process.env.ALLOW_LOCAL_DB_FALLBACK === 'true';
const LOCAL_MONGODB_URI = 'mongodb://127.0.0.1:27017/nestcu';

const connectDatabase = async () => {
  if (!MONGODB_URI && !ALLOW_LOCAL_DB_FALLBACK) {
    console.error('FATAL: MONGODB_URI is not set in environment and ALLOW_LOCAL_DB_FALLBACK is false.');
    process.exit(1);
  }

  const primaryUri = MONGODB_URI || LOCAL_MONGODB_URI;

  try {
    await mongoose.connect(primaryUri, { serverSelectionTimeoutMS: 5000 });
    console.log(`Connected to MongoDB successfully: host=${mongoose.connection.host}, database=${mongoose.connection.name}`);
    await User.init();

    const dbName = mongoose.connection.name;
    const isTest = process.env.NODE_ENV === 'test';

    if (isTest && (!dbName || !dbName.endsWith('_test'))) {
      console.error(`\n❌ FATAL SECURITY GUARD: Server running with NODE_ENV=test but connected to database "${dbName}". Test database MUST end with "_test". Refusing to start.`);
      process.exit(1);
    }

    if (!isTest && dbName && dbName.endsWith('_test')) {
      console.error(`\n❌ FATAL SECURITY GUARD: Server running with NODE_ENV=${process.env.NODE_ENV || 'development'} but connected to test database "${dbName}". Non-test servers must NOT connect to a database ending with "_test". Refusing to start.`);
      process.exit(1);
    }

    // One-time startup migration: publish any existing pending hostels immediately
    if (!isTest) {
      try {
        const Hostel = require('./models/Hostel');
        const migrationRes = await Hostel.updateMany(
          { status: 'pending', isDeleted: { $ne: true } },
          { $set: { status: 'approved' } }
        );
        if (migrationRes?.modifiedCount > 0) {
          console.log(`Migrated ${migrationRes.modifiedCount} pending hostel(s) to approved status.`);
        }
      } catch (migErr) {
        console.warn('Hostel status migration warning:', migErr?.message || migErr);
      }
    }
  } catch (err) {
    console.error('Primary MongoDB connection error:', err.message);
    if (ALLOW_LOCAL_DB_FALLBACK && primaryUri !== LOCAL_MONGODB_URI) {
      console.warn('ALLOW_LOCAL_DB_FALLBACK=true. Attempting fallback to local MongoDB instance (mongodb://127.0.0.1:27017/nestcu)...');
      try {
        await mongoose.connect(LOCAL_MONGODB_URI, { serverSelectionTimeoutMS: 4000 });
        console.log(`Connected to local MongoDB successfully: host=${mongoose.connection.host}, database=${mongoose.connection.name}`);
        await User.init();
        return;
      } catch (localErr) {
        console.error('Local MongoDB connection failed:', localErr.message);
      }
    }
    console.error('FATAL: Could not connect to primary MongoDB database. Exiting process.');
    process.exit(1);
  }
};
connectDatabase();

// Health check endpoint
app.get('/api/health', (req, res) => {
  const stateNames = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  const dbState = stateNames[mongoose.connection.readyState] || String(mongoose.connection.readyState);
  const dbInfo = {
    name: mongoose.connection.name || null,
    state: dbState
  };
  if (process.env.NODE_ENV !== 'production') {
    dbInfo.host = mongoose.connection.host || null;
  }
  res.status(200).json({
    ok: true,
    db: dbInfo
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/rides', require('./routes/rides.routes'));
app.use('/api/hostels', require('./routes/hostels.routes'));
app.use('/api/books', require('./routes/books.routes'));
app.use('/api/tech', require('./routes/tech.routes'));
app.use('/api/home', require('./routes/home.routes'));
app.use('/api/explore', require('./routes/home.routes'));
app.use('/api/fyp', require('./routes/fyp.routes'));
app.use('/api/coding', require('./routes/coding.routes'));
app.use('/api/resources', require('./routes/resources.routes'));
app.use('/api/study-groups', require('./routes/study-groups.routes'));
app.use('/api/conversations', require('./routes/conversations.routes'));
app.use('/api/friends', require('./routes/friends.routes'));
app.use('/api/academic', require('./routes/academic.routes'));
app.use('/api/notifications', require('./routes/notifications.routes'));
app.use('/api/admin', require('./routes/admin.routes'));
app.use('/api/profile', require('./routes/profile.routes'));
app.use('/api/users', require('./routes/profile.routes'));
app.use('/api/reports', require('./routes/reports.routes'));
app.use('/api/app-config', require('./routes/app-config.routes'));
app.use('/api/uploads', require('./routes/uploads.routes'));

// Root Route
app.get('/', (req, res) => {
  res.status(200).json({ message: 'NestCU API is running' });
});

// 404 handler
app.use((req, res, next) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

// Global error handler
app.use((err, req, res, next) => {
  const reqId = req.id || 'unknown';
  if (process.env.NODE_ENV === 'production') {
    logger.error(`${err.message} (status: ${err.status || 500})`, { reqId });
  } else {
    console.error(`Server Error [${reqId}]:`, err);
  }

  // Multer file upload errors
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ error: 'File too large' });
  }
  if (err.message === 'Invalid file type') {
    return res.status(400).json({ error: 'Invalid file type' });
  }

  // Mongoose validation error
  if (err.name === 'ValidationError') {
    const messages = Object.values(err.errors).map(val => val.message);
    return res.status(400).json({ error: messages.join(', ') });
  }

  // Mongoose duplicate key error (code 11000)
  if (err.code === 11000) {
    const key = err.keyValue ? Object.keys(err.keyValue)[0] : (err.keyPattern ? Object.keys(err.keyPattern)[0] : 'email');
    return res.status(409).json({ 
      message: `An account with this ${key} already exists.`,
      error: `An account with this ${key} already exists.` 
    });
  }

  const statusCode = err.status || 500;
  if (process.env.NODE_ENV === 'production' && statusCode >= 500) {
    return res.status(500).json({ error: 'An unexpected internal server error occurred.' });
  }

  res.status(statusCode).json({
    error: err.message || 'Something went wrong. Please try again.'
  });
});

const PORT = process.env.PORT || 5000;
const server = app.listen(PORT, () => {
  logger.info(`Server running on port ${PORT} in ${process.env.NODE_ENV || 'development'} mode`);
});
require('./services/socket.service').initSocket(server);

// Handle unhandled rejections
process.on('unhandledRejection', (err) => {
  console.log('UNHANDLED REJECTION! Shutting down...');
  console.log(err.name, err.message);
  server.close(() => {
    process.exit(1);
  });
});
