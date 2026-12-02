const jwt = require('jsonwebtoken');
const User = require('../models/User');

const getJwtAccessSecret = () =>
  process.env.JWT_ACCESS_SECRET || process.env.JWT_SECRET || 'nestcu_dev_access_secret_key';

const protect = async (req, res, next) => {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return res.status(401).json({ error: 'Not authorized, token missing', code: 'INVALID_TOKEN' });
  }

  try {
    const decoded = jwt.verify(token, getJwtAccessSecret());
    
    // Find user - note the User schema has find middleware to automatically exclude isDeleted/isActive:false
    // but we can query explicitly too
    const user = await User.findById(decoded.id);

    if (!user) {
      return res.status(401).json({ error: 'User no longer exists', code: 'INVALID_TOKEN' });
    }

    // Check token version to immediately invalidate tokens after password change or logout-all
    if (decoded.tokenVersion !== undefined && decoded.tokenVersion !== (user.tokenVersion || 0)) {
      return res.status(401).json({ error: 'Session has been revoked. Please log in again.', code: 'INVALID_TOKEN' });
    }

    // Check user status
    if (user.status === 'suspended') {
      if (user.suspendedUntil && new Date(user.suspendedUntil) <= new Date()) {
        user.status = 'active';
        user.suspendedUntil = null;
        user.banReason = null;
        await user.save();
      } else {
        return res.status(403).json({ error: 'Account is suspended', reason: 'suspended' });
      }
    }
    if (user.status === 'banned') {
      return res.status(403).json({ error: 'Account is banned', reason: 'banned' });
    }
    if (!user.verified) {
      return res.status(403).json({ error: 'Account is not verified', reason: 'unverified' });
    }

    req.user = user;
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Token expired', code: 'TOKEN_EXPIRED' });
    }
    return res.status(401).json({ error: 'Invalid token', code: 'INVALID_TOKEN' });
  }
};

const requireAdmin = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Access denied: Administrator privileges required.' });
  }
  next();
};

module.exports = { protect, requireAdmin };

