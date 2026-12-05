# Murmr handoff

## Now

- Latest release: v0.1.78 (liquid glass redesign + graphics-card crash fix), Windows and both Macs.
- On main, not released yet: text-cleanup fixes (fewer surprise lists, "I mean" no longer deletes a word, AI cleanup keeps your words). Next: release as v0.1.79 when Draper says so.
- NOT TESTED ON MAC: nothing Mac-specific in the unreleased fixes (text rules only).

## Log

- 2026-12-04: Checkup. Found bad auto-lists (rule cues "is/are/get", trailing "etc."/"and such") and the "I mean" rule deleting the word before it. Fixed in `src-tauri/src/transcribe/postprocess.rs` with tests; tightened AI cleanup's name-spelling rule in `src-tauri/src/llm/cleanup.rs`.
- 2026-11-25: v0.1.78 Mac builds fixed: self-hosted Mac signs from a throwaway keychain (`release.yml`).
- 2026-11-24: v0.1.78 released (redesign merged), v0.1.77 crash fix.
