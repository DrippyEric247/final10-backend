/**
 * Public EyeSpySavvy universe demo content.
 * Simulated scenarios only. Nothing here is live inventory, a bid, or a payout.
 * Walkthrough `src` stays null until a real video file is supplied.
 */

export const DEMO_STORAGE_KEY = "eyespy_public_demo_v1";
export const STARTING_BALANCE = 250;
export const COMPLETION_BONUS = 1000;
export const POINTS_PER_ILLUSTRATIVE_DOLLAR = 100;
export const ESTIMATED_MINUTES = 16;
export const TRIP_ID = "SVY-DEMO-10482";

export const STEPS = [
  {
    id: "disconnected",
    title: "The disconnected world",
    headline: "We're more connected than ever. So why is everything still so disconnected?",
    summary: "See the everyday friction that shows up when apps, loyalty, prices, and proof do not travel together.",
    checklist: "Review how separate services make ordinary tasks harder.",
    help: "Open at least three problem cards. Each card is an example, not a claim that every company works this way.",
    videoTitle: "Walkthrough: the disconnected world",
    award: { key: "step:disconnected", amount: 40, label: "Explored the disconnected-world examples" },
  },
  {
    id: "discover",
    title: "Discover the Savvy Universe",
    headline: "One ecosystem. Multiple industries. One connected experience.",
    summary: "Savvy Core is the shared layer. Applications keep their own jobs and can still share progress, points, and context.",
    checklist: "Inspect how applications connect through the ecosystem map.",
    help: "Select at least two applications on the map to see what they share.",
    videoTitle: "Walkthrough: the Savvy Universe map",
    award: { key: "step:discover", amount: 40, label: "Explored the ecosystem map" },
  },
  {
    id: "apps",
    title: "Explore the connected apps",
    headline: "A directory of Savvy applications.",
    summary: "Some stations are simulated previews. Final10 is a real product, and this demo still uses sample listings only.",
    checklist: "Open an application and read how it connects.",
    help: "Choose any card. Try Demo opens a simulation or a clearly labeled preview.",
    videoTitle: "Walkthrough: the application directory",
    award: { key: "step:apps", amount: 50, label: "Opened a Savvy application preview" },
  },
  {
    id: "final10",
    title: "Experience Final10",
    headline: "Find the late-auction window.",
    summary: "Final10 helps people notice listings that are close to ending and lightly contested. These cards are demonstration data.",
    checklist: "Run a simulated Quick Snipe on a low-competition demo listing.",
    help: "Filter to low competition, open a listing, then press Simulate Quick Snipe. No bid leaves this demo.",
    videoTitle: "Walkthrough: simulated Final10",
    award: { key: "step:final10", amount: 30, label: "Finished the Final10 demonstration" },
  },
  {
    id: "value-lens",
    title: "Check Savvy value",
    headline: "The savviest value is not always the lowest price.",
    summary:
      "Compare demonstration PlayStation 5 options through two respected buyer paths — strict savings or long-term benefits — and see why Savvy changes the recommendation.",
    checklist: "Switch paths, adjust demo preferences, and confirm the recommendation for your priorities.",
    help: "Try both paths. Neither assumes income — only what you prioritize right now.",
    videoTitle: "Walkthrough: demo value comparison",
    award: { key: "step:value-lens", amount: 35, label: "Compared demo value across buyer paths" },
  },
  {
    id: "points",
    title: "Earn Savvy Points",
    headline: "One demo balance across the stations.",
    summary: "Eligible activity in different applications can add to the same rewards balance. Amounts here are simulated.",
    checklist: "Complete a simulated qualifying activity.",
    help: "Finish one activity card. The balance and history update only inside this demo.",
    videoTitle: "Walkthrough: demo Savvy Points",
    award: { key: "step:points", amount: 25, label: "Finished the points station" },
  },
  {
    id: "progression",
    title: "Power multiplier and status",
    headline: "THE MORE YOU PARTICIPATE, THE MORE YOU UNLOCK.",
    summary: "Savvy Points are the reward currency. Account rank is a separate progression track shared by eligible activity.",
    checklist: "Run the simulated status challenge.",
    help: "Pick a qualifying activity, choose an illustrative multiplier, then apply it. Redeeming points does not lower rank.",
    videoTitle: "Walkthrough: progression and multipliers",
    award: { key: "step:progression", amount: 0, label: "Finished the progression station" },
  },
  {
    id: "trip",
    title: "Connected travel",
    headline: "One trip, carried across the demo.",
    summary: "SavvyTrip, EzStay, dining, Final10, and route planning can reuse one Trip ID so the same plan does not have to be retyped.",
    checklist: "Choose a sample flight and a sample stay.",
    help: "Pick at least a flight and a hotel. The total is an estimate from sample prices, not a booking.",
    videoTitle: "Walkthrough: connected trip",
    award: { key: "step:trip", amount: 100, label: "Built a simulated connected trip" },
  },
  {
    id: "rewards",
    title: "Redeem Savvy Points",
    headline: "A simulated rewards marketplace.",
    summary: "100 demo points represent $1 in this demonstration only. Real values depend on the reward program and partner agreements.",
    checklist: "Open the marketplace and review a reward.",
    help: "Open a reward. Redeem only if the demo balance covers it. Nothing is purchased.",
    videoTitle: "Walkthrough: simulated rewards",
    award: { key: "step:rewards", amount: 20, label: "Reviewed the rewards marketplace" },
  },
  {
    id: "imagine",
    title: "Imagine the possibilities",
    headline: "NOW IMAGINE THIS WITH EVERY INDUSTRY AS STANDARD.",
    summary: "These industries are examples of what a connected ecosystem could include. They are not all live partnerships.",
    checklist: "Open three industries and see how a connection could work.",
    help: "Select three industry tiles. The language stays prospective on purpose.",
    videoTitle: "Walkthrough: the wider vision",
    award: { key: "step:imagine", amount: 40, label: "Reviewed the wider ecosystem vision" },
  },
];

export const PROBLEMS = [
  { id: "apps", title: "Too many disconnected apps", detail: "A trip, a purchase, and a meal can each demand a different login and a different history." },
  { id: "loyalty", title: "Fragmented loyalty programs", detail: "Points earned in one place often cannot be understood, let alone used, in the next." },
  { id: "prices", title: "Difficult price comparisons", detail: "The useful number is the total, and fees or bundles are easy to miss when each site shows a different slice." },
  { id: "fees", title: "Unexpected fees", detail: "A low headline price can change once baggage, resort, service, or delivery fees appear." },
  { id: "deals", title: "Deals that are difficult to verify", detail: "A badge that says “deal” is not the same as a price you can compare with evidence." },
  { id: "reviews", title: "Reviews without enough supporting evidence", detail: "Stars help, and they are stronger when the claim can be checked against details, dates, or receipts." },
  { id: "repeat", title: "Entering the same information again", detail: "Destination, dates, and party size get typed into flight, hotel, car, and dining tools separately." },
];

export const APPS = [
  {
    id: "eyespysavvy",
    name: "EyeSpySavvy",
    mark: "ES",
    status: "preview",
    description: "The public front door for exploring how the Savvy ecosystem fits together.",
    problem: "People should be able to understand the ecosystem before they create an account.",
    connects: ["Final10", "Savvy Points", "SavvyTrip"],
    demo: "directory",
  },
  {
    id: "final10",
    name: "Final10",
    mark: "F10",
    status: "live-product-simulated-here",
    description: "Auction timing tools that highlight listings near the end of their window.",
    problem: "Late auctions are easy to miss when listings, bid pressure, and countdowns live in separate views.",
    connects: ["Savvy Points", "EyeSpySavvy", "SavvyTrip"],
    demo: "final10",
  },
  {
    id: "savvytrip",
    name: "SavvyTrip",
    mark: "ST",
    status: "preview",
    description: "Trip planning that can share one Trip ID with lodging, dining, and essentials.",
    problem: "Travel research splits the same trip across sites that do not share context.",
    connects: ["EzStay", "BiteSavvy", "Final10", "AI-Go"],
    demo: "trip",
  },
  {
    id: "ezstay",
    name: "EzStay",
    mark: "EZ",
    status: "preview",
    description: "Lodging comparisons that keep amenities, location, and total price in one sample view.",
    problem: "Nightly rates hide resort fees and location tradeoffs.",
    connects: ["SavvyTrip", "Savvy Points"],
    demo: "trip",
  },
  {
    id: "bitesavvy",
    name: "BiteSavvy",
    mark: "BS",
    status: "preview",
    description: "Sample dining specials and grocery deals attached to a trip.",
    problem: "Food costs rarely show up in a trip total until the traveler is already there.",
    connects: ["SavvyTrip", "Savvy Rewards"],
    demo: "trip",
  },
  {
    id: "aigo",
    name: "AI-Go",
    mark: "AG",
    status: "preview",
    description: "A route and stops preview. This station does not give live navigation.",
    problem: "Getting between bookings is planned somewhere else, after the bookings are chosen.",
    connects: ["SavvyTrip", "EzStay"],
    demo: "trip",
  },
  {
    id: "points",
    name: "Savvy Points",
    mark: "SP",
    status: "simulated-economy",
    description: "The shared demo balance that qualifying stations can add to.",
    problem: "Rewards are hard to trust when every app has a private, unexplained balance.",
    connects: ["Final10", "SavvyTrip", "Savvy Rewards"],
    demo: "points",
  },
  {
    id: "rewards",
    name: "Savvy Rewards",
    mark: "SR",
    status: "simulated-marketplace",
    description: "A sample catalog with demo point prices and a simulated redemption.",
    problem: "People cannot tell what a point is worth, or where it can be used.",
    connects: ["Savvy Points", "BiteSavvy", "Final10"],
    demo: "rewards",
  },
  {
    id: "security",
    name: "Savvy Security",
    mark: "SS",
    status: "preview",
    description: "A preview of account protection ideas, such as spotting repeated data entry and unexpected charges.",
    problem: "Safety tools are usually separate from the shopping or travel decision they are meant to protect.",
    connects: ["EyeSpySavvy", "Savvy Points"],
    demo: "preview",
  },
  {
    id: "shop",
    name: "SavvyShop",
    mark: "SH",
    status: "preview",
    description: "A preview of how a shop could share rewards context with the rest of the ecosystem.",
    problem: "Retail rewards often stop at the store door.",
    connects: ["Savvy Points", "Savvy Rewards"],
    demo: "preview",
  },
];

export const LISTINGS = [
  { id: "pack", title: "Compact travel backpack", bid: 42, bidders: 3, endsInSec: 95, competition: "low", note: "Travel essential" },
  { id: "phones", title: "Noise-cancelling headphones", bid: 68, bidders: 11, endsInSec: 240, competition: "high", note: "Busy listing" },
  { id: "adapter", title: "Universal travel adapter", bid: 18, bidders: 2, endsInSec: 70, competition: "low", note: "Lightly contested" },
  { id: "duffel", title: "Weekend duffel", bid: 35, bidders: 6, endsInSec: 540, competition: "medium", note: "More time left" },
];

export const ACTIVITIES = [
  { id: "evidence", amount: 40, label: "Compared a sample price using listed fees", apps: ["EyeSpySavvy", "Final10"] },
  { id: "cross", amount: 55, label: "Checked one demo trip in two applications", apps: ["SavvyTrip", "EzStay"] },
  { id: "dining", amount: 35, label: "Saved a sample dining special", apps: ["BiteSavvy", "Savvy Rewards"] },
];

export const ACTIVITY_SET_BONUS = {
  key: "activity:set-bonus",
  amount: 45,
  label: "Simulated cross-app set bonus after three activities",
};

export const SNIPE_AWARD = { amount: 80, label: "Recorded a simulated Quick Snipe interest" };

export const TRIP_OPTIONS = {
  flight: [
    { id: "saver", label: "Saver sample fare", detail: "1 stop · carry-on only", amount: 186, fee: 35, feeLabel: "Checked bag, if added" },
    { id: "mid", label: "Nonstop sample fare", detail: "Nonstop · seat selection included in this sample", amount: 248, fee: 0, feeLabel: "" },
  ],
  stay: [
    { id: "city", label: "City hotel sample", detail: "Walkable sample neighborhood · breakfast not included", amount: 420, fee: 0, feeLabel: "" },
    { id: "airport", label: "Airport hotel sample", detail: "Shuttle in this sample · quieter late arrival", amount: 310, fee: 28, feeLabel: "Sample destination fee" },
    { id: "boutique", label: "Boutique sample stay", detail: "Closer to dining · higher nightly sample rate", amount: 510, fee: 42, feeLabel: "Sample resort fee" },
  ],
  car: [
    { id: "none", label: "No rental car", detail: "Transit and walking in this sample", amount: 24, fee: 0, feeLabel: "" },
    { id: "compact", label: "Compact rental sample", detail: "3 days · unlimited sample miles", amount: 146, fee: 18, feeLabel: "Sample facility fee" },
  ],
  dining: [
    { id: "special", label: "Neighborhood dinner special", detail: "Sample prix fixe for two", amount: 78, fee: 0, feeLabel: "" },
    { id: "grocery", label: "Grocery restock", detail: "Sample breakfast and snacks", amount: 46, fee: 0, feeLabel: "" },
  ],
  essential: [
    { id: "adapter", label: "Universal adapter from the Final10 demo", detail: "Uses the sample bid as a planning figure", amount: 18, fee: 0, feeLabel: "" },
    { id: "none", label: "No extra essential", detail: "Skip the accessory for this plan", amount: 0, fee: 0, feeLabel: "" },
  ],
  route: [
    { id: "fast", label: "Direct sample route", detail: "Fewer stops between hotel and airport", amount: 0, fee: 6, feeLabel: "Sample transit fare" },
    { id: "scenic", label: "Scenic sample route", detail: "Adds a waterfront stop in this preview", amount: 0, fee: 6, feeLabel: "Sample transit fare" },
  ],
};

export const REWARDS = [
  { id: "coffee", name: "Sample coffee credit", points: 500, note: "Illustrative partner credit. Not a live offer." },
  { id: "badge", name: "Demo explorer mark", points: 200, note: "A simulated profile mark for this demo only." },
  { id: "gear", name: "Travel accessory credit", points: 800, note: "Sample Final10-adjacent credit. No checkout." },
  { id: "dining", name: "Dining credit", points: 1200, note: "Shown so a short balance can be understood. May be out of reach." },
];

export const INDUSTRIES = [
  { id: "shopping", name: "Shopping", example: "A listing, a fee breakdown, and a reward balance could stay in one trail." },
  { id: "travel", name: "Travel", example: "Flights, lodging, and the ride between them could share one Trip ID." },
  { id: "dining", name: "Dining", example: "A reservation or grocery run could count toward the same trip total." },
  { id: "entertainment", name: "Entertainment", example: "Tickets and nearby plans could be compared without a second account." },
  { id: "technology", name: "Technology", example: "Device purchases could carry evidence and reward context together." },
  { id: "business", name: "Business services", example: "A shared profile could reduce repeat forms for participating services." },
  { id: "savings", name: "Savings", example: "Comparisons could prefer the total price and the proof behind it." },
  { id: "security", name: "Security", example: "Unexpected charges and repeated data entry could be easier to notice." },
  { id: "rewards", name: "Rewards", example: "Eligible activity in participating apps could land in one balance." },
];

export const VIDEOS = Object.fromEntries(
  STEPS.map((step) => [
    step.id,
    {
      stepId: step.id,
      title: step.videoTitle,
      src: null,
      poster: null,
      durationLabel: "Not uploaded yet",
    },
  ])
);

export function stepById(id) {
  return STEPS.find((step) => step.id === id) || null;
}

export function stepByIndex(index) {
  if (index <= 0) return null;
  return STEPS[index - 1] || null;
}
