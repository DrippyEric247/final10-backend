/**
 * Savvy Scout — Monthly Report email (HTML + plain text).
 * Visual: Final10 dark app theme — #0B0B0F / #111218 / #171A22 with purple accents.
 */

const {
  escapeHtml,
  pick,
  pickNumber,
  formatMoney,
  formatSavvy,
  getClientBaseUrl,
  savvyScoutHeroImageUrl,
  final10LogoImageUrl,
  savvyScoutLogoImageUrl,
  savvyUniverseLogoImageUrl,
  emailBrandingFooterHtml,
  emailBrandingFooterText,
  monthlyReportHeroImageUrl,
  getEmailLinkBaseUrl,
  savvyCoinImageUrl,
} = require('./emailTemplateUtils');
const { buildDealCardDeepLink } = require('../../lib/dealCardDeepLink');
const { buildEmailDealCardHtml, buildEmailDealCardText } = require('./emailDealCard');
const { FINAL10_TAGLINE, FINAL10_EMAIL_SOCIALS } = require('../../config/final10Branding');
const { generateMonthlyScoutGoals, getMonthKey, monthLabelFromKey } = require('../../services/monthlyScoutGoalsService');

const COLORS = {
  bg: '#0B0B0F',
  container: '#111218',
  card: '#171A22',
  cardAlt: '#171A22',
  border: 'rgba(168, 85, 247, 0.32)',
  borderSoft: 'rgba(168, 85, 247, 0.16)',
  track: '#0B0B0F',
  green: '#4ade80',
  greenDeep: '#22c55e',
  gold: '#f5b942',
  goldGlow: 'rgba(245, 185, 66, 0.42)',
  purple: '#c084fc',
  purpleMid: '#a855f7',
  purpleDeep: '#7c3aed',
  purpleGlow: 'rgba(168, 85, 247, 0.35)',
  text: '#f8fafc',
  muted: '#cbd5e1',
  dim: '#94a3b8',
};

const GRADIENT_BTN = 'linear-gradient(90deg,#6d28d9,#a855f7)';
const GRADIENT_BTN_SHADOW = '0 4px 24px rgba(168,85,247,0.42)';

function purpleGlowSeparatorHtml(marginTop = '24px', marginBottom = '8px') {
  return `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:${marginTop};margin-bottom:${marginBottom};">
      <tr>
        <td style="height:1px;background:linear-gradient(90deg,transparent 0%,${COLORS.purpleDeep} 22%,${COLORS.purpleMid} 50%,${COLORS.purpleDeep} 78%,transparent 100%);font-size:0;line-height:0;">&nbsp;</td>
      </tr>
      <tr>
        <td style="padding:0;height:10px;font-size:0;line-height:0;background:linear-gradient(180deg,${COLORS.purpleGlow} 0%,transparent 100%);opacity:0.65;">&nbsp;</td>
      </tr>
    </table>`;
}

function final10GradientButton(label, href, padding = '16px 32px') {
  return `
    <table role="presentation" cellspacing="0" cellpadding="0" border="0">
      <tr>
        <td align="center" style="border-radius:12px;background:${GRADIENT_BTN};box-shadow:${GRADIENT_BTN_SHADOW};">
          <!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" href="${escapeHtml(href)}" style="height:48px;v-text-anchor:middle;width:220px;" arcsize="18%" fillcolor="#7c3aed" stroke="f"><w:anchorlock/><center style="color:#ffffff;font-family:Arial Black,Arial,sans-serif;font-size:13px;font-weight:900;">${escapeHtml(label)}</center></v:roundrect><![endif]-->
          <a href="${escapeHtml(href)}" target="_blank" style="display:inline-block;padding:${padding};background:${GRADIENT_BTN};border-radius:12px;font-family:Arial Black,Arial,Helvetica,sans-serif;font-size:13px;font-weight:900;color:#ffffff;text-decoration:none;letter-spacing:0.08em;text-transform:uppercase;mso-hide:all;">${escapeHtml(label)}</a>
        </td>
      </tr>
    </table>`;
}

function sectionHeading(label) {
  return `
    <div style="font-family:Arial Black,Arial,Helvetica,sans-serif;font-size:13px;font-weight:900;color:${COLORS.green};letter-spacing:0.1em;text-transform:uppercase;margin-bottom:14px;padding-left:2px;">
      ${label}
    </div>`;
}

const DEFAULT_STATS = Object.freeze([
  { key: 'savvyEarned', icon: '💰', label: 'Savvy Earned', format: 'savvy' },
  { key: 'bestMovesUsed', icon: '🎯', label: 'Best Moves Used', format: 'number' },
  { key: 'alertsCreated', icon: '🔔', label: 'Alerts Created', format: 'number' },
  { key: 'alertClicks', icon: '👆', label: 'Alert Clicks', format: 'number' },
  { key: 'currentStreak', icon: '🔥', label: 'Current Streak', format: 'days' },
  { key: 'battlePassTier', icon: '🎟️', label: 'Battle Pass Tier', format: 'number' },
  { key: 'eggsCollected', icon: '🥚', label: 'Eggs Collected', format: 'number' },
  { key: 'callingCardsEarned', icon: '🎖️', label: 'Calling Cards Earned', format: 'number' },
  { key: 'estimatedSavings', icon: '💵', label: 'Estimated Savings', format: 'money' },
  { key: 'membershipTier', icon: '⭐', label: 'Membership', format: 'text' },
]);

function buildDefaultBonusExpiresLabel() {
  const now = new Date();
  const expires = new Date(now.getFullYear(), now.getMonth() + 1, 15);
  return `Reward available until ${expires.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })}`;
}

function formatStatValue(stat, raw) {
  const format = stat.format || 'text';
  if (format === 'savvy') return formatSavvy(raw);
  if (format === 'money') {
    const n = pickNumber(raw);
    return n != null ? `$${Math.round(n).toLocaleString('en-US')}` : '—';
  }
  if (format === 'days') {
    const n = pickNumber(raw);
    return n != null ? `${Math.round(n)} Days` : '—';
  }
  if (format === 'number') {
    const n = pickNumber(raw);
    return n != null ? String(Math.round(n)) : '—';
  }
  return pick(raw, '—');
}

function normalizeAchievements(input) {
  if (!Array.isArray(input) || !input.length) return [];
  return input
    .filter(Boolean)
    .slice(0, 6)
    .map((a) => ({
      icon: pick(a.icon, '🏆'),
      title: pick(a.title, 'Achievement'),
      description: pick(a.description, ''),
    }));
}

function normalizeComingSoon(input) {
  const defaults = [
    { icon: '🎰', label: 'Perk Machine Rewards' },
    { icon: '🥚', label: 'New Egg Drops' },
    { icon: '🎟️', label: 'Battle Pass Rewards' },
    { icon: '🔥', label: 'Double Points Weekend' },
  ];
  if (!Array.isArray(input) || !input.length) return defaults;
  return input
    .filter(Boolean)
    .slice(0, 6)
    .map((item) => ({
      icon: pick(item.icon, '✨'),
      label: pick(item.label, 'Coming soon'),
    }));
}

function normalizeMonthlyReportData(input = {}) {
  const clientUrl = getEmailLinkBaseUrl();
  const stats = { ...input.stats, ...input };
  const monthLabel = pick(input.monthLabel, monthLabelFromKey(getMonthKey()));
  const reportYear = pickNumber(input.reportYear) || new Date().getFullYear();
  const streakCurrent = pickNumber(input.currentStreak ?? stats.currentStreak, 0) || 0;
  const streakGoal = pickNumber(input.nextGoalTarget ?? input.streakGoal, 60) || 60;
  const streakProgress = Math.max(0, Math.min(100, Math.round((streakCurrent / Math.max(1, streakGoal)) * 100)));
  const lightActivity = Boolean(input.lightActivity);

  const mockUser = {
    firstName: input.userName,
    membershipTier: String(input.membershipTier || 'free').toLowerCase() === 'premium' ? 'premium' : input.membershipTier,
    subscription: { tier: input.subscriptionTier || (input.membershipTier === 'Premium' ? 'core' : 'free') },
    scoutMonthlyGoals: input.scoutMonthlyGoals || { completionBonusClaimedMonths: [] },
    loginStreakDays: streakCurrent,
    monthlyActivity: {
      alertsCreated: pickNumber(input.alertsCreated, stats.alertsCreated, 0),
      bestMovesUsed: pickNumber(input.bestMovesUsed, stats.bestMovesUsed, 0),
      bestMoveActiveDays: pickNumber(input.bestMoveActiveDays, stats.bestMoveActiveDays, 0),
      savvyEarned: pickNumber(input.savvyEarned, stats.savvyEarned, 0),
      battlePassTier: pickNumber(input.battlePassTier, stats.battlePassTier, 0),
      streakDaysClaimed: pickNumber(input.streakDaysClaimedThisMonth, streakCurrent),
      eggsActivated: pickNumber(input.eggsActivated, stats.eggsActivated, 0),
      loginDays: pickNumber(input.loginDaysThisMonth, 0),
      reportOpened: Boolean(input.monthlyReportOpened),
    },
  };

  const activity = {
    alertsCreated: pickNumber(input.alertsCreated, stats.alertsCreated, 0),
    bestMovesUsed: pickNumber(input.bestMovesUsed, stats.bestMovesUsed, 0),
    bestMoveActiveDays: pickNumber(input.bestMoveActiveDays, stats.bestMoveActiveDays, 0),
    savvyEarned: pickNumber(input.savvyEarned, stats.savvyEarned, 0),
    battlePassTier: pickNumber(input.battlePassTier, stats.battlePassTier, 0),
    currentStreak: streakCurrent,
    streakDaysClaimedThisMonth: pickNumber(input.streakDaysClaimedThisMonth, streakCurrent),
    eggsActivated: pickNumber(input.eggsActivated, stats.eggsActivated, 0),
    eggsCollected: pickNumber(input.eggsCollected, stats.eggsCollected, 0),
    loginDaysThisMonth: pickNumber(input.loginDaysThisMonth, 0),
    monthlyReportOpened: Boolean(input.monthlyReportOpened),
    daysSinceLastActive: pickNumber(input.daysSinceLastActive, 0),
    accountAgeDays: pickNumber(input.accountAgeDays, 0),
    subscriptionTier: input.subscriptionTier || mockUser.subscription.tier,
  };

  const scoutGoals = input.scoutGoals || generateMonthlyScoutGoals(mockUser, activity);
  const estimatedSavingsRaw = pickNumber(input.estimatedSavings ?? stats.estimatedSavings, 0) || 0;
  const savvyEarnedRaw = pickNumber(input.savvyEarned ?? stats.savvyEarned, 0) || 0;
  const eggsCollectedRaw = pickNumber(input.eggsCollected ?? stats.eggsCollected, 0) || 0;
  const completedGoals = pickNumber(scoutGoals?.completedCount, 0) || 0;
  const totalGoals = pickNumber(scoutGoals?.totalGoals, scoutGoals?.goals?.length || 0) || 0;
  const lightActivityMessage = pick(
    input.lightActivityMessage,
    'Savvy Scout is still gathering your monthly data. Keep hunting to build next month\u2019s report.'
  );

  return {
    userName: pick(input.userName, 'Operator'),
    monthLabel,
    reportYear,
    preheader: pick(
      input.preheader,
      `Your ${monthLabel} Savvy Scout report — ${formatSavvy(input.savvyEarned ?? stats.savvyEarned)} Savvy earned`
    ),
    stats: DEFAULT_STATS.map((def) => ({
      ...def,
      value: formatStatValue(def, stats[def.key] ?? input[def.key]),
    })),
    monthlyBonusSavvy: formatSavvy(pickNumber(input.monthlyBonusSavvy, scoutGoals?.completionBonusSavvy, 0)),
    bonusExpiresLabel: pick(input.bonusExpiresLabel, buildDefaultBonusExpiresLabel()),
    claimRewardUrl: pick(input.claimRewardUrl, `${clientUrl}/monthly-report`),
    achievements: normalizeAchievements(input.achievements),
    recommendationLead: pick(
      input.recommendationLead,
      'Based on your activity this month:'
    ),
    recommendationBody: pick(
      input.recommendationBody,
      lightActivity
        ? lightActivityMessage
        : 'Log in daily, run Best Moves, and complete Scout Goals to maximize next month\u2019s report.'
    ),
    potentialExtraSavvy: formatSavvy(pickNumber(input.potentialExtraSavvy, 0)),
    upgradeUrl: pick(input.upgradeUrl, `${clientUrl}/premium?tier=pro`),
    scoutGoals,
    goalsClaimUrl: pick(input.goalsClaimUrl, `${clientUrl}/profile?tab=rewards&scoutGoals=1`),
    scoutGoalsMessage: pick(
      input.scoutGoalsMessage,
      lightActivity ? lightActivityMessage : scoutGoals.scoutGoalsMessage
    ),
    completionBonusPanelTitle: pick(
      input.completionBonusPanelTitle,
      scoutGoals.completionBonusPanelTitle
    ),
    nextGoalTitle: pick(input.nextGoalTitle, 'Reach a 60-Day Streak'),
    streakCurrent,
    streakGoal,
    streakProgress,
    nextGoalRewards: Array.isArray(input.nextGoalRewards) && input.nextGoalRewards.length
      ? input.nextGoalRewards.slice(0, 4).map((r) => ({
          icon: pick(r.icon, '🎁'),
          label: pick(r.label, 'Reward'),
        }))
      : lightActivity
        ? []
        : [
            { icon: '🥚', label: 'Legendary Egg' },
            { icon: '💰', label: '+500 Savvy' },
            { icon: '🎖️', label: 'Exclusive Calling Card' },
          ],
    comingSoon: normalizeComingSoon(input.comingSoon),
    scoutMessage: pick(
      input.scoutMessage,
      lightActivity
        ? lightActivityMessage
        : [
            'Not bad, Operator.',
            savvyEarnedRaw > 0
              ? `You earned ${formatSavvy(savvyEarnedRaw)} Savvy${estimatedSavingsRaw > 0 ? ` and saved an estimated ${formatStatValue({ format: 'money' }, estimatedSavingsRaw)}` : ''}${streakCurrent > 0 ? `, and kept your streak alive for ${streakCurrent} days` : ''}.`
              : 'Keep hunting to build next month\u2019s report.',
            savvyEarnedRaw > 0 ? 'Stay focused. See you on the next patrol.' : '',
          ]
            .filter(Boolean)
            .join(' ')
    ),
    preferencesUrl: pick(input.preferencesUrl, `${clientUrl}/profile?tab=notifications`),
    unsubscribeUrl: pick(input.unsubscribeUrl, `${clientUrl}/profile?tab=notifications`),
    heroImageUrl: monthlyReportHeroImageUrl() || savvyScoutHeroImageUrl(),
    logoImageUrl: final10LogoImageUrl(),
    savvyScoutLogoUrl: savvyScoutLogoImageUrl(),
    savvyUniverseLogoUrl: savvyUniverseLogoImageUrl(),
    endReportEstimatedSavings: formatStatValue({ format: 'money' }, estimatedSavingsRaw),
    endReportSavvyEarned: formatSavvy(savvyEarnedRaw),
    endReportCompletedGoals: completedGoals,
    endReportTotalGoals: totalGoals || scoutGoals?.goals?.length || 0,
    endReportEggsCollected: eggsCollectedRaw ?? 0,
    endReportStreak: streakCurrent,
    socialLinks: FINAL10_EMAIL_SOCIALS,
    final10Tagline: FINAL10_TAGLINE,
    clientUrl,
    matchedDeals: Array.isArray(input.matchedDeals)
      ? input.matchedDeals.slice(0, 3).map((deal) => ({
          ...deal,
          viewDealUrl: buildDealCardDeepLink(getEmailLinkBaseUrl(), {
            marketplace: deal.marketplace || 'ebay',
            listingId: deal.listingId,
          }),
          coinImageUrl: savvyCoinImageUrl(),
        }))
      : [],
  };
}

function statCell(stat) {
  return `
    <td class="stat-cell" width="50%" valign="top" style="padding:8px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLORS.card};border:1px solid ${COLORS.border};border-radius:14px;box-shadow:0 0 18px ${COLORS.borderSoft};">
        <tr>
          <td style="padding:14px 10px 6px;font-size:22px;line-height:1;text-align:center;">${stat.icon}</td>
        </tr>
        <tr>
          <td style="padding:0 10px 6px;font-family:Arial Black,Arial,Helvetica,sans-serif;font-size:17px;font-weight:900;color:${COLORS.gold};text-align:center;line-height:1.2;text-shadow:0 0 14px ${COLORS.goldGlow};">
            ${escapeHtml(stat.value)}
          </td>
        </tr>
        <tr>
          <td style="padding:0 10px 14px;font-family:Arial,Helvetica,sans-serif;font-size:10px;font-weight:bold;color:${COLORS.muted};text-align:center;letter-spacing:0.05em;text-transform:uppercase;">
            ${escapeHtml(stat.label)}
          </td>
        </tr>
      </table>
    </td>`;
}

function statsGridHtml(stats) {
  const rows = [];
  for (let i = 0; i < stats.length; i += 2) {
    const left = stats[i];
    const right = stats[i + 1];
    rows.push(`
      <tr>
        ${statCell(left)}
        ${right ? statCell(right) : '<td width="50%" style="padding:6px;"></td>'}
      </tr>`);
  }
  return rows.join('');
}

function achievementCard(a) {
  return `
    <td class="stack" width="33%" valign="top" style="padding:8px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLORS.card};border:1px solid ${COLORS.border};border-radius:14px;box-shadow:0 0 16px ${COLORS.borderSoft};">
        <tr>
          <td align="center" style="padding:16px 8px 8px;font-size:28px;line-height:1;">${a.icon}</td>
        </tr>
        <tr>
          <td align="center" style="padding:0 10px 6px;font-family:Arial Black,Arial,Helvetica,sans-serif;font-size:12px;font-weight:900;color:${COLORS.green};text-transform:uppercase;">
            ${escapeHtml(a.title)}
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:0 10px 16px;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:${COLORS.muted};line-height:1.5;">
            ${escapeHtml(a.description)}
          </td>
        </tr>
      </table>
    </td>`;
}

function comingSoonCell(item) {
  return `
    <td class="stack" width="25%" align="center" valign="top" style="padding:8px;">
      <div style="font-size:24px;line-height:1;margin-bottom:8px;">${item.icon}</div>
      <div style="font-family:Arial,Helvetica,sans-serif;font-size:10px;font-weight:bold;color:${COLORS.muted};text-transform:uppercase;letter-spacing:0.04em;line-height:1.4;">
        ${escapeHtml(item.label)}
      </div>
    </td>`;
}

function goalRowHtml(goal) {
  const barColor = goal.completed ? COLORS.green : COLORS.gold;
  const statusLabel = goal.completed ? '✓ Complete' : 'In progress';
  const statusColor = goal.completed ? COLORS.green : COLORS.muted;
  return `
    <tr>
      <td style="padding:12px 0;border-bottom:1px solid ${COLORS.borderSoft};">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr>
            <td style="font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:bold;color:${COLORS.text};line-height:1.4;">
              ${escapeHtml(goal.title)}
            </td>
            <td align="right" style="font-family:Arial,Helvetica,sans-serif;font-size:11px;font-weight:900;color:${statusColor};text-transform:uppercase;white-space:nowrap;">
              ${statusLabel}
            </td>
          </tr>
          <tr>
            <td colspan="2" style="padding-top:8px;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:${COLORS.muted};">
              Progress: <strong style="color:${COLORS.text};">${escapeHtml(goal.progressLabel)}</strong>
              &nbsp;·&nbsp; Reward: <strong style="color:${COLORS.gold};">+${escapeHtml(formatSavvy(goal.rewardSavvy))} Savvy</strong>
            </td>
          </tr>
          <tr>
            <td colspan="2" style="padding-top:10px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLORS.track};border:1px solid ${COLORS.borderSoft};border-radius:999px;height:8px;">
                <tr>
                  <td width="${goal.progressPercent}%" style="background:${barColor};border-radius:999px;font-size:0;line-height:0;">&nbsp;</td>
                  <td style="font-size:0;line-height:0;">&nbsp;</td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>`;
}

function scoutGoalsSectionHtml(d) {
  const g = d.scoutGoals;
  if (!g || !Array.isArray(g.goals) || !g.goals.length) return '';

  const bonusClaimedNote = g.completionBonusClaimed
    ? `<div style="margin-top:12px;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:${COLORS.green};">✓ Monthly Completion Bonus already claimed for ${escapeHtml(d.monthLabel)}.</div>`
    : g.allComplete
      ? `<div style="margin-top:14px;">${final10GradientButton(`Claim +${formatSavvy(g.completionBonusSavvy)} Bonus`, d.goalsClaimUrl, '14px 24px')}</div>`
      : '';

  return `
          <!-- Savvy Scout Goals -->
          <tr>
            <td style="padding:12px 24px 20px;" class="pad-sm">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLORS.card};border:1px solid ${COLORS.border};border-radius:16px;box-shadow:0 0 22px ${COLORS.borderSoft};">
                <tr>
                  <td style="padding:22px 18px;">
                    <div style="font-family:Arial Black,Arial,Helvetica,sans-serif;font-size:12px;font-weight:900;color:${COLORS.green};letter-spacing:0.1em;text-transform:uppercase;">🎯 Savvy Scout Goals</div>
                    <div style="margin-top:12px;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:${COLORS.muted};line-height:1.6;font-style:italic;">
                      ${escapeHtml(d.scoutGoalsMessage)}
                    </div>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:16px;">
                      ${g.goals.map(goalRowHtml).join('')}
                    </table>
                    <div style="margin-top:18px;padding:16px;background:${COLORS.container};border:1px solid ${COLORS.border};border-radius:14px;box-shadow:inset 0 0 24px ${COLORS.borderSoft};">
                      <div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:bold;color:${COLORS.text};line-height:1.5;">
                        ${escapeHtml(d.completionBonusPanelTitle)}
                      </div>
                      <div style="margin-top:10px;font-family:Arial Black,Arial,Helvetica,sans-serif;font-size:30px;font-weight:900;color:${COLORS.gold};line-height:1;text-shadow:0 0 22px ${COLORS.goldGlow};">
                        +${escapeHtml(formatSavvy(g.completionBonusSavvy))} Savvy
                        <span style="font-size:12px;color:${COLORS.muted};font-weight:bold;"> (${escapeHtml(g.tierLabel)} tier)</span>
                      </div>
                      <div style="margin-top:8px;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:${COLORS.muted};">
                        ${g.completedCount} / ${g.totalGoals} goals complete
                      </div>
                      ${bonusClaimedNote}
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>`;
}

function endReportStatRow(icon, labelHtml) {
  return `
    <tr>
      <td style="padding:12px 16px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:${COLORS.text};border-bottom:1px solid ${COLORS.borderSoft};">
        <span style="font-size:18px;line-height:1;vertical-align:middle;margin-right:8px;">${icon}</span>
        ${labelHtml}
      </td>
    </tr>`;
}

function endOfReportSectionHtml(d) {
  const socialCells = (d.socialLinks || FINAL10_EMAIL_SOCIALS)
    .map(
      (s) => `
      <td align="center" valign="middle" style="padding:6px 4px;">
        <a href="${escapeHtml(s.url)}" title="${escapeHtml(s.label)}" style="display:inline-block;padding:10px 12px;background:${COLORS.card};border:1px solid ${COLORS.border};border-radius:999px;font-family:Arial Black,Arial,Helvetica,sans-serif;font-size:11px;font-weight:900;color:${COLORS.text};text-decoration:none;letter-spacing:0.04em;box-shadow:0 0 14px ${COLORS.borderSoft};">
          <span style="font-size:14px;margin-right:4px;">${s.icon}</span>${escapeHtml(s.label)}
        </a>
      </td>`
    )
    .join('');

  return `
          <!-- End of Report -->
          <tr>
            <td style="padding:8px 24px 0;" class="pad-sm">
              ${purpleGlowSeparatorHtml('8px', '4px')}
            </td>
          </tr>
          <tr>
            <td style="padding:4px 24px 0;" class="pad-sm">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="center" style="padding:8px 0 10px;font-family:Arial Black,Arial,Helvetica,sans-serif;font-size:11px;font-weight:900;color:${COLORS.purple};letter-spacing:0.28em;text-transform:uppercase;">
                    🏁 End of Report
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:12px 24px 24px;" class="pad-sm">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:linear-gradient(180deg,#1a1228 0%,${COLORS.container} 40%,${COLORS.bg} 100%);border:1px solid ${COLORS.border};border-radius:18px;overflow:hidden;box-shadow:0 0 36px ${COLORS.purpleGlow}, inset 0 1px 0 rgba(245,185,66,0.1);">
                <tr>
                  <td style="padding:22px 18px 8px;text-align:center;">
                    <div style="font-family:Arial Black,Arial,Helvetica,sans-serif;font-size:18px;font-weight:900;color:${COLORS.gold};letter-spacing:0.06em;text-transform:uppercase;text-shadow:0 0 20px rgba(245,185,66,0.35);">
                      🏆 THIS MONTH YOU...
                    </div>
                  </td>
                </tr>
                <tr>
                  <td style="padding:0 12px 8px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLORS.card};border:1px solid ${COLORS.borderSoft};border-radius:14px;">
                      ${endReportStatRow('💰', `Saved <strong style="color:${COLORS.gold};">${escapeHtml(d.endReportEstimatedSavings)}</strong>`)}
                      ${endReportStatRow('🪙', `Earned <strong style="color:${COLORS.gold};">${escapeHtml(d.endReportSavvyEarned)} Savvy</strong>`)}
                      ${endReportStatRow('🎯', `Completed <strong style="color:${COLORS.green};">${d.endReportCompletedGoals}/${d.endReportTotalGoals}</strong> Scout Goals`)}
                      ${endReportStatRow('🥚', `Collected <strong style="color:${COLORS.gold};">${d.endReportEggsCollected}</strong> Eggs`)}
                      ${endReportStatRow('🔥', `Finished with a <strong style="color:${COLORS.green};">${d.endReportStreak}-Day Streak</strong>`)}
                    </table>
                  </td>
                </tr>
                <tr>
                  <td align="center" style="padding:20px 16px 10px;">
                    <div style="font-family:Arial Black,Arial,Helvetica,sans-serif;font-size:26px;line-height:1.15;font-weight:900;color:${COLORS.gold};letter-spacing:0.04em;text-transform:uppercase;text-shadow:0 0 24px rgba(245,185,66,0.28);">
                      STAY SAVVY.
                    </div>
                    <div style="margin-top:6px;font-family:Arial Black,Arial,Helvetica,sans-serif;font-size:26px;line-height:1.15;font-weight:900;color:${COLORS.purple};letter-spacing:0.04em;text-transform:uppercase;text-shadow:0 0 24px rgba(192,132,252,0.35);">
                      STAY SMART.
                    </div>
                    <div style="margin-top:6px;font-family:Arial Black,Arial,Helvetica,sans-serif;font-size:20px;line-height:1.2;font-weight:900;color:${COLORS.text};letter-spacing:0.03em;text-transform:uppercase;">
                      THE BEST DEALS FROM THE START.
                    </div>
                  </td>
                </tr>
                <tr>
                  <td align="center" style="padding:6px 16px 4px;font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:bold;color:${COLORS.muted};letter-spacing:0.08em;text-transform:uppercase;">
                    Powered by <span style="color:${COLORS.gold};">Final10</span> × <span style="color:${COLORS.purple};">Savvy Universe</span>
                  </td>
                </tr>
                <tr>
                  <td align="center" style="padding:8px 16px 16px;font-family:Arial Black,Arial,Helvetica,sans-serif;font-size:15px;font-weight:900;color:${COLORS.green};letter-spacing:0.14em;text-transform:uppercase;text-shadow:0 0 16px rgba(74,222,128,0.25);">
                    ${escapeHtml(d.final10Tagline)}
                  </td>
                </tr>
                <tr>
                  <td align="center" style="padding:0 12px 18px;">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center">
                      <tr>
                        <td align="center" valign="middle" style="padding:8px 10px;">
                          <img src="${escapeHtml(d.logoImageUrl)}" alt="Final10" width="88" style="display:block;width:88px;max-width:88px;height:auto;border:0;" />
                        </td>
                        <td align="center" valign="middle" style="padding:8px 10px;">
                          <img src="${escapeHtml(d.savvyScoutLogoUrl)}" alt="Savvy Scout" width="72" style="display:block;width:72px;max-width:72px;height:auto;border:0;border-radius:12px;" />
                        </td>
                        <td align="center" valign="middle" style="padding:8px 10px;">
                          <img src="${escapeHtml(d.savvyUniverseLogoUrl)}" alt="Savvy Universe" width="88" style="display:block;width:88px;max-width:88px;height:auto;border:0;" />
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding:0 8px 20px;">
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                      <tr>${socialCells}</tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding:0;height:1px;background:linear-gradient(90deg, transparent 0%, ${COLORS.gold} 30%, ${COLORS.purpleMid} 70%, transparent 100%);font-size:0;line-height:0;opacity:0.8;">&nbsp;</td>
                </tr>
              </table>
            </td>
          </tr>`;
}

function buildSavvyScoutMonthlyReportHtml(raw = {}) {
  const d = normalizeMonthlyReportData(raw);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>Savvy Scout Monthly Report — ${escapeHtml(d.monthLabel)}</title>
  <!--[if mso]><style type="text/css">body,table,td{font-family:Arial,Helvetica,sans-serif!important;}</style><![endif]-->
  <style>
    @media only screen and (max-width:620px){
      .stack{display:block!important;width:100%!important;max-width:100%!important;}
      .stat-cell{display:block!important;width:100%!important;}
      .pad-sm{padding-left:14px!important;padding-right:14px!important;}
      .hero-img{width:100%!important;max-width:600px!important;height:auto!important;border-radius:14px 14px 0 0!important;}
      .hero-wrap{width:100%!important;max-width:600px!important;}
    }
  </style>
</head>
<body style="margin:0;padding:0;background:${COLORS.bg};-webkit-text-size-adjust:100%;color:${COLORS.text};">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(d.preheader)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLORS.bg};">
    <tr>
      <td align="center" style="padding:24px 12px;background:${COLORS.bg};">
        <table role="presentation" width="640" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:640px;background:${COLORS.container};border:1px solid ${COLORS.border};border-radius:20px;overflow:hidden;box-shadow:0 0 40px ${COLORS.borderSoft};">

          <!-- Header -->
          <tr>
            <td style="padding:22px 24px 12px;background:linear-gradient(180deg,#1a1228 0%,${COLORS.container} 100%);border-bottom:1px solid ${COLORS.borderSoft};" class="pad-sm">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td valign="middle">
                    <img src="${escapeHtml(d.logoImageUrl)}" alt="Final10" width="120" style="display:block;width:120px;max-width:100%;height:auto;border:0;" />
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;padding:7px 14px;border-radius:999px;background:${COLORS.card};border:1px solid ${COLORS.border};font-family:Arial Black,Arial,Helvetica,sans-serif;font-size:10px;font-weight:900;color:${COLORS.purple};letter-spacing:0.1em;box-shadow:0 0 16px ${COLORS.borderSoft};">🛩️ MONTHLY REPORT</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Title + ribbon -->
          <tr>
            <td align="center" style="padding:16px 24px 0;" class="pad-sm">
              <div style="font-family:Arial Black,Arial,Helvetica,sans-serif;font-size:28px;line-height:1.15;font-weight:900;color:${COLORS.text};text-transform:uppercase;text-align:center;letter-spacing:0.02em;">
                SAVVY SCOUT <span style="color:${COLORS.purple};">REPORT</span>
              </div>
              <div style="display:inline-block;margin-top:14px;padding:9px 20px;background:${COLORS.card};border:1px solid ${COLORS.border};border-radius:8px;font-family:Arial Black,Arial,Helvetica,sans-serif;font-size:11px;font-weight:900;color:${COLORS.green};letter-spacing:0.12em;text-transform:uppercase;box-shadow:0 0 18px ${COLORS.borderSoft};">
                ★ ${escapeHtml(d.monthLabel)} MONTHLY REPORT ★
              </div>
            </td>
          </tr>

          <!-- Hero -->
          <tr>
            <td align="center" style="padding:20px 24px 0;" class="pad-sm">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="hero-wrap" style="max-width:600px;border:1px solid ${COLORS.border};border-radius:16px;overflow:hidden;background:${COLORS.card};box-shadow:0 0 24px ${COLORS.borderSoft};">
                <tr>
                  <td style="padding:0;margin:0;line-height:0;font-size:0;">
                    <img src="${escapeHtml(d.heroImageUrl)}" alt="Savvy Scout — mission complete. Your monthly intelligence report is ready." width="600" class="hero-img" style="display:block;width:100%;max-width:600px;height:auto;border:0;border-radius:16px 16px 0 0;" />
                  </td>
                </tr>
                <tr>
                  <td style="padding:0;margin:0;height:28px;background:linear-gradient(180deg, rgba(23,26,34,0) 0%, ${COLORS.card} 60%, ${COLORS.card} 100%);font-size:0;line-height:0;">&nbsp;</td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Greeting -->
          <tr>
            <td style="padding:20px 24px 8px;" class="pad-sm">
              <div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.65;color:${COLORS.text};">
                Hello <strong style="color:#ffffff;">${escapeHtml(d.userName)}</strong>,
              </div>
              <div style="margin-top:10px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:${COLORS.muted};">
                Savvy Scout has finished reviewing your month.<br/>
                Here's how you performed across the Savvy Universe.
              </div>
            </td>
          </tr>

          <!-- Stats -->
          <tr>
            <td style="padding:16px 20px 12px;" class="pad-sm">
              ${sectionHeading('📊 Your Monthly Stats')}
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                ${statsGridHtml(d.stats)}
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:0 24px;" class="pad-sm">
              ${purpleGlowSeparatorHtml('4px', '4px')}
            </td>
          </tr>

          <!-- Monthly bonus -->
          <tr>
            <td style="padding:16px 24px 20px;" class="pad-sm">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLORS.card};border:2px solid ${COLORS.border};border-radius:18px;box-shadow:0 0 28px ${COLORS.purpleGlow};">
                <tr>
                  <td style="padding:24px 20px;">
                    <div style="font-family:Arial Black,Arial,Helvetica,sans-serif;font-size:12px;font-weight:900;color:${COLORS.green};letter-spacing:0.1em;text-transform:uppercase;">🎁 Monthly Scout Bonus</div>
                    <div style="margin-top:10px;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:${COLORS.muted};line-height:1.55;">
                      Thanks for being part of the Savvy Universe.
                    </div>
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:18px;">
                      <tr>
                        <td valign="middle">
                          <div style="font-family:Arial Black,Arial,Helvetica,sans-serif;font-size:44px;font-weight:900;color:${COLORS.gold};line-height:1;text-shadow:0 0 28px ${COLORS.goldGlow};">
                            +${escapeHtml(d.monthlyBonusSavvy)}
                          </div>
                          <div style="margin-top:6px;font-family:Arial Black,Arial,Helvetica,sans-serif;font-size:13px;font-weight:900;color:${COLORS.text};letter-spacing:0.18em;text-transform:uppercase;">
                            Savvy Reward
                          </div>
                        </td>
                        <td align="center" valign="middle" style="padding-left:16px;font-size:56px;line-height:1;">🪙</td>
                      </tr>
                    </table>
                    <div style="margin-top:20px;">
                      ${final10GradientButton('Claim Reward', d.claimRewardUrl)}
                    </div>
                    <div style="margin-top:14px;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:${COLORS.dim};">
                      🔒 ${escapeHtml(d.bonusExpiresLabel)}
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Achievements -->
          ${d.achievements.length ? `
          <tr>
            <td style="padding:12px 20px;" class="pad-sm">
              ${sectionHeading('🏆 Monthly Achievements')}
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  ${d.achievements.map(achievementCard).join('')}
                </tr>
              </table>
            </td>
          </tr>` : ''}

          <tr>
            <td style="padding:0 24px;" class="pad-sm">
              ${purpleGlowSeparatorHtml('4px', '4px')}
            </td>
          </tr>

          <!-- Recommendations -->
          <tr>
            <td style="padding:16px 24px 20px;" class="pad-sm">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLORS.card};border:1px solid ${COLORS.border};border-radius:16px;box-shadow:0 0 22px ${COLORS.borderSoft};">
                <tr>
                  <td style="padding:22px 18px;">
                    <div style="font-family:Arial Black,Arial,Helvetica,sans-serif;font-size:12px;font-weight:900;color:${COLORS.green};letter-spacing:0.1em;text-transform:uppercase;">🛩️ Scout Recommendations</div>
                    <div style="margin-top:12px;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:${COLORS.muted};line-height:1.6;">
                      <strong style="color:${COLORS.text};">${escapeHtml(d.recommendationLead)}</strong><br/><br/>
                      ${escapeHtml(d.recommendationBody)}
                    </div>
                    <div style="margin-top:18px;padding:16px;background:${COLORS.container};border-radius:12px;border:1px solid ${COLORS.border};box-shadow:inset 0 0 20px ${COLORS.borderSoft};">
                      <div style="font-family:Arial,Helvetica,sans-serif;font-size:11px;color:${COLORS.muted};text-transform:uppercase;letter-spacing:0.06em;">Potential Extra Savvy Earned</div>
                      <div style="margin-top:6px;font-family:Arial Black,Arial,Helvetica,sans-serif;font-size:28px;font-weight:900;color:${COLORS.gold};line-height:1.1;text-shadow:0 0 20px ${COLORS.goldGlow};">+${escapeHtml(d.potentialExtraSavvy)} <span style="font-size:22px;">🪙</span></div>
                    </div>
                    <div style="margin-top:16px;">
                      <a href="${escapeHtml(d.upgradeUrl)}" style="font-family:Arial,Helvetica,sans-serif;font-size:12px;font-weight:bold;color:${COLORS.purple};text-decoration:underline;">Upgrade to Pro →</a>
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          ${scoutGoalsSectionHtml(d)}

          <!-- Next goal -->
          <tr>
            <td style="padding:12px 24px 20px;" class="pad-sm">
              ${sectionHeading('🎯 Next Goal')}
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLORS.card};border:1px solid ${COLORS.border};border-radius:16px;box-shadow:0 0 20px ${COLORS.borderSoft};">
                <tr>
                  <td style="padding:20px 18px;">
                    <div style="font-family:Arial Black,Arial,Helvetica,sans-serif;font-size:16px;font-weight:900;color:${COLORS.text};text-transform:uppercase;">
                      ${escapeHtml(d.nextGoalTitle)}
                    </div>
                    <div style="margin-top:12px;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:${COLORS.muted};">
                      Progress: <strong style="color:${COLORS.text};">${d.streakCurrent} / ${d.streakGoal} Days</strong>
                    </div>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:10px;background:${COLORS.track};border:1px solid ${COLORS.borderSoft};border-radius:999px;height:12px;">
                      <tr>
                        <td width="${d.streakProgress}%" style="background:linear-gradient(90deg,${COLORS.purpleDeep},${COLORS.green});border-radius:999px;font-size:0;line-height:0;">&nbsp;</td>
                        <td style="font-size:0;line-height:0;">&nbsp;</td>
                      </tr>
                    </table>
                    <div style="margin-top:14px;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:${COLORS.muted};text-transform:uppercase;letter-spacing:0.05em;">Reward Preview</div>
                    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px;">
                      <tr>
                        ${d.nextGoalRewards
                          .map((r, idx) => {
                            const arrow =
                              idx > 0
                                ? `<td align="center" style="color:${COLORS.dim};font-size:16px;padding:0 2px;">→</td>`
                                : '';
                            return `${arrow}<td align="center" valign="top" style="padding:4px;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:${COLORS.text};">
                            <div style="font-size:22px;line-height:1;">${r.icon}</div>
                            <div style="margin-top:4px;color:${COLORS.muted};">${escapeHtml(r.label)}</div>
                          </td>`;
                          })
                          .join('')}
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Coming soon -->
          <tr>
            <td style="padding:12px 20px 20px;" class="pad-sm">
              ${sectionHeading('🚀 What\u2019s Coming Next')}
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLORS.card};border:1px solid ${COLORS.border};border-radius:16px;box-shadow:0 0 20px ${COLORS.borderSoft};">
                <tr>
                  ${d.comingSoon.map(comingSoonCell).join('')}
                </tr>
              </table>
            </td>
          </tr>

          <!-- Scout message -->
          <tr>
            <td style="padding:8px 24px 20px;" class="pad-sm">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${COLORS.card};border:1px solid ${COLORS.border};border-left:4px solid ${COLORS.purpleMid};border-radius:0 16px 16px 0;box-shadow:0 0 18px ${COLORS.borderSoft};">
                <tr>
                  <td width="64" valign="top" style="padding:18px 8px 18px 18px;">
                    <img src="${escapeHtml(d.heroImageUrl)}" alt="" width="52" height="52" style="display:block;width:52px;height:52px;border-radius:50%;border:2px solid ${COLORS.purpleMid};object-fit:cover;" />
                  </td>
                  <td style="padding:18px 18px 18px 4px;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:${COLORS.muted};line-height:1.65;">
                    <div style="font-family:Arial Black,Arial,Helvetica,sans-serif;font-size:11px;font-weight:900;color:${COLORS.green};text-transform:uppercase;letter-spacing:0.08em;margin-bottom:8px;">🛩️ Message From Savvy Scout</div>
                    ${escapeHtml(d.scoutMessage)}
                    <div style="margin-top:12px;font-size:12px;color:${COLORS.dim};">— Savvy Scout</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          ${d.matchedDeals.length ? `
          <tr>
            <td style="padding:8px 20px 16px;" class="pad-sm">
              <div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:bold;color:${COLORS.gold};text-transform:uppercase;letter-spacing:0.6px;margin-bottom:12px;">Matched deals</div>
              ${d.matchedDeals.map((deal) => `<div style="margin:0 0 16px;">${buildEmailDealCardHtml(deal)}</div>`).join('')}
            </td>
          </tr>` : ''}

          ${endOfReportSectionHtml(d)}

          <!-- Footer -->
          <tr>
            <td style="padding:20px 24px 28px;border-top:1px solid ${COLORS.border};background:${COLORS.bg};" class="pad-sm">
              ${purpleGlowSeparatorHtml('0', '16px')}
              <div style="padding:14px 12px;border:1px solid ${COLORS.borderSoft};border-radius:12px;background:${COLORS.container};text-align:center;">
                ${emailBrandingFooterHtml({ prominent: true, marginTop: 0 })}
              </div>
              <div style="margin-top:18px;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:${COLORS.muted};line-height:1.7;text-align:center;">
                Thank you for being part of the Savvy Universe!<br/>
                <a href="${escapeHtml(d.preferencesUrl)}" style="color:${COLORS.green};text-decoration:underline;">Manage preferences</a>
                &nbsp;·&nbsp;
                <a href="${escapeHtml(d.unsubscribeUrl)}" style="color:${COLORS.green};text-decoration:underline;">Unsubscribe</a>
                <br/><br/>
                <span style="color:${COLORS.dim};">© ${d.reportYear} Final10 · Savvy Universe</span>
              </div>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildSavvyScoutMonthlyReportText(raw = {}) {
  const d = normalizeMonthlyReportData(raw);
  const lines = [
    'SAVVY SCOUT MONTHLY REPORT',
    `★ ${d.monthLabel} MONTHLY REPORT ★`,
    '',
    `Hello ${d.userName},`,
    '',
    "Savvy Scout has finished reviewing your month.",
    "Here's how you performed across the Savvy Universe.",
    '',
    '— YOUR MONTHLY STATS —',
    ...d.stats.map((s) => `${s.icon} ${s.label}: ${s.value}`),
    '',
    '— MONTHLY SCOUT BONUS —',
    'Thanks for being part of the Savvy Universe.',
    `Reward: +${d.monthlyBonusSavvy} Savvy`,
    `Claim: ${d.claimRewardUrl}`,
    d.bonusExpiresLabel,
    '',
    '— MONTHLY ACHIEVEMENTS —',
    ...d.achievements.map((a) => `${a.icon} ${a.title}\n  ${a.description}`),
    '',
    '— SCOUT RECOMMENDATIONS —',
    d.recommendationLead,
    d.recommendationBody,
    `Potential Extra Savvy Earned: +${d.potentialExtraSavvy}`,
    `Upgrade: ${d.upgradeUrl}`,
    '',
    '— SAVVY SCOUT GOALS —',
    d.scoutGoalsMessage,
    ...(d.scoutGoals?.goals || []).map(
      (g) =>
        `${g.completed ? '✓' : '○'} ${g.title}\n  Progress: ${g.progressLabel}\n  Reward: +${formatSavvy(g.rewardSavvy)} Savvy`
    ),
    '',
    d.completionBonusPanelTitle,
    `Monthly Completion Bonus: +${formatSavvy(d.scoutGoals?.completionBonusSavvy)} Savvy (${d.scoutGoals?.tierLabel || 'Free'} tier)`,
    `${d.scoutGoals?.completedCount || 0} / ${d.scoutGoals?.totalGoals || 0} goals complete`,
    d.scoutGoals?.completionBonusClaimed ? '(Bonus already claimed this month)' : '',
    `Claim: ${d.goalsClaimUrl}`,
    '',
    '— NEXT GOAL —',
    d.nextGoalTitle,
    `Progress: ${d.streakCurrent} / ${d.streakGoal} Days`,
    'Reward Preview:',
    ...d.nextGoalRewards.map((r) => `  ${r.icon} ${r.label}`),
    '',
    "— WHAT'S COMING NEXT —",
    ...d.comingSoon.map((c) => `  ${c.icon} ${c.label}`),
    '',
    '— MESSAGE FROM SAVVY SCOUT —',
    d.scoutMessage,
    '— Savvy Scout',
    '',
    '🏁 END OF REPORT',
    '🏆 THIS MONTH YOU...',
    `💰 Saved ${d.endReportEstimatedSavings}`,
    `🪙 Earned ${d.endReportSavvyEarned} Savvy`,
    `🎯 Completed ${d.endReportCompletedGoals}/${d.endReportTotalGoals} Scout Goals`,
    `🥚 Collected ${d.endReportEggsCollected} Eggs`,
    `🔥 Finished with a ${d.endReportStreak}-Day Streak`,
    '',
    'STAY SAVVY.',
    'STAY SMART.',
    'THE BEST DEALS FROM THE START.',
    '',
    'Powered by Final10 × Savvy Universe',
    d.final10Tagline,
    '',
    ...(d.socialLinks || FINAL10_EMAIL_SOCIALS).map((s) => `${s.label}: ${s.url}`),
    '',
    emailBrandingFooterText(),
    '',
    ...(d.matchedDeals.length
      ? ['MATCHED DEALS', ...d.matchedDeals.flatMap((deal) => [buildEmailDealCardText(deal), ''])]
      : []),
    `Manage preferences: ${d.preferencesUrl}`,
    `Unsubscribe: ${d.unsubscribeUrl}`,
  ];
  return lines.join('\n');
}

function buildSavvyScoutMonthlyReportEmail(raw = {}) {
  const d = normalizeMonthlyReportData(raw);
  const subject = pick(raw.subject, `🛩️ Savvy Scout Monthly Report — ${d.monthLabel}`);
  return {
    subject,
    html: buildSavvyScoutMonthlyReportHtml(raw),
    text: buildSavvyScoutMonthlyReportText(raw),
    preheader: d.preheader,
  };
}

/** Dev/preview-only empty payload — production sends must use buildMonthlyScoutReportData(userId). */
function sampleMonthlyReportData(overrides = {}) {
  const monthKey = getMonthKey();
  const { LIGHT_ACTIVITY_MESSAGE } = require('../../services/monthlyScoutReportDataService');
  return {
    userName: 'Operator',
    monthLabel: monthLabelFromKey(monthKey),
    monthKey,
    reportYear: new Date().getFullYear(),
    savvyEarned: 0,
    bestMovesUsed: 0,
    alertsCreated: 0,
    alertClicks: 0,
    currentStreak: 0,
    battlePassTier: 0,
    eggsCollected: 0,
    callingCardsEarned: 0,
    estimatedSavings: 0,
    membershipTier: 'Free',
    achievements: [],
    lightActivity: true,
    lightActivityMessage: LIGHT_ACTIVITY_MESSAGE,
    scoutMessage: LIGHT_ACTIVITY_MESSAGE,
    scoutGoalsMessage: LIGHT_ACTIVITY_MESSAGE,
    recommendationBody: LIGHT_ACTIVITY_MESSAGE,
    monthlyBonusSavvy: 0,
    potentialExtraSavvy: 0,
    ...overrides,
  };
}

module.exports = {
  buildSavvyScoutMonthlyReportEmail,
  buildSavvyScoutMonthlyReportHtml,
  buildSavvyScoutMonthlyReportText,
  normalizeMonthlyReportData,
  sampleMonthlyReportData,
  DEFAULT_STATS,
};
