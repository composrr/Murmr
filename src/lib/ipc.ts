import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';

export interface PingResponse {
  message: string;
  version: string;
}

export interface UserInfo {
  display_name: string;
  raw_name: string;
}

export function userInfo(): Promise<UserInfo> {
  return invoke<UserInfo>('user_info');
}

export interface TranscriptionResult {
  text: string;
  captured_samples: number;
  capture_sample_rate: number;
  capture_channels: number;
  capture_device: string;
  elapsed_capture_ms: number;
  elapsed_resample_ms: number;
  elapsed_transcribe_ms: number;
}

export interface Transcription {
  id: number;
  text: string;
  word_count: number;
  duration_ms: number;
  target_app: string | null;
  created_at: number;
}

export type DictationStatus =
  | { kind: 'idle' }
  | { kind: 'recording' }
  | { kind: 'transcribing' }
  | { kind: 'injected'; text: string; source_app: string | null }
  | { kind: 'cancelled' }
  | { kind: 'no-speech' }
  | { kind: 'error'; message: string }
  // ---- Command mode ----
  | { kind: 'command-recording' }
  | { kind: 'command-thinking' }
  | { kind: 'command-notice'; message: string };

export function ping(): Promise<PingResponse> {
  return invoke<PingResponse>('ping');
}

export function recordAndTranscribe(seconds: number): Promise<TranscriptionResult> {
  return invoke<TranscriptionResult>('record_and_transcribe', { seconds });
}

export function recentTranscriptions(limit = 200): Promise<Transcription[]> {
  return invoke<Transcription[]>('recent_transcriptions', { limit });
}

export function searchTranscriptions(query: string, limit = 200): Promise<Transcription[]> {
  return invoke<Transcription[]>('search_transcriptions', { query, limit });
}

export function deleteTranscription(id: number): Promise<void> {
  return invoke<void>('delete_transcription', { id });
}

export function reinsertText(text: string): Promise<void> {
  return invoke<void>('reinsert_text', { text });
}

/** Insert edited text from the edit-last bubble (restores focus to the
 * original app first). */
export function insertEdited(text: string): Promise<void> {
  return invoke<void>('insert_edited', { text });
}

/** Hide the HUD window (used to dismiss the edit-last bubble). */
export function hideHudWindow(): Promise<void> {
  return invoke<void>('hide_hud_window');
}

export function transcriptionCount(): Promise<number> {
  return invoke<number>('transcription_count');
}

export interface WeekWpm {
  week_start_ms: number;
  avg_wpm: number | null;
  words: number;
}

export interface PersonalRecords {
  longest_words: Transcription | null;
  longest_duration: Transcription | null;
  highest_wpm: Transcription | null;
  highest_wpm_value: number | null;
}

export interface AppUsage {
  app: string;
  transcription_count: number;
  total_speech_ms: number;
}

export interface FillerProgress {
  word: string;
  current_count: number;
  prior_count: number;
  window_days: number;
}

/// One device's part of the totals. `name` and `platform` are null when the
/// account doesn't know the device.
export interface DeviceUsage {
  id: string;
  name: string | null;
  platform: string | null;
  is_this: boolean;
  dictations: number;
  words: number;
  duration_ms: number;
  last_used_ms: number;
}

export interface UsageSummary {
  totals: {
    total_transcriptions: number;
    total_words: number;
    total_speech_ms: number;
    current_streak: number;
    longest_streak: number;
  };
  heatmap: Array<{ day: number; count: number }>;
  top_words: Array<{ word: string; count: number }>;
  top_fillers: Array<{ word: string; count: number }>;
  total_fillers_removed: number;
  top_phrases: Array<{ phrase: string; count: number }>;
  hourly: number[];
  themes: Array<{
    theme: string;
    label: string;
    transcription_count: number;
    sample_words: string[];
  }>;
  // v0.1.43 Insights expansion
  weekly_wpm: WeekWpm[];
  personal_records: PersonalRecords;
  app_breakdown: AppUsage[];
  filler_progress: FillerProgress | null;
  devices: DeviceUsage[];
}

export function usageSummary(): Promise<UsageSummary> {
  return invoke<UsageSummary>('usage_summary');
}

// ----- Dictionary -----

export type DictionaryType = 'word' | 'replacement' | 'snippet';

export interface DictionaryEntry {
  id: number;
  type: DictionaryType;
  trigger: string;
  expansion: string | null;
  description: string | null;
  is_regex: boolean;
  enabled: boolean;
  created_at: number;
  updated_at: number;
}

export function listDictionary(typeFilter?: DictionaryType): Promise<DictionaryEntry[]> {
  return invoke<DictionaryEntry[]>('list_dictionary', { typeFilter: typeFilter ?? null });
}

export function createDictionaryEntry(args: {
  entry_type: DictionaryType;
  trigger: string;
  expansion?: string | null;
  description?: string | null;
  is_regex?: boolean;
}): Promise<number> {
  return invoke<number>('create_dictionary_entry', {
    entryType: args.entry_type,
    trigger: args.trigger,
    expansion: args.expansion ?? null,
    description: args.description ?? null,
    isRegex: args.is_regex ?? false,
  });
}

export function updateDictionaryEntry(args: {
  id: number;
  entry_type: DictionaryType;
  trigger: string;
  expansion?: string | null;
  description?: string | null;
  is_regex?: boolean;
  enabled?: boolean;
}): Promise<void> {
  return invoke<void>('update_dictionary_entry', {
    id: args.id,
    entryType: args.entry_type,
    trigger: args.trigger,
    expansion: args.expansion ?? null,
    description: args.description ?? null,
    isRegex: args.is_regex ?? false,
    enabled: args.enabled ?? true,
  });
}

export function deleteDictionaryEntry(id: number): Promise<void> {
  return invoke<void>('delete_dictionary_entry', { id });
}

// ----- Settings -----

export interface Settings {
  appearance: string;
  launch_at_login: boolean;
  microphone_device: string | null;
  noise_suppression: boolean;
  /** 0.0–1.0 — amount to dim system master volume while recording.
   * 0 disables ducking. Default 0.3. */
  audio_duck_amount: number;
  tap_threshold_ms: number;
  /** rdev key name for the dictation hotkey (e.g. "ControlRight", "F8"). */
  dictation_hotkey: string;
  /** rdev key name for the standalone re-paste hotkey. Empty = disabled. */
  repeat_hotkey: string;
  /** rdev key name for the cancel-recording key (e.g. "Escape"). */
  cancel_hotkey: string;
  hud_show_waveform: boolean;
  hud_show_timer: boolean;
  hud_position: string;
  sound_start_click: boolean;
  sound_complete_chime: boolean;
  sound_error_beep: boolean;
  /** 0.0 = silent, 1.0 = native, >1.0 boosts. Default 0.7. */
  sound_volume: number;
  auto_capitalize: boolean;
  auto_period: boolean;
  strip_fillers: boolean;
  /** "One. Item. Two. Item." → numbered list. */
  auto_numbered_lists: boolean;
  voice_command_period: boolean;
  voice_command_comma: boolean;
  voice_command_question: boolean;
  voice_command_exclamation: boolean;
  voice_command_new_line: boolean;
  voice_command_new_paragraph: boolean;
  filler_words: string[];
  retention_days: number;
  injection_mode: string;
  log_level: string;
  force_cpu: boolean;
  has_completed_onboarding: boolean;
  display_name: string;
  /** Show OS notifications for milestone events (100th transcription,
   * week streaks, personal bests). Default true. */
  milestone_notifications: boolean;
  /** Ignore the dictation hotkey while a fullscreen app (game, video,
   * presentation) is focused. Default true. */
  pause_during_fullscreen: boolean;

  // ---- Developer-grade formatting ----
  /** Type exactly what was said — bypass the whole post-processing
   * pipeline (corrections, filler-strip, voice commands, caps, lists,
   * dictionary). Default false. */
  literal_mode: boolean;
  /** Detect spoken bulleted lists and format them as "- " items. */
  auto_bulleted_lists: boolean;
  /** Recognize spoken code symbols (colon, paren, backtick, …) as literal
   * punctuation. Off by default. */
  voice_command_symbols: boolean;
  /** Insert a separating space between back-to-back dictations. Default true. */
  smart_spacing: boolean;
  /** Auto-format spoken-but-unmarked lists ("milk, eggs, and bread") into a
   * clean list. Default true. */
  auto_smart_lists: boolean;

  // ---- Dictionary trust ----
  /** Fuzzy-correct near-miss tokens against enabled "word" entries. Opt-in (default false). */
  fuzzy_dictionary: boolean;

  // ---- Model / accuracy ----
  /** Filename of the Whisper model inside the models dir. */
  model_name: string;
  /** Pick the best model automatically (Turbo with a GPU, else Base). Default true. */
  auto_model: boolean;
  /** Beam-search decoding: more accurate, a bit slower. Default false. */
  accuracy_mode: boolean;

  // ---- Streamer mode ----
  /** Hide the HUD from screen capture + suppress notifications. Default false. */
  streamer_mode: boolean;
  /** Also mute Murmr's own chimes while streamer mode is on. Default false. */
  streamer_mode_mute_chimes: boolean;

  // ---- Edit-last ----
  /** rdev key name for the "edit & re-inject last transcript" hotkey. Empty = disabled. */
  edit_last_hotkey: string;

  // ---- Engine (session A) ----
  /** Drop silent stretches with Silero VAD before decoding. Default true. */
  vad_enabled: boolean;
  // ---- end engine block ----
  // ---- AI cleanup (llm module) ----
  /** Rewrite each dictation with Claude Haiku (user's own API key). Default false. */
  ai_cleanup: boolean;

  // ---- Command mode ----
  /** Hotkey for command mode (rewrite the selection by voice). Empty = disabled. */
  command_hotkey: string;

  // ---- Live preview ----
  /** Rough text in the HUD while recording. null = off (default). */
  live_preview: boolean | null;
  // ---- end live preview ----

  // ---- Accounts + sync ----
  /** "Sync past dictations". Change it with setHistorySync, not saveSettings. */
  sync_history: boolean;
}

export function getSettings(): Promise<Settings> {
  return invoke<Settings>('get_settings');
}

export function saveSettings(s: Settings): Promise<void> {
  return invoke<void>('save_settings', { newSettings: s });
}

// ----- Audio devices -----

export interface InputDevice {
  name: string;
  is_default: boolean;
}

export function listInputDevices(): Promise<InputDevice[]> {
  return invoke<InputDevice[]>('list_input_devices');
}

export function listModels(): Promise<string[]> {
  return invoke<string[]>('list_models');
}

// ----- Paths / files -----

export interface AppPaths {
  db_path: string;
  settings_path: string;
  model_path: string;
  log_path: string | null;
}

export function appPaths(): Promise<AppPaths> {
  return invoke<AppPaths>('app_paths');
}

export function openAppDataFolder(): Promise<void> {
  return invoke<void>('open_app_data_folder');
}

export function openSoundsFolder(): Promise<void> {
  return invoke<void>('open_sounds_folder');
}

export function openPerfLog(): Promise<void> {
  return invoke<void>('open_perf_log');
}

// ----- Onboarding -----

export function completeOnboarding(): Promise<void> {
  return invoke<void>('complete_onboarding');
}

export function resetOnboarding(): Promise<void> {
  return invoke<void>('reset_onboarding');
}

export function setPracticeMode(active: boolean): Promise<void> {
  return invoke<void>('set_practice_mode', { active });
}

// ----- Auto-launch / retention -----

export function setLaunchAtLogin(enabled: boolean): Promise<void> {
  return invoke<void>('set_launch_at_login', { enabled });
}

export function launchAtLoginActive(): Promise<boolean> {
  return invoke<boolean>('launch_at_login_active');
}

/** Whether the controller currently has an active recording. Used by the
 * HUD on mount so it can self-heal if it missed the live emit. */
export function isRecordingActive(): Promise<boolean> {
  return invoke<boolean>('is_recording_active');
}

// ----- macOS Privacy & Security deep links -----

export type MacPrefPane = 'microphone' | 'accessibility' | 'input-monitoring';

/// Open System Settings → Privacy & Security to a specific pane on macOS.
/// No-op on Windows / Linux.
export function openMacPrefPane(pane: MacPrefPane): Promise<void> {
  return invoke<void>('open_macos_pref_pane', { pane });
}

// ----- Permission status (onboarding walkthrough) -----

/// Mirrors the Rust PermissionState enum (serde kebab-case). 'not-applicable'
/// means the platform doesn't gate this capability (Windows/Linux).
export type PermissionState =
  | 'granted'
  | 'denied'
  | 'not-determined'
  | 'restricted'
  | 'unknown'
  | 'not-applicable';

export function checkMicrophonePermission(): Promise<PermissionState> {
  return invoke<PermissionState>('check_microphone_permission');
}
export function checkAccessibilityPermission(): Promise<PermissionState> {
  return invoke<PermissionState>('check_accessibility_permission');
}
export function checkInputMonitoringPermission(): Promise<PermissionState> {
  return invoke<PermissionState>('check_input_monitoring_permission');
}
/// Trigger the macOS microphone prompt (briefly opens the input device),
/// then return the resulting status. Poll checkMicrophonePermission after
/// to catch the user's answer.
export function requestMicrophonePermission(): Promise<PermissionState> {
  return invoke<PermissionState>('request_microphone_permission');
}
/// Relaunch Murmr — needed for macOS to apply newly-granted Accessibility
/// / Input Monitoring permissions.
export function restartApp(): Promise<void> {
  return invoke<void>('restart_app');
}

// ----- Platform detection helper -----

export function isMac(): boolean {
  return /Mac|iPhone|iPad/i.test(navigator.userAgent);
}

export function purgeOlderTranscriptions(): Promise<number> {
  return invoke<number>('purge_older_transcriptions');
}

export function clearLast24Hours(): Promise<number> {
  return invoke<number>('clear_last_24_hours');
}

export function clearAllTranscriptions(): Promise<number> {
  return invoke<number>('clear_all_transcriptions');
}

export function listenStatus(handler: (status: DictationStatus) => void): Promise<UnlistenFn> {
  return listen<DictationStatus>('murmr:status', (event) => handler(event.payload));
}

export function listenTranscriptionSaved(handler: () => void): Promise<UnlistenFn> {
  return listen<null>('murmr:transcription-saved', () => handler());
}

// ---- Engine (session A): compute backend, model download, hot-swap ----

export interface BackendInfo {
  /** "Vulkan" | "Metal" | "CPU" */
  kind: string;
  device: string | null;
}

export interface EngineStatus {
  /** Model file actually loaded (may differ from the setting after a fallback). */
  model_name: string;
  backend: BackendInfo;
  /** A usable GPU exists on this machine. */
  gpu_available: boolean;
  /** The one-time GPU check is still running. */
  gpu_pending: boolean;
  gpu_device: string | null;
  /** Why the GPU isn't in use, when it isn't. */
  gpu_note: string | null;
  /** A restart is needed for the GPU setting to take effect. */
  restart_required: boolean;
  vad_active: boolean;
  /** Name of the model being loaded, while a hot-swap is in progress. */
  loading: string | null;
  last_error: string | null;
}

export interface CatalogModel {
  file: string;
  label: string;
  description: string;
  size_bytes: number;
  downloaded: boolean;
}

export interface ModelDownloadProgress {
  file: string;
  downloaded: number;
  total: number;
  state: 'downloading' | 'verifying' | 'done' | 'error' | 'cancelled';
  error: string | null;
}

export function engineStatus(): Promise<EngineStatus> {
  return invoke<EngineStatus>('engine_status');
}

export function modelCatalog(): Promise<CatalogModel[]> {
  return invoke<CatalogModel[]>('model_catalog');
}

/** Resolves once the model is downloaded and checksum-verified. */
export function downloadModel(file: string): Promise<void> {
  return invoke<void>('download_model', { file });
}

export function cancelModelDownload(): Promise<void> {
  return invoke<void>('cancel_model_download');
}

export function deleteModel(file: string): Promise<void> {
  return invoke<void>('delete_model', { file });
}

export function retryGpuDetection(): Promise<void> {
  return invoke<void>('retry_gpu_detection');
}

export function listenEngineStatus(handler: (s: EngineStatus) => void): Promise<UnlistenFn> {
  return listen<EngineStatus>('murmr:engine-status', (event) => handler(event.payload));
}

export function listenModelDownload(
  handler: (p: ModelDownloadProgress) => void,
): Promise<UnlistenFn> {
  return listen<ModelDownloadProgress>('murmr:model-download', (event) => handler(event.payload));
}
// ---- end engine block ----
// ----- AI cleanup (llm module) -----

export interface LlmKeyStatus {
  has_key: boolean;
  /** Masked key for display, e.g. "sk-ant-…WXYZ". Never the full key. */
  hint: string | null;
}

export interface LlmKeyTestResult {
  ok: boolean;
  latency_ms: number;
  /** Cleaned sample text on success, a readable error otherwise. */
  message: string;
}

export function llmKeyStatus(): Promise<LlmKeyStatus> {
  return invoke<LlmKeyStatus>('llm_key_status');
}

/** Stores the key in the OS keychain (never in settings.json). */
export function llmSaveKey(key: string): Promise<LlmKeyStatus> {
  return invoke<LlmKeyStatus>('llm_save_key', { key });
}

export function llmRemoveKey(): Promise<void> {
  return invoke<void>('llm_remove_key');
}

/** Runs a real cleanup on a sample. Pass `key` to test before saving. */
export function llmTestKey(key?: string): Promise<LlmKeyTestResult> {
  return invoke<LlmKeyTestResult>('llm_test_key', { key: key ?? null });
}

// ----- Dictionary learning (suggestions from the user's corrections) -----

/** A dictionary entry Murmr thinks you want, from a correction you made. */
export interface LearnCandidate {
  kind: 'word' | 'replacement';
  trigger: string;
  expansion: string | null;
}

/** A pending suggestion stored in the database. */
export interface DictionarySuggestion {
  id: number;
  type: 'word' | 'replacement';
  trigger: string;
  expansion: string | null;
  /** How many times you've made this same correction. */
  count: number;
  example: string | null;
  first_seen_at: number;
  last_seen_at: number;
}

/** Candidates for an in-progress edit. Saves nothing. */
export function previewCorrection(original: string, edited: string): Promise<LearnCandidate[]> {
  return invoke<LearnCandidate[]>('preview_correction', { original, edited });
}

/** Record a correction; returns the pending suggestions it produced. */
export function learnFromCorrection(
  original: string,
  edited: string,
): Promise<DictionarySuggestion[]> {
  return invoke<DictionarySuggestion[]>('learn_from_correction', { original, edited });
}

export function listDictionarySuggestions(): Promise<DictionarySuggestion[]> {
  return invoke<DictionarySuggestion[]>('list_dictionary_suggestions');
}

/** Accept a suggestion; resolves to the new dictionary entry's id. */
export function acceptDictionarySuggestion(id: number): Promise<number> {
  return invoke<number>('accept_dictionary_suggestion', { id });
}

export function dismissDictionarySuggestion(id: number): Promise<void> {
  return invoke<void>('dismiss_dictionary_suggestion', { id });
}

/** Fix a past transcript (History). Resolves to the suggestions it produced. */
export function updateTranscriptionText(
  id: number,
  text: string,
): Promise<DictionarySuggestion[]> {
  return invoke<DictionarySuggestion[]>('update_transcription_text', { id, text });
}

export function listenSuggestionsChanged(handler: () => void): Promise<UnlistenFn> {
  return listen<null>('murmr:suggestions-changed', () => handler());
}

// ---------- Send feedback ----------

export type FeedbackKind = 'bug' | 'idea' | 'other';

export interface FeedbackSendResult {
  /** "sent" = stored on the server; "queued" = offline, Murmr sends it later. */
  status: 'sent' | 'queued';
  issue: number | null;
}

export function sendFeedback(args: {
  kind: FeedbackKind;
  message: string;
  email: string | null;
  includeDiagnostics: boolean;
}): Promise<FeedbackSendResult> {
  return invoke<FeedbackSendResult>('send_feedback', args);
}

/** Exactly what "Include system info" would attach, for the "What's this?" view. */
export function feedbackDiagnosticsPreview(): Promise<Record<string, unknown>> {
  return invoke<Record<string, unknown>>('feedback_diagnostics_preview');
}

/** Tray menu "Send feedback…" asks the main window to open the form. */
export function listenOpenFeedback(handler: () => void): Promise<UnlistenFn> {
  return listen<null>('murmr:open-feedback', () => handler());
}

// ----- Account + sync -----

export type SyncState =
  | 'signed_out'
  | 'signing_in'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'needs_sign_in'
  | 'error';

export interface AccountProfile {
  user_id: string;
  email: string | null;
  name: string | null;
  avatar_url: string | null;
}

export interface SyncStatus {
  state: SyncState;
  profile: AccountProfile | null;
  /** Unix ms of the last good sync. */
  last_synced_at: number | null;
  history_sync: boolean;
  message: string | null;
}

export interface SyncChanged {
  dictionary: boolean;
  suggestions: boolean;
  history: boolean;
  insights: boolean;
  settings: boolean;
}

export function accountStatus(): Promise<SyncStatus> {
  return invoke<SyncStatus>('account_status');
}

/** Opens Google sign-in in the browser; the result arrives via listenSyncStatus. */
export function accountSignIn(): Promise<void> {
  return invoke<void>('account_sign_in');
}

export function accountCancelSignIn(): Promise<void> {
  return invoke<void>('account_cancel_sign_in');
}

export function accountSignOut(): Promise<void> {
  return invoke<void>('account_sign_out');
}

export function syncNow(): Promise<SyncStatus> {
  return invoke<SyncStatus>('sync_now');
}

export function setHistorySync(on: boolean): Promise<SyncStatus> {
  return invoke<SyncStatus>('set_history_sync', { on });
}

export function listenSyncStatus(handler: (s: SyncStatus) => void): Promise<UnlistenFn> {
  return listen<SyncStatus>('murmr:sync-status', (event) => handler(event.payload));
}

export function listenSyncChanged(handler: (c: SyncChanged) => void): Promise<UnlistenFn> {
  return listen<SyncChanged>('murmr:sync-changed', (event) => handler(event.payload));
}
