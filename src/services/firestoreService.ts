import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  Note,
  NoteColor,
  NoteFormat,
  NoteListItem,
  NoteSource,
  UserProfile,
} from '../types/notes';
import { createId } from '../utils/noteHelpers';

// ── Blueprint-synchronized bounds ─────────────────────────────────────────────
const MAX_ID = 128;
const MAX_DISPLAY_NAME = 120;
const MAX_EMAIL = 200;
const MAX_PHOTO_URL = 500;
const MAX_CUSTOM_LABELS = 50;
const MAX_TITLE = 200;
const MAX_CONTENT = 30000;
const MAX_LABELS = 20;
const MAX_SUMMARY = 5000;
const MAX_SUMMARY_BULLETS = 20;
const MAX_SOURCES = 12;
const MAX_PREVIEW_ITEMS = 8;
const MAX_ITEM_TEXT = 500;
const MAX_RATING = 60;
const MAX_META = 180;
const MAX_ITEMS_COUNT = 2000;
const BATCH_CHUNK = 380;

const VALID_COLORS: NoteColor[] = ['default', 'butter', 'sage', 'mist', 'blush', 'stone'];
const VALID_FORMATS: NoteFormat[] = ['text', 'checklist', 'bullets'];

function safeId(raw: string, prefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, MAX_ID);
  return cleaned.length > 0 ? cleaned : createId(prefix).slice(0, MAX_ID);
}

function clamp(val: string | undefined, max: number): string {
  if (!val) return '';
  return val.slice(0, max);
}

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (value && typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof value === 'string' && value.length > 0) return value;
  return new Date().toISOString();
}

function sanitizeLabels(labels: string[] | undefined, maxCount: number): string[] {
  if (!Array.isArray(labels)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const label of labels) {
    const clean = String(label ?? '').trim().slice(0, 60);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= maxCount) break;
  }
  return out;
}

function sanitizeSources(sources: NoteSource[] | undefined): NoteSource[] {
  if (!Array.isArray(sources)) return [];
  const out: NoteSource[] = [];
  for (const src of sources) {
    if (!src || typeof src.url !== 'string' || !src.url.trim()) continue;
    const entry: NoteSource = { url: src.url.trim().slice(0, 500) };
    if (src.title && src.title.trim()) entry.title = src.title.trim().slice(0, 180);
    out.push(entry);
    if (out.length >= MAX_SOURCES) break;
  }
  return out;
}

export function buildPreviewItems(items: NoteListItem[]): NoteListItem[] {
  const unchecked = items.filter((i) => !i.checked);
  const source = unchecked.length >= MAX_PREVIEW_ITEMS ? unchecked : [...unchecked, ...items.filter((i) => i.checked)];
  return source.slice(0, MAX_PREVIEW_ITEMS).map((item, idx) => {
    const entry: NoteListItem = {
      id: safeId(item.id, 'item'),
      text: clamp(item.text.trim(), MAX_ITEM_TEXT) || 'Untitled item',
      checked: Boolean(item.checked),
      rank: typeof item.rank === 'number' && Number.isFinite(item.rank) ? Math.max(0, Math.min(10000, Math.round(item.rank))) : idx + 1,
    };
    if (item.rating && item.rating.trim()) entry.rating = clamp(item.rating.trim(), MAX_RATING);
    if (item.meta && item.meta.trim()) entry.meta = clamp(item.meta.trim(), MAX_META);
    return entry;
  });
}

function buildItemPayload(ownerId: string, noteId: string, item: NoteListItem, fallbackRank: number) {
  const payload: Record<string, unknown> = {
    ownerId,
    noteId,
    text: clamp(item.text.trim(), MAX_ITEM_TEXT) || 'Untitled item',
    checked: Boolean(item.checked),
    rank:
      typeof item.rank === 'number' && Number.isFinite(item.rank)
        ? Math.max(0, Math.min(10000, Math.round(item.rank)))
        : fallbackRank,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (item.rating && item.rating.trim()) payload.rating = clamp(item.rating.trim(), MAX_RATING);
  if (item.meta && item.meta.trim()) payload.meta = clamp(item.meta.trim(), MAX_META);
  return payload;
}

function mapDocToNote(id: string, data: Record<string, unknown>): Note {
  const previewRaw = Array.isArray(data.previewItems) ? data.previewItems : [];
  const previewItems: NoteListItem[] = previewRaw
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
    .map((x, idx) => ({
      id: typeof x.id === 'string' ? x.id : `preview_${idx}`,
      text: typeof x.text === 'string' ? x.text : '',
      checked: Boolean(x.checked),
      ...(typeof x.rating === 'string' && x.rating ? { rating: x.rating } : {}),
      ...(typeof x.meta === 'string' && x.meta ? { meta: x.meta } : {}),
      rank: typeof x.rank === 'number' ? x.rank : idx + 1,
    }));

  const format = VALID_FORMATS.includes(data.format as NoteFormat) ? (data.format as NoteFormat) : 'text';
  const color = VALID_COLORS.includes(data.color as NoteColor) ? (data.color as NoteColor) : 'default';

  return {
    id,
    title: typeof data.title === 'string' ? data.title : '',
    content: typeof data.content === 'string' ? data.content : '',
    format,
    items: previewItems,
    previewItems,
    itemCount: typeof data.itemCount === 'number' ? data.itemCount : previewItems.length,
    checkedCount: typeof data.checkedCount === 'number' ? data.checkedCount : previewItems.filter((i) => i.checked).length,
    itemsLoaded: format === 'text',
    labels: Array.isArray(data.labels) ? data.labels.filter((l): l is string => typeof l === 'string') : [],
    color,
    pinned: Boolean(data.pinned),
    archived: Boolean(data.archived),
    isWatchList: Boolean(data.isWatchList),
    ...(typeof data.aiSummary === 'string' && data.aiSummary ? { aiSummary: data.aiSummary } : {}),
    ...(Array.isArray(data.aiSummaryBullets)
      ? { aiSummaryBullets: data.aiSummaryBullets.filter((b): b is string => typeof b === 'string') }
      : {}),
    ...(Array.isArray(data.sources)
      ? {
          sources: data.sources
            .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object' && typeof s.url === 'string'))
            .map((s) => ({
              url: String(s.url),
              ...(typeof s.title === 'string' ? { title: s.title } : {}),
            })),
        }
      : {}),
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

function mapDocToItem(id: string, data: Record<string, unknown>): NoteListItem {
  return {
    id,
    text: typeof data.text === 'string' ? data.text : '',
    checked: Boolean(data.checked),
    ...(typeof data.rating === 'string' && data.rating ? { rating: data.rating } : {}),
    ...(typeof data.meta === 'string' && data.meta ? { meta: data.meta } : {}),
    rank: typeof data.rank === 'number' ? data.rank : 0,
  };
}

// ── User Profile & Preferences ────────────────────────────────────────────────
export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const profileData: Record<string, unknown> = {
        uid: user.uid,
        displayName: clamp(user.displayName || user.email?.split('@')[0] || 'User', MAX_DISPLAY_NAME),
        email: clamp(user.email || '', MAX_EMAIL),
        customLabels: [],
        layoutMode: 'grid',
        noticeDismissed: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (user.photoURL) {
        profileData.photoURL = clamp(user.photoURL, MAX_PHOTO_URL);
      }
      await setDoc(ref, profileData);
      return {
        uid: user.uid,
        displayName: profileData.displayName as string,
        email: profileData.email as string,
        photoURL: user.photoURL ?? undefined,
        customLabels: [],
        layoutMode: 'grid',
        noticeDismissed: false,
      };
    }

    const d = snap.data() as Record<string, unknown>;
    return {
      uid: user.uid,
      displayName: typeof d.displayName === 'string' ? d.displayName : user.displayName || 'User',
      email: typeof d.email === 'string' ? d.email : user.email || '',
      photoURL: typeof d.photoURL === 'string' ? d.photoURL : user.photoURL ?? undefined,
      customLabels: Array.isArray(d.customLabels) ? d.customLabels.filter((x): x is string => typeof x === 'string') : [],
      layoutMode: d.layoutMode === 'list' ? 'list' : 'grid',
      noticeDismissed: Boolean(d.noticeDismissed),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserPreferences(
  uid: string,
  prefs: Partial<Pick<UserProfile, 'customLabels' | 'layoutMode' | 'noticeDismissed'>>,
): Promise<void> {
  const path = `users/${uid}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (prefs.customLabels !== undefined) payload.customLabels = sanitizeLabels(prefs.customLabels, MAX_CUSTOM_LABELS);
  if (prefs.layoutMode !== undefined) payload.layoutMode = prefs.layoutMode === 'list' ? 'list' : 'grid';
  if (prefs.noticeDismissed !== undefined) payload.noticeDismissed = Boolean(prefs.noticeDismissed);

  try {
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ── Live Subscriptions ────────────────────────────────────────────────────────
export function subscribeToNotes(
  uid: string,
  onData: (notes: Note[]) => void,
  onError: (err: unknown) => void,
): Unsubscribe {
  const path = `users/${uid}/notes`;
  const q = query(collection(db, 'users', uid, 'notes'), where('ownerId', '==', uid), limit(200));
  return onSnapshot(
    q,
    (snapshot) => {
      const notes = snapshot.docs
        .map((d) => mapDocToNote(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
      onData(notes);
    },
    (error) => {
      console.error('Notes snapshot error:', error);
      onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Error already forwarded via onError callback
      }
    },
  );
}

export async function fetchNoteItems(uid: string, noteId: string): Promise<NoteListItem[]> {
  const path = `users/${uid}/notes/${noteId}/items`;
  try {
    const q = query(
      collection(db, 'users', uid, 'notes', noteId, 'items'),
      where('ownerId', '==', uid),
      where('noteId', '==', noteId),
      limit(500),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapDocToItem(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeToNoteItems(
  uid: string,
  noteId: string,
  onData: (items: NoteListItem[]) => void,
  onError: (err: unknown) => void,
): Unsubscribe {
  const path = `users/${uid}/notes/${noteId}/items`;
  const q = query(
    collection(db, 'users', uid, 'notes', noteId, 'items'),
    where('ownerId', '==', uid),
    where('noteId', '==', noteId),
    limit(500),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs
        .map((d) => mapDocToItem(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
      onData(items);
    },
    (error) => {
      onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Forwarded via onError
      }
    },
  );
}

// ── Note CRUD (atomic batches when subcollection items are included) ──────────
export async function createCloudNote(
  uid: string,
  draft: Omit<Note, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
): Promise<string> {
  const noteId = safeId(draft.id ?? createId('note'), 'note');
  const notePath = `users/${uid}/notes/${noteId}`;
  const validItems =
    draft.format === 'text' ? [] : draft.items.filter((i) => i.text.trim().length > 0).slice(0, MAX_ITEMS_COUNT);

  const noteDoc: Record<string, unknown> = {
    ownerId: uid,
    title: clamp(draft.title, MAX_TITLE),
    content: draft.format === 'text' ? clamp(draft.content, MAX_CONTENT) : '',
    format: VALID_FORMATS.includes(draft.format) ? draft.format : 'text',
    labels: sanitizeLabels(draft.labels, MAX_LABELS),
    color: VALID_COLORS.includes(draft.color) ? draft.color : 'default',
    pinned: Boolean(draft.pinned),
    archived: Boolean(draft.archived),
    isWatchList: Boolean(draft.isWatchList),
    previewItems: buildPreviewItems(validItems),
    itemCount: validItems.length,
    checkedCount: validItems.filter((i) => i.checked).length,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (draft.aiSummary && draft.aiSummary.trim()) {
    noteDoc.aiSummary = clamp(draft.aiSummary.trim(), MAX_SUMMARY);
  }
  if (draft.aiSummaryBullets && draft.aiSummaryBullets.length > 0) {
    noteDoc.aiSummaryBullets = draft.aiSummaryBullets.slice(0, MAX_SUMMARY_BULLETS).map((b) => clamp(b, 500));
  }
  const sources = sanitizeSources(draft.sources);
  if (sources.length > 0) {
    noteDoc.sources = sources;
  }

  try {
    const firstBatch = writeBatch(db);
    firstBatch.set(doc(db, 'users', uid, 'notes', noteId), noteDoc);

    const firstChunk = validItems.slice(0, BATCH_CHUNK);
    firstChunk.forEach((item, idx) => {
      const itemId = safeId(item.id, 'item');
      firstBatch.set(
        doc(db, 'users', uid, 'notes', noteId, 'items', itemId),
        buildItemPayload(uid, noteId, item, idx + 1),
      );
    });
    await firstBatch.commit();

    for (let offset = BATCH_CHUNK; offset < validItems.length; offset += BATCH_CHUNK) {
      const batch = writeBatch(db);
      const chunk = validItems.slice(offset, offset + BATCH_CHUNK);
      chunk.forEach((item, localIdx) => {
        const itemId = safeId(item.id, 'item');
        batch.set(
          doc(db, 'users', uid, 'notes', noteId, 'items', itemId),
          buildItemPayload(uid, noteId, item, offset + localIdx + 1),
        );
      });
      await batch.commit();
    }

    return noteId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, notePath);
  }
}

export async function updateCloudNoteStatus(
  uid: string,
  noteId: string,
  status: { pinned?: boolean; archived?: boolean },
): Promise<void> {
  const path = `users/${uid}/notes/${noteId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (status.pinned !== undefined) payload.pinned = Boolean(status.pinned);
  if (status.archived !== undefined) payload.archived = Boolean(status.archived);
  try {
    await updateDoc(doc(db, 'users', uid, 'notes', noteId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCloudNoteMetadata(
  uid: string,
  noteId: string,
  meta: Partial<Pick<Note, 'title' | 'content' | 'format' | 'labels' | 'color' | 'isWatchList'>>,
): Promise<void> {
  const path = `users/${uid}/notes/${noteId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (meta.title !== undefined) payload.title = clamp(meta.title, MAX_TITLE);
  if (meta.content !== undefined) payload.content = clamp(meta.content, MAX_CONTENT);
  if (meta.format !== undefined && VALID_FORMATS.includes(meta.format)) payload.format = meta.format;
  if (meta.labels !== undefined) payload.labels = sanitizeLabels(meta.labels, MAX_LABELS);
  if (meta.color !== undefined && VALID_COLORS.includes(meta.color)) payload.color = meta.color;
  if (meta.isWatchList !== undefined) payload.isWatchList = Boolean(meta.isWatchList);

  try {
    await updateDoc(doc(db, 'users', uid, 'notes', noteId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCloudNoteAiSummary(
  uid: string,
  noteId: string,
  summary: string | null,
  bullets?: string[],
  sources?: NoteSource[],
): Promise<void> {
  const path = `users/${uid}/notes/${noteId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };

  if (summary === null) {
    payload.aiSummary = deleteField();
    payload.aiSummaryBullets = deleteField();
  } else {
    payload.aiSummary = clamp(summary, MAX_SUMMARY);
    if (bullets && bullets.length > 0) {
      payload.aiSummaryBullets = bullets.slice(0, MAX_SUMMARY_BULLETS).map((b) => clamp(b, 500));
    } else {
      payload.aiSummaryBullets = deleteField();
    }
    const cleanSources = sanitizeSources(sources);
    if (cleanSources.length > 0) {
      payload.sources = cleanSources;
    }
  }

  try {
    await updateDoc(doc(db, 'users', uid, 'notes', noteId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudNote(uid: string, noteId: string): Promise<void> {
  const path = `users/${uid}/notes/${noteId}`;
  try {
    const itemsSnap = await getDocs(
      query(
        collection(db, 'users', uid, 'notes', noteId, 'items'),
        where('ownerId', '==', uid),
        where('noteId', '==', noteId),
        limit(500),
      ),
    );
    const docs = itemsSnap.docs;
    for (let offset = 0; offset < docs.length; offset += BATCH_CHUNK) {
      const batch = writeBatch(db);
      docs.slice(offset, offset + BATCH_CHUNK).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, 'users', uid, 'notes', noteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ── Subcollection Item Mutations ──────────────────────────────────────────────
export async function syncNoteItemStats(
  uid: string,
  noteId: string,
  allItems: NoteListItem[],
  extra?: Partial<Pick<Note, 'format' | 'labels' | 'isWatchList' | 'sources'>>,
): Promise<void> {
  const path = `users/${uid}/notes/${noteId}`;
  const payload: Record<string, unknown> = {
    previewItems: buildPreviewItems(allItems),
    itemCount: Math.min(allItems.length, MAX_ITEMS_COUNT),
    checkedCount: Math.min(allItems.filter((i) => i.checked).length, MAX_ITEMS_COUNT),
    updatedAt: serverTimestamp(),
  };
  if (extra?.format) payload.format = extra.format;
  if (extra?.labels) payload.labels = sanitizeLabels(extra.labels, MAX_LABELS);
  if (extra?.isWatchList !== undefined) payload.isWatchList = Boolean(extra.isWatchList);
  if (extra?.sources && extra.sources.length > 0) payload.sources = sanitizeSources(extra.sources);

  try {
    await updateDoc(doc(db, 'users', uid, 'notes', noteId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function addCloudNoteItems(
  uid: string,
  noteId: string,
  itemsToAdd: NoteListItem[],
  nextAllItems: NoteListItem[],
  extra?: Partial<Pick<Note, 'format' | 'labels' | 'isWatchList' | 'sources'>>,
): Promise<void> {
  const path = `users/${uid}/notes/${noteId}/items`;
  try {
    const cleanAdds = itemsToAdd.filter((i) => i.text.trim().length > 0);
    for (let offset = 0; offset < cleanAdds.length; offset += BATCH_CHUNK) {
      const batch = writeBatch(db);
      const chunk = cleanAdds.slice(offset, offset + BATCH_CHUNK);
      chunk.forEach((item, localIdx) => {
        const itemId = safeId(item.id, 'item');
        batch.set(
          doc(db, 'users', uid, 'notes', noteId, 'items', itemId),
          buildItemPayload(uid, noteId, item, item.rank ?? offset + localIdx + 1),
        );
      });
      await batch.commit();
    }
    await syncNoteItemStats(uid, noteId, nextAllItems, extra);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function toggleCloudNoteItem(
  uid: string,
  noteId: string,
  itemId: string,
  nextChecked: boolean,
  nextAllItems: NoteListItem[],
): Promise<void> {
  const path = `users/${uid}/notes/${noteId}/items/${itemId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'notes', noteId, 'items', itemId), {
      checked: nextChecked,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', uid, 'notes', noteId), {
      previewItems: buildPreviewItems(nextAllItems),
      itemCount: Math.min(nextAllItems.length, MAX_ITEMS_COUNT),
      checkedCount: Math.min(nextAllItems.filter((i) => i.checked).length, MAX_ITEMS_COUNT),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCloudNoteItem(
  uid: string,
  noteId: string,
  item: NoteListItem,
  nextAllItems: NoteListItem[],
): Promise<void> {
  const path = `users/${uid}/notes/${noteId}/items/${item.id}`;
  const itemPayload: Record<string, unknown> = {
    text: clamp(item.text.trim(), MAX_ITEM_TEXT) || 'Untitled item',
    checked: Boolean(item.checked),
    rank:
      typeof item.rank === 'number' && Number.isFinite(item.rank)
        ? Math.max(0, Math.min(10000, Math.round(item.rank)))
        : 0,
    rating: item.rating && item.rating.trim() ? clamp(item.rating.trim(), MAX_RATING) : deleteField(),
    meta: item.meta && item.meta.trim() ? clamp(item.meta.trim(), MAX_META) : deleteField(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'notes', noteId, 'items', item.id), itemPayload);
    batch.update(doc(db, 'users', uid, 'notes', noteId), {
      previewItems: buildPreviewItems(nextAllItems),
      itemCount: Math.min(nextAllItems.length, MAX_ITEMS_COUNT),
      checkedCount: Math.min(nextAllItems.filter((i) => i.checked).length, MAX_ITEMS_COUNT),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudNoteItems(
  uid: string,
  noteId: string,
  itemIds: string[],
  nextAllItems: NoteListItem[],
): Promise<void> {
  const path = `users/${uid}/notes/${noteId}/items`;
  try {
    for (let offset = 0; offset < itemIds.length; offset += BATCH_CHUNK) {
      const batch = writeBatch(db);
      itemIds.slice(offset, offset + BATCH_CHUNK).forEach((id) => {
        batch.delete(doc(db, 'users', uid, 'notes', noteId, 'items', id));
      });
      await batch.commit();
    }
    await syncNoteItemStats(uid, noteId, nextAllItems);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function replaceCloudNoteFormatAndItems(
  uid: string,
  noteId: string,
  format: NoteFormat,
  content: string,
  nextItems: NoteListItem[],
  options?: { aiSummary?: string; sources?: NoteSource[] },
): Promise<void> {
  const path = `users/${uid}/notes/${noteId}`;
  try {
    const existingSnap = await getDocs(
      query(
        collection(db, 'users', uid, 'notes', noteId, 'items'),
        where('ownerId', '==', uid),
        where('noteId', '==', noteId),
        limit(500),
      ),
    );
    const oldDocs = existingSnap.docs;
    for (let offset = 0; offset < oldDocs.length; offset += BATCH_CHUNK) {
      const batch = writeBatch(db);
      oldDocs.slice(offset, offset + BATCH_CHUNK).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }

    const cleanItems = format === 'text' ? [] : nextItems.filter((i) => i.text.trim().length > 0).slice(0, MAX_ITEMS_COUNT);
    for (let offset = 0; offset < cleanItems.length; offset += BATCH_CHUNK) {
      const batch = writeBatch(db);
      cleanItems.slice(offset, offset + BATCH_CHUNK).forEach((item, localIdx) => {
        const itemId = safeId(item.id, 'item');
        batch.set(
          doc(db, 'users', uid, 'notes', noteId, 'items', itemId),
          buildItemPayload(uid, noteId, item, offset + localIdx + 1),
        );
      });
      await batch.commit();
    }

    const notePayload: Record<string, unknown> = {
      format,
      content: format === 'text' ? clamp(content, MAX_CONTENT) : '',
      previewItems: buildPreviewItems(cleanItems),
      itemCount: cleanItems.length,
      checkedCount: cleanItems.filter((i) => i.checked).length,
      updatedAt: serverTimestamp(),
    };
    if (options?.aiSummary !== undefined) {
      notePayload.aiSummary = options.aiSummary.trim() ? clamp(options.aiSummary.trim(), MAX_SUMMARY) : deleteField();
    }
    if (options?.sources && options.sources.length > 0) {
      notePayload.sources = sanitizeSources(options.sources);
    }

    await updateDoc(doc(db, 'users', uid, 'notes', noteId), notePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function migrateLocalNotesToCloud(uid: string, localNotes: Note[]): Promise<number> {
  let count = 0;
  for (const note of localNotes) {
    await createCloudNote(uid, {
      title: note.title,
      content: note.content,
      format: note.format,
      items: note.items,
      labels: note.labels,
      color: note.color,
      pinned: note.pinned,
      archived: note.archived,
      isWatchList: note.isWatchList,
      aiSummary: note.aiSummary,
      aiSummaryBullets: note.aiSummaryBullets,
      sources: note.sources,
    });
    count += 1;
  }
  return count;
}
