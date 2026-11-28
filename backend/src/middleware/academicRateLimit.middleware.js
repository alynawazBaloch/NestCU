// In-memory sliding window rate limiter: 10 academic posts per 10 minutes per student
const postWindow = new Map();

const academicPostRateLimiter = (req, res, next) => {
  if (!req.user || !req.user._id) return next();
  const userId = req.user._id.toString();
  const now = Date.now();
  const tenMinutes = 10 * 60 * 1000;

  const userPosts = (postWindow.get(userId) || []).filter(t => now - t < tenMinutes);

  if (userPosts.length >= 10) {
    return res.status(429).json({ 
      error: 'You have reached the limit of 10 posts per 10 minutes. Please slow down.' 
    });
  }

  userPosts.push(now);
  postWindow.set(userId, userPosts);
  next();
};

module.exports = academicPostRateLimiter;
