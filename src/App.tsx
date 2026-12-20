import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  CheckSquare,
  Cloud,
  FileText,
  Info,
  LayoutGrid,
  List as ListIcon,
  Loader2,
  RotateCcw,
  StickyNote,
  Upload,
  Wand2,
  WifiOff,
  X,
} from 'lucide-react';
import { AiAssistantDrawer } from './components/AiAssistantDrawer';
import { AuthGate } from './components/AuthGate';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ImportKeepModal } from './components/ImportKeepModal';
import { NoteCard } from './components/NoteCard';
import { NoteComposer } from './components/NoteComposer';
import { NoteEditorModal } from './components/NoteEditorModal';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { WatchListView } from './components/WatchListView';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  auth,
  isQuotaExceededError,
  signInWithGoogle,
  signOutUser,
  testFirestoreConnection,
} from './lib/firebase';
import {
  addCloudNoteItems,
  createCloudNote,
  deleteCloudNote,
  deleteCloudNoteItems,
  ensureUserProfile,
  fetchNoteItems,
  migrateLocalNotesToCloud,
  replaceCloudNoteFormatAndItems,
  subscribeToNoteItems,
  subscribeToNotes,
  toggleCloudNoteItem,
  updateCloudNoteAiSummary,
  updateCloudNoteItem,
  updateCloudNoteMetadata,
  updateCloudNoteStatus,
  updateUserPreferences,
} from './services/firestoreService';
import type {
  AiAssistContext,
  AiAssistResponse,
  AiGeneratedItem,
  AiMode,
  Note,
  NoteFormat,
  NoteListItem,
  UserProfile,
  WorkspaceView,
} from './types/notes';
import { exportNotesAsJson } from './utils/keepImport';
import {
  copyTextToClipboard,
  createId,
  formatNoteForKeep,
  isWatchListNote,
  listItemsToText,
  mergeUniqueListItems,
  noteHasSearchMatch,
  textToListItems,
  toListItems,
} from './utils/noteHelpers';
import { loadNotes, saveNotes } from './utils/storage';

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

interface UndoAction {
  run: () => Promise<void>;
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

function extractReadableError(err: unknown): string {
  if (isQuotaExceededError(err)) {
    return 'Daily cloud quota reached. Changes will resume when quota resets at midnight Pacific.';
  }
  if (err instanceof Error) {
    try {
      const parsed = JSON.parse(err.message) as { error?: string };
      if (typeof parsed.error === 'string') return parsed.error;
    } catch {
      // ignore
    }
    return err.message;
  }
  return 'Could not sync with cloud storage.';
}

export default function App() {
  const isOnline = useOnlineStatus();

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [notes, setNotes] = useState<Note[]>([]);
  const [itemsByNoteId, setItemsByNoteId] = useState<Record<string, NoteListItem[]>>({});
  const [loadedItemNoteIds, setLoadedItemNoteIds] = useState<Set<string>>(new Set());
  const [loadingNotes, setLoadingNotes] = useState(true);
  const [loadingItemsFor, setLoadingItemsFor] = useState<string | null>(null);
  const [cloudError, setCloudError] = useState<string | null>(null);

  const [pendingLocalNotes, setPendingLocalNotes] = useState<Note[]>(() => loadNotes());
  const [isMigrating, setIsMigrating] = useState(false);

  const [activeView, setActiveView] = useState<WorkspaceView>('notes');
  const [activeLabel, setActiveLabel] = useState<string | null>(null);
  const [activeWatchListId, setActiveWatchListId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedNoteIds, setSelectedNoteIds] = useState<Set<string>>(new Set());

  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [aiContext, setAiContext] = useState<AiAssistContext | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const undoActionRef = useRef<UndoAction | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, canUndo = false) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ id: createId('toast'), message, canUndo });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 4500);
  }, []);

  const reportError = useCallback(
    (err: unknown) => {
      console.error(err);
      showToast(extractReadableError(err));
    },
    [showToast],
  );

  // Startup connection check + Auth listener
  useEffect(() => {
    void testFirestoreConnection();

    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setCloudError(null);
      if (!nextUser) {
        setUserProfile(null);
        setNotes([]);
        setItemsByNoteId({});
        setLoadedItemNoteIds(new Set());
        setLoadingNotes(false);
        setAuthReady(true);
        return;
      }

      setLoadingNotes(true);
      try {
        const profile = await ensureUserProfile(nextUser);
        setUserProfile(profile);
      } catch (err) {
        console.error('Failed to load user profile:', err);
        setCloudError(extractReadableError(err));
      } finally {
        setAuthReady(true);
      }
    });

    return unsubscribe;
  }, []);

  // Subscribe to cloud notes for the authenticated user
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid) return;
    setLoadingNotes(true);
    const unsubscribe = subscribeToNotes(
      uid,
      (cloudNotes) => {
        setNotes(cloudNotes);
        setLoadingNotes(false);
        setCloudError(null);
      },
      (err) => {
        setLoadingNotes(false);
        setCloudError(extractReadableError(err));
      },
    );
    return unsubscribe;
  }, [authReady, uid]);

  // Merge subcollection items into notes when loaded
  const hydratedNotes = useMemo(() => {
    return notes.map((note) => {
      if (note.format === 'text') return { ...note, items: [], itemsLoaded: true };
      const loaded = loadedItemNoteIds.has(note.id);
      if (loaded) {
        return {
          ...note,
          items: itemsByNoteId[note.id] ?? [],
          itemsLoaded: true,
        };
      }
      return {
        ...note,
        items: note.previewItems ?? note.items,
        itemsLoaded: false,
      };
    });
  }, [notes, itemsByNoteId, loadedItemNoteIds]);

  const activeNotes = useMemo(() => hydratedNotes.filter((n) => !n.archived), [hydratedNotes]);
  const watchListNotes = useMemo(() => activeNotes.filter(isWatchListNote), [activeNotes]);

  // Determine which single note's subcollection items should stay live-synced
  const focusedItemNoteId = useMemo(() => {
    if (editingNoteId) {
      const target = notes.find((n) => n.id === editingNoteId);
      if (target && target.format !== 'text') return target.id;
    }
    if (activeView === 'watchlist' && watchListNotes.length > 0) {
      const match = watchListNotes.find((n) => n.id === activeWatchListId) ?? watchListNotes[0];
      if (match && match.format !== 'text') return match.id;
    }
    return null;
  }, [editingNoteId, activeView, activeWatchListId, notes, watchListNotes]);

  useEffect(() => {
    if (!authReady || !uid || !focusedItemNoteId) {
      setLoadingItemsFor(null);
      return;
    }
    setLoadingItemsFor(focusedItemNoteId);
    const unsubscribe = subscribeToNoteItems(
      uid,
      focusedItemNoteId,
      (items) => {
        setItemsByNoteId((prev) => ({ ...prev, [focusedItemNoteId]: items }));
        setLoadedItemNoteIds((prev) => {
          if (prev.has(focusedItemNoteId)) return prev;
          const next = new Set(prev);
          next.add(focusedItemNoteId);
          return next;
        });
        setLoadingItemsFor((cur) => (cur === focusedItemNoteId ? null : cur));
      },
      (err) => {
        setLoadingItemsFor((cur) => (cur === focusedItemNoteId ? null : cur));
        reportError(err);
      },
    );
    return unsubscribe;
  }, [authReady, uid, focusedItemNoteId, reportError]);

  const ensureFullItems = useCallback(
    async (noteId: string): Promise<NoteListItem[]> => {
      const target = notes.find((n) => n.id === noteId);
      if (!target || target.format === 'text') return [];
      if (loadedItemNoteIds.has(noteId)) {
        return itemsByNoteId[noteId] ?? [];
      }
      if (!uid) return target.items;
      const fetched = await fetchNoteItems(uid, noteId);
      setItemsByNoteId((prev) => ({ ...prev, [noteId]: fetched }));
      setLoadedItemNoteIds((prev) => new Set(prev).add(noteId));
      return fetched;
    },
    [notes, loadedItemNoteIds, itemsByNoteId, uid],
  );

  // Preload full items when AI Assistant opens against a specific note
  useEffect(() => {
    if (!uid || !aiContext) return;
    const idsToLoad = new Set<string>();
    if (aiContext.noteId) idsToLoad.add(aiContext.noteId);
    for (const id of aiContext.noteIds ?? []) idsToLoad.add(id);
    for (const id of idsToLoad) {
      const target = notes.find((n) => n.id === id);
      if (target && target.format !== 'text' && !loadedItemNoteIds.has(id)) {
        void ensureFullItems(id).catch(reportError);
      }
    }
  }, [uid, aiContext, notes, loadedItemNoteIds, ensureFullItems, reportError]);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      console.error('Google sign-in failed:', err);
      setAuthError('Sign-in was cancelled or blocked. Please allow pop-ups and try again.');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutUser();
      setEditingNoteId(null);
      setAiContext(null);
    } catch (err) {
      reportError(err);
    }
  };

  const handleUndo = useCallback(async () => {
    const action = undoActionRef.current;
    if (!action) return;
    undoActionRef.current = null;
    try {
      await action.run();
      showToast('Change undone.');
    } catch (err) {
      reportError(err);
    }
  }, [showToast, reportError]);

  const handleMigrateLocalNotes = async () => {
    if (!uid || pendingLocalNotes.length === 0) return;
    setIsMigrating(true);
    try {
      const migrated = await migrateLocalNotesToCloud(uid, pendingLocalNotes);
      saveNotes([]);
      setPendingLocalNotes([]);
      showToast(`Moved ${migrated} local ${migrated === 1 ? 'note' : 'notes'} to your cloud workspace.`);
    } catch (err) {
      reportError(err);
    } finally {
      setIsMigrating(false);
    }
  };

  const customLabels = userProfile?.customLabels ?? [];
  const layoutMode = userProfile?.layoutMode ?? 'grid';
  const noticeDismissed = userProfile?.noticeDismissed ?? false;

  const allLabels = useMemo(() => {
    const set = new Set<string>(customLabels);
    for (const note of hydratedNotes) {
      for (const l of note.labels) {
        if (l.trim()) set.add(l.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [hydratedNotes, customLabels]);

  const counts = useMemo(
    () => ({
      notes: activeNotes.length,
      watchListItems: watchListNotes.reduce((sum, n) => sum + (n.itemCount ?? n.items.length), 0),
      checklists: activeNotes.filter((n) => n.format !== 'text').length,
      summaries: activeNotes.filter((n) => Boolean(n.aiSummary || n.labels.includes('Summary'))).length,
      archive: hydratedNotes.filter((n) => n.archived).length,
    }),
    [activeNotes, watchListNotes, hydratedNotes],
  );

  const visibleNotes = useMemo(() => {
    let base: Note[];
    switch (activeView) {
      case 'archive':
        base = hydratedNotes.filter((n) => n.archived);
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
    return searchQuery.trim() ? base.filter((n) => noteHasSearchMatch(n, searchQuery)) : base;
  }, [activeView, activeLabel, hydratedNotes, activeNotes, watchListNotes, searchQuery]);

  const pinnedNotes = useMemo(
    () => (activeView === 'archive' ? [] : visibleNotes.filter((n) => n.pinned)),
    [visibleNotes, activeView],
  );
  const otherNotes = useMemo(
    () => (activeView === 'archive' ? visibleNotes : visibleNotes.filter((n) => !n.pinned)),
    [visibleNotes, activeView],
  );

  const editingNote = useMemo(
    () => (editingNoteId ? hydratedNotes.find((n) => n.id === editingNoteId) ?? null : null),
    [editingNoteId, hydratedNotes],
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

  // ── Cloud Mutations ─────────────────────────────────────────────────────────
  const handleCreateNote = (draft: Omit<Note, 'id' | 'createdAt' | 'updatedAt'>) => {
    if (!uid) return;
    void createCloudNote(uid, draft).catch(reportError);
  };

  const handleUpdateStatus = (noteId: string, status: { pinned?: boolean; archived?: boolean }) => {
    if (!uid) return;
    const prev = notes.find((n) => n.id === noteId);
    void updateCloudNoteStatus(uid, noteId, status)
      .then(() => {
        if (status.archived !== undefined && prev) {
          undoActionRef.current = {
            run: () => updateCloudNoteStatus(uid, noteId, { archived: prev.archived, pinned: prev.pinned }),
          };
          showToast(status.archived ? 'Note archived.' : 'Note restored.', true);
        }
      })
      .catch(reportError);
  };

  const handleUpdateMetadata = (
    noteId: string,
    meta: Partial<Pick<Note, 'title' | 'content' | 'format' | 'labels' | 'color' | 'isWatchList'>>,
  ) => {
    if (!uid) return;
    void updateCloudNoteMetadata(uid, noteId, meta).catch(reportError);
  };

  const handleDismissSummary = (noteId: string) => {
    if (!uid) return;
    void updateCloudNoteAiSummary(uid, noteId, null).catch(reportError);
  };

  const handleConvertFormat = (note: Note, target: NoteFormat) => {
    if (!uid || note.format === target) return;
    void (async () => {
      try {
        const currentItems = await ensureFullItems(note.id);
        if (target === 'text') {
          const fromItems = listItemsToText(currentItems, 'bullets');
          const combined = [note.content.trim(), fromItems].filter(Boolean).join('\n\n');
          await replaceCloudNoteFormatAndItems(uid, note.id, 'text', combined, []);
          setItemsByNoteId((prev) => ({ ...prev, [note.id]: [] }));
        } else if (note.format === 'text') {
          const parsed = textToListItems(note.content);
          await replaceCloudNoteFormatAndItems(uid, note.id, target, '', parsed);
          setItemsByNoteId((prev) => ({ ...prev, [note.id]: parsed }));
          setLoadedItemNoteIds((prev) => new Set(prev).add(note.id));
        } else {
          await updateCloudNoteMetadata(uid, note.id, { format: target });
        }
      } catch (err) {
        reportError(err);
      }
    })();
  };

  const handleRequestDelete = (note: Note) => {
    if (!uid) return;
    setConfirmState({
      title: 'Delete note?',
      description: `"${note.title.trim() || 'Untitled note'}" will be permanently deleted from your cloud workspace.`,
      confirmLabel: 'Delete',
      tone: 'danger',
      onConfirm: () => {
        setConfirmState(null);
        void (async () => {
          try {
            const snapshotItems = note.format === 'text' ? [] : await ensureFullItems(note.id);
            await deleteCloudNote(uid, note.id);
            if (editingNoteId === note.id) setEditingNoteId(null);
            undoActionRef.current = {
              run: async () => {
                await createCloudNote(uid, {
                  id: note.id,
                  title: note.title,
                  content: note.content,
                  format: note.format,
                  items: snapshotItems,
                  labels: note.labels,
                  color: note.color,
                  pinned: note.pinned,
                  archived: note.archived,
                  isWatchList: note.isWatchList,
                  aiSummary: note.aiSummary,
                  aiSummaryBullets: note.aiSummaryBullets,
                  sources: note.sources,
                });
              },
            };
            showToast('Note deleted.', true);
          } catch (err) {
            reportError(err);
          }
        })();
      },
    });
  };

  const handleToggleItem = (noteId: string, itemId: string) => {
    if (!uid) return;
    void (async () => {
      try {
        const allItems = await ensureFullItems(noteId);
        const target = allItems.find((i) => i.id === itemId);
        if (!target) return;
        const nextAll = allItems.map((i) => (i.id === itemId ? { ...i, checked: !i.checked } : i));
        setItemsByNoteId((prev) => ({ ...prev, [noteId]: nextAll }));
        await toggleCloudNoteItem(uid, noteId, itemId, !target.checked, nextAll);
      } catch (err) {
        reportError(err);
      }
    })();
  };

  const handleAddItem = (noteId: string, item: NoteListItem) => {
    if (!uid) return;
    void (async () => {
      try {
        const allItems = await ensureFullItems(noteId);
        const nextAll = [...allItems, item];
        setItemsByNoteId((prev) => ({ ...prev, [noteId]: nextAll }));
        await addCloudNoteItems(uid, noteId, [item], nextAll);
      } catch (err) {
        reportError(err);
      }
    })();
  };

  const handleUpdateItem = (noteId: string, updatedItem: NoteListItem) => {
    if (!uid) return;
    void (async () => {
      try {
        const allItems = await ensureFullItems(noteId);
        const nextAll = allItems.map((i) => (i.id === updatedItem.id ? updatedItem : i));
        setItemsByNoteId((prev) => ({ ...prev, [noteId]: nextAll }));
        await updateCloudNoteItem(uid, noteId, updatedItem, nextAll);
      } catch (err) {
        reportError(err);
      }
    })();
  };

  const handleDeleteItem = (noteId: string, itemId: string) => {
    if (!uid) return;
    void (async () => {
      try {
        const allItems = await ensureFullItems(noteId);
        const nextAll = allItems.filter((i) => i.id !== itemId);
        setItemsByNoteId((prev) => ({ ...prev, [noteId]: nextAll }));
        await deleteCloudNoteItems(uid, noteId, [itemId], nextAll);
      } catch (err) {
        reportError(err);
      }
    })();
  };

  const handleCopyForKeep = async (note: Note, style: 'bullets' | 'keep-checklist' = 'bullets') => {
    try {
      const fullItems = note.format === 'text' ? [] : await ensureFullItems(note.id);
      const text = formatNoteForKeep({ ...note, items: fullItems }, style);
      const ok = await copyTextToClipboard(text);
      showToast(ok ? 'Copied bullet list—ready to paste into Google Keep.' : 'Could not access clipboard.');
    } catch (err) {
      reportError(err);
    }
  };

  const handleCopyWatchList = async (note: Note, onlyUnwatched: boolean) => {
    try {
      const fullItems = await ensureFullItems(note.id);
      const subsetItems = onlyUnwatched ? fullItems.filter((i) => !i.checked) : fullItems;
      const text = formatNoteForKeep({ ...note, items: subsetItems }, 'bullets');
      const ok = await copyTextToClipboard(text);
      showToast(
        ok
          ? `Copied ${subsetItems.length} ${onlyUnwatched ? 'unwatched ' : ''}items for Google Keep.`
          : 'Could not access clipboard.',
      );
    } catch (err) {
      reportError(err);
    }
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

    if (!uid) {
      return { noteTitle: cleanName, addedCount: 0, skippedCount: 0, canUndo: false };
    }

    if (existing) {
      void (async () => {
        try {
          const existingItems = existing.format === 'text' ? [] : await ensureFullItems(existing.id);
          const { merged, addedCount } = mergeUniqueListItems(existingItems, params.items);
          const addedOnly = merged.slice(existingItems.length);
          const labels = isWL && !existing.labels.includes('Watch List') ? [...existing.labels, 'Watch List'] : existing.labels;
          await addCloudNoteItems(uid, existing.id, addedOnly, merged, {
            format: existing.format === 'text' ? params.format : existing.format,
            labels,
            isWatchList: existing.isWatchList || isWL,
            sources: params.sources,
          });
          setItemsByNoteId((prev) => ({ ...prev, [existing.id]: merged }));
          setLoadedItemNoteIds((prev) => new Set(prev).add(existing.id));
          undoActionRef.current = {
            run: async () => {
              await deleteCloudNoteItems(
                uid,
                existing.id,
                addedOnly.map((i) => i.id),
                existingItems,
              );
              setItemsByNoteId((prev) => ({ ...prev, [existing.id]: existingItems }));
            },
          };
          showToast(
            `Saved ${addedCount} ${addedCount === 1 ? 'item' : 'items'} to ${existing.title || cleanName}.`,
            true,
          );
        } catch (err) {
          reportError(err);
        }
      })();
      return { noteTitle: existing.title || cleanName, addedCount: params.items.length, skippedCount: 0, canUndo: true };
    }

    const newNoteId = createId('note');
    const newItems = toListItems(params.items);
    void createCloudNote(uid, {
      id: newNoteId,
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
    })
      .then(() => {
        undoActionRef.current = {
          run: () => deleteCloudNote(uid, newNoteId),
        };
        showToast(`Created "${cleanName}" with ${newItems.length} items.`, true);
      })
      .catch(reportError);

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
    if (!uid) return;
    const listItems = params.format === 'text' ? [] : toListItems(params.items);
    void createCloudNote(uid, {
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
    }).catch(reportError);
  };

  const handleAttachSummaryToNote = (
    noteId: string,
    summary: string,
    bullets: string[],
    sources: AiAssistResponse['sources'],
  ) => {
    if (!uid) return;
    void updateCloudNoteAiSummary(uid, noteId, summary, bullets, sources).catch(reportError);
  };

  const handleRequestReplaceNote = (
    noteId: string,
    result: AiAssistResponse,
    format: NoteFormat,
    items: AiGeneratedItem[],
  ) => {
    if (!uid) return;
    const target = notes.find((n) => n.id === noteId);
    if (!target) return;
    setConfirmState({
      title: `Replace "${target.title.trim() || 'Untitled note'}"?`,
      description: `This will replace the current contents with ${items.length} generated ${items.length === 1 ? 'item' : 'items'}.`,
      confirmLabel: 'Replace content',
      tone: 'default',
      onConfirm: () => {
        setConfirmState(null);
        setAiContext(null);
        const nextItems = toListItems(items);
        void replaceCloudNoteFormatAndItems(uid, noteId, format, '', nextItems, {
          aiSummary: result.summary || target.aiSummary,
          sources: result.sources,
        })
          .then(() => {
            setItemsByNoteId((prev) => ({ ...prev, [noteId]: nextItems }));
            setLoadedItemNoteIds((prev) => new Set(prev).add(noteId));
            showToast('Note updated.');
          })
          .catch(reportError);
      },
    });
  };

  const handleSendNoteToWatchList = (note: Note) => {
    void (async () => {
      try {
        const fullItems = await ensureFullItems(note.id);
        handleAppendItemsToNamedList({
          targetName: 'Watch List',
          items: fullItems.map((i, idx) => ({
            text: i.text,
            rating: i.rating,
            meta: i.meta,
            rank: idx + 1,
          })),
          format: 'checklist',
          isWatchList: true,
        });
      } catch (err) {
        reportError(err);
      }
    })();
  };

  const handleAddManualWatchItem = (noteId: string | null, text: string, rating?: string) => {
    if (!uid) return;
    if (!noteId) {
      handleAppendItemsToNamedList({
        targetName: 'Watch List',
        items: [{ text, rating }],
        format: 'checklist',
        isWatchList: true,
      });
      return;
    }
    void (async () => {
      try {
        const allItems = await ensureFullItems(noteId);
        const newItem: NoteListItem = {
          id: createId('item'),
          text,
          checked: false,
          ...(rating ? { rating } : {}),
          rank: allItems.length + 1,
        };
        const nextAll = [...allItems, newItem];
        setItemsByNoteId((prev) => ({ ...prev, [noteId]: nextAll }));
        await addCloudNoteItems(uid, noteId, [newItem], nextAll);
      } catch (err) {
        reportError(err);
      }
    })();
  };

  const handleRequestClearWatched = (note: Note) => {
    if (!uid) return;
    const watchedCount = note.itemsLoaded
      ? note.items.filter((i) => i.checked).length
      : (note.checkedCount ?? 0);
    setConfirmState({
      title: `Remove ${watchedCount} watched ${watchedCount === 1 ? 'item' : 'items'}?`,
      description: `This clears all checked titles from "${note.title || 'Watch List'}".`,
      confirmLabel: 'Remove watched',
      tone: 'danger',
      onConfirm: () => {
        setConfirmState(null);
        void (async () => {
          try {
            const allItems = await ensureFullItems(note.id);
            const removedIds = allItems.filter((i) => i.checked).map((i) => i.id);
            const remaining = allItems.filter((i) => !i.checked);
            await deleteCloudNoteItems(uid, note.id, removedIds, remaining);
            setItemsByNoteId((prev) => ({ ...prev, [note.id]: remaining }));
            showToast(`Removed ${removedIds.length} watched items.`);
          } catch (err) {
            reportError(err);
          }
        })();
      },
    });
  };

  const handleImportNotes = (imported: Note[]) => {
    if (!uid) return;
    void migrateLocalNotesToCloud(uid, imported)
      .then((count) => {
        setActiveView('notes');
        showToast(`Imported ${count} ${count === 1 ? 'note' : 'notes'} to cloud.`);
      })
      .catch(reportError);
  };

  const handleExportNotes = () => {
    if (!uid) return;
    void (async () => {
      try {
        const full: Note[] = [];
        for (const note of notes) {
          const items = note.format === 'text' ? [] : await ensureFullItems(note.id);
          full.push({ ...note, items });
        }
        exportNotesAsJson(full);
        showToast('Exported notes backup as JSON.');
      } catch (err) {
        reportError(err);
      }
    })();
  };

  const handleToggleSelectNote = (noteId: string) => {
    setSelectedNoteIds((prev) => {
      const next = new Set(prev);
      if (next.has(noteId)) next.delete(noteId);
      else next.add(noteId);
      return next;
    });
  };

  const handleUpdatePrefs = (prefs: Partial<Pick<UserProfile, 'customLabels' | 'layoutMode' | 'noticeDismissed'>>) => {
    if (!uid || !userProfile) return;
    setUserProfile((prev) => (prev ? { ...prev, ...prefs } : prev));
    void updateUserPreferences(uid, prefs).catch(reportError);
  };

  // Auth loading gate
  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-stone-50">
        <div className="flex items-center gap-2.5 text-sm text-stone-500">
          <Loader2 className="h-4 w-4 animate-spin text-amber-600" />
          <span>Connecting to Pinmark...</span>
        </div>
      </div>
    );
  }

  // Signed-out gate
  if (!user || !userProfile) {
    return <AuthGate onSignIn={() => void handleSignIn()} isSigningIn={isSigningIn} error={authError ?? cloudError} />;
  }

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
          onTogglePin={(id) => handleUpdateStatus(id, { pinned: !note.pinned })}
          onToggleArchive={(id) => handleUpdateStatus(id, { archived: !note.archived, pinned: false })}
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
            handleUpdatePrefs({ customLabels: [...customLabels, label] });
          }
          setActiveView('label');
          setActiveLabel(label);
        }}
        onOpenImport={() => setImportOpen(true)}
        onExportNotes={handleExportNotes}
        hasNotes={hydratedNotes.length > 0}
        userProfile={userProfile}
        onSignOut={() => void handleSignOut()}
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

        <main className="flex-1 px-4 sm:px-6 lg:px-10 py-6 sm:py-8 space-y-6 max-w-[1600px] w-full mx-auto">
          {!isOnline && (
            <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
              <WifiOff className="h-3.5 w-3.5 text-amber-700 shrink-0" />
              <span>Offline — showing cached data. Cloud writes will resume when connected.</span>
            </div>
          )}

          {cloudError && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
              <span>{cloudError}</span>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="font-semibold underline underline-offset-2 whitespace-nowrap"
              >
                Retry
              </button>
            </div>
          )}

          {pendingLocalNotes.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/75 px-4 py-2.5 text-xs text-amber-950">
              <div className="flex items-center gap-2">
                <Cloud className="h-4 w-4 text-amber-700 shrink-0" />
                <span>
                  Found <strong className="tabular-nums">{pendingLocalNotes.length}</strong>{' '}
                  {pendingLocalNotes.length === 1 ? 'note' : 'notes'} saved locally in this browser.
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isMigrating}
                  onClick={() => void handleMigrateLocalNotes()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-50 whitespace-nowrap"
                >
                  {isMigrating && <Loader2 className="h-3 w-3 animate-spin" />}
                  <span>Move to cloud</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    saveNotes([]);
                    setPendingLocalNotes([]);
                  }}
                  className="text-stone-500 hover:text-stone-900 whitespace-nowrap"
                >
                  Skip
                </button>
              </div>
            </div>
          )}

          {!noticeDismissed && (
            <div className="flex items-start sm:items-center justify-between gap-3 rounded-lg border border-stone-200 bg-white px-4 py-2.5 text-xs text-stone-600">
              <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                <Info className="h-4 w-4 text-amber-600 shrink-0 mt-0.5 sm:mt-0" />
                <p className="leading-relaxed">
                  All notes and lists sync automatically to your private Firebase cloud. To bring in notes from Google Keep, use{' '}
                  <button
                    type="button"
                    onClick={() => setImportOpen(true)}
                    className="font-medium text-stone-900 underline underline-offset-2 hover:text-amber-700"
                  >
                    Import from Keep
                  </button>
                  .
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleUpdatePrefs({ noticeDismissed: true })}
                aria-label="Dismiss notice"
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {loadingNotes ? (
            <div className="space-y-6">
              <div className="mx-auto max-w-2xl h-14 rounded-xl border border-stone-200 bg-white animate-pulse" />
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-36 rounded-xl border border-stone-200 bg-white p-4 space-y-3 animate-pulse"
                  >
                    <div className="h-4 w-1/2 rounded bg-stone-200/80" />
                    <div className="h-3 w-full rounded bg-stone-100" />
                    <div className="h-3 w-4/5 rounded bg-stone-100" />
                  </div>
                ))}
              </div>
            </div>
          ) : activeView === 'watchlist' ? (
            <WatchListView
              watchListNotes={watchListNotes}
              itemsLoading={Boolean(loadingItemsFor && focusedItemNoteId === loadingItemsFor)}
              onSelectWatchListNote={(id) => setActiveWatchListId(id)}
              onToggleItem={handleToggleItem}
              onRemoveItem={handleDeleteItem}
              onAddManualItem={handleAddManualWatchItem}
              onChangeFormat={(noteId, format) => {
                const target = hydratedNotes.find((n) => n.id === noteId);
                if (target) handleConvertFormat(target, format);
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
                        onClick={() => handleUpdatePrefs({ layoutMode: 'grid' })}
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
                        onClick={() => handleUpdatePrefs({ layoutMode: 'list' })}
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
        itemsLoading={Boolean(editingNote && loadingItemsFor === editingNote.id)}
        allLabels={allLabels}
        onClose={() => setEditingNoteId(null)}
        onUpdateStatus={handleUpdateStatus}
        onUpdateMetadata={handleUpdateMetadata}
        onDismissSummary={handleDismissSummary}
        onConvertFormat={handleConvertFormat}
        onToggleItem={handleToggleItem}
        onAddItem={handleAddItem}
        onUpdateItem={handleUpdateItem}
        onDeleteItem={handleDeleteItem}
        onRequestDelete={handleRequestDelete}
        onCopyForKeep={(n, style) => void handleCopyForKeep(n, style)}
        onRunAi={(n, mode) => setAiContext({ mode, noteId: n.id })}
        onSendToWatchList={handleSendNoteToWatchList}
      />

      <AiAssistantDrawer
        context={aiContext}
        notes={hydratedNotes}
        onClose={() => setAiContext(null)}
        onSaveAsNewNote={handleSaveAiAsNewNote}
        onAttachSummaryToNote={handleAttachSummaryToNote}
        onAppendItemsToNamedList={handleAppendItemsToNamedList}
        onRequestReplaceNote={handleRequestReplaceNote}
        onUndoLastMutation={() => void handleUndo()}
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
              onClick={() => void handleUndo()}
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
