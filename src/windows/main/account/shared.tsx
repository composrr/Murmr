/// Account + sync pieces shared by Settings › Account and the sidebar corner.
import { useEffect, useState } from 'react';
import { accountStatus, listenSyncStatus, type SyncStatus } from '../../../lib/ipc';

export function ago(ms: number | null): string {
  if (!ms) return '';
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(ms).toLocaleDateString();
}

export function syncLine(st: SyncStatus): string {
  switch (st.state) {
    case 'syncing':
      return 'Syncing…';
    case 'offline':
      return st.last_synced_at ? `Offline · last synced ${ago(st.last_synced_at)}` : 'Offline';
    case 'needs_sign_in':
      return 'Your sign-in expired. Sign in again to keep syncing.';
    case 'error':
      return st.message ?? 'Something went wrong. Murmr will try again.';
    default:
      return st.last_synced_at ? `Synced ${ago(st.last_synced_at)}` : 'Waiting to sync';
  }
}

export function useSyncStatus(): [SyncStatus | null, (s: SyncStatus) => void] {
  const [st, setSt] = useState<SyncStatus | null>(null);
  useEffect(() => {
    accountStatus().then(setSt).catch(() => {});
    let unlisten: (() => void) | null = null;
    let cancelled = false;
    listenSyncStatus(setSt).then((u) => {
      if (cancelled) u();
      else unlisten = u;
    });
    return () => {
      cancelled = true;
      if (unlisten) unlisten();
    };
  }, []);
  return [st, setSt];
}

export function Avatar({ st, size = 34 }: { st: SyncStatus; size?: number }) {
  const p = st.profile;
  const letter = (p?.name ?? p?.email ?? '?').trim().charAt(0).toUpperCase();
  const dot =
    st.state === 'synced' || st.state === 'syncing'
      ? 'rgb(var(--good-rgb))'
      : st.state === 'offline'
        ? 'var(--text-quaternary)'
        : 'var(--danger)';
  return (
    <span className="relative flex-shrink-0" style={{ width: size, height: size }} aria-hidden="true">
      {p?.avatar_url ? (
        <img src={p.avatar_url} alt="" referrerPolicy="no-referrer" className="w-full h-full rounded-full object-cover" />
      ) : (
        <span
          className="w-full h-full rounded-full flex items-center justify-center font-semibold"
          style={{ background: 'linear-gradient(135deg, #9DB4FF, #5B6FB8)', color: '#09090b', fontSize: Math.round(size * 0.36) }}
        >
          {letter}
        </span>
      )}
      <span
        className="absolute right-[-1px] bottom-[-1px] w-[9px] h-[9px] rounded-full"
        style={{ background: dot, border: '2px solid var(--ground)' }}
      />
    </span>
  );
}
