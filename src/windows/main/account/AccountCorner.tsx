import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { accountSignIn, accountSignOut, setHistorySync, syncNow, type SyncStatus } from '../../../lib/ipc';
import { Toggle } from '../pages/settings-ui';
import { Avatar, ago, useSyncStatus } from './shared';

/// Bottom-left account line in the main sidebar, with a small popover when
/// signed in. Layout follows the approved canvas
/// (https://claude.ai/artifact/EmKLgit1scdyMFBt12g7gt: Main, SignedIn).

function shortStatus(st: SyncStatus): string {
  switch (st.state) {
    case 'syncing':
      return 'Syncing…';
    case 'offline':
      return 'Offline';
    case 'needs_sign_in':
      return 'Sign in again';
    case 'error':
      return 'Sync problem';
    default:
      return st.last_synced_at ? `Synced · ${ago(st.last_synced_at)}` : 'Waiting to sync';
  }
}

const LINE =
  'w-full flex items-center gap-[10px] px-2 py-[7px] rounded-[10px] text-left transition-colors duration-150 hover:bg-bg-row';

function CloudIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17.5 19a4.5 4.5 0 1 0-1.4-8.8A6 6 0 0 0 4.5 12 3.5 3.5 0 0 0 6 19z" />
    </svg>
  );
}

export default function AccountCorner() {
  const [st, setSt] = useSyncStatus();
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const navigate = useNavigate();
  const pop = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  // Where the popover sits: just above the line. It is portalled to <body>
  // because the sidebar's backdrop blur would trap it under the main content.
  const [anchor, setAnchor] = useState<{ left: number; bottom: number } | null>(null);
  useEffect(() => {
    if (!open) return;
    const place = () => {
      const r = button.current?.getBoundingClientRect();
      if (r) setAnchor({ left: r.left, bottom: window.innerHeight - r.top + 8 });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);

  // Close on outside click or Escape (focus goes back to the line).
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!pop.current?.contains(t) && !button.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!st) return null;
  const run = (p: Promise<unknown>) => p.then(() => setErr(null)).catch((e) => setErr(String(e)));

  if (!st.profile) {
    const signingIn = st.state === 'signing_in';
    return (
      <button type="button" className={LINE} onClick={() => navigate('/settings/account')}>
        <span
          className="flex-shrink-0 w-6 h-6 rounded-full flex items-center justify-center text-text-tertiary"
          style={{ border: '1px dashed var(--border-strong)' }}
          aria-hidden="true"
        >
          <CloudIcon />
        </span>
        <span className="flex flex-col gap-[1px] min-w-0">
          <span className="text-[12px] font-medium text-text-primary truncate">
            {signingIn ? 'Finish in your browser' : 'Sign in to sync'}
          </span>
          <span className="text-[11px] text-text-tertiary truncate">
            {signingIn ? 'Signing in with Google…' : 'Share across your computers'}
          </span>
        </span>
      </button>
    );
  }

  const p = st.profile;
  const first = (p.name ?? p.email ?? '').split(/[\s@]/)[0];
  const good = st.state === 'synced' || st.state === 'syncing';

  return (
    <div>
      <button
        ref={button}
        type="button"
        className={LINE + (open ? ' bg-bg-control' : '')}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Avatar st={st} size={24} />
        <span className="flex flex-col gap-[1px] min-w-0">
          <span className="text-[12px] font-medium text-text-primary truncate">{first}</span>
          <span className="text-[11px] text-text-tertiary truncate">{shortStatus(st)}</span>
        </span>
      </button>

      {open && anchor && createPortal(
        <div
          ref={pop}
          role="dialog"
          aria-label="Account"
          className="fixed w-[292px] z-50 p-4 rounded-[16px] flex flex-col gap-3 fade-up"
          style={{
            left: anchor.left,
            bottom: anchor.bottom,
            background: 'var(--bg-popover)',
            border: '1px solid var(--border-control)',
            boxShadow: '0 24px 60px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.08)',
          }}
        >
          <div className="flex items-center gap-[10px] min-w-0">
            <Avatar st={st} size={34} />
            <div className="flex flex-col gap-[2px] min-w-0">
              <span className="text-[13px] font-semibold text-text-primary truncate">{p.name ?? p.email}</span>
              {p.email && <span className="text-[11px] text-text-tertiary truncate">{p.email}</span>}
            </div>
          </div>

          <div
            className="flex items-center gap-2 text-[12px]"
            style={{ color: good ? 'rgb(var(--good-rgb))' : 'var(--text-secondary)' }}
          >
            <CloudIcon />
            <span className="truncate">{shortStatus(st).replace(' · ', ' ')}</span>
            <span className="flex-1" />
            {st.state === 'needs_sign_in' ? (
              <button type="button" className="text-[12px] text-accent hover:underline" onClick={() => run(accountSignIn())}>
                Sign in again
              </button>
            ) : (
              <button
                type="button"
                className="text-[12px] text-accent hover:underline disabled:opacity-50"
                disabled={st.state === 'syncing'}
                onClick={() => run(syncNow().then(setSt))}
              >
                Sync now
              </button>
            )}
          </div>

          <p className="text-[11px] text-text-tertiary leading-[1.5] m-0">
            Dictionary, insights and settings are shared between your computers. Your voice stays on each one.
          </p>

          <div className="h-px" style={{ background: 'var(--border-hairline)' }} />

          <div className="flex items-center gap-3">
            <span className="flex-1 text-[12px] text-text-secondary">
              Sync past dictations
            </span>
            <Toggle label="Sync past dictations" on={st.history_sync} onChange={(v) => run(setHistorySync(v).then(setSt))} />
          </div>

          <div className="h-px" style={{ background: 'var(--border-hairline)' }} />

          <div className="flex items-center justify-between">
            <button
              type="button"
              className="text-[12px] text-accent hover:underline"
              onClick={() => {
                setOpen(false);
                navigate('/settings/account');
              }}
            >
              Account settings
            </button>
            <button
              type="button"
              className="text-[12px] text-text-secondary hover:text-text-primary"
              onClick={() => run(accountSignOut()).then(() => setOpen(false))}
            >
              Sign out
            </button>
          </div>

          {err && (
            <p className="text-[11px] m-0" style={{ color: 'var(--danger)' }}>
              {err}
            </p>
          )}
        </div>,
        document.body,
      )}
    </div>
  );
}
