import { useEffect, useRef, useState } from 'react';
import { accountStatus, feedbackDiagnosticsPreview, sendFeedback, type FeedbackKind } from '../../lib/ipc';
import './feedback.css';

// Look: https://claude.ai/artifact/UNSZnYp5ce1v4nmx3c6e5t (styles in feedback.css).

type Phase =
  | { kind: 'form'; error?: string }
  | { kind: 'sending' }
  | { kind: 'sent' }
  | { kind: 'queued' };

const PROMPTS: Record<FeedbackKind, [string, string]> = {
  bug: ['What went wrong?', 'What were you doing, and what happened instead?'],
  idea: ['What would make Murmr better?', 'Tell us your idea…'],
  other: ['What’s on your mind?', 'Anything you want to share…'],
};

const KINDS: [FeedbackKind, string][] = [
  ['bug', 'Bug'],
  ['idea', 'Idea'],
  ['other', 'Other'],
];

export default function FeedbackDialog({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [includeDiagnostics, setIncludeDiagnostics] = useState(true);
  const [preview, setPreview] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'form' });

  // What had focus before we opened (the sidebar button): it gets focus back.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const mainButtonRef = useRef<HTMLButtonElement>(null);
  const detailsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messageRef.current?.focus();
    return () => opener?.focus();
  }, [opener]);

  // The button you pressed gets disabled or replaced, so move focus along:
  // to the sheet while sending, then to Done or Try again.
  const failed = phase.kind === 'form' && !!phase.error;
  useEffect(() => {
    if (phase.kind === 'sending') sheetRef.current?.focus();
    else if (phase.kind !== 'form' || failed) mainButtonRef.current?.focus();
  }, [phase.kind, failed]);

  useEffect(() => {
    if (preview !== null) detailsRef.current?.scrollIntoView({ block: 'nearest' });
  }, [preview]);

  // Signed in: start with the account's email (they can still clear it).
  // The report is linked to the account on the server either way.
  useEffect(() => {
    accountStatus()
      .then((s) => {
        const e = s.profile?.email;
        if (e) setEmail((cur) => cur || e);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && phase.kind !== 'sending') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, phase.kind]);

  // Keep Tab inside the sheet.
  function trapTab(e: React.KeyboardEvent) {
    const sheet = sheetRef.current;
    if (e.key !== 'Tab' || !sheet) return;
    const items = [
      ...sheet.querySelectorAll<HTMLElement>('button:not(:disabled), input, textarea, pre[tabindex]'),
    ];
    if (!items.length) return e.preventDefault();
    const first = items[0];
    const last = items[items.length - 1];
    const at = document.activeElement;
    if (e.shiftKey ? at === first || at === sheet : at === last) {
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    }
  }

  async function togglePreview() {
    if (preview !== null) return setPreview(null);
    try {
      setPreview(JSON.stringify(await feedbackDiagnosticsPreview(), null, 2));
    } catch (e) {
      setPreview(`Couldn't read system info: ${e}`);
    }
  }

  async function submit() {
    setPhase({ kind: 'sending' });
    try {
      const r = await sendFeedback({
        kind,
        message,
        email: email.trim() || null,
        includeDiagnostics,
      });
      setPhase({ kind: r.status === 'sent' ? 'sent' : 'queued' });
    } catch (e) {
      setPhase({ kind: 'form', error: String(e) });
    }
  }

  const [label, placeholder] = PROMPTS[kind];
  const sending = phase.kind === 'sending';
  const sent = phase.kind === 'sent';

  return (
    <div
      className="fb-backdrop fixed inset-0 z-50 flex items-center justify-center"
      onMouseDown={(e) => e.target === e.currentTarget && !sending && onClose()}
    >
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="fb-title"
        aria-busy={sending}
        tabIndex={-1}
        onKeyDown={trapTab}
        className="fb-sheet fade-up text-[13px]"
      >
        {sent || phase.kind === 'queued' ? (
          <div className="flex flex-col items-center text-center gap-3 pt-6 px-2 pb-2">
            <span
              className="fb-badge"
              style={{ '--fb-tone': sent ? 'var(--good-rgb)' : 'var(--accent-rgb)' } as React.CSSProperties}
            >
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={sent ? 2.4 : 2}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {sent ? (
                  <path d="M5 12l5 5L19 7" />
                ) : (
                  <>
                    <circle cx="12" cy="12" r="9" />
                    <path d="M12 7v5l3 2" />
                  </>
                )}
              </svg>
            </span>
            <h2 id="fb-title" className="text-[18px] font-semibold tracking-[-0.3px]">
              {sent ? 'Thanks, it’s sent' : 'Saved, will send soon'}
            </h2>
            <p id="fb-result" className="max-w-[340px] leading-[1.5] text-text-secondary">
              {sent
                ? 'Jon reads every report. If you left an email, you may hear back.'
                : 'You look offline. Murmr kept your note and sends it on its own when you’re back online.'}
            </p>
            <button
              ref={mainButtonRef}
              type="button"
              aria-describedby="fb-result"
              className="fb-btn fb-btn-main mt-2 !px-[22px]"
              onClick={onClose}
            >
              Done
            </button>
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="fb-title" className="text-[18px] font-semibold tracking-[-0.3px]">
                  Send feedback
                </h2>
                <p className="mt-1 leading-[1.45] text-text-secondary">
                  Found a bug or have an idea? It goes straight to the person who builds Murmr.
                </p>
              </div>
              <button type="button" aria-label="Close" className="fb-close" onClick={onClose} disabled={sending}>
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>

            <div className="fb-body">
              {/* Real radios: arrow keys switch, Tab moves past the group. */}
              <div role="radiogroup" aria-label="Type" className="fb-seg">
                {KINDS.map(([k, name]) => (
                  <label key={k}>
                    <input
                      type="radio"
                      name="fb-kind"
                      className="sr-only"
                      checked={kind === k}
                      onChange={() => setKind(k)}
                    />
                    <span>{name}</span>
                  </label>
                ))}
              </div>

              <label className="flex flex-col gap-1.5 text-[12px] text-text-secondary">
                {label}
                <textarea
                  ref={messageRef}
                  value={message}
                  maxLength={5000}
                  placeholder={placeholder}
                  onChange={(e) => setMessage(e.target.value)}
                  className="fb-field"
                />
              </label>

              <label className="flex flex-col gap-1.5 text-[12px] text-text-secondary">
                Email for a reply (optional)
                <input
                  type="email"
                  value={email}
                  placeholder="you@example.com"
                  onChange={(e) => setEmail(e.target.value)}
                  className="fb-field"
                />
              </label>

              <div className="flex flex-col gap-2 rounded-[12px] border border-border-hairline bg-bg-row p-3">
                <div className="flex items-center gap-2.5">
                  <label className="relative flex flex-1 cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      className="fb-check"
                      checked={includeDiagnostics}
                      onChange={(e) => setIncludeDiagnostics(e.target.checked)}
                    />
                    <svg
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M5 12l5 5L19 7" />
                    </svg>
                    Include system info
                  </label>
                  <button
                    type="button"
                    className="rounded-[6px] p-1 text-[12px] text-accent"
                    aria-expanded={preview !== null}
                    onClick={togglePreview}
                  >
                    {preview === null ? 'What’s this?' : 'Hide'}
                  </button>
                </div>
                {preview !== null && (
                  <div ref={detailsRef} className="flex flex-col gap-2 pl-[30px] text-[12px] leading-[1.55] text-text-secondary">
                    <p>
                      App version, system, graphics card and speech engine, and the last part of the speed log.{' '}
                      <span className="text-text-primary">
                        Never what you dictated, your history or your AI key.
                      </span>{' '}
                      Exactly this:
                    </p>
                    <pre
                      tabIndex={0}
                      aria-label="System info that will be sent"
                      className="max-h-[140px] overflow-auto whitespace-pre-wrap rounded-[8px] bg-bg-control p-2 text-[11px]"
                    >
                      {preview}
                    </pre>
                  </div>
                )}
              </div>

              <p className="text-[11.5px] leading-[1.45] text-text-tertiary">
                Reports go privately to the person who builds Murmr. Nothing you send is made public.
              </p>
            </div>

            {phase.kind === 'form' && phase.error && (
              <p
                role="alert"
                className="rounded-[12px] border border-danger/30 bg-danger/10 px-3 py-2.5 text-[12.5px] leading-[1.45]"
              >
                <span className="fb-error-lead">Couldn’t send that:</span> {phase.error} Your message is
                still here.
              </p>
            )}

            <div className="flex items-center justify-end gap-2">
              <button type="button" className="fb-btn" onClick={onClose} disabled={sending}>
                Cancel
              </button>
              <button
                ref={mainButtonRef}
                type="button"
                className="fb-btn fb-btn-main"
                onClick={submit}
                disabled={sending || !message.trim()}
              >
                {sending ? 'Sending…' : failed ? 'Try again' : 'Send'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
