import { api } from './api';

export async function fetchMarketAwareness(payload) {
  const { data } = await api.post('/savvy-core/market-awareness/suggest', payload);
  return data;
}

export async function compareExternalOffer(payload) {
  const { data } = await api.post('/savvy-core/market-awareness/compare-offer', payload);
  return data;
}

export async function explainBestMoveCoverage(evidence) {
  const { data } = await api.post('/savvy-core/market-awareness/best-move-explain', { evidence });
  return data;
}
