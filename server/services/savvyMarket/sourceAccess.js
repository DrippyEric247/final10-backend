/**
 * robots.txt allow-check. Page download is disabled unless explicitly enabled,
 * and private hosts, login walls, and disallowed paths are refused.
 * V0.1 does not download the page even when robots.txt allows it.
 */

function parseRobotsAllows(robotsTxt, pathName, userAgent = 'SavvyScoutMarketBot') {
  const lines = String(robotsTxt || '').split(/\r?\n/);
  const groups = [];
  let current = null;
  for (const line of lines) {
    const trimmed = line.split('#')[0].trim();
    if (!trimmed) continue;
    const match = trimmed.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!match) continue;
    const key = match[1].toLowerCase();
    const value = match[2].trim();
    if (key === 'user-agent') {
      current = { agents: [value.toLowerCase()], disallow: [] };
      groups.push(current);
    } else if (key === 'disallow' && current) {
      current.disallow.push(value);
    }
  }
  const agent = userAgent.toLowerCase();
  const applicable = groups.filter((group) => group.agents.includes(agent) || group.agents.includes('*'));
  const rules = (applicable.length ? applicable : groups.filter((group) => group.agents.includes('*')))
    .flatMap((group) => group.disallow);
  const path = pathName.startsWith('/') ? pathName : `/${pathName}`;
  return !rules.some((rule) => rule && path.startsWith(rule));
}

function isPublicHttpUrl(raw) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  const host = url.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return false;
  if (/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.|0\.0\.0\.0)/.test(host)) return false;
  if (host === 'google.com' || (host.endsWith('.google.com') && url.pathname.startsWith('/search'))) return false;
  return true;
}

async function fetchPageIfAllowed(rawUrl) {
  if (String(process.env.SAVVY_MARKET_PAGE_FETCH || '').toLowerCase() !== 'true') {
    return { fetched: false, reason: 'page_fetch_disabled' };
  }
  if (!isPublicHttpUrl(rawUrl)) {
    return { fetched: false, reason: 'url_not_permitted' };
  }
  const fetchModule = require('node-fetch');
  const fetch = fetchModule.default || fetchModule;
  const url = new URL(rawUrl);
  if (/login|signin|account|captcha/i.test(url.pathname)) {
    return { fetched: false, reason: 'access_restriction' };
  }
  const robotsUrl = `${url.origin}/robots.txt`;
  const robotsRes = await fetch(robotsUrl, { redirect: 'manual' });
  if (robotsRes.status >= 300) {
    return { fetched: false, reason: 'robots_unavailable' };
  }
  const robotsTxt = await robotsRes.text();
  if (!parseRobotsAllows(robotsTxt, url.pathname)) {
    return { fetched: false, reason: 'robots_disallow' };
  }
  return { fetched: false, reason: 'inspection_not_enabled_for_v0_1', robotsAllowed: true };
}

module.exports = {
  parseRobotsAllows,
  isPublicHttpUrl,
  fetchPageIfAllowed,
};
