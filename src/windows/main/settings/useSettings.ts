import { useEffect, useState } from 'react';
import { getSettings, saveSettings, type Settings } from '../../../lib/ipc';

/// Load settings once, save every change straight away. Same behaviour the
/// old Preferences / Advanced pages had inline.
export function useSettings() {
  const [settings, setSettings] = useState<Settings | null>(null);

  useEffect(() => {
    getSettings().then(setSettings).catch(() => {});
  }, []);

  const update = (patch: Partial<Settings>) => {
    if (!settings) return;
    const next = { ...settings, ...patch };
    setSettings(next);
    saveSettings(next).catch(() => {});
  };

  return { settings, setSettings, update };
}
