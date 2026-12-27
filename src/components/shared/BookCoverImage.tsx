'use client';

import { useState, useEffect } from 'react';
import { BookOpen } from 'lucide-react';
import { cn } from '@/lib/utils';
import { optimizeCloudinaryUrl } from '@/lib/cloudinary';

interface BookCoverImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  imgClassName?: string;
  priority?: boolean;
  iconClassName?: string;
  showFallbackTitle?: boolean;
}

/**
 * Displays an uploaded book cover in full without cropping top/bottom/side edges
 * or cutting off author credits ("Written By", titles, etc.).
 * Uses a soft blurred backdrop of the same cover image so any aspect ratio fits gracefully.
 */
export default function BookCoverImage({
  src,
  alt,
  className,
  imgClassName,
  priority = false,
  iconClassName,
  showFallbackTitle = false,
}: BookCoverImageProps) {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  const validSrc = !hasError && src && src.trim().length > 0 ? src.trim() : null;
  const coverSrc = validSrc ? optimizeCloudinaryUrl(validSrc, { width: 520, quality: 'auto:good' }) : null;
  const backdropSrc = validSrc ? optimizeCloudinaryUrl(validSrc, { width: 96, quality: 'auto:low' }) : null;

  if (!validSrc) {
    return (
      <div
        className={cn(
          'relative w-full h-full flex flex-col items-center justify-center gap-1.5 p-2 text-center bg-muted text-muted-foreground select-none',
          className
        )}
      >
        <BookOpen className={cn('h-6 w-6 opacity-50', iconClassName)} />
        {showFallbackTitle && (
          <span className="text-[10px] sm:text-[11px] font-medium line-clamp-2 leading-tight">
            {alt}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className={cn('relative w-full h-full overflow-hidden rounded-[inherit] bg-muted/40', className)}>
      {/* Seamless color-matched ambient backdrop so any aspect ratio melts into all 4 edges */}
      <img
        src={backdropSrc || validSrc}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        draggable={false}
        className="absolute inset-0 w-full h-full object-cover scale-125 blur-2xl opacity-90 pointer-events-none select-none"
      />
      {/* Full uncropped cover image preserving all 4 edges and text */}
      <img
        src={coverSrc || validSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        draggable={false}
        onError={() => setHasError(true)}
        className={cn(
          'relative z-10 w-full h-full object-contain pointer-events-none select-none transition-transform duration-300 ease-out',
          imgClassName
        )}
      />
    </div>
  );
}
