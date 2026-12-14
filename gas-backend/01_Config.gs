/**
 * ============================================================================
 * 01_Config.gs — Configuración central, esquemas de hojas y overrides manuales
 * ============================================================================
 *
 * INSTRUCCIONES:
 * 1. Pega aquí los 3 IDs de Google Drive (o configúralos en:
 *    Configuración del proyecto -> Propiedades del script en Apps Script).
 *    Las Propiedades del script tienen prioridad sobre estas constantes.
 * 2. Nunca guardes contraseñas ni tokens en texto plano en este archivo.
 */

const CONFIG = {
  API_VERSION: '1.0.0',
  TIMEZONE: 'America/Bogota',

  // --- IDs de Google Drive (Fallback si no están en ScriptProperties) ---
  // Reemplaza los placeholders con los IDs reales de tus archivos/carpeta:
  MASTER_SPREADSHEET_ID: 'PEGAR_ID_DE_CFBND_MASTER_CONFIG',
  TEMPLATE_FINANCE_ID: 'PEGAR_ID_DE_TEMPLATE_FINANCE',
  FINANCE_FOLDER_ID: 'PEGAR_ID_DE_CARPETA_FINANZAS',

  // --- Overrides manuales de shards en código (opcional) ---
  // Si prefieres registrar un año manualmente directamente en el código sin
  // entrar a la hoja Registry_Shards, agrégalo aquí:
  // Ejemplo:
  // FINANCE_2027: { domain: 'FINANCE', year: 2027, spreadsheetId: '1abc...', status: 'ACTIVE', origin: 'MANUAL_CODE' }
  MANUAL_SHARD_OVERRIDES: {
    // FINANCE_2027: { domain: 'FINANCE', year: 2027, spreadsheetId: '', status: 'ACTIVE', origin: 'MANUAL_CODE' }
  },

  // --- Parámetros operativos y de caché ---
  CACHE_TTL_MASTERS: 600,       // 10 minutos
  CACHE_TTL_CODEFAKER: 300,     // 5 minutos
  CACHE_TTL_BLOG: 300,          // 5 minutos
  CACHE_TTL_CLIENTS_LITE: 300,  // 5 minutos
  CACHE_TTL_ROW_INDEX: 300,     // 5 minutos
  CACHE_TTL_TOKEN: 180,         // 3 minutos
  DEFAULT_PAGE_SIZE: 50,
  MAX_PAGE_SIZE: 500,
  LOCK_TIMEOUT_MS: 15000,
  MIN_YEAR: 2020,
  MAX_YEAR: 2100
};

/**
 * Nombres exactos de pestañas por dominio.
 */
const TABS = {
  // CFBND_MASTER_CONFIG
  REGISTRY_SHARDS: 'Registry_Shards',
  USERS_TOKENS: 'Users_Tokens',
  CATALOG_SERVICES: 'CatalogServices',
  ADVISORS: 'Advisors',
  ENTITIES: 'Entities',
  ACCOUNTS: 'Accounts',
  CATEGORIES: 'Categories',
  GLOBAL_CONFIG: 'GlobalConfig',
  COTIZADOR_PROFILES: 'CotizadorProfiles',
  BRANDING_META: 'BrandingMeta',
  CODEFAKER_APPS: 'CodeFakerApps',
  BLOG_POSTS: 'BlogPosts',

  // CFBND_CRM_DB
  CLIENTS: 'Clients',
  CLIENT_BENEFICIARIES: 'Client_Beneficiaries',
  CLIENT_CREDENTIALS: 'Client_Credentials',

  // CFBND_FINANCE_YYYY & TEMPLATE_FINANCE
  TRANSACTIONS: 'Transactions',
  INVOICES: 'Invoices',
  MONTHLY_ROLLUPS: 'Monthly_Rollups'
};

/**
 * Esquemas exactos (orden de columnas) de todas las pestañas.
 * Coinciden 1:1 con los archivos ya creados por el usuario.
 */
const SCHEMAS = {
  // --- MASTER ---
  Registry_Shards: [
    'shardKey', 'domain', 'year', 'spreadsheetId', 'spreadsheetUrl',
    'status', 'origin', 'txCount', 'rowCount', 'openingBalancesJson',
    'createdAt', 'updatedAt'
  ],
  Users_Tokens: [
    'tokenId', 'label', 'role', 'tokenHash', 'active',
    'expiresAt', 'lastUsedAt', 'createdAt'
  ],
  CatalogServices: [
    'id', 'name', 'category', 'basePrice', 'type',
    'isTaxable', 'displayInQuoter', 'updatedAt', 'deletedAt'
  ],
  Advisors: [
    'id', 'name', 'defaultCommissionType', 'defaultCommissionValue',
    'serviceCommissionsJson', 'phone', 'email', 'paymentDetails',
    'updatedAt', 'deletedAt'
  ],
  Entities: [
    'id', 'name', 'type', 'code', 'linksJson', 'contactsJson',
    'updatedAt', 'deletedAt'
  ],
  Accounts: [
    'id', 'name', 'type', 'initialBalance', 'balance', 'currency',
    'isLiquidCash', 'updatedAt', 'deletedAt'
  ],
  Categories: [
    'id', 'name', 'type', 'parentId', 'color', 'cashflowImpact',
    'categoryNature', 'updatedAt', 'deletedAt'
  ],
  GlobalConfig: [
    'key', 'valueJson', 'updatedAt'
  ],
  CotizadorProfiles: [
    'id', 'name', 'dataJson', 'updatedAt', 'deletedAt'
  ],
  BrandingMeta: [
    'id', 'name', 'type', 'dataJson', 'updatedAt', 'deletedAt'
  ],
  CodeFakerApps: [
    'id', 'url', 'domain', 'ogTitle', 'ogDescription', 'ogImage',
    'ogFavicon', 'clientOrProject', 'tagsJson', 'notes',
    'createdAt', 'updatedAt', 'deletedAt'
  ],
  BlogPosts: [
    'id', 'slug', 'title', 'excerpt', 'category', 'tagsJson',
    'coverUrl', 'contentMd', 'status', 'featured', 'author',
    'readTimeMinutes', 'publishedAt', 'createdAt', 'updatedAt', 'deletedAt'
  ],

  // --- CRM ---
  Clients: [
    'id', 'documentType', 'documentId', 'fullName', 'serviceStatus',
    'assignedAdvisor', 'entryDate', 'entryYear', 'entryMonth', 'email',
    'whatsapp', 'address', 'phone', 'legalRepName', 'legalRepId',
    'referredBy', 'contractedServicesJson', 'adminCost',
    'referralCommissionAmount', 'discountPercentage',
    'advisorCommissionPercentage', 'advisorCommissionAmount', 'notes',
    'proofsLink', 'documentImageUrl', 'ltv', 'balance', 'searchKey',
    'updatedAt', 'deletedAt'
  ],
  Client_Beneficiaries: [
    'id', 'clientId', 'name', 'documentId', 'documentImageUrl', 'updatedAt'
  ],
  Client_Credentials: [
    'id', 'clientId', 'entityId', 'entityType', 'entityName',
    'username', 'passwordEncrypted', 'registeredEmail', 'notes', 'updatedAt'
  ],

  // --- FINANCE (anual) ---
  Transactions: [
    'id', 'date', 'isoDate', 'year', 'month', 'type', 'amount',
    'description', 'categoryId', 'sourceAccountId', 'destinationAccountId',
    'clientId', 'documentId', 'searchKey', 'createdAt', 'updatedAt', 'deletedAt'
  ],
  Invoices: [
    'id', 'clientId', 'payerName', 'payerType', 'source',
    'date', 'dueDate', 'year', 'month', 'totalAmount',
    'status', 'notes', 'itemsJson', 'paymentTxId', 'createdAt', 'updatedAt', 'deletedAt'
  ],
  Monthly_Rollups: [
    'monthKey', 'year', 'month', 'totalIncome', 'totalExpense', 'netProfit',
    'txCount', 'accountDeltasJson', 'categoryTotalsJson', 'updatedAt'
  ]
};

/**
 * Lee una propiedad de configuración dando prioridad a ScriptProperties.
 */
function getConfigValue_(key) {
  const props = PropertiesService.getScriptProperties();
  const fromProp = props.getProperty(key);
  if (fromProp && String(fromProp).trim() !== '') {
    return String(fromProp).trim();
  }
  const fallback = CONFIG[key];
  if (!fallback || String(fallback).indexOf('PEGAR_ID_') === 0) {
    return '';
  }
  return String(fallback).trim();
}
