import { Menu, Search, Wand2, X } from 'lucide-react';

interface TopBarProps {
  title: string;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onOpenMobileMenu: () => void;
  onOpenAi: () => void;
}

export function TopBar({
  title,
  searchQuery,
  onSearchChange,
  onOpenMobileMenu,
  onOpenAi,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 sm:gap-8 border-b border-stone-200 bg-white/95 px-4 sm:px-6 lg:px-10 backdrop-blur-sm">
      {/* Zone 1: Mobile trigger + contextual title */}
      <div className="flex items-center gap-3 min-w-0 shrink-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation"
          className="lg:hidden inline-flex h-10 w-10 items-center justify-center rounded-lg text-stone-600 hover:bg-stone-100 hover:text-stone-900 transition-colors shrink-0"
        >
          <Menu className="h-5 w-5" />
        </button>
        <h1 className="font-display text-base sm:text-[17px] font-semibold tracking-tight text-stone-900 whitespace-nowrap truncate max-w-[140px] sm:max-w-[220px]">
          {title}
        </h1>
      </div>

      {/* Zone 2: Live search */}
      <div className="relative flex-1 max-w-xl">
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400"
          aria-hidden="true"
        />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search notes, lists, or IMDb ratings..."
          aria-label="Search notes"
          className="h-10 w-full rounded-lg border border-stone-200/80 bg-stone-100/80 pl-10 pr-9 text-sm text-stone-900 placeholder:text-stone-400 transition-colors focus:border-amber-500 focus:bg-white focus:outline-none"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-7 w-7 items-center justify-center rounded-md text-stone-400 hover:bg-stone-200/70 hover:text-stone-800 transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Zone 3: Single primary action */}
      <div className="shrink-0">
        <button
          type="button"
          onClick={onOpenAi}
          className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-amber-600 px-3.5 sm:px-4 text-sm font-medium text-white shadow-xs transition-colors hover:bg-amber-700 active:bg-amber-800 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-2"
        >
          <Wand2 className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">AI Assistant</span>
          <span className="sm:hidden">AI</span>
        </button>
      </div>
    </header>
  );
}
