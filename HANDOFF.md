# Murmr handoff

## Now

- Latest release: v0.1.80 (Mac now lowers music while dictating), 2026-12-11.
- Open: feedback button, draft PR composrr/Murmr#2 (needs Jon's secrets script, design OK, merge). Google sign-in + sync in session `murmr-sync` (branch `accounts-sync`).
- iPhone app dropped 2026-12-10: `composrr/murmr-ios` archived, removed from sync and Mac build lists.
- NOT TESTED ON MAC: v0.1.80 ducking compiled on the Mac but nobody has heard it work yet. Check `[duck] mac:` lines in perf.log (should say which device and the volume before/after). Mason (UAD Volt 176 interface) reported the bug.

## Log

- 2026-12-11: v0.1.80. "Duck system audio" was a no-op on Mac; added `src-tauri/src/audio_duck/macos_impl.rs` (CoreAudio device volume, restores unless moved by hand). Fixed self-hosted Mac CI: Homebrew rustup proxies weren't on PATH (`mac-check.yml`, `release.yml`).
- 2026-12-04: Checkup. Found bad auto-lists (rule cues "is/are/get", trailing "etc."/"and such") and the "I mean" rule deleting the word before it. Fixed in `src-tauri/src/transcribe/postprocess.rs` with tests; tightened AI cleanup's name-spelling rule in `src-tauri/src/llm/cleanup.rs`.
- 2026-11-25: v0.1.78 Mac builds fixed: self-hosted Mac signs from a throwaway keychain (`release.yml`).
- 2026-11-24: v0.1.78 released (redesign merged), v0.1.77 crash fix.
