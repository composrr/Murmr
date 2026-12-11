import { SettingsHeader } from '../pages/settings-ui';
import { CATEGORIES, type CategoryId } from './categories';

/// Page title + one-line blurb for a Settings category.
export default function CategoryHeader({ id }: { id: CategoryId }) {
  const c = CATEGORIES.find((x) => x.id === id);
  return <SettingsHeader title={c?.label ?? ''} subtitle={c?.blurb} />;
}
