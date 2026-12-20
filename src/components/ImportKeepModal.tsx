import { useEffect, useRef, useState } from 'react';
import { FileUp, X } from 'lucide-react';
import type { Note } from '../types/notes';
import { parseKeepJsonNote, parsePlainTextNote } from '../utils/keepImport';

interface ImportKeepModalProps {
  open: boolean;
  onClose: () => void;
  onImport: (notes: Note[]) => void;
}

export function ImportKeepModal({ open, onClose, onImport }: ImportKeepModalProps) {
  const [tab, setTab] = useState<'files' | 'paste'>('files');
  const [parsedNotes, setParsedNotes] = useState<Note[]>([]);
  const [fileNames, setFileNames] = useState<string[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteBody, setPasteBody] = useState('');
  const [pasteAsBullets, setPasteAsBullets] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      setParsedNotes([]);
      setFileNames([]);
      setParseError(null);
      setPasteTitle('');
      setPasteBody('');
      setPasteAsBullets(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setParseError(null);
    const collected: Note[] = [];
    const names: string[] = [];

    for (const file of Array.from(fileList)) {
      names.push(file.name);
      try {
        const text = await file.text();
        if (file.name.toLowerCase().endsWith('.json')) {
          const json = JSON.parse(text) as unknown;
          const baseName = file.name.replace(/\.json$/i, '');
          collected.push(...parseKeepJsonNote(json, baseName));
        } else {
          const baseName = file.name.replace(/\.(txt|md)$/i, '');
          const note = parsePlainTextNote(text, baseName);
          if (note) collected.push(note);
        }
      } catch {
        setParseError(`Could not parse "${file.name}". Please upload valid Google Keep Takeout JSON or text files.`);
      }
    }

    setFileNames(names);
    setParsedNotes(collected);
  };

  const handleImportSubmit = () => {
    if (tab === 'files') {
      if (parsedNotes.length === 0) return;
      onImport(parsedNotes);
      onClose();
      return;
    }
    const note = parsePlainTextNote(pasteBody, pasteTitle, pasteAsBullets);
    if (!note) return;
    onImport([note]);
    onClose();
  };

  return (
    <div
      data-modal-root="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-keep-title"
    >
      <div className="fixed inset-0 bg-stone-900/35 backdrop-blur-[1px]" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-lg rounded-xl border border-stone-200 bg-white shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-stone-100">
          <div>
            <h2 id="import-keep-title" className="font-display text-base font-semibold text-stone-900">
              Import from Google Keep
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Bring in Takeout JSON files or paste notes directly.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import modal"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-stone-400 hover:bg-stone-100 hover:text-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="inline-flex items-center rounded-lg bg-stone-100 p-0.5">
            <button
              type="button"
              onClick={() => setTab('files')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === 'files' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Upload Takeout files
            </button>
            <button
              type="button"
              onClick={() => setTab('paste')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === 'paste' ? 'bg-white text-stone-900 shadow-2xs' : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Paste text
            </button>
          </div>

          {tab === 'files' ? (
            <div className="space-y-3">
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  void handleFiles(e.dataTransfer.files);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                className="flex flex-col items-center justify-center rounded-xl border border-dashed border-stone-300 bg-stone-50/70 px-6 py-10 text-center hover:border-amber-500 hover:bg-amber-50/30 transition-colors"
              >
                <FileUp className="h-6 w-6 text-stone-400 mb-2.5" />
                <p className="text-sm font-medium text-stone-800">
                  Choose Google Keep JSON, TXT, or MD files
                </p>
                <p className="text-xs text-stone-500 mt-1">
                  Export from takeout.google.com (Keep) and select one or more .json files.
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".json,.txt,.md,application/json,text/plain,text/markdown"
                  onChange={(e) => void handleFiles(e.target.files)}
                  className="hidden"
                />
              </div>

              {parseError && (
                <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                  {parseError}
                </p>
              )}

              {fileNames.length > 0 && parsedNotes.length > 0 && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900">
                  <span className="font-semibold tabular-nums">
                    {parsedNotes.length} {parsedNotes.length === 1 ? 'note' : 'notes'}
                  </span>{' '}
                  ready to import from {fileNames.length} {fileNames.length === 1 ? 'file' : 'files'}.
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <input
                type="text"
                value={pasteTitle}
                onChange={(e) => setPasteTitle(e.target.value)}
                placeholder="Note title (optional)"
                className="h-10 w-full rounded-lg border border-stone-200 px-3 text-sm text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:outline-none"
              />
              <textarea
                value={pasteBody}
                onChange={(e) => setPasteBody(e.target.value)}
                placeholder="Paste content copied from Google Keep (paragraphs, bullet points, or ☐/☑ lines)..."
                rows={7}
                className="w-full resize-none rounded-lg border border-stone-200 p-3 text-sm leading-relaxed text-stone-900 placeholder:text-stone-400 focus:border-amber-500 focus:outline-none"
              />
              <label className="inline-flex items-center gap-2 text-xs text-stone-600 select-none">
                <input
                  type="checkbox"
                  checked={pasteAsBullets}
                  onChange={(e) => setPasteAsBullets(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-stone-300 text-amber-600 focus:ring-amber-500"
                />
                <span>Convert each line into a bullet point</span>
              </label>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 px-6 py-4 border-t border-stone-100 bg-stone-50/50">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-stone-200 bg-white px-4 py-2 text-xs font-medium text-stone-700 hover:bg-stone-50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleImportSubmit}
            disabled={tab === 'files' ? parsedNotes.length === 0 : !pasteBody.trim()}
            className="rounded-lg bg-stone-900 px-4 py-2 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-40 transition-colors"
          >
            {tab === 'files' && parsedNotes.length > 0
              ? `Import ${parsedNotes.length} ${parsedNotes.length === 1 ? 'note' : 'notes'}`
              : 'Import note'}
          </button>
        </div>
      </div>
    </div>
  );
}
