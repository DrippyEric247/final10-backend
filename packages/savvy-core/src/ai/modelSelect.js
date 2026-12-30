import { TASK_PROFILES, listCatalogModels } from "./catalog.js";
import { coolingModelIds } from "./rateLimit.js";

export function selectModel({
  task,
  allowPaid = false,
  preferredModel = null,
  failedModels = [],
} = {}) {
  const profile = TASK_PROFILES[task] || TASK_PROFILES.search_intent;
  const failed = new Set([...failedModels, ...coolingModelIds()]);
  if (preferredModel && !failed.has(preferredModel)) {
    const preferred = listCatalogModels({ allowPaid }).find((model) => model.id === preferredModel);
    if (preferred) return preferred;
  }

  const ranked = listCatalogModels({ allowPaid })
    .filter((model) => !failed.has(model.id))
    .filter((model) => model.complexity.includes(profile.complexity) || model.tier === "free")
    .sort((a, b) => {
      if (a.tier !== b.tier) return a.tier === "free" ? -1 : 1;
      const aStructured = a.strengths.includes("structured-output") ? 0 : 1;
      const bStructured = b.strengths.includes("structured-output") ? 0 : 1;
      if (aStructured !== bStructured) return aStructured - bStructured;
      return a.inputPerToken + a.outputPerToken - (b.inputPerToken + b.outputPerToken);
    });

  const preferred = ranked.find((model) => model.id === "reflection/beam-contributor");
  if (preferred) return preferred;
  return ranked[0] || null;
}

export function estimateRequestCost(model, { promptTokens = 400, maxTokens = 220 } = {}) {
  if (!model) return 0;
  return Number(model.inputPerToken || 0) * promptTokens + Number(model.outputPerToken || 0) * maxTokens;
}
