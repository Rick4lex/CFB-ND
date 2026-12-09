import { useEffect, useState, type FC } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ExternalLink, ImageOff } from 'lucide-react';
import {
  getDriveImageFallbackUrl,
  sanitizeMarkdownHref,
  sanitizeMarkdownImageSrc,
} from '../../lib/blog-utils';

interface MarkdownRendererProps {
  content: string;
  variant?: 'editorial' | 'app';
  className?: string;
}

const SafeMarkdownImage = ({ src, alt }: { src?: string; alt?: string }) => {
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

  if (!activeSrc || failed) {
    return (
      <figure className="my-6 rounded-xl border border-border/70 bg-muted/30 p-6 text-center">
        <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-lg bg-muted text-muted-foreground">
          <ImageOff className="h-5 w-5" />
        </div>
        <figcaption className="text-xs text-muted-foreground">
          {alt || 'Imagen no disponible'}
        </figcaption>
      </figure>
    );
  }

  return (
    <figure className="my-6 space-y-2">
      <img
        src={activeSrc}
        alt={alt || 'Ilustración del artículo'}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={handleImageError}
        className="w-full rounded-xl border border-black/10 dark:border-white/10 object-cover max-h-[480px]"
      />
      {alt && (
        <figcaption className="text-center text-xs text-muted-foreground">
          {alt}
        </figcaption>
      )}
    </figure>
  );
};

export const MarkdownRenderer: FC<MarkdownRendererProps> = ({
  content,
  variant = 'app',
  className = '',
}) => {
  const isEditorial = variant === 'editorial';

  const headingColor = isEditorial ? 'text-[#2B1B1B]' : 'text-foreground';
  const bodyColor = isEditorial ? 'text-[#3F3532]' : 'text-foreground/90';
  const mutedColor = isEditorial ? 'text-[#73645E]' : 'text-muted-foreground';
  const borderClass = isEditorial ? 'border-[#641E1E]/15' : 'border-border';
  const surfaceClass = isEditorial ? 'bg-[#641E1E]/[0.03]' : 'bg-muted/40';
  const linkClass = isEditorial
    ? 'text-[#641E1E] underline underline-offset-4 decoration-[#641E1E]/40 hover:decoration-[#641E1E] font-medium'
    : 'text-primary underline underline-offset-4 decoration-primary/40 hover:decoration-primary font-medium';

  if (!content || !content.trim()) {
    return (
      <p className={`text-sm italic ${mutedColor}`}>
        Sin contenido todavía. Escribe en Markdown para ver el artículo formateado aquí.
      </p>
    );
  }

  return (
    <div className={`space-y-4 leading-relaxed ${bodyColor} ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1
              className={`font-belanosima text-3xl sm:text-4xl font-bold tracking-tight mt-8 mb-4 first:mt-0 leading-tight [text-wrap:balance] ${headingColor}`}
            >
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2
              className={`font-belanosima text-2xl sm:text-[1.65rem] font-bold tracking-tight mt-8 mb-3 pb-2 border-b ${borderClass} first:mt-0 leading-snug [text-wrap:balance] ${headingColor}`}
            >
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3
              className={`font-belanosima text-xl font-bold tracking-tight mt-6 mb-2.5 leading-snug ${headingColor}`}
            >
              {children}
            </h3>
          ),
          h4: ({ children }) => (
            <h4 className={`text-base font-semibold mt-5 mb-2 ${headingColor}`}>
              {children}
            </h4>
          ),
          p: ({ children }) => (
            <p className="text-[15px] sm:text-base leading-[1.75]">{children}</p>
          ),
          strong: ({ children }) => (
            <strong className={`font-semibold ${headingColor}`}>{children}</strong>
          ),
          em: ({ children }) => <em className="italic">{children}</em>,
          a: ({ href, children }) => {
            const safeHref = sanitizeMarkdownHref(href);
            const isExternal = /^https?:\/\//i.test(safeHref);
            return (
              <a
                href={safeHref}
                target={isExternal ? '_blank' : undefined}
                rel={isExternal ? 'noopener noreferrer' : undefined}
                className={`inline-flex items-baseline gap-1 ${linkClass}`}
              >
                <span>{children}</span>
                {isExternal && <ExternalLink className="h-3 w-3 shrink-0 self-center opacity-70" />}
              </a>
            );
          },
          ul: ({ children }) => (
            <ul className="list-disc pl-6 space-y-2 text-[15px] sm:text-base leading-[1.7]">
              {children}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal pl-6 space-y-2 text-[15px] sm:text-base leading-[1.7] marker:font-semibold">
              {children}
            </ol>
          ),
          li: ({ children }) => <li className="pl-1">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote
              className={`my-6 rounded-xl border ${borderClass} ${surfaceClass} px-5 py-4 text-[15px] leading-relaxed`}
            >
              {children}
            </blockquote>
          ),
          hr: () => <hr className={`my-8 border-t ${borderClass}`} />,
          table: ({ children }) => (
            <div className={`my-6 w-full overflow-x-auto rounded-xl border ${borderClass}`}>
              <table className="w-full border-collapse text-left text-sm tabular-nums">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className={`${surfaceClass} border-b ${borderClass}`}>{children}</thead>
          ),
          th: ({ children }) => (
            <th className={`px-4 py-3 text-xs font-semibold tracking-wide ${headingColor}`}>
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className={`px-4 py-3 border-t ${borderClass} align-top`}>{children}</td>
          ),
          code: ({ className: codeClassName, children }) => {
            const isBlock = Boolean(codeClassName && codeClassName.includes('language-'));
            if (isBlock) {
              return (
                <code className="block font-mono text-[13px] leading-relaxed">
                  {children}
                </code>
              );
            }
            return (
              <code
                className={`rounded-md border ${borderClass} ${surfaceClass} px-1.5 py-0.5 font-mono text-[13px] ${headingColor}`}
              >
                {children}
              </code>
            );
          },
          pre: ({ children }) => (
            <pre
              className={`my-5 overflow-x-auto rounded-xl border ${borderClass} ${surfaceClass} p-4 font-mono text-[13px] leading-relaxed`}
            >
              {children}
            </pre>
          ),
          input: ({ type, checked }) => {
            if (type === 'checkbox') {
              return (
                <input
                  type="checkbox"
                  checked={Boolean(checked)}
                  readOnly
                  className="mr-2 h-4 w-4 rounded border-border accent-[#641E1E] align-middle"
                />
              );
            }
            return null;
          },
          img: ({ src, alt }) => <SafeMarkdownImage src={src} alt={alt} />,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
};
