/** Founder account that always receives admin access in auth + UI. */
const FOUNDER_ADMIN_EMAIL = 'ericvasquez012@gmail.com';
/** Beta-only founder/superadmin account. Inactive unless BETA_MODE is on. */
const BETA_FOUNDER_ADMIN_EMAIL = 'dev@final.app';

const FULL_ADMIN_PERMISSIONS = {
  canManageShield: true,
  canManageUsers: true,
  canManagePromotions: true,
  canManagePayments: true,
  canViewAnalytics: true,
};

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function isBetaModeActive() {
  const { isBetaMode } = require('../config/betaMode');
  return isBetaMode();
}

function isPrimaryFounderAdminEmail(email) {
  return normalizeEmail(email) === FOUNDER_ADMIN_EMAIL;
}

function isBetaFounderAdminEmail(email) {
  return isBetaModeActive() && normalizeEmail(email) === BETA_FOUNDER_ADMIN_EMAIL;
}

function isFounderAdminEmail(email) {
  return isPrimaryFounderAdminEmail(email) || isBetaFounderAdminEmail(email);
}

/**
 * Persist founder roles when missing (safe, idempotent).
 * Beta founder is promoted to superadmin. Production founder stays admin
 * unless already superadmin. Balances and progression are never changed.
 * @param {import('mongoose').Document|null|undefined} user
 */
async function ensureFounderAdminRole(user) {
  if (!user || typeof user.save !== 'function') return user;

  if (isBetaFounderAdminEmail(user.email)) {
    const role = String(user.role || 'user');
    const permissions = { ...(user.adminPermissions || {}), ...FULL_ADMIN_PERMISSIONS };
    const needsRole = role !== 'superadmin';
    const needsPermissions = Object.keys(FULL_ADMIN_PERMISSIONS).some(
      (key) => user.adminPermissions?.[key] !== true
    );
    if (!needsRole && !needsPermissions) return user;
    user.role = 'superadmin';
    user.adminPermissions = permissions;
    await user.save();
    return user;
  }

  if (!isPrimaryFounderAdminEmail(user.email)) return user;

  const role = String(user.role || 'user');
  if (role === 'superadmin' || role === 'admin') return user;

  user.role = 'admin';
  user.adminPermissions = { ...(user.adminPermissions || {}), ...FULL_ADMIN_PERMISSIONS };
  await user.save();
  return user;
}

/** Apply founder admin flags on serialized auth payloads (works with lean docs). */
function applyFounderAdminAuthOverride(payload) {
  if (!payload || !isFounderAdminEmail(payload.email)) return payload;
  if (isBetaFounderAdminEmail(payload.email)) {
    return {
      ...payload,
      role: 'superadmin',
      isSuperAdmin: true,
      isAdmin: true,
      adminPermissions: FULL_ADMIN_PERMISSIONS,
    };
  }
  const role = String(payload.role || 'user');
  if (role === 'superadmin') {
    return {
      ...payload,
      isSuperAdmin: true,
      isAdmin: true,
      adminPermissions: FULL_ADMIN_PERMISSIONS,
    };
  }
  return {
    ...payload,
    role: 'admin',
    isSuperAdmin: false,
    isAdmin: true,
    adminPermissions: FULL_ADMIN_PERMISSIONS,
  };
}

module.exports = {
  FOUNDER_ADMIN_EMAIL,
  BETA_FOUNDER_ADMIN_EMAIL,
  FULL_ADMIN_PERMISSIONS,
  isFounderAdminEmail,
  isBetaFounderAdminEmail,
  ensureFounderAdminRole,
  applyFounderAdminAuthOverride,
};
