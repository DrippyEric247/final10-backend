import fs from "fs/promises";
import path from "path";
import { STAGING_DIR } from "../config.js";

export async function writeStagedReport(report, slug = "report") {
  const safe = String(slug).replace(/[^a-z0-9_-]+/gi, "_").slice(0, 80);
  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = STAGING_DIR;
  await fs.mkdir(dir, { recursive: true });
  const base = path.join(dir, `${safe}_${ts}`);
  await fs.writeFile(`${base}.json`, JSON.stringify(report, null, 2), "utf8");
  await fs.writeFile(`${base}.md`, report.reportMarkdown || "", "utf8");
  return { jsonPath: `${base}.json`, markdownPath: `${base}.md`, stagingDir: dir };
}