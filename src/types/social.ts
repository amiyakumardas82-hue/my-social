import { Timestamp } from 'firebase/firestore';

export type AccentTheme = 'violet' | 'electric' | 'indigo' | 'aurora';
export type PostMediaType = 'text' | 'image' | 'video' | 'reel';
export type PostAspectRatio = 'square' | 'landscape' | 'portrait';
export type StoryBgVariant = 'violet' | 'electric' | 'obsidian' | 'aurora';
export type MusicStickerStyle = 'pill' | 'card' | 'minimal' | 'lyrics';
export type NotificationType =
  | 'like'
  | 'comment'
  | 'reply'
  | 'follow'
  | 'message'
  | 'friend_request'
  | 'story_reaction'
  | 'call';
export type AppTab =
  | 'home'
  | 'explore'
  | 'community'
  | 'create'
  | 'reels'
  | 'profile'
  | 'notifications'
  | 'messages'
  | 'admin';

export const ADMIN_EMAIL = 'amiyakumardas82@gmail.com';

export interface UserProfile {
  uid: string;
  username: string;
  displayName: string;
  bio: string;
  avatarUrl: string;
  coverUrl?: string;
  website?: string;
  accentTheme: AccentTheme;
  isPublic: boolean;
  followersCount: number;
  followingCount: number;
  postsCount: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
  lastActiveAt?: Timestamp | null;
  isSuspended?: boolean;
}

export interface PostItem {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorAvatar: string;
  caption: string;
  mediaType: PostMediaType;
  mediaUrl: string;
  moodTag: string;
  aspectRatio: PostAspectRatio;
  visibility: 'public';
  likesCount: number;
  commentsCount: number;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
  groupId?: string;
}

export interface CommentItem {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorAvatar: string;
  text: string;
  createdAt: Timestamp | null;
  parentCommentId?: string;
  replyToName?: string;
}

export interface StoryMusic {
  trackId: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  artworkUrl: string;
  previewUrl: string;
  externalUrl: string;
  clipStartSec: number;
  clipDurationSec: number;
  volume: number;
  stickerStyle: MusicStickerStyle;
  lyricLine: string;
  stickerY: number;
}

export interface StoryItem {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorAvatar: string;
  mediaUrl: string;
  mediaType: 'image' | 'video' | 'text';
  caption: string;
  bgVariant: StoryBgVariant;
  visibility: 'public';
  createdAt: Timestamp | null;
  expiresAt: Timestamp | null;
  music?: StoryMusic;
}

export interface StoryViewItem {
  id: string;
  viewerId: string;
  viewerName: string;
  viewerAvatar: string;
  viewedAt: Timestamp | null;
}

export type StoryReactionEmoji = '❤️' | '🔥' | '😂' | '😮' | '👏';

export interface StoryReactionItem {
  id: string;
  actorId: string;
  actorName: string;
  emoji: StoryReactionEmoji;
  updatedAt: Timestamp | null;
}

export interface NotificationItem {
  id: string;
  recipientId: string;
  actorId: string;
  actorName: string;
  actorAvatar: string;
  type: NotificationType;
  postId: string;
  message: string;
  read: boolean;
  createdAt: Timestamp | null;
}

export interface ConversationItem {
  id: string;
  participantIds: string[];
  lastMessageText: string;
  lastSenderId: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
  isGroup?: boolean;
  title?: string;
  adminIds?: string[];
  readBy?: Record<string, Timestamp | null>;
}

export type MessageMediaType = 'text' | 'image' | 'video' | 'audio';

export interface MessageItem {
  id: string;
  conversationId: string;
  senderId: string;
  senderName?: string;
  text: string;
  mediaType?: MessageMediaType;
  mediaUrl?: string;
  reactions?: Record<string, string>;
  createdAt: Timestamp | null;
}

export interface FriendRequestItem {
  id: string;
  fromId: string;
  toId: string;
  participantIds: string[];
  status: 'pending' | 'accepted' | 'declined';
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface GroupItem {
  id: string;
  name: string;
  description: string;
  category: string;
  privacy: 'public' | 'private';
  creatorId: string;
  memberIds: string[];
  memberCount: number;
  coverUrl?: string;
  createdAt: Timestamp | null;
}

export interface PageItem {
  id: string;
  name: string;
  category: string;
  bio: string;
  website: string;
  creatorId: string;
  followerIds: string[];
  followerCount: number;
  createdAt: Timestamp | null;
}

export interface EventItem {
  id: string;
  title: string;
  description: string;
  location: string;
  eventDate: string;
  creatorId: string;
  creatorName: string;
  goingIds: string[];
  interestedIds: string[];
  createdAt: Timestamp | null;
}

export interface PollItem {
  id: string;
  question: string;
  options: string[];
  votes: Record<string, number>;
  creatorId: string;
  creatorName: string;
  createdAt: Timestamp | null;
}

export interface MarketplaceItem {
  id: string;
  title: string;
  price: number;
  currency: 'USD' | 'INR' | 'EUR' | 'GBP';
  category: string;
  condition: 'New' | 'Like New' | 'Good' | 'Used';
  location: string;
  description: string;
  imageUrl: string;
  sellerId: string;
  sellerName: string;
  status: 'available' | 'sold';
  createdAt: Timestamp | null;
}

export type ReportReason = 'Spam' | 'Harassment' | 'Nudity' | 'Misinformation' | 'Scam' | 'Other';
export type ReportTargetType = 'post' | 'user' | 'story' | 'listing';

export interface ReportItem {
  id: string;
  reporterId: string;
  targetType: ReportTargetType;
  targetId: string;
  targetAuthorId: string;
  reason: ReportReason;
  details: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: Timestamp | null;
}

export interface CallSession {
  id: string;
  callerId: string;
  calleeId: string;
  participantIds: string[];
  mode: 'audio' | 'video';
  status: 'ringing' | 'accepted' | 'declined' | 'ended';
  offer?: { type: RTCSdpType; sdp?: string };
  answer?: { type: RTCSdpType; sdp?: string };
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export const BRAND_ASSETS = {
  brandMark: '/src/assets/images/mysocial_brand_mark_1798610167861.jpg',
  authBackdrop: '/src/assets/images/auth_hero_backdrop_1798610168881.jpg',
  reelNeonCity: '/src/assets/images/reel_cover_neon_city_1798610169904.jpg',
  reelStudioAudio: '/src/assets/images/reel_cover_studio_audio_1798610169169.jpg',
  postArchitecture: '/src/assets/images/post_cover_architecture_1798610169774.jpg',
  storyHorizon: '/src/assets/images/story_cover_horizon_1798610170530.jpg',
} as const;

export const LIMITS = {
  usernameMin: 2,
  usernameMax: 30,
  displayNameMax: 50,
  bioMax: 180,
  websiteMax: 300,
  urlMax: 2000,
  captionMax: 1200,
  moodTagMax: 32,
  commentMax: 500,
  storyCaptionMax: 220,
  lyricLineMax: 200,
  notificationMsgMax: 180,
  messageMax: 1000,
} as const;

export function formatRelativeTime(timestamp: Timestamp | null | undefined): string {
  if (!timestamp) return 'Just now';
  const diffMs = Date.now() - timestamp.toMillis();
  if (diffMs < 45_000) return 'Just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d`;
  const date = timestamp.toDate();
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function isUserOnline(lastActiveAt: Timestamp | null | undefined): boolean {
  if (!lastActiveAt) return false;
  return Date.now() - lastActiveAt.toMillis() < 3 * 60 * 1000;
}

export function formatCompactCount(count: number): string {
  if (count < 1000) return String(Math.max(0, count));
  if (count < 1_000_000) return `${(count / 1000).toFixed(count < 10_000 ? 1 : 0).replace(/\.0$/, '')}k`;
  return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}m`;
}

export function sanitizeUsername(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '')
    .replace(/\.{2,}/g, '.')
    .slice(0, LIMITS.usernameMax);
  return cleaned.length >= LIMITS.usernameMin ? cleaned : `member_${Math.floor(Math.random() * 900 + 100)}`;
}

export function getAccentGradient(theme: AccentTheme): string {
  switch (theme) {
    case 'electric':
      return 'linear-gradient(135deg, #0EA5E9 0%, #2563EB 60%, #4F46E5 100%)';
    case 'indigo':
      return 'linear-gradient(135deg, #4F46E5 0%, #6366F1 55%, #38BDF8 100%)';
    case 'aurora':
      return 'linear-gradient(135deg, #7C3AED 0%, #3B82F6 50%, #22D3EE 100%)';
    case 'violet':
    default:
      return 'linear-gradient(135deg, #7C3AED 0%, #6D28D9 52%, #38BDF8 100%)';
  }
}

export function getConversationId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('_');
}
