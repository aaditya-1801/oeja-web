import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import GuestUser from '../models/GuestUser.js';

export const protect = async (req, res, next) => {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    try {
      token = req.headers.authorization.split(' ')[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET);

      if (decoded.role === 'guest') {
        // Guest user — look up GuestUser model instead
        const guest = await GuestUser.findById(decoded.id);
        if (!guest || !guest.isVerified) {
          return res.status(401).json({ message: 'Not authorized, guest session invalid' });
        }
        req.user = null;
        req.guest = guest;
        req.isGuest = true;
      } else {
        // Registered user — existing behaviour unchanged
        req.user = await User.findById(decoded.id).select('-password');
        req.guest = null;
        req.isGuest = false;
      }

      return next();
    } catch (error) {
      console.error(error);
      return res.status(401).json({ message: 'Not authorized, token failed' });
    }
  }

  if (!token) {
    return res.status(401).json({ message: 'Not authorized, no token provided' });
  }
};