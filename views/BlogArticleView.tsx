import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calculator,
  Check,
  Facebook,
  Link2,
  Lock,
  Mail,
  MessageCircle,
  PenSquare,
} from 'lucide-react';
import { gasClient } from '../lib/api/gasClient';
import { useAppStore } from '../lib/store';
import type { BlogPost } from '../lib/types';
import {
  buildBlogPublicHashUrl,
  buildBlogWhatsAppShareUrl,
  formatBlogDate,
} from '../lib/blog-utils';
import { BlogCoverMedia } from '../components/blog/BlogCoverMedia';
import { MarkdownRenderer } from '../components/blog/MarkdownRenderer';

function findLocalPublishedPost(slug: string): BlogPost | null {
  const normalized = slug.trim().toLowerCase();
  const posts = useAppStore.getState().blogPosts;
  return (
    posts.find(
      (p) =>
        p.status === 'PUBLISHED' &&
        (p.slug.toLowerCase() === normalized || p.id.toLowerCase() === normalized)
    ) || null
  );
}

export const BlogArticleView = () => {
  const { slug = '' } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const isAuthenticated = useAppStore((state) => state.isAuthenticated);

  const [post, setPost] = useState<BlogPost | null>(() => findLocalPublishedPost(slug));
  const [relatedPosts, setRelatedPosts] = useState<BlogPost[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [notFound, setNotFound] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [slug]);

  useEffect(() => {
    let active = true;
    const decodedSlug = decodeURIComponent(slug || '').trim();

    if (!decodedSlug) {
      setNotFound(true);
      setIsLoading(false);
      return;
    }

    const loadArticle = async () => {
      setIsLoading(true);
      setNotFound(false);

      let loadedPost: BlogPost | null = null;
      let loadedRelated: BlogPost[] = [];
      try {
        const res = await gasClient.blogPublicGet(decodedSlug);
        if (!active) return;
        if (res.post && res.post.status === 'PUBLISHED') {
          loadedPost = res.post;
          loadedRelated = Array.isArray(res.related) ? res.related : [];
        }
      } catch {
        // Fallback to local store below
      }

      if (!loadedPost) {
        loadedPost = findLocalPublishedPost(decodedSlug);
      }

      if (!active) return;

      if (!loadedPost) {
        setPost(null);
        setNotFound(true);
        setIsLoading(false);
        return;
      }

      setPost(loadedPost);
      setIsLoading(false);

      if (loadedRelated.length > 0) {
        setRelatedPosts(loadedRelated.slice(0, 3));
        return;
      }

      // Load up to 3 related articles in background
      try {
        const listRes = await gasClient.blogPublicList({ limit: 6, includeContent: false });
        if (!active) return;
        const pool =
          listRes.posts && listRes.posts.length > 0
            ? listRes.posts
            : useAppStore.getState().blogPosts.filter((p) => p.status === 'PUBLISHED');
        const others = pool.filter((item) => item.slug !== loadedPost?.slug && item.id !== loadedPost?.id);
        // Prefer same category first
        others.sort((a, b) => {
          const sameA = a.category === loadedPost?.category ? 1 : 0;
          const sameB = b.category === loadedPost?.category ? 1 : 0;
          if (sameA !== sameB) return sameB - sameA;
          return (
            (Date.parse(b.publishedAt || b.updatedAt || '') || 0) -
            (Date.parse(a.publishedAt || a.updatedAt || '') || 0)
          );
        });
        setRelatedPosts(others.slice(0, 3));
      } catch {
        if (!active) return;
        const localOthers = useAppStore
          .getState()
          .blogPosts.filter(
            (item) =>
              item.status === 'PUBLISHED' &&
              item.slug !== loadedPost?.slug &&
              item.id !== loadedPost?.id
          )
          .slice(0, 3);
        setRelatedPosts(localOthers);
      }
    };

    loadArticle();
    return () => {
      active = false;
    };
  }, [slug]);

  const handleCopyLink = async () => {
    if (!post) return;
    try {
      await navigator.clipboard.writeText(buildBlogPublicHashUrl(post.slug));
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // Clipboard API unavailable in restricted context
    }
  };

  const goToLandingSection = (sectionId: string) => {
    navigate('/', { state: { scrollTo: sectionId } });
  };

  return (
    <div
      className="min-h-screen font-sans flex flex-col selection:bg-[#641E1E]/20"
      style={{ backgroundColor: '#F5F5DC', color: '#2A2A2A' }}
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-50 backdrop-blur-md bg-[#F5F5DC]/90 border-b border-[#641E1E]/10">
        <div className="container mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2 shrink-0">
            <div className="h-8 w-8 bg-[#641E1E] rounded-lg flex items-center justify-center text-[#F5F5DC] font-bold">
              CF
            </div>
            <span className="font-bold text-xl tracking-tight text-[#641E1E]">CFBra!nd</span>
          </Link>

          <nav
            className="hidden md:flex items-center gap-6 font-medium text-xs uppercase tracking-widest"
            aria-label="Navegación Principal"
          >
            <Link to="/" className="hover:text-[#641E1E] transition-colors">
              Inicio
            </Link>
            <button
              type="button"
              onClick={() => goToLandingSection('servicios')}
              className="hover:text-[#641E1E] transition-colors uppercase cursor-pointer"
            >
              Servicios
            </button>
            <button
              type="button"
              onClick={() => goToLandingSection('cotizador')}
              className="hover:text-[#641E1E] transition-colors uppercase cursor-pointer"
            >
              Cotizador
            </button>
            <Link to="/blog" className="text-[#641E1E] font-bold">
              Novedades
            </Link>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {isAuthenticated ? (
              <Link
                to="/app/blog"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#641E1E] text-[#FDFBF7] text-xs font-semibold hover:bg-[#521818] transition-colors"
              >
                <PenSquare className="w-3.5 h-3.5" />
                Editor
              </Link>
            ) : (
              <Link
                to="/login"
                className="p-2 hover:bg-[#641E1E]/10 rounded-full transition-colors text-[#641E1E]"
                title="Acceso Staff"
              >
                <Lock className="w-5 h-5" />
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="flex-grow py-10 md:py-14">
        <div className="container mx-auto px-4 max-w-4xl">
          {/* Back link */}
          <div className="mb-8">
            <Link
              to="/blog"
              className="inline-flex items-center gap-2 text-sm font-medium text-[#641E1E] hover:underline"
            >
              <ArrowLeft className="w-4 h-4" />
              Todas las novedades
            </Link>
          </div>

          {isLoading && !post ? (
            <div className="rounded-3xl bg-[#FDFBF7] border border-[#641E1E]/10 p-8 sm:p-12 space-y-6 animate-pulse">
              <div className="h-3 w-48 bg-[#641E1E]/15 rounded" />
              <div className="h-10 w-5/6 bg-[#2A2A2A]/10 rounded" />
              <div className="h-5 w-3/4 bg-[#2A2A2A]/10 rounded" />
              <div className="aspect-[16/9] w-full rounded-2xl bg-[#641E1E]/10" />
              <div className="space-y-3 pt-4">
                <div className="h-4 w-full bg-[#2A2A2A]/10 rounded" />
                <div className="h-4 w-11/12 bg-[#2A2A2A]/10 rounded" />
                <div className="h-4 w-4/5 bg-[#2A2A2A]/10 rounded" />
              </div>
            </div>
          ) : notFound || !post ? (
            <div className="max-w-xl mx-auto text-center py-16 px-6 rounded-3xl bg-[#FDFBF7] border border-[#641E1E]/10">
              <div className="w-12 h-12 rounded-2xl bg-[#641E1E]/10 text-[#641E1E] flex items-center justify-center mx-auto mb-4">
                <BookOpen className="w-6 h-6" />
              </div>
              <h1 className="font-belanosima text-3xl font-bold text-[#641E1E] mb-3">
                Artículo no disponible
              </h1>
              <p className="text-sm text-[#2A2A2A]/70 leading-relaxed mb-6">
                Esta publicación puede haber sido archivada o el enlace no corresponde a una novedad
                publicada.
              </p>
              <Link
                to="/blog"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#641E1E] text-[#FDFBF7] text-sm font-semibold hover:bg-[#521818] transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                Volver al blog
              </Link>
            </div>
          ) : (
            <article className="rounded-3xl bg-[#FDFBF7] border border-[#641E1E]/10 shadow-sm overflow-hidden">
              <div className="px-6 py-8 sm:px-10 sm:py-12 md:px-14">
                {/* Article Header */}
                <header className="max-w-3xl mx-auto">
                  <p className="text-xs sm:text-sm text-[#2A2A2A]/65 flex flex-wrap items-center gap-2">
                    <span className="font-semibold uppercase tracking-wider text-[#641E1E]">
                      {post.category || 'Novedades'}
                    </span>
                    <span>·</span>
                    <span>{formatBlogDate(post.publishedAt || post.updatedAt)}</span>
                    <span>·</span>
                    <span>{post.author || 'Equipo CFBra!nd'}</span>
                    <span>·</span>
                    <span className="tabular-nums">{post.readTimeMinutes || 1} min lectura</span>
                  </p>

                  <h1 className="mt-4 font-belanosima text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight text-[#2A2A2A] leading-[1.12] [text-wrap:balance]">
                    {post.title}
                  </h1>

                  {post.excerpt && (
                    <p className="mt-5 text-base sm:text-lg text-[#2A2A2A]/75 leading-relaxed">
                      {post.excerpt}
                    </p>
                  )}

                  {/* Share controls */}
                  <div className="mt-6 pt-5 border-t border-[#641E1E]/10 flex flex-wrap items-center gap-3">
                    <a
                      href={buildBlogWhatsAppShareUrl(post.title, post.slug)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#25D366] text-white text-xs sm:text-sm font-semibold hover:bg-[#20bd5a] transition-colors"
                    >
                      <MessageCircle className="w-4 h-4" />
                      Compartir en WhatsApp
                    </a>
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#641E1E]/20 text-[#2A2A2A] text-xs sm:text-sm font-medium hover:bg-[#641E1E]/5 transition-colors cursor-pointer"
                    >
                      {copiedLink ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-700" />
                          Enlace copiado
                        </>
                      ) : (
                        <>
                          <Link2 className="w-4 h-4 text-[#641E1E]" />
                          Copiar enlace
                        </>
                      )}
                    </button>
                  </div>
                </header>

                {/* Cover Image */}
                <div className="mt-8 max-w-3xl mx-auto">
                  <BlogCoverMedia
                    src={post.coverUrl}
                    title={post.title}
                    category={post.category}
                    className="aspect-[16/9] w-full rounded-2xl border border-[#641E1E]/10"
                  />
                </div>

                {/* Article Markdown Body */}
                <div className="mt-10 max-w-3xl mx-auto">
                  <MarkdownRenderer content={post.contentMd} variant="editorial" />
                </div>

                {/* Quiet unboxed tags */}
                {post.tags && post.tags.length > 0 && (
                  <div className="mt-10 pt-6 border-t border-[#641E1E]/10 max-w-3xl mx-auto text-xs text-[#2A2A2A]/60 flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#641E1E] uppercase tracking-wider">
                      Temas:
                    </span>
                    <span>{post.tags.join(' · ')}</span>
                  </div>
                )}

                {/* Editorial CTA */}
                <div className="mt-10 max-w-3xl mx-auto rounded-2xl border border-[#641E1E]/15 bg-[#F5F5DC]/65 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                  <div>
                    <h2 className="font-belanosima text-xl font-bold text-[#641E1E]">
                      ¿Necesitas calcular tus aportes o gestionar tu planilla?
                    </h2>
                    <p className="mt-1 text-sm text-[#2A2A2A]/75 leading-relaxed">
                      Usa nuestro cotizador en línea o escríbenos para liquidar tu seguridad social
                      sin enredos.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => goToLandingSection('cotizador')}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#641E1E] text-[#FDFBF7] text-sm font-semibold hover:bg-[#521818] transition-colors cursor-pointer"
                    >
                      <Calculator className="w-4 h-4" />
                      Ir al Cotizador
                    </button>
                    <a
                      href={`https://wa.me/573157513325?text=${encodeURIComponent(
                        `Hola CFBra!nd, leí el artículo "${post.title}" y me gustaría asesoría con mi seguridad social.`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#641E1E]/25 text-[#641E1E] text-sm font-semibold hover:bg-[#641E1E]/5 transition-colors"
                    >
                      <MessageCircle className="w-4 h-4" />
                      Asesoría
                    </a>
                  </div>
                </div>
              </div>
            </article>
          )}

          {/* Related Articles */}
          {relatedPosts.length > 0 && (
            <section className="mt-14">
              <div className="flex items-end justify-between mb-6">
                <div>
                  <h2 className="font-belanosima text-2xl font-bold text-[#641E1E]">
                    También te puede interesar
                  </h2>
                  <p className="text-sm text-[#2A2A2A]/65">
                    Más guías y actualizaciones de seguridad social
                  </p>
                </div>
                <Link
                  to="/blog"
                  className="text-sm font-semibold text-[#641E1E] hover:underline inline-flex items-center gap-1"
                >
                  Ver todas
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>

              <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-6">
                {relatedPosts.map((rel) => (
                  <Link
                    key={rel.id}
                    to={`/blog/${encodeURIComponent(rel.slug)}`}
                    className="group flex flex-col rounded-2xl overflow-hidden bg-[#FDFBF7] border border-[#641E1E]/10 hover:shadow-md transition-all"
                  >
                    <BlogCoverMedia
                      src={rel.coverUrl}
                      title={rel.title}
                      category={rel.category}
                      compact
                      className="aspect-[16/10] w-full"
                    />
                    <div className="p-5 flex flex-col flex-grow">
                      <p className="text-xs text-[#2A2A2A]/60 flex items-center gap-1.5">
                        <span className="font-semibold text-[#641E1E] uppercase tracking-wider">
                          {rel.category || 'Novedades'}
                        </span>
                        <span>·</span>
                        <span>{formatBlogDate(rel.publishedAt || rel.updatedAt)}</span>
                      </p>
                      <h3 className="mt-2 font-belanosima text-lg font-bold text-[#2A2A2A] group-hover:text-[#641E1E] transition-colors line-clamp-2 leading-snug">
                        {rel.title}
                      </h3>
                      <span className="mt-auto pt-4 text-xs font-semibold text-[#641E1E] inline-flex items-center gap-1">
                        Leer artículo
                        <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      </main>

      {/* Footer */}
      <footer className="bg-[#2A2A2A] text-white py-12 mt-auto">
        <div className="container mx-auto px-4 text-center">
          <div className="flex items-center justify-center gap-2 mb-4">
            <div className="h-8 w-8 bg-[#641E1E] rounded-lg flex items-center justify-center text-white font-bold">
              CF
            </div>
            <span className="font-bold text-xl">CFBra!nd</span>
          </div>
          <p className="text-gray-400 text-sm mb-6">Gestión de Seguridad Social en Colombia.</p>
          <div className="flex justify-center gap-6 mb-6 text-sm">
            <a
              href="https://www.facebook.com/cfbraind/"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 text-gray-400 hover:text-white transition-colors"
            >
              <Facebook className="w-4 h-4" />
              <span>cfbraind</span>
            </a>
            <a
              href="mailto:cfb.dig@gmail.com"
              className="flex items-center gap-2 text-gray-400 hover:text-white transition-colors"
            >
              <Mail className="w-4 h-4" />
              <span>cfb.dig@gmail.com</span>
            </a>
          </div>
          <div className="text-xs text-gray-500">
            &copy; {new Date().getFullYear()} CFBra!nd. Todos los derechos reservados.
          </div>
        </div>
      </footer>
    </div>
  );
};
