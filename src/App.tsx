import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  FileText,
  Info,
  LayoutGrid,
  List as ListIcon,
  RotateCcw,
  StickyNote,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { AiAssistantDrawer } from './components/AiAssistantDrawer';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ImportKeepModal } from './components/ImportKeepModal';
import { NoteCard } from './components/NoteCard';
import { NoteComposer } from './components/NoteComposer';
import { NoteEditorModal } from './components/NoteEditorModal';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { WatchListView } from './components/WatchListView';
import type {
  AiAssistContext,
  AiAssistResponse,
  AiGeneratedItem,
  AiMode,
  Note,
  NoteFormat,
  WorkspaceView,
} from './types/notes';
import { exportNotesAsJson } from './utils/keepImport';
import {
  convertNoteFormat,
  copyTextToClipboard,
  createId,
  formatNoteForKeep,
  isWatchListNote,
  mergeUniqueListItems,
  noteHasSearchMatch,
  toListItems,
} from './utils/noteHelpers';
import {
  loadCustomLabels,
  loadLayoutMode,
  loadNotes,
  loadNoticeDismissed,
  saveCustomLabels,
  saveLayoutMode,
  saveNotes,
  saveNoticeDismissed,
} from './utils/storage';

interface ConfirmState {
  title: string;
  description: string;
  confirmLabel: string;
  tone: 'danger' | 'default';
  onConfirm: () => void;
}

interface ToastState {
  id: string;
  message: string;
  canUndo?: boolean;
}

const EMPTY_STARTERS = [
  {
    label: 'Top 100 movies of 2026',
    detail: 'Curated with IMDb ratings · saves to Watch List',
    mode: 'curate' as AiMode,
    prompt: 'Top 100 movies of 2026 with IMDb ratings',
    autoWatchList: true,
    format: 'bullets' as NoteFormat,
  },
  {
    label: 'Top 25 sci-fi films of all time',
    detail: 'Ranked list with IMDb ratings & bullet points',
    mode: 'curate' as AiMode,
    prompt: 'Top 25 sci-fi films of all time with IMDb ratings',
    autoWatchList: true,
    format: 'bullets' as NoteFormat,
  },
  {
    label: 'Summarize pasted notes',
    detail: 'Turn rough meeting notes into crisp bullets',
    mode: 'summarize' as AiMode,
    prompt: '',
    autoWatchList: false,
    format: 'bullets' as NoteFormat,
  },
  {
    label: 'Weekly reset checklist',
    detail: 'Generate actionable checkable tasks',
    mode: 'tasks' as AiMode,
    prompt: 'Create a practical Sunday weekly reset checklist covering home, work prep, and meals',
    autoWatchList: false,
    format: 'checklist' as NoteFormat,
  },
];

export default function App() {
  const [notes, setNotes] = useState<Note[]>(() => loadNotes());
  const [customLabels, setCustomLabels] = useState<string[]>(() => loadCustomLabels());
  const [noticeDismissed, setNoticeDismissed] = useState<boolean>(() => loadNoticeDismissed());
  const [layoutMode, setLayoutMode] = useState<'grid' | 'list'>(() => loadLayoutMode());

  const [activeView, setActiveView] = useState<WorkspaceView>('notes');
  const [activeLabel, setActiveLabel] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedNoteIds, setSelectedNoteIds] = useState<Set<string>>(new Set());

  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [aiContext, setAiContext] = useState<AiAssistContext | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const undoSnapshotRef = useRef<Note[] | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    saveNotes(notes);
  }, [notes]);

  useEffect(() => {
    saveCustomLabels(customLabels);
  }, [customLabels]);

  const showToast = useCallback((message: string, canUndo = false) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: createId('toast'), message, canUndo });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 4500);
  }, []);

  const handleUndo = useCallback(() => {
    if (!undoSnapshotRef.current) return;
    setNotes(undoSnapshotRef.current);
    undoSnapshotRef.current = null;
    showToast('Change undone.');
  }, [showToast]);

  const mutateWithUndo = useCallback((updater: (prev: Note[]) => Note[]) => {
    setNotes((prev) => {
      undoSnapshotRef.current = prev;
      return updater(prev);
    });
  }, []);

  const allLabels = useMemo(() => {
    const set = new Set<string>(customLabels);
    for (const note of notes) {
      for (const l of note.labels) {
        if (l.trim()) set.add(l.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [notes, customLabels]);

  const activeNotes = useMemo(() => notes.filter((n) => !n.archived), [notes]);
  const watchListNotes = useMemo(() => activeNotes.filter(isWatchListNote), [activeNotes]);

  const counts = useMemo(
    () => ({
      notes: activeNotes.length,
      watchListItems: watchListNotes.reduce((sum, n) => sum + n.items.length, 0),
      checklists: activeNotes.filter((n) => n.format !== 'text').length,
      summaries: activeNotes.filter((n) => Boolean(n.aiSummary || n.labels.includes('Summary'))).length,
      archive: notes.filter((n) => n.archived).length,
    }),
    [activeNotes, watchListNotes, notes],
  );

  const visibleNotes = useMemo(() => {
    let base: Note[];
    switch (activeView) {
      case 'archive':
        base = notes.filter((n) => n.archived);
        break;
      case 'checklists':
        base = activeNotes.filter((n) => n.format !== 'text');
        break;
      case 'summaries':
        base = activeNotes.filter((n) => Boolean(n.aiSummary || n.labels.includes('Summary')));
        break;
      case 'label':
        base = activeNotes.filter((n) => activeLabel && n.labels.includes(activeLabel));
        break;
      case 'watchlist':
        base = watchListNotes;
        break;
      default:
        base = activeNotes;
    }

    const searched = searchQuery.trim() ? base.filter((n) => noteHasSearchMatch(n, searchQuery)) : base;
    return [...searched].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  }, [activeView, activeLabel, notes, activeNotes, watchListNotes, searchQuery]);

  const pinnedNotes = useMemo(
    () => (activeView === 'archive' ? [] : visibleNotes.filter((n) => n.pinned)),
    [visibleNotes, activeView],
  );
  const otherNotes = useMemo(
    () => (activeView === 'archive' ? visibleNotes : visibleNotes.filter((n) => !n.pinned)),
    [visibleNotes, activeView],
  );

  const editingNote = useMemo(
    () => (editingNoteId ? notes.find((n) => n.id === editingNoteId) ?? null : null),
    [editingNoteId, notes],
  );

  const viewTitle = useMemo(() => {
    switch (activeView) {
      case 'watchlist':
        return 'Watch List';
      case 'checklists':
        return 'Task Lists';
      case 'summaries':
        return 'Summaries';
      case 'archive':
        return 'Archive';
      case 'label':
        return activeLabel ?? 'Label';
      default:
        return 'Notes';
    }
  }, [activeView, activeLabel]);

  const handleCreateNote = (draft: Omit<Note, 'id' | 'createdAt' | 'updatedAt'>) => {
    const now = new Date().toISOString();
    const next: Note = {
      ...draft,
      id: createId('note'),
      createdAt: now,
      updatedAt: now,
    };
    setNotes((prev) => [next, ...prev]);
  };

  const handleUpdateNote = (updated: Note) => {
    setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
  };

  const handleTogglePin = (noteId: string) => {
    setNotes((prev) =>
      prev.map((n) => (n.id === noteId ? { ...n, pinned: !n.pinned, updatedAt: new Date().toISOString() } : n)),
    );
  };

  const handleToggleArchive = (noteId: string) => {
    const target = notes.find((n) => n.id === noteId);
    mutateWithUndo((prev) =>
      prev.map((n) =>
        n.id === noteId ? { ...n, archived: !n.archived, pinned: false, updatedAt: new Date().toISOString() } : n,
      ),
    );
    showToast(target?.archived ? 'Note restored.' : 'Note archived.', true);
  };

  const handleRequestDelete = (note: Note) => {
    setConfirmState({
      title: 'Delete note?',
      description: `"${note.title.trim() || 'Untitled note'}" will be removed from this browser. You can immediately undo right after.`,
      confirmLabel: 'Delete',
      tone: 'danger',
      onConfirm: () => {
        mutateWithUndo((prev) => prev.filter((n) => n.id !== note.id));
        if (editingNoteId === note.id) setEditingNoteId(null);
        setConfirmState(null);
        showToast('Note deleted.', true);
      },
    });
  };

  const handleToggleItem = (noteId: string, itemId: string) => {
    setNotes((prev) =>
      prev.map((n) => {
        if (n.id !== noteId) return n;
        return {
          ...n,
          items: n.items.map((item) => (item.id === itemId ? { ...item, checked: !item.checked } : item)),
          updatedAt: new Date().toISOString(),
        };
      }),
    );
  };

  const handleRemoveItem = (noteId: string, itemId: string) => {
    setNotes((prev) =>
      prev.map((n) => {
        if (n.id !== noteId) return n;
        return {
          ...n,
          items: n.items.filter((item) => item.id !== itemId),
          updatedAt: new Date().toISOString(),
        };
      }),
    );
  };

  const handleCopyForKeep = async (note: Note, style: 'bullets' | 'keep-checklist' = 'bullets') => {
    const text = formatNoteForKeep(note, style);
    const ok = await copyTextToClipboard(text);
    showToast(ok ? 'Copied bullet list—ready to paste into Google Keep.' : 'Could not access clipboard.');
  };

  const handleCopyWatchList = async (note: Note, onlyUnwatched: boolean) => {
    const subset = onlyUnwatched
      ? { ...note, items: note.items.filter((i) => !i.checked) }
      : note;
    const text = formatNoteForKeep(subset, 'bullets');
    const ok = await copyTextToClipboard(text);
    showToast(
      ok
        ? `Copied ${subset.items.length} ${onlyUnwatched ? 'unwatched ' : ''}items for Google Keep.`
        : 'Could not access clipboard.',
    );
  };

  const handleAppendItemsToNamedList = (params: {
    targetName: string;
    items: AiGeneratedItem[];
    format: NoteFormat;
    sources?: AiAssistResponse['sources'];
    isWatchList?: boolean;
  }): { noteTitle: string; addedCount: number; skippedCount: number; canUndo: boolean } => {
    const cleanName = params.targetName.trim() || 'Watch List';
    const isWL =
      params.isWatchList ||
      cleanName.toLowerCase() === 'watch list' ||
      cleanName.toLowerCase() === 'watchlist';

    const existing = notes.find(
      (n) =>
        !n.archived &&
        (n.title.trim().toLowerCase() === cleanName.toLowerCase() || (isWL && isWatchListNote(n))),
    );

    const now = new Date().toISOString();

    if (existing) {
      const existingItems = existing.format === 'text' ? [] : existing.items;
      const { merged, addedCount, skippedCount } = mergeUniqueListItems(existingItems, params.items);
      mutateWithUndo((prev) =>
        prev.map((n) => {
          if (n.id !== existing.id) return n;
          const labels = isWL && !n.labels.includes('Watch List') ? [...n.labels, 'Watch List'] : n.labels;
          return {
            ...n,
            format: n.format === 'text' ? params.format : n.format,
            items: merged,
            labels,
            isWatchList: n.isWatchList || isWL,
            sources: params.sources && params.sources.length > 0 ? params.sources : n.sources,
            updatedAt: now,
          };
        }),
      );
      showToast(
        `Added ${addedCount} ${addedCount === 1 ? 'item' : 'items'} to ${existing.title || cleanName}.`,
        true,
      );
      return { noteTitle: existing.title || cleanName, addedCount, skippedCount, canUndo: true };
    }

    const newItems = toListItems(params.items);
    const created: Note = {
      id: createId('note'),
      title: cleanName,
      content: '',
      format: params.format === 'text' ? 'checklist' : params.format,
      items: newItems,
      labels: isWL ? ['Watch List'] : [],
      color: isWL ? 'butter' : 'default',
      pinned: isWL,
      archived: false,
      isWatchList: isWL,
      sources: params.sources,
      createdAt: now,
      updatedAt: now,
    };
    mutateWithUndo((prev) => [created, ...prev]);
    showToast(`Created "${cleanName}" with ${newItems.length} items.`, true);
    return { noteTitle: cleanName, addedCount: newItems.length, skippedCount: 0, canUndo: true };
  };

  const handleSaveAiAsNewNote = (params: {
    title: string;
    format: NoteFormat;
    content: string;
    items: AiGeneratedItem[];
    summary?: string;
    bullets?: string[];
    sources?: AiAssistResponse['sources'];
    label?: string;
    isWatchList?: boolean;
  }) => {
    const now = new Date().toISOString();
    const listItems = params.format === 'text' ? [] : toListItems(params.items);
    const note: Note = {
      id: createId('note'),
      title: params.title.trim() || 'Untitled',
      content: params.format === 'text' ? params.content : '',
      format: params.format,
      items: listItems,
      labels: params.label ? [params.label] : [],
      color: 'default',
      pinned: false,
      archived: false,
      aiSummary: params.summary,
      aiSummaryBullets: params.bullets,
      sources: params.sources,
      isWatchList: params.isWatchList,
      createdAt: now,
      updatedAt: now,
    };
    mutateWithUndo((prev) => [note, ...prev]);
  };

  const handleAttachSummaryToNote = (
    noteId: string,
    summary: string,
    bullets: string[],
    sources: AiAssistResponse['sources'],
  ) => {
    mutateWithUndo((prev) =>
      prev.map((n) =>
        n.id === noteId
          ? {
              ...n,
              aiSummary: summary,
              aiSummaryBullets: bullets,
              sources: sources.length > 0 ? sources : n.sources,
              updatedAt: new Date().toISOString(),
            }
          : n,
      ),
    );
  };

  const handleRequestReplaceNote = (
    noteId: string,
    result: AiAssistResponse,
    format: NoteFormat,
    items: AiGeneratedItem[],
  ) => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return;
    setConfirmState({
      title: `Replace "${target.title.trim() || 'Untitled note'}"?`,
      description: `This will replace the current contents with ${items.length} generated ${items.length === 1 ? 'item' : 'items'}.`,
      confirmLabel: 'Replace content',
      tone: 'default',
      onConfirm: () => {
        mutateWithUndo((prev) =>
          prev.map((n) =>
            n.id === noteId
              ? {
                  ...n,
                  format,
                  content: '',
                  items: toListItems(items),
                  aiSummary: result.summary || n.aiSummary,
                  sources: result.sources.length > 0 ? result.sources : n.sources,
                  updatedAt: new Date().toISOString(),
                }
              : n,
          ),
        );
        setConfirmState(null);
        setAiContext(null);
        showToast('Note updated.', true);
      },
    });
  };

  const handleSendNoteToWatchList = (note: Note) => {
    const incoming: AiGeneratedItem[] = note.items.map((i, idx) => ({
      text: i.text,
      rating: i.rating,
      meta: i.meta,
      rank: idx + 1,
    }));
    handleAppendItemsToNamedList({
      targetName: 'Watch List',
      items: incoming,
      format: 'checklist',
      isWatchList: true,
    });
  };

  const handleAddManualWatchItem = (noteId: string | null, text: string, rating?: string) => {
    if (!noteId) {
      handleAppendItemsToNamedList({
        targetName: 'Watch List',
        items: [{ text, rating }],
        format: 'checklist',
        isWatchList: true,
      });
      return;
    }
    setNotes((prev) =>
      prev.map((n) => {
        if (n.id !== noteId) return n;
        return {
          ...n,
          items: [
            { id: createId('item'), text, checked: false, ...(rating ? { rating } : {}), rank: 1 },
            ...n.items.map((item, idx) => ({ ...item, rank: idx + 2 })),
          ],
          updatedAt: new Date().toISOString(),
        };
      }),
    );
  };

  const handleRequestClearWatched = (note: Note) => {
    const watchedCount = note.items.filter((i) => i.checked).length;
    setConfirmState({
      title: `Remove ${watchedCount} watched ${watchedCount === 1 ? 'item' : 'items'}?`,
      description: `This clears all checked titles from "${note.title || 'Watch List'}".`,
      confirmLabel: 'Remove watched',
      tone: 'danger',
      onConfirm: () => {
        mutateWithUndo((prev) =>
          prev.map((n) =>
            n.id === note.id
              ? {
                  ...n,
                  items: n.items.filter((i) => !i.checked).map((item, idx) => ({ ...item, rank: idx + 1 })),
                  updatedAt: new Date().toISOString(),
                }
              : n,
          ),
        );
        setConfirmState(null);
        showToast(`Removed ${watchedCount} watched items.`, true);
      },
    });
  };

  const handleImportNotes = (imported: Note[]) => {
    mutateWithUndo((prev) => [...imported, ...prev]);
    setActiveView('notes');
    showToast(`Imported ${imported.length} ${imported.length === 1 ? 'note' : 'notes'}.`, true);
  };

  const handleToggleSelectNote = (noteId: string) => {
    setSelectedNoteIds((prev) => {
      const next = new Set(prev);
      if (next.has(noteId)) next.delete(noteId);
      else next.add(noteId);
      return next;
    });
  };

  const renderGrid = (list: Note[]) => (
    <div
      className={
        layoutMode === 'grid'
          ? 'columns-1 sm:columns-2 xl:columns-3 2xl:columns-4 gap-4 space-y-4'
          : 'mx-auto max-w-2xl space-y-3'
      }
    >
      {list.map((note) => (
        <NoteCard
          key={note.id}
          note={note}
          selectionMode={selectionMode}
          selected={selectedNoteIds.has(note.id)}
          onToggleSelect={handleToggleSelectNote}
          onOpen={(n) => setEditingNoteId(n.id)}
          onTogglePin={handleTogglePin}
          onToggleArchive={handleToggleArchive}
          onRequestDelete={handleRequestDelete}
          onToggleItem={handleToggleItem}
          onCopyForKeep={(n) => void handleCopyForKeep(n)}
          onRunAi={(n, mode) => setAiContext({ mode, noteId: n.id })}
          onSendToWatchList={handleSendNoteToWatchList}
        />
      ))}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-stone-50 text-stone-900">
      <Sidebar
        activeView={activeView}
        activeLabel={activeLabel}
        labels={allLabels}
        counts={counts}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSelectView={(view, label) => {
          setActiveView(view);
          setActiveLabel(label ?? null);
          setSelectionMode(false);
          setSelectedNoteIds(new Set());
        }}
        onAddLabel={(label) => {
          if (!allLabels.includes(label)) {
            setCustomLabels((prev) => [...prev, label]);
          }
          setActiveView('label');
          setActiveLabel(label);
        }}
        onOpenImport={() => setImportOpen(true)}
        onExportNotes={() => {
          exportNotesAsJson(notes);
          showToast('Exported notes backup as JSON.');
        }}
        hasNotes={notes.length > 0}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          title={viewTitle}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenAi={() =>
            setAiContext({
              mode: activeView === 'summaries' ? 'summarize' : activeView === 'checklists' ? 'tasks' : 'curate',
              defaultAutoAddWatchList: activeView === 'watchlist',
            })
          }
        />

        <main className="flex-1 px-4 sm:px-6 lg:px-10 py-6 sm:py-8 space-y-7 max-w-[1600px] w-full mx-auto">
          {!noticeDismissed && (
            <div className="flex items-start sm:items-center justify-between gap-3 rounded-lg border border-stone-200 bg-white px-4 py-2.5 text-xs text-stone-600">
              <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                <Info className="h-4 w-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
                <p className="leading-relaxed">
                  Notes are saved locally in this browser. Direct Google Keep sync requires a Google Workspace enterprise account—use{' '}
                  <button
                    type="button"
                    onClick={() => setImportOpen(true)}
                    className="font-medium text-stone-900 underline underline-offset-2 hover:text-amber-700"
                  >
                    Import from Keep
                  </button>{' '}
                  or Copy for Keep anytime.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNoticeDismissed(true);
                  saveNoticeDismissed(true);
                }}
                aria-label="Dismiss notice"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {activeView === 'watchlist' ? (
            <WatchListView
              watchListNotes={watchListNotes}
              onToggleItem={handleToggleItem}
              onRemoveItem={handleRemoveItem}
              onAddManualItem={handleAddManualWatchItem}
              onChangeFormat={(noteId, format) => {
                setNotes((prev) => prev.map((n) => (n.id === noteId ? convertNoteFormat(n, format) : n)));
              }}
              onCopyForKeep={(note, onlyUnwatched) => void handleCopyWatchList(note, onlyUnwatched)}
              onRequestClearWatched={handleRequestClearWatched}
              onOpenAiCurate={(prompt) =>
                setAiContext({
                  mode: 'curate',
                  initialPrompt: prompt ?? '',
                  defaultAutoAddWatchList: true,
                  defaultFormat: 'checklist',
                })
              }
            />
          ) : (
            <>
              {activeView !== 'archive' && (
                <NoteComposer
                  defaultLabel={activeView === 'label' ? activeLabel : null}
                  onCreateNote={handleCreateNote}
                  onOpenAiFromDraft={({ draftTitle, draftContent, draftFormat, draftItems, onApply }) => {
                    const combined = [
                      draftTitle.trim(),
                      draftFormat === 'text'
                        ? draftContent.trim()
                        : draftItems.map((i) => `- ${i.text}`).join('\n'),
                    ]
                      .filter(Boolean)
                      .join('\n');
                    setAiContext({
                      mode: draftContent.trim().length > 80 ? 'summarize' : 'curate',
                      initialPrompt: combined,
                      onDraftApply: onApply,
                    });
                  }}
                />
              )}

              {/* Workspace utility bar */}
              {visibleNotes.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-stone-500 tabular-nums">
                    <span>
                      {visibleNotes.length} {visibleNotes.length === 1 ? 'note' : 'notes'}
                    </span>
                    {pinnedNotes.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{pinnedNotes.length} pinned</span>
                      </>
                    )}
                    {selectionMode && selectedNoteIds.size > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-amber-800">{selectedNoteIds.size} selected</span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {selectionMode ? (
                      <>
                        <button
                          type="button"
                          disabled={selectedNoteIds.size === 0}
                          onClick={() =>
                            setAiContext({
                              mode: 'summarize',
                              noteIds: Array.from(selectedNoteIds),
                            })
                          }
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-amber-600 px-3 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-40 whitespace-nowrap"
                        >
                          <FileText className="h-3.5 w-3.5" />
                          <span>Summarize selected</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectionMode(false);
                            setSelectedNoteIds(new Set());
                          }}
                          className="inline-flex h-8 items-center rounded-lg border border-stone-200 bg-white px-3 text-xs font-medium text-stone-600 hover:text-stone-900"
                        >
                          Cancel
                        </button>
                      </>
                    ) : (
                      activeView !== 'archive' &&
                      visibleNotes.length >= 2 && (
                        <button
                          type="button"
                          onClick={() => setSelectionMode(true)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-medium text-stone-600 hover:bg-stone-50 hover:text-stone-900 transition-colors whitespace-nowrap"
                        >
                          <CheckSquare className="h-3.5 w-3.5 text-stone-400" />
                          <span>Select</span>
                        </button>
                      )
                    )}

                    <div className="inline-flex items-center rounded-lg bg-stone-200/70 p-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setLayoutMode('grid');
                          saveLayoutMode('grid');
                        }}
                        aria-label="Grid layout"
                        title="Grid layout"
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
                          layoutMode === 'grid'
                            ? 'bg-white text-stone-900 shadow-2xs'
                            : 'text-stone-500 hover:text-stone-900'
                        }`}
                      >
                        <LayoutGrid className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setLayoutMode('list');
                          saveLayoutMode('list');
                        }}
                        aria-label="List layout"
                        title="List layout"
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
                          layoutMode === 'list'
                            ? 'bg-white text-stone-900 shadow-2xs'
                            : 'text-stone-500 hover:text-stone-900'
                        }`}
                      >
                        <ListIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Notes grids or empty state */}
              {visibleNotes.length === 0 ? (
                <div className="mx-auto max-w-3xl py-10 sm:py-14">
                  <div className="text-center max-w-md mx-auto">
                    <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-400">
                      <StickyNote className="h-5 w-5" />
                    </div>
                    <h2 className="font-display text-lg font-semibold text-stone-900">
                      {searchQuery.trim()
                        ? 'No matching notes'
                        : activeView === 'archive'
                          ? 'Archive is empty'
                          : activeView === 'summaries'
                            ? 'No summaries yet'
                            : activeView === 'checklists'
                              ? 'No task lists yet'
                              : 'Start a note or ask AI to build one'}
                    </h2>
                    <p className="mt-1.5 text-sm text-stone-500 leading-relaxed">
                      {searchQuery.trim()
                        ? `Nothing matched "${searchQuery}". Try a different title, label, or rating.`
                        : activeView === 'notes'
                          ? 'Capture quick thoughts above, import existing notes from Google Keep, or generate a curated list with one click.'
                          : 'Use the AI Assistant or note toolbar to populate this view.'}
                    </p>
                  </div>

                  {!searchQuery.trim() && activeView === 'notes' && (
                    <div className="mt-8 space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {EMPTY_STARTERS.map((starter) => (
                          <button
                            key={starter.label}
                            type="button"
                            onClick={() =>
                              setAiContext({
                                mode: starter.mode,
                                initialPrompt: starter.prompt,
                                defaultAutoAddWatchList: starter.autoWatchList,
                                defaultFormat: starter.format,
                              })
                            }
                            className="group flex items-start justify-between gap-3 rounded-xl border border-stone-200 bg-white p-4 text-left hover:border-amber-300 hover:shadow-[0_2px_8px_rgba(28,25,23,0.04)] transition-all"
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="text-sm font-semibold text-stone-900 group-hover:text-amber-900">
                                {starter.label}
                              </div>
                              <div className="text-xs text-stone-500">{starter.detail}</div>
                            </div>
                            <Wand2 className="h-4 w-4 text-stone-300 group-hover:text-amber-600 shrink-0 mt-0.5 transition-colors" />
                          </button>
                        ))}
                      </div>

                      <div className="text-center pt-1">
                        <button
                          type="button"
                          onClick={() => setImportOpen(true)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500 hover:text-stone-900 transition-colors"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          <span>Or import notes from Google Keep Takeout</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-8">
                  {pinnedNotes.length > 0 && (
                    <section className="space-y-3" aria-label="Pinned notes">
                      <h2 className="text-xs font-medium text-stone-500">Pinned</h2>
                      {renderGrid(pinnedNotes)}
                    </section>
                  )}

                  {otherNotes.length > 0 && (
                    <section className="space-y-3" aria-label={pinnedNotes.length > 0 ? 'Other notes' : 'Notes'}>
                      {pinnedNotes.length > 0 && <h2 className="text-xs font-medium text-stone-500">Others</h2>}
                      {renderGrid(otherNotes)}
                    </section>
                  )}
                </div>
              )}
            </>
          )}
        </main>
      </div>

      <NoteEditorModal
        note={editingNote}
        allLabels={allLabels}
        onClose={() => setEditingNoteId(null)}
        onUpdate={handleUpdateNote}
        onRequestDelete={handleRequestDelete}
        onCopyForKeep={(n, style) => void handleCopyForKeep(n, style)}
        onRunAi={(n, mode) => setAiContext({ mode, noteId: n.id })}
        onSendToWatchList={handleSendNoteToWatchList}
      />

      <AiAssistantDrawer
        context={aiContext}
        notes={notes}
        onClose={() => setAiContext(null)}
        onSaveAsNewNote={handleSaveAiAsNewNote}
        onAttachSummaryToNote={handleAttachSummaryToNote}
        onAppendItemsToNamedList={handleAppendItemsToNamedList}
        onRequestReplaceNote={handleRequestReplaceNote}
        onUndoLastMutation={handleUndo}
        onOpenWatchList={() => setActiveView('watchlist')}
        onNotify={(msg) => showToast(msg)}
      />

      <ImportKeepModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImport={handleImportNotes}
      />

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title ?? ''}
        description={confirmState?.description ?? ''}
        confirmLabel={confirmState?.confirmLabel}
        tone={confirmState?.tone}
        onConfirm={() => confirmState?.onConfirm()}
        onCancel={() => setConfirmState(null)}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 flex items-center gap-3 rounded-lg bg-stone-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg max-w-[92vw]"
        >
          <span className="truncate">{toast.message}</span>
          {toast.canUndo && (
            <button
              type="button"
              onClick={handleUndo}
              className="inline-flex items-center gap-1 font-semibold text-amber-300 hover:text-amber-200 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Undo</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-stone-400 hover:text-white shrink-0"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
