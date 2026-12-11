import { useDictationStatus } from '../../../hooks/useDictationStatus';
import type { CatalogModel, EngineStatus } from '../../../lib/ipc';
import { settingId } from './categories';

/// Live engine state: ready / listening / writing, plus model + GPU/CPU.
/// Lived at the bottom of the sidebar until the Settings section moved it here.
export default function EngineStatusCard({
  engine,
  catalog,
}: {
  engine: EngineStatus | null;
  catalog: CatalogModel[];
}) {
  const { status } = useDictationStatus();
  if (!engine) return null;

  const busy =
    status.kind === 'recording' || status.kind === 'command-recording'
      ? { label: 'Listening', color: 'var(--danger)' }
      : status.kind === 'transcribing' || status.kind === 'command-thinking'
        ? { label: 'Writing it out', color: 'var(--accent)' }
        : null;
  const state = engine.loading
    ? { label: 'Loading model', color: 'var(--accent)' }
    : engine.last_error
      ? { label: 'Needs attention', color: 'var(--danger)' }
      : busy ?? { label: 'Ready', color: 'rgb(var(--good-rgb))' };

  const model =
    catalog.find((m) => m.file === engine.model_name)?.label ??
    engine.model_name.replace(/^ggml-/, '').replace(/\.bin$/, '');
  const backend =
    engine.backend.kind === 'CPU'
      ? 'CPU'
      : engine.backend.device
        ? `GPU · ${engine.backend.device}`
        : 'GPU';

  return (
    <div
      id={settingId('Engine status')}
      className="glass flex items-center gap-3 px-5 py-4"
    >
      <span
        aria-hidden="true"
        className="w-[8px] h-[8px] rounded-full flex-shrink-0"
        style={{ background: state.color, boxShadow: `0 0 8px ${state.color}` }}
      />
      <div className="min-w-0">
        <div className="text-[13.5px] font-medium text-text-primary">{state.label}</div>
        <div className="text-[12px] text-text-tertiary mt-[2px] truncate">
          {model} · {backend}
        </div>
      </div>
    </div>
  );
}
