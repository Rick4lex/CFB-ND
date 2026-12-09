import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { defaultGlobalConfig, DEFAULT_ENTITY_TYPES } from './constants';
import { DEFAULT_CATALOG } from './defaultCatalog';
import {
  DEFAULT_CLIENT_STATUS_CONFIGS,
  sanitizeClientStatuses,
  sanitizeEntityTypes,
} from './crm-states';
import type {
  Client,
  ClientStatusConfig,
  Advisor,
  Entity,
  CatalogService,
  Transaction,
  Account,
  Category,
  InvoiceRecord,
  CodeFakerApp,
  BlogPost,
} from './types';
import {
  clearApiCache,
  loadClientsLiteCache,
  loadMastersCache,
  saveClientsLiteCache,
  saveMastersCache,
  type BrandingElement,
  type MoodboardProposal,
} from './db';
import {
  clearSessionToken,
  gasClient,
  registerUnauthorizedHandler,
  setSessionToken,
} from './api/gasClient';
import type {
  AuthSession,
  ClientLite,
  CodeFakerAppsBulkUpsertResponse,
  GlobalConfigPayload,
  MasterCollectionName,
  MastersBundleResponse,
  ShardRecord,
} from './api/types';

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

interface AppState {
  // --- Estado de dominio ---
  clients: Client[];
  advisors: Advisor[];
  entities: Entity[];
  entityTypes: string[];
  clientStatuses: ClientStatusConfig[];
  brandingElements: BrandingElement[];
  moodboardProposals: MoodboardProposal[];
  activeProposalId: string | null;
  config: typeof defaultGlobalConfig;
  cotizadorProfiles: any[];
  catalogServices: CatalogService[];
  transactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  invoices: InvoiceRecord[];
  codeFakerApps: CodeFakerApp[];
  blogPosts: BlogPost[];
  isInitialized: boolean;

  // --- Estado de sesión y sincronización GAS (NO persistido en localStorage) ---
  authSession: AuthSession | null;
  isAuthenticated: boolean;
  clientsLite: ClientLite[];
  isLoadingClientsLite: boolean;
  isLoadingCodeFakerApps: boolean;
  codeFakerLastSyncedAt: string | null;
  codeFakerSyncError: string | null;
  isLoadingBlogPosts: boolean;
  blogLastSyncedAt: string | null;
  blogSyncError: string | null;
  shards: ShardRecord[];
  autoCreateConfigured: boolean;
  autoCreateYearShard: boolean;
  availableFinanceYears: number[];
  selectedFinanceYear: number;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  syncError: string | null;

  // --- Acciones de Autenticación y Sincronización GAS ---
  loginWithToken: (rawToken: string) => Promise<AuthSession>;
  logout: () => void;
  syncMastersFromGas: (forceRefresh?: boolean) => Promise<MastersBundleResponse | null>;
  loadClientsLite: (forceRefresh?: boolean) => Promise<ClientLite[]>;
  refreshShards: () => Promise<ShardRecord[]>;
  saveMasterCollectionToGas: <T extends object>(collection: MasterCollectionName, items: T[]) => Promise<void>;
  updateGlobalConfigInGas: (entries: Partial<GlobalConfigPayload>) => Promise<void>;
  setSelectedFinanceYear: (year: number) => void;

  // --- Acciones de Clientes ---
  addClient: (client: Client) => void;
  updateClient: (client: Client) => void;
  removeClient: (id: string) => void;
  setClients: (clients: Client[]) => void;

  // --- Acciones de Asesores ---
  addAdvisor: (advisor: Advisor) => void;
  updateAdvisor: (advisor: Advisor) => void;
  removeAdvisor: (id: string) => void;
  setAdvisors: (advisors: Advisor[]) => void;

  // --- Acciones de Entidades y Catálogos Personalizables ---
  addEntity: (entity: Entity) => void;
  updateEntity: (entity: Entity) => void;
  removeEntity: (id: string) => void;
  setEntities: (entities: Entity[]) => void;
  setEntityTypes: (entityTypes: string[]) => void;
  saveEntityTypesToGas: (entityTypes: string[]) => Promise<void>;
  setClientStatuses: (clientStatuses: ClientStatusConfig[]) => void;
  saveClientStatusesToGas: (clientStatuses: ClientStatusConfig[]) => Promise<void>;

  // --- Acciones de Catálogo ---
  setCatalogServices: (services: CatalogService[]) => void;

  // --- Acciones Financieras ---
  addTransaction: (transaction: Transaction) => void;
  updateTransaction: (transaction: Transaction) => void;
  removeTransaction: (id: string) => void;
  setTransactions: (transactions: Transaction[]) => void;

  addAccount: (account: Account) => void;
  updateAccount: (account: Account) => void;
  removeAccount: (id: string) => void;
  setAccounts: (accounts: Account[]) => void;

  addCategory: (category: Category) => void;
  updateCategory: (category: Category) => void;
  removeCategory: (id: string) => void;
  setCategories: (categories: Category[]) => void;

  addInvoice: (invoice: InvoiceRecord) => void;
  updateInvoice: (invoice: InvoiceRecord) => void;
  removeInvoice: (id: string) => void;
  setInvoices: (invoices: InvoiceRecord[]) => void;

  // --- Acciones de Configuración y Sistema ---
  setConfig: (value: typeof defaultGlobalConfig | ((prev: typeof defaultGlobalConfig) => typeof defaultGlobalConfig)) => void;
  setCotizadorProfiles: (value: any[] | ((prev: any[]) => any[])) => void;
  initStore: () => Promise<void>;

  // --- Acciones de Branding ---
  setBrandingElements: (elements: BrandingElement[]) => void;
  updateBrandingElement: (id: string, data: any) => void;
  setMoodboardProposals: (proposals: MoodboardProposal[]) => void;
  setActiveProposalId: (id: string | null) => void;
  saveMoodboardProposalToGas: (proposal: MoodboardProposal) => Promise<void>;
  deleteMoodboardProposalFromGas: (id: string) => Promise<void>;

  // --- Acciones de Apps CodeFaker (Persistencia dual: local + Google Sheets) ---
  syncCodeFakerAppsFromGas: (forceRefresh?: boolean) => Promise<CodeFakerApp[]>;
  upsertCodeFakerApp: (app: Partial<CodeFakerApp>) => Promise<CodeFakerApp>;
  deleteCodeFakerApp: (id: string) => Promise<void>;
  bulkImportCodeFakerApps: (apps: Partial<CodeFakerApp>[]) => Promise<CodeFakerAppsBulkUpsertResponse>;
  setCodeFakerApps: (apps: CodeFakerApp[]) => void;

  // --- Acciones de Blog / Novedades (Persistencia dual: local + Google Sheets) ---
  syncBlogPostsFromGas: () => Promise<BlogPost[]>;
  upsertBlogPost: (post: Partial<BlogPost>) => Promise<BlogPost>;
  deleteBlogPost: (id: string) => Promise<void>;
  setBlogPosts: (posts: BlogPost[]) => void;
}

const currentYearDefault = new Date().getFullYear();
let codeFakerMutationSeq = 0;
let blogMutationSeq = 0;

const applyMastersBundleToState = (
  state: AppState,
  bundle: MastersBundleResponse
): Partial<AppState> => {
  const years =
    Array.isArray(bundle.availableFinanceYears) && bundle.availableFinanceYears.length > 0
      ? bundle.availableFinanceYears
      : [currentYearDefault];

  const mergedConfig = {
    ...state.config,
    financials: {
      ...state.config.financials,
      ...(bundle.globalConfig?.financials || {}),
    },
  };

  const nextSelectedYear = years.includes(state.selectedFinanceYear)
    ? state.selectedFinanceYear
    : years[0];

  const nextClientStatuses =
    Array.isArray(bundle.globalConfig?.clientStatuses) && bundle.globalConfig.clientStatuses.length > 0
      ? sanitizeClientStatuses(bundle.globalConfig.clientStatuses)
      : state.clientStatuses;

  const nextEntityTypes =
    Array.isArray(bundle.globalConfig?.entityTypes) && bundle.globalConfig.entityTypes.length > 0
      ? sanitizeEntityTypes(bundle.globalConfig.entityTypes)
      : state.entityTypes;

  const rawBranding = Array.isArray(bundle.brandingElements) ? bundle.brandingElements : [];
  const remoteProposals: MoodboardProposal[] = rawBranding
    .filter((item: any) => item && item.type === 'proposal' && item.data && Array.isArray(item.data.elements))
    .map((item: any) => ({
      id: item.id,
      name: item.name || item.label || 'Propuesta sin nombre',
      updatedAt: item.data.updatedAt || bundle.fetchedAt || new Date().toISOString(),
      elements: item.data.elements,
      config: item.data.config || {
        aspectRatio: '16:9',
        gap: 16,
        borderRadius: 16,
        bgColor: '#ffffff',
        activeLayoutId: 'panoramic',
        roundColors: false,
      },
      pilaTheme: item.data.pilaTheme,
    }));

  const remoteBoardElements: BrandingElement[] = rawBranding
    .filter((item: any) => item && item.type !== 'proposal')
    .map((item: any) => ({
      ...item,
      label: item.label || item.name || item.id,
    }));

  return {
    advisors: bundle.advisors.length > 0 ? bundle.advisors : state.advisors,
    entities: bundle.entities.length > 0 ? bundle.entities : state.entities,
    entityTypes: nextEntityTypes,
    clientStatuses: nextClientStatuses,
    catalogServices: bundle.catalogServices.length > 0 ? bundle.catalogServices : state.catalogServices,
    accounts: bundle.accounts.length > 0 ? bundle.accounts : state.accounts,
    categories: bundle.categories.length > 0 ? bundle.categories : state.categories,
    cotizadorProfiles: bundle.cotizadorProfiles.length > 0 ? bundle.cotizadorProfiles : state.cotizadorProfiles,
    brandingElements: remoteBoardElements.length > 0 ? remoteBoardElements : state.brandingElements,
    moodboardProposals: remoteProposals.length > 0 ? remoteProposals : state.moodboardProposals,
    config: mergedConfig,
    autoCreateYearShard: bundle.globalConfig?.autoCreateYearShard !== false,
    shards: bundle.shards || [],
    availableFinanceYears: years,
    selectedFinanceYear: nextSelectedYear,
    lastSyncedAt: bundle.fetchedAt || new Date().toISOString(),
  };
};

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      // Estado Inicial de Dominio
      clients: [],
      advisors: [
        {
          id: '1',
          name: 'Asesor Principal',
          defaultCommissionBase: { commissionType: 'percentage', commissionValue: 10 },
          commissionType: 'percentage',
          commissionValue: 10,
        },
      ],
      entities: [],
      entityTypes: [...DEFAULT_ENTITY_TYPES],
      clientStatuses: [...DEFAULT_CLIENT_STATUS_CONFIGS],
      brandingElements: [],
      moodboardProposals: [],
      activeProposalId: null,
      config: defaultGlobalConfig,
      cotizadorProfiles: [],
      catalogServices: DEFAULT_CATALOG,
      transactions: [],
      accounts: [],
      categories: [],
      invoices: [],
      codeFakerApps: [],
      blogPosts: [],
      isInitialized: false,

      // Estado Inicial de Sesión y GAS (en memoria)
      authSession: null,
      isAuthenticated: false,
      clientsLite: [],
      isLoadingClientsLite: false,
      isLoadingCodeFakerApps: false,
      codeFakerLastSyncedAt: null,
      codeFakerSyncError: null,
      isLoadingBlogPosts: false,
      blogLastSyncedAt: null,
      blogSyncError: null,
      shards: [],
      autoCreateConfigured: false,
      autoCreateYearShard: true,
      availableFinanceYears: [currentYearDefault],
      selectedFinanceYear: currentYearDefault,
      syncStatus: 'idle',
      lastSyncedAt: null,
      syncError: null,

      // ------------------------------------------------------------------
      // AUTENTICACIÓN Y SINCRONIZACIÓN CON GOOGLE APPS SCRIPT
      // ------------------------------------------------------------------
      loginWithToken: async (rawToken: string) => {
        const cleaned = rawToken.trim();
        if (!cleaned) {
          throw new Error('Ingresa un token de acceso válido.');
        }

        // Verificar credencial contra Google Apps Script (AUTH_VERIFY)
        const verification = await gasClient.verifyToken(cleaned);

        // Guardar token únicamente en memoria JS (nunca en localStorage)
        setSessionToken(cleaned);
        try {
          localStorage.removeItem('cfbnd_token');
        } catch {
          // Ignorar
        }

        set({
          authSession: verification.session,
          isAuthenticated: true,
          syncError: null,
        });

        // Hidratar primero desde caché IndexedDB si existe para percepción instantánea
        const cachedMasters = await loadMastersCache();
        if (cachedMasters) {
          set((state) => applyMastersBundleToState(state, cachedMasters));
        }

        // Sincronizar en segundo plano con Google Sheets
        get().syncMastersFromGas(false).catch(() => {
          // El error ya queda registrado en syncError
        });

        return verification.session;
      },

      logout: () => {
        clearSessionToken();
        clearApiCache();
        try {
          localStorage.removeItem('cfbnd_token');
        } catch {
          // Ignorar
        }
        set({
          authSession: null,
          isAuthenticated: false,
          clientsLite: [],
          syncStatus: 'idle',
          syncError: null,
        });
      },

      loadClientsLite: async (forceRefresh = false) => {
        if (!get().isAuthenticated) return get().clientsLite;
        if (!forceRefresh && get().clientsLite.length > 0) {
          return get().clientsLite;
        }
        set({ isLoadingClientsLite: true });
        try {
          if (!forceRefresh) {
            const cached = await loadClientsLiteCache();
            if (cached && cached.length > 0) {
              set({ clientsLite: cached });
            }
          }
          const fresh = await gasClient.clientsLite(forceRefresh);
          await saveClientsLiteCache(fresh);
          set({ clientsLite: fresh, isLoadingClientsLite: false });
          return fresh;
        } catch (err) {
          set({ isLoadingClientsLite: false });
          throw err;
        }
      },

      syncMastersFromGas: async (forceRefresh = false) => {
        if (!get().isAuthenticated) return null;
        set({ syncStatus: 'syncing', syncError: null });
        try {
          const [bundle, shardsRes] = await Promise.all([
            gasClient.mastersGet(forceRefresh),
            gasClient.shardsList().catch(() => null),
          ]);

          await saveMastersCache(bundle);

          set((state) => ({
            ...applyMastersBundleToState(state, bundle),
            autoCreateConfigured: shardsRes ? shardsRes.autoCreateConfigured : state.autoCreateConfigured,
            syncStatus: 'synced',
            syncError: null,
          }));
          return bundle;
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Error sincronizando maestros con Google Sheets.';
          set({ syncStatus: 'error', syncError: message });
          throw err;
        }
      },

      refreshShards: async () => {
        const res = await gasClient.shardsList();
        const years = res.shards
          .filter((s) => s.domain === 'FINANCE' && s.year)
          .map((s) => s.year as number)
          .sort((a, b) => b - a);

        set((state) => ({
          shards: res.shards,
          autoCreateConfigured: res.autoCreateConfigured,
          availableFinanceYears: years.length > 0 ? years : state.availableFinanceYears,
        }));
        return res.shards;
      },

      saveMasterCollectionToGas: async (collection, items) => {
        if (!get().isAuthenticated) return;
        set({ syncStatus: 'syncing', syncError: null });
        try {
          const res = await gasClient.masterBulkUpsert(collection, items);
          set((state) => {
            const patch: Partial<AppState> = {
              syncStatus: 'synced',
              lastSyncedAt: new Date().toISOString(),
            };
            if (collection === 'catalogServices') patch.catalogServices = res.items as unknown as CatalogService[];
            if (collection === 'advisors') patch.advisors = res.items as unknown as Advisor[];
            if (collection === 'entities') patch.entities = res.items as unknown as Entity[];
            if (collection === 'accounts') patch.accounts = res.items as unknown as Account[];
            if (collection === 'categories') patch.categories = res.items as unknown as Category[];
            if (collection === 'cotizadorProfiles') patch.cotizadorProfiles = res.items as unknown as any[];
            if (collection === 'brandingElements') patch.brandingElements = res.items as unknown as BrandingElement[];
            return { ...state, ...patch };
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : 'No se pudo guardar en Google Sheets.';
          set({ syncStatus: 'error', syncError: message });
          throw err;
        }
      },

      updateGlobalConfigInGas: async (entries) => {
        if (!get().isAuthenticated) return;
        const updated = await gasClient.globalConfigUpdate(entries);
        set((state) => ({
          config: {
            ...state.config,
            financials: {
              ...state.config.financials,
              ...(updated.financials || {}),
            },
          },
          autoCreateYearShard: updated.autoCreateYearShard !== false,
          clientStatuses:
            Array.isArray(updated.clientStatuses) && updated.clientStatuses.length > 0
              ? sanitizeClientStatuses(updated.clientStatuses)
              : state.clientStatuses,
          entityTypes:
            Array.isArray(updated.entityTypes) && updated.entityTypes.length > 0
              ? sanitizeEntityTypes(updated.entityTypes)
              : state.entityTypes,
          lastSyncedAt: new Date().toISOString(),
        }));
      },

      setSelectedFinanceYear: (year) => set({ selectedFinanceYear: year }),

      // ------------------------------------------------------------------
      // MÉTODOS CRUD LOCALES (compatibles con todas las vistas)
      // ------------------------------------------------------------------
      addClient: (client) => set((state) => ({ clients: [client, ...state.clients] })),
      updateClient: (updatedClient) =>
        set((state) => ({
          clients: state.clients.map((c) => (c.id === updatedClient.id ? updatedClient : c)),
        })),
      removeClient: (id) =>
        set((state) => ({
          clients: state.clients.filter((c) => c.id !== id),
        })),
      setClients: (clients) => set({ clients }),

      addAdvisor: (advisor) => set((state) => ({ advisors: [...state.advisors, advisor] })),
      updateAdvisor: (updatedAdvisor) =>
        set((state) => ({
          advisors: state.advisors.map((a) => (a.id === updatedAdvisor.id ? updatedAdvisor : a)),
        })),
      removeAdvisor: (id) =>
        set((state) => ({
          advisors: state.advisors.filter((a) => a.id !== id),
        })),
      setAdvisors: (advisors) => set({ advisors }),

      addEntity: (entity) => set((state) => ({ entities: [...state.entities, entity] })),
      updateEntity: (updatedEntity) =>
        set((state) => ({
          entities: state.entities.map((e) => (e.id === updatedEntity.id ? updatedEntity : e)),
        })),
      removeEntity: (id) =>
        set((state) => ({
          entities: state.entities.filter((e) => e.id !== id),
        })),
      setEntities: (entities) => set({ entities }),

      setEntityTypes: (entityTypes) => set({ entityTypes: sanitizeEntityTypes(entityTypes) }),
      saveEntityTypesToGas: async (entityTypes) => {
        const cleaned = sanitizeEntityTypes(entityTypes);
        const previous = get().entityTypes;
        set({ entityTypes: cleaned });
        if (!get().isAuthenticated) return;
        try {
          await get().updateGlobalConfigInGas({ entityTypes: cleaned });
        } catch (err) {
          set({ entityTypes: previous });
          throw err;
        }
      },

      setClientStatuses: (clientStatuses) => set({ clientStatuses: sanitizeClientStatuses(clientStatuses) }),
      saveClientStatusesToGas: async (clientStatuses) => {
        const cleaned = sanitizeClientStatuses(clientStatuses);
        const previous = get().clientStatuses;
        set({ clientStatuses: cleaned });
        if (!get().isAuthenticated) return;
        try {
          await get().updateGlobalConfigInGas({ clientStatuses: cleaned });
        } catch (err) {
          set({ clientStatuses: previous });
          throw err;
        }
      },

      setCatalogServices: (services) => set({ catalogServices: services }),

      addTransaction: (transaction) => set((state) => ({ transactions: [...state.transactions, transaction] })),
      updateTransaction: (updatedTransaction) =>
        set((state) => ({
          transactions: state.transactions.map((t) => (t.id === updatedTransaction.id ? updatedTransaction : t)),
        })),
      removeTransaction: (id) =>
        set((state) => ({
          transactions: state.transactions.filter((t) => t.id !== id),
        })),
      setTransactions: (transactions) => set({ transactions }),

      addAccount: (account) => set((state) => ({ accounts: [...state.accounts, account] })),
      updateAccount: (updatedAccount) =>
        set((state) => ({
          accounts: state.accounts.map((a) => (a.id === updatedAccount.id ? updatedAccount : a)),
        })),
      removeAccount: (id) =>
        set((state) => ({
          accounts: state.accounts.filter((a) => a.id !== id),
        })),
      setAccounts: (accounts) => set({ accounts }),

      addCategory: (category) => set((state) => ({ categories: [...state.categories, category] })),
      updateCategory: (updatedCategory) =>
        set((state) => ({
          categories: state.categories.map((c) => (c.id === updatedCategory.id ? updatedCategory : c)),
        })),
      removeCategory: (id) =>
        set((state) => ({
          categories: state.categories.filter((c) => c.id !== id),
        })),
      setCategories: (categories) => set({ categories }),

      addInvoice: (invoice) => set((state) => ({ invoices: [...state.invoices, invoice] })),
      updateInvoice: (updatedInvoice) =>
        set((state) => ({
          invoices: state.invoices.map((i) => (i.id === updatedInvoice.id ? updatedInvoice : i)),
        })),
      removeInvoice: (id) =>
        set((state) => ({
          invoices: state.invoices.filter((i) => i.id !== id),
        })),
      setInvoices: (invoices) => set({ invoices }),

      setBrandingElements: (elements) => set({ brandingElements: elements }),
      updateBrandingElement: (id, data) =>
        set((state) => ({
          brandingElements: state.brandingElements.map((el) => (el.id === id ? { ...el, data } : el)),
        })),
      setMoodboardProposals: (proposals) => set({ moodboardProposals: proposals }),
      setActiveProposalId: (id) => set({ activeProposalId: id }),

      saveMoodboardProposalToGas: async (proposal) => {
        const previous = get().moodboardProposals;
        const exists = previous.some((p) => p.id === proposal.id);
        const nextList = exists
          ? previous.map((p) => (p.id === proposal.id ? proposal : p))
          : [proposal, ...previous];

        set({ moodboardProposals: nextList, activeProposalId: proposal.id });

        if (!get().isAuthenticated) return;

        const payload = {
          id: proposal.id,
          name: proposal.name,
          type: 'proposal',
          data: {
            updatedAt: proposal.updatedAt,
            elements: proposal.elements,
            config: proposal.config,
            pilaTheme: proposal.pilaTheme,
          },
        };

        // Validar límite seguro de celda en Google Sheets (~48,000 caracteres)
        const jsonLen = JSON.stringify(payload.data).length;
        if (jsonLen > 48000) {
          throw new Error(
            'La propuesta supera el límite por celda de Google Sheets (48 KB) por el peso de las imágenes locales. Usa URLs externas o imágenes más livianas.'
          );
        }

        try {
          await gasClient.masterUpsert('brandingElements', payload);
          set({ lastSyncedAt: new Date().toISOString() });
        } catch (err) {
          set({ moodboardProposals: previous });
          throw err;
        }
      },

      deleteMoodboardProposalFromGas: async (id) => {
        const previous = get().moodboardProposals;
        const nextList = previous.filter((p) => p.id !== id);
        set((state) => ({
          moodboardProposals: nextList,
          activeProposalId: state.activeProposalId === id ? (nextList[0]?.id ?? null) : state.activeProposalId,
        }));

        if (!get().isAuthenticated) return;

        try {
          await gasClient.masterDelete('brandingElements', id);
          set({ lastSyncedAt: new Date().toISOString() });
        } catch (err) {
          set({ moodboardProposals: previous });
          throw err;
        }
      },

      setConfig: (value) =>
        set((state) => ({
          config: typeof value === 'function' ? value(state.config) : value,
        })),

      setCotizadorProfiles: (value) =>
        set((state) => ({
          cotizadorProfiles: typeof value === 'function' ? value(state.cotizadorProfiles) : value,
        })),

      // ------------------------------------------------------------------
      // APPS CODEFAKER (Persistencia dual: copia local + pestaña CodeFakerApps)
      // ------------------------------------------------------------------
      setCodeFakerApps: (apps) => set({ codeFakerApps: apps }),

      syncCodeFakerAppsFromGas: async (forceRefresh = false) => {
        if (!get().isAuthenticated) return get().codeFakerApps;
        const seqAtStart = codeFakerMutationSeq;
        set({ isLoadingCodeFakerApps: true, codeFakerSyncError: null });
        try {
          const res = await gasClient.codeFakerAppsList(forceRefresh);
          const apps = Array.isArray(res.apps) ? res.apps : [];
          // Ignorar respuestas de lecturas que quedaron obsoletas por una mutación posterior
          if (seqAtStart !== codeFakerMutationSeq) {
            set({ isLoadingCodeFakerApps: false });
            return get().codeFakerApps;
          }
          set({
            codeFakerApps: apps,
            isLoadingCodeFakerApps: false,
            codeFakerLastSyncedAt: res.syncedAt || new Date().toISOString(),
            codeFakerSyncError: null,
          });
          return apps;
        } catch (err) {
          const message =
            err instanceof Error ? err.message : 'No se pudo sincronizar Apps CodeFaker con Google Sheets.';
          set({ isLoadingCodeFakerApps: false, codeFakerSyncError: message });
          throw err;
        }
      },

      upsertCodeFakerApp: async (input) => {
        codeFakerMutationSeq += 1;
        const previousApps = get().codeFakerApps;
        const now = new Date().toISOString();
        const existing = input.id ? previousApps.find((a) => a.id === input.id) : undefined;
        const optimisticId =
          input.id ||
          (typeof crypto !== 'undefined' && crypto.randomUUID
            ? `cfapp_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`
            : `cfapp_${Date.now().toString(36)}`);

        const optimisticApp: CodeFakerApp = {
          id: optimisticId,
          url: input.url || existing?.url || '',
          domain: input.domain || existing?.domain || '',
          ogTitle: input.ogTitle || existing?.ogTitle || '',
          ogDescription: input.ogDescription ?? existing?.ogDescription ?? '',
          ogImage: input.ogImage ?? existing?.ogImage ?? '',
          ogFavicon: input.ogFavicon ?? existing?.ogFavicon ?? '',
          clientOrProject: input.clientOrProject ?? existing?.clientOrProject ?? '',
          tags: Array.isArray(input.tags) ? input.tags : existing?.tags || [],
          notes: input.notes ?? existing?.notes ?? '',
          createdAt: existing?.createdAt || input.createdAt || now,
          updatedAt: now,
        };

        // Actualización optimista inmediata en interfaz y respaldo local
        const nextLocal = existing
          ? previousApps.map((a) => (a.id === optimisticApp.id ? optimisticApp : a))
          : [optimisticApp, ...previousApps];

        set({ codeFakerApps: nextLocal, codeFakerSyncError: null });

        if (!get().isAuthenticated) {
          return optimisticApp;
        }

        try {
          const res = await gasClient.codeFakerAppUpsert(optimisticApp);
          const canonical = res.app || optimisticApp;
          set((state) => {
            const existsInState = state.codeFakerApps.some(
              (a) => a.id === optimisticApp.id || a.id === canonical.id
            );
            const merged = existsInState
              ? state.codeFakerApps.map((a) =>
                  a.id === optimisticApp.id || a.id === canonical.id ? canonical : a
                )
              : [canonical, ...state.codeFakerApps];
            return {
              codeFakerApps: merged,
              codeFakerLastSyncedAt: new Date().toISOString(),
              codeFakerSyncError: null,
            };
          });
          return canonical;
        } catch (err) {
          // Rollback exacto ante fallo de red o permisos
          const message = err instanceof Error ? err.message : 'Error guardando la aplicación en Google Sheets.';
          set({ codeFakerApps: previousApps, codeFakerSyncError: message });
          throw err;
        }
      },

      deleteCodeFakerApp: async (id) => {
        codeFakerMutationSeq += 1;
        const previousApps = get().codeFakerApps;
        set({
          codeFakerApps: previousApps.filter((a) => a.id !== id),
          codeFakerSyncError: null,
        });

        if (!get().isAuthenticated) return;

        try {
          await gasClient.codeFakerAppDelete(id);
          set({
            codeFakerLastSyncedAt: new Date().toISOString(),
            codeFakerSyncError: null,
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Error eliminando la aplicación en Google Sheets.';
          set({ codeFakerApps: previousApps, codeFakerSyncError: message });
          throw err;
        }
      },

      bulkImportCodeFakerApps: async (apps) => {
        if (!get().isAuthenticated) {
          throw new Error('Se requiere una sesión activa para importar a Google Sheets.');
        }
        codeFakerMutationSeq += 1;
        set({ isLoadingCodeFakerApps: true, codeFakerSyncError: null });
        try {
          const summary = await gasClient.codeFakerAppsBulkUpsert(apps);
          await get().syncCodeFakerAppsFromGas(true);
          return summary;
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Error al importar el archivo JSON.';
          set({ isLoadingCodeFakerApps: false, codeFakerSyncError: message });
          throw err;
        }
      },

      // ------------------------------------------------------------------
      // BLOG / NOVEDADES (Google Sheets BlogPosts + caché local)
      // ------------------------------------------------------------------
      setBlogPosts: (posts) => set({ blogPosts: posts }),

      syncBlogPostsFromGas: async () => {
        if (!get().isAuthenticated) {
          return get().blogPosts;
        }
        const seqAtStart = blogMutationSeq;
        set({ isLoadingBlogPosts: true, blogSyncError: null });
        try {
          const res = await gasClient.blogAdminList(true);
          const previousById = new Map(get().blogPosts.map((p) => [p.id, p]));
          const remotePosts = (Array.isArray(res.posts) ? res.posts : []).map((post) => {
            if (!post.contentMd) {
              const prev = previousById.get(post.id);
              if (prev && prev.contentMd && prev.updatedAt === post.updatedAt) {
                return { ...post, contentMd: prev.contentMd };
              }
            }
            return post;
          });
          if (blogMutationSeq !== seqAtStart) {
            set({ isLoadingBlogPosts: false });
            return get().blogPosts;
          }
          set({
            blogPosts: remotePosts,
            isLoadingBlogPosts: false,
            blogLastSyncedAt: res.syncedAt || new Date().toISOString(),
            blogSyncError: null,
          });
          return remotePosts;
        } catch (err) {
          const message = err instanceof Error ? err.message : 'No se pudo cargar el blog desde Google Sheets.';
          set({ isLoadingBlogPosts: false, blogSyncError: message });
          throw err;
        }
      },

      upsertBlogPost: async (input) => {
        blogMutationSeq += 1;
        const now = new Date().toISOString();
        const previousPosts = get().blogPosts;
        const existing = input.id ? previousPosts.find((p) => p.id === input.id) : undefined;
        const nextStatus = input.status || existing?.status || 'DRAFT';
        const optimisticPost: BlogPost = {
          id: input.id || existing?.id || `post_${Date.now()}`,
          slug: (input.slug || existing?.slug || '').trim(),
          title: (input.title ?? existing?.title ?? 'Sin título').trim(),
          excerpt: (input.excerpt ?? existing?.excerpt ?? '').trim(),
          category: (input.category ?? existing?.category ?? 'Normativa').trim() || 'Normativa',
          tags: Array.isArray(input.tags) ? input.tags : (existing?.tags || []),
          coverUrl: input.coverUrl ?? existing?.coverUrl ?? '',
          contentMd: input.contentMd ?? existing?.contentMd ?? '',
          status: nextStatus,
          featured: input.featured ?? existing?.featured ?? false,
          author: (input.author ?? existing?.author ?? 'Equipo CFBra!nd').trim() || 'Equipo CFBra!nd',
          readTimeMinutes: input.readTimeMinutes ?? existing?.readTimeMinutes ?? 1,
          publishedAt:
            input.publishedAt ||
            existing?.publishedAt ||
            (nextStatus === 'PUBLISHED' ? now : ''),
          createdAt: existing?.createdAt || input.createdAt || now,
          updatedAt: now,
        };

        const nextOptimistic = existing
          ? previousPosts.map((p) => (p.id === existing.id ? optimisticPost : p))
          : [optimisticPost, ...previousPosts];
        set({ blogPosts: nextOptimistic, blogSyncError: null });

        if (!get().isAuthenticated) {
          return optimisticPost;
        }

        try {
          const res = await gasClient.blogUpsert(optimisticPost);
          const canonical = res.post || optimisticPost;
          set((state) => {
            const exists = state.blogPosts.some(
              (p) => p.id === optimisticPost.id || p.id === canonical.id
            );
            const merged = exists
              ? state.blogPosts.map((p) =>
                  p.id === optimisticPost.id || p.id === canonical.id ? canonical : p
                )
              : [canonical, ...state.blogPosts];
            return {
              blogPosts: merged,
              blogLastSyncedAt: new Date().toISOString(),
              blogSyncError: null,
            };
          });
          return canonical;
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Error guardando la publicación en Google Sheets.';
          set({ blogPosts: previousPosts, blogSyncError: message });
          throw err;
        }
      },

      deleteBlogPost: async (id) => {
        blogMutationSeq += 1;
        const previousPosts = get().blogPosts;
        set({
          blogPosts: previousPosts.filter((p) => p.id !== id),
          blogSyncError: null,
        });

        if (!get().isAuthenticated) return;

        try {
          await gasClient.blogDelete(id);
          set({
            blogLastSyncedAt: new Date().toISOString(),
            blogSyncError: null,
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Error eliminando la publicación en Google Sheets.';
          set({ blogPosts: previousPosts, blogSyncError: message });
          throw err;
        }
      },

      initStore: async () => {
        const state = get();
        let needsUpdate = false;

        // Limpiar cualquier token legado que hubiera quedado en localStorage
        try {
          localStorage.removeItem('cfbnd_token');
        } catch {
          // Ignorar
        }

        const healedClients = state.clients.map((client) => {
          if (!client.id || String(client.id) === 'undefined') {
            needsUpdate = true;
            return { ...client, id: crypto.randomUUID() };
          }
          return client;
        });

        if (needsUpdate) {
          set({ clients: healedClients });
        }

        registerUnauthorizedHandler(() => {
          useAppStore.getState().logout();
        });

        set({ isInitialized: true });
      },
    }),
    {
      name: 'cfbnd-storage-v2',
      storage: createJSONStorage(() => localStorage),
      version: 2,
      // Nunca persistir tokens ni sesión autenticada en localStorage
      partialize: (state) => ({
        clients: state.clients,
        advisors: state.advisors,
        entities: state.entities,
        entityTypes: state.entityTypes,
        clientStatuses: state.clientStatuses,
        transactions: state.transactions,
        accounts: state.accounts,
        categories: state.categories,
        invoices: state.invoices,
        brandingElements: state.brandingElements,
        moodboardProposals: state.moodboardProposals,
        activeProposalId: state.activeProposalId,
        config: state.config,
        catalogServices: state.catalogServices,
        cotizadorProfiles: state.cotizadorProfiles,
        codeFakerApps: state.codeFakerApps,
        blogPosts: state.blogPosts,
      }),
      onRehydrateStorage: () => (state) => {
        if (state) {
          state.isInitialized = true;
        }
      },
    }
  )
);