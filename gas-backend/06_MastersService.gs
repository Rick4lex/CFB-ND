/**
 * ============================================================================
 * 06_MastersService.gs — Datos maestros centralizados (CFBND_MASTER_CONFIG)
 * ============================================================================
 */

const MASTERS_CACHE_KEY_ = 'cfbnd_masters_bundle_v1';

function invalidateMastersCache_() {
  CacheService.getScriptCache().remove(MASTERS_CACHE_KEY_);
}

/**
 * Serializadores / Deserializadores exactos para coincidir con lib/types.ts
 */
function deserializeAdvisor_(row) {
  const commissionType = asString_(row.defaultCommissionType) === 'fixed' ? 'fixed' : 'percentage';
  const commissionValue = asNumber_(row.defaultCommissionValue, 10);
  return {
    id: asString_(row.id),
    name: asString_(row.name),
    defaultCommissionBase: {
      commissionType: commissionType,
      commissionValue: commissionValue
    },
    serviceCommissions: safeJsonParse_(row.serviceCommissionsJson, []),
    // Campos espejo para compatibilidad con vistas legadas
    commissionType: commissionType,
    commissionValue: commissionValue,
    phone: cleanLegacyValue_(row.phone),
    email: cleanLegacyValue_(row.email),
    paymentDetails: cleanLegacyValue_(row.paymentDetails)
  };
}

function serializeAdvisor_(item) {
  const base = item.defaultCommissionBase || {
    commissionType: item.commissionType || 'percentage',
    commissionValue: item.commissionValue !== undefined ? item.commissionValue : 10
  };
  return {
    id: asString_(item.id) || 'adv_' + Utilities.getUuid().slice(0, 8),
    name: asString_(item.name),
    defaultCommissionType: base.commissionType === 'fixed' ? 'fixed' : 'percentage',
    defaultCommissionValue: asNumber_(base.commissionValue, 0),
    serviceCommissionsJson: JSON.stringify(Array.isArray(item.serviceCommissions) ? item.serviceCommissions : []),
    phone: asString_(item.phone),
    email: asString_(item.email),
    paymentDetails: asString_(item.paymentDetails),
    updatedAt: nowIso_(),
    deletedAt: ''
  };
}

function deserializeEntity_(row) {
  return {
    id: asString_(row.id),
    name: asString_(row.name),
    type: asString_(row.type) || 'OTRO',
    code: asString_(row.code),
    links: safeJsonParse_(row.linksJson, []),
    contacts: safeJsonParse_(row.contactsJson, [])
  };
}

function serializeEntity_(item) {
  return {
    id: asString_(item.id) || 'ent_' + Utilities.getUuid().slice(0, 8),
    name: asString_(item.name),
    type: asString_(item.type) || 'OTRO',
    code: asString_(item.code),
    linksJson: JSON.stringify(Array.isArray(item.links) ? item.links : []),
    contactsJson: JSON.stringify(Array.isArray(item.contacts) ? item.contacts : []),
    updatedAt: nowIso_(),
    deletedAt: ''
  };
}

function deserializeCatalogService_(row) {
  return {
    id: asString_(row.id),
    name: asString_(row.name),
    category: asString_(row.category) || 'General',
    basePrice: asNumber_(row.basePrice, 0),
    type: asString_(row.type) === 'CORE_SYSTEM' ? 'CORE_SYSTEM' : 'EXTRA_SERVICE',
    isTaxable: asBool_(row.isTaxable, false),
    displayInQuoter: asBool_(row.displayInQuoter, true)
  };
}

function serializeCatalogService_(item) {
  return {
    id: asString_(item.id) || 'srv_' + Utilities.getUuid().slice(0, 8),
    name: asString_(item.name),
    category: asString_(item.category) || 'General',
    basePrice: asNumber_(item.basePrice, 0),
    type: item.type === 'CORE_SYSTEM' ? 'CORE_SYSTEM' : 'EXTRA_SERVICE',
    isTaxable: asBool_(item.isTaxable, false),
    displayInQuoter: asBool_(item.displayInQuoter, true),
    updatedAt: nowIso_(),
    deletedAt: ''
  };
}

function deserializeAccount_(row) {
  return {
    id: asString_(row.id),
    name: asString_(row.name),
    type: asString_(row.type) || 'ASSET',
    initialBalance: asNumber_(row.initialBalance, 0),
    balance: asNumber_(row.balance, 0),
    currency: asString_(row.currency) || 'COP',
    isLiquidCash: asBool_(row.isLiquidCash, true)
  };
}

function serializeAccount_(item) {
  return {
    id: asString_(item.id) || 'acc_' + Utilities.getUuid().slice(0, 8),
    name: asString_(item.name),
    type: asString_(item.type) || 'ASSET',
    initialBalance: asNumber_(item.initialBalance !== undefined ? item.initialBalance : item.balance, 0),
    balance: asNumber_(item.balance, 0),
    currency: asString_(item.currency) || 'COP',
    isLiquidCash: asBool_(item.isLiquidCash, true),
    updatedAt: nowIso_(),
    deletedAt: ''
  };
}

function deserializeCategory_(row) {
  return {
    id: asString_(row.id),
    name: asString_(row.name),
    type: asString_(row.type) === 'INCOME' ? 'INCOME' : 'EXPENSE',
    parentId: asString_(row.parentId) || undefined,
    color: asString_(row.color) || '#64748b',
    cashflowImpact: asString_(row.cashflowImpact) || (asString_(row.type) === 'INCOME' ? 'positive' : 'negative'),
    categoryNature: asString_(row.categoryNature) || 'operative_expense'
  };
}

function serializeCategory_(item) {
  return {
    id: asString_(item.id) || 'cat_' + Utilities.getUuid().slice(0, 8),
    name: asString_(item.name),
    type: item.type === 'INCOME' ? 'INCOME' : 'EXPENSE',
    parentId: asString_(item.parentId),
    color: asString_(item.color) || '#64748b',
    cashflowImpact: asString_(item.cashflowImpact) || (item.type === 'INCOME' ? 'positive' : 'negative'),
    categoryNature: asString_(item.categoryNature) || 'operative_expense',
    updatedAt: nowIso_(),
    deletedAt: ''
  };
}

function deserializeCotizadorProfile_(row) {
  return {
    id: asString_(row.id),
    name: asString_(row.name),
    data: safeJsonParse_(row.dataJson, {})
  };
}

function serializeCotizadorProfile_(item) {
  return {
    id: asString_(item.id) || 'cot_' + Utilities.getUuid().slice(0, 8),
    name: asString_(item.name),
    dataJson: JSON.stringify(item.data || {}),
    updatedAt: nowIso_(),
    deletedAt: ''
  };
}

function deserializeBrandingMeta_(row) {
  return {
    id: asString_(row.id),
    name: asString_(row.name),
    type: asString_(row.type),
    data: safeJsonParse_(row.dataJson, {})
  };
}

function serializeBrandingMeta_(item) {
  return {
    id: asString_(item.id) || 'brd_' + Utilities.getUuid().slice(0, 8),
    name: asString_(item.name),
    type: asString_(item.type),
    dataJson: JSON.stringify(item.data || {}),
    updatedAt: nowIso_(),
    deletedAt: ''
  };
}

const MASTER_COLLECTION_MAP_ = {
  advisors: { tab: TABS.ADVISORS, deserialize: deserializeAdvisor_, serialize: serializeAdvisor_ },
  entities: { tab: TABS.ENTITIES, deserialize: deserializeEntity_, serialize: serializeEntity_ },
  catalogServices: { tab: TABS.CATALOG_SERVICES, deserialize: deserializeCatalogService_, serialize: serializeCatalogService_ },
  accounts: { tab: TABS.ACCOUNTS, deserialize: deserializeAccount_, serialize: serializeAccount_ },
  categories: { tab: TABS.CATEGORIES, deserialize: deserializeCategory_, serialize: serializeCategory_ },
  cotizadorProfiles: { tab: TABS.COTIZADOR_PROFILES, deserialize: deserializeCotizadorProfile_, serialize: serializeCotizadorProfile_ },
  brandingElements: { tab: TABS.BRANDING_META, deserialize: deserializeBrandingMeta_, serialize: serializeBrandingMeta_ }
};

/**
 * Catálogos por defecto almacenados en GlobalConfig cuando aún no se han personalizado.
 */
function getDefaultEntityTypes_() {
  return ['EPS', 'ARL', 'CAJA', 'PENSION', 'CESANTIAS', 'OPERADOR PILA', 'OTRO'];
}

function getDefaultClientStatuses_() {
  return [
    { key: 'initial_contact', label: 'Contacto inicial', color: 'gray', group: 'pipeline', active: true },
    { key: 'prospect', label: 'Prospecto', color: 'gray', group: 'pipeline', active: true },
    { key: 'lead_qualified', label: 'Lead calificado', color: 'blue', group: 'pipeline', active: true },
    { key: 'negotiation', label: 'En negociación', color: 'blue', group: 'pipeline', active: true },
    { key: 'contract_pending', label: 'Contrato pendiente', color: 'amber', group: 'pipeline', active: true },
    { key: 'trial', label: 'En período de prueba', color: 'teal', group: 'pipeline', active: true },
    { key: 'active_current', label: 'Activo — al día', color: 'green', group: 'activo', active: true },
    { key: 'debtor', label: 'Con deuda / Moroso', color: 'amber', group: 'activo', active: true },
    { key: 'at_risk', label: 'En riesgo de churn', color: 'coral', group: 'activo', active: true },
    { key: 'vip', label: 'Cliente VIP / Oro', color: 'purple', group: 'activo', active: true },
    { key: 'referral', label: 'Referido', color: 'pink', group: 'activo', active: true },
    { key: 'reactivated', label: 'Reactivado', color: 'teal', group: 'cierre', active: true },
    { key: 'inactive', label: 'Inactivo', color: 'gray', group: 'cierre', active: true },
    { key: 'suspended', label: 'Servicio suspendido', color: 'red', group: 'cierre', active: true },
    { key: 'churned', label: 'Perdido / Churn', color: 'red', group: 'cierre', active: true }
  ];
}

/**
 * Lee GlobalConfig (clave -> JSON).
 */
function readGlobalConfig_(masterSs) {
  const rows = readAllObjects_(masterSs, TABS.GLOBAL_CONFIG, { includeDeleted: true });
  const cfg = {
    financials: {
      smlv: 1423500,
      transportAid: 162000,
      year: new Date().getFullYear()
    },
    autoCreateYearShard: true,
    entityTypes: getDefaultEntityTypes_(),
    clientStatuses: getDefaultClientStatuses_()
  };
  rows.forEach(function (r) {
    const key = asString_(r.key);
    if (!key) return;
    cfg[key] = safeJsonParse_(r.valueJson, r.valueJson);
  });
  return cfg;
}

/**
 * Acción API: MASTERS_GET
 * Devuelve todos los catálogos maestros + lista de shards + años fiscales disponibles.
 */
function handleMastersGet_(payload) {
  const bypassCache = Boolean(payload && payload.forceRefresh);
  const cache = CacheService.getScriptCache();

  if (!bypassCache) {
    const cached = cache.get(MASTERS_CACHE_KEY_);
    if (cached) {
      const parsed = safeJsonParse_(cached, null);
      if (parsed) return parsed;
    }
  }

  const masterSs = getMasterSpreadsheet_();
  const shards = listShards_();
  const availableFinanceYears = shards
    .filter(function (s) { return s.domain === 'FINANCE' && s.year; })
    .map(function (s) { return s.year; })
    .sort(function (a, b) { return b - a; });

  const bundle = {
    advisors: readAllObjects_(masterSs, TABS.ADVISORS).map(deserializeAdvisor_),
    entities: readAllObjects_(masterSs, TABS.ENTITIES).map(deserializeEntity_),
    catalogServices: readAllObjects_(masterSs, TABS.CATALOG_SERVICES).map(deserializeCatalogService_),
    accounts: readAllObjects_(masterSs, TABS.ACCOUNTS).map(deserializeAccount_),
    categories: readAllObjects_(masterSs, TABS.CATEGORIES).map(deserializeCategory_),
    cotizadorProfiles: readAllObjects_(masterSs, TABS.COTIZADOR_PROFILES).map(deserializeCotizadorProfile_),
    brandingElements: readAllObjects_(masterSs, TABS.BRANDING_META).map(deserializeBrandingMeta_),
    globalConfig: readGlobalConfig_(masterSs),
    shards: shards,
    availableFinanceYears: availableFinanceYears,
    fetchedAt: nowIso_()
  };

  const serialized = JSON.stringify(bundle);
  if (serialized.length < 95000) {
    cache.put(MASTERS_CACHE_KEY_, serialized, CONFIG.CACHE_TTL_MASTERS);
  }
  return bundle;
}

/**
 * Acción API: MASTER_UPSERT
 * Payload: { collection: 'advisors'|'entities'|..., item: {...} }
 */
function handleMasterUpsert_(payload) {
  const collection = asString_(payload && payload.collection);
  const meta = MASTER_COLLECTION_MAP_[collection];
  if (!meta) {
    throw createApiError_('VALIDATION_ERROR', 'Colección maestra desconocida: ' + collection);
  }
  if (!payload.item || typeof payload.item !== 'object') {
    throw createApiError_('VALIDATION_ERROR', 'El objeto item es obligatorio.');
  }

  const masterSs = getMasterSpreadsheet_();
  const serialized = meta.serialize(payload.item);
  const res = upsertObjectRow_(masterSs, meta.tab, 'id', serialized);
  invalidateMastersCache_();

  return {
    collection: collection,
    action: res.action,
    item: meta.deserialize(serialized)
  };
}

/**
 * Acción API: MASTER_BULK_UPSERT
 * Payload: { collection: '...', items: [...] }
 */
function handleMasterBulkUpsert_(payload) {
  const collection = asString_(payload && payload.collection);
  const meta = MASTER_COLLECTION_MAP_[collection];
  if (!meta) {
    throw createApiError_('VALIDATION_ERROR', 'Colección maestra desconocida: ' + collection);
  }
  const items = Array.isArray(payload && payload.items) ? payload.items : [];
  const masterSs = getMasterSpreadsheet_();
  const serializedList = items.map(meta.serialize);
  const stats = bulkUpsertObjectRows_(masterSs, meta.tab, 'id', serializedList);
  invalidateMastersCache_();

  return {
    collection: collection,
    inserted: stats.inserted,
    updated: stats.updated,
    items: serializedList.map(meta.deserialize)
  };
}

/**
 * Acción API: MASTER_DELETE (soft delete)
 * Payload: { collection: '...', id: '...' }
 */
function handleMasterDelete_(payload) {
  const collection = asString_(payload && payload.collection);
  const id = asString_(payload && payload.id);
  const meta = MASTER_COLLECTION_MAP_[collection];
  if (!meta || !id) {
    throw createApiError_('VALIDATION_ERROR', 'collection e id son obligatorios.');
  }

  const masterSs = getMasterSpreadsheet_();
  const deleted = softDeleteByKey_(masterSs, meta.tab, 'id', id);
  invalidateMastersCache_();
  return { collection: collection, id: id, deleted: deleted };
}

/**
 * Acción API: GLOBAL_CONFIG_UPDATE
 * Payload: { entries: { financials: {...}, autoCreateYearShard: true } }
 */
function handleGlobalConfigUpdate_(payload) {
  const entries = (payload && payload.entries && typeof payload.entries === 'object')
    ? payload.entries
    : payload;
  if (!entries || typeof entries !== 'object') {
    throw createApiError_('VALIDATION_ERROR', 'Objeto de configuración inválido.');
  }

  const masterSs = getMasterSpreadsheet_();
  const ts = nowIso_();
  const records = Object.keys(entries).map(function (k) {
    return {
      key: asString_(k),
      valueJson: JSON.stringify(entries[k]),
      updatedAt: ts
    };
  }).filter(function (r) { return r.key.length > 0; });

  bulkUpsertObjectRows_(masterSs, TABS.GLOBAL_CONFIG, 'key', records);
  invalidateMastersCache_();
  return readGlobalConfig_(masterSs);
}
