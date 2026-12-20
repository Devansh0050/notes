import { useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Check,
  CheckSquare,
  Copy,
  FileText,
  ListPlus,
  Pin,
  Trash2,
  Wand2,
} from 'lucide-react';
import type { AiMode, Note } from '../types/notes';
import { formatRelativeTime, getNotePreviewCounts, isWatchListNote, NOTE_COLORS } from '../utils/noteHelpers';

interface NoteCardProps {
  note: Note;
  selectionMode: boolean;
  selected: boolean;
  onToggleSelect: (noteId: string) => void;
  onOpen: (note: Note) => void;
  onTogglePin: (noteId: string) => void;
  onToggleArchive: (noteId: string) => void;
  onRequestDelete: (note: Note) => void;
  onToggleItem: (noteId: string, itemId: string) => void;
  onCopyForKeep: (note: Note) => void;
  onRunAi: (note: Note, mode: AiMode) => void;
  onSendToWatchList: (note: Note) => void;
}

const MAX_PREVIEW_ITEMS = 8;

export function NoteCard({
  note,
  selectionMode,
  selected,
  onToggleSelect,
  onOpen,
  onTogglePin,
  onToggleArchive,
  onRequestDelete,
  onToggleItem,
  onCopyForKeep,
  onRunAi,
  onSendToWatchList,
}: NoteCardProps) {
  const [aiMenuOpen, setAiMenuOpen] = useState(false);
  const palette = NOTE_COLORS[note.color] ?? NOTE_COLORS.default;
  const counts = getNotePreviewCounts(note);
  const watchList = isWatchListNote(note);

  const uncheckedItems = note.format === 'checklist' ? note.items.filter((i) => !i.checked) : note.items;
  const checkedCount = note.format === 'checklist' ? counts.checked : 0;
  const visibleItems = uncheckedItems.slice(0, MAX_PREVIEW_ITEMS);
  const totalUnchecked = note.format === 'checklist' ? Math.max(0, counts.total - counts.checked) : counts.total;
  const hiddenCount = Math.max(0, totalUnchecked - visibleItems.length);

  const metaParts: string[] = [];
  if (watchList && !note.labels.some((l) => l.toLowerCase() === 'watch list')) {
    metaParts.push('Watch List');
  }
  for (const label of note.labels.slice(0, 2)) {
    metaParts.push(label);
  }
  if (counts.total > 0) {
    metaParts.push(`${counts.total} ${counts.total === 1 ? 'item' : 'items'}`);
  }
  metaParts.push(formatRelativeTime(note.updatedAt));

  return (
    <article
      className={`group relative break-inside-avoid rounded-xl border ${palette.bg} ${
        selected ? 'border-amber-600 ring-2 ring-amber-500/20' : `${palette.border} ${palette.hoverBorder}`
      } transition-all duration-150 hover:shadow-[0_2px_10px_rgba(28,25,23,0.05)]`}
      onMouseLeave={() => setAiMenuOpen(false)}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={() => (selectionMode ? onToggleSelect(note.id) : onOpen(note))}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            if (selectionMode) {
              onToggleSelect(note.id);
            } else {
              onOpen(note);
            }
          }
        }}
        className="block w-full text-left p-4 pb-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded-t-xl"
      >
        <div className="flex items-start justify-between gap-2 mb-1.5">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            {selectionMode && (
              <span
                className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                  selected ? 'border-amber-600 bg-amber-600 text-white' : 'border-stone-300 bg-white'
                }`}
              >
                {selected && <Check className="h-3 w-3 stroke-[2.5]" />}
              </span>
            )}
            {note.title ? (
              <h3 className="font-display text-[15px] font-semibold leading-snug text-stone-900 break-words">
                {note.title}
              </h3>
            ) : (
              <h3 className="font-display text-[15px] font-medium leading-snug text-stone-400">
                Untitled note
              </h3>
            )}
          </div>

          {!selectionMode && !note.archived && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePin(note.id);
              }}
              title={note.pinned ? 'Unpin' : 'Pin'}
              aria-label={note.pinned ? 'Unpin note' : 'Pin note'}
              className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-opacity ${
                note.pinned
                  ? 'opacity-100 text-stone-800 bg-stone-900/[0.06]'
                  : 'opacity-0 group-hover:opacity-100 focus:opacity-100 text-stone-400 hover:bg-stone-900/5 hover:text-stone-800'
              }`}
            >
              <Pin className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {note.format === 'text' ? (
          note.content && (
            <p className="text-sm leading-relaxed text-stone-700 whitespace-pre-line line-clamp-[9] break-words">
              {note.content}
            </p>
          )
        ) : (
          <div className="space-y-1.5 mt-2">
            {visibleItems.map((item) => (
              <div key={item.id} className="flex items-start justify-between gap-2 text-[13.5px] leading-snug">
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  {note.format === 'checklist' ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleItem(note.id, item.id);
                      }}
                      aria-label={`Mark ${item.text} complete`}
                      className="mt-0.5 inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border border-stone-300 bg-white hover:border-amber-600 transition-colors"
                    />
                  ) : (
                    <span className="text-stone-400 leading-snug shrink-0 select-none" aria-hidden="true">
                      •
                    </span>
                  )}
                  <span className="text-stone-800 break-words line-clamp-2">{item.text}</span>
                </div>
                {item.rating && (
                  <span className="font-mono text-[11px] tabular-nums text-stone-500 shrink-0 pt-0.5">
                    {item.rating.replace(/\s*IMDb$/i, '')}
                  </span>
                )}
              </div>
            ))}

            {(hiddenCount > 0 || checkedCount > 0) && (
              <p className="pt-1 text-xs text-stone-400 tabular-nums">
                {[
                  hiddenCount > 0 ? `+ ${hiddenCount} more` : '',
                  checkedCount > 0 ? `${checkedCount} completed` : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
          </div>
        )}

        {note.aiSummary && (
          <div className="mt-3 pt-2.5 border-t border-stone-900/[0.07] space-y-1">
            <div className="text-[11px] font-medium text-amber-800">Summary</div>
            <p className="text-xs leading-relaxed text-stone-600 line-clamp-3">{note.aiSummary}</p>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11.5px] text-stone-400 tabular-nums">
          {metaParts.map((part, idx) => (
            <span key={`${part}-${idx}`} className="inline-flex items-center gap-1.5">
              {idx > 0 && <span aria-hidden="true">·</span>}
              <span className="truncate max-w-[140px]">{part}</span>
            </span>
          ))}
        </div>
      </div>

      {!selectionMode && (
        <div className="flex items-center justify-between gap-1 px-2.5 py-2 border-t border-stone-900/[0.05] opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity duration-150">
          <div className="relative">
            <button
              type="button"
              onClick={() => setAiMenuOpen((open) => !open)}
              className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium text-amber-900 bg-amber-50/90 border border-amber-200/80 hover:bg-amber-100 transition-colors whitespace-nowrap"
            >
              <Wand2 className="h-3 w-3 text-amber-700" />
              <span>AI</span>
            </button>

            {aiMenuOpen && (
              <div className="absolute left-0 bottom-full mb-1.5 z-20 w-44 rounded-lg border border-stone-200 bg-white py-1 shadow-lg">
                <button
                  type="button"
                  onClick={() => {
                    setAiMenuOpen(false);
                    onRunAi(note, 'summarize');
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs text-stone-700 hover:bg-stone-50 hover:text-stone-900"
                >
                  <FileText className="h-3.5 w-3.5 text-stone-400" />
                  <span>Summarize note</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAiMenuOpen(false);
                    onRunAi(note, 'tasks');
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs text-stone-700 hover:bg-stone-50 hover:text-stone-900"
                >
                  <CheckSquare className="h-3.5 w-3.5 text-stone-400" />
                  <span>Generate task list</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAiMenuOpen(false);
                    onRunAi(note, 'curate');
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs text-stone-700 hover:bg-stone-50 hover:text-stone-900"
                >
                  <Wand2 className="h-3.5 w-3.5 text-stone-400" />
                  <span>Expand / curate list</span>
                </button>
                {note.items.length > 0 && !watchList && (
                  <>
                    <div className="my-1 border-t border-stone-100" />
                    <button
                      type="button"
                      onClick={() => {
                        setAiMenuOpen(false);
                        onSendToWatchList(note);
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-left text-xs text-stone-700 hover:bg-stone-50 hover:text-stone-900"
                    >
                      <ListPlus className="h-3.5 w-3.5 text-stone-400" />
                      <span>Add to Watch List</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => onCopyForKeep(note)}
              title="Copy formatted for Google Keep"
              aria-label="Copy formatted for Google Keep"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-stone-400 hover:bg-stone-900/5 hover:text-stone-800 transition-colors"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onToggleArchive(note.id)}
              title={note.archived ? 'Unarchive' : 'Archive'}
              aria-label={note.archived ? 'Unarchive note' : 'Archive note'}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-stone-400 hover:bg-stone-900/5 hover:text-stone-800 transition-colors"
            >
              {note.archived ? (
                <ArchiveRestore className="h-3.5 w-3.5" />
              ) : (
                <Archive className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => onRequestDelete(note)}
              title="Delete note"
              aria-label="Delete note"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-stone-400 hover:bg-rose-50 hover:text-rose-600 transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
