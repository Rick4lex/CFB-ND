/**
 * CRM States v2 — Definiciones centrales completas
 * Fuente única de verdad para todos los estados del sistema.
 *
 * Estructura de cada meta entry:
 *   label   → texto visible en UI
 *   color   → ramp del design system (gray/blue/green/amber/red/purple/teal/coral/pink)
 *   auto    → true si el motor lo calcula; false si es asignación manual
 *   rule    → función pura (solo si auto: true)
 *   group   → agrupa estados en la UI (pipeline / financiero / cierre)
 */

import type { ClientStatusColor, ClientStatusConfig, ClientStatusGroup } from './types';
import { DEFAULT_ENTITY_TYPES } from './constants';

// ─────────────────────────────────────────────────────────
// 👥  ESTADOS DE CLIENTE  (serviceStatus)
// ─────────────────────────────────────────────────────────

export const CLIENT_STATUS = {
  // ── Pipeline de adquisición ──────────────────────────
  INITIAL_CONTACT:   'initial_contact',    // ○  Contacto inicial — el primer toque
  PROSPECT:          'prospect',           // ○  Prospecto — validado pero sin calificar
  LEAD_QUALIFIED:    'lead_qualified',     // ●  Lead calificado (SQL) — interés confirmado
  NEGOTIATION:       'negotiation',        // ◑  En negociación — propuesta enviada
  CONTRACT_PENDING:  'contract_pending',   // ⏳  Contrato pendiente de firma
  TRIAL:             'trial',             // ◌  En período de prueba (acceso temporal)

  // ── Clientes activos ────────────────────────────────
  ACTIVE_CURRENT:    'active_current',    // ✓  Activo al día — servicios vigentes, balance 0
  DEBTOR:            'debtor',            // !  Con deuda / Moroso — balance > 0
  AT_RISK:           'at_risk',           // ⚠  En riesgo de churn — señal preventiva
  VIP:               'vip',              // ★  Cliente VIP / Oro — LTV >= umbral
  REFERRAL:          'referral',          // ↗  Referido — canal de adquisición

  // ── Cierre / salida ────────────────────────────────
  REACTIVATED:       'reactivated',       // ↺  Reactivado — volvió tras pausa
  INACTIVE:          'inactive',          // –  Inactivo — sin servicios, sin deuda
  SUSPENDED:         'suspended',         // ✕  Suspendido — pausa por incumplimiento financiero
  CHURNED:           'churned',           // ✗  Perdido / Churn — baja definitiva voluntaria
};

// Umbral LTV para VIP (COP)
export const VIP_LTV_THRESHOLD = 2000000;

export const CLIENT_STATUS_META: Record<string, any> = {
  [CLIENT_STATUS.INITIAL_CONTACT]: {
    label: 'Contacto inicial', color: 'gray', group: 'pipeline', auto: false,
  },
  [CLIENT_STATUS.PROSPECT]: {
    label: 'Prospecto', color: 'gray', group: 'pipeline', auto: false,
  },
  [CLIENT_STATUS.LEAD_QUALIFIED]: {
    label: 'Lead calificado', color: 'blue', group: 'pipeline', auto: false,
  },
  [CLIENT_STATUS.NEGOTIATION]: {
    label: 'En negociación', color: 'blue', group: 'pipeline', auto: false,
  },
  [CLIENT_STATUS.CONTRACT_PENDING]: {
    label: 'Contrato pendiente', color: 'amber', group: 'pipeline', auto: false,
  },
  [CLIENT_STATUS.TRIAL]: {
    label: 'En período de prueba', color: 'teal', group: 'pipeline', auto: false,
  },
  [CLIENT_STATUS.ACTIVE_CURRENT]: {
    label:  'Activo — al día',
    color:  'green',
    group:  'activo',
    auto:   true,
    rule:   (c: any) => c.contractedServices?.length > 0 && c.balance === 0,
  },
  [CLIENT_STATUS.DEBTOR]: {
    label:  'Con deuda / Moroso',
    color:  'amber',
    group:  'activo',
    auto:   true,
    rule:   (c: any) => c.balance > 0,
  },
  [CLIENT_STATUS.AT_RISK]: {
    label: 'En riesgo de churn', color: 'coral', group: 'activo', auto: false,
    // tip: activar manualmente cuando hay: 0 login en 30 días, soporte escalado, etc.
  },
  [CLIENT_STATUS.VIP]: {
    label:  'Cliente VIP / Oro',
    color:  'purple',
    group:  'activo',
    auto:   true,
    rule:   (c: any) => c.ltv >= VIP_LTV_THRESHOLD,
  },
  [CLIENT_STATUS.REFERRAL]: {
    label: 'Referido', color: 'pink', group: 'activo', auto: false,
  },
  [CLIENT_STATUS.REACTIVATED]: {
    label: 'Reactivado', color: 'teal', group: 'cierre', auto: false,
  },
  [CLIENT_STATUS.INACTIVE]: {
    label:  'Inactivo',
    color:  'gray',
    group:  'cierre',
    auto:   true,
    rule:   (c: any) => (!c.contractedServices || c.contractedServices.length === 0) && c.balance === 0,
  },
  [CLIENT_STATUS.SUSPENDED]: {
    label: 'Servicio suspendido', color: 'red', group: 'cierre', auto: false,
  },
  [CLIENT_STATUS.CHURNED]: {
    label: 'Perdido / Churn', color: 'red', group: 'cierre', auto: false,
  },
};

export const CLIENT_STATUS_COLOR_OPTIONS: Array<{
  value: ClientStatusColor;
  label: string;
  badgeVariant: 'default' | 'secondary' | 'destructive' | 'success' | 'warning' | 'info' | 'gray';
  dotClass: string;
}> = [
  { value: 'green', label: 'Verde (Activo)', badgeVariant: 'success', dotClass: 'bg-emerald-500' },
  { value: 'teal', label: 'Turquesa', badgeVariant: 'success', dotClass: 'bg-teal-500' },
  { value: 'blue', label: 'Azul (En proceso)', badgeVariant: 'info', dotClass: 'bg-blue-500' },
  { value: 'amber', label: 'Ámbar (Pendiente / Alerta)', badgeVariant: 'warning', dotClass: 'bg-amber-500' },
  { value: 'coral', label: 'Naranja / Riesgo', badgeVariant: 'destructive', dotClass: 'bg-orange-500' },
  { value: 'red', label: 'Rojo (Suspendido / Baja)', badgeVariant: 'destructive', dotClass: 'bg-rose-500' },
  { value: 'purple', label: 'Morado (VIP / Especial)', badgeVariant: 'default', dotClass: 'bg-purple-500' },
  { value: 'pink', label: 'Rosa (Referido)', badgeVariant: 'secondary', dotClass: 'bg-pink-500' },
  { value: 'gray', label: 'Gris (Neutro)', badgeVariant: 'gray', dotClass: 'bg-slate-500' },
];

export const CLIENT_STATUS_GROUP_OPTIONS: Array<{ value: ClientStatusGroup; label: string }> = [
  { value: 'pipeline', label: 'Pipeline' },
  { value: 'activo', label: 'Activo' },
  { value: 'cierre', label: 'Cierre / Salida' },
  { value: 'custom', label: 'Personalizado' },
];

const VALID_STATUS_COLORS = new Set<ClientStatusColor>(CLIENT_STATUS_COLOR_OPTIONS.map((c) => c.value));
const VALID_STATUS_GROUPS = new Set<ClientStatusGroup>(CLIENT_STATUS_GROUP_OPTIONS.map((g) => g.value));

export const DEFAULT_CLIENT_STATUS_CONFIGS: ClientStatusConfig[] = Object.entries(CLIENT_STATUS_META).map(
  ([key, meta]) => ({
    key,
    label: meta.label,
    color: (VALID_STATUS_COLORS.has(meta.color) ? meta.color : 'gray') as ClientStatusColor,
    group: (VALID_STATUS_GROUPS.has(meta.group) ? meta.group : 'custom') as ClientStatusGroup,
    active: true,
  })
);

export const slugifyStatusKey = (label: string, existingKeys: string[] = []): string => {
  const base = label
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40) || 'estado';

  const used = new Set(existingKeys.map((k) => k.toLowerCase()));
  if (!used.has(base)) return base;

  let suffix = 2;
  while (used.has(`${base}_${suffix}`)) {
    suffix += 1;
  }
  return `${base}_${suffix}`;
};

export const sanitizeClientStatuses = (raw: unknown): ClientStatusConfig[] => {
  if (!Array.isArray(raw)) return [...DEFAULT_CLIENT_STATUS_CONFIGS];

  const seen = new Set<string>();
  const cleaned: ClientStatusConfig[] = [];

  raw.forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const obj = item as Partial<ClientStatusConfig>;
    const key = String(obj.key || '').trim();
    const label = String(obj.label || '').trim();
    if (!key || !label || seen.has(key)) return;
    seen.add(key);

    const color = VALID_STATUS_COLORS.has(obj.color as ClientStatusColor)
      ? (obj.color as ClientStatusColor)
      : 'gray';
    const group = VALID_STATUS_GROUPS.has(obj.group as ClientStatusGroup)
      ? (obj.group as ClientStatusGroup)
      : 'custom';

    cleaned.push({
      key,
      label,
      color,
      group,
      active: obj.active !== false,
    });
  });

  return cleaned.length > 0 ? cleaned : [...DEFAULT_CLIENT_STATUS_CONFIGS];
};

export const normalizeEntityTypeName = (value: string): string =>
  String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();

export const sanitizeEntityTypes = (raw: unknown): string[] => {
  if (!Array.isArray(raw)) return [...DEFAULT_ENTITY_TYPES];

  const seen = new Set<string>();
  const cleaned: string[] = [];

  raw.forEach((entry) => {
    const normalized = normalizeEntityTypeName(String(entry || ''));
    if (!normalized || seen.has(normalized)) return;
    seen.add(normalized);
    cleaned.push(normalized);
  });

  return cleaned.length > 0 ? cleaned : [...DEFAULT_ENTITY_TYPES];
};

export const getClientStatusConfig = (
  statusKey: string,
  statuses?: ClientStatusConfig[]
): ClientStatusConfig | undefined => {
  if (!statusKey) return undefined;
  const list = statuses && statuses.length > 0 ? statuses : DEFAULT_CLIENT_STATUS_CONFIGS;
  const exact = list.find((s) => s.key === statusKey);
  if (exact) return exact;
  const lower = statusKey.toLowerCase();
  const byLabel = list.find((s) => s.label.toLowerCase() === lower || s.key.toLowerCase() === lower);
  if (byLabel) return byLabel;

  const fallbackMeta = CLIENT_STATUS_META[statusKey];
  if (fallbackMeta) {
    return {
      key: statusKey,
      label: fallbackMeta.label,
      color: fallbackMeta.color || 'gray',
      group: fallbackMeta.group || 'custom',
      active: true,
    };
  }
  return undefined;
};

export const getClientStatusLabel = (statusKey: string, statuses?: ClientStatusConfig[]): string => {
  const cfg = getClientStatusConfig(statusKey, statuses);
  return cfg?.label || statusKey || 'Sin estado';
};

export const getClientStatusBadgeVariant = (
  statusKey: string,
  statuses?: ClientStatusConfig[]
): 'default' | 'secondary' | 'destructive' | 'success' | 'warning' | 'info' | 'gray' => {
  const cfg = getClientStatusConfig(statusKey, statuses);
  if (cfg) {
    const colorMeta = CLIENT_STATUS_COLOR_OPTIONS.find((c) => c.value === cfg.color);
    if (colorMeta) return colorMeta.badgeVariant;
  }

  switch (String(statusKey || '').toLowerCase()) {
    case 'activo':
      return 'success';
    case 'en trámite':
      return 'info';
    case 'mora':
    case 'suspendido':
      return 'destructive';
    case 'documentación pendiente':
      return 'warning';
    case 'retirado':
      return 'secondary';
    default:
      return 'secondary';
  }
};

// ─────────────────────────────────────────────────────────
// 📊  ESTRUCTURA CSV DE CLIENTES
// ─────────────────────────────────────────────────────────

export const CLIENT_CSV_COLUMNS = [
  { key: 'id',                         label: 'ID' },
  { key: 'fullName',                   label: 'Nombre' },
  { key: 'documentId',                 label: 'Documento' },
  { key: 'documentType',               label: 'Tipo_Doc' },
  { key: 'email',                      label: 'Email' },
  { key: 'phone',                      label: 'Telefono' },
  { key: 'whatsapp',                   label: 'Whatsapp' },
  { key: 'serviceStatus',              label: 'Estado' },
  { key: 'assignedAdvisor',            label: 'Asesor' },
  { key: 'entryDate',                  label: 'Fecha_Ingreso' },
  { key: 'address',                    label: 'Direccion' },
  { key: 'legalRepName',               label: 'Representante_Legal' },
  { key: 'legalRepId',                 label: 'ID_Representante' },
  { key: 'referredBy',                 label: 'Referido_Por' },
  { key: 'contractedServices',         label: 'Servicios_Contratados' },
  { key: 'adminCost',                  label: 'Costo_Admin' },
  { key: 'referralCommissionAmount',   label: 'Comision_Referido' },
  { key: 'discountPercentage',         label: 'Porcentaje_Descuento' },
  { key: 'advisorCommissionAmount',     label: 'Monto_Comision_Asesor' },
  { key: 'advisorCommissionPercentage', label: 'Porcentaje_Comision_Asesor' },
  { key: 'ltv',                        label: 'LTV' },
  { key: 'balance',                    label: 'Saldo_Pendiente' },
  { key: 'notes',                      label: 'Notas' },
];

/**
 * Orden de prioridad para el motor de estados automáticos.
 * Se evalúan de arriba hacia abajo; el primero que aplique gana.
 * Los estados manuales (auto: false) nunca entran en esta lista.
 */
export const CLIENT_STATUS_PRIORITY = [
  CLIENT_STATUS.SUSPENDED,       // 1. Override manual absoluto
  CLIENT_STATUS.CHURNED,         // 2. Baja definitiva — idem
  CLIENT_STATUS.VIP,             // 3. VIP puede deber; prioridad alta de visibilidad
  CLIENT_STATUS.DEBTOR,          // 4. Con deuda
  CLIENT_STATUS.ACTIVE_CURRENT,  // 5. Activo sin deuda
  CLIENT_STATUS.INACTIVE,        // 6. Sin servicios ni deuda
];


// ─────────────────────────────────────────────────────────
// 🧾  ESTADOS DE FACTURA  (invoice.status)
// ─────────────────────────────────────────────────────────

export const INVOICE_STATUS = {
  // ── Pre-emisión ─────────────────────────────────────
  DRAFT:       'draft',       // Borrador — editable, no visible al cliente
  SCHEDULED:   'scheduled',   // Programada — factura recurrente futura

  // ── En curso ────────────────────────────────────────
  SENT:        'sent',        // Enviada — notificada, esperando pago
  PENDING:     'pending',     // Pendiente — sin pagos registrados
  PARTIAL:     'partial',     // Abono parcial — pago incompleto
  OVERDUE:     'overdue',     // Vencida — superó dueDate sin pago completo
  IN_DISPUTE:  'in_dispute',  // En disputa — cliente objeta el cobro

  // ── Cerrada ─────────────────────────────────────────
  PAID:        'paid',        // Pagada — saldada en su totalidad
  CREDIT_NOTE: 'credit_note', // Nota de crédito — descuento / ajuste formal
  REFUNDED:    'refunded',    // Reembolsada — devolución al cliente
  WRITE_OFF:   'write_off',   // Incobrable — deuda declarada irrecuperable
  VOID:        'void',        // Anulada — reversión contable, registro permanente
};

export const INVOICE_STATUS_META: Record<string, any> = {
  [INVOICE_STATUS.DRAFT]:      { label: 'Borrador',         color: 'gray',   group: 'pre'    },
  [INVOICE_STATUS.SCHEDULED]:  { label: 'Programada',       color: 'blue',   group: 'pre'    },
  [INVOICE_STATUS.SENT]:       { label: 'Enviada',          color: 'blue',   group: 'curso'  },
  [INVOICE_STATUS.PENDING]:    { label: 'Pendiente',        color: 'gray',   group: 'curso'  },
  [INVOICE_STATUS.PARTIAL]:    { label: 'Abono parcial',    color: 'blue',   group: 'curso'  },
  [INVOICE_STATUS.OVERDUE]:    { label: 'Vencida',          color: 'coral',  group: 'curso'  },
  [INVOICE_STATUS.IN_DISPUTE]: { label: 'En disputa',       color: 'amber',  group: 'curso'  },
  [INVOICE_STATUS.PAID]:       { label: 'Pagada',           color: 'green',  group: 'cerrada' },
  [INVOICE_STATUS.CREDIT_NOTE]:{ label: 'Nota de crédito',  color: 'teal',   group: 'cerrada' },
  [INVOICE_STATUS.REFUNDED]:   { label: 'Reembolsada',      color: 'purple', group: 'cerrada' },
  [INVOICE_STATUS.WRITE_OFF]:  { label: 'Incobrable',       color: 'red',    group: 'cerrada' },
  [INVOICE_STATUS.VOID]:       { label: 'Anulada (void)',   color: 'red',    group: 'cerrada' },
};

/**
 * Estados que bloquean nuevas modificaciones en la factura.
 * Una factura en cualquiera de estos estados es inmutable.
 */
export const INVOICE_IMMUTABLE_STATUSES = new Set([
  INVOICE_STATUS.VOID,
  INVOICE_STATUS.WRITE_OFF,
  INVOICE_STATUS.REFUNDED,
]);

/**
 * Estados que se consideran "cerrados" para reportes de cuentas por cobrar.
 */
export const INVOICE_CLOSED_STATUSES = new Set([
  INVOICE_STATUS.PAID,
  INVOICE_STATUS.VOID,
  INVOICE_STATUS.WRITE_OFF,
  INVOICE_STATUS.REFUNDED,
  INVOICE_STATUS.CREDIT_NOTE,
]);


// ─────────────────────────────────────────────────────────
// 🏦  ETIQUETAS DE TRANSACCIÓN  (transaction.tags)
// ─────────────────────────────────────────────────────────

export const TRANSACTION_TAGS = {
  // ── Conciliación ────────────────────────────────────
  RECONCILED:  'reconciled',  // ✓ Verificado mirando la app del banco real
  ADJUSTMENT:  'adjustment',  // Corrección contable manual

  // ── Tipo de movimiento ──────────────────────────────
  ADVANCE:     'advance',     // Anticipo / depósito previo al servicio
  PARTIAL:     'partial',     // Parte de un abono parcial
  RECURRING:   'recurring',   // Cargo recurrente automático (suscripción)
  DISCOUNT:    'discount',    // Descuento o rebaja aplicada sobre factura
  TAX:         'tax',         // Impuesto: IVA, retención en la fuente, etc.
  COMMISSION:  'commission',  // Comisión a agente o cliente referidor
  REFUND:      'refund',      // Devolución de dinero al cliente
  REVERSAL:    'reversal',    // Contramovimiento por anulación (void)
  WRITE_OFF:   'write_off',   // Castigo contable de deuda incobrable
};

export const TRANSACTION_TAGS_META: Record<string, any> = {
  [TRANSACTION_TAGS.RECONCILED]: { label: 'Conciliado',       color: 'teal'   },
  [TRANSACTION_TAGS.ADJUSTMENT]: { label: 'Ajuste contable',  color: 'gray'   },
  [TRANSACTION_TAGS.ADVANCE]:    { label: 'Anticipo',         color: 'purple' },
  [TRANSACTION_TAGS.PARTIAL]:    { label: 'Abono parcial',    color: 'blue'   },
  [TRANSACTION_TAGS.RECURRING]:  { label: 'Recurrente',       color: 'blue'   },
  [TRANSACTION_TAGS.DISCOUNT]:   { label: 'Descuento',        color: 'green'  },
  [TRANSACTION_TAGS.TAX]:        { label: 'Impuesto / IVA',   color: 'amber'  },
  [TRANSACTION_TAGS.COMMISSION]: { label: 'Comisión',         color: 'pink'   },
  [TRANSACTION_TAGS.REFUND]:     { label: 'Reembolso',        color: 'purple' },
  [TRANSACTION_TAGS.REVERSAL]:   { label: 'Reversión',        color: 'red'    },
  [TRANSACTION_TAGS.WRITE_OFF]:  { label: 'Castigo de deuda', color: 'red'    },
};
