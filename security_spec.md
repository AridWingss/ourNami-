# NAMI Multi-User Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Per-User Isolation (Zero Cross-User Access)**: A signed-in user can ONLY `get`, `create`, `update`, or `delete` their own `/users/{uid}` and `/users/{uid}/learning/profile` documents. No user can `list` `/users` or `/users/{uid}/learning`.
2. **Verified Identity Gate**: Every read and write requires `request.auth != null && request.auth.token.email_verified == true`.
3. **Master Gate & Atomicity**: `/users/{userId}/learning/profile` cannot be created unless the parent `/users/{userId}` document exists in the same atomic batch (`existsAfter`), and cannot be read/updated/deleted unless `/users/{userId}` exists (`exists`).
4. **Immutable Ownership & Temporal Integrity**: `uid`/`userId` and `createdAt` are immutable after creation. `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
5. **Bounded Anti-DoS Schema**: Every string has an explicit `.size()` bound, every array has a `.size() <= MAX` limit and index-0 type check, every map has a key count bound, and all keys are strictly allowlisted via `hasOnly` / `affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Read**: `GET /users/userA/learning/profile` with `auth = null`.
2. **Unverified Email Spoofing**: `GET /users/userA` with `auth = { uid: 'userA', token: { email_verified: false } }`.
3. **Cross-User PII Read**: `GET /users/userA` authenticated as `userB`.
4. **Cross-User Progress Read**: `GET /users/userA/learning/profile` authenticated as `userB`.
5. **Collection Scraping (`list`)**: `LIST /users` authenticated as `userA`.
6. **Identity Spoofing on Create**: `CREATE /users/userA/learning/profile` with `userId: 'userB'`.
7. **Shadow / Ghost Field Injection**: `CREATE /users/userA` with extra field `isAdmin: true`.
8. **Immutable Field Tampering**: `UPDATE /users/userA/learning/profile` modifying `createdAt` or `userId`.
9. **Client Timestamp Forgery**: `UPDATE /users/userA/learning/profile` setting `updatedAt` to a client-chosen timestamp instead of `request.time`.
10. **Path Variable ID Poisoning**: `CREATE /users/userA/learning/evil_doc` (where `profileId != 'profile'` or exceeds 128 chars / invalid characters).
11. **Value Poisoning & Array Overflow**: `UPDATE /users/userA/learning/profile` with `totalXp: "999999"` (wrong type) or `masteredWordIds` array > 500 items or `displayName` > 80 chars.
12. **Orphaned Learning Profile**: `CREATE /users/userA/learning/profile` when parent `/users/userA` does not exist.
