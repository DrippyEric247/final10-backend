/** Shared Savvy Scout Market Discovery constants. */

const SUPPORTED_CATEGORIES = Object.freeze(['microphone', 'vehicle', 'hotel']);

const RELATIONSHIP_TYPES = Object.freeze([
  'direct_competitor',
  'budget_alternative',
  'premium_alternative',
  'related_accessory',
]);

const JOB_STATUSES = Object.freeze([
  'queued',
  'running',
  'completed',
  'failed',
  'unavailable',
]);

const ACTIVE_JOB_STATUSES = Object.freeze(['queued', 'running']);

const REQUIRED_SUCCESS_STAGES = Object.freeze([
  'discover_target',
  'discover_competitors',
  'verify_evidence',
  'persist',
]);

const UI_STATUS = Object.freeze({
  checking: 'Checking Savvy intelligence',
  researching: 'Researching new market',
  competitors: 'Discovering competitors',
  verifying: 'Verifying market evidence',
  ready: 'Comparison ready',
  unavailable: 'Research unavailable',
});

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

module.exports = {
  SUPPORTED_CATEGORIES,
  RELATIONSHIP_TYPES,
  JOB_STATUSES,
  ACTIVE_JOB_STATUSES,
  REQUIRED_SUCCESS_STAGES,
  UI_STATUS,
  WEEK_MS,
};
