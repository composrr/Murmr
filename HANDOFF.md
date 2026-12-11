# Murmr handoff

## Now

- Latest release: v0.1.80 (Mac now lowers music while dictating), 2026-12-11.
- Open: feedback button, draft PR composrr/Murmr#2 (needs Jon's secrets script, design OK, merge). Google sign-in + sync in session `murmr-sync` (branch `accounts-sync`).
- iPhone app dropped 2026-12-10: `composrr/murmr-ios` archived, removed from sync and Mac build lists.
- NOT TESTED ON MAC: v0.1.80 ducking compiled on the Mac but nobody has heard it work yet. Check `[duck] mac:` lines in perf.log (should say which device and the volume before/after). Mason (UAD Volt 176 interface) reported the bug.

## Log

- 2026-12-11: Settings section (branch `claude/settings-section-e3a356`, draft PR). Sidebar: Home / Insights / Dictionary, then Settings + version at the bottom left; Settings takes over the sidebar with categories + search. Pages in `src/windows/main/settings/`, search index in `settings/categories.tsx` (add new rows there). Old routes redirect. Account category reserved (hidden) for sign-in. Design canvas: https://claude.ai/artifact/C2aekaGTjUwPAgYqjdZrPV. NOT TESTED ON MAC: Permissions category, Cmd+, shortcut, sidebar vibrancy behind the new list.
- 2026-12-11: Send feedback (branch `claude/feedback-d4cfe5`, not merged). App button + tray item → Supabase Edge Function `murmr-feedback` (draper-home, table `murmr.feedback`) → issue in PRIVATE repo `composrr/murmr-feedback` labeled `feedback` → Claude workflow there (Linux) triages and may open a draft PR in `composrr/Murmr`. Needs Jon to run `node scripts/feedback-secrets.mjs` once. Final UI waits on design approval: https://claude.ai/artifact/UNSZnYp5ce1v4nmx3c6e5t. Details: section "Feedback pipeline" below.
- 2026-12-11: v0.1.80. "Duck system audio" was a no-op on Mac; added `src-tauri/src/audio_duck/macos_impl.rs` (CoreAudio device volume, restores unless moved by hand). Fixed self-hosted Mac CI: Homebrew rustup proxies weren't on PATH (`mac-check.yml`, `release.yml`).
- 2026-12-04: Checkup. Found bad auto-lists (rule cues "is/are/get", trailing "etc."/"and such") and the "I mean" rule deleting the word before it. Fixed in `src-tauri/src/transcribe/postprocess.rs` with tests; tightened AI cleanup's name-spelling rule in `src-tauri/src/llm/cleanup.rs`.
- 2026-11-25: v0.1.78 Mac builds fixed: self-hosted Mac signs from a throwaway keychain (`release.yml`).
- 2026-11-24: v0.1.78 released (redesign merged), v0.1.77 crash fix.

## Feedback pipeline

- App: `src-tauri/src/feedback/` (`core.rs` = logic, tested by `cargo test --manifest-path tools/feedback-core-test/Cargo.toml`; `mod.rs` = Tauri commands `send_feedback`, `feedback_diagnostics_preview`, offline queue `feedback-queue.json` retried 30 s after launch then every 15 min). UI: `src/windows/main/FeedbackDialog.tsx` (placeholder until the design is approved), sidebar button, tray item "Send feedback…".
- Server: `supabase/functions/murmr-feedback/index.ts` (tests: `node --test supabase/functions/murmr-feedback/index.test.mjs`), deployed to draper-home with verify_jwt off. Migration: `supabase/migrations/20261211000000_murmr_feedback.sql` (schema `murmr`, also added to exposed schemas). Limits: 5/hour and 20/day per install, 20/hour per IP, 5000-char message, 64 KB body, honeypot field `website`.
- Seeing reports: Jon watches composrr/murmr-feedback (All Activity), so GitHub emails jon.draper741@gmail.com within seconds of each report (the agent posts "looking at it" + a live-progress link, then a What happened / Plan / Status comment; fixes add a draft PR link). Inbox: https://github.com/composrr/murmr-feedback/issues
- Issues go to the PRIVATE repo `composrr/murmr-feedback` (the email is in the issue, in a code span). Reports saved before the GitHub token existed get their issue on the next report (up to 3 at a time, last 7 days).
- Agent: `.github/workflows/feedback-agent.yml` lives in `composrr/murmr-feedback`, runs only on the `feedback` label (or by hand with an issue number), checks out `composrr/Murmr`. It can comment and label; a fixed step (not the agent) pushes `feedback/issue-<n>` to Murmr and opens a DRAFT PR with `MURMR_PR_TOKEN`, linking back to the private issue. The PR text never copies the user's words. Never merges, tags or releases.
- Secrets: `FEEDBACK_GITHUB_TOKEN` (Supabase function secret; Issues write on murmr-feedback only), `MURMR_PR_TOKEN` (murmr-feedback repo secret; Contents + Pull requests write on Murmr only), `CLAUDE_CODE_OAUTH_TOKEN` (murmr-feedback repo secret). Set 2026-12-11 and tested end to end (report → private issue → agent comment). No Bitwarden copy (unlock failed); none is needed: if one is lost, regenerate it on GitHub or with `claude setup-token` and re-run `node scripts/feedback-secrets.mjs`.
- The Tauri glue compiles on Windows (CI `windows-check.yml` on the branch passed); it wasn't run in the real app on this PC (no Vulkan SDK). NOT TESTED ON MAC: OS version string (`sw_vers`), tray item, the whole form.
