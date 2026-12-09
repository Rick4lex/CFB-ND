import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Plus,
  Search,
  RefreshCw,
  Eye,
  Pencil,
  Trash2,
  Star,
  Globe,
  FileText,
  Bold,
  Italic,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  CheckSquare,
  Quote,
  Table2,
  Link2,
  Image as ImageIcon,
  Minus,
  Columns2,
  PanelRight,
  Upload,
  Check,
  Copy,
  ArrowLeft,
  Save,
  Send,
  Archive,
  Sparkles,
  ExternalLink,
  X,
  Loader2,
} from 'lucide-react';
import { PageLayout } from '../components/layout/Layout';
import { BlogCoverMedia } from '../components/blog/BlogCoverMedia';
import { MarkdownRenderer } from '../components/blog/MarkdownRenderer';
import { useAppStore } from '../lib/store';
import type { BlogPost, BlogPostStatus } from '../lib/types';
import {
  BLOG_DEFAULT_CATEGORIES,
  STARTER_BLOG_TEMPLATES,
  buildBlogPublicHashUrl,
  estimateReadTimeMinutes,
  extractGoogleDriveFileId,
  formatBlogDate,
  normalizeDriveImageUrl,
  slugifyBlogTitle,
} from '../lib/blog-utils';
import { compressImageToDataUrl } from '../lib/branding-utils';
import { useToast } from '../hooks/use-toast';
import {
  Button,
  Input,
  Label,
  Textarea,
  Switch,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '../components/ui/Shared';

type EditorPaneMode = 'write' | 'split' | 'preview';
type StatusFilter = 'ALL' | BlogPostStatus;

interface DraftPostState {
  id?: string;
  title: string;
  slug: string;
  slugManuallyEdited: boolean;
  excerpt: string;
  category: string;
  tagsInput: string;
  coverUrl: string;
  contentMd: string;
  status: BlogPostStatus;
  featured: boolean;
  author: string;
  publishedAt: string;
}

const STATUS_LABELS: Record<BlogPostStatus, string> = {
  PUBLISHED: 'Publicado',
  DRAFT: 'Borrador',
  ARCHIVED: 'Archivado',
};

const QUICK_BLOCK_SNIPPETS: Array<{ id: string; label: string; markdown: string }> = [
  {
    id: 'table-smmlv',
    label: 'Tabla de aportes / SMMLV',
    markdown:
      '\n\n| Concepto | Porcentaje | Valor estimado |\n| --- | --- | --- |\n| Salud (EPS) | 12.5% | $ |\n| Pensión (AFP) | 16.0% | $ |\n| ARL (Riesgo I) | 0.522% | $ |\n\n',
  },
  {
    id: 'callout',
    label: 'Nota normativa destacada',
    markdown:
      '\n\n> **Nota importante:** Resume aquí el cambio normativo o fecha clave que el cotizante debe tener en cuenta.\n\n',
  },
  {
    id: 'checklist',
    label: 'Lista de verificación PILA',
    markdown:
      '\n\n### Lista de verificación\n\n- [ ] Confirmar IBC actualizado\n- [ ] Revisar días hábiles del calendario PILA\n- [ ] Guardar comprobante de planilla pagada\n\n',
  },
];

function createEmptyDraft(author = 'Equipo CFBra!nd'): DraftPostState {
  return {
    title: '',
    slug: '',
    slugManuallyEdited: false,
    excerpt: '',
    category: 'Normativa',
    tagsInput: '',
    coverUrl: '',
    contentMd: '',
    status: 'DRAFT',
    featured: false,
    author,
    publishedAt: '',
  };
}

function postToDraft(post: BlogPost): DraftPostState {
  return {
    id: post.id,
    title: post.title || '',
    slug: post.slug || '',
    slugManuallyEdited: Boolean(post.slug),
    excerpt: post.excerpt || '',
    category: post.category || 'Normativa',
    tagsInput: Array.isArray(post.tags) ? post.tags.join(', ') : '',
    coverUrl: post.coverUrl || '',
    contentMd: post.contentMd || '',
    status: post.status || 'DRAFT',
    featured: Boolean(post.featured),
    author: post.author || 'Equipo CFBra!nd',
    publishedAt: post.publishedAt || '',
  };
}

export const BlogManagerView = () => {
  const navigate = useNavigate();
  const { toast } = useToast();

  const {
    blogPosts,
    isLoadingBlogPosts,
    blogSyncError,
    authSession,
    syncBlogPostsFromGas,
    upsertBlogPost,
    deleteBlogPost,
  } = useAppStore();

  // List filters
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Editor state
  const [viewMode, setViewMode] = useState<'list' | 'editor'>('list');
  const [draft, setDraft] = useState<DraftPostState>(() => createEmptyDraft());
  const [paneMode, setPaneMode] = useState<EditorPaneMode>('split');
  const [showMetaPanel, setShowMetaPanel] = useState(true);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [isCoverDragOver, setIsCoverDragOver] = useState(false);
  const [isSeedingTemplates, setIsSeedingTemplates] = useState(false);

  // Dialogs
  const [deleteTarget, setDeleteTarget] = useState<BlogPost | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  // Image/Link insert modal
  const [insertDialog, setInsertDialog] = useState<'link' | 'image' | null>(null);
  const [insertLabel, setInsertLabel] = useState('');
  const [insertUrl, setInsertUrl] = useState('');

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const canWrite = authSession?.role === 'ADMIN' || authSession?.role === 'OPERATOR';
  const canDelete = authSession?.role === 'ADMIN';

  // Initial sync from Google Sheets
  useEffect(() => {
    void syncBlogPostsFromGas().catch(() => {
      // Error surfaced cleanly via blogSyncError banner
    });
  }, [syncBlogPostsFromGas]);

  const counts = useMemo(() => {
    let published = 0;
    let draftCount = 0;
    let archived = 0;
    blogPosts.forEach((p) => {
      if (p.status === 'PUBLISHED') published += 1;
      else if (p.status === 'ARCHIVED') archived += 1;
      else draftCount += 1;
    });
    return { all: blogPosts.length, published, draft: draftCount, archived };
  }, [blogPosts]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>(BLOG_DEFAULT_CATEGORIES);
    blogPosts.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [blogPosts]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return blogPosts
      .filter((p) => (statusFilter === 'ALL' ? true : p.status === statusFilter))
      .filter((p) => (categoryFilter === 'ALL' ? true : p.category === categoryFilter))
      .filter((p) => {
        if (!q) return true;
        return (
          p.title.toLowerCase().includes(q) ||
          p.excerpt.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (p.tags || []).some((t) => t.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        const da = String(a.updatedAt || a.publishedAt || a.createdAt || '');
        const db = String(b.updatedAt || b.publishedAt || b.createdAt || '');
        return db.localeCompare(da);
      });
  }, [blogPosts, statusFilter, categoryFilter, searchQuery]);

  // Editor live metrics
  const editorStats = useMemo(() => {
    const plain = draft.contentMd.trim();
    const words = plain ? plain.split(/\s+/).filter(Boolean).length : 0;
    const chars = draft.contentMd.length;
    const readMinutes = estimateReadTimeMinutes(draft.contentMd);
    return { words, chars, readMinutes };
  }, [draft.contentMd]);

  const updateDraft = (patch: Partial<DraftPostState>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    setIsDirty(true);
  };

  const handleOpenNew = () => {
    setDraft(createEmptyDraft(authSession?.label || 'Equipo CFBra!nd'));
    setIsDirty(false);
    setViewMode('editor');
  };

  const handleOpenEdit = (post: BlogPost) => {
    setDraft(postToDraft(post));
    setIsDirty(false);
    setViewMode('editor');
  };

  const handleRequestBackToList = () => {
    if (isDirty) {
      setConfirmLeaveOpen(true);
    } else {
      setViewMode('list');
    }
  };

  const handleSyncRefresh = async () => {
    try {
      await syncBlogPostsFromGas();
      toast({ title: 'Blog sincronizado', description: 'Se cargaron las publicaciones de Google Sheets.' });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error de sincronización',
        description: err?.message || 'No se pudo consultar la hoja BlogPosts.',
      });
    }
  };

  const handleSavePost = async (overrideStatus?: BlogPostStatus) => {
    if (!canWrite) {
      toast({
        variant: 'destructive',
        title: 'Permisos insuficientes',
        description: 'Necesitas rol OPERATOR o ADMIN para guardar publicaciones.',
      });
      return;
    }

    const title = draft.title.trim();
    if (!title) {
      toast({
        variant: 'destructive',
        title: 'Falta el título',
        description: 'Escribe un título para tu novedad antes de guardar.',
      });
      return;
    }

    if (draft.contentMd.length > 48000) {
      toast({
        variant: 'destructive',
        title: 'Contenido demasiado extenso',
        description: 'El texto Markdown supera el límite de 48.000 caracteres de Google Sheets.',
      });
      return;
    }

    const nextStatus = overrideStatus || draft.status;
    const finalSlug = slugifyBlogTitle(draft.slug || title);
    const parsedTags = draft.tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    try {
      setIsSaving(true);
      const saved = await upsertBlogPost({
        id: draft.id,
        title,
        slug: finalSlug,
        excerpt: draft.excerpt.trim(),
        category: draft.category.trim() || 'Normativa',
        tags: parsedTags,
        coverUrl: normalizeDriveImageUrl(draft.coverUrl.trim()),
        contentMd: draft.contentMd,
        status: nextStatus,
        featured: draft.featured,
        author: draft.author.trim() || 'Equipo CFBra!nd',
        readTimeMinutes: editorStats.readMinutes,
        publishedAt:
          nextStatus === 'PUBLISHED'
            ? draft.publishedAt || new Date().toISOString()
            : draft.publishedAt,
      });

      setDraft(postToDraft(saved));
      setIsDirty(false);
      toast({
        title:
          nextStatus === 'PUBLISHED'
            ? 'Novedad publicada'
            : nextStatus === 'ARCHIVED'
              ? 'Publicación archivada'
              : 'Borrador guardado',
        description:
          nextStatus === 'PUBLISHED'
            ? 'Ya es visible en la sección Novedades de la Landing y en /blog.'
            : 'Guardado en Google Sheets sin mostrarse al público.',
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'No se pudo guardar',
        description: err?.message || 'Ocurrió un error al escribir en BlogPosts.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleQuickToggleStatus = async (post: BlogPost) => {
    if (!canWrite) return;
    const nextStatus: BlogPostStatus = post.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED';
    try {
      await upsertBlogPost({
        ...post,
        status: nextStatus,
        publishedAt:
          nextStatus === 'PUBLISHED' ? post.publishedAt || new Date().toISOString() : post.publishedAt,
      });
      toast({
        title: nextStatus === 'PUBLISHED' ? 'Publicado en la Landing' : 'Pasado a borrador',
        description: `"${post.title}" actualizado.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error al cambiar estado',
        description: err?.message || 'Intenta nuevamente.',
      });
    }
  };

  const handleQuickToggleFeatured = async (post: BlogPost) => {
    if (!canWrite) return;
    try {
      await upsertBlogPost({ ...post, featured: !post.featured });
      toast({
        title: !post.featured ? 'Marcado como destacado' : 'Destacado removido',
        description: `"${post.title}" actualizado.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: err?.message || 'No se pudo actualizar.',
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setIsDeleting(true);
      await deleteBlogPost(deleteTarget.id);
      toast({
        title: 'Publicación eliminada',
        description: `"${deleteTarget.title}" fue eliminada.`,
      });
      if (viewMode === 'editor' && draft.id === deleteTarget.id) {
        setViewMode('list');
        setIsDirty(false);
      }
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'No se pudo eliminar',
        description: err?.message || 'Verifica tus permisos (ADMIN).',
      });
    } finally {
      setIsDeleting(false);
      setDeleteTarget(null);
    }
  };

  const handleSeedStarterPosts = async () => {
    if (!canWrite) return;
    try {
      setIsSeedingTemplates(true);
      for (const tpl of STARTER_BLOG_TEMPLATES) {
        await upsertBlogPost(tpl);
      }
      toast({
        title: 'Plantillas creadas como borrador',
        description: 'Edítalas y publícalas cuando estén listas para la Landing.',
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error al crear plantillas',
        description: err?.message || 'Verifica la conexión con Apps Script.',
      });
    } finally {
      setIsSeedingTemplates(false);
    }
  };

  const handleCopyPublicLink = async (slug: string) => {
    const url = buildBlogPublicHashUrl(slug);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedSlug(slug);
      window.setTimeout(() => setCopiedSlug(null), 1500);
      toast({ title: 'Enlace copiado', description: 'Listo para compartir con tus clientes.' });
    } catch {
      toast({ variant: 'destructive', title: 'No se pudo copiar el enlace' });
    }
  };

  // Cover upload / drag & drop
  const processCoverFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      toast({
        variant: 'destructive',
        title: 'Archivo inválido',
        description: 'Sube una imagen PNG, JPG o WebP.',
      });
      return;
    }
    try {
      setIsUploadingCover(true);
      const dataUrl = await compressImageToDataUrl(file, {
        maxDimension: 680,
        quality: 0.76,
      });
      if (dataUrl.length > 46000) {
        toast({
          variant: 'destructive',
          title: 'Imagen demasiado pesada para Sheets',
          description: 'Usa una imagen más pequeña o pega una URL externa (https://...).',
        });
        return;
      }
      updateDraft({ coverUrl: dataUrl });
      toast({ title: 'Portada cargada', description: 'Imagen optimizada y lista para guardar.' });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'No se pudo procesar la portada',
        description: err?.message || 'Error al comprimir imagen.',
      });
    } finally {
      setIsUploadingCover(false);
    }
  };

  const handleCoverFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void processCoverFile(file);
    e.target.value = '';
  };

  const handleCoverDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsCoverDragOver(false);
    const file = Array.from(e.dataTransfer.files || []).find((f) => f.type.startsWith('image/'));
    if (file) void processCoverFile(file);
  };

  // Markdown formatting helpers (selection-aware)
  const applyMarkdownWrap = (before: string, after = '', placeholder = 'texto') => {
    const el = textareaRef.current;
    if (!el) {
      updateDraft({ contentMd: `${draft.contentMd}${before}${placeholder}${after}` });
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const value = draft.contentMd;
    const selected = value.slice(start, end) || placeholder;
    const nextValue = `${value.slice(0, start)}${before}${selected}${after}${value.slice(end)}`;
    updateDraft({ contentMd: nextValue });

    requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + before.length;
      el.setSelectionRange(cursorStart, cursorStart + selected.length);
    });
  };

  const applyLinePrefix = (prefix: string, placeholder = 'Elemento') => {
    const el = textareaRef.current;
    if (!el) {
      updateDraft({ contentMd: `${draft.contentMd}\n${prefix}${placeholder}` });
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const value = draft.contentMd;
    const selected = value.slice(start, end);

    let replacement: string;
    if (selected) {
      replacement = selected
        .split('\n')
        .map((line) => `${prefix}${line}`)
        .join('\n');
    } else {
      const needsNewline = start > 0 && value[start - 1] !== '\n';
      replacement = `${needsNewline ? '\n' : ''}${prefix}${placeholder}`;
    }

    const nextValue = `${value.slice(0, start)}${replacement}${value.slice(end)}`;
    updateDraft({ contentMd: nextValue });

    requestAnimationFrame(() => {
      el.focus();
      const pos = start + replacement.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const insertSnippetAtCursor = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      updateDraft({ contentMd: `${draft.contentMd}${snippet}` });
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const value = draft.contentMd;
    const nextValue = `${value.slice(0, start)}${snippet}${value.slice(end)}`;
    updateDraft({ contentMd: nextValue });

    requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleEditorKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;
    const key = e.key.toLowerCase();
    if (key === 'b') {
      e.preventDefault();
      applyMarkdownWrap('**', '**', 'texto en negrita');
    } else if (key === 'i') {
      e.preventDefault();
      applyMarkdownWrap('*', '*', 'texto en cursiva');
    } else if (key === 'k') {
      e.preventDefault();
      setInsertLabel('');
      setInsertUrl('https://');
      setInsertDialog('link');
    } else if (key === 's') {
      e.preventDefault();
      void handleSavePost();
    }
  };

  const handleConfirmInsertMedia = () => {
    const rawUrl = insertUrl.trim();
    if (!rawUrl) return;
    if (insertDialog === 'link') {
      const text = insertLabel.trim() || rawUrl;
      insertSnippetAtCursor(`[${text}](${rawUrl})`);
    } else if (insertDialog === 'image') {
      const normalizedUrl = normalizeDriveImageUrl(rawUrl);
      const alt = insertLabel.trim() || 'Imagen ilustrativa';
      insertSnippetAtCursor(`\n\n![${alt}](${normalizedUrl})\n\n`);
      if (normalizedUrl !== rawUrl) {
        toast({
          title: 'Enlace de Google Drive convertido',
          description: 'Asegúrate de que el archivo esté compartido como "Cualquier persona con el enlace".',
        });
      }
    }
    setInsertDialog(null);
    setInsertLabel('');
    setInsertUrl('');
  };

  // ============================================================================
  // RENDER: EDITOR MODE (GITHUB + NOTION STYLE)
  // ============================================================================
  if (viewMode === 'editor') {
    const previewDate = formatBlogDate(draft.publishedAt || new Date().toISOString());
    const effectiveSlug = slugifyBlogTitle(draft.slug || draft.title);

    return (
      <div className="mx-auto w-full max-w-[1440px] space-y-4 pb-12">
        {/* Top Editor Action Bar */}
        <div className="sticky top-[65px] z-30 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card/95 backdrop-blur px-4 py-2.5 shadow-sm">
          <div className="flex items-center gap-2 min-w-0">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-9 px-2.5"
              onClick={handleRequestBackToList}
            >
              <ArrowLeft className="h-4 w-4 mr-1.5" /> Publicaciones
            </Button>
            <div className="hidden sm:flex items-center gap-2 text-xs text-muted-foreground border-l border-border pl-3">
              <span className="font-medium text-foreground">{STATUS_LABELS[draft.status]}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{editorStats.readMinutes} min lectura</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{editorStats.words} palabras</span>
              {isDirty && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-600 dark:text-amber-400 font-medium">
                    Sin guardar
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Segmented View Switcher: Write | Split | Preview */}
            <div className="inline-flex items-center rounded-lg border border-border bg-muted/60 p-0.5">
              <button
                type="button"
                onClick={() => setPaneMode('write')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  paneMode === 'write'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Pencil className="h-3.5 w-3.5" /> Escribir
              </button>
              <button
                type="button"
                onClick={() => setPaneMode('split')}
                className={`hidden md:inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  paneMode === 'split'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" /> Dividida
              </button>
              <button
                type="button"
                onClick={() => setPaneMode('preview')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  paneMode === 'preview'
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <Eye className="h-3.5 w-3.5" /> Vista previa
              </button>
            </div>

            <Button
              type="button"
              variant={showMetaPanel ? 'secondary' : 'outline'}
              size="sm"
              className="h-9 text-xs"
              onClick={() => setShowMetaPanel((prev) => !prev)}
            >
              <PanelRight className="h-3.5 w-3.5 mr-1.5" />
              Propiedades
            </Button>

            {draft.id && draft.status === 'PUBLISHED' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 text-xs"
                onClick={() => navigate(`/blog/${effectiveSlug}`)}
              >
                <ExternalLink className="h-3.5 w-3.5 mr-1.5" /> Ver en vivo
              </Button>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 text-xs"
              disabled={isSaving || !canWrite}
              onClick={() => void handleSavePost('DRAFT')}
            >
              {isSaving ? (
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5 mr-1.5" />
              )}
              Guardar borrador
            </Button>

            <Button
              type="button"
              size="sm"
              className="h-9 text-xs font-semibold"
              disabled={isSaving || !canWrite}
              onClick={() => void handleSavePost('PUBLISHED')}
            >
              {isSaving ? (
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5 mr-1.5" />
              )}
              {draft.status === 'PUBLISHED' ? 'Actualizar publicado' : 'Publicar'}
            </Button>
          </div>
        </div>

        {/* Main Workspace: Editor/Preview + Collapsible Metadata Sidebar */}
        <div className="flex flex-col xl:flex-row gap-5 items-start">
          {/* Document Writing / Preview Area */}
          <div className="flex-1 w-full min-w-0 rounded-2xl border border-border bg-card overflow-hidden shadow-xs">
            {/* Title + Slug Header (Notion-like) */}
            <div className="border-b border-border/70 px-5 sm:px-7 py-5 space-y-2">
              <input
                type="text"
                value={draft.title}
                onChange={(e) => {
                  const nextTitle = e.target.value;
                  updateDraft({
                    title: nextTitle,
                    slug: draft.slugManuallyEdited ? draft.slug : slugifyBlogTitle(nextTitle),
                  });
                }}
                placeholder="Título de la novedad o artículo..."
                className="w-full bg-transparent font-belanosima text-2xl sm:text-3xl font-bold text-foreground placeholder:text-muted-foreground/50 focus:outline-none"
              />
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span>{draft.category || 'Normativa'}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-[11px] truncate">/blog/{effectiveSlug}</span>
                <span aria-hidden="true">·</span>
                <span>{draft.author || 'Equipo CFBra!nd'}</span>
              </div>
            </div>

            {/* Markdown Formatting Toolbar (visible in write or split) */}
            {paneMode !== 'preview' && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-muted/30 px-4 py-2">
                <div className="flex flex-wrap items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    title="Título H2"
                    onClick={() => applyLinePrefix('## ', 'Subtítulo')}
                  >
                    <Heading2 className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    title="Subtítulo H3"
                    onClick={() => applyLinePrefix('### ', 'Sección')}
                  >
                    <Heading3 className="h-4 w-4" />
                  </Button>
                  <div className="mx-1 h-4 w-px bg-border" />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    title="Negrita (Ctrl+B)"
                    onClick={() => applyMarkdownWrap('**', '**', 'negrita')}
                  >
                    <Bold className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    title="Cursiva (Ctrl+I)"
                    onClick={() => applyMarkdownWrap('*', '*', 'cursiva')}
                  >
                    <Italic className="h-4 w-4" />
                  </Button>
                  <div className="mx-1 h-4 w-px bg-border" />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    title="Lista con viñetas"
                    onClick={() => applyLinePrefix('- ', 'Punto clave')}
                  >
                    <List className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    title="Lista numerada"
                    onClick={() => applyLinePrefix('1. ', 'Paso')}
                  >
                    <ListOrdered className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    title="Lista de tareas"
                    onClick={() => applyLinePrefix('- [ ] ', 'Tarea pendiente')}
                  >
                    <CheckSquare className="h-4 w-4" />
                  </Button>
                  <div className="mx-1 h-4 w-px bg-border" />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    title="Cita o nota normativa"
                    onClick={() => applyLinePrefix('> ', 'Nota normativa importante')}
                  >
                    <Quote className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    title="Insertar tabla"
                    onClick={() => insertSnippetAtCursor(QUICK_BLOCK_SNIPPETS[0].markdown)}
                  >
                    <Table2 className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    title="Insertar enlace (Ctrl+K)"
                    onClick={() => {
                      setInsertLabel('');
                      setInsertUrl('https://');
                      setInsertDialog('link');
                    }}
                  >
                    <Link2 className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    title="Insertar imagen por URL"
                    onClick={() => {
                      setInsertLabel('');
                      setInsertUrl('https://');
                      setInsertDialog('image');
                    }}
                  >
                    <ImageIcon className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    title="Línea separadora"
                    onClick={() => insertSnippetAtCursor('\n\n---\n\n')}
                  >
                    <Minus className="h-4 w-4" />
                  </Button>
                </div>

                {/* Quick Notion-style block presets */}
                <div className="flex items-center gap-1.5">
                  <Select
                    value=""
                    onValueChange={(val: string) => {
                      const found = QUICK_BLOCK_SNIPPETS.find((s) => s.id === val);
                      if (found) insertSnippetAtCursor(found.markdown);
                    }}
                  >
                    <SelectTrigger className="h-8 w-[180px] text-xs">
                      <SelectValue placeholder="+ Insertar bloque..." />
                    </SelectTrigger>
                    <SelectContent>
                      {QUICK_BLOCK_SNIPPETS.map((snippet) => (
                        <SelectItem key={snippet.id} value={snippet.id}>
                          {snippet.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}

            {/* Split / Single Content Panes */}
            <div
              className={`grid min-h-[560px] ${
                paneMode === 'split' ? 'grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-border' : 'grid-cols-1'
              }`}
            >
              {/* Write Pane */}
              {paneMode !== 'preview' && (
                <div className="flex flex-col">
                  <textarea
                    ref={textareaRef}
                    value={draft.contentMd}
                    onChange={(e) => updateDraft({ contentMd: e.target.value })}
                    onKeyDown={handleEditorKeyDown}
                    placeholder={`Escribe tu artículo en Markdown...\n\n## Subtítulo principal\nExplica la novedad de seguridad social con claridad.\n\n- Punto clave 1\n- Punto clave 2\n\n> **Nota:** Puedes usar tablas, enlaces, listas y negritas.`}
                    className="min-h-[560px] w-full flex-1 resize-none bg-transparent p-5 sm:p-6 font-mono text-[13.5px] leading-relaxed text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
                  />
                  <div className="flex items-center justify-between border-t border-border/60 bg-muted/20 px-5 py-2 text-[11px] text-muted-foreground tabular-nums">
                    <span>Markdown GFM · Atajos: Ctrl+B, Ctrl+I, Ctrl+K, Ctrl+S</span>
                    <span className={editorStats.chars > 44000 ? 'text-destructive font-semibold' : ''}>
                      {editorStats.chars.toLocaleString('es-CO')} / 48.000 caracteres
                    </span>
                  </div>
                </div>
              )}

              {/* Live Editorial Preview Pane */}
              {paneMode !== 'write' && (
                <div className="bg-[#FDFBF7] text-[#2B1B1B] p-6 sm:p-8 overflow-y-auto max-h-[760px]">
                  <div className="mx-auto max-w-2xl space-y-6">
                    <div className="flex items-center gap-2 text-xs text-[#73645E]">
                      <span className="font-semibold text-[#641E1E]">
                        {draft.category || 'Normativa'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{previewDate}</span>
                      <span aria-hidden="true">·</span>
                      <span>{editorStats.readMinutes} min lectura</span>
                    </div>

                    <h1 className="font-belanosima text-3xl sm:text-4xl font-bold leading-tight text-[#2B1B1B] [text-wrap:balance]">
                      {draft.title || 'Título de vista previa'}
                    </h1>

                    {draft.excerpt && (
                      <p className="text-base leading-relaxed text-[#5C4E49]">{draft.excerpt}</p>
                    )}

                    <BlogCoverMedia
                      src={draft.coverUrl}
                      title={draft.title || 'Portada del artículo'}
                      category={draft.category}
                      className="aspect-[16/9] w-full rounded-2xl"
                    />

                    <div className="pt-2">
                      <MarkdownRenderer content={draft.contentMd} variant="editorial" />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Properties Sidebar */}
          {showMetaPanel && (
            <aside className="w-full xl:w-[340px] shrink-0 rounded-2xl border border-border bg-card p-5 space-y-5 shadow-xs">
              <div className="flex items-center justify-between border-b border-border/60 pb-3">
                <h2 className="text-sm font-semibold text-foreground">Propiedades del artículo</h2>
                <span className="text-xs text-muted-foreground">{STATUS_LABELS[draft.status]}</span>
              </div>

              {/* Estado y Destacado */}
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Estado de publicación</Label>
                  <Select
                    value={draft.status}
                    onValueChange={(v: string) => updateDraft({ status: v as BlogPostStatus })}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="DRAFT">Borrador (solo interno)</SelectItem>
                      <SelectItem value="PUBLISHED">Publicado (visible en Landing y /blog)</SelectItem>
                      <SelectItem value="ARCHIVED">Archivado (oculto)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-border p-3">
                  <div>
                    <p className="text-xs font-semibold text-foreground">Artículo destacado</p>
                    <p className="text-[11px] text-muted-foreground">
                      Aparece primero en el blog y la Landing
                    </p>
                  </div>
                  <Switch
                    checked={draft.featured}
                    onCheckedChange={(checked) => updateDraft({ featured: checked })}
                  />
                </div>
              </div>

              {/* Portada */}
              <div className="space-y-2 pt-2 border-t border-border/60">
                <div className="flex items-center justify-between">
                  <Label className="text-xs">Imagen de portada</Label>
                  {draft.coverUrl && (
                    <button
                      type="button"
                      onClick={() => updateDraft({ coverUrl: '' })}
                      className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                    >
                      <X className="h-3 w-3" /> Quitar
                    </button>
                  )}
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsCoverDragOver(true);
                  }}
                  onDragLeave={() => setIsCoverDragOver(false)}
                  onDrop={handleCoverDrop}
                  className={`rounded-xl border border-dashed p-3 transition-colors ${
                    isCoverDragOver
                      ? 'border-primary bg-primary/10'
                      : 'border-border bg-muted/20'
                  }`}
                >
                  <input
                    ref={coverInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleCoverFileInput}
                  />
                  <BlogCoverMedia
                    src={draft.coverUrl}
                    title={draft.title || 'Vista previa portada'}
                    category={draft.category}
                    compact
                    className="aspect-[16/9] w-full rounded-lg mb-2.5"
                  />
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="h-8 flex-1 text-xs"
                      disabled={isUploadingCover}
                      onClick={() => coverInputRef.current?.click()}
                    >
                      {isUploadingCover ? (
                        <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5 mr-1.5" />
                      )}
                      Subir portada
                    </Button>
                  </div>
                </div>

                <Input
                  value={draft.coverUrl.startsWith('data:image/') ? '' : draft.coverUrl}
                  onChange={(e) => {
                    const raw = e.target.value;
                    const normalized = normalizeDriveImageUrl(raw);
                    updateDraft({ coverUrl: normalized });
                    if (normalized && normalized !== raw.trim()) {
                      toast({
                        title: 'Enlace de Google Drive convertido',
                        description:
                          'Verifica que la imagen esté compartida como "Cualquier persona con el enlace".',
                      });
                    }
                  }}
                  placeholder={
                    draft.coverUrl.startsWith('data:image/')
                      ? 'Portada local optimizada cargada (o pega URL / link de Drive)'
                      : 'Pega una URL https:// o enlace de Google Drive...'
                  }
                  className="h-9 text-xs"
                />
                {extractGoogleDriveFileId(draft.coverUrl) && (
                  <p className="text-[11px] text-muted-foreground">
                    Imagen desde Google Drive detectada. Debe tener permiso público ("Cualquier persona con el enlace").
                  </p>
                )}
              </div>

              {/* Categoría y Slug */}
              <div className="space-y-3 pt-2 border-t border-border/60">
                <div className="space-y-1.5">
                  <Label className="text-xs">Categoría</Label>
                  <Select
                    value={availableCategories.includes(draft.category) ? draft.category : 'Normativa'}
                    onValueChange={(v: string) => updateDraft({ category: v })}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {availableCategories.map((cat) => (
                        <SelectItem key={cat} value={cat}>
                          {cat}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">URL amigable (slug)</Label>
                  <Input
                    value={draft.slug}
                    onChange={(e) =>
                      updateDraft({
                        slug: e.target.value,
                        slugManuallyEdited: true,
                      })
                    }
                    placeholder="nuevo-smmlv-2026"
                    className="h-9 font-mono text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Resumen para la Landing</Label>
                  <Textarea
                    value={draft.excerpt}
                    onChange={(e) => updateDraft({ excerpt: e.target.value })}
                    placeholder="Breve resumen de 1–2 líneas que aparecerá en la tarjeta de Novedades..."
                    className="min-h-[76px] text-xs"
                    maxLength={320}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Etiquetas (separadas por coma)</Label>
                  <Input
                    value={draft.tagsInput}
                    onChange={(e) => updateDraft({ tagsInput: e.target.value })}
                    placeholder="SMMLV, PILA, Independientes"
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">Autor</Label>
                  <Input
                    value={draft.author}
                    onChange={(e) => updateDraft({ author: e.target.value })}
                    placeholder="Equipo CFBra!nd"
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              {draft.id && canDelete && (
                <div className="pt-3 border-t border-border/60 flex items-center justify-between gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-xs text-muted-foreground hover:text-foreground"
                    disabled={isSaving}
                    onClick={() => void handleSavePost('ARCHIVED')}
                  >
                    <Archive className="h-3.5 w-3.5 mr-1.5" /> Archivar
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                    onClick={() => {
                      const current = blogPosts.find((p) => p.id === draft.id);
                      if (current) setDeleteTarget(current);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5 mr-1.5" /> Eliminar
                  </Button>
                </div>
              )}
            </aside>
          )}
        </div>

        {/* Insert Link / Image Dialog */}
        <Dialog
          open={insertDialog !== null}
          onOpenChange={(open: boolean) => {
            if (!open) setInsertDialog(null);
          }}
        >
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>
                {insertDialog === 'image' ? 'Insertar imagen en el texto' : 'Insertar enlace'}
              </DialogTitle>
              <DialogDescription>
                {insertDialog === 'image'
                  ? 'Ingresa una URL pública (https://...) o un enlace normal de Google Drive (se convierte automáticamente).'
                  : 'Ingresa el texto visible y la dirección del enlace.'}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 py-2">
              <div className="space-y-1.5">
                <Label className="text-xs">
                  {insertDialog === 'image' ? 'Descripción (alt)' : 'Texto del enlace'}
                </Label>
                <Input
                  value={insertLabel}
                  onChange={(e) => setInsertLabel(e.target.value)}
                  placeholder={insertDialog === 'image' ? 'Tabla de aportes 2026' : 'Consultar decreto'}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">URL</Label>
                <Input
                  value={insertUrl}
                  onChange={(e) => setInsertUrl(e.target.value)}
                  placeholder={
                    insertDialog === 'image'
                      ? 'https://drive.google.com/file/d/... o https://...'
                      : 'https://...'
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleConfirmInsertMedia();
                    }
                  }}
                />
                {insertDialog === 'image' && extractGoogleDriveFileId(insertUrl) && (
                  <p className="text-[11px] text-muted-foreground">
                    Enlace de Google Drive detectado: se insertará como imagen directa automáticamente.
                  </p>
                )}
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setInsertDialog(null)}>
                Cancelar
              </Button>
              <Button type="button" onClick={handleConfirmInsertMedia} disabled={!insertUrl.trim()}>
                Insertar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Confirm Leave Unsaved Changes */}
        <Dialog open={confirmLeaveOpen} onOpenChange={setConfirmLeaveOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>¿Salir sin guardar?</DialogTitle>
              <DialogDescription>
                Tienes cambios sin guardar en este artículo. Si sales ahora, se perderán los cambios locales.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setConfirmLeaveOpen(false)}>
                Seguir editando
              </Button>
              <Button
                type="button"
                variant="destructive"
                onClick={() => {
                  setConfirmLeaveOpen(false);
                  setIsDirty(false);
                  setViewMode('list');
                }}
              >
                Descartar y volver
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Confirm Delete */}
        <Dialog
          open={deleteTarget !== null}
          onOpenChange={(open: boolean) => {
            if (!open) setDeleteTarget(null);
          }}
        >
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>¿Eliminar publicación?</DialogTitle>
              <DialogDescription>
                Se eliminará "{deleteTarget?.title}" y dejará de ser visible en el blog y la Landing.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setDeleteTarget(null)}>
                Cancelar
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
              >
                {isDeleting ? 'Eliminando...' : 'Eliminar'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    );
  }

  // ============================================================================
  // RENDER: LIST MODE (GESTOR DE NOVEDADES)
  // ============================================================================
  return (
    <PageLayout
      title="Blog y Novedades"
      subtitle="Redacta artículos en Markdown, previsualiza el diseño editorial y publícalos directo en tu Landing."
      onBackRoute="/app/dashboard"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-10 text-xs sm:text-sm"
            onClick={() => navigate('/blog')}
          >
            <Globe className="h-4 w-4 mr-1.5" /> Ver blog público
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-10 text-xs sm:text-sm"
            disabled={isLoadingBlogPosts}
            onClick={() => void handleSyncRefresh()}
          >
            <RefreshCw className={`h-4 w-4 mr-1.5 ${isLoadingBlogPosts ? 'animate-spin' : ''}`} />
            Sincronizar
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-10 text-xs sm:text-sm font-semibold"
            disabled={!canWrite}
            onClick={handleOpenNew}
          >
            <Plus className="h-4 w-4 mr-1.5" /> Nueva publicación
          </Button>
        </div>
      }
    >
      {blogSyncError && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs sm:text-sm text-foreground flex flex-wrap items-center justify-between gap-2">
          <span>
            No se pudo sincronizar con Apps Script ({blogSyncError}). Verifica haber actualizado tu despliegue con <code className="font-mono">12_BlogService.gs</code>.
          </span>
          <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={() => void handleSyncRefresh()}>
            Reintentar
          </Button>
        </div>
      )}

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border bg-muted/50 p-1">
          {(
            [
              { key: 'ALL', label: `Todas (${counts.all})` },
              { key: 'PUBLISHED', label: `Publicadas (${counts.published})` },
              { key: 'DRAFT', label: `Borradores (${counts.draft})` },
              { key: 'ARCHIVED', label: `Archivadas (${counts.archived})` },
            ] as Array<{ key: StatusFilter; label: string }>
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                statusFilter === tab.key
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por título o etiqueta..."
              className="h-10 pl-9 text-sm"
            />
          </div>
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="h-10 w-full sm:w-44 text-xs">
              <SelectValue placeholder="Categoría" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Todas las categorías</SelectItem>
              {availableCategories.map((cat) => (
                <SelectItem key={cat} value={cat}>
                  {cat}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Posts List */}
      {isLoadingBlogPosts && blogPosts.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div key={n} className="rounded-2xl border border-border bg-card p-5 space-y-4 animate-pulse">
              <div className="aspect-[16/9] rounded-xl bg-muted" />
              <div className="h-4 w-1/3 rounded bg-muted" />
              <div className="h-6 w-4/5 rounded bg-muted" />
              <div className="h-4 w-full rounded bg-muted" />
            </div>
          ))}
        </div>
      ) : blogPosts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card/50 px-6 py-16 text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <FileText className="h-7 w-7" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="font-belanosima text-2xl font-bold text-foreground">
              Aún no hay publicaciones
            </h3>
            <p className="text-sm text-muted-foreground">
              Crea tu primera novedad con el editor Markdown o carga las 2 plantillas base (SMMLV e Independientes) como borrador.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Button type="button" onClick={handleOpenNew} disabled={!canWrite}>
              <Plus className="h-4 w-4 mr-1.5" /> Escribir primer artículo
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={!canWrite || isSeedingTemplates}
              onClick={() => void handleSeedStarterPosts()}
            >
              {isSeedingTemplates ? (
                <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4 mr-1.5" />
              )}
              Cargar 2 plantillas iniciales
            </Button>
          </div>
        </div>
      ) : filteredPosts.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card px-6 py-12 text-center space-y-2">
          <p className="text-sm font-medium text-foreground">No hay publicaciones con esos filtros.</p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setStatusFilter('ALL');
              setCategoryFilter('ALL');
              setSearchQuery('');
            }}
          >
            Limpiar filtros
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredPosts.map((post) => {
            const isPublished = post.status === 'PUBLISHED';
            return (
              <article
                key={post.id}
                className="group flex flex-col rounded-2xl border border-border bg-card overflow-hidden transition-shadow hover:shadow-md"
              >
                <div className="cursor-pointer" onClick={() => handleOpenEdit(post)}>
                  <BlogCoverMedia
                    src={post.coverUrl}
                    title={post.title}
                    category={post.category}
                    compact
                    className="aspect-[16/9] w-full"
                  />
                </div>

                <div className="flex flex-1 flex-col p-5 space-y-3">
                  {/* Quiet unboxed metadata line */}
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <div className="flex items-center gap-1.5 min-w-0 truncate">
                      <span
                        className={`font-semibold ${
                          isPublished
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : post.status === 'ARCHIVED'
                              ? 'text-muted-foreground'
                              : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {STATUS_LABELS[post.status]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{post.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums whitespace-nowrap">
                        {post.readTimeMinutes} min
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleQuickToggleFeatured(post)}
                      disabled={!canWrite}
                      title={post.featured ? 'Quitar destacado' : 'Destacar publicación'}
                      className={`p-1 rounded-md transition-colors ${
                        post.featured
                          ? 'text-amber-500'
                          : 'text-muted-foreground/50 hover:text-amber-500'
                      }`}
                    >
                      <Star className={`h-4 w-4 ${post.featured ? 'fill-current' : ''}`} />
                    </button>
                  </div>

                  <div className="space-y-1.5 flex-1">
                    <h3
                      onClick={() => handleOpenEdit(post)}
                      className="cursor-pointer font-belanosima text-xl font-bold leading-snug text-foreground group-hover:text-primary transition-colors line-clamp-2"
                    >
                      {post.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-muted-foreground line-clamp-2 leading-relaxed">
                      {post.excerpt || 'Sin resumen definido.'}
                    </p>
                  </div>

                  <div className="text-[11px] text-muted-foreground pt-1 tabular-nums">
                    {isPublished && post.publishedAt
                      ? `Publicado el ${formatBlogDate(post.publishedAt)}`
                      : `Editado el ${formatBlogDate(post.updatedAt || post.createdAt)}`}
                  </div>

                  {/* Action Footer */}
                  <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-3">
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="h-8 px-3 text-xs"
                        onClick={() => handleOpenEdit(post)}
                      >
                        <Pencil className="h-3.5 w-3.5 mr-1.5" /> Editar
                      </Button>
                      {canWrite && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 px-2.5 text-xs"
                          onClick={() => void handleQuickToggleStatus(post)}
                        >
                          {isPublished ? 'Ocultar' : 'Publicar'}
                        </Button>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      {isPublished && (
                        <>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            title="Copiar enlace público"
                            onClick={() => void handleCopyPublicLink(post.slug)}
                          >
                            {copiedSlug === post.slug ? (
                              <Check className="h-3.5 w-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            title="Abrir artículo público"
                            onClick={() => navigate(`/blog/${post.slug}`)}
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Button>
                        </>
                      )}
                      {canDelete && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                          title="Eliminar publicación"
                          onClick={() => setDeleteTarget(post)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Confirm Delete Dialog */}
      <Dialog
        open={deleteTarget !== null}
        onOpenChange={(open: boolean) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>¿Eliminar publicación?</DialogTitle>
            <DialogDescription>
              Se eliminará "{deleteTarget?.title}" de Google Sheets y dejará de mostrarse en la Landing.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setDeleteTarget(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isDeleting}
              onClick={() => void handleConfirmDelete()}
            >
              {isDeleting ? 'Eliminando...' : 'Eliminar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageLayout>
  );
};
