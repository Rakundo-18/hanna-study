/** 学習外の画面の下部タブ（screen-design.md「ナビゲーション」）。学習中は出さない（C-904） */
export type TabName = 'home' | 'stats' | 'settings';

export function TabBar({ current, onSelect }: { readonly current: TabName; readonly onSelect: (tab: TabName) => void }) {
  const tabs: ReadonlyArray<{ readonly name: TabName; readonly label: string }> = [
    { name: 'home', label: 'ホーム' },
    { name: 'stats', label: '統計' },
    { name: 'settings', label: '設定' },
  ];
  return (
    <nav className="safe-px safe-pb sticky bottom-0 border-t border-rule bg-paper pt-2" aria-label="画面の切り替え">
      <ul className="mx-auto flex max-w-xl gap-2">
        {tabs.map((tab) => (
          <li key={tab.name} className="flex-1">
            <button
              type="button"
              data-testid={`tab-${tab.name}`}
              aria-current={current === tab.name ? 'page' : undefined}
              className={`min-h-12 w-full rounded-lg text-base ${current === tab.name ? 'bg-accent-soft font-bold text-ink' : 'text-ink-muted active:bg-surface'}`}
              onClick={() => onSelect(tab.name)}
            >
              {tab.label}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
