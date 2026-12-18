import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const JOB_TIMEOUT_MS = Number(process.env.SAVVY_INTEL_JOB_TIMEOUT_MS) || 25_000;
export const MAX_CONCURRENT_JOBS = Math.min(Number(process.env.SAVVY_INTEL_MAX_JOBS) || 2, 2);
export const STAGING_DIR =
  process.env.SAVVY_INTEL_STAGING_DIR ||
  path.resolve(__dirname, "..", "..", "..", "staging", "savvy-scout-intelligence");