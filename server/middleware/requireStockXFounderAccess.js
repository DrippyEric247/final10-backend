const User = require('../models/User');
const { HttpError } = require('./apiErrors');
const { ensureFounderAdminRole, isFounderAdminEmail } = require('../lib/founderAdminAccess');

/**
 * Founder-only StockX audit gate.
 * Generic admin accounts cannot start OAuth or run the capability audit.
 */
function requireStockXFounderAccess() {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return next(new HttpError(401, 'UNAUTHORIZED', 'Authentication required'));
      }
      let user = await User.findById(req.user._id || req.user.id);
      if (!user) {
        return next(new HttpError(401, 'UNAUTHORIZED', 'Authentication required'));
      }
      try {
        await ensureFounderAdminRole(user);
      } catch (founderErr) {
        console.error('[requireStockXFounderAccess] ensureFounderAdminRole failed:', founderErr);
      }
      user = await User.findById(user._id || user.id);
      if (!user) {
        return next(new HttpError(401, 'UNAUTHORIZED', 'Authentication required'));
      }

      const isFounder = isFounderAdminEmail(user.email);
      const isSuper = user.role === 'superadmin' || (typeof user.isSuperAdmin === 'function' && user.isSuperAdmin());
      if (!isFounder && !isSuper) {
        return next(new HttpError(403, 'FORBIDDEN', 'Founder access required for StockX audit'));
      }

      req.stockxFounder = user;
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = { requireStockXFounderAccess };
