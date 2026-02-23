#!/usr/bin/env node
/**
 * Site integrity checks (zero-runtime-impact):
 *  - Ensure every local <script src> and <link href> points to an existing file
 *  - Detect common HTML issues: unclosed <script> tags, nested <script> inside Tailwind CDN tag
 *
 * Usage:
 *   node tools/check-site.js
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(process.cwd());

function listHtmlFiles() {
  return fs.readdirSync(ROOT, { withFileTypes: true })
    .filter(d => d.isFile() && d.name.toLowerCase().endsWith(".html"))
    .map(d => path.join(ROOT, d.name));
}

function fileExists(relPath) {
  const clean = relPath.split("?")[0].split("#")[0];
  // GitHub Pages style: leading '/' means project-root relative
  const normalized = clean.startsWith("/") ? clean.slice(1) : clean;
  const abs = path.resolve(ROOT, normalized);
  return fs.existsSync(abs);
}


function extractAttr(html, tag, attr) {
  // naive but robust for our static pages
  const re = new RegExp(`<${tag}\\b[^>]*\\b${attr}\\s*=\\s*["']([^"']+)["'][^>]*>`, "gi");
  const out = [];
  let m;
  while ((m = re.exec(html)) !== null) out.push(m[1]);
  return out;
}

function countOccurrences(str, needle) {
  return (str.match(new RegExp(needle, "gi")) || []).length;
}

let ok = true;
const htmlFiles = listHtmlFiles();

for (const file of htmlFiles) {
  const html = fs.readFileSync(file, "utf-8");
  const relName = path.relative(ROOT, file);

  // basic tag balance check for <script>
  const openScripts = countOccurrences(html, "<script");
  const closeScripts = countOccurrences(html, "</script>");
  if (openScripts !== closeScripts) {
    ok = false;
    console.error(`❌ ${relName}: script tags mismatch (open=${openScripts}, close=${closeScripts})`);
  }

  // detect inline JS accidentally inside Tailwind CDN script tag (common bug)
  // heuristic: tailwind <script src="https://cdn.tailwindcss.com"> should close immediately (no inline JS between)
  const tailwindRe = /<script\b[^>]*src=["']https:\/\/cdn\.tailwindcss\.com["'][^>]*>([\s\S]*?)<\/script>/gi;
  let tw;
  while ((tw = tailwindRe.exec(html)) !== null) {
    const inside = (tw[1] || "").trim();
    if (inside.length > 0) {
      ok = false;
      console.error(`❌ ${relName}: Tailwind CDN script contains inline JS. Move inline JS to a separate <script> tag/file.`);
    }
  }

  // check local assets in <script src> and <link href>
  const scriptSrcs = extractAttr(html, "script", "src")
    .filter(s => !/^https?:\/\//i.test(s) && !s.startsWith("data:"));
  const linkHrefs = extractAttr(html, "link", "href")
    .filter(h => !/^https?:\/\//i.test(h) && !h.startsWith("data:"));

  for (const src of scriptSrcs) {
    if (!fileExists(src)) {
      ok = false;
      console.error(`❌ ${relName}: missing script file -> ${src}`);
    }
  }
  for (const href of linkHrefs) {
    if (!fileExists(href)) {
      ok = false;
      console.error(`❌ ${relName}: missing link file -> ${href}`);
    }
  }
}

if (ok) {
  console.log("✅ All checks passed: HTML references valid, no obvious script-tag issues found.");
  process.exit(0);
} else {
  console.error("\n⚠️ One or more checks failed. Fix the reported items before deploying.");
  process.exit(1);
}
