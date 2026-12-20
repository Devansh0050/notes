export type NoteFormat = 'text' | 'checklist' | 'bullets';

export type NoteColor = 'default' | 'butter' | 'sage' | 'mist' | 'blush' | 'stone';

export interface NoteListItem {
  id: string;
  text: string;
  checked: boolean;
  rating?: string;
  meta?: string;
  rank?: number;
}

export interface NoteSource {
  url: string;
  title?: string;
}

export interface Note {
  id: string;
  title: string;
  content: string;
  format: NoteFormat;
  items: NoteListItem[];
  previewItems?: NoteListItem[];
  itemCount?: number;
  checkedCount?: number;
  itemsLoaded?: boolean;
  labels: string[];
  color: NoteColor;
  pinned: boolean;
  archived: boolean;
  aiSummary?: string;
  aiSummaryBullets?: string[];
  sources?: NoteSource[];
  isWatchList?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
  customLabels: string[];
  layoutMode: 'grid' | 'list';
  noticeDismissed: boolean;
}

export type WorkspaceView = 'notes' | 'watchlist' | 'checklists' | 'summaries' | 'archive' | 'label';

export type AiMode = 'curate' | 'summarize' | 'tasks';

export type SummaryStyle = 'concise' | 'bullets' | 'actionable';

export interface AiGeneratedItem {
  text: string;
  rating?: string;
  meta?: string;
  rank?: number;
}

export interface AiAssistResponse {
  mode: AiMode;
  title: string;
  summary: string;
  bullets: string[];
  items: AiGeneratedItem[];
  suggestedListName: string;
  sources: NoteSource[];
  noteCount?: number;
}

export interface AiAssistContext {
  mode: AiMode;
  noteId?: string;
  noteIds?: string[];
  initialPrompt?: string;
  defaultAutoAddWatchList?: boolean;
  defaultFormat?: NoteFormat;
  onDraftApply?: (result: AiAssistResponse, format: NoteFormat, selectedItems: AiGeneratedItem[]) => void;
}
