import {
  ebaySearchParamsFromHunt,
  inferHuntCategory,
  resolveHuntLaunch,
} from '../savvyHuntQuestions';
import {
  beginNewSavvyHuntSession,
  ensureSavvyHuntSessionId,
  readSavvyHuntSession,
  writeSavvyHuntSession,
} from '../savvyHuntSession';

const listing = (id, title) => ({
  itemId: id,
  title,
  price: 20,
  imageUrl: `https://i.ebayimg.com/images/g/${id}/s-l1600.jpg`,
});

const EMPTY = { minPrice: '', maxPrice: '', conditionIds: '' };

function launchAfterNewHunt(typed) {
  const inferred = inferHuntCategory(typed);
  return resolveHuntLaunch(typed, inferred ? inferred.id : '', EMPTY);
}

function outgoing(typed, openHuntId, selections, extras) {
  const built = resolveHuntLaunch(typed, openHuntId, selections);
  return {
    built,
    params: ebaySearchParamsFromHunt(built.q, built, extras),
  };
}

function expectCleanParams(params, typed, forbidden) {
  expect(String(params.q || '')).toBe(typed);
  forbidden.forEach((token) => {
    expect(String(params.q || '').toLowerCase()).not.toContain(String(token).toLowerCase());
    expect(String(params.huntBrand || '').toLowerCase()).not.toContain(String(token).toLowerCase());
    expect(String(params.huntModel || '').toLowerCase()).not.toContain(String(token).toLowerCase());
  });
  expect(params.minPrice).toBeUndefined();
  expect(params.maxPrice).toBeUndefined();
  expect(params.conditionIds).toBeUndefined();
}

describe('Savvy Hunt new-search isolation', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  test('RTX 4070 then Meta Quest 2 sends only the new query', () => {
    const previous = outgoing('RTX 4070', 'pc-builds', {
      component: 'GPU',
      brand: 'NVIDIA',
      model: 'RTX 4070',
      minPrice: '200',
      maxPrice: '600',
      conditionIds: '3000',
    });
    expect(previous.params.q).toContain('RTX 4070');
    expect(previous.params.huntModel).toBe('RTX 4070');

    const next = launchAfterNewHunt('Meta Quest 2');
    const params = ebaySearchParamsFromHunt(next.q, next);
    expectCleanParams(params, 'Meta Quest 2', ['RTX', '4070', 'NVIDIA', 'GPU']);
    expect(params.categoryId).toBeUndefined();
    expect(params.huntBrand).toBeUndefined();
    expect(params.huntModel).toBeUndefined();
  });

  test('Jordan 4 then Rolex Submariner sends only the watch query', () => {
    const previous = outgoing('Jordan 4', 'sneakers', {
      brand: 'Jordan',
      model: '4',
      size: '10',
      minPrice: '80',
      conditionIds: '3000',
    });
    expect(previous.params.q).toContain('Jordan');

    const next = launchAfterNewHunt('Rolex Submariner');
    const params = ebaySearchParamsFromHunt(next.q, next);
    expect(params.q).toContain('Rolex Submariner');
    expect(params.q.toLowerCase()).not.toContain('jordan');
    expect(params.q).not.toContain('10');
    expect(params.huntBrand).toBeUndefined();
    expect(params.huntModel).toBeUndefined();
    expect(params.minPrice).toBeUndefined();
    expect(params.conditionIds).toBeUndefined();
    expect(params.categoryId).toBe('31387');
  });

  test('Supreme clothing then PS5 sends only the console query', () => {
    const previous = outgoing('Supreme clothing', 'fashion', {
      brand: 'Supreme',
      clothingType: 'Hoodie',
      size: 'L',
      maxPrice: '150',
    });
    expect(previous.params.q).toContain('Supreme');

    const next = launchAfterNewHunt('PS5');
    const params = ebaySearchParamsFromHunt(next.q, next);
    expect(params.q).toContain('PS5');
    expect(params.q.toLowerCase()).not.toContain('supreme');
    expect(params.q.toLowerCase()).not.toContain('hoodie');
    expect(params.huntBrand).toBeUndefined();
    expect(params.maxPrice).toBeUndefined();
    expect(params.categoryId).toBe('139971');
  });

  test('BMW parts then iPhone sends only the phone query', () => {
    const previous = outgoing('BMW parts', 'bmw-parts', {
      make: 'BMW',
      model: 'M3',
      chassis: 'E46',
      engine: 'B58',
      minPrice: '50',
    });
    expect(previous.params.q).toContain('BMW');

    const next = launchAfterNewHunt('iPhone');
    const params = ebaySearchParamsFromHunt(next.q, next);
    expectCleanParams(params, 'iPhone', ['BMW', 'M3', 'E46', 'B58']);
    expect(params.categoryId).toBeUndefined();
  });

  test('rapid consecutive searches keep only the latest outgoing params', () => {
    const queries = ['RTX 4070', 'Meta Quest 2', 'Jordan 4', 'Rolex Submariner', 'PS5'];
    let latest = null;
    queries.forEach((typed) => {
      latest = launchAfterNewHunt(typed);
    });
    const params = ebaySearchParamsFromHunt(latest.q, latest);
    expect(params.q).toContain('PS5');
    expect(params.q).not.toContain('RTX');
    expect(params.q).not.toContain('Quest');
    expect(params.q).not.toContain('Jordan');
    expect(params.q).not.toContain('Rolex');
    expect(params.categoryId).toBe('139971');
  });

  test('refresh during an active hunt restores that hunt', () => {
    const sessionId = ensureSavvyHuntSessionId();
    writeSavvyHuntSession({
      sessionId,
      huntStage: 'results',
      query: 'RTX 4070',
      searchInput: 'RTX 4070',
      huntSelections: { brand: 'NVIDIA', model: 'RTX 4070', minPrice: '', maxPrice: '', conditionIds: '' },
      items: [listing('gpu', 'RTX 4070 listing')],
      extraItems: [listing('gpu-2', 'RTX 4070 extra')],
      scrollY: 420,
    });
    const restored = readSavvyHuntSession();
    expect(restored.query).toBe('RTX 4070');
    expect(restored.listingIds).toEqual(['gpu', 'gpu-2']);
    expect(restored.scrollY).toBe(420);
    expect(restored.sessionId).toBe(sessionId);
  });

  test('refresh immediately after starting a new hunt does not restore the previous hunt', () => {
    const firstId = ensureSavvyHuntSessionId();
    const firstEpoch = 0;
    writeSavvyHuntSession({
      epoch: firstEpoch,
      sessionId: firstId,
      huntStage: 'results',
      query: 'RTX 4070',
      items: [listing('gpu', 'RTX 4070 listing')],
    });
    expect(readSavvyHuntSession().query).toBe('RTX 4070');

    const next = beginNewSavvyHuntSession();
    expect(next.sessionId).not.toBe(firstId);
    expect(readSavvyHuntSession()).toBeNull();

    const staleWrite = writeSavvyHuntSession({
      epoch: firstEpoch,
      sessionId: firstId,
      huntStage: 'results',
      query: 'RTX 4070',
      items: [listing('gpu', 'RTX 4070 listing')],
    });
    expect(staleWrite).toBeNull();
    expect(readSavvyHuntSession()).toBeNull();
  });

  test('a late response from the previous hunt cannot rewrite the new hunt snapshot', () => {
    const firstId = ensureSavvyHuntSessionId();
    writeSavvyHuntSession({
      sessionId: firstId,
      huntStage: 'results',
      query: 'Jordan 4',
      items: [listing('j4', 'Jordan 4')],
    });
    const next = beginNewSavvyHuntSession();
    writeSavvyHuntSession({
      epoch: next.epoch,
      sessionId: next.sessionId,
      huntStage: 'results',
      query: 'Rolex Submariner',
      items: [listing('rx', 'Rolex Submariner')],
    });
    const late = writeSavvyHuntSession({
      sessionId: firstId,
      huntStage: 'results',
      query: 'Jordan 4',
      items: [listing('j4', 'Jordan 4')],
    });
    expect(late).toBeNull();
    expect(readSavvyHuntSession().query).toBe('Rolex Submariner');
  });
});
