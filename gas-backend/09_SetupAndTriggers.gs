/**
 * ============================================================================
 * 09_SetupAndTriggers.gs — Inicialización de hojas, limpieza CRM y triggers
 * ============================================================================
 *
 * Estas funciones están pensadas para ejecutarse directamente desde el editor
 * de Google Apps Script (menú "Ejecutar") por el propietario del proyecto.
 */

/**
 * 1. EJECUTAR PRIMERO:
 * Crea todas las pestañas faltantes con sus encabezados exactos en:
 * - CFBND_MASTER_CONFIG
 * - CFBND_CRM_DB (registrado como CRM_MAIN)
 * - TEMPLATE_FINANCE (si está configurado)
 * - Todos los shards FINANCE_YYYY registrados en Registry_Shards
 *
 * Además inicializa la clave de cifrado en ScriptProperties y siembra catálogos
 * iniciales SOLO si las pestañas están vacías (100% seguro e idempotente).
 */
function setupDatabaseStructure() {
  const log = [];

  // 1. Inicializar clave de cifrado en ScriptProperties (nunca hardcodeada)
  getCredentialSecretKey_();
  log.push('Clave de cifrado de credenciales verificada en ScriptProperties.');

  // 2. Pestañas de CFBND_MASTER_CONFIG
  const masterSs = getMasterSpreadsheet_();
  const masterTabs = [
    TABS.REGISTRY_SHARDS,
    TABS.USERS_TOKENS,
    TABS.CATALOG_SERVICES,
    TABS.ADVISORS,
    TABS.ENTITIES,
    TABS.ACCOUNTS,
    TABS.CATEGORIES,
    TABS.GLOBAL_CONFIG,
    TABS.COTIZADOR_PROFILES,
    TABS.BRANDING_META,
    TABS.CODEFAKER_APPS,
    TABS.BLOG_POSTS
  ];
  masterTabs.forEach(function (tab) {
    ensureSheetWithHeaders_(masterSs, tab);
  });
  log.push('Pestañas de CFBND_MASTER_CONFIG verificadas (' + masterTabs.length + ').');

  // 3. Sembrar catálogos base solo si las pestañas están vacías
  seedDefaultsIfEmpty_(masterSs, log);

  // 4. Pestañas de TEMPLATE_FINANCE (si está configurado)
  const templateId = getConfigValue_('TEMPLATE_FINANCE_ID');
  if (isValidDriveId_(templateId)) {
    const tplSs = openSpreadsheetMemo_(templateId);
    ensureSheetWithHeaders_(tplSs, TABS.TRANSACTIONS);
    ensureSheetWithHeaders_(tplSs, TABS.INVOICES);
    ensureSheetWithHeaders_(tplSs, TABS.MONTHLY_ROLLUPS);
    log.push('Pestañas de TEMPLATE_FINANCE verificadas.');
  } else {
    log.push('AVISO: TEMPLATE_FINANCE_ID aún no está configurado.');
  }

  // 5. Pestañas de cada shard registrado en Registry_Shards
  const shards = listShards_();
  shards.forEach(function (s) {
    if (!isValidDriveId_(s.spreadsheetId)) return;
    const ss = openSpreadsheetMemo_(s.spreadsheetId);
    if (s.domain === 'CRM') {
      ensureSheetWithHeaders_(ss, TABS.CLIENTS);
      ensureSheetWithHeaders_(ss, TABS.CLIENT_BENEFICIARIES);
      ensureSheetWithHeaders_(ss, TABS.CLIENT_CREDENTIALS);
      log.push('Pestañas de CRM (' + s.shardKey + ') verificadas.');
    } else if (s.domain === 'FINANCE') {
      ensureSheetWithHeaders_(ss, TABS.TRANSACTIONS);
      ensureSheetWithHeaders_(ss, TABS.INVOICES);
      ensureSheetWithHeaders_(ss, TABS.MONTHLY_ROLLUPS);
      log.push('Pestañas de Finanzas (' + s.shardKey + ') verificadas.');
    }
  });

  invalidateMastersCache_();
  invalidateClientsCache_();
  invalidateCodeFakerAppsCache_();
  invalidateBlogCache_();
  Logger.log(log.join('\n'));
  return log;
}

/**
 * Siembra valores iniciales únicamente en tablas maestras vacías.
 */
function seedDefaultsIfEmpty_(masterSs, log) {
  const ts = nowIso_();

  // Catálogo base de servicios (idéntico a lib/defaultCatalog.ts)
  if (readAllObjects_(masterSs, TABS.CATALOG_SERVICES).length === 0) {
    const defaultServices = [
      { id: 'pensionAffiliation', name: 'Afiliación Pensión', category: 'Trámites de Ley', basePrice: 15000, type: 'CORE_SYSTEM', displayInQuoter: true },
      { id: 'pensionPortalCreation', name: 'Creación Portal Pensión', category: 'Administrativo', basePrice: 5000, type: 'CORE_SYSTEM', displayInQuoter: true },
      { id: 'healthAffiliation', name: 'Afiliación Salud', category: 'Trámites de Ley', basePrice: 15000, type: 'CORE_SYSTEM', displayInQuoter: true },
      { id: 'healthPortalCreation', name: 'Creación Portal Salud', category: 'Administrativo', basePrice: 5000, type: 'CORE_SYSTEM', displayInQuoter: true },
      { id: 'ccfAffiliation', name: 'Afiliación CCF', category: 'Trámites de Ley', basePrice: 15000, type: 'CORE_SYSTEM', displayInQuoter: true },
      { id: 'ccfPortalCreation', name: 'Creación Portal CCF', category: 'Administrativo', basePrice: 5000, type: 'CORE_SYSTEM', displayInQuoter: true },
      { id: 'arlAffiliation', name: 'Afiliación ARL', category: 'Trámites de Ley', basePrice: 15000, type: 'CORE_SYSTEM', displayInQuoter: true },
      { id: 'arlPortalCreation', name: 'Creación Portal ARL', category: 'Administrativo', basePrice: 5000, type: 'CORE_SYSTEM', displayInQuoter: true },
      { id: 'planillaLiquidation', name: 'Liquidación Planilla', category: 'Administrativo', basePrice: 15000, type: 'CORE_SYSTEM', displayInQuoter: true },
      { id: 'planillaCorrection', name: 'Corrección Planilla', category: 'Administrativo', basePrice: 5000, type: 'CORE_SYSTEM', displayInQuoter: true },
      { id: 'incapacityManagement', name: 'Gestión de Incapacidades', category: 'Servicios Extra', basePrice: 25000, type: 'EXTRA_SERVICE', displayInQuoter: true },
      { id: 'legalAdvisory', name: 'Asesoría Jurídica Básica', category: 'Asesoría', basePrice: 50000, type: 'EXTRA_SERVICE', displayInQuoter: true }
    ].map(serializeCatalogService_);
    bulkUpsertObjectRows_(masterSs, TABS.CATALOG_SERVICES, 'id', defaultServices);
    log.push('Catálogo inicial sembrado (' + defaultServices.length + ' servicios).');
  }

  // Asesores detectados en CFBND_CRM_DB
  if (readAllObjects_(masterSs, TABS.ADVISORS).length === 0) {
    const defaultAdvisors = [
      { id: 'adv_cfb', name: 'CFB', defaultCommissionBase: { commissionType: 'percentage', commissionValue: 10 }, serviceCommissions: [] },
      { id: 'adv_enrique', name: 'ENRIQUE', defaultCommissionBase: { commissionType: 'percentage', commissionValue: 10 }, serviceCommissions: [] },
      { id: 'adv_carolina', name: 'CAROLINA', defaultCommissionBase: { commissionType: 'percentage', commissionValue: 10 }, serviceCommissions: [] }
    ].map(serializeAdvisor_);
    bulkUpsertObjectRows_(masterSs, TABS.ADVISORS, 'id', defaultAdvisors);
    log.push('Asesores iniciales sembrados (CFB, ENRIQUE, CAROLINA).');
  }

  // Cuentas financieras base
  if (readAllObjects_(masterSs, TABS.ACCOUNTS).length === 0) {
    const defaultAccounts = [
      { id: 'acc_caja_menor', name: 'Caja Menor', type: 'ASSET', initialBalance: 0, balance: 0, currency: 'COP', isLiquidCash: true },
      { id: 'acc_banco_principal', name: 'Cuenta Bancaria Principal', type: 'ASSET', initialBalance: 0, balance: 0, currency: 'COP', isLiquidCash: true },
      { id: 'acc_nequi', name: 'Nequi / Billetera Digital', type: 'ASSET', initialBalance: 0, balance: 0, currency: 'COP', isLiquidCash: true }
    ].map(serializeAccount_);
    bulkUpsertObjectRows_(masterSs, TABS.ACCOUNTS, 'id', defaultAccounts);
    log.push('Cuentas financieras iniciales sembradas.');
  }

  // Categorías base
  if (readAllObjects_(masterSs, TABS.CATEGORIES).length === 0) {
    const defaultCategories = [
      { id: 'cat_inc_afiliaciones', name: 'Afiliaciones y Trámites', type: 'INCOME', color: '#10b981', cashflowImpact: 'positive', categoryNature: 'operative_expense' },
      { id: 'cat_inc_planillas', name: 'Liquidación PILA', type: 'INCOME', color: '#0ea5e9', cashflowImpact: 'positive', categoryNature: 'operative_expense' },
      { id: 'cat_inc_asesorias', name: 'Asesorías y Servicios Extra', type: 'INCOME', color: '#6366f1', cashflowImpact: 'positive', categoryNature: 'operative_expense' },
      { id: 'cat_exp_comisiones', name: 'Pago de Comisiones', type: 'EXPENSE', color: '#f59e0b', cashflowImpact: 'negative', categoryNature: 'direct_cost' },
      { id: 'cat_exp_operativos', name: 'Gastos Operativos', type: 'EXPENSE', color: '#ef4444', cashflowImpact: 'negative', categoryNature: 'operative_expense' }
    ].map(serializeCategory_);
    bulkUpsertObjectRows_(masterSs, TABS.CATEGORIES, 'id', defaultCategories);
    log.push('Categorías financieras iniciales sembradas.');
  }

  // Configuración Global base (siembra solo las claves faltantes de forma idempotente)
  const existingGlobalRows = readAllObjects_(masterSs, TABS.GLOBAL_CONFIG, { includeDeleted: true });
  const existingGlobalKeys = {};
  existingGlobalRows.forEach(function (row) {
    const k = asString_(row.key);
    if (k) existingGlobalKeys[k] = true;
  });

  const defaultGlobalEntries = [
    { key: 'financials', valueJson: JSON.stringify({ smlv: 1423500, transportAid: 162000, year: new Date().getFullYear() }), updatedAt: ts },
    { key: 'autoCreateYearShard', valueJson: JSON.stringify(true), updatedAt: ts },
    { key: 'entityTypes', valueJson: JSON.stringify(getDefaultEntityTypes_()), updatedAt: ts },
    { key: 'clientStatuses', valueJson: JSON.stringify(getDefaultClientStatuses_()), updatedAt: ts }
  ].filter(function (entry) {
    return !existingGlobalKeys[entry.key];
  });

  if (defaultGlobalEntries.length > 0) {
    bulkUpsertObjectRows_(masterSs, TABS.GLOBAL_CONFIG, 'key', defaultGlobalEntries);
    log.push('GlobalConfig actualizado (' + defaultGlobalEntries.map(function (e) { return e.key; }).join(', ') + ').');
  }
}

/**
 * 2. EJECUTAR SEGUNDO (desde el editor de Apps Script):
 * Genera el primer token de administrador de forma segura.
 * - Almacena únicamente el hash SHA-256 con sal en Users_Tokens.
 * - Muestra el token sin procesar UNA SOLA VEZ en el Registro de Ejecución.
 */
function createInitialAdminToken() {
  const res = handleTokenCreate_({
    label: 'Administrador Principal',
    role: 'ADMIN',
    expiresAt: ''
  });
  Logger.log('============================================================');
  Logger.log('TOKEN ADMIN GENERADO (CÓPIALO AHORA, NO SE VOLVERÁ A MOSTRAR)');
  Logger.log('Token ID: ' + res.tokenId);
  Logger.log('Token:    ' + res.rawToken);
  Logger.log('============================================================');
  return res.tokenId;
}

/**
 * 3. UTILIDAD OPCIONAL DE LIMPIEZA PARA CFBND_CRM_DB:
 * Limpia textos residuales de migración ('nan', 'SIN DATO', 'SN') en campos
 * opcionales, reconstruye searchKey/entryYear/entryMonth y genera un reporte
 * en el log de duplicados o registros sin nombre SIN borrar ningún cliente.
 */
function cleanCrmLegacyData() {
  const crmSs = getCrmSpreadsheet_();
  const sheet = ensureSheetWithHeaders_(crmSs, TABS.CLIENTS);
  const headers = getSheetHeaders_(sheet, TABS.CLIENTS);
  const rawRows = readAllObjects_(crmSs, TABS.CLIENTS, { includeDeleted: true });

  const docOccurrences = {};
  const namelessRows = [];
  const cleanedMatrix = [];
  let cleanedFieldsCount = 0;

  rawRows.forEach(function (r, idx) {
    const rowNum = idx + 2;
    const origEmail = asString_(r.email);
    const origAdvisor = asString_(r.assignedAdvisor);
    const origNotes = asString_(r.notes);
    const origWhatsapp = asString_(r.whatsapp);
    const origDocType = asString_(r.documentType);

    const cleaned = serializeClientRecord_({
      id: asString_(r.id) || Utilities.getUuid(),
      documentType: cleanLegacyValue_(origDocType) || 'CC',
      documentId: asString_(r.documentId),
      fullName: asString_(r.fullName),
      serviceStatus: asString_(r.serviceStatus) || 'Contacto inicial',
      assignedAdvisor: cleanLegacyValue_(origAdvisor),
      entryDate: asString_(r.entryDate),
      email: cleanLegacyValue_(origEmail),
      whatsapp: cleanLegacyValue_(origWhatsapp),
      address: cleanLegacyValue_(r.address),
      phone: cleanLegacyValue_(r.phone),
      legalRepName: cleanLegacyValue_(r.legalRepName),
      legalRepId: cleanLegacyValue_(r.legalRepId),
      referredBy: cleanLegacyValue_(r.referredBy),
      contractedServices: safeJsonParse_(r.contractedServicesJson, []),
      adminCost: asNumber_(r.adminCost, 0),
      referralCommissionAmount: asNumber_(r.referralCommissionAmount, 0),
      discountPercentage: asNumber_(r.discountPercentage, 0),
      advisorCommissionPercentage: asNumber_(r.advisorCommissionPercentage, 0),
      advisorCommissionAmount: asNumber_(r.advisorCommissionAmount, 0),
      notes: cleanLegacyValue_(origNotes),
      proofsLink: cleanLegacyValue_(r.proofsLink),
      documentImageUrl: cleanLegacyValue_(r.documentImageUrl),
      ltv: asNumber_(r.ltv, 0),
      balance: asNumber_(r.balance, 0)
    });

    // Preservar deletedAt si la fila estaba marcada como eliminada
    cleaned.deletedAt = asString_(r.deletedAt);

    if (origEmail !== cleaned.email) cleanedFieldsCount++;
    if (origAdvisor !== cleaned.assignedAdvisor) cleanedFieldsCount++;
    if (origNotes !== cleaned.notes) cleanedFieldsCount++;
    if (origWhatsapp !== cleaned.whatsapp) cleanedFieldsCount++;

    if (cleaned.documentId) {
      if (!docOccurrences[cleaned.documentId]) docOccurrences[cleaned.documentId] = [];
      docOccurrences[cleaned.documentId].push('Fila ' + rowNum + ' (' + cleaned.fullName + ')');
    }
    if (!cleanLegacyValue_(cleaned.fullName)) {
      namelessRows.push('Fila ' + rowNum + ' (Doc: ' + cleaned.documentId + ')');
    }

    cleanedMatrix.push(objectToSheetRow_(cleaned, headers));
  });

  if (cleanedMatrix.length > 0) {
    sheet.getRange(2, 1, cleanedMatrix.length, headers.length).setValues(cleanedMatrix);
  }
  invalidateRowIndexCache_(crmSs, TABS.CLIENTS, 'id');
  invalidateClientsCache_();

  const duplicates = Object.keys(docOccurrences)
    .filter(function (doc) { return docOccurrences[doc].length > 1; })
    .map(function (doc) { return doc + ' -> ' + docOccurrences[doc].join(' | '); });

  Logger.log('=== REPORTE LIMPIEZA CRM ===');
  Logger.log('Filas procesadas: ' + cleanedMatrix.length);
  Logger.log('Campos residuales (nan/SIN DATO/SN) limpiados: ' + cleanedFieldsCount);
  Logger.log('Documentos duplicados (' + duplicates.length + '): ' + (duplicates.join('; ') || 'Ninguno'));
  Logger.log('Registros sin nombre real (' + namelessRows.length + '): ' + (namelessRows.join(', ') || 'Ninguno'));

  return {
    processed: cleanedMatrix.length,
    cleanedFields: cleanedFieldsCount,
    duplicates: duplicates,
    namelessRows: namelessRows
  };
}

/**
 * 4. INSTALAR TRIGGERS AUTOMÁTICOS:
 * Programa el mantenimiento nocturno (2:00 AM Colombia) y la creación automática
 * del archivo financiero del año siguiente a finales de diciembre.
 */
function installScheduledTriggers() {
  const triggers = ScriptApp.getProjectTriggers();
  triggers.forEach(function (t) {
    if (t.getHandlerFunction() === 'nightlyMaintenanceJob') {
      ScriptApp.deleteTrigger(t);
    }
  });

  ScriptApp.newTrigger('nightlyMaintenanceJob')
    .timeBased()
    .everyDays(1)
    .atHour(2)
    .inTimezone(CONFIG.TIMEZONE)
    .create();

  Logger.log('Trigger nocturno instalado correctamente (2:00 AM America/Bogota).');
}

/**
 * Job nocturno automático:
 * - Recalcula Monthly_Rollups del año actual.
 * - Actualiza rowCount de CRM_MAIN.
 * - Entre el 28 y 31 de diciembre (o inicio de enero) asegura la creación automática
 *   del shard financiero del siguiente año con saldos arrastrados.
 */
function nightlyMaintenanceJob() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(CONFIG.LOCK_TIMEOUT_MS)) return;

  try {
    const now = new Date();
    const currentYear = Number(Utilities.formatDate(now, CONFIG.TIMEZONE, 'yyyy'));
    const currentMonth = Number(Utilities.formatDate(now, CONFIG.TIMEZONE, 'MM'));
    const currentDay = Number(Utilities.formatDate(now, CONFIG.TIMEZONE, 'dd'));

    // 1. Recalcular rollups del año actual si el shard existe
    if (getShardMeta_('FINANCE_' + currentYear)) {
      rebuildMonthlyRollupsForYear_(currentYear);
    }

    // 2. Actualizar conteo de clientes activos
    try {
      const crmSs = getCrmSpreadsheet_();
      const activeClients = readAllObjects_(crmSs, TABS.CLIENTS).length;
      updateShardStats_('CRM_MAIN', { rowCount: activeClients });
    } catch (_err) {
      // Continuar
    }

    // 3. Auto-provisionamiento por cambio de año (si está habilitado en GlobalConfig)
    const masterSs = getMasterSpreadsheet_();
    const globalCfg = readGlobalConfig_(masterSs);
    if (globalCfg.autoCreateYearShard !== false) {
      if (currentMonth === 12 && currentDay >= 28) {
        ensureFinanceYearShardExists_(currentYear + 1);
      } else if (currentMonth === 1 && currentDay <= 7) {
        ensureFinanceYearShardExists_(currentYear);
      }
    }
  } finally {
    lock.releaseLock();
  }
}

/**
 * Helper ejecutable manualmente o por trigger para provisionar un año específico.
 */
function ensureFinanceYearShardExists_(targetYear) {
  const year = validateYear_(targetYear || (new Date().getFullYear() + 1));
  if (getShardMeta_('FINANCE_' + year)) {
    Logger.log('El shard FINANCE_' + year + ' ya existe.');
    return getShardMeta_('FINANCE_' + year);
  }
  const created = createFinanceYearShard_(year, { origin: 'AUTO' });
  Logger.log('Shard creado automáticamente: ' + created.shardKey + ' -> ' + created.spreadsheetId);
  return created;
}
