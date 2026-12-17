# Security Specification — Private Career Vault

## 1. Data Invariants
1. **Single Verified Owner Only**: Only an authenticated user with `request.auth.token.email_verified == true` and `request.auth.token.email == 'kkyliebi@gmail.com'` may read (`get`, `list`) or write (`create`, `update`, `delete`) documents in `/vaultRecords/{recordId}` and `/vaultStudios/{studioId}`.
2. **Ownership Binding**: Every document MUST carry `ownerUid == request.auth.uid`, and `ownerUid`, `id`, and `createdAt` are immutable after creation.
3. **Strict Schema & Bounds**: Unknown/ghost fields are blocked on both create (`hasOnly`) and update (`affectedKeys().hasOnly(...)`). All string fields enforce explicit `.size()` bounds and ID fields match `^[a-zA-Z0-9_\-]+$`.
4. **Temporal Integrity**: `createdAt == request.time` on create; `updatedAt == request.time` on create and update.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read/list** on `/vaultRecords`.
2. **Authenticated non-owner user** (`other@gmail.com`, `email_verified: true`) reading or listing `/vaultRecords`.
3. **Email spoofing** (`kkyliebi@gmail.com`, `email_verified: false`) reading or writing `/vaultRecords`.
4. **Owner UID spoofing** on create (`ownerUid: "someone-else"`).
5. **Path/ID mismatch** on create (`recordId = "APP-1"`, `data.id = "APP-2"`).
6. **Oversized ID poisoning** (`recordId` > 128 chars or invalid chars like `../bad`).
7. **Shadow/Ghost field injection** on create (`isAdmin: true`).
8. **Shadow/Ghost field injection** on update (`extraHack: "value"`).
9. **Immutable field mutation** on update (changing `ownerUid`, `id`, or `createdAt`).
10. **Client-forged timestamp** on create/update (`createdAt` or `updatedAt != request.time`).
11. **Value poisoning** on update (`company` > 200 chars or invalid `status` enum).
12. **Unscoped query** (`allow list` without `where('ownerUid', '==', uid)`).
