/**
 * Fail CI or post-deploy checks if the built client bundle is missing
 * Deal Card flip + wallet multiplier release markers.
 */
const fs = require("fs");
const path = require("path");

const buildDir = path.join(__dirname, "..", "build", "static", "js");
/** Strings that survive CRA production minification */
const markers = [
  "scout-card-stage",
  "synced with perks, eggs, and live events",
  "Tap to Unwrap",
];

if (!fs.existsSync(buildDir)) {
  console.error("[verify-beta-release-bundle] build/static/js missing — run npm run build first.");
  process.exit(1);
}

const main = fs.readdirSync(buildDir).find((name) => /^main\.[a-z0-9]+\.js$/i.test(name));
if (!main) {
  console.error("[verify-beta-release-bundle] main.*.js chunk not found.");
  process.exit(1);
}

const text = fs.readFileSync(path.join(buildDir, main), "utf8");
const missing = markers.filter((m) => !text.includes(m));
if (missing.length) {
  console.error(
    "[verify-beta-release-bundle] Release markers missing from",
    main,
    ":",
    missing.join(", ")
  );
  process.exit(1);
}

console.log("[verify-beta-release-bundle] ok", main, markers.join(", "));