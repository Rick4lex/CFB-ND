import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertCircle,
  Briefcase,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  LayoutGrid,
  List,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  StickyNote,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { PageLayout } from '../components/layout/Layout';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
} from '../components/ui/Shared';
import { CodeFakerPreviewCover } from '../components/features/CodeFakerPreviewCover';
import { CodeFakerAppModal } from '../components/features/CodeFakerAppModal';
import { useAppStore } from '../lib/store';
import type { CodeFakerApp } from '../lib/types';
import {
  buildFaviconUrl,
  fetchOpenGraphPreview,
  isSafePublicHttpUrl,
  normalizeCodeFakerTags,
  validatePublicHttpUrl,
} from '../lib/services/openGraphService';

type ViewMode = 'cards' | 'list';

const VIEW_MODE_STORAGE_KEY = 'cfbnd_codefaker_view_mode';

const normalizeSearch = (val: string) =>
  val
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const formatShortDate = (iso?: string): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

export const CodeFakerAppsView = () => {
  const codeFakerApps = useAppStore((s) => s.codeFakerApps);
  const isLoading = useAppStore((s) => s.isLoadingCodeFakerApps);
  const syncError = useAppStore((s) => s.codeFakerSyncError);
  const authSession = useAppStore((s) => s.authSession);
  const syncCodeFakerAppsFromGas = useAppStore((s) => s.syncCodeFakerAppsFromGas);
  const upsertCodeFakerApp = useAppStore((s) => s.upsertCodeFakerApp);
  const deleteCodeFakerApp = useAppStore((s) => s.deleteCodeFakerApp);
  const bulkImportCodeFakerApps = useAppStore((s) => s.bulkImportCodeFakerApps);

  const role = authSession?.role || 'VIEWER';
  const canEdit = role === 'ADMIN' || role === 'OPERATOR';
  const canAdmin = role === 'ADMIN';

  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    try {
      const saved = localStorage.getItem(VIEW_MODE_STORAGE_KEY);
      return saved === 'list' ? 'list' : 'cards';
    } catch {
      return 'cards';
    }
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('ALL');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingApp, setEditingApp] = useState<CodeFakerApp | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CodeFakerApp | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Import JSON state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    fileName: string;
    validApps: Partial<CodeFakerApp>[];
    invalidCount: number;
  } | null>(null);
  const [isImporting, setIsImporting] = useState(false);

  // Sincronización automática en segundo plano al entrar (la copia local ya se muestra al instante)
  useEffect(() => {
    syncCodeFakerAppsFromGas(false).catch(() => {
      // El error queda reflejado en syncError si la hoja aún no fue desplegada
    });
  }, [syncCodeFakerAppsFromGas]);

  const handleSetViewMode = (mode: ViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem(VIEW_MODE_STORAGE_KEY, mode);
    } catch {
      // Ignorar
    }
  };

  // Etiquetas dinámicas con conteo
  const { uniqueTags, tagCounts } = useMemo(() => {
    const counts = new Map<string, number>();
    const canonicalLabel = new Map<string, string>();

    for (const app of codeFakerApps) {
      const seenInApp = new Set<string>();
      for (const tag of app.tags || []) {
        const key = normalizeSearch(tag);
        if (!key || seenInApp.has(key)) continue;
        seenInApp.add(key);
        if (!canonicalLabel.has(key)) canonicalLabel.set(key, tag);
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    }

    const sorted = Array.from(canonicalLabel.entries())
      .map(([key, label]) => ({ key, label, count: counts.get(key) || 0 }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }));

    return {
      uniqueTags: sorted.map((t) => t.label),
      tagCounts: sorted,
    };
  }, [codeFakerApps]);

  // Si la etiqueta filtrada desapareció tras eliminar/editar, regresar a Todas
  useEffect(() => {
    if (selectedTag !== 'ALL') {
      const stillExists = tagCounts.some((t) => t.key === selectedTag);
      if (!stillExists) setSelectedTag('ALL');
    }
  }, [selectedTag, tagCounts]);

  const filteredApps = useMemo(() => {
    const q = normalizeSearch(searchQuery);
    return codeFakerApps.filter((app) => {
      if (selectedTag !== 'ALL') {
        const hasTag = (app.tags || []).some((t) => normalizeSearch(t) === selectedTag);
        if (!hasTag) return false;
      }
      if (!q) return true;
      const haystack = normalizeSearch(
        [
          app.ogTitle,
          app.ogDescription,
          app.domain,
          app.url,
          app.clientOrProject,
          (app.tags || []).join(' '),
          app.notes,
        ].join(' ')
      );
      return haystack.includes(q);
    });
  }, [codeFakerApps, searchQuery, selectedTag]);

  const handleManualSync = async () => {
    setFeedback(null);
    try {
      const fresh = await syncCodeFakerAppsFromGas(true);
      setFeedback({
        type: 'success',
        text: `Catálogo sincronizado con Google Sheets (${fresh.length} apps).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al sincronizar con Google Sheets.',
      });
    }
  };

  const handleOpenCreate = () => {
    setEditingApp(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (app: CodeFakerApp) => {
    setEditingApp(app);
    setIsModalOpen(true);
  };

  const handleSaveApp = async (payload: Partial<CodeFakerApp>) => {
    setFeedback(null);
    const saved = await upsertCodeFakerApp(payload);
    setFeedback({
      type: 'success',
      text: editingApp
        ? `"${saved.ogTitle || saved.domain}" actualizada y guardada en Google Sheets.`
        : `"${saved.ogTitle || saved.domain}" agregada al portafolio CodeFaker.`,
    });
  };

  const handleRefreshOg = async (app: CodeFakerApp) => {
    if (!canEdit || refreshingId) return;
    setFeedback(null);
    setRefreshingId(app.id);
    try {
      const preview = await fetchOpenGraphPreview(app.url, { canUseGas: canEdit });
      await upsertCodeFakerApp({
        ...app,
        url: preview.url,
        domain: preview.domain,
        ogTitle: preview.ogTitle || app.ogTitle,
        ogDescription: preview.ogDescription || app.ogDescription,
        ogImage: preview.ogImage || app.ogImage,
        ogFavicon: preview.ogFavicon || app.ogFavicon,
      });
      setFeedback({
        type: 'success',
        text: `Vista previa Open Graph actualizada para ${app.domain}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo refrescar la vista previa Open Graph.',
      });
    } finally {
      setRefreshingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    setFeedback(null);
    const title = deleteTarget.ogTitle || deleteTarget.domain;
    try {
      await deleteCodeFakerApp(deleteTarget.id);
      setDeleteTarget(null);
      setFeedback({
        type: 'success',
        text: `"${title}" eliminada del catálogo.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo eliminar la aplicación.',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const handleCopyUrl = async (app: CodeFakerApp) => {
    try {
      await navigator.clipboard.writeText(app.url);
      setCopiedId(app.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === app.id ? null : prev));
      }, 1800);
    } catch {
      setFeedback({ type: 'error', text: 'No se pudo copiar el enlace al portapapeles.' });
    }
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      source: 'CFBND CodeFakerApps',
      totalCount: codeFakerApps.length,
      apps: codeFakerApps,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `codefaker-apps-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFeedback(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const rawList = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { apps?: unknown[] }).apps)
          ? (parsed as { apps: unknown[] }).apps
          : null;

      if (!rawList || rawList.length === 0) {
        setFeedback({
          type: 'error',
          text: 'El archivo JSON debe contener un arreglo de aplicaciones o la propiedad "apps".',
        });
        return;
      }

      const validApps: Partial<CodeFakerApp>[] = [];
      let invalidCount = 0;

      for (const item of rawList) {
        if (!item || typeof item !== 'object') {
          invalidCount++;
          continue;
        }
        const rec = item as Record<string, unknown>;
        const check = validatePublicHttpUrl(String(rec.url || ''));
        if (!check.valid) {
          invalidCount++;
          continue;
        }

        const rawOgImage = String(rec.ogImage || '').trim();
        const safeOgImage = rawOgImage && isSafePublicHttpUrl(rawOgImage) ? rawOgImage : '';
        const rawFavicon = String(rec.ogFavicon || '').trim();
        const safeFavicon =
          rawFavicon && isSafePublicHttpUrl(rawFavicon) ? rawFavicon : buildFaviconUrl(check.hostname);

        validApps.push({
          id: typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : undefined,
          url: check.normalizedUrl,
          domain: check.domain,
          ogTitle: String(rec.ogTitle || '').trim() || check.domain,
          ogDescription: String(rec.ogDescription || '').trim(),
          ogImage: safeOgImage,
          ogFavicon: safeFavicon,
          clientOrProject: String(rec.clientOrProject || '').trim(),
          tags: normalizeCodeFakerTags(
            Array.isArray(rec.tags)
              ? (rec.tags as string[])
              : typeof rec.tags === 'string'
                ? rec.tags
                : []
          ),
          notes: String(rec.notes || '').trim(),
          createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : undefined,
        });
      }

      if (validApps.length === 0) {
        setFeedback({
          type: 'error',
          text: 'Ningún registro del archivo JSON tiene una URL pública http(s) válida.',
        });
        return;
      }

      setPendingImport({
        fileName: file.name,
        validApps,
        invalidCount,
      });
    } catch {
      setFeedback({
        type: 'error',
        text: 'No se pudo leer el archivo JSON. Verifica que tenga un formato válido.',
      });
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingImport) return;
    setIsImporting(true);
    setFeedback(null);
    try {
      const summary = await bulkImportCodeFakerApps(pendingImport.validApps);
      setPendingImport(null);
      setFeedback({
        type: 'success',
        text: `Importación completada: ${summary.inserted} nuevas, ${summary.updated} actualizadas${
          summary.skipped > 0 ? `, ${summary.skipped} omitidas` : ''
        }.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error importando el catálogo a Google Sheets.',
      });
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <PageLayout
      title="Apps CodeFaker"
      subtitle="Portafolio interno de aplicaciones completadas con vista previa Open Graph sincronizado en Google Sheets."
      onBackRoute="/app/dashboard"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void handleManualSync()}
            disabled={isLoading}
            className="gap-1.5"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            Sincronizar
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportJson}
            disabled={codeFakerApps.length === 0}
            className="gap-1.5"
          >
            <Download className="h-4 w-4" />
            Exportar JSON
          </Button>
          {canAdmin && (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />
              <Button
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                className="gap-1.5"
              >
                <Upload className="h-4 w-4" />
                Importar JSON
              </Button>
            </>
          )}
          {canEdit && (
            <Button size="sm" onClick={handleOpenCreate} className="gap-1.5">
              <Plus className="h-4 w-4" />
              Agregar App
            </Button>
          )}
        </div>
      }
    >
      {/* Mensajes de estado o error de sincronización */}
      {feedback && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-destructive/40 bg-destructive/10 text-destructive'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" />
            )}
            <span className="break-words">{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="rounded p-1 hover:bg-black/5 dark:hover:bg-white/10"
            aria-label="Cerrar aviso"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {!feedback && syncError && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            Mostrando copia local. {syncError}
          </span>
        </div>
      )}

      {/* Barra de búsqueda, cambio de vista y filtros dinámicos por etiqueta */}
      <section className="space-y-4 rounded-2xl border border-border/70 bg-card p-4 sm:p-5 shadow-sm">
        <div className="flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
          <div className="relative flex-1 max-w-xl">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por título, URL, cliente, etiqueta o notas..."
              className="pl-10 pr-9"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Limpiar búsqueda"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between md:justify-end gap-3">
            <span className="text-xs font-medium text-muted-foreground tabular-nums">
              {filteredApps.length} {filteredApps.length === 1 ? 'app' : 'apps'}
              {filteredApps.length !== codeFakerApps.length ? ` de ${codeFakerApps.length}` : ''}
            </span>

            <div
              role="group"
              aria-label="Modo de visualización"
              className="inline-flex items-center rounded-lg border border-border bg-muted/50 p-1"
            >
              <button
                type="button"
                onClick={() => handleSetViewMode('cards')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  viewMode === 'cards'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Tarjetas
              </button>
              <button
                type="button"
                onClick={() => handleSetViewMode('list')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  viewMode === 'list'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                Lista
              </button>
            </div>
          </div>
        </div>

        {/* Filtros por etiqueta */}
        {tagCounts.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-border/50">
            <button
              type="button"
              onClick={() => setSelectedTag('ALL')}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                selectedTag === 'ALL'
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground'
              }`}
            >
              Todas
              <span className="opacity-75 tabular-nums">{codeFakerApps.length}</span>
            </button>
            {tagCounts.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setSelectedTag(selectedTag === t.key ? 'ALL' : t.key)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                  selectedTag === t.key
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground'
                }`}
              >
                <Tag className="h-3 w-3 opacity-70" />
                {t.label}
                <span className="opacity-75 tabular-nums">{t.count}</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* Contenido principal: Vacío / Tarjetas / Lista */}
      {codeFakerApps.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card/50 px-6 py-16 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            {isLoading ? <Loader2 className="h-7 w-7 animate-spin" /> : <Code2 className="h-7 w-7" />}
          </div>
          <h3 className="font-belanosima text-2xl font-bold text-foreground mb-2">
            {isLoading ? 'Cargando portafolio CodeFaker...' : 'Aún no hay apps registradas'}
          </h3>
          <p className="max-w-md text-sm text-muted-foreground mb-6">
            Agrega el enlace de las aplicaciones entregadas en tu servicio CodeFaker para previsualizar su Open Graph, organizarlas por cliente y abrirlas en un clic.
          </p>
          {canEdit && !isLoading && (
            <Button onClick={handleOpenCreate} className="gap-2">
              <Plus className="h-4 w-4" />
              Agregar primera App
            </Button>
          )}
        </div>
      ) : filteredApps.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-border/60 bg-card px-6 py-14 text-center">
          <Search className="h-8 w-8 text-muted-foreground/60 mb-3" />
          <h3 className="text-lg font-semibold text-foreground mb-1">Sin coincidencias</h3>
          <p className="text-sm text-muted-foreground mb-4">
            No encontramos aplicaciones que coincidan con tu búsqueda o etiqueta activa.
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSearchQuery('');
              setSelectedTag('ALL');
            }}
          >
            Limpiar filtros
          </Button>
        </div>
      ) : viewMode === 'cards' ? (
        /* ==================== VISTA TARJETAS ==================== */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredApps.map((app) => {
            const safeHref = isSafePublicHttpUrl(app.url) ? app.url : '';
            const isRefreshingThis = refreshingId === app.id;
            const visibleTags = (app.tags || []).slice(0, 4);
            const extraTagsCount = Math.max(0, (app.tags || []).length - visibleTags.length);

            return (
              <article
                key={app.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg"
              >
                {safeHref ? (
                  <a
                    href={safeHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block border-b border-border/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <CodeFakerPreviewCover
                      ogImage={app.ogImage}
                      ogFavicon={app.ogFavicon}
                      ogTitle={app.ogTitle}
                      domain={app.domain}
                    />
                  </a>
                ) : (
                  <div className="border-b border-border/60">
                    <CodeFakerPreviewCover
                      ogImage={app.ogImage}
                      ogFavicon={app.ogFavicon}
                      ogTitle={app.ogTitle}
                      domain={app.domain}
                    />
                  </div>
                )}

                <div className="flex flex-1 flex-col p-5 gap-3">
                  {/* Cliente / Proyecto y fecha */}
                  <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5 font-medium text-foreground/80 truncate">
                      <Briefcase className="h-3.5 w-3.5 shrink-0 text-primary" />
                      <span className="truncate">{app.clientOrProject || 'Proyecto CodeFaker'}</span>
                    </span>
                    {app.updatedAt && (
                      <span className="shrink-0 text-[11px] tabular-nums">
                        {formatShortDate(app.updatedAt)}
                      </span>
                    )}
                  </div>

                  {/* Título y descripción OG */}
                  <div className="space-y-1.5">
                    <h3 className="font-semibold text-lg leading-snug text-foreground line-clamp-2 group-hover:text-primary transition-colors">
                      {app.ogTitle || app.domain}
                    </h3>
                    {app.ogDescription && (
                      <p className="text-sm text-muted-foreground line-clamp-2 leading-relaxed">
                        {app.ogDescription}
                      </p>
                    )}
                  </div>

                  {/* Etiquetas */}
                  {visibleTags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {visibleTags.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setSelectedTag(normalizeSearch(tag))}
                          className="rounded-md border border-border/80 bg-muted/50 px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:border-primary/40 hover:text-foreground transition-colors"
                        >
                          {tag}
                        </button>
                      ))}
                      {extraTagsCount > 0 && (
                        <span className="rounded-md border border-border/60 bg-muted/30 px-2 py-0.5 text-[11px] text-muted-foreground">
                          +{extraTagsCount}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Notas internas */}
                  {app.notes && (
                    <div className="flex items-start gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                      <StickyNote className="h-3.5 w-3.5 shrink-0 mt-0.5 text-primary/70" />
                      <p className="line-clamp-2 leading-relaxed">{app.notes}</p>
                    </div>
                  )}

                  {/* Pie con botón de redireccionamiento y acciones */}
                  <div className="mt-auto flex items-center justify-between gap-2 pt-3 border-t border-border/50">
                    {safeHref ? (
                      <a
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-sm transition-all hover:bg-primary/90 active:scale-95"
                      >
                        Abrir App
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    ) : (
                      <span className="text-xs text-destructive">URL inválida</span>
                    )}

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleCopyUrl(app)}
                        title="Copiar enlace"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                      >
                        {copiedId === app.id ? (
                          <Check className="h-4 w-4 text-emerald-500" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </button>

                      {canEdit && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleRefreshOg(app)}
                            disabled={isRefreshingThis}
                            title="Refrescar vista previa Open Graph"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50 transition-colors"
                          >
                            <RefreshCw className={`h-4 w-4 ${isRefreshingThis ? 'animate-spin text-primary' : ''}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(app)}
                            title="Editar aplicación"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        </>
                      )}

                      {canAdmin && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(app)}
                          title="Eliminar aplicación"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        /* ==================== VISTA LISTA ==================== */
        <div className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/70 bg-card shadow-sm">
          {filteredApps.map((app) => {
            const safeHref = isSafePublicHttpUrl(app.url) ? app.url : '';
            const isRefreshingThis = refreshingId === app.id;

            return (
              <article
                key={app.id}
                className="group flex flex-col sm:flex-row items-stretch sm:items-center gap-4 p-4 transition-colors hover:bg-muted/30"
              >
                {/* Miniatura 16:9 */}
                {safeHref ? (
                  <a
                    href={safeHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full sm:w-44 shrink-0 overflow-hidden rounded-lg border border-border/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <CodeFakerPreviewCover
                      ogImage={app.ogImage}
                      ogFavicon={app.ogFavicon}
                      ogTitle={app.ogTitle}
                      domain={app.domain}
                      compact
                    />
                  </a>
                ) : (
                  <div className="w-full sm:w-44 shrink-0 overflow-hidden rounded-lg border border-border/60">
                    <CodeFakerPreviewCover
                      ogImage={app.ogImage}
                      ogFavicon={app.ogFavicon}
                      ogTitle={app.ogTitle}
                      domain={app.domain}
                      compact
                    />
                  </div>
                )}

                {/* Información central */}
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1 font-medium text-foreground/85">
                      <Briefcase className="h-3.5 w-3.5 text-primary" />
                      {app.clientOrProject || 'Proyecto CodeFaker'}
                    </span>
                    <span className="font-mono text-[11px] truncate max-w-[260px]">{app.domain}</span>
                    {app.updatedAt && (
                      <span className="text-[11px] tabular-nums">{formatShortDate(app.updatedAt)}</span>
                    )}
                  </div>

                  <h3 className="font-semibold text-base text-foreground group-hover:text-primary transition-colors truncate">
                    {app.ogTitle || app.domain}
                  </h3>

                  {app.ogDescription && (
                    <p className="text-xs text-muted-foreground line-clamp-1">{app.ogDescription}</p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {(app.tags || []).slice(0, 5).map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => setSelectedTag(normalizeSearch(tag))}
                        className="rounded border border-border/80 bg-muted/50 px-1.5 py-0.5 text-[11px] text-muted-foreground hover:border-primary/40 hover:text-foreground transition-colors"
                      >
                        {tag}
                      </button>
                    ))}
                    {app.notes && (
                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground truncate max-w-md">
                        <StickyNote className="h-3 w-3 shrink-0 text-primary/70" />
                        <span className="truncate">{app.notes}</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Acciones derechas */}
                <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-border/50">
                  {safeHref && (
                    <a
                      href={safeHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-sm transition-all hover:bg-primary/90 active:scale-95"
                    >
                      Abrir App
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleCopyUrl(app)}
                      title="Copiar enlace"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                    >
                      {copiedId === app.id ? (
                        <Check className="h-4 w-4 text-emerald-500" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </button>

                    {canEdit && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleRefreshOg(app)}
                          disabled={isRefreshingThis}
                          title="Refrescar Open Graph"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-50 transition-colors"
                        >
                          <RefreshCw className={`h-4 w-4 ${isRefreshingThis ? 'animate-spin text-primary' : ''}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(app)}
                          title="Editar"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      </>
                    )}

                    {canAdmin && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(app)}
                        title="Eliminar"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal Agregar / Editar */}
      <CodeFakerAppModal
        open={isModalOpen}
        onOpenChange={setIsModalOpen}
        editingApp={editingApp}
        availableTags={uniqueTags}
        canUseGasOg={canEdit}
        onSave={handleSaveApp}
      />

      {/* Diálogo de confirmación de borrado lógico (ADMIN) */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open: boolean) => !open && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Eliminar aplicación</DialogTitle>
            <DialogDescription>
              ¿Deseas quitar <strong>{deleteTarget?.ogTitle || deleteTarget?.domain}</strong> del portafolio CodeFaker?
              El registro se marcará como eliminado en Google Sheets.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 pt-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={isDeleting}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={() => void handleConfirmDelete()} disabled={isDeleting} className="gap-2">
              {isDeleting && <Loader2 className="h-4 w-4 animate-spin" />}
              Eliminar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Diálogo de confirmación de importación JSON (ADMIN) */}
      <Dialog open={Boolean(pendingImport)} onOpenChange={(open: boolean) => !open && setPendingImport(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Confirmar importación JSON</DialogTitle>
            <DialogDescription>
              Archivo seleccionado: <strong>{pendingImport?.fileName}</strong>
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 rounded-lg border border-border bg-muted/40 p-3.5 text-sm">
            <p>
              Aplicaciones válidas listas para sincronizar:{' '}
              <strong className="text-foreground">{pendingImport?.validApps.length ?? 0}</strong>
            </p>
            {(pendingImport?.invalidCount ?? 0) > 0 && (
              <p className="text-xs text-amber-600 dark:text-amber-400">
                Se omitirán {pendingImport?.invalidCount} registros con URL inválida o no permitida.
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              Los registros con el mismo ID se actualizarán y los nuevos se añadirán en una sola escritura por lotes a la pestaña <code>CodeFakerApps</code>.
            </p>
          </div>
          <DialogFooter className="gap-2 pt-2">
            <Button variant="outline" onClick={() => setPendingImport(null)} disabled={isImporting}>
              Cancelar
            </Button>
            <Button onClick={() => void handleConfirmImport()} disabled={isImporting} className="gap-2">
              {isImporting && <Loader2 className="h-4 w-4 animate-spin" />}
              Importar a Sheets
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageLayout>
  );
};
