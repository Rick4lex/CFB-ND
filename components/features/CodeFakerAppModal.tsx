import { useEffect, useState, type KeyboardEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import type { CodeFakerApp } from '../../lib/types';
import {
  buildFaviconUrl,
  fetchOpenGraphPreview,
  normalizeCodeFakerTags,
  validatePublicHttpUrl,
} from '../../lib/services/openGraphService';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Textarea,
} from '../ui/Shared';
import { CodeFakerPreviewCover } from './CodeFakerPreviewCover';

interface CodeFakerAppModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingApp: CodeFakerApp | null;
  availableTags: string[];
  canUseGasOg: boolean;
  onSave: (payload: Partial<CodeFakerApp>) => Promise<void>;
}

const SOURCE_LABELS: Record<'gas' | 'microlink' | 'fallback', string> = {
  gas: 'Vista previa obtenida desde Apps Script',
  microlink: 'Vista previa obtenida vía Microlink',
  fallback: 'Modo manual (sin etiquetas OG detectadas)',
};

export const CodeFakerAppModal = ({
  open,
  onOpenChange,
  editingApp,
  availableTags,
  canUseGasOg,
  onSave,
}: CodeFakerAppModalProps) => {
  const [url, setUrl] = useState('');
  const [domain, setDomain] = useState('');
  const [ogTitle, setOgTitle] = useState('');
  const [ogDescription, setOgDescription] = useState('');
  const [ogImage, setOgImage] = useState('');
  const [ogFavicon, setOgFavicon] = useState('');
  const [clientOrProject, setClientOrProject] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');
  const [notes, setNotes] = useState('');

  const [isFetchingOg, setIsFetchingOg] = useState(false);
  const [ogSource, setOgSource] = useState<'gas' | 'microlink' | 'fallback' | null>(null);
  const [ogNotice, setOgNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [lastFetchedUrl, setLastFetchedUrl] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingApp) {
      setUrl(editingApp.url || '');
      setDomain(editingApp.domain || '');
      setOgTitle(editingApp.ogTitle || '');
      setOgDescription(editingApp.ogDescription || '');
      setOgImage(editingApp.ogImage || '');
      setOgFavicon(editingApp.ogFavicon || '');
      setClientOrProject(editingApp.clientOrProject || '');
      setTags(editingApp.tags || []);
      setNotes(editingApp.notes || '');
      setLastFetchedUrl(editingApp.url || '');
    } else {
      setUrl('');
      setDomain('');
      setOgTitle('');
      setOgDescription('');
      setOgImage('');
      setOgFavicon('');
      setClientOrProject('');
      setTags([]);
      setNotes('');
      setLastFetchedUrl('');
    }
    setTagDraft('');
    setOgSource(null);
    setOgNotice(null);
    setErrorMsg(null);
    setIsFetchingOg(false);
    setIsSaving(false);
  }, [open, editingApp]);

  const handleFetchPreview = async (explicitUrl?: string, force = false) => {
    const target = (explicitUrl ?? url).trim();
    if (!target) return;

    const validation = validatePublicHttpUrl(target);
    if (!validation.valid) {
      setErrorMsg(validation.error);
      return;
    }

    if (!force && validation.normalizedUrl === lastFetchedUrl) {
      return;
    }

    setErrorMsg(null);
    setOgNotice(null);
    setIsFetchingOg(true);
    setUrl(validation.normalizedUrl);
    setDomain(validation.domain);

    try {
      const preview = await fetchOpenGraphPreview(validation.normalizedUrl, {
        canUseGas: canUseGasOg,
      });
      setUrl(preview.url);
      setDomain(preview.domain);
      setOgTitle((prev) => (force || !prev.trim() ? preview.ogTitle : prev));
      setOgDescription((prev) => (force || !prev.trim() ? preview.ogDescription : prev));
      setOgImage((prev) => (force || !prev.trim() ? preview.ogImage : prev));
      setOgFavicon(preview.ogFavicon || buildFaviconUrl(validation.hostname));
      setOgSource(preview.source);
      setOgNotice(preview.warning || null);
      setLastFetchedUrl(preview.url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo obtener la vista previa Open Graph.');
    } finally {
      setIsFetchingOg(false);
    }
  };

  const addTagsFromText = (text: string) => {
    const incoming = normalizeCodeFakerTags([...tags, ...text.split(',')]);
    setTags(incoming);
    setTagDraft('');
  };

  const handleTagKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      if (tagDraft.trim()) {
        addTagsFromText(tagDraft);
      }
    } else if (e.key === 'Backspace' && !tagDraft && tags.length > 0) {
      setTags((prev) => prev.slice(0, -1));
    }
  };

  const removeTag = (target: string) => {
    setTags((prev) => prev.filter((t) => t !== target));
  };

  const suggestedTags = availableTags
    .filter((t) => !tags.some((existing) => existing.toLowerCase() === t.toLowerCase()))
    .slice(0, 8);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const validation = validatePublicHttpUrl(url);
    if (!validation.valid) {
      setErrorMsg(validation.error);
      return;
    }

    if (ogImage.trim()) {
      const imgValidation = validatePublicHttpUrl(ogImage.trim());
      if (!imgValidation.valid) {
        setErrorMsg(`Imagen OG inválida: ${imgValidation.error}`);
        return;
      }
    }

    const finalTags = tagDraft.trim()
      ? normalizeCodeFakerTags([...tags, ...tagDraft.split(',')])
      : normalizeCodeFakerTags(tags);

    setIsSaving(true);
    try {
      await onSave({
        id: editingApp?.id,
        url: validation.normalizedUrl,
        domain: validation.domain,
        ogTitle: ogTitle.trim() || validation.domain,
        ogDescription: ogDescription.trim(),
        ogImage: ogImage.trim(),
        ogFavicon: ogFavicon.trim() || buildFaviconUrl(validation.hostname),
        clientOrProject: clientOrProject.trim(),
        tags: finalTags,
        notes: notes.trim(),
        createdAt: editingApp?.createdAt,
      });
      onOpenChange(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo guardar la aplicación.');
    } finally {
      setIsSaving(false);
    }
  };

  const urlCheck = url.trim() ? validatePublicHttpUrl(url) : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="font-belanosima text-2xl tracking-tight">
            {editingApp ? 'Editar App CodeFaker' : 'Agregar App CodeFaker'}
          </DialogTitle>
          <DialogDescription>
            Registra el enlace de tu aplicación para extraer su vista previa Open Graph y guardarla en Google Sheets.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5 pt-1">
          {/* URL + extractor OG */}
          <div className="space-y-2">
            <Label htmlFor="cf-app-url">URL de la aplicación *</Label>
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                id="cf-app-url"
                type="url"
                placeholder="https://mi-proyecto.vercel.app"
                value={url}
                onChange={(e) => {
                  setUrl(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                onBlur={() => {
                  if (!editingApp && url.trim() && !ogTitle.trim()) {
                    void handleFetchPreview(url, false);
                  }
                }}
                required
                className="flex-1"
              />
              <Button
                type="button"
                variant="secondary"
                disabled={isFetchingOg || !url.trim()}
                onClick={() => void handleFetchPreview(url, true)}
                className="shrink-0 gap-2"
              >
                {isFetchingOg ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {isFetchingOg ? 'Extrayendo...' : 'Obtener vista previa'}
              </Button>
            </div>
            {ogSource && (
              <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                <RefreshCw className="h-3 w-3" />
                <span>{SOURCE_LABELS[ogSource]}</span>
              </p>
            )}
            {ogNotice && (
              <p className="text-xs text-amber-600 dark:text-amber-400">{ogNotice}</p>
            )}
          </div>

          {/* Previsualización en vivo 16:9 */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 rounded-xl border border-border/70 bg-muted/30 p-3.5">
            <div className="md:col-span-5">
              <CodeFakerPreviewCover
                ogImage={ogImage}
                ogFavicon={ogFavicon}
                ogTitle={ogTitle || domain || 'Vista previa Open Graph'}
                domain={domain || (urlCheck?.valid ? urlCheck.domain : 'dominio.app')}
                className="rounded-lg border border-border/60"
              />
            </div>
            <div className="md:col-span-7 flex flex-col justify-between gap-2 min-w-0">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                    {clientOrProject.trim() || 'Cliente / Proyecto'}
                  </span>
                  {urlCheck?.valid && (
                    <a
                      href={urlCheck.normalizedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline shrink-0"
                    >
                      Probar enlace <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
                <h4 className="font-semibold text-base text-foreground line-clamp-2">
                  {ogTitle.trim() || (urlCheck?.valid ? urlCheck.domain : 'Título de la aplicación')}
                </h4>
                <p className="text-xs text-muted-foreground line-clamp-3 leading-relaxed">
                  {ogDescription.trim() ||
                    'La descripción Open Graph aparecerá aquí. Puedes editar todos los campos manualmente.'}
                </p>
              </div>
              <div className="text-[11px] font-mono text-muted-foreground truncate pt-1 border-t border-border/50">
                {urlCheck?.valid ? urlCheck.normalizedUrl : 'https://...'}
              </div>
            </div>
          </div>

          {/* Campos principales */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="cf-app-client">Cliente / Proyecto</Label>
              <Input
                id="cf-app-client"
                placeholder="Ej. Clínica Norte — Portal Citas"
                value={clientOrProject}
                onChange={(e) => setClientOrProject(e.target.value)}
                maxLength={160}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cf-app-title">Título Open Graph</Label>
              <Input
                id="cf-app-title"
                placeholder="Título visible en la tarjeta"
                value={ogTitle}
                onChange={(e) => setOgTitle(e.target.value)}
                maxLength={200}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cf-app-desc">Descripción Open Graph</Label>
            <Textarea
              id="cf-app-desc"
              rows={2}
              placeholder="Resumen breve de la aplicación..."
              value={ogDescription}
              onChange={(e) => setOgDescription(e.target.value)}
              maxLength={500}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cf-app-image">URL de imagen Open Graph (opcional)</Label>
            <Input
              id="cf-app-image"
              type="url"
              placeholder="https://.../og-preview.png (vacío usa portada automática)"
              value={ogImage}
              onChange={(e) => setOgImage(e.target.value)}
            />
          </div>

          {/* Etiquetas */}
          <div className="space-y-2">
            <Label htmlFor="cf-app-tags">Etiquetas</Label>
            <div className="flex gap-2">
              <Input
                id="cf-app-tags"
                placeholder="Escribe una etiqueta y presiona Enter (ej. SaaS, Landing, React)"
                value={tagDraft}
                onChange={(e) => setTagDraft(e.target.value)}
                onKeyDown={handleTagKeyDown}
                className="flex-1"
              />
              <Button
                type="button"
                variant="outline"
                disabled={!tagDraft.trim()}
                onClick={() => addTagsFromText(tagDraft)}
                className="shrink-0 gap-1"
              >
                <Plus className="h-4 w-4" /> Añadir
              </Button>
            </div>

            {tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 rounded-md border border-primary/25 bg-primary/10 px-2 py-0.5 text-xs font-medium text-foreground"
                  >
                    <Tag className="h-3 w-3 text-primary" />
                    {tag}
                    <button
                      type="button"
                      onClick={() => removeTag(tag)}
                      aria-label={`Quitar etiqueta ${tag}`}
                      className="ml-0.5 rounded p-0.5 hover:bg-primary/20"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {suggestedTags.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] text-muted-foreground mr-1">Existentes:</span>
                {suggestedTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => addTagsFromText(tag)}
                    className="rounded-md border border-border bg-background px-2 py-0.5 text-[11px] text-muted-foreground hover:border-primary/40 hover:text-foreground transition-colors"
                  >
                    + {tag}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Notas internas */}
          <div className="space-y-1.5">
            <Label htmlFor="cf-app-notes">Notas internas</Label>
            <Textarea
              id="cf-app-notes"
              rows={3}
              placeholder="Stack usado, fecha de entrega, credenciales de demo o detalles clave para tu equipo..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={2000}
            />
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <DialogFooter className="gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSaving}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={isSaving} className="gap-2">
              {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingApp ? 'Guardar cambios' : 'Agregar al portafolio'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
