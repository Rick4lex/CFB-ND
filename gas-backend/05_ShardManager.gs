/**
 * ============================================================================
 * 05_ShardManager.gs — Enrutador multi-archivo y sharding anual de finanzas
 * ============================================================================
 *
 * Soporta 3 formas de incorporar un nuevo año financiero:
 * 1. Automático (lazy provisioning al guardar/consultar o trigger de diciembre):
 *    clona TEMPLATE_FINANCE dentro de FINANCE_FOLDER_ID y arrastra saldos.
 * 2. Manual desde la Web (ConfigView -> SHARDS_LINK_MANUAL):
 *    valida el spreadsheetId, crea pestañas faltantes y registra en Registry_Shards.
 * 3. Manual en código (CONFIG.MANUAL_SHARD_OVERRIDES en 01_Config.gs).
 */

/**
 * Abre CFBND_MASTER_CONFIG.
 */
function getMasterSpreadsheet_() {
  const masterId = getConfigValue_('MASTER_SPREADSHEET_ID');
  if (!masterId) {
    throw createApiError_(
      'MISSING_CONFIG',
      'Falta configurar MASTER_SPREADSHEET_ID en 01_Config.gs o en Propiedades del Script.'
    );
  }
  return openSpreadsheetMemo_(masterId);
}

/**
 * Devuelve todos los shards registrados en Registry_Shards combinados con
 * CONFIG.MANUAL_SHARD_OVERRIDES.
 */
function listShards_() {
  const masterSs = getMasterSpreadsheet_();
  const rows = readAllObjects_(masterSs, TABS.REGISTRY_SHARDS, { includeDeleted: true });
  const byKey = {};

  rows.forEach(function (r) {
    const key = asString_(r.shardKey);
    if (!key) return;
    byKey[key] = {
      shardKey: key,
      domain: asString_(r.domain).toUpperCase(),
      year: r.year === '' || r.year === null || r.year === undefined ? null : asNumber_(r.year, null),
      spreadsheetId: asString_(r.spreadsheetId),
      spreadsheetUrl: asString_(r.spreadsheetUrl),
      status: asString_(r.status).toUpperCase() || 'ACTIVE',
      origin: asString_(r.origin).toUpperCase() || 'MANUAL',
      txCount: asNumber_(r.txCount, 0),
      rowCount: asNumber_(r.rowCount, 0),
      openingBalances: safeJsonParse_(r.openingBalancesJson, {}),
      createdAt: asString_(r.createdAt),
      updatedAt: asString_(r.updatedAt)
    };
  });

  // Mezclar overrides manuales definidos en 01_Config.gs si tienen spreadsheetId válido
  const overrides = CONFIG.MANUAL_SHARD_OVERRIDES || {};
  Object.keys(overrides).forEach(function (key) {
    const ov = overrides[key];
    if (!ov || !isValidDriveId_(ov.spreadsheetId)) return;
    if (!byKey[key]) {
      byKey[key] = {
        shardKey: key,
        domain: asString_(ov.domain).toUpperCase() || 'FINANCE',
        year: ov.year ? asNumber_(ov.year, null) : null,
        spreadsheetId: asString_(ov.spreadsheetId),
        spreadsheetUrl: 'https://docs.google.com/spreadsheets/d/' + asString_(ov.spreadsheetId) + '/edit',
        status: asString_(ov.status).toUpperCase() || 'ACTIVE',
        origin: 'MANUAL_CODE',
        txCount: 0,
        rowCount: 0,
        openingBalances: ov.openingBalances || {},
        createdAt: '',
        updatedAt: ''
      };
    }
  });

  return Object.keys(byKey).map(function (k) { return byKey[k]; }).sort(function (a, b) {
    if (a.domain !== b.domain) return a.domain === 'CRM' ? -1 : 1;
    return (b.year || 0) - (a.year || 0);
  });
}

/**
 * Obtiene el objeto shard por clave (ej. 'CRM_MAIN', 'FINANCE_2026').
 */
function getShardMeta_(shardKey) {
  const all = listShards_();
  for (let i = 0; i < all.length; i++) {
    if (all[i].shardKey === shardKey) return all[i];
  }
  return null;
}

/**
 * Abre el Spreadsheet de CRM (CFBND_CRM_DB).
 */
function getCrmSpreadsheet_() {
  const shard = getShardMeta_('CRM_MAIN');
  if (!shard || !shard.spreadsheetId) {
    throw createApiError_('SHARD_NOT_FOUND', 'No se encontró el shard CRM_MAIN en Registry_Shards.');
  }
  return openSpreadsheetMemo_(shard.spreadsheetId);
}

/**
 * Valida que un año esté dentro de rango seguro.
 */
function validateYear_(year) {
  const y = parseInt(year, 10);
  if (!isFinite(y) || y < CONFIG.MIN_YEAR || y > CONFIG.MAX_YEAR) {
    throw createApiError_('VALIDATION_ERROR', 'Año fiscal inválido: ' + year);
  }
  return y;
}

/**
 * Abre (o crea automáticamente si autoCreate=true) el Spreadsheet financiero de un año.
 */
function getFinanceShard_(year, options) {
  const opts = options || {};
  const validYear = validateYear_(year);
  const shardKey = 'FINANCE_' + validYear;
  let shard = getShardMeta_(shardKey);

  if (!shard) {
    if (!opts.autoCreate) {
      return null;
    }
    shard = createFinanceYearShard_(validYear, { origin: opts.origin || 'AUTO' });
  }

  return {
    meta: shard,
    ss: openSpreadsheetMemo_(shard.spreadsheetId)
  };
}

/**
 * Crea un nuevo archivo CFBND_FINANCE_YYYY clonando TEMPLATE_FINANCE dentro de /FINANZAS/.
 * Calcula automáticamente el saldo de apertura (openingBalancesJson) desde el año anterior.
 */
function createFinanceYearShard_(year, options) {
  const opts = options || {};
  const validYear = validateYear_(year);
  const shardKey = 'FINANCE_' + validYear;

  const existing = getShardMeta_(shardKey);
  if (existing) {
    return existing;
  }

  const templateId = getConfigValue_('TEMPLATE_FINANCE_ID');
  const folderId = getConfigValue_('FINANCE_FOLDER_ID');
  if (!isValidDriveId_(templateId) || !isValidDriveId_(folderId)) {
    throw createApiError_(
      'MISSING_CONFIG',
      'Configura TEMPLATE_FINANCE_ID y FINANCE_FOLDER_ID para crear años financieros automáticamente.'
    );
  }

  let newFile;
  try {
    const templateFile = DriveApp.getFileById(templateId);
    const targetFolder = DriveApp.getFolderById(folderId);
    newFile = templateFile.makeCopy('CFBND_FINANCE_' + validYear, targetFolder);
  } catch (_err) {
    throw createApiError_(
      'DRIVE_ERROR',
      'No se pudo clonar TEMPLATE_FINANCE en la carpeta de finanzas. Verifica los IDs y permisos en Drive.'
    );
  }

  const newId = newFile.getId();
  const newUrl = 'https://docs.google.com/spreadsheets/d/' + newId + '/edit';
  const newSs = openSpreadsheetMemo_(newId);

  // Garantizar las 3 pestañas exactas del esquema financiero
  ensureSheetWithHeaders_(newSs, TABS.TRANSACTIONS);
  ensureSheetWithHeaders_(newSs, TABS.INVOICES);
  ensureSheetWithHeaders_(newSs, TABS.MONTHLY_ROLLUPS);

  // Calcular saldos iniciales arrastrando el cierre del año anterior (si existe)
  const openingBalances = computeClosingBalancesForYear_(validYear - 1);
  const ts = nowIso_();

  const masterSs = getMasterSpreadsheet_();
  upsertObjectRow_(masterSs, TABS.REGISTRY_SHARDS, 'shardKey', {
    shardKey: shardKey,
    domain: 'FINANCE',
    year: validYear,
    spreadsheetId: newId,
    spreadsheetUrl: newUrl,
    status: 'ACTIVE',
    origin: asString_(opts.origin).toUpperCase() || 'AUTO',
    txCount: 0,
    rowCount: 0,
    openingBalancesJson: JSON.stringify(openingBalances),
    createdAt: ts,
    updatedAt: ts
  });

  invalidateMastersCache_();

  return {
    shardKey: shardKey,
    domain: 'FINANCE',
    year: validYear,
    spreadsheetId: newId,
    spreadsheetUrl: newUrl,
    status: 'ACTIVE',
    origin: asString_(opts.origin).toUpperCase() || 'AUTO',
    txCount: 0,
    rowCount: 0,
    openingBalances: openingBalances,
    createdAt: ts,
    updatedAt: ts
  };
}

/**
 * Vincula manualmente un Google Sheet ya creado por el usuario para un año específico
 * (o para CRM_MAIN). Verifica acceso y crea pestañas faltantes automáticamente.
 */
function handleShardsLinkManual_(payload) {
  const domain = asString_(payload && payload.domain).toUpperCase() || 'FINANCE';
  const spreadsheetId = asString_(payload && payload.spreadsheetId);
  if (!isValidDriveId_(spreadsheetId)) {
    throw createApiError_('VALIDATION_ERROR', 'spreadsheetId inválido.');
  }

  let shardKey;
  let yearVal = '';
  if (domain === 'CRM') {
    shardKey = 'CRM_MAIN';
  } else if (domain === 'FINANCE') {
    yearVal = validateYear_(payload && payload.year);
    shardKey = 'FINANCE_' + yearVal;
  } else {
    throw createApiError_('VALIDATION_ERROR', 'Dominio inválido. Usa FINANCE o CRM.');
  }

  // Verificar acceso real al archivo y asegurar pestañas
  const targetSs = openSpreadsheetMemo_(spreadsheetId);
  let txCount = 0;
  let rowCount = 0;
  let openingBalances = (payload && payload.openingBalances && typeof payload.openingBalances === 'object')
    ? payload.openingBalances
    : {};

  if (domain === 'CRM') {
    ensureSheetWithHeaders_(targetSs, TABS.CLIENTS);
    ensureSheetWithHeaders_(targetSs, TABS.CLIENT_BENEFICIARIES);
    ensureSheetWithHeaders_(targetSs, TABS.CLIENT_CREDENTIALS);
    rowCount = readAllObjects_(targetSs, TABS.CLIENTS).length;
  } else {
    ensureSheetWithHeaders_(targetSs, TABS.TRANSACTIONS);
    ensureSheetWithHeaders_(targetSs, TABS.INVOICES);
    ensureSheetWithHeaders_(targetSs, TABS.MONTHLY_ROLLUPS);
    txCount = readAllObjects_(targetSs, TABS.TRANSACTIONS).length;
    rowCount = txCount;
    if (Object.keys(openingBalances).length === 0) {
      openingBalances = computeClosingBalancesForYear_(yearVal - 1);
    }
  }

  const ts = nowIso_();
  const existing = getShardMeta_(shardKey);
  const spreadsheetUrl = 'https://docs.google.com/spreadsheets/d/' + spreadsheetId + '/edit';
  const masterSs = getMasterSpreadsheet_();

  upsertObjectRow_(masterSs, TABS.REGISTRY_SHARDS, 'shardKey', {
    shardKey: shardKey,
    domain: domain,
    year: yearVal,
    spreadsheetId: spreadsheetId,
    spreadsheetUrl: spreadsheetUrl,
    status: asString_(payload && payload.status).toUpperCase() || 'ACTIVE',
    origin: 'MANUAL',
    txCount: txCount,
    rowCount: rowCount,
    openingBalancesJson: JSON.stringify(openingBalances),
    createdAt: existing && existing.createdAt ? existing.createdAt : ts,
    updatedAt: ts
  });

  invalidateMastersCache_();
  return getShardMeta_(shardKey);
}

/**
 * Actualiza estadísticas (txCount, rowCount, openingBalancesJson) de un shard existente.
 */
function updateShardStats_(shardKey, patch) {
  const existing = getShardMeta_(shardKey);
  if (!existing) return;
  const masterSs = getMasterSpreadsheet_();
  upsertObjectRow_(masterSs, TABS.REGISTRY_SHARDS, 'shardKey', {
    shardKey: existing.shardKey,
    domain: existing.domain,
    year: existing.year === null ? '' : existing.year,
    spreadsheetId: existing.spreadsheetId,
    spreadsheetUrl: existing.spreadsheetUrl,
    status: patch.status || existing.status,
    origin: existing.origin,
    txCount: patch.txCount !== undefined ? patch.txCount : existing.txCount,
    rowCount: patch.rowCount !== undefined ? patch.rowCount : existing.rowCount,
    openingBalancesJson: JSON.stringify(
      patch.openingBalances !== undefined ? patch.openingBalances : existing.openingBalances
    ),
    createdAt: existing.createdAt || nowIso_(),
    updatedAt: nowIso_()
  });
}

/**
 * Calcula los saldos de cierre de un año (openingBalances + suma de Monthly_Rollups)
 * para usarlos como saldo de apertura del año siguiente.
 */
function computeClosingBalancesForYear_(year) {
  const shard = getShardMeta_('FINANCE_' + year);
  if (!shard) return {};

  const balances = {};
  const opening = shard.openingBalances || {};
  Object.keys(opening).forEach(function (accId) {
    balances[accId] = asNumber_(opening[accId], 0);
  });

  try {
    const ss = openSpreadsheetMemo_(shard.spreadsheetId);
    const rollups = readAllObjects_(ss, TABS.MONTHLY_ROLLUPS, { includeDeleted: true });
    rollups.forEach(function (r) {
      const deltas = safeJsonParse_(r.accountDeltasJson, {});
      Object.keys(deltas).forEach(function (accId) {
        balances[accId] = asNumber_(balances[accId], 0) + asNumber_(deltas[accId], 0);
      });
    });
  } catch (_err) {
    // Si no se puede leer el año anterior, devolver saldos conocidos
  }
  return balances;
}

/**
 * Acciones API de Shards.
 */
function handleShardsList_() {
  return {
    shards: listShards_(),
    autoCreateConfigured: Boolean(
      isValidDriveId_(getConfigValue_('TEMPLATE_FINANCE_ID')) &&
      isValidDriveId_(getConfigValue_('FINANCE_FOLDER_ID'))
    )
  };
}

function handleShardsCreateYear_(payload) {
  const year = validateYear_(payload && payload.year);
  return createFinanceYearShard_(year, { origin: 'AUTO' });
}
