import { useEffect, useState } from 'react';
import { useDictationStatus } from '../../../hooks/useDictationStatus';
import { displayName } from '../pages/HotkeyCapture';
import {
  appPaths,
  openAppDataFolder,
  openPerfLog,
  recordAndTranscribe,
  resetOnboarding,
  transcriptionCount,
  type AppPaths,
  type TranscriptionResult,
} from '../../../lib/ipc';
import {
  NativeSelect,
  Pill,
  Row,
  SecondaryButton,
  SectionHeader,
  Segmented,
} from '../pages/settings-ui';
import CategoryHeader from './CategoryHeader';
import { useSettings } from './useSettings';

const LOG_LEVELS = [
  { value: 'error', label: 'Error' },
  { value: 'warn', label: 'Warn' },
  { value: 'info', label: 'Info (default)' },
  { value: 'debug', label: 'Debug' },
  { value: 'trace', label: 'Trace' },
];

const RECORD_SECONDS = 4;

const STATUS_LABEL: Record<string, string> = {
  // 'idle' is built dynamically below using the configured dictation key.
  recording: 'Listening…',
  transcribing: 'Transcribing…',
  injected: 'Injected ✓',
  cancelled: 'Cancelled',
  error: 'Error',
};

const STATUS_DOT: Record<string, string> = {
  idle: 'bg-good',
  recording: 'bg-danger',
  transcribing: 'bg-accent',
  injected: 'bg-good',
  cancelled: 'bg-text-quaternary',
  error: 'bg-danger',
};

type TestState =
  | { kind: 'idle' }
  | { kind: 'recording'; secondsRemaining: number }
  | { kind: 'transcribing' }
  | { kind: 'done'; result: TranscriptionResult }
  | { kind: 'error'; message: string };

export default function Advanced() {
  const { settings, update } = useSettings();
  const { status, lastInjected } = useDictationStatus();
  const [paths, setPaths] = useState<AppPaths | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [test, setTest] = useState<TestState>({ kind: 'idle' });

  useEffect(() => {
    appPaths().then(setPaths).catch(() => {});
    transcriptionCount().then(setCount).catch(() => {});
  }, []);

  // Refresh count whenever we leave the recording → injected loop.
  useEffect(() => {
    if (status.kind === 'injected') {
      transcriptionCount().then(setCount).catch(() => {});
    }
  }, [status]);

  useEffect(() => {
    if (test.kind !== 'recording') return;
    if (test.secondsRemaining <= 0) {
      setTest({ kind: 'transcribing' });
      return;
    }
    const id = setTimeout(
      () => setTest({ kind: 'recording', secondsRemaining: test.secondsRemaining - 1 }),
      1000,
    );
    return () => clearTimeout(id);
  }, [test]);

  const startTest = async () => {
    setTest({ kind: 'recording', secondsRemaining: RECORD_SECONDS });
    try {
      const result = await recordAndTranscribe(RECORD_SECONDS);
      setTest({ kind: 'done', result });
    } catch (e) {
      setTest({ kind: 'error', message: String(e) });
    }
  };

  const isBusy = test.kind === 'recording' || test.kind === 'transcribing';

  if (!settings || !paths) {
    return (
      <div className="max-w-[720px]">
        <CategoryHeader id="advanced" />
        <p className="text-[13px] text-text-quaternary">Loading…</p>
      </div>
    );
  }

  return (
    <div className="max-w-[720px]">
      <CategoryHeader id="advanced" />

      <Row name="Injection mode" hint="Clipboard-paste is the default; per-keystroke is a fallback for paste-blocking apps.">
        <Segmented
          value={settings.injection_mode}
          onChange={(v) => update({ injection_mode: v })}
          options={[
            { value: 'clipboard', label: 'Clipboard' },
            { value: 'keystroke', label: 'Per-keystroke' },
          ]}
        />
      </Row>

      <SectionHeader>Logging</SectionHeader>
      <Row name="Log level">
        <NativeSelect
          value={settings.log_level}
          onChange={(v) => update({ log_level: String(v) })}
          options={LOG_LEVELS}
        />
      </Row>
      <Row name="Open log file" hint="Murmr's debug log (tail this if something goes wrong)">
        <SecondaryButton disabled>Open</SecondaryButton>
      </Row>
      <Row
        name="Open transcribe perf log"
        hint="One line per dictation: audio length, threads, full() time, total ms, real-time ratio"
      >
        <SecondaryButton onClick={() => openPerfLog().catch(() => {})}>
          Open
        </SecondaryButton>
      </Row>

      <SectionHeader>Files</SectionHeader>
      <Row name="App data folder" hint="Database, settings, models, logs">
        <SecondaryButton onClick={() => openAppDataFolder().catch(() => {})}>
          Open
        </SecondaryButton>
      </Row>
      <Row name="Database">
        <span className="text-[12px] text-text-tertiary tabular-nums max-w-[420px] block text-right truncate">
          {paths.db_path}
        </span>
      </Row>
      <Row name="Settings">
        <span className="text-[12px] text-text-tertiary tabular-nums max-w-[420px] block text-right truncate">
          {paths.settings_path}
        </span>
      </Row>

      <SectionHeader>Reset</SectionHeader>
      <Row
        name="Re-run first-run wizard"
        hint="Closes the main window and reopens the welcome / mic test / practice flow"
      >
        <SecondaryButton onClick={() => resetOnboarding().catch(() => {})}>
          Re-run
        </SecondaryButton>
      </Row>
      <Row name="Reset Murmr to defaults" hint="Wipes settings; transcriptions/dictionary stay unless you explicitly clear them">
        <SecondaryButton disabled>Reset</SecondaryButton>
      </Row>

      {/* Diagnostics: moved here from General. */}
      <div>
        <SectionHeader>Status & diagnostics</SectionHeader>

        <div className="glass px-5 py-4 mb-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-2 h-2 rounded-full ${STATUS_DOT[status.kind] ?? 'bg-text-quaternary'} ${
                status.kind === 'recording' ? 'animate-pulse' : ''
              }`}
            />
            <span className="text-[13px] text-text-primary font-medium">
              {status.kind === 'idle'
                ? `Idle — press ${displayName(settings?.dictation_hotkey ?? 'ControlRight')} to dictate`
                : (STATUS_LABEL[status.kind] ?? status.kind)}
            </span>
          </div>

          {status.kind === 'error' && (
            <div className="text-[12px] text-danger mt-3 px-3 py-2 rounded-[10px] bg-danger/10 border border-danger/30">
              {status.message}
            </div>
          )}

          {lastInjected && (
            <>
              <div className="eyebrow mt-4 mb-2">Most recent</div>
              <p className="text-[14px] text-text-primary leading-[1.55] m-0">
                {lastInjected}
              </p>
            </>
          )}
        </div>

        <div className="glass px-5 py-4">
          <div className="flex items-center justify-between mb-2">
            <div className="text-[14px] font-medium text-text-primary">
              Run a {RECORD_SECONDS}-second mic test
            </div>
            <button onClick={startTest} disabled={isBusy} className="btn-primary !h-[30px] !text-[12px]">
              {test.kind === 'recording'
                ? `Recording… ${test.secondsRemaining}s`
                : test.kind === 'transcribing'
                  ? 'Transcribing…'
                  : 'Start'}
            </button>
          </div>
          <p className="text-[12px] text-text-tertiary leading-[1.5]">
            Captures {RECORD_SECONDS} seconds, resamples to 16 kHz mono, runs Whisper locally,
            and reports timings. Not saved to the transcription history.
          </p>
          {test.kind === 'done' && (
            <>
              <p className="text-[14px] text-text-primary leading-[1.55] mt-3 px-3 py-3 rounded-[12px] bg-bg-content border border-border-hairline">
                {test.result.text || (
                  <span className="text-text-quaternary italic">(no speech detected)</span>
                )}
              </p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 mt-3 text-[11px]">
                <span className="text-text-quaternary">Capture</span>
                <span className="text-text-primary text-right tabular-nums">
                  {test.result.capture_sample_rate.toLocaleString()} Hz · {test.result.capture_channels}ch
                </span>
                <span className="text-text-quaternary">Whisper time</span>
                <span className="text-text-primary text-right tabular-nums">
                  {test.result.elapsed_transcribe_ms} ms
                </span>
              </div>
            </>
          )}
          {test.kind === 'error' && (
            <p className="text-[12px] text-danger mt-3 px-3 py-2 rounded-[10px] bg-danger/10 border border-danger/30">
              {test.message}
            </p>
          )}
        </div>

        <p className="text-[11px] text-text-quaternary mt-3">
          Total transcriptions stored: <span className="tabular-nums">{count ?? '—'}</span>
        </p>
      </div>

      <p className="text-[11px] text-text-quaternary mt-6">
        <Pill kind="info">Note</Pill> Reset-to-defaults is still coming.
      </p>
    </div>
  );
}
