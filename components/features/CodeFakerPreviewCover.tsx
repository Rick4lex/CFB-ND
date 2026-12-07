import { useEffect, useState } from 'react';
import { Globe } from 'lucide-react';
import { isSafePublicHttpUrl } from '../../lib/services/openGraphService';

interface CodeFakerPreviewCoverProps {
  ogImage?: string;
  ogFavicon?: string;
  ogTitle?: string;
  domain?: string;
  compact?: boolean;
  className?: string;
}

const FALLBACK_ACCENTS = [
  'from-slate-900 via-slate-800 to-indigo-950',
  'from-zinc-900 via-neutral-800 to-emerald-950',
  'from-slate-900 via-slate-800 to-sky-950',
  'from-stone-900 via-neutral-800 to-amber-950',
  'from-slate-900 via-zinc-800 to-violet-950',
];

function pickAccent(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_ACCENTS[hash % FALLBACK_ACCENTS.length];
}

export const CodeFakerPreviewCover = ({
  ogImage,
  ogFavicon,
  ogTitle,
  domain,
  compact = false,
  className = '',
}: CodeFakerPreviewCoverProps) => {
  const [imageFailed, setImageFailed] = useState(false);
  const [faviconFailed, setFaviconFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [ogImage]);

  useEffect(() => {
    setFaviconFailed(false);
  }, [ogFavicon]);

  const safeImage = ogImage && isSafePublicHttpUrl(ogImage) ? ogImage : '';
  const safeFavicon = ogFavicon && isSafePublicHttpUrl(ogFavicon) ? ogFavicon : '';
  const showImage = Boolean(safeImage && !imageFailed);

  const displayDomain = domain || 'codefaker.app';
  const displayTitle = ogTitle || displayDomain;
  const monogram = displayDomain.replace(/^www\./, '').slice(0, 2).toUpperCase() || 'CF';
  const accent = pickAccent(displayDomain);

  return (
    <div
      className={`relative aspect-video w-full overflow-hidden bg-muted select-none ${className}`}
    >
      {showImage ? (
        <img
          src={safeImage}
          alt={displayTitle}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImageFailed(true)}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
      ) : (
        <div
          className={`relative flex h-full w-full flex-col justify-between bg-gradient-to-br ${accent} text-white ${
            compact ? 'p-3' : 'p-5'
          }`}
        >
          <div
            className="pointer-events-none absolute inset-0 opacity-[0.14]"
            style={{
              backgroundImage:
                'radial-gradient(circle at 1px 1px, rgba(255,255,255,0.65) 1px, transparent 0)',
              backgroundSize: '18px 18px',
            }}
          />

          <div className="relative z-10 flex items-center gap-2.5 min-w-0">
            <div
              className={`flex shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 backdrop-blur-sm ${
                compact ? 'h-7 w-7' : 'h-9 w-9'
              }`}
            >
              {safeFavicon && !faviconFailed ? (
                <img
                  src={safeFavicon}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() => setFaviconFailed(true)}
                  className={compact ? 'h-4 w-4 rounded-sm object-contain' : 'h-5 w-5 rounded-sm object-contain'}
                />
              ) : (
                <span className={`font-bold tracking-wider ${compact ? 'text-[10px]' : 'text-xs'}`}>
                  {monogram}
                </span>
              )}
            </div>
            <span
              className={`truncate font-mono text-white/80 ${
                compact ? 'text-[10px]' : 'text-xs'
              }`}
            >
              {displayDomain}
            </span>
          </div>

          <div className="relative z-10 min-w-0">
            <p
              className={`font-belanosima font-semibold leading-snug text-white ${
                compact ? 'line-clamp-2 text-xs' : 'line-clamp-2 text-lg'
              }`}
            >
              {displayTitle}
            </p>
          </div>
        </div>
      )}

      {/* Badge discreto de dominio sobre la portada cuando hay imagen */}
      {showImage && !compact && (
        <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-10 flex max-w-[85%] items-center gap-1.5 rounded-md bg-black/70 px-2 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
          {safeFavicon && !faviconFailed ? (
            <img
              src={safeFavicon}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setFaviconFailed(true)}
              className="h-3.5 w-3.5 shrink-0 rounded-sm object-contain"
            />
          ) : (
            <Globe className="h-3.5 w-3.5 shrink-0 text-white/75" />
          )}
          <span className="truncate font-mono">{displayDomain}</span>
        </div>
      )}
    </div>
  );
};
