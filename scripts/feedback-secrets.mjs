#!/usr/bin/env node
// One-time setup for the Send feedback pipeline. Run it yourself (Jon), on
// either machine:   node scripts/feedback-secrets.mjs
//
// It walks you through the three secrets the pipeline needs and puts each one
// where it belongs. Values are never printed or written to the repo.
//
//   1. FEEDBACK_GITHUB_TOKEN   lets the server open issues in the PRIVATE repo
//      composrr/murmr-feedback. Issues: write, that repo only. Goes to
//      Supabase (draper-home Edge Function secrets).
//   2. MURMR_PR_TOKEN          lets the agent push a fix branch and open a DRAFT
//      PR in composrr/Murmr. Contents + Pull requests: write, that repo only.
//      It cannot merge past your review, tag or release on its own: the workflow
//      only ever runs `git push` of one branch and `gh pr create --draft`.
//      Goes to composrr/murmr-feedback repo secrets.
//   3. CLAUDE_CODE_OAUTH_TOKEN lets the Claude agent run, on your Claude
//      subscription. Made by `claude setup-token`. Goes to composrr/murmr-feedback
//      repo secrets.
//   Two GitHub tokens instead of one so each can only touch one repo: the
//   server's token can't change Murmr code, the agent's can't read reports.
//   All three: master copy in Bitwarden, secure note "Murmr feedback secrets".
//
// Flags: --skip-issues-token  --skip-pr-token  --skip-claude-token
//        (keep what's already set)
//        --no-open  (don't open token pages; you already have them open)
//        --paste-claude-token  (reuse a Claude token you already have)

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import readline from 'node:readline';

const PROJECT_REF = 'cxwqhefyuymkiaflewgz';
const FEEDBACK_REPO = 'composrr/murmr-feedback';
const APP_REPO = 'composrr/Murmr';
const BW_ITEM = 'Murmr feedback secrets';
const isWin = process.platform === 'win32';
const args = new Set(process.argv.slice(2));

const patUrl = (name, description, perms) =>
  'https://github.com/settings/personal-access-tokens/new?' +
  new URLSearchParams({ name, description, target_name: 'composrr', expires_in: '365', ...perms });

const ISSUES_URL = patUrl(
  'Murmr feedback issues',
  'murmr-feedback Supabase function: opens issues in composrr/murmr-feedback. Repository access: only murmr-feedback.',
  { issues: 'write' },
);
const PR_URL = patUrl(
  'Murmr feedback agent PRs',
  'Feedback agent: pushes a fix branch and opens draft PRs in composrr/Murmr. Repository access: only Murmr.',
  { contents: 'write', pull_requests: 'write' },
);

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

async function githubToken(n, title, url, repoName, perms, check) {
  step(n, title);
  if (args.has('--no-open')) {
    console.log(`Copy the token for ${repoName} from the page you have open (select it, Ctrl+C).`);
  } else {
    console.log('A GitHub page opens with the token filled in.');
    console.log(`On it: under "Repository access" pick "Only select repositories" -> ${repoName}.`);
    console.log(`Check the permissions say ${perms}. Click "Generate token", then copy it.`);
    openUrl(url);
    console.log(`(If no page opened: ${url})`);
  }
  for (;;) {
    const t = await askHidden('Paste the GitHub token (hidden): ');
    if (!t) continue;
    const r = await fetch(`https://api.github.com/repos/${check}`, {
      headers: { Authorization: `Bearer ${t}`, 'User-Agent': 'murmr-feedback-setup' },
    });
    if (r.ok) {
      console.log('Token works.');
      return t;
    }
    console.log(`GitHub said ${r.status}. Check you picked the ${repoName} repository, then paste again.`);
  }
}

async function claudeToken() {
  step(3, 'Claude token for the triage agent');
  if (args.has('--paste-claude-token')) {
    console.log('Paste the Claude token you already have (starts with sk-ant-).');
  } else {
    console.log('This runs `claude setup-token`. Sign in if asked; it prints a token at the end. Copy it.');
    run('claude', ['setup-token'], { stdio: 'inherit' });
  }
  for (;;) {
    const t = await askHidden('Paste the Claude token (hidden): ');
    if (t.startsWith('sk-ant-')) return t;
    console.log('That doesn\'t look like a Claude token (it starts with "sk-ant-"). Try again.');
  }
}

function setSupabaseSecret(token) {
  step(4, 'Saving the issues token in Supabase (draper-home)');
  const dir = mkdtempSync(join(tmpdir(), 'murmr-fb-'));
  const env = join(dir, 'secrets.env');
  writeFileSync(env, `FEEDBACK_GITHUB_TOKEN=${token}\n`, { mode: 0o600 });
  try {
    const cmdArgs = ['-y', 'supabase@latest', 'secrets', 'set', '--yes', '--project-ref', PROJECT_REF, '--env-file', env];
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

function setGithubSecret(name, token) {
  console.log(`Saving ${name} in ${FEEDBACK_REPO} repo secrets.`);
  const r = run('gh', ['secret', 'set', name, '-R', FEEDBACK_REPO], {
    input: token,
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  if (r.status !== 0) throw new Error(`gh secret set ${name} failed.`);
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
  step(6, `Master copy in Bitwarden ("${BW_ITEM}")`);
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
    `\n# MURMR_PR_TOKEN, CLAUDE_CODE_OAUTH_TOKEN -> GitHub ${FEEDBACK_REPO} repo secrets.` +
    `\n# Re-run: node scripts/feedback-secrets.mjs (in the Murmr repo)`;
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
  if (!args.has('--skip-issues-token'))
    saved.FEEDBACK_GITHUB_TOKEN = await githubToken(
      1, 'GitHub token for opening feedback issues', ISSUES_URL, 'murmr-feedback',
      'Issues: Read and write', `${FEEDBACK_REPO}/issues?per_page=1`,
    );
  if (!args.has('--skip-pr-token'))
    saved.MURMR_PR_TOKEN = await githubToken(
      2, 'GitHub token for the agent\'s draft fix PRs', PR_URL, 'Murmr',
      'Contents: Read and write, Pull requests: Read and write', `${APP_REPO}/pulls?per_page=1`,
    );
  if (!args.has('--skip-claude-token')) saved.CLAUDE_CODE_OAUTH_TOKEN = await claudeToken();
  if (saved.FEEDBACK_GITHUB_TOKEN) setSupabaseSecret(saved.FEEDBACK_GITHUB_TOKEN);
  if (saved.MURMR_PR_TOKEN || saved.CLAUDE_CODE_OAUTH_TOKEN) step(5, 'Saving the agent secrets on GitHub');
  if (saved.MURMR_PR_TOKEN) setGithubSecret('MURMR_PR_TOKEN', saved.MURMR_PR_TOKEN);
  if (saved.CLAUDE_CODE_OAUTH_TOKEN) setGithubSecret('CLAUDE_CODE_OAUTH_TOKEN', saved.CLAUDE_CODE_OAUTH_TOKEN);
  if (Object.keys(saved).length) saveBitwarden(saved);
  await ask('\nAll set. Press Enter to close.');
}

main().catch((e) => {
  console.error(`\nStopped: ${e.message}`);
  process.exit(1);
});
