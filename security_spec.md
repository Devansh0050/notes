# Pinmark Security Specification

## 1. Data Invariants
1. **Strict Owner Isolation**: Every user's profile, notes, and list items live exclusively under `/users/{userId}`. No user may read, list, create, update, or delete another user's documents.
2. **Email Verification Gate**: All authenticated reads and writes require `request.auth != null` and `request.auth.token.email_verified == true`.
3. **Master Gate Integrity**: A `NoteItem` at `/users/{userId}/notes/{noteId}/items/{itemId}` cannot be created unless its parent note exists (or is created in the same atomic batch via `existsAfter` / `getAfter`) and belongs to `request.auth.uid`.
4. **Immutable Ownership & Timestamps**: `uid`, `ownerId`, `noteId`, and `createdAt` cannot change after creation. `createdAt` must equal `request.time` on creation and `updatedAt` must equal `request.time` on creation and updates.
5. **Bounded Payloads & Strict Keys**: Every string has `.size()` bounds, every array has `.size()` bounds (`previewItems <= 8`, `labels <= 20`, `aiSummaryBullets <= 20`, `sources <= 12`, `customLabels <= 50`), and every create/update rejects unknown shadow fields via `hasAll` / `hasOnly` and `affectedKeys().hasOnly(...)`.
6. **Path Variable Hardening**: Every document ID (`userId`, `noteId`, `itemId`) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.

## 2. Dirty Dozen Attack Payloads
1. **Unauthenticated read** of `/users/alice/notes/note_1` -> `PERMISSION_DENIED`.
2. **Unverified email write** creating `/users/alice` with `email_verified: false` -> `PERMISSION_DENIED`.
3. **Cross-tenant read/list** where `bob` lists `/users/alice/notes` -> `PERMISSION_DENIED`.
4. **PII leak** where `bob` reads `/users/alice` (`email` field) -> `PERMISSION_DENIED`.
5. **Identity spoofing** where `bob` creates `/users/bob/notes/note_1` with `ownerId: "alice"` -> `PERMISSION_DENIED`.
6. **Shadow field injection** creating `/users/alice/notes/note_1` with extra key `isAdmin: true` -> `PERMISSION_DENIED`.
7. **Immutable field tampering** updating `ownerId` or `createdAt` on `/users/alice/notes/note_1` -> `PERMISSION_DENIED`.
8. **Timestamp forgery** creating a note with client-supplied past timestamp instead of `request.time` -> `PERMISSION_DENIED`.
9. **ID poisoning** creating `/users/alice/notes/bad id with spaces!` -> `PERMISSION_DENIED`.
10. **Denial-of-wallet array overflow** updating `previewItems` with 9+ items or `labels` with 21+ items -> `PERMISSION_DENIED`.
11. **Value poisoning** updating `checked` on a `NoteItem` to `"yes"` or `text` to a 2000-char string -> `PERMISSION_DENIED`.
12. **Orphaned item creation** creating `/users/alice/notes/nonexistent/items/item_1` without a parent note -> `PERMISSION_DENIED`.
