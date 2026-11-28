const User = require('../models/User');

/**
 * Purges unverified student accounts that have been abandoned for more than 24 hours.
 * Allows genuine students whose emails were squatted to register fresh.
 */
const purgeUnverifiedUsers = async () => {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const result = await User.deleteMany({
    verified: false,
    createdAt: { $lt: cutoff }
  });
  return result;
};

module.exports = {
  purgeUnverifiedUsers
};

