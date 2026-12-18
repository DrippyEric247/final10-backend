import '@testing-library/jest-dom';
import React from 'react';
import { render, screen } from '@testing-library/react';
import EbayAuthenticityGuaranteeBadge, {
  isEbayAuthenticityGuaranteeEligible,
} from '../EbayAuthenticityGuaranteeBadge';

function renderBadge(item) {
  return render(<EbayAuthenticityGuaranteeBadge item={item} />);
}

describe('EbayAuthenticityGuaranteeBadge', () => {
  test('renders only when the listing status is eligible', () => {
    renderBadge({
      authenticityGuaranteeStatus: 'eligible',
      qualifiedPrograms: ['AUTHENTICITY_GUARANTEE'],
    });
    expect(screen.getByTestId('ebay-authenticity-guarantee-badge')).toHaveTextContent(
      'eBay Authenticity Guarantee'
    );
    expect(isEbayAuthenticityGuaranteeEligible({ authenticityGuaranteeStatus: 'eligible' })).toBe(
      true
    );
  });

  test('hides the badge for ineligible, unknown, mock, and stale records', () => {
    const hidden = [
      { authenticityGuaranteeStatus: 'ineligible', qualifiedPrograms: ['AUTHENTICITY_VERIFICATION'] },
      { authenticityGuaranteeStatus: 'ineligible', qualifiedPrograms: ['EBAY_PLUS'] },
      { authenticityGuaranteeStatus: 'unknown', qualifiedPrograms: ['AUTHENTICITY_GUARANTEE'] },
      { authenticityGuaranteeStatus: 'unknown', qualifiedPrograms: null },
      { qualifiedPrograms: ['AUTHENTICITY_GUARANTEE'] },
      {
        authenticityGuarantee: {
          description: 'Covered by Authenticity Guarantee',
          termsWebUrl: 'https://pages.ebay.com/authenticity-guarantee/',
        },
      },
      { title: 'Authenticity Guarantee sneakers' },
      {},
      null,
      undefined,
    ];

    for (const item of hidden) {
      const { unmount } = renderBadge(item);
      expect(screen.queryByTestId('ebay-authenticity-guarantee-badge')).not.toBeInTheDocument();
      expect(isEbayAuthenticityGuaranteeEligible(item)).toBe(false);
      unmount();
    }
  });
});
