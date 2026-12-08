import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { useForm } from 'react-hook-form';
import {
  Upload,
  Sparkles,
  Copy,
  Check,
  Loader2,
  ClipboardPaste,
  ShieldCheck,
  AlertTriangle,
  X,
} from 'lucide-react';
import { BrandingElement } from '../../lib/db';
import {
  compressImageToDataUrl,
  evaluateContrast,
  hexToRgbString,
  normalizeHex,
} from '../../lib/branding-utils';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  Button,
  Input,
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/Shared';

interface EditModalProps {
  isOpen: boolean;
  onClose: () => void;
  element: BrandingElement | null;
  onSave: (id: string, data: any) => Promise<void>;
  onExtractPalette?: (imageUrl: string) => Promise<void> | void;
}

const FONT_OPTIONS = [
  'Inter',
  'Roboto',
  'Open Sans',
  'Montserrat',
  'Poppins',
  'Playfair Display',
  'Merriweather',
  'Lora',
];

const POSITION_CSS_MAP: Record<string, string> = {
  center: 'center center',
  top: 'center top',
  bottom: 'center bottom',
  left: 'left center',
  right: 'right center',
};

const NativeColorSwatch = ({
  value,
  fallback,
  onChange,
}: {
  value?: string;
  fallback: string;
  onChange: (hex: string) => void;
}) => {
  const safeHex = normalizeHex(value, fallback);
  return (
    <label className="relative h-10 w-10 shrink-0 rounded-md border border-border overflow-hidden cursor-pointer shadow-xs">
      <input
        type="color"
        value={safeHex}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
        className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
      />
      <span className="block h-full w-full" style={{ backgroundColor: safeHex }} />
    </label>
  );
};

export const EditModal = ({
  isOpen,
  onClose,
  element,
  onSave,
  onExtractPalette,
}: EditModalProps) => {
  const form = useForm();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const isImage = element?.type === 'image';
  const isTypography = element?.type === 'typography';

  // Reset form when element changes
  useEffect(() => {
    if (isOpen && element) {
      setUploadError(null);
      setCopiedKey(null);
      form.reset({
        ...element.data,
        objectFit: element.data.objectFit || (element.id === 'logo' ? 'contain' : 'cover'),
        objectPosition: element.data.objectPosition || 'center',
      });
    }
  }, [isOpen, element, form]);

  const processLocalImageFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setUploadError('Selecciona un archivo de imagen válido (PNG, JPG, WebP, SVG).');
      return;
    }
    try {
      setUploadError(null);
      setIsProcessingImage(true);
      const dataUrl = await compressImageToDataUrl(file, {
        maxDimension: element?.id === 'logo' ? 480 : 600,
        quality: 0.78,
        preservePng: element?.id === 'logo',
      });
      form.setValue('url', dataUrl, { shouldDirty: true, shouldValidate: true });
    } catch (err: any) {
      setUploadError(err?.message || 'No se pudo procesar la imagen.');
    } finally {
      setIsProcessingImage(false);
    }
  };

  // Clipboard paste (Ctrl+V) while modal is open on an image cell
  useEffect(() => {
    if (!isOpen || !isImage) return;
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            void processLocalImageFile(file);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [isOpen, isImage, element?.id]);

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void processLocalImageFile(file);
    e.target.value = '';
  };

  const handleDropZone = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = Array.from(e.dataTransfer.files || []).find((f) => f.type.startsWith('image/'));
    if (file) void processLocalImageFile(file);
  };

  const handleCopyText = async (key: string, text: string) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback silencioso
    }
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1200);
  };

  const handleExtractClick = async () => {
    const currentUrl = form.getValues('url');
    if (!currentUrl || !onExtractPalette) return;
    try {
      setIsExtracting(true);
      await onExtractPalette(currentUrl);
    } finally {
      setIsExtracting(false);
    }
  };

  const handleSubmit = async (data: any) => {
    if (!element) return;
    await onSave(element.id, data);
    onClose();
  };

  if (!element) return null;

  const watchedUrl = form.watch('url') as string | undefined;
  const watchedFit = (form.watch('objectFit') as 'cover' | 'contain') || (element.id === 'logo' ? 'contain' : 'cover');
  const watchedPos = (form.watch('objectPosition') as string) || 'center';
  const watchedImageBg = (form.watch('bgColor') as string) || '';

  const watchedColor1 = (form.watch('color1') as string) || '#000000';
  const watchedColor2 = (form.watch('color2') as string) || '#FFFFFF';
  const watchedStyle = (form.watch('style') as string) || 'solid';

  const watchedTextColor = (form.watch('textColor') as string) || '#111827';
  const watchedTypoBg = (form.watch('bgColor') as string) || '#FFFFFF';
  const typoContrast = isTypography ? evaluateContrast(watchedTextColor, watchedTypoBg) : null;

  const isDataUrl = Boolean(watchedUrl && watchedUrl.startsWith('data:image/'));

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Editar {element.label}</DialogTitle>
          <DialogDescription>
            {isImage
              ? 'Sube una imagen local, pégala con Ctrl+V o ingresa una URL.'
              : isTypography
                ? 'Selecciona las fuentes, texto de muestra y colores con verificación de contraste.'
                : 'Elige el color con el selector visual o escribe el código HEX.'}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
            {isImage ? (
              <div className="space-y-4">
                {/* Dropzone + Upload + Paste hint */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragOver(true);
                  }}
                  onDragLeave={() => setIsDragOver(false)}
                  onDrop={handleDropZone}
                  className={`rounded-xl border-2 border-dashed p-3.5 text-center transition-colors ${
                    isDragOver
                      ? 'border-primary bg-primary/10'
                      : 'border-border bg-muted/20 hover:border-primary/50'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleFileInput}
                  />
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-left">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                        {isProcessingImage ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Upload className="h-4 w-4" />
                        )}
                      </div>
                      <div>
                        <p className="text-xs font-semibold">Arrastra tu imagen o súbela</p>
                        <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                          <ClipboardPaste className="h-3 w-3" /> También puedes pegar con Ctrl+V
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={isProcessingImage}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Elegir archivo
                    </Button>
                  </div>
                  {uploadError && (
                    <p className="mt-2 text-xs text-destructive font-medium">{uploadError}</p>
                  )}
                </div>

                {/* URL Field */}
                <FormField
                  control={form.control}
                  name="url"
                  rules={{
                    required: 'Imagen o URL requerida',
                    validate: (val: string) =>
                      /^(https?:\/\/\S+|data:image\/[a-zA-Z0-9.+-]+;base64,\S+)$/.test(
                        (val || '').trim()
                      ) || 'Ingresa una URL válida (https://...) o sube una imagen local',
                  }}
                  render={({ field }: any) => (
                    <FormItem>
                      <div className="flex items-center justify-between">
                        <FormLabel>URL de Imagen</FormLabel>
                        {isDataUrl && (
                          <button
                            type="button"
                            onClick={() => field.onChange('')}
                            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
                          >
                            <X className="h-3 w-3" /> Limpiar imagen local
                          </button>
                        )}
                      </div>
                      <FormControl>
                        <Input
                          {...field}
                          value={isDataUrl ? '' : field.value || ''}
                          onChange={(e) => field.onChange(e.target.value)}
                          placeholder={
                            isDataUrl
                              ? 'Imagen local optimizada cargada (pega una URL aquí para reemplazarla)'
                              : 'https://ejemplo.com/imagen.jpg'
                          }
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Preview + Extract Palette */}
                {watchedUrl && (
                  <div className="space-y-2">
                    <div
                      className="relative h-36 w-full overflow-hidden rounded-lg border bg-muted/20"
                      style={{ backgroundColor: watchedImageBg || undefined }}
                    >
                      <img
                        src={watchedUrl}
                        alt="Vista previa"
                        style={{ objectPosition: POSITION_CSS_MAP[watchedPos] || 'center center' }}
                        className={`h-full w-full ${
                          watchedFit === 'contain' ? 'object-contain p-3' : 'object-cover'
                        }`}
                      />
                    </div>

                    {onExtractPalette && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="w-full text-xs"
                        disabled={isExtracting}
                        onClick={handleExtractClick}
                      >
                        {isExtracting ? (
                          <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="mr-1.5 h-3.5 w-3.5 text-primary" />
                        )}
                        {isExtracting
                          ? 'Analizando colores...'
                          : 'Extraer paleta de 6 colores desde esta imagen'}
                      </Button>
                    )}
                  </div>
                )}

                {/* Framing Controls */}
                <div className="grid grid-cols-2 gap-3 pt-1 border-t">
                  <FormField
                    control={form.control}
                    name="objectFit"
                    render={({ field }: any) => (
                      <FormItem>
                        <FormLabel className="text-xs">Encuadre</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value || watchedFit}>
                          <FormControl>
                            <SelectTrigger className="h-9 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="cover">Rellenar (Cover)</SelectItem>
                            <SelectItem value="contain">Ajustar completo (Contain)</SelectItem>
                          </SelectContent>
                        </Select>
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="objectPosition"
                    render={({ field }: any) => (
                      <FormItem>
                        <FormLabel className="text-xs">Enfoque / Posición</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value || 'center'}>
                          <FormControl>
                            <SelectTrigger className="h-9 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="center">Centro</SelectItem>
                            <SelectItem value="top">Arriba</SelectItem>
                            <SelectItem value="bottom">Abajo</SelectItem>
                            <SelectItem value="left">Izquierda</SelectItem>
                            <SelectItem value="right">Derecha</SelectItem>
                          </SelectContent>
                        </Select>
                      </FormItem>
                    )}
                  />
                </div>

                {/* Optional background color behind logos / transparent images */}
                <FormField
                  control={form.control}
                  name="bgColor"
                  render={({ field }: any) => (
                    <FormItem>
                      <div className="flex items-center justify-between">
                        <FormLabel className="text-xs">Fondo de celda (útil para logos PNG)</FormLabel>
                        {field.value && (
                          <button
                            type="button"
                            onClick={() => field.onChange('')}
                            className="text-[11px] text-muted-foreground hover:text-foreground"
                          >
                            Transparente
                          </button>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <NativeColorSwatch
                          value={field.value}
                          fallback="#FFFFFF"
                          onChange={field.onChange}
                        />
                        <FormControl>
                          <Input
                            {...field}
                            value={field.value || ''}
                            placeholder="Sin fondo (transparente)"
                            className="font-mono text-xs"
                          />
                        </FormControl>
                      </div>
                    </FormItem>
                  )}
                />
              </div>
            ) : isTypography ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <FormField
                    control={form.control}
                    name="fontFamily"
                    render={({ field }: any) => (
                      <FormItem>
                        <FormLabel>Fuente Principal</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value || 'Inter'}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {FONT_OPTIONS.map((font) => (
                              <SelectItem key={font} value={font}>
                                {font}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="secondaryFontFamily"
                    render={({ field }: any) => (
                      <FormItem>
                        <FormLabel>Fuente Secundaria</FormLabel>
                        <Select
                          onValueChange={field.onChange}
                          value={field.value || 'Playfair Display'}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {FONT_OPTIONS.map((font) => (
                              <SelectItem key={font} value={font}>
                                {font}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name="text"
                  render={({ field }: any) => (
                    <FormItem>
                      <FormLabel>Texto de Muestra (Opcional)</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          value={field.value || ''}
                          placeholder="Ingresa un texto para previsualizar..."
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />

                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="textColor"
                    render={({ field }: any) => (
                      <FormItem>
                        <FormLabel>Color de Texto</FormLabel>
                        <div className="flex gap-2">
                          <NativeColorSwatch
                            value={field.value}
                            fallback="#111827"
                            onChange={field.onChange}
                          />
                          <FormControl>
                            <Input
                              {...field}
                              value={field.value || ''}
                              placeholder="#111827"
                              className="font-mono text-xs uppercase"
                            />
                          </FormControl>
                        </div>
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="bgColor"
                    render={({ field }: any) => (
                      <FormItem>
                        <FormLabel>Color de Fondo</FormLabel>
                        <div className="flex gap-2">
                          <NativeColorSwatch
                            value={field.value}
                            fallback="#FFFFFF"
                            onChange={field.onChange}
                          />
                          <FormControl>
                            <Input
                              {...field}
                              value={field.value || ''}
                              placeholder="#FFFFFF"
                              className="font-mono text-xs uppercase"
                            />
                          </FormControl>
                        </div>
                      </FormItem>
                    )}
                  />
                </div>

                {/* Live WCAG Contrast Preview */}
                {typoContrast && (
                  <div className="rounded-xl border p-3 flex items-center justify-between gap-3 bg-muted/20">
                    <div className="flex items-center gap-2 min-w-0">
                      {typoContrast.ok ? (
                        <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold">Contraste WCAG 2.1</p>
                        <p className="text-[11px] text-muted-foreground">
                          {typoContrast.ok
                            ? 'Legibilidad adecuada para lectura.'
                            : 'Contraste bajo: oscurece el texto o aclara el fondo.'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono text-xs font-semibold tabular-nums">
                        {typoContrast.ratioLabel}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                          typoContrast.level === 'AAA' || typoContrast.level === 'AA'
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : typoContrast.level === 'AA_LARGE'
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              : 'bg-destructive/15 text-destructive'
                        }`}
                      >
                        {typoContrast.label}
                      </span>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="color1"
                    rules={{
                      required: 'Requerido',
                      pattern: { value: /^#([0-9A-F]{3}){1,2}$/i, message: 'HEX inválido' },
                    }}
                    render={({ field }: any) => (
                      <FormItem>
                        <FormLabel>Color Principal</FormLabel>
                        <div className="flex gap-2">
                          <NativeColorSwatch
                            value={field.value}
                            fallback="#000000"
                            onChange={field.onChange}
                          />
                          <FormControl>
                            <Input
                              {...field}
                              value={field.value || ''}
                              placeholder="#000000"
                              className="font-mono uppercase"
                            />
                          </FormControl>
                        </div>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="style"
                    render={({ field }: any) => (
                      <FormItem>
                        <FormLabel>Estilo</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value || 'solid'}>
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="solid">Sólido</SelectItem>
                            <SelectItem value="diagonal">Diagonal</SelectItem>
                            <SelectItem value="central-circle">Círculo Central</SelectItem>
                          </SelectContent>
                        </Select>
                      </FormItem>
                    )}
                  />
                </div>

                {/* Quick HEX / RGB copy bar */}
                <div className="rounded-lg border bg-muted/20 p-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-mono text-muted-foreground">
                    {hexToRgbString(watchedColor1) || 'RGB inválido'}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 text-[11px]"
                      onClick={() => handleCopyText('hex1', normalizeHex(watchedColor1))}
                    >
                      {copiedKey === 'hex1' ? (
                        <Check className="h-3 w-3 mr-1 text-emerald-500" />
                      ) : (
                        <Copy className="h-3 w-3 mr-1" />
                      )}
                      HEX
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 px-2 text-[11px]"
                      onClick={() => handleCopyText('rgb1', hexToRgbString(watchedColor1))}
                    >
                      {copiedKey === 'rgb1' ? (
                        <Check className="h-3 w-3 mr-1 text-emerald-500" />
                      ) : (
                        <Copy className="h-3 w-3 mr-1" />
                      )}
                      RGB
                    </Button>
                  </div>
                </div>

                {watchedStyle !== 'solid' && (
                  <FormField
                    control={form.control}
                    name="color2"
                    render={({ field }: any) => (
                      <FormItem>
                        <FormLabel>Color Secundario</FormLabel>
                        <div className="flex gap-2">
                          <NativeColorSwatch
                            value={field.value}
                            fallback="#FFFFFF"
                            onChange={field.onChange}
                          />
                          <FormControl>
                            <Input
                              {...field}
                              value={field.value || ''}
                              placeholder="#FFFFFF"
                              className="font-mono uppercase"
                            />
                          </FormControl>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-10 w-10 shrink-0"
                            title="Copiar HEX secundario"
                            onClick={() => handleCopyText('hex2', normalizeHex(watchedColor2, '#FFFFFF'))}
                          >
                            {copiedKey === 'hex2' ? (
                              <Check className="h-4 w-4 text-emerald-500" />
                            ) : (
                              <Copy className="h-4 w-4" />
                            )}
                          </Button>
                        </div>
                      </FormItem>
                    )}
                  />
                )}
              </>
            )}

            <DialogFooter>
              <Button type="button" variant="ghost" onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isProcessingImage}>
                Guardar Cambios
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
};
