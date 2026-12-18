const NOT_SPECIFIED = "Not specified";

function clean(value) {
  if (value == null) return null;
  const text = String(value).replace(/\s+/g, " ").trim();
  return text || null;
}

function shown(value) {
  return clean(value) || NOT_SPECIFIED;
}

export function aspectMap(listing) {
  const aspects = {};
  const raw = listing?.aspects;
  if (Array.isArray(raw)) {
    raw.forEach((row) => {
      const name = clean(row?.name || row?.localizedName);
      const values = Array.isArray(row?.values)
        ? row.values.map((entry) => clean(entry?.value || entry)).filter(Boolean)
        : [];
      const value = clean(row?.value) || (values.length ? values.join(", ") : null);
      if (name && value) aspects[name.toLowerCase()] = value;
    });
  } else if (raw && typeof raw === "object") {
    Object.entries(raw).forEach(([key, value]) => {
      const text = clean(value);
      if (text) aspects[String(key).toLowerCase()] = text;
    });
  }
  return aspects;
}

function lookup(aspects, names) {
  for (const name of names) {
    if (aspects[name]) return aspects[name];
  }
  return null;
}

export function cardCategory(listing = {}, identity = {}) {
  const blob = `${listing.category || ""} ${identity.category || ""}`.toLowerCase();
  if (/sneaker|shoe|footwear/.test(blob)) return "sneakers";
  if (/cloth|apparel|shirt|pant|jean|dress|jacket|hoodie/.test(blob)) return "clothing";
  return "general";
}

function money(price, currency) {
  const amount = Number(price);
  if (!Number.isFinite(amount)) return null;
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: currency || "USD" }).format(amount);
  } catch {
    return `$${amount}`;
  }
}

function shippingText(listing) {
  const summary = clean(listing.shippingSummary);
  if (summary) return summary;
  if (listing.freeShipping === true || listing.shippingCost === 0) return "Free shipping";
  const cost = money(listing.shippingCost, listing.currency);
  return cost ? `Shipping ${cost}` : null;
}

function listingTitleText(intelligence) {
  const listing = intelligence?.listing || {};
  return (
    clean(listing.title)
    || clean(listing.name)
    || clean(listing.listingTitle)
    || clean(intelligence?.title)
    || null
  );
}

export function dealCardFrontFacts(intelligence) {
  const listing = intelligence?.listing || {};
  const identity = intelligence?.productIdentity || {};
  const aspects = aspectMap(listing);
  const category = cardCategory(listing, identity);
  const spec = (label, value) => ({ label, value: shown(value) });
  const specs = category === "clothing"
    ? [
        spec("Size", lookup(aspects, ["size", "clothing size"])),
        spec("Waist", lookup(aspects, ["waist", "waist size"])),
        spec("Inseam", lookup(aspects, ["inseam"])),
        spec("Fit", lookup(aspects, ["fit", "fit type"])),
      ]
    : category === "sneakers"
      ? [
          spec("Shoe size", lookup(aspects, ["shoe size", "us shoe size", "size"])),
          spec("Model", clean(identity.model) || lookup(aspects, ["model"])),
        ]
      : [spec("Category", clean(listing.category) || clean(identity.category))];

  const description = clean(listing.shortDescription);
  return {
    title: shown(listingTitleText(intelligence)),
    price: shown(money(listing.price, listing.currency)),
    brand: shown(clean(identity.brand) || lookup(aspects, ["brand"])),
    model: shown(clean(identity.model) || lookup(aspects, ["model"])),
    specs,
    condition: shown(listing.condition),
    description: description ? description.slice(0, 280) : NOT_SPECIFIED,
    shipping: shown(shippingText(listing)),
    category,
  };
}
