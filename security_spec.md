# My Social Security Specification

## 1. Data Invariants
- Public profiles in `/users/{userId}` never store PII (`email`, `phone`, `address`). Private info lives strictly in `/users/{userId}/private/{docId}` readable/writable only by `userId`.
- Document IDs match `^[a-zA-Z0-9_\-]+$` and stay within 128 characters (260 for composite DM thread IDs).
- Authors can never spoof `authorId`, `senderId`, `followerId`, `userId`, or `actorId` on creation; every write matches `request.auth.uid`.
- Every timestamp field (`createdAt`, `updatedAt`) on write equals `request.time`.
- Post `likesCount`, `commentsCount`, and User `followersCount`, `followingCount`, `postsCount` can only change by exact `+1` or `-1` deltas paired atomically with corresponding edge/like/comment/post writes via `existsAfter` / `getAfter`.
- Direct messages in `/conversations/{conversationId}/messages/{messageId}` strictly gate access through parent thread `participantIds` membership.
- All `allow list` rules explicitly evaluate `resource.data` (never blanket `isSignedIn()`).

## 2. The "Dirty Dozen" Payloads
1. Profile with shadow field `{ ..., isAdmin: true }` -> DENIED by `hasOnly`.
2. Profile with spoofed `uid: "other-user"` -> DENIED by `data.uid == request.auth.uid`.
3. Reading `/users/{otherUid}/private/info` -> DENIED by `isOwner(userId)`.
4. Post with client-forged `createdAt: "2020-01-01"` -> DENIED by `request.time`.
5. Post with `likesCount: 99999` on create -> DENIED by `data.likesCount == 0`.
6. Post update changing `authorId` -> DENIED by immutable check.
7. Post update adding `caption` > 1200 chars -> DENIED by `.size() <= 1200`.
8. Like creation with mismatched `userId != request.auth.uid` -> DENIED by owner check.
9. Comment creation without parent post existing -> DENIED by `exists()`.
10. Notification read by non-recipient -> DENIED by `resource.data.recipientId == request.auth.uid`.
11. Conversation with 3 participants or missing caller -> DENIED by `size() == 2 && auth.uid in participantIds`.
12. Message write in conversation caller does not belong to -> DENIED by parent `get()` Master Gate.
