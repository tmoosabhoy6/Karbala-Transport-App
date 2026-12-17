#!/usr/bin/env node
/**
 * `wrangler deploy` that also works in a Claude Code cloud session, where HTTPS goes through an agent proxy
 * that adds the Cloudflare key. Node ignores HTTPS_PROXY unless NODE_USE_ENV_PROXY=1, so turn that on and
 * give wrangler a placeholder token for the proxy to replace. On a normal computer nothing changes.
 * Extra arguments are passed through, e.g. `node scripts/deploy.mjs --dry-run` or `node scripts/deploy.mjs secret put NAME`.
 */
import { spawnSync } from 'node:child_process';

const env = { ...process.env };
if (env.HTTPS_PROXY || env.https_proxy) {
  env.NODE_USE_ENV_PROXY = '1';
  if (!env.CLOUDFLARE_API_TOKEN) env.CLOUDFLARE_API_TOKEN = 'injected-by-agent-proxy';
  env.CLOUDFLARE_ACCOUNT_ID ||= 'e0b516abfa79fbc38f42dfce604cfdf1';
}
const args = process.argv.slice(2);
const cmd = args[0] === 'secret' ? args : ['deploy', ...args];

/**
 * Every booking the live app holds (they live in the Worker's Durable Object database, not in the code),
 * read before and after a deploy so a release that loses saved data is caught at once. Null when unreadable.
 */
const APP = 'https://karbala-transport.tmoosabhoy6.workers.dev';
function saved() {
  const r = spawnSync('curl', ['-sf', '-m', '60', `${APP}/api/range?from=2000-01-01&to=2100-01-01`], { encoding: 'utf8', maxBuffer: 2 ** 28 });
  try { return JSON.parse(r.stdout).allocations.map((a) => a.id); } catch { return null; }
}
const before = cmd[0] === 'deploy' ? saved() : null;

const r = spawnSync('npx', ['wrangler', ...cmd], { stdio: 'inherit', env, shell: process.platform === 'win32' });
if (r.status !== 0 || cmd[0] !== 'deploy') process.exit(r.status ?? 1);

const after = saved();
if (!before || !after) console.warn('\nSaved data check skipped: the live app could not be read. Open the app and confirm past bookings are there.');
else {
  const lost = before.filter((id) => !after.includes(id));
  if (lost.length) {
    console.error(`\nSAVED DATA CHECK FAILED: ${lost.length} of ${before.length} bookings are missing after this deploy.`);
    console.error('Run `npx wrangler rollback` now, and do not deploy again until this is understood.');
    process.exit(1);
  }
  console.log(`\nSaved data check passed: all ${before.length} bookings from before the deploy are still there (${after.length} now).`);
}
