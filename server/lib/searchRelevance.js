/**
 * eBay Search Relevance Parity V1.
 * The shopper's query is not rewritten with brands. Product-type profiles only
 * decide which Browse category to prefer and which unrelated listings to skip.
 * Price, discount, valuation and condition are never reasons to remove a listing.
 */

const MERCH = /\b(t-?shirts?|tees?\b|hoodies?|jackets?|sweatshirts?|jerseys?|posters?|stickers?|keychains?|phone cases?)\b/i;
const FOOTWEAR = /\b(sneakers?|shoes?|trainers?|cleats?|footwear|boots?)\b/i;
const ASKED_MERCH = /\b(shirt|tee|hoodie|jacket|poster|sticker|keychain|clothing|apparel|jersey|hat|cap)\b/i;

const PROFILES = [
  {
    id: 'clothing',
    test: (query) => /\b(clothing|apparel|shirts?|hoodies?|jackets?|jeans|tees?\b)\b/i.test(query) && !FOOTWEAR.test(query),
    categoryId: '',
    core: /\b(t-?shirts?|tees?\b|hoodies?|jackets?|jeans|pants|trousers|chinos|dresses?|gowns?|socks?|sweaters?|sweatshirts?|coats?|blazers?|suits?|skirts?|shorts|blouses?|polos?|cardigans?|vests?|leggings?|denim|camisoles?|outerwear|shirts?|overalls|rompers?|cargos?)\b/i,
    coreCategory: /\b(shirts?|hoodies?|jackets?|jeans|pants|dresses?|sweaters?|sweatshirts?)\b/i,
    drop: /\b(dolls?|barbie|american girl|lalaloopsy|18\s*inch|porch goose|microfiber|towels?|cleaning cloth|polishing cloth|stickers?|decals?|appliques?|embroidered patch|denim patch|fabric patches|iron on patch|sew on|repair kits?|posters?|print ads?|sweater shavers?|lint removers?|garment racks?|clothes organizers?|liquid dye|fabric dye|nikwax|waterproofer|remnants?|incontinence|ironing|donation bins?|drop boxes?|vacuum bags|vacuum seal|moth traps?|face masks?|washing machines?|power banks?|clothing outfits)\b/i,
    dropUnlessQuery: /\b(doll|towel|sticker|decal|dye|rack)\b/i,
    reason: 'unrelated_to_clothing',
  },
  {
    id: 'footwear',
    test: (query) => FOOTWEAR.test(query) || /\b(jordan|dunk|yeezy|air\s*max|air\s*force)\s*\d{0,2}\b/i.test(query),
    categoryId: '',
    core: /\b(sneakers?|shoes?|trainers?|cleats?|footwear|boots?|jordan|dunk|yeezy|air\s*max|air\s*force)\b/i,
    coreCategory: /shoe|sneaker|footwear|cleat|boot/i,
    drop: MERCH,
    dropUnlessQuery: ASKED_MERCH,
    reason: 'unrelated_apparel_or_merchandise',
  },
  {
    id: 'watch',
    test: (query) => /\b(watches?|rolex|omega|submariner|datejust|daytona|gmt-?master)\b/i.test(query),
    categoryId: '31387',
    core: /\b(watch|watches|rolex|omega|submariner|datejust|daytona|gmt|timepiece|oyster)\b/i,
    coreCategory: /watch/i,
    drop: /\b(box only|empty box|strap|watch band|replacement band|buckle|clasp|bezel insert|spring bars?|binoculars)\b/i,
    dropUnlessQuery: /\b(box|strap|band|buckle|clasp|bezel|insert)\b/i,
    reason: 'watch_accessory_or_box',
  },
  {
    id: 'console',
    test: (query) => /\b(ps5|playstation\s*5|ps4|playstation\s*4|xbox series\s*[xs]|nintendo switch)\b/i.test(query),
    categoryId: '139971',
    core: /\b(console|playstation|ps5|ps4|xbox|switch|disc|disk|digital edition|bundle)\b/i,
    coreCategory: /\bconsoles?\b/i,
    drop: /\b(skin|sticker|case|cover|cable|charger|dock|stand|headset|controller|faceplate|shell)\b/i,
    dropUnlessQuery: /\b(skin|sticker|case|cover|cable|charger|dock|stand|headset|controller|faceplate|shell)\b/i,
    reason: 'console_accessory',
  },
  {
    id: 'gpu',
    test: (query) => /\b(rtx\s*\d{3,4}|rx\s*\d{3,4}|geforce|radeon|graphics cards?|gpus?\b)\b/i.test(query),
    categoryId: '27386',
    core: /\b(rtx|rx\s*\d|geforce|radeon|graphics card|gpu|video card)\b/i,
    coreCategory: /graphics|video card|gpu/i,
    drop: /\b(cooler|backplate|cable|bracket|water\s*block|shroud|support bracket|fan only|thermal pad|laptop|notebook|alienware|legion|blade)\b/i,
    dropUnlessQuery: /\b(cooler|backplate|cable|bracket|water|shroud|fan|thermal)\b/i,
    reason: 'graphics_card_accessory',
  },
];

function matchSearchProfile(query) {
  const text = String(query || '').trim();
  if (!text) return null;
  return PROFILES.find((profile) => profile.test(text)) || null;
}

function listingText(item) {
  return {
    title: String(item?.title || ''),
    category: String(item?.primaryCategoryName || item?.categoryName || ''),
  };
}

function isRelevantListing(item, query, profile) {
  if (!profile || profile.passthrough) return { relevant: true, reason: '' };
  const { title, category } = listingText(item);
  const askedForDrop = profile.dropUnlessQuery.test(query);
  const inProductCategory = profile.coreCategory.test(category);
  const accessoryTitle = profile.drop.test(title);
  if (!askedForDrop && accessoryTitle && (profile.id === 'clothing' || !inProductCategory)) {
    return { relevant: false, reason: profile.reason };
  }
  if (profile.id === 'footwear' && !askedForDrop && !inProductCategory && MERCH.test(title)) {
    return { relevant: false, reason: profile.reason };
  }
  if (profile.id === 'footwear' && !askedForDrop && !inProductCategory && !profile.core.test(title)) {
    return { relevant: false, reason: profile.reason };
  }
  if (profile.id === 'clothing' && !askedForDrop && !inProductCategory && !profile.core.test(title)) {
    return { relevant: false, reason: profile.reason };
  }
  if (profile.id === 'console' && !askedForDrop && !inProductCategory && !/\b(console|digital edition|disc edition|cfi-?\d{4})\b/i.test(title)) {
    return { relevant: false, reason: profile.reason };
  }
  if (profile.id === 'watch' && /\bmovement\b/i.test(title) && !/\bwatch/i.test(title)) {
    return { relevant: false, reason: profile.reason };
  }
  if (profile.id === 'gpu') {
    const chip = String(query || '').match(/\b(?:rtx|rx|geforce)\s*(\d{3,4})\b/i);
    if (chip && !new RegExp(`\\b${chip[1]}\\b`, 'i').test(title)) {
      return { relevant: false, reason: 'different_gpu_model' };
    }
    if (chip && /\b(for parts|parts only|no core|no vram)\b/i.test(title) && !/\bparts?\b/i.test(query)) {
      return { relevant: false, reason: profile.reason };
    }
    if (!askedForDrop && !inProductCategory && !/\b(graphics card|video card|24\s*gb|gddr6x)\b/i.test(title)) {
      return { relevant: false, reason: profile.reason };
    }
  }
  return { relevant: true, reason: '' };
}

function applySearchRelevance(items, query) {
  const profile = matchSearchProfile(query);
  const list = Array.isArray(items) ? items : [];
  if (!profile || profile.passthrough) {
    return { profile: profile?.id || null, items: list, removed: [] };
  }
  const kept = [];
  const removed = [];
  const seen = new Set();
  for (const item of list) {
    const id = String(item?.itemId || item?.id || '');
    if (id && seen.has(id)) continue;
    if (id) seen.add(id);
    const verdict = isRelevantListing(item, query, profile);
    if (!verdict.relevant) {
      removed.push({
        itemId: id,
        title: String(item?.title || '').slice(0, 140),
        reason: verdict.reason,
      });
    } else {
      kept.push(item);
    }
  }
  return { profile: profile.id, items: kept, removed };
}

function preferredCategoryForQuery(query, explicitCategoryId) {
  const explicit = String(explicitCategoryId || '').trim();
  if (/^\d+$/.test(explicit)) return explicit;
  const profile = matchSearchProfile(query);
  if (!profile?.categoryId) return explicit;
  if (profile.dropUnlessQuery && profile.dropUnlessQuery.test(String(query || ''))) return explicit;
  return profile.categoryId;
}

module.exports = {
  matchSearchProfile,
  isRelevantListing,
  applySearchRelevance,
  preferredCategoryForQuery,
};
