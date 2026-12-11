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
} from '../../../lib/ipc';
import { Row, SecondaryButton, SectionHeader, Toggle } from '../pages/settings-ui';
import CategoryHeader from './CategoryHeader';

/// Settings › Account: Google sign-in and sync. Layout follows the approved
/// canvas (https://claude.ai/artifact/EmKLgit1scdyMFBt12g7gt, SettingsAccount).

function ago(ms: number | null): string {
  if (!ms) return '';
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(ms).toLocaleDateString();
}

function syncLine(st: SyncStatus): string {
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

function useSyncStatus(): [SyncStatus | null, (s: SyncStatus) => void] {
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

function Avatar({ st }: { st: SyncStatus }) {
  const p = st.profile;
  const letter = (p?.name ?? p?.email ?? '?').trim().charAt(0).toUpperCase();
  const dot =
    st.state === 'synced' || st.state === 'syncing'
      ? 'rgb(var(--good-rgb))'
      : st.state === 'offline'
        ? 'var(--text-quaternary)'
        : 'var(--danger)';
  return (
    <span className="relative flex-shrink-0 w-[34px] h-[34px]" aria-hidden="true">
      {p?.avatar_url ? (
        <img src={p.avatar_url} alt="" referrerPolicy="no-referrer" className="w-full h-full rounded-full object-cover" />
      ) : (
        <span
          className="w-full h-full rounded-full flex items-center justify-center text-[12px] font-semibold"
          style={{ background: 'linear-gradient(135deg, #9DB4FF, #5B6FB8)', color: '#09090b' }}
        >
          {letter}
        </span>
      )}
      <span
        className="absolute right-[-1px] bottom-[-1px] w-[10px] h-[10px] rounded-full"
        style={{ background: dot, border: '2px solid var(--ground)' }}
      />
    </span>
  );
}

export default function Account() {
  const [st, setSt] = useSyncStatus();
  const [err, setErr] = useState<string | null>(null);
  const run = (p: Promise<unknown>) => p.then(() => setErr(null)).catch((e) => setErr(String(e)));

  if (!st) {
    return (
      <div className="max-w-[720px]">
        <CategoryHeader id="account" />
        <p className="text-[13px] text-text-quaternary">Loading…</p>
      </div>
    );
  }

  const signedIn = !!st.profile;

  return (
    <div className="max-w-[720px]">
      <CategoryHeader id="account" />

      {signedIn ? (
        <>
          <div className="s-row flex items-center gap-3">
            <Avatar st={st} />
            <div className="flex-1 min-w-0">
              <div className="text-[13.5px] text-text-primary font-medium truncate">
                {st.profile?.name ?? st.profile?.email}
              </div>
              <div className="text-[12px] text-text-tertiary mt-[2px] truncate">
                {st.profile?.email ? `${st.profile.email} · Google` : 'Google'}
              </div>
            </div>
            <SecondaryButton onClick={() => run(accountSignOut())}>Sign out</SecondaryButton>
          </div>
          <Row name="Sync" hint={syncLine(st)}>
            {st.state === 'needs_sign_in' ? (
              <SecondaryButton onClick={() => run(accountSignIn())}>Sign in again</SecondaryButton>
            ) : (
              <SecondaryButton
                disabled={st.state === 'syncing'}
                onClick={() => run(syncNow().then(setSt))}
              >
                Sync now
              </SecondaryButton>
            )}
          </Row>
        </>
      ) : (
        <Row
          name={st.state === 'signing_in' ? 'Finish in your browser' : 'Sign in with Google'}
          hint={
            st.state === 'signing_in'
              ? 'A Google sign-in page opened in your browser. Come back here when it says you are done.'
              : 'Use the same Google account on each computer. Your recordings never leave this computer.'
          }
        >
          {st.state === 'signing_in' ? (
            <SecondaryButton onClick={() => run(accountCancelSignIn())}>Cancel</SecondaryButton>
          ) : (
            <button type="button" className="btn-primary" onClick={() => run(accountSignIn())}>
              Sign in
            </button>
          )}
        </Row>
      )}

      {(err || (!signedIn && st.message)) && (
        <p className="text-[12px] mt-3 px-1" style={{ color: 'var(--danger)' }}>
          {err ?? st.message}
        </p>
      )}

      <SectionHeader>What syncs</SectionHeader>
      <Row name="Dictionary" hint="Words, replacements and snippets">
        <span className="text-[12px] text-text-tertiary">Always</span>
      </Row>
      <Row name="Insights and streak" hint="Added up across your computers">
        <span className="text-[12px] text-text-tertiary">Always</span>
      </Row>
      <Row name="Shared settings" hint="Text, cleanup, sound and look choices. Never hotkeys or microphone.">
        <span className="text-[12px] text-text-tertiary">Always</span>
      </Row>
      <Row
        name="Past dictations"
        hint={
          st.history_sync
            ? 'On: what you said is shared between your computers. Recordings never sync.'
            : 'Off: what you said stays on this computer. Recordings never sync.'
        }
      >
        <Toggle
          on={st.history_sync}
          disabled={!signedIn}
          onChange={(v) => run(setHistorySync(v).then(setSt))}
        />
      </Row>
    </div>
  );
}
