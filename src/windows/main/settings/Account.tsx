import { useState } from 'react';
import {
  accountCancelSignIn,
  accountSignIn,
  accountSignOut,
  setHistorySync,
  syncNow,
} from '../../../lib/ipc';
import { Avatar, syncLine, useSyncStatus } from '../account/shared';
import { Row, SecondaryButton, SectionHeader, Toggle } from '../pages/settings-ui';
import CategoryHeader from './CategoryHeader';

/// Settings › Account: Google sign-in and sync. Layout follows the approved
/// canvas (https://claude.ai/artifact/EmKLgit1scdyMFBt12g7gt, SettingsAccount).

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
