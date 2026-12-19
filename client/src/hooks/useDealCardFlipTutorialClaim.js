import { useMemo } from "react";
import { useAuth } from "../context/AuthContext";
import { api } from "../lib/api";

const attemptedAccounts = new Set();

export default function useDealCardFlipTutorialClaim() {
  const { user, token } = useAuth();
  const accountId = user?._id || user?.id;
  return useMemo(() => {
    if (!accountId || !token) return null;
    return async () => {
      // The server owns completion across devices. The guard avoids redundant
      // writes in this app instance, even if two cards unwrap together.
      if (attemptedAccounts.has(accountId)) return false;
      attemptedAccounts.add(accountId);
      try {
        const { data } = await api.put("/users/me/deal-card-flip-tutorial", null, {
          headers: { Authorization: `Bearer ${token}` },
          timeout: 5000,
        });
        if (typeof data?.play !== "boolean") attemptedAccounts.delete(accountId);
        return data?.play === true;
      } catch {
        attemptedAccounts.delete(accountId);
        return false;
      }
    };
  }, [accountId, token]);
}
