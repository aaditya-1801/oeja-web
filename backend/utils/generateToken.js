import jwt from 'jsonwebtoken';

const generateToken = (id, role = 'user') => {
  // Signs the token with the user's ID, a secret key, and sets it to expire in 30 days
  return jwt.sign({ id, role }, process.env.JWT_SECRET, {
    expiresIn: '30d',
  });
};

export default generateToken;