import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  Facebook,
  Lock,
  Mail,
  PenSquare,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { gasClient } from '../lib/api/gasClient';
import { useAppStore } from '../lib/store';
import type { BlogPost } from '../lib/types';
import { formatBlogDate } from '../lib/blog-utils';
import { BlogCoverMedia } from '../components/blog/BlogCoverMedia';

function sortPublishedPosts(posts: BlogPost[]): BlogPost[] {
  return [...posts]
    .filter((post) => post.status === 'PUBLISHED')
    .sort((a, b) => {
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      const dateA = Date.parse(a.publishedAt || a.updatedAt || a.createdAt || '') || 0;
      const dateB = Date.parse(b.publishedAt || b.updatedAt || b.createdAt || '') || 0;
      return dateB - dateA;
    });
}

export const BlogPublicView = () => {
  const navigate = useNavigate();
  const isAuthenticated = useAppStore((state) => state.isAuthenticated);
  const localBlogPosts = useAppStore((state) => state.blogPosts);

  const [posts, setPosts] = useState<BlogPost[]>(() => sortPublishedPosts(localBlogPosts));
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Todas');

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    let active = true;

    const loadPosts = async () => {
      setIsLoading(true);
      try {
        const res = await gasClient.blogPublicList({ includeContent: false });
        if (!active) return;
        const remotePosts = sortPublishedPosts(res.posts || []);
        if (remotePosts.length > 0) {
          setPosts(remotePosts);
        } else {
          const localFallback = sortPublishedPosts(useAppStore.getState().blogPosts);
          setPosts(localFallback);
        }
      } catch {
        if (!active) return;
        const localFallback = sortPublishedPosts(useAppStore.getState().blogPosts);
        setPosts(localFallback);
      } finally {
        if (active) setIsLoading(false);
      }
    };

    loadPosts();
    return () => {
      active = false;
    };
  }, []);

  const categories = useMemo(() => {
    const unique = new Set<string>();
    posts.forEach((post) => {
      const cat = (post.category || '').trim();
      if (cat) unique.add(cat);
    });
    return ['Todas', ...Array.from(unique)];
  }, [posts]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((post) => {
      if (selectedCategory !== 'Todas' && post.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      const inTitle = post.title.toLowerCase().includes(q);
      const inExcerpt = (post.excerpt || '').toLowerCase().includes(q);
      const inCategory = (post.category || '').toLowerCase().includes(q);
      const inTags = (post.tags || []).some((t) => t.toLowerCase().includes(q));
      return inTitle || inExcerpt || inCategory || inTags;
    });
  }, [posts, searchQuery, selectedCategory]);

  const showHeroSplit =
    !searchQuery.trim() && selectedCategory === 'Todas' && filteredPosts.length > 0;
  const heroPost = showHeroSplit ? filteredPosts[0] : null;
  const gridPosts = showHeroSplit ? filteredPosts.slice(1) : filteredPosts;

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

      <main className="flex-grow">
        {/* Editorial Intro + Filters */}
        <section className="pt-12 pb-8 md:pt-16 md:pb-10 border-b border-[#641E1E]/10">
          <div className="container mx-auto px-4 max-w-6xl">
            <div className="max-w-3xl">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#641E1E] mb-3">
                Blog · Seguridad Social en Colombia
              </p>
              <h1 className="font-belanosima text-4xl md:text-5xl font-bold tracking-tight text-[#641E1E] leading-[1.1] [text-wrap:balance]">
                Novedades y Guías Prácticas
              </h1>
              <p className="mt-4 text-base md:text-lg text-[#2A2A2A]/75 leading-relaxed max-w-2xl">
                Actualizaciones de normativa, fechas PILA, valores de SMMLV y recomendaciones claras
                para independientes y empresas.
              </p>
            </div>

            {/* Search & Category Filter Bar */}
            <div className="mt-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Categorías">
                {categories.map((category) => {
                  const active = selectedCategory === category;
                  return (
                    <button
                      key={category}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSelectedCategory(category)}
                      className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#641E1E] text-[#FDFBF7]'
                          : 'bg-white/75 text-[#2A2A2A]/80 border border-[#641E1E]/12 hover:bg-white hover:text-[#641E1E]'
                      }`}
                    >
                      {category}
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full md:w-72">
                <Search className="w-4 h-4 text-[#2A2A2A]/45 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar artículo o tema..."
                  aria-label="Buscar artículos"
                  className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-white/90 border border-[#641E1E]/15 text-sm text-[#2A2A2A] placeholder:text-[#2A2A2A]/45 focus:outline-none focus:ring-2 focus:ring-[#641E1E]/25 focus:border-[#641E1E]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#2A2A2A]/50 hover:text-[#641E1E] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Content Area */}
        <section className="py-12 md:py-16">
          <div className="container mx-auto px-4 max-w-6xl">
            {isLoading && posts.length === 0 ? (
              <div className="space-y-10">
                <div className="grid md:grid-cols-12 rounded-3xl overflow-hidden bg-white/80 border border-[#641E1E]/10 animate-pulse">
                  <div className="md:col-span-6 aspect-[16/10] bg-[#641E1E]/10" />
                  <div className="md:col-span-6 p-8 md:p-10 space-y-4">
                    <div className="h-3 w-36 bg-[#641E1E]/15 rounded" />
                    <div className="h-8 w-4/5 bg-[#2A2A2A]/10 rounded" />
                    <div className="h-4 w-full bg-[#2A2A2A]/10 rounded" />
                    <div className="h-4 w-2/3 bg-[#2A2A2A]/10 rounded" />
                  </div>
                </div>
                <div className="grid md:grid-cols-3 gap-7">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="rounded-2xl overflow-hidden bg-white/80 border border-[#641E1E]/10 animate-pulse"
                    >
                      <div className="aspect-[16/10] bg-[#641E1E]/10" />
                      <div className="p-6 space-y-3">
                        <div className="h-3 w-28 bg-[#641E1E]/15 rounded" />
                        <div className="h-5 w-4/5 bg-[#2A2A2A]/10 rounded" />
                        <div className="h-4 w-full bg-[#2A2A2A]/10 rounded" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : filteredPosts.length === 0 ? (
              <div className="max-w-xl mx-auto text-center py-16 px-6 rounded-3xl bg-white/80 border border-[#641E1E]/10">
                <div className="w-12 h-12 rounded-2xl bg-[#641E1E]/10 text-[#641E1E] flex items-center justify-center mx-auto mb-4">
                  <BookOpen className="w-6 h-6" />
                </div>
                <h2 className="font-belanosima text-2xl font-bold text-[#641E1E] mb-2">
                  {posts.length === 0
                    ? 'Aún no hay novedades publicadas'
                    : 'Sin resultados para tu búsqueda'}
                </h2>
                <p className="text-sm text-[#2A2A2A]/70 leading-relaxed mb-6">
                  {posts.length === 0
                    ? 'Pronto compartiremos artículos, guías de liquidación y cambios normativos en seguridad social.'
                    : 'Prueba con otras palabras clave o selecciona la categoría Todas.'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  {posts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setSelectedCategory('Todas');
                      }}
                      className="px-5 py-2.5 rounded-xl bg-[#641E1E] text-[#FDFBF7] text-sm font-semibold hover:bg-[#521818] transition-colors cursor-pointer"
                    >
                      Ver todos los artículos
                    </button>
                  )}
                  {isAuthenticated && (
                    <Link
                      to="/app/blog"
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-[#641E1E] text-[#641E1E] text-sm font-semibold hover:bg-[#641E1E]/5 transition-colors"
                    >
                      <PenSquare className="w-4 h-4" />
                      Publicar artículo
                    </Link>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-12">
                {/* Featured / Latest Editorial Split */}
                {heroPost && (
                  <Link
                    to={`/blog/${encodeURIComponent(heroPost.slug)}`}
                    className="group grid md:grid-cols-12 items-stretch rounded-3xl overflow-hidden bg-[#FDFBF7] border border-[#641E1E]/12 shadow-sm hover:shadow-xl transition-all duration-300"
                  >
                    <div className="md:col-span-6 lg:col-span-7 min-h-[260px] md:min-h-[360px]">
                      <BlogCoverMedia
                        src={heroPost.coverUrl}
                        title={heroPost.title}
                        category={heroPost.category}
                        className="h-full w-full"
                      />
                    </div>
                    <div className="md:col-span-6 lg:col-span-5 p-7 sm:p-9 lg:p-10 flex flex-col justify-between gap-6">
                      <div>
                        <p className="text-xs font-medium text-[#641E1E] flex flex-wrap items-center gap-1.5">
                          {heroPost.featured && (
                            <>
                              <span className="inline-flex items-center gap-1 font-semibold">
                                <Sparkles className="w-3.5 h-3.5" />
                                Destacado
                              </span>
                              <span className="text-[#2A2A2A]/35">·</span>
                            </>
                          )}
                          <span className="uppercase tracking-wider font-semibold">
                            {heroPost.category || 'Novedades'}
                          </span>
                          <span className="text-[#2A2A2A]/35">·</span>
                          <span className="text-[#2A2A2A]/65">
                            {formatBlogDate(heroPost.publishedAt || heroPost.updatedAt)}
                          </span>
                          <span className="text-[#2A2A2A]/35">·</span>
                          <span className="text-[#2A2A2A]/65 tabular-nums">
                            {heroPost.readTimeMinutes || 1} min lectura
                          </span>
                        </p>

                        <h2 className="mt-3 font-belanosima text-2xl sm:text-3xl font-bold text-[#2A2A2A] group-hover:text-[#641E1E] transition-colors leading-tight [text-wrap:balance]">
                          {heroPost.title}
                        </h2>

                        {heroPost.excerpt && (
                          <p className="mt-4 text-sm sm:text-base text-[#2A2A2A]/75 leading-relaxed line-clamp-4">
                            {heroPost.excerpt}
                          </p>
                        )}
                      </div>

                      <div className="pt-4 border-t border-[#641E1E]/10 flex items-center justify-between text-sm">
                        <span className="text-[#2A2A2A]/60 text-xs">
                          Por {heroPost.author || 'Equipo CFBra!nd'}
                        </span>
                        <span className="font-semibold text-[#641E1E] inline-flex items-center gap-1.5 group-hover:translate-x-0.5 transition-transform">
                          Leer artículo
                          <ArrowRight className="w-4 h-4" />
                        </span>
                      </div>
                    </div>
                  </Link>
                )}

                {/* Article Grid */}
                {gridPosts.length > 0 && (
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-7">
                    {gridPosts.map((post) => (
                      <Link
                        key={post.id}
                        to={`/blog/${encodeURIComponent(post.slug)}`}
                        className="group flex flex-col rounded-2xl overflow-hidden bg-[#FDFBF7] border border-[#641E1E]/10 shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition-all duration-300"
                      >
                        <BlogCoverMedia
                          src={post.coverUrl}
                          title={post.title}
                          category={post.category}
                          className="aspect-[16/10] w-full"
                        />
                        <div className="p-6 flex flex-col flex-grow">
                          <p className="text-xs text-[#2A2A2A]/60 flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-[#641E1E] uppercase tracking-wider">
                              {post.category || 'Novedades'}
                            </span>
                            <span>·</span>
                            <span>{formatBlogDate(post.publishedAt || post.updatedAt)}</span>
                            <span>·</span>
                            <span className="tabular-nums">{post.readTimeMinutes || 1} min</span>
                          </p>

                          <h3 className="mt-2.5 font-belanosima text-xl font-bold text-[#2A2A2A] group-hover:text-[#641E1E] transition-colors leading-snug line-clamp-2 [text-wrap:balance]">
                            {post.title}
                          </h3>

                          {post.excerpt && (
                            <p className="mt-2.5 text-sm text-[#2A2A2A]/70 leading-relaxed line-clamp-3 flex-grow">
                              {post.excerpt}
                            </p>
                          )}

                          <div className="mt-5 pt-4 border-t border-[#641E1E]/10 flex items-center justify-between text-xs">
                            <span className="text-[#2A2A2A]/55 truncate pr-2">
                              {post.author || 'Equipo CFBra!nd'}
                            </span>
                            <span className="font-semibold text-[#641E1E] inline-flex items-center gap-1 shrink-0 group-hover:translate-x-0.5 transition-transform">
                              Leer más
                              <ArrowRight className="w-3.5 h-3.5" />
                            </span>
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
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
