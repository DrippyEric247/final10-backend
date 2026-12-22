const {
  FOUNDER_ADMIN_EMAIL,
  isFounderAdminEmail,
  ensureFounderAdminRole,
  applyFounderAdminAuthOverride,
} = require('../lib/founderAdminAccess');

describe('Founder admin access', () => {
  test('public beta emails do not receive founder treatment from email alone', () => {
    expect(isFounderAdminEmail('dev@final.app')).toBe(false);
    expect(isFounderAdminEmail('dev@final10.app')).toBe(false);
    expect(isFounderAdminEmail('tester@example.com')).toBe(false);
    expect(isFounderAdminEmail(FOUNDER_ADMIN_EMAIL)).toBe(true);
  });

  test('auth payload override does not promote ordinary beta emails', () => {
    const payload = applyFounderAdminAuthOverride({
      email: 'dev@final10.app',
      role: 'user',
      savvyPoints: 2880,
    });
    expect(payload.role).toBe('user');
    expect(payload.isSuperAdmin).toBeUndefined();
    expect(payload.savvyPoints).toBe(2880);
  });

  test('ensureFounderAdminRole does not promote an ordinary account by email', async () => {
    const user = {
      email: 'dev@final10.app',
      role: 'user',
      savvyPoints: 2880,
      lifetimePointsEarned: 5430,
      adminPermissions: {},
      save: jest.fn(async function save() {
        return this;
      }),
    };
    await ensureFounderAdminRole(user);
    expect(user.role).toBe('user');
    expect(user.savvyPoints).toBe(2880);
    expect(user.save).not.toHaveBeenCalled();
  });
});
