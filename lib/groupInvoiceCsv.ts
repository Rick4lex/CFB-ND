import Papa from 'papaparse';
import type { InvoiceItem } from '../hooks/useInvoiceBuilder';

export type CsvPayerRole = 'Asesor' | 'Cliente';

export interface ParsedGroupInvoiceCsv {
  payerName: string | null;
  payerRole: CsvPayerRole | null;
  invoiceDate: string | null;
  items: InvoiceItem[];
  importedCount: number;
  skippedCount: number;
  warnings: string[];
}

export const MAX_CSV_FILE_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB

const PAYER_KEYS = ['pagador', 'deudor', 'nombre_pagador', 'titular', 'payer', 'nombre_deudor'];
const ROLE_KEYS = ['tipo_pagador', 'rol_pagador', 'tipo', 'rol', 'role', 'payer_type'];
const DATE_KEYS = ['fecha', 'fecha_facturacion', 'fecha_factura', 'date', 'invoice_date'];
const BENEFICIARY_KEYS = ['beneficiario', 'cliente', 'afiliado', 'beneficiary', 'usuario'];
const DESCRIPTION_KEYS = ['descripcion', 'concepto', 'servicio', 'item', 'detalle', 'description', 'concept'];
const VALUE_KEYS = ['valor', 'monto', 'precio', 'total', 'importe', 'value', 'amount', 'price'];

function normalizeHeader(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function getFieldByAliases(row: Record<string, string>, aliases: string[]): string {
  for (const key of aliases) {
    if (key in row) {
      const val = String(row[key] ?? '').trim();
      if (val) return val;
    }
  }
  return '';
}

/**
 * Parsea valores monetarios en formatos comunes de Colombia/Excel:
 * "85000", "$ 85.000", "-15.000", "($15.000)", "85,000", "85.000,50", "85000.50"
 */
export function parseCsvCurrencyValue(raw: string): number {
  if (!raw) return NaN;
  let cleaned = raw.trim();
  if (!cleaned) return NaN;

  // Negativos en paréntesis contables: ($15.000) -> -15.000
  let isNegative = false;
  if (cleaned.startsWith('(') && cleaned.endsWith(')')) {
    isNegative = true;
    cleaned = cleaned.slice(1, -1).trim();
  }
  if (cleaned.includes('-')) {
    isNegative = true;
  }

  // Dejar solo dígitos, puntos y comas
  cleaned = cleaned.replace(/[^\d.,]/g, '');
  if (!cleaned) return NaN;

  const hasDot = cleaned.includes('.');
  const hasComma = cleaned.includes(',');

  let normalizedNumber = cleaned;
  if (hasDot && hasComma) {
    // El último separador suele ser decimal si tiene 1-2 dígitos al final
    const lastDot = cleaned.lastIndexOf('.');
    const lastComma = cleaned.lastIndexOf(',');
    if (lastComma > lastDot) {
      // Ej: 1.250.000,50 -> miles='.' decimal=','
      normalizedNumber = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      // Ej: 1,250,000.50 -> miles=',' decimal='.'
      normalizedNumber = cleaned.replace(/,/g, '');
    }
  } else if (hasDot) {
    // Si todos los grupos tras punto tienen 3 dígitos (ej: 85.000 o 1.200.000), es separador de miles
    const parts = cleaned.split('.');
    const looksLikeThousands = parts.length > 1 && parts.slice(1).every((p) => p.length === 3);
    normalizedNumber = looksLikeThousands ? parts.join('') : cleaned;
  } else if (hasComma) {
    const parts = cleaned.split(',');
    const looksLikeThousands = parts.length > 1 && parts.slice(1).every((p) => p.length === 3);
    normalizedNumber = looksLikeThousands ? parts.join('') : cleaned.replace(',', '.');
  }

  const parsed = Number(normalizedNumber);
  if (!Number.isFinite(parsed)) return NaN;
  const rounded = Math.round(parsed);
  return isNegative ? -Math.abs(rounded) : rounded;
}

/**
 * Normaliza fechas YYYY-MM-DD, DD/MM/YYYY o DD-MM-YYYY a YYYY-MM-DD.
 */
export function normalizeCsvDate(raw: string): string | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;

  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(cleaned);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    const candidate = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    const dt = new Date(`${candidate}T12:00:00`);
    if (!Number.isNaN(dt.getTime())) return candidate;
  }

  const latamMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(cleaned);
  if (latamMatch) {
    const [, d, m, y] = latamMatch;
    const candidate = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    const dt = new Date(`${candidate}T12:00:00`);
    if (!Number.isNaN(dt.getTime())) return candidate;
  }

  return null;
}

function normalizePayerRole(raw: string): CsvPayerRole | null {
  const norm = raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!norm) return null;
  if (norm.includes('asesor') || norm.includes('advisor') || norm.includes('comercial')) return 'Asesor';
  if (norm.includes('cliente') || norm.includes('client') || norm.includes('titular')) return 'Cliente';
  return null;
}

/**
 * Analiza texto CSV para Factura Grupal Multi-Cliente (modo 100% local).
 */
export function parseGroupInvoiceCsvText(csvText: string): ParsedGroupInvoiceCsv {
  const sanitizedText = csvText.replace(/^\uFEFF/, '').trim();
  if (!sanitizedText) {
    return {
      payerName: null,
      payerRole: null,
      invoiceDate: null,
      items: [],
      importedCount: 0,
      skippedCount: 0,
      warnings: ['El archivo CSV está vacío.'],
    };
  }

  // Detectar si las cabeceras usan ';' (Excel en español) o ','
  const firstLine = sanitizedText.split(/\r?\n/)[0] || '';
  const semicolonCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const detectedDelimiter = semicolonCount > commaCount ? ';' : ',';

  const parsed = Papa.parse<Record<string, string>>(sanitizedText, {
    header: true,
    skipEmptyLines: 'greedy',
    delimiter: detectedDelimiter,
    transformHeader: (h) => normalizeHeader(h),
  });

  const rows = parsed.data || [];
  const fields = parsed.meta.fields || [];
  const warnings: string[] = [];

  const hasDescCol = fields.some((f) => DESCRIPTION_KEYS.includes(f) || BENEFICIARY_KEYS.includes(f));
  const hasValueCol = fields.some((f) => VALUE_KEYS.includes(f));

  if (!hasDescCol || !hasValueCol) {
    warnings.push(
      'No se detectaron columnas requeridas de ítems. Incluye al menos "descripcion" y "valor" (o descarga la plantilla).'
    );
    return {
      payerName: null,
      payerRole: null,
      invoiceDate: null,
      items: [],
      importedCount: 0,
      skippedCount: rows.length,
      warnings,
    };
  }

  let payerName: string | null = null;
  let payerRole: CsvPayerRole | null = null;
  let invoiceDate: string | null = null;
  const items: InvoiceItem[] = [];
  let skippedCount = 0;
  const baseId = Date.now();

  rows.forEach((row, index) => {
    const rowPayer = getFieldByAliases(row, PAYER_KEYS);
    if (!payerName && rowPayer) {
      payerName = rowPayer;
    }

    const rowRole = normalizePayerRole(getFieldByAliases(row, ROLE_KEYS));
    if (!payerRole && rowRole) {
      payerRole = rowRole;
    }

    const rowDate = normalizeCsvDate(getFieldByAliases(row, DATE_KEYS));
    if (!invoiceDate && rowDate) {
      invoiceDate = rowDate;
    }

    const beneficiary = getFieldByAliases(row, BENEFICIARY_KEYS);
    const rawDesc = getFieldByAliases(row, DESCRIPTION_KEYS);
    const rawValue = getFieldByAliases(row, VALUE_KEYS);

    const description =
      beneficiary && rawDesc
        ? `${beneficiary} - ${rawDesc}`
        : rawDesc || beneficiary;

    const numericValue = parseCsvCurrencyValue(rawValue);

    if (!description || Number.isNaN(numericValue) || numericValue === 0) {
      // Si la fila solo traía datos del pagador sin ítem, no la contamos como error grave
      if (rowPayer && !description && !rawValue) {
        return;
      }
      skippedCount++;
      return;
    }

    items.push({
      id: baseId + index + Math.random(),
      description,
      value: numericValue,
    });
  });

  if (skippedCount > 0) {
    warnings.push(
      `Se omitieron ${skippedCount} ${skippedCount === 1 ? 'fila' : 'filas'} por falta de descripción o valor numérico válido.`
    );
  }

  return {
    payerName,
    payerRole,
    invoiceDate,
    items,
    importedCount: items.length,
    skippedCount,
    warnings,
  };
}

/**
 * Genera el contenido CSV de plantilla descargable con UTF-8 BOM para compatibilidad directa con Excel.
 */
export function buildGroupInvoiceCsvTemplate(todayIso?: string): string {
  const dateStr = todayIso || new Date().toISOString().split('T')[0];
  const sampleRows = [
    {
      pagador: 'Carlos Pérez (Asesor)',
      tipo_pagador: 'Asesor',
      fecha: dateStr,
      descripcion: 'Ana Gómez - Afiliación EPS',
      valor: 85000,
    },
    {
      pagador: 'Carlos Pérez (Asesor)',
      tipo_pagador: 'Asesor',
      fecha: dateStr,
      descripcion: 'Luis Díaz - Planilla Seguridad Social',
      valor: 120000,
    },
    {
      pagador: 'Carlos Pérez (Asesor)',
      tipo_pagador: 'Asesor',
      fecha: dateStr,
      descripcion: 'Descuento por grupo',
      valor: -15000,
    },
  ];
  return '\uFEFF' + Papa.unparse(sampleRows);
}
