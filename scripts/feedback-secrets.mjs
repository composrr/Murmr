#!/usr/bin/env node
// One-time setup for the Send feedback pipeline. Run it yourself (Jon), on
// either machine:   node scripts/feedback-secrets.mjs
//
// It walks you through the two secrets the pipeline needs and puts each one
// where it belongs. Values are never printed or written to the repo.
//
//   1. FEEDBACK_GITHUB_TOKEN   lets the server open issues in composrr/Murmr.
//      You make it on GitHub (page opens pre-filled). Goes to Supabase
//      (draper-home Edge Function secrets).
//   2. CLAUDE_CODE_OAUTH_TOKEN lets the Claude agent run on new issues, on
//      your Claude subscription. Made by `claude setup-token`. Goes to the
//      composrr/Murmr GitHub repo secrets.
//   Both: master copy in Bitwarden, secure note "Murmr feedback secrets".
//
// Flags: --skip-github-token  --skip-claude-token  (keep what's already set)

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import readline from 'node:readline';

const PROJECT_REF = 'cxwqhefyuymkiaflewgz';
const REPO = 'composrr/Murmr';
const BW_ITEM = 'Murmr feedback secrets';
const isWin = process.platform === 'win32';
const args = new Set(process.argv.slice(2));

const PAT_URL =
  'https://github.com/settings/personal-access-tokens/new?' +
  new URLSearchParams({
    name: 'Murmr feedback issues',
    description:
      'Used by the murmr-feedback Supabase Edge Function to open issues in composrr/Murmr. Repository access: only composrr/Murmr.',
    target_name: 'composrr',
    expires_in: '366',
    issues: 'write',
  });

// On Windows, bw and npx are .cmd files, which need a shell; quote each
// argument ourselves so names with spaces survive.
const q = (a) => (/^[\w@%+=:,./\-]+$/.test(a) ? a : `"${a.replace(/"/g, '\\"')}"`);
function run(cmd, cmdArgs, opts = {}) {
  return isWin
    ? spawnSync([cmd, ...cmdArgs.map(q)].join(' '), { shell: true, encoding: 'utf8', ...opts })
    : spawnSync(cmd, cmdArgs, { encoding: 'utf8', ...opts });
}

function openUrl(url) {
  if (isWin) spawnSync('explorer.exe', [url]);
  else spawnSync(process.platform === 'darwin' ? 'open' : 'xdg-open', [url]);
}

/** Ask for a value without echoing it. */
function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => {
      if (s.includes(question)) rl.output.write(s);
    };
    rl.question(question, (v) => {
      rl.close();
      process.stdout.write('\n');
      resolve(v.trim());
    });
  });
}

function ask(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (v) => {
      rl.close();
      resolve(v.trim());
    });
  });
}

function step(n, text) {
  console.log(`\n=== ${n}. ${text}`);
}

async function githubToken() {
  step(1, 'GitHub token for opening issues');
  console.log('A GitHub page opens with the token filled in.');
  console.log('On it: under "Repository access" pick "Only select repositories" -> Murmr.');
  console.log('Check that Issues says "Read and write". Click "Generate token", then copy it.');
  openUrl(PAT_URL);
  console.log(`(If no page opened: ${PAT_URL})`);
  for (;;) {
    const t = await askHidden('Paste the GitHub token (hidden): ');
    if (!t) continue;
    const r = await fetch(`https://api.github.com/repos/${REPO}/issues?per_page=1`, {
      headers: { Authorization: `Bearer ${t}`, 'User-Agent': 'murmr-feedback-setup' },
    });
    if (r.ok) {
      console.log('Token works.');
      return t;
    }
    console.log(`GitHub said ${r.status}. Check you picked the Murmr repository, then paste again.`);
  }
}

async function claudeToken() {
  step(2, 'Claude token for the triage agent');
  console.log('This runs `claude setup-token`. Sign in if asked; it prints a token at the end. Copy it.');
  run('claude', ['setup-token'], { stdio: 'inherit' });
  for (;;) {
    const t = await askHidden('Paste the Claude token (hidden): ');
    if (t.startsWith('sk-ant-')) return t;
    console.log('That doesn\'t look like a Claude token (it starts with "sk-ant-"). Try again.');
  }
}

function setSupabaseSecret(token) {
  step(3, 'Saving the GitHub token in Supabase (draper-home)');
  const dir = mkdtempSync(join(tmpdir(), 'murmr-fb-'));
  const env = join(dir, 'secrets.env');
  writeFileSync(env, `FEEDBACK_GITHUB_TOKEN=${token}\n`, { mode: 0o600 });
  try {
    const cmdArgs = ['-y', 'supabase@latest', 'secrets', 'set', '--project-ref', PROJECT_REF, '--env-file', env];
    let r = run('npx', cmdArgs, { stdio: 'inherit' });
    if (r.status !== 0) {
      console.log('Supabase needs you to sign in (use the personal account that owns draper-home).');
      run('npx', ['-y', 'supabase@latest', 'login'], { stdio: 'inherit' });
      r = run('npx', cmdArgs, { stdio: 'inherit' });
    }
    if (r.status !== 0) throw new Error('Could not set the Supabase secret.');
    console.log('Saved in Supabase.');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function setGithubSecret(token) {
  step(4, 'Saving the Claude token as a GitHub repo secret');
  const r = run('gh', ['secret', 'set', 'CLAUDE_CODE_OAUTH_TOKEN', '-R', REPO], {
    input: token,
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  if (r.status !== 0) throw new Error('gh secret set failed.');
  console.log('Saved in GitHub.');
}

function bwSession() {
  const st = JSON.parse(run('bw', ['status']).stdout || '{}').status;
  if (st === 'unauthenticated') run('bw', ['login'], { stdio: 'inherit' });
  if (st !== 'unlocked') {
    console.log('Unlock Bitwarden (your master password):');
    const r = run('bw', ['unlock', '--raw'], { stdio: ['inherit', 'pipe', 'inherit'] });
    if (r.status !== 0 || !r.stdout.trim()) throw new Error('Bitwarden unlock failed.');
    return r.stdout.trim();
  }
  return process.env.BW_SESSION || '';
}

function saveBitwarden(values) {
  step(5, `Master copy in Bitwarden ("${BW_ITEM}")`);
  const session = bwSession();
  const env = { ...process.env, ...(session ? { BW_SESSION: session } : {}) };
  run('bw', ['sync'], { env });
  const found = JSON.parse(run('bw', ['list', 'items', '--search', BW_ITEM], { env }).stdout || '[]').find(
    (i) => i.name === BW_ITEM,
  );
  // Keep any value we didn't replace this time.
  const old = {};
  for (const line of (found?.notes ?? '').split('\n')) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m) old[m[1]] = m[2];
  }
  const merged = { ...old, ...values };
  const notes =
    Object.entries(merged)
      .map(([k, v]) => `${k}=${v}`)
      .join('\n') +
    `\n\n# FEEDBACK_GITHUB_TOKEN -> Supabase draper-home (${PROJECT_REF}) Edge Function secret.` +
    `\n# CLAUDE_CODE_OAUTH_TOKEN -> GitHub ${REPO} repo secret. Re-run: node scripts/feedback-secrets.mjs`;
  let item;
  if (found) {
    item = JSON.parse(run('bw', ['get', 'item', found.id], { env }).stdout);
    item.notes = notes;
  } else {
    item = JSON.parse(run('bw', ['get', 'template', 'item'], { env }).stdout);
    Object.assign(item, { type: 2, secureNote: { type: 0 }, name: BW_ITEM, notes, login: null, fields: [], folderId: null });
  }
  const encoded = Buffer.from(JSON.stringify(item)).toString('base64');
  const r = found
    ? run('bw', ['edit', 'item', found.id], { env, input: encoded })
    : run('bw', ['create', 'item'], { env, input: encoded });
  if (r.status !== 0) throw new Error(`Bitwarden save failed: ${r.stderr}`);
  run('bw', ['sync'], { env });
  console.log(found ? 'Updated in Bitwarden.' : 'Saved in Bitwarden.');
}

async function main() {
  console.log('Murmr feedback setup. Nothing secret is printed.');
  const saved = {};
  if (!args.has('--skip-github-token')) saved.FEEDBACK_GITHUB_TOKEN = await githubToken();
  if (!args.has('--skip-claude-token')) saved.CLAUDE_CODE_OAUTH_TOKEN = await claudeToken();
  if (saved.FEEDBACK_GITHUB_TOKEN) setSupabaseSecret(saved.FEEDBACK_GITHUB_TOKEN);
  if (saved.CLAUDE_CODE_OAUTH_TOKEN) setGithubSecret(saved.CLAUDE_CODE_OAUTH_TOKEN);
  if (Object.keys(saved).length) saveBitwarden(saved);
  const again = await ask('\nAll set. Press Enter to close.');
  void again;
}

main().catch((e) => {
  console.error(`\nStopped: ${e.message}`);
  process.exit(1);
});
