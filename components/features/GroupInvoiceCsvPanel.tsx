import React, { useRef, useState } from 'react';
import {
  Upload,
  FileSpreadsheet,
  Download,
  Trash2,
  Plus,
  Eye,
  Loader2,
  AlertCircle,
  RotateCcw,
} from 'lucide-react';
import { Button, Input, Separator } from '../ui/Shared';
import { formatCurrency, parseCurrency } from '../../lib/utils';
import {
  buildGroupInvoiceCsvTemplate,
  MAX_CSV_FILE_SIZE_BYTES,
  parseGroupInvoiceCsvText,
  type CsvPayerRole,
} from '../../lib/groupInvoiceCsv';
import type { InvoiceItem } from '../../hooks/useInvoiceBuilder';
import type { Advisor, CatalogService, Client } from '../../lib/types';
import { useToast } from '../../hooks/use-toast';

export interface CsvUploadMeta {
  fileName: string;
  importedCount: number;
  skippedCount: number;
  warnings: string[];
}

interface GroupInvoiceCsvPanelProps {
  payerName: string;
  onPayerNameChange: (value: string) => void;
  payerRole: CsvPayerRole;
  onPayerRoleChange: (role: CsvPayerRole) => void;
  invoiceDate: string;
  onInvoiceDateChange: (date: string) => void;
  items: InvoiceItem[];
  newItem: { description: string; value: string };
  onNewItemChange: React.Dispatch<React.SetStateAction<{ description: string; value: string }>>;
  onAddItem: () => void;
  onUpdateItem: (id: number, updates: Partial<Pick<InvoiceItem, 'description' | 'value'>>) => void;
  onRemoveItem: (id: number) => void;
  onReplaceItems: (items: InvoiceItem[]) => void;
  onAppendItems: (items: InvoiceItem[]) => void;
  onClearAll: () => void;
  fileMeta: CsvUploadMeta | null;
  onFileMetaChange: (meta: CsvUploadMeta | null) => void;
  totalAmount: number;
  isGenerating: boolean;
  onPreview: () => void;
  advisors: Advisor[];
  clients: Client[];
  catalogServices: CatalogService[];
}

export function GroupInvoiceCsvPanel({
  payerName,
  onPayerNameChange,
  payerRole,
  onPayerRoleChange,
  invoiceDate,
  onInvoiceDateChange,
  items,
  newItem,
  onNewItemChange,
  onAddItem,
  onUpdateItem,
  onRemoveItem,
  onReplaceItems,
  onAppendItems,
  onClearAll,
  fileMeta,
  onFileMetaChange,
  totalAmount,
  isGenerating,
  onPreview,
  advisors,
  clients,
  catalogServices,
}: GroupInvoiceCsvPanelProps) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [importMode, setImportMode] = useState<'replace' | 'append'>('replace');

  const handleDownloadTemplate = () => {
    const csvContent = buildGroupInvoiceCsvTemplate(invoiceDate);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'plantilla_factura_grupal.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast({
      title: 'Plantilla descargada',
      description: 'Completa el archivo en Excel o Sheets y súbelo aquí.',
    });
  };

  const processCsvFile = (file: File) => {
    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith('.csv') && !lowerName.endsWith('.txt')) {
      toast({
        variant: 'destructive',
        title: 'Formato no soportado',
        description: 'Selecciona un archivo con extensión .csv.',
      });
      return;
    }

    if (file.size > MAX_CSV_FILE_SIZE_BYTES) {
      toast({
        variant: 'destructive',
        title: 'Archivo demasiado grande',
        description: 'El archivo CSV no debe superar los 2 MB.',
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = typeof event.target?.result === 'string' ? event.target.result : '';
      const result = parseGroupInvoiceCsvText(text);

      if (result.payerName) {
        onPayerNameChange(result.payerName);
      }
      if (result.payerRole) {
        onPayerRoleChange(result.payerRole);
      }
      if (result.invoiceDate) {
        onInvoiceDateChange(result.invoiceDate);
      }

      if (result.items.length > 0) {
        if (importMode === 'append' && items.length > 0) {
          onAppendItems(result.items);
        } else {
          onReplaceItems(result.items);
        }
      }

      onFileMetaChange({
        fileName: file.name,
        importedCount: result.importedCount,
        skippedCount: result.skippedCount,
        warnings: result.warnings,
      });

      if (result.items.length === 0) {
        toast({
          variant: 'destructive',
          title: 'Sin ítems válidos',
          description: result.warnings[0] || 'No se encontraron filas válidas en el archivo.',
        });
      } else {
        toast({
          title: 'CSV cargado correctamente',
          description: `${result.importedCount} ${result.importedCount === 1 ? 'ítem cargado' : 'ítems cargados'}${result.payerName ? ` · Pagador: ${result.payerName}` : ''}.`,
        });
      }
    };

    reader.onerror = () => {
      toast({
        variant: 'destructive',
        title: 'Error leyendo el archivo',
        description: 'No se pudo leer el contenido del archivo CSV.',
      });
    };

    reader.readAsText(file, 'UTF-8');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processCsvFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processCsvFile(file);
    }
  };

  const handleNewDescriptionChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    const matched = catalogServices.find((s) => s.name.toLowerCase() === val.toLowerCase());
    if (matched) {
      onNewItemChange({
        description: matched.name,
        value: formatCurrency(matched.basePrice),
      });
    } else {
      onNewItemChange((prev) => ({ ...prev, description: val }));
    }
  };

  const canPreview = payerName.trim().length > 0 && items.length > 0 && Boolean(invoiceDate);

  const payerSuggestionsId = payerRole === 'Asesor' ? 'csv-payer-advisors' : 'csv-payer-clients';

  return (
    <div className="space-y-6 animate-in fade-in-0 duration-150">
      {/* Local datalist helpers (strictly read-only suggestions, never writes to DB) */}
      <datalist id="csv-payer-advisors">
        {advisors.map((a) => (
          <option key={a.id} value={a.name} />
        ))}
      </datalist>
      <datalist id="csv-payer-clients">
        {clients.map((c) => (
          <option key={c.id} value={c.fullName} />
        ))}
      </datalist>

      {/* Step 1: CSV Upload Zone & Template */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-foreground">1. Cargar archivo CSV</h3>
            <p className="text-xs text-muted-foreground">
              Modo local independiente: la información cargada aquí no se guarda ni modifica la base de datos.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleDownloadTemplate}
            className="w-full sm:w-auto whitespace-nowrap shrink-0"
          >
            <Download className="mr-2 h-4 w-4" />
            Descargar plantilla CSV
          </Button>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-xl border border-dashed p-6 text-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            isDragging
              ? 'border-primary bg-primary/5'
              : 'border-border bg-muted/20 hover:bg-muted/35 hover:border-primary/50'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.txt,text/csv"
            onChange={handleFileChange}
            className="hidden"
          />
          <div className="flex flex-col items-center gap-2">
            <div className="h-10 w-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
              <Upload className="h-5 w-5" />
            </div>
            <p className="text-sm font-medium text-foreground">
              Arrastra tu archivo CSV aquí o haz clic para seleccionarlo
            </p>
            <p className="text-xs text-muted-foreground">
              Columnas reconocidas: pagador (opcional) · tipo_pagador (opcional) · fecha (opcional) · descripcion · valor
            </p>
          </div>
        </div>

        {/* Import behavior toggle when items already exist */}
        {items.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>Al subir otro CSV:</span>
            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-muted border border-border">
              <button
                type="button"
                onClick={() => setImportMode('replace')}
                className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                  importMode === 'replace'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Reemplazar lista
              </button>
              <button
                type="button"
                onClick={() => setImportMode('append')}
                className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                  importMode === 'append'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                Agregar a la actual
              </button>
            </div>
          </div>
        )}

        {/* Quiet upload metadata & warnings */}
        {fileMeta && (
          <div className="space-y-1.5 text-xs">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
              <FileSpreadsheet className="h-3.5 w-3.5 text-primary shrink-0" />
              <span className="font-medium text-foreground">{fileMeta.fileName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{fileMeta.importedCount} ítems cargados</span>
              {fileMeta.skippedCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-600 dark:text-amber-400 font-mono tabular-nums">
                    {fileMeta.skippedCount} omitidas
                  </span>
                </>
              )}
            </div>
            {fileMeta.warnings.map((warn, idx) => (
              <div key={idx} className="flex items-start gap-1.5 text-amber-700 dark:text-amber-400">
                <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                <span>{warn}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <Separator />

      {/* Step 2: Editable Payer (Advisor or Client) & Billing Date */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-foreground">2. Datos del Pagador (Deudor)</h3>
          <div
            role="group"
            aria-label="Tipo de pagador"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-muted border border-border self-start sm:self-auto"
          >
            {(['Asesor', 'Cliente'] as CsvPayerRole[]).map((roleOption) => {
              const active = payerRole === roleOption;
              return (
                <button
                  key={roleOption}
                  type="button"
                  onClick={() => onPayerRoleChange(roleOption)}
                  className={`px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {roleOption}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col md:flex-row gap-4 items-end">
          <div className="flex-1 w-full space-y-1.5">
            <label htmlFor="csv-payer-name" className="text-sm font-medium text-foreground block">
              Nombre del {payerRole} (aparecerá como Deudor)
            </label>
            <Input
              id="csv-payer-name"
              list={payerSuggestionsId}
              placeholder={
                payerRole === 'Asesor'
                  ? 'Escribe o selecciona el nombre del asesor...'
                  : 'Escribe o selecciona el nombre del cliente...'
              }
              value={payerName}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => onPayerNameChange(e.target.value)}
              className="h-11"
            />
          </div>

          <div className="w-full md:w-48 space-y-1.5">
            <label htmlFor="csv-invoice-date" className="text-sm font-medium text-foreground block">
              Fecha de Facturación
            </label>
            <Input
              id="csv-invoice-date"
              type="date"
              value={invoiceDate}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => onInvoiceDateChange(e.target.value)}
              className="h-11"
            />
          </div>
        </div>
      </div>

      <Separator />

      {/* Step 3: Editable Items Table (Same Structure as Current Invoice) */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-2">
            <h3 className="text-sm font-semibold text-foreground">3. Detalle de Ítems</h3>
            <span className="text-xs text-muted-foreground font-mono tabular-nums">
              {items.length} {items.length === 1 ? 'ítem' : 'ítems'}
            </span>
          </div>
          {(items.length > 0 || payerName.trim().length > 0 || fileMeta) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClearAll}
              className="text-xs text-muted-foreground hover:text-destructive whitespace-nowrap"
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              Limpiar todo
            </Button>
          )}
        </div>

        <div className="border border-border rounded-xl overflow-x-auto bg-background">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-muted-foreground text-xs">
              <tr>
                <th className="p-3 text-left font-medium">Descripción / Beneficiario</th>
                <th className="p-3 text-right font-medium w-44">Valor</th>
                <th className="p-3 w-16 text-center font-medium">Acción</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 && (
                <tr className="border-t border-border/60">
                  <td colSpan={3} className="py-8 px-4 text-center text-xs text-muted-foreground">
                    Sube un archivo CSV arriba o agrega ítems manualmente en la fila inferior.
                  </td>
                </tr>
              )}

              {items.map((item) => (
                <tr key={item.id} className="border-t border-border/60 hover:bg-muted/20 transition-colors">
                  <td className="p-2">
                    <Input
                      aria-label={`Descripción de ${item.description}`}
                      value={item.description}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                        onUpdateItem(item.id, { description: e.target.value })
                      }
                      className="h-9 text-sm border-transparent bg-transparent hover:border-border focus:bg-background focus:border-input"
                    />
                  </td>
                  <td className="p-2">
                    <Input
                      aria-label={`Valor de ${item.description}`}
                      value={formatCurrency(item.value)}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                        onUpdateItem(item.id, { value: parseCurrency(e.target.value) })
                      }
                      className={`h-9 text-sm text-right font-mono tabular-nums border-transparent bg-transparent hover:border-border focus:bg-background focus:border-input ${
                        item.value < 0 ? 'text-destructive font-medium' : ''
                      }`}
                    />
                  </td>
                  <td className="p-2 text-center">
                    <button
                      type="button"
                      aria-label={`Eliminar ${item.description}`}
                      onClick={() => onRemoveItem(item.id)}
                      className="inline-flex items-center justify-center p-1.5 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}

              {/* Manual Add Row */}
              <tr className="border-t border-border/60 bg-muted/15">
                <td className="p-2.5">
                  <Input
                    list="catalog-services-list"
                    aria-label="Añadir ítem o descuento manualmente"
                    placeholder="Añadir ítem o descuento (ej: Descuento por grupo)..."
                    value={newItem.description}
                    onChange={handleNewDescriptionChange}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        onAddItem();
                      }
                    }}
                    className="h-9 text-sm"
                  />
                </td>
                <td className="p-2.5">
                  <Input
                    aria-label="Valor del nuevo ítem"
                    placeholder="$0 (-15000 desc.)"
                    value={newItem.value}
                    onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                      onNewItemChange((prev) => ({
                        ...prev,
                        value: formatCurrency(parseCurrency(e.target.value)),
                      }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        onAddItem();
                      }
                    }}
                    className="h-9 text-sm text-right font-mono tabular-nums"
                  />
                </td>
                <td className="p-2.5 text-center">
                  <Button type="button" size="sm" variant="secondary" className="h-9 px-3" onClick={onAddItem}>
                    <Plus className="h-4 w-4" />
                  </Button>
                </td>
              </tr>
            </tbody>
            <tfoot className="border-t border-border bg-muted/40 font-semibold">
              <tr>
                <td className="p-3.5 text-right text-foreground">Total a cobrar</td>
                <td className="p-3.5 text-right text-lg font-mono tabular-nums text-foreground">
                  {formatCurrency(totalAmount)}
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Action Footer */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <p className="text-xs text-muted-foreground">
          {!payerName.trim()
            ? 'Ingresa el nombre del pagador para habilitar la previsualización.'
            : items.length === 0
            ? 'Carga un CSV o agrega al menos un ítem para generar la factura.'
            : 'Lista para exportar en imagen PNG o compartir (no se registra en Google Sheets).'}
        </p>

        <Button
          type="button"
          size="lg"
          className="w-full sm:w-auto whitespace-nowrap shrink-0"
          onClick={onPreview}
          disabled={!canPreview || isGenerating}
        >
          {isGenerating ? (
            <>
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              Generando...
            </>
          ) : (
            <>
              <Eye className="mr-2 h-5 w-5" />
              Previsualizar Factura Grupal
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
