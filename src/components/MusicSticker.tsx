import { Music2 } from 'lucide-react';
import { StoryMusic } from '../types/social';

interface MusicStickerProps {
  music: StoryMusic;
  playing?: boolean;
  onClick?: () => void;
  interactive?: boolean;
  className?: string;
}

function EqualizerBars({ playing }: { playing: boolean }) {
  return (
    <span className="flex h-3.5 items-end gap-[2px] shrink-0" aria-hidden="true">
      {[0.55, 1, 0.72].map((base, idx) => (
        <span
          key={idx}
          className={`w-[2.5px] rounded-full bg-[#A78BFA] transition-all ${
            playing ? 'animate-pulse' : 'opacity-60'
          }`}
          style={{
            height: `${Math.round(base * 100)}%`,
            animationDelay: `${idx * 160}ms`,
            animationDuration: '820ms',
          }}
        />
      ))}
    </span>
  );
}

export function MusicSticker({
  music,
  playing = false,
  onClick,
  interactive = true,
  className = '',
}: MusicStickerProps) {
  const Tag = interactive && onClick ? 'button' : 'div';
  const sharedProps =
    interactive && onClick
      ? {
          type: 'button' as const,
          onClick: (e: React.MouseEvent) => {
            e.stopPropagation();
            onClick();
          },
        }
      : {};

  if (music.stickerStyle === 'card') {
    return (
      <Tag
        {...sharedProps}
        className={`flex max-w-[270px] items-center gap-3 rounded-2xl border border-white/25 bg-black/55 p-2.5 pr-4 text-left text-white shadow-[0_14px_38px_rgba(0,0,0,0.38)] backdrop-blur-xl ${
          interactive && onClick ? 'cursor-pointer transition-transform active:scale-96' : ''
        } ${className}`}
      >
        {music.artworkUrl ? (
          <img
            src={music.artworkUrl}
            alt={music.album || music.title}
            referrerPolicy="no-referrer"
            className="h-12 w-12 shrink-0 rounded-xl object-cover border border-white/15"
          />
        ) : (
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/15">
            <Music2 className="h-5 w-5 text-white" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold leading-tight text-white">
            {music.title}
          </div>
          <div className="truncate text-xs text-white/80">{music.artist}</div>
          {music.genre && (
            <div className="mt-0.5 truncate text-[10px] font-medium text-[#C4B5FD]">
              {music.genre}
            </div>
          )}
        </div>
        <EqualizerBars playing={playing} />
      </Tag>
    );
  }

  if (music.stickerStyle === 'minimal') {
    return (
      <Tag
        {...sharedProps}
        className={`flex max-w-[280px] flex-col items-center gap-0.5 text-center text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.65)] ${
          interactive && onClick ? 'cursor-pointer transition-transform active:scale-96' : ''
        } ${className}`}
      >
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#E9D5FF]">
          <EqualizerBars playing={playing} />
          <span>Now playing</span>
        </div>
        <div className="w-full truncate font-display text-lg font-bold tracking-tight">
          {music.title}
        </div>
        <div className="w-full truncate text-xs font-medium text-white/85">{music.artist}</div>
      </Tag>
    );
  }

  if (music.stickerStyle === 'lyrics') {
    return (
      <Tag
        {...sharedProps}
        className={`flex max-w-[290px] flex-col gap-2 rounded-3xl border border-white/20 bg-black/55 px-5 py-4 text-left text-white shadow-[0_14px_38px_rgba(0,0,0,0.38)] backdrop-blur-xl ${
          interactive && onClick ? 'cursor-pointer transition-transform active:scale-96' : ''
        } ${className}`}
      >
        {music.lyricLine && (
          <p className="font-display text-base font-semibold leading-snug tracking-tight text-white">
            “{music.lyricLine}”
          </p>
        )}
        <div className="flex items-center gap-2.5">
          {music.artworkUrl ? (
            <img
              src={music.artworkUrl}
              alt={music.title}
              referrerPolicy="no-referrer"
              className="h-7 w-7 shrink-0 rounded-lg object-cover"
            />
          ) : (
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/15">
              <Music2 className="h-3.5 w-3.5" />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold text-white">{music.title}</div>
            <div className="truncate text-[11px] text-white/75">{music.artist}</div>
          </div>
          <EqualizerBars playing={playing} />
        </div>
      </Tag>
    );
  }

  // Default: sleek iOS translucent pill
  return (
    <Tag
      {...sharedProps}
      className={`inline-flex max-w-[280px] items-center gap-2.5 rounded-full border border-white/25 bg-black/55 py-1.5 pl-1.5 pr-3.5 text-left text-white shadow-[0_10px_30px_rgba(0,0,0,0.35)] backdrop-blur-xl ${
        interactive && onClick ? 'cursor-pointer transition-transform active:scale-96' : ''
      } ${className}`}
    >
      {music.artworkUrl ? (
        <img
          src={music.artworkUrl}
          alt={music.title}
          referrerPolicy="no-referrer"
          className="h-8 w-8 shrink-0 rounded-full object-cover border border-white/20"
        />
      ) : (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15">
          <Music2 className="h-4 w-4 text-white" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate text-xs font-semibold leading-tight text-white">
          {music.title}
        </div>
        <div className="truncate text-[11px] leading-tight text-white/78">{music.artist}</div>
      </div>
      <EqualizerBars playing={playing} />
    </Tag>
  );
}
