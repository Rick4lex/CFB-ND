import type {
  Account,
  Advisor,
  BlogPost,
  CatalogService,
  Category,
  Client,
  ClientStatusConfig,
  CodeFakerApp,
  CotizadorProfile,
  Entity,
  InvoiceRecord,
  Transaction,
} from '../types';
import type { BrandingElement } from '../db';

export type GasUserRole = 'ADMIN' | 'OPERATOR' | 'VIEWER';

export interface AuthSession {
  tokenId: string;
  label: string;
  role: GasUserRole;
  expiresAt: string | null;
}

export interface AuthVerifyResponse {
  authenticated: boolean;
  session: AuthSession;
  apiVersion: string;
  serverTime: string;
}

export interface AccessTokenMeta {
  tokenId: string;
  label: string;
  role: GasUserRole;
  active: boolean;
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string | null;
}

export interface TokenCreateResponse {
  tokenId: string;
  label: string;
  role: GasUserRole;
  expiresAt: string | null;
  rawToken: string;
}

export interface ShardRecord {
  shardKey: string;
  domain: 'CRM' | 'FINANCE' | string;
  year: number | null;
  spreadsheetId: string;
  spreadsheetUrl: string;
  status: 'ACTIVE' | 'ARCHIVED' | string;
  origin: 'AUTO' | 'MANUAL' | 'MANUAL_CODE' | string;
  txCount: number;
  rowCount: number;
  openingBalances: Record<string, number>;
  createdAt: string;
  updatedAt: string;
}

export interface ShardsListResponse {
  shards: ShardRecord[];
  autoCreateConfigured: boolean;
}

export type MasterCollectionName =
  | 'advisors'
  | 'entities'
  | 'catalogServices'
  | 'accounts'
  | 'categories'
  | 'cotizadorProfiles'
  | 'brandingElements';

export interface GlobalConfigPayload {
  financials: {
    smlv: number;
    transportAid: number;
    year: number;
  };
  autoCreateYearShard?: boolean;
  servicesCatalog?: Array<{ id: string; name: string; price: number; active: boolean }>;
  clientStatuses?: ClientStatusConfig[];
  entityTypes?: string[];
  [key: string]: unknown;
}

export interface MastersBundleResponse {
  advisors: Advisor[];
  entities: Entity[];
  catalogServices: CatalogService[];
  accounts: Account[];
  categories: Category[];
  cotizadorProfiles: CotizadorProfile[];
  brandingElements: BrandingElement[];
  globalConfig: GlobalConfigPayload;
  shards: ShardRecord[];
  availableFinanceYears: number[];
  fetchedAt: string;
}

export interface ClientsQueryParams {
  q?: string;
  serviceStatus?: string;
  assignedAdvisor?: string;
  entryYear?: number | null;
  entryMonth?: number | null;
  hasBalance?: 'positive' | 'zero' | '';
  sortBy?: 'entryDate' | 'fullName' | 'ltv' | 'balance' | 'updatedAt' | 'adminCost';
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export interface ClientsQueryResponse {
  items: Client[];
  total: number;
  totalAllClients: number;
  page: number;
  pageSize: number;
  totalPages: number;
  facets: {
    byStatus: Record<string, number>;
    byAdvisor: Record<string, number>;
    byYear: Record<string, number>;
  };
}

export interface ClientLite {
  id: string;
  fullName: string;
  documentType: string;
  documentId: string;
  serviceStatus: string;
  assignedAdvisor: string;
  entryDate: string;
  email: string;
  whatsapp: string;
  contractedServices: string[];
  adminCost: number;
  discountPercentage: number;
  advisorCommissionPercentage: number;
  advisorCommissionAmount: number;
  ltv: number;
  balance: number;
}

export interface FinanceDashboardResponse {
  year: number;
  month: number | null;
  shardExists: boolean;
  shardMeta?: ShardRecord;
  summary: {
    carryover: number;
    totalIncome: number;
    totalExpense: number;
    netProfit: number;
    liquidBalance: number;
    totalBalance: number;
    txCount: number;
    pendingInvoicesCount: number;
    pendingInvoicesTotal: number;
  };
  accountBalances: Account[];
  categoryBreakdown: Record<string, number>;
  monthlySeries: Array<{
    month: number;
    income: number;
    expense: number;
    netProfit: number;
    txCount: number;
  }>;
  recentTransactions: Transaction[];
}

export interface FinanceQueryParams {
  year: number;
  month?: number | 'ALL' | null;
  type?: 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'ALL';
  accountId?: string;
  categoryId?: string;
  clientId?: string;
  fromDate?: string;
  toDate?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface FinanceQueryResponse {
  year: number;
  shardExists: boolean;
  items: Transaction[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  totals: {
    income: number;
    expense: number;
    transfer: number;
    net: number;
  };
}

export interface CommissionsReportResponse {
  items: Array<{
    clientId: string;
    clientName: string;
    documentId: string;
    entryDate: string;
    serviceStatus: string;
    advisorId: string;
    advisorName: string;
    baseAmount: number;
    commissionAmount: number;
    services: Array<{
      serviceId: string;
      serviceName: string;
      netPrice: number;
      ruleType: 'percentage' | 'fixed';
      ruleValue: number;
      commission: number;
    }>;
  }>;
  totalClients: number;
  grandTotalBase: number;
  grandTotalCommission: number;
}

export interface GasEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
  meta?: {
    requestId?: string;
    action?: string;
    role?: GasUserRole;
    durationMs?: number;
  };
}

export interface GasHealthResponse {
  ok: boolean;
  service: string;
  version: string;
  serverTime: string;
}

export type GasInvoiceItem = InvoiceRecord;

export interface CodeFakerAppsListResponse {
  apps: CodeFakerApp[];
  tags: string[];
  totalCount: number;
  syncedAt: string;
}

export interface CodeFakerAppUpsertResponse {
  action: string;
  app: CodeFakerApp;
}

export interface CodeFakerAppsBulkUpsertResponse {
  inserted: number;
  updated: number;
  skipped: number;
  totalProcessed: number;
}

export interface CodeFakerAppDeleteResponse {
  deleted: boolean;
  id: string;
}

export interface CodeFakerFetchOgResponse {
  url: string;
  domain: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  ogFavicon: string;
  source: 'gas' | 'microlink' | 'fallback';
}

export interface BlogPublicListResponse {
  posts: BlogPost[];
  items?: BlogPost[];
  featuredPost?: BlogPost | null;
  categories: string[];
  tags?: string[];
  totalCount: number;
  total?: number;
  syncedAt: string;
  fetchedAt?: string;
}

export interface BlogPublicGetResponse {
  post: BlogPost;
  related: BlogPost[];
  fetchedAt?: string;
}

export interface BlogAdminListResponse {
  posts: BlogPost[];
  items?: BlogPost[];
  categories: string[];
  counts: {
    all: number;
    published: number;
    draft: number;
    archived: number;
  };
  syncedAt: string;
  fetchedAt?: string;
}

export interface BlogUpsertResponse {
  action: string;
  post: BlogPost;
}

export interface BlogDeleteResponse {
  deleted: boolean;
  id: string;
}


