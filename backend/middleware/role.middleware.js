// This function takes an array of allowed roles (e.g., ['Doctor', 'Admin'])
export const authorizeRoles = (...roles) => {
  return (req, res, next) => {
    // req.user was set by the 'protect' middleware right before this runs!
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ 
        message: `Role (${req.user.role}) is not authorized to access this resource` 
      });
    }
    next();
  };
};