# Murmr handoff

## Now

- Latest release: v0.1.82 (final feedback form), right after v0.1.81 (Google sign-in + sync, Send feedback, new Settings section), 2026-12-11.
- Feedback form has its final look (Jon approved https://claude.ai/artifact/UNSZnYp5ce1v4nmx3c6e5t on 2026-12-11) (composrr/Murmr#5, in v0.1.82). Front end only; NOT TESTED ON MAC.
- Google sign-in + sync (composrr/Murmr#4, merged). Engine, local storage, server and tests are built; the UI is Settings › Account (`src/windows/main/settings/Account.tsx`), laid out from the canvas https://claude.ai/artifact/EmKLgit1scdyMFBt12g7gt. Sidebar corner line + popover (very bottom, under the version number): `src/windows/main/account/AccountCorner.tsx`. Not built from the canvas yet: the onboarding step, the device names on the Sync row, and a switch to turn settings sync off (settings always sync).
  - Server: draper-home, schema `murmr` (`supabase/migrations/20261211_murmr_sync.sql`, applied). Redirects 127.0.0.1:53682-53684 added to the allow list.
  - Syncs: dictionary, suggestions, streaks/insights (per-device numbers added up), milestones, shared settings. Dictation word counts/times/app names sync for Insights; dictation TEXT only with "Sync past dictations" (off by default). Audio never leaves.
  - Jon signed in with Google on the PC 2026-12-11 and it said Synced. NOT TESTED: sync between two installs (PC↔Mac). Next: sign in on the Mac and check the dictionary matches.
  - Sign-in port: the app lets the OS pick a free port (port 0); Supabase accepts any port on 127.0.0.1 (checked 2026-12-11). Fixed ports 53682-53684 failed on Jon's PC because Windows reserves 53626-53725 (Hyper-V/WinNAT). Bind failures go to perf.log as `[sync] sign-in port failures`.
  - NOT TESTED ON MAC: keychain save of the sign-in token, the browser hand-back to 127.0.0.1, device name via `scutil`.
  - Feedback ↔ account: signed in, the feedback form starts with the account email, and the app adds the sign-in token at send time (never saved in the offline queue). The server function checks the token with Supabase Auth and stores `user_id`; the issue says "Account: signed in". Deployed 2026-12-11 (v4, verify_jwt stays OFF: the deploy tool turns it on, so set it back after every deploy).
  - Local Windows builds: Vulkan SDK is now installed on the PC; use a short target folder (`CARGO_TARGET_DIR=C:\Users\jondr\.mt`) or whisper's Vulkan shader build fails on long worktree paths.
- iPhone app dropped 2026-12-10: `composrr/murmr-ios` archived, removed from sync and Mac build lists.
- NOT TESTED ON MAC: v0.1.80 ducking compiled on the Mac but nobody has heard it work yet. Check `[duck] mac:` lines in perf.log (should say which device and the volume before/after). Mason (UAD Volt 176 interface) reported the bug.

## Log

- 2026-12-11: v0.1.82. Feedback form restyled to the approved canvas (composrr/Murmr#5).
- 2026-12-11: v0.1.81 released with composrr/Murmr#2, #3 and #4. Account line moved to the very bottom of the sidebar.
- 2026-12-11: Accounts + sync built under the UI: `src-tauri/src/sync/` (Google PKCE sign-in, PostgREST client, background engine), `db/sync_store.rs` + schema v5 (merge rules, 13 tests), Insights read local + other devices. Server rules dry-run checked (LWW, earliest milestone, row security).
- 2026-12-11: Settings section (branch `claude/settings-section-e3a356`, draft PR). Sidebar: Home / Insights / Dictionary, then Settings + version at the bottom left; Settings takes over the sidebar with categories + search. Pages in `src/windows/main/settings/`, search index in `settings/categories.tsx` (add new rows there). Old routes redirect. Account category reserved (hidden) for sign-in. Design canvas: https://claude.ai/artifact/C2aekaGTjUwPAgYqjdZrPV. NOT TESTED ON MAC: Permissions category, Cmd+, shortcut, sidebar vibrancy behind the new list.
- 2026-12-11: Send feedback (composrr/Murmr#2, shipped in v0.1.81). App button + tray item → Supabase Edge Function `murmr-feedback` (draper-home, table `murmr.feedback`) → issue in PRIVATE repo `composrr/murmr-feedback` labeled `feedback` → Claude workflow there (Linux) triages and may open a draft PR in `composrr/Murmr`. Details: section "Feedback pipeline" below.
- 2026-12-11: v0.1.80. "Duck system audio" was a no-op on Mac; added `src-tauri/src/audio_duck/macos_impl.rs` (CoreAudio device volume, restores unless moved by hand). Fixed self-hosted Mac CI: Homebrew rustup proxies weren't on PATH (`mac-check.yml`, `release.yml`).
- 2026-12-04: Checkup. Found bad auto-lists (rule cues "is/are/get", trailing "etc."/"and such") and the "I mean" rule deleting the word before it. Fixed in `src-tauri/src/transcribe/postprocess.rs` with tests; tightened AI cleanup's name-spelling rule in `src-tauri/src/llm/cleanup.rs`.
- 2026-11-25: v0.1.78 Mac builds fixed: self-hosted Mac signs from a throwaway keychain (`release.yml`).
- 2026-11-24: v0.1.78 released (redesign merged), v0.1.77 crash fix.

## Feedback pipeline

- App: `src-tauri/src/feedback/` (`core.rs` = logic, tested by `cargo test --manifest-path tools/feedback-core-test/Cargo.toml`; `mod.rs` = Tauri commands `send_feedback`, `feedback_diagnostics_preview`, offline queue `feedback-queue.json` retried 30 s after launch then every 15 min). UI: `src/windows/main/FeedbackDialog.tsx` + `feedback.css` (in the dev preview, start the message with "offline" or "fail" to see those states), sidebar button, tray item "Send feedback…".
- Server: `supabase/functions/murmr-feedback/index.ts` (tests: `node --test supabase/functions/murmr-feedback/index.test.mjs`), deployed to draper-home with verify_jwt off. Migration: `supabase/migrations/20261211000000_murmr_feedback.sql` (schema `murmr`, also added to exposed schemas). Limits: 5/hour and 20/day per install, 20/hour per IP, 5000-char message, 64 KB body, honeypot field `website`.
- Seeing reports: Jon watches composrr/murmr-feedback (All Activity), so GitHub emails Jon's personal Gmail within seconds of each report (the agent posts "looking at it" + a live-progress link, then a What happened / Plan / Status comment; fixes add a draft PR link). Inbox: https://github.com/composrr/murmr-feedback/issues
- Issues go to the PRIVATE repo `composrr/murmr-feedback` (the email is in the issue, in a code span). Reports saved before the GitHub token existed get their issue on the next report (up to 3 at a time, last 7 days).
- Agent: `.github/workflows/feedback-agent.yml` lives in `composrr/murmr-feedback`, runs only on the `feedback` label (or by hand with an issue number), checks out `composrr/Murmr`. It can comment and label; a fixed step (not the agent) pushes `feedback/issue-<n>` to Murmr and opens a DRAFT PR with `MURMR_PR_TOKEN`, linking back to the private issue. The PR text never copies the user's words. Never merges, tags or releases.
- Secrets: `FEEDBACK_GITHUB_TOKEN` (Supabase function secret; Issues write on murmr-feedback only), `MURMR_PR_TOKEN` (murmr-feedback repo secret; Contents + Pull requests write on Murmr only), `CLAUDE_CODE_OAUTH_TOKEN` (murmr-feedback repo secret). Set 2026-12-11 and tested end to end (report → private issue → agent comment). No Bitwarden copy (unlock failed); none is needed: if one is lost, regenerate it on GitHub or with `claude setup-token` and re-run `node scripts/feedback-secrets.mjs`.
- The Tauri glue compiles on Windows (CI `windows-check.yml` on the branch passed); it wasn't run in the real app on this PC (no Vulkan SDK). NOT TESTED ON MAC: OS version string (`sw_vers`), tray item, the whole form.
