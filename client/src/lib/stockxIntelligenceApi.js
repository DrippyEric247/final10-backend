import { api } from './api';

export async function fetchStockXIntelligenceStatus() {
  const { data } = await api.get('/savvy-core/stockx-intelligence/status');
  return data;
}

export async function matchListingToStockX(listing) {
  const { data } = await api.post('/savvy-core/stockx-intelligence/match', { listing });
  return data;
}

export async function compareBestMoveStockX(payload) {
  const { data } = await api.post('/savvy-core/stockx-intelligence/best-move', payload);
  return data;
}
