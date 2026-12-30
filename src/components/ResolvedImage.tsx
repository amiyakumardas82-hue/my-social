import { ImgHTMLAttributes } from 'react';
import { useResolvedMediaUrl } from '../lib/mediaStore';

interface ResolvedImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src?: string | null;
}

export function ResolvedImage({ src, alt = '', className = '', ...rest }: ResolvedImageProps) {
  const resolved = useResolvedMediaUrl(src);
  if (!resolved) {
    return (
      <div
        aria-hidden="true"
        className={`animate-pulse bg-black/8 dark:bg-white/8 ${className}`}
      />
    );
  }
  return (
    <img
      src={resolved}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
      {...rest}
    />
  );
}
