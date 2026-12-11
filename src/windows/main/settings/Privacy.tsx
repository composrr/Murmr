import { clearAllTranscriptions, clearLast24Hours } from '../../../lib/ipc';
import { Row, SecondaryButton, SectionHeader, NativeSelect, Toggle } from '../pages/settings-ui';
import CategoryHeader from './CategoryHeader';
import { useSettings } from './useSettings';

const RETENTION_OPTIONS = [
  { value: 0, label: 'Forever (default)' },
  { value: 30, label: '30 days' },
  { value: 90, label: '90 days' },
  { value: 180, label: '6 months' },
  { value: 365, label: '1 year' },
  { value: 730, label: '2 years' },
];

export default function Privacy() {
  const { settings, update } = useSettings();

  if (!settings) {
    return (
      <div className="max-w-[720px]">
        <CategoryHeader id="privacy" />
        <p className="text-[13px] text-text-quaternary">Loading…</p>
      </div>
    );
  }

  return (
    <div className="max-w-[720px]">
      <CategoryHeader id="privacy" />

      <SectionHeader>Streaming</SectionHeader>
      <Row
        name="Streamer mode"
        hint="Hide the HUD from screen capture and suppress notifications so nothing Murmr-related shows on a broadcast"
      >
        <Toggle on={settings.streamer_mode} onChange={(v) => update({ streamer_mode: v })} />
      </Row>
      <Row
        name="Mute chimes while streaming"
        hint="Also silence Murmr's start/stop/error sounds while streamer mode is on"
      >
        <Toggle
          on={settings.streamer_mode_mute_chimes}
          onChange={(v) => update({ streamer_mode_mute_chimes: v })}
        />
      </Row>

      <SectionHeader>History</SectionHeader>
      <Row name="Keep transcriptions for" hint="Older transcriptions are auto-deleted">
        <NativeSelect
          value={settings.retention_days}
          onChange={(v) => update({ retention_days: Number(v) })}
          options={RETENTION_OPTIONS}
        />
      </Row>
      <Row name="Export all to file" hint="Export your full history as a plain .txt file (coming soon)">
        <SecondaryButton disabled>Export</SecondaryButton>
      </Row>
      <Row name="Clear last 24 hours" hint="Drops everything you've dictated since this time yesterday">
        <SecondaryButton
          onClick={() => {
            if (window.confirm('Delete every transcription from the last 24 hours?')) {
              clearLast24Hours().catch((e) => console.error(e));
            }
          }}
        >
          Clear
        </SecondaryButton>
      </Row>
      <Row name="Clear all transcriptions" hint="Wipes the entire transcription history. Cannot be undone.">
        <SecondaryButton
          onClick={() => {
            if (
              window.confirm(
                'Delete EVERY transcription Murmr has ever saved? This cannot be undone.',
              )
            ) {
              clearAllTranscriptions().catch((e) => console.error(e));
            }
          }}
        >
          Clear all
        </SecondaryButton>
      </Row>

    </div>
  );
}
