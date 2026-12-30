# Spark Security Specification (Phase 0)

## 1. Data Invariants
1. **Owner-Only User Profiles (`/users/{userId}`)**: Only `request.auth.uid == userId` can read, create, or update their own profile. No listing of `/users`. No PII (`email`) is stored in `/users/{userId}`.
2. **PII Isolation (`/users/{userId}/private/{docId}`)**: Only `info` document ID is valid, guarded by Master Gate `exists(/users/{userId})` and `request.auth.uid == userId`.
3. **Unique Username Reservations (`/usernames/{username}`)**: Only signed-in users can check single username availability (`get`), reserve an unused username matching `request.auth.uid` (`create`), or release their own reservation (`delete`). Listing all usernames (`list`) is strictly forbidden.
4. **Master-Gated Subcollections (`/users/{userId}/threads/{threadId}`, `/users/{userId}/tasks/{taskId}`, `/users/{userId}/apps/{appId}`)**: Single-document reads/writes enforce `exists(/users/{userId})` and `ownerId == request.auth.uid`. List queries enforce `isOwner(userId) && existing().ownerId == request.auth.uid` with zero `get()`/`exists()` calls inside `allow list`.
5. **Temporal & Identity Integrity**: `createdAt == request.time` on create; `createdAt`, `clientCreatedAt`, and `ownerId`/`uid` are immutable on update; `updatedAt == request.time` on create and update; `code` size bounded to 400KB.
6. **Verified Owner & Non-Gifting Gifted Admin Control (`isVerifiedOwner`, `isGiftedAdmin`, `hasAdminAccess`)**: Only the verified owner (`request.auth.token.email == 'thapachandra933@gmail.com' && request.auth.token.email_verified == true`) can create, list, or revoke `/adminGifts/{recipientUid}` (always enforcing `canGift == false` and `userExists(recipientUid)`). Gifted admins (`hasAdminAccess()`) can read/manage workspace config, announcements, and moderation views, but are strictly denied from creating/modifying/listing `/adminGifts` or reading `/users/{userId}/private/info`.
7. **Owner Chat Broadcast Integrity (`/config/app` + `/announcements/{announcementId}`)**: Chat broadcast fields (`chatAnnouncementId`, `chatAnnouncementText`, `chatAnnouncementAt`) on `/config/app` and announcement history docs under `/announcements/{announcementId}` are writable/deletable strictly by `hasAdminAccess()`, bounded to 2,000 chars, with `sentBy` matching caller identity and `createdAt == request.time`.
8. **Owner-Only AI Media Access Tokens (`/mediaTokens/{tokenId}`)**: Only `isVerifiedOwner()` can create, list, edit settings/quotas, pause, or delete `/mediaTokens/{tokenId}` (even gifted admins are denied listing or mutating token rules). Single-doc `get` is strictly scoped to `isVerifiedOwner()`, the assigned `uid`, or an exact-ID lookup of an unassigned (`assignedUid == ''`) token. Signed-in holders may only self-redeem once (up to `maxRedemptions <= 50`) or increment `photosUsed` / `videosUsed` by `+1` while `active == true`, unexpired, and within allowance.
9. **Owner Force-Offline Access Control (`/userAccess/{userId}`)**: Strictly `isVerifiedOwner()` can list, set offline, or bring back online any registered non-owner user (`userId != request.auth.uid`). Users may only `get` their own `/userAccess/{request.auth.uid}` status.
10. **Admin Abuse Event & 50-Token Wallets (`/config/app` + `/abuseTokenWallets/{userId}`)**: Admins (`hasAdminAccess()`) may trigger/stop Admin Abuse on `/config/app`. During an active Admin Abuse window (manual or scheduled Saturday 5–6 PM), users may claim `+50` tokens into `/abuseTokenWallets/{uid}` once per unique `claimedEventId`, or decrement `tokensBalance` by `-1` while incrementing `tokensUsed` by `+1`. Arbitrary self-minting is forbidden.
11. **Chess ELO Profiles (`/chessProfiles/{userId}`)**: Users may only create/update their own ELO profile, bounded to `[100, 4000]` with max `+/- 64` ELO shift and `+1` `gamesPlayed` per match.
12. **Online Chess Rooms (`/chessRooms/{roomId}`)**: Signed-in players may create waiting rooms as White, join open waiting rooms as Black, and submit moves only while `status == 'active'` and `request.auth.uid in [whiteUid, blackUid]`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Identity Spoofing on Profile**: Creating `/users/victim_uid` while signed in as `attacker_uid` with `uid: "attacker_uid"` -> `PERMISSION_DENIED`.
2. **Username Hijacking**: Creating `/usernames/taken` with `uid: "victim_uid"` -> `PERMISSION_DENIED`.
3. **Shadow Ghost Field on Profile**: Creating `/users/uid` with extra `isAdmin: true` -> `PERMISSION_DENIED` (`hasOnly` guard).
4. **Username Format Poisoning**: Creating `/usernames/Bad..Name!` with invalid ID/regex -> `PERMISSION_DENIED`.
5. **Timestamp Forgery on Task Create**: Creating a task with client-supplied `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
6. **Immutable Owner Mutation on Thread Update**: Updating `ownerId` on an existing thread -> `PERMISSION_DENIED`.
7. **PII Cross-User Read**: Signed-in `attacker_uid` or gifted admin reading `/users/victim_uid/private/info` -> `PERMISSION_DENIED`.
8. **Blanket User List Scraping by Non-Admin**: Querying `list` on `/users` or `/usernames` as non-admin user -> `PERMISSION_DENIED`.
9. **Oversized String Injection (Denial of Wallet)**: Creating a task with 5,000-char `title` or an announcement with 5,000-char `message` -> `PERMISSION_DENIED`.
10. **Gifted Admin Re-Gifting Escalation**: A gifted admin attempting to create/delete `/adminGifts/{otherUid}` or set `canGift: true` -> `PERMISSION_DENIED`.
11. **Unverified Admin Email Spoof**: Signed-in account claiming `email: 'thapachandra933@gmail.com'` with `email_verified: false` reading `/users`, writing `/config/app`, or creating `/adminGifts/{uid}` -> `PERMISSION_DENIED`.
12. **Orphan Subcollection Write / Unauthorized Config or Broadcast Mutation**: Creating `/users/uid/tasks/t1` before parent `/users/uid` exists, or a regular user modifying `/config/app` or `/announcements/{id}` -> `PERMISSION_DENIED`.
13. **Gifted Admin / Regular User Token Minting or Scraping**: A gifted admin or normal user calling `list` or `create`/`delete` on `/mediaTokens/{tokenId}` -> `PERMISSION_DENIED`.
14. **Token Quota Self-Inflation**: A token holder updating `photoAllowance`, `videoAllowance`, `active`, or `photosUsed: 0` on `/mediaTokens/{tokenId}` -> `PERMISSION_DENIED`.
15. **Assigned Token Theft**: A different signed-in user reading or redeeming a token where `assignedUid == victim_uid` -> `PERMISSION_DENIED`.
16. **Unauthorized Force-Offline Mutation**: A regular user or gifted admin setting `/userAccess/{victim_uid}` `forceOffline: true` -> `PERMISSION_DENIED`.
17. **Abuse Wallet Self-Inflation / Duplicate Event Claim**: User updating `/abuseTokenWallets/{uid}` with `tokensBalance: 999` or claiming the same `eventId` twice -> `PERMISSION_DENIED`.
18. **Chess ELO Tampering**: User updating `/chessProfiles/{uid}` with `elo: 3999` (+2000 jump in one update) -> `PERMISSION_DENIED`.
19. **Chess Move Hijacking**: Third-party user updating `fen` or `winner` on an active `/chessRooms/{roomId}` they are not playing in -> `PERMISSION_DENIED`.

