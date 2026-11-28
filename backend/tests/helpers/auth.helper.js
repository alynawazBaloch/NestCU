const registerUser = async (request, payload) => {
  return await request.post('/api/auth/register', {
    data: payload
  });
};

const verifyOTP = async (request, payload) => {
  return await request.post('/api/auth/verify-otp', {
    data: payload
  });
};

const loginUser = async (request, payload) => {
  return await request.post('/api/auth/login', {
    data: payload
  });
};

module.exports = {
  registerUser,
  verifyOTP,
  loginUser
};
