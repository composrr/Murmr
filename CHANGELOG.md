# Changelog

All notable changes to Murmr land here. The most recent version is at the
top. We follow [Semantic Versioning](https://semver.org) — pre-1.0 means
breaking changes can land in a minor bump, but we'll always note them.

This file is the source of truth for the in-app "What's new" view AND the
public release notes website. Keep entries short, user-facing, and
grouped by `New / Improved / Fixed`.

---

## [Unreleased]

_Anything currently in `main` that hasn't been tagged yet lands here._

### Improved

- **Pen or pin?** Words that sound alike are now picked from the words around
  them: "a pen and paper", "a safety pin", "your PIN number". Also ten/tin,
  meant/mint, when/win and sense/since. AI cleanup looks for these too.

### Fixed

- Times no longer come out as "5 p.M. Tomorrow". Same for "a.m.", "e.g." and
  web addresses like murmr.app.
- Saying "period" or "comma" in the middle of a sentence now leaves a space
  after it.

---

## v0.1.84 — F13 to F24 as hotkeys

### New

- **Use F13 to F24 for any shortcut.** Handy for mouse buttons and macro pads:
  set the button to F14 in its software, then pick it in Settings → Hotkeys.
  Macs only have F13 to F20.

### Fixed

- **Hold-to-talk works with normal keys like F8.** Holding one could cut the
  recording into pieces.
- A shortcut key pressed inside a fullscreen game no longer looks stuck down
  to the game.

---

## v0.1.83 — Quieter music on audio interfaces

### Fixed

- **Mac: music now gets quieter on audio interfaces too.** Some interfaces
  (like the UA Volt) have no volume macOS can control, so Murmr couldn't turn
  anything down. It now lowers the music itself while you dictate. The first
  time, macOS asks to allow System Audio Recording; nothing is recorded or
  saved. Needs macOS 14.2 or newer.

---

## v0.1.82 — A better feedback form

### Improved

- **Send feedback has its finished look.** Same form, now styled like the rest
  of Murmr, and it fits small windows.

---

## v0.1.81 — Sign in and sync

### New

- **Sign in with Google and sync your computers.** Your dictionary, insights,
  streak and shared settings now match on every computer you sign in on. Click
  "Sign in to sync" at the bottom left. The text of past dictations stays on
  each computer unless you turn on "Sync past dictations". Recordings never
  leave your computer. Signing in is optional.
- **Send feedback.** A "Send feedback" button at the bottom left of the sidebar, just above Settings (and
  in the tray menu) lets you report a bug or share an idea in a few words.
  You can add an email for a reply and choose whether to include system info
  (app version, system, graphics card, and the speed log, never anything you
  dictated). If you're offline, Murmr keeps it and sends it later.

### Improved
- **Settings has its own place.** One Settings button sits at the bottom left, just above the version number. Click it and the sidebar turns into a list of setting types (General, Hotkeys, Microphone, Overlay & sounds, Text & formatting, AI cleanup, Speech engine, Privacy & history, Advanced, About). A Back button takes you where you were. Ctrl+, (Cmd+, on Mac) opens it too.
- **Search your settings.** Type a word like "sound" or "GPU" and jump straight to that setting.
- The model / GPU / "Listening" box left the sidebar. It now sits at the top of Settings → Speech engine.

---

## v0.1.80 — Quieter music on Mac

### Fixed
- **Mac: music now gets quieter while you dictate.** "Duck system audio" only worked on Windows before. On a Mac it now lowers your speakers or audio interface while you talk and puts the volume back when you stop.

---

## v0.1.79 — Cleaner text

### Fixed

- **Fewer surprise lists.** Ordinary sentences that trail off ("…app-wide,
  login-wide and such", "…planted, what to plant today, etc.") no longer turn
  into bullet lists. With AI cleanup on, the AI alone decides when something is
  a list.
- **"I mean" no longer eats a word.** "That's fine, I mean we could do it
  later" used to come out as "That's we could do it later". Only real
  corrections ("Tuesday, or I mean Wednesday") are fixed up now.
- **AI cleanup keeps your words.** It no longer swaps ordinary words for names
  in your dictionary or for words it thinks fit better.

---

## v0.1.78 — A whole new look

### New

- **Liquid glass redesign.** A darker, glassy look across the main window,
  the dictation pill and setup, with one ice-blue accent colour.
- **Insights page rebuilt.** A big speed number with a weekly chart, a streak
  calendar, when and where you dictate, records, top words and filler words.
- **Home and Dictionary refresh.** Quick-glance tiles on Home, and a
  suggestion card plus an on/off switch per word in the Dictionary.

---

## v0.1.77 — No more crashes with a busy graphics card

### Fixed

- **No more crashes when a game or 3D app is using the graphics card.** Murmr
  used to grab a fresh ~300 MB of graphics memory for every dictation; with
  the card nearly full, that request could take Murmr down. It now sets the
  memory aside once and reuses it — which also makes each dictation a little
  faster.
- **Murmr comes back by itself after a crash** (Windows), instead of
  silently disappearing until you notice.

---

## v0.1.76 — Back on the graphics card

### Fixed

- **Murmr no longer gets stuck on the slow CPU path.** If Murmr was closed
  mid-dictation (for example by an update), it assumed the graphics card was
  faulty and stopped using it for the rest of that version. Now one
  interruption just re-checks the graphics card; only repeated ones switch it
  off.
- **"Retry GPU" works with the in-app Restart button.** The restarted Murmr
  inherited a hidden "GPU off" setting from the old one, so the check saw no
  graphics card and wrongly decided the computer didn't have one.

---

## v0.1.75 — The Mac hotkey works first try

### Fixed

- **Quick taps work on Mac.** Tapping the dictation key now starts recording
  every time, first try. Before, most taps on a Mac ended the recording the
  instant it began: Murmr timed the tap *after* it finished starting the
  microphone (about a quarter of a second on a Mac), so every quick tap looked
  like a short hold. Murmr now times the key from the moment you actually let
  go.
- **No more stuck recordings from a tap at just the wrong moment.** A release
  landing at the exact instant Murmr decided "this is a hold" could arrive
  before the press, leaving the recording open until the next press.
- **Mac modifier keys read reliably.** Murmr now checks the exact key's own
  signal (for example, Right Option) instead of guessing from all modifier
  keys together, so a missed Shift or Command event can no longer make it
  read your dictation key backwards.

---

## v0.1.74 — Smarter, more accurate, and it sets itself up

### New

- **Uses your graphics card.** Murmr now transcribes on your GPU — Vulkan on
  Windows (NVIDIA, AMD, Intel) and Metal on Apple Silicon Macs. No GPU, or one
  that misbehaves? Murmr checks once per version and quietly stays on the CPU.
  Settings → Advanced shows which is in use.
- **The most accurate model, automatically.** With a GPU, Murmr downloads the
  Large v3 Turbo model (574 MB) in the background the first time it opens and
  switches to it when it's ready — much better on names, jargon and accents.
  You can dictate the whole time. Without a GPU it stays on the fast Base
  model. Pick a model by hand in Settings → Advanced to opt out.
- **AI cleanup (optional).** Add your own Anthropic API key in Preferences and
  Murmr polishes each dictation with Claude Haiku: punctuation, grammar,
  filler words, false starts, and lists when you clearly dictated one. It
  keeps your words and never answers what you said. Paste the key and press
  Save — Murmr checks it and turns AI cleanup on. If it's slow or offline,
  Murmr types the normal text instead. The key lives in your system keychain;
  only the text (never audio) is sent to Anthropic.
- **Command mode (optional).** Set a Command shortcut in Hotkeys, select text
  in any app, press it and say what to do — "make this shorter", "turn this
  into bullets", "translate to Spanish". With nothing selected, say what to
  write and it's typed at your cursor. Uses the same API key.
- **Murmr learns from your corrections.** Fix a misheard name in the edit-last
  bubble, or in a past transcript on Home (pencil icon), and Murmr suggests
  adding it to your Dictionary. Review them under Dictionary → Suggested.
  Nothing is added without your OK.
- **Live preview (optional).** Turn it on in Settings → Advanced to see your
  words in the HUD while you talk. Off by default.

### Improved

- **Skips silence.** Pauses are trimmed before transcribing, which cuts the
  phantom "Thank you." and repeat loops on long takes.
- **Long dictations stay consistent.** Each piece of a long recording hears
  the end of the previous one, so casing and punctuation across the cut come
  out right.

### Fixed

- **The edit-last bubble fits on screen** — its text box and buttons were
  being cut off.
- **Edited text goes back to the right window more reliably.** If that window
  was closed, the corrected text goes to your clipboard instead of being lost.

---

## v0.1.72 — Quick taps register instantly

### Improved

- **A quick tap of the dictation hotkey now registers reliably.** When your
  hotkey is a bare modifier (like Right Ctrl or AltGr), Murmr briefly waits to
  see whether you're actually starting a shortcut before it reacts — but a very
  fast tap was falling inside that window and getting dropped, so you had to
  hold the key a beat for it to catch. A clean quick tap (no other key pressed)
  is now recognized immediately and toggles recording on. Holds and modifier
  shortcuts are unchanged.

---

## v0.1.71 — Fix "Murmr is damaged" on macOS

### Fixed

- **macOS: the app no longer reports "'Murmr' is damaged and can't be opened."**
  A diagnostic log file was being written next to the executable — which on
  macOS sits inside the signed app bundle — invalidating the code signature so
  Gatekeeper refused to launch it. That fallback log is now disabled on macOS
  (it was only ever needed for certain Windows installs), so the signature stays
  intact. If you hit this on 0.1.70, reinstall from the 0.1.71 `.dmg`.

---

## v0.1.70 — A waveform that actually moves, a hotkey that stays awake

### New

- **Permissions panel in Settings (macOS).** A new *Permissions* section shows
  the three system permissions Murmr needs — Microphone, Input Monitoring, and
  Accessibility — each as its own tappable card with a green check when it's on.
  Anything still missing opens the exact System Settings page for you, so you
  can see at a glance whether you're fully set up and fix what isn't.

### Improved

- **The live waveform responds to your voice again.** The recording bars now
  adapt to your microphone's actual level instead of assuming a fixed loudness,
  so they move naturally whether you're on a quiet built-in laptop mic or a loud
  desktop one — on both Mac and Windows.

### Fixed

- **The dictation hotkey no longer goes dead after a while on macOS.** If macOS
  temporarily disabled Murmr's global key listener, it stayed off until you
  restarted the app — the cause of having to press the hotkey two or three times
  to get it to catch. It now re-arms itself automatically.
- Removed a microphone "input gain" slider that never actually affected the audio.

---

## v0.1.69 — Signed, notarized, and auto-updating on Mac

### Improved

- **The Mac app is now code-signed and notarized by Apple.** No more "Murmr
  is damaged and can't be opened" warning and no more `xattr -cr` Terminal
  step — just open the `.dmg`, drag Murmr to Applications, and launch it.
- **Mac now updates itself automatically, like Windows already did.** The
  auto-updater was previously off on Mac because unsigned rebuilds made macOS
  forget your Accessibility and Input Monitoring permissions on every update.
  A stable Apple Developer ID signature fixes that, so updates install in the
  background and your permissions stick.

> **One-time note for existing Mac users:** updating *to* this version from an
> older unsigned build changes the app's signature, so you'll need to re-grant
> Input Monitoring and Accessibility this once. Every update after this keeps
> them.

---

## v0.1.68 — Stop clobbering a copied photo

### Fixed

- **Dictating no longer wipes a photo (or other image) off your clipboard.**
  Murmr briefly puts your transcript on the clipboard to paste it, then
  restores what was there before — but it only ever saved/​restored *text*.
  If you'd just copied an image (a screenshot, a "share" that copies a photo),
  there was no text to save, so nothing got restored and the transcript
  replaced your image permanently. Murmr now snapshots and restores images
  too, so what you had copied survives a dictation.

  _Note:_ copied **files** (and other non-text/non-image formats) still can't
  be preserved through a clipboard paste — switch **Advanced → Injection mode
  → Per-keystroke** if you frequently dictate while files are on your
  clipboard; that mode never touches the clipboard at all.

---

## v0.1.67 — HUD always on top, for real

### Fixed

- **The HUD no longer hides behind other windows.** A lot of the "HUD didn't
  show up" reports were actually the pill appearing *behind* the window you
  were working in. Murmr re-asserted "always on top" on every show, but when
  that flag was already set the call did nothing — so the HUD stayed behind
  topmost windows (or a window raised more recently). Murmr now force-raises
  the HUD to the very front of the always-on-top layer after positioning it,
  every time it appears — without stealing keyboard focus, so what you type
  still goes to your app.

---

## v0.1.66 — Stop pasting the wrong thing; undo the v0.1.65 HUD regression

### Fixed

- **Murmr no longer pastes text from a different app.** Ctrl+V is processed
  asynchronously — Murmr put your transcript on the clipboard, sent the paste,
  then restored your previous clipboard 50ms later. A busy app (and everything
  is busy right after transcription pegs every CPU core) often didn't read the
  clipboard until *after* that restore, so it pasted whatever had been on your
  clipboard before — frequently content from another app entirely. The restore
  now happens on a background thread well after the paste has landed, so what
  you said is what you get. (Tip: **Advanced → Injection mode →
  Per-keystroke** skips the clipboard altogether.)
- **The HUD works again (v0.1.65 regression).** v0.1.65 tried to stop Windows
  suspending the hidden HUD by giving its webview custom browser args — but
  WebView2 shares one browser environment across the whole app, so giving a
  single window different args made its webview fail to initialize: the HUD
  stopped appearing at all, and restarting no longer helped. Those args are
  reverted. The keep-alive heartbeat from v0.1.65 stays.

---

## v0.1.65 — HUD stops disappearing

### Fixed

- **The HUD no longer vanishes after the app's been running a while.** The
  recording pill lives in a hidden window between dictations, and Windows was
  progressively throttling and eventually suspending that window's renderer —
  so after enough idle time it would show nothing when you spoke, and only an
  app restart (a fresh renderer) brought it back. Murmr now tells the HUD's
  webview not to background/suspend while hidden and keeps it warm with a
  steady heartbeat, so it's ready every time.

---

## v0.1.64 — Smart lists

### New

- **Spoken lists format themselves.** When you rattle off a series of things
  with a natural lead-in — "I need to buy milk, eggs, bread, and cheese" —
  Murmr now lays it out as a clean list without you having to say "one, two"
  or "bullet":

  > I need to buy:
  > - Milk
  > - Eggs
  > - Bread
  > - Cheese

  It keeps your exact words, uses a numbered list when the lead-in is
  sequential ("the steps are…"), and is conservative — it needs a clear
  lead-in and three or more short items, so ordinary sentences that happen to
  contain commas are left alone. On by default; turn it off under
  Preferences → Post-processing → **Smart lists**.

### Note

- This ships as 0.1.64 (not 0.1.63) purely so the auto-updater offers it — if
  you'd installed a local 0.1.63 test build, this is the update that also
  brings you the `[BLANK_AUDIO]` fix and everything else from 0.1.63.

---

## v0.1.63 — Reliability, control, and a menu-bar Mac

A big release driven by real usage feedback. The theme: never lose a
dictation, always know what happened, and give you more control over how
Murmr behaves.

### New

- **Never paste into the wrong window.** Murmr now remembers the window you
  were in when you started dictating. If you tab away while it's
  transcribing, it restores that window before pasting — and if it can't,
  it refuses to paste (so text never lands in the wrong app) and keeps it
  ready for re-paste.
- **Edit the last thing you said.** Bind an "Edit last" hotkey
  (Settings → Hotkeys) to pop your most recent transcript into a little
  editable bubble — fix a word and hit Insert. No more re-dictating a whole
  sentence over one mistake.
- **Per-keystroke injection that actually works.** The Advanced → Injection
  mode toggle is now wired: "Per-keystroke" types your text out directly
  instead of pasting, so it works in apps that block programmatic paste
  (Photoshop, Ableton, some secure fields). Failures are surfaced, not
  swallowed.
- **Pick your speech model + an accuracy mode.** Advanced → Speech model is
  now a real picker — drop a bigger model (e.g. `ggml-small.en.bin`) into
  the models folder and select it. New "Accurate" mode uses beam search for
  better results on jargon and accents.
- **Streamer mode.** One switch (Preferences → Streamer mode) hides the HUD
  from screen capture (OBS won't see it), suppresses notifications, and can
  mute Murmr's chimes — so nothing Murmr-related leaks onto a broadcast.
- **Developer-grade formatting.** Spoken bulleted lists ("bullet … bullet
  …"), code symbols ("colon", "open paren", "backtick", …), and smart
  spacing so back-to-back dictations don't run together.
- **Literal mode.** Type exactly what you said — turn off filler-stripping,
  self-correction, capitalization, and formatting in one toggle. For when
  your words must land verbatim.

### Improved

- **We tell you when we didn't catch anything.** Instead of the pill
  silently vanishing, a brief "Didn't catch that" appears when a recording
  was too quiet or empty.
- **Repeating a short phrase works.** Saying "okay" or "yes" twice in a row
  no longer drops the second one — the duplicate filter is now time-gated,
  so only an instant echo is discarded.
- **Long dictations are safer.** Recordings over ~45 seconds transcribe in
  chunks, so a hiccup late in a long take no longer discards everything
  before it.
- **A dictionary you can trust for names.** Near-miss words are now
  fuzzy-corrected to your saved "word" entries (e.g. a mangled character or
  brand name is snapped to the spelling you taught it).
- **Insights "Where you dictate" works.** Murmr now records which app each
  dictation went into, so the app breakdown actually populates.
- **Ducking respects your manual changes.** If you adjust an app's volume by
  hand while Murmr has it ducked, it won't yank it back over your choice
  when it un-ducks.
- **Onboarding teaches the hotkey.** Windows users now get the hotkey
  explanation and a practice step (they existed but weren't shown).

### Fixed

- **No more `[BLANK_AUDIO]` typed into your text.** When you pause mid-
  sentence (or a recording is silent), Whisper tags the gap with annotations
  like `[BLANK_AUDIO]` / `[silence]` / `(music)`. Murmr now strips those
  wherever they appear, so a pause leaves your real words untouched and a
  fully-silent recording just shows the brief "Didn't catch that" hint
  instead of typing anything.
- **macOS: Murmr lives in the menu bar, not the Dock.** It now reliably runs
  as a menu-bar app with no Dock icon, closing the window hides it to the
  tray instead of appearing in the Dock.
- Corrected stale in-app copy that claimed several already-working features
  ("fires after Phase 7", "not yet wired") weren't live.

---

## v0.1.62 — Fix Ctrl+V dying in some apps (Photoshop, Ableton)

### Fixed

- **Your own Ctrl+V no longer breaks in certain apps while Murmr is
  running.** If your re-paste hotkey ended in a letter (e.g.
  `Ctrl+Shift+V`), Murmr was swallowing the key-*up* for that letter
  every time you released it — even during an ordinary `Ctrl+V` that
  had nothing to do with the hotkey. Apps that track key state
  precisely (Photoshop, Ableton) then thought the key was stuck down
  and ignored the next paste; right-click paste still worked, and
  quitting Murmr fixed it. Murmr now only suppresses a key's release
  when it actually consumed that key's press, so unrelated shortcuts
  pass through untouched. The same correctness fix applies to the
  cancel key.

---

## v0.1.61 — Guided macOS permission walkthrough (live detection)

### New

- **First-run onboarding on macOS now walks you through each permission
  with live detection.** Instead of one "here are three permissions,
  trust us" card, there are now three guided steps — Microphone, Input
  Monitoring, Accessibility — that poll the real grant status and flip
  to "Enabled ✓" the moment you allow each one, then auto-advance:
  - The microphone step fires the actual macOS prompt for you.
  - Each step has a one-click button into the exact System Settings pane.
  - Inline "if it's not working…" troubleshooting on every step (mic not
    heard → check input device / audio router; hotkey dead → Input
    Monitoring; paste fails → Accessibility).
  - Input Monitoring + Accessibility only take effect on restart, so the
    final step is "Finish & restart Murmr" (with an "open without
    restarting" option) — no more landing in the app with a dead hotkey.
- Windows onboarding is unchanged (those permissions are automatic).

### Under the hood

- New Rust permission-status checks (`AVCaptureDevice.authorizationStatus`,
  `AXIsProcessTrusted`, `IOHIDCheckAccess`) exposed to the UI; a
  build-only macOS CI check (`mac-check.yml`) now validates macOS-specific
  code on a branch before any release, so a Mac-only compile error can't
  block a cross-platform release again.

---

## v0.1.60 — HUD display toggles actually work (word count now optional)

### Fixed

- **The HUD display toggles in Preferences now do something.** "Show
  waveform," "Show timer," and "Show estimated word count" have
  existed in Settings for a while but the recording pill ignored
  them and always rendered all three. They're now wired up — flip
  any of them and the pill updates the next time it appears.

### Changed

- **The live word count is now off by default.** It's a time-based
  estimate (no streaming transcription), so it's more of a fun stat
  than a fact — the recording pill is cleaner as just waveform +
  timer. Want it back? Settings → Preferences → HUD → "Show
  estimated word count." Your exact word counts in History and
  Insights are unchanged. (If you already had it on, it stays on
  until you turn it off.)

---

## v0.1.59 — Live word counter reads words, not syllables

### Fixed

- **The live word counter in the recording pill no longer runs high.**
  While recording, Murmr can't know the real word count yet (there's
  no streaming transcription), so the pill estimates it from how long
  you've been actively speaking. The assumed rate was 220 WPM —
  auctioneer-fast — which made the estimate run about 1.4× high. Since
  English averages ~1.4 syllables per word, that made the count look
  like it was tallying syllables. The rate is now 150 WPM (a realistic
  dictation average), so the live estimate tracks actual words much
  more closely. (The saved word counts in History and Insights were
  always exact — computed from the real transcript — and are
  unchanged.)

---

## v0.1.58 — Game audio actually comes back after dictating

### Fixed

- **Per-app volumes restore correctly on multi-device / multi-bus
  audio setups** (Voicemeeter, games with master + sub-mix sessions
  like Apex Legends). When one process has several audio sessions at
  different volumes, the saved "original" used to be whichever
  session happened to enumerate last — often a quiet sub-bus — so
  restoring dragged the loud master down to it. We now save the MAX
  across each process's sessions, so restore never lands below any
  session's true original. (This shipped briefly in v0.1.52 and was
  reverted after a test that turned out to be invalidated by the
  AVX-512 crash happening at the same time. The crash is fixed, the
  fix is back.)
- **Sessions that vanish mid-dictation get restored when they
  reappear.** Fullscreen games tear down and recreate audio sessions
  on scene transitions and alt-tabs — if the session we ducked didn't
  exist at the moment dictation ended, we used to give up, and
  Windows *persists* that ducked per-app volume, leaving the game
  quiet until you fixed the mixer by hand. Unduck now retries at
  +2s / +10s / +30s, catching the session as it comes back.

---

## v0.1.57 — Only one Murmr at a time

### Fixed

- **Murmr now enforces a single running instance.** If a second
  copy launches (e.g. an autostart entry plus a manual launch), it
  hands off to the already-running one and exits instead of starting
  a competing process. Two instances meant two global keyboard hooks
  AND two independent audio-duck managers fighting over your per-app
  volumes — one would duck, the other would duck again over the
  already-lowered value and save *that* as the "original," so on
  release your audio never came back. That whole class of
  duck-never-returns weirdness from an accidental double-launch is
  gone. Re-launching while Murmr is already running now just surfaces
  the existing window.

---

## v0.1.56 — Pause Murmr in fullscreen apps (games, etc)

### New

- **Murmr now ignores the dictation hotkey while a fullscreen app
  is focused.** Three wins from one setting:
  1. **No more stuck state in games** — the v0.1.55 recovery
     path catches it after the fact; this prevents it from
     happening in the first place. The hotkey just passes
     through, no recording starts, no audio ducks.
  2. **No accidental in-game triggers** — your dictation key is
     probably also a key you use in-game. Murmr now stays out
     of the way until you alt-tab.
  3. **Less anti-cheat surface** — anti-cheat systems
     (EasyAntiCheat, Vanguard, BattlEye) get nervous about apps
     that act on global keyboard hooks during competitive
     gameplay. While the hook itself is still installed (so we
     can resume the instant you alt-tab), we no longer fire
     dictation events while a fullscreen game has focus.
  Toggle is at **Settings → Preferences → Games & fullscreen
  apps** if you specifically want Murmr to dictate inside a
  fullscreen app — e.g. note-taking in a fullscreen browser.
  Default ON.

---

## v0.1.55 — Recover from fullscreen-game-ate-the-key-release

### Fixed

- **Murmr no longer gets stuck after a fullscreen game (Apex
  Legends, etc) eats the dictation key release.** Previously the
  sequence — press hotkey while Apex focused → press registers and
  starts recording + ducks audio → game eats the release → controller
  stays in `HoldUncertain` forever — left audio ducked indefinitely
  AND made the hotkey appear "dead" (subsequent presses silently
  no-op'd). The only recovery was quitting Murmr. Two fixes:
  - **Press again to recover** — a second `DictationDown` while in
    `HoldUncertain` now treats the prior recording as complete
    (transcribes whatever was captured, unducks audio, returns to
    Idle) instead of being ignored. So if you notice the stuck
    state, alt-tab out of the game and tap your hotkey one more
    time; everything resets.
  - **Walk-away watchdog** — every recording also spawns a quiet
    10-minute timer; if the recording is still active when it
    fires (which only happens if release was lost and the user
    didn't press again), it force-unducks audio so other apps
    don't sit at half volume waiting for you. Sessioned so a
    stale watchdog can't fire into a fresh recording.

---

## v0.1.54 — Fix illegal-instruction crash on transcribe (disable AVX-512)

### Fixed

- **Murmr no longer crashes during transcription** on machines
  whose CPUs trip on whisper.cpp's AVX-512 codegen. The reported
  symptom: Murmr would die silently right after the start chime
  ("after translating," `STATUS_ILLEGAL_INSTRUCTION` in Windows
  Event Log). Whisper builds with AVX-512 enabled emit at least
  one instruction that some AVX-512-capable CPUs reject at the
  microarchitecture level even though cpuid claims support.
- Build now forces `GGML_NATIVE=OFF` and disables every
  `GGML_AVX512*` codegen path in whisper.cpp's CMake, both in
  `scripts/release-beta.mjs` (local builds) and
  `.github/workflows/release.yml` (CI / OTA releases). Trade-off:
  on real AVX-512-capable Intel Xeons we leave a bit of inference
  throughput on the table, but every CPU now produces correct
  results without crashing. AVX2 is still enabled — performance
  on consumer chips (AMD Zen 2/3/4/5, Intel non-server) is
  effectively unchanged.

---

## v0.1.53 — Diagnostics: full hotkey-chord logging

### Improved

- The startup `[hotkey] installing OS keyboard hook` log line in
  `perf.log` now shows the FULL chord (modifiers + main key) for
  each binding, not just the main key. Lines used to read
  `dictation=MetaLeft, repeat=Some(KeyV)` (ambiguous — could be
  bare keys or modifier combos) and now read
  `dictation=Ctrl+MetaLeft, repeat=Ctrl+Shift+KeyV` (or
  `<bare> KeyV` if it really is just bare V). Makes "my hotkey
  is doing weird stuff" reports diagnosable from one log line.

### Reverted

- The v0.1.52 audio-duck MAX-per-PID heuristic — didn't actually
  help the Apex Legends "audio stays quieter after dictation"
  case the user reported. Behavior is back to v0.1.51's PID-keyed
  last-wins restore. Investigation continues with better logs.

---

## v0.1.51 — Audit pass: HUD reliability + log resilience + chord ordering

### Fixed

- **HUD now appears reliably on cold launch and after long idle.**
  Three layered race conditions resolved: (1) the React listener
  for status events is now attached BEFORE the on-mount
  `is_recording_active()` query, eliminating the gap where live
  events could fire into the void; (2) the timed `Status::Recording`
  re-emit threads now carry a session ID and silently skip if a
  newer recording has started OR the current one has ended, so
  stale events can't clobber the HUD's view; (3) the controller
  fires a new `murmr:hud-shown` event after every `show_hud()`
  which the HUD listens for and self-heals on receipt — a sharper
  signal than timed re-emits for the WebView-suspended-during-emit
  case.
- **Modifier+modifier hotkeys (e.g. `Ctrl+Win`) now match
  order-independently.** Previously the chord required the user to
  press the chord-prefix modifier FIRST and the main key SECOND;
  pressing them in the other order silently missed. Now the chord
  fires as soon as ALL required keys are simultaneously held —
  Ctrl-then-Win, Win-then-Ctrl, and both-at-once all work. Release
  of EITHER key ends the recording. Bare modifier chords and
  modifier+letter chords keep their original order-dependent
  matching (letters are the natural trigger; bare modifiers need
  L/R specificity).

### Improved

- **`perf.log` dual-write.** Every line now writes to BOTH the
  primary `<app_data>/perf.log` AND a fallback `<exe_dir>/perf.log`
  next to `murmr.exe`. If one path silently fails (permissions,
  missing env var, Windows integrity-level quirks), the other
  still captures the diagnostic trail — no more "the app is
  running but logs vanish" mystery.
- **`resolve_app_data_dir` fallbacks for Windows.** When `%APPDATA%`
  isn't propagated by the launching process (which can happen with
  some Explorer/shortcut launch contexts), we now construct the
  Roaming path from `%USERPROFILE%` → `%LOCALAPPDATA%` → exe-
  adjacent, rather than silently falling through to
  `current_dir()` and writing settings/DB to the wrong place.
- **Startup env diagnostics in `perf.log`.** New
  `[startup] env present: APPDATA=... USERPROFILE=...` line so
  future launch-context puzzles are diagnosable from a single
  log paste.
- **Listener cleanup.** HUD listener unregistration is now driven
  off awaited promises, so rapid mount/unmount cycles (HUD
  recreation, etc) can't leak event handlers anymore.

---

## v0.1.50 — Modifier+modifier hotkeys stop blocking system shortcuts

### Fixed

- **Binding dictation to a modifier+modifier chord (e.g.
  `Ctrl+Win`) no longer breaks Windows system shortcuts** like
  `Win+Ctrl+D` (new virtual desktop) or `Win+Ctrl+arrows` (switch
  desktop). v0.1.49 enabled binding to those chords, but the
  hotkey hook was still eating the Win press the instant Ctrl was
  held. The deferred-commit + pass-through path that already
  existed for bare-modifier hotkeys now covers *any* chord whose
  main key is a modifier — the modifier flows through to the OS
  for 80ms, and only commits to dictation if no third key arrives
  in that window. So `Ctrl+Win+D` still creates a virtual desktop,
  but holding `Ctrl+Win` alone for >80ms starts dictation.

---

## v0.1.49 — Bind any combination, including modifier+modifier

### New

- **Hotkey capture now accepts modifier-only combinations** like
  Ctrl+Win, Alt+Shift, Ctrl+Alt, etc. Previously the chip required a
  non-modifier "main key" or a single bare modifier. Now: press
  whichever modifiers you want in any order and release them — the
  last-pressed modifier becomes the "main key" of the chord and the
  earlier ones become its modifiers. So pressing Ctrl→Win→release
  binds to `Ctrl+MetaLeft`. The Rust matching layer already supported
  this; the UI was the gate.

---

## v0.1.48 — Post-transcribe diagnostics

### Improved

- Added breadcrumb logs in `perf.log` along the entire post-transcribe
  path (after Whisper, after postprocess, before/after inject, before/
  after DB insert, before/after notification scheduling). Whichever
  line is last in the log when a crash happens points at the
  step that died.
- Wrapped the milestone notification flow in `catch_unwind` on both
  sides (controller dispatch + the spawned worker thread) so a panic
  in that code path is logged and the app survives.

---

## v0.1.47 — Stop crashing on dictation

### Fixed

- **Murmr no longer crashes mid-dictation.** v0.1.46 had a hard
  native-code crash (STATUS_ILLEGAL_INSTRUCTION) on every dictation
  attempt for some users. Root cause was unsafe PWSTR / COM handling
  in the per-session audio-duck code added in v0.1.44. Reverted that
  change — audio ducking goes back to per-process keying (slightly
  imperfect restore for apps with multiple audio sessions per PID like
  Chrome / Discord, but stable). Also wrapped the entire audio-duck
  flow in `catch_unwind` so any future bug in that area can never
  crash the whole app again — a failed-to-duck is now logged and
  Murmr proceeds rather than aborting.

---

## v0.1.46 — Fast "Check for updates"

### Fixed

- **"Check for updates" in Settings is now near-instant** instead of
  taking 5–10 seconds. The shipping config had a local dev endpoint
  (`http://127.0.0.1:8123`) listed *before* the public GitHub one —
  used during local OTA testing, but users have nothing listening on
  that port. Every check was waiting for the local connection to
  refuse before falling through. Public config now points at GitHub
  only; local OTA testing is still available via direct install from
  `release-staging/`.

---

## v0.1.45 — HUD self-heals on cold launch + wake-from-idle

### Fixed

- **HUD now appears reliably even when first opening Murmr or
  returning after a long idle.** You'd previously hear the start
  chime but see no pill — the React app's listener for status
  events sometimes wasn't ready when the first event fired (cold
  launch race) or had been suspended by the OS (WebView sleeps
  background windows after long idle). Two-layer fix: the
  controller now re-emits `Status::Recording` at +120ms and +500ms
  after the initial emit (idempotent — duplicate events are
  no-ops), AND the HUD on mount asks Rust "are you currently
  recording?" so it can self-heal if it missed the live event
  entirely.

---

## v0.1.44 — Audio duck no longer strands per-app volumes

### Fixed

- **Per-app volumes now return fully to where they were** when a
  dictation ends. Apps with multiple audio sessions per process
  (Chrome's per-tab streams, Discord's per-channel streams, OBS, Slack
  notifications + main, etc.) were getting their volumes saved by
  process ID, which meant the second session's value overwrote the
  first's in our internal map — so on restore all of that app's
  sessions snapped to whichever single value won the race. Volumes are
  now saved + restored per audio session identifier, so each session's
  true original volume is preserved.

### Improved

- `perf.log` after each unduck now reports
  `restored X/Y session(s) (Z missing — process/session ended)` so
  any further volume-stranding can be diagnosed from the log alone.

---

## v0.1.43 — Insights expansion + milestone notifications

### New

- **Trends section on the Insights page** with four new cards:
  - **Speaking pace** — 12-week sparkline of your weekly average WPM,
    with the delta vs the prior week called out next to the title.
  - **Personal records** — three stat tiles for your all-time longest
    dictation (by word count), longest by duration, and highest-WPM
    session (50-word minimum so a quick 2-word burst doesn't dominate).
  - **Filler progress** — month-over-month change in your top filler
    ("um", "uh", etc.) — "38% less this month than last."
  - **Where you dictate** — quiet, understated bar list of the top
    apps you use Murmr in.
- **Milestone notifications** (toggleable in Settings → Preferences →
  Notifications). Rare-and-meaningful celebratory pop-ups: 1st / 100th
  / 500th / 1000th / 5000th transcription, 10k / 100k / 1M words, 7 /
  30 / 100-day streaks, and (throttled to once per week) a new
  personal best on dictation length or WPM. Fires 4 seconds after a
  successful inject so the notification doesn't compete with the text
  the user just pasted; suppressed entirely when the focused window is
  fullscreen-sized (probable game / video / DnD context).

### Improved

- New `filler_events` time-indexed log alongside the existing
  cumulative `filler_counts` — lets the Insights page answer windowed
  questions like "did you say 'um' less this month" without breaking
  the existing filler card.

---

## v0.1.42 — Mac dock-free + Windows HUD post-boot recovery

### Fixed

- **Windows HUD now works on the first dictation after a system
  reboot.** When Murmr auto-starts during a cold boot, the WebView2
  runtime races with the HUD window creation, and Tauri's startup
  sometimes lost. Previously the user had to quit + relaunch Murmr to
  recover. Now Murmr recreates the HUD via `WebviewWindowBuilder` on
  the spot the first time it tries to show it and finds it missing.

- **Mac: Murmr no longer appears in the Dock.** It now runs as a true
  accessory app (`LSUIElement` = true) — menu-bar-only, no Dock icon,
  no application menu. Matches how WhisperFlow, Maccy, Rectangle, etc.
  behave on macOS. Closing the main window hides it instead of
  quitting; use the menu-bar tray's "Quit Murmr" to actually quit.

---

## v0.1.41 — HUD never lands off-screen

### Fixed

- **HUD no longer goes invisible when its position lands outside
  every monitor.** Multi-monitor unplugs, scale-factor changes, and
  bogus focused-element coordinates from fullscreen games could
  leave the HUD "successfully shown" but positioned where the user
  couldn't see it. Murmr now verifies the HUD window overlaps at
  least one connected monitor; if not, it snaps to the
  guaranteed-visible bottom-center placement before returning.

### Improved

- **Hotkey hook telemetry in `perf.log`.** Startup logs the
  configured chords; the first keyboard event delivered to our hook
  writes a one-shot `[hotkey] first keyboard event received — hook
  is live` line; if `rdev::grab()` ever returns (which silently
  kills hotkeys), we log that too. Makes "my keyboard feels weird"
  reports diagnosable from the log alone.

---

## v0.1.40 — Audio duck recovery

### Fixed

- **Per-app volumes no longer get stranded low when Murmr stops
  mid-recording.** The audio-duck logic lowers each app's session
  volume during dictation and restores it when recording ends; if
  Murmr quit (or crashed) before the restore step ran, your game /
  Spotify / Discord stayed dimmed until you fixed it manually in
  Volume Mixer. Two new recovery paths:
  - Graceful exit (tray Quit, window close, OS shutdown) now fires
    a `RunEvent::Exit` handler that calls `unduck()` unconditionally.
  - The panic hook (added v0.1.39) also calls `unduck()` before the
    abort, so background-thread crashes restore audio too.
  The only failure mode left is killing Murmr via Task Manager —
  if that shows up in the wild we can add a force-unduck on next
  startup.

---

## v0.1.39 — Crash diagnostics

### Fixed

- Adds a panic hook so unexpected crashes on background threads
  (audio, hotkey, controller, transcribe) leave a `[panic]` line in
  `perf.log` with the thread name, source location, and message
  before the process aborts. Previously these crashes vanished
  silently. Doesn't change runtime behavior — purely diagnostic so
  the next "crashed when I pressed dictation" report has actionable
  info attached.

### Improved

- Startup `perf.log` now records the running version + target OS so
  it's obvious which build a user is on when they share a log.

---

## v0.1.38 — Mac auto-updater disabled, Mac word counter accuracy

### Fixed

- **macOS auto-updater disabled** until the app is properly
  code-signed with an Apple Developer ID. Each ad-hoc-signed rebuild
  produces a new cdhash, and macOS silently invalidates the user's
  Accessibility + Input Monitoring grants on every update — so
  every "update" was leaving Mac dictation dead until the user
  manually re-added Murmr in System Settings. Updates on Mac are now
  manual (download a fresh `.dmg` from the Releases page). Windows
  is unaffected; the auto-updater still works there.
- **Mac HUD word counter** now uses a much lower speech threshold
  (0.001 vs 0.015) to match the Mac VAD threshold. Built-in
  MacBook mics record significantly quieter than the
  Windows-tuned default; the counter wasn't ticking on normal
  speaking volume.

---

## v0.1.37 — Mac install walkthrough

### New

- **`MAC-INSTALL.md` install guide.** Murmr ships unsigned (no Apple
  Developer account behind it), so first-time Mac installs hit
  Gatekeeper's "damaged" rejection from the browser's quarantine
  flag. The new guide walks friends through the one-line `xattr`
  fix and the three macOS permissions Murmr needs (Input Monitoring,
  Microphone, Accessibility) — including which ones require
  quitting and reopening Murmr to take effect. Linked from every
  Release page so it's the first thing visible.
- **In-app Mac permissions step in onboarding.** New step (Mac-only)
  shows three cards explaining what each permission does, when
  macOS will prompt, and a one-click "Open in System Settings"
  button that deep-links to the exact pane in Privacy & Security.
  Windows users still see the existing flow with no extra step.

### Improved

- **GitHub Releases body now lists the right asset filename per
  platform** above the auto-generated commit history, so anyone
  landing on a Releases page knows immediately which `.dmg` /
  `.exe` to download.

---

## v0.1.36 — HUD post-boot recovery

### Fixed

- **HUD sometimes didn't appear when starting a recording after a
  computer restart.** Required a Murmr restart to recover. Now
  `show_hud` calls `unminimize` first (Windows can restore the
  previous session's minimized state on cold boot) and verifies the
  window is actually visible after `show()`, retrying once if not.

### Improved

- **HUD diagnostics in `perf.log`.** Every step that previously
  failed silently (window missing, positioning failures, show
  errors, `set_always_on_top` errors) now writes a single line.
  Next time the HUD misbehaves we'll know which step failed.

---

## v0.1.35 — Escape works again, word counter accuracy

### Fixed

- **Escape key passes through to the focused app when no recording is
  active.** Previously the cancel hotkey was suppressed system-wide, so
  Escape couldn't dismiss menus, dialogs, or modals in any other app
  while Murmr was running. Now Murmr only steals Escape during an
  actual recording (where it still cancels as before).
- **Word counter no longer ticks during pauses.** The HUD's speech
  threshold was below typical room noise on many setups (especially
  through VoiceMeeter and similar virtual mixers), so the counter
  climbed at a constant rate even when you weren't speaking. Threshold
  now matches the transcription gate — counter only moves when audio
  is loud enough to actually be transcribed.
- **Tap-vs-hold timing**: a 250ms intentional hold ended up looking
  like 170ms to the controller after the v0.1.33 deferred-commit
  change, sometimes parking sessions in Toggled mode unexpectedly
  (which can lead to "missing" transcriptions if you don't realize
  the recording is still going). The controller now measures elapsed
  time from the real key press, so configured tap thresholds behave
  exactly as set.

### Improved

- **Per-recording diagnostics in `perf.log`** — every recording
  writes a one-line summary (duration, sample count, peak RMS,
  whether VAD accepted it) plus state transitions. Makes "sometimes
  it doesn't post" reports diagnosable from a single log paste.

---

## v0.1.33 — Ctrl+V (and other modifier combos) work alongside dictation

### Fixed

- **Bare-modifier dictation hotkeys (default Right Ctrl) no longer
  break combo shortcuts in other apps.** Pressing Ctrl+V to paste
  used to come through as just `V` because Murmr was eating the
  Ctrl press to fire dictation. Now when the dictation hotkey is a
  bare modifier (Ctrl/Shift/Alt/Meta), the press passes through to
  the focused app, and "start dictation" is held back for ~80ms — if
  any non-modifier key arrives in that window, it was a combo and
  no recording starts. If 80ms passes with no other key, recording
  starts as normal. Push-to-talk loses 80ms at the very start, which
  is imperceptible. Non-modifier hotkeys (F8, letters, symbols)
  keep the original suppress-on-press behavior.

---

## v0.1.32 — Smarter numbered-list detection

### New

- **Ordinals work as list markers.** "First, ... second, ... third, ..."
  formats as a numbered list, same as "one, two, three". Both word
  forms (first–twentieth) and numeric forms (1st, 2nd, 3rd, 4th) are
  recognized.
- **List-intent detection.** When the surrounding text contains
  setup phrases like "here are…", "the following…", "let me list…",
  "two things…", "three reasons…", "a few options…", Murmr is more
  willing to format an enumeration even if the markers don't start
  at 1 ("two… three…") or skip a number ("first… third…"). Without
  intent it stays strict to avoid corrupting prose like "page one…
  page three".

### Improved

- Connector words (`and`, `or`, `for`, `step`, `item`, `point`,
  `reason`, …) between punctuation and a marker no longer block the
  match — "...do this. **And two**, do that." formats correctly.
- Output always renumbers cleanly from 1, regardless of which
  markers the speaker actually used.

---

## v0.1.27 — Custom start / stop sounds + volume control

### New

- **Bundled start and stop chimes** for the press / release of the
  dictation hotkey. Distinct, short, and tuned to be audible
  without dominating whatever you're listening to.
- **Sound volume slider** in Settings → Audio. Defaults to 70%.
  Set to 0 to mute Murmr's own sounds entirely.
- Drop a custom `start.wav` or `stop.wav` into
  `<app-data>/sounds/` to override the bundled chimes.

### Improved

- Mac sound playback fixed — was using a fixed-duration timer that
  raced CoreAudio init on cold launch, so the first chime of a
  session sometimes never reached the speakers. Now waits for the
  audio sink to actually drain.

---

## v0.1.23 — Murmr is free

### New

- **Murmr is now free for anyone.** No license key, no paywall, no signup.
  The whole licensing surface (paywall screen, key generator, Ed25519
  validation, settings field) is gone. Your existing license keys keep
  installing fine but they aren't checked anymore.

### Improved

- Smaller binary — dropped `ed25519-dalek` + `base64` dependencies along
  with the license module.
- Faster cold start — no license-check on every dictation press cycle.

---

## v0.1.22 — macOS 26 fixes

### Fixed

- **macOS 26 first-keystroke crash** — vendored `rdev` to skip the
  `TSMGetInputSourceProperty` call inside its `CGEventTap` callback,
  which was firing `dispatch_assert_queue` on a non-main thread and
  killing the app the moment any key was pressed.
- macOS focus detection (`focus/macos.rs`) — reads the focused text
  field's AXUIElement so the HUD lands near the input.
- macOS VAD threshold lowered from 0.015 → 0.001 (MacBook built-in mics
  record significantly quieter than the headset/desktop mics this was
  originally tuned for).
- Transparent HUD on macOS via `tauri/macos-private-api` feature.

---

## v0.1.21 — Tagged correctly

### Fixed

- Version mismatch from v0.1.20: tag landed on a commit where source still
  said "0.1.18" so CI built and uploaded mismatched binaries.
- `release-beta.mjs` now auto-commits the version bump before you can tag,
  so the source version always matches the tag.

---

## v0.1.20 — In-app changelog (BROKEN — withdrawn)

This release was published then immediately withdrawn — Windows installers
were misnamed and would have caused an OTA update loop. Use v0.1.21 or
later. (Notes preserved for completeness.)

### New

- README.txt ships next to the installed app (Windows install dir or
  macOS .app/Contents/Resources). Plain English: hotkeys, settings tour,
  privacy policy, troubleshooting.
- Updater re-checks every 6 hours during a long-running session, in
  addition to the launch-time check.
- System toast notification when an update is detected (Windows / macOS
  native), so users in tray-only mode see updates without opening the app.
- In-app **What's new** modal — fetches `CHANGELOG.md` from GitHub and
  renders it brand-styled. Open from the update banner or
  Settings → General → Release notes.
- Self-contained styled HTML changelog page at `tools/changelog-page.html`
  for the future marketing site.

---

## v0.1.17 — 2026-04-29

### Improved

- **Chord shortcuts** (`Ctrl+Shift+V`-style) now work on every hotkey row.
  Capture state machine waits for either a non-modifier key (combo bind)
  or a modifier-release without intervening key (bare-modifier bind).
- **Audio ducking defaults** bumped: starts at 80% reduction (was 30%) and
  the slider now goes to 95% (was 70%) so dimming is unmistakable.

### Fixed

- Hotkey capture used to fire on the FIRST key pressed, so binding to
  `Ctrl+V` always saved as `ControlLeft` because Ctrl came first.

## v0.1.16 — 2026-04-29

### Improved

- Duck slider max bumped from 70% → 95%.

## v0.1.15 — 2026-04-29

### New

- **Chord shortcut support** (initial). Hotkey rows now accept any
  combination of 0–N modifiers plus one main key. Strict matching: extra
  modifiers held disqualify the chord (so `Shift+V` doesn't fire on
  `Ctrl+Shift+V`).
- **Per-app audio session ducking** via `IAudioSessionManager2`. Walks
  every active render device + every app session and dims each individually.
  Works regardless of Voicemeeter / virtual cables / Bluetooth routing —
  the previous master-endpoint approach only touched the default device.

### Fixed

- Misleading "Phase 9" toggles removed (noise suppression, GPU backend).
  They were UI promises we never wired to any backend.

## v0.1.14 — 2026-04-29

### Improved

- Internal: build wrapper honors `CARGO_TARGET_DIR` so we can dodge
  Windows Defender file-locks during dev.

## v0.1.13 — 2026-04-29

### Fixed

- Updater UX: routine "couldn't reach update server" failures no longer
  trigger a red error banner. Only actual install failures (signature
  mismatch, network drop mid-download) get the loud treatment.

## v0.1.12 — 2026-04-29

### New

- **Audio ducking** (initial). Lowers system master volume by a
  configurable amount while you're dictating; restores when done.

### Fixed

- Misleading "phase 9" labels in the UI replaced with honest copy.

## v0.1.11 — 2026-04-29 — first public release

### New

- **Cross-platform CI**: tag a version → GitHub Actions builds Windows
  installer + macOS DMG (M-series + Intel) + a unified `latest.json`
  that the auto-updater consumes. One tag, all platforms.
- **Browser-based key generator** (`tools/key-generator.html`) — paste
  recipient's email, click Generate, copy the license key. Self-contained
  HTML, no server needed.

## v0.1.10 — 2026-04-28

### Improved

- All hotkey labels in the UI (Home subtitle, Settings status, onboarding
  cards) now reflect the user's actually configured key, not hardcoded
  "Right Ctrl".

## v0.1.9 — 2026-04-28

### Fixed

- "Install now" button in Settings → General was wired to checkNow not
  installNow — clicking it just re-checked instead of installing.
- Banner + Settings page now share a single updater hook instance via
  React context, so a check from Settings updates the banner and vice
  versa.

## v0.1.7 — 2026-04-28

### Improved

- **Re-paste shortcut is now its own independent hotkey** — used to be
  tied to "Shift + (dictation key)". Now bind it to anything you want:
  F9, `]`, etc. Or leave empty to disable.

## v0.1.6 — 2026-04-28

### Fixed

- Removed redundant "Shortcut: Right Ctrl" row from Settings → General
  (the same info lives on the Hotkeys page).

## v0.1.5 — 2026-04-28

### New

- **License-key gating**. Murmr requires an Ed25519-signed license key on
  first launch. Paywall screen with paste-and-activate flow.
- **Hotkey suppression** — pressing your bound dictation key (e.g. `~`)
  no longer leaks the character into the focused app.
- **Devtools** enabled (Ctrl+Shift+I) for beta debugging.

## v0.1.0 — 2026-04-27 — initial Windows-only beta

- Local Whisper transcription with the base.en model
- Tap / hold global hotkey (default Right Ctrl)
- Voice commands ("period", "comma", "new line", etc.)
- Filler-word stripping
- SQLite-backed history with full-text search
- Tauri 2 auto-updater with localhost beta loop
