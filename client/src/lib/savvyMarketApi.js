import { api } from './api';
import { apiPath } from './runtimeApi';

const BASE = apiPath('savvy-market');

export async function searchSavvyMarket(body) {
  const { data } = await api.post(`${BASE}/search`, body);
  return data;
}

export async function fetchSavvyMarketJob(id) {
  const { data } = await api.get(`${BASE}/jobs/${encodeURIComponent(id)}`);
  return data;
}

export async function reportSavvyMarketIssue(body) {
  const { data } = await api.post(`${BASE}/report`, body);
  return data;
}

export async function fetchSavvyMarketAdminDiagnostics(params) {
  const { data } = await api.get(`${BASE}/admin/diagnostics`, { params });
  return data;
}

export async function refreshSavvyMarketAdmin(body) {
  const { data } = await api.post(`${BASE}/admin/refresh`, body);
  return data;
}

export async function setSavvyMarketAdminFlag(enabled) {
  const { data } = await api.post(`${BASE}/admin/flag`, { enabled });
  return data;
}
