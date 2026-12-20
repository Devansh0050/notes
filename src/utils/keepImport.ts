import type { Note, NoteColor, NoteListItem } from '../types/notes';
import { createId, textToListItems } from './noteHelpers';

interface KeepTakeoutLabel {
  name?: string;
}

interface KeepTakeoutListItem {
  text?: string;
  isChecked?: boolean;
}

interface KeepTakeoutNote {
  title?: string;
  textContent?: string;
  listContent?: KeepTakeoutListItem[];
  isPinned?: boolean;
  isArchived?: boolean;
  isTrashed?: boolean;
  color?: string;
  labels?: KeepTakeoutLabel[];
  userEditedTimestampUsec?: number;
  createdTimestampUsec?: number;
}

function mapKeepColor(raw?: string): NoteColor {
  switch ((raw ?? '').toUpperCase()) {
    case 'YELLOW':
    case 'ORANGE':
    case 'BROWN':
      return 'butter';
    case 'GREEN':
    case 'TEAL':
      return 'sage';
    case 'BLUE':
    case 'CERULEAN':
    case 'DARK_BLUE':
      return 'mist';
    case 'RED':
    case 'PINK':
    case 'PURPLE':
      return 'blush';
    case 'GRAY':
    case 'GREY':
      return 'stone';
    default:
      return 'default';
  }
}

function usecToIso(usec?: number): string {
  if (typeof usec === 'number' && Number.isFinite(usec) && usec > 0) {
    return new Date(Math.floor(usec / 1000)).toISOString();
  }
  return new Date().toISOString();
}

export function parseKeepJsonNote(data: unknown, fallbackTitle?: string): Note[] {
  if (Array.isArray(data)) {
    return data.flatMap((entry) => parseKeepJsonNote(entry));
  }
  if (!data || typeof data !== 'object') return [];

  const obj = data as KeepTakeoutNote & Partial<Note>;

  // Support re-importing Pinmark's own backup JSON
  if (typeof obj.format === 'string' && (obj.format === 'text' || obj.format === 'checklist' || obj.format === 'bullets')) {
    const now = new Date().toISOString();
    return [
      {
        id: createId('note'),
        title: typeof obj.title === 'string' ? obj.title : '',
        content: typeof obj.content === 'string' ? obj.content : '',
        format: obj.format,
        items: Array.isArray(obj.items)
          ? obj.items.map((item, idx) => ({
              id: createId('item'),
              text: String(item.text ?? ''),
              checked: Boolean(item.checked),
              ...(item.rating ? { rating: String(item.rating) } : {}),
              ...(item.meta ? { meta: String(item.meta) } : {}),
              rank: idx + 1,
            }))
          : [],
        labels: Array.isArray(obj.labels)
          ? (obj.labels as unknown[]).filter((l): l is string => typeof l === 'string')
          : [],
        color: obj.color ?? 'default',
        pinned: Boolean(obj.pinned),
        archived: Boolean(obj.archived),
        aiSummary: typeof obj.aiSummary === 'string' ? obj.aiSummary : undefined,
        aiSummaryBullets: Array.isArray(obj.aiSummaryBullets) ? obj.aiSummaryBullets : undefined,
        isWatchList: Boolean(obj.isWatchList),
        createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : now,
        updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : now,
      },
    ];
  }

  if (obj.isTrashed) return [];

  const title = (typeof obj.title === 'string' ? obj.title : fallbackTitle ?? '').trim();
  const labels = Array.isArray(obj.labels)
    ? obj.labels.map((l) => (typeof l?.name === 'string' ? l.name.trim() : '')).filter(Boolean)
    : [];

  const isChecklist = Array.isArray(obj.listContent) && obj.listContent.length > 0;
  const items: NoteListItem[] = isChecklist
    ? (obj.listContent ?? [])
        .filter((li) => typeof li?.text === 'string' && li.text.trim().length > 0)
        .map((li, idx) => ({
          id: createId('item'),
          text: (li.text ?? '').trim(),
          checked: Boolean(li.isChecked),
          rank: idx + 1,
        }))
    : [];

  const content = typeof obj.textContent === 'string' ? obj.textContent.trim() : '';
  if (!title && !content && items.length === 0) return [];

  const isWatchList =
    title.toLowerCase() === 'watch list' ||
    title.toLowerCase() === 'watchlist' ||
    labels.some((l) => l.toLowerCase() === 'watch list' || l.toLowerCase() === 'watchlist');

  return [
    {
      id: createId('note'),
      title,
      content: isChecklist ? '' : content,
      format: isChecklist ? 'checklist' : 'text',
      items,
      labels,
      color: mapKeepColor(obj.color),
      pinned: Boolean(obj.isPinned),
      archived: Boolean(obj.isArchived),
      isWatchList,
      createdAt: usecToIso(obj.createdTimestampUsec ?? obj.userEditedTimestampUsec),
      updatedAt: usecToIso(obj.userEditedTimestampUsec ?? obj.createdTimestampUsec),
    },
  ];
}

export function parsePlainTextNote(raw: string, titleOverride?: string, asBullets?: boolean): Note | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const lines = trimmed.split(/\r?\n/);
  let title = (titleOverride ?? '').trim();
  let bodyLines = lines;

  if (!title && lines.length > 1 && lines[0].length <= 90 && !/^\s*(?:[-*•☐☑]|\d+[.)]|\[[ xX]\])/.test(lines[0])) {
    title = lines[0].replace(/^#+\s*/, '').trim();
    bodyLines = lines.slice(1);
  }

  const body = bodyLines.join('\n').trim();
  const nonEmptyLines = bodyLines.map((l) => l.trim()).filter(Boolean);
  const bulletLikeCount = nonEmptyLines.filter((l) => /^(?:[-*•☐☑✓✔]|\d+[.)]|\[[ xX]\])\s*/.test(l)).length;
  const checkboxLikeCount = nonEmptyLines.filter((l) => /^(?:☐|☑|\[[ xX]\])\s*/.test(l)).length;

  const now = new Date().toISOString();

  if (checkboxLikeCount >= 2 || (checkboxLikeCount > 0 && checkboxLikeCount === nonEmptyLines.length)) {
    const cleaned = nonEmptyLines
      .map((l) => l.replace(/^☐\s*/, '[ ] ').replace(/^(?:☑|✓|✔)\s*/, '[x] '))
      .join('\n');
    return {
      id: createId('note'),
      title,
      content: '',
      format: 'checklist',
      items: textToListItems(cleaned),
      labels: [],
      color: 'default',
      pinned: false,
      archived: false,
      createdAt: now,
      updatedAt: now,
    };
  }

  if (asBullets || (bulletLikeCount >= 2 && bulletLikeCount >= Math.ceil(nonEmptyLines.length * 0.6))) {
    return {
      id: createId('note'),
      title,
      content: '',
      format: 'bullets',
      items: textToListItems(body || trimmed),
      labels: [],
      color: 'default',
      pinned: false,
      archived: false,
      createdAt: now,
      updatedAt: now,
    };
  }

  return {
    id: createId('note'),
    title,
    content: body || trimmed,
    format: 'text',
    items: [],
    labels: [],
    color: 'default',
    pinned: false,
    archived: false,
    createdAt: now,
    updatedAt: now,
  };
}

export function exportNotesAsJson(notes: Note[]): void {
  const payload = JSON.stringify(notes, null, 2);
  const blob = new Blob([payload], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `pinmark-notes-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
