export const PLAY_DEAL_CARD_TUTORIAL = "f10:play-deal-card-tutorial";
export const DEAL_CARD_TUTORIAL_STARTED = "f10:deal-card-tutorial-started";

export function replayVisibleDealCardTutorial() {
  const candidates = [...document.querySelectorAll(".sdp-unwrap.is-open [data-deal-card-tutorial-target]")];
  const target = candidates.find((node) => {
    const coin = node.querySelector(".scout-coin");
    const bounds = coin?.getBoundingClientRect();
    return bounds?.width > 0 && bounds.bottom > 0 && bounds.top < window.innerHeight;
  }) || candidates[0];
  if (!target) return false;
  target.dispatchEvent(new Event(PLAY_DEAL_CARD_TUTORIAL));
  return true;
}
