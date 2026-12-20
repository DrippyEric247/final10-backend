/**
 * Deal Card photos are shown at roughly 280–320 CSS pixels. eBay listing URLs
 * often point at s-l1600 originals, which decode into multi-megabyte bitmaps
 * and push iOS Safari into a memory-pressure reload after a handful of cards.
 */
const EBAY_SIZE = /\/s-l\d+(\.[a-zA-Z0-9]+)(?:\?.*)?$/i;
const CARD_EDGE = 800;

export function dealCardImageUrl(url, edge = CARD_EDGE) {
  const raw = String(url || "").trim();
  if (!raw) return "";
  const size = Number(edge) > 0 ? Math.round(Number(edge)) : CARD_EDGE;
  if (EBAY_SIZE.test(raw)) {
    return raw.replace(/\/s-l\d+(\.[a-zA-Z0-9]+)(?:\?.*)?$/i, `/s-l${size}$1`);
  }
  return raw;
}
