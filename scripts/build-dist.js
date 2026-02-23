import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const distDir = path.resolve(repoRoot, 'dist');

const COPY_WHITELIST = [
  // HTML pages
  'index.html',
  'index_landing.html',
  'awseventlens-single-v3.html',
  'client-gallery.html',
  'staff-upload.html',
  'political-search.html',
  'political-admin-console.html',
  'political_visitor_form.html',
  'political_party_attendance_form.html',
  'political_mandal_reporting_form.html',
  'political_coordinator_entry_form.html',
  'political_program_info_form.html',
  'political_president_tour_form.html',
  'political_president_tour_dashboard.html',

  // Data
  'district_data.json',

  // Static directories
  'assets',
  'cdn-cgi'
];

async function rmDirSafe(p) {
  await fs.rm(p, { recursive: true, force: true });
}

async function copyRecursive(src, dest) {
  const stat = await fs.stat(src);
  if (stat.isDirectory()) {
    await fs.mkdir(dest, { recursive: true });
    const entries = await fs.readdir(src);
    for (const e of entries) {
      await copyRecursive(path.join(src, e), path.join(dest, e));
    }
    return;
  }
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.copyFile(src, dest);
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: 'inherit', ...opts });
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited with ${code}`))));
  });
}

async function main() {
  console.log('▶ Cleaning dist/');
  await rmDirSafe(distDir);
  await fs.mkdir(distDir, { recursive: true });

  console.log('▶ Copying legacy site into dist/');
  for (const item of COPY_WHITELIST) {
    const src = path.resolve(repoRoot, item);
    const dest = path.resolve(distDir, item);
    await copyRecursive(src, dest);
  }

  console.log('▶ Building React app into dist/app/');
  // Uses the same node/npm running this script.
  await run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build:app'], { cwd: repoRoot });

  console.log('✅ dist/ is ready. Deploy dist/ to GitHub Pages (same legacy URLs + /app for React).');
}

main().catch((err) => {
  console.error('❌ build:dist failed:', err);
  process.exit(1);
});
