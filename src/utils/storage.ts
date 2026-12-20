import type { Note } from '../types/notes';

const NOTES_KEY = 'pinmark.notes.v1';
const LABELS_KEY = 'pinmark.labels.v1';
const NOTICE_DISMISSED_KEY = 'pinmark.keep_notice_dismissed.v1';
const LAYOUT_KEY = 'pinmark.layout.v1';

export function loadNotes(): Note[] {
  try {
    const raw = localStorage.getItem(NOTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is Note => Boolean(item && typeof item === 'object' && typeof (item as Note).id === 'string'));
  } catch {
    return [];
  }
}

export function saveNotes(notes: Note[]): void {
  try {
    localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
  } catch (err) {
    console.error('Failed to persist notes:', err);
  }
}

export function loadCustomLabels(): string[] {
  try {
    const raw = localStorage.getItem(LABELS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
  } catch {
    return [];
  }
}

export function saveCustomLabels(labels: string[]): void {
  try {
    localStorage.setItem(LABELS_KEY, JSON.stringify(labels));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadNoticeDismissed(): boolean {
  try {
    return localStorage.getItem(NOTICE_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveNoticeDismissed(dismissed: boolean): void {
  try {
    localStorage.setItem(NOTICE_DISMISSED_KEY, dismissed ? '1' : '0');
  } catch {
    // Ignore
  }
}

export function loadLayoutMode(): 'grid' | 'list' {
  try {
    return localStorage.getItem(LAYOUT_KEY) === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

export function saveLayoutMode(mode: 'grid' | 'list'): void {
  try {
    localStorage.setItem(LAYOUT_KEY, mode);
  } catch {
    // Ignore
  }
}
