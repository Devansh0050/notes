import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const MODEL = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

interface SourceCitation {
  url: string;
  title?: string;
}

interface RawAiItem {
  text?: unknown;
  rating?: unknown;
  meta?: unknown;
  rank?: unknown;
}

interface ParsedAiPayload {
  title?: unknown;
  summary?: unknown;
  bullets?: unknown;
  items?: unknown;
  suggestedListName?: unknown;
}

interface NoteInput {
  title?: string;
  content?: string;
  items?: Array<{ text: string; checked?: boolean; rating?: string; meta?: string }>;
  labels?: string[];
}

function extractSources(interaction: unknown): SourceCitation[] {
  const seen = new Set<string>();
  const sources: SourceCitation[] = [];
  const steps = (interaction as { steps?: Array<Record<string, unknown>> })?.steps;
  if (!Array.isArray(steps)) return sources;

  for (const step of steps) {
    if (step?.type === 'model_output' && Array.isArray(step.content)) {
      for (const block of step.content as Array<Record<string, unknown>>) {
        if (block?.type === 'text' && Array.isArray(block.annotations)) {
          for (const ann of block.annotations as Array<Record<string, unknown>>) {
            if (ann?.type === 'url_citation' && typeof ann.url === 'string' && ann.url.startsWith('http')) {
              if (!seen.has(ann.url)) {
                seen.add(ann.url);
                sources.push({
                  url: ann.url,
                  title: typeof ann.title === 'string' && ann.title.trim() ? ann.title.trim() : undefined,
                });
              }
            }
          }
        }
      }
    }
  }
  return sources.slice(0, 12);
}

function parseJsonSafely(raw: string): ParsedAiPayload | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const candidates: string[] = [trimmed];
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    candidates.push(fenceMatch[1].trim());
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as ParsedAiPayload;
      }
    } catch {
      // Try next candidate
    }
  }
  return null;
}

function normalizeString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizePayload(mode: 'curate' | 'summarize' | 'tasks', parsed: ParsedAiPayload | null, fallbackText: string) {
  const title = normalizeString(parsed?.title) || (mode === 'summarize' ? 'Note Summary' : mode === 'tasks' ? 'Action Items' : 'Curated List');
  const summary = normalizeString(parsed?.summary) || (parsed ? '' : fallbackText.trim());

  const bullets: string[] = [];
  if (Array.isArray(parsed?.bullets)) {
    for (const b of parsed.bullets) {
      const clean = normalizeString(b);
      if (clean) bullets.push(clean);
    }
  }

  const items: Array<{ text: string; rating?: string; meta?: string; rank?: number }> = [];
  if (Array.isArray(parsed?.items)) {
    parsed.items.forEach((rawItem, idx) => {
      if (typeof rawItem === 'string') {
        const clean = rawItem.trim();
        if (clean) items.push({ text: clean, rank: idx + 1 });
        return;
      }
      if (!rawItem || typeof rawItem !== 'object') return;
      const obj = rawItem as RawAiItem;
      const text = normalizeString(obj.text);
      if (!text) return;
      const rating = normalizeString(obj.rating);
      const meta = normalizeString(obj.meta);
      const rank = typeof obj.rank === 'number' && Number.isFinite(obj.rank) && obj.rank > 0 ? Math.round(obj.rank) : idx + 1;
      items.push({
        text,
        ...(rating ? { rating } : {}),
        ...(meta ? { meta } : {}),
        rank,
      });
    });
  }

  // Fallback: extract markdown bullet lines if JSON failed to parse
  if (!parsed && fallbackText.trim() && items.length === 0) {
    const lines = fallbackText.split(/\r?\n/);
    let rankCounter = 1;
    for (const line of lines) {
      const match = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(?:\[[ xX]\]\s*)?(.+)$/);
      if (match && match[1]) {
        const cleaned = match[1].replace(/\*\*/g, '').trim();
        if (cleaned) {
          if (mode === 'summarize') {
            bullets.push(cleaned);
          } else {
            items.push({ text: cleaned, rank: rankCounter++ });
          }
        }
      }
    }
  }

  const suggestedListName = normalizeString(parsed?.suggestedListName) || (mode === 'curate' ? 'Watch List' : 'Tasks');
  return { mode, title, summary, bullets, items, suggestedListName };
}

function formatNotesForPrompt(notes: NoteInput[]): string {
  return notes
    .map((n, index) => {
      const lines: string[] = [];
      lines.push(`--- Note ${index + 1}: ${n.title?.trim() || 'Untitled'} ---`);
      if (Array.isArray(n.labels) && n.labels.length > 0) {
        lines.push(`Labels: ${n.labels.join(', ')}`);
      }
      if (n.content && n.content.trim()) {
        lines.push(n.content.trim());
      }
      if (Array.isArray(n.items) && n.items.length > 0) {
        for (const item of n.items.slice(0, 150)) {
          const mark = item.checked ? '[x]' : '[ ]';
          const extra = [item.rating, item.meta].filter(Boolean).join(' · ');
          lines.push(`${mark} ${item.text}${extra ? ` (${extra})` : ''}`);
        }
      }
      return lines.join('\n');
    })
    .join('\n\n');
}

const RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    title: {
      type: 'string',
      description: 'Short, clear, natural title for the resulting note or list.',
    },
    summary: {
      type: 'string',
      description: 'Concise overview paragraph (1-3 sentences).',
    },
    bullets: {
      type: 'array',
      items: { type: 'string' },
      description: 'Key takeaway bullet points (especially for summarize mode).',
    },
    suggestedListName: {
      type: 'string',
      description: 'Best target collection name, such as "Watch List", "Reading List", "Grocery List", or "Tasks".',
    },
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          rank: { type: 'integer', description: '1-based rank or order number.' },
          text: { type: 'string', description: 'Primary item label (e.g., movie title or concise task).' },
          rating: {
            type: 'string',
            description: 'Optional score or rating when applicable (e.g., "8.4 IMDb"). Omit if not applicable.',
          },
          meta: {
            type: 'string',
            description: 'Optional short context separated by middle dots (e.g., "Sci-Fi · 2026" or "High priority").',
          },
        },
        required: ['text'],
      },
      description: 'Ordered list of curated entries or actionable tasks.',
    },
  },
  required: ['title', 'summary', 'bullets', 'items', 'suggestedListName'],
};

function buildPrompts(params: {
  mode: 'curate' | 'summarize' | 'tasks';
  prompt: string;
  notes: NoteInput[];
  summaryStyle: string;
  existingItemsText: string[];
}): { systemInstruction: string; userInput: string } {
  const today = 'December 18, 2026';
  const notesBlock = params.notes.length > 0 ? formatNotesForPrompt(params.notes) : '';

  if (params.mode === 'summarize') {
    const styleGuide =
      params.summaryStyle === 'bullets'
        ? 'Keep summary to 1 short intro sentence and put 5–10 crisp, high-signal takeaway strings in `bullets`.'
        : params.summaryStyle === 'actionable'
          ? 'Keep summary brief (1–2 sentences), put key decisions/findings in `bullets`, and put concrete next steps in `items`.'
          : 'Write a crisp, cohesive 2–4 sentence `summary` and include 3–5 concise key highlights in `bullets`.';

    return {
      systemInstruction:
        `You are a sharp, concise note-taking assistant. Today is ${today}. ` +
        `Summarize the user's note content accurately without inventing facts. ` +
        `${styleGuide} ` +
        `Always return a single valid JSON object matching the requested schema.`,
      userInput: [
        notesBlock ? `Here are the note(s) to summarize:\n\n${notesBlock}` : '',
        params.prompt ? `Additional instruction / text:\n${params.prompt}` : '',
        'Produce the JSON summary now.',
      ]
        .filter(Boolean)
        .join('\n\n'),
    };
  }

  if (params.mode === 'tasks') {
    return {
      systemInstruction:
        `You are a practical productivity assistant. Today is ${today}. ` +
        `Convert the user's notes or request into crisp, actionable, checkable tasks inside \`items\`. ` +
        `Start each task with a clear verb when natural. Keep tasks concrete and concise (under 14 words each). ` +
        `Use \`meta\` only when a brief priority, timeframe, or category genuinely helps (e.g. "Priority · Today"). ` +
        `Write a 1-sentence overview in \`summary\` and leave \`bullets\` as concise milestone takeaways if helpful (or empty array). ` +
        `Always return a single valid JSON object matching the requested schema.`,
      userInput: [
        notesBlock ? `Source note(s):\n\n${notesBlock}` : '',
        params.prompt ? `Request:\n${params.prompt}` : 'Extract all clear action items and next steps from the source notes.',
        'Produce the JSON task list now.',
      ]
        .filter(Boolean)
        .join('\n\n'),
    };
  }

  // curate mode
  return {
    systemInstruction:
      `You are an expert curator and note-taking assistant. Today is ${today}. ` +
      `When the user asks for a curated or ranked list (for example "top 100 movies of 2026 with IMDb ratings"), fulfill the requested count completely when possible (up to 100 distinct items) with real, accurate entries. ` +
      `For ratings (such as IMDb), use real known ratings formatted cleanly like "8.4 IMDb" when available; if a very recent or unreleased title does not yet have a confirmed rating, write "TBD" or omit it rather than fabricating a precise decimal—or mark approximate clearly if estimated. ` +
      `Keep each entry concise so long lists (like 50–100 items) complete cleanly without truncation: \`text\` = title (with year only if mixed years), \`rating\` = e.g. "8.2 IMDb", \`meta\` = short 1–3 word tag like "Sci-Fi" or "Drama · A24". ` +
      `Also provide a short 1–2 sentence \`summary\`, 3–5 brief highlight \`bullets\`, and set \`suggestedListName\` (e.g. "Watch List" for movies/shows, "Reading List" for books, "Tasks" for routines/checklists). ` +
      `Do not duplicate items. Return ONLY a single valid JSON object matching the schema.`,
    userInput: [
      `Request: ${params.prompt}`,
      notesBlock ? `Context from current note:\n\n${notesBlock}` : '',
      params.existingItemsText.length > 0
        ? `Avoid duplicating these already-saved items if expanding the list (showing up to 40): ${params.existingItemsText.slice(0, 40).join(', ')}`
        : '',
      'Produce the complete curated list as JSON now.',
    ]
      .filter(Boolean)
      .join('\n\n'),
  };
}

function getReadableError(err: unknown): { status: number; message: string } {
  const errorObj = err as { status?: number; code?: number; message?: string };
  const status = typeof errorObj?.status === 'number' ? errorObj.status : typeof errorObj?.code === 'number' ? errorObj.code : 500;
  const raw = typeof errorObj?.message === 'string' ? errorObj.message : 'Unexpected AI service error.';

  if (raw.includes('GEMINI_API_KEY')) {
    return { status: 500, message: 'AI service key is missing. Check Settings > Secrets.' };
  }
  if (status === 429 || raw.includes('RESOURCE_EXHAUSTED')) {
    return { status: 429, message: 'AI rate limit reached. Please wait a moment and try again.' };
  }
  if (status === 503 || raw.includes('UNAVAILABLE') || raw.includes('high demand')) {
    return { status: 503, message: 'The AI service is temporarily experiencing high demand. Please try again in a moment.' };
  }
  if (status === 403 || raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID')) {
    return { status: 403, message: 'AI key was rejected. Please verify your key in Settings > Secrets.' };
  }
  return { status: status >= 400 && status < 600 ? status : 500, message: raw.slice(0, 300) };
}

function isTransientError(err: unknown): boolean {
  const e = err as { status?: number; code?: number; message?: string };
  const status = e?.status ?? e?.code;
  const msg = e?.message ?? '';
  return status === 429 || status === 503 || status === 500 || msg.includes('UNAVAILABLE') || msg.includes('high demand');
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let attempt = 0;
  while (true) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= maxRetries || !isTransientError(err)) {
        throw err;
      }
      const delayMs = 900 * Math.pow(2, attempt);
      attempt += 1;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/ai/assist', async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        mode?: unknown;
        prompt?: unknown;
        notes?: unknown;
        summaryStyle?: unknown;
        useWebSearch?: unknown;
        existingItemsText?: unknown;
      };

      const mode = body.mode === 'summarize' || body.mode === 'tasks' || body.mode === 'curate' ? body.mode : 'curate';
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 8000) : '';
      const notes = Array.isArray(body.notes) ? (body.notes.slice(0, 30) as NoteInput[]) : [];
      const summaryStyle = typeof body.summaryStyle === 'string' ? body.summaryStyle : 'concise';
      const useWebSearch = body.useWebSearch === true;
      const existingItemsText = Array.isArray(body.existingItemsText)
        ? body.existingItemsText.filter((x): x is string => typeof x === 'string').slice(0, 100)
        : [];

      if (!prompt && notes.length === 0) {
        res.status(400).json({ error: 'Please enter a prompt or select at least one note.' });
        return;
      }

      const ai = getGeminiClient();
      const { systemInstruction, userInput } = buildPrompts({
        mode,
        prompt,
        notes,
        summaryStyle,
        existingItemsText,
      });

      const tools = useWebSearch ? [{ type: 'google_search' as const }] : undefined;

      let interaction: Awaited<ReturnType<typeof ai.interactions.create>>;
      try {
        interaction = await withRetry(() =>
          ai.interactions.create({
            model: MODEL,
            input: userInput,
            system_instruction: systemInstruction,
            ...(tools ? { tools } : {}),
            generation_config: {
              thinking_level: 'low',
            },
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: RESPONSE_SCHEMA,
            },
            store: false,
          }),
        );
      } catch (firstErr) {
        // Some grounded requests reject strict JSON schema; fall back to unconstrained JSON instructions while keeping search grounding.
        const errStatus = (firstErr as { status?: number })?.status;
        if (tools && errStatus === 400) {
          interaction = await withRetry(() =>
            ai.interactions.create({
              model: MODEL,
              input:
                userInput +
                '\n\nOutput raw JSON only with keys: title (string), summary (string), bullets (string[]), suggestedListName (string), items ({rank, text, rating?, meta?}[]). Do not wrap in markdown code fences.',
              system_instruction: systemInstruction,
              tools,
              generation_config: { thinking_level: 'low' },
              store: false,
            }),
          );
        } else {
          throw firstErr;
        }
      }

      const outputText = interaction.output_text ?? '';
      const parsed = parseJsonSafely(outputText);
      const normalized = normalizePayload(mode, parsed, outputText);
      const sources = extractSources(interaction);

      if (!normalized.summary && normalized.bullets.length === 0 && normalized.items.length === 0) {
        res.status(502).json({ error: 'The AI returned an empty response. Please try rephrasing your request.' });
        return;
      }

      res.json({
        ...normalized,
        sources,
        noteCount: notes.length,
      });
    } catch (err) {
      console.error('AI assist error:', err);
      const { status, message } = getReadableError(err);
      res.status(status).json({ error: message });
    }
  });

  const distDir = path.resolve(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (isProd) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Pinmark server listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
