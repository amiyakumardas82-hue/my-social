import { ChangeEvent, FormEvent, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Ban,
  Bell,
  Bookmark,
  Camera,
  Edit3,
  Film,
  Flag,
  Globe,
  Grid3X3,
  Loader2,
  Lock,
  LogOut,
  MessageCircle,
  Monitor,
  Moon,
  MoreHorizontal,
  ShieldCheck,
  Sun,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase';
import {
  removeFriendRequest,
  respondFriendRequest,
  sendFriendRequest,
  toggleBlockUser,
} from '../lib/communityApi';
import { triggerHaptic } from '../lib/haptics';
import { updateUserProfileDetails, uploadMediaFile } from '../lib/socialApi';
import { ThemePreference, useTheme } from '../lib/theme';
import {
  AccentTheme,
  formatCompactCount,
  FriendRequestItem,
  getAccentGradient,
  isUserOnline,
  LIMITS,
  PostItem,
  UserProfile,
} from '../types/social';
import { Avatar } from './Avatar';
import { ResolvedImage } from './ResolvedImage';

interface ProfileViewProps {
  profile: UserProfile;
  currentUser: UserProfile;
  posts: PostItem[];
  savedPosts?: PostItem[];
  isFollowing: boolean;
  isAdmin?: boolean;
  isBlocked?: boolean;
  friendRequest?: FriendRequestItem | null;
  showBack?: boolean;
  onBack?: () => void;
  onToggleFollow: (uid: string) => void;
  onOpenMessage: (uid: string) => void;
  onOpenComments: (post: PostItem) => void;
  onOpenAdmin?: () => void;
  onReportUser?: (profile: UserProfile) => void;
}

const ACCENT_OPTIONS: Array<{ id: AccentTheme; label: string }> = [
  { id: 'violet', label: 'Violet' },
  { id: 'electric', label: 'Silver' },
  { id: 'indigo', label: 'Indigo' },
  { id: 'aurora', label: 'Dusk' },
];

function safeHref(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function ProfileView({
  profile,
  currentUser,
  posts,
  savedPosts = [],
  isFollowing,
  isAdmin = false,
  isBlocked = false,
  friendRequest = null,
  showBack,
  onBack,
  onToggleFollow,
  onOpenMessage,
  onOpenComments,
  onOpenAdmin,
  onReportUser,
}: ProfileViewProps) {
  const { preference, setPreference } = useTheme();
  const isOwn = profile.uid === currentUser.uid;
  const [contentTab, setContentTab] = useState<'posts' | 'reels' | 'saved'>('posts');
  const [editing, setEditing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [friendBusy, setFriendBusy] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);
  const [notifStatus, setNotifStatus] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  );

  const [editName, setEditName] = useState(profile.displayName);
  const [editUsername, setEditUsername] = useState(profile.username);
  const [editBio, setEditBio] = useState(profile.bio);
  const [editWebsite, setEditWebsite] = useState(profile.website || '');
  const [editAvatar, setEditAvatar] = useState(profile.avatarUrl);
  const [editCover, setEditCover] = useState(profile.coverUrl || '');
  const [editIsPublic, setEditIsPublic] = useState(profile.isPublic);
  const [editAccent, setEditAccent] = useState<AccentTheme>(profile.accentTheme);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [editError, setEditError] = useState('');
  const avatarFileRef = useRef<HTMLInputElement>(null);
  const coverFileRef = useRef<HTMLInputElement>(null);

  const online = !isOwn && isUserOnline(profile.lastActiveAt);
  const userPosts = posts.filter((p) => p.authorId === profile.uid);
  const displayed =
    contentTab === 'reels'
      ? userPosts.filter((p) => p.mediaType === 'reel')
      : contentTab === 'saved'
        ? savedPosts
        : userPosts;

  const isFriend = friendRequest?.status === 'accepted';
  const sentPending = friendRequest?.status === 'pending' && friendRequest.fromId === currentUser.uid;
  const receivedPending = friendRequest?.status === 'pending' && friendRequest.toId === currentUser.uid;

  function openEditModal() {
    triggerHaptic('light');
    setEditName(profile.displayName);
    setEditUsername(profile.username);
    setEditBio(profile.bio);
    setEditWebsite(profile.website || '');
    setEditAvatar(profile.avatarUrl);
    setEditCover(profile.coverUrl || '');
    setEditIsPublic(profile.isPublic);
    setEditAccent(profile.accentTheme);
    setEditError('');
    setEditing(true);
  }

  async function handleAvatarUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setEditError('Choose an image file.');
      return;
    }
    setUploadingAvatar(true);
    setEditError('');
    try {
      const url = await uploadMediaFile(currentUser.uid, file, 'avatars');
      setEditAvatar(url);
    } catch {
      setEditError('Avatar upload failed. Paste a direct image URL instead.');
    } finally {
      setUploadingAvatar(false);
      if (avatarFileRef.current) avatarFileRef.current.value = '';
    }
  }

  async function handleCoverUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setEditError('Choose an image file for the cover photo.');
      return;
    }
    setUploadingCover(true);
    setEditError('');
    try {
      const url = await uploadMediaFile(currentUser.uid, file, 'posts');
      setEditCover(url);
    } catch {
      setEditError('Cover upload failed. Paste a direct image URL instead.');
    } finally {
      setUploadingCover(false);
      if (coverFileRef.current) coverFileRef.current.value = '';
    }
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    if (!editName.trim()) {
      setEditError('Display name is required.');
      return;
    }
    setSaving(true);
    setEditError('');
    try {
      await updateUserProfileDetails(currentUser.uid, {
        displayName: editName,
        username: editUsername,
        bio: editBio,
        website: editWebsite.trim(),
        avatarUrl: editAvatar,
        coverUrl: editCover,
        isPublic: editIsPublic,
        accentTheme: editAccent,
      });
      setEditing(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  }

  async function handleFriendAction(action: 'send' | 'cancel' | 'accept' | 'decline' | 'remove') {
    setFriendBusy(true);
    triggerHaptic('light');
    try {
      if (action === 'send') await sendFriendRequest(currentUser, profile.uid);
      else if (action === 'accept' && friendRequest) await respondFriendRequest(friendRequest.id, 'accepted');
      else if (action === 'decline' && friendRequest) await respondFriendRequest(friendRequest.id, 'declined');
      else if ((action === 'cancel' || action === 'remove') && friendRequest) await removeFriendRequest(friendRequest.id);
    } finally {
      setFriendBusy(false);
    }
  }

  async function handleBlockToggle() {
    setBlockBusy(true);
    setMenuOpen(false);
    triggerHaptic('light');
    try {
      await toggleBlockUser(currentUser.uid, profile.uid, isBlocked);
    } finally {
      setBlockBusy(false);
    }
  }

  async function handleEnableNotifications() {
    if (typeof Notification === 'undefined') return;
    triggerHaptic('light');
    try {
      const res = await Notification.requestPermission();
      setNotifStatus(res);
    } catch {
      // ignore
    }
  }

  const websiteHref = safeHref(profile.website);

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-6"
    >
      {showBack && onBack && (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full ios-glass px-4 text-sm font-medium text-[#111113] dark:text-white cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>
      )}

      {/* Centered Premium Apple Profile Card with Cover Banner */}
      <div className="overflow-hidden rounded-[32px] ios-glass text-center">
        {/* Cover Photo */}
        <div
          className="relative h-32 w-full sm:h-40 overflow-hidden"
          style={{ background: getAccentGradient(profile.accentTheme) }}
        >
          {profile.coverUrl && (
            <ResolvedImage
              src={profile.coverUrl}
              alt={`${profile.displayName} cover`}
              className="h-full w-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent" />

          {!isOwn && (
            <div className="absolute right-3 top-3">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-label="Profile options"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md hover:bg-black/65 cursor-pointer"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
              {menuOpen && (
                <div className="absolute right-0 top-11 z-20 w-44 overflow-hidden rounded-2xl border border-black/10 dark:border-white/15 bg-white/95 dark:bg-[#1C1C22]/95 shadow-xl backdrop-blur-xl text-left">
                  <button
                    type="button"
                    disabled={blockBusy}
                    onClick={() => void handleBlockToggle()}
                    className="flex w-full items-center gap-2.5 px-4 py-3 text-xs font-medium text-[#111113] dark:text-white hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <Ban className="h-3.5 w-3.5 text-rose-500" />
                    {isBlocked ? 'Unblock user' : 'Block user'}
                  </button>
                  {onReportUser && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onReportUser(profile);
                      }}
                      className="flex w-full items-center gap-2.5 border-t border-black/6 dark:border-white/10 px-4 py-3 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                    >
                      <Flag className="h-3.5 w-3.5" />
                      Report user
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-6 pb-6 sm:px-8 sm:pb-8">
          <div className="-mt-12 flex flex-col items-center relative z-10">
            <div className="relative rounded-full bg-[#F5F5F7] dark:bg-[#141418] p-1 shadow-md">
              <Avatar
                name={profile.displayName}
                src={profile.avatarUrl}
                size="xl"
                ring
                accentTheme={profile.accentTheme}
              />
              {online && (
                <span
                  aria-label="Online now"
                  className="absolute bottom-2 right-2 h-4 w-4 rounded-full bg-emerald-500 border-2 border-white dark:border-[#141418]"
                />
              )}
            </div>

            <div className="mt-3 flex items-center gap-1.5">
              <h2 className="text-2xl font-bold tracking-tight text-[#111113] dark:text-white">
                {profile.displayName}
              </h2>
              {!profile.isPublic && (
                <span title="Private account" className="text-[#6E6E73] dark:text-[#98989F]">
                  <Lock className="h-4 w-4" />
                </span>
              )}
            </div>

            <p className="mt-0.5 flex items-center gap-1.5 text-sm text-[#6E6E73] dark:text-[#98989F]">
              <span>@{profile.username}</span>
              {online && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    Online
                  </span>
                </>
              )}
            </p>

            {profile.bio && (
              <p className="mt-3 max-w-md text-sm leading-relaxed text-[#3A3A3C] dark:text-[#D1D1D6]">
                {profile.bio}
              </p>
            )}

            {websiteHref && (
              <a
                href={websiteHref}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#7C3AED] dark:text-[#A78BFA] hover:underline"
              >
                <Globe className="h-3.5 w-3.5" />
                {profile.website?.replace(/^https?:\/\//i, '')}
              </a>
            )}
          </div>

          {/* Clean Tabular Stats */}
          <div className="mx-auto mt-6 grid max-w-sm grid-cols-3 border-y border-black/8 dark:border-white/10 py-4">
            <div>
              <div className="font-mono text-lg font-medium text-[#111113] dark:text-white tabular-nums">
                {formatCompactCount(profile.postsCount)}
              </div>
              <div className="text-xs text-[#6E6E73] dark:text-[#98989F]">Posts</div>
            </div>
            <div>
              <div className="font-mono text-lg font-medium text-[#111113] dark:text-white tabular-nums">
                {formatCompactCount(profile.followersCount)}
              </div>
              <div className="text-xs text-[#6E6E73] dark:text-[#98989F]">Followers</div>
            </div>
            <div>
              <div className="font-mono text-lg font-medium text-[#111113] dark:text-white tabular-nums">
                {formatCompactCount(profile.followingCount)}
              </div>
              <div className="text-xs text-[#6E6E73] dark:text-[#98989F]">Following</div>
            </div>
          </div>

          {/* Actions */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            {isOwn ? (
              <>
                <button
                  type="button"
                  onClick={openEditModal}
                  className="flex min-h-[42px] items-center gap-2 rounded-full bg-[#111113] dark:bg-white px-5 text-xs font-semibold text-white dark:text-black cursor-pointer"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit profile
                </button>
                {isAdmin && onOpenAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      onOpenAdmin();
                    }}
                    className="flex min-h-[42px] items-center gap-1.5 rounded-full accent-surface px-4 text-xs font-semibold text-white cursor-pointer"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Admin Panel
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    try {
                      window.localStorage.removeItem(`mysocial_profile_${currentUser.uid}`);
                    } catch {
                      // ignore
                    }
                    void signOut(auth);
                  }}
                  className="flex min-h-[42px] items-center gap-1.5 rounded-full bg-black/[0.06] dark:bg-white/[0.1] px-4 text-xs font-semibold text-[#3A3A3C] dark:text-[#E5E5EA] hover:text-rose-500 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign out
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    onToggleFollow(profile.uid);
                  }}
                  className={`min-h-[42px] rounded-full px-6 text-xs font-semibold cursor-pointer ${
                    isFollowing
                      ? 'bg-black/[0.06] dark:bg-white/[0.12] text-[#111113] dark:text-white'
                      : 'bg-[#111113] dark:bg-white text-white dark:text-black'
                  }`}
                >
                  {isFollowing ? 'Following' : 'Follow'}
                </button>

                {/* Friend Request controls */}
                {isFriend ? (
                  <button
                    type="button"
                    disabled={friendBusy}
                    onClick={() => void handleFriendAction('remove')}
                    className="flex min-h-[42px] items-center gap-1.5 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 px-4 text-xs font-semibold cursor-pointer"
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    Friends
                  </button>
                ) : receivedPending ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={friendBusy}
                      onClick={() => void handleFriendAction('accept')}
                      className="flex min-h-[42px] items-center gap-1.5 rounded-full accent-surface px-4 text-xs font-semibold text-white cursor-pointer"
                    >
                      Accept
                    </button>
                    <button
                      type="button"
                      disabled={friendBusy}
                      onClick={() => void handleFriendAction('decline')}
                      className="flex min-h-[42px] items-center gap-1.5 rounded-full bg-black/[0.06] dark:bg-white/[0.1] px-4 text-xs font-semibold text-[#3A3A3C] dark:text-[#E5E5EA] cursor-pointer"
                    >
                      Decline
                    </button>
                  </div>
                ) : sentPending ? (
                  <button
                    type="button"
                    disabled={friendBusy}
                    onClick={() => void handleFriendAction('cancel')}
                    className="flex min-h-[42px] items-center gap-1.5 rounded-full bg-black/[0.06] dark:bg-white/[0.1] px-4 text-xs font-semibold text-[#3A3A3C] dark:text-[#E5E5EA] cursor-pointer"
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                    Requested
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={friendBusy}
                    onClick={() => void handleFriendAction('send')}
                    className="flex min-h-[42px] items-center gap-1.5 rounded-full bg-black/[0.06] dark:bg-white/[0.1] px-4 text-xs font-semibold text-[#111113] dark:text-white cursor-pointer"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Add friend
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onOpenMessage(profile.uid)}
                  className="flex min-h-[42px] items-center gap-1.5 rounded-full bg-black/[0.06] dark:bg-white/[0.1] px-5 text-xs font-semibold text-[#111113] dark:text-white cursor-pointer"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Message
                </button>
              </>
            )}
          </div>

          {/* Dynamic Appearance & Notification controls on Own Profile */}
          {isOwn && (
            <div className="mx-auto mt-5 flex max-w-sm flex-col gap-3">
              <div className="grid grid-cols-3 rounded-2xl bg-black/[0.05] dark:bg-white/[0.08] p-1">
                {([
                  { id: 'light', label: 'Light', icon: Sun },
                  { id: 'dark', label: 'Dark', icon: Moon },
                  { id: 'system', label: 'Auto', icon: Monitor },
                ] as Array<{ id: ThemePreference; label: string; icon: typeof Sun }>).map((opt) => {
                  const Icon = opt.icon;
                  const active = preference === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setPreference(opt.id);
                      }}
                      className={`flex min-h-[34px] items-center justify-center gap-1.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                        active
                          ? 'bg-white text-[#111113] shadow-sm dark:bg-[#2C2C32] dark:text-white'
                          : 'text-[#6E6E73] dark:text-[#98989F]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {notifStatus !== 'unsupported' && (
                <button
                  type="button"
                  onClick={() => void handleEnableNotifications()}
                  className="flex min-h-[38px] items-center justify-center gap-2 rounded-2xl border border-black/8 dark:border-white/10 bg-black/[0.03] dark:bg-white/[0.05] px-4 text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6] cursor-pointer"
                >
                  <Bell className="h-3.5 w-3.5 text-[#7C3AED] dark:text-[#A78BFA]" />
                  {notifStatus === 'granted'
                    ? 'In-app push alerts enabled (open tab)'
                    : notifStatus === 'denied'
                      ? 'Notifications blocked in browser'
                      : 'Enable live notification alerts'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Photo Grid / Reels / Saved Segmented Tabs */}
      <div className="flex items-center justify-center">
        <div className="inline-flex rounded-2xl bg-black/[0.06] dark:bg-white/[0.08] p-1">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setContentTab('posts');
            }}
            className={`flex min-h-[36px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition-all cursor-pointer ${
              contentTab === 'posts'
                ? 'bg-white text-[#111113] shadow-sm dark:bg-[#2C2C32] dark:text-white'
                : 'text-[#6E6E73] dark:text-[#98989F]'
            }`}
          >
            <Grid3X3 className="h-3.5 w-3.5" />
            Posts
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              setContentTab('reels');
            }}
            className={`flex min-h-[36px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition-all cursor-pointer ${
              contentTab === 'reels'
                ? 'bg-white text-[#111113] shadow-sm dark:bg-[#2C2C32] dark:text-white'
                : 'text-[#6E6E73] dark:text-[#98989F]'
            }`}
          >
            <Film className="h-3.5 w-3.5" />
            Reels
          </button>
          {isOwn && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setContentTab('saved');
              }}
              className={`flex min-h-[36px] items-center gap-1.5 rounded-xl px-4 text-xs font-semibold transition-all cursor-pointer ${
                contentTab === 'saved'
                  ? 'bg-white text-[#111113] shadow-sm dark:bg-[#2C2C32] dark:text-white'
                  : 'text-[#6E6E73] dark:text-[#98989F]'
              }`}
            >
              <Bookmark className="h-3.5 w-3.5" />
              Saved
            </button>
          )}
        </div>
      </div>

      {/* 3-Column Photo Grid */}
      {displayed.length === 0 ? (
        <div className="rounded-[28px] ios-glass p-10 text-center text-sm text-[#6E6E73] dark:text-[#98989F]">
          {contentTab === 'reels'
            ? 'No reels yet.'
            : contentTab === 'saved'
              ? 'No bookmarked posts yet. Tap the bookmark icon on any post.'
              : 'No posts yet.'}
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
          {displayed.map((post) => {
            const isVideo = /\.(mp4|webm|mov|ogg)(\?|$)/i.test(post.mediaUrl);
            return (
              <button
                key={post.id}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onOpenComments(post);
                }}
                className="group relative aspect-square overflow-hidden rounded-[18px] bg-black/5 dark:bg-white/5 border border-black/6 dark:border-white/8 text-left cursor-pointer"
              >
                {post.mediaType === 'text' || !post.mediaUrl ? (
                  <div
                    className="flex h-full w-full items-center justify-center p-2.5 text-center"
                    style={{
                      background:
                        'linear-gradient(150deg, rgba(124,58,237,0.16), rgba(161,161,170,0.12))',
                    }}
                  >
                    <p className="line-clamp-3 text-[11px] font-semibold text-[#111113] dark:text-white">
                      {post.caption}
                    </p>
                  </div>
                ) : isVideo ? (
                  <video src={post.mediaUrl} muted playsInline className="h-full w-full object-cover" />
                ) : (
                  <ResolvedImage
                    src={post.mediaUrl}
                    alt={post.caption || 'Post'}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                )}
                {post.mediaType === 'reel' && (
                  <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md">
                    <Film className="h-3 w-3" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Edit Profile Sheet */}
      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 backdrop-blur-sm sm:items-center sm:p-6"
          onClick={() => setEditing(false)}
        >
          <motion.div
            initial={{ opacity: 0, y: 28 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-[32px] ios-glass p-6 sm:rounded-[32px]"
          >
            <div className="flex items-center justify-between pb-4 border-b border-black/8 dark:border-white/10">
              <h3 className="text-base font-semibold text-[#111113] dark:text-white">
                Edit profile
              </h3>
              <button
                type="button"
                onClick={() => setEditing(false)}
                aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-black/6 dark:bg-white/10 text-[#3A3A3C] dark:text-[#E5E5EA] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
              {/* Avatar */}
              <div className="flex items-center gap-4">
                <Avatar name={editName || 'M'} src={editAvatar} size="lg" accentTheme={editAccent} />
                <div className="flex-1 space-y-2">
                  <input
                    ref={avatarFileRef}
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => avatarFileRef.current?.click()}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-black/[0.06] dark:bg-white/[0.1] px-3.5 text-xs font-semibold text-[#111113] dark:text-white cursor-pointer"
                  >
                    {uploadingAvatar ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Camera className="h-3.5 w-3.5" />
                    )}
                    Upload avatar
                  </button>
                  <input
                    type="text"
                    inputMode="url"
                    value={editAvatar.startsWith('media://') ? '' : editAvatar}
                    onChange={(e) => setEditAvatar(e.target.value)}
                    placeholder={
                      editAvatar.startsWith('media://')
                        ? 'Uploaded photo ready (paste URL to replace)'
                        : 'Or paste photo URL'
                    }
                    maxLength={LIMITS.urlMax}
                    className="ios-input h-9 w-full rounded-xl px-3 text-xs placeholder-[#8E8E93] outline-none"
                  />
                </div>
              </div>

              {/* Cover Photo */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[#6E6E73] dark:text-[#98989F]">Cover photo</span>
                  <input
                    ref={coverFileRef}
                    type="file"
                    accept="image/*"
                    onChange={handleCoverUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingCover}
                    onClick={() => coverFileRef.current?.click()}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7C3AED] dark:text-[#A78BFA] cursor-pointer"
                  >
                    {uploadingCover ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Camera className="h-3 w-3" />
                    )}
                    Upload cover
                  </button>
                </div>
                <input
                  type="text"
                  inputMode="url"
                  value={editCover.startsWith('media://') ? '' : editCover}
                  onChange={(e) => setEditCover(e.target.value)}
                  placeholder={
                    editCover.startsWith('media://')
                      ? 'Uploaded cover ready (paste URL to replace)'
                      : 'Or paste cover photo URL'
                  }
                  maxLength={LIMITS.urlMax}
                  className="ios-input h-9 w-full rounded-xl px-3 text-xs placeholder-[#8E8E93] outline-none"
                />
              </div>

              <div>
                <label htmlFor="edit-name" className="mb-1 block text-xs text-[#6E6E73] dark:text-[#98989F]">
                  Name
                </label>
                <input
                  id="edit-name"
                  type="text"
                  maxLength={LIMITS.displayNameMax}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="ios-input h-11 w-full rounded-2xl px-4 text-sm outline-none"
                />
              </div>

              <div>
                <label htmlFor="edit-handle" className="mb-1 block text-xs text-[#6E6E73] dark:text-[#98989F]">
                  Username
                </label>
                <input
                  id="edit-handle"
                  type="text"
                  maxLength={LIMITS.usernameMax}
                  value={editUsername}
                  onChange={(e) =>
                    setEditUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''))
                  }
                  className="ios-input h-11 w-full rounded-2xl px-4 text-sm outline-none"
                />
              </div>

              <div>
                <label htmlFor="edit-website" className="mb-1 block text-xs text-[#6E6E73] dark:text-[#98989F]">
                  Website
                </label>
                <input
                  id="edit-website"
                  type="text"
                  inputMode="url"
                  maxLength={LIMITS.websiteMax}
                  value={editWebsite}
                  onChange={(e) => setEditWebsite(e.target.value)}
                  placeholder="https://yoursite.com"
                  className="ios-input h-11 w-full rounded-2xl px-4 text-sm outline-none"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-xs text-[#6E6E73] dark:text-[#98989F]">
                  <label htmlFor="edit-bio">Bio</label>
                  <span className="tabular-nums">
                    {editBio.length}/{LIMITS.bioMax}
                  </span>
                </div>
                <textarea
                  id="edit-bio"
                  rows={3}
                  maxLength={LIMITS.bioMax}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  className="ios-input w-full resize-none rounded-2xl p-3.5 text-sm outline-none"
                />
              </div>

              <div className="flex items-center justify-between rounded-2xl bg-black/[0.04] dark:bg-white/[0.06] px-4 py-3">
                <div>
                  <div className="text-xs font-semibold text-[#111113] dark:text-white">
                    Public profile
                  </div>
                  <div className="text-[11px] text-[#6E6E73] dark:text-[#98989F]">
                    Allow others to discover you in Explore
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={editIsPublic}
                  onClick={() => setEditIsPublic((v) => !v)}
                  className={`relative h-7 w-12 rounded-full transition-colors cursor-pointer ${
                    editIsPublic ? 'bg-[#7C3AED]' : 'bg-black/20 dark:bg-white/20'
                  }`}
                >
                  <span
                    className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${
                      editIsPublic ? 'left-6' : 'left-1'
                    }`}
                  />
                </button>
              </div>

              <div>
                <span className="mb-2 block text-xs text-[#6E6E73] dark:text-[#98989F]">Accent</span>
                <div className="grid grid-cols-4 gap-2">
                  {ACCENT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEditAccent(opt.id)}
                      className={`h-9 rounded-full text-xs font-semibold text-white border transition-all cursor-pointer ${
                        editAccent === opt.id
                          ? 'border-[#111113] dark:border-white scale-[1.03]'
                          : 'border-transparent opacity-80'
                      }`}
                      style={{ background: getAccentGradient(opt.id) }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {editError && (
                <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-200">
                  {editError}
                </div>
              )}

              <button
                type="submit"
                disabled={saving}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full accent-surface text-sm font-semibold text-white disabled:opacity-60 cursor-pointer"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Save
              </button>
            </form>
          </motion.div>
        </div>
      )}
    </motion.div>
  );
}
