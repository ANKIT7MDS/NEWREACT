#!/usr/bin/env node
/**
 * EventLens GitHub Pages - Cache-bust version bump tool
 *
 * Usage:
 *   node tools/bump-version.js 20260222_3
 *   node tools/bump-version.js   (auto timestamp)
 *
 * It replaces all occurrences of ?v=<token> in local HTML/JS/CSS files.
 * No runtime logic changes - this is only for updating query params.
 */

const fs = require('fs');
const path = require('path');

function pad2(n) { return String(n).padStart(2, '0'); }
function autoVersion() {
  const d = new Date();
  const y = d.getFullYear();
  const m = pad2(d.getMonth() + 1);
  const day = pad2(d.getDate());
  const hh = pad2(d.getHours());
  const mm = pad2(d.getMinutes());
  const ss = pad2(d.getSeconds());
  return `${y}${m}${day}_${hh}${mm}${ss}`;
}

const newVer = process.argv[2] && process.argv[2].trim() ? process.argv[2].trim() : autoVersion();

const exts = new Set(['.html', '.js', '.css']);
const ignoreDirs = new Set(['.git', 'node_modules']);

function walk(dir, out) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (ignoreDirs.has(e.name)) continue;
      walk(full, out);
    } else if (e.isFile()) {
      if (exts.has(path.extname(e.name).toLowerCase())) out.push(full);
    }
  }
}

const files = [];
walk(process.cwd(), files);

let changedFiles = 0;
let changedRepl = 0;

const re = /\?v=([A-Za-z0-9_\-\.]+)/g;

for (const f of files) {
  let txt;
  try {
    txt = fs.readFileSync(f, 'utf8');
  } catch {
    continue;
  }
  if (!txt.includes('?v=')) continue;

  let localCount = 0;
  const updated = txt.replace(re, (m) => {
    localCount++;
    return `?v=${newVer}`;
  });

  if (localCount > 0 && updated !== txt) {
    fs.writeFileSync(f, updated, 'utf8');
    changedFiles++;
    changedRepl += localCount;
  }
}

console.log(`Version set to: ${newVer}`);
console.log(`Updated files : ${changedFiles}`);
console.log(`Replacements  : ${changedRepl}`);
