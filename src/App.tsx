/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { onAuthStateChanged, User } from 'firebase/auth';
import { collection, doc, getDoc, limit, onSnapshot, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import {
  Bell,
  Compass,
  Film,
  Home,
  Loader2,
  MessageCircle,
  Moon,
  Plus,
  ShieldCheck,
  Sparkles,
  Sun,
  User as UserIcon,
  Users,
} from 'lucide-react';
import {
  toggleBlockUser,
  toggleBookmark,
  updatePresence,
} from './lib/communityApi';
import { auth, db, handleFirestoreError, OperationType } from './lib/firebase';
import { triggerHaptic } from './lib/haptics';
import {
  deletePost,
  ensureUserProfile,
  publishStarterShowcase,
  toggleFollowUser,
  togglePostLike,
} from './lib/socialApi';
import { ThemeProvider, useTheme } from './lib/theme';
import {
  ADMIN_EMAIL,
  AppTab,
  BRAND_ASSETS,
  CallSession,
  ConversationItem,
  EventItem,
  FriendRequestItem,
  GroupItem,
  MarketplaceItem,
  NotificationItem,
  PageItem,
  PollItem,
  PostItem,
  ReportItem,
  ReportTargetType,
  sanitizeUsername,
  StoryItem,
  UserProfile,
} from './types/social';
import { AdminPanel } from './components/AdminPanel';
import { AuthScreen } from './components/AuthScreen';
import { Avatar } from './components/Avatar';
import { CallModal } from './components/CallModal';
import { CommentsSheet } from './components/CommentsSheet';
import { CommunityView } from './components/CommunityView';
import { CreateComposer } from './components/CreateComposer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExploreView } from './components/ExploreView';
import { MessagesView } from './components/MessagesView';
import { NotificationsView } from './components/NotificationsView';
import { PostCard } from './components/PostCard';
import { ProfileView } from './components/ProfileView';
import { ReelsFeed } from './components/ReelsFeed';
import { ReportModal } from './components/ReportModal';
import { SplashScreen } from './components/SplashScreen';
import { StoriesBar } from './components/StoriesBar';

function readCachedProfile(uid: string): UserProfile | null {
  try {
    const raw = window.localStorage.getItem(`mysocial_profile_${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    if (!parsed?.uid || parsed.uid !== uid || !parsed.displayName || !parsed.username) {
      return null;
    }
    return {
      uid: parsed.uid,
      username: parsed.username,
      displayName: parsed.displayName,
      bio: parsed.bio ?? '',
      avatarUrl: parsed.avatarUrl ?? '',
      accentTheme: parsed.accentTheme ?? 'violet',
      isPublic: parsed.isPublic ?? true,
      followersCount: typeof parsed.followersCount === 'number' ? parsed.followersCount : 0,
      followingCount: typeof parsed.followingCount === 'number' ? parsed.followingCount : 0,
      postsCount: typeof parsed.postsCount === 'number' ? parsed.postsCount : 0,
      createdAt: null,
      updatedAt: null,
    };
  } catch {
    return null;
  }
}

function writeCachedProfile(profile: UserProfile): void {
  try {
    window.localStorage.setItem(
      `mysocial_profile_${profile.uid}`,
      JSON.stringify({
        uid: profile.uid,
        username: profile.username,
        displayName: profile.displayName,
        bio: profile.bio,
        avatarUrl: profile.avatarUrl,
        accentTheme: profile.accentTheme,
        isPublic: profile.isPublic,
        followersCount: profile.followersCount,
        followingCount: profile.followingCount,
        postsCount: profile.postsCount,
      }),
    );
  } catch {
    // ignore storage quota errors
  }
}

function makeOptimisticProfile(user: User): UserProfile {
  const displayName = user.displayName || (user.email ? user.email.split('@')[0] : 'Member');
  const username = sanitizeUsername(displayName.replace(/\s+/g, '.'));
  return {
    uid: user.uid,
    username,
    displayName,
    bio: '',
    avatarUrl: user.photoURL || '',
    accentTheme: 'violet',
    isPublic: true,
    followersCount: 0,
    followingCount: 0,
    postsCount: 0,
    createdAt: null,
    updatedAt: null,
  };
}

function MySocialApp() {
  const { resolved, toggleTheme } = useTheme();
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const signupHintRef = useRef<{ displayName: string; username: string } | null>(null);

  // Realtime collections
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
  const [likedPostIds, setLikedPostIds] = useState<Set<string>>(new Set());
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(new Set());
  const [blockedIds, setBlockedIds] = useState<Set<string>>(new Set());
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [friendRequests, setFriendRequests] = useState<FriendRequestItem[]>([]);
  const [groups, setGroups] = useState<GroupItem[]>([]);
  const [pages, setPages] = useState<PageItem[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [polls, setPolls] = useState<PollItem[]>([]);
  const [listings, setListings] = useState<MarketplaceItem[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [activeCall, setActiveCall] = useState<{ session: CallSession; role: 'caller' | 'callee' } | null>(null);
  const seenNotifIdsRef = useRef<Set<string> | null>(null);

  // Navigation & view state
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [homeFeedMode, setHomeFeedMode] = useState<'forYou' | 'following'>('forYou');
  const [createInitialMode, setCreateInitialMode] = useState<'post' | 'reel' | 'story'>('post');
  const [viewingProfileUid, setViewingProfileUid] = useState<string | null>(null);
  const [commentPost, setCommentPost] = useState<PostItem | null>(null);
  const [chatPeerUid, setChatPeerUid] = useState<string | null>(null);
  const [exploreQuery, setExploreQuery] = useState<string>('');
  const [reportTarget, setReportTarget] = useState<{
    targetType: ReportTargetType;
    targetId: string;
    targetAuthorId: string;
    targetLabel?: string;
  } | null>(null);
  const [seedingShowcase, setSeedingShowcase] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 2400);
  }, []);

  // Auth listener with safety fallback to guarantee zero infinite loading
  useEffect(() => {
    const safety = window.setTimeout(() => {
      setAuthReady(true);
    }, 2600);

    const unsub = onAuthStateChanged(auth, async (user) => {
      window.clearTimeout(safety);
      setAuthUser(user);
      setAuthReady(true);

      if (!user) {
        setCurrentUser(null);
        setUsers([]);
        setPosts([]);
        setStories([]);
        setFollowingIds(new Set());
        setLikedPostIds(new Set());
        setBookmarkedIds(new Set());
        setBlockedIds(new Set());
        setNotifications([]);
        setConversations([]);
        setFriendRequests([]);
        setGroups([]);
        setPages([]);
        setEvents([]);
        setPolls([]);
        setListings([]);
        setReports([]);
        setActiveCall(null);
        seenNotifIdsRef.current = null;
        return;
      }

      // Immediately render cached or optimistic profile so UI never blocks
      const cached = readCachedProfile(user.uid) ?? makeOptimisticProfile(user);
      setCurrentUser(cached);

      try {
        const hint = signupHintRef.current;
        signupHintRef.current = null;
        const profile = await ensureUserProfile(user, hint ?? undefined);
        setCurrentUser(profile);
        writeCachedProfile(profile);
      } catch (err) {
        console.error('Failed to ensure profile:', err);
      }
    });

    return () => {
      window.clearTimeout(safety);
      unsub();
    };
  }, []);

  const uid = authUser?.uid ?? null;
  const isAdmin = Boolean(
    authUser && authUser.email === ADMIN_EMAIL && authUser.emailVerified,
  );

  // Presence heartbeat every 90s while visible
  useEffect(() => {
    if (!authReady || !uid) return;
    void updatePresence(uid);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void updatePresence(uid);
      }
    }, 90_000);
    return () => window.clearInterval(interval);
  }, [authReady, uid]);

  // Live current user profile
  useEffect(() => {
    if (!authReady || !uid) return;
    const unsub = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          const profile = snap.data() as UserProfile;
          setCurrentUser(profile);
          writeCachedProfile(profile);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `users/${uid}`);
      },
    );
    return unsub;
  }, [authReady, uid]);

  // Live social collections
  useEffect(() => {
    if (!authReady || !uid) return;

    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        query(collection(db, 'users'), where('isPublic', '==', true), limit(50)),
        (snap) => setUsers(snap.docs.map((d) => d.data() as UserProfile)),
        (err) => handleFirestoreError(err, OperationType.LIST, 'users'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'posts'), where('visibility', '==', 'public'), limit(60)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<PostItem, 'id'>) }))
            .sort((a, b) => (b.createdAt?.toMillis() ?? Date.now()) - (a.createdAt?.toMillis() ?? Date.now()));
          setPosts(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'posts'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'stories'), where('visibility', '==', 'public'), limit(30)),
        (snap) => {
          const now = Date.now();
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<StoryItem, 'id'>) }))
            .filter((s) => !s.expiresAt || s.expiresAt.toMillis() > now)
            .sort((a, b) => (b.createdAt?.toMillis() ?? Date.now()) - (a.createdAt?.toMillis() ?? Date.now()));
          setStories(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'stories'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'following'), where('followerId', '==', uid), limit(200)),
        (snap) => setFollowingIds(new Set(snap.docs.map((d) => d.id))),
        (err) => handleFirestoreError(err, OperationType.LIST, `users/${uid}/following`),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'notifications'), where('recipientId', '==', uid), limit(40)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationItem, 'id'>) }))
            .sort((a, b) => (b.createdAt?.toMillis() ?? Date.now()) - (a.createdAt?.toMillis() ?? Date.now()));
          setNotifications(list);

          // Trigger foreground Web Notification for brand-new unread items
          if (seenNotifIdsRef.current === null) {
            seenNotifIdsRef.current = new Set(list.map((n) => n.id));
          } else {
            const seen = seenNotifIdsRef.current;
            for (const item of list) {
              if (!seen.has(item.id)) {
                seen.add(item.id);
                if (!item.read && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                  try {
                    new Notification('My Social', { body: item.message });
                  } catch {
                    // ignore
                  }
                }
              }
            }
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'notifications'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(
          collection(db, 'conversations'),
          where('participantIds', 'array-contains', uid),
          limit(30),
        ),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<ConversationItem, 'id'>) }))
            .sort((a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0));
          setConversations(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'conversations'),
      ),
    );

    // Bookmarks & Blocked lists
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'bookmarks'), limit(120)),
        (snap) => setBookmarkedIds(new Set(snap.docs.map((d) => d.id))),
        () => {},
      ),
    );
    unsubs.push(
      onSnapshot(
        query(collection(db, 'users', uid, 'blocked'), limit(120)),
        (snap) => setBlockedIds(new Set(snap.docs.map((d) => d.id))),
        () => {},
      ),
    );

    // Facebook-style community collections
    unsubs.push(
      onSnapshot(
        query(collection(db, 'friendRequests'), where('participantIds', 'array-contains', uid), limit(80)),
        (snap) => setFriendRequests(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FriendRequestItem, 'id'>) }))),
        () => {},
      ),
    );
    unsubs.push(
      onSnapshot(query(collection(db, 'groups'), limit(40)), (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<GroupItem, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis() ?? Date.now()) - (a.createdAt?.toMillis() ?? Date.now()));
        setGroups(list);
      }, () => {}),
    );
    unsubs.push(
      onSnapshot(query(collection(db, 'pages'), limit(40)), (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<PageItem, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis() ?? Date.now()) - (a.createdAt?.toMillis() ?? Date.now()));
        setPages(list);
      }, () => {}),
    );
    unsubs.push(
      onSnapshot(query(collection(db, 'events'), limit(40)), (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<EventItem, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis() ?? Date.now()) - (a.createdAt?.toMillis() ?? Date.now()));
        setEvents(list);
      }, () => {}),
    );
    unsubs.push(
      onSnapshot(query(collection(db, 'polls'), limit(40)), (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<PollItem, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis() ?? Date.now()) - (a.createdAt?.toMillis() ?? Date.now()));
        setPolls(list);
      }, () => {}),
    );
    unsubs.push(
      onSnapshot(query(collection(db, 'marketplace'), limit(50)), (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<MarketplaceItem, 'id'>) }))
          .sort((a, b) => (b.createdAt?.toMillis() ?? Date.now()) - (a.createdAt?.toMillis() ?? Date.now()));
        setListings(list);
      }, () => {}),
    );

    // Incoming WebRTC calls
    unsubs.push(
      onSnapshot(
        query(collection(db, 'calls'), where('participantIds', 'array-contains', uid), limit(15)),
        (snap) => {
          const incoming = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<CallSession, 'id'>) }))
            .find((c) => c.calleeId === uid && c.status === 'ringing');
          if (incoming) {
            setActiveCall((cur) => (cur?.session.id === incoming.id ? cur : { session: incoming, role: 'callee' }));
          }
        },
        () => {},
      ),
    );

    // Admin reports queue (strictly gated)
    if (isAdmin) {
      unsubs.push(
        onSnapshot(query(collection(db, 'reports'), limit(80)), (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<ReportItem, 'id'>) }))
            .sort((a, b) => (b.createdAt?.toMillis() ?? Date.now()) - (a.createdAt?.toMillis() ?? Date.now()));
          setReports(list);
        }, () => {}),
      );
    }

    return () => {
      for (const fn of unsubs) fn();
    };
  }, [authReady, uid, isAdmin]);

  // Hydrate liked state once per unique post set
  const postIdsKey = posts.map((p) => p.id).join(',');
  useEffect(() => {
    if (!uid || posts.length === 0) return;
    let cancelled = false;
    void Promise.all(
      posts.slice(0, 30).map(async (p) => {
        try {
          const snap = await getDoc(doc(db, 'posts', p.id, 'likes', uid));
          return snap.exists() ? p.id : null;
        } catch {
          return null;
        }
      }),
    ).then((results) => {
      if (cancelled) return;
      const next = new Set<string>();
      for (const id of results) if (id) next.add(id);
      setLikedPostIds(next);
    });
    return () => {
      cancelled = true;
    };
  }, [uid, postIdsKey]);

  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const visiblePosts = useMemo(
    () => posts.filter((p) => !blockedIds.has(p.authorId)),
    [posts, blockedIds],
  );
  const visibleStories = useMemo(
    () => stories.filter((s) => !blockedIds.has(s.authorId)),
    [stories, blockedIds],
  );
  const visibleUsers = useMemo(
    () => users.filter((u) => !blockedIds.has(u.uid)),
    [users, blockedIds],
  );
  const savedPosts = useMemo(
    () => posts.filter((p) => bookmarkedIds.has(p.id)),
    [posts, bookmarkedIds],
  );

  const feedPosts = useMemo(() => {
    if (homeFeedMode === 'following') {
      return visiblePosts.filter((p) => p.authorId === uid || followingIds.has(p.authorId));
    }
    return visiblePosts;
  }, [visiblePosts, homeFeedMode, followingIds, uid]);

  const reels = useMemo(() => visiblePosts.filter((p) => p.mediaType === 'reel'), [visiblePosts]);
  const suggestedUsers = useMemo(() => visibleUsers.filter((u) => u.uid !== uid).slice(0, 5), [visibleUsers, uid]);

  const viewingProfile = useMemo(() => {
    if (!viewingProfileUid || !currentUser) return currentUser;
    if (viewingProfileUid === currentUser.uid) return currentUser;
    return users.find((u) => u.uid === viewingProfileUid) ?? null;
  }, [viewingProfileUid, currentUser, users]);

  const handleToggleLike = useCallback(
    async (post: PostItem) => {
      if (!currentUser) return;
      const currentlyLiked = likedPostIds.has(post.id);
      setLikedPostIds((prev) => {
        const next = new Set(prev);
        if (currentlyLiked) next.delete(post.id);
        else next.add(post.id);
        return next;
      });
      try {
        await togglePostLike(currentUser, post.id, post.authorId, currentlyLiked);
      } catch {
        setLikedPostIds((prev) => {
          const next = new Set(prev);
          if (currentlyLiked) next.add(post.id);
          else next.delete(post.id);
          return next;
        });
      }
    },
    [currentUser, likedPostIds],
  );

  const handleToggleFollow = useCallback(
    async (targetUid: string) => {
      if (!currentUser || targetUid === currentUser.uid) return;
      const currentlyFollowing = followingIds.has(targetUid);
      try {
        await toggleFollowUser(currentUser, targetUid, currentlyFollowing);
        showToast(currentlyFollowing ? 'Unfollowed' : 'Now following');
      } catch {
        showToast('Could not update follow status');
      }
    },
    [currentUser, followingIds, showToast],
  );

  const handleDeletePost = useCallback(
    async (post: PostItem) => {
      if (!currentUser || post.authorId !== currentUser.uid) return;
      try {
        await deletePost(currentUser.uid, post.id, post.mediaUrl);
        showToast('Post deleted');
      } catch {
        showToast('Unable to delete post');
      }
    },
    [currentUser, showToast],
  );

  const handleToggleBookmark = useCallback(
    async (post: PostItem) => {
      if (!currentUser) return;
      const saved = bookmarkedIds.has(post.id);
      try {
        await toggleBookmark(currentUser.uid, post.id, saved);
        showToast(saved ? 'Removed from saved' : 'Saved post');
      } catch {
        showToast('Could not update saved post');
      }
    },
    [currentUser, bookmarkedIds, showToast],
  );

  const handleBlockUser = useCallback(
    async (targetUid: string) => {
      if (!currentUser || targetUid === currentUser.uid) return;
      const blocked = blockedIds.has(targetUid);
      try {
        await toggleBlockUser(currentUser.uid, targetUid, blocked);
        showToast(blocked ? 'User unblocked' : 'User blocked');
      } catch {
        showToast('Could not update block status');
      }
    },
    [currentUser, blockedIds, showToast],
  );

  const handleStartCall = useCallback(
    async (peer: UserProfile, mode: 'audio' | 'video') => {
      if (!currentUser) return;
      triggerHaptic('medium');
      const callId = `call_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
      const sessionPayload = {
        callerId: currentUser.uid,
        calleeId: peer.uid,
        participantIds: [currentUser.uid, peer.uid].sort(),
        mode,
        status: 'ringing' as const,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      try {
        await setDoc(doc(db, 'calls', callId), sessionPayload);
        await setDoc(doc(db, 'notifications', `ntf_${callId}`), {
          recipientId: peer.uid,
          actorId: currentUser.uid,
          actorName: currentUser.displayName.slice(0, 50),
          actorAvatar: (currentUser.avatarUrl || '').slice(0, 2000),
          type: 'call',
          postId: callId,
          message: `${currentUser.displayName} started a ${mode} call`,
          read: false,
          createdAt: serverTimestamp(),
        });
        setActiveCall({
          session: {
            id: callId,
            callerId: currentUser.uid,
            calleeId: peer.uid,
            participantIds: [currentUser.uid, peer.uid].sort(),
            mode,
            status: 'ringing',
            createdAt: null,
            updatedAt: null,
          },
          role: 'caller',
        });
      } catch {
        showToast('Could not start call');
      }
    },
    [currentUser, showToast],
  );

  const navigateTab = useCallback(
    (tab: AppTab, opts?: { createMode?: 'post' | 'reel' | 'story'; profileUid?: string }) => {
      triggerHaptic('light');
      if (opts?.createMode) setCreateInitialMode(opts.createMode);
      if (opts?.profileUid) setViewingProfileUid(opts.profileUid);
      setActiveTab(tab);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [],
  );

  const handleOpenProfile = useCallback(
    (targetUid: string) => navigateTab('profile', { profileUid: targetUid }),
    [navigateTab],
  );

  const handleOpenMessage = useCallback(
    (peerUid: string) => {
      setChatPeerUid(peerUid);
      navigateTab('messages');
    },
    [navigateTab],
  );

  const handleOpenPostById = useCallback(
    (postId: string) => {
      const target = posts.find((p) => p.id === postId);
      if (target) setCommentPost(target);
      else navigateTab('home');
    },
    [posts, navigateTab],
  );

  const handlePostCreated = useCallback((post: PostItem) => {
    setPosts((prev) => (prev.some((p) => p.id === post.id) ? prev : [post, ...prev]));
  }, []);

  const handleStoryCreated = useCallback((story: StoryItem) => {
    setStories((prev) => (prev.some((s) => s.id === story.id) ? prev : [story, ...prev]));
  }, []);

  const handlePublished = useCallback(
    (mode: 'post' | 'reel' | 'story') => {
      triggerHaptic('success');
      if (mode === 'reel') {
        navigateTab('reels');
        showToast('Reel published');
      } else if (mode === 'story') {
        navigateTab('home');
        showToast('Story shared');
      } else {
        setHomeFeedMode('forYou');
        navigateTab('home');
        showToast('Post published');
      }
    },
    [navigateTab, showToast],
  );

  async function handlePublishShowcase() {
    if (!currentUser || seedingShowcase) return;
    triggerHaptic('medium');
    setSeedingShowcase(true);
    try {
      await publishStarterShowcase(currentUser);
      showToast('Showcase posts added');
    } catch {
      showToast('Could not publish showcase posts');
    } finally {
      setSeedingShowcase(false);
    }
  }

  if (!authReady) {
    return <SplashScreen />;
  }

  if (!authUser) {
    return (
      <AuthScreen
        onEmailAuthProfileHint={(hint) => {
          signupHintRef.current = hint;
        }}
      />
    );
  }

  const activeUser = currentUser ?? makeOptimisticProfile(authUser);

  const desktopNavItems: Array<{
    id: AppTab;
    label: string;
    icon: typeof Home;
    badge?: number;
  }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'explore', label: 'Explore', icon: Compass },
    { id: 'community', label: 'Community', icon: Users },
    { id: 'create', label: 'Create', icon: Plus },
    { id: 'reels', label: 'Reels', icon: Film },
    { id: 'notifications', label: 'Notifications', icon: Bell, badge: unreadNotifications },
    { id: 'messages', label: 'Messages', icon: MessageCircle },
    { id: 'profile', label: 'Profile', icon: UserIcon },
    ...(isAdmin ? [{ id: 'admin' as AppTab, label: 'Admin', icon: ShieldCheck }] : []),
  ];

  const mobileTabs: Array<{ id: AppTab; label: string; icon: typeof Home }> = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'explore', label: 'Explore', icon: Compass },
    { id: 'create', label: 'Create', icon: Plus },
    { id: 'reels', label: 'Reels', icon: Film },
    { id: 'profile', label: 'Profile', icon: UserIcon },
  ];

  return (
    <div className="min-h-dvh w-full text-[#111113] dark:text-[#F5F5F7] transition-colors">
      {/* Mobile translucent iOS top bar */}
      <header className="sticky top-0 z-30 flex h-[54px] items-center justify-between border-b border-black/6 dark:border-white/8 ios-glass-bar px-4 lg:hidden">
        <button
          type="button"
          onClick={() => navigateTab('home')}
          className="flex items-center gap-2.5 cursor-pointer"
        >
          <img
            src={BRAND_ASSETS.brandMark}
            alt="My Social"
            referrerPolicy="no-referrer"
            className="h-7 w-7 rounded-[9px] border border-black/8 dark:border-white/15 object-cover"
          />
          <span className="font-display text-[17px] font-bold tracking-tight text-[#111113] dark:text-white whitespace-nowrap">
            My Social
          </span>
        </button>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => navigateTab('community')}
            aria-label="Community"
            className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors cursor-pointer ${
              activeTab === 'community'
                ? 'bg-[#7C3AED]/14 text-[#7C3AED] dark:text-[#C4B5FD]'
                : 'text-[#3A3A3C] dark:text-[#D1D1D6] hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <Users className="h-[19px] w-[19px]" />
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              toggleTheme();
            }}
            aria-label="Toggle theme"
            className="flex h-10 w-10 items-center justify-center rounded-full text-[#3A3A3C] dark:text-[#D1D1D6] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
          >
            {resolved === 'dark' ? <Sun className="h-[19px] w-[19px]" /> : <Moon className="h-[19px] w-[19px]" />}
          </button>

          <button
            type="button"
            onClick={() => navigateTab('notifications')}
            aria-label="Notifications"
            className={`relative flex h-10 w-10 items-center justify-center rounded-full transition-colors cursor-pointer ${
              activeTab === 'notifications'
                ? 'bg-[#7C3AED]/14 text-[#7C3AED] dark:text-[#C4B5FD]'
                : 'text-[#3A3A3C] dark:text-[#D1D1D6] hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <Bell className="h-[19px] w-[19px]" />
            {unreadNotifications > 0 && (
              <span className="absolute right-2 top-2 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#7C3AED] px-1 text-[9px] font-bold text-white tabular-nums">
                {unreadNotifications > 9 ? '9+' : unreadNotifications}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => navigateTab('messages')}
            aria-label="Messages"
            className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors cursor-pointer ${
              activeTab === 'messages'
                ? 'bg-[#7C3AED]/14 text-[#7C3AED] dark:text-[#C4B5FD]'
                : 'text-[#3A3A3C] dark:text-[#D1D1D6] hover:bg-black/5 dark:hover:bg-white/10'
            }`}
          >
            <MessageCircle className="h-[19px] w-[19px]" />
          </button>
        </div>
      </header>

      {/* Responsive Desktop 3-column / Mobile 1-column Shell */}
      <div className="mx-auto flex w-full max-w-[1260px] gap-7 px-3 pb-28 pt-4 sm:px-6 lg:pb-12 lg:pt-7">
        {/* Desktop Left Navigation Rail */}
        <aside className="sticky top-7 hidden h-[calc(100dvh-3.5rem)] w-[236px] shrink-0 flex-col justify-between lg:flex">
          <div className="space-y-6">
            <button
              type="button"
              onClick={() => navigateTab('home')}
              className="flex items-center gap-3 px-2 cursor-pointer"
            >
              <img
                src={BRAND_ASSETS.brandMark}
                alt="My Social"
                referrerPolicy="no-referrer"
                className="h-10 w-10 rounded-[13px] border border-black/8 dark:border-white/15 object-cover shadow-sm"
              />
              <div className="text-left">
                <div className="font-display text-lg font-bold tracking-tight text-[#111113] dark:text-white leading-tight">
                  My Social
                </div>
                <div className="text-[11px] text-[#6E6E73] dark:text-[#98989F]">
                  Connect. Share. Belong.
                </div>
              </div>
            </button>

            <nav className="space-y-1" aria-label="Primary navigation">
              {desktopNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      navigateTab(item.id, {
                        createMode: item.id === 'create' ? 'post' : undefined,
                        profileUid: item.id === 'profile' ? activeUser.uid : undefined,
                      })
                    }
                    className={`relative flex min-h-[44px] w-full items-center gap-3.5 rounded-2xl px-3.5 text-[14px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? 'text-[#111113] dark:text-white font-semibold'
                        : 'text-[#6E6E73] dark:text-[#98989F] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] hover:text-[#111113] dark:hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="desktop-nav-pill"
                        transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                        className="absolute inset-0 -z-10 rounded-2xl bg-white dark:bg-[#1C1C22] border border-black/6 dark:border-white/10 shadow-sm"
                      />
                    )}
                    <Icon className={`h-[19px] w-[19px] ${active ? 'text-[#7C3AED] dark:text-[#A78BFA]' : ''}`} />
                    <span>{item.label}</span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <span className="ml-auto rounded-full bg-[#7C3AED] px-2 py-0.5 text-[10px] font-semibold text-white tabular-nums">
                        {item.badge > 99 ? '99+' : item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                toggleTheme();
              }}
              className="flex min-h-[42px] w-full items-center gap-3 rounded-2xl px-3.5 text-xs font-medium text-[#6E6E73] dark:text-[#98989F] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
            >
              {resolved === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              <span>{resolved === 'dark' ? 'Light appearance' : 'Dark appearance'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleOpenProfile(activeUser.uid)}
              className="flex w-full items-center gap-3 rounded-2xl ios-glass p-2.5 text-left cursor-pointer"
            >
              <Avatar
                name={activeUser.displayName}
                src={activeUser.avatarUrl}
                size="sm"
                accentTheme={activeUser.accentTheme}
              />
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-[#111113] dark:text-white">
                  {activeUser.displayName}
                </div>
                <div className="truncate text-xs text-[#6E6E73] dark:text-[#98989F]">
                  @{activeUser.username}
                </div>
              </div>
            </button>
          </div>
        </aside>

        {/* Main Content */}
        <main className="min-w-0 flex-1">
          <div
            className={
              activeTab === 'messages' || activeTab === 'admin'
                ? 'mx-auto max-w-4xl'
                : activeTab === 'community'
                  ? 'mx-auto max-w-3xl'
                  : 'mx-auto max-w-[640px]'
            }
          >
            <AnimatePresence mode="wait">
              {activeTab === 'home' && (
                <motion.div
                  key="tab-home"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="space-y-5"
                >
                  {/* Circular Stories Bar */}
                  <StoriesBar
                    currentUser={activeUser}
                    stories={visibleStories}
                    onAddStory={() => navigateTab('create', { createMode: 'story' })}
                    onOpenProfile={handleOpenProfile}
                  />

                  {/* Prominent For You / Following Tabs directly below Stories */}
                  <div
                    role="tablist"
                    aria-label="Feed filter"
                    className="grid grid-cols-2 rounded-[20px] ios-glass p-1.5"
                  >
                    {(
                      [
                        { id: 'forYou', label: 'For You' },
                        { id: 'following', label: 'Following' },
                      ] as const
                    ).map((item) => {
                      const active = homeFeedMode === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => {
                            triggerHaptic('light');
                            setHomeFeedMode(item.id);
                          }}
                          className={`relative min-h-[40px] rounded-[15px] text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                            active
                              ? 'text-[#111113] dark:text-white'
                              : 'text-[#6E6E73] dark:text-[#98989F] hover:text-[#111113] dark:hover:text-white'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="home-feed-active-tab"
                              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                              className="absolute inset-0 -z-10 rounded-[15px] bg-white dark:bg-[#2C2C34] shadow-sm border border-black/6 dark:border-white/10"
                            />
                          )}
                          <span className="relative z-10">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Posts Feed */}
                  {feedPosts.length === 0 ? (
                    <div className="rounded-[32px] ios-glass p-9 text-center">
                      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl accent-surface text-white shadow-md">
                        <Sparkles className="h-6 w-6" />
                      </div>
                      <h2 className="mt-5 text-xl font-bold text-[#111113] dark:text-white">
                        {homeFeedMode === 'following'
                          ? 'Your following feed is quiet'
                          : 'Share your first moment'}
                      </h2>
                      <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-[#6E6E73] dark:text-[#98989F]">
                        {homeFeedMode === 'following'
                          ? 'Follow people in Explore to see their posts here.'
                          : 'Publish a photo, reel, or text card—or load a starter showcase under your profile.'}
                      </p>
                      <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            homeFeedMode === 'following'
                              ? navigateTab('explore')
                              : navigateTab('create', { createMode: 'post' })
                          }
                          className="inline-flex min-h-[44px] items-center rounded-full bg-[#111113] dark:bg-white px-6 text-sm font-semibold text-white dark:text-black cursor-pointer"
                        >
                          {homeFeedMode === 'following' ? 'Explore people' : 'Create post'}
                        </button>

                        {homeFeedMode === 'forYou' && (
                          <button
                            type="button"
                            disabled={seedingShowcase}
                            onClick={() => void handlePublishShowcase()}
                            className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-black/[0.06] dark:bg-white/[0.1] px-5 text-sm font-semibold text-[#111113] dark:text-white disabled:opacity-60 cursor-pointer"
                          >
                            {seedingShowcase && <Loader2 className="h-4 w-4 animate-spin" />}
                            Add sample showcase
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-5">
                      {feedPosts.map((post) => (
                        <PostCard
                          key={post.id}
                          post={post}
                          currentUid={activeUser.uid}
                          isLiked={likedPostIds.has(post.id)}
                          isBookmarked={bookmarkedIds.has(post.id)}
                          isFollowingAuthor={followingIds.has(post.authorId)}
                          onToggleLike={(p) => void handleToggleLike(p)}
                          onToggleBookmark={(p) => void handleToggleBookmark(p)}
                          onOpenComments={(p) => setCommentPost(p)}
                          onToggleFollow={(target) => void handleToggleFollow(target)}
                          onOpenProfile={handleOpenProfile}
                          onOpenTag={(tag) => {
                            setExploreQuery(tag);
                            navigateTab('explore');
                          }}
                          onMentionClick={(username) => {
                            const found = users.find(
                              (u) => u.username.toLowerCase() === username.toLowerCase(),
                            );
                            if (found) handleOpenProfile(found.uid);
                            else {
                              setExploreQuery(username);
                              navigateTab('explore');
                            }
                          }}
                          onReportPost={(p) =>
                            setReportTarget({
                              targetType: 'post',
                              targetId: p.id,
                              targetAuthorId: p.authorId,
                              targetLabel: p.authorName,
                            })
                          }
                          onBlockUser={(targetUid) => void handleBlockUser(targetUid)}
                          onDeletePost={(p) => void handleDeletePost(p)}
                        />
                      ))}
                    </div>
                  )}
                </motion.div>
              )}

              {activeTab === 'explore' && (
                <ExploreView
                  key="tab-explore"
                  users={visibleUsers}
                  posts={visiblePosts}
                  currentUid={activeUser.uid}
                  followingIds={followingIds}
                  initialQuery={exploreQuery}
                  onClearInitialQuery={() => setExploreQuery('')}
                  onToggleFollow={(target) => void handleToggleFollow(target)}
                  onOpenProfile={handleOpenProfile}
                  onOpenMessage={handleOpenMessage}
                  onOpenPostComments={(p) => setCommentPost(p)}
                />
              )}

              {activeTab === 'community' && (
                <CommunityView
                  key="tab-community"
                  currentUser={activeUser}
                  users={visibleUsers}
                  friendRequests={friendRequests}
                  groups={groups}
                  pages={pages}
                  events={events}
                  polls={polls}
                  listings={listings}
                  onOpenProfile={handleOpenProfile}
                  onOpenMessage={handleOpenMessage}
                  onReportListing={(item) =>
                    setReportTarget({
                      targetType: 'listing',
                      targetId: item.id,
                      targetAuthorId: item.sellerId,
                      targetLabel: item.title,
                    })
                  }
                />
              )}

              {activeTab === 'create' && (
                <CreateComposer
                  key={`tab-create-${createInitialMode}`}
                  currentUser={activeUser}
                  initialMode={createInitialMode}
                  onPublished={handlePublished}
                  onPostCreated={handlePostCreated}
                  onStoryCreated={handleStoryCreated}
                />
              )}

              {activeTab === 'reels' && (
                <ReelsFeed
                  key="tab-reels"
                  reels={reels}
                  currentUid={activeUser.uid}
                  likedPostIds={likedPostIds}
                  followingIds={followingIds}
                  onToggleLike={(p) => void handleToggleLike(p)}
                  onOpenComments={(p) => setCommentPost(p)}
                  onToggleFollow={(target) => void handleToggleFollow(target)}
                  onOpenProfile={handleOpenProfile}
                  onCreateReel={() => navigateTab('create', { createMode: 'reel' })}
                />
              )}

              {activeTab === 'notifications' && (
                <NotificationsView
                  key="tab-notifications"
                  notifications={notifications}
                  onOpenProfile={handleOpenProfile}
                  onOpenPostById={handleOpenPostById}
                  onOpenConversation={handleOpenMessage}
                  onOpenCommunity={() => navigateTab('community')}
                />
              )}

              {activeTab === 'messages' && (
                <MessagesView
                  key="tab-messages"
                  currentUser={activeUser}
                  users={visibleUsers}
                  conversations={conversations}
                  initialPeerUid={chatPeerUid}
                  onClearInitialPeer={() => setChatPeerUid(null)}
                  onOpenProfile={handleOpenProfile}
                  onStartCall={(peer, mode) => void handleStartCall(peer, mode)}
                />
              )}

              {activeTab === 'profile' && (
                <ProfileView
                  key={`tab-profile-${viewingProfileUid ?? activeUser.uid}`}
                  profile={viewingProfile ?? activeUser}
                  currentUser={activeUser}
                  posts={posts}
                  savedPosts={savedPosts}
                  isFollowing={followingIds.has((viewingProfile ?? activeUser).uid)}
                  isAdmin={isAdmin}
                  isBlocked={blockedIds.has((viewingProfile ?? activeUser).uid)}
                  friendRequest={
                    friendRequests.find(
                      (r) =>
                        r.fromId === (viewingProfile ?? activeUser).uid ||
                        r.toId === (viewingProfile ?? activeUser).uid,
                    ) ?? null
                  }
                  showBack={Boolean(viewingProfileUid && viewingProfileUid !== activeUser.uid)}
                  onBack={() => navigateTab('home', { profileUid: activeUser.uid })}
                  onToggleFollow={(target) => void handleToggleFollow(target)}
                  onOpenMessage={handleOpenMessage}
                  onOpenComments={(p) => setCommentPost(p)}
                  onOpenAdmin={() => navigateTab('admin')}
                  onReportUser={(profile) =>
                    setReportTarget({
                      targetType: 'user',
                      targetId: profile.uid,
                      targetAuthorId: profile.uid,
                      targetLabel: profile.displayName,
                    })
                  }
                />
              )}

              {activeTab === 'admin' && isAdmin && (
                <AdminPanel
                  key="tab-admin"
                  users={users}
                  posts={posts}
                  storiesCount={stories.length}
                  groupsCount={groups.length}
                  eventsCount={events.length}
                  listingsCount={listings.length}
                  reports={reports}
                  currentAdminUid={activeUser.uid}
                />
              )}
            </AnimatePresence>
          </div>
        </main>

        {/* Desktop Right Rail */}
        <aside className="sticky top-7 hidden h-[calc(100dvh-3.5rem)] w-[280px] shrink-0 space-y-5 xl:block">
          <div className="rounded-[28px] ios-glass p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#111113] dark:text-white">Suggested</h3>
              <button
                type="button"
                onClick={() => navigateTab('explore')}
                className="text-xs font-medium text-[#7C3AED] dark:text-[#A78BFA] hover:underline cursor-pointer"
              >
                See all
              </button>
            </div>
            <div className="mt-4 space-y-3.5">
              {suggestedUsers.length === 0 ? (
                <p className="text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989F]">
                  New members will appear here as they join.
                </p>
              ) : (
                suggestedUsers.map((person) => {
                  const isFollowing = followingIds.has(person.uid);
                  return (
                    <div key={person.uid} className="flex items-center justify-between gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleOpenProfile(person.uid)}
                        className="flex min-w-0 items-center gap-2.5 text-left cursor-pointer"
                      >
                        <Avatar
                          name={person.displayName}
                          src={person.avatarUrl}
                          size="sm"
                          accentTheme={person.accentTheme}
                        />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold text-[#111113] dark:text-white">
                            {person.displayName}
                          </div>
                          <div className="truncate text-[11px] text-[#6E6E73] dark:text-[#98989F]">
                            @{person.username}
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleFollow(person.uid)}
                        className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold cursor-pointer ${
                          isFollowing
                            ? 'bg-black/[0.06] dark:bg-white/[0.12] text-[#111113] dark:text-white'
                            : 'bg-[#111113] dark:bg-white text-white dark:text-black'
                        }`}
                      >
                        {isFollowing ? 'Following' : 'Follow'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="rounded-[28px] ios-glass p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#111113] dark:text-white">Messages</h3>
              <button
                type="button"
                onClick={() => navigateTab('messages')}
                className="text-xs font-medium text-[#7C3AED] dark:text-[#A78BFA] hover:underline cursor-pointer"
              >
                Open
              </button>
            </div>
            <div className="mt-3 space-y-2.5">
              {conversations.length === 0 ? (
                <p className="text-xs leading-relaxed text-[#6E6E73] dark:text-[#98989F]">
                  Start a chat from any profile.
                </p>
              ) : (
                conversations.slice(0, 4).map((conv) => {
                  const peerUid = conv.participantIds.find((id) => id !== activeUser.uid) ?? '';
                  const peer = conv.isGroup ? null : users.find((u) => u.uid === peerUid);
                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() =>
                        conv.isGroup ? navigateTab('messages') : handleOpenMessage(peerUid)
                      }
                      className="flex w-full items-center gap-2.5 rounded-xl p-1.5 text-left hover:bg-black/5 dark:hover:bg-white/6 cursor-pointer"
                    >
                      {conv.isGroup ? (
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full accent-surface text-white">
                          <Users className="h-3.5 w-3.5" />
                        </span>
                      ) : (
                        <Avatar
                          name={peer?.displayName || 'Member'}
                          src={peer?.avatarUrl}
                          size="xs"
                          accentTheme={peer?.accentTheme}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-[#111113] dark:text-white">
                          {conv.isGroup ? conv.title || 'Group chat' : peer?.displayName || 'Member'}
                        </div>
                        <div className="truncate text-[11px] text-[#6E6E73] dark:text-[#98989F]">
                          {conv.lastMessageText || 'Say hello'}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Floating Translucent iOS-Inspired Bottom Navigation Bar */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-safe lg:hidden">
        <nav
          aria-label="Bottom navigation"
          className="pointer-events-auto mb-1 grid w-full max-w-[388px] grid-cols-5 items-center rounded-[30px] ios-floating-dock p-1.5"
        >
          {mobileTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() =>
                  navigateTab(tab.id, {
                    createMode: tab.id === 'create' ? 'post' : undefined,
                    profileUid: tab.id === 'profile' ? activeUser.uid : undefined,
                  })
                }
                aria-label={tab.label}
                className={`relative flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-[24px] transition-colors cursor-pointer ${
                  active
                    ? 'text-[#7C3AED] dark:text-[#C4B5FD]'
                    : 'text-[#6E6E73] dark:text-[#98989F]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mobile-tab-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 -z-10 rounded-[24px] bg-[#7C3AED]/11 dark:bg-white/[0.12]"
                  />
                )}
                {tab.id === 'create' ? (
                  <span className="flex h-8 w-8 items-center justify-center rounded-full accent-surface text-white shadow-sm">
                    <Icon className="h-[18px] w-[18px]" />
                  </span>
                ) : (
                  <>
                    <Icon className={`h-[20px] w-[20px] ${active ? 'stroke-[2.3]' : ''}`} />
                    <span className="text-[10px] font-semibold tracking-tight">{tab.label}</span>
                  </>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Comments Sheet */}
      <AnimatePresence>
        {commentPost && (
          <CommentsSheet
            post={commentPost}
            currentUser={activeUser}
            onClose={() => setCommentPost(null)}
            onOpenProfile={handleOpenProfile}
          />
        )}
      </AnimatePresence>

      {/* Report Modal */}
      {reportTarget && (
        <ReportModal
          reporterId={activeUser.uid}
          targetType={reportTarget.targetType}
          targetId={reportTarget.targetId}
          targetAuthorId={reportTarget.targetAuthorId}
          targetLabel={reportTarget.targetLabel}
          onClose={() => setReportTarget(null)}
        />
      )}

      {/* Real WebRTC 1:1 Voice / Video Call Modal */}
      {activeCall && (
        <CallModal
          currentUser={activeUser}
          peer={
            users.find(
              (u) =>
                u.uid ===
                (activeCall.role === 'caller'
                  ? activeCall.session.calleeId
                  : activeCall.session.callerId),
            ) ?? null
          }
          callSession={activeCall.session}
          role={activeCall.role}
          onClose={() => setActiveCall(null)}
        />
      )}

      {/* Subtle iOS Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full ios-floating-dock px-5 py-2.5 text-xs font-semibold text-[#111113] dark:text-white lg:bottom-8"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <MySocialApp />
      </ThemeProvider>
    </ErrorBoundary>
  );
}
