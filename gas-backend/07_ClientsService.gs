/**
 * ============================================================================
 * 07_ClientsService.gs — Motor CRM de alto volumen sobre CFBND_CRM_DB
 * ============================================================================
 *
 * Características:
 * - Filtrado, búsqueda multi-término, ordenamiento y paginación en el servidor.
 * - Coerción segura de IDs/cédulas/teléfonos a texto (evita errores con celdas numéricas).
 * - Sanitización limpia de marcadores legados ('nan', 'SIN DATO', 'SN').
 * - Endpoint CLIENTS_LITE con caché para selectores instantáneos en Documentos y Finanzas.
 * - Credenciales cifradas en Client_Credentials (solo descifradas a ADMIN/OPERATOR).
 */

const CLIENTS_LITE_CACHE_KEY_ = 'cfbnd_clients_lite_v1';

function invalidateClientsCache_() {
  CacheService.getScriptCache().remove(CLIENTS_LITE_CACHE_KEY_);
}

/**
 * Deserializa una fila de la pestaña Clients al objeto exacto Client de lib/types.ts.
 */
function deserializeClientRow_(row) {
  const fullNameRaw = asString_(row.fullName);
  const emailClean = cleanLegacyValue_(row.email);
  const whatsappClean = cleanLegacyValue_(row.whatsapp);
  const phoneClean = cleanLegacyValue_(row.phone);
  const advisorClean = cleanLegacyValue_(row.assignedAdvisor);
  const notesClean = cleanLegacyValue_(row.notes);
  const docTypeClean = cleanLegacyValue_(row.documentType) || 'CC';

  return {
    id: asString_(row.id),
    documentType: docTypeClean,
    documentId: asString_(row.documentId),
    fullName: fullNameRaw,
    serviceStatus: asString_(row.serviceStatus) || 'Contacto inicial',
    assignedAdvisor: advisorClean || undefined,
    entryDate: asString_(row.entryDate),
    entryYear: asNumber_(row.entryYear, 0) || undefined,
    entryMonth: asNumber_(row.entryMonth, 0) || undefined,
    email: emailClean || undefined,
    whatsapp: whatsappClean || undefined,
    address: cleanLegacyValue_(row.address) || undefined,
    phone: phoneClean || undefined,
    legalRepName: cleanLegacyValue_(row.legalRepName) || undefined,
    legalRepId: cleanLegacyValue_(row.legalRepId) || undefined,
    referredBy: cleanLegacyValue_(row.referredBy) || undefined,
    contractedServices: safeJsonParse_(row.contractedServicesJson, []),
    adminCost: asNumber_(row.adminCost, 0),
    referralCommissionAmount: asNumber_(row.referralCommissionAmount, 0),
    discountPercentage: asNumber_(row.discountPercentage, 0),
    advisorCommissionPercentage: asNumber_(row.advisorCommissionPercentage, 0),
    advisorCommissionAmount: asNumber_(row.advisorCommissionAmount, 0),
    notes: notesClean || undefined,
    proofsLink: cleanLegacyValue_(row.proofsLink) || undefined,
    documentImageUrl: cleanLegacyValue_(row.documentImageUrl) || undefined,
    ltv: asNumber_(row.ltv, 0),
    balance: asNumber_(row.balance, 0),
    updatedAt: asString_(row.updatedAt) || undefined
  };
}

/**
 * Construye el searchKey normalizado de un cliente para búsquedas rápidas en GAS.
 */
function buildClientSearchKey_(c) {
  return buildSearchKey_([
    c.documentId,
    c.fullName,
    c.email,
    c.whatsapp,
    c.phone,
    c.assignedAdvisor,
    c.serviceStatus,
    c.legalRepName,
    c.referredBy
  ]);
}

/**
 * Serializa un objeto Client de entrada a la estructura de 30 columnas de Clients.
 */
function serializeClientRecord_(input, existingRow) {
  const prev = existingRow || {};
  const id = asString_(input.id) || asString_(prev.id) || Utilities.getUuid();
  const entryDateParts = parseDateParts_(input.entryDate || prev.entryDate || new Date());
  const services = Array.isArray(input.contractedServices)
    ? input.contractedServices.map(asString_).filter(Boolean)
    : safeJsonParse_(prev.contractedServicesJson, []);

  const rec = {
    id: id,
    documentType: cleanLegacyValue_(input.documentType !== undefined ? input.documentType : prev.documentType) || 'CC',
    documentId: asString_(input.documentId !== undefined ? input.documentId : prev.documentId),
    fullName: asString_(input.fullName !== undefined ? input.fullName : prev.fullName),
    serviceStatus: asString_(input.serviceStatus !== undefined ? input.serviceStatus : prev.serviceStatus) || 'Contacto inicial',
    assignedAdvisor: cleanLegacyValue_(input.assignedAdvisor !== undefined ? input.assignedAdvisor : prev.assignedAdvisor),
    entryDate: entryDateParts.isoDate,
    entryYear: entryDateParts.year,
    entryMonth: entryDateParts.month,
    email: cleanLegacyValue_(input.email !== undefined ? input.email : prev.email),
    whatsapp: cleanLegacyValue_(input.whatsapp !== undefined ? input.whatsapp : prev.whatsapp),
    address: cleanLegacyValue_(input.address !== undefined ? input.address : prev.address),
    phone: cleanLegacyValue_(input.phone !== undefined ? input.phone : prev.phone),
    legalRepName: cleanLegacyValue_(input.legalRepName !== undefined ? input.legalRepName : prev.legalRepName),
    legalRepId: cleanLegacyValue_(input.legalRepId !== undefined ? input.legalRepId : prev.legalRepId),
    referredBy: cleanLegacyValue_(input.referredBy !== undefined ? input.referredBy : prev.referredBy),
    contractedServicesJson: JSON.stringify(services),
    adminCost: asNumber_(input.adminCost !== undefined ? input.adminCost : prev.adminCost, 0),
    referralCommissionAmount: asNumber_(input.referralCommissionAmount !== undefined ? input.referralCommissionAmount : prev.referralCommissionAmount, 0),
    discountPercentage: asNumber_(input.discountPercentage !== undefined ? input.discountPercentage : prev.discountPercentage, 0),
    advisorCommissionPercentage: asNumber_(input.advisorCommissionPercentage !== undefined ? input.advisorCommissionPercentage : prev.advisorCommissionPercentage, 0),
    advisorCommissionAmount: asNumber_(input.advisorCommissionAmount !== undefined ? input.advisorCommissionAmount : prev.advisorCommissionAmount, 0),
    notes: cleanLegacyValue_(input.notes !== undefined ? input.notes : prev.notes),
    proofsLink: cleanLegacyValue_(input.proofsLink !== undefined ? input.proofsLink : prev.proofsLink),
    documentImageUrl: cleanLegacyValue_(input.documentImageUrl !== undefined ? input.documentImageUrl : prev.documentImageUrl),
    ltv: asNumber_(input.ltv !== undefined ? input.ltv : prev.ltv, 0),
    balance: asNumber_(input.balance !== undefined ? input.balance : prev.balance, 0),
    searchKey: '',
    updatedAt: nowIso_(),
    deletedAt: ''
  };

  rec.searchKey = buildClientSearchKey_(rec);
  return rec;
}

/**
 * Acción API: CLIENTS_QUERY
 * Soporta búsqueda multi-palabra, filtros combinados, facetas y paginación real.
 */
function handleClientsQuery_(payload) {
  const params = payload || {};
  const page = Math.max(1, parseInt(params.page, 10) || 1);
  const pageSize = Math.min(
    CONFIG.MAX_PAGE_SIZE,
    Math.max(1, parseInt(params.pageSize, 10) || CONFIG.DEFAULT_PAGE_SIZE)
  );

  const qNormalized = normalizeText_(params.q || '');
  const qTokens = qNormalized ? qNormalized.split(' ').filter(Boolean) : [];
  const statusFilter = normalizeText_(params.serviceStatus || '');
  const advisorFilter = normalizeText_(params.assignedAdvisor || '');
  const yearFilter = params.entryYear ? parseInt(params.entryYear, 10) : null;
  const monthFilter = params.entryMonth ? parseInt(params.entryMonth, 10) : null;
  const balanceFilter = asString_(params.hasBalance).toLowerCase(); // 'positive' | 'zero'
  const sortBy = asString_(params.sortBy) || 'entryDate';
  const sortDir = asString_(params.sortDir).toLowerCase() === 'asc' ? 1 : -1;

  const crmSs = getCrmSpreadsheet_();
  const rawRows = readAllObjects_(crmSs, TABS.CLIENTS);

  // Facetas globales (sobre clientes activos) para contadores en filtros UI
  const facets = { byStatus: {}, byAdvisor: {}, byYear: {} };
  const matched = [];

  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    const st = asString_(r.serviceStatus) || 'Sin estado';
    const adv = cleanLegacyValue_(r.assignedAdvisor) || 'Sin asesor';
    const yr = asNumber_(r.entryYear, 0);

    facets.byStatus[st] = (facets.byStatus[st] || 0) + 1;
    facets.byAdvisor[adv] = (facets.byAdvisor[adv] || 0) + 1;
    if (yr > 0) facets.byYear[String(yr)] = (facets.byYear[String(yr)] || 0) + 1;

    if (statusFilter && statusFilter !== 'all' && normalizeText_(st) !== statusFilter) continue;
    if (advisorFilter && advisorFilter !== 'all' && normalizeText_(adv) !== advisorFilter) continue;
    if (yearFilter && yr !== yearFilter) continue;
    if (monthFilter && asNumber_(r.entryMonth, 0) !== monthFilter) continue;

    if (balanceFilter === 'positive' && asNumber_(r.balance, 0) <= 0) continue;
    if (balanceFilter === 'zero' && asNumber_(r.balance, 0) > 0) continue;

    if (qTokens.length > 0) {
      const sk = normalizeText_(r.searchKey) || buildClientSearchKey_(r);
      let allMatch = true;
      for (let t = 0; t < qTokens.length; t++) {
        if (sk.indexOf(qTokens[t]) === -1) {
          allMatch = false;
          break;
        }
      }
      if (!allMatch) continue;
    }

    matched.push(deserializeClientRow_(r));
  }

  // Ordenamiento seguro
  matched.sort(function (a, b) {
    let va;
    let vb;
    if (sortBy === 'fullName') {
      va = normalizeText_(a.fullName);
      vb = normalizeText_(b.fullName);
      return va < vb ? -1 * sortDir : (va > vb ? 1 * sortDir : 0);
    }
    if (sortBy === 'ltv' || sortBy === 'balance' || sortBy === 'adminCost') {
      va = asNumber_(a[sortBy], 0);
      vb = asNumber_(b[sortBy], 0);
      return (va - vb) * sortDir;
    }
    // Por defecto: entryDate o updatedAt (ISO string ordenable)
    va = asString_(a[sortBy] || a.entryDate);
    vb = asString_(b[sortBy] || b.entryDate);
    return va < vb ? -1 * sortDir : (va > vb ? 1 * sortDir : 0);
  });

  const total = matched.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;
  const items = matched.slice(start, start + pageSize);

  return {
    items: items,
    total: total,
    totalAllClients: rawRows.length,
    page: safePage,
    pageSize: pageSize,
    totalPages: totalPages,
    facets: facets
  };
}

/**
 * Acción API: CLIENTS_LITE
 * Índice liviano con caché para dropdowns buscables (Documentos, Facturación, Finanzas).
 */
function handleClientsLite_(payload) {
  const forceRefresh = Boolean(payload && payload.forceRefresh);
  const cache = CacheService.getScriptCache();

  if (!forceRefresh) {
    const cached = cache.get(CLIENTS_LITE_CACHE_KEY_);
    if (cached) {
      const parsed = safeJsonParse_(cached, null);
      if (parsed) return parsed;
    }
  }

  const crmSs = getCrmSpreadsheet_();
  const rawRows = readAllObjects_(crmSs, TABS.CLIENTS);
  const lite = rawRows.map(function (r) {
    return {
      id: asString_(r.id),
      fullName: asString_(r.fullName),
      documentType: cleanLegacyValue_(r.documentType) || 'CC',
      documentId: asString_(r.documentId),
      serviceStatus: asString_(r.serviceStatus),
      assignedAdvisor: cleanLegacyValue_(r.assignedAdvisor) || '',
      entryDate: asString_(r.entryDate),
      email: cleanLegacyValue_(r.email) || '',
      whatsapp: cleanLegacyValue_(r.whatsapp) || '',
      contractedServices: safeJsonParse_(r.contractedServicesJson, []),
      adminCost: asNumber_(r.adminCost, 0),
      discountPercentage: asNumber_(r.discountPercentage, 0),
      advisorCommissionPercentage: asNumber_(r.advisorCommissionPercentage, 0),
      advisorCommissionAmount: asNumber_(r.advisorCommissionAmount, 0),
      ltv: asNumber_(r.ltv, 0),
      balance: asNumber_(r.balance, 0)
    };
  });

  const serialized = JSON.stringify(lite);
  if (serialized.length < 95000) {
    cache.put(CLIENTS_LITE_CACHE_KEY_, serialized, CONFIG.CACHE_TTL_CLIENTS_LITE);
  }
  return lite;
}

/**
 * Acción API: CLIENT_GET_DETAIL
 * Une Clients + Client_Beneficiaries + Client_Credentials (+ facturas opcionales).
 */
function handleClientGetDetail_(payload, session) {
  const clientId = asString_(payload && payload.clientId);
  if (!clientId) {
    throw createApiError_('VALIDATION_ERROR', 'clientId es obligatorio.');
  }

  const crmSs = getCrmSpreadsheet_();
  const clients = readAllObjects_(crmSs, TABS.CLIENTS);
  let targetRow = null;
  for (let i = 0; i < clients.length; i++) {
    if (asString_(clients[i].id) === clientId) {
      targetRow = clients[i];
      break;
    }
  }
  if (!targetRow) {
    throw createApiError_('NOT_FOUND', 'Cliente no encontrado.');
  }

  const client = deserializeClientRow_(targetRow);
  const canDecrypt = session && (session.role === 'ADMIN' || session.role === 'OPERATOR');

  // Beneficiarios del cliente
  const allBenef = readAllObjects_(crmSs, TABS.CLIENT_BENEFICIARIES, { includeDeleted: true });
  client.beneficiaries = allBenef
    .filter(function (b) { return asString_(b.clientId) === clientId; })
    .map(function (b) {
      return {
        id: asString_(b.id),
        name: asString_(b.name),
        documentId: asString_(b.documentId),
        documentImageUrl: asString_(b.documentImageUrl) || undefined
      };
    });

  // Credenciales del cliente (descifradas solo para ADMIN/OPERATOR)
  const allCreds = readAllObjects_(crmSs, TABS.CLIENT_CREDENTIALS, { includeDeleted: true });
  client.credentials = allCreds
    .filter(function (c) { return asString_(c.clientId) === clientId; })
    .map(function (c) {
      return {
        id: asString_(c.id),
        entityId: asString_(c.entityId),
        entityType: asString_(c.entityType),
        entityName: asString_(c.entityName),
        username: asString_(c.username) || undefined,
        password: canDecrypt ? (decryptSecret_(c.passwordEncrypted) || undefined) : '********',
        registeredEmail: asString_(c.registeredEmail) || undefined,
        notes: asString_(c.notes) || undefined
      };
    });

  let invoices = [];
  if (payload && payload.includeInvoices) {
    invoices = collectClientInvoicesAcrossShards_(clientId);
  }

  return {
    client: client,
    invoices: invoices
  };
}

/**
 * Acción API: CLIENT_UPSERT
 * Crea o actualiza un cliente + sus beneficiarios y credenciales cifradas.
 */
function handleClientUpsert_(payload) {
  const input = (payload && payload.client) ? payload.client : payload;
  if (!input || typeof input !== 'object') {
    throw createApiError_('VALIDATION_ERROR', 'Datos del cliente requeridos.');
  }
  if (!asString_(input.fullName) && !asString_(input.documentId)) {
    throw createApiError_('VALIDATION_ERROR', 'Se requiere al menos fullName o documentId.');
  }

  const crmSs = getCrmSpreadsheet_();
  let existingRow = null;
  if (input.id) {
    const all = readAllObjects_(crmSs, TABS.CLIENTS);
    for (let i = 0; i < all.length; i++) {
      if (asString_(all[i].id) === asString_(input.id)) {
        existingRow = all[i];
        break;
      }
    }
  }

  const serialized = serializeClientRecord_(input, existingRow);
  const res = upsertObjectRow_(crmSs, TABS.CLIENTS, 'id', serialized);

  // Sincronizar beneficiarios si se enviaron en el payload
  if (Array.isArray(input.beneficiaries)) {
    const benefRows = input.beneficiaries.map(function (b) {
      return {
        id: asString_(b.id) || Utilities.getUuid(),
        clientId: serialized.id,
        name: asString_(b.name),
        documentId: asString_(b.documentId),
        documentImageUrl: asString_(b.documentImageUrl),
        updatedAt: nowIso_()
      };
    });
    replaceChildRowsByParent_(crmSs, TABS.CLIENT_BENEFICIARIES, 'clientId', serialized.id, benefRows);
  }

  // Sincronizar credenciales (cifrando contraseñas en reposo y preservando si llegan enmascaradas)
  if (Array.isArray(input.credentials)) {
    const existingCreds = readAllObjects_(crmSs, TABS.CLIENT_CREDENTIALS, { includeDeleted: true })
      .filter(function (ec) { return asString_(ec.clientId) === serialized.id; });
    const existingPassById = {};
    existingCreds.forEach(function (ec) {
      existingPassById[asString_(ec.id)] = asString_(ec.passwordEncrypted);
    });

    const credRows = input.credentials.map(function (c) {
      const credId = asString_(c.id) || Utilities.getUuid();
      const incomingPass = asString_(c.password);
      const encrypted = (incomingPass === '********' && existingPassById[credId])
        ? existingPassById[credId]
        : encryptSecret_(incomingPass);

      return {
        id: credId,
        clientId: serialized.id,
        entityId: asString_(c.entityId),
        entityType: asString_(c.entityType),
        entityName: asString_(c.entityName),
        username: asString_(c.username),
        passwordEncrypted: encrypted,
        registeredEmail: asString_(c.registeredEmail),
        notes: asString_(c.notes),
        updatedAt: nowIso_()
      };
    });
    replaceChildRowsByParent_(crmSs, TABS.CLIENT_CREDENTIALS, 'clientId', serialized.id, credRows);
  }

  invalidateClientsCache_();

  if (res.action === 'inserted') {
    const activeCount = readAllObjects_(crmSs, TABS.CLIENTS).length;
    updateShardStats_('CRM_MAIN', { rowCount: activeCount });
  }

  const clientOut = deserializeClientRow_(serialized);
  if (Array.isArray(input.beneficiaries)) clientOut.beneficiaries = input.beneficiaries;
  if (Array.isArray(input.credentials)) clientOut.credentials = input.credentials;

  return {
    action: res.action,
    client: clientOut
  };
}

/**
 * Acción API: CLIENTS_BULK_UPSERT
 * Importación por lote (deduplica por id o documentId si matchByDocumentId=true).
 */
function handleClientsBulkUpsert_(payload) {
  const clients = Array.isArray(payload && payload.clients) ? payload.clients : [];
  if (!clients.length) {
    return { inserted: 0, updated: 0, total: 0 };
  }
  if (clients.length > 1000) {
    throw createApiError_('VALIDATION_ERROR', 'Máximo 1000 clientes por lote. Divide la importación en bloques.');
  }

  const matchByDoc = Boolean(payload && payload.matchByDocumentId);
  const crmSs = getCrmSpreadsheet_();
  const existingRows = readAllObjects_(crmSs, TABS.CLIENTS);
  const byId = {};
  const byDoc = {};

  existingRows.forEach(function (r) {
    const id = asString_(r.id);
    const doc = asString_(r.documentId);
    if (id) byId[id] = r;
    if (doc) byDoc[doc] = r;
  });

  const records = clients.map(function (c) {
    let prev = null;
    if (c.id && byId[asString_(c.id)]) {
      prev = byId[asString_(c.id)];
    } else if (matchByDoc && c.documentId && byDoc[asString_(c.documentId)]) {
      prev = byDoc[asString_(c.documentId)];
    }
    return serializeClientRecord_(c, prev);
  });

  const stats = bulkUpsertObjectRows_(crmSs, TABS.CLIENTS, 'id', records);
  invalidateClientsCache_();

  const activeCount = readAllObjects_(crmSs, TABS.CLIENTS).length;
  updateShardStats_('CRM_MAIN', { rowCount: activeCount });

  return {
    inserted: stats.inserted,
    updated: stats.updated,
    total: activeCount
  };
}

/**
 * Acción API: CLIENT_DELETE (soft delete)
 */
function handleClientDelete_(payload) {
  const clientId = asString_(payload && payload.clientId);
  if (!clientId) {
    throw createApiError_('VALIDATION_ERROR', 'clientId es obligatorio.');
  }
  const crmSs = getCrmSpreadsheet_();
  const deleted = softDeleteByKey_(crmSs, TABS.CLIENTS, 'id', clientId);
  invalidateClientsCache_();

  if (deleted) {
    const activeCount = readAllObjects_(crmSs, TABS.CLIENTS).length;
    updateShardStats_('CRM_MAIN', { rowCount: activeCount });
  }
  return { clientId: clientId, deleted: deleted };
}

/**
 * Recalcula los campos materializados ltv y balance de un cliente a partir de
 * transacciones e invoices en los shards financieros activos.
 */
function recalculateClientFinancials_(clientId) {
  const cid = asString_(clientId);
  if (!cid) return null;

  const financeShards = listShards_().filter(function (s) {
    return s.domain === 'FINANCE' && s.spreadsheetId;
  });

  let ltv = 0;
  let balance = 0;

  financeShards.forEach(function (s) {
    try {
      const ss = openSpreadsheetMemo_(s.spreadsheetId);
      const txs = readAllObjects_(ss, TABS.TRANSACTIONS);
      txs.forEach(function (t) {
        if (asString_(t.clientId) === cid && asString_(t.type) === 'INCOME') {
          ltv += asNumber_(t.amount, 0);
        }
      });
      const invs = readAllObjects_(ss, TABS.INVOICES);
      invs.forEach(function (inv) {
        if (asString_(inv.clientId) === cid) {
          const st = asString_(inv.status);
          if (st === 'Pendiente' || st === 'Vencido') {
            balance += asNumber_(inv.totalAmount, 0);
          }
        }
      });
    } catch (_err) {
      // Continuar con otros años si un archivo no responde
    }
  });

  const crmSs = getCrmSpreadsheet_();
  patchRowFieldByKey_(crmSs, TABS.CLIENTS, 'id', cid, 'ltv', ltv);
  patchRowFieldByKey_(crmSs, TABS.CLIENTS, 'id', cid, 'balance', balance);
  patchRowFieldByKey_(crmSs, TABS.CLIENTS, 'id', cid, 'updatedAt', nowIso_());
  invalidateClientsCache_();

  return { clientId: cid, ltv: ltv, balance: balance };
}

/**
 * Recolecta facturas de un cliente recorriendo los shards financieros registrados.
 */
function collectClientInvoicesAcrossShards_(clientId) {
  const cid = asString_(clientId);
  const financeShards = listShards_().filter(function (s) {
    return s.domain === 'FINANCE' && s.spreadsheetId;
  });
  const list = [];

  financeShards.forEach(function (s) {
    try {
      const ss = openSpreadsheetMemo_(s.spreadsheetId);
      const invs = readAllObjects_(ss, TABS.INVOICES);
      invs.forEach(function (inv) {
        if (asString_(inv.clientId) === cid) {
          list.push(deserializeInvoiceRow_(inv));
        }
      });
    } catch (_err) {
      // Omitir shard inaccesible
    }
  });

  list.sort(function (a, b) {
    return asString_(b.date).localeCompare(asString_(a.date));
  });
  return list;
}
