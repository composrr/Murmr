import { useEffect, useState } from 'react';
import { useSharedUpdater } from '../../../hooks/UpdaterContext';
import { type useUpdater } from '../../../hooks/useUpdater';
import { ping } from '../../../lib/ipc';
import { Row, SecondaryButton } from '../pages/settings-ui';
import CategoryHeader from './CategoryHeader';

export default function About() {
  // Shared instance with App.tsx's banner: Check now here updates the
  // top-of-window banner and vice versa.
  const updater = useSharedUpdater();
  const [version, setVersion] = useState<string | null>(null);

  useEffect(() => {
    ping()
      .then((p) => setVersion(p.version))
      .catch(() => {});
  }, []);

  const current = version ?? '0.1.0';

  return (
    <div className="max-w-[720px]">
      <CategoryHeader id="about" />

      <Row name="Version" hint="Murmr updates itself from GitHub Releases">
        <span className="text-[13px] text-text-primary font-medium num">v{current}</span>
      </Row>

      <Row name="Check for updates" hint={updaterHint(updater.state, current)}>
        <SecondaryButton
          onClick={() =>
            updater.state.kind === 'available' ? updater.installNow() : updater.checkNow()
          }
          disabled={updater.state.kind === 'checking' || updater.state.kind === 'downloading'}
        >
          {updater.state.kind === 'checking'
            ? 'Checking…'
            : updater.state.kind === 'downloading'
              ? 'Downloading…'
              : updater.state.kind === 'available'
                ? 'Install now'
                : 'Check now'}
        </SecondaryButton>
      </Row>

      <Row name="Release notes" hint="See what's new in each Murmr version">
        <SecondaryButton
          onClick={() => window.dispatchEvent(new CustomEvent('murmr:open-release-notes'))}
        >
          What's new
        </SecondaryButton>
      </Row>
    </div>
  );
}

function updaterHint(
  state: ReturnType<typeof useUpdater>['state'],
  currentVersion: string,
): string {
  switch (state.kind) {
    case 'idle':
      return `You're on Murmr v${currentVersion}`;
    case 'checking':
      return 'Talking to the update server…';
    case 'up-to-date':
      return `You're on the latest (v${currentVersion}) — checked just now`;
    case 'available':
      return `v${state.version} is available`;
    case 'downloading':
      return state.total
        ? `Downloaded ${formatBytes(state.downloaded)} of ${formatBytes(state.total)}`
        : `Downloaded ${formatBytes(state.downloaded)}`;
    case 'ready':
      return 'Update installed — restarting Murmr…';
    case 'check-failed':
      // Routine: server unreachable, no internet, etc. Stay friendly —
      // user can click Check now to retry.
      return `Couldn't reach the update server. You're on v${currentVersion}.`;
    case 'error':
      return `Install failed: ${state.message}`;
  }
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
