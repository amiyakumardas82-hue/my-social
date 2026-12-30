import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  Music2,
  Pause,
  Play,
  Plus,
  Send,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { collection, limit, onSnapshot, query } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { recordStoryView, sendStoryReaction } from '../lib/communityApi';
import { triggerHaptic } from '../lib/haptics';
import { deleteStory, sendDirectMessage } from '../lib/socialApi';
import {
  formatRelativeTime,
  StoryBgVariant,
  StoryItem,
  StoryMusic,
  StoryReactionEmoji,
  StoryViewItem,
  UserProfile,
} from '../types/social';
import { Avatar } from './Avatar';
import { MusicSticker } from './MusicSticker';
import { ResolvedImage } from './ResolvedImage';

const REACTION_EMOJIS: StoryReactionEmoji[] = ['❤️', '🔥', '😂', '😮', '👏'];

interface StoriesBarProps {
  currentUser: UserProfile;
  stories: StoryItem[];
  onAddStory: () => void;
  onOpenProfile: (uid: string) => void;
}

const STORY_BG_STYLES: Record<StoryBgVariant, string> = {
  violet: 'linear-gradient(155deg, #6D28D9 0%, #1E1B4B 100%)',
  electric: 'linear-gradient(155deg, #3B82F6 0%, #1E293B 100%)',
  aurora: 'linear-gradient(155deg, #7C3AED 0%, #3F3F46 100%)',
  obsidian: 'linear-gradient(155deg, #27272A 0%, #09090B 100%)',
};

export function StoriesBar({
  currentUser,
  stories,
  onAddStory,
  onOpenProfile,
}: StoriesBarProps) {
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [viewerVolume, setViewerVolume] = useState<number>(0.85);
  const [showVolumePopover, setShowVolumePopover] = useState(false);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [discoverMusic, setDiscoverMusic] = useState<StoryMusic | null>(null);

  const [showViewers, setShowViewers] = useState(false);
  const [storyViews, setStoryViews] = useState<StoryViewItem[]>([]);
  const [replyText, setReplyText] = useState('');
  const [replySending, setReplySending] = useState(false);
  const [replyFocused, setReplyFocused] = useState(false);
  const [reactionToast, setReactionToast] = useState<string>('');
  const recordedViewsRef = useRef<Set<string>>(new Set());

  const [viewedStoryIds, setViewedStoryIds] = useState<Set<string>>(() => {
    try {
      const raw = window.localStorage.getItem(`mysocial_viewed_stories_${currentUser.uid}`);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? new Set(parsed.filter((id): id is string => typeof id === 'string')) : new Set();
    } catch {
      return new Set();
    }
  });

  const markStoryViewed = (storyId: string) => {
    setViewedStoryIds((prev) => {
      if (prev.has(storyId)) return prev;
      const next = new Set(prev);
      next.add(storyId);
      try {
        window.localStorage.setItem(
          `mysocial_viewed_stories_${currentUser.uid}`,
          JSON.stringify(Array.from(next).slice(-120)),
        );
      } catch {
        // ignore quota errors
      }
      return next;
    });
  };

  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Enforce 24-hour expiration client-side; keep order stable by recency so opening a story never jumps
  const nowMs = Date.now();
  const activeStories = stories
    .filter((s) => !s.expiresAt || s.expiresAt.toMillis() > nowMs)
    .sort((a, b) => (b.createdAt?.toMillis() ?? Date.now()) - (a.createdAt?.toMillis() ?? Date.now()));
  const activeStory =
    viewerIndex !== null && viewerIndex < activeStories.length ? activeStories[viewerIndex] : null;
  const activeMusic = activeStory?.music ?? null;
  const isOwnStory = activeStory?.authorId === currentUser.uid;

  const isPaused =
    paused || Boolean(discoverMusic) || showVolumePopover || showViewers || replyFocused;

  // Story duration matches attached song segment (15-30s) or 5s for silent stories
  const durationSec = activeMusic ? activeMusic.clipDurationSec : 5;

  // Initialize default volume & reset interaction sheets when switching stories
  useEffect(() => {
    if (activeMusic) {
      setViewerVolume(activeMusic.volume);
    }
    setShowVolumePopover(false);
    setShowViewers(false);
    setReplyText('');
    setReplyFocused(false);
    setReactionToast('');
  }, [activeStory?.id]);

  // Record story view locally (for grey ring) and in Firestore once per session
  useEffect(() => {
    if (!activeStory) return;
    markStoryViewed(activeStory.id);
    if (activeStory.authorId === currentUser.uid) return;
    if (recordedViewsRef.current.has(activeStory.id)) return;
    recordedViewsRef.current.add(activeStory.id);
    void recordStoryView(activeStory.id, currentUser);
  }, [activeStory?.id, activeStory?.authorId, currentUser]);

  // Listen to viewers list when viewing own story
  useEffect(() => {
    if (!activeStory || activeStory.authorId !== currentUser.uid) {
      setStoryViews([]);
      return;
    }
    const q = query(collection(db, 'stories', activeStory.id, 'views'), limit(60));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<StoryViewItem, 'id'>) }))
          .sort((a, b) => (b.viewedAt?.toMillis() ?? Date.now()) - (a.viewedAt?.toMillis() ?? Date.now()));
        setStoryViews(list);
      },
      () => {
        setStoryViews([]);
      },
    );
    return unsub;
  }, [activeStory?.id, activeStory?.authorId, currentUser.uid]);

  // Cleanup audio on unmount or closing viewer
  useEffect(() => {
    if (activeStory) return;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
    }
    setAudioPlaying(false);
    setAutoplayBlocked(false);
    setDiscoverMusic(null);
    setShowVolumePopover(false);
    setShowViewers(false);
    setReplyText('');
    setReplyFocused(false);
  }, [activeStory]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
    };
  }, []);

  // Story progress timer
  useEffect(() => {
    if (viewerIndex === null || !activeStory || isPaused) return;
    const stepMs = 100;
    const stepPct = (stepMs / (durationSec * 1000)) * 100;

    const interval = window.setInterval(() => {
      setProgress((prev) => {
        if (prev + stepPct >= 100) {
          if (viewerIndex < activeStories.length - 1) {
            setViewerIndex(viewerIndex + 1);
            return 0;
          }
          setViewerIndex(null);
          return 0;
        }
        return prev + stepPct;
      });
    }, stepMs);
    return () => window.clearInterval(interval);
  }, [viewerIndex, activeStory?.id, isPaused, durationSec, activeStories.length]);

  // Reset progress whenever switching stories
  useEffect(() => {
    setProgress(0);
  }, [activeStory?.id]);

  // Sync <audio> playback with active story music segment
  useEffect(() => {
    if (!activeStory || !activeMusic?.previewUrl) {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
      setAudioPlaying(false);
      setAutoplayBlocked(false);
      return;
    }

    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.crossOrigin = 'anonymous';
    }
    const el = audioRef.current;

    const handleTimeUpdate = () => {
      if (el.currentTime >= activeMusic.clipStartSec + activeMusic.clipDurationSec) {
        el.currentTime = activeMusic.clipStartSec;
      }
    };
    const handleEnded = () => {
      el.currentTime = activeMusic.clipStartSec;
      if (!isPaused && !muted) {
        void el.play().catch(() => {});
      }
    };

    el.addEventListener('timeupdate', handleTimeUpdate);
    el.addEventListener('ended', handleEnded);

    if (el.src !== activeMusic.previewUrl) {
      el.src = activeMusic.previewUrl;
      el.load();
      el.currentTime = activeMusic.clipStartSec;
    }
    el.muted = muted;
    el.volume = Math.min(1, Math.max(0, viewerVolume));

    if (discoverMusic) {
      // Allow preview play inside discovery sheet without auto-pausing
    } else if (paused || showVolumePopover) {
      el.pause();
      setAudioPlaying(false);
    } else {
      const playNow = () => {
        if (el.currentTime < activeMusic.clipStartSec || el.currentTime >= activeMusic.clipStartSec + activeMusic.clipDurationSec) {
          try {
            el.currentTime = activeMusic.clipStartSec;
          } catch {
            // ignore before metadata ready
          }
        }
        void el
          .play()
          .then(() => {
            setAudioPlaying(true);
            setAutoplayBlocked(false);
          })
          .catch(() => {
            setAudioPlaying(false);
            setAutoplayBlocked(true);
          });
      };

      if (el.readyState >= 1) {
        playNow();
      } else {
        el.addEventListener('loadedmetadata', playNow, { once: true });
        void el
          .play()
          .then(() => {
            setAudioPlaying(true);
            setAutoplayBlocked(false);
          })
          .catch(() => {
            setAudioPlaying(false);
            setAutoplayBlocked(true);
          });
      }
    }

    return () => {
      el.removeEventListener('timeupdate', handleTimeUpdate);
      el.removeEventListener('ended', handleEnded);
    };
  }, [activeStory?.id, activeMusic?.previewUrl, activeMusic?.clipStartSec, activeMusic?.clipDurationSec, muted, viewerVolume, paused, showVolumePopover, discoverMusic]);

  function handleToggleManualPlay() {
    const el = audioRef.current;
    if (!el || !activeMusic?.previewUrl) return;
    triggerHaptic('light');
    if (el.paused) {
      el.muted = false;
      setMuted(false);
      el.volume = viewerVolume;
      if (el.currentTime < activeMusic.clipStartSec || el.currentTime >= activeMusic.clipStartSec + activeMusic.clipDurationSec) {
        el.currentTime = activeMusic.clipStartSec;
      }
      void el
        .play()
        .then(() => {
          setAudioPlaying(true);
          setAutoplayBlocked(false);
        })
        .catch(() => {});
    } else {
      el.pause();
      setAudioPlaying(false);
    }
  }

  async function handleSendReaction(emoji: StoryReactionEmoji) {
    if (!activeStory || isOwnStory) return;
    triggerHaptic('light');
    setReactionToast(`Reacted ${emoji}`);
    window.setTimeout(() => setReactionToast(''), 1800);
    try {
      await sendStoryReaction(activeStory.id, activeStory.authorId, currentUser, emoji);
    } catch {
      setReactionToast('Could not send reaction');
    }
  }

  async function handleSendReply() {
    const trimmed = replyText.trim();
    if (!activeStory || isOwnStory || !trimmed || replySending) return;
    triggerHaptic('light');
    setReplySending(true);
    try {
      await sendDirectMessage(
        currentUser,
        activeStory.authorId,
        `Replied to your story: ${trimmed}`,
      );
      setReplyText('');
      setReplyFocused(false);
      setReactionToast('Reply sent');
      window.setTimeout(() => setReactionToast(''), 1800);
    } catch {
      setReactionToast('Could not send reply');
    } finally {
      setReplySending(false);
    }
  }

  return (
    <>
      <section
        aria-label="Stories"
        className="rounded-[26px] ios-glass px-3 py-3.5 sm:px-4"
      >
        <div className="no-scrollbar flex items-center gap-3.5 overflow-x-auto scroll-smooth snap-x snap-mandatory py-0.5 px-0.5">
          {/* Your Story circular avatar with purple plus (+) button */}
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onAddStory();
            }}
            className="group flex w-[70px] shrink-0 snap-start flex-col items-center gap-1.5 cursor-pointer"
          >
            <div className="relative">
              <div className="rounded-full p-[2.5px] bg-black/10 dark:bg-white/15 transition-transform group-active:scale-95">
                <div className="rounded-full bg-white dark:bg-[#18181C] p-[2px]">
                  <Avatar
                    name={currentUser.displayName}
                    src={currentUser.avatarUrl}
                    size="lg"
                    accentTheme={currentUser.accentTheme}
                  />
                </div>
              </div>
              <span className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#7C3AED] text-white border-2 border-white dark:border-[#18181C] shadow-sm">
                <Plus className="h-3.5 w-3.5 stroke-[2.8]" />
              </span>
            </div>
            <span className="w-full truncate text-center text-[11px] font-medium text-[#1C1C1E] dark:text-[#E5E5EA]">
              Your Story
            </span>
          </button>

          {/* Friends' Stories: colorful gradient ring if unseen, grey ring if viewed */}
          {activeStories.map((story, idx) => {
            const isViewed = viewedStoryIds.has(story.id);
            return (
              <button
                key={story.id}
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setViewerIndex(idx);
                }}
                className="group flex w-[70px] shrink-0 snap-start flex-col items-center gap-1.5 cursor-pointer"
              >
                <div className="relative">
                  <div
                    className={`rounded-full p-[2.5px] transition-all group-hover:scale-[1.03] group-active:scale-95 ${
                      isViewed ? 'story-ring-viewed' : 'story-ring'
                    }`}
                  >
                    <div className="rounded-full bg-white dark:bg-[#18181C] p-[2px]">
                      <Avatar
                        name={story.authorName}
                        src={story.authorAvatar}
                        size="lg"
                      />
                    </div>
                  </div>
                  {story.music && (
                    <span
                      aria-label="Contains music"
                      title={`Music: ${story.music.title}`}
                      className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#7C3AED] text-white border-2 border-white dark:border-[#18181C] shadow-xs"
                    >
                      <Music2 className="h-2.5 w-2.5" />
                    </span>
                  )}
                </div>
                <span
                  className={`w-full truncate text-center text-[11px] ${
                    isViewed
                      ? 'font-normal text-[#8E8E93] dark:text-[#8E8E93]'
                      : 'font-medium text-[#1C1C1E] dark:text-[#F5F5F7]'
                  }`}
                >
                  {story.authorUsername || story.authorName.split(' ')[0]}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Fullscreen interactive Story Viewer */}
      {activeStory && viewerIndex !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/92 backdrop-blur-md p-0 sm:p-6"
          onClick={() => setViewerIndex(null)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => {
              e.stopPropagation();
              if (showVolumePopover) setShowVolumePopover(false);
            }}
            onPointerDown={() => {
              if (!discoverMusic && !showVolumePopover) setPaused(true);
            }}
            onPointerUp={() => setPaused(false)}
            onPointerLeave={() => setPaused(false)}
            className="relative flex h-dvh w-full max-w-md flex-col justify-between overflow-hidden bg-[#0A0A0D] sm:h-[84vh] sm:rounded-[34px] sm:border sm:border-white/15"
            style={!activeStory.mediaUrl ? { background: STORY_BG_STYLES[activeStory.bgVariant] } : undefined}
          >
            {activeStory.mediaUrl && (
              activeStory.mediaType === 'video' ? (
                <video
                  src={activeStory.mediaUrl}
                  autoPlay
                  playsInline
                  muted={Boolean(activeMusic) || muted}
                  loop
                  className="absolute inset-0 h-full w-full object-cover"
                />
              ) : (
                <ResolvedImage
                  src={activeStory.mediaUrl}
                  alt={activeStory.caption || 'Story'}
                  className="absolute inset-0 h-full w-full object-cover"
                />
              )
            )}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/65 via-transparent to-black/75"
            />

            {/* Header */}
            <div className="relative z-20 p-4 space-y-3">
              <div className="flex gap-1">
                {activeStories.map((s, idx) => (
                  <div key={s.id} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/30">
                    <div
                      className="h-full bg-white transition-all duration-100"
                      style={{
                        width:
                          idx < viewerIndex
                            ? '100%'
                            : idx === viewerIndex
                              ? `${progress}%`
                              : '0%',
                      }}
                    />
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setViewerIndex(null);
                    onOpenProfile(activeStory.authorId);
                  }}
                  className="flex min-w-0 items-center gap-2.5 text-left cursor-pointer"
                >
                  <Avatar name={activeStory.authorName} src={activeStory.authorAvatar} size="sm" />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-white">
                      {activeStory.authorName}
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-white/75 tabular-nums">
                      <span>{formatRelativeTime(activeStory.createdAt)}</span>
                      {activeMusic && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate flex items-center gap-1">
                            <Music2 className="h-3 w-3 shrink-0" />
                            <span className="truncate">{activeMusic.title}</span>
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </button>

                <div className="relative flex shrink-0 items-center gap-1">
                  {activeMusic && (
                    <>
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          triggerHaptic('light');
                          setShowVolumePopover((v) => !v);
                        }}
                        aria-label={muted ? 'Unmute story music' : 'Music volume'}
                        className="flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white hover:bg-black/65 cursor-pointer"
                      >
                        {muted || viewerVolume === 0 ? (
                          <VolumeX className="h-4 w-4" />
                        ) : (
                          <Volume2 className="h-4 w-4" />
                        )}
                      </button>

                      {showVolumePopover && (
                        <div
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => e.stopPropagation()}
                          className="absolute right-0 top-11 z-30 flex w-44 flex-col gap-2 rounded-2xl border border-white/15 bg-black/80 p-3 backdrop-blur-xl"
                        >
                          <div className="flex items-center justify-between text-[11px] font-medium text-white/85">
                            <button
                              type="button"
                              onClick={() => setMuted((m) => !m)}
                              className="cursor-pointer hover:text-white"
                            >
                              {muted ? 'Unmute' : 'Mute'}
                            </button>
                            <span className="font-mono tabular-nums">
                              {muted ? '0%' : `${Math.round(viewerVolume * 100)}%`}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.05}
                            value={muted ? 0 : viewerVolume}
                            onChange={(e) => {
                              const next = Number(e.target.value);
                              setViewerVolume(next);
                              if (next > 0 && muted) setMuted(false);
                            }}
                            aria-label="Story music volume"
                            className="w-full accent-[#A78BFA] cursor-pointer"
                          />
                        </div>
                      )}
                    </>
                  )}

                  {activeStory.authorId === currentUser.uid && (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        const id = activeStory.id;
                        setViewerIndex(null);
                        void deleteStory(id);
                      }}
                      aria-label="Delete story"
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white/90 hover:bg-rose-500/35 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setViewerIndex(null);
                    }}
                    aria-label="Close story"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white hover:bg-black/65 cursor-pointer"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
              </div>

              {autoplayBlocked && activeMusic && (
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleManualPlay();
                  }}
                  className="mx-auto flex items-center gap-1.5 rounded-full border border-white/25 bg-black/65 px-3.5 py-1.5 text-xs font-semibold text-white backdrop-blur-md cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>Tap to play music</span>
                </button>
              )}
            </div>

            {/* Interactive floating Music Sticker */}
            {activeMusic && (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="pointer-events-auto absolute inset-x-0 z-20 flex justify-center px-4 -translate-y-1/2"
                style={{ top: `${activeMusic.stickerY}%` }}
              >
                <MusicSticker
                  music={activeMusic}
                  playing={audioPlaying && !muted}
                  onClick={() => {
                    triggerHaptic('light');
                    setDiscoverMusic(activeMusic);
                  }}
                />
              </div>
            )}

            {!activeStory.mediaUrl && activeStory.caption && (
              <div className="relative z-10 px-8 text-center">
                <p className="font-display text-2xl font-bold leading-snug text-white">
                  {activeStory.caption}
                </p>
              </div>
            )}

            {/* Footer: Caption, Prev/Next, Viewers (author), Reactions + Reply (viewer) */}
            <div className="relative z-20 space-y-3 p-4 sm:p-5">
              {reactionToast && (
                <div className="mx-auto w-fit rounded-full bg-black/65 px-3.5 py-1 text-xs font-medium text-white backdrop-blur-md">
                  {reactionToast}
                </div>
              )}

              <div className="flex items-end justify-between gap-4">
                {activeStory.mediaUrl && activeStory.caption ? (
                  <p className="text-sm leading-relaxed text-white/95 drop-shadow">
                    {activeStory.caption}
                  </p>
                ) : (
                  <span />
                )}

                <div className="flex shrink-0 items-center gap-2">
                  {viewerIndex > 0 && (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setViewerIndex(viewerIndex - 1);
                      }}
                      aria-label="Previous story"
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white hover:bg-black/70 cursor-pointer"
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </button>
                  )}
                  {viewerIndex < activeStories.length - 1 && (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setViewerIndex(viewerIndex + 1);
                      }}
                      aria-label="Next story"
                      className="flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white hover:bg-black/70 cursor-pointer"
                    >
                      <ChevronRight className="h-5 w-5" />
                    </button>
                  )}
                </div>
              </div>

              {isOwnStory ? (
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    triggerHaptic('light');
                    setShowViewers(true);
                  }}
                  className="inline-flex min-h-[38px] items-center gap-2 rounded-full bg-black/50 px-4 text-xs font-semibold text-white backdrop-blur-md hover:bg-black/70 cursor-pointer"
                >
                  <Eye className="h-4 w-4" />
                  <span className="tabular-nums">
                    {storyViews.length} {storyViews.length === 1 ? 'viewer' : 'viewers'}
                  </span>
                </button>
              ) : (
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => e.stopPropagation()}
                  className="space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    {REACTION_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => void handleSendReaction(emoji)}
                        aria-label={`React ${emoji}`}
                        className="flex h-10 flex-1 items-center justify-center rounded-full bg-black/45 text-lg backdrop-blur-md transition-transform hover:scale-110 active:scale-95 cursor-pointer"
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={replyText}
                      onFocus={() => setReplyFocused(true)}
                      onBlur={() => setReplyFocused(false)}
                      onChange={(e) => setReplyText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleSendReply();
                        }
                      }}
                      placeholder={`Reply to ${activeStory.authorName.split(' ')[0]}...`}
                      maxLength={240}
                      className="h-10 flex-1 rounded-full border border-white/25 bg-black/45 px-4 text-xs text-white placeholder-white/60 backdrop-blur-md outline-none focus:border-white/55"
                    />
                    <button
                      type="button"
                      disabled={!replyText.trim() || replySending}
                      onClick={() => void handleSendReply()}
                      aria-label="Send story reply"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full accent-surface text-white disabled:opacity-40 cursor-pointer"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Author Viewers List Sheet */}
            <AnimatePresence>
              {showViewers && isOwnStory && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowViewers(false);
                  }}
                  className="absolute inset-0 z-30 flex items-end bg-black/55 backdrop-blur-sm"
                >
                  <motion.div
                    initial={{ y: 40, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: 36, opacity: 0 }}
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    onClick={(e) => e.stopPropagation()}
                    className="max-h-[65%] w-full overflow-y-auto rounded-t-[30px] border-t border-white/15 bg-[#15151B]/95 p-5 text-white backdrop-blur-xl space-y-4"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-semibold tabular-nums">
                        Viewers ({storyViews.length})
                      </h4>
                      <button
                        type="button"
                        onClick={() => setShowViewers(false)}
                        aria-label="Close viewers"
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    {storyViews.length === 0 ? (
                      <p className="py-6 text-center text-xs text-white/60">No views yet.</p>
                    ) : (
                      <div className="divide-y divide-white/10">
                        {storyViews.map((viewer) => (
                          <button
                            key={viewer.id}
                            type="button"
                            onClick={() => {
                              setShowViewers(false);
                              setViewerIndex(null);
                              onOpenProfile(viewer.viewerId);
                            }}
                            className="flex w-full items-center gap-3 py-2.5 text-left cursor-pointer"
                          >
                            <Avatar
                              name={viewer.viewerName}
                              src={viewer.viewerAvatar}
                              size="sm"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-sm font-medium text-white">
                                {viewer.viewerName}
                              </div>
                              <div className="text-[11px] text-white/55 tabular-nums">
                                {formatRelativeTime(viewer.viewedAt)}
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Tap-to-Discover Song Bottom Sheet */}
            <AnimatePresence>
              {discoverMusic && (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setDiscoverMusic(null);
                  }}
                  className="absolute inset-0 z-30 flex items-end bg-black/55 backdrop-blur-sm"
                >
                  <motion.div
                    initial={{ y: 40, opacity: 0 }}
                    animate={{ y: 0, opacity: 1 }}
                    exit={{ y: 36, opacity: 0 }}
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    onClick={(e) => e.stopPropagation()}
                    className="w-full rounded-t-[30px] border-t border-white/15 bg-[#15151B]/95 p-5 text-white backdrop-blur-xl space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3.5">
                        {discoverMusic.artworkUrl ? (
                          <img
                            src={discoverMusic.artworkUrl}
                            alt={discoverMusic.album || discoverMusic.title}
                            referrerPolicy="no-referrer"
                            className="h-16 w-16 shrink-0 rounded-2xl object-cover border border-white/15 shadow-lg"
                          />
                        ) : (
                          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white/10">
                            <Music2 className="h-7 w-7 text-[#C4B5FD]" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <h4 className="truncate text-lg font-bold leading-tight text-white">
                            {discoverMusic.title}
                          </h4>
                          <p className="truncate text-sm text-white/80">{discoverMusic.artist}</p>
                          <p className="mt-0.5 truncate text-xs text-white/55">
                            {[discoverMusic.album, discoverMusic.genre].filter(Boolean).join(' · ')}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDiscoverMusic(null)}
                        aria-label="Close song details"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/85 cursor-pointer"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between rounded-2xl bg-white/8 px-4 py-2.5 text-xs text-white/80">
                      <span>Selected clip</span>
                      <span className="font-mono font-semibold text-white tabular-nums">
                        {discoverMusic.clipStartSec}s –{' '}
                        {discoverMusic.clipStartSec + discoverMusic.clipDurationSec}s (
                        {discoverMusic.clipDurationSec}s)
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleToggleManualPlay}
                        className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-full bg-white/15 text-sm font-semibold text-white hover:bg-white/22 cursor-pointer"
                      >
                        {audioPlaying && !muted ? (
                          <>
                            <Pause className="h-4 w-4 fill-current" />
                            <span>Pause preview</span>
                          </>
                        ) : (
                          <>
                            <Play className="h-4 w-4 fill-current" />
                            <span>Play preview</span>
                          </>
                        )}
                      </button>

                      {discoverMusic.externalUrl && (
                        <a
                          href={discoverMusic.externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-full accent-surface text-sm font-semibold text-white cursor-pointer"
                        >
                          <span>Apple Music</span>
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      )}
                    </div>

                    <p className="text-center text-[10px] text-white/45">
                      Official 30s licensed preview via Apple iTunes Search API
                    </p>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </div>
      )}
    </>
  );
}
