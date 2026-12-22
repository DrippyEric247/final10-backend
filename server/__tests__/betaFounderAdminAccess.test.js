const {
  FOUNDER_ADMIN_EMAIL,
  BETA_FOUNDER_ADMIN_EMAIL,
  isFounderAdminEmail,
  isBetaFounderAdminEmail,
  ensureFounderAdminRole,
  applyFounderAdminAuthOverride,
} = require('../lib/founderAdminAccess');

describe('Beta founder admin access', () => {
  const envSnapshot = { ...process.env };

  afterEach(() => {
    if (envSnapshot.BETA_MODE == null) delete process.env.BETA_MODE;
    else process.env.BETA_MODE = envSnapshot.BETA_MODE;
  });

  test('beta founder email is inactive when BETA_MODE is off', () => {
    process.env.BETA_MODE = 'false';
    expect(isBetaFounderAdminEmail(BETA_FOUNDER_ADMIN_EMAIL)).toBe(false);
    expect(isFounderAdminEmail(BETA_FOUNDER_ADMIN_EMAIL)).toBe(false);
    expect(isFounderAdminEmail(FOUNDER_ADMIN_EMAIL)).toBe(true);
  });

  test('beta founder email is recognized only in beta mode', () => {
    process.env.BETA_MODE = 'true';
    expect(isBetaFounderAdminEmail('Dev@Final.app')).toBe(true);
    expect(isFounderAdminEmail(BETA_FOUNDER_ADMIN_EMAIL)).toBe(true);
  });

  test('auth payload override grants superadmin in beta without touching balances', () => {
    process.env.BETA_MODE = 'true';
    const payload = applyFounderAdminAuthOverride({
      email: BETA_FOUNDER_ADMIN_EMAIL,
      role: 'user',
      savvyPoints: 2880,
    });
    expect(payload.role).toBe('superadmin');
    expect(payload.isSuperAdmin).toBe(true);
    expect(payload.savvyPoints).toBe(2880);
  });

  test('ensureFounderAdminRole promotes beta founder to superadmin and leaves Savvy unchanged', async () => {
    process.env.BETA_MODE = 'true';
    const user = {
      email: BETA_FOUNDER_ADMIN_EMAIL,
      role: 'user',
      savvyPoints: 150,
      lifetimePointsEarned: 150,
      adminPermissions: {},
      save: jest.fn(async function save() {
        return this;
      }),
    };
    await ensureFounderAdminRole(user);
    expect(user.role).toBe('superadmin');
    expect(user.savvyPoints).toBe(150);
    expect(user.lifetimePointsEarned).toBe(150);
    expect(user.adminPermissions.canManageUsers).toBe(true);
    expect(user.save).toHaveBeenCalled();
  });

  test('ordinary beta users are not treated as founder', () => {
    process.env.BETA_MODE = 'true';
    expect(isFounderAdminEmail('tester@example.com')).toBe(false);
    const payload = applyFounderAdminAuthOverride({
      email: 'tester@example.com',
      role: 'user',
    });
    expect(payload.role).toBe('user');
    expect(payload.isSuperAdmin).toBeUndefined();
  });
});
