import { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Ban,
  Bookmark,
  Check,
  Flag,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Play,
  Share2,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { triggerHaptic } from '../lib/haptics';
import { formatCompactCount, formatRelativeTime, PostItem } from '../types/social';
import { Avatar } from './Avatar';
import { ResolvedImage } from './ResolvedImage';

interface PostCardProps {
  post: PostItem;
  currentUid: string;
  isLiked: boolean;
  isBookmarked?: boolean;
  isFollowingAuthor: boolean;
  onToggleLike: (post: PostItem) => void;
  onToggleBookmark?: (post: PostItem) => void;
  onOpenComments: (post: PostItem) => void;
  onToggleFollow: (authorId: string) => void;
  onOpenProfile: (uid: string) => void;
  onOpenTag?: (tag: string) => void;
  onMentionClick?: (username: string) => void;
  onReportPost?: (post: PostItem) => void;
  onBlockUser?: (uid: string) => void;
  onDeletePost: (post: PostItem) => void;
}

function RichCaption({
  text,
  onOpenTag,
  onMentionClick,
}: {
  text: string;
  onOpenTag?: (tag: string) => void;
  onMentionClick?: (username: string) => void;
}) {
  const parts = text.split(/(#[a-zA-Z0-9_]+|@[a-zA-Z0-9_.]+)/g);
  return (
    <>
      {parts.map((part, idx) => {
        if (part.startsWith('#') && part.length > 1) {
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onOpenTag?.(part.slice(1))}
              className="font-medium text-[#7C3AED] dark:text-[#A78BFA] hover:underline cursor-pointer"
            >
              {part}
            </button>
          );
        }
        if (part.startsWith('@') && part.length > 1) {
          return (
            <button
              key={idx}
              type="button"
              onClick={() => onMentionClick?.(part.slice(1).toLowerCase())}
              className="font-medium text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
            >
              {part}
            </button>
          );
        }
        return <span key={idx}>{part}</span>;
      })}
    </>
  );
}

export function PostCard({
  post,
  currentUid,
  isLiked,
  isBookmarked = false,
  isFollowingAuthor,
  onToggleLike,
  onToggleBookmark,
  onOpenComments,
  onToggleFollow,
  onOpenProfile,
  onOpenTag,
  onMentionClick,
  onReportPost,
  onBlockUser,
  onDeletePost,
}: PostCardProps) {
  const [mediaError, setMediaError] = useState(false);
  const [copied, setCopied] = useState(false);
  const [muted, setMuted] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showHeartBurst, setShowHeartBurst] = useState(false);

  const isOwner = post.authorId === currentUid;
  const isVideo =
    post.mediaType === 'video' ||
    (post.mediaType === 'reel' && /\.(mp4|webm|mov|ogg)(\?|$)/i.test(post.mediaUrl));

  function handleDoubleTapLike() {
    if (!isLiked) {
      triggerHaptic('medium');
      onToggleLike(post);
    } else {
      triggerHaptic('light');
    }
    setShowHeartBurst(true);
    window.setTimeout(() => setShowHeartBurst(false), 620);
  }

  function handleShare() {
    triggerHaptic('light');
    const shareText = `${post.authorName} on My Social: ${post.caption.slice(0, 100)}`;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(`${shareText}\n${window.location.href}`).then(() => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      });
    }
  }

  const aspectClass =
    post.aspectRatio === 'portrait'
      ? 'aspect-[4/5]'
      : post.aspectRatio === 'square'
        ? 'aspect-square'
        : 'aspect-[4/3]';

  return (
    <motion.article
      layout="position"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      className="overflow-hidden rounded-[28px] ios-glass"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-3 sm:px-5">
        <button
          type="button"
          onClick={() => onOpenProfile(post.authorId)}
          className="flex min-w-0 items-center gap-3 text-left cursor-pointer group"
        >
          <Avatar
            name={post.authorName}
            src={post.authorAvatar}
            size="sm"
            ring={post.mediaType === 'reel'}
          />
          <div className="min-w-0">
            <div className="truncate text-[15px] font-semibold text-[#111113] dark:text-[#F5F5F7] group-hover:text-[#7C3AED] dark:group-hover:text-[#A78BFA] transition-colors">
              {post.authorName}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-[#6E6E73] dark:text-[#98989F]">
              <span className="truncate">@{post.authorUsername}</span>
              <span aria-hidden="true">·</span>
              <span className="shrink-0 tabular-nums">{formatRelativeTime(post.createdAt)}</span>
              {post.moodTag && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenTag?.(post.moodTag);
                    }}
                    className="truncate text-[#7C3AED] dark:text-[#A78BFA] hover:underline cursor-pointer"
                  >
                    {post.moodTag}
                  </button>
                </>
              )}
            </div>
          </div>
        </button>

        <div className="relative flex shrink-0 items-center gap-1.5">
          {!isOwner && (
            <>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onToggleFollow(post.authorId);
                }}
                className={`min-h-[34px] rounded-full px-3.5 text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  isFollowingAuthor
                    ? 'bg-black/[0.06] dark:bg-white/[0.1] text-[#3A3A3C] dark:text-[#E5E5EA]'
                    : 'bg-[#111113] dark:bg-white text-white dark:text-[#000000]'
                }`}
              >
                {isFollowingAuthor ? 'Following' : 'Follow'}
              </button>
              <button
                type="button"
                onClick={() => setShowMenu((m) => !m)}
                aria-label="More options"
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#8E8E93] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>

              {showMenu && (
                <div className="absolute right-0 top-10 z-20 w-40 overflow-hidden rounded-2xl border border-black/10 dark:border-white/12 bg-white/95 dark:bg-[#1E1E24]/95 py-1 shadow-xl backdrop-blur-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setShowMenu(false);
                      onReportPost?.(post);
                    }}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium text-[#111113] dark:text-white hover:bg-black/5 dark:hover:bg-white/8 cursor-pointer"
                  >
                    <Flag className="h-3.5 w-3.5 text-amber-500" />
                    Report post
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMenu(false);
                      onBlockUser?.(post.authorId);
                    }}
                    className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    Block user
                  </button>
                </div>
              )}
            </>
          )}

          {isOwner && !confirmDelete && (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label="Delete post"
              className="flex h-9 w-9 items-center justify-center rounded-full text-[#8E8E93] hover:bg-rose-500/12 hover:text-rose-500 transition-colors cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}

          {isOwner && confirmDelete && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('medium');
                  setConfirmDelete(false);
                  onDeletePost(post);
                }}
                className="min-h-[32px] rounded-full bg-rose-500/15 px-3 text-xs font-semibold text-rose-600 dark:text-rose-300 cursor-pointer"
              >
                Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="min-h-[32px] rounded-full bg-black/6 dark:bg-white/10 px-3 text-xs font-medium text-[#3A3A3C] dark:text-[#D1D1D6] cursor-pointer"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Media or Text Card */}
      {post.mediaType === 'text' ? (
        <div
          onDoubleClick={handleDoubleTapLike}
          className="relative mx-4 mb-2 overflow-hidden rounded-[22px] p-6 sm:p-8 select-none"
          style={{
            background:
              'linear-gradient(145deg, rgba(124, 58, 237, 0.14) 0%, rgba(161, 161, 170, 0.1) 100%)',
          }}
        >
          <p className="font-display text-xl font-semibold leading-snug tracking-tight text-[#111113] dark:text-white sm:text-2xl whitespace-pre-wrap break-words">
            <RichCaption
              text={post.caption}
              onOpenTag={onOpenTag}
              onMentionClick={onMentionClick}
            />
          </p>
        </div>
      ) : (
        <div
          onDoubleClick={handleDoubleTapLike}
          className={`relative mx-3 mb-2 overflow-hidden rounded-[22px] bg-[#E5E5EA] dark:bg-[#141418] sm:mx-4 ${aspectClass}`}
        >
          {post.mediaUrl && !mediaError ? (
            isVideo ? (
              <>
                <video
                  src={post.mediaUrl}
                  muted={muted}
                  loop
                  playsInline
                  controls
                  className="h-full w-full object-cover"
                  onError={() => setMediaError(true)}
                />
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  aria-label={muted ? 'Unmute video' : 'Mute video'}
                  className="absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-md cursor-pointer"
                >
                  {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                </button>
              </>
            ) : (
              <ResolvedImage
                src={post.mediaUrl}
                alt={post.caption || `Post by ${post.authorName}`}
                onError={() => setMediaError(true)}
                className="h-full w-full object-cover transition-transform duration-700 hover:scale-[1.015]"
              />
            )
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center p-6 text-center bg-black/5 dark:bg-white/5">
              <Play className="h-8 w-8 text-[#7C3AED] dark:text-[#A78BFA]" />
              <span className="mt-2 text-xs text-[#6E6E73] dark:text-[#98989F]">
                Media preview unavailable
              </span>
            </div>
          )}

          {showHeartBurst && (
            <motion.div
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1.15, opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ type: 'spring', stiffness: 420, damping: 20 }}
              className="pointer-events-none absolute inset-0 flex items-center justify-center"
            >
              <Heart className="h-20 w-20 fill-white text-white drop-shadow-[0_10px_28px_rgba(0,0,0,0.4)]" />
            </motion.div>
          )}
        </div>
      )}

      {/* Action bar */}
      <div className="flex items-center justify-between gap-2 px-3 pt-1 sm:px-4">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onToggleLike(post);
            }}
            className={`group flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-sm font-medium transition-all active:scale-92 cursor-pointer ${
              isLiked
                ? 'text-[#7C3AED] dark:text-[#A78BFA]'
                : 'text-[#3A3A3C] dark:text-[#C7C7CC] hover:bg-black/5 dark:hover:bg-white/8'
            }`}
          >
            <Heart
              className={`h-[21px] w-[21px] transition-transform duration-200 group-hover:scale-110 ${
                isLiked ? 'fill-[#7C3AED] dark:fill-[#A78BFA]' : ''
              }`}
            />
            <span className="tabular-nums">{formatCompactCount(post.likesCount)}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onOpenComments(post);
            }}
            className="flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-sm font-medium text-[#3A3A3C] dark:text-[#C7C7CC] hover:bg-black/5 dark:hover:bg-white/8 transition-all active:scale-92 cursor-pointer"
          >
            <MessageCircle className="h-[21px] w-[21px]" />
            <span className="tabular-nums">{formatCompactCount(post.commentsCount)}</span>
          </button>

          <button
            type="button"
            onClick={handleShare}
            aria-label="Share post"
            className="flex min-h-[44px] items-center gap-1.5 rounded-full px-3 text-xs font-medium text-[#6E6E73] dark:text-[#98989F] hover:bg-black/5 dark:hover:bg-white/8 transition-all cursor-pointer"
          >
            {copied ? (
              <Check className="h-4 w-4 text-[#7C3AED] dark:text-[#A78BFA]" />
            ) : (
              <Share2 className="h-[19px] w-[19px]" />
            )}
          </button>
        </div>

        {onToggleBookmark && (
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onToggleBookmark(post);
            }}
            aria-label={isBookmarked ? 'Remove bookmark' : 'Save post'}
            className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors cursor-pointer ${
              isBookmarked
                ? 'text-[#7C3AED] dark:text-[#A78BFA]'
                : 'text-[#6E6E73] dark:text-[#98989F] hover:bg-black/5 dark:hover:bg-white/8'
            }`}
          >
            <Bookmark className={`h-[20px] w-[20px] ${isBookmarked ? 'fill-current' : ''}`} />
          </button>
        )}
      </div>

      {/* Caption below media */}
      {post.caption && post.mediaType !== 'text' && (
        <p className="px-4 pb-4 pt-0.5 text-[15px] leading-relaxed text-[#1C1C1E] dark:text-[#E5E5EA] sm:px-5 whitespace-pre-wrap break-words">
          <button
            type="button"
            onClick={() => onOpenProfile(post.authorId)}
            className="mr-1.5 font-semibold text-[#111113] dark:text-white cursor-pointer"
          >
            {post.authorName}
          </button>
          <RichCaption
            text={post.caption}
            onOpenTag={onOpenTag}
            onMentionClick={onMentionClick}
          />
        </p>
      )}
      {post.mediaType === 'text' && <div className="h-2" />}
    </motion.article>
  );
}
