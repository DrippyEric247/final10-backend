/**
 * Fail production builds if the Savvy Universe demo is tree-shaken out.
 * Prevents Vercel from marking "Ready" while serving a bundle without /savvy-universe.
 */

const fs = require("fs");
const path = require("path");

const buildDir = path.join(__dirname, "..", "build", "static", "js");
const markers = ["value-lens", "Savvy Universe", "sud-kicker"];

if (!fs.existsSync(buildDir)) {
  console.error("[verify-universe-demo-bundle] build/static/js missing — run npm run build first.");
  process.exit(1);
}

const main = fs.readdirSync(buildDir).find((name) => /^main\.[a-z0-9]+\.js$/i.test(name));
if (!main) {
  console.error("[verify-universe-demo-bundle] main.*.js chunk not found.");
  process.exit(1);
}

const text = fs.readFileSync(path.join(buildDir, main), "utf8");
const missing = markers.filter((m) => !text.includes(m));
if (missing.length) {
  console.error(
    "[verify-universe-demo-bundle] Demo V2 markers missing from",
    main,
    ":",
    missing.join(", ")
  );
  process.exit(1);
}

console.log("[verify-universe-demo-bundle] ok", main, markers.join(", "));