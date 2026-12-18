import { categoryHeroSearchMap, desirabilityHintScore } from "../categoryHeroSearchMap";
import { chooseFreshCandidate } from "../onboardingRecentPicks";

const CATEGORIES = ["gaming", "tech", "sneakers", "fashion", "collectibles", "home", "auto"];

function rotatePicks(pool, runs) {
  const recent = [];
  const shown = [];
  for (let i = 0; i < runs; i += 1) {
    const pick = chooseFreshCandidate(pool, (item) => item.id, recent);
    shown.push(pick.id);
    recent.unshift(pick.id);
  }
  return shown;
}

describe("onboarding discovery variety", () => {
  test.each(CATEGORIES)("%s hero seeds are not a single generic query", (category) => {
    const seeds = categoryHeroSearchMap[category];
    expect(seeds.length).toBeGreaterThan(0);
    expect(new Set(seeds).size).toBe(seeds.length);
  });

  test("sneakers and fashion seeds differ and include recognizable products", () => {
    expect(categoryHeroSearchMap.sneakers.join(" ")).toMatch(/Jordan|Dunk|Travis/i);
    expect(categoryHeroSearchMap.fashion.join(" ")).toMatch(/Supreme|Off-White|BAPE/i);
    expect(categoryHeroSearchMap.sneakers).not.toEqual(categoryHeroSearchMap.fashion);
  });

  test("desirability hint does not treat a generic Nike title as hype", () => {
    expect(desirabilityHintScore("Nike Pacific running shoe size 10")).toBe(0);
    expect(desirabilityHintScore("Air Jordan 1 Retro High OG")).toBeGreaterThan(0);
  });

  test.each(CATEGORIES)("rotates 10 picks inside %s when alternatives exist", (category) => {
    const pool = Array.from({ length: 8 }, (_, index) => ({
      id: `${category}-${index + 1}`,
    }));
    const shown = rotatePicks(pool, 10);
    const unique = new Set(shown);
    expect(unique.size).toBeGreaterThan(1);
    expect(shown.slice(0, 8).every((id, index) => shown.indexOf(id) === index)).toBe(true);
  });

  test("combined sneaker and fashion interests do not collapse to one id", () => {
    const pool = [
      ...categoryHeroSearchMap.sneakers.map((seed, index) => ({ id: `snk-${index}`, seed })),
      ...categoryHeroSearchMap.fashion.map((seed, index) => ({ id: `fsh-${index}`, seed })),
    ];
    const shown = rotatePicks(pool, 10);
    expect(new Set(shown).size).toBeGreaterThanOrEqual(8);
  });
});
