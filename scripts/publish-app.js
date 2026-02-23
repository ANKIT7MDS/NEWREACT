import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const distApp = path.resolve(repoRoot, 'dist', 'app');
const publishDir = path.resolve(repoRoot, 'react');

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: 'inherit', ...opts });
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited with ${code}`))));
  });
}

async function copyRecursive(src, dest) {
  const stat = await fs.stat(src);
  if (stat.isDirectory()) {
    await fs.mkdir(dest, { recursive: true });
    for (const e of await fs.readdir(src)) {
      await copyRecursive(path.join(src, e), path.join(dest, e));
    }
    return;
  }
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.copyFile(src, dest);
}

async function main() {
  console.log('▶ Building React app');
  await run(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build:app'], { cwd: repoRoot });

  console.log('▶ Publishing to /react (static folder)');
  await fs.rm(publishDir, { recursive: true, force: true });
  await copyRecursive(distApp, publishDir);

  console.log('✅ Done. Commit the new /react folder and open: /react/');
}

main().catch((e) => {
  console.error('❌ publish:app failed:', e);
  process.exit(1);
});
