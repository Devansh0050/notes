import { useEffect, useRef, useState } from 'react';
import {
  AlignLeft,
  Check,
  CheckSquare,
  List,
  Palette,
  Pin,
  Plus,
  Wand2,
  X,
} from 'lucide-react';
import type { AiAssistResponse, AiGeneratedItem, Note, NoteColor, NoteFormat, NoteListItem } from '../types/notes';
import { createId, listItemsToText, NOTE_COLORS, textToListItems, toListItems } from '../utils/noteHelpers';

interface NoteComposerProps {
  defaultLabel?: string | null;
  onCreateNote: (note: Omit<Note, 'id' | 'createdAt' | 'updatedAt'>) => void;
  onOpenAiFromDraft: (params: {
    draftTitle: string;
    draftContent: string;
    draftFormat: NoteFormat;
    draftItems: NoteListItem[];
    onApply: (result: AiAssistResponse, format: NoteFormat, selectedItems: AiGeneratedItem[]) => void;
  }) => void;
}

export function NoteComposer({ defaultLabel, onCreateNote, onOpenAiFromDraft }: NoteComposerProps) {
  const [expanded, setExpanded] = useState(false);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [format, setFormat] = useState<NoteFormat>('text');
  const [items, setItems] = useState<NoteListItem[]>([]);
  const [newItemText, setNewItemText] = useState('');
  const [color, setColor] = useState<NoteColor>('default');
  const [pinned, setPinned] = useState(false);
  const [showColors, setShowColors] = useState(false);
  const [aiSummary, setAiSummary] = useState<string | undefined>(undefined);
  const [aiSummaryBullets, setAiSummaryBullets] = useState<string[] | undefined>(undefined);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);
  const newItemRef = useRef<HTMLInputElement | null>(null);

  const hasContent =
    title.trim().length > 0 ||
    content.trim().length > 0 ||
    items.some((i) => i.text.trim().length > 0) ||
    newItemText.trim().length > 0;

  const reset = () => {
    setTitle('');
    setContent('');
    setFormat('text');
    setItems([]);
    setNewItemText('');
    setColor('default');
    setPinned(false);
    setShowColors(false);
    setAiSummary(undefined);
    setAiSummaryBullets(undefined);
    setExpanded(false);
  };

  const commitAndClose = () => {
    const finalItems = [...items];
    if (format !== 'text' && newItemText.trim()) {
      finalItems.push({
        id: createId('item'),
        text: newItemText.trim(),
        checked: false,
        rank: finalItems.length + 1,
      });
    }
    const cleanItems = finalItems.filter((i) => i.text.trim().length > 0);

    if (title.trim() || content.trim() || cleanItems.length > 0) {
      const labels = defaultLabel ? [defaultLabel] : [];
      onCreateNote({
        title: title.trim(),
        content: format === 'text' ? content.trim() : '',
        format,
        items: format === 'text' ? [] : cleanItems,
        labels,
        color,
        pinned,
        archived: false,
        ...(aiSummary ? { aiSummary } : {}),
        ...(aiSummaryBullets && aiSummaryBullets.length > 0 ? { aiSummaryBullets } : {}),
      });
    }
    reset();
  };

  useEffect(() => {
    if (!expanded) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (target.closest('[data-ai-drawer="true"]') || target.closest('[data-modal-root="true"]')) {
        return;
      }
      if (containerRef.current && !containerRef.current.contains(target)) {
        if (hasContent) {
          commitAndClose();
        } else {
          reset();
        }
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  });

  const openWithFormat = (nextFormat: NoteFormat) => {
    setFormat(nextFormat);
    setExpanded(true);
    setTimeout(() => {
      if (nextFormat === 'text') {
        bodyRef.current?.focus();
      } else {
        newItemRef.current?.focus();
      }
    }, 20);
  };

  const handleFormatSwitch = (nextFormat: NoteFormat) => {
    if (nextFormat === format) return;
    if (nextFormat === 'text') {
      const merged = [...items];
      if (newItemText.trim()) {
        merged.push({ id: createId('item'), text: newItemText.trim(), checked: false });
        setNewItemText('');
      }
      setContent(listItemsToText(merged, 'bullets'));
      setItems([]);
    } else if (format === 'text') {
      setItems(textToListItems(content));
      setContent('');
    }
    setFormat(nextFormat);
  };

  const handleAddItem = () => {
    const cleaned = newItemText.trim();
    if (!cleaned) return;
    setItems((prev) => [...prev, { id: createId('item'), text: cleaned, checked: false, rank: prev.length + 1 }]);
    setNewItemText('');
    newItemRef.current?.focus();
  };

  const handleDraftAi = () => {
    onOpenAiFromDraft({
      draftTitle: title,
      draftContent: content,
      draftFormat: format,
      draftItems: items,
      onApply: (result, appliedFormat, selectedItems) => {
        setExpanded(true);
        if (!title.trim() && result.title) {
          setTitle(result.title);
        }
        if (result.mode === 'summarize') {
          setAiSummary(result.summary);
          setAiSummaryBullets(result.bullets);
        } else if (appliedFormat === 'text') {
          setFormat('text');
          setContent(listItemsToText(toListItems(selectedItems), 'bullets'));
          setItems([]);
        } else {
          setFormat(appliedFormat);
          setItems(toListItems(selectedItems));
          setContent('');
        }
      },
    });
  };

  const palette = NOTE_COLORS[color];

  if (!expanded) {
    return (
      <div className="mx-auto w-full max-w-2xl">
        <div className="flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-4 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] transition-colors hover:border-stone-300">
          <button
            type="button"
            onClick={() => openWithFormat('text')}
            className="flex-1 text-left text-[15px] text-stone-400 hover:text-stone-600 transition-colors py-1 focus-visible:outline-none"
          >
            Take a note or ask AI to build a list...
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => openWithFormat('checklist')}
              title="New checklist"
              aria-label="New checklist"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-900 transition-colors"
            >
              <CheckSquare className="h-[18px] w-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => openWithFormat('bullets')}
              title="New bullet list"
              aria-label="New bullet list"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-900 transition-colors"
            >
              <List className="h-[18px] w-[18px]" />
            </button>
            <button
              type="button"
              onClick={handleDraftAi}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition-colors whitespace-nowrap"
            >
              <Wand2 className="h-3.5 w-3.5 text-amber-700" />
              <span>AI</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="mx-auto w-full max-w-2xl">
      <div
        className={`rounded-xl border ${palette.border} ${palette.bg} shadow-[0_4px_16px_rgba(28,25,23,0.06)] transition-colors`}
      >
        <div className="flex items-center gap-2 px-4 pt-3.5 pb-1">
          <input
            ref={titleInputRef}
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title"
            className="flex-1 bg-transparent font-display text-[16px] font-semibold text-stone-900 placeholder:text-stone-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setPinned((p) => !p)}
            title={pinned ? 'Unpin note' : 'Pin note'}
            aria-label={pinned ? 'Unpin note' : 'Pin note'}
            className={`inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
              pinned ? 'bg-stone-900 text-white' : 'text-stone-400 hover:bg-stone-900/5 hover:text-stone-800'
            }`}
          >
            <Pin className="h-4 w-4" />
          </button>
        </div>

        <div className="px-4 py-2">
          {format === 'text' ? (
            <textarea
              ref={bodyRef}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write a note..."
              rows={3}
              className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-stone-800 placeholder:text-stone-400 focus:outline-none min-h-[78px]"
            />
          ) : (
            <div className="space-y-1.5 py-1 max-h-64 overflow-y-auto thin-scrollbar">
              {items.map((item) => (
                <div key={item.id} className="group flex items-center gap-2.5">
                  {format === 'checklist' ? (
                    <button
                      type="button"
                      onClick={() =>
                        setItems((prev) =>
                          prev.map((i) => (i.id === item.id ? { ...i, checked: !i.checked } : i)),
                        )
                      }
                      aria-label={item.checked ? 'Mark unchecked' : 'Mark checked'}
                      className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                        item.checked
                          ? 'border-amber-600 bg-amber-600 text-white'
                          : 'border-stone-300 bg-white hover:border-stone-500'
                      }`}
                    >
                      {item.checked && <Check className="h-3 w-3 stroke-[2.5]" />}
                    </button>
                  ) : (
                    <span className="text-stone-400 text-base leading-none pl-1 shrink-0" aria-hidden="true">
                      •
                    </span>
                  )}

                  <input
                    type="text"
                    value={item.text}
                    onChange={(e) =>
                      setItems((prev) =>
                        prev.map((i) => (i.id === item.id ? { ...i, text: e.target.value } : i)),
                      )
                    }
                    className={`flex-1 bg-transparent text-sm focus:outline-none ${
                      item.checked ? 'text-stone-400 line-through' : 'text-stone-800'
                    }`}
                  />
                  {item.rating && (
                    <span className="font-mono text-xs tabular-nums text-stone-500 shrink-0">
                      {item.rating}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setItems((prev) => prev.filter((i) => i.id !== item.id))}
                    aria-label="Remove item"
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 inline-flex h-6 w-6 items-center justify-center rounded text-stone-400 hover:bg-stone-900/5 hover:text-stone-800 transition-opacity"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}

              <div className="flex items-center gap-2.5 pt-0.5">
                <Plus className="h-4 w-4 text-stone-400 shrink-0" />
                <input
                  ref={newItemRef}
                  type="text"
                  value={newItemText}
                  onChange={(e) => setNewItemText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddItem();
                    }
                  }}
                  placeholder={format === 'checklist' ? 'Add list item...' : 'Add bullet point...'}
                  className="flex-1 bg-transparent text-sm text-stone-800 placeholder:text-stone-400 focus:outline-none"
                />
              </div>
            </div>
          )}

          {aiSummary && (
            <div className="mt-2 pt-2.5 border-t border-stone-200/80 text-xs text-stone-600 space-y-1">
              <div className="font-medium text-stone-800">AI Summary</div>
              <p className="leading-relaxed">{aiSummary}</p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 border-t border-stone-900/5">
          <div className="flex items-center gap-1">
            <div className="inline-flex items-center rounded-lg bg-stone-900/[0.04] p-0.5 mr-1">
              {(
                [
                  { id: 'text', label: 'Text', icon: AlignLeft },
                  { id: 'bullets', label: 'Bullets', icon: List },
                  { id: 'checklist', label: 'Checklist', icon: CheckSquare },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = format === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleFormatSwitch(opt.id)}
                    title={opt.label}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      active ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-500 hover:text-stone-800'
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
                onClick={() => setShowColors((s) => !s)}
                title="Note color"
                aria-label="Note color"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-500 hover:bg-stone-900/5 hover:text-stone-900 transition-colors"
              >
                <Palette className="h-4 w-4" />
              </button>
              {showColors && (
                <div className="absolute left-0 top-full mt-1.5 z-20 flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white p-2 shadow-md">
                  {(Object.keys(NOTE_COLORS) as NoteColor[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setColor(key);
                        setShowColors(false);
                      }}
                      title={NOTE_COLORS[key].label}
                      aria-label={`Color ${NOTE_COLORS[key].label}`}
                      className={`h-6 w-6 rounded-full border ${NOTE_COLORS[key].swatch} flex items-center justify-center transition-transform hover:scale-110`}
                    >
                      {color === key && <Check className="h-3 w-3 text-stone-800" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleDraftAi}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition-colors whitespace-nowrap"
            >
              <Wand2 className="h-3.5 w-3.5 text-amber-700" />
              <span>AI Assist</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {hasContent && (
              <button
                type="button"
                onClick={reset}
                className="rounded-lg px-3 py-1.5 text-xs font-medium text-stone-500 hover:bg-stone-900/5 hover:text-stone-900 transition-colors whitespace-nowrap"
              >
                Discard
              </button>
            )}
            <button
              type="button"
              onClick={commitAndClose}
              className="rounded-lg bg-stone-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-stone-800 transition-colors whitespace-nowrap"
            >
              {hasContent ? 'Save' : 'Close'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
