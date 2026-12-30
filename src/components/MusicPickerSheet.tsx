import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Check,
  ChevronLeft,
  Loader2,
  Music2,
  Pause,
  Play,
  Search,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { triggerHaptic } from '../lib/haptics';
import { MUSIC_GENRES, MusicTrack, searchLicensedMusic } from '../lib/musicApi';
import { LIMITS, MusicStickerStyle, StoryMusic } from '../types/social';
import { MusicSticker } from './MusicSticker';

interface MusicPickerSheetProps {
  initialMusic: StoryMusic | null;
  onApply: (music: StoryMusic) => void;
  onRemove?: () => void;
  onClose: () => void;
}

const STICKER_STYLES: Array<{ id: MusicStickerStyle; label: string }> = [
  { id: 'pill', label: 'Pill' },
  { id: 'card', label: 'Card' },
  { id: 'minimal', label: 'Minimal' },
  { id: 'lyrics', label: 'Lyrics' },
];

const DURATION_OPTIONS = [15, 20, 25, 30] as const;

export function MusicPickerSheet({
  initialMusic,
  onApply,
  onRemove,
  onClose,
}: MusicPickerSheetProps) {
  const [step, setStep] = useState<'browse' | 'trim'>(initialMusic ? 'trim' : 'browse');
  const [queryText, setQueryText] = useState('');
  const [selectedGenre, setSelectedGenre] = useState<string>('All');
  const [results, setResults] = useState<MusicTrack[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState('');

  // Currently playing track preview in browse OR trim step
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
  const [audioError, setAudioError] = useState('');

  // Selected track customization state
  const [selectedTrack, setSelectedTrack] = useState<MusicTrack | null>(
    initialMusic
      ? {
          trackId: initialMusic.trackId,
          title: initialMusic.title,
          artist: initialMusic.artist,
          album: initialMusic.album,
          genre: initialMusic.genre,
          artworkUrl: initialMusic.artworkUrl,
          previewUrl: initialMusic.previewUrl,
          externalUrl: initialMusic.externalUrl,
        }
      : null,
  );
  const [clipStartSec, setClipStartSec] = useState<number>(initialMusic?.clipStartSec ?? 0);
  const [clipDurationSec, setClipDurationSec] = useState<number>(
    initialMusic?.clipDurationSec ?? 15,
  );
  const [volume, setVolume] = useState<number>(initialMusic?.volume ?? 0.85);
  const [stickerStyle, setStickerStyle] = useState<MusicStickerStyle>(
    initialMusic?.stickerStyle ?? 'pill',
  );
  const [lyricLine, setLyricLine] = useState<string>(initialMusic?.lyricLine ?? '');
  const [stickerY, setStickerY] = useState<number>(initialMusic?.stickerY ?? 70);
  const [playheadSec, setPlayheadSec] = useState<number>(initialMusic?.clipStartSec ?? 0);

  const stopAudio = () => {
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.currentTime = 0;
    }
    setPlayingTrackId(null);
  };

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = '';
      }
    };
  }, []);

  // Debounced real search against Apple iTunes Search API
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setSearchError('');
      void searchLicensedMusic(queryText, selectedGenre, controller.signal)
        .then((tracks) => {
          setResults(tracks);
        })
        .catch((err) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setSearchError(
            err instanceof Error
              ? err.message
              : 'Unable to load songs right now. Please check your connection.',
          );
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, queryText.trim() ? 320 : 80);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [queryText, selectedGenre]);

  // Keep audio volume in sync
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume]);

  // Enforce selected 15–30s loop window when previewing in trim step
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    const handleTimeUpdate = () => {
      setPlayheadSec(el.currentTime);
      if (step === 'trim' && el.currentTime >= clipStartSec + clipDurationSec) {
        el.currentTime = clipStartSec;
      }
    };
    const handleEnded = () => {
      if (step === 'trim') {
        el.currentTime = clipStartSec;
        void el.play().catch(() => {});
      } else {
        setPlayingTrackId(null);
      }
    };

    el.addEventListener('timeupdate', handleTimeUpdate);
    el.addEventListener('ended', handleEnded);
    return () => {
      el.removeEventListener('timeupdate', handleTimeUpdate);
      el.removeEventListener('ended', handleEnded);
    };
  }, [step, clipStartSec, clipDurationSec]);

  function togglePreview(track: MusicTrack, startAt = 0) {
    triggerHaptic('light');
    setAudioError('');
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.crossOrigin = 'anonymous';
    }
    const el = audioRef.current;

    if (playingTrackId === track.trackId && !el.paused) {
      el.pause();
      setPlayingTrackId(null);
      return;
    }

    if (el.src !== track.previewUrl) {
      el.src = track.previewUrl;
      el.load();
    }
    el.volume = volume;

    const startPlayback = () => {
      try {
        el.currentTime = Math.max(0, Math.min(29, startAt));
      } catch {
        // Ignore seek before metadata ready
      }
      void el
        .play()
        .then(() => {
          setPlayingTrackId(track.trackId);
        })
        .catch(() => {
          setPlayingTrackId(null);
          setAudioError('Preview playback was blocked by the browser. Tap play again.');
        });
    };

    if (el.readyState >= 1) {
      startPlayback();
    } else {
      el.addEventListener('loadedmetadata', startPlayback, { once: true });
      void el.play().then(() => setPlayingTrackId(track.trackId)).catch(() => {});
    }
  }

  function handleSelectTrack(track: MusicTrack) {
    triggerHaptic('light');
    setSelectedTrack(track);
    setClipStartSec(0);
    setClipDurationSec(15);
    setPlayheadSec(0);
    setStep('trim');
    togglePreview(track, 0);
  }

  function handleDurationChange(nextDuration: number) {
    triggerHaptic('light');
    const maxStart = Math.max(0, 30 - nextDuration);
    const nextStart = Math.min(clipStartSec, maxStart);
    setClipDurationSec(nextDuration);
    setClipStartSec(nextStart);
    if (audioRef.current && playingTrackId === selectedTrack?.trackId) {
      audioRef.current.currentTime = nextStart;
    }
  }

  function handleStartChange(nextStart: number) {
    const maxStart = Math.max(0, 30 - clipDurationSec);
    const clamped = Math.min(maxStart, Math.max(0, nextStart));
    setClipStartSec(clamped);
    setPlayheadSec(clamped);
    if (audioRef.current && selectedTrack && playingTrackId === selectedTrack.trackId) {
      audioRef.current.currentTime = clamped;
    }
  }

  function handleApply() {
    if (!selectedTrack) return;
    triggerHaptic('success');
    stopAudio();
    onApply({
      ...selectedTrack,
      clipStartSec,
      clipDurationSec,
      volume: Number(volume.toFixed(2)),
      stickerStyle,
      lyricLine: lyricLine.trim().slice(0, LIMITS.lyricLineMax),
      stickerY: Number(stickerY.toFixed(1)),
    });
  }

  const maxStartSec = Math.max(0, 30 - clipDurationSec);
  const previewMusicObj: StoryMusic | null = selectedTrack
    ? {
        ...selectedTrack,
        clipStartSec,
        clipDurationSec,
        volume,
        stickerStyle,
        lyricLine: lyricLine.trim(),
        stickerY,
      }
    : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-5"
      onClick={() => {
        stopAudio();
        onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, y: 28, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 24, scale: 0.98 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-[32px] ios-glass sm:rounded-[32px]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-black/8 dark:border-white/10 px-5 py-4">
          <div className="flex items-center gap-2">
            {step === 'trim' && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setStep('browse');
                }}
                aria-label="Back to search"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/6 dark:bg-white/10 text-[#111113] dark:text-white cursor-pointer"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            )}
            <div>
              <h3 className="text-base font-semibold text-[#111113] dark:text-white">
                {step === 'browse' ? 'Add music' : 'Customize music sticker'}
              </h3>
              <p className="text-[11px] text-[#6E6E73] dark:text-[#98989F]">
                Licensed 30s previews via Apple iTunes Search
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              stopAudio();
              onClose();
            }}
            aria-label="Close music picker"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-black/6 dark:bg-white/10 text-[#3A3A3C] dark:text-[#E5E5EA] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        {step === 'browse' ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="space-y-3 px-5 pt-4 pb-3">
              {/* Search bar */}
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8E93]" />
                <input
                  type="search"
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                  placeholder="Search songs, artists, or genres"
                  className="ios-input h-11 w-full rounded-2xl pl-10 pr-9 text-sm placeholder-[#8E8E93] outline-none"
                />
                {queryText && (
                  <button
                    type="button"
                    onClick={() => setQueryText('')}
                    aria-label="Clear song search"
                    className="absolute right-2.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-[#8E8E93] cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Genre filter pills */}
              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {MUSIC_GENRES.map((genre) => {
                  const active = selectedGenre === genre;
                  return (
                    <button
                      key={genre}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setSelectedGenre(genre);
                      }}
                      className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#111113] text-white dark:bg-white dark:text-black'
                          : 'bg-black/[0.06] text-[#3A3A3C] dark:bg-white/[0.08] dark:text-[#D1D1D6]'
                      }`}
                    >
                      {genre}
                    </button>
                  );
                })}
              </div>
            </div>

            {audioError && (
              <div className="mx-5 mb-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                {audioError}
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
              {loading ? (
                <div className="flex items-center justify-center gap-2 py-12 text-sm text-[#6E6E73] dark:text-[#98989F]">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Searching music catalog...</span>
                </div>
              ) : searchError ? (
                <div className="rounded-2xl border border-rose-500/25 bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-200">
                  {searchError}
                </div>
              ) : results.length === 0 ? (
                <div className="py-12 text-center text-sm text-[#6E6E73] dark:text-[#98989F]">
                  No licensed previews found. Try another title, artist, or genre.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {results.map((track) => {
                    const isPlaying = playingTrackId === track.trackId;
                    const isSelected = selectedTrack?.trackId === track.trackId;
                    return (
                      <div
                        key={track.trackId}
                        className={`flex items-center gap-3 rounded-2xl p-2.5 transition-colors ${
                          isSelected
                            ? 'bg-[#7C3AED]/12 border border-[#7C3AED]/30'
                            : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06] border border-transparent'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectTrack(track)}
                          className="flex min-w-0 flex-1 items-center gap-3 text-left cursor-pointer"
                        >
                          {track.artworkUrl ? (
                            <img
                              src={track.artworkUrl}
                              alt={track.album || track.title}
                              referrerPolicy="no-referrer"
                              className="h-12 w-12 shrink-0 rounded-xl object-cover border border-black/8 dark:border-white/10"
                            />
                          ) : (
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-black/8 dark:bg-white/10">
                              <Music2 className="h-5 w-5 text-[#7C3AED]" />
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-semibold text-[#111113] dark:text-white">
                              {track.title}
                            </div>
                            <div className="truncate text-xs text-[#6E6E73] dark:text-[#98989F]">
                              {track.artist}
                              {track.genre ? ` · ${track.genre}` : ''}
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => togglePreview(track, 0)}
                          aria-label={isPlaying ? `Pause ${track.title}` : `Preview ${track.title}`}
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer ${
                            isPlaying
                              ? 'accent-surface text-white'
                              : 'bg-black/[0.06] text-[#111113] dark:bg-white/[0.1] dark:text-white'
                          }`}
                        >
                          {isPlaying ? (
                            <Pause className="h-4 w-4 fill-current" />
                          ) : (
                            <Play className="h-4 w-4 fill-current ml-0.5" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          selectedTrack &&
          previewMusicObj && (
            <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 space-y-5">
              {/* Live Sticker Preview Stage */}
              <div
                className="relative flex h-44 items-center justify-center overflow-hidden rounded-3xl px-4"
                style={{
                  background:
                    'linear-gradient(155deg, #3B0764 0%, #1E1B4B 55%, #0F172A 100%)',
                }}
              >
                <MusicSticker
                  music={previewMusicObj}
                  playing={playingTrackId === selectedTrack.trackId}
                  interactive={false}
                />
                <button
                  type="button"
                  onClick={() => togglePreview(selectedTrack, clipStartSec)}
                  aria-label={playingTrackId === selectedTrack.trackId ? 'Pause preview' : 'Play preview'}
                  className="absolute bottom-3 right-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/20 text-white backdrop-blur-md cursor-pointer"
                >
                  {playingTrackId === selectedTrack.trackId ? (
                    <Pause className="h-4 w-4 fill-current" />
                  ) : (
                    <Play className="h-4 w-4 fill-current ml-0.5" />
                  )}
                </button>
              </div>

              {audioError && (
                <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
                  {audioError}
                </div>
              )}

              {/* Segment Duration Selector (15-30s) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[#6E6E73] dark:text-[#98989F]">
                  <span>Clip length</span>
                  <span className="font-mono font-medium text-[#111113] dark:text-white tabular-nums">
                    {clipStartSec}s – {clipStartSec + clipDurationSec}s ({clipDurationSec}s)
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5 rounded-2xl bg-black/[0.06] dark:bg-white/[0.08] p-1">
                  {DURATION_OPTIONS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => handleDurationChange(sec)}
                      className={`min-h-[34px] rounded-xl text-xs font-semibold tabular-nums transition-all cursor-pointer ${
                        clipDurationSec === sec
                          ? 'bg-white text-[#111113] shadow-sm dark:bg-[#2C2C32] dark:text-white'
                          : 'text-[#6E6E73] dark:text-[#98989F]'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>

              {/* Start-Time Segment Scrubber */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-[#6E6E73] dark:text-[#98989F]">
                  <span>Segment start</span>
                  <span className="font-mono tabular-nums">0s – {maxStartSec}s max</span>
                </div>
                <div className="relative flex items-center gap-1 h-9 rounded-2xl bg-black/[0.05] dark:bg-white/[0.07] px-3 overflow-hidden">
                  {Array.from({ length: 30 }).map((_, idx) => {
                    const inside = idx >= clipStartSec && idx < clipStartSec + clipDurationSec;
                    const active = Math.floor(playheadSec) === idx && playingTrackId === selectedTrack.trackId;
                    const heightPct = 30 + ((idx * 19 + 11) % 60);
                    return (
                      <div
                        key={idx}
                        className={`flex-1 rounded-full transition-colors ${
                          active
                            ? 'bg-[#7C3AED] dark:bg-[#C4B5FD]'
                            : inside
                              ? 'bg-[#7C3AED]/55 dark:bg-[#A78BFA]/70'
                              : 'bg-black/15 dark:bg-white/15'
                        }`}
                        style={{ height: `${heightPct}%` }}
                      />
                    );
                  })}
                </div>
                <input
                  type="range"
                  min={0}
                  max={maxStartSec}
                  step={1}
                  disabled={maxStartSec === 0}
                  value={clipStartSec}
                  onChange={(e) => handleStartChange(Number(e.target.value))}
                  aria-label="Clip start second"
                  className="w-full accent-[#7C3AED] disabled:opacity-40 cursor-pointer"
                />
              </div>

              {/* Volume Slider */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-[#6E6E73] dark:text-[#98989F]">
                  <span className="flex items-center gap-1.5">
                    {volume === 0 ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                    Music volume
                  </span>
                  <span className="font-mono tabular-nums">{Math.round(volume * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={volume}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  aria-label="Music volume"
                  className="w-full accent-[#7C3AED] cursor-pointer"
                />
              </div>

              {/* Sticker Style Selector */}
              <div className="space-y-2">
                <span className="block text-xs text-[#6E6E73] dark:text-[#98989F]">
                  Sticker style
                </span>
                <div className="grid grid-cols-4 gap-1.5 rounded-2xl bg-black/[0.06] dark:bg-white/[0.08] p-1">
                  {STICKER_STYLES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setStickerStyle(st.id);
                      }}
                      className={`min-h-[34px] rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                        stickerStyle === st.id
                          ? 'bg-white text-[#111113] shadow-sm dark:bg-[#2C2C32] dark:text-white'
                          : 'text-[#6E6E73] dark:text-[#98989F]'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Vertical Sticker Placement */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs text-[#6E6E73] dark:text-[#98989F]">
                  <span>Sticker position</span>
                  <span className="tabular-nums">
                    {stickerY < 35 ? 'Top' : stickerY > 62 ? 'Bottom' : 'Center'}
                  </span>
                </div>
                <input
                  type="range"
                  min={18}
                  max={76}
                  step={1}
                  value={stickerY}
                  onChange={(e) => setStickerY(Number(e.target.value))}
                  aria-label="Sticker vertical position"
                  className="w-full accent-[#7C3AED] cursor-pointer"
                />
              </div>

              {/* Optional Licensed / Original Lyrics Snippet */}
              {stickerStyle === 'lyrics' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-[#6E6E73] dark:text-[#98989F]">
                    <label htmlFor="story-lyric-line">Lyric or quote line</label>
                    <span className="tabular-nums">
                      {lyricLine.length}/{LIMITS.lyricLineMax}
                    </span>
                  </div>
                  <textarea
                    id="story-lyric-line"
                    rows={2}
                    maxLength={LIMITS.lyricLineMax}
                    value={lyricLine}
                    onChange={(e) => setLyricLine(e.target.value)}
                    placeholder="Add licensed lyrics you have permission to share..."
                    className="ios-input w-full resize-none rounded-2xl p-3 text-xs leading-relaxed placeholder-[#8E8E93] outline-none"
                  />
                  <p className="text-[11px] leading-relaxed text-[#6E6E73] dark:text-[#98989F]">
                    Automatic synced lyrics require a licensed provider (e.g. Musixmatch or LyricFind). Enter only lyrics you own or have permission to display.
                  </p>
                </div>
              )}

              {/* Actions */}
              <div className="flex items-center gap-2.5 pt-1 pb-2">
                {initialMusic && onRemove && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      stopAudio();
                      onRemove();
                    }}
                    className="flex min-h-[46px] items-center justify-center gap-1.5 rounded-full bg-rose-500/12 px-4 text-xs font-semibold text-rose-600 dark:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                    Remove
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleApply}
                  className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-full accent-surface text-sm font-semibold text-white shadow-md cursor-pointer"
                >
                  <Check className="h-4 w-4" />
                  Apply music
                </button>
              </div>
            </div>
          )
        )}
      </motion.div>
    </div>
  );
}
