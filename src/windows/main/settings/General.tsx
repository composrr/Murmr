import { useEffect, useState } from 'react';
import { useTheme } from '../../../hooks/useTheme';
import { launchAtLoginActive, setLaunchAtLogin } from '../../../lib/ipc';
import type { Theme } from '../../../lib/theme';
import { Row, Segmented, Toggle } from '../pages/settings-ui';
import CategoryHeader from './CategoryHeader';
import { useSettings } from './useSettings';

const THEMES: Theme[] = ['light', 'dark', 'auto'];

export default function General() {
  const { theme, setTheme } = useTheme();
  const { settings, setSettings, update } = useSettings();
  const [autostartActive, setAutostartActive] = useState<boolean | null>(null);

  useEffect(() => {
    launchAtLoginActive().then(setAutostartActive).catch(() => setAutostartActive(false));
  }, []);

  const toggleAutostart = async (enabled: boolean) => {
    setAutostartActive(enabled);
    if (settings) setSettings({ ...settings, launch_at_login: enabled });
    try {
      await setLaunchAtLogin(enabled);
    } catch (e) {
      console.error('autostart toggle failed', e);
      // Re-query truth from the OS in case it failed.
      try {
        setAutostartActive(await launchAtLoginActive());
      } catch {}
    }
  };

  return (
    <div className="max-w-[720px]">
      <CategoryHeader id="general" />

      <Row name="Display name" hint='Used in the "Welcome back, …" greeting on Home'>
        <input
          type="text"
          aria-label="Display name"
          value={settings?.display_name ?? ''}
          onChange={(e) => update({ display_name: e.target.value })}
          placeholder="Jon"
          maxLength={32}
          disabled={!settings}
          className="input-glass text-right w-[180px] !h-[34px]"
        />
      </Row>

      <Row name="Appearance" hint="Light, dark, or follow system">
        <Segmented
          value={theme}
          onChange={setTheme}
          options={THEMES.map((t) => ({ value: t, label: t[0].toUpperCase() + t.slice(1) }))}
        />
      </Row>

      <Row name="Launch at login" hint="Murmr starts in the tray whenever you sign in">
        <Toggle
          label="Launch at login"
          on={autostartActive ?? false}
          onChange={toggleAutostart}
          disabled={autostartActive === null}
        />
      </Row>

      <Row
        name="Pause Murmr in fullscreen apps"
        hint="Ignore the dictation hotkey while a fullscreen game, video, or presentation is focused. Prevents accidental triggers in-game and the stuck-state bug where fullscreen exclusive games eat the key release. Murmr resumes the instant you alt-tab out."
      >
        <Toggle
          label="Pause Murmr in fullscreen apps"
          on={settings?.pause_during_fullscreen ?? false}
          disabled={!settings}
          onChange={(v) => update({ pause_during_fullscreen: v })}
        />
      </Row>

      <Row
        name="Milestone notifications"
        hint="Show a desktop notification when you hit a meaningful milestone (100th transcription, week-long streaks, new personal bests). Rare and never during a recording."
      >
        <Toggle
          label="Milestone notifications"
          on={settings?.milestone_notifications ?? false}
          disabled={!settings}
          onChange={(v) => update({ milestone_notifications: v })}
        />
      </Row>
    </div>
  );
}
