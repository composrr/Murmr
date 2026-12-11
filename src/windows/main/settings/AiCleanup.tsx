import AiCleanupSection from '../pages/AiCleanupSection';
import CategoryHeader from './CategoryHeader';
import { useSettings } from './useSettings';

export default function AiCleanup() {
  const { settings, update } = useSettings();
  return (
    <div className="max-w-[720px]">
      <CategoryHeader id="ai" />
      {settings ? (
        <AiCleanupSection heading={false} settings={settings} update={update} />
      ) : (
        <p className="text-[13px] text-text-quaternary">Loading…</p>
      )}
    </div>
  );
}
