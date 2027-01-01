import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ebayService from '../../../services/ebayService';
import { SavvyHuntCustomize } from '../SavvyHuntExperience';

jest.mock('../../../services/ebayService', () => ({
  __esModule: true,
  default: {
    getCategoryAspects: jest.fn(() => Promise.resolve({ aspects: [] })),
  },
}));

function renderCustomize(overrides = {}) {
  const props = {
    query: 'Jordan 4',
    categoryId: 'sneakers',
    selections: { minPrice: '', maxPrice: '', conditionIds: '' },
    onSelectionsChange: jest.fn(),
    intent: 'browsing',
    onIntentChange: jest.fn(),
    mode: 'best_move',
    onModeChange: jest.fn(),
    showAdvanced: false,
    onToggleAdvanced: jest.fn(),
    onSkip: jest.fn(),
    onHunt: jest.fn(),
    ...overrides,
  };
  const view = render(<SavvyHuntCustomize {...props} />);
  return view;
}

async function renderCustomizeReady(overrides = {}) {
  const view = renderCustomize(overrides);
  await waitFor(() => expect(ebayService.getCategoryAspects).toHaveBeenCalled());
  return view;
}

describe('ordinary hunt questionnaire', () => {
  beforeEach(() => {
    ebayService.getCategoryAspects.mockResolvedValue({ aspects: [] });
  });

  test('keeps Hunt my deals and Skip questions without competing mode buttons', async () => {
    await renderCustomizeReady();
    expect(screen.getByRole('button', { name: 'Hunt my deals' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Skip questions' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Advanced filters' })).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Search mode' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Manual listing filter' })).toBeNull();
    expect(screen.queryByText(/Buy It Now \(Default\)/)).toBeNull();
    expect(screen.queryByText(/Experimental/)).toBeNull();
  });

  test('places manual listing filters under Advanced filters', async () => {
    await renderCustomizeReady({ showAdvanced: true });
    expect(screen.getByRole('group', { name: 'Manual listing filter' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Best Move \(Beta\)/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Buy It Now/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Auctions/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /All Listings/ })).toBeTruthy();
  });

  test('manual override still reports the chosen listing filter', async () => {
    const onModeChange = jest.fn();
    await renderCustomizeReady({ showAdvanced: true, onModeChange });
    fireEvent.click(screen.getByRole('button', { name: /Auctions/ }));
    expect(onModeChange).toHaveBeenCalledWith('auction');
  });
});
