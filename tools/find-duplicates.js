#!/usr/bin/env node
/**
 * Find identical (byte-for-byte) duplicate files across assets/js and assets/css.
 * Zero-risk helper: does NOT modify files, only prints a report.
 *
 * Usage:
 *   node tools/find-duplicates.js
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = path.resolve(process.cwd());
const TARGET_DIRS = [
  path.join(ROOT, "assets", "js"),
  path.join(ROOT, "assets", "css"),
];

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else if (entry.isFile()) out.push(p);
  }
  return out;
}

function sha256File(p) {
  const h = crypto.createHash("sha256");
  h.update(fs.readFileSync(p));
  return h.digest("hex");
}

const files = TARGET_DIRS.flatMap(d => walk(d)).filter(p => /\.(js|css)$/i.test(p));

const groups = new Map(); // hash -> [files]
for (const f of files) {
  const hash = sha256File(f);
  const arr = groups.get(hash) || [];
  arr.push(f);
  groups.set(hash, arr);
}

const dupes = [...groups.entries()].filter(([, arr]) => arr.length > 1);
dupes.sort((a, b) => b[1].length - a[1].length);

if (dupes.length === 0) {
  console.log("✅ No identical duplicate JS/CSS files found.");
  process.exit(0);
}

console.log(`⚠️ Found ${dupes.length} identical duplicate group(s):\n`);
for (const [hash, arr] of dupes) {
  const rel = arr.map(p => path.relative(ROOT, p));
  console.log(`--- ${arr.length} files | sha256=${hash.slice(0, 12)}...`);
  for (const r of rel) console.log(`  - ${r}`);
  console.log("");
}
