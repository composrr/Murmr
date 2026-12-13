/// The Settings section: its categories (in sidebar order) and the search
/// index that maps every setting row to the category it lives in.
///
/// Adding a setting? Add its row name to SEARCH_INDEX below so search finds
/// it. `name` must match the <Row name="…"> text exactly: search jumps to
/// the row by the id that `settingId(name)` gives it.

import type { ComponentType, SVGProps } from 'react';
import { isMac } from '../../../lib/ipc';

export type CategoryId =
  | 'account'
  | 'general'
  | 'hotkeys'
  | 'microphone'
  | 'overlay'
  | 'text'
  | 'ai'
  | 'engine'
  | 'privacy'
  | 'permissions'
  | 'advanced'
  | 'about';

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

export interface Category {
  id: CategoryId;
  label: string;
  /** One line under the page title. */
  blurb: string;
  Icon: Icon;
  /** Shown only on macOS. */
  macOnly?: boolean;
  /** Reserved slot, not shown yet. */
  hidden?: boolean;
}

export const ICON_PROPS: SVGProps<SVGSVGElement> = {
  width: 15,
  height: 15,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.7,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};

const svg = (children: React.ReactNode): Icon =>
  function CategoryIcon(p) {
    return (
      <svg {...ICON_PROPS} {...p}>
        {children}
      </svg>
    );
  };

const AccountIcon = svg(
  <>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21a8 8 0 0 1 16 0" />
  </>,
);
const GeneralIcon = svg(
  <>
    <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
    <circle cx="16" cy="7" r="2" />
    <circle cx="10" cy="17" r="2" />
  </>,
);
const HotkeysIcon = svg(
  <>
    <rect x="3" y="6" width="18" height="12" rx="2" />
    <path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10" />
  </>,
);
const MicIcon = svg(
  <>
    <rect x="9" y="3" width="6" height="12" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v4" />
  </>,
);
const OverlayIcon = svg(
  <>
    <path d="M11 5L6 9H2v6h4l5 4z" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />
  </>,
);
const TextIcon = svg(<path d="M4 7V5h16v2M9 19h6M12 5v14" />);
const AiIcon = svg(
  <>
    <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
    <path d="M19 17l.7 1.8 1.8.7-1.8.7L19 22l-.7-1.8-1.8-.7 1.8-.7z" />
  </>,
);
const EngineIcon = svg(
  <>
    <rect x="6" y="6" width="12" height="12" rx="2" />
    <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" />
  </>,
);
const PrivacyIcon = svg(
  <>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </>,
);
const PermissionsIcon = svg(
  <>
    <path d="M12 3l7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" />
    <path d="M9.5 12l1.8 1.8L15 10" />
  </>,
);
const AdvancedIcon = svg(
  <>
    <polyline points="16 18 22 12 16 6" />
    <polyline points="8 6 2 12 8 18" />
  </>,
);
const AboutIcon = svg(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 8h.01" />
  </>,
);

export const CATEGORIES: Category[] = [
  {
    id: 'account',
    label: 'Account',
    blurb: 'Share your dictionary, insights and settings between your computers.',
    Icon: AccountIcon,
  },
  { id: 'general', label: 'General', blurb: 'Your name, the look, and when Murmr runs.', Icon: GeneralIcon },
  { id: 'hotkeys', label: 'Hotkeys', blurb: 'The keys that start, cancel, and redo dictation.', Icon: HotkeysIcon },
  { id: 'microphone', label: 'Microphone', blurb: 'Pick the input device and test the mic.', Icon: MicIcon },
  { id: 'overlay', label: 'Overlay & sounds', blurb: 'What you see and hear while Murmr listens.', Icon: OverlayIcon },
  { id: 'text', label: 'Text & formatting', blurb: 'How your words are cleaned up before they are typed.', Icon: TextIcon },
  { id: 'ai', label: 'AI cleanup', blurb: 'Optional polish by Claude, with your own API key.', Icon: AiIcon },
  { id: 'engine', label: 'Speech engine', blurb: 'The speech model and the hardware it runs on.', Icon: EngineIcon },
  { id: 'privacy', label: 'Privacy & history', blurb: 'What Murmr keeps, and for how long.', Icon: PrivacyIcon },
  { id: 'permissions', label: 'Permissions', blurb: 'The macOS permissions Murmr needs.', Icon: PermissionsIcon, macOnly: true },
  { id: 'advanced', label: 'Advanced', blurb: 'Typing method, logs, files, and reset.', Icon: AdvancedIcon },
  { id: 'about', label: 'About', blurb: 'Version, updates, and what’s new.', Icon: AboutIcon },
];

/** Categories shown on this platform, in sidebar order. */
export function visibleCategories(): Category[] {
  const mac = isMac();
  return CATEGORIES.filter((c) => !c.hidden && (!c.macOnly || mac));
}

export function findCategory(id: string | undefined): Category | undefined {
  return visibleCategories().find((c) => c.id === id);
}

export const DEFAULT_CATEGORY: CategoryId = 'general';

/** DOM id of a setting row, used by search to scroll to it. */
export function settingId(name: string): string {
  return (
    'setting-' +
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
  );
}

export interface SearchEntry {
  /** Row name, exactly as shown. */
  name: string;
  category: CategoryId;
  /** Extra words people might type. */
  keywords?: string;
}

export const SEARCH_INDEX: SearchEntry[] = [
  // Account
  { name: 'Sign in with Google', category: 'account', keywords: 'account login log in google sync' },
  { name: 'Sync', category: 'account', keywords: 'sync now devices computers mac pc account' },
  { name: 'Past dictations', category: 'account', keywords: 'sync history text transcriptions share' },
  { name: 'What syncs', category: 'account', keywords: 'sync dictionary insights streak settings' },
  // General
  { name: 'Display name', category: 'general', keywords: 'name greeting welcome' },
  { name: 'Appearance', category: 'general', keywords: 'theme dark light mode colour color' },
  { name: 'Launch at login', category: 'general', keywords: 'startup start boot autostart' },
  { name: 'Pause Murmr in fullscreen apps', category: 'general', keywords: 'games game fullscreen presentation video' },
  { name: 'Milestone notifications', category: 'general', keywords: 'notification alert streak' },
  // Hotkeys
  { name: 'Recording shortcut', category: 'hotkeys', keywords: 'hotkey key dictation push to talk start' },
  { name: 'Re-paste shortcut', category: 'hotkeys', keywords: 'repeat paste again hotkey' },
  { name: 'Edit last shortcut', category: 'hotkeys', keywords: 'fix correct hotkey' },
  { name: 'Command shortcut', category: 'hotkeys', keywords: 'command mode rewrite voice hotkey' },
  { name: 'Cancel key', category: 'hotkeys', keywords: 'escape stop discard hotkey' },
  { name: 'Tap-vs-hold threshold', category: 'hotkeys', keywords: 'hold tap push to talk delay' },
  // Microphone
  { name: 'Input device', category: 'microphone', keywords: 'mic microphone interface' },
  { name: 'Turn music down while you talk', category: 'microphone', keywords: 'duck ducking system audio volume lower quiet mute silent spotify percent' },
  { name: 'Test the mic', category: 'microphone', keywords: 'mic test try record' },
  // Overlay & sounds
  { name: 'Show waveform', category: 'overlay', keywords: 'hud overlay pill bars level' },
  { name: 'Show timer', category: 'overlay', keywords: 'hud overlay pill clock seconds' },
  { name: 'Position', category: 'overlay', keywords: 'hud overlay pill where place screen' },
  { name: 'Live preview', category: 'overlay', keywords: 'hud text while speaking realtime' },
  { name: 'Start sound', category: 'overlay', keywords: 'sound click chime audio' },
  { name: 'Stop sound', category: 'overlay', keywords: 'sound chime complete audio' },
  { name: 'Error beep', category: 'overlay', keywords: 'sound beep fail audio' },
  { name: 'Sound volume', category: 'overlay', keywords: 'sound loud quiet chime' },
  { name: 'Custom sound files', category: 'overlay', keywords: 'sound wav folder' },
  // Text & formatting
  { name: 'Auto-capitalize', category: 'text', keywords: 'capital letters case' },
  { name: 'Auto-period', category: 'text', keywords: 'full stop punctuation' },
  { name: 'Strip filler words', category: 'text', keywords: 'um uh filler' },
  { name: 'Filler word list', category: 'text', keywords: 'um uh filler' },
  { name: 'Auto numbered lists', category: 'text', keywords: 'list numbers' },
  { name: 'Auto bulleted lists', category: 'text', keywords: 'list bullets' },
  { name: 'Smart lists', category: 'text', keywords: 'list automatic' },
  { name: 'Smart spacing', category: 'text', keywords: 'space spaces' },
  { name: 'Literal mode', category: 'text', keywords: 'exact raw verbatim' },
  { name: 'Fuzzy-correct names', category: 'text', keywords: 'dictionary spelling names' },
  { name: 'Voice commands', category: 'text', keywords: 'period comma question mark new line paragraph punctuation' },
  { name: 'Code symbols', category: 'text', keywords: 'colon paren backtick programming' },
  // AI cleanup
  { name: 'AI cleanup', category: 'ai', keywords: 'claude haiku polish grammar llm' },
  { name: 'Anthropic API key', category: 'ai', keywords: 'claude key token' },
  // Speech engine
  { name: 'Engine status', category: 'engine', keywords: 'ready loading status listening' },
  { name: 'Model', category: 'engine', keywords: 'whisper speech model download large turbo' },
  { name: 'Accuracy', category: 'engine', keywords: 'fast accurate beam' },
  { name: 'Skip silence', category: 'engine', keywords: 'vad pauses silence' },
  { name: 'Compute backend', category: 'engine', keywords: 'gpu cpu vulkan metal cuda' },
  { name: 'Use GPU', category: 'engine', keywords: 'graphics gpu cpu vulkan metal' },
  // Privacy & history
  { name: 'Streamer mode', category: 'privacy', keywords: 'stream obs broadcast hide capture' },
  { name: 'Mute chimes while streaming', category: 'privacy', keywords: 'stream sound quiet' },
  { name: 'Keep transcriptions for', category: 'privacy', keywords: 'retention history delete days' },
  { name: 'Export all to file', category: 'privacy', keywords: 'export history txt' },
  { name: 'Clear last 24 hours', category: 'privacy', keywords: 'delete history' },
  { name: 'Clear all transcriptions', category: 'privacy', keywords: 'delete history wipe' },
  // Permissions (macOS)
  { name: 'Microphone permission', category: 'permissions', keywords: 'mic access privacy macos' },
  { name: 'Input Monitoring', category: 'permissions', keywords: 'keyboard hotkey access macos' },
  { name: 'Accessibility', category: 'permissions', keywords: 'typing paste access macos' },
  // Advanced
  { name: 'Injection mode', category: 'advanced', keywords: 'typing paste clipboard keystroke' },
  { name: 'Log level', category: 'advanced', keywords: 'logging debug' },
  { name: 'Open log file', category: 'advanced', keywords: 'logging debug' },
  { name: 'Open transcribe perf log', category: 'advanced', keywords: 'performance speed log' },
  { name: 'App data folder', category: 'advanced', keywords: 'files folder data' },
  { name: 'Database', category: 'advanced', keywords: 'files path' },
  { name: 'Settings', category: 'advanced', keywords: 'settings.json file path' },
  { name: 'Re-run first-run wizard', category: 'advanced', keywords: 'onboarding setup welcome' },
  { name: 'Reset Murmr to defaults', category: 'advanced', keywords: 'reset defaults' },
  { name: 'Status & diagnostics', category: 'advanced', keywords: 'diagnostics test status' },
  // About
  { name: 'Version', category: 'about', keywords: 'version build' },
  { name: 'Check for updates', category: 'about', keywords: 'update upgrade new version' },
  { name: 'Release notes', category: 'about', keywords: 'whats new changelog changes' },
];

/** Entries matching `query` on this platform, best first. */
export function searchSettings(query: string): Array<SearchEntry & { categoryLabel: string }> {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const shown = new Map(visibleCategories().map((c) => [c.id, c.label]));
  const hits: Array<SearchEntry & { categoryLabel: string; score: number }> = [];
  for (const e of SEARCH_INDEX) {
    const label = shown.get(e.category);
    if (!label) continue;
    const name = e.name.toLowerCase();
    const hay = `${name} ${label.toLowerCase()} ${e.keywords ?? ''}`;
    if (!words.every((w) => hay.includes(w))) continue;
    const score = name.startsWith(words[0]) ? 0 : name.includes(words[0]) ? 1 : 2;
    hits.push({ ...e, categoryLabel: label, score });
  }
  return hits.sort((a, b) => a.score - b.score).map(({ score: _s, ...rest }) => rest);
}
