import { openSoundsFolder } from '../../../lib/ipc';
import { Row, SecondaryButton, SectionHeader, NativeSelect, Toggle } from '../pages/settings-ui';
import CategoryHeader from './CategoryHeader';
import { useSettings } from './useSettings';

const HUD_POSITIONS = [
  { value: 'near-input', label: 'Near input' },
  { value: 'bottom-center', label: 'Bottom-center' },
  { value: 'top-center', label: 'Top-center' },
  { value: 'bottom-left', label: 'Bottom-left' },
  { value: 'bottom-right', label: 'Bottom-right' },
] as const;

export default function OverlaySounds() {
  const { settings, update } = useSettings();

  if (!settings) {
    return (
      <div className="max-w-[720px]">
        <CategoryHeader id="overlay" />
        <p className="text-[13px] text-text-quaternary">Loading…</p>
      </div>
    );
  }

  return (
    <div className="max-w-[720px]">
      <CategoryHeader id="overlay" />

      <SectionHeader>Overlay</SectionHeader>
      <Row name="Show waveform" hint="Live mic-level bars in the recording pill">
        <Toggle on={settings.hud_show_waveform} onChange={(v) => update({ hud_show_waveform: v })} />
      </Row>
      <Row name="Show timer" hint="Tabular elapsed-seconds counter">
        <Toggle on={settings.hud_show_timer} onChange={(v) => update({ hud_show_timer: v })} />
      </Row>
      <Row name="Position" hint="Where the HUD bubble appears on screen">
        <NativeSelect
          value={settings.hud_position}
          onChange={(v) => update({ hud_position: String(v) })}
          options={[...HUD_POSITIONS]}
        />
      </Row>

      <Row
        name="Live preview"
        hint={
          'Shows rough text in the HUD as you speak. Only the final, accurate pass is pasted. Works best with a GPU.'
        }
      >
        <Toggle
          on={settings.live_preview ?? false}
          onChange={(v) => update({ live_preview: v })}
        />
      </Row>

      <SectionHeader>Sounds</SectionHeader>
      <Row name="Start sound" hint="Plays the moment you press the dictation key">
        <Toggle on={settings.sound_start_click} onChange={(v) => update({ sound_start_click: v })} />
      </Row>
      <Row name="Stop sound" hint="Plays the moment you release / toggle off">
        <Toggle
          on={settings.sound_complete_chime}
          onChange={(v) => update({ sound_complete_chime: v })}
        />
      </Row>
      <Row name="Error beep" hint="Plays on transcription failure">
        <Toggle on={settings.sound_error_beep} onChange={(v) => update({ sound_error_beep: v })} />
      </Row>
      <Row
        name="Sound volume"
        hint={
          settings.sound_volume === 0
            ? 'Muted — sounds are disabled regardless of the toggles above.'
            : `${Math.round(settings.sound_volume * 100)}% of the file's native level (above 100% boosts).`
        }
      >
        <div className="flex items-center gap-3 w-[260px]">
          <input
            type="range"
            min={0}
            max={1.5}
            step={0.05}
            value={settings.sound_volume ?? 0.7}
            onChange={(e) => update({ sound_volume: parseFloat(e.target.value) })}
            className="flex-1 glass-range"
          />
          <span className="text-[12px] text-text-tertiary tabular-nums w-[44px] text-right">
            {Math.round((settings.sound_volume ?? 0.7) * 100)}%
          </span>
        </div>
      </Row>
      <Row
        name="Custom sound files"
        hint="Drop start.wav, complete.wav, or error.wav into this folder to override the defaults"
      >
        <SecondaryButton onClick={() => openSoundsFolder().catch(() => {})}>
          Open
        </SecondaryButton>
      </Row>

    </div>
  );
}
