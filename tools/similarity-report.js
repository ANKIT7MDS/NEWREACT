#!/usr/bin/env node
/**
 * Similarity report for JS files (heuristic).
 * Helps identify "near-duplicate" candidates for manual common extraction.
 * Zero-risk: does NOT modify any files.
 *
 * Usage:
 *   node tools/similarity-report.js
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(process.cwd());
const JS_DIR = path.join(ROOT, "assets", "js");

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else if (entry.isFile() && p.toLowerCase().endsWith(".js")) out.push(p);
  }
  return out;
}

function normalize(text) {
  // remove block + line comments, compress whitespace
  return text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Simple LCS-like similarity approximation:
// we compute a token overlap ratio to avoid heavy dependencies.
function tokenSimilarity(a, b) {
  const ta = new Set(a.split(/\b/).filter(Boolean));
  const tb = new Set(b.split(/\b/).filter(Boolean));
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  const denom = Math.max(1, Math.max(ta.size, tb.size));
  return inter / denom;
}

const files = walk(JS_DIR)
  .filter(p => !p.includes(`${path.sep}common${path.sep}`))
  .filter(p => !path.basename(p).startsWith("district_data_")); // data files are noisy

const contents = new Map();
for (const f of files) {
  contents.set(f, normalize(fs.readFileSync(f, "utf-8")));
}

const pairs = [];
for (let i = 0; i < files.length; i++) {
  for (let j = i + 1; j < files.length; j++) {
    const a = files[i], b = files[j];
    const sa = contents.get(a), sb = contents.get(b);
    const sim = tokenSimilarity(sa, sb);
    if (sim >= 0.55) {
      pairs.push({ a: path.relative(ROOT, a), b: path.relative(ROOT, b), sim: Number(sim.toFixed(3)) });
    }
  }
}

pairs.sort((x, y) => y.sim - x.sim);

if (pairs.length === 0) {
  console.log("✅ No high-similarity pairs found (threshold 0.55).");
  process.exit(0);
}

console.log("Top near-duplicate JS candidates (token similarity ≥ 0.55):\n");
for (const p of pairs.slice(0, 20)) {
  console.log(`${String(p.sim).padStart(5, " ")}  ${p.a}  <->  ${p.b}`);
}
