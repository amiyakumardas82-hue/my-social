import { useState } from 'react';
import { Film, Heart, MessageCircle, Plus, Share2, Volume2, VolumeX } from 'lucide-react';
import { triggerHaptic } from '../lib/haptics';
import { formatCompactCount, PostItem } from '../types/social';
import { Avatar } from './Avatar';
import { ResolvedImage } from './ResolvedImage';

interface ReelsFeedProps {
  reels: PostItem[];
  currentUid: string;
  likedPostIds: Set<string>;
  followingIds: Set<string>;
  onToggleLike: (post: PostItem) => void;
  onOpenComments: (post: PostItem) => void;
  onToggleFollow: (uid: string) => void;
  onOpenProfile: (uid: string) => void;
  onCreateReel: () => void;
}

export function ReelsFeed({
  reels,
  currentUid,
  likedPostIds,
  followingIds,
  onToggleLike,
  onOpenComments,
  onToggleFollow,
  onOpenProfile,
  onCreateReel,
}: ReelsFeedProps) {
  const [muted, setMuted] = useState(true);

  if (reels.length === 0) {
    return (
      <div className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center rounded-[32px] ios-glass p-8 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-2xl accent-surface text-white shadow-md">
          <Film className="h-6 w-6" />
        </div>
        <h2 className="mt-5 text-xl font-bold text-[#111113] dark:text-white">No reels yet</h2>
        <p className="mt-2 text-sm text-[#6E6E73] dark:text-[#98989F]">
          Share your first full-screen vertical video or photo reel.
        </p>
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onCreateReel();
          }}
          className="mt-6 flex min-h-[46px] items-center gap-2 rounded-full bg-[#111113] dark:bg-white px-6 text-sm font-semibold text-white dark:text-black cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Create reel
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[430px] space-y-6 pb-4 snap-y snap-mandatory">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-2xl font-bold tracking-tight text-[#111113] dark:text-white">Reels</h2>
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            onCreateReel();
          }}
          className="flex min-h-[38px] items-center gap-1.5 rounded-full ios-glass px-4 text-xs font-semibold text-[#111113] dark:text-white cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          New reel
        </button>
      </div>

      {reels.map((reel) => {
        const isVideo = /\.(mp4|webm|mov|ogg)(\?|$)/i.test(reel.mediaUrl);
        const liked = likedPostIds.has(reel.id);
        const following = followingIds.has(reel.authorId);
        const isOwner = reel.authorId === currentUid;

        return (
          <article
            key={reel.id}
            onDoubleClick={() => {
              triggerHaptic('medium');
              if (!liked) onToggleLike(reel);
            }}
            className="relative aspect-[9/15.5] w-full snap-center overflow-hidden rounded-[34px] bg-[#0A0A0D] shadow-[0_24px_64px_rgba(0,0,0,0.28)] dark:border dark:border-white/12"
          >
            {isVideo ? (
              <video
                src={reel.mediaUrl}
                muted={muted}
                loop
                autoPlay
                playsInline
                className="h-full w-full object-cover"
              />
            ) : (
              <ResolvedImage
                src={reel.mediaUrl}
                alt={reel.caption || 'Reel'}
                className="h-full w-full object-cover animate-slow-pan"
              />
            )}

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/82 via-black/5 to-black/28"
            />

            {isVideo && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setMuted((m) => !m);
                }}
                aria-label={muted ? 'Unmute reel' : 'Mute reel'}
                className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/18 text-white backdrop-blur-xl cursor-pointer"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
            )}

            {/* Floating translucent action controls */}
            <div className="absolute bottom-24 right-3.5 z-10 flex flex-col items-center gap-3.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onToggleLike(reel);
                }}
                className="flex flex-col items-center gap-1 text-white cursor-pointer"
              >
                <span
                  className={`flex h-12 w-12 items-center justify-center rounded-full backdrop-blur-xl border border-white/15 transition-transform active:scale-90 ${
                    liked ? 'bg-[#7C3AED]/70 text-white' : 'bg-white/16 text-white'
                  }`}
                >
                  <Heart className={`h-6 w-6 ${liked ? 'fill-white' : ''}`} />
                </span>
                <span className="text-xs font-semibold tabular-nums drop-shadow">
                  {formatCompactCount(reel.likesCount)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  onOpenComments(reel);
                }}
                className="flex flex-col items-center gap-1 text-white cursor-pointer"
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/16 border border-white/15 backdrop-blur-xl transition-transform active:scale-90">
                  <MessageCircle className="h-6 w-6" />
                </span>
                <span className="text-xs font-semibold tabular-nums drop-shadow">
                  {formatCompactCount(reel.commentsCount)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  if (navigator.clipboard?.writeText) {
                    void navigator.clipboard.writeText(
                      `${reel.authorName}: ${reel.caption}\n${window.location.href}`,
                    );
                  }
                }}
                aria-label="Share reel"
                className="flex h-12 w-12 items-center justify-center rounded-full bg-white/16 border border-white/15 text-white backdrop-blur-xl transition-transform active:scale-90 cursor-pointer"
              >
                <Share2 className="h-5 w-5" />
              </button>
            </div>

            <div className="absolute inset-x-0 bottom-0 z-10 p-5 pr-20">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onOpenProfile(reel.authorId)}
                  className="flex items-center gap-2.5 cursor-pointer"
                >
                  <Avatar name={reel.authorName} src={reel.authorAvatar} size="sm" />
                  <span className="text-sm font-semibold text-white drop-shadow">
                    {reel.authorName}
                  </span>
                </button>
                {!isOwner && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      onToggleFollow(reel.authorId);
                    }}
                    className={`rounded-full px-3.5 py-1 text-xs font-semibold backdrop-blur-md cursor-pointer ${
                      following
                        ? 'bg-white/20 text-white'
                        : 'bg-white text-black'
                    }`}
                  >
                    {following ? 'Following' : 'Follow'}
                  </button>
                )}
              </div>
              {reel.caption && (
                <p className="mt-2.5 line-clamp-3 text-sm leading-relaxed text-white/92 drop-shadow">
                  {reel.caption}
                </p>
              )}
              {reel.moodTag && (
                <p className="mt-1.5 text-xs font-medium text-white/75">{reel.moodTag}</p>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
