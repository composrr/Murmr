import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import AccountCorner from './account/AccountCorner';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type KeyboardEvent,
  type SVGProps,
} from 'react';
import {
  ICON_PROPS,
  searchSettings,
  settingId,
  visibleCategories,
} from './settings/categories';

/// The sidebar has two modes:
///  - main: Home / Insights / Dictionary, then at the bottom-left Send
///    feedback, Settings, the version number, and the account line last;
///  - settings: every Settings category (plus search), with a Back button.
/// Settings "takes over" the sidebar rather than adding a second column, so
/// the content keeps its full width at the 880 px minimum window size.

interface NavItem {
  to: string;
  label: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
}

const HomeIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...ICON_PROPS} {...p}>
    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    <polyline points="9 22 9 12 15 12 15 22" />
  </svg>
);
const InsightsIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...ICON_PROPS} {...p}>
    <line x1="6" y1="20" x2="6" y2="10" />
    <line x1="12" y1="20" x2="12" y2="4" />
    <line x1="18" y1="20" x2="18" y2="14" />
  </svg>
);
const DictionaryIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...ICON_PROPS} {...p}>
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
  </svg>
);
const SettingsIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...ICON_PROPS} {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
);
const SearchIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...ICON_PROPS} width={13} height={13} strokeWidth={2} {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.5-3.5" />
  </svg>
);

const FeedbackIcon = (p: SVGProps<SVGSVGElement>) => (
  <svg {...ICON_PROPS} {...p}>
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
  </svg>
);

const MAIN: NavItem[] = [
  { to: '/', label: 'Home', Icon: HomeIcon },
  { to: '/insights', label: 'Insights', Icon: InsightsIcon },
  { to: '/dictionary', label: 'Dictionary', Icon: DictionaryIcon },
];

// Where Back returns to: the last main page you were on.
let lastMainPath = '/';
// Set by Back so the main nav can put keyboard focus on the Settings button.
let returningFromSettings = false;

export default function Sidebar({ version }: { version: string }) {
  const { pathname } = useLocation();
  const inSettings = pathname.startsWith('/settings');

  useEffect(() => {
    if (!inSettings) lastMainPath = pathname;
  }, [pathname, inSettings]);

  return (
    <aside
      className="relative w-[224px] flex-shrink-0 flex flex-col px-3 pt-5 pb-4 border-r border-border-hairline"
      style={{
        background: 'var(--bg-chrome)',
        backdropFilter: 'blur(40px) saturate(150%)',
        WebkitBackdropFilter: 'blur(40px) saturate(150%)',
      }}
    >
      {inSettings ? <SettingsNav /> : <MainNav />}

      <div className="flex-shrink-0 flex flex-col gap-[2px] pt-3">
        {/* Shown in both modes. Also in the tray menu (Rust side). */}
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event('murmr:open-feedback'))}
          className="flex items-center gap-[10px] h-[34px] px-3 rounded-[10px] text-[13px] text-text-secondary hover:text-text-primary hover:bg-bg-row transition-colors duration-150 text-left"
        >
          <FeedbackIcon />
          <span>Send feedback</span>
        </button>
        {!inSettings && <SettingsButton />}
        <div className="px-3 pt-2 text-[11px] text-text-tertiary num">Murmr v{version}</div>
        {/* Account line + popover, always the very bottom item. Settings mode
            has the Account page instead. */}
        {!inSettings && (
          <div className="mt-2 pt-2 border-t border-border-hairline">
            <AccountCorner />
          </div>
        )}
      </div>
    </aside>
  );
}

function MainNav() {
  return (
    <nav aria-label="Main" className="flex-1 min-h-0 flex flex-col gap-[2px] sidebar-from-left">
      <div className="flex items-center gap-[10px] px-3 pb-5">
        <BrandMark />
        <span className="text-[15px] font-semibold tracking-[-0.3px] text-text-primary">Murmr</span>
      </div>
      {MAIN.map((item) => (
        <NavItemLink key={item.to} item={item} />
      ))}
    </nav>
  );
}

function SettingsButton() {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (returningFromSettings) {
      returningFromSettings = false;
      if (document.activeElement === document.body) ref.current?.focus();
    }
  }, []);
  return (
    <NavLink
      ref={ref}
      to="/settings"
      className="relative flex items-center gap-[10px] h-[34px] px-3 rounded-[10px] text-[13px] text-text-secondary hover:text-text-primary hover:bg-bg-row transition-colors duration-150"
      aria-keyshortcuts="Control+Comma Meta+Comma"
    >
      <SettingsIcon />
      <span>Settings</span>
    </NavLink>
  );
}

function SettingsNav() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [query, setQuery] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const resultsId = useId();
  const categories = visibleCategories();
  const results = query.trim() ? searchSettings(query) : null;

  // Arriving from the Settings button (which just unmounted, leaving focus
  // on <body>): keyboard focus lands on the open category, so Tab / arrows
  // continue from there. Waits for the /settings -> /settings/general hop.
  const pendingFocus = useRef(false);
  useLayoutEffect(() => {
    // After commit, so the unmounted button has already dropped focus.
    pendingFocus.current = document.activeElement === document.body;
  }, []);
  useEffect(() => {
    if (!pendingFocus.current) return;
    const current = listRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (current && document.activeElement === document.body) {
      current.focus();
      pendingFocus.current = false;
    }
  }, [pathname]);

  const back = () => {
    returningFromSettings = true;
    navigate(lastMainPath);
  };

  const openResult = (category: string, name: string) => {
    setQuery('');
    navigate(`/settings/${category}?focus=${settingId(name)}`);
  };

  // Up/Down arrows move between the items in the list.
  const onListKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = Array.from(listRef.current?.querySelectorAll<HTMLElement>('a, button') ?? []);
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (i === -1) return;
    e.preventDefault();
    if (e.key === 'ArrowUp' && i === 0 && results) {
      searchRef.current?.focus();
      return;
    }
    const next = items[Math.min(items.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))];
    next?.focus();
  };

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape' && query) {
      e.preventDefault();
      setQuery('');
    } else if (e.key === 'Enter' && results?.[0]) {
      e.preventDefault();
      openResult(results[0].category, results[0].name);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      listRef.current?.querySelector<HTMLElement>('a, button')?.focus();
    }
  };

  return (
    <nav aria-label="Settings" className="flex-1 min-h-0 flex flex-col sidebar-from-right">
      <div className="flex items-center gap-[8px] px-1 pb-3 -mt-1">
        <button
          type="button"
          onClick={back}
          aria-label="Back"
          title="Back"
          className="w-[30px] h-[30px] flex-shrink-0 rounded-[9px] grid place-items-center text-text-secondary hover:text-text-primary border border-border-control bg-bg-control hover:border-border-strong transition-colors"
        >
          <svg {...ICON_PROPS} width={14} height={14} strokeWidth={2}>
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
        <h2 className="m-0 text-[15px] font-semibold tracking-[-0.3px] text-text-primary">Settings</h2>
      </div>

      <label className="flex items-center gap-2 h-[32px] mb-[10px] px-[10px] rounded-[10px] border border-border-control bg-bg-control text-text-tertiary focus-within:border-accent/70 focus-within:shadow-[0_0_0_3px_rgb(var(--accent-rgb)/0.18)] transition-[border-color,box-shadow]">
        <SearchIcon />
        <input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onSearchKey}
          placeholder="Search settings"
          aria-label="Search settings"
          aria-controls={resultsId}
          className="flex-1 min-w-0 bg-transparent border-0 outline-none focus-visible:!outline-none text-[12.5px] text-text-primary placeholder:text-text-tertiary"
        />
      </label>

      <div
        ref={listRef}
        id={resultsId}
        onKeyDown={onListKey}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain -mx-1 px-1 flex flex-col gap-[2px]"
      >
        {results === null ? (
          categories.map((c) => (
            <NavItemLink
              key={c.id}
              compact
              item={{ to: `/settings/${c.id}`, label: c.label, Icon: c.Icon }}
            />
          ))
        ) : (
          <>
            <div className="eyebrow px-3 pt-1 pb-[6px] !text-[10.5px]" aria-live="polite">
              {results.length === 0
                ? 'No matches'
                : `${results.length} ${results.length === 1 ? 'result' : 'results'}`}
            </div>
            {results.map((r) => {
              const here = pathname === `/settings/${r.category}`;
              return (
                <button
                  key={`${r.category}:${r.name}`}
                  type="button"
                  onClick={() => openResult(r.category, r.name)}
                  className={
                    'flex flex-col items-start gap-[1px] px-3 py-[7px] rounded-[10px] text-left transition-colors duration-150 ' +
                    'text-text-secondary hover:text-text-primary hover:bg-bg-row focus-visible:text-text-primary'
                  }
                >
                  <span className="text-[13px] leading-[1.35]">{r.name}</span>
                  <span className="text-[11.5px] text-text-tertiary">
                    {r.categoryLabel}
                    {here ? ' · this page' : ''}
                  </span>
                </button>
              );
            })}
            {results.length === 0 && (
              <p className="px-3 pt-1 text-[11.5px] leading-[1.5] text-text-tertiary m-0">
                Try a different word, like “sound”, “key” or “GPU”.
              </p>
            )}
          </>
        )}
      </div>
    </nav>
  );
}

/// Small waveform glyph in a glass tile, with the accent as the one pop.
function BrandMark() {
  return (
    <span
      className="w-[26px] h-[26px] rounded-[8px] flex items-center justify-center"
      style={{
        background: 'var(--glass-bg-strong)',
        border: '1px solid var(--border-control)',
        boxShadow: 'var(--glass-highlight)',
      }}
      aria-hidden="true"
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" strokeLinecap="round" strokeWidth="2.4">
        <line x1="5" y1="10" x2="5" y2="14" stroke="var(--text-secondary)" />
        <line x1="9.5" y1="6" x2="9.5" y2="18" stroke="var(--text-primary)" />
        <line x1="14" y1="8" x2="14" y2="16" stroke="var(--accent)" />
        <line x1="18.5" y1="10.5" x2="18.5" y2="13.5" stroke="var(--text-secondary)" />
      </svg>
    </span>
  );
}

function NavItemLink({ item, compact = false }: { item: NavItem; compact?: boolean }) {
  return (
    <NavLink
      to={item.to}
      end={item.to === '/'}
      className={({ isActive }) =>
        'relative flex-shrink-0 flex items-center gap-[10px] px-3 rounded-[10px] text-[13px] transition-colors duration-150 ' +
        (compact ? 'h-[32px] ' : 'h-[34px] ') +
        (isActive
          ? 'text-text-primary font-medium'
          : 'text-text-secondary hover:text-text-primary hover:bg-bg-row')
      }
      style={({ isActive }) =>
        isActive
          ? {
              background: 'var(--nav-active)',
              boxShadow: 'var(--glass-highlight), 0 0 0 1px var(--glass-border)',
            }
          : undefined
      }
    >
      <item.Icon />
      <span>{item.label}</span>
    </NavLink>
  );
}
