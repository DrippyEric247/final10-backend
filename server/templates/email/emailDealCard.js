/**
 * Email-safe, already-unwrapped Deal Card V2.
 * Table layout and inline styles only — no pack wrap, reveal, or 3D flip.
 * Marketplace-specific labels stay in MARKETPLACE_MARKS so another marketplace
 * can be added without changing the card structure.
 */

const { escapeHtml, formatMoney, pickNumber, resolveEmailProductImageUrl } = require('./emailTemplateUtils');
const { marketplaceLabel, normalizeMarketplace } = require('../../lib/dealCardDeepLink');

const RARITY_LABELS = Object.freeze({
  common: 'Common',
  rare: 'Rare',
  epic: 'Epic',
  legendary: 'Legendary',
  mythic: 'Mythic',
});

const MARKETPLACE_MARKS = Object.freeze({
  ebay: {
    label: 'eBay',
    html:
      '<span style="font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:bold;letter-spacing:0.2px;">' +
      '<span style="color:#e53238;">e</span><span style="color:#0064d2;">b</span>' +
      '<span style="color:#f5af02;">a</span><span style="color:#86b817;">y</span></span>',
  },
});

function marketplaceMarkHtml(marketplace) {
  const id = normalizeMarketplace(marketplace) || 'ebay';
  const mark = MARKETPLACE_MARKS[id];
  if (mark) return mark.html;
  const label = marketplaceLabel(id) || id;
  return `<span style="font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:bold;color:#f8fafc;">${escapeHtml(label)}</span>`;
}

function evidenceRarityLabel(input = {}) {
  if (input.rarityEvidence !== true) return null;
  const tier = String(input.rarityTier || '').trim().toLowerCase();
  return RARITY_LABELS[tier] || null;
}

function sellerFeedbackLine(input = {}) {
  const percent = pickNumber(input.sellerFeedbackPercent);
  const count = pickNumber(input.sellerFeedbackCount);
  if (percent == null || percent < 0 || percent > 100) return null;
  const pct = percent % 1 === 0 ? String(Math.round(percent)) : percent.toFixed(1);
  if (count != null && count > 0) {
    return `${pct}% positive (${Math.round(count).toLocaleString('en-US')} ratings)`;
  }
  return `${pct}% positive`;
}

function shippingLine(input = {}) {
  const summary = String(input.shippingSummary || input.shippingStatus || '').trim();
  if (!summary) return null;
  if (/^see listing/i.test(summary) || /^shipping details/i.test(summary)) return null;
  return summary;
}

function auctionEndLine(input = {}) {
  if (!input.isAuction) return null;
  const raw = input.auctionEndsAt || input.itemEndDate || input.endTime;
  if (!raw) return null;
  const when = new Date(raw);
  if (Number.isNaN(when.getTime())) return null;
  return when.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
    timeZone: 'UTC',
  });
}

function priceLabel(input = {}) {
  const raw = input.currentPrice ?? input.price;
  if (typeof raw === 'string' && /^\$\d/.test(raw.trim())) return raw.trim();
  return formatMoney(raw, 'Price on listing');
}

function statusBanner(input = {}) {
  const status = String(input.listingStatus || '').trim().toLowerCase();
  if (status === 'sold') return 'This listing has sold.';
  if (status === 'expired') return 'This auction has ended.';
  if (status === 'unavailable') return 'This listing is no longer available.';
  return null;
}

function factRow(label, value) {
  if (!value) return '';
  return `
    <tr>
      <td style="padding:4px 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#c4b5d8;width:38%;">${escapeHtml(label)}</td>
      <td style="padding:4px 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#f8fafc;font-weight:bold;">${escapeHtml(value)}</td>
    </tr>`;
}

/**
 * @param {object} input listing snapshot plus viewDealUrl and coinImageUrl
 * @returns {string} email HTML
 */
function buildEmailDealCardHtml(input = {}) {
  const title = String(input.productTitle || input.title || 'Listing').trim() || 'Listing';
  const imageUrl = resolveEmailProductImageUrl(input.productImage || input.imageUrl);
  const price = priceLabel(input);
  const condition = String(input.condition || '').trim();
  const rarity = evidenceRarityLabel(input);
  const feedback = sellerFeedbackLine(input);
  const shipping = shippingLine(input);
  const auctionEnd = auctionEndLine(input);
  const banner = statusBanner(input);
  const viewDealUrl = String(input.viewDealUrl || '').trim();
  const coinUrl = String(input.coinImageUrl || '').trim();
  const marketplace = normalizeMarketplace(input.marketplace) || 'ebay';

  const button = viewDealUrl
    ? `<a href="${escapeHtml(viewDealUrl)}" target="_blank" style="display:inline-block;width:100%;max-width:320px;padding:14px 22px;background:#f5b942;border-radius:999px;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:bold;color:#1a1028;text-decoration:none;text-align:center;">View Deal</a>`
    : `<span style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#f8fafc;">Open Final10 to review this listing.</span>`;

  return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#1a1028;border:2px solid #f5b942;border-radius:18px;">
    <tr>
      <td style="padding:14px 16px 8px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td align="left" valign="middle">${marketplaceMarkHtml(marketplace)}</td>
            <td align="right" valign="middle">
              ${coinUrl ? `<img src="${escapeHtml(coinUrl)}" alt="Savvy S" width="36" height="36" style="display:block;width:36px;height:36px;border:0;" />` : '<span style="font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:bold;color:#f5b942;">Savvy S</span>'}
            </td>
          </tr>
        </table>
      </td>
    </tr>
    ${banner ? `<tr><td style="padding:0 16px 8px;font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:bold;color:#f5b942;">${escapeHtml(banner)}</td></tr>` : ''}
    <tr>
      <td align="center" style="padding:4px 16px 10px;">
        <img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(title)}" width="280" style="display:block;width:100%;max-width:280px;height:auto;border:0;border-radius:12px;background:#140c22;" />
      </td>
    </tr>
    ${rarity ? `<tr><td align="center" style="padding:0 16px 8px;"><span style="display:inline-block;padding:4px 10px;border:1px solid #f5b942;border-radius:999px;font-family:Arial,Helvetica,sans-serif;font-size:11px;font-weight:bold;letter-spacing:0.6px;color:#f5b942;text-transform:uppercase;">${escapeHtml(rarity)}</span></td></tr>` : ''}
    <tr>
      <td style="padding:0 16px 8px;font-family:Arial,Helvetica,sans-serif;font-size:18px;font-weight:bold;color:#f8fafc;line-height:1.35;">${escapeHtml(title)}</td>
    </tr>
    <tr>
      <td style="padding:0 16px 6px;font-family:Arial,Helvetica,sans-serif;font-size:26px;font-weight:bold;color:#c084fc;">${escapeHtml(price)}</td>
    </tr>
    <tr>
      <td style="padding:0 16px 8px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          ${factRow('Condition', condition)}
          ${factRow('Shipping', shipping)}
          ${factRow('Seller feedback', feedback)}
          ${factRow('Auction ends', auctionEnd)}
        </table>
      </td>
    </tr>
    <tr>
      <td align="center" style="padding:8px 16px 18px;">${button}</td>
    </tr>
  </table>`;
}

function buildEmailDealCardText(input = {}) {
  const lines = [
    String(input.productTitle || input.title || 'Listing'),
    `Price: ${priceLabel(input)}`,
  ];
  const condition = String(input.condition || '').trim();
  if (condition) lines.push(`Condition: ${condition}`);
  const shipping = shippingLine(input);
  if (shipping) lines.push(`Shipping: ${shipping}`);
  const feedback = sellerFeedbackLine(input);
  if (feedback) lines.push(`Seller feedback: ${feedback}`);
  const auctionEnd = auctionEndLine(input);
  if (auctionEnd) lines.push(`Auction ends: ${auctionEnd}`);
  const rarity = evidenceRarityLabel(input);
  if (rarity) lines.push(`Card rarity: ${rarity}`);
  const banner = statusBanner(input);
  if (banner) lines.push(banner);
  if (input.viewDealUrl) lines.push(`View Deal: ${input.viewDealUrl}`);
  return lines.join('\n');
}

module.exports = {
  buildEmailDealCardHtml,
  buildEmailDealCardText,
  evidenceRarityLabel,
  sellerFeedbackLine,
  MARKETPLACE_MARKS,
};
