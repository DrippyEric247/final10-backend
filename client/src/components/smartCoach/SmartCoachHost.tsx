import { useEffect } from "react";
import { SmartCoachBanner } from "./SmartCoachBanner";
import { SmartCoachModal } from "./SmartCoachModal";
import { useSmartCoach } from "../../hooks/useSmartCoach";

const COACH_VISIBLE_MS = 15000;

export default function SmartCoachHost({ enabled }: { enabled: boolean }) {
  const { activeMessage, dismissActiveMessage, onMessageAction } = useSmartCoach(enabled);

  useEffect(() => {
    if (!enabled || !activeMessage) return undefined;
    const timer = window.setTimeout(() => dismissActiveMessage(), COACH_VISIBLE_MS);
    return () => window.clearTimeout(timer);
  }, [enabled, activeMessage, dismissActiveMessage]);

  if (!enabled || !activeMessage) return null;

  if (activeMessage.presentation === "modal") {
    return (
      <SmartCoachModal
        message={activeMessage}
        onDismiss={dismissActiveMessage}
        onAction={onMessageAction}
      />
    );
  }

  return (
    <SmartCoachBanner
      message={activeMessage}
      onDismiss={dismissActiveMessage}
      onAction={onMessageAction}
    />
  );
}

