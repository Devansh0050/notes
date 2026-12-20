import type { AiGeneratedItem, Note, NoteColor, NoteFormat, NoteListItem } from '../types/notes';

export const NOTE_COLORS: Record<
  NoteColor,
  { label: string; bg: string; border: string; swatch: string; hoverBorder: string }
> = {
  default: {
    label: 'Paper',
    bg: 'bg-white',
    border: 'border-stone-200',
    hoverBorder: 'hover:border-stone-300',
    swatch: 'bg-white border-stone-300',
  },
  butter: {
    label: 'Butter',
    bg: 'bg-amber-50/75',
    border: 'border-amber-200/80',
    hoverBorder: 'hover:border-amber-300',
    swatch: 'bg-amber-100 border-amber-300',
  },
  sage: {
    label: 'Sage',
    bg: 'bg-emerald-50/65',
    border: 'border-emerald-200/80',
    hoverBorder: 'hover:border-emerald-300',
    swatch: 'bg-emerald-100 border-emerald-300',
  },
  mist: {
    label: 'Mist',
    bg: 'bg-sky-50/70',
    border: 'border-sky-200/80',
    hoverBorder: 'hover:border-sky-300',
    swatch: 'bg-sky-100 border-sky-300',
  },
  blush: {
    label: 'Blush',
    bg: 'bg-rose-50/65',
    border: 'border-rose-200/80',
    hoverBorder: 'hover:border-rose-300',
    swatch: 'bg-rose-100 border-rose-300',
  },
  stone: {
    label: 'Stone',
    bg: 'bg-stone-100/90',
    border: 'border-stone-300/80',
    hoverBorder: 'hover:border-stone-400',
    swatch: 'bg-stone-200 border-stone-400',
  },
};

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

export function normalizeItemKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/\(\d{4}\)/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function parseNumericRating(rating?: string): number {
  if (!rating) return -1;
  const match = rating.match(/(\d+(?:\.\d+)?)/);
  if (!match) return -1;
  const val = parseFloat(match[1]);
  return Number.isFinite(val) ? val : -1;
}

export function isWatchListNote(note: Note): boolean {
  if (note.isWatchList) return true;
  const t = note.title.trim().toLowerCase();
  if (t === 'watch list' || t === 'watchlist') return true;
  return note.labels.some((l) => l.trim().toLowerCase() === 'watch list' || l.trim().toLowerCase() === 'watchlist');
}

export function toListItems(generated: AiGeneratedItem[]): NoteListItem[] {
  return generated.map((item, idx) => ({
    id: createId('item'),
    text: item.text.trim(),
    checked: false,
    ...(item.rating ? { rating: item.rating.trim() } : {}),
    ...(item.meta ? { meta: item.meta.trim() } : {}),
    rank: item.rank ?? idx + 1,
  }));
}

export function mergeUniqueListItems(
  existing: NoteListItem[],
  incoming: AiGeneratedItem[],
): { merged: NoteListItem[]; addedCount: number; skippedCount: number } {
  const seen = new Set(existing.map((i) => normalizeItemKey(i.text)));
  const added: NoteListItem[] = [];
  let skippedCount = 0;

  for (const raw of incoming) {
    const cleanText = raw.text.trim();
    if (!cleanText) continue;
    const key = normalizeItemKey(cleanText);
    if (seen.has(key)) {
      skippedCount += 1;
      continue;
    }
    seen.add(key);
    added.push({
      id: createId('item'),
      text: cleanText,
      checked: false,
      ...(raw.rating ? { rating: raw.rating.trim() } : {}),
      ...(raw.meta ? { meta: raw.meta.trim() } : {}),
      rank: existing.length + added.length + 1,
    });
  }

  return {
    merged: [...existing, ...added],
    addedCount: added.length,
    skippedCount,
  };
}

export function textToListItems(content: string): NoteListItem[] {
  const lines = content
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim())
    .filter(Boolean);

  return lines.map((line, idx) => {
    const checkedMatch = line.match(/^\[([ xX])\]\s*(.+)$/);
    return {
      id: createId('item'),
      text: checkedMatch ? checkedMatch[2].trim() : line,
      checked: checkedMatch ? checkedMatch[1].toLowerCase() === 'x' : false,
      rank: idx + 1,
    };
  });
}

export function listItemsToText(items: NoteListItem[], style: 'plain' | 'bullets' = 'bullets'): string {
  return items
    .map((item) => {
      const parts = [item.text];
      if (item.rating) parts.push(`(${item.rating})`);
      if (item.meta) parts.push(`— ${item.meta}`);
      const line = parts.join(' ');
      if (style === 'bullets') return `• ${line}`;
      return line;
    })
    .join('\n');
}

export function convertNoteFormat(note: Note, target: NoteFormat): Note {
  if (note.format === target) return note;
  const now = new Date().toISOString();

  if (target === 'text') {
    const fromItems = listItemsToText(note.items, 'bullets');
    const combined = [note.content.trim(), fromItems].filter(Boolean).join('\n\n');
    return { ...note, format: 'text', content: combined, items: [], updatedAt: now };
  }

  if (note.format === 'text') {
    const parsedItems = textToListItems(note.content);
    return { ...note, format: target, content: '', items: parsedItems, updatedAt: now };
  }

  return { ...note, format: target, updatedAt: now };
}

export function formatItemLine(item: { text: string; rating?: string; meta?: string; checked?: boolean }, style: 'bullets' | 'keep-checklist'): string {
  const suffix: string[] = [];
  if (item.rating) suffix.push(item.rating);
  if (item.meta) suffix.push(item.meta);
  const details = suffix.length > 0 ? ` — ${suffix.join(' · ')}` : '';

  if (style === 'bullets') {
    return `• ${item.text}${details}`;
  }
  return `${item.text}${details}`;
}

export function formatNoteForKeep(note: Note, style: 'bullets' | 'keep-checklist' = 'bullets'): string {
  const lines: string[] = [];
  if (note.title.trim()) {
    lines.push(note.title.trim());
    lines.push('');
  }
  if (note.aiSummary?.trim()) {
    lines.push(`Summary: ${note.aiSummary.trim()}`);
    if (note.aiSummaryBullets && note.aiSummaryBullets.length > 0) {
      for (const b of note.aiSummaryBullets) {
        lines.push(`• ${b}`);
      }
    }
    lines.push('');
  }
  if (note.format === 'text' && note.content.trim()) {
    lines.push(note.content.trim());
  } else if (note.items.length > 0) {
    for (const item of note.items) {
      lines.push(formatItemLine(item, style));
    }
  }
  return lines.join('\n').trim();
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function formatRelativeTime(iso: string): string {
  const timestamp = Date.parse(iso);
  if (Number.isNaN(timestamp)) return 'Recently';
  const diffMs = Date.now() - timestamp;
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function getNotePreviewCounts(note: Note): { total: number; checked: number } {
  if (note.format === 'text') return { total: 0, checked: 0 };
  if (typeof note.itemCount === 'number') {
    return { total: note.itemCount, checked: note.checkedCount ?? 0 };
  }
  const total = note.items.length;
  const checked = note.items.filter((i) => i.checked).length;
  return { total, checked };
}

export function noteHasSearchMatch(note: Note, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  if (note.title.toLowerCase().includes(q)) return true;
  if (note.content.toLowerCase().includes(q)) return true;
  if (note.aiSummary?.toLowerCase().includes(q)) return true;
  if (note.labels.some((l) => l.toLowerCase().includes(q))) return true;
  if (
    note.items.some(
      (i) =>
        i.text.toLowerCase().includes(q) ||
        i.rating?.toLowerCase().includes(q) ||
        i.meta?.toLowerCase().includes(q),
    )
  ) {
    return true;
  }
  return false;
}
