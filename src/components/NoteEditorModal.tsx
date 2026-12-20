import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignLeft,
  Archive,
  ArchiveRestore,
  Check,
  CheckSquare,
  Copy,
  ExternalLink,
  List,
  ListPlus,
  Loader2,
  Palette,
  Pin,
  Plus,
  Search,
  Tag,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type { AiMode, Note, NoteColor, NoteFormat, NoteListItem } from '../types/notes';
import {
  createId,
  formatRelativeTime,
  isWatchListNote,
  NOTE_COLORS,
} from '../utils/noteHelpers';

interface NoteEditorModalProps {
  note: Note | null;
  itemsLoading: boolean;
  allLabels: string[];
  onClose: () => void;
  onUpdateStatus: (noteId: string, status: { pinned?: boolean; archived?: boolean }) => void;
  onUpdateMetadata: (
    noteId: string,
    meta: Partial<Pick<Note, 'title' | 'content' | 'format' | 'labels' | 'color' | 'isWatchList'>>,
  ) => void;
  onDismissSummary: (noteId: string) => void;
  onConvertFormat: (note: Note, target: NoteFormat) => void;
  onToggleItem: (noteId: string, itemId: string) => void;
  onAddItem: (noteId: string, item: NoteListItem) => void;
  onUpdateItem: (noteId: string, item: NoteListItem) => void;
  onDeleteItem: (noteId: string, itemId: string) => void;
  onRequestDelete: (note: Note) => void;
  onCopyForKeep: (note: Note, style?: 'bullets' | 'keep-checklist') => void;
  onRunAi: (note: Note, mode: AiMode) => void;
  onSendToWatchList: (note: Note) => void;
}

export function NoteEditorModal({
  note,
  itemsLoading,
  allLabels,
  onClose,
  onUpdateStatus,
  onUpdateMetadata,
  onDismissSummary,
  onConvertFormat,
  onToggleItem,
  onAddItem,
  onUpdateItem,
  onDeleteItem,
  onRequestDelete,
  onCopyForKeep,
  onRunAi,
  onSendToWatchList,
}: NoteEditorModalProps) {
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [itemDrafts, setItemDrafts] = useState<Record<string, string>>({});
  const [newItemText, setNewItemText] = useState('');
  const [newItemRating, setNewItemRating] = useState('');
  const [itemFilter, setItemFilter] = useState('');
  const [showColors, setShowColors] = useState(false);
  const [showLabels, setShowLabels] = useState(false);
  const [labelDraft, setLabelDraft] = useState('');
  const [showAiMenu, setShowAiMenu] = useState(false);

  const activeNoteRef = useRef<Note | null>(null);
  activeNoteRef.current = note;

  useEffect(() => {
    setDraftTitle(note?.title ?? '');
    setDraftContent(note?.content ?? '');
    setItemDrafts({});
    setItemFilter('');
    setNewItemText('');
    setNewItemRating('');
    setShowColors(false);
    setShowLabels(false);
    setShowAiMenu(false);
  }, [note?.id]);

  // Keep draft synchronized when external snapshots arrive if unchanged locally
  useEffect(() => {
    if (!note) return;
    if (document.activeElement?.getAttribute('data-editor-field') !== 'title') {
      setDraftTitle(note.title);
    }
    if (document.activeElement?.getAttribute('data-editor-field') !== 'content') {
      setDraftContent(note.content);
    }
  }, [note?.title, note?.content]);

  const flushMetadata = () => {
    const current = activeNoteRef.current;
    if (!current) return;
    const patch: Partial<Pick<Note, 'title' | 'content'>> = {};
    if (draftTitle !== current.title) patch.title = draftTitle;
    if (current.format === 'text' && draftContent !== current.content) patch.content = draftContent;
    if (Object.keys(patch).length > 0) {
      onUpdateMetadata(current.id, patch);
    }
  };

  const handleClose = () => {
    flushMetadata();
    onClose();
  };

  useEffect(() => {
    if (!note) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        const drawer = document.querySelector('[data-ai-drawer="true"]');
        if (!drawer) handleClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const filteredItems = useMemo(() => {
    if (!note || note.format === 'text') return [];
    const q = itemFilter.trim().toLowerCase();
    if (!q) return note.items;
    return note.items.filter(
      (i) =>
        i.text.toLowerCase().includes(q) ||
        (i.rating?.toLowerCase().includes(q) ?? false) ||
        (i.meta?.toLowerCase().includes(q) ?? false),
    );
  }, [note, itemFilter]);

  if (!note) return null;

  const palette = NOTE_COLORS[note.color] ?? NOTE_COLORS.default;
  const totalCount = note.itemsLoaded ? note.items.length : (note.itemCount ?? note.items.length);
  const isLongList = totalCount > 14;
  const watchList = isWatchListNote(note);

  const handleAddItem = () => {
    const clean = newItemText.trim();
    if (!clean) return;
    const rating = newItemRating.trim() || undefined;
    onAddItem(note.id, {
      id: createId('item'),
      text: clean,
      checked: false,
      ...(rating ? { rating } : {}),
      rank: note.items.length + 1,
    });
    setNewItemText('');
    setNewItemRating('');
  };

  const handleCommitItemText = (item: NoteListItem) => {
    const draft = itemDrafts[item.id];
    if (draft === undefined) return;
    const trimmed = draft.trim();
    setItemDrafts((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });
    if (!trimmed || trimmed === item.text) return;
    onUpdateItem(note.id, { ...item, text: trimmed });
  };

  const handleToggleLabel = (label: string) => {
    const clean = label.trim();
    if (!clean) return;
    const exists = note.labels.includes(clean);
    onUpdateMetadata(note.id, {
      labels: exists ? note.labels.filter((l) => l !== clean) : [...note.labels, clean],
      ...(clean.toLowerCase() === 'watch list' ? { isWatchList: !exists } : {}),
    });
  };

  const suggestedLabels = Array.from(new Set([...allLabels, ...note.labels, 'Watch List', 'Tasks', 'Ideas'])).sort();

  return (
    <div
      data-modal-root="true"
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={draftTitle || 'Edit note'}
    >
      <div className="fixed inset-0 bg-stone-900/35 backdrop-blur-[1px]" onClick={handleClose} aria-hidden="true" />
      <div
        className={`relative z-10 flex max-h-[88vh] w-full ${
          isLongList ? 'max-w-3xl' : 'max-w-2xl'
        } flex-col rounded-xl border ${palette.border} ${palette.bg} shadow-2xl overflow-hidden`}
      >
        {/* Header */}
        <div className="flex items-start gap-2 px-5 pt-4 pb-2 shrink-0">
          <input
            data-editor-field="title"
            type="text"
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            onBlur={flushMetadata}
            placeholder="Title"
            className="flex-1 bg-transparent font-display text-lg font-semibold text-stone-900 placeholder:text-stone-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => onUpdateStatus(note.id, { pinned: !note.pinned })}
            title={note.pinned ? 'Unpin' : 'Pin'}
            aria-label={note.pinned ? 'Unpin note' : 'Pin note'}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
              note.pinned ? 'bg-stone-900 text-white' : 'text-stone-400 hover:bg-stone-900/5 hover:text-stone-800'
            }`}
          >
            <Pin className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close editor"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-400 hover:bg-stone-900/5 hover:text-stone-800 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto thin-scrollbar px-5 py-2 space-y-4">
          {note.aiSummary && (
            <div className="rounded-lg border border-amber-200/80 bg-amber-50/50 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-amber-900">AI Summary</span>
                <button
                  type="button"
                  onClick={() => onDismissSummary(note.id)}
                  className="text-[11px] text-stone-500 hover:text-stone-900"
                >
                  Dismiss
                </button>
              </div>
              <p className="text-sm leading-relaxed text-stone-700">{note.aiSummary}</p>
              {note.aiSummaryBullets && note.aiSummaryBullets.length > 0 && (
                <ul className="space-y-1 pt-1">
                  {note.aiSummaryBullets.map((b, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-xs leading-relaxed text-stone-700">
                      <span className="text-amber-700 shrink-0" aria-hidden="true">
                        •
                      </span>
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {note.format === 'text' ? (
            <textarea
              data-editor-field="content"
              value={draftContent}
              onChange={(e) => setDraftContent(e.target.value)}
              onBlur={flushMetadata}
              placeholder="Write your note..."
              rows={10}
              className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-stone-800 placeholder:text-stone-400 focus:outline-none min-h-[200px]"
            />
          ) : itemsLoading && !note.itemsLoaded ? (
            <div className="py-12 flex items-center justify-center gap-2 text-sm text-stone-500">
              <Loader2 className="h-4 w-4 animate-spin text-amber-600" />
              <span>Loading list items from cloud...</span>
            </div>
          ) : (
            <div className="space-y-2.5">
              {note.items.length > 10 && (
                <div className="flex items-center justify-between gap-3 sticky top-0 py-1.5 bg-inherit backdrop-blur-xs z-10">
                  <div className="relative flex-1 max-w-xs">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                    <input
                      type="text"
                      value={itemFilter}
                      onChange={(e) => setItemFilter(e.target.value)}
                      placeholder="Filter items..."
                      className="h-8 w-full rounded-lg border border-stone-200/90 bg-white/90 pl-8 pr-3 text-xs text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                  <span className="text-xs text-stone-400 tabular-nums whitespace-nowrap">
                    {filteredItems.length} of {note.items.length} items
                  </span>
                </div>
              )}

              <div className="divide-y divide-stone-900/[0.04]">
                {filteredItems.map((item, idx) => (
                  <div key={item.id} className="group flex items-start gap-2.5 py-1.5">
                    {note.format === 'checklist' ? (
                      <button
                        type="button"
                        onClick={() => onToggleItem(note.id, item.id)}
                        aria-label={item.checked ? 'Mark unchecked' : 'Mark checked'}
                        className={`mt-1 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                          item.checked
                            ? 'border-amber-600 bg-amber-600 text-white'
                            : 'border-stone-300 bg-white hover:border-amber-600'
                        }`}
                      >
                        {item.checked && <Check className="h-3 w-3 stroke-[2.5]" />}
                      </button>
                    ) : (
                      <span className="mt-0.5 text-stone-400 shrink-0 pl-0.5" aria-hidden="true">
                        •
                      </span>
                    )}

                    {note.items.length >= 10 && (
                      <span className="mt-1 w-6 text-right font-mono text-[11px] tabular-nums text-stone-400 shrink-0">
                        {item.rank ?? idx + 1}
                      </span>
                    )}

                    <div className="flex-1 min-w-0">
                      <input
                        type="text"
                        value={itemDrafts[item.id] ?? item.text}
                        onChange={(e) =>
                          setItemDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        onBlur={() => handleCommitItemText(item)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            (e.currentTarget as HTMLInputElement).blur();
                          }
                        }}
                        className={`w-full bg-transparent text-sm leading-snug focus:outline-none ${
                          item.checked ? 'text-stone-400 line-through' : 'text-stone-800'
                        }`}
                      />
                      {item.meta && <p className="text-xs text-stone-400 mt-0.5">{item.meta}</p>}
                    </div>

                    {item.rating && (
                      <span className="mt-1 font-mono text-xs tabular-nums text-stone-500 shrink-0">
                        {item.rating}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => onDeleteItem(note.id, item.id)}
                      aria-label="Remove item"
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-stone-400 hover:bg-stone-900/5 hover:text-stone-800 transition-opacity"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-stone-900/[0.06]">
                <Plus className="h-4 w-4 text-stone-400 shrink-0" />
                <input
                  type="text"
                  value={newItemText}
                  onChange={(e) => setNewItemText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddItem();
                    }
                  }}
                  placeholder={note.format === 'checklist' ? 'Add list item...' : 'Add bullet point...'}
                  className="flex-1 bg-transparent text-sm text-stone-800 placeholder:text-stone-400 focus:outline-none"
                />
                <input
                  type="text"
                  value={newItemRating}
                  onChange={(e) => setNewItemRating(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddItem();
                    }
                  }}
                  placeholder="Rating"
                  className="w-20 bg-transparent text-right font-mono text-xs text-stone-600 placeholder:font-sans placeholder:text-stone-400 focus:outline-none"
                />
              </div>
            </div>
          )}

          {note.sources && note.sources.length > 0 && (
            <div className="pt-3 border-t border-stone-900/[0.06] space-y-1.5">
              <div className="text-[11px] font-medium text-stone-400">Sources</div>
              <div className="flex flex-wrap gap-x-3 gap-y-1">
                {note.sources.slice(0, 6).map((src) => (
                  <a
                    key={src.url}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-stone-500 hover:text-amber-700 hover:underline truncate max-w-[220px]"
                  >
                    <ExternalLink className="h-3 w-3 shrink-0" />
                    <span className="truncate">{src.title || src.url.replace(/^https?:\/\/(www\.)?/, '')}</span>
                  </a>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-stone-400">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {note.labels.map((label) => (
                <span key={label} className="inline-flex items-center gap-1 text-stone-500">
                  <span>{label}</span>
                  <button
                    type="button"
                    onClick={() => handleToggleLabel(label)}
                    aria-label={`Remove label ${label}`}
                    className="text-stone-400 hover:text-stone-800"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
            <span className="tabular-nums">Edited {formatRelativeTime(note.updatedAt)}</span>
          </div>
        </div>

        {/* Footer toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-stone-900/[0.07] bg-white/60 shrink-0">
          <div className="flex flex-wrap items-center gap-1">
            <div className="inline-flex items-center rounded-lg bg-stone-900/[0.05] p-0.5 mr-1">
              {(
                [
                  { id: 'text', label: 'Text', icon: AlignLeft },
                  { id: 'bullets', label: 'Bullets', icon: List },
                  { id: 'checklist', label: 'Checklist', icon: CheckSquare },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      flushMetadata();
                      onConvertFormat({ ...note, title: draftTitle, content: draftContent }, opt.id);
                    }}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      note.format === opt.id
                        ? 'bg-white text-stone-900 shadow-2xs'
                        : 'text-stone-500 hover:text-stone-900'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{opt.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowColors((s) => !s);
                  setShowLabels(false);
                  setShowAiMenu(false);
                }}
                title="Note color"
                aria-label="Note color"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-900/5 hover:text-stone-900"
              >
                <Palette className="h-4 w-4" />
              </button>
              {showColors && (
                <div className="absolute left-0 bottom-full mb-1.5 z-20 flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white p-2 shadow-lg">
                  {(Object.keys(NOTE_COLORS) as NoteColor[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        onUpdateMetadata(note.id, { color: key });
                        setShowColors(false);
                      }}
                      title={NOTE_COLORS[key].label}
                      className={`h-6 w-6 rounded-full border ${NOTE_COLORS[key].swatch} flex items-center justify-center`}
                    >
                      {note.color === key && <Check className="h-3 w-3 text-stone-800" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowLabels((s) => !s);
                  setShowColors(false);
                  setShowAiMenu(false);
                }}
                title="Labels"
                aria-label="Manage labels"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-900/5 hover:text-stone-900"
              >
                <Tag className="h-4 w-4" />
              </button>
              {showLabels && (
                <div className="absolute left-0 bottom-full mb-1.5 z-20 w-52 rounded-lg border border-stone-200 bg-white p-2.5 shadow-lg space-y-2">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!labelDraft.trim()) return;
                      handleToggleLabel(labelDraft);
                      setLabelDraft('');
                    }}
                    className="flex items-center gap-1"
                  >
                    <input
                      type="text"
                      value={labelDraft}
                      onChange={(e) => setLabelDraft(e.target.value)}
                      placeholder="Add label..."
                      className="min-w-0 flex-1 rounded-md border border-stone-200 px-2 py-1 text-xs focus:border-amber-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded-md bg-stone-900 px-2 py-1 text-xs text-white"
                    >
                      Add
                    </button>
                  </form>
                  <div className="max-h-36 overflow-y-auto thin-scrollbar space-y-0.5">
                    {suggestedLabels.map((lbl) => (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() => handleToggleLabel(lbl)}
                        className="w-full flex items-center justify-between px-2 py-1.5 rounded text-xs text-stone-700 hover:bg-stone-50"
                      >
                        <span className="truncate">{lbl}</span>
                        {note.labels.includes(lbl) && <Check className="h-3.5 w-3.5 text-amber-600 shrink-0" />}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowAiMenu((s) => !s);
                  setShowColors(false);
                  setShowLabels(false);
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition-colors whitespace-nowrap"
              >
                <Wand2 className="h-3.5 w-3.5 text-amber-700" />
                <span>AI</span>
              </button>
              {showAiMenu && (
                <div className="absolute left-0 bottom-full mb-1.5 z-20 w-44 rounded-lg border border-stone-200 bg-white py-1 shadow-lg">
                  <button
                    type="button"
                    onClick={() => {
                      flushMetadata();
                      setShowAiMenu(false);
                      onRunAi(note, 'summarize');
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-stone-700 hover:bg-stone-50"
                  >
                    Summarize note
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      flushMetadata();
                      setShowAiMenu(false);
                      onRunAi(note, 'tasks');
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-stone-700 hover:bg-stone-50"
                  >
                    Generate task list
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      flushMetadata();
                      setShowAiMenu(false);
                      onRunAi(note, 'curate');
                    }}
                    className="w-full px-3 py-2 text-left text-xs text-stone-700 hover:bg-stone-50"
                  >
                    Expand / curate list
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => onCopyForKeep(note, 'bullets')}
              title="Copy formatted bullets for Google Keep"
              aria-label="Copy formatted bullets for Google Keep"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-900/5 hover:text-stone-900"
            >
              <Copy className="h-4 w-4" />
            </button>

            {totalCount > 0 && !watchList && (
              <button
                type="button"
                onClick={() => onSendToWatchList(note)}
                title="Add all items to Watch List"
                aria-label="Add all items to Watch List"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-900/5 hover:text-stone-900"
              >
                <ListPlus className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                onUpdateStatus(note.id, { archived: !note.archived, pinned: false });
                onClose();
              }}
              title={note.archived ? 'Unarchive' : 'Archive'}
              aria-label={note.archived ? 'Unarchive note' : 'Archive note'}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-900/5 hover:text-stone-900"
            >
              {note.archived ? (
                <ArchiveRestore className="h-4 w-4" />
              ) : (
                <Archive className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => onRequestDelete(note)}
              title="Delete note"
              aria-label="Delete note"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-500 hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="rounded-lg bg-stone-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-stone-800 transition-colors whitespace-nowrap"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
