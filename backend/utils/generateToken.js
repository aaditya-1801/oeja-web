import jwt from 'jsonwebtoken';

const generateToken = (id) => {
  // Signs the token with the user's ID, a secret key, and sets it to expire in 30 days
  return jwt.sign({ id }, process.env.JWT_SECRET, {
    expiresIn: '30d',
  });
};

export default generateToken;