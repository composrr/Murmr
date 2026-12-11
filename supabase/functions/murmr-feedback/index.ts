// murmr-feedback: receives "Send feedback" reports from the Murmr desktop app.
//
// 1. Checks the report (size cap, honeypot, rate limits per install and per IP).
// 2. Stores it in murmr.feedback (draper-home project).
// 3. Opens an issue in the PRIVATE repo composrr/murmr-feedback labeled
//    `feedback` + `bug`/`idea`, which starts the Claude triage workflow there
//    (.github/workflows/feedback-agent.yml). Fixes go to composrr/Murmr as draft PRs.
//
// The app holds no secret: this function is deployed with verify_jwt = false.
// Secrets live in the project's Edge Function secrets:
//   FEEDBACK_GITHUB_TOKEN  fine-grained token, Issues read/write on composrr/murmr-feedback only.
//   SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY  provided by Supabase.
// If FEEDBACK_GITHUB_TOKEN is missing the report is still stored, and the issue
// is opened by a later call once the token exists (see retryPending).
//
// No imports on purpose: plain fetch to PostgREST, so the file deploys as one
// file and the pure helpers can be tested with node (index.test.mjs).

export const LIMITS = {
  bodyBytes: 64 * 1024,
  message: 5000,
  email: 254,
  diagnosticsBytes: 24 * 1024,
  perInstallPerHour: 5,
  perInstallPerDay: 20,
  perIpPerHour: 20,
};

export const REPO = "composrr/murmr-feedback";
const KINDS = ["bug", "idea", "other"] as const;
type Kind = (typeof KINDS)[number];

export interface Report {
  kind: Kind;
  message: string;
  email: string | null;
  install_id: string;
  app_version: string | null;
  os: string | null;
  diagnostics: Record<string, unknown> | null;
}

export type Checked =
  | { ok: true; report: Report }
  | { ok: false; status: number; error: string }
  | { ok: "honeypot" };

const str = (v: unknown, max: number): string | null =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;

/** Validate a parsed request body. Pure: no I/O. */
export function checkReport(body: unknown): Checked {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, status: 400, error: "bad_body" };
  }
  const b = body as Record<string, unknown>;
  // Honeypot: a hidden field real clients always leave empty.
  if (typeof b.website === "string" && b.website.length > 0) return { ok: "honeypot" };

  const kind = b.kind;
  if (typeof kind !== "string" || !(KINDS as readonly string[]).includes(kind)) {
    return { ok: false, status: 400, error: "bad_kind" };
  }
  const message = typeof b.message === "string" ? b.message.trim() : "";
  if (!message) return { ok: false, status: 400, error: "empty_message" };
  if (message.length > LIMITS.message) return { ok: false, status: 413, error: "message_too_long" };

  const install = typeof b.install_id === "string" ? b.install_id.trim() : "";
  if (!/^[A-Za-z0-9-]{8,64}$/.test(install)) return { ok: false, status: 400, error: "bad_install_id" };

  let email = str(b.email, LIMITS.email + 1);
  if (email !== null) {
    if (email.length > LIMITS.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { ok: false, status: 400, error: "bad_email" };
    }
  }

  let diagnostics: Record<string, unknown> | null = null;
  if (b.diagnostics != null) {
    if (typeof b.diagnostics !== "object" || Array.isArray(b.diagnostics)) {
      return { ok: false, status: 400, error: "bad_diagnostics" };
    }
    if (new TextEncoder().encode(JSON.stringify(b.diagnostics)).length > LIMITS.diagnosticsBytes) {
      return { ok: false, status: 413, error: "diagnostics_too_big" };
    }
    diagnostics = b.diagnostics as Record<string, unknown>;
  }

  return {
    ok: true,
    report: {
      kind: kind as Kind,
      message,
      email,
      install_id: install,
      app_version: str(b.app_version, 40),
      os: str(b.os, 120),
      diagnostics,
    },
  };
}

/** The signed-in user's token from the app, if any. Never stored. */
export function userToken(body: unknown): string | null {
  const t = body && typeof body === "object" ? (body as Record<string, unknown>).user_token : null;
  return typeof t === "string" && /^[A-Za-z0-9._-]{20,4096}$/.test(t) ? t : null;
}

/** Stop @mentions and stray markup in user text from doing anything on GitHub. */
export function defang(s: string): string {
  return s.replace(/@/g, "@\u200b").replace(/~~~/g, "~\u200b~~");
}

export function issueTitle(r: Pick<Report, "kind" | "message">): string {
  const tag = r.kind === "bug" ? "Bug" : r.kind === "idea" ? "Idea" : "Feedback";
  const firstLine = r.message.split(/\r?\n/).find((l) => l.trim()) ?? "";
  const short = firstLine.trim().replace(/\s+/g, " ");
  const clipped = short.length > 70 ? short.slice(0, 67).trimEnd() + "…" : short;
  return defang(`[${tag}] ${clipped}`);
}

export function issueLabels(kind: Kind): string[] {
  return kind === "other" ? ["feedback"] : ["feedback", kind];
}

export function issueBody(r: Report, id: string, signedIn = false): string {
  const d = r.diagnostics ?? {};
  const line = (k: string, v: unknown) =>
    v === undefined || v === null || v === "" ? "" : `| ${k} | ${defang(String(v)).replace(/\|/g, "\\|").replace(/\n/g, " ")} |\n`;
  const { perf_log_tail, ...rest } = d as Record<string, unknown>;
  let s = "";
  s += `**From a Murmr user** (sent from the app's Send feedback button).\n\n`;
  s += "~~~text\n" + defang(r.message) + "\n~~~\n\n";
  s += "| | |\n|---|---|\n";
  s += line("Type", r.kind);
  s += line("App version", r.app_version);
  s += line("System", r.os);
  for (const [k, v] of Object.entries(rest)) {
    s += line(k.replace(/_/g, " "), typeof v === "object" ? JSON.stringify(v) : v);
  }
  // In a code span so the address copies cleanly and can't @mention anyone.
  s += r.email ? `| Reply email | \`${r.email.replace(/[`|\\]/g, "")}\` |\n` : line("Reply email", "none");
  s += line("Account", signedIn ? "signed in" : "not signed in");
  s += line("Install", r.install_id.slice(0, 8));
  s += line("Feedback id", id);
  if (typeof perf_log_tail === "string" && perf_log_tail.trim()) {
    s += "\n<details><summary>Speed log (last lines, no dictated text)</summary>\n\n~~~text\n";
    s += defang(perf_log_tail) + "\n~~~\n</details>\n";
  }
  if (!r.diagnostics) s += "\n_The user chose not to include system info._\n";
  s += "\n<!-- murmr-feedback:" + id + " -->\n";
  return s;
}

// ---------------------------------------------------------------- I/O below

type Env = { url: string; key: string; gh: string | null };

function env(): Env {
  // deno-lint-ignore no-explicit-any
  const D = (globalThis as any).Deno;
  return {
    url: D.env.get("SUPABASE_URL"),
    key: D.env.get("SUPABASE_SERVICE_ROLE_KEY"),
    gh: D.env.get("FEEDBACK_GITHUB_TOKEN") ?? null,
  };
}

function rest(e: Env, path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${e.url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: e.key,
      Authorization: `Bearer ${e.key}`,
      "Accept-Profile": "murmr",
      "Content-Profile": "murmr",
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
}

async function countSince(e: Env, col: string, val: string, sinceMs: number): Promise<number> {
  const since = new Date(Date.now() - sinceMs).toISOString();
  const r = await rest(
    e,
    `feedback?select=id&${col}=eq.${encodeURIComponent(val)}&created_at=gte.${encodeURIComponent(since)}`,
    { method: "HEAD", headers: { Prefer: "count=exact" } },
  );
  const range = r.headers.get("content-range") ?? "*/0";
  return Number(range.split("/")[1] ?? 0) || 0;
}

async function sha256(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Ask Supabase Auth who owns this token. Bad or expired token: null. */
async function userIdFor(e: Env, token: string | null): Promise<string | null> {
  if (!token) return null;
  try {
    const res = await fetch(`${e.url}/auth/v1/user`, { headers: { apikey: e.key, Authorization: `Bearer ${token}` } });
    if (!res.ok) return null;
    const u = await res.json();
    return typeof u?.id === "string" ? u.id : null;
  } catch {
    return null;
  }
}

async function openIssue(e: Env, r: Report, id: string, signedIn = false): Promise<void> {
  if (!e.gh) {
    await rest(e, `feedback?id=eq.${id}`, {
      method: "PATCH",
      body: JSON.stringify({ github_error: "no FEEDBACK_GITHUB_TOKEN yet" }),
    });
    return;
  }
  const res = await fetch(`https://api.github.com/repos/${REPO}/issues`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${e.gh}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "murmr-feedback",
    },
    body: JSON.stringify({ title: issueTitle(r), body: issueBody(r, id, signedIn), labels: issueLabels(r.kind) }),
  });
  const patch = res.ok
    ? await res.json().then((j) => ({ github_issue_number: j.number, github_issue_url: j.html_url, github_error: null }))
    : { github_error: `GitHub ${res.status}: ${(await res.text()).slice(0, 300)}` };
  await rest(e, `feedback?id=eq.${id}`, { method: "PATCH", body: JSON.stringify(patch) });
}

/** Open issues for up to 3 stored reports that don't have one yet (token added late, GitHub down). */
async function retryPending(e: Env, skipId: string): Promise<void> {
  if (!e.gh) return;
  const week = new Date(Date.now() - 7 * 864e5).toISOString();
  const r = await rest(
    e,
    `feedback?select=*&github_issue_number=is.null&id=neq.${skipId}&created_at=gte.${encodeURIComponent(week)}&order=created_at.asc&limit=3`,
  );
  if (!r.ok) return;
  for (const row of (await r.json()) as (Report & { id: string; user_id: string | null })[]) {
    await openIssue(e, row, row.id, !!row.user_id).catch(() => {});
  }
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

export async function handler(req: Request): Promise<Response> {
  if (req.method !== "POST") return json(405, { error: "method" });
  const raw = await req.text();
  if (new TextEncoder().encode(raw).length > LIMITS.bodyBytes) return json(413, { error: "too_big" });
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return json(400, { error: "bad_json" });
  }
  const c = checkReport(parsed);
  if (c.ok === "honeypot") return json(200, { ok: true, id: null, issue: null });
  if (c.ok === false) return json(c.status, { error: c.error });
  const r = c.report;
  const e = env();

  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  const ipHash = ip ? await sha256("murmr-feedback:" + ip) : null;
  const [hour, day, ipHour] = await Promise.all([
    countSince(e, "install_id", r.install_id, 3600e3),
    countSince(e, "install_id", r.install_id, 864e5),
    ipHash ? countSince(e, "client_ip_hash", ipHash, 3600e3) : Promise.resolve(0),
  ]);
  if (hour >= LIMITS.perInstallPerHour || day >= LIMITS.perInstallPerDay || ipHour >= LIMITS.perIpPerHour) {
    return json(429, { error: "rate_limited" });
  }

  const userId = await userIdFor(e, userToken(parsed));
  const ins = await rest(e, "feedback", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ ...r, client_ip_hash: ipHash, user_id: userId }),
  });
  if (!ins.ok) {
    console.error("insert failed", ins.status, await ins.text());
    return json(500, { error: "store_failed" });
  }
  const [row] = await ins.json();
  const id: string = row.id;

  await openIssue(e, r, id, !!userId).catch((err) => console.error("issue failed", err));
  await retryPending(e, id).catch(() => {});

  const after = await rest(e, `feedback?select=github_issue_number&id=eq.${id}`).then((x) => x.json()).catch(() => []);
  return json(200, { ok: true, id, issue: after?.[0]?.github_issue_number ?? null });
}

// deno-lint-ignore no-explicit-any
if (typeof (globalThis as any).Deno !== "undefined") (globalThis as any).Deno.serve(handler);
