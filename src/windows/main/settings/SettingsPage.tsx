import { useEffect, type ComponentType } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import Hotkeys from '../pages/Hotkeys';
import Microphone from '../pages/Microphone';
import Permissions from '../pages/Permissions';
import About from './About';
import Advanced from './Advanced';
import AiCleanup from './AiCleanup';
import { DEFAULT_CATEGORY, findCategory, type CategoryId } from './categories';
import General from './General';
import OverlaySounds from './OverlaySounds';
import Privacy from './Privacy';
import SpeechEngine from './SpeechEngine';
import TextFormatting from './TextFormatting';

const PAGES: Partial<Record<CategoryId, ComponentType>> = {
  // account: added when Google sign-in + sync lands (see categories.tsx).
  general: General,
  hotkeys: Hotkeys,
  microphone: Microphone,
  overlay: OverlaySounds,
  text: TextFormatting,
  ai: AiCleanup,
  engine: SpeechEngine,
  privacy: Privacy,
  permissions: Permissions,
  advanced: Advanced,
  about: About,
};

/// /settings/:category. Unknown or hidden categories fall back to General.
export default function SettingsPage() {
  const { category } = useParams();
  const c = findCategory(category);
  const Page = c ? PAGES[c.id] : undefined;
  useFocusSetting();
  if (!c || !Page) return <Navigate to={`/settings/${DEFAULT_CATEGORY}`} replace />;
  return <Page key={c.id} />;
}

/// `?focus=<row id>` (set by Settings search): scroll to that row, flash it,
/// and move keyboard focus to its control. Rows can appear a moment late
/// (pages load settings first), so look for it for up to two seconds.
function useFocusSetting() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const target = new URLSearchParams(search).get('focus');

  useEffect(() => {
    if (!target) return;
    let tries = 0;
    let flashTimer: number | undefined;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const poll = window.setInterval(() => {
      const el = document.getElementById(target);
      if (!el && ++tries < 40) return;
      window.clearInterval(poll);
      // Drop the param so picking the same result again works.
      navigate(pathname, { replace: true });
      if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
      el.classList.remove('setting-flash');
      void el.offsetWidth; // restart the animation
      el.classList.add('setting-flash');
      flashTimer = window.setTimeout(() => el.classList.remove('setting-flash'), 2000);
      const control = el.querySelector<HTMLElement>(
        'input:not([disabled]), select:not([disabled]), button:not([disabled]), [role="switch"]',
      );
      if (control) control.focus({ preventScroll: true });
      else {
        el.tabIndex = -1;
        el.focus({ preventScroll: true });
      }
    }, 50);
    return () => {
      window.clearInterval(poll);
      // Leave the flash running across the param-clearing re-render.
      void flashTimer;
    };
  }, [target, pathname, navigate]);
}
