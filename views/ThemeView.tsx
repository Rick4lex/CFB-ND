import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  LayoutTemplate,
  Grid,
  LayoutGrid,
  Shuffle,
  RefreshCw,
  Download,
  Smartphone,
  Square,
  Monitor,
  Upload,
  CalendarDays,
  Palette,
  Undo2,
  Redo2,
  Sparkles,
  Copy,
  Code2,
  Check,
  CloudUpload,
  Plus,
  Pencil,
  Files,
  Trash2,
  Loader2,
  FolderKanban,
} from 'lucide-react';
import { PageLayout } from '../components/layout/Layout';
import {
  BrandingElement,
  MoodboardLayoutConfig,
  MoodboardProposal,
} from '../lib/db';
import { useAppStore } from '../lib/store';
import { LAYOUTS, INITIAL_ELEMENTS } from '../lib/branding-constants';
import {
  buildPaletteCssSnippet,
  buildPaletteTextSummary,
  compressImageToDataUrl,
  extractDominantColorsFromImage,
  extractMoodboardHexColors,
  normalizeHex,
} from '../lib/branding-utils';
import { ImageCell } from '../components/branding/ImageCell';
import { ColorCell } from '../components/branding/ColorCell';
import { TypographyCell } from '../components/branding/TypographyCell';
import { EditModal } from '../components/branding/EditModal';
import {
  PilaCalendarGenerator,
  DEFAULT_PILA_THEME,
  type PilaThemeConfig,
} from '../components/branding/PilaCalendarGenerator';
import {
  Button,
  Card,
  CardContent,
  Tabs,
  TabsList,
  TabsTrigger,
  Switch,
  Label,
  Input,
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
import { useToast } from '../hooks/use-toast';
import { toPng, toJpeg } from 'html-to-image';

interface BoardSnapshot {
  elements: BrandingElement[];
  config: MoodboardLayoutConfig;
}

const DEFAULT_BOARD_CONFIG: MoodboardLayoutConfig = {
  aspectRatio: '16:9',
  gap: 16,
  borderRadius: 16,
  bgColor: '#ffffff',
  activeLayoutId: LAYOUTS[0].id,
  roundColors: false,
};

const MAX_HISTORY = 30;

function cloneElements(elements: BrandingElement[]): BrandingElement[] {
  return elements.map((el) => ({ ...el, data: { ...el.data } }));
}

export const ThemeView = () => {
  const { toast } = useToast();

  // Store
  const {
    brandingElements,
    setBrandingElements,
    moodboardProposals,
    activeProposalId,
    setMoodboardProposals,
    setActiveProposalId,
    saveMoodboardProposalToGas,
    deleteMoodboardProposalFromGas,
  } = useAppStore();

  // Workspace Mode
  const [workspaceMode, setWorkspaceMode] = useState<'moodboard' | 'pila-calendar'>('moodboard');
  const [activeTab, setActiveTab] = useState('layout');
  const [editingElement, setEditingElement] = useState<BrandingElement | null>(null);

  // Layout Config State
  const [activeLayoutId, setActiveLayoutId] = useState(DEFAULT_BOARD_CONFIG.activeLayoutId);
  const [roundColors, setRoundColors] = useState(DEFAULT_BOARD_CONFIG.roundColors);
  const [aspectRatio, setAspectRatio] = useState<'1:1' | '16:9' | '9:16'>(
    DEFAULT_BOARD_CONFIG.aspectRatio
  );
  const [gap, setGap] = useState(DEFAULT_BOARD_CONFIG.gap);
  const [borderRadius, setBorderRadius] = useState(DEFAULT_BOARD_CONFIG.borderRadius);
  const [bgColor, setBgColor] = useState(DEFAULT_BOARD_CONFIG.bgColor);

  // PILA Calendar Theme linked to active proposal
  const [activePilaTheme, setActivePilaTheme] = useState<Partial<PilaThemeConfig> | undefined>(
    undefined
  );

  // Export State
  const [isExporting, setIsExporting] = useState(false);
  const [exportFormat, setExportFormat] = useState<'png' | 'jpg'>('png');
  const [includeBackground, setIncludeBackground] = useState(true);
  const [copiedMode, setCopiedMode] = useState<'text' | 'css' | null>(null);

  // Palette Extraction State
  const [extractSourceId, setExtractSourceId] = useState<string>('hero');
  const [isExtractingPalette, setIsExtractingPalette] = useState(false);

  // Undo / Redo History Stacks
  const [historyPast, setHistoryPast] = useState<BoardSnapshot[]>([]);
  const [historyFuture, setHistoryFuture] = useState<BoardSnapshot[]>([]);

  // Proposals UI State
  const [isSavingProposal, setIsSavingProposal] = useState(false);
  const [isDeletingProposal, setIsDeletingProposal] = useState(false);
  const [proposalDialogMode, setProposalDialogMode] = useState<'create' | 'rename' | null>(null);
  const [proposalNameInput, setProposalNameInput] = useState('');
  const [cloneCurrentOnCreate, setCloneCurrentOnCreate] = useState(true);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const moodboardRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const hydratedProposalIdRef = useRef<string | null>(null);

  const currentConfig: MoodboardLayoutConfig = useMemo(
    () => ({
      aspectRatio,
      gap,
      borderRadius,
      bgColor,
      activeLayoutId,
      roundColors,
    }),
    [aspectRatio, gap, borderRadius, bgColor, activeLayoutId, roundColors]
  );

  const applyConfig = useCallback((cfg: MoodboardLayoutConfig) => {
    setAspectRatio(cfg.aspectRatio || '16:9');
    setGap(typeof cfg.gap === 'number' ? cfg.gap : 16);
    setBorderRadius(typeof cfg.borderRadius === 'number' ? cfg.borderRadius : 16);
    setBgColor(cfg.bgColor || '#ffffff');
    setActiveLayoutId(cfg.activeLayoutId || LAYOUTS[0].id);
    setRoundColors(Boolean(cfg.roundColors));
  }, []);

  // Seed Data if empty
  useEffect(() => {
    if (brandingElements.length === 0) {
      setBrandingElements(INITIAL_ELEMENTS);
    } else if (!brandingElements.some((e) => e.type === 'typography')) {
      const typographyElement = INITIAL_ELEMENTS.find((e) => e.type === 'typography');
      if (typographyElement) {
        setBrandingElements([...brandingElements, typographyElement]);
      }
    }
  }, [brandingElements, setBrandingElements]);

  // Ensure at least one proposal exists and hydrate active proposal once
  useEffect(() => {
    if (brandingElements.length === 0) return;

    if (moodboardProposals.length === 0) {
      const defaultProposal: MoodboardProposal = {
        id: 'prop-principal',
        name: 'Marca Principal',
        updatedAt: new Date().toISOString(),
        elements: cloneElements(brandingElements),
        config: { ...DEFAULT_BOARD_CONFIG },
      };
      setMoodboardProposals([defaultProposal]);
      setActiveProposalId(defaultProposal.id);
      hydratedProposalIdRef.current = defaultProposal.id;
      return;
    }

    const target =
      moodboardProposals.find((p) => p.id === activeProposalId) || moodboardProposals[0];
    if (target && target.id !== activeProposalId) {
      setActiveProposalId(target.id);
    }
    if (target && hydratedProposalIdRef.current !== target.id) {
      hydratedProposalIdRef.current = target.id;
      if (Array.isArray(target.elements) && target.elements.length > 0) {
        setBrandingElements(cloneElements(target.elements));
      }
      if (target.config) {
        applyConfig(target.config);
      }
      setActivePilaTheme(target.pilaTheme as Partial<PilaThemeConfig> | undefined);
    }
  }, [
    brandingElements,
    moodboardProposals,
    activeProposalId,
    setMoodboardProposals,
    setActiveProposalId,
    setBrandingElements,
    applyConfig,
  ]);

  const activeProposal = useMemo(
    () => moodboardProposals.find((p) => p.id === activeProposalId) || moodboardProposals[0] || null,
    [moodboardProposals, activeProposalId]
  );

  // Build up-to-date proposal snapshot combining live board + layout + PILA theme
  const buildCurrentProposal = useCallback(
    (overrideName?: string, overrideId?: string): MoodboardProposal => ({
      id: overrideId || activeProposal?.id || `prop-${Date.now()}`,
      name: overrideName || activeProposal?.name || 'Marca Principal',
      updatedAt: new Date().toISOString(),
      elements: cloneElements(brandingElements),
      config: { ...currentConfig },
      pilaTheme: (activePilaTheme || DEFAULT_PILA_THEME) as unknown as Record<string, unknown>,
    }),
    [activeProposal, brandingElements, currentConfig, activePilaTheme]
  );

  // Push snapshot to Undo stack before applying a mutation
  const pushUndoSnapshot = useCallback(() => {
    setHistoryPast((prev) => {
      const next = [
        ...prev,
        {
          elements: cloneElements(brandingElements),
          config: { ...currentConfig },
        },
      ];
      return next.length > MAX_HISTORY ? next.slice(next.length - MAX_HISTORY) : next;
    });
    setHistoryFuture([]);
  }, [brandingElements, currentConfig]);

  const handleUndo = useCallback(() => {
    if (historyPast.length === 0) return;
    const previous = historyPast[historyPast.length - 1];
    setHistoryPast((prev) => prev.slice(0, -1));
    setHistoryFuture((prev) => [
      { elements: cloneElements(brandingElements), config: { ...currentConfig } },
      ...prev.slice(0, MAX_HISTORY - 1),
    ]);
    setBrandingElements(cloneElements(previous.elements));
    applyConfig(previous.config);
    toast({ title: 'Deshacer', description: 'Se restauró el paso anterior.' });
  }, [historyPast, brandingElements, currentConfig, setBrandingElements, applyConfig, toast]);

  const handleRedo = useCallback(() => {
    if (historyFuture.length === 0) return;
    const nextState = historyFuture[0];
    setHistoryFuture((prev) => prev.slice(1));
    setHistoryPast((prev) => [
      ...prev.slice(-(MAX_HISTORY - 1)),
      { elements: cloneElements(brandingElements), config: { ...currentConfig } },
    ]);
    setBrandingElements(cloneElements(nextState.elements));
    applyConfig(nextState.config);
    toast({ title: 'Rehacer', description: 'Se reaplicó el cambio.' });
  }, [historyFuture, brandingElements, currentConfig, setBrandingElements, applyConfig, toast]);

  // Keyboard shortcuts: Ctrl/Cmd+Z, Ctrl/Cmd+Y, Ctrl/Cmd+Shift+Z
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (workspaceMode !== 'moodboard') return;
      if (editingElement || proposalDialogMode || confirmResetOpen || confirmDeleteOpen) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;

      if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (historyPast.length > 0) {
          e.preventDefault();
          handleUndo();
        }
      } else if (
        e.key.toLowerCase() === 'y' ||
        (e.key.toLowerCase() === 'z' && e.shiftKey)
      ) {
        if (historyFuture.length > 0) {
          e.preventDefault();
          handleRedo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    workspaceMode,
    editingElement,
    proposalDialogMode,
    confirmResetOpen,
    confirmDeleteOpen,
    historyPast.length,
    historyFuture.length,
    handleUndo,
    handleRedo,
  ]);

  // Direct file drop onto an ImageCell
  const handleDropFileOnCell = useCallback(
    async (cellId: string, file: File) => {
      try {
        const dataUrl = await compressImageToDataUrl(file, {
          maxDimension: cellId === 'logo' ? 480 : 600,
          quality: 0.78,
          preservePng: cellId === 'logo',
        });
        pushUndoSnapshot();
        const updated = brandingElements.map((el) =>
          el.id === cellId ? { ...el, data: { ...el.data, url: dataUrl } } : el
        );
        setBrandingElements(updated);
        const label = brandingElements.find((e) => e.id === cellId)?.label || cellId;
        toast({
          title: 'Imagen cargada',
          description: `Se actualizó "${label}". Usa Ctrl+Z si deseas deshacer.`,
        });
      } catch (err: any) {
        toast({
          variant: 'destructive',
          title: 'No se pudo cargar la imagen',
          description: err?.message || 'Formato no soportado.',
        });
      }
    },
    [brandingElements, pushUndoSnapshot, setBrandingElements, toast]
  );

  // Global clipboard paste (Ctrl+V) in Moodboard mode -> updates Imagen Hero
  useEffect(() => {
    if (workspaceMode !== 'moodboard') return;
    const onPaste = (e: ClipboardEvent) => {
      if (editingElement || proposalDialogMode || confirmResetOpen || confirmDeleteOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            const targetCell =
              brandingElements.find((el) => el.id === 'hero') ||
              brandingElements.find((el) => el.type === 'image');
            if (targetCell) {
              void handleDropFileOnCell(targetCell.id, file);
            }
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [
    workspaceMode,
    editingElement,
    proposalDialogMode,
    confirmResetOpen,
    confirmDeleteOpen,
    brandingElements,
    handleDropFileOnCell,
  ]);

  // Swap two cells of the same type via Drag & Drop
  const handleSwapCells = useCallback(
    (sourceId: string, targetId: string) => {
      const source = brandingElements.find((e) => e.id === sourceId);
      const target = brandingElements.find((e) => e.id === targetId);
      if (!source || !target || source.type !== target.type) return;

      pushUndoSnapshot();
      const next = brandingElements.map((el) => {
        if (el.id === sourceId) return { ...el, data: { ...target.data } };
        if (el.id === targetId) return { ...el, data: { ...source.data } };
        return el;
      });
      setBrandingElements(next);
      toast({
        title: 'Celdas intercambiadas',
        description: `${source.label} ↔ ${target.label}`,
      });
    },
    [brandingElements, pushUndoSnapshot, setBrandingElements, toast]
  );

  // Extract 6 dominant colors from any image and apply to color1..color6
  const handleExtractPaletteFromImage = useCallback(
    async (imageUrl: string) => {
      try {
        setIsExtractingPalette(true);
        const extracted = await extractDominantColorsFromImage(imageUrl, 6);
        const colorCells = brandingElements.filter((el) => el.type === 'color');
        if (colorCells.length === 0) return;

        pushUndoSnapshot();
        let idx = 0;
        const next = brandingElements.map((el) => {
          if (el.type !== 'color') return el;
          const hex = extracted[idx % extracted.length];
          idx += 1;
          return {
            ...el,
            data: {
              ...el.data,
              color1: hex,
              style: el.data.style || 'solid',
            },
          };
        });
        setBrandingElements(next);
        toast({
          title: 'Paleta extraída',
          description: `Se actualizaron ${Math.min(extracted.length, colorCells.length)} colores desde la imagen.`,
        });
      } catch (err: any) {
        toast({
          variant: 'destructive',
          title: 'No se pudo extraer la paleta',
          description: err?.message || 'Error al analizar los píxeles de la imagen.',
        });
      } finally {
        setIsExtractingPalette(false);
      }
    },
    [brandingElements, pushUndoSnapshot, setBrandingElements, toast]
  );

  // Handlers
  const handleSaveElement = async (id: string, data: any) => {
    try {
      pushUndoSnapshot();
      const next = brandingElements.map((el) =>
        el.id === id ? { ...el, data: { ...el.data, ...data } } : el
      );
      setBrandingElements(next);
      toast({ title: 'Actualizado', description: 'Los cambios se han guardado.' });
    } catch (error) {
      console.error(error);
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudo guardar el cambio.' });
    }
  };

  const handleConfirmReset = () => {
    pushUndoSnapshot();
    setBrandingElements(cloneElements(INITIAL_ELEMENTS));
    applyConfig(DEFAULT_BOARD_CONFIG);
    setConfirmResetOpen(false);
    toast({ title: 'Restablecido', description: 'Moodboard reiniciado a valores iniciales.' });
  };

  const handleRandomLayout = () => {
    pushUndoSnapshot();
    const candidates = LAYOUTS.filter((l) => l.id !== activeLayoutId);
    const random = candidates[Math.floor(Math.random() * candidates.length)] || LAYOUTS[0];
    setActiveLayoutId(random.id);
  };

  // Proposal Switching & Management
  const handleSwitchProposal = (nextId: string) => {
    if (nextId === activeProposalId) return;
    // Persist current edits into the outgoing proposal locally before switching
    if (activeProposal) {
      const outgoing = buildCurrentProposal();
      setMoodboardProposals(
        moodboardProposals.map((p) => (p.id === outgoing.id ? outgoing : p))
      );
    }

    const nextProp = moodboardProposals.find((p) => p.id === nextId);
    if (!nextProp) return;

    hydratedProposalIdRef.current = nextProp.id;
    setActiveProposalId(nextProp.id);
    setBrandingElements(
      Array.isArray(nextProp.elements) && nextProp.elements.length > 0
        ? cloneElements(nextProp.elements)
        : cloneElements(INITIAL_ELEMENTS)
    );
    applyConfig(nextProp.config || DEFAULT_BOARD_CONFIG);
    setActivePilaTheme(nextProp.pilaTheme as Partial<PilaThemeConfig> | undefined);
    setHistoryPast([]);
    setHistoryFuture([]);
    toast({ title: 'Propuesta cargada', description: nextProp.name });
  };

  const handleSaveProposalCloud = async () => {
    const proposal = buildCurrentProposal();
    try {
      setIsSavingProposal(true);
      await saveMoodboardProposalToGas(proposal);
      toast({
        title: 'Propuesta guardada',
        description: `"${proposal.name}" sincronizada con tus datos.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error al guardar propuesta',
        description: err?.message || 'No se pudo sincronizar con Google Sheets.',
      });
    } finally {
      setIsSavingProposal(false);
    }
  };

  const handleOpenCreateProposal = () => {
    setProposalNameInput(`Propuesta ${moodboardProposals.length + 1}`);
    setCloneCurrentOnCreate(true);
    setProposalDialogMode('create');
  };

  const handleOpenRenameProposal = () => {
    setProposalNameInput(activeProposal?.name || 'Marca Principal');
    setProposalDialogMode('rename');
  };

  const handleSubmitProposalDialog = async () => {
    const trimmed = proposalNameInput.trim();
    if (!trimmed) return;

    if (proposalDialogMode === 'create') {
      // Save outgoing edits locally
      const outgoingList = activeProposal
        ? moodboardProposals.map((p) => (p.id === activeProposal.id ? buildCurrentProposal() : p))
        : [...moodboardProposals];

      const newId = `prop-${Date.now()}`;
      const newProposal: MoodboardProposal = {
        id: newId,
        name: trimmed,
        updatedAt: new Date().toISOString(),
        elements: cloneCurrentOnCreate
          ? cloneElements(brandingElements)
          : cloneElements(INITIAL_ELEMENTS),
        config: cloneCurrentOnCreate ? { ...currentConfig } : { ...DEFAULT_BOARD_CONFIG },
        pilaTheme: cloneCurrentOnCreate
          ? ((activePilaTheme || DEFAULT_PILA_THEME) as unknown as Record<string, unknown>)
          : (DEFAULT_PILA_THEME as unknown as Record<string, unknown>),
      };

      setMoodboardProposals([...outgoingList, newProposal]);
      hydratedProposalIdRef.current = newProposal.id;
      setActiveProposalId(newProposal.id);
      setBrandingElements(cloneElements(newProposal.elements));
      applyConfig(newProposal.config);
      setActivePilaTheme(newProposal.pilaTheme as Partial<PilaThemeConfig>);
      setHistoryPast([]);
      setHistoryFuture([]);
      setProposalDialogMode(null);

      try {
        setIsSavingProposal(true);
        await saveMoodboardProposalToGas(newProposal);
        toast({ title: 'Propuesta creada', description: `"${trimmed}" lista para editar.` });
      } catch (err: any) {
        toast({
          variant: 'destructive',
          title: 'Creada solo localmente',
          description: err?.message || 'No se pudo subir a la nube todavía.',
        });
      } finally {
        setIsSavingProposal(false);
      }
      return;
    }

    if (proposalDialogMode === 'rename' && activeProposal) {
      const renamed = buildCurrentProposal(trimmed, activeProposal.id);
      setProposalDialogMode(null);
      try {
        setIsSavingProposal(true);
        await saveMoodboardProposalToGas(renamed);
        toast({ title: 'Propuesta renombrada', description: `Ahora se llama "${trimmed}".` });
      } catch (err: any) {
        toast({
          variant: 'destructive',
          title: 'Error al renombrar en la nube',
          description: err?.message || 'Intenta nuevamente.',
        });
      } finally {
        setIsSavingProposal(false);
      }
    }
  };

  const handleDuplicateProposal = async () => {
    if (!activeProposal) return;
    const copyName = `${activeProposal.name} (copia)`;
    const outgoing = buildCurrentProposal();
    const duplicated: MoodboardProposal = {
      ...outgoing,
      id: `prop-${Date.now()}`,
      name: copyName,
      updatedAt: new Date().toISOString(),
    };
    const updatedList = moodboardProposals.map((p) => (p.id === outgoing.id ? outgoing : p));
    setMoodboardProposals([...updatedList, duplicated]);
    hydratedProposalIdRef.current = duplicated.id;
    setActiveProposalId(duplicated.id);
    setHistoryPast([]);
    setHistoryFuture([]);
    try {
      setIsSavingProposal(true);
      await saveMoodboardProposalToGas(duplicated);
      toast({ title: 'Propuesta duplicada', description: `Se creó "${copyName}".` });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Duplicada localmente',
        description: err?.message || 'No se pudo sincronizar la copia.',
      });
    } finally {
      setIsSavingProposal(false);
    }
  };

  const handleConfirmDeleteProposal = async () => {
    if (!activeProposal || moodboardProposals.length <= 1) {
      setConfirmDeleteOpen(false);
      return;
    }
    const targetId = activeProposal.id;
    const targetName = activeProposal.name;
    const remaining = moodboardProposals.filter((p) => p.id !== targetId);
    const nextActive = remaining[0];

    try {
      setIsDeletingProposal(true);
      await deleteMoodboardProposalFromGas(targetId);
      if (nextActive) {
        hydratedProposalIdRef.current = nextActive.id;
        setActiveProposalId(nextActive.id);
        setBrandingElements(cloneElements(nextActive.elements));
        applyConfig(nextActive.config || DEFAULT_BOARD_CONFIG);
        setActivePilaTheme(nextActive.pilaTheme as Partial<PilaThemeConfig> | undefined);
        setHistoryPast([]);
        setHistoryFuture([]);
      }
      toast({ title: 'Propuesta eliminada', description: `Se eliminó "${targetName}".` });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'No se pudo eliminar',
        description: err?.message || 'Error al eliminar la propuesta.',
      });
    } finally {
      setIsDeletingProposal(false);
      setConfirmDeleteOpen(false);
    }
  };

  const handlePilaThemeChange = useCallback((nextTheme: PilaThemeConfig) => {
    setActivePilaTheme(nextTheme);
  }, []);

  // Palette copy helpers
  const moodboardPalette = useMemo(
    () => extractMoodboardHexColors(brandingElements),
    [brandingElements]
  );

  const imageElements = useMemo(
    () => brandingElements.filter((e) => e.type === 'image'),
    [brandingElements]
  );

  const handleCopyFullPalette = async (mode: 'text' | 'css') => {
    if (moodboardPalette.length === 0) return;
    const content =
      mode === 'css'
        ? buildPaletteCssSnippet(moodboardPalette)
        : buildPaletteTextSummary(moodboardPalette, activeProposal?.name || 'Moodboard');
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMode(mode);
      window.setTimeout(() => setCopiedMode(null), 1500);
      toast({
        title: mode === 'css' ? 'Variables CSS copiadas' : 'Paleta copiada',
        description:
          mode === 'css'
            ? 'Bloque :root listo para pegar en tu hoja de estilos.'
            : `${moodboardPalette.length} colores (HEX y RGB) copiados al portapapeles.`,
      });
    } catch {
      toast({
        variant: 'destructive',
        title: 'No se pudo copiar',
        description: 'El navegador bloqueó el acceso al portapapeles.',
      });
    }
  };

  // JSON Import / Export
  const handleExportJson = () => {
    const data = {
      version: 2,
      name: activeProposal?.name || 'Moodboard',
      brandingElements,
      config: currentConfig,
      pilaTheme: activePilaTheme || DEFAULT_PILA_THEME,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const slug = (activeProposal?.name || 'moodboard-propuesta')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    link.download = `${slug}.json`;
    link.click();
    URL.revokeObjectURL(url);
    toast({ title: 'Exportado', description: 'Propuesta guardada como JSON.' });
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = JSON.parse(event.target?.result as string);
        pushUndoSnapshot();
        if (Array.isArray(data.brandingElements)) {
          setBrandingElements(data.brandingElements);
        }
        if (data.config) {
          applyConfig({ ...currentConfig, ...data.config });
        }
        if (data.pilaTheme) {
          setActivePilaTheme(data.pilaTheme);
        }
        toast({ title: 'Importado', description: 'Propuesta cargada correctamente.' });
      } catch {
        toast({ variant: 'destructive', title: 'Error', description: 'Archivo JSON inválido.' });
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  // Image Export
  const handleExport = async () => {
    if (!moodboardRef.current) return;
    try {
      setIsExporting(true);
      await new Promise((resolve) => setTimeout(resolve, 100));

      const options = {
        quality: 1,
        pixelRatio: 2,
        cacheBust: true,
        style: { transform: 'scale(1)', transformOrigin: 'top left' },
        backgroundColor: includeBackground ? bgColor : 'transparent',
      };

      let dataUrl;
      if (exportFormat === 'jpg') {
        options.backgroundColor = includeBackground ? bgColor : '#ffffff';
        dataUrl = await toJpeg(moodboardRef.current, options);
      } else {
        dataUrl = await toPng(moodboardRef.current, options);
      }

      const link = document.createElement('a');
      const slug = (activeProposal?.name || 'moodboard-marca')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-');
      link.download = `${slug}.${exportFormat}`;
      link.href = dataUrl;
      link.click();

      toast({ title: 'Exportado', description: 'El moodboard se ha descargado correctamente.' });
    } catch (error) {
      console.error('Error exporting moodboard:', error);
      toast({
        variant: 'destructive',
        title: 'Error',
        description: 'No se pudo exportar el moodboard.',
      });
    } finally {
      setIsExporting(false);
    }
  };

  // Grid Logic
  const activeLayout = LAYOUTS.find((l) => l.id === activeLayoutId) || LAYOUTS[0];
  const gridTemplateAreas = activeLayout.areas.map((row) => `"${row}"`).join(' ');
  const gridColumns = activeLayout.areas[0].split(' ').length;
  const gridRows = activeLayout.areas.length;

  const renderCell = (areaName: string) => {
    const element = brandingElements.find((e) => e.id === areaName);
    if (!element) {
      return (
        <div
          key={areaName}
          style={{ gridArea: areaName, borderRadius: `${borderRadius}px` }}
          className="border border-dashed bg-muted/20"
        />
      );
    }

    if (element.type === 'typography') {
      return (
        <TypographyCell
          key={element.id}
          element={element}
          onClick={() => setEditingElement(element)}
          style={{ gridArea: areaName, borderRadius: `${borderRadius}px` }}
          className="h-full w-full"
          aspectRatio={aspectRatio}
          isExporting={isExporting}
        />
      );
    }

    if (element.type === 'image') {
      return (
        <ImageCell
          key={element.id}
          element={element}
          onClick={() => setEditingElement(element)}
          onDropFile={handleDropFileOnCell}
          onSwapCells={handleSwapCells}
          style={{ gridArea: areaName, borderRadius: `${borderRadius}px` }}
          className="h-full w-full"
          isExporting={isExporting}
        />
      );
    }

    return (
      <ColorCell
        key={element.id}
        element={element}
        onClick={() => setEditingElement(element)}
        onSwapCells={handleSwapCells}
        onCopyHex={(hex) =>
          toast({ title: 'Color copiado', description: `${hex} copiado al portapapeles.` })
        }
        style={{ gridArea: areaName, borderRadius: `${borderRadius}px` }}
        className="h-full w-full"
        shape={roundColors ? 'circle' : 'square'}
        isExporting={isExporting}
      />
    );
  };

  const areaNames = useMemo(() => {
    const areas = new Set<string>();
    activeLayout.areas.forEach((row) => {
      row.split(' ').forEach((area) => areas.add(area));
    });
    return Array.from(areas);
  }, [activeLayout]);

  if (!brandingElements) {
    return (
      <div className="flex h-96 items-center justify-center">
        <RefreshCw className="animate-spin" />
      </div>
    );
  }

  return (
    <PageLayout
      title="Moodboard Interactivo"
      subtitle={
        workspaceMode === 'pila-calendar'
          ? 'Genera la cuadrícula plana del calendario de pagos PILA lista para editar.'
          : 'Define, organiza y sincroniza la identidad visual de tu marca.'
      }
      onBackRoute="/app/dashboard"
      actions={
        <div className="inline-flex items-center rounded-xl border border-border bg-muted/60 p-1 w-full sm:w-auto">
          <Button
            type="button"
            variant={workspaceMode === 'moodboard' ? 'default' : 'ghost'}
            size="sm"
            className="flex-1 sm:flex-none h-9 rounded-lg text-xs sm:text-sm"
            onClick={() => setWorkspaceMode('moodboard')}
          >
            <Palette className="w-4 h-4 mr-1.5" /> Moodboard
          </Button>
          <Button
            type="button"
            variant={workspaceMode === 'pila-calendar' ? 'default' : 'ghost'}
            size="sm"
            className="flex-1 sm:flex-none h-9 rounded-lg text-xs sm:text-sm"
            onClick={() => setWorkspaceMode('pila-calendar')}
          >
            <CalendarDays className="w-4 h-4 mr-1.5" /> Calendario PILA
          </Button>
        </div>
      }
    >
      {/* Barra de Propuestas / Proyectos + Historial Undo/Redo */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5 shadow-xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <FolderKanban className="h-4 w-4 text-primary shrink-0" />
            <span className="hidden sm:inline">Propuesta:</span>
          </div>

          <Select value={activeProposal?.id || ''} onValueChange={handleSwitchProposal}>
            <SelectTrigger className="h-9 w-[190px] sm:w-[220px] text-xs font-medium">
              <SelectValue placeholder="Seleccionar propuesta" />
            </SelectTrigger>
            <SelectContent>
              {moodboardProposals.map((prop) => (
                <SelectItem key={prop.id} value={prop.id}>
                  {prop.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-9 w-9"
              onClick={handleOpenCreateProposal}
              title="Nueva propuesta"
            >
              <Plus className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-9 w-9"
              onClick={handleOpenRenameProposal}
              disabled={!activeProposal}
              title="Renombrar propuesta"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-9 w-9"
              onClick={handleDuplicateProposal}
              disabled={!activeProposal || isSavingProposal}
              title="Duplicar propuesta"
            >
              <Files className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-9 w-9 text-destructive hover:text-destructive"
              onClick={() => setConfirmDeleteOpen(true)}
              disabled={moodboardProposals.length <= 1 || isDeletingProposal}
              title={
                moodboardProposals.length <= 1
                  ? 'Debe existir al menos una propuesta'
                  : 'Eliminar propuesta'
              }
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <div className="flex items-center gap-2 ml-auto">
          {workspaceMode === 'moodboard' && (
            <div className="flex items-center gap-1 border-r border-border pr-2">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-9 w-9"
                onClick={handleUndo}
                disabled={historyPast.length === 0}
                title="Deshacer (Ctrl+Z)"
              >
                <Undo2 className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-9 w-9"
                onClick={handleRedo}
                disabled={historyFuture.length === 0}
                title="Rehacer (Ctrl+Y)"
              >
                <Redo2 className="h-4 w-4" />
              </Button>
            </div>
          )}

          <Button
            type="button"
            size="sm"
            className="h-9 text-xs font-semibold"
            onClick={handleSaveProposalCloud}
            disabled={isSavingProposal}
          >
            {isSavingProposal ? (
              <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
            ) : (
              <CloudUpload className="h-3.5 w-3.5 mr-1.5" />
            )}
            {isSavingProposal ? 'Guardando...' : 'Guardar propuesta'}
          </Button>
        </div>
      </div>

      {workspaceMode === 'pila-calendar' ? (
        <PilaCalendarGenerator
          moodboardColors={moodboardPalette.map((c) => c.hex)}
          externalTheme={activePilaTheme}
          onThemeChange={handlePilaThemeChange}
        />
      ) : (
        <div className="flex flex-col gap-6 lg:flex-row">
          {/* Controls Sidebar */}
          <div className="w-full lg:w-80 flex-shrink-0 space-y-6">
            <Card>
              <CardContent className="p-4">
                <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                  <TabsList className="grid w-full grid-cols-3 mb-6">
                    <TabsTrigger value="layout">Layout</TabsTrigger>
                    <TabsTrigger value="styles">Estilos</TabsTrigger>
                    <TabsTrigger value="export">Exportar</TabsTrigger>
                  </TabsList>

                  {activeTab === 'layout' && (
                    <div className="space-y-6">
                      <div className="space-y-3">
                        <Label className="text-base font-semibold">Proporción (Aspect Ratio)</Label>
                        <div className="grid grid-cols-3 gap-2">
                          <Button
                            variant={aspectRatio === '9:16' ? 'default' : 'outline'}
                            className="flex-col gap-2 h-16"
                            onClick={() => {
                              pushUndoSnapshot();
                              setAspectRatio('9:16');
                            }}
                          >
                            <Smartphone className="h-4 w-4" /> <span className="text-[10px]">9:16</span>
                          </Button>
                          <Button
                            variant={aspectRatio === '1:1' ? 'default' : 'outline'}
                            className="flex-col gap-2 h-16"
                            onClick={() => {
                              pushUndoSnapshot();
                              setAspectRatio('1:1');
                            }}
                          >
                            <Square className="h-4 w-4" /> <span className="text-[10px]">1:1</span>
                          </Button>
                          <Button
                            variant={aspectRatio === '16:9' ? 'default' : 'outline'}
                            className="flex-col gap-2 h-16"
                            onClick={() => {
                              pushUndoSnapshot();
                              setAspectRatio('16:9');
                            }}
                          >
                            <Monitor className="h-4 w-4" /> <span className="text-[10px]">16:9</span>
                          </Button>
                        </div>
                      </div>

                      <div className="space-y-3">
                        <Label className="text-base font-semibold">Distribución</Label>
                        <div className="grid grid-cols-3 gap-2">
                          {LAYOUTS.map((layout) => (
                            <Button
                              key={layout.id}
                              variant={activeLayoutId === layout.id ? 'default' : 'outline'}
                              className="h-20 flex-col gap-2"
                              onClick={() => {
                                pushUndoSnapshot();
                                setActiveLayoutId(layout.id);
                              }}
                            >
                              {layout.icon === 'LayoutTemplate' && (
                                <LayoutTemplate className="h-5 w-5" />
                              )}
                              {layout.icon === 'Grid' && <Grid className="h-5 w-5" />}
                              {layout.icon === 'LayoutGrid' && <LayoutGrid className="h-5 w-5" />}
                              {layout.icon === 'Monitor' && <Monitor className="h-5 w-5" />}
                              <span className="text-[10px] text-center leading-tight">
                                {layout.name}
                              </span>
                            </Button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <Button variant="secondary" className="w-full" onClick={handleRandomLayout}>
                          <Shuffle className="mr-2 h-4 w-4" /> Distribución Aleatoria
                        </Button>
                      </div>
                    </div>
                  )}

                  {activeTab === 'styles' && (
                    <div className="space-y-6">
                      {/* Extraer paleta desde una imagen del tablero */}
                      {imageElements.length > 0 && (
                        <div className="rounded-xl border border-primary/25 bg-primary/[0.04] p-3 space-y-2.5">
                          <Label className="text-xs font-semibold uppercase tracking-wide text-foreground flex items-center gap-1.5">
                            <Sparkles className="h-3.5 w-3.5 text-primary" />
                            Extraer paleta desde imagen
                          </Label>
                          <div className="flex gap-2">
                            <Select value={extractSourceId} onValueChange={setExtractSourceId}>
                              <SelectTrigger className="h-9 text-xs flex-1">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {imageElements.map((imgEl) => (
                                  <SelectItem key={imgEl.id} value={imgEl.id}>
                                    {imgEl.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <Button
                              type="button"
                              size="sm"
                              className="h-9 text-xs shrink-0"
                              disabled={isExtractingPalette}
                              onClick={() => {
                                const src = imageElements.find((i) => i.id === extractSourceId);
                                if (src?.data.url) {
                                  void handleExtractPaletteFromImage(src.data.url);
                                }
                              }}
                            >
                              {isExtractingPalette ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                'Extraer'
                              )}
                            </Button>
                          </div>
                        </div>
                      )}

                      <div className="space-y-3">
                        <div className="flex justify-between">
                          <Label className="text-base font-semibold">Espaciado (Gap)</Label>
                          <span className="text-sm text-muted-foreground tabular-nums">{gap}px</span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="48"
                          step="4"
                          value={gap}
                          onChange={(e) => setGap(Number(e.target.value))}
                          className="w-full accent-primary"
                        />
                      </div>

                      <div className="space-y-3">
                        <div className="flex justify-between">
                          <Label className="text-base font-semibold">Redondeo (Radius)</Label>
                          <span className="text-sm text-muted-foreground tabular-nums">
                            {borderRadius}px
                          </span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="64"
                          step="4"
                          value={borderRadius}
                          onChange={(e) => setBorderRadius(Number(e.target.value))}
                          className="w-full accent-primary"
                        />
                      </div>

                      <div className="space-y-3">
                        <Label className="text-base font-semibold">Color de Fondo</Label>
                        <div className="flex gap-2">
                          <label className="relative h-10 w-10 shrink-0 rounded-md border border-border overflow-hidden cursor-pointer">
                            <input
                              type="color"
                              value={normalizeHex(bgColor, '#FFFFFF')}
                              onChange={(e) => setBgColor(e.target.value.toUpperCase())}
                              className="absolute inset-0 h-full w-full opacity-0 cursor-pointer"
                            />
                            <span
                              className="block h-full w-full"
                              style={{ backgroundColor: bgColor }}
                            />
                          </label>
                          <Input
                            type="text"
                            value={bgColor}
                            onChange={(e) => setBgColor(e.target.value)}
                            placeholder="#FFFFFF"
                            className="font-mono uppercase"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between rounded-lg border p-3 shadow-sm">
                        <Label htmlFor="shape-toggle" className="flex flex-col">
                          <span className="font-semibold">Formas Suaves</span>
                          <span className="text-xs text-muted-foreground">Paleta circular</span>
                        </Label>
                        <Switch
                          id="shape-toggle"
                          checked={roundColors}
                          onCheckedChange={(checked) => {
                            pushUndoSnapshot();
                            setRoundColors(checked);
                          }}
                        />
                      </div>

                      {/* Copiar paleta completa */}
                      <div className="space-y-2 pt-2 border-t">
                        <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          Copiar paleta ({moodboardPalette.length} colores)
                        </Label>
                        <div className="grid grid-cols-2 gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-9 text-xs"
                            onClick={() => handleCopyFullPalette('text')}
                          >
                            {copiedMode === 'text' ? (
                              <Check className="mr-1.5 h-3.5 w-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="mr-1.5 h-3.5 w-3.5" />
                            )}
                            HEX / RGB
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-9 text-xs"
                            onClick={() => handleCopyFullPalette('css')}
                          >
                            {copiedMode === 'css' ? (
                              <Check className="mr-1.5 h-3.5 w-3.5 text-emerald-500" />
                            ) : (
                              <Code2 className="mr-1.5 h-3.5 w-3.5" />
                            )}
                            CSS :root
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}

                  {activeTab === 'export' && (
                    <div className="space-y-6">
                      <div className="bg-primary/5 rounded-lg p-4 text-sm text-primary border border-primary/20">
                        <p className="font-semibold mb-1">Exportar Moodboard</p>
                        <p>
                          Descarga una imagen en alta resolución limpia (sin etiquetas ni controles)
                          para compartir con tu equipo o clientes.
                        </p>
                      </div>

                      <div className="space-y-4">
                        <div className="space-y-2">
                          <Label className="text-sm font-semibold">Formato de Imagen</Label>
                          <Select
                            value={exportFormat}
                            onValueChange={(v: 'png' | 'jpg') => setExportFormat(v)}
                          >
                            <SelectTrigger>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="png">
                                PNG (Alta calidad, soporta transparencia)
                              </SelectItem>
                              <SelectItem value="jpg">JPG (Menor peso)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        <div className="flex items-center justify-between rounded-lg border p-3 shadow-sm">
                          <Label htmlFor="bg-toggle" className="flex flex-col">
                            <span className="font-semibold">Incluir Fondo</span>
                            <span className="text-xs text-muted-foreground">
                              Exportar con el color de fondo actual
                            </span>
                          </Label>
                          <Switch
                            id="bg-toggle"
                            checked={includeBackground}
                            onCheckedChange={setIncludeBackground}
                            disabled={exportFormat === 'jpg'}
                          />
                        </div>
                      </div>

                      <Button
                        className="w-full h-12 text-base"
                        onClick={handleExport}
                        disabled={isExporting}
                      >
                        {isExporting ? (
                          <RefreshCw className="mr-2 h-5 w-5 animate-spin" />
                        ) : (
                          <Download className="mr-2 h-5 w-5" />
                        )}
                        {isExporting ? 'Generando...' : 'Descargar Imagen'}
                      </Button>

                      <div className="pt-4 border-t space-y-4">
                        <div className="space-y-2">
                          <Label className="text-sm font-semibold">Copiar Paleta</Label>
                          <div className="grid grid-cols-2 gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleCopyFullPalette('text')}
                            >
                              <Copy className="mr-1.5 h-3.5 w-3.5" /> HEX / RGB
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleCopyFullPalette('css')}
                            >
                              <Code2 className="mr-1.5 h-3.5 w-3.5" /> CSS :root
                            </Button>
                          </div>
                        </div>

                        <div className="space-y-2">
                          <Label className="text-sm font-semibold">Datos del Moodboard (JSON)</Label>
                          <div className="grid grid-cols-2 gap-2">
                            <Button variant="outline" onClick={handleExportJson}>
                              <Download className="mr-2 h-4 w-4" /> Exportar
                            </Button>
                            <Button variant="outline" onClick={() => fileInputRef.current?.click()}>
                              <Upload className="mr-2 h-4 w-4" /> Importar
                            </Button>
                            <input
                              type="file"
                              accept=".json"
                              className="hidden"
                              ref={fileInputRef}
                              onChange={handleImportJson}
                            />
                          </div>
                        </div>

                        <Button
                          variant="ghost"
                          className="w-full text-destructive hover:text-destructive hover:bg-destructive/10"
                          onClick={() => setConfirmResetOpen(true)}
                        >
                          <RefreshCw className="mr-2 h-4 w-4" /> Restablecer Todo
                        </Button>
                      </div>
                    </div>
                  )}
                </Tabs>
              </CardContent>
            </Card>

            <div className="bg-muted/50 rounded-lg p-4 text-xs text-muted-foreground border space-y-1.5">
              <p className="font-semibold text-foreground">Atajos interactivos:</p>
              <p>• Arrastra una imagen desde tu PC sobre cualquier recuadro o pega con Ctrl+V.</p>
              <p>• Arrastra una celda sobre otra del mismo tipo para intercambiarlas.</p>
              <p>• Usa Ctrl+Z / Ctrl+Y para deshacer o rehacer cambios.</p>
            </div>
          </div>

          {/* Main Grid Canvas */}
          <div className="flex-grow flex justify-center items-start overflow-hidden">
            <div
              ref={moodboardRef}
              className="w-full transition-all duration-300 ease-in-out"
              style={{
                aspectRatio:
                  aspectRatio === '1:1' ? '1/1' : aspectRatio === '16:9' ? '16/9' : '9/16',
                backgroundColor: bgColor,
                padding: `${gap}px`,
                borderRadius: '16px',
              }}
            >
              {/* Mobile Stacked View (Fallback) */}
              <div className="flex flex-col md:hidden" style={{ gap: `${gap}px` }}>
                {brandingElements
                  .filter((e) => e.type === 'typography')
                  .map((e) => (
                    <div key={e.id} className="w-full">
                      {renderCell(e.id)}
                    </div>
                  ))}
                {brandingElements
                  .filter((e) => e.type === 'image')
                  .map((e) => (
                    <div key={e.id} className="aspect-video w-full">
                      {renderCell(e.id)}
                    </div>
                  ))}
                <div className="grid grid-cols-3" style={{ gap: `${gap}px` }}>
                  {brandingElements
                    .filter((e) => e.type === 'color')
                    .map((e) => (
                      <div key={e.id} className="aspect-square">
                        {renderCell(e.id)}
                      </div>
                    ))}
                </div>
              </div>

              {/* Desktop CSS Grid */}
              <div
                className="hidden md:grid h-full w-full transition-all duration-500 ease-in-out"
                style={{
                  gap: `${gap}px`,
                  gridTemplateAreas: gridTemplateAreas,
                  gridTemplateColumns:
                    (activeLayout as any).colTemplate || `repeat(${gridColumns}, 1fr)`,
                  gridTemplateRows: (activeLayout as any).rowTemplate || `repeat(${gridRows}, 1fr)`,
                }}
              >
                {areaNames.map((area) => renderCell(area))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Edición de Celda */}
      <EditModal
        isOpen={!!editingElement}
        onClose={() => setEditingElement(null)}
        element={editingElement}
        onSave={handleSaveElement}
        onExtractPalette={handleExtractPaletteFromImage}
      />

      {/* Modal Crear / Renombrar Propuesta */}
      <Dialog
        open={proposalDialogMode !== null}
        onOpenChange={(open: boolean) => {
          if (!open) setProposalDialogMode(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {proposalDialogMode === 'create' ? 'Nueva Propuesta de Marca' : 'Renombrar Propuesta'}
            </DialogTitle>
            <DialogDescription>
              {proposalDialogMode === 'create'
                ? 'Guarda diferentes versiones de Moodboard y Calendario PILA por campaña o cliente.'
                : 'Actualiza el nombre visible de esta propuesta.'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="proposal-name-input">Nombre de la propuesta</Label>
              <Input
                id="proposal-name-input"
                value={proposalNameInput}
                onChange={(e) => setProposalNameInput(e.target.value)}
                placeholder="Ej: Campaña Mayo 2026"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSubmitProposalDialog();
                  }
                }}
              />
            </div>

            {proposalDialogMode === 'create' && (
              <div className="flex items-center justify-between rounded-lg border p-3">
                <div>
                  <p className="text-xs font-semibold">Partir de la propuesta actual</p>
                  <p className="text-[11px] text-muted-foreground">
                    Desactívalo para iniciar con la plantilla limpia por defecto.
                  </p>
                </div>
                <Switch
                  checked={cloneCurrentOnCreate}
                  onCheckedChange={setCloneCurrentOnCreate}
                />
              </div>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setProposalDialogMode(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={() => void handleSubmitProposalDialog()}
              disabled={!proposalNameInput.trim() || isSavingProposal}
            >
              {proposalDialogMode === 'create' ? 'Crear Propuesta' : 'Guardar Nombre'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmación Restablecer Moodboard */}
      <Dialog open={confirmResetOpen} onOpenChange={setConfirmResetOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>¿Restablecer Moodboard?</DialogTitle>
            <DialogDescription>
              Se restaurarán las imágenes, colores y tipografía iniciales en la propuesta actual.
              Podrás deshacer este cambio con Ctrl+Z.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setConfirmResetOpen(false)}>
              Cancelar
            </Button>
            <Button type="button" variant="destructive" onClick={handleConfirmReset}>
              Restablecer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmación Eliminar Propuesta */}
      <Dialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>¿Eliminar propuesta?</DialogTitle>
            <DialogDescription>
              Se eliminará permanentemente "{activeProposal?.name}" (incluyendo su copia en la nube).
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setConfirmDeleteOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void handleConfirmDeleteProposal()}
              disabled={isDeletingProposal}
            >
              {isDeletingProposal ? 'Eliminando...' : 'Eliminar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageLayout>
  );
};
