import { useEffect, useState, type FC } from 'react';
import { getDriveImageFallbackUrl, sanitizeMarkdownImageSrc } from '../../lib/blog-utils';

interface BlogCoverMediaProps {
  src?: string;
  title: string;
  category?: string;
  className?: string;
  compact?: boolean;
}

/**
 * Muestra la portada del artículo o un fondo editorial tipográfico elegante si no hay imagen o falla la carga.
 */
export const BlogCoverMedia: FC<BlogCoverMediaProps> = ({
  src,
  title,
  category = 'CFBra!nd',
  className = '',
  compact = false,
}) => {
  const safeSrc = sanitizeMarkdownImageSrc(src);
  const [activeSrc, setActiveSrc] = useState(safeSrc);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setActiveSrc(safeSrc);
    setFailed(false);
  }, [safeSrc]);

  const handleImageError = () => {
    const driveFallback = getDriveImageFallbackUrl(activeSrc);
    if (driveFallback && driveFallback !== activeSrc) {
      setActiveSrc(driveFallback);
      return;
    }
    setFailed(true);
  };

  if (activeSrc && !failed) {
    return (
      <div className={`relative overflow-hidden bg-[#2B1B1B] ${className}`}>
        <img
          src={activeSrc}
          alt={title}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={handleImageError}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden flex flex-col justify-between bg-gradient-to-br from-[#641E1E] via-[#4A1717] to-[#261414] text-[#FDFBF7] ${
        compact ? 'p-4' : 'p-6 sm:p-8'
      } ${className}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'radial-gradient(circle at 82% 18%, rgba(253, 251, 247, 0.35), transparent 52%), radial-gradient(circle at 12% 88%, rgba(223, 141, 117, 0.35), transparent 48%)',
        }}
      />
      <div className="relative z-10 flex items-center justify-between gap-2 text-[11px] font-medium tracking-wide text-[#FDFBF7]/75">
        <span className="truncate">{category}</span>
        <span className="font-belanosima text-xs tracking-normal text-[#FDFBF7]/90">CF</span>
      </div>
      <div className="relative z-10 mt-auto pt-4">
        <p
          className={`font-belanosima font-bold leading-snug text-[#FDFBF7] [text-wrap:balance] ${
            compact ? 'text-sm line-clamp-2' : 'text-xl sm:text-2xl line-clamp-3'
          }`}
        >
          {title || 'Novedades CFBra!nd'}
        </p>
      </div>
    </div>
  );
};
