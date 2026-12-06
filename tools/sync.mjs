#!/usr/bin/env node
// extension/collector.js is the single source of truth. The skill bundles a copy so it
// works when installed on its own (~/.claude/skills/accessibility-audit).
//   node tools/sync.mjs          copy source -> skill
//   node tools/sync.mjs --check  exit 1 if the copy is stale (use in CI / pre-commit)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "extension", "collector.js");
const dest = path.join(root, "skill", "accessibility-audit", "scripts", "collector.js");

const a = fs.readFileSync(src, "utf8");
const b = fs.existsSync(dest) ? fs.readFileSync(dest, "utf8") : null;

if (process.argv.includes("--check")) {
  if (a !== b) {
    console.error("skill/accessibility-audit/scripts/collector.js is out of date. Run: npm run sync");
    process.exit(1);
  }
  console.log("collector.js copies are in sync.");
} else {
  fs.writeFileSync(dest, a);
  console.log(`Synced ${path.relative(root, src)} -> ${path.relative(root, dest)}`);
}
