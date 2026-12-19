const mongoose = require('mongoose');
const { getTierConfig, normalizeTier, normalizeBilling } = require('../config/subscriptionPlans');

function userHasPaidSearchBypass(user) {
  const { resolveUserEntitlements } = require('../services/userEntitlementService');
  const resolved = resolveUserEntitlements(user, null);
  return resolved.effectivePlan !== 'free';
}

const userSchema = new mongoose.Schema({
  firstName: String,
  lastName: String,
  username: { type: String, unique: true },
  email:    { type: String, unique: true },
  // Optional for social-only accounts (Google/Apple). Email/password users still set it.
  password: String,
  /** SHA-256 hash of the one-time password reset token (never store raw token). */
  passwordResetTokenHash: { type: String, default: null, select: false },
  /** When the reset token expires (30 minutes from issue). */
  passwordResetExpiresAt: { type: Date, default: null, select: false },

  // ---- social / OAuth identity ----
  /** Primary/last sign-in method: 'email' | 'google' | 'apple'. */
  provider: { type: String, default: 'email' },
  /** Google subject id (stable per Google account). */
  googleId: { type: String, default: null, index: true, sparse: true },
  /** Apple subject id (stable per Apple account). */
  appleId: { type: String, default: null, index: true, sparse: true },
  /** True once a provider (or our own verification flow) confirms the email. */
  emailVerified: { type: Boolean, default: false },
  dealCardFlipTutorialSeen: { type: Boolean, select: false },
  /** Avatar URL from the social provider, when available. */
  profileImage: { type: String, default: null },
  /** All linked sign-in providers so one account can use several login methods. */
  authProviders: {
    type: [
      {
        provider: { type: String },
        providerId: { type: String },
        email: { type: String, default: null },
        linkedAt: { type: Date, default: Date.now },
      },
    ],
    default: [],
  },

  // Legacy profile points (non-wallet). Prefer savvyPoints for new economy flows.
  points: { type: Number, default: 0 },
  /** Canonical Savvy wallet balance — mutate only via savvyBalanceService. */
  savvyPoints: { type: Number, default: 0 },
  /**
   * @deprecated Mirror of savvyPoints for legacy APIs. Kept in sync by savvyBalanceService.
   * Will be removed in Phase 2 after client migration.
   */
  pointsBalance: { type: Number, default: 0 },
  /** Lifetime Savvy earned (credits only; debits do not reduce). */
  lifetimePointsEarned: { type: Number, default: 0 },
  /** Discount credits + premium days from Savvy store redemptions. */
  savvyCredits: {
    creditCents: { type: Number, default: 0 },
    premiumDays: { type: Number, default: 0 },
  },
  /** Community hub mission claim audit trail. */
  communityMissionClaims: [{
    missionId: { type: String },
    periodKey: { type: String },
    cadence: { type: String },
    amount: { type: Number, default: 0 },
    idempotencyKey: { type: String },
    claimedAt: { type: Date, default: Date.now },
  }],
  badges: [{ type: String }],                         // user badges/achievements
  trial: {                                            // trial information
    isActive: { type: Boolean, default: false },
    endsAt: Date
  },
  lastDailyClaim: { type: String, default: null },    // YYYY-MM-DD format
  lastLoginDay: { type: String, default: null },      // UTC YYYY-MM-DD for streak
  loginStreakDays: { type: Number, default: 0 },
  longestStreak: { type: Number, default: 0 },
  /** Daily streak inventory: shields, eggs, milestone history */
  dailyStreak: {
    scoutShields: { type: Number, default: 0 },
    scoutEggs: {
      common: { type: Number, default: 0 },
      rare: { type: Number, default: 0 },
      epic: { type: Number, default: 0 },
      legendary: { type: Number, default: 0 },
    },
    claimedMilestoneDays: [{ type: Number }],
    claimedComebackTiers: [{ type: String }],
    legacyLoyalistUnlocked: { type: Boolean, default: false },
    shieldsConsumed: { type: Number, default: 0 },
    streakShieldActiveUntil: { type: Date, default: null },
    loginSkipHistory: {
      type: [
        {
          idempotencyKey: String,
          source: String,
          days: Number,
          fromStreak: Number,
          toStreak: Number,
          milestonesGranted: mongoose.Schema.Types.Mixed,
          at: Date,
        },
      ],
      default: [],
    },
  },
  /** Easter Egg Challenge — active objective state (hidden challenges stay admin-only). */
  easterChallenge: {
    activeChallengeId: { type: String, default: null },
    activeChallengeStartedAt: { type: Date, default: null },
    activeChallengeExpiresAt: { type: Date, default: null },
    activeChallengeProgress: { type: Number, default: 0 },
    activeChallengeTarget: { type: Number, default: 0 },
    activeChallengeObjective: { type: String, default: null },
    completedChallengeIds: [{ type: String }],
    claimedChallengeIds: [{ type: String }],
    activationHistory: {
      type: [
        {
          idempotencyKey: String,
          challengeId: String,
          activatedAt: Date,
          expiresAt: Date,
        },
      ],
      default: [],
    },
  },
  /** Savvy Perk Machine — spins, egg inventory, tokens */
  perkMachine: {
    lastFreeSpinDay: { type: String, default: null },
    /** Last completed Perk Machine spin — authoritative for spin cooldown + heat inactivity reset. */
    lastSpinAt: { type: Date, default: null },
    /** Atomic spin lock — cleared after spin completes or TTL expires. */
    spinLockUntil: { type: Date, default: null },
    /** Spin Heat anti-abuse pricing tier index (0 = 1x … 5 = 10x). */
    spinHeatTierIndex: { type: Number, default: 0 },
    /** UTC timestamp when max heat cooldown ends and pricing resets to 1x. */
    spinHeatCooldownUntil: { type: Date, default: null },
    lastHatchAt: { type: Date, default: null },
    extraFreeSpins: { type: Number, default: 0 },
    scoutUpgrades: { type: Number, default: 0 },
    eggInventory: {
      common: { type: Number, default: 0 },
      rare: { type: Number, default: 0 },
      epic: { type: Number, default: 0 },
      legendary: { type: Number, default: 0 },
      mythic: { type: Number, default: 0 },
      extraFreeSpin: { type: Number, default: 0 },
    },
    tokens: {
      battlePassXp15: { type: Number, default: 0 },
      savvyLevelXp15: { type: Number, default: 0 },
      savvyMultiplier15: { type: Number, default: 0 },
      /** Free 3-slot spin token (from supply drops). */
      paid3Spin: { type: Number, default: 0 },
      /** Free 2-slot spin tokens (from Epic egg hatches). */
      paid2Spin: { type: Number, default: 0 },
      /** Max Supply Drop activation tokens. */
      maxSupplyDrop: { type: Number, default: 0 },
  // Battle Pass tier skip tokens.
      battlePassTierSkip: { type: Number, default: 0 },
    },
    /** Mythic free Perk Machine hour — paid spins cost 0 Savvy while active. */
    freePerkSpinUntil: { type: Date, default: null },
    /** Egg Haul grant audit trail (idempotency). */
    eggHaulGrants: {
      type: [
        {
          idempotencyKey: String,
          grantedAt: Date,
          distribution: mongoose.Schema.Types.Mixed,
          totalEggs: Number,
        },
      ],
      default: [],
    },
    /** Timed boosts activated from inventory tokens: { [key]: { activatedAt, expiresAt } } */
    activeBoosts: { type: mongoose.Schema.Types.Mixed, default: {} },
    /** Guaranteed multiplier applied to the NEXT perk machine spin only (0 = none). */
    nextSpinGuaranteedMultiplier: { type: Number, default: 0 },
    /** When true, the next Max Supply Drop activation pays double. */
    nextSupplyDropDouble: { type: Boolean, default: false },
    /** Personal timed-event tokens the player owns but has not activated yet. */
    timedEventTokens: {
      type: [
        {
          id: String,
          kind: String, // 'doubleXp' | 'savvySale'
          label: String,
          icon: String,
          durationMs: Number,
          acquiredAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    /** Active personal timed events: { [kind]: { activatedAt, expiresAt } } */
    personalEvents: { type: mongoose.Schema.Types.Mixed, default: {} },
    callingCardDrops: { type: Number, default: 0 },
    spinHistory: {
      type: [
        {
          spinId: String,
          mode: String,
          slots: Number,
          savvyCost: Number,
          originalSavvyCost: { type: Number, default: null },
          savvySaleApplied: { type: Boolean, default: false },
          savvySaleSavings: { type: Number, default: 0 },
          savvyWon: { type: Number, default: 0 },
          rewards: mongoose.Schema.Types.Mixed,
          createdAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    /** Egg Exchange Chamber — fusion cooldown + transaction log */
    lastExchangeAt: { type: Date, default: null },
    eggExchangeHistory: {
      type: [
        {
          exchangeId: String,
          exchangeType: String,
          fromTier: String,
          toTier: String,
          eggsSpent: Number,
          savvySpent: Number,
          outputLabel: String,
          createdAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    /** Spins toward next Scout Flight Tournament Ticket (resets on award). */
    ticketSpinProgress: { type: Number, default: 0 },
    /** Perk Machine Nuke Event — lifetime progression + active timed event. */
    nuke: {
      lifetimeQualifyingSpins: { type: Number, default: 0 },
      nukeEventsTriggered: { type: Number, default: 0 },
      totalNukeBonusEarned: { type: Number, default: 0 },
      highestNukeMultiplierAchieved: { type: Number, default: 0 },
      lastActivationAt: { type: Date, default: null },
      lastCompletionAt: { type: Date, default: null },
      milestonesSeen: [{ type: String }],
      processedSpinIds: [{ type: String }],
      activeEvent: { type: mongoose.Schema.Types.Mixed, default: null },
      lastRunSummary: { type: mongoose.Schema.Types.Mixed, default: null },
      history: { type: [mongoose.Schema.Types.Mixed], default: [] },
    },
  },
  /**
   * Scout Flight lifetime stats. Nuke Flight Streak proof-of-completion lives
   * here so future cosmetics, contracts, and leaderboards can read it without
   * scanning the run collection.
   */
  scoutFlightStats: {
    hasTriggeredScoutFlightNuke: { type: Boolean, default: false },
    nukeFlightsTriggered: { type: Number, default: 0 },
    longestSurvivalMs: { type: Number, default: 0 },
    longestNukeSurvivalMs: { type: Number, default: 0 },
    highestNukeMultiplier: { type: Number, default: 0 },
    bestNukeScore: { type: Number, default: 0 },
    totalNukeBonusSavvy: { type: Number, default: 0 },
    firstNukeAt: { type: Date, default: null },
    lastNukeAt: { type: Date, default: null },
    /** Practice-mode Nuke experience is tracked separately and never pays out. */
    practiceNukeFlights: { type: Number, default: 0 },
  },
  /** Beta live-event placeholder inventory (Scout Flight tickets, beacons, etc.) */
  eventInventory: {
    scoutFlightTicket: { type: Number, default: 0 },
    callingCardPlaceholder: { type: Number, default: 0 },
    rareScoutFlightRoute: { type: Number, default: 0 },
    mythicSupplyBeacon: { type: Number, default: 0 },
  },
  /** Cross-app contract telemetry for Savvy Universe objectives */
  contractsMeta: {
    appOpens: [
      {
        appId: String,
        day: String,
        at: { type: Date, default: Date.now },
      },
    ],
  },
  /** Scout Support / Deal Streak progression */
  scoutSupport: {
    dealStreakCount: { type: Number, default: 0 },
    scoutSupportProgress: { type: Number, default: 0 },
    scoutSupportMilestonesClaimed: [{ type: Number }],
    milestonesReady: [
      {
        milestone: Number,
        label: String,
        icon: String,
        rewardType: String,
        unlockedAt: { type: Date, default: Date.now },
      },
    ],
    dealStreakHistory: [
      {
        action: String,
        meta: mongoose.Schema.Types.Mixed,
        createdAt: { type: Date, default: Date.now },
      },
    ],
  },
  /** Account-level qualifying deal streak (verified purchases/wins) */
  dealStreak: {
    currentDealStreak: { type: Number, default: 0 },
    longestDealStreak: { type: Number, default: 0 },
    totalQualifiedDeals: { type: Number, default: 0 },
    lastQualifiedDealAt: { type: Date, default: null },
    latestQualifiedDealId: { type: String, default: null },
    streakStartedAt: { type: Date, default: null },
    streakUpdatedAt: { type: Date, default: null },
    streakMilestonesClaimed: [{ type: Number }],
    streakHistory: [
      {
        dealId: String,
        category: String,
        source: String,
        counted: { type: Boolean, default: true },
        skipReason: String,
        at: { type: Date, default: Date.now },
      },
    ],
    nuke: {
      activeCategory: { type: String, default: null },
      activeStreak: { type: Number, default: 0 },
      longestByCategory: { type: mongoose.Schema.Types.Mixed, default: {} },
      completedChallenges: [
        {
          challengeId: String,
          category: String,
          camoItemId: String,
          completedAt: { type: Date, default: Date.now },
          rewardGranted: { type: Boolean, default: false },
        },
      ],
      pendingCelebration: {
        challengeId: String,
        title: String,
        category: String,
        categoryName: String,
        camoItemId: String,
        camoName: String,
        target: Number,
        completedAt: Date,
      },
    },
  },
  /** Universal Quantum Egg legacy — cross-app Savvy Universe ownership */
  quantumLegacy: {
    unlocked: { type: Boolean, default: false },
    unlockedAt: { type: Date, default: null },
    discoveredAt: { type: Date, default: null },
    achievementId: { type: String, default: null },
    originatingApp: { type: String, default: null },
    dealStreakAtUnlock: { type: Number, default: null },
    profileLevelAtUnlock: { type: Number, default: null },
    prestigeAtUnlock: { type: Number, default: null },
    pendingReveal: { type: Boolean, default: false },
    universal: { type: Boolean, default: true },
    crossApp: { type: Boolean, default: true },
  },
  /** Recent Max Supply Drop claims for profile/history */
  supplyDropClaimHistory: [
    {
      dropId: String,
      rewardId: String,
      rewardLabel: String,
      claimedAt: { type: Date, default: Date.now },
    },
  ],
  /** Live event login reveal — activated per event instance */
  liveEventActivations: [
    {
      activationId: String,
      eventKey: String,
      dayKey: String,
      activatedAt: { type: Date, default: Date.now },
      explanationDismissedAt: { type: Date, default: null },
    },
  ],
  /** In-progress timed event participation (earnings accumulate here). */
  activeEventSummarySessions: [
    {
      sessionId: String,
      eventKey: String,
      eventTitle: String,
      multiplier: { type: Number, default: 1 },
      startedAt: { type: Date, default: Date.now },
      expiresAt: { type: Date, default: null },
      lastActivityAt: { type: Date, default: Date.now },
      participated: { type: Boolean, default: false },
      normalEarnings: { type: Number, default: 0 },
      eventEarnings: { type: Number, default: 0 },
      bonusEarned: { type: Number, default: 0 },
      optionalStats: { type: mongoose.Schema.Types.Mixed, default: {} },
    },
  ],
  /** Completed event summaries — shown once, then stored for Profile history. */
  eventSummaries: [
    {
      summaryId: String,
      eventKey: String,
      eventTitle: String,
      startedAt: Date,
      endedAt: Date,
      timeParticipatedMs: Number,
      normalEarnings: { type: Number, default: 0 },
      eventEarnings: { type: Number, default: 0 },
      bonusEarned: { type: Number, default: 0 },
      increasePercent: { type: Number, default: 0 },
      optionalStats: { type: mongoose.Schema.Types.Mixed, default: {} },
      summaryShownAt: { type: Date, default: null },
      dismissedAt: { type: Date, default: null },
      leaderboardClicked: { type: Boolean, default: false },
      rewardsClicked: { type: Boolean, default: false },
      upcomingEvent: { type: mongoose.Schema.Types.Mixed, default: null },
      createdAt: { type: Date, default: Date.now },
    },
  ],
  lastActive: Date,

  /** Permanent bonus added to the app-wide top multiplier bar (from egg hatches). */
  powerMultiplierBonus: { type: Number, default: 0 },
  /** Connected Savvy ecosystem apps — drives additive earnings bonus. */
  savvyEcosystem: {
    savvyTrip: { type: Boolean, default: false },
    ezStay: { type: Boolean, default: false },
    aiGo: { type: Boolean, default: false },
  },
  /** Timed Savvy earnings boosts (Mythic 3×, etc.) — server authoritative. */
  savvyEarningBoosts: {
    mythic3x: {
      multiplier: { type: Number },
      activatedAt: { type: Date },
      expiresAt: { type: Date },
    },
  },

  // ---- referrals ----
  referralCode: { type: String, unique: true },                 // the code they share (we set to their _id as string)
  referralCodeUsed: { type: String, default: null },            // the referral code they used when signing up
  referredBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },

  // simple daily cap counters for referrer
  referralDay:         { type: String, default: null },          // 'YYYY-MM-DD'
  referralCountToday:  { type: Number, default: 0 },

  // Savvy Points — flip rewards daily cap (free tier), UTC day key
  flipRewardsDay: { type: String, default: null },
  flipRewardsPointsToday: { type: Number, default: 0 },

  /** Savvy Shop / creator rewards daily cap (UTC), free tier */
  creatorRewardsDay: { type: String, default: null },
  creatorRewardsPointsToday: { type: Number, default: 0 },

  /** Flip Score gamification (Savvy flip rewards) */
  flipBestScoreEver: { type: Number, default: null },
  flipTotalCompleted: { type: Number, default: 0 },
  flipScoreLifetimeSum: { type: Number, default: 0 },

  // ---- creator attribution (Phase B) ----
  // creatorId: server-side User._id of the creator that drove this signup.
  creatorId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  // creatorHandle: cached username/handle for cheap rendering.
  creatorHandle: { type: String, default: null },
  // referralSource: bucket for analytics (creator|referral|campaign|deeplink|organic).
  referralSource: { type: String, default: 'organic', index: true },
  // attributedTo: free-form attribution slug for funnels (overrides bucket if set).
  attributedTo: { type: String, default: null, index: true },
  // creatorCodeApplied: the auto-applied creator code at signup, if any.
  creatorCodeApplied: { type: String, default: null },
  // attributionCampaign: utm_campaign / campaign tag at first touch.
  attributionCampaign: { type: String, default: null },
  // attributionLandingPath: first URL the user hit during attribution capture.
  attributionLandingPath: { type: String, default: null },
  // attributionCapturedAt: when attribution was first stamped.
  attributionCapturedAt: { type: Date, default: null },

  // ---- social fabric (Phase C) ----
  following: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  followers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  // Buyer-side watch + private-offer controls.
  watchlist: [{
    listingId: { type: String, index: true },
    title: { type: String, default: '' },
    image: { type: String, default: '' },
    url: { type: String, default: '' },
    sellerId: { type: String, default: '' },
    watchedAt: { type: Date, default: Date.now },
    mutedOffers: { type: Boolean, default: false },
    savvyAwardedAt: { type: Date, default: null },
    price: { type: Number, default: null },
    currency: { type: String, default: 'USD' },
    condition: { type: String, default: '' },
    brand: { type: String, default: '' },
    model: { type: String, default: '' },
    category: { type: String, default: '' },
    description: { type: String, default: '' },
    shipping: { type: String, default: '' },
    aspects: { type: mongoose.Schema.Types.Mixed, default: null },
    rarityTier: { type: String, default: '' },
    isAuction: { type: Boolean, default: false },
    endsAt: { type: Date, default: null },
    availabilityStatus: { type: String, default: 'Saved' },
    priceAlert: { type: Boolean, default: false },
    priceDrop: { type: mongoose.Schema.Types.Mixed, default: null },
    cardSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    liveCheckedAt: { type: Date, default: null },
  }],
  dealCardCollection: [{
    listingId: { type: String, index: true },
    title: { type: String, default: '' },
    image: { type: String, default: '' },
    url: { type: String, default: '' },
    rarityTier: { type: String, default: '' },
    brand: { type: String, default: '' },
    model: { type: String, default: '' },
    category: { type: String, default: '' },
    condition: { type: String, default: '' },
    description: { type: String, default: '' },
    aspects: { type: mongoose.Schema.Types.Mixed, default: null },
    currency: { type: String, default: 'USD' },
    cardSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    purchasePrice: { type: Number, default: null },
    purchaseDate: { type: Date, default: null },
    verificationStatus: {
      type: String,
      enum: ['pending_verification', 'verified'],
      default: 'pending_verification',
    },
    verificationMethod: { type: String, default: 'self_reported' },
    verificationTransactionId: { type: String, default: '' },
    pointsAwarded: { type: Number, default: 0 },
    marketEvidence: { type: mongoose.Schema.Types.Mixed, default: null },
    estimatedMarketValue: { type: Number, default: null },
    purchaseHistory: { type: [mongoose.Schema.Types.Mixed], default: [] },
    resaleHistory: { type: [mongoose.Schema.Types.Mixed], default: [] },
    heldStatus: { type: String, enum: ['held', 'resold'], default: 'held' },
    future: { type: mongoose.Schema.Types.Mixed, default: () => ({
      sellerCardConversion: 'not_started',
      recapEligible: true,
      showcaseEligible: true,
    }) },
    createdAt: { type: Date, default: Date.now },
  }],
  privateOfferInbox: [{
    offerId: { type: String, index: true },
    listingId: { type: String, index: true },
    promotionId: { type: mongoose.Schema.Types.ObjectId, ref: 'PromotedListing', default: null },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    title: { type: String, default: '' },
    image: { type: String, default: '' },
    discountPercent: { type: Number, default: 0 },
    quantityLimit: { type: Number, default: null },
    expiresAt: { type: Date, required: true },
    sentAt: { type: Date, default: Date.now },
    claimedAt: { type: Date, default: null },
    status: { type: String, enum: ['sent', 'claimed', 'expired'], default: 'sent' },
  }],
  notifications: [{
    kind: { type: String, default: 'system' },
    title: { type: String, default: '' },
    body: { type: String, default: '' },
    listingId: { type: String, default: '' },
    offerId: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now },
    readAt: { type: Date, default: null },
  }],
  /** Email when Savvy Scout matches an alert (requires ALERT_EMAIL_ENABLED + SMTP on server). */
  alertEmailOnMatch: { type: Boolean, default: false },
  // pinnedWins: ordered list of Auction ids the user has chosen to showcase.
  pinnedWins: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Auction' }],
  // weeklyStats: rolling weekly totals for compare cards. Reset by cron/usage.
  weeklyStats: {
    weekKey: { type: String, default: null },     // ISO week key e.g. '2026-W16'
    savvyEarned: { type: Number, default: 0 },
    winsCount: { type: Number, default: 0 },
    bestMovesFollowed: { type: Number, default: 0 },
  },

  // ---- subscription & search limits ----
  betaTester: { type: Boolean, default: false },
  foundingAccess: { type: Boolean, default: false },
  foundingTesterProgramCompleted: { type: Boolean, default: false },
  /** Founding Beta Calling Card slot (#001–#100), permanent once assigned. */
  founderNumber: { type: Number, min: 1, max: 100, unique: true, sparse: true },
  founderJoinedAt: { type: Date, default: null },
  betaAccessExpiresAt: { type: Date, default: null },
  /** One-time Savvy bonus for quality beta feedback (bug report). */
  betaFeedbackBonusGrantedAt: { type: Date, default: null },
  membershipTier: { 
    type: String, 
    enum: ['free', 'premium', 'pro'], 
    default: 'free' 
  },
  /** Mirrors membershipTier for legacy clients */
  tier: { type: String, default: null },
  plan: { type: String, default: null },
  subscriptionTier: { type: String, default: null },
  premium: { type: Boolean, default: false },
  membershipExpiresAt: { type: Date, default: null },
  subscription: {
    tier: { type: String, enum: ['free', 'core', 'pro', 'elite'], default: 'free' },
    billing: { type: String, enum: ['monthly', 'yearly'], default: 'monthly' },
    multiplier: { type: Number, default: 1.0 },
    monthlyPriceLocked: { type: Number, default: 0 },
    yearlyPriceLocked: { type: Number, default: 0 },
    renewalDate: { type: Date, default: null },
    earlyAdopter: { type: Boolean, default: false },
    badge: { type: String, default: '' },
  },
  earlyAdopterLocked: { type: Boolean, default: false },
  earlyAdopterOriginalPrice: {
    monthlyPrice: { type: Number, default: 0 },
    yearlyPrice: { type: Number, default: 0 },
    tier: { type: String, default: '' },
  },
  subscriptionMetrics: [{
    event: { type: String, default: '' },
    tier: { type: String, default: '' },
    billing: { type: String, default: '' },
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
    createdAt: { type: Date, default: Date.now },
  }],
  subscriptionExpires: Date,
  /** Last Stripe payment intent applied to premium (idempotent confirm). */
  lastProcessedPremiumPaymentIntentId: { type: String, default: null },
  subscriptionEnd: Date,  // Alternative subscription end date
  isPremium: { type: Boolean, default: false },
  hasClaimedCommunityReward: { type: Boolean, default: false },
  
  /** Savvy Scout monthly goals — completion bonus claim tracking (one per month). */
  scoutMonthlyGoals: {
    completionBonusClaimedMonths: [{ type: String }],
    lastCompletionBonusMonthKey: { type: String, default: null },
    lastCompletionBonusAt: { type: Date, default: null },
    lastCompletionBonusAmount: { type: Number, default: 0 },
    lastActivitySnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
  },

  /** Rolling monthly activity counters for Scout Goals (UTC month key). */
  monthlyActivity: {
    monthKey: { type: String, default: null },
    alertsCreated: { type: Number, default: 0 },
    bestMovesUsed: { type: Number, default: 0 },
    bestMoveActiveDays: { type: Number, default: 0 },
    savvyEarned: { type: Number, default: 0 },
    battlePassTier: { type: Number, default: 0 },
    streakDaysClaimed: { type: Number, default: 0 },
    eggsActivated: { type: Number, default: 0 },
    loginDays: { type: Number, default: 0 },
    reportOpened: { type: Boolean, default: false },
  },

  /** Lifetime Egg rarity mastery — independent of current egg inventory. */
  eggCamoProgress: {
    lifetimeCollected: {
      common: { type: Number, default: 0 },
      rare: { type: Number, default: 0 },
      epic: { type: Number, default: 0 },
      legendary: { type: Number, default: 0 },
      mythic: { type: Number, default: 0 },
    },
    unlockedCamos: {
      woodland: { type: Boolean, default: false },
      tiger: { type: Boolean, default: false },
      arctic: { type: Boolean, default: false },
      gold: { type: Boolean, default: false },
      diamond: { type: Boolean, default: false },
      darkNebula: { type: Boolean, default: false },
    },
    unlockHistory: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    collectionMastered: { type: Boolean, default: false },
    collectionMasteredAt: { type: Date, default: null },
    backfilledAt: { type: Date, default: null },
    pendingUnlockCelebrations: [{ type: String }],
  },

  /** Classified / Master Collection — six-camo Camo Locker mastery endgame. */
  masterClassifiedProgress: {
    collectionMastered: { type: Boolean, default: false },
    collectionMasteredAt: { type: Date, default: null },
    /** Sequential mint across all Master Collection earners. */
    collectionSerialNumber: { type: Number, default: null },
    savvyBonusGranted: { type: Boolean, default: false },
    shoeTicketState: {
      type: String,
      default: 'LOCKED',
      enum: [
        'LOCKED',
        'EARNED',
        'REDEEMABLE',
        'SUBMITTED',
        'APPROVED',
        'IN_CUSTOMIZATION',
        'SHIPPED_BACK',
        'COMPLETED',
      ],
    },
    /** Immutable snapshot at legitimate Master unlock — never rewritten. */
    unlockSnapshot: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    completionData: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
  },

  // ---- community stats ----
  totalTransactions: { type: Number, default: 0 },  // For time saved calculation
  
  // search usage tracking
  searchUsage: {
    day: { type: String, default: null },           // 'YYYY-MM-DD'
    searchesToday: { type: Number, default: 0 },
    lastSearchReset: { type: Date, default: Date.now }
  },

  /** Server-authoritative Best Move daily usage (Wave 2 closure). */
  bestMoveUsage: {
    day: { type: String, default: null },
    usedToday: { type: Number, default: 0 },
    lastUsedAt: { type: Date, default: null },
  },

  /** Wave 6 — tracks one-time/backfill normalization without altering gameplay. */
  dataNormalization: {
    version: { type: Number, default: 0 },
    lastRunAt: { type: Date, default: null },
    source: { type: String, default: null },
    flags: { type: [String], default: [] },
  },

  /** Client-reported Scout action rate limits (Wave 4). */
  scoutClientActionDaily: {
    day: { type: String, default: null },
    counts: { type: mongoose.Schema.Types.Mixed, default: {} },
    idempotencyKeys: { type: [String], default: [] },
  },

  /** Processed Scout dedupe keys — prevents hook + retry double-count (Wave 4). */
  scoutActionDedupe: {
    keys: { type: [String], default: [] },
  },
  
  // search limits per tier
  dailySearchLimit: { type: Number, default: 5 },   // free users get 5 searches per day
  
  // ad-watching system
  adWatching: {
    day: { type: String, default: null },           // 'YYYY-MM-DD'
    adsWatchedToday: { type: Number, default: 0 },
    maxAdsPerDay: { type: Number, default: 3 },     // max 3 ads per day
    searchesPerAd: { type: Number, default: 5 },    // 5 searches per ad watched
    lastAdReset: { type: Date, default: Date.now() }
  },

  // daily tasks system
  dailyTasks: {
    day: { type: String, default: null },           // 'YYYY-MM-DD'
    lastReset: { type: Date, default: Date.now() },
    completed: {
      dailyLogin: { type: Boolean, default: false },
      searchProduct: { type: Boolean, default: false },
      watchAds: { type: Number, default: 0 },       // track ads watched for task
      shareApp: { type: Number, default: 0 },       // track app shares
      shareProduct: { type: Number, default: 0 },   // track product shares
      socialPost: { type: Boolean, default: false }
    },
    pointsEarned: { type: Number, default: 0 },
    allTasksCompleted: { type: Boolean, default: false }
  },

  // ---- eBay OAuth integration ----
  ebayAuth: {
    refreshToken: { type: String, default: null },           // eBay OAuth refresh token
    accessToken: { type: String, default: null },            // Current access token (temporary)
    tokenExpiresAt: { type: Date, default: null },           // When access token expires
    scopes: [{ type: String }],                              // Granted OAuth scopes
    lastTokenRefresh: { type: Date, default: null },         // Last time token was refreshed
    isConnected: { type: Boolean, default: false },          // Whether eBay account is connected
    connectedAt: { type: Date, default: null }               // When eBay account was connected
  },

  // ---- Admin & Role Management ----
  role: { 
    type: String, 
    enum: ['user', 'admin', 'superadmin'], 
    default: 'user' 
  },
  adminPermissions: {
    canManageShield: { type: Boolean, default: false },
    canManageUsers: { type: Boolean, default: false },
    canManagePromotions: { type: Boolean, default: false },
    canManagePayments: { type: Boolean, default: false },
    canViewAnalytics: { type: Boolean, default: false }
  },

  // ---- Final10 progression / cosmetics (server source of truth) ----
  premiumTier: {
    type: String,
    enum: ['free', 'premium', 'pro'],
    default: 'free',
  },
  leaderboardScore: { type: Number, default: 0 },
  currentStreak: { type: Number, default: 0 },
  /** Season-style power multiplier (1 = baseline). */
  powerMultiplier: { type: Number, default: 1 },
  /** Battle Pass / event soundtrack ownership — server-authoritative. */
  unlockedSoundtrackIds: [{ type: String }],
  /** Selected menu music track (must be in unlockedSoundtrackIds). */
  menuMusicTrackId: { type: String, default: null },
  equippedCosmetics: {
    emblemId: { type: String, default: 'sigil_starter' },
    callingCardId: { type: String, default: 'card_default' },
    titleId: { type: String, default: null },
  },

  // ---- Owner moderation ----
  isBanned: { type: Boolean, default: false },
  bannedAt: { type: Date, default: null },
  banReason: { type: String, default: null },

  // ---- Owner Grants (Owner Perks) ----
  ownerGrants: [{
    type: {
      type: String,
      enum: ['points', 'lifetime_subscription', 'premium_subscription', 'revoke_lifetime_subscription']
    },
    amount: Number,
    reason: String,
    grantedBy: String,
    grantedAt: { type: Date, default: Date.now }
  }],
}, { timestamps: true });

userSchema.pre('save', function syncPremiumTier(next) {
  if (this.isModified('membershipTier')) {
    this.premiumTier = this.membershipTier;
  }
  next();
});

userSchema.methods.hasFoundingTesterAccess = function hasFoundingTesterAccess() {
  const hasFlag = Boolean(this.betaTester || this.foundingAccess);
  if (!hasFlag) return false;
  if (!this.betaAccessExpiresAt) return true;
  return new Date(this.betaAccessExpiresAt) > new Date();
};

// Method to check if user can perform a search
userSchema.methods.canSearch = function() {
  const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
  if (this.hasFoundingTesterAccess()) {
    return { canSearch: true, remaining: 'unlimited' };
  }
  
  // Paid subscribers have unlimited searches
  if (userHasPaidSearchBypass(this)) {
    return { canSearch: true, remaining: 'unlimited' };
  }
  
  // Check if it's a new day (reset counters)
  if (this.searchUsage.day !== today) {
    this.searchUsage.day = today;
    this.searchUsage.searchesToday = 0;
    this.searchUsage.lastSearchReset = new Date();
  }
  
  if (this.adWatching.day !== today) {
    this.adWatching.day = today;
    this.adWatching.adsWatchedToday = 0;
    this.adWatching.lastAdReset = new Date();
  }
  
  // Calculate total available searches (base + ad-earned)
  const baseSearches = this.dailySearchLimit;
  const adEarnedSearches = this.adWatching.adsWatchedToday * this.adWatching.searchesPerAd;
  const totalAvailable = baseSearches + adEarnedSearches;
  const remaining = totalAvailable - this.searchUsage.searchesToday;
  
  return { 
    canSearch: remaining > 0, 
    remaining: Math.max(0, remaining),
    limit: totalAvailable,
    used: this.searchUsage.searchesToday,
    baseLimit: baseSearches,
    adEarned: adEarnedSearches,
    canWatchAds: this.adWatching.adsWatchedToday < this.adWatching.maxAdsPerDay
  };
};

// Method to increment search count
userSchema.methods.incrementSearchCount = function() {
  const today = new Date().toISOString().split('T')[0];
  if (this.hasFoundingTesterAccess()) {
    return;
  }
  
  // Don't increment for paid subscribers
  if (userHasPaidSearchBypass(this)) {
    return;
  }
  
  if (this.searchUsage.day !== today) {
    this.searchUsage.day = today;
    this.searchUsage.searchesToday = 0;
  }
  
  this.searchUsage.searchesToday += 1;
  return this.save();
};

// Method to upgrade to premium
userSchema.methods.upgradeToPremium = function(durationMonths = 1) {
  this.membershipTier = 'premium';
  const expirationDate = new Date();
  expirationDate.setMonth(expirationDate.getMonth() + durationMonths);
  this.subscriptionExpires = expirationDate;
  return this.save();
};

// Method to check if subscription is active
userSchema.methods.isSubscriptionActive = function() {
  const { resolveUserEntitlements } = require('../services/userEntitlementService');
  const resolved = resolveUserEntitlements(this, null);
  return resolved.effectivePlan !== 'free';
};

// Method to check if user can watch ads
userSchema.methods.canWatchAd = function() {
  const today = new Date().toISOString().split('T')[0];
  if (this.hasFoundingTesterAccess()) {
    return { canWatch: false, reason: 'Founding testers already have full unlimited access' };
  }
  
  // Paid subscribers don't need to watch ads
  if (userHasPaidSearchBypass(this)) {
    return { canWatch: false, reason: 'Premium users have unlimited searches' };
  }
  
  // Check if it's a new day (reset counter)
  if (this.adWatching.day !== today) {
    this.adWatching.day = today;
    this.adWatching.adsWatchedToday = 0;
    this.adWatching.lastAdReset = new Date();
  }
  
  const remainingAds = this.adWatching.maxAdsPerDay - this.adWatching.adsWatchedToday;
  
  return {
    canWatch: remainingAds > 0,
    remainingAds: Math.max(0, remainingAds),
    maxAdsPerDay: this.adWatching.maxAdsPerDay,
    adsWatchedToday: this.adWatching.adsWatchedToday,
    searchesPerAd: this.adWatching.searchesPerAd
  };
};

// Method to record ad completion
userSchema.methods.completeAdWatch = function() {
  const today = new Date().toISOString().split('T')[0];
  if (this.hasFoundingTesterAccess()) {
    this.adWatching.adsWatchedToday += 1;
    return this.save();
  }
  
  // Check if it's a new day (reset counter)
  if (this.adWatching.day !== today) {
    this.adWatching.day = today;
    this.adWatching.adsWatchedToday = 0;
    this.adWatching.lastAdReset = new Date();
  }
  
  // Paid subscribers may watch ads for daily tasks without search benefits
  if (userHasPaidSearchBypass(this)) {
    this.adWatching.adsWatchedToday += 1;
    return this.save();
  }
  
  // Check if user can watch more ads (for free users)
  if (this.adWatching.adsWatchedToday >= this.adWatching.maxAdsPerDay) {
    throw new Error('Daily ad limit reached');
  }
  
  // Increment ad count
  this.adWatching.adsWatchedToday += 1;
  
  return this.save();
};

// Method to reset daily tasks (called at midnight)
userSchema.methods.resetDailyTasks = function() {
  const today = new Date().toISOString().split('T')[0];
  
  if (this.dailyTasks.day !== today) {
    this.dailyTasks.day = today;
    this.dailyTasks.lastReset = new Date();
    this.dailyTasks.completed = {
      dailyLogin: false,
      searchProduct: false,
      watchAds: 0,
      shareApp: 0,
      shareProduct: 0,
      socialPost: false,
      useVideoScanner: false,
      searchLocalDeals: false
    };
    this.dailyTasks.pointsEarned = 0;
    this.dailyTasks.allTasksCompleted = false;
  }
  
  return this;
};

// Method to get daily tasks status
userSchema.methods.getDailyTasks = function() {
  this.resetDailyTasks();
  
  const tasks = {
    dailyLogin: {
      name: 'Daily Login',
      description: 'Log in to claim your daily points',
      points: 50,
      completed: this.dailyTasks.completed.dailyLogin,
      icon: '🏠'
    },
    searchProduct: {
      name: 'Search for a Product',
      description: 'Search for any product to earn points',
      points: 25,
      completed: this.dailyTasks.completed.searchProduct,
      icon: '🔍'
    },
    watchAds: {
      name: 'Watch 5 Ads',
      description: 'Watch 5 ads to earn bonus points',
      points: 100,
      completed: this.dailyTasks.completed.watchAds >= 5,
      progress: this.dailyTasks.completed.watchAds,
      target: 5,
      icon: '📺'
    },
    shareApp: {
      name: 'Share App with 3 Users',
      description: 'Share the app with 3 different users',
      points: 300,
      completed: this.dailyTasks.completed.shareApp >= 3,
      progress: this.dailyTasks.completed.shareApp,
      target: 3,
      icon: '📱'
    },
    shareProduct: {
      name: 'Share a Product',
      description: 'Share a product you searched with someone',
      points: 75,
      completed: this.dailyTasks.completed.shareProduct >= 1,
      progress: this.dailyTasks.completed.shareProduct,
      target: 1,
      icon: '🔗'
    },
    socialPost: {
      name: 'Post on Social Media',
      description: 'Post a #StayEarning #StaySavvy win on social media',
      points: 300,
      completed: this.dailyTasks.completed.socialPost,
      icon: '📢'
    },
    useVideoScanner: {
      name: 'Use AI Video Scanner',
      description: 'Use the AI video scanner to identify products',
      points: 20,
      completed: this.dailyTasks.completed.useVideoScanner,
      icon: '🤖'
    },
    searchLocalDeals: {
      name: 'Search for a Local Deal',
      description: 'Search for local deals on OfferUp and local marketplaces',
      points: 25,
      completed: this.dailyTasks.completed.searchLocalDeals,
      icon: '🏪'
    }
  };
  
  // Check if all tasks are completed
  const allCompleted = Object.values(tasks).every(task => task.completed);
  if (allCompleted && !this.dailyTasks.allTasksCompleted) {
    this.dailyTasks.allTasksCompleted = true;
    this.dailyTasks.pointsEarned += 1000;
  }
  
  return {
    tasks,
    totalPointsEarned: this.dailyTasks.pointsEarned,
    allTasksCompleted: this.dailyTasks.allTasksCompleted,
    bonusEligible: allCompleted
  };
};

userSchema.methods.grantAllTasksBonusIfEligible = async function grantAllTasksBonusIfEligible() {
  this.resetDailyTasks();
  const summary = this.getDailyTasks();
  if (!summary.allTasksCompleted) return null;
  const { grantDailyTaskSavvy } = require('../lib/dataAuthority/dailyTaskSavvy');
  return grantDailyTaskSavvy(this, {
    amount: 1000,
    taskKey: 'all_tasks_complete',
    rewardType: 'daily_task_bonus',
    note: 'All daily tasks completed bonus',
  });
};

// Method to complete daily login task (Savvy grants via savvyRewardService)
userSchema.methods.completeDailyLogin = async function() {
  const { claimDailyLoginReward } = require('../services/savvyRewardService');
  await claimDailyLoginReward(this);
  return this;
};

userSchema.methods.getSubscriptionTierConfig = function() {
  const { resolveUserEntitlements } = require('../services/userEntitlementService');
  const { planToSubscriptionTierId } = require('../config/canonicalPlans');
  const resolved = resolveUserEntitlements(this, null);
  const tier = planToSubscriptionTierId(resolved.effectivePlan);
  const billing = normalizeBilling(this.subscription?.billing || 'monthly');
  const cfg = getTierConfig(tier);
  return { ...cfg, tier, billing };
};

// Method to complete search product task
userSchema.methods.completeSearchTask = async function() {
  this.resetDailyTasks();
  
  if (!this.dailyTasks.completed.searchProduct) {
    this.dailyTasks.completed.searchProduct = true;
    this.dailyTasks.pointsEarned += 25;
    const { grantDailyTaskSavvy } = require('../lib/dataAuthority/dailyTaskSavvy');
    await grantDailyTaskSavvy(this, {
      amount: 25,
      taskKey: 'search_product',
      note: 'Daily task: search product',
    });
    
    // Award XP for search task
    await this.awardXP(15, 'search_task');
    await this.updateLevelStats('totalSearches');
    await this.grantAllTasksBonusIfEligible();
    
    return this.save();
  }
  return Promise.resolve(this);
};

// Method to track ad watching for task
userSchema.methods.trackAdForTask = async function() {
  this.resetDailyTasks();
  
  // Check if user can watch ads (for daily task purposes)
  const adCheck = this.canWatchAd();
  if (!adCheck.canWatch && !userHasPaidSearchBypass(this)) {
    throw new Error(adCheck.reason);
  }
  
  if (this.dailyTasks.completed.watchAds < 5) {
    this.dailyTasks.completed.watchAds += 1;
    
    if (this.dailyTasks.completed.watchAds === 5) {
      this.dailyTasks.pointsEarned += 50;
      const { grantDailyTaskSavvy } = require('../lib/dataAuthority/dailyTaskSavvy');
      await grantDailyTaskSavvy(this, {
        amount: 50,
        taskKey: 'watch_ads_5',
        note: 'Daily task: watch 5 ads',
      });
    }
    
    // Award XP for watching ads
    await this.awardXP(10, 'ad_watch');
    await this.updateLevelStats('totalAdsWatched');
    await this.grantAllTasksBonusIfEligible();
    
    return this.save();
  }
  return Promise.resolve(this);
};

// Method to track app sharing
userSchema.methods.trackAppShare = async function() {
  this.resetDailyTasks();
  
  if (this.dailyTasks.completed.shareApp < 3) {
    this.dailyTasks.completed.shareApp += 1;
    
    // Award points when reaching milestones
    if (this.dailyTasks.completed.shareApp === 3) {
      this.dailyTasks.pointsEarned += 300;
      const { grantDailyTaskSavvy } = require('../lib/dataAuthority/dailyTaskSavvy');
      await grantDailyTaskSavvy(this, {
        amount: 300,
        taskKey: 'share_app_3',
        note: 'Daily task: share app 3 times',
      });
    }
    
    // Award XP for sharing app
    await this.awardXP(20, 'app_share');
    await this.updateLevelStats('totalShares');
    await this.grantAllTasksBonusIfEligible();
    
    return this.save();
  }
  return Promise.resolve(this);
};

// Method to track product sharing
userSchema.methods.trackProductShare = async function() {
  this.resetDailyTasks();
  
  if (this.dailyTasks.completed.shareProduct < 1) {
    this.dailyTasks.completed.shareProduct += 1;
    this.dailyTasks.pointsEarned += 75;
    const { grantDailyTaskSavvy } = require('../lib/dataAuthority/dailyTaskSavvy');
    await grantDailyTaskSavvy(this, {
      amount: 75,
      taskKey: 'share_product',
      note: 'Daily task: share product',
    });
    
    // Award XP for sharing product
    await this.awardXP(15, 'product_share');
    await this.updateLevelStats('totalShares');
    await this.grantAllTasksBonusIfEligible();
    
    return this.save();
  }
  return Promise.resolve(this);
};

// Method to complete social media post task
userSchema.methods.completeSocialPost = async function() {
  this.resetDailyTasks();
  
  if (!this.dailyTasks.completed.socialPost) {
    this.dailyTasks.completed.socialPost = true;
    this.dailyTasks.pointsEarned += 300;
    const { grantDailyTaskSavvy } = require('../lib/dataAuthority/dailyTaskSavvy');
    await grantDailyTaskSavvy(this, {
      amount: 300,
      taskKey: 'social_post',
      note: 'Daily task: social post',
    });
    
    // Award XP for social media post
    await this.awardXP(30, 'social_post');
    await this.updateLevelStats('totalSocialPosts');
    await this.grantAllTasksBonusIfEligible();
    
    return this.save();
  }
  return Promise.resolve(this);
};

// Method to complete video scanner task
userSchema.methods.completeVideoScannerTask = async function() {
  this.resetDailyTasks();
  
  if (!this.dailyTasks.completed.useVideoScanner) {
    this.dailyTasks.completed.useVideoScanner = true;
    this.dailyTasks.pointsEarned += 20;
    const { grantDailyTaskSavvy } = require('../lib/dataAuthority/dailyTaskSavvy');
    await grantDailyTaskSavvy(this, {
      amount: 20,
      taskKey: 'video_scanner',
      note: 'Daily task: video scanner',
    });
    
    // Award XP for using video scanner
    await this.awardXP(10, 'video_scanner');
    await this.updateLevelStats('totalVideoScans');
    await this.grantAllTasksBonusIfEligible();
    
    return this.save();
  }
  return Promise.resolve(this);
};

// Method to complete local deals search task
userSchema.methods.completeLocalDealsTask = async function() {
  this.resetDailyTasks();
  
  if (!this.dailyTasks.completed.searchLocalDeals) {
    this.dailyTasks.completed.searchLocalDeals = true;
    this.dailyTasks.pointsEarned += 25;
    const { grantDailyTaskSavvy } = require('../lib/dataAuthority/dailyTaskSavvy');
    await grantDailyTaskSavvy(this, {
      amount: 25,
      taskKey: 'local_deals',
      note: 'Daily task: local deals search',
    });
    
    // Award XP for searching local deals
    await this.awardXP(12, 'local_deals_search');
    await this.updateLevelStats('totalLocalDealsSearches');
    await this.grantAllTasksBonusIfEligible();
    
    return this.save();
  }
  return Promise.resolve(this);
};

// Method to generate referral link
userSchema.methods.generateReferralLink = async function() {
  // Ensure user has a referral code
  if (!this.referralCode) {
    this.referralCode = this._id.toString();
    await this.save();
  }
  
  const baseUrl = process.env.CLIENT_URL || 'http://localhost:3000';
  return `${baseUrl}/signup?ref=${this.referralCode}`;
};

// Method to get referral stats
userSchema.methods.getReferralStats = async function() {
  const referralLink = await this.generateReferralLink();
  return {
    referralCode: this.referralCode,
    referralLink: referralLink,
    totalReferrals: this.referralCountToday || 0,
    dailyReferrals: this.referralCountToday || 0,
    referredBy: this.referredBy
  };
};

  // Method to track referral
  userSchema.methods.trackReferral = function() {
    const today = new Date().toISOString().split('T')[0];

    if (this.referralDay !== today) {
      this.referralDay = today;
      this.referralCountToday = 0;
    }

    this.referralCountToday += 1;
    return this.save();
  };

  // Method to award XP for task completion
  userSchema.methods.awardXP = async function(xpAmount, source = 'task_completion', options = {}) {
    const { grantProfileXp } = require('../services/profileXpService');
    const { utcDayKey } = require('../config/savvyRewards');
    const idempotencyKey =
      options.idempotencyKey ||
      `profile_xp:${this._id}:${source}:${options.sourceId || utcDayKey()}:${xpAmount}`;
    return grantProfileXp(this, {
      amount: xpAmount,
      source,
      idempotencyKey,
      sourceId: options.sourceId,
      metadata: options.metadata,
      sessionId: options.sessionId,
      eventId: options.eventId,
      multiplier: options.multiplier,
      sessionTitle: options.sessionTitle,
      sessionTrigger: options.sessionTrigger,
      eventSummaryId: options.eventSummaryId,
    });
  };

  // Method to get level information
  userSchema.methods.getLevelInfo = async function() {
    const { getProfileProgress } = require('../services/profileXpService');
    const progress = await getProfileProgress(this._id);
    const UserLevel = require('./UserLevel');
    const userLevel = await UserLevel.getUserLevelInfo(this._id);
    return {
      currentLevel: progress.profileLevel,
      totalXP: progress.profileXp,
      lifetimeProfileXp: progress.lifetimeProfileXp,
      prestige: progress.prestige,
      rankName: progress.rankName,
      rankColor: progress.rankColor,
      lastLevelUpAt: progress.lastLevelUpAt,
      xpToNextLevel: progress.xpToNext,
      xpProgress: progress.xpProgress,
      xpPercent: progress.xpPercent,
      xpInfo: userLevel.getXPForCurrentLevel(),
      accountProgression: progress.accountProgression,
      milestones: progress.milestones,
      stats: userLevel.stats,
    };
  };

  // Method to update level stats
  userSchema.methods.updateLevelStats = async function(statType, increment = 1) {
    const UserLevel = require('./UserLevel');
    const userLevel = await UserLevel.getUserLevelInfo(this._id);
    return await userLevel.updateStats(statType, increment);
  };

  // ---- eBay OAuth Helper Methods ----

  // Method to set eBay OAuth tokens
  userSchema.methods.setEbayTokens = function(tokenData) {
    // Handle both object parameter and individual parameters for backward compatibility
    const { accessToken, refreshToken, expiresIn, scopes = [] } = tokenData;
    
    this.ebayAuth.accessToken = accessToken;
    this.ebayAuth.refreshToken = refreshToken;
    this.ebayAuth.tokenExpiresAt = new Date(Date.now() + (expiresIn * 1000));
    this.ebayAuth.scopes = scopes;
    this.ebayAuth.lastTokenRefresh = new Date();
    this.ebayAuth.isConnected = true;
    this.ebayAuth.connectedAt = this.ebayAuth.connectedAt || new Date();
    return this.save();
  };

  // Method to check if eBay access token is valid (not expired)
  userSchema.methods.isEbayTokenValid = function() {
    if (!this.ebayAuth.accessToken || !this.ebayAuth.tokenExpiresAt) {
      return false;
    }
    // Add 5 minute buffer to account for clock skew
    const bufferTime = 5 * 60 * 1000; // 5 minutes in milliseconds
    return new Date() < new Date(this.ebayAuth.tokenExpiresAt.getTime() - bufferTime);
  };

  // Method to check if user has eBay connected
  userSchema.methods.hasEbayConnected = function() {
    return this.ebayAuth.isConnected && !!this.ebayAuth.refreshToken;
  };

  // Method to check if user has required eBay scopes
  userSchema.methods.hasEbayScope = function(requiredScope) {
    if (!this.ebayAuth.scopes || this.ebayAuth.scopes.length === 0) {
      return false;
    }
    return this.ebayAuth.scopes.includes(requiredScope);
  };

  // Method to check if user has buy/browse permissions
  userSchema.methods.hasEbayBuyBrowsePermissions = function() {
    const requiredScopes = ['https://api.ebay.com/oauth/api_scope', 'https://api.ebay.com/oauth/api_scope/buy.item.feed'];
    return requiredScopes.every(scope => this.hasEbayScope(scope));
  };

  // Method to get eBay auth status
  userSchema.methods.getEbayAuthStatus = function() {
    return {
      isConnected: this.hasEbayConnected(),
      hasValidToken: this.isEbayTokenValid(),
      scopes: this.ebayAuth.scopes || [],
      hasBuyBrowsePermissions: this.hasEbayBuyBrowsePermissions(),
      tokenExpiresAt: this.ebayAuth.tokenExpiresAt,
      lastTokenRefresh: this.ebayAuth.lastTokenRefresh,
      connectedAt: this.ebayAuth.connectedAt,
      needsRefresh: this.hasEbayConnected() && !this.isEbayTokenValid()
    };
  };

  // Method to clear eBay auth (disconnect)
  userSchema.methods.clearEbayAuth = function() {
    this.ebayAuth = {
      refreshToken: null,
      accessToken: null,
      tokenExpiresAt: null,
      scopes: [],
      lastTokenRefresh: null,
      isConnected: false,
      connectedAt: null
    };
    return this.save();
  };

  // Method to update access token (for token refresh)
  userSchema.methods.updateEbayAccessToken = function(accessToken, expiresIn) {
    this.ebayAuth.accessToken = accessToken;
    this.ebayAuth.tokenExpiresAt = new Date(Date.now() + (expiresIn * 1000));
    this.ebayAuth.lastTokenRefresh = new Date();
    return this.save();
  };

// Static method to find user by eBay refresh token
userSchema.statics.findByEbayRefreshToken = function(refreshToken) {
  return this.findOne({ 'ebayAuth.refreshToken': refreshToken });
};

// Static method to find users with expired eBay tokens that need refresh
userSchema.statics.findUsersWithExpiredEbayTokens = function() {
  return this.find({
    'ebayAuth.isConnected': true,
    'ebayAuth.refreshToken': { $exists: true, $ne: null },
    'ebayAuth.tokenExpiresAt': { $lt: new Date() }
  });
};

// Static method to process referral signup (delegates to referralService)
userSchema.statics.processReferralSignup = async function processReferralSignup(userId, referralCode, opts = {}) {
  const { processReferralByCode } = require('../services/referralService');
  const newUser = await this.findById(userId);
  if (!newUser) {
    throw new Error('User not found');
  }
  const result = await processReferralByCode({
    referee: newUser,
    referralCode,
    ip: opts.ip || '',
    ua: opts.ua || '',
  });
  if (result.reason === 'invalid_referral_code') {
    throw new Error('Invalid referral code');
  }
  return {
    referrer: result.referrerUsername || null,
    newUser: newUser.username,
    referrerPoints: result.referrerSavvy || 0,
    newUserPoints: result.refereeSavvy || 0,
    referrerSavvy: result.referrerSavvy || 0,
    refereeSavvy: result.refereeSavvy || 0,
    duplicate: Boolean(result.duplicate),
    granted: Boolean(result.granted),
    blocked: Boolean(result.blocked),
    capped: Boolean(result.capped),
  };
};

// Admin helper methods
userSchema.methods.isAdmin = function() {
  return this.role === 'admin' || this.role === 'superadmin';
};

userSchema.methods.isSuperAdmin = function() {
  return this.role === 'superadmin';
};

userSchema.methods.canManageShield = function() {
  return this.role === 'superadmin' || (this.role === 'admin' && Boolean(this.adminPermissions?.canManageShield));
};

userSchema.methods.canManageUsers = function() {
  return this.role === 'superadmin' || (this.role === 'admin' && Boolean(this.adminPermissions?.canManageUsers));
};

userSchema.methods.canManagePromotions = function() {
  return this.role === 'superadmin' || (this.role === 'admin' && Boolean(this.adminPermissions?.canManagePromotions));
};

userSchema.methods.canManagePayments = function() {
  return this.role === 'superadmin' || (this.role === 'admin' && Boolean(this.adminPermissions?.canManagePayments));
};

userSchema.methods.canViewAnalytics = function() {
  return this.role === 'superadmin' || (this.role === 'admin' && Boolean(this.adminPermissions?.canViewAnalytics));
};

// Static method to create superadmin
userSchema.statics.createSuperAdmin = async function(username, email, password) {
  const bcrypt = require('bcryptjs');
  
  const existingAdmin = await this.findOne({ 
    $or: [{ role: 'superadmin' }, { email }] 
  });
  
  if (existingAdmin) {
    throw new Error('Superadmin already exists or email is taken');
  }
  
  const hashedPassword = await bcrypt.hash(password, 12);
  
  const superAdmin = new this({
    username,
    email,
    password: hashedPassword,
    role: 'superadmin',
    adminPermissions: {
      canManageShield: true,
      canManageUsers: true,
      canManagePromotions: true,
      canManagePayments: true,
      canViewAnalytics: true
    },
    membershipTier: 'pro',
    isPremium: true
  });
  
  return superAdmin.save();
};

// Static method to get superadmin
userSchema.statics.getSuperAdmin = function() {
  return this.findOne({ role: 'superadmin' });
};

// ---- Phase B: attribution helpers ------------------------------------------

/**
 * Resolve the creator user from a handle/username/code, return their _id and
 * canonical handle. Returns { id, handle } or { id: null, handle: null }.
 */
userSchema.statics.resolveCreatorIdentity = async function (handleOrCode) {
  if (!handleOrCode) return { id: null, handle: null };
  const raw = String(handleOrCode).trim();
  if (!raw) return { id: null, handle: null };

  // Match against username (case-insensitive) first.
  let candidate = await this.findOne({
    username: { $regex: '^' + raw.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&') + '$', $options: 'i' }
  }).select('_id username').lean();

  if (!candidate) {
    // Fall back to looking up by referralCode (which we set to the user _id).
    candidate = await this.findOne({ referralCode: raw }).select('_id username').lean();
  }

  if (!candidate) return { id: null, handle: null };
  return { id: candidate._id, handle: candidate.username || null };
};

/**
 * Apply Phase B attribution payload to a user document. Safe to call with
 * partial / null payloads — only writes fields when provided.
 */
userSchema.methods.applyAttribution = async function (payload) {
  if (!payload || typeof payload !== 'object') return this;
  const User = this.constructor;
  const handle = payload.creatorHandle ? String(payload.creatorHandle).trim() : null;
  if (handle) {
    const ident = await User.resolveCreatorIdentity(handle);
    if (ident.id && String(ident.id) !== String(this._id)) {
      this.creatorId = ident.id;
      this.creatorHandle = ident.handle || handle;
    } else {
      // Still capture the handle even if we couldn't resolve the user yet.
      this.creatorHandle = handle;
    }
  }
  if (payload.creatorCode) this.creatorCodeApplied = String(payload.creatorCode);
  if (payload.campaign) this.attributionCampaign = String(payload.campaign);
  if (payload.source) this.referralSource = String(payload.source);
  if (payload.landingPath) this.attributionLandingPath = String(payload.landingPath).slice(0, 512);
  if (payload.capturedAt) {
    const ts = new Date(Number(payload.capturedAt));
    if (!Number.isNaN(ts.getTime())) this.attributionCapturedAt = ts;
  }
  // attributedTo defaults to the creator handle when present, else campaign.
  this.attributedTo = this.creatorHandle || this.attributionCampaign || this.attributedTo || null;
  return this.save();
};

// ---- Phase C: weekly stat helpers ------------------------------------------

function isoWeekKey(date = new Date()) {
  // ISO 8601 week-numbering year + week, e.g. "2026-W16".
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

userSchema.statics.isoWeekKey = isoWeekKey;

userSchema.methods.bumpWeeklyStat = async function (statName, increment = 1) {
  const key = isoWeekKey();
  if (!this.weeklyStats || this.weeklyStats.weekKey !== key) {
    this.weeklyStats = {
      weekKey: key,
      savvyEarned: 0,
      winsCount: 0,
      bestMovesFollowed: 0,
    };
  }
  if (typeof this.weeklyStats[statName] !== 'number') {
    this.weeklyStats[statName] = 0;
  }
  this.weeklyStats[statName] += Number(increment) || 0;
  return this.save();
};

module.exports = mongoose.model('User', userSchema);























