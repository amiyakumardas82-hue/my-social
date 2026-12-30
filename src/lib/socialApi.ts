import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';
import { auth, db, handleFirestoreError, OperationType, storage } from './firebase';
import { deleteMediaAsset, saveMediaToFirestore } from './mediaStore';
import {
  AccentTheme,
  BRAND_ASSETS,
  getConversationId,
  LIMITS,
  PostAspectRatio,
  PostItem,
  PostMediaType,
  sanitizeUsername,
  StoryBgVariant,
  StoryItem,
  StoryMusic,
  UserProfile,
} from '../types/social';

function randomId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function clamp(text: string, max: number): string {
  return text.trim().slice(0, max);
}

export async function ensureUserProfile(
  authUser: User,
  overrides?: { displayName?: string; username?: string },
): Promise<UserProfile> {
  const userRef = doc(db, 'users', authUser.uid);
  const privateRef = doc(db, 'users', authUser.uid, 'private', 'info');

  let existingSnap;
  try {
    existingSnap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${authUser.uid}`);
  }

  if (existingSnap.exists()) {
    const profile = existingSnap.data() as UserProfile;
    // Sync private info in the background so login never blocks on this write
    void setDoc(
      privateRef,
      {
        uid: authUser.uid,
        email: clamp(authUser.email || '', 160),
        emailVerified: Boolean(authUser.emailVerified),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    ).catch(() => {
      // Ignore silent private sync failures on login if offline
    });
    return profile;
  }

  const baseName =
    overrides?.displayName ||
    authUser.displayName ||
    (authUser.email ? authUser.email.split('@')[0] : 'Creator');
  const displayName = clamp(baseName, LIMITS.displayNameMax) || 'Creator';
  const usernameSeed =
    overrides?.username ||
    authUser.displayName?.replace(/\s+/g, '.') ||
    (authUser.email ? authUser.email.split('@')[0] : 'creator');
  const username = sanitizeUsername(usernameSeed);
  const avatarUrl = clamp(authUser.photoURL || '', LIMITS.urlMax);

  const newProfile = {
    uid: authUser.uid,
    username,
    displayName,
    bio: '',
    avatarUrl,
    accentTheme: 'violet' as AccentTheme,
    isPublic: true,
    followersCount: 0,
    followingCount: 0,
    postsCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(userRef, newProfile);
    batch.set(privateRef, {
      uid: authUser.uid,
      email: clamp(authUser.email || '', 160),
      emailVerified: Boolean(authUser.emailVerified),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${authUser.uid}`);
  }

  const nowTs = Timestamp.now();
  return {
    uid: authUser.uid,
    username,
    displayName,
    bio: '',
    avatarUrl,
    accentTheme: 'violet',
    isPublic: true,
    followersCount: 0,
    followingCount: 0,
    postsCount: 0,
    createdAt: nowTs,
    updatedAt: nowTs,
  };
}

export async function updateUserProfileDetails(
  uid: string,
  updates: {
    displayName: string;
    username: string;
    bio: string;
    avatarUrl: string;
    coverUrl?: string;
    website?: string;
    accentTheme: AccentTheme;
    isPublic?: boolean;
  },
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const patch: Record<string, unknown> = {
      displayName: clamp(updates.displayName, LIMITS.displayNameMax) || 'Creator',
      username: sanitizeUsername(updates.username),
      bio: clamp(updates.bio, LIMITS.bioMax),
      avatarUrl: clamp(updates.avatarUrl, LIMITS.urlMax),
      accentTheme: updates.accentTheme,
      isPublic: updates.isPublic ?? true,
      updatedAt: serverTimestamp(),
    };
    if (updates.coverUrl !== undefined) {
      patch.coverUrl = clamp(updates.coverUrl, LIMITS.urlMax);
    }
    if (updates.website !== undefined) {
      patch.website = clamp(updates.website, LIMITS.websiteMax);
    }
    await updateDoc(doc(db, 'users', uid), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function inferMediaContentType(file: File): string {
  if (file.type && (file.type.startsWith('image/') || file.type.startsWith('video/'))) {
    return file.type;
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.heic') || lower.endsWith('.heif')) return 'image/heic';
  if (lower.endsWith('.mp4') || lower.endsWith('.m4v')) return 'video/mp4';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.webm')) return 'video/webm';
  return 'image/jpeg';
}

let storageAvailableCache: boolean | null = null;

async function isFirebaseStorageAvailable(): Promise<boolean> {
  if (storageAvailableCache !== null) return storageAvailableCache;
  if (!firebaseConfig.storageBucket) {
    storageAvailableCache = false;
    return false;
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(
      `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(firebaseConfig.storageBucket)}/o`,
      { method: 'GET', signal: controller.signal },
    );
    // HTTP 404 on the bucket listing endpoint means Storage has not been enabled yet
    if (res.status === 404) {
      storageAvailableCache = false;
      return false;
    }
    storageAvailableCache = true;
    return true;
  } catch {
    // If probe fails due to network glitch, let the real SDK upload attempt run
    return true;
  } finally {
    window.clearTimeout(timer);
  }
}

export function describeStorageError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';

  switch (code) {
    case 'storage/unauthorized':
      return 'Storage permission denied. Deploy storage.rules in Firebase Console → Storage → Rules.';
    case 'storage/unauthenticated':
      return 'Your sign-in session expired. Please sign in again to upload media.';
    case 'storage/bucket-not-found':
    case 'storage/object-not-found':
      return 'Firebase Storage is not enabled yet on this project. Enable it in Firebase Console → Storage to upload videos, or paste an HTTPS video URL.';
    case 'storage/quota-exceeded':
      return 'Firebase Storage quota reached. Try a smaller file or paste a media URL.';
    case 'storage/retry-limit-exceeded':
      return 'Upload timed out. Check your connection or try a smaller file.';
    case 'storage/canceled':
      return 'Upload was canceled.';
    case 'storage/unknown':
      return 'Could not reach Firebase Storage (the bucket may not be enabled yet). Photos auto-save via Cloud Firestore; for videos, enable Storage in Firebase Console or paste a URL.';
    default:
      if (err instanceof Error && err.message) {
        return err.message;
      }
      return 'Upload failed. Try a smaller photo, a studio visual, or an HTTPS URL.';
  }
}

function isBucketUnavailableError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const msg = err instanceof Error ? err.message : '';
  return (
    code === 'storage/bucket-not-found' ||
    code === 'storage/object-not-found' ||
    code === 'storage/unauthorized' ||
    code === 'storage/unknown' ||
    code === 'storage/retry-limit-exceeded' ||
    /404|not found/i.test(msg)
  );
}

export async function uploadMediaFile(
  uid: string,
  file: File,
  folder: 'posts' | 'stories' | 'avatars',
  onProgress?: (percent: number) => void,
): Promise<string> {
  const current = auth.currentUser;
  if (!current || current.uid !== uid) {
    throw Object.assign(new Error('Please sign in again before uploading media.'), {
      code: 'storage/unauthenticated',
    });
  }

  const contentType = inferMediaContentType(file);
  const isImage = contentType.startsWith('image/');
  const storageReady = await isFirebaseStorageAvailable();

  if (!storageReady) {
    if (isImage) {
      return saveMediaToFirestore(current.uid, file, onProgress);
    }
    throw Object.assign(
      new Error(
        'Firebase Storage is not enabled yet for video uploads. Enable Storage in Firebase Console, choose a photo, or paste a video URL.',
      ),
      { code: 'storage/bucket-not-found' },
    );
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 60) || 'media';
  const storagePath = `mysocial/${uid}/${folder}/${Date.now()}_${safeName}`;
  const storageRef = ref(storage, storagePath);

  try {
    return await new Promise<string>((resolve, reject) => {
      const task = uploadBytesResumable(storageRef, file, { contentType });
      task.on(
        'state_changed',
        (snapshot) => {
          if (onProgress && snapshot.totalBytes > 0) {
            onProgress(Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100));
          }
        },
        (err) => {
          reject(err);
        },
        async () => {
          try {
            if (onProgress) onProgress(100);
            const url = await getDownloadURL(task.snapshot.ref);
            resolve(url);
          } catch (err) {
            reject(err);
          }
        },
      );
    });
  } catch (err) {
    if (isImage && isBucketUnavailableError(err)) {
      storageAvailableCache = false;
      return saveMediaToFirestore(current.uid, file, onProgress);
    }
    throw err;
  }
}

export async function createPost(
  author: UserProfile,
  payload: {
    caption: string;
    mediaType: PostMediaType;
    mediaUrl: string;
    moodTag: string;
    aspectRatio: PostAspectRatio;
  },
): Promise<PostItem> {
  const current = auth.currentUser;
  if (!current) {
    throw new Error('Please sign in to publish a post.');
  }

  const authorId = current.uid;
  const authorName = clamp(author.displayName || current.displayName || 'Member', LIMITS.displayNameMax) || 'Member';
  const authorUsername = sanitizeUsername(
    author.username || author.displayName || current.displayName || current.email?.split('@')[0] || 'member',
  );
  const authorAvatar = clamp(author.avatarUrl || current.photoURL || '', LIMITS.urlMax);
  const caption = clamp(payload.caption, LIMITS.captionMax);
  const mediaUrl = clamp(payload.mediaUrl, LIMITS.urlMax);
  const moodTag = clamp(payload.moodTag, LIMITS.moodTagMax);

  const postId = randomId('post');
  const postRef = doc(db, 'posts', postId);

  try {
    await setDoc(postRef, {
      authorId,
      authorName,
      authorUsername,
      authorAvatar,
      caption,
      mediaType: payload.mediaType,
      mediaUrl,
      moodTag,
      aspectRatio: payload.aspectRatio,
      visibility: 'public',
      likesCount: 0,
      commentsCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `posts/${postId}`);
  }

  // Best-effort profile counter sync so a missing/stale profile doc never blocks publishing
  void updateDoc(doc(db, 'users', authorId), {
    postsCount: increment(1),
    updatedAt: serverTimestamp(),
  }).catch(() => {
    // Non-fatal: the post itself is already saved in Cloud Firestore
  });

  const nowTs = Timestamp.now();
  return {
    id: postId,
    authorId,
    authorName,
    authorUsername,
    authorAvatar,
    caption,
    mediaType: payload.mediaType,
    mediaUrl,
    moodTag,
    aspectRatio: payload.aspectRatio,
    visibility: 'public',
    likesCount: 0,
    commentsCount: 0,
    createdAt: nowTs,
    updatedAt: nowTs,
  };
}

export async function deletePost(
  authorUid: string,
  postId: string,
  mediaUrl?: string,
): Promise<void> {
  try {
    await deleteDoc(doc(db, 'posts', postId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `posts/${postId}`);
  }
  void updateDoc(doc(db, 'users', authorUid), {
    postsCount: increment(-1),
    updatedAt: serverTimestamp(),
  }).catch(() => {
    // Non-fatal counter sync
  });
  if (mediaUrl) {
    void deleteMediaAsset(mediaUrl);
  }
}

export async function togglePostLike(
  user: UserProfile,
  postId: string,
  postAuthorId: string,
  currentlyLiked: boolean,
): Promise<void> {
  const likeRef = doc(db, 'posts', postId, 'likes', user.uid);
  const postRef = doc(db, 'posts', postId);
  const batch = writeBatch(db);

  if (currentlyLiked) {
    batch.delete(likeRef);
    batch.update(postRef, {
      likesCount: increment(-1),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(likeRef, {
      userId: user.uid,
      postId,
      createdAt: serverTimestamp(),
    });
    batch.update(postRef, {
      likesCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    if (postAuthorId && postAuthorId !== user.uid) {
      const notifId = randomId('ntf');
      batch.set(doc(db, 'notifications', notifId), {
        recipientId: postAuthorId,
        actorId: user.uid,
        actorName: clamp(user.displayName, LIMITS.displayNameMax),
        actorAvatar: clamp(user.avatarUrl, LIMITS.urlMax),
        type: 'like',
        postId,
        message: clamp(`${user.displayName} liked your post`, LIMITS.notificationMsgMax),
        read: false,
        createdAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `posts/${postId}/likes/${user.uid}`);
  }
}

export async function addPostComment(
  user: UserProfile,
  postId: string,
  postAuthorId: string,
  text: string,
): Promise<void> {
  const trimmed = clamp(text, LIMITS.commentMax);
  if (!trimmed) return;

  const commentId = randomId('cmt');
  const commentRef = doc(db, 'posts', postId, 'comments', commentId);
  const postRef = doc(db, 'posts', postId);

  const batch = writeBatch(db);
  batch.set(commentRef, {
    postId,
    authorId: user.uid,
    authorName: clamp(user.displayName, LIMITS.displayNameMax),
    authorUsername: clamp(user.username, LIMITS.usernameMax),
    authorAvatar: clamp(user.avatarUrl, LIMITS.urlMax),
    text: trimmed,
    createdAt: serverTimestamp(),
  });
  batch.update(postRef, {
    commentsCount: increment(1),
    updatedAt: serverTimestamp(),
  });

  if (postAuthorId && postAuthorId !== user.uid) {
    const notifId = randomId('ntf');
    batch.set(doc(db, 'notifications', notifId), {
      recipientId: postAuthorId,
      actorId: user.uid,
      actorName: clamp(user.displayName, LIMITS.displayNameMax),
      actorAvatar: clamp(user.avatarUrl, LIMITS.urlMax),
      type: 'comment',
      postId,
      message: clamp(`${user.displayName} commented: "${trimmed.slice(0, 60)}"`, LIMITS.notificationMsgMax),
      read: false,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `posts/${postId}/comments/${commentId}`);
  }
}

export async function deletePostComment(postId: string, commentId: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'posts', postId, 'comments', commentId));
  batch.update(doc(db, 'posts', postId), {
    commentsCount: increment(-1),
    updatedAt: serverTimestamp(),
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `posts/${postId}/comments/${commentId}`);
  }
}

export async function toggleFollowUser(
  currentUser: UserProfile,
  targetUserId: string,
  currentlyFollowing: boolean,
): Promise<void> {
  if (!targetUserId || targetUserId === currentUser.uid) return;

  const myFollowingRef = doc(db, 'users', currentUser.uid, 'following', targetUserId);
  const theirFollowerRef = doc(db, 'users', targetUserId, 'followers', currentUser.uid);
  const myUserRef = doc(db, 'users', currentUser.uid);
  const theirUserRef = doc(db, 'users', targetUserId);

  const batch = writeBatch(db);

  if (currentlyFollowing) {
    batch.delete(myFollowingRef);
    batch.delete(theirFollowerRef);
    batch.update(myUserRef, {
      followingCount: increment(-1),
      updatedAt: serverTimestamp(),
    });
    batch.update(theirUserRef, {
      followersCount: increment(-1),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(myFollowingRef, {
      followerId: currentUser.uid,
      targetUserId,
      createdAt: serverTimestamp(),
    });
    batch.set(theirFollowerRef, {
      followerId: currentUser.uid,
      targetUserId,
      createdAt: serverTimestamp(),
    });
    batch.update(myUserRef, {
      followingCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    batch.update(theirUserRef, {
      followersCount: increment(1),
      updatedAt: serverTimestamp(),
    });

    const notifId = randomId('ntf');
    batch.set(doc(db, 'notifications', notifId), {
      recipientId: targetUserId,
      actorId: currentUser.uid,
      actorName: clamp(currentUser.displayName, LIMITS.displayNameMax),
      actorAvatar: clamp(currentUser.avatarUrl, LIMITS.urlMax),
      type: 'follow',
      postId: '',
      message: clamp(`${currentUser.displayName} started following you`, LIMITS.notificationMsgMax),
      read: false,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${currentUser.uid}/following/${targetUserId}`);
  }
}

function sanitizeStoryMusic(raw?: StoryMusic): StoryMusic | undefined {
  if (!raw || !raw.trackId || !raw.title || !raw.artist) return undefined;
  const duration = Math.min(30, Math.max(15, Math.round(raw.clipDurationSec || 15)));
  const maxStart = Math.max(0, Math.min(15, 30 - duration));
  const start = Math.min(maxStart, Math.max(0, Math.round(raw.clipStartSec || 0)));
  const volume = Math.min(1, Math.max(0, Number.isFinite(raw.volume) ? raw.volume : 0.85));
  const stickerY = Math.min(82, Math.max(12, Number.isFinite(raw.stickerY) ? raw.stickerY : 72));
  const allowedStyles = new Set(['pill', 'card', 'minimal', 'lyrics']);
  const stickerStyle = allowedStyles.has(raw.stickerStyle) ? raw.stickerStyle : 'pill';

  return {
    trackId: clamp(raw.trackId, 64),
    title: clamp(raw.title, 120),
    artist: clamp(raw.artist, 120),
    album: clamp(raw.album || '', 120),
    genre: clamp(raw.genre || '', 48),
    artworkUrl: clamp(raw.artworkUrl || '', LIMITS.urlMax),
    previewUrl: clamp(raw.previewUrl || '', LIMITS.urlMax),
    externalUrl: clamp(raw.externalUrl || '', LIMITS.urlMax),
    clipStartSec: start,
    clipDurationSec: duration,
    volume: Number(volume.toFixed(2)),
    stickerStyle,
    lyricLine: clamp(raw.lyricLine || '', LIMITS.lyricLineMax),
    stickerY: Number(stickerY.toFixed(1)),
  };
}

export async function createStory(
  author: UserProfile,
  payload: {
    mediaUrl: string;
    mediaType: 'image' | 'video' | 'text';
    caption: string;
    bgVariant: StoryBgVariant;
    music?: StoryMusic;
  },
): Promise<StoryItem> {
  const current = auth.currentUser;
  if (!current) {
    throw new Error('Please sign in to share a story.');
  }

  const authorId = current.uid;
  const authorName = clamp(author.displayName || current.displayName || 'Member', LIMITS.displayNameMax) || 'Member';
  const authorUsername = sanitizeUsername(
    author.username || author.displayName || current.displayName || current.email?.split('@')[0] || 'member',
  );
  const authorAvatar = clamp(author.avatarUrl || current.photoURL || '', LIMITS.urlMax);
  const mediaUrl = clamp(payload.mediaUrl, LIMITS.urlMax);
  const caption = clamp(payload.caption, LIMITS.storyCaptionMax);
  const music = sanitizeStoryMusic(payload.music);
  const storyId = randomId('story');
  const expiresAt = Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000);

  const docData: Record<string, unknown> = {
    authorId,
    authorName,
    authorUsername,
    authorAvatar,
    mediaUrl,
    mediaType: payload.mediaType,
    caption,
    bgVariant: payload.bgVariant,
    visibility: 'public',
    createdAt: serverTimestamp(),
    expiresAt,
  };
  if (music) {
    docData.music = music;
  }

  try {
    await setDoc(doc(db, 'stories', storyId), docData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `stories/${storyId}`);
  }

  const result: StoryItem = {
    id: storyId,
    authorId,
    authorName,
    authorUsername,
    authorAvatar,
    mediaUrl,
    mediaType: payload.mediaType,
    caption,
    bgVariant: payload.bgVariant,
    visibility: 'public',
    createdAt: Timestamp.now(),
    expiresAt,
  };
  if (music) {
    result.music = music;
  }
  return result;
}

export async function deleteStory(storyId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'stories', storyId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `stories/${storyId}`);
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { read: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function markAllNotificationsRead(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const batch = writeBatch(db);
  for (const id of ids.slice(0, 40)) {
    batch.update(doc(db, 'notifications', id), { read: true });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'notifications');
  }
}

export async function ensureConversation(currentUid: string, peerUid: string): Promise<string> {
  const convId = getConversationId(currentUid, peerUid);
  const convRef = doc(db, 'conversations', convId);
  const participants = [currentUid, peerUid].sort();
  try {
    const snap = await getDoc(convRef);
    if (!snap.exists()) {
      await setDoc(convRef, {
        participantIds: participants,
        lastMessageText: '',
        lastSenderId: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return convId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `conversations/${convId}`);
  }
}

export async function sendDirectMessage(
  sender: UserProfile,
  peerUid: string,
  text: string,
): Promise<string> {
  const trimmed = clamp(text, LIMITS.messageMax);
  if (!trimmed) throw new Error('Message cannot be empty.');

  const convId = getConversationId(sender.uid, peerUid);
  const convRef = doc(db, 'conversations', convId);
  const msgId = randomId('msg');
  const msgRef = doc(db, 'conversations', convId, 'messages', msgId);
  const participants = [sender.uid, peerUid].sort();

  const existing = await getDoc(convRef).catch((err) =>
    handleFirestoreError(err, OperationType.GET, `conversations/${convId}`),
  );

  const batch = writeBatch(db);
  if (!existing.exists()) {
    batch.set(convRef, {
      participantIds: participants,
      lastMessageText: trimmed.slice(0, 300),
      lastSenderId: sender.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(convRef, {
      lastMessageText: trimmed.slice(0, 300),
      lastSenderId: sender.uid,
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(msgRef, {
    conversationId: convId,
    senderId: sender.uid,
    text: trimmed,
    createdAt: serverTimestamp(),
  });

  if (peerUid !== sender.uid) {
    const notifId = randomId('ntf');
    batch.set(doc(db, 'notifications', notifId), {
      recipientId: peerUid,
      actorId: sender.uid,
      actorName: clamp(sender.displayName, LIMITS.displayNameMax),
      actorAvatar: clamp(sender.avatarUrl, LIMITS.urlMax),
      type: 'message',
      postId: convId,
      message: clamp(`${sender.displayName} sent you a message`, LIMITS.notificationMsgMax),
      read: false,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return convId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `conversations/${convId}/messages/${msgId}`);
  }
}

export async function publishStarterShowcase(author: UserProfile): Promise<void> {
  // Explicit user-triggered action to publish real starter posts under the user's own account
  const batch = writeBatch(db);
  const items: Array<{
    caption: string;
    mediaType: PostMediaType;
    mediaUrl: string;
    moodTag: string;
    aspectRatio: PostAspectRatio;
  }> = [
    {
      caption: 'Blue hour stillness at the courtyard. Curved concrete catching the last violet fade before night settles in.',
      mediaType: 'image',
      mediaUrl: BRAND_ASSETS.postArchitecture,
      moodTag: 'Architecture',
      aspectRatio: 'landscape',
    },
    {
      caption: 'Midnight rain reflections after studio session. Testing a new spatial visual rhythm for My Social.',
      mediaType: 'reel',
      mediaUrl: BRAND_ASSETS.reelNeonCity,
      moodTag: 'Nightwalk',
      aspectRatio: 'portrait',
    },
    {
      caption: 'Analog textures and electric shadows — late night sound design cut straight from the desk.',
      mediaType: 'reel',
      mediaUrl: BRAND_ASSETS.reelStudioAudio,
      moodTag: 'Sound',
      aspectRatio: 'portrait',
    },
  ];

  for (const item of items) {
    const postId = randomId('post');
    batch.set(doc(db, 'posts', postId), {
      authorId: author.uid,
      authorName: clamp(author.displayName, LIMITS.displayNameMax),
      authorUsername: clamp(author.username, LIMITS.usernameMax),
      authorAvatar: clamp(author.avatarUrl, LIMITS.urlMax),
      caption: item.caption,
      mediaType: item.mediaType,
      mediaUrl: item.mediaUrl,
      moodTag: item.moodTag,
      aspectRatio: item.aspectRatio,
      visibility: 'public',
      likesCount: 0,
      commentsCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'stories', randomId('story')), {
    authorId: author.uid,
    authorName: clamp(author.displayName, LIMITS.displayNameMax),
    authorUsername: clamp(author.username, LIMITS.usernameMax),
    authorAvatar: clamp(author.avatarUrl, LIMITS.urlMax),
    mediaUrl: BRAND_ASSETS.storyHorizon,
    mediaType: 'image',
    caption: 'Above the cloudline under violet twilight.',
    bgVariant: 'aurora',
    visibility: 'public',
    createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000),
  });

  batch.update(doc(db, 'users', author.uid), {
    postsCount: increment(items.length),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'posts');
  }
}
