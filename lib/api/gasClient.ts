import type {
  AccessTokenMeta,
  AuthVerifyResponse,
  BlogAdminListResponse,
  BlogDeleteResponse,
  BlogPublicGetResponse,
  BlogPublicListResponse,
  BlogUpsertResponse,
  ClientLite,
  ClientsQueryParams,
  ClientsQueryResponse,
  CodeFakerAppDeleteResponse,
  CodeFakerAppsBulkUpsertResponse,
  CodeFakerAppsListResponse,
  CodeFakerAppUpsertResponse,
  CodeFakerFetchOgResponse,
  CommissionsReportResponse,
  FinanceDashboardResponse,
  FinanceQueryParams,
  FinanceQueryResponse,
  GasEnvelope,
  GasHealthResponse,
  GasUserRole,
  GlobalConfigPayload,
  MasterCollectionName,
  MastersBundleResponse,
  ShardRecord,
  ShardsListResponse,
  TokenCreateResponse,
} from './types';
import type { BlogPost, Client, CodeFakerApp, InvoiceRecord, Transaction } from '../types';

const DEFAULT_GAS_API_URL =
  'https://script.google.com/macros/s/AKfycbyJPmNjP-NUA0KwGj6VxZ5ZqOae5HpgmNaoz6BUrYmPi11wj4H7Drrxfu4MZyuPD_iO/exec';

const ALLOWED_GAS_HOSTS = new Set([
  'script.google.com',
  'script.googleusercontent.com',
]);

/**
 * Token de sesión mantenido exclusivamente en memoria JS (nunca en localStorage/sessionStorage).
 */
let inMemorySessionToken: string | null = null;
let onUnauthorizedCallback: (() => void) | null = null;

export class GasApiError extends Error {
  code: string;
  requestId?: string;

  constructor(code: string, message: string, requestId?: string) {
    super(message);
    this.name = 'GasApiError';
    this.code = code;
    this.requestId = requestId;
  }
}

export function getGasApiUrl(): string {
  const fromEnv = (import.meta.env?.VITE_GAS_API_URL as string | undefined)?.trim();
  const candidate = fromEnv || DEFAULT_GAS_API_URL;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' || !ALLOWED_GAS_HOSTS.has(parsed.hostname)) {
      throw new Error('Host no permitido');
    }
    return parsed.toString();
  } catch {
    throw new GasApiError(
      'INVALID_ENDPOINT',
      'La URL del backend de Google Apps Script no es válida.'
    );
  }
}

export function setSessionToken(token: string | null) {
  inMemorySessionToken = token ? token.trim() : null;
}

export function getSessionToken(): string | null {
  return inMemorySessionToken;
}

export function clearSessionToken() {
  inMemorySessionToken = null;
}

export function registerUnauthorizedHandler(cb: (() => void) | null) {
  onUnauthorizedCallback = cb;
}

/**
 * Extrae un Spreadsheet ID desde un ID directo o una URL completa de Google Sheets.
 */
export function extractSpreadsheetId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const urlMatch = /\/spreadsheets\/d\/([a-zA-Z0-9_-]{15,120})/.exec(trimmed);
  if (urlMatch) return urlMatch[1];
  return trimmed;
}

/**
 * Valida que una URL de Google Sheet sea segura antes de usarla en enlaces externos.
 */
export function isSafeGoogleSheetUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname === 'docs.google.com';
  } catch {
    return false;
  }
}

interface RequestOptions {
  tokenOverride?: string;
  isPublic?: boolean;
  timeoutMs?: number;
  retryOnNetworkError?: boolean;
}

async function callGasAction<T>(
  action: string,
  payload: Record<string, unknown> = {},
  options: RequestOptions = {}
): Promise<{ data: T; durationMs: number; requestId?: string }> {
  const url = getGasApiUrl();
  const token = options.isPublic ? '' : (options.tokenOverride ?? inMemorySessionToken);

  if (!options.isPublic && !token) {
    throw new GasApiError('UNAUTHORIZED', 'No hay una sesión activa. Inicia sesión nuevamente.');
  }

  const requestId =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);

  const timeoutMs = options.timeoutMs ?? 25000;
  const maxAttempts = options.retryOnNetworkError ? 2 : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);

    try {
      // Content-Type: text/plain;charset=utf-8 evita el preflight OPTIONS (CORS) en Google Apps Script
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        redirect: 'follow',
        body: JSON.stringify({
          token,
          action,
          payload,
          requestId,
        }),
        signal: controller.signal,
      });

      window.clearTimeout(timer);

      if (!response.ok) {
        throw new GasApiError(
          'HTTP_ERROR',
          `El servidor de Google Apps Script respondió con estado ${response.status}.`,
          requestId
        );
      }

      const text = await response.text();
      let envelope: GasEnvelope<T>;
      try {
        envelope = JSON.parse(text) as GasEnvelope<T>;
      } catch {
        throw new GasApiError(
          'INVALID_JSON',
          'Respuesta inesperada del servidor de Google Apps Script. Verifica que la implementación web esté publicada para "Cualquier persona".',
          requestId
        );
      }

      if (!envelope.ok) {
        const code = envelope.error?.code || 'API_ERROR';
        const message = envelope.error?.message || 'Ocurrió un error al consultar Google Sheets.';
        if ((code === 'UNAUTHORIZED' || code === 'TOKEN_EXPIRED') && !options.tokenOverride && !options.isPublic) {
          clearSessionToken();
          if (onUnauthorizedCallback) onUnauthorizedCallback();
        }
        throw new GasApiError(code, message, envelope.meta?.requestId || requestId);
      }

      return {
        data: envelope.data as T,
        durationMs: envelope.meta?.durationMs ?? 0,
        requestId: envelope.meta?.requestId || requestId,
      };
    } catch (err) {
      window.clearTimeout(timer);

      if (err instanceof GasApiError) {
        throw err;
      }

      const isAbort = err instanceof DOMException && err.name === 'AbortError';
      if (isAbort) {
        throw new GasApiError(
          'TIMEOUT',
          'La consulta tardó demasiado en responder. Intenta nuevamente.',
          requestId
        );
      }

      if (attempt < maxAttempts) {
        await new Promise((resolve) => window.setTimeout(resolve, 450));
        continue;
      }

      throw new GasApiError(
        'NETWORK_ERROR',
        'No se pudo conectar con Google Apps Script. Verifica tu conexión a internet o el estado del despliegue.',
        requestId
      );
    }
  }

  throw new GasApiError('UNKNOWN_ERROR', 'No se pudo completar la solicitud.');
}

export const gasClient = {
  /**
   * Health check liviano por GET (no requiere token).
   */
  async checkHealth(): Promise<{ health: GasHealthResponse; latencyMs: number }> {
    const url = getGasApiUrl();
    const started = performance.now();
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 15000);

    try {
      const res = await fetch(url, { method: 'GET', redirect: 'follow', signal: controller.signal });
      window.clearTimeout(timer);
      if (!res.ok) {
        throw new GasApiError('HTTP_ERROR', `Error de conexión (${res.status}).`);
      }
      const health = (await res.json()) as GasHealthResponse;
      return { health, latencyMs: Math.round(performance.now() - started) };
    } catch (err) {
      window.clearTimeout(timer);
      if (err instanceof GasApiError) throw err;
      throw new GasApiError('NETWORK_ERROR', 'No se pudo contactar el servicio de Google Apps Script.');
    }
  },

  // --- Autenticación y tokens ---
  async verifyToken(rawToken: string): Promise<AuthVerifyResponse> {
    const res = await callGasAction<AuthVerifyResponse>(
      'AUTH_VERIFY',
      {},
      { tokenOverride: rawToken.trim(), retryOnNetworkError: false }
    );
    return res.data;
  },

  async tokensList(): Promise<AccessTokenMeta[]> {
    const res = await callGasAction<AccessTokenMeta[]>('TOKENS_LIST', {}, { retryOnNetworkError: true });
    return res.data;
  },

  async tokenCreate(params: {
    label: string;
    role: GasUserRole;
    expiresAt?: string;
  }): Promise<TokenCreateResponse> {
    const res = await callGasAction<TokenCreateResponse>('TOKEN_CREATE', params);
    return res.data;
  },

  async tokenRevoke(tokenId: string): Promise<{ tokenId: string; active: boolean }> {
    const res = await callGasAction<{ tokenId: string; active: boolean }>('TOKEN_REVOKE', { tokenId });
    return res.data;
  },

  // --- Shards multi-archivo ---
  async shardsList(): Promise<ShardsListResponse> {
    const res = await callGasAction<ShardsListResponse>('SHARDS_LIST', {}, { retryOnNetworkError: true });
    return res.data;
  },

  async shardsCreateYear(year: number): Promise<ShardRecord> {
    const res = await callGasAction<ShardRecord>('SHARDS_CREATE_YEAR', { year }, { timeoutMs: 45000 });
    return res.data;
  },

  async shardsLinkManual(params: {
    domain: 'FINANCE' | 'CRM';
    year?: number;
    spreadsheetId: string;
    status?: 'ACTIVE' | 'ARCHIVED';
    openingBalances?: Record<string, number>;
  }): Promise<ShardRecord> {
    const res = await callGasAction<ShardRecord>('SHARDS_LINK_MANUAL', params, { timeoutMs: 35000 });
    return res.data;
  },

  // --- Catálogos maestros ---
  async mastersGet(forceRefresh = false): Promise<MastersBundleResponse> {
    const res = await callGasAction<MastersBundleResponse>(
      'MASTERS_GET',
      { forceRefresh },
      { retryOnNetworkError: true }
    );
    return res.data;
  },

  async masterUpsert<T extends object>(collection: MasterCollectionName, item: T): Promise<{ action: string; item: T }> {
    const res = await callGasAction<{ action: string; item: T }>('MASTER_UPSERT', { collection, item });
    return res.data;
  },

  async masterBulkUpsert<T extends object>(
    collection: MasterCollectionName,
    items: T[]
  ): Promise<{ inserted: number; updated: number; items: T[] }> {
    const res = await callGasAction<{ inserted: number; updated: number; items: T[] }>(
      'MASTER_BULK_UPSERT',
      { collection, items },
      { timeoutMs: 40000 }
    );
    return res.data;
  },

  async masterDelete(collection: MasterCollectionName, id: string): Promise<{ deleted: boolean }> {
    const res = await callGasAction<{ deleted: boolean }>('MASTER_DELETE', { collection, id });
    return res.data;
  },

  async globalConfigUpdate(entries: Partial<GlobalConfigPayload>): Promise<GlobalConfigPayload> {
    const res = await callGasAction<GlobalConfigPayload>('GLOBAL_CONFIG_UPDATE', { entries });
    return res.data;
  },

  // --- CRM Clientes (preparado para Fase 4) ---
  async clientsQuery(params: ClientsQueryParams = {}): Promise<ClientsQueryResponse> {
    const res = await callGasAction<ClientsQueryResponse>('CLIENTS_QUERY', params as Record<string, unknown>, {
      retryOnNetworkError: true,
    });
    return res.data;
  },

  async clientsLite(forceRefresh = false): Promise<ClientLite[]> {
    const res = await callGasAction<ClientLite[]>('CLIENTS_LITE', { forceRefresh }, { retryOnNetworkError: true });
    return res.data;
  },

  async clientGetDetail(clientId: string, includeInvoices = false): Promise<{ client: Client; invoices: InvoiceRecord[] }> {
    const res = await callGasAction<{ client: Client; invoices: InvoiceRecord[] }>(
      'CLIENT_GET_DETAIL',
      { clientId, includeInvoices },
      { retryOnNetworkError: true }
    );
    return res.data;
  },

  async clientUpsert(client: Partial<Client>): Promise<{ action: string; client: Client }> {
    const res = await callGasAction<{ action: string; client: Client }>('CLIENT_UPSERT', { client });
    return res.data;
  },

  async clientsBulkUpsert(
    clients: Partial<Client>[],
    matchByDocumentId = true
  ): Promise<{ inserted: number; updated: number; total: number }> {
    const res = await callGasAction<{ inserted: number; updated: number; total: number }>(
      'CLIENTS_BULK_UPSERT',
      { clients, matchByDocumentId },
      { timeoutMs: 60000 }
    );
    return res.data;
  },

  async clientDelete(clientId: string): Promise<{ clientId: string; deleted: boolean }> {
    const res = await callGasAction<{ clientId: string; deleted: boolean }>('CLIENT_DELETE', { clientId });
    return res.data;
  },

  // --- Finanzas, Facturas y Comisiones (preparado para Fase 5) ---
  async financeDashboard(params: { year: number; month?: number | 'ALL' | null }): Promise<FinanceDashboardResponse> {
    const res = await callGasAction<FinanceDashboardResponse>(
      'FINANCE_DASHBOARD',
      params as Record<string, unknown>,
      { retryOnNetworkError: true }
    );
    return res.data;
  },

  async financeQuery(params: FinanceQueryParams): Promise<FinanceQueryResponse> {
    const res = await callGasAction<FinanceQueryResponse>('FINANCE_QUERY', params as unknown as Record<string, unknown>, {
      retryOnNetworkError: true,
    });
    return res.data;
  },

  async financeUpsertTx(
    transaction: Partial<Transaction>,
    previousYear?: number
  ): Promise<{ action: string; year: number; transaction: Transaction }> {
    const res = await callGasAction<{ action: string; year: number; transaction: Transaction }>(
      'FINANCE_UPSERT_TX',
      { transaction, previousYear }
    );
    return res.data;
  },

  async financeDeleteTx(id: string, year: number): Promise<{ id: string; year: number; deleted: boolean }> {
    const res = await callGasAction<{ id: string; year: number; deleted: boolean }>('FINANCE_DELETE_TX', { id, year });
    return res.data;
  },

  async financeRebuildRollups(year: number): Promise<{ year: number; txCount: number; monthsProcessed: number }> {
    const res = await callGasAction<{ year: number; txCount: number; monthsProcessed: number }>(
      'FINANCE_REBUILD_ROLLUPS',
      { year },
      { timeoutMs: 45000 }
    );
    return res.data;
  },

  async invoicesQuery(params: {
    year: number;
    status?: string;
    clientId?: string;
    payerType?: 'ALL' | 'CLIENT' | 'ADVISOR' | 'OCCASIONAL';
  }): Promise<{
    year: number;
    shardExists: boolean;
    items: InvoiceRecord[];
    total: number;
  }> {
    const res = await callGasAction<{
      year: number;
      shardExists: boolean;
      items: InvoiceRecord[];
      total: number;
    }>('INVOICES_QUERY', params as Record<string, unknown>, { retryOnNetworkError: true });
    return res.data;
  },

  async invoiceUpsert(invoice: Partial<InvoiceRecord>): Promise<{ action: string; year: number; invoice: InvoiceRecord }> {
    const res = await callGasAction<{ action: string; year: number; invoice: InvoiceRecord }>('INVOICE_UPSERT', { invoice });
    return res.data;
  },

  async invoiceMarkPaid(params: {
    invoiceId: string;
    year: number;
    sourceAccountId: string;
    categoryId?: string;
    paymentDate?: string | number;
    description?: string;
  }): Promise<{ alreadyPaid: boolean; invoice: InvoiceRecord; transaction?: Transaction }> {
    const res = await callGasAction<{ alreadyPaid: boolean; invoice: InvoiceRecord; transaction?: Transaction }>(
      'INVOICE_MARK_PAID',
      params as Record<string, unknown>
    );
    return res.data;
  },

  async commissionsReport(params: {
    advisorId?: string;
    fromDate?: string;
    toDate?: string;
    serviceStatus?: string;
  } = {}): Promise<CommissionsReportResponse> {
    const res = await callGasAction<CommissionsReportResponse>(
      'COMMISSIONS_REPORT',
      params as Record<string, unknown>,
      { retryOnNetworkError: true }
    );
    return res.data;
  },

  // --- Portafolio Interno Apps CodeFaker ---
  async codeFakerAppsList(forceRefresh = false): Promise<CodeFakerAppsListResponse> {
    const res = await callGasAction<CodeFakerAppsListResponse>(
      'CODEFAKER_APPS_LIST',
      { forceRefresh },
      { retryOnNetworkError: true }
    );
    return res.data;
  },

  async codeFakerAppUpsert(app: Partial<CodeFakerApp>): Promise<CodeFakerAppUpsertResponse> {
    const res = await callGasAction<CodeFakerAppUpsertResponse>('CODEFAKER_APP_UPSERT', { app });
    return res.data;
  },

  async codeFakerAppsBulkUpsert(apps: Partial<CodeFakerApp>[]): Promise<CodeFakerAppsBulkUpsertResponse> {
    const res = await callGasAction<CodeFakerAppsBulkUpsertResponse>(
      'CODEFAKER_APPS_BULK_UPSERT',
      { apps },
      { timeoutMs: 45000 }
    );
    return res.data;
  },

  async codeFakerAppDelete(id: string): Promise<CodeFakerAppDeleteResponse> {
    const res = await callGasAction<CodeFakerAppDeleteResponse>('CODEFAKER_APP_DELETE', { id });
    return res.data;
  },

  async codeFakerFetchOg(url: string): Promise<CodeFakerFetchOgResponse> {
    const res = await callGasAction<CodeFakerFetchOgResponse>(
      'CODEFAKER_FETCH_OG',
      { url },
      { timeoutMs: 12000, retryOnNetworkError: false }
    );
    return res.data;
  },

  // --- Blog / Novedades (Público sin token + Gestión autenticada) ---
  async blogPublicList(params: {
    category?: string;
    limit?: number;
    includeContent?: boolean;
    forceRefresh?: boolean;
  } = {}): Promise<BlogPublicListResponse> {
    const res = await callGasAction<Record<string, unknown>>(
      'BLOG_PUBLIC_LIST',
      params as Record<string, unknown>,
      { isPublic: true, retryOnNetworkError: true, timeoutMs: 20000 }
    );
    const raw = res.data || {};
    const posts = extractNormalizedBlogPosts(raw);
    const categories = extractBlogCategories(raw, posts);
    const totalCount =
      typeof raw.totalCount === 'number'
        ? raw.totalCount
        : typeof raw.total === 'number'
          ? raw.total
          : posts.length;
    const syncedAt = String(raw.syncedAt || raw.fetchedAt || new Date().toISOString());
    const featuredPost = raw.featuredPost ? normalizeBlogPost(raw.featuredPost) : null;
    const tags = Array.isArray(raw.tags) ? raw.tags.map((t) => String(t)) : undefined;

    return {
      posts,
      items: posts,
      featuredPost,
      categories,
      tags,
      totalCount,
      total: totalCount,
      syncedAt,
      fetchedAt: syncedAt,
    };
  },

  async blogPublicGet(slug: string, forceRefresh = false): Promise<BlogPublicGetResponse> {
    const res = await callGasAction<Record<string, unknown>>(
      'BLOG_PUBLIC_GET',
      { slug, forceRefresh },
      { isPublic: true, retryOnNetworkError: true, timeoutMs: 20000 }
    );
    const raw = res.data || {};
    const rawPost = raw.post ?? raw.item;
    if (!rawPost || typeof rawPost !== 'object') {
      throw new GasApiError('NOT_FOUND', 'No se encontró la publicación solicitada.');
    }
    const rawRelated = Array.isArray(raw.related)
      ? raw.related
      : Array.isArray(raw.relatedPosts)
        ? raw.relatedPosts
        : [];
    return {
      post: normalizeBlogPost(rawPost),
      related: rawRelated.map(normalizeBlogPost),
      fetchedAt: String(raw.fetchedAt || raw.syncedAt || ''),
    };
  },

  async blogAdminList(forceRefresh = true): Promise<BlogAdminListResponse> {
    const res = await callGasAction<Record<string, unknown>>(
      'BLOG_ADMIN_LIST',
      { forceRefresh, includeContent: true },
      { retryOnNetworkError: true }
    );
    const raw = res.data || {};
    const posts = extractNormalizedBlogPosts(raw);
    const categories = extractBlogCategories(raw, posts);
    const rawCounts = (raw.counts && typeof raw.counts === 'object' ? raw.counts : null) as
      | Record<string, unknown>
      | null;
    const counts = {
      all: typeof rawCounts?.all === 'number' ? rawCounts.all : posts.length,
      published:
        typeof rawCounts?.published === 'number'
          ? rawCounts.published
          : posts.filter((p) => p.status === 'PUBLISHED').length,
      draft:
        typeof rawCounts?.draft === 'number'
          ? rawCounts.draft
          : posts.filter((p) => p.status === 'DRAFT').length,
      archived:
        typeof rawCounts?.archived === 'number'
          ? rawCounts.archived
          : posts.filter((p) => p.status === 'ARCHIVED').length,
    };
    const syncedAt = String(raw.syncedAt || raw.fetchedAt || new Date().toISOString());

    return {
      posts,
      items: posts,
      categories,
      counts,
      syncedAt,
      fetchedAt: syncedAt,
    };
  },

  async blogUpsert(post: Partial<BlogPost>): Promise<BlogUpsertResponse> {
    const res = await callGasAction<Record<string, unknown>>(
      'BLOG_UPSERT',
      { post },
      { timeoutMs: 30000 }
    );
    const raw = res.data || {};
    const rawPost = raw.post ?? raw.item ?? post;
    return {
      action: String(raw.action || 'updated'),
      post: normalizeBlogPost(rawPost),
    };
  },

  async blogDelete(id: string): Promise<BlogDeleteResponse> {
    const res = await callGasAction<BlogDeleteResponse>('BLOG_DELETE', { id });
    return res.data;
  },
};

function parseBlogTagsField(rawTags: unknown): string[] {
  if (Array.isArray(rawTags)) {
    return rawTags.map((t) => String(t ?? '').trim()).filter(Boolean);
  }
  if (typeof rawTags === 'string') {
    const trimmed = rawTags.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((t) => String(t ?? '').trim()).filter(Boolean);
        }
      } catch {
        // Fall back to comma split
      }
    }
    return trimmed
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
  }
  return [];
}

function parseBlogBoolField(rawVal: unknown): boolean {
  if (typeof rawVal === 'boolean') return rawVal;
  if (typeof rawVal === 'number') return rawVal !== 0;
  if (typeof rawVal === 'string') {
    const s = rawVal.trim().toLowerCase();
    return s === 'true' || s === '1' || s === 'si' || s === 'sí' || s === 'yes';
  }
  return false;
}

function normalizeBlogPost(raw: unknown): BlogPost {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawStatus = String(obj.status || 'DRAFT').trim().toUpperCase();
  const status: BlogPost['status'] =
    rawStatus === 'PUBLISHED' || rawStatus === 'ARCHIVED' ? rawStatus : 'DRAFT';
  const readTimeNum = Number(obj.readTimeMinutes);

  return {
    id: String(obj.id || '').trim(),
    slug: String(obj.slug || '').trim(),
    title: String(obj.title || '').trim(),
    excerpt: String(obj.excerpt || '').trim(),
    category: String(obj.category || 'Normativa').trim() || 'Normativa',
    tags: parseBlogTagsField(obj.tags !== undefined ? obj.tags : obj.tagsJson),
    coverUrl: String(obj.coverUrl || '').trim(),
    contentMd: typeof obj.contentMd === 'string' ? obj.contentMd : '',
    status,
    featured: parseBlogBoolField(obj.featured),
    author: String(obj.author || 'Equipo CFBra!nd').trim() || 'Equipo CFBra!nd',
    readTimeMinutes: Number.isFinite(readTimeNum) && readTimeNum >= 1 ? Math.round(readTimeNum) : 1,
    publishedAt: String(obj.publishedAt || '').trim(),
    createdAt: String(obj.createdAt || '').trim(),
    updatedAt: String(obj.updatedAt || '').trim(),
  };
}

function extractNormalizedBlogPosts(raw: Record<string, unknown>): BlogPost[] {
  const list = Array.isArray(raw.posts)
    ? raw.posts
    : Array.isArray(raw.items)
      ? raw.items
      : Array.isArray(raw)
        ? raw
        : [];
  return list
    .map(normalizeBlogPost)
    .filter((p) => Boolean(p.id && p.title));
}

function extractBlogCategories(raw: Record<string, unknown>, posts: BlogPost[]): string[] {
  if (Array.isArray(raw.categories) && raw.categories.length > 0) {
    return raw.categories.map((c) => String(c || '').trim()).filter(Boolean);
  }
  const set = new Set<string>();
  posts.forEach((p) => {
    if (p.category) set.add(p.category);
  });
  return Array.from(set).sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
}


