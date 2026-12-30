import { useEffect, useState } from 'react';
import { useResolvedMediaUrl } from '../lib/mediaStore';
import { AccentTheme, getAccentGradient } from '../types/social';

interface AvatarProps {
  name: string;
  src?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  ring?: boolean;
  accentTheme?: AccentTheme;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'h-7 w-7 text-[11px]',
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-16 w-16 text-lg',
  xl: 'h-24 w-24 text-2xl',
};

export function Avatar({
  name,
  src,
  size = 'md',
  ring = false,
  accentTheme = 'violet',
  className = '',
}: AvatarProps) {
  const resolvedSrc = useResolvedMediaUrl(src);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [resolvedSrc]);

  const initials = (name || 'M')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  const inner = (
    <div
      className={`${SIZE_CLASSES[size]} relative flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold text-white select-none`}
      style={
        !resolvedSrc || imgError
          ? { background: getAccentGradient(accentTheme) }
          : { backgroundColor: '#E5E5EA' }
      }
    >
      {resolvedSrc && !imgError ? (
        <img
          src={resolvedSrc}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span>{initials || 'M'}</span>
      )}
    </div>
  );

  if (!ring) {
    return <div className={className}>{inner}</div>;
  }

  return (
    <div className={`inline-flex shrink-0 rounded-full p-[2.5px] story-ring ${className}`}>
      <div className="rounded-full bg-[#F5F5F7] dark:bg-[#000000] p-[2px]">{inner}</div>
    </div>
  );
}
