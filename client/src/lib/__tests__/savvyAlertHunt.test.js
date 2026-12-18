import { buildHuntAlertPayload, monitoringStatus, preferenceFromAlert } from '../savvyAlertHunt';

describe('Savvy alert hunt payload', () => {
  test('keeps the product words and maps search preferences without a trust score', () => {
    const balanced = buildHuntAlertPayload({
      query: 'Jordan 4 size 10',
      minPrice: '',
      maxPrice: '250',
      preference: 'balanced',
    });
    expect(balanced.payload.keywords).toEqual(expect.arrayContaining(['Jordan', '4', '10']));
    expect(balanced.payload.keywords).not.toContain('size');
    expect(balanced.payload.maxPrice).toBe(250);
    expect(balanced.payload.minPrice).toBeUndefined();
    expect(balanced.payload.context.searchPreference).toBe('balanced');
    expect(balanced.payload.context.trustPreset).toBe('balanced');

    const trust = buildHuntAlertPayload({ query: 'Rolex', preference: 'trust' });
    expect(trust.payload.minConfidence).toBeGreaterThan(balanced.payload.minConfidence);
    expect(trust.payload.context.searchPreference).toBe('trust');
  });

  test('rejects an impossible budget before any request', () => {
    expect(buildHuntAlertPayload({ query: 'PS5', minPrice: '400', maxPrice: '100', preference: 'all' }).error)
      .toMatch(/Minimum/);
  });

  test('reports schedule status only from saved alert fields', () => {
    expect(monitoringStatus(null)).toBe('');
    expect(monitoringStatus({ _id: '1', isActive: false })).toBe('Paused');
    expect(monitoringStatus({ _id: '1', isActive: true, activationEstimateMinutes: 15 })).toMatch(/15 minutes/);
    expect(preferenceFromAlert({ context: { searchPreference: 'all' } })).toBe('all');
  });
});