// PLACEHOLDER UI for accounts + sync. Plain on purpose: it wires every sync
// action end to end until the approved design (sidebar account line +
// popover, Settings › Account, onboarding step) replaces it.
import { useEffect, useState } from 'react';
import {
  accountCancelSignIn,
  accountSignIn,
  accountSignOut,
  accountStatus,
  listenSyncStatus,
  setHistorySync,
  syncNow,
  type SyncStatus,
} from '../../lib/ipc';

const LABEL: Record<SyncStatus['state'], string> = {
  signed_out: 'Not signed in',
  signing_in: 'Finish signing in in your browser…',
  syncing: 'Syncing…',
  synced: 'Synced',
  offline: 'Offline',
  needs_sign_in: 'Sign in again',
  error: 'Sync problem',
};

function ago(ms: number | null): string {
  if (!ms) return '';
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return new Date(ms).toLocaleString();
}

export default function AccountPlaceholder() {
  const [st, setSt] = useState<SyncStatus | null>(null);
  const [err, setErr] = useState<string | null>(null);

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

  if (!st) return null;
  const run = (p: Promise<unknown>) => p.then(() => setErr(null)).catch((e) => setErr(String(e)));
  const signedIn = !!st.profile;
  const btn = 'text-[11px] underline text-text-secondary hover:text-text-primary';

  return (
    <div className="px-3 text-[11px] text-text-tertiary flex flex-col gap-1" data-placeholder="account">
      {signedIn ? (
        <>
          <div className="text-text-primary truncate">{st.profile?.name ?? st.profile?.email}</div>
          <div className="truncate">{st.profile?.email}</div>
          <div>
            {LABEL[st.state]} {st.state === 'synced' ? ago(st.last_synced_at) : ''}
          </div>
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={st.history_sync}
              onChange={(e) => run(setHistorySync(e.target.checked).then(setSt))}
            />
            Sync past dictations
          </label>
          <div className="flex gap-3">
            {st.state === 'needs_sign_in' ? (
              <button className={btn} onClick={() => run(accountSignIn())}>Sign in again</button>
            ) : (
              <button className={btn} onClick={() => run(syncNow().then(setSt))}>Sync now</button>
            )}
            <button className={btn} onClick={() => run(accountSignOut())}>Sign out</button>
          </div>
        </>
      ) : st.state === 'signing_in' ? (
        <>
          <div>{LABEL.signing_in}</div>
          <button className={btn} onClick={() => run(accountCancelSignIn())}>Cancel</button>
        </>
      ) : (
        <button className={btn + ' text-left'} onClick={() => run(accountSignIn())}>
          Sign in with Google to sync
        </button>
      )}
      {(st.message || err) && <div className="text-[10.5px]" style={{ color: 'var(--danger)' }}>{err ?? st.message}</div>}
    </div>
  );
}
