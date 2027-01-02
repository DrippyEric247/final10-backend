import fs from 'fs';
import path from 'path';

function readSrc(relativePath) {
  return fs.readFileSync(path.join(__dirname, relativePath), 'utf8');
}

describe('hunt results layout order', () => {
  test('places deal packs before Best Move explanation and Market Awareness', () => {
    const localDeals = readSrc('../../pages/LocalDeals.js');
    const results = readSrc('../../components/deals/QuickSnipesSavvyResults.jsx');
    const packsAt = localDeals.indexOf('<QuickSnipesSavvyResults');
    const noResultsAt = localDeals.indexOf('data-hunt-section="no-results"');
    const ladderAt = localDeals.indexOf('data-hunt-section="ladder"');
    const awarenessAt = localDeals.indexOf('data-hunt-section="market-awareness"');
    const huntBarAt = localDeals.indexOf('savvy-hunt-results__bar');
    const radarAt = localDeals.indexOf('Savvy Radar, reports, and the full hunt editor');

    expect(huntBarAt).toBeGreaterThan(-1);
    expect(radarAt).toBeGreaterThan(huntBarAt);
    expect(packsAt).toBeGreaterThan(radarAt);
    expect(noResultsAt).toBeGreaterThan(packsAt);
    expect(ladderAt).toBeGreaterThan(noResultsAt);
    expect(awarenessAt).toBeGreaterThan(ladderAt);

    const packSectionAt = results.indexOf('aria-label="Savvy Deal Packs"');
    const dualMovesAt = results.indexOf('<DualBestMoveSlots');
    const scoutReportAt = results.indexOf('Scout report');
    expect(packSectionAt).toBeGreaterThan(-1);
    expect(dualMovesAt).toBeGreaterThan(packSectionAt);
    expect(scoutReportAt).toBeGreaterThan(packSectionAt);
    expect(results).not.toMatch(/MarketAwarenessPanel/);
    expect(results).toMatch(/data-hunt-section="packs"/);
  });

  test('does not reserve empty pack space when no eligible listings remain', () => {
    const results = readSrc('../../components/deals/QuickSnipesSavvyResults.jsx');
    const localDeals = readSrc('../../pages/LocalDeals.js');
    expect(results).toMatch(/return null;/);
    expect(localDeals).toMatch(/No suitable verified listings remained for this hunt/);
    expect(localDeals).toMatch(/Market Awareness below is non-live guidance/);
  });
});
