import { getCurrentUserSnapshot } from './adminCosmetics';
import { isFounderAdminEmail, isSuperAdminUser } from './adminAccess';

export function canViewFounderStockXIntelligence(user = getCurrentUserSnapshot()) {
  if (!user) return false;
  return isFounderAdminEmail(user) || isSuperAdminUser(user);
}
