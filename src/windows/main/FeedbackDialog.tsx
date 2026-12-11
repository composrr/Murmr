import { useEffect, useState } from 'react';
import { accountStatus, feedbackDiagnosticsPreview, sendFeedback, type FeedbackKind } from '../../lib/ipc';

// PLACEHOLDER UI. Works end to end (sends, queues offline, shows errors), but
// the final look waits for Jon's approval of the design canvas:
// https://claude.ai/artifact/UNSZnYp5ce1v4nmx3c6e5t
// Only this file's markup/styling should change when the design lands.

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

export default function FeedbackDialog({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [includeDiagnostics, setIncludeDiagnostics] = useState(true);
  const [preview, setPreview] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: 'form' });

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: 'rgba(0,0,0,0.5)' }}
      onMouseDown={(e) => e.target === e.currentTarget && phase.kind !== 'sending' && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Send feedback"
        className="w-[480px] max-w-[92vw] rounded-[16px] p-6 flex flex-col gap-4 text-[13px]"
        style={{ background: 'var(--bg-popover)', border: '1px solid var(--border-control)' }}
      >
        {phase.kind === 'sent' || phase.kind === 'queued' ? (
          <>
            <h2 className="text-[17px] font-semibold">
              {phase.kind === 'sent' ? 'Thanks, it’s sent' : 'Saved, will send soon'}
            </h2>
            <p className="text-text-secondary">
              {phase.kind === 'sent'
                ? 'Jon reads every report. If you left an email, you may hear back.'
                : 'You look offline. Murmr kept your note and sends it on its own when you’re back online.'}
            </p>
            <div className="flex justify-end">
              <button className="h-9 px-4 rounded-[10px] bg-text-primary text-bg-window font-medium" onClick={onClose}>
                Done
              </button>
            </div>
          </>
        ) : (
          <>
            <div>
              <h2 className="text-[17px] font-semibold">Send feedback</h2>
              <p className="text-text-secondary mt-1">
                Found a bug or have an idea? It goes straight to the person who builds Murmr.
              </p>
            </div>

            <fieldset className="flex gap-4">
              <legend className="sr-only">Type</legend>
              {(['bug', 'idea', 'other'] as FeedbackKind[]).map((k) => (
                <label key={k} className="flex items-center gap-2 cursor-pointer">
                  <input type="radio" name="fb-kind" checked={kind === k} onChange={() => setKind(k)} />
                  {k === 'bug' ? 'Bug' : k === 'idea' ? 'Idea' : 'Other'}
                </label>
              ))}
            </fieldset>

            <label className="flex flex-col gap-1 text-text-secondary">
              {label}
              <textarea
                rows={5}
                value={message}
                maxLength={5000}
                placeholder={placeholder}
                onChange={(e) => setMessage(e.target.value)}
                className="resize-none rounded-[10px] p-3 text-text-primary"
                style={{ background: 'var(--bg-control)', border: '1px solid var(--border-control)' }}
                autoFocus
              />
            </label>

            <label className="flex flex-col gap-1 text-text-secondary">
              Email for a reply (optional)
              <input
                type="email"
                value={email}
                placeholder="you@example.com"
                onChange={(e) => setEmail(e.target.value)}
                className="h-9 rounded-[10px] px-3 text-text-primary"
                style={{ background: 'var(--bg-control)', border: '1px solid var(--border-control)' }}
              />
            </label>

            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-2 flex-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeDiagnostics}
                    onChange={(e) => setIncludeDiagnostics(e.target.checked)}
                  />
                  Include system info
                </label>
                <button type="button" className="text-[12px]" style={{ color: 'var(--accent)' }} onClick={togglePreview}>
                  {preview === null ? 'What’s this?' : 'Hide'}
                </button>
              </div>
              {preview !== null && (
                <div className="text-[12px] text-text-secondary flex flex-col gap-2">
                  <p>
                    App version, system, graphics card and speech engine, and the last part of the speed log.
                    Never what you dictated, your history or your AI key. Exactly this:
                  </p>
                  <pre
                    className="max-h-[160px] overflow-auto rounded-[8px] p-2 text-[11px] whitespace-pre-wrap"
                    style={{ background: 'var(--bg-control)' }}
                  >
                    {preview}
                  </pre>
                </div>
              )}
            </div>

            <p className="text-[11.5px] text-text-tertiary">
              Reports go privately to the person who builds Murmr. Nothing you send is made public.
            </p>

            {phase.kind === 'form' && phase.error && (
              <p role="alert" className="text-[12.5px]" style={{ color: 'var(--danger)' }}>
                Couldn’t send that: {phase.error} Your message is still here.
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button
                className="h-9 px-4 rounded-[10px]"
                style={{ background: 'var(--bg-control)', border: '1px solid var(--border-control)' }}
                onClick={onClose}
                disabled={phase.kind === 'sending'}
              >
                Cancel
              </button>
              <button
                className="h-9 px-4 rounded-[10px] bg-text-primary text-bg-window font-medium disabled:opacity-50"
                onClick={submit}
                disabled={phase.kind === 'sending' || !message.trim()}
              >
                {phase.kind === 'sending' ? 'Sending…' : phase.kind === 'form' && phase.error ? 'Try again' : 'Send'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
