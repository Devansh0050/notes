import { useMemo, useState } from 'react';
import {
  Check,
  CheckSquare,
  Copy,
  Film,
  List,
  Loader2,
  Plus,
  Search,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type { Note, NoteFormat } from '../types/notes';
import { parseNumericRating } from '../utils/noteHelpers';

interface WatchListViewProps {
  watchListNotes: Note[];
  itemsLoading: boolean;
  onSelectWatchListNote?: (noteId: string) => void;
  onToggleItem: (noteId: string, itemId: string) => void;
  onRemoveItem: (noteId: string, itemId: string) => void;
  onAddManualItem: (noteId: string | null, text: string, rating?: string) => void;
  onChangeFormat: (noteId: string, format: NoteFormat) => void;
  onCopyForKeep: (note: Note, onlyUnwatched: boolean) => void;
  onRequestClearWatched: (note: Note) => void;
  onOpenAiCurate: (prompt?: string) => void;
}

type StatusFilter = 'all' | 'unwatched' | 'watched';
type SortBy = 'order' | 'rating' | 'title';

export function WatchListView({
  watchListNotes,
  itemsLoading,
  onSelectWatchListNote,
  onToggleItem,
  onRemoveItem,
  onAddManualItem,
  onChangeFormat,
  onCopyForKeep,
  onRequestClearWatched,
  onOpenAiCurate,
}: WatchListViewProps) {
  const [selectedNoteId, setSelectedNoteId] = useState<string>('');
  const [filterText, setFilterText] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<SortBy>('order');
  const [newTitle, setNewTitle] = useState('');
  const [newRating, setNewRating] = useState('');

  const activeNote = useMemo(() => {
    if (watchListNotes.length === 0) return null;
    return watchListNotes.find((n) => n.id === selectedNoteId) ?? watchListNotes[0];
  }, [watchListNotes, selectedNoteId]);

  const stats = useMemo(() => {
    if (!activeNote) return { total: 0, watched: 0, pct: 0 };
    const total = activeNote.itemsLoaded ? activeNote.items.length : (activeNote.itemCount ?? activeNote.items.length);
    const watched = activeNote.itemsLoaded
      ? activeNote.items.filter((i) => i.checked).length
      : (activeNote.checkedCount ?? activeNote.items.filter((i) => i.checked).length);
    return { total, watched, pct: total > 0 ? Math.round((watched / total) * 100) : 0 };
  }, [activeNote]);

  const visibleItems = useMemo(() => {
    if (!activeNote) return [];
    const q = filterText.trim().toLowerCase();
    const filtered = activeNote.items.filter((item) => {
      if (status === 'unwatched' && item.checked) return false;
      if (status === 'watched' && !item.checked) return false;
      if (q) {
        return (
          item.text.toLowerCase().includes(q) ||
          (item.meta?.toLowerCase().includes(q) ?? false) ||
          (item.rating?.toLowerCase().includes(q) ?? false)
        );
      }
      return true;
    });

    const copy = [...filtered];
    if (sortBy === 'rating') {
      copy.sort((a, b) => parseNumericRating(b.rating) - parseNumericRating(a.rating));
    } else if (sortBy === 'title') {
      copy.sort((a, b) => a.text.localeCompare(b.text));
    }
    return copy;
  }, [activeNote, filterText, status, sortBy]);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTitle.trim();
    if (!clean) return;
    const formattedRating = newRating.trim()
      ? /imdb/i.test(newRating)
        ? newRating.trim()
        : `${newRating.trim()} IMDb`
      : undefined;
    onAddManualItem(activeNote?.id ?? null, clean, formattedRating);
    setNewTitle('');
    setNewRating('');
  };

  if (!activeNote) {
    return (
      <div className="mx-auto max-w-2xl py-16 text-center">
        <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-500">
          <Film className="h-5 w-5" />
        </div>
        <h2 className="font-display text-xl font-semibold text-stone-900">Your Watch List is empty</h2>
        <p className="mt-2 text-sm text-stone-500 max-w-md mx-auto leading-relaxed">
          Ask the AI Assistant to build a curated list with IMDb ratings and automatically save it here, or add a title below.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => onOpenAiCurate('Top 100 movies of 2026 with IMDb ratings')}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-amber-600 px-4 text-sm font-medium text-white hover:bg-amber-700 transition-colors whitespace-nowrap"
          >
            <Wand2 className="h-4 w-4" />
            <span>Curate top 100 movies of 2026</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenAiCurate('Top 25 movies of 2026 with IMDb ratings')}
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-stone-200 bg-white px-4 text-sm font-medium text-stone-700 hover:bg-stone-50 transition-colors whitespace-nowrap"
          >
            <span>Top 25 movies of 2026</span>
          </button>
        </div>

        <form onSubmit={handleAddSubmit} className="mt-8 mx-auto max-w-md flex items-center gap-2">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Or add a movie or show manually..."
            className="h-10 flex-1 rounded-lg border border-stone-200 bg-white px-3 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!newTitle.trim()}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-stone-900 px-4 text-sm font-medium text-white hover:bg-stone-800 disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            <span>Add</span>
          </button>
        </form>
      </div>
    );
  }

  const displayFormat = activeNote.format === 'bullets' ? 'bullets' : 'checklist';

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1.5">
          {watchListNotes.length > 1 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {watchListNotes.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    setSelectedNoteId(n.id);
                    onSelectWatchListNote?.(n.id);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    n.id === activeNote.id
                      ? 'bg-stone-900 text-white'
                      : 'bg-white border border-stone-200 text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {n.title || 'Watch List'}
                </button>
              ))}
            </div>
          ) : (
            <h2 className="font-display text-2xl font-semibold tracking-tight text-stone-900">
              {activeNote.title || 'Watch List'}
            </h2>
          )}
          <div className="flex items-center gap-2 text-xs text-stone-500 tabular-nums">
            <span>
              {stats.watched} of {stats.total} watched
            </span>
            <span aria-hidden="true">·</span>
            <span>{stats.pct}% complete</span>
          </div>
          <svg
            className="h-1.5 w-48 overflow-hidden rounded-full"
            viewBox="0 0 192 6"
            preserveAspectRatio="none"
            role="progressbar"
            aria-valuenow={stats.pct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Watch list progress"
          >
            <rect width="192" height="6" rx="3" className="fill-stone-200" />
            <rect
              width={stats.total > 0 ? Math.round((stats.watched / stats.total) * 192) : 0}
              height="6"
              rx="3"
              className="fill-amber-600 transition-all duration-300"
            />
          </svg>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onCopyForKeep(activeNote, status === 'unwatched')}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-medium text-stone-700 hover:bg-stone-50 transition-colors whitespace-nowrap"
          >
            <Copy className="h-3.5 w-3.5 text-stone-400" />
            <span>Copy bullets for Keep</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenAiCurate()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-amber-600 px-3.5 text-xs font-medium text-white hover:bg-amber-700 transition-colors whitespace-nowrap"
          >
            <Wand2 className="h-3.5 w-3.5" />
            <span>Add titles with AI</span>
          </button>
        </div>
      </div>

      {/* Quick add bar */}
      <form
        onSubmit={handleAddSubmit}
        className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 rounded-xl border border-stone-200 bg-white p-2.5"
      >
        <input
          type="text"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="Add movie or show title..."
          className="h-9 flex-1 rounded-lg bg-stone-50 px-3 text-sm text-stone-900 placeholder:text-stone-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/30"
        />
        <input
          type="text"
          value={newRating}
          onChange={(e) => setNewRating(e.target.value)}
          placeholder="IMDb (optional)"
          className="h-9 sm:w-36 rounded-lg bg-stone-50 px-3 text-sm font-mono tabular-nums text-stone-900 placeholder:font-sans placeholder:text-stone-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/30"
        />
        <button
          type="submit"
          disabled={!newTitle.trim()}
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-stone-900 px-4 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-40 transition-colors whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add</span>
        </button>
      </form>

      {/* Filter & sort bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg bg-stone-200/70 p-0.5">
            {(['all', 'unwatched', 'watched'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatus(tab)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                  status === tab ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center rounded-lg bg-stone-200/70 p-0.5">
            <button
              type="button"
              onClick={() => onChangeFormat(activeNote.id, 'checklist')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                displayFormat === 'checklist'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <CheckSquare className="h-3.5 w-3.5" />
              <span>Checklist</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeFormat(activeNote.id, 'bullets')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                displayFormat === 'bullets'
                  ? 'bg-white text-stone-900 shadow-2xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              <span>Bullets</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filter titles..."
              className="h-8 w-44 rounded-lg border border-stone-200 bg-white pl-8 pr-7 text-xs text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:outline-none"
            />
            {filterText && (
              <button
                type="button"
                onClick={() => setFilterText('')}
                aria-label="Clear filter"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortBy)}
            aria-label="Sort watch list"
            className="h-8 rounded-lg border border-stone-200 bg-white px-2.5 text-xs text-stone-700 focus:border-amber-500 focus:outline-none"
          >
            <option value="order">Sort: List order</option>
            <option value="rating">Sort: Highest rated</option>
            <option value="title">Sort: Title A–Z</option>
          </select>

          {stats.watched > 0 && (
            <button
              type="button"
              onClick={() => onRequestClearWatched(activeNote)}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-medium text-stone-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 transition-colors whitespace-nowrap"
            >
              <Trash2 className="h-3 w-3" />
              <span>Clear watched</span>
            </button>
          )}
        </div>
      </div>

      {/* Table/List surface */}
      <div className="rounded-xl border border-stone-200 bg-white overflow-hidden">
        {itemsLoading && !activeNote.itemsLoaded ? (
          <div className="py-12 flex items-center justify-center gap-2 text-sm text-stone-500">
            <Loader2 className="h-4 w-4 animate-spin text-amber-600" />
            <span>Loading watch list items...</span>
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="py-12 text-center text-sm text-stone-500">
            No items match your current filter.
          </div>
        ) : (
          <ul className="divide-y divide-stone-100">
            {visibleItems.map((item, idx) => (
              <li
                key={item.id}
                className="group flex items-center justify-between gap-4 px-4 py-2.5 hover:bg-stone-50/80 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  {displayFormat === 'checklist' ? (
                    <button
                      type="button"
                      onClick={() => onToggleItem(activeNote.id, item.id)}
                      aria-label={item.checked ? `Mark ${item.text} unwatched` : `Mark ${item.text} watched`}
                      className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                        item.checked
                          ? 'border-amber-600 bg-amber-600 text-white'
                          : 'border-stone-300 bg-white hover:border-amber-600'
                      }`}
                    >
                      {item.checked && <Check className="h-3 w-3 stroke-[2.5]" />}
                    </button>
                  ) : (
                    <span className="w-4 text-center text-stone-400 shrink-0" aria-hidden="true">
                      •
                    </span>
                  )}

                  <span className="w-7 text-right font-mono text-xs tabular-nums text-stone-400 shrink-0">
                    {String(sortBy === 'order' ? (item.rank ?? idx + 1) : idx + 1).padStart(2, '0')}
                  </span>

                  <div className="min-w-0 flex-1">
                    <span
                      className={`text-sm font-medium break-words ${
                        item.checked ? 'text-stone-400 line-through' : 'text-stone-900'
                      }`}
                    >
                      {item.text}
                    </span>
                    {item.meta && (
                      <span className="ml-2 text-xs text-stone-400 hidden sm:inline">{item.meta}</span>
                    )}
                    {item.meta && (
                      <div className="text-xs text-stone-400 sm:hidden truncate">{item.meta}</div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {item.rating && (
                    <span className="font-mono text-xs font-medium tabular-nums text-stone-600">
                      {item.rating}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onRemoveItem(activeNote.id, item.id)}
                    aria-label={`Remove ${item.text}`}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 inline-flex h-7 w-7 items-center justify-center rounded-md text-stone-400 hover:bg-rose-50 hover:text-rose-600 transition-opacity"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
