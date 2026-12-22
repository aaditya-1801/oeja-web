import { registrationStatus } from '../services/registrationReview.service.js';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import generateToken from '../utils/generateToken.js';
import logger from '../utils/logger.js';

export const createRefreshAccessTokenHandler = ({
  userModel = User,
  accessTokenIssuer = generateToken,
  refreshSecret = () => process.env.JWT_REFRESH_SECRET,
  loggerImpl = logger,
} = {}) => async (req, res) => {
  const refreshToken = req.body?.refreshToken;
  if (typeof refreshToken !== 'string' || !refreshToken.trim() || refreshToken.length > 4096) {
    return res.status(400).json({ message: 'A valid refresh token is required.' });
  }

  const secret = refreshSecret();
  if (!secret) {
    return res.status(503).json({ message: 'Session refresh is not configured.', code: 'AUTH_REFRESH_NOT_CONFIGURED' });
  }

  let decoded;
  try {
    decoded = jwt.verify(refreshToken, secret, { algorithms: ['HS256'] });
  } catch (error) {
    loggerImpl.warn('Refresh token rejected', { errorName: error.name });
    return res.status(401).json({ message: 'Refresh session is invalid or expired.' });
  }

  // Access and refresh tokens use different secrets. Accept only the user
  // refresh-token claim emitted by generateRefreshToken; guests and access
  // tokens cannot be exchanged here.
  if (decoded.role !== 'user' || typeof decoded.id !== 'string') {
    return res.status(401).json({ message: 'Refresh session is invalid or expired.' });
  }

  try {
    const userQuery = userModel.findById(decoded.id);
    const user = await (typeof userQuery?.select === 'function' ? userQuery.select('-password') : userQuery);
    if (!user) return res.status(401).json({ message: 'Refresh session is invalid or expired.' });
    if (user.isActive === false || (await registrationStatus(user)) !== 'Approved') {
      return res.status(403).json({ message: 'This account is not permitted to refresh its session.' });
    }
    return res.json({ token: accessTokenIssuer(user._id) });
  } catch (error) {
    loggerImpl.error('Session refresh failed', { errorName: error.name });
    return res.status(500).json({ message: 'Unable to refresh the session.' });
  }
};

export const refreshAccessToken = createRefreshAccessTokenHandler();
