import { useState } from 'react';
import {
  Archive,
  CheckSquare,
  Download,
  FileText,
  Film,
  LogOut,
  Plus,
  StickyNote,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import type { UserProfile, WorkspaceView } from '../types/notes';
import { PWAInstallButton } from './PWAInstallButton';

interface SidebarProps {
  activeView: WorkspaceView;
  activeLabel: string | null;
  labels: string[];
  counts: {
    notes: number;
    watchListItems: number;
    checklists: number;
    summaries: number;
    archive: number;
  };
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectView: (view: WorkspaceView, label?: string) => void;
  onAddLabel: (label: string) => void;
  onOpenImport: () => void;
  onExportNotes: () => void;
  hasNotes: boolean;
  userProfile: UserProfile;
  onSignOut: () => void;
}

export function Sidebar({
  activeView,
  activeLabel,
  labels,
  counts,
  mobileOpen,
  onCloseMobile,
  onSelectView,
  onAddLabel,
  onOpenImport,
  onExportNotes,
  hasNotes,
  userProfile,
  onSignOut,
}: SidebarProps) {
  const [addingLabel, setAddingLabel] = useState(false);
  const [draftLabel, setDraftLabel] = useState('');

  const navItems: Array<{
    id: WorkspaceView;
    label: string;
    icon: typeof StickyNote;
    count: number;
  }> = [
    { id: 'notes', label: 'Notes', icon: StickyNote, count: counts.notes },
    { id: 'watchlist', label: 'Watch List', icon: Film, count: counts.watchListItems },
    { id: 'checklists', label: 'Task Lists', icon: CheckSquare, count: counts.checklists },
    { id: 'summaries', label: 'Summaries', icon: FileText, count: counts.summaries },
    { id: 'archive', label: 'Archive', icon: Archive, count: counts.archive },
  ];

  const handleCreateLabel = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draftLabel.trim();
    if (!cleaned) return;
    onAddLabel(cleaned);
    setDraftLabel('');
    setAddingLabel(false);
  };

  const handleNavClick = (view: WorkspaceView, label?: string) => {
    onSelectView(view, label);
    onCloseMobile();
  };

  const railContent = (
    <div className="flex h-full flex-col bg-white border-r border-stone-200">
      <div className="flex h-16 items-center justify-between px-5 border-b border-stone-100 shrink-0">
        <button
          type="button"
          onClick={() => handleNavClick('notes')}
          className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded-md"
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect x="3" y="3" width="18" height="18" rx="4" fill="#D97706" />
            <path d="M8 8.5H16M8 12H16M8 15.5H12.5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
            <circle cx="16.2" cy="15.5" r="1.4" fill="#FEF3C7" />
          </svg>
          <span className="font-display text-[17px] font-bold tracking-tight text-stone-900 whitespace-nowrap">
            Pinmark
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-900 transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto thin-scrollbar px-3 py-4 space-y-6" aria-label="Workspace">
        <div className="space-y-0.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                  isActive
                    ? 'bg-amber-50 text-amber-950 font-semibold'
                    : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`h-[17px] w-[17px] shrink-0 ${
                      isActive ? 'text-amber-700' : 'text-stone-400'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.count > 0 && (
                  <span
                    className={`text-xs font-mono tabular-nums shrink-0 ${
                      isActive ? 'text-amber-800' : 'text-stone-400'
                    }`}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="pt-4 border-t border-stone-100">
          <div className="flex items-center justify-between px-3 mb-2">
            <span className="text-xs font-medium text-stone-500">Labels</span>
            <button
              type="button"
              onClick={() => setAddingLabel((prev) => !prev)}
              aria-label="New label"
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-stone-400 hover:bg-stone-100 hover:text-stone-800 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {addingLabel && (
            <form onSubmit={handleCreateLabel} className="px-2 mb-2 flex items-center gap-1.5">
              <input
                type="text"
                value={draftLabel}
                onChange={(e) => setDraftLabel(e.target.value)}
                placeholder="Label name"
                maxLength={32}
                autoFocus
                className="min-w-0 flex-1 rounded-md border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:bg-white focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-md bg-stone-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-stone-800 transition-colors whitespace-nowrap shrink-0"
              >
                Add
              </button>
            </form>
          )}

          {labels.length === 0 ? (
            <p className="px-3 py-1.5 text-xs text-stone-400">No labels yet</p>
          ) : (
            <div className="space-y-0.5">
              {labels.map((label) => {
                const isActive = activeView === 'label' && activeLabel === label;
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => handleNavClick('label', label)}
                    className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                      isActive
                        ? 'bg-amber-50 text-amber-950 font-semibold'
                        : 'text-stone-600 hover:bg-stone-100 hover:text-stone-900'
                    }`}
                  >
                    <Tag
                      className={`h-4 w-4 shrink-0 ${
                        isActive ? 'text-amber-700' : 'text-stone-400'
                      }`}
                    />
                    <span className="truncate">{label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </nav>

      <div className="p-3 border-t border-stone-100 space-y-1 shrink-0">
        <PWAInstallButton variant="sidebar" />
        <button
          type="button"
          onClick={() => {
            onOpenImport();
            onCloseMobile();
          }}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-stone-600 hover:bg-stone-100 hover:text-stone-900 transition-colors whitespace-nowrap"
        >
          <Upload className="h-4 w-4 text-stone-400 shrink-0" />
          <span>Import from Keep</span>
        </button>
        <button
          type="button"
          onClick={onExportNotes}
          disabled={!hasNotes}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-stone-600 hover:bg-stone-100 hover:text-stone-900 disabled:opacity-40 disabled:hover:bg-transparent transition-colors whitespace-nowrap"
        >
          <Download className="h-4 w-4 text-stone-400 shrink-0" />
          <span>Export backup</span>
        </button>

        <div className="mt-2 pt-2.5 border-t border-stone-100 flex items-center justify-between gap-2 px-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {userProfile.photoURL ? (
              <img
                src={userProfile.photoURL}
                alt={userProfile.displayName}
                referrerPolicy="no-referrer"
                className="h-7 w-7 rounded-full object-cover border border-stone-200 shrink-0"
              />
            ) : (
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-amber-100 text-xs font-semibold text-amber-900 shrink-0">
                {(userProfile.displayName || 'U').slice(0, 1).toUpperCase()}
              </span>
            )}
            <div className="min-w-0">
              <div className="truncate text-xs font-medium text-stone-900">{userProfile.displayName}</div>
              <div className="truncate text-[11px] text-stone-400">{userProfile.email}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            title="Sign out"
            aria-label="Sign out"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-900 transition-colors"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[248px] shrink-0 h-screen sticky top-0">{railContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-stone-900/30 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-50 w-[264px] max-w-[82vw] h-full shadow-xl">{railContent}</aside>
        </div>
      )}
    </>
  );
}
