import logger from '../utils/logger.js';
import { attachActorFromToken, isAuthenticationError, authenticateClaims, loadActor } from '../src/modules/auth/access.js';

// Keep authentication failures generic; database failures belong to the error handler.
const rejectAuthentication = (error, req, res, next) => {
    if (!isAuthenticationError(error)) 
        return next(error);

    logger.warn('Authentication failed — token rejected', {
        errorName: error.name,
        message: 'Authentication failed',
        path: req.path,
        method: req.method,
    });

    return res.status(401).json({ 
        message: 'Not authorized, token failed' 
    });
};

export const authenticate = (req, res, next) => {
    // The trailing space rejects ambiguous schemes such as BearerXYZ.
    const header = req.headers.authorization;

    const token = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7).trim() : '';

    if (!token) 
        return res.status(401).json({ message: 'Not authorized, no token provided' });

    try {
        // Signature verification and subject validation perform no database reads.
        req.auth = authenticateClaims(token);
        return next();
    } catch (error) {
        return rejectAuthentication(error, req, res, next);
    }
};

export const loadProfile = async (req, res, next) => {
    if (!req.auth?.userId) 
        return res.status(401).json({ message: 'Not authorized, no token provided' });

    try {
        // Shared hydration preserves legacy guest behavior and current role checks.
        Object.assign(req, await loadActor(req.auth));
        return next();

    } catch (error) {
        return rejectAuthentication(error, req, res, next);
    }
};

export const protect = async (req, res, next) => {
    let token;

    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
        try {
            token = req.headers.authorization.split(' ')[1];
            const actor = await attachActorFromToken(token);
            req.user = actor.user;
            req.patient = actor.patient || null;
            req.guest = actor.guest;
            req.isGuest = actor.isGuest;

            return next();
        } catch (error) {
            if (!isAuthenticationError(error)) return next(error);
            // Token failures are security events, not server errors — log as warn, not error.
            // Include the specific JWT error name (TokenExpiredError, JsonWebTokenError, etc.)
            // so security monitoring can distinguish between expired tokens and forged ones.
            logger.warn('Authentication failed — token rejected', {
                errorName: error.name,
                message: error.message,
                path: req.originalUrl,
                method: req.method,
            });
            return res.status(401).json({ 
                message: 'Not authorized, token failed' 
            });
        }
    }

    if (!token) {
        return res.status(401).json({ 
            message: 'Not authorized, no token provided' 
        });
    }
};

export const protectOptional = async (req, res, next) => {
    if (!req.headers.authorization || !req.headers.authorization.startsWith('Bearer')) {
        req.user = null;
        req.patient = null;
        req.guest = null;
        req.isGuest = false;
        return next();
    }

    try {
        const token = req.headers.authorization.split(' ')[1];
        const actor = await attachActorFromToken(token);

        req.user = actor.user;
        req.patient = actor.patient || null;
        req.guest = actor.guest;
        req.isGuest = actor.isGuest;
        
        return next();
    } catch (error) {
        if (!isAuthenticationError(error)) return next(error);
        // Log the failure so invalid tokens on optional routes are visible in
        // security logs — previously these were silently swallowed.
        logger.warn('Optional authentication failed — continuing as unauthenticated', {
            errorName: error.name,
            message: error.message,
            path: req.originalUrl,
        });
        req.user = null;
        req.patient = null;
        req.guest = null;
        req.isGuest = false;
        return next();
    }
};
