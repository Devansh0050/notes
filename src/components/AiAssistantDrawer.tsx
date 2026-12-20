import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckSquare,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  List,
  Loader2,
  RotateCcw,
  Search,
  Wand2,
  X,
} from 'lucide-react';
import { runAiAssist } from '../services/aiService';
import type {
  AiAssistContext,
  AiAssistResponse,
  AiGeneratedItem,
  AiMode,
  Note,
  NoteFormat,
  SummaryStyle,
} from '../types/notes';
import { copyTextToClipboard, formatItemLine, parseNumericRating } from '../utils/noteHelpers';

interface AiAssistantDrawerProps {
  context: AiAssistContext | null;
  notes: Note[];
  onClose: () => void;
  onSaveAsNewNote: (params: {
    title: string;
    format: NoteFormat;
    content: string;
    items: AiGeneratedItem[];
    summary?: string;
    bullets?: string[];
    sources?: AiAssistResponse['sources'];
    label?: string;
    isWatchList?: boolean;
  }) => void;
  onAttachSummaryToNote: (noteId: string, summary: string, bullets: string[], sources: AiAssistResponse['sources']) => void;
  onAppendItemsToNamedList: (params: {
    targetName: string;
    items: AiGeneratedItem[];
    format: NoteFormat;
    sources?: AiAssistResponse['sources'];
    isWatchList?: boolean;
  }) => { noteTitle: string; addedCount: number; skippedCount: number; canUndo: boolean };
  onRequestReplaceNote: (noteId: string, result: AiAssistResponse, format: NoteFormat, items: AiGeneratedItem[]) => void;
  onUndoLastMutation: () => void;
  onOpenWatchList: () => void;
  onNotify: (message: string) => void;
}

const CURATE_STARTERS = [
  'Top 100 movies of 2026 with IMDb ratings',
  'Top 25 sci-fi movies with IMDb ratings',
  'Best books of 2026 with ratings',
  '15-minute daily focus checklist',
];

export function AiAssistantDrawer({
  context,
  notes,
  onClose,
  onSaveAsNewNote,
  onAttachSummaryToNote,
  onAppendItemsToNamedList,
  onRequestReplaceNote,
  onUndoLastMutation,
  onOpenWatchList,
  onNotify,
}: AiAssistantDrawerProps) {
  const [mode, setMode] = useState<AiMode>('curate');
  const [prompt, setPrompt] = useState('');
  const [sourceScope, setSourceScope] = useState<string>('custom');
  const [summaryStyle, setSummaryStyle] = useState<SummaryStyle>('bullets');
  const [outputFormat, setOutputFormat] = useState<NoteFormat>('bullets');
  const [useWebSearch, setUseWebSearch] = useState(true);
  const [autoAdd, setAutoAdd] = useState(false);
  const [targetListName, setTargetListName] = useState('Watch List');
  const [customTarget, setCustomTarget] = useState('');

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AiAssistResponse | null>(null);
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());
  const [resultFilter, setResultFilter] = useState('');
  const [sortByRating, setSortByRating] = useState(false);
  const [autoAddBanner, setAutoAddBanner] = useState<{
    noteTitle: string;
    addedCount: number;
    skippedCount: number;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const activeNotes = useMemo(() => notes.filter((n) => !n.archived), [notes]);

  const targetListOptions = useMemo(() => {
    const names = new Set<string>(['Watch List']);
    for (const n of activeNotes) {
      if (n.format !== 'text' && n.title.trim()) {
        names.add(n.title.trim());
      }
    }
    return Array.from(names);
  }, [activeNotes]);

  useEffect(() => {
    if (!context) {
      abortRef.current?.abort();
      setIsLoading(false);
      return;
    }

    setMode(context.mode);
    setPrompt(context.initialPrompt ?? '');
    setError(null);
    setResult(null);
    setResultFilter('');
    setSortByRating(false);
    setAutoAddBanner(null);

    if (context.noteIds && context.noteIds.length > 0) {
      setSourceScope('selected');
    } else if (context.noteId) {
      setSourceScope(context.noteId);
    } else if (context.mode === 'summarize' && activeNotes.length > 0) {
      setSourceScope('all');
    } else {
      setSourceScope('custom');
    }

    setUseWebSearch(context.mode === 'curate');
    setOutputFormat(context.defaultFormat ?? (context.mode === 'tasks' ? 'checklist' : 'bullets'));
    setAutoAdd(Boolean(context.defaultAutoAddWatchList));
    setTargetListName('Watch List');
  }, [context, activeNotes.length]);

  useEffect(() => {
    if (!context) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [context, onClose]);

  const resolvedSourceNotes = useMemo(() => {
    if (!context) return [];
    if (sourceScope === 'selected' && context.noteIds?.length) {
      return activeNotes.filter((n) => context.noteIds?.includes(n.id));
    }
    if (sourceScope === 'all') {
      return activeNotes;
    }
    if (sourceScope === 'custom') {
      return [];
    }
    const found = notes.find((n) => n.id === sourceScope);
    return found ? [found] : [];
  }, [context, sourceScope, activeNotes, notes]);

  const displayedResultItems = useMemo(() => {
    if (!result) return [];
    const q = resultFilter.trim().toLowerCase();
    const indexed = result.items.map((item, index) => ({ item, index }));
    const filtered = q
      ? indexed.filter(
          ({ item }) =>
            item.text.toLowerCase().includes(q) ||
            (item.meta?.toLowerCase().includes(q) ?? false) ||
            (item.rating?.toLowerCase().includes(q) ?? false),
        )
      : indexed;
    if (sortByRating) {
      return [...filtered].sort((a, b) => parseNumericRating(b.item.rating) - parseNumericRating(a.item.rating));
    }
    return filtered;
  }, [result, resultFilter, sortByRating]);

  const selectedItems = useMemo(() => {
    if (!result) return [];
    return result.items.filter((_, idx) => selectedIndices.has(idx));
  }, [result, selectedIndices]);

  if (!context) return null;

  const effectiveTargetName =
    targetListName === '__custom__' ? customTarget.trim() || 'Watch List' : targetListName;

  const handleModeChange = (next: AiMode) => {
    setMode(next);
    setError(null);
    setUseWebSearch(next === 'curate');
    if (next === 'tasks') setOutputFormat('checklist');
    if (next === 'summarize' && sourceScope === 'custom' && activeNotes.length > 0) {
      setSourceScope(context.noteId ?? 'all');
    }
  };

  const handleGenerate = async (promptOverride?: string) => {
    const activePrompt = (promptOverride ?? prompt).trim();
    if (!activePrompt && resolvedSourceNotes.length === 0) {
      setError('Enter a prompt or choose a note to work from.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError(null);
    setResult(null);
    setAutoAddBanner(null);

    try {
      const existingItemsText =
        mode === 'curate' && resolvedSourceNotes.length === 1
          ? resolvedSourceNotes[0].items.map((i) => i.text)
          : [];

      const response = await runAiAssist({
        mode,
        prompt: activePrompt,
        notes: resolvedSourceNotes,
        summaryStyle,
        useWebSearch,
        existingItemsText,
        signal: controller.signal,
      });

      setResult(response);
      setSelectedIndices(new Set(response.items.map((_, idx) => idx)));
      setResultFilter('');
      setSortByRating(false);

      // Automatically add items to target list if option is enabled
      if (autoAdd && mode !== 'summarize' && response.items.length > 0) {
        const isWL = effectiveTargetName.toLowerCase() === 'watch list' || effectiveTargetName.toLowerCase() === 'watchlist';
        const outcome = onAppendItemsToNamedList({
          targetName: effectiveTargetName,
          items: response.items,
          format: outputFormat === 'text' ? 'bullets' : outputFormat,
          sources: response.sources,
          isWatchList: isWL,
        });
        setAutoAddBanner({
          noteTitle: outcome.noteTitle,
          addedCount: outcome.addedCount,
          skippedCount: outcome.skippedCount,
        });
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        return;
      }
      setError(err instanceof Error ? err.message : 'Something went wrong while calling AI.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopyResult = async (style: 'bullets' | 'keep-checklist') => {
    if (!result) return;
    const lines: string[] = [];
    if (result.title) {
      lines.push(result.title);
      lines.push('');
    }
    if (result.summary) {
      lines.push(result.summary);
      lines.push('');
    }
    if (result.mode === 'summarize' && result.bullets.length > 0) {
      for (const b of result.bullets) lines.push(`• ${b}`);
    }
    const listToCopy = selectedItems.length > 0 ? selectedItems : result.items;
    if (listToCopy.length > 0) {
      for (const item of listToCopy) {
        lines.push(formatItemLine(item, style));
      }
    }
    const ok = await copyTextToClipboard(lines.join('\n').trim());
    onNotify(ok ? 'Copied formatted text for Google Keep.' : 'Could not access clipboard.');
  };

  const singleContextNote = resolvedSourceNotes.length === 1 ? resolvedSourceNotes[0] : null;
  const hasRatings = Boolean(result?.items.some((i) => i.rating));
  const allSelected = Boolean(result && result.items.length > 0 && selectedIndices.size === result.items.length);

  return (
    <div
      data-ai-drawer="true"
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="AI Assistant"
    >
      <div className="fixed inset-0 bg-stone-900/25 backdrop-blur-[1px]" onClick={onClose} aria-hidden="true" />
      <aside className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-stone-200 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-stone-200 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-600 text-white">
              <Wand2 className="h-4 w-4" />
            </div>
            <h2 className="font-display text-base font-semibold text-stone-900">AI Assistant</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Assistant"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="px-5 pt-4 pb-3 border-b border-stone-100 shrink-0">
          <div className="grid grid-cols-3 rounded-lg bg-stone-100 p-1 gap-1">
            {(
              [
                { id: 'curate', label: 'Curate list', icon: Wand2 },
                { id: 'summarize', label: 'Summarize', icon: FileText },
                { id: 'tasks', label: 'Task list', icon: CheckSquare },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleModeChange(tab.id)}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    active ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Main scrollable area */}
        <div className="flex-1 overflow-y-auto thin-scrollbar px-5 py-4 space-y-5">
          {/* Controls form */}
          <div className="space-y-3.5">
            {(mode === 'summarize' || mode === 'tasks' || context.noteId) && (
              <div className="space-y-1.5">
                <label htmlFor="ai-source-select" className="block text-xs font-medium text-stone-600">
                  Source note
                </label>
                <select
                  id="ai-source-select"
                  value={sourceScope}
                  onChange={(e) => setSourceScope(e.target.value)}
                  className="h-9 w-full rounded-lg border border-stone-200 bg-white px-3 text-sm text-stone-800 focus:border-amber-500 focus:outline-none"
                >
                  <option value="custom">None — use text prompt only</option>
                  {context.noteIds && context.noteIds.length > 0 && (
                    <option value="selected">Selected notes ({context.noteIds.length})</option>
                  )}
                  {activeNotes.length > 0 && (
                    <option value="all">All active notes ({activeNotes.length})</option>
                  )}
                  {activeNotes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.title.trim() || 'Untitled note'}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="ai-prompt-input" className="block text-xs font-medium text-stone-600">
                {mode === 'curate'
                  ? 'What list should AI build?'
                  : mode === 'summarize'
                    ? 'Focus or paste notes (optional if a note is selected)'
                    : 'Goal or extra instructions'}
              </label>
              <textarea
                id="ai-prompt-input"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                    e.preventDefault();
                    void handleGenerate();
                  }
                }}
                rows={3}
                placeholder={
                  mode === 'curate'
                    ? 'e.g. Top 100 movies of 2026 with IMDb ratings'
                    : mode === 'summarize'
                      ? 'e.g. Highlight key decisions and deadlines, or paste text here...'
                      : 'e.g. Plan a 3-day trip to Kyoto, or leave blank to extract tasks from the selected note'
                }
                className="w-full resize-none rounded-lg border border-stone-200 bg-stone-50/70 p-3 text-sm leading-relaxed text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:bg-white focus:outline-none"
              />
            </div>

            {mode === 'curate' && !result && !isLoading && (
              <div className="flex flex-wrap gap-1.5">
                {CURATE_STARTERS.map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    onClick={() => {
                      setPrompt(starter);
                      if (/movie|film|show|series/i.test(starter)) {
                        setAutoAdd(true);
                        setTargetListName('Watch List');
                      }
                    }}
                    className="rounded-md border border-stone-200 bg-white px-2.5 py-1 text-xs text-stone-600 hover:border-amber-300 hover:bg-amber-50/60 hover:text-stone-900 transition-colors text-left"
                  >
                    {starter}
                  </button>
                ))}
              </div>
            )}

            {/* Mode-specific options */}
            {mode === 'summarize' ? (
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-stone-600">Summary style</span>
                <div className="inline-flex rounded-lg bg-stone-100 p-0.5">
                  {(
                    [
                      { id: 'concise', label: 'Concise' },
                      { id: 'bullets', label: 'Bullet points' },
                      { id: 'actionable', label: 'Actionable' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSummaryStyle(opt.id)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        summaryStyle === opt.id
                          ? 'bg-white text-stone-900 shadow-2xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-3 rounded-lg border border-stone-200/80 bg-stone-50/60 p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-stone-600">Output format</span>
                  <div className="inline-flex rounded-lg bg-stone-200/70 p-0.5">
                    <button
                      type="button"
                      onClick={() => setOutputFormat('bullets')}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        outputFormat === 'bullets'
                          ? 'bg-white text-stone-900 shadow-2xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      <List className="h-3.5 w-3.5" />
                      <span>Bullet points</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setOutputFormat('checklist')}
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                        outputFormat === 'checklist'
                          ? 'bg-white text-stone-900 shadow-2xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      <CheckSquare className="h-3.5 w-3.5" />
                      <span>Checkboxes</span>
                    </button>
                  </div>
                </div>

                {mode === 'curate' && (
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="flex items-center gap-2 text-xs text-stone-700">
                      <Globe className="h-3.5 w-3.5 text-stone-400" />
                      <span>Search the web for latest ratings &amp; releases</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={useWebSearch}
                      onChange={(e) => setUseWebSearch(e.target.checked)}
                      className="h-4 w-4 rounded border-stone-300 accent-amber-600"
                    />
                  </label>
                )}

                <div className="space-y-2 pt-2 border-t border-stone-200/80">
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-xs font-medium text-stone-700">
                      Automatically add items to a list
                    </span>
                    <input
                      type="checkbox"
                      checked={autoAdd}
                      onChange={(e) => setAutoAdd(e.target.checked)}
                      className="h-4 w-4 rounded border-stone-300 accent-amber-600"
                    />
                  </label>

                  {autoAdd && (
                    <div className="flex items-center gap-2">
                      <select
                        value={targetListName}
                        onChange={(e) => setTargetListName(e.target.value)}
                        aria-label="Target list"
                        className="h-8 flex-1 rounded-md border border-stone-200 bg-white px-2.5 text-xs text-stone-800 focus:border-amber-500 focus:outline-none"
                      >
                        {targetListOptions.map((name) => (
                          <option key={name} value={name}>
                            {name}
                          </option>
                        ))}
                        <option value="__custom__">+ New list name...</option>
                      </select>
                      {targetListName === '__custom__' && (
                        <input
                          type="text"
                          value={customTarget}
                          onChange={(e) => setCustomTarget(e.target.value)}
                          placeholder="List name"
                          className="h-8 w-36 rounded-md border border-stone-200 bg-white px-2.5 text-xs text-stone-800 focus:border-amber-500 focus:outline-none"
                        />
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleGenerate()}
                disabled={isLoading || (!prompt.trim() && resolvedSourceNotes.length === 0)}
                className="flex-1 inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-amber-600 px-4 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-45 transition-colors whitespace-nowrap"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>
                      {useWebSearch && mode === 'curate' ? 'Searching & generating...' : 'Generating...'}
                    </span>
                  </>
                ) : (
                  <>
                    <Wand2 className="h-4 w-4" />
                    <span>
                      {mode === 'curate'
                        ? 'Generate list'
                        : mode === 'summarize'
                          ? 'Summarize'
                          : 'Generate task list'}
                    </span>
                  </>
                )}
              </button>

              {isLoading && (
                <button
                  type="button"
                  onClick={() => {
                    abortRef.current?.abort();
                    setIsLoading(false);
                  }}
                  className="h-10 rounded-lg border border-stone-200 bg-white px-3.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                >
                  Stop
                </button>
              )}
            </div>
          </div>

          {/* Error state */}
          {error && (
            <div className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-800">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
              <div className="flex-1 space-y-1.5">
                <p className="leading-relaxed">{error}</p>
                <button
                  type="button"
                  onClick={() => void handleGenerate()}
                  className="font-semibold text-rose-900 underline underline-offset-2"
                >
                  Try again
                </button>
              </div>
            </div>
          )}

          {/* Loading skeleton */}
          {isLoading && (
            <div className="space-y-3 pt-2 border-t border-stone-100" aria-busy="true">
              <p className="text-xs text-stone-500">
                {useWebSearch && mode === 'curate'
                  ? 'Checking web sources and compiling entries. Larger lists (like 100 items) take a few extra seconds.'
                  : 'Working on your notes...'}
              </p>
              <div className="space-y-2 animate-pulse">
                <div className="h-4 w-2/3 rounded bg-stone-200/80" />
                <div className="h-3 w-full rounded bg-stone-100" />
                <div className="h-3 w-5/6 rounded bg-stone-100" />
                <div className="pt-2 space-y-2">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="h-8 w-full rounded-md bg-stone-100" />
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Auto-add confirmation banner */}
          {autoAddBanner && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs text-emerald-950">
              <span>
                Added{' '}
                <strong className="tabular-nums">{autoAddBanner.addedCount}</strong>{' '}
                {autoAddBanner.addedCount === 1 ? 'item' : 'items'} to{' '}
                <strong>{autoAddBanner.noteTitle}</strong>
                {autoAddBanner.skippedCount > 0 ? ` (${autoAddBanner.skippedCount} duplicates skipped)` : ''}.
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    onUndoLastMutation();
                    setAutoAddBanner(null);
                  }}
                  className="inline-flex items-center gap-1 font-medium text-emerald-900 hover:underline"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Undo</span>
                </button>
                {autoAddBanner.noteTitle.toLowerCase().includes('watch') && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenWatchList();
                    }}
                    className="inline-flex items-center gap-1 font-semibold text-emerald-950 hover:underline"
                  >
                    <span>Open</span>
                    <ArrowRight className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Result preview */}
          {result && !isLoading && (
            <div className="space-y-4 pt-4 border-t border-stone-200">
              <div className="space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-display text-base font-semibold text-stone-900">{result.title}</h3>
                  {result.items.length > 0 && (
                    <span className="font-mono text-xs tabular-nums text-stone-500 shrink-0 pt-0.5">
                      {result.items.length} items
                    </span>
                  )}
                </div>
                {result.summary && (
                  <p className="text-sm leading-relaxed text-stone-600">{result.summary}</p>
                )}
              </div>

              {result.bullets.length > 0 && (
                <div className="space-y-1.5">
                  {result.items.length > 0 && (
                    <div className="text-xs font-medium text-stone-500">Key highlights</div>
                  )}
                  <ul className="space-y-1.5">
                    {result.bullets.map((bullet, idx) => (
                      <li key={idx} className="flex items-start gap-2 text-sm leading-relaxed text-stone-700">
                        <span className="text-amber-700 shrink-0" aria-hidden="true">
                          •
                        </span>
                        <span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {result.items.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (allSelected) {
                            setSelectedIndices(new Set());
                          } else {
                            setSelectedIndices(new Set(result.items.map((_, i) => i)));
                          }
                        }}
                        className="text-xs font-medium text-amber-800 hover:underline whitespace-nowrap"
                      >
                        {allSelected ? 'Deselect all' : `Select all (${result.items.length})`}
                      </button>
                      <span className="text-xs text-stone-400 tabular-nums">
                        · {selectedIndices.size} selected
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {hasRatings && (
                        <button
                          type="button"
                          onClick={() => setSortByRating((s) => !s)}
                          className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                            sortByRating
                              ? 'border-stone-900 bg-stone-900 text-white'
                              : 'border-stone-200 bg-white text-stone-600 hover:text-stone-900'
                          }`}
                        >
                          {sortByRating ? 'Sorted by rating' : 'Sort by rating'}
                        </button>
                      )}
                    </div>
                  </div>

                  {result.items.length > 10 && (
                    <div className="relative">
                      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                      <input
                        type="text"
                        value={resultFilter}
                        onChange={(e) => setResultFilter(e.target.value)}
                        placeholder={`Filter ${result.items.length} results...`}
                        className="h-8 w-full rounded-lg border border-stone-200 bg-stone-50 pl-8 pr-3 text-xs text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:bg-white focus:outline-none"
                      />
                    </div>
                  )}

                  <ul className="max-h-80 overflow-y-auto thin-scrollbar rounded-lg border border-stone-200 divide-y divide-stone-100 bg-white">
                    {displayedResultItems.map(({ item, index }) => {
                      const isChecked = selectedIndices.has(index);
                      return (
                        <li
                          key={`${item.text}-${index}`}
                          onClick={() => {
                            setSelectedIndices((prev) => {
                              const next = new Set(prev);
                              if (next.has(index)) next.delete(index);
                              else next.add(index);
                              return next;
                            });
                          }}
                          className="flex items-start justify-between gap-3 px-3 py-2 text-sm hover:bg-stone-50 cursor-pointer"
                        >
                          <div className="flex items-start gap-2.5 min-w-0 flex-1">
                            <span
                              className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                                isChecked
                                  ? 'border-amber-600 bg-amber-600 text-white'
                                  : 'border-stone-300 bg-white'
                              }`}
                            >
                              {isChecked && <Check className="h-3 w-3 stroke-[2.5]" />}
                            </span>
                            <span className="w-6 text-right font-mono text-[11px] tabular-nums text-stone-400 shrink-0 pt-0.5">
                              {item.rank ?? index + 1}
                            </span>
                            <div className="min-w-0 flex-1">
                              <span className="text-[13.5px] text-stone-900 leading-snug break-words">
                                {outputFormat === 'bullets' ? `• ${item.text}` : item.text}
                              </span>
                              {item.meta && (
                                <span className="block text-[11.5px] text-stone-400">{item.meta}</span>
                              )}
                            </div>
                          </div>
                          {item.rating && (
                            <span className="font-mono text-xs tabular-nums text-stone-600 shrink-0 pt-0.5">
                              {item.rating}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {result.sources.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-medium text-stone-400">Sources</div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1">
                    {result.sources.slice(0, 6).map((src) => (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-stone-500 hover:text-amber-700 hover:underline truncate max-w-[210px]"
                      >
                        <ExternalLink className="h-3 w-3 shrink-0" />
                        <span className="truncate">
                          {src.title || src.url.replace(/^https?:\/\/(www\.)?/, '')}
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sticky action footer when result exists */}
        {result && !isLoading && (
          <div className="border-t border-stone-200 bg-stone-50/90 px-5 py-3.5 space-y-2 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              {context.onDraftApply ? (
                <button
                  type="button"
                  onClick={() => {
                    context.onDraftApply?.(
                      result,
                      outputFormat,
                      selectedItems.length > 0 ? selectedItems : result.items,
                    );
                    onClose();
                  }}
                  className="flex-1 rounded-lg bg-stone-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-stone-800 whitespace-nowrap"
                >
                  Insert into draft
                </button>
              ) : result.mode === 'summarize' ? (
                <>
                  {singleContextNote && (
                    <button
                      type="button"
                      onClick={() => {
                        onAttachSummaryToNote(
                          singleContextNote.id,
                          result.summary,
                          result.bullets,
                          result.sources,
                        );
                        onNotify('Summary attached to note.');
                        onClose();
                      }}
                      className="flex-1 rounded-lg bg-stone-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-stone-800 whitespace-nowrap"
                    >
                      Attach to note
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const bulletItems: AiGeneratedItem[] = [
                        ...result.bullets.map((b, i) => ({ text: b, rank: i + 1 })),
                        ...result.items,
                      ];
                      onSaveAsNewNote({
                        title: result.title,
                        format: bulletItems.length > 0 ? 'bullets' : 'text',
                        content: result.summary,
                        items: bulletItems,
                        summary: result.summary,
                        bullets: result.bullets,
                        sources: result.sources,
                        label: 'Summary',
                      });
                      onNotify('Saved summary as a new note.');
                      onClose();
                    }}
                    className="flex-1 rounded-lg border border-stone-200 bg-white px-3.5 py-2 text-xs font-medium text-stone-800 hover:bg-stone-100 whitespace-nowrap"
                  >
                    Save as new note
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={selectedItems.length === 0}
                    onClick={() => {
                      onSaveAsNewNote({
                        title: result.title,
                        format: outputFormat === 'text' ? 'bullets' : outputFormat,
                        content: '',
                        items: selectedItems,
                        summary: result.summary || undefined,
                        sources: result.sources,
                        isWatchList: false,
                      });
                      onNotify(`Saved "${result.title}" (${selectedItems.length} items).`);
                      onClose();
                    }}
                    className="flex-1 rounded-lg bg-stone-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-40 whitespace-nowrap"
                  >
                    Save as new note
                  </button>

                  {!autoAddBanner && (
                    <button
                      type="button"
                      disabled={selectedItems.length === 0}
                      onClick={() => {
                        const target = effectiveTargetName || result.suggestedListName || 'Watch List';
                        const isWL =
                          target.toLowerCase() === 'watch list' || target.toLowerCase() === 'watchlist';
                        const outcome = onAppendItemsToNamedList({
                          targetName: target,
                          items: selectedItems,
                          format: outputFormat === 'text' ? 'checklist' : outputFormat,
                          sources: result.sources,
                          isWatchList: isWL,
                        });
                        setAutoAddBanner({
                          noteTitle: outcome.noteTitle,
                          addedCount: outcome.addedCount,
                          skippedCount: outcome.skippedCount,
                        });
                      }}
                      className="flex-1 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-100 disabled:opacity-40 whitespace-nowrap"
                    >
                      + Add to {effectiveTargetName}
                    </button>
                  )}

                  {singleContextNote && (
                    <button
                      type="button"
                      disabled={selectedItems.length === 0}
                      onClick={() => {
                        onRequestReplaceNote(
                          singleContextNote.id,
                          result,
                          outputFormat === 'text' ? 'bullets' : outputFormat,
                          selectedItems,
                        );
                      }}
                      className="rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-40 whitespace-nowrap"
                    >
                      Replace note
                    </button>
                  )}
                </>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 text-[11.5px] text-stone-500">
              <button
                type="button"
                onClick={() => void handleCopyResult('bullets')}
                className="inline-flex items-center gap-1.5 font-medium text-stone-600 hover:text-stone-900"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copy bullet points for Google Keep</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopyResult('keep-checklist')}
                className="text-stone-500 hover:text-stone-900"
              >
                Copy plain lines
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
