import type { AiAssistResponse, AiMode, Note, SummaryStyle } from '../types/notes';

export interface AiAssistRequest {
  mode: AiMode;
  prompt?: string;
  notes?: Note[];
  summaryStyle?: SummaryStyle;
  useWebSearch?: boolean;
  existingItemsText?: string[];
  signal?: AbortSignal;
}

export async function runAiAssist(request: AiAssistRequest): Promise<AiAssistResponse> {
  const compactNotes = (request.notes ?? []).map((note) => ({
    title: note.title,
    content: note.content,
    labels: note.labels,
    items: note.items.map((item) => ({
      text: item.text,
      checked: item.checked,
      rating: item.rating,
      meta: item.meta,
    })),
  }));

  const res = await fetch('/api/ai/assist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: request.mode,
      prompt: request.prompt ?? '',
      notes: compactNotes,
      summaryStyle: request.summaryStyle ?? 'concise',
      useWebSearch: Boolean(request.useWebSearch),
      existingItemsText: request.existingItemsText ?? [],
    }),
    signal: request.signal,
  });

  const data = (await res.json().catch(() => ({}))) as Partial<AiAssistResponse> & { error?: string };

  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }

  return {
    mode: data.mode ?? request.mode,
    title: data.title ?? 'Untitled',
    summary: data.summary ?? '',
    bullets: Array.isArray(data.bullets) ? data.bullets : [],
    items: Array.isArray(data.items) ? data.items : [],
    suggestedListName: data.suggestedListName ?? 'Watch List',
    sources: Array.isArray(data.sources) ? data.sources : [],
    noteCount: data.noteCount,
  };
}
