#!/usr/bin/env node
// Uploads every .js file in src/ to Screeps as one code branch.
// Needs SCREEPS_TOKEN (create it at https://screeps.com/a/#!/account/auth-tokens).
// Optional: SCREEPS_BRANCH (default "default"), SCREEPS_HOST (default https://screeps.com).
const fs = require('fs');
const path = require('path');

const token = process.env.SCREEPS_TOKEN;
const branch = process.env.SCREEPS_BRANCH || 'default';
const host = (process.env.SCREEPS_HOST || 'https://screeps.com').replace(/\/$/, '');
const dryRun = process.argv.includes('--dry-run');

const srcDir = path.join(__dirname, '..', 'src');
const modules = {};
for (const file of fs.readdirSync(srcDir)) {
  if (!file.endsWith('.js')) continue;
  modules[path.basename(file, '.js')] = fs.readFileSync(path.join(srcDir, file), 'utf8');
}
if (!modules.main) {
  console.error('src/main.js is missing');
  process.exit(1);
}

console.log(`Modules: ${Object.keys(modules).join(', ')} -> branch "${branch}" on ${host}`);
if (dryRun) process.exit(0);
if (!token) {
  console.error('SCREEPS_TOKEN is not set');
  process.exit(1);
}

(async () => {
  const res = await fetch(`${host}/api/user/code`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Token': token },
    body: JSON.stringify({ branch, modules }),
  });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = { raw: text }; }
  if (!res.ok || body.ok !== 1) {
    console.error(`Upload failed (${res.status}):`, body);
    process.exit(1);
  }
  console.log('Upload OK');
})().catch(err => { console.error(err); process.exit(1); });
