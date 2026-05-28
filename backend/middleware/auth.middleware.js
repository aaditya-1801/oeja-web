import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import GuestUser from '../models/GuestUser.js';

const attachActorFromToken = async (token) => {
  const decoded = jwt.verify(token, process.env.JWT_SECRET);

  if (decoded.role === 'guest') {
    const guest = await GuestUser.findById(decoded.id);
    if (!guest || !guest.isVerified) {
      throw new Error('Not authorized, guest session invalid');
    }
    return {
      user: null,
      guest,
      isGuest: true,
    };
  }

  const user = await User.findById(decoded.id).select('-password');
  if (!user) {
    throw new Error('Not authorized, user not found');
  }

  return {
    user,
    guest: null,
    isGuest: false,
  };
};

export const protect = async (req, res, next) => {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    try {
      token = req.headers.authorization.split(' ')[1];
      const actor = await attachActorFromToken(token);
      req.user = actor.user;
      req.guest = actor.guest;
      req.isGuest = actor.isGuest;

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

export const protectOptional = async (req, res, next) => {
  if (!req.headers.authorization || !req.headers.authorization.startsWith('Bearer')) {
    req.user = null;
    req.guest = null;
    req.isGuest = false;
    return next();
  }

  try {
    const token = req.headers.authorization.split(' ')[1];
    const actor = await attachActorFromToken(token);
    req.user = actor.user;
    req.guest = actor.guest;
    req.isGuest = actor.isGuest;
    return next();
  } catch (error) {
    return res.status(401).json({ message: 'Not authorized, token failed' });
  }
};