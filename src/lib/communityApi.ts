import {
  arrayRemove,
  arrayUnion,
  deleteDoc,
  doc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  GroupItem,
  LIMITS,
  MarketplaceItem,
  ReportReason,
  ReportTargetType,
  StoryReactionEmoji,
  UserProfile,
} from '../types/social';

function randomId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 9);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function clamp(text: string, max: number): string {
  return (text || '').trim().slice(0, max);
}

// ---------- Bookmarks ----------
export async function toggleBookmark(uid: string, postId: string, saved: boolean): Promise<void> {
  const ref = doc(db, 'users', uid, 'bookmarks', postId);
  try {
    if (saved) {
      await deleteDoc(ref);
    } else {
      await setDoc(ref, { postId, createdAt: serverTimestamp() });
    }
  } catch (err) {
    handleFirestoreError(err, saved ? OperationType.DELETE : OperationType.CREATE, `users/${uid}/bookmarks/${postId}`);
  }
}

// ---------- Block & Report ----------
export async function toggleBlockUser(uid: string, targetUid: string, blocked: boolean): Promise<void> {
  if (!uid || !targetUid || uid === targetUid) return;
  const ref = doc(db, 'users', uid, 'blocked', targetUid);
  try {
    if (blocked) {
      await deleteDoc(ref);
    } else {
      await setDoc(ref, { targetUserId: targetUid, createdAt: serverTimestamp() });
    }
  } catch (err) {
    handleFirestoreError(err, blocked ? OperationType.DELETE : OperationType.CREATE, `users/${uid}/blocked/${targetUid}`);
  }
}

export async function submitReport(
  reporterId: string,
  payload: {
    targetType: ReportTargetType;
    targetId: string;
    targetAuthorId: string;
    reason: ReportReason;
    details: string;
  },
): Promise<void> {
  const reportId = randomId('rep');
  try {
    await setDoc(doc(db, 'reports', reportId), {
      reporterId,
      targetType: payload.targetType,
      targetId: payload.targetId,
      targetAuthorId: payload.targetAuthorId,
      reason: payload.reason,
      details: clamp(payload.details, 300),
      status: 'open',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reports/${reportId}`);
  }
}

export async function updateReportStatus(
  reportId: string,
  status: 'resolved' | 'dismissed',
): Promise<void> {
  try {
    await updateDoc(doc(db, 'reports', reportId), { status });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `reports/${reportId}`);
  }
}

export async function adminSetUserSuspended(targetUid: string, suspended: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      isSuspended: suspended,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

// ---------- Presence Heartbeat ----------
export async function updatePresence(uid: string): Promise<void> {
  if (!uid || auth.currentUser?.uid !== uid) return;
  try {
    await updateDoc(doc(db, 'users', uid), {
      lastActiveAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal presence update
  }
}

// ---------- Story Views & Reactions ----------
export async function recordStoryView(storyId: string, viewer: UserProfile): Promise<void> {
  if (!storyId || !viewer.uid) return;
  try {
    await setDoc(doc(db, 'stories', storyId, 'views', viewer.uid), {
      viewerId: viewer.uid,
      viewerName: clamp(viewer.displayName || 'Member', 50),
      viewerAvatar: clamp(viewer.avatarUrl || '', LIMITS.urlMax),
      viewedAt: serverTimestamp(),
    });
  } catch {
    // Ignore duplicate view error
  }
}

export async function sendStoryReaction(
  storyId: string,
  storyAuthorId: string,
  actor: UserProfile,
  emoji: StoryReactionEmoji,
): Promise<void> {
  try {
    await setDoc(doc(db, 'stories', storyId, 'reactions', actor.uid), {
      actorId: actor.uid,
      actorName: clamp(actor.displayName || 'Member', 50),
      emoji,
      updatedAt: serverTimestamp(),
    });
    if (storyAuthorId && storyAuthorId !== actor.uid) {
      await setDoc(doc(db, 'notifications', randomId('ntf')), {
        recipientId: storyAuthorId,
        actorId: actor.uid,
        actorName: clamp(actor.displayName || 'Member', 50),
        actorAvatar: clamp(actor.avatarUrl || '', LIMITS.urlMax),
        type: 'story_reaction',
        postId: storyId,
        message: clamp(`${actor.displayName} reacted ${emoji} to your story`, LIMITS.notificationMsgMax),
        read: false,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `stories/${storyId}/reactions/${actor.uid}`);
  }
}

// ---------- Friend Requests ----------
export function getFriendRequestId(uidA: string, uidB: string): string {
  return `fr_${[uidA, uidB].sort().join('_')}`;
}

export async function sendFriendRequest(sender: UserProfile, targetUid: string): Promise<void> {
  if (!targetUid || targetUid === sender.uid) return;
  const reqId = getFriendRequestId(sender.uid, targetUid);
  const participants = [sender.uid, targetUid].sort();
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'friendRequests', reqId), {
      fromId: sender.uid,
      toId: targetUid,
      participantIds: participants,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', randomId('ntf')), {
      recipientId: targetUid,
      actorId: sender.uid,
      actorName: clamp(sender.displayName || 'Member', 50),
      actorAvatar: clamp(sender.avatarUrl || '', LIMITS.urlMax),
      type: 'friend_request',
      postId: reqId,
      message: clamp(`${sender.displayName} sent you a friend request`, LIMITS.notificationMsgMax),
      read: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `friendRequests/${reqId}`);
  }
}

export async function respondFriendRequest(
  reqId: string,
  status: 'accepted' | 'declined',
): Promise<void> {
  try {
    await updateDoc(doc(db, 'friendRequests', reqId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `friendRequests/${reqId}`);
  }
}

export async function removeFriendRequest(reqId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'friendRequests', reqId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `friendRequests/${reqId}`);
  }
}

// ---------- Groups & Communities ----------
export async function createGroup(
  creator: UserProfile,
  payload: { name: string; description: string; category: string; privacy: 'public' | 'private' },
): Promise<string> {
  const id = randomId('grp');
  try {
    await setDoc(doc(db, 'groups', id), {
      name: clamp(payload.name, 60),
      description: clamp(payload.description, 300),
      category: clamp(payload.category || 'General', 32),
      privacy: payload.privacy,
      creatorId: creator.uid,
      memberIds: [creator.uid],
      memberCount: 1,
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `groups/${id}`);
  }
}

export async function toggleGroupMembership(group: GroupItem, uid: string): Promise<void> {
  const isMember = group.memberIds.includes(uid);
  try {
    await updateDoc(doc(db, 'groups', group.id), {
      memberIds: isMember ? arrayRemove(uid) : arrayUnion(uid),
      memberCount: Math.max(0, group.memberIds.length + (isMember ? -1 : 1)),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `groups/${group.id}`);
  }
}

// ---------- Pages ----------
export async function createPage(
  creator: UserProfile,
  payload: { name: string; category: string; bio: string; website: string },
): Promise<string> {
  const id = randomId('page');
  try {
    await setDoc(doc(db, 'pages', id), {
      name: clamp(payload.name, 60),
      category: clamp(payload.category || 'Community', 40),
      bio: clamp(payload.bio, 240),
      website: clamp(payload.website, 300),
      creatorId: creator.uid,
      followerIds: [creator.uid],
      followerCount: 1,
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `pages/${id}`);
  }
}

export async function togglePageFollow(pageId: string, uid: string, followerIds: string[]): Promise<void> {
  const following = followerIds.includes(uid);
  try {
    await updateDoc(doc(db, 'pages', pageId), {
      followerIds: following ? arrayRemove(uid) : arrayUnion(uid),
      followerCount: Math.max(0, followerIds.length + (following ? -1 : 1)),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `pages/${pageId}`);
  }
}

// ---------- Events ----------
export async function createEvent(
  creator: UserProfile,
  payload: { title: string; description: string; location: string; eventDate: string },
): Promise<string> {
  const id = randomId('evt');
  try {
    await setDoc(doc(db, 'events', id), {
      title: clamp(payload.title, 80),
      description: clamp(payload.description, 400),
      location: clamp(payload.location, 120),
      eventDate: clamp(payload.eventDate, 40),
      creatorId: creator.uid,
      creatorName: clamp(creator.displayName || 'Member', 50),
      goingIds: [creator.uid],
      interestedIds: [],
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `events/${id}`);
  }
}

export async function toggleEventRsvp(
  eventId: string,
  uid: string,
  kind: 'going' | 'interested',
  goingIds: string[],
  interestedIds: string[],
): Promise<void> {
  const nextGoing = new Set(goingIds);
  const nextInterested = new Set(interestedIds);

  if (kind === 'going') {
    if (nextGoing.has(uid)) nextGoing.delete(uid);
    else {
      nextGoing.add(uid);
      nextInterested.delete(uid);
    }
  } else {
    if (nextInterested.has(uid)) nextInterested.delete(uid);
    else {
      nextInterested.add(uid);
      nextGoing.delete(uid);
    }
  }

  try {
    await updateDoc(doc(db, 'events', eventId), {
      goingIds: Array.from(nextGoing),
      interestedIds: Array.from(nextInterested),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `events/${eventId}`);
  }
}

// ---------- Polls ----------
export async function createPoll(
  creator: UserProfile,
  question: string,
  options: string[],
): Promise<string> {
  const id = randomId('poll');
  const cleanedOpts = options.map((o) => clamp(o, 60)).filter(Boolean).slice(0, 4);
  if (cleanedOpts.length < 2) throw new Error('Add at least two poll options.');
  try {
    await setDoc(doc(db, 'polls', id), {
      question: clamp(question, 180),
      options: cleanedOpts,
      votes: {},
      creatorId: creator.uid,
      creatorName: clamp(creator.displayName || 'Member', 50),
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `polls/${id}`);
  }
}

export async function voteOnPoll(pollId: string, uid: string, optionIndex: number): Promise<void> {
  try {
    await updateDoc(doc(db, 'polls', pollId), {
      [`votes.${uid}`]: optionIndex,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `polls/${pollId}`);
  }
}

// ---------- Marketplace ----------
export async function createListing(
  seller: UserProfile,
  payload: {
    title: string;
    price: number;
    currency: MarketplaceItem['currency'];
    category: string;
    condition: MarketplaceItem['condition'];
    location: string;
    description: string;
    imageUrl: string;
  },
): Promise<string> {
  const id = randomId('mkt');
  try {
    await setDoc(doc(db, 'marketplace', id), {
      title: clamp(payload.title, 80),
      price: Math.max(0, Number(payload.price) || 0),
      currency: payload.currency,
      category: clamp(payload.category || 'General', 40),
      condition: payload.condition,
      location: clamp(payload.location, 80),
      description: clamp(payload.description, 500),
      imageUrl: clamp(payload.imageUrl, LIMITS.urlMax),
      sellerId: seller.uid,
      sellerName: clamp(seller.displayName || 'Member', 50),
      status: 'available',
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `marketplace/${id}`);
  }
}

export async function toggleListingStatus(
  itemId: string,
  nextStatus: 'available' | 'sold',
): Promise<void> {
  try {
    await updateDoc(doc(db, 'marketplace', itemId), { status: nextStatus });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `marketplace/${itemId}`);
  }
}

export async function deleteListing(itemId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'marketplace', itemId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `marketplace/${itemId}`);
  }
}

// ---------- Threaded Comment Replies ----------
export async function addCommentReply(
  user: UserProfile,
  postId: string,
  postAuthorId: string,
  parentCommentId: string,
  replyToUid: string,
  replyToName: string,
  text: string,
): Promise<void> {
  const trimmed = clamp(text, LIMITS.commentMax);
  if (!trimmed) return;
  const commentId = randomId('cmt');
  const batch = writeBatch(db);
  batch.set(doc(db, 'posts', postId, 'comments', commentId), {
    postId,
    authorId: user.uid,
    authorName: clamp(user.displayName || 'Member', LIMITS.displayNameMax),
    authorUsername: clamp(user.username || 'member', LIMITS.usernameMax),
    authorAvatar: clamp(user.avatarUrl || '', LIMITS.urlMax),
    text: trimmed,
    parentCommentId,
    replyToName: clamp(replyToName, 50),
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'posts', postId), {
    commentsCount: increment(1),
    updatedAt: serverTimestamp(),
  });
  const notifyUid = replyToUid || postAuthorId;
  if (notifyUid && notifyUid !== user.uid) {
    batch.set(doc(db, 'notifications', randomId('ntf')), {
      recipientId: notifyUid,
      actorId: user.uid,
      actorName: clamp(user.displayName || 'Member', 50),
      actorAvatar: clamp(user.avatarUrl || '', LIMITS.urlMax),
      type: 'reply',
      postId,
      message: clamp(`${user.displayName} replied: "${trimmed.slice(0, 60)}"`, LIMITS.notificationMsgMax),
      read: false,
      createdAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `posts/${postId}/comments/${commentId}`);
  }
}

// ---------- Group Chats, Rich Messages, Reactions, Read Receipts ----------
export async function createGroupConversation(
  creator: UserProfile,
  title: string,
  memberUids: string[],
): Promise<string> {
  const participants = Array.from(new Set([creator.uid, ...memberUids])).slice(0, 25);
  if (participants.length < 2) throw new Error('Pick at least one other member.');
  const convId = randomId('gconv');
  try {
    await setDoc(doc(db, 'conversations', convId), {
      participantIds: participants,
      isGroup: true,
      title: clamp(title, 60) || 'Group chat',
      adminIds: [creator.uid],
      lastMessageText: `${creator.displayName} created the group`,
      lastSenderId: creator.uid,
      readBy: { [creator.uid]: serverTimestamp() },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return convId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `conversations/${convId}`);
  }
}

export async function sendConversationMessage(
  sender: UserProfile,
  convId: string,
  participantIds: string[],
  payload: { text: string; mediaType?: 'text' | 'image' | 'video' | 'audio'; mediaUrl?: string },
): Promise<void> {
  const trimmed = clamp(payload.text, LIMITS.messageMax);
  const mediaType = payload.mediaType || 'text';
  const mediaUrl = clamp(payload.mediaUrl || '', LIMITS.urlMax);
  if (!trimmed && !mediaUrl) return;

  const summary =
    mediaType === 'image'
      ? trimmed || '📷 Photo'
      : mediaType === 'video'
        ? trimmed || '🎥 Video'
        : mediaType === 'audio'
          ? '🎤 Voice message'
          : trimmed;

  const msgId = randomId('msg');
  const batch = writeBatch(db);
  batch.set(doc(db, 'conversations', convId, 'messages', msgId), {
    conversationId: convId,
    senderId: sender.uid,
    senderName: clamp(sender.displayName || 'Member', 50),
    text: trimmed,
    mediaType,
    mediaUrl,
    reactions: {},
    createdAt: serverTimestamp(),
  });
  batch.update(doc(db, 'conversations', convId), {
    lastMessageText: summary.slice(0, 300),
    lastSenderId: sender.uid,
    [`readBy.${sender.uid}`]: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  for (const peerUid of participantIds.filter((id) => id !== sender.uid).slice(0, 5)) {
    batch.set(doc(db, 'notifications', randomId('ntf')), {
      recipientId: peerUid,
      actorId: sender.uid,
      actorName: clamp(sender.displayName || 'Member', 50),
      actorAvatar: clamp(sender.avatarUrl || '', LIMITS.urlMax),
      type: 'message',
      postId: convId,
      message: clamp(`${sender.displayName}: ${summary.slice(0, 70)}`, LIMITS.notificationMsgMax),
      read: false,
      createdAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `conversations/${convId}/messages/${msgId}`);
  }
}

export async function markConversationRead(convId: string, uid: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'conversations', convId), {
      [`readBy.${uid}`]: serverTimestamp(),
    });
  } catch {
    // Non-fatal read receipt
  }
}

export async function toggleMessageReaction(
  convId: string,
  msgId: string,
  uid: string,
  emoji: string,
  currentReactions?: Record<string, string>,
): Promise<void> {
  const next = { ...(currentReactions || {}) };
  if (next[uid] === emoji) delete next[uid];
  else next[uid] = emoji;
  try {
    await updateDoc(doc(db, 'conversations', convId, 'messages', msgId), {
      reactions: next,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${convId}/messages/${msgId}`);
  }
}
