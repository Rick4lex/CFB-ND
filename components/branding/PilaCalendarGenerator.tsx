import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Palette,
  SlidersHorizontal,
  Check,
  Eraser,
  Edit3,
  Star,
  Wand2,
  Shuffle,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import { toJpeg, toPng } from 'html-to-image';
import {
  Button,
  Card,
  CardContent,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
  Tabs,
  TabsList,
  TabsTrigger,
  ScrollArea,
} from '../ui/Shared';
import { useToast } from '../../hooks/use-toast';
import {
  MONTH_NAMES_ES,
  PILA_DEFAULT_RANGES,
  WEEKDAY_PRESETS,
  buildPilaCalendarGrid,
  getColombianHolidaysForMonth,
} from '../../lib/pila-calendar';
import {
  evaluateContrast,
  getContrastRatio,
  getRelativeLuminance,
  normalizeHex,
  pickReadableTextColor,
} from '../../lib/branding-utils';

type HeaderStyle = 'bar' | 'underline' | 'plain';

export interface PilaThemeConfig {
  transparentBg: boolean;
  canvasBg: string;
  headerStyle: HeaderStyle;
  headerAccentBg: string;
  headerTextColor: string;
  cellBg: string;
  cellDayColor: string;
  cellDigitsColor: string;
  holidayBg: string;
  holidayDayColor: string;
  borderRadius: number;
  gap: number;
  padding: number;
  dayFontSize: number;
  digitsFontSize: number;
  headerFontSize: number;
  cellMinHeight: number;
  weekdayPreset: keyof typeof WEEKDAY_PRESETS;
}

const STORAGE_KEY = 'cfbnd_pila_calendar_style_v1';

const COLOR_PRESETS: Array<{ id: string; name: string; preview: [string, string, string, string]; patch: Partial<PilaThemeConfig> }> = [
  {
    id: 'terracota',
    name: 'Terracota',
    preview: ['#DF8D75', '#FCE68A', '#F7E8D0', '#2B2118'],
    patch: {
      transparentBg: false,
      canvasBg: '#DF8D75',
      headerStyle: 'underline',
      headerAccentBg: '#FCE68A',
      headerTextColor: '#FCE68A',
      cellBg: '#F7E8D0',
      cellDayColor: '#DF8D75',
      cellDigitsColor: '#3E2A23',
      holidayBg: '#2B2118',
      holidayDayColor: '#FFF5E4',
    },
  },
  {
    id: 'vino',
    name: 'Chocolate / Vino',
    preview: ['#3C2D28', '#C72C4B', '#F7E8D0', '#A51D3D'],
    patch: {
      transparentBg: false,
      canvasBg: '#3C2D28',
      headerStyle: 'bar',
      headerAccentBg: '#C72C4B',
      headerTextColor: '#FFFFFF',
      cellBg: '#F7E8D0',
      cellDayColor: '#D4806A',
      cellDigitsColor: '#3C2D28',
      holidayBg: '#A51D3D',
      holidayDayColor: '#FFFFFF',
    },
  },
  {
    id: 'claro',
    name: 'Corporativo',
    preview: ['#F8FAFC', '#0F172A', '#FFFFFF', '#E11D48'],
    patch: {
      transparentBg: false,
      canvasBg: '#F1F5F9',
      headerStyle: 'bar',
      headerAccentBg: '#0F172A',
      headerTextColor: '#FFFFFF',
      cellBg: '#FFFFFF',
      cellDayColor: '#1D4ED8',
      cellDigitsColor: '#1E293B',
      holidayBg: '#E11D48',
      holidayDayColor: '#FFFFFF',
    },
  },
  {
    id: 'dorado',
    name: 'Oscuro Dorado',
    preview: ['#181512', '#FACC15', '#27221D', '#B91C1C'],
    patch: {
      transparentBg: false,
      canvasBg: '#181512',
      headerStyle: 'bar',
      headerAccentBg: '#FACC15',
      headerTextColor: '#181512',
      cellBg: '#27221D',
      cellDayColor: '#FACC15',
      cellDigitsColor: '#F5F5F4',
      holidayBg: '#B91C1C',
      holidayDayColor: '#FFFFFF',
    },
  },
  {
    id: 'esmeralda',
    name: 'Salvia',
    preview: ['#ECFDF5', '#065F46', '#FFFFFF', '#111827'],
    patch: {
      transparentBg: false,
      canvasBg: '#ECFDF5',
      headerStyle: 'bar',
      headerAccentBg: '#065F46',
      headerTextColor: '#FFFFFF',
      cellBg: '#FFFFFF',
      cellDayColor: '#059669',
      cellDigitsColor: '#1F2937',
      holidayBg: '#111827',
      holidayDayColor: '#FFFFFF',
    },
  },
];

export const DEFAULT_PILA_THEME: PilaThemeConfig = {
  transparentBg: false,
  canvasBg: '#3C2D28',
  headerStyle: 'bar',
  headerAccentBg: '#C72C4B',
  headerTextColor: '#FFFFFF',
  cellBg: '#F7E8D0',
  cellDayColor: '#D4806A',
  cellDigitsColor: '#3C2D28',
  holidayBg: '#A51D3D',
  holidayDayColor: '#FFFFFF',
  borderRadius: 16,
  gap: 12,
  padding: 20,
  dayFontSize: 28,
  digitsFontSize: 15,
  headerFontSize: 20,
  cellMinHeight: 92,
  weekdayPreset: 'short',
};

const MOODBOARD_VARIANT_LABELS = [
  'Fondo oscuro + tarjetas claras',
  'Editorial claro',
  'Acento cálido con subrayado',
  'Modo oscuro de alto contraste',
] as const;

function buildMoodboardCalendarPatch(
  rawColors: string[],
  variantIndex: number
): Partial<PilaThemeConfig> {
  const unique = Array.from(
    new Set(rawColors.map((c) => normalizeHex(c, '')).filter(Boolean))
  );
  if (unique.length === 0) return {};

  const byLum = [...unique].sort((a, b) => getRelativeLuminance(a) - getRelativeLuminance(b));
  const darkest = byLum[0];
  const darkAlt = byLum[Math.min(1, byLum.length - 1)];
  const lightest = byLum[byLum.length - 1];
  const lightAlt = byLum[Math.max(0, byLum.length - 2)];
  const midPrimary = byLum[Math.floor(byLum.length / 2)] || unique[0];
  const midSecondary =
    byLum.find((c) => c !== darkest && c !== lightest && c !== midPrimary) ||
    unique[1] ||
    midPrimary;

  const ensureReadableDay = (preferred: string, bg: string) =>
    getContrastRatio(preferred, bg) >= 3.0
      ? preferred
      : pickReadableTextColor(bg, '#FFFFFF', '#18181B');

  const safeLightCard = getRelativeLuminance(lightest) > 0.65 ? lightest : '#F8FAFC';
  const safeDarkCanvas = getRelativeLuminance(darkest) < 0.25 ? darkest : '#1F1B18';

  const variant = ((variantIndex % 4) + 4) % 4;

  if (variant === 0) {
    const canvasBg = safeDarkCanvas;
    const headerAccentBg = midPrimary;
    const cellBg = safeLightCard;
    const holidayBg = midSecondary !== cellBg ? midSecondary : darkAlt;
    return {
      transparentBg: false,
      canvasBg,
      headerStyle: 'bar',
      headerAccentBg,
      headerTextColor: pickReadableTextColor(headerAccentBg),
      cellBg,
      cellDayColor: ensureReadableDay(midPrimary, cellBg),
      cellDigitsColor: pickReadableTextColor(cellBg, '#FFFFFF', safeDarkCanvas),
      holidayBg,
      holidayDayColor: pickReadableTextColor(holidayBg),
    };
  }

  if (variant === 1) {
    const canvasBg = safeLightCard;
    const headerAccentBg = safeDarkCanvas;
    const cellBg = '#FFFFFF';
    const holidayBg = midPrimary;
    return {
      transparentBg: false,
      canvasBg,
      headerStyle: 'bar',
      headerAccentBg,
      headerTextColor: pickReadableTextColor(headerAccentBg),
      cellBg,
      cellDayColor: ensureReadableDay(midPrimary, cellBg),
      cellDigitsColor: pickReadableTextColor(cellBg, '#FFFFFF', safeDarkCanvas),
      holidayBg,
      holidayDayColor: pickReadableTextColor(holidayBg),
    };
  }

  if (variant === 2) {
    const canvasBg = midPrimary;
    const headerTextColor = pickReadableTextColor(canvasBg, '#FFFBEB', '#18181B');
    const cellBg = safeLightCard;
    const holidayBg = safeDarkCanvas;
    return {
      transparentBg: false,
      canvasBg,
      headerStyle: 'underline',
      headerAccentBg: headerTextColor,
      headerTextColor,
      cellBg,
      cellDayColor: ensureReadableDay(midPrimary, cellBg),
      cellDigitsColor: pickReadableTextColor(cellBg, '#FFFFFF', safeDarkCanvas),
      holidayBg,
      holidayDayColor: pickReadableTextColor(holidayBg),
    };
  }

  // Variant 3: Alto contraste oscuro
  const canvasBg = safeDarkCanvas;
  const cellBg = darkAlt !== canvasBg && getRelativeLuminance(darkAlt) < 0.35 ? darkAlt : '#272320';
  const headerAccentBg = lightAlt !== cellBg ? lightAlt : midPrimary;
  const holidayBg = midSecondary !== cellBg ? midSecondary : midPrimary;
  return {
    transparentBg: false,
    canvasBg,
    headerStyle: 'bar',
    headerAccentBg,
    headerTextColor: pickReadableTextColor(headerAccentBg),
    cellBg,
    cellDayColor: ensureReadableDay(lightest, cellBg),
    cellDigitsColor: pickReadableTextColor(cellBg, '#F5F5F4', '#18181B'),
    holidayBg,
    holidayDayColor: pickReadableTextColor(holidayBg),
  };
}

const ColorPickerRow = ({
  label,
  value,
  onChange,
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
}) => (
  <div className={`flex items-center justify-between gap-2 ${disabled ? 'opacity-45 pointer-events-none' : ''}`}>
    <span className="text-xs font-medium text-foreground truncate">{label}</span>
    <div className="flex items-center gap-1.5 shrink-0">
      <label className="relative h-8 w-8 rounded-md border border-border overflow-hidden cursor-pointer shrink-0">
        <input
          type="color"
          value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#000000'}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
          disabled={disabled}
        />
        <span className="block w-full h-full" style={{ backgroundColor: value }} />
      </label>
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 w-[86px] font-mono text-xs uppercase px-2"
        maxLength={9}
        disabled={disabled}
      />
    </div>
  </div>
);

interface PilaCalendarGeneratorProps {
  moodboardColors?: string[];
  externalTheme?: Partial<PilaThemeConfig>;
  onThemeChange?: (theme: PilaThemeConfig) => void;
}

export const PilaCalendarGenerator = ({
  moodboardColors = [],
  externalTheme,
  onThemeChange,
}: PilaCalendarGeneratorProps = {}) => {
  const { toast } = useToast();
  const now = new Date();
  const calendarRef = useRef<HTMLDivElement>(null);
  const lastExternalHashRef = useRef<string>('');

  const [year, setYear] = useState<number>(now.getFullYear());
  const [month, setMonth] = useState<number>(now.getMonth());
  const [holidays, setHolidays] = useState<number[]>(() =>
    getColombianHolidaysForMonth(now.getFullYear(), now.getMonth())
  );
  const [startBusinessDay, setStartBusinessDay] = useState<number>(2);
  const [ranges, setRanges] = useState<string[]>([...PILA_DEFAULT_RANGES]);
  const [manualDigits, setManualDigits] = useState<Record<number, string>>({});
  const [hideDaysAfterLastRange, setHideDaysAfterLastRange] = useState<boolean>(false);

  const [interactionMode, setInteractionMode] = useState<'holiday' | 'digits'>('holiday');
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [showRangesEditor, setShowRangesEditor] = useState<boolean>(false);
  const [sidebarTab, setSidebarTab] = useState<'calendar' | 'colors' | 'export'>('calendar');
  const [moodboardVariantIdx, setMoodboardVariantIdx] = useState<number>(0);

  const [exportFormat, setExportFormat] = useState<'png' | 'jpg'>('png');
  const [exportScale, setExportScale] = useState<2 | 3>(3);
  const [isExporting, setIsExporting] = useState<boolean>(false);

  const [theme, setTheme] = useState<PilaThemeConfig>(() => {
    if (externalTheme && Object.keys(externalTheme).length > 0) {
      return { ...DEFAULT_PILA_THEME, ...externalTheme };
    }
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        return { ...DEFAULT_PILA_THEME, ...JSON.parse(saved) };
      }
    } catch {
      // Ignorar
    }
    return DEFAULT_PILA_THEME;
  });

  // Sincronizar cuando cambia la propuesta activa desde el padre
  useEffect(() => {
    if (!externalTheme || Object.keys(externalTheme).length === 0) return;
    const hash = JSON.stringify(externalTheme);
    if (hash === lastExternalHashRef.current) return;
    lastExternalHashRef.current = hash;
    setTheme({ ...DEFAULT_PILA_THEME, ...externalTheme });
  }, [externalTheme]);

  // Guardar preferencias de estilo automáticamente y notificar al padre
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(theme));
    } catch {
      // Ignorar
    }
    onThemeChange?.(theme);
  }, [theme]);

  const updateTheme = (patch: Partial<PilaThemeConfig>) => {
    setTheme((prev) => ({ ...prev, ...patch }));
  };

  const handleApplyMoodboardPalette = (rotate = false) => {
    if (moodboardColors.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Sin paleta en Moodboard',
        description: 'Define colores en el Moodboard para aplicarlos aquí.',
      });
      return;
    }
    const nextIdx = rotate ? (moodboardVariantIdx + 1) % 4 : moodboardVariantIdx;
    setMoodboardVariantIdx(nextIdx);
    const patch = buildMoodboardCalendarPatch(moodboardColors, nextIdx);
    updateTheme(patch);
    toast({
      title: 'Paleta del Moodboard aplicada',
      description: MOODBOARD_VARIANT_LABELS[nextIdx],
    });
  };

  const contrastChecks = useMemo(() => {
    const headerBg = theme.headerStyle === 'bar' ? theme.headerAccentBg : theme.canvasBg;
    return [
      {
        id: 'header',
        label: 'Encabezado',
        result: evaluateContrast(theme.headerTextColor, headerBg),
      },
      {
        id: 'day',
        label: 'Número del día',
        result: evaluateContrast(theme.cellDayColor, theme.cellBg),
      },
      {
        id: 'digits',
        label: 'Dígitos PILA',
        result: evaluateContrast(theme.cellDigitsColor, theme.cellBg),
      },
      {
        id: 'holiday',
        label: 'Día festivo',
        result: evaluateContrast(theme.holidayDayColor, theme.holidayBg),
      },
    ];
  }, [
    theme.headerStyle,
    theme.headerAccentBg,
    theme.canvasBg,
    theme.headerTextColor,
    theme.cellDayColor,
    theme.cellDigitsColor,
    theme.cellBg,
    theme.holidayDayColor,
    theme.holidayBg,
  ]);

  // Cambiar de mes/año recalcula festivos colombianos y limpia overrides del mes anterior
  const handleChangeMonthYear = (nextYear: number, nextMonth: number) => {
    setYear(nextYear);
    setMonth(nextMonth);
    setHolidays(getColombianHolidaysForMonth(nextYear, nextMonth));
    setManualDigits({});
    setSelectedDay(null);
  };

  const handleStepMonth = (delta: -1 | 1) => {
    const d = new Date(year, month + delta, 1);
    handleChangeMonthYear(d.getFullYear(), d.getMonth());
  };

  const grid = useMemo(
    () =>
      buildPilaCalendarGrid({
        year,
        month,
        holidays,
        startBusinessDay,
        ranges,
        manualDigits,
        hideDaysAfterLastRange,
      }),
    [year, month, holidays, startBusinessDay, ranges, manualDigits, hideDaysAfterLastRange]
  );

  const selectedCell = useMemo(() => {
    if (selectedDay === null) return null;
    for (const row of grid.weeks) {
      const found = row.find((c) => c.day === selectedDay);
      if (found) return found;
    }
    return null;
  }, [grid.weeks, selectedDay]);

  const toggleHoliday = (day: number) => {
    setHolidays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b)
    );
  };

  const handleCellClick = (day: number) => {
    if (interactionMode === 'holiday') {
      toggleHoliday(day);
      setSelectedDay(day);
    } else {
      setSelectedDay(day);
    }
  };

  const handleManualDigitsChange = (day: number, value: string) => {
    setManualDigits((prev) => ({ ...prev, [day]: value }));
  };

  const handleClearDayOverride = (day: number) => {
    setManualDigits((prev) => {
      const next = { ...prev };
      delete next[day];
      return next;
    });
  };

  const handleLoadColombiaHolidays = () => {
    const official = getColombianHolidaysForMonth(year, month);
    setHolidays(official);
    toast({
      title: 'Festivos cargados',
      description:
        official.length > 0
          ? `${MONTH_NAMES_ES[month]} ${year}: días ${official.join(', ')}.`
          : `${MONTH_NAMES_ES[month]} ${year} no tiene festivos oficiales en días hábiles.`,
    });
  };

  const handleExportImage = async () => {
    if (!calendarRef.current) return;
    try {
      setIsExporting(true);
      await new Promise((resolve) => window.setTimeout(resolve, 80));

      const useTransparent = exportFormat === 'png' && theme.transparentBg;
      const options = {
        quality: 1,
        pixelRatio: exportScale,
        cacheBust: true,
        backgroundColor: useTransparent ? 'transparent' : theme.canvasBg,
      };

      const dataUrl =
        exportFormat === 'jpg'
          ? await toJpeg(calendarRef.current, { ...options, backgroundColor: theme.canvasBg })
          : await toPng(calendarRef.current, options);

      const monthNum = String(month + 1).padStart(2, '0');
      const link = document.createElement('a');
      link.download = `calendario-pila-${year}-${monthNum}.${exportFormat}`;
      link.href = dataUrl;
      link.click();

      toast({
        title: 'Imagen descargada',
        description: `Calendario plano de ${MONTH_NAMES_ES[month]} ${year} exportado en ${exportFormat.toUpperCase()}.`,
      });
    } catch (error) {
      console.error('Error exporting PILA calendar:', error);
      toast({
        variant: 'destructive',
        title: 'Error al exportar',
        description: 'No se pudo generar la imagen del calendario.',
      });
    } finally {
      setIsExporting(false);
    }
  };

  const weekdayLabels = WEEKDAY_PRESETS[theme.weekdayPreset] || WEEKDAY_PRESETS.short;
  const availableYears = useMemo(() => {
    const base = now.getFullYear();
    return [base - 1, base, base + 1, base + 2, base + 3];
  }, []);

  const manualOverridesCount = Object.keys(manualDigits).length;

  return (
    <div className="flex flex-col gap-6 lg:flex-row items-start">
      {/* Panel de controles */}
      <div className="w-full lg:w-[360px] shrink-0 space-y-4">
        <Card>
          <CardContent className="p-4">
            <Tabs value={sidebarTab} onValueChange={(v: string) => setSidebarTab(v as 'calendar' | 'colors' | 'export')}>
              <TabsList className="grid w-full grid-cols-3 mb-5">
                <TabsTrigger value="calendar" className="text-xs sm:text-sm">
                  <Calendar className="w-3.5 h-3.5 mr-1.5" /> Mes y Días
                </TabsTrigger>
                <TabsTrigger value="colors" className="text-xs sm:text-sm">
                  <Palette className="w-3.5 h-3.5 mr-1.5" /> Colores
                </TabsTrigger>
                <TabsTrigger value="export" className="text-xs sm:text-sm">
                  <Download className="w-3.5 h-3.5 mr-1.5" /> Exportar
                </TabsTrigger>
              </TabsList>

              {/* TAB 1: MES, FESTIVOS Y DÍGITOS */}
              {sidebarTab === 'calendar' && (
                <div className="space-y-5">
                  {/* Selector de Mes y Año */}
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Periodo del calendario
                    </Label>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-10 w-10 shrink-0"
                        onClick={() => handleStepMonth(-1)}
                        title="Mes anterior"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </Button>

                      <Select
                        value={String(month)}
                        onValueChange={(v: string) => handleChangeMonthYear(year, Number(v))}
                      >
                        <SelectTrigger className="h-10 flex-1">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {MONTH_NAMES_ES.map((mName, idx) => (
                            <SelectItem key={mName} value={String(idx)}>
                              {mName}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <Select
                        value={String(year)}
                        onValueChange={(v: string) => handleChangeMonthYear(Number(v), month)}
                      >
                        <SelectTrigger className="h-10 w-[92px] shrink-0">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {availableYears.map((yr) => (
                            <SelectItem key={yr} value={String(yr)}>
                              {yr}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>

                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-10 w-10 shrink-0"
                        onClick={() => handleStepMonth(1)}
                        title="Mes siguiente"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>

                  {/* Acción al hacer clic en los recuadros */}
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Al tocar un día en la vista previa
                    </Label>
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        type="button"
                        variant={interactionMode === 'holiday' ? 'default' : 'outline'}
                        className="h-10 text-xs"
                        onClick={() => setInteractionMode('holiday')}
                      >
                        <Star className="w-3.5 h-3.5 mr-1.5" /> Marcar festivo
                      </Button>
                      <Button
                        type="button"
                        variant={interactionMode === 'digits' ? 'default' : 'outline'}
                        className="h-10 text-xs"
                        onClick={() => setInteractionMode('digits')}
                      >
                        <Edit3 className="w-3.5 h-3.5 mr-1.5" /> Editar dígitos
                      </Button>
                    </div>
                  </div>

                  {/* Editor del día seleccionado */}
                  {selectedCell && selectedCell.day !== null && (
                    <div className="rounded-xl border border-primary/30 bg-primary/[0.04] p-3 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-foreground">
                          Día {selectedCell.day} de {MONTH_NAMES_ES[month]}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-muted-foreground">Festivo</span>
                          <Switch
                            checked={selectedCell.isHoliday}
                            onCheckedChange={() => toggleHoliday(selectedCell.day!)}
                          />
                        </div>
                      </div>

                      {!selectedCell.isHoliday && (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <Label className="text-[11px] text-muted-foreground">
                              Texto de dígitos en este día
                            </Label>
                            {selectedCell.isManualOverride && (
                              <button
                                type="button"
                                onClick={() => handleClearDayOverride(selectedCell.day!)}
                                className="text-[11px] text-primary hover:underline"
                              >
                                Restaurar automático ({selectedCell.autoDigits || 'vacío'})
                              </button>
                            )}
                          </div>
                          <Input
                            value={selectedCell.digits}
                            onChange={(e) => handleManualDigitsChange(selectedCell.day!, e.target.value)}
                            placeholder="Ej: 00 al 07 (vacío sin dígitos)"
                            className="h-9 text-sm bg-background"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Acciones rápidas de festivos */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Festivos ({grid.activeHolidaysInWeekdays})
                      </Label>
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        {grid.totalBusinessDays} días hábiles
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Button type="button" variant="outline" size="sm" className="h-9 text-xs" onClick={handleLoadColombiaHolidays}>
                        <Sparkles className="w-3.5 h-3.5 mr-1.5" /> Festivos Colombia
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-9 text-xs"
                        onClick={() => setHolidays([])}
                        disabled={holidays.length === 0}
                      >
                        <Eraser className="w-3.5 h-3.5 mr-1.5" /> Quitar festivos
                      </Button>
                    </div>
                  </div>

                  {/* Reglas de numeración PILA */}
                  <div className="space-y-3 pt-2 border-t">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium text-muted-foreground">
                        Inicio de vencimientos
                      </Label>
                      <Select
                        value={String(startBusinessDay)}
                        onValueChange={(v: string) => setStartBusinessDay(Number(v))}
                      >
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="2">2.º día hábil (Estándar PILA Colombia)</SelectItem>
                          <SelectItem value="1">1.er día hábil</SelectItem>
                          <SelectItem value="3">3.er día hábil</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="flex items-center justify-between gap-3 rounded-lg border p-2.5">
                      <div>
                        <p className="text-xs font-medium">Cortar en último dígito</p>
                        <p className="text-[11px] text-muted-foreground">
                          Oculta los días posteriores al rango final ({grid.lastPaymentDay ? `día ${grid.lastPaymentDay}` : '—'})
                        </p>
                      </div>
                      <Switch
                        checked={hideDaysAfterLastRange}
                        onCheckedChange={setHideDaysAfterLastRange}
                      />
                    </div>

                    {/* Editor masivo de los 15 rangos */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
                          onClick={() => setShowRangesEditor((prev) => !prev)}
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5 mr-1.5" />
                          {showRangesEditor ? 'Ocultar lista de rangos' : 'Editar los 15 rangos base'}
                        </Button>
                        {manualOverridesCount > 0 && (
                          <button
                            type="button"
                            onClick={() => setManualDigits({})}
                            className="text-[11px] text-destructive hover:underline"
                          >
                            Limpiar {manualOverridesCount} ajuste(s)
                          </button>
                        )}
                      </div>

                      {showRangesEditor && (
                        <div className="rounded-xl border bg-muted/20 p-2.5 space-y-2">
                          <ScrollArea className="h-44 pr-2">
                            <div className="grid grid-cols-2 gap-1.5">
                              {ranges.map((rng, idx) => (
                                <div key={idx} className="flex items-center gap-1.5">
                                  <span className="text-[10px] font-mono text-muted-foreground w-5 text-right tabular-nums">
                                    #{idx + 1}
                                  </span>
                                  <Input
                                    value={rng}
                                    onChange={(e) => {
                                      const next = [...ranges];
                                      next[idx] = e.target.value;
                                      setRanges(next);
                                    }}
                                    className="h-7 text-xs px-2 bg-background"
                                  />
                                </div>
                              ))}
                            </div>
                          </ScrollArea>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="w-full h-7 text-[11px]"
                            onClick={() => setRanges([...PILA_DEFAULT_RANGES])}
                          >
                            <RotateCcw className="w-3 h-3 mr-1" /> Restaurar rangos Decreto 1990
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: COLORES Y GEOMETRÍA */}
              {sidebarTab === 'colors' && (
                <div className="space-y-5">
                  {/* Puente directo con paleta del Moodboard */}
                  {moodboardColors.length > 0 && (
                    <div className="rounded-xl border border-primary/30 bg-primary/[0.04] p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground">
                          Paleta del Moodboard
                        </span>
                        <div className="flex items-center -space-x-1">
                          {moodboardColors.slice(0, 6).map((hex, idx) => (
                            <span
                              key={`${hex}-${idx}`}
                              className="h-4 w-4 rounded-full border border-black/20"
                              style={{ backgroundColor: hex }}
                              title={hex}
                            />
                          ))}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          type="button"
                          size="sm"
                          className="h-8 text-xs"
                          onClick={() => handleApplyMoodboardPalette(false)}
                        >
                          <Wand2 className="w-3.5 h-3.5 mr-1.5" /> Aplicar paleta
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 text-xs"
                          onClick={() => handleApplyMoodboardPalette(true)}
                        >
                          <Shuffle className="w-3.5 h-3.5 mr-1.5" /> Rotar ({moodboardVariantIdx + 1}/4)
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Paletas rápidas */}
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Paletas rápidas
                    </Label>
                    <div className="grid grid-cols-2 gap-2">
                      {COLOR_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => updateTheme(preset.patch)}
                          className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-2 text-left hover:border-primary/60 transition-colors"
                        >
                          <span className="text-xs font-medium truncate">{preset.name}</span>
                          <span className="flex items-center -space-x-1 shrink-0">
                            {preset.preview.map((hex, i) => (
                              <span
                                key={i}
                                className="w-3.5 h-3.5 rounded-full border border-black/15"
                                style={{ backgroundColor: hex }}
                              />
                            ))}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Estilo de encabezado y nombres de días */}
                  <div className="space-y-3 pt-2 border-t">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Estilo encabezado</Label>
                        <Select
                          value={theme.headerStyle}
                          onValueChange={(v: HeaderStyle) => updateTheme({ headerStyle: v })}
                        >
                          <SelectTrigger className="h-9 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="bar">Barra sólida</SelectItem>
                            <SelectItem value="underline">Subrayado</SelectItem>
                            <SelectItem value="plain">Solo texto</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Etiquetas días</Label>
                        <Select
                          value={theme.weekdayPreset}
                          onValueChange={(v: keyof typeof WEEKDAY_PRESETS) => updateTheme({ weekdayPreset: v })}
                        >
                          <SelectTrigger className="h-9 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="short">LUN · MAR · MIE</SelectItem>
                            <SelectItem value="accented">LUN · MAR · MIÉ</SelectItem>
                            <SelectItem value="initial">L · M · M · J · V</SelectItem>
                            <SelectItem value="full">LUNES · MARTES</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </div>

                  {/* Colores individuales */}
                  <div className="space-y-2.5 pt-2 border-t">
                    <div className="flex items-center justify-between rounded-lg border p-2.5">
                      <div>
                        <p className="text-xs font-medium">Fondo transparente (PNG)</p>
                        <p className="text-[11px] text-muted-foreground">Solo días y recuadros, sin fondo</p>
                      </div>
                      <Switch
                        checked={theme.transparentBg}
                        onCheckedChange={(checked) => updateTheme({ transparentBg: checked })}
                      />
                    </div>

                    <ColorPickerRow
                      label="Fondo plano"
                      value={theme.canvasBg}
                      onChange={(v) => updateTheme({ canvasBg: v })}
                      disabled={theme.transparentBg}
                    />
                    {theme.headerStyle !== 'plain' && (
                      <ColorPickerRow
                        label={theme.headerStyle === 'bar' ? 'Barra encabezado' : 'Línea subrayado'}
                        value={theme.headerAccentBg}
                        onChange={(v) => updateTheme({ headerAccentBg: v })}
                      />
                    )}
                    <ColorPickerRow
                      label="Texto días semana"
                      value={theme.headerTextColor}
                      onChange={(v) => updateTheme({ headerTextColor: v })}
                    />
                    <ColorPickerRow
                      label="Recuadro normal"
                      value={theme.cellBg}
                      onChange={(v) => updateTheme({ cellBg: v })}
                    />
                    <ColorPickerRow
                      label="Número del día"
                      value={theme.cellDayColor}
                      onChange={(v) => updateTheme({ cellDayColor: v })}
                    />
                    <ColorPickerRow
                      label="Texto dígitos"
                      value={theme.cellDigitsColor}
                      onChange={(v) => updateTheme({ cellDigitsColor: v })}
                    />
                    <ColorPickerRow
                      label="Recuadro festivo"
                      value={theme.holidayBg}
                      onChange={(v) => updateTheme({ holidayBg: v })}
                    />
                    <ColorPickerRow
                      label="Número festivo"
                      value={theme.holidayDayColor}
                      onChange={(v) => updateTheme({ holidayDayColor: v })}
                    />
                  </div>

                  {/* Verificador de contraste WCAG 2.1 */}
                  <div className="rounded-xl border bg-muted/20 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
                        {contrastChecks.every((c) => c.result.ok) ? (
                          <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                        )}
                        Legibilidad WCAG 2.1
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {contrastChecks.filter((c) => c.result.ok).length}/{contrastChecks.length} ok
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {contrastChecks.map((check) => (
                        <div
                          key={check.id}
                          className="flex items-center justify-between rounded-md border bg-background px-2 py-1 text-[11px]"
                        >
                          <span className="truncate text-muted-foreground mr-1">{check.label}</span>
                          <span
                            className={`shrink-0 font-mono font-semibold text-[10px] px-1 rounded ${
                              check.result.level === 'AAA' || check.result.level === 'AA'
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : check.result.level === 'AA_LARGE'
                                  ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                  : 'bg-destructive/15 text-destructive'
                            }`}
                            title={`Contraste ${check.result.ratioLabel}`}
                          >
                            {check.result.ratioLabel} {check.result.label}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Medidas y tipografía */}
                  <div className="space-y-3 pt-2 border-t">
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground">Redondeo recuadros</span>
                        <span className="font-mono tabular-nums">{theme.borderRadius}px</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={28}
                        step={2}
                        value={theme.borderRadius}
                        onChange={(e) => updateTheme({ borderRadius: Number(e.target.value) })}
                        className="w-full accent-primary"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground">Separación entre recuadros</span>
                        <span className="font-mono tabular-nums">{theme.gap}px</span>
                      </div>
                      <input
                        type="range"
                        min={4}
                        max={24}
                        step={2}
                        value={theme.gap}
                        onChange={(e) => updateTheme({ gap: Number(e.target.value) })}
                        className="w-full accent-primary"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-muted-foreground">Margen exterior</span>
                        <span className="font-mono tabular-nums">{theme.padding}px</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={48}
                        step={4}
                        value={theme.padding}
                        onChange={(e) => updateTheme({ padding: Number(e.target.value) })}
                        className="w-full accent-primary"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-muted-foreground">Tam. día</span>
                          <span className="font-mono tabular-nums">{theme.dayFontSize}px</span>
                        </div>
                        <input
                          type="range"
                          min={18}
                          max={40}
                          step={1}
                          value={theme.dayFontSize}
                          onChange={(e) => updateTheme({ dayFontSize: Number(e.target.value) })}
                          className="w-full accent-primary"
                        />
                      </div>
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-muted-foreground">Tam. dígitos</span>
                          <span className="font-mono tabular-nums">{theme.digitsFontSize}px</span>
                        </div>
                        <input
                          type="range"
                          min={11}
                          max={22}
                          step={1}
                          value={theme.digitsFontSize}
                          onChange={(e) => updateTheme({ digitsFontSize: Number(e.target.value) })}
                          className="w-full accent-primary"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: EXPORTAR */}
              {sidebarTab === 'export' && (
                <div className="space-y-5">
                  <div className="rounded-lg border border-primary/20 bg-primary/5 p-3.5 text-xs text-foreground space-y-1">
                    <p className="font-semibold">Imagen plana lista para editar</p>
                    <p className="text-muted-foreground">
                      Exporta únicamente los días de la semana y los recuadros del mes, sin títulos, imágenes ni pie de página.
                    </p>
                  </div>

                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">Formato</Label>
                      <Select value={exportFormat} onValueChange={(v: 'png' | 'jpg') => setExportFormat(v)}>
                        <SelectTrigger className="h-10">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="png">PNG (Recomendado, soporta fondo transparente)</SelectItem>
                          <SelectItem value="jpg">JPG (Fondo sólido plano)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">Resolución</Label>
                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          type="button"
                          variant={exportScale === 2 ? 'default' : 'outline'}
                          size="sm"
                          className="h-9 text-xs"
                          onClick={() => setExportScale(2)}
                        >
                          {exportScale === 2 && <Check className="w-3.5 h-3.5 mr-1" />} 2x Estándar
                        </Button>
                        <Button
                          type="button"
                          variant={exportScale === 3 ? 'default' : 'outline'}
                          size="sm"
                          className="h-9 text-xs"
                          onClick={() => setExportScale(3)}
                        >
                          {exportScale === 3 && <Check className="w-3.5 h-3.5 mr-1" />} 3x Alta Def.
                        </Button>
                      </div>
                    </div>

                    {exportFormat === 'png' && (
                      <div className="flex items-center justify-between rounded-lg border p-3">
                        <div>
                          <p className="text-xs font-medium">Exportar con fondo transparente</p>
                          <p className="text-[11px] text-muted-foreground">Ideal para montar sobre tu propio fondo</p>
                        </div>
                        <Switch
                          checked={theme.transparentBg}
                          onCheckedChange={(checked) => updateTheme({ transparentBg: checked })}
                        />
                      </div>
                    )}
                  </div>

                  <Button className="w-full h-11 text-sm font-semibold" onClick={handleExportImage} disabled={isExporting}>
                    {isExporting ? (
                      <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Download className="mr-2 h-4 w-4" />
                    )}
                    {isExporting ? 'Generando imagen...' : `Descargar ${MONTH_NAMES_ES[month]} ${year}`}
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="w-full text-xs text-muted-foreground hover:text-foreground"
                    onClick={() => setTheme(DEFAULT_PILA_THEME)}
                  >
                    <RotateCcw className="w-3.5 h-3.5 mr-1.5" /> Restablecer colores y medidas
                  </Button>
                </div>
              )}
            </Tabs>
          </CardContent>
        </Card>

        {/* Botón rápido siempre visible para descargar */}
        {sidebarTab !== 'export' && (
          <Button className="w-full h-11 font-semibold shadow-sm" onClick={handleExportImage} disabled={isExporting}>
            {isExporting ? (
              <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Download className="mr-2 h-4 w-4" />
            )}
            {isExporting ? 'Generando...' : `Descargar ${exportFormat.toUpperCase()} (${MONTH_NAMES_ES[month]} ${year})`}
          </Button>
        )}
      </div>

      {/* Área de Vista Previa del Calendario Plano */}
      <div className="flex-1 w-full min-w-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground px-1">
          <span>
            Vista previa: <strong className="text-foreground">{MONTH_NAMES_ES[month]} {year}</strong> ·{' '}
            {interactionMode === 'holiday'
              ? 'Haz clic en cualquier día para marcar o quitar festivo.'
              : 'Haz clic en un día para editar sus dígitos.'}
          </span>
          <div className="flex items-center gap-2">
            {moodboardColors.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-7 px-2.5 text-[11px]"
                onClick={() => handleApplyMoodboardPalette(true)}
              >
                <Wand2 className="w-3 h-3 mr-1 text-primary" /> Paleta Moodboard
              </Button>
            )}
            <span className="font-mono text-[11px] tabular-nums">
              {theme.transparentBg && exportFormat === 'png' ? 'PNG transparente' : theme.canvasBg}
            </span>
          </div>
        </div>

        {/* Contenedor visual externo (muestra patrón ajedrez SOLO en pantalla si el fondo es transparente) */}
        <div
          className="w-full rounded-2xl border border-border overflow-x-auto flex justify-center p-4 sm:p-6"
          style={
            theme.transparentBg
              ? {
                  backgroundImage:
                    'linear-gradient(45deg, rgba(128,128,128,0.12) 25%, transparent 25%), linear-gradient(-45deg, rgba(128,128,128,0.12) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(128,128,128,0.12) 75%), linear-gradient(-45deg, transparent 75%, rgba(128,128,128,0.12) 75%)',
                  backgroundSize: '20px 20px',
                  backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
                }
              : { backgroundColor: 'rgba(0,0,0,0.04)' }
          }
        >
          {/* NODO EXPORTABLE: 100% PLANO — SOLO DÍAS DE LA SEMANA Y RECUADROS */}
          <div
            ref={calendarRef}
            className="w-full max-w-[640px] min-w-[460px] select-none"
            style={{
              backgroundColor: theme.transparentBg ? 'transparent' : theme.canvasBg,
              padding: `${theme.padding}px`,
            }}
          >
            {/* Fila de días de la semana (LUN - VIE) */}
            <div
              className="grid grid-cols-5 items-center"
              style={{
                gap: `${theme.gap}px`,
                marginBottom: `${Math.max(12, theme.gap + 4)}px`,
                backgroundColor: theme.headerStyle === 'bar' ? theme.headerAccentBg : 'transparent',
                borderRadius: theme.headerStyle === 'bar' ? `${Math.min(14, theme.borderRadius)}px` : '0px',
                padding: theme.headerStyle === 'bar' ? '10px 0px' : '2px 0px',
              }}
            >
              {weekdayLabels.map((label, idx) => (
                <div
                  key={idx}
                  className="flex flex-col items-center justify-center font-extrabold tracking-wide uppercase text-center leading-none"
                  style={{
                    color: theme.headerTextColor,
                    fontSize: `${theme.headerFontSize}px`,
                  }}
                >
                  <span>{label}</span>
                  {theme.headerStyle === 'underline' && (
                    <span
                      style={{
                        display: 'block',
                        width: '62%',
                        height: '3px',
                        marginTop: '6px',
                        backgroundColor: theme.headerAccentBg,
                        borderRadius: '2px',
                      }}
                    />
                  )}
                </div>
              ))}
            </div>

            {/* Grilla de recuadros del mes */}
            <div className="flex flex-col" style={{ gap: `${theme.gap}px` }}>
              {grid.weeks.map((week, rowIdx) => (
                <div
                  key={rowIdx}
                  className="grid grid-cols-5"
                  style={{ gap: `${theme.gap}px` }}
                >
                  {week.map((cell, colIdx) => {
                    if (cell.day === null) {
                      return (
                        <div
                          key={`empty-${rowIdx}-${colIdx}`}
                          style={{ minHeight: `${theme.cellMinHeight}px` }}
                          aria-hidden="true"
                        />
                      );
                    }

                    const isSelected = !isExporting && selectedDay === cell.day;

                    return (
                      <button
                        key={cell.day}
                        type="button"
                        onClick={() => handleCellClick(cell.day!)}
                        className={`text-left flex flex-col justify-between transition-opacity focus:outline-none ${
                          !isExporting ? 'cursor-pointer hover:opacity-90' : ''
                        }`}
                        style={{
                          backgroundColor: cell.isHoliday ? theme.holidayBg : theme.cellBg,
                          borderRadius: `${theme.borderRadius}px`,
                          minHeight: `${theme.cellMinHeight}px`,
                          padding: '10px 12px 12px 12px',
                          outline: isSelected ? '2px solid #3b82f6' : 'none',
                          outlineOffset: isSelected ? '2px' : '0px',
                        }}
                      >
                        <span
                          className="font-extrabold leading-none tabular-nums"
                          style={{
                            color: cell.isHoliday ? theme.holidayDayColor : theme.cellDayColor,
                            fontSize: `${theme.dayFontSize}px`,
                          }}
                        >
                          {cell.day}
                        </span>

                        {!cell.isHoliday && cell.digits ? (
                          <span
                            className="font-semibold leading-tight tabular-nums tracking-tight"
                            style={{
                              color: theme.cellDigitsColor,
                              fontSize: `${theme.digitsFontSize}px`,
                            }}
                          >
                            {cell.digits}
                          </span>
                        ) : (
                          <span aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
