import React from 'react';

type AuthenticityItem = {
  authenticityGuaranteeStatus?: string | null;
} | null | undefined;

/** Badge is shown only for a server-verified eligible listing. */
export function isEbayAuthenticityGuaranteeEligible(item: AuthenticityItem): boolean {
  return item?.authenticityGuaranteeStatus === 'eligible';
}

type Props = {
  item?: AuthenticityItem;
  className?: string;
};

export default function EbayAuthenticityGuaranteeBadge({ item, className = '' }: Props) {
  if (!isEbayAuthenticityGuaranteeEligible(item)) return null;

  return (
    <span
      className={`inline-flex items-center rounded-full border border-sky-300/50 bg-sky-500/15 px-2 py-0.5 text-[11px] font-bold text-sky-100 ${className}`.trim()}
      data-testid="ebay-authenticity-guarantee-badge"
      title="eBay confirms this listing is covered by Authenticity Guarantee"
    >
      eBay Authenticity Guarantee
    </span>
  );
}
