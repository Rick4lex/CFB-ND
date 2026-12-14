/**
 * ============================================================================
 * 08_FinanceService.gs — Finanzas multi-año, Partida Doble, Facturas y Comisiones
 * ============================================================================
 *
 * Opera sobre archivos anuales CFBND_FINANCE_YYYY con soporte para:
 * - Rollups mensuales precalculados (Monthly_Rollups) para arrastrar saldos (carryover).
 * - Enrutamiento automático al año correspondiente al guardar movimientos o pagos.
 * - Creación automática del archivo del año nuevo si aún no existe.
 * - Reporte de comisiones en servidor respetando reglas por servicio del Asesor.
 */

function deserializeTransactionRow_(row) {
  const dateParts = parseDateParts_(row.date || row.isoDate);
  return {
    id: asString_(row.id),
    date: typeof row.date === 'number' && isFinite(row.date) ? row.date : dateParts.timestamp,
    isoDate: asString_(row.isoDate) || dateParts.isoDate,
    year: asNumber_(row.year, dateParts.year),
    month: asNumber_(row.month, dateParts.month),
    type: asString_(row.type) || 'EXPENSE',
    amount: asNumber_(row.amount, 0),
    description: asString_(row.description),
    categoryId: asString_(row.categoryId) || undefined,
    sourceAccountId: asString_(row.sourceAccountId),
    destinationAccountId: asString_(row.destinationAccountId) || undefined,
    clientId: asString_(row.clientId) || undefined,
    documentId: asString_(row.documentId) || undefined,
    createdAt: asString_(row.createdAt) || undefined,
    updatedAt: asString_(row.updatedAt) || undefined
  };
}

function serializeTransactionRecord_(input, existing) {
  const prev = existing || {};
  const type = asString_(input.type).toUpperCase();
  if (type !== 'INCOME' && type !== 'EXPENSE' && type !== 'TRANSFER') {
    throw createApiError_('VALIDATION_ERROR', 'Tipo de transacción inválido. Usa INCOME, EXPENSE o TRANSFER.');
  }

  const amount = asNumber_(input.amount, -1);
  if (amount < 0) {
    throw createApiError_('VALIDATION_ERROR', 'El monto de la transacción debe ser >= 0.');
  }

  const sourceAccountId = asString_(input.sourceAccountId);
  if (!sourceAccountId) {
    throw createApiError_('VALIDATION_ERROR', 'sourceAccountId es obligatorio.');
  }
  if (type === 'TRANSFER' && !asString_(input.destinationAccountId)) {
    throw createApiError_('VALIDATION_ERROR', 'destinationAccountId es obligatorio para transferencias.');
  }

  const dateParts = parseDateParts_(input.date || input.isoDate || prev.date || new Date());
  const id = asString_(input.id) || asString_(prev.id) || Utilities.getUuid();
  const description = asString_(input.description);
  const ts = nowIso_();

  return {
    id: id,
    date: dateParts.timestamp,
    isoDate: dateParts.isoDate,
    year: dateParts.year,
    month: dateParts.month,
    type: type,
    amount: amount,
    description: description,
    categoryId: asString_(input.categoryId),
    sourceAccountId: sourceAccountId,
    destinationAccountId: asString_(input.destinationAccountId),
    clientId: asString_(input.clientId),
    documentId: asString_(input.documentId),
    searchKey: buildSearchKey_([
      description,
      type,
      dateParts.isoDate,
      input.clientId,
      input.documentId,
      input.categoryId,
      sourceAccountId
    ]),
    createdAt: asString_(prev.createdAt) || ts,
    updatedAt: ts,
    deletedAt: ''
  };
}

const INVOICE_VALID_PAYER_TYPES_ = ['CLIENT', 'ADVISOR', 'OCCASIONAL'];
const INVOICE_VALID_SOURCES_ = ['DB', 'CSV'];

/**
 * Garantiza que la pestaña Invoices en un shard existente tenga las columnas
 * más recientes (payerName, payerType, source) sin alterar filas previas.
 */
function ensureInvoicesSheetSchema_(ss) {
  const expected = SCHEMAS[TABS.INVOICES];
  const sheet = ensureSheetWithHeaders_(ss, TABS.INVOICES, expected);
  const lastCol = Math.max(sheet.getLastColumn(), expected.length);
  const rawHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const currentHeaders = rawHeaders.map(function (h) { return asString_(h); });

  const expectedByLower = {};
  expected.forEach(function (col) {
    expectedByLower[col.toLowerCase()] = col;
  });

  let headersChanged = false;
  const normalized = currentHeaders.slice();

  for (let i = 0; i < normalized.length; i++) {
    const lower = normalized[i].toLowerCase();
    if (lower && expectedByLower[lower] && normalized[i] !== expectedByLower[lower]) {
      normalized[i] = expectedByLower[lower];
      headersChanged = true;
    }
  }

  expected.forEach(function (col) {
    if (normalized.indexOf(col) === -1) {
      const emptySlot = normalized.indexOf('');
      if (emptySlot !== -1) {
        normalized[emptySlot] = col;
      } else {
        normalized.push(col);
      }
      headersChanged = true;
    }
  });

  if (headersChanged) {
    sheet.getRange(1, 1, 1, normalized.length).setValues([normalized]);
    sheet.setFrozenRows(1);
    invalidateRowIndexCache_(ss, TABS.INVOICES, 'id');
  }
  return sheet;
}

function normalizeInvoicePayerType_(rawType, clientId) {
  const upper = asString_(rawType).toUpperCase();
  if (INVOICE_VALID_PAYER_TYPES_.indexOf(upper) !== -1) {
    return upper;
  }
  const cid = asString_(clientId);
  if (cid.indexOf('ADV:') === 0) return 'ADVISOR';
  if (cid.indexOf('OCC:') === 0 || cid.indexOf('EXT:') === 0) return 'OCCASIONAL';
  return 'CLIENT';
}

function isCrmClientPayer_(payerType, clientId) {
  const cid = asString_(clientId);
  if (!cid) return false;
  if (cid.indexOf('ADV:') === 0 || cid.indexOf('OCC:') === 0 || cid.indexOf('EXT:') === 0) {
    return false;
  }
  return normalizeInvoicePayerType_(payerType, cid) === 'CLIENT';
}

function derivePayerNameFallback_(payerName, clientId) {
  const direct = asString_(payerName);
  if (direct) return direct;
  const cid = asString_(clientId);
  if (cid.indexOf('OCC:') === 0 || cid.indexOf('EXT:') === 0) {
    return cid.slice(4).trim();
  }
  return '';
}

function deserializeInvoiceRow_(row) {
  const clientId = asString_(row.clientId);
  const payerType = normalizeInvoicePayerType_(row.payerType, clientId);
  const payerName = derivePayerNameFallback_(row.payerName, clientId);
  const rawSource = asString_(row.source).toUpperCase();
  const source = INVOICE_VALID_SOURCES_.indexOf(rawSource) !== -1 ? rawSource : 'DB';

  return {
    id: asString_(row.id),
    clientId: clientId,
    payerName: payerName || undefined,
    payerType: payerType,
    source: source,
    date: asString_(row.date),
    dueDate: asString_(row.dueDate),
    year: asNumber_(row.year, 0),
    month: asNumber_(row.month, 0),
    totalAmount: asNumber_(row.totalAmount, 0),
    status: asString_(row.status) || 'Pendiente',
    notes: asString_(row.notes) || undefined,
    items: safeJsonParse_(row.itemsJson, []),
    paymentTxId: asString_(row.paymentTxId) || undefined
  };
}

function serializeInvoiceRecord_(input, existing) {
  const prev = existing || {};
  const dateParts = parseDateParts_(input.date || prev.date || new Date());
  const dueParts = parseDateParts_(input.dueDate || prev.dueDate || dateParts.isoDate);
  const ts = nowIso_();

  let clientId = asString_(input.clientId !== undefined ? input.clientId : prev.clientId);
  const payerType = normalizeInvoicePayerType_(
    input.payerType !== undefined ? input.payerType : prev.payerType,
    clientId
  );
  const payerName = asString_(
    input.payerName !== undefined ? input.payerName : derivePayerNameFallback_(prev.payerName, clientId)
  ).slice(0, 160);

  if (!clientId && payerType === 'OCCASIONAL' && payerName) {
    clientId = 'OCC:' + payerName.slice(0, 80);
  } else if (clientId && payerType === 'ADVISOR' && clientId.indexOf('ADV:') !== 0) {
    clientId = 'ADV:' + clientId;
  }

  const rawSource = asString_(input.source !== undefined ? input.source : prev.source).toUpperCase();
  const source = INVOICE_VALID_SOURCES_.indexOf(rawSource) !== -1 ? rawSource : 'DB';

  return {
    id: asString_(input.id) || asString_(prev.id) || ('INV-' + dateParts.year + '-' + Utilities.getUuid().slice(0, 6).toUpperCase()),
    clientId: clientId,
    payerName: payerName,
    payerType: payerType,
    source: source,
    date: dateParts.isoDate,
    dueDate: dueParts.isoDate,
    year: dateParts.year,
    month: dateParts.month,
    totalAmount: asNumber_(input.totalAmount !== undefined ? input.totalAmount : prev.totalAmount, 0),
    status: asString_(input.status !== undefined ? input.status : prev.status) || 'Pendiente',
    notes: asString_(input.notes !== undefined ? input.notes : prev.notes),
    itemsJson: JSON.stringify(Array.isArray(input.items) ? input.items : safeJsonParse_(prev.itemsJson, [])),
    paymentTxId: asString_(input.paymentTxId !== undefined ? input.paymentTxId : prev.paymentTxId),
    createdAt: asString_(prev.createdAt) || ts,
    updatedAt: ts,
    deletedAt: ''
  };
}

/**
 * Reconstruye completamente Monthly_Rollups para un año dado y actualiza txCount en Registry_Shards.
 */
function rebuildMonthlyRollupsForYear_(year) {
  const validYear = validateYear_(year);
  const shardCtx = getFinanceShard_(validYear, { autoCreate: false });
  if (!shardCtx) return null;

  const txs = readAllObjects_(shardCtx.ss, TABS.TRANSACTIONS);
  const byMonth = {};

  for (let m = 1; m <= 12; m++) {
    const mm = m < 10 ? '0' + m : String(m);
    byMonth[m] = {
      monthKey: validYear + '-' + mm,
      year: validYear,
      month: m,
      totalIncome: 0,
      totalExpense: 0,
      netProfit: 0,
      txCount: 0,
      accountDeltas: {},
      categoryTotals: {}
    };
  }

  txs.forEach(function (t) {
    const m = asNumber_(t.month, parseDateParts_(t.date || t.isoDate).month);
    const bucket = byMonth[m];
    if (!bucket) return;

    const amount = asNumber_(t.amount, 0);
    const type = asString_(t.type);
    const src = asString_(t.sourceAccountId);
    const dst = asString_(t.destinationAccountId);
    const cat = asString_(t.categoryId);

    bucket.txCount++;

    if (type === 'INCOME') {
      bucket.totalIncome += amount;
      if (src) bucket.accountDeltas[src] = (bucket.accountDeltas[src] || 0) + amount;
      if (cat) bucket.categoryTotals[cat] = (bucket.categoryTotals[cat] || 0) + amount;
    } else if (type === 'EXPENSE') {
      bucket.totalExpense += amount;
      if (src) bucket.accountDeltas[src] = (bucket.accountDeltas[src] || 0) - amount;
      if (cat) bucket.categoryTotals[cat] = (bucket.categoryTotals[cat] || 0) + amount;
    } else if (type === 'TRANSFER') {
      if (src) bucket.accountDeltas[src] = (bucket.accountDeltas[src] || 0) - amount;
      if (dst) bucket.accountDeltas[dst] = (bucket.accountDeltas[dst] || 0) + amount;
    }

    bucket.netProfit = bucket.totalIncome - bucket.totalExpense;
  });

  const ts = nowIso_();
  const sheet = ensureSheetWithHeaders_(shardCtx.ss, TABS.MONTHLY_ROLLUPS);
  const headers = getSheetHeaders_(sheet, TABS.MONTHLY_ROLLUPS);

  const rollupRows = [];
  for (let m = 1; m <= 12; m++) {
    const b = byMonth[m];
    rollupRows.push(objectToSheetRow_({
      monthKey: b.monthKey,
      year: b.year,
      month: b.month,
      totalIncome: b.totalIncome,
      totalExpense: b.totalExpense,
      netProfit: b.netProfit,
      txCount: b.txCount,
      accountDeltasJson: JSON.stringify(b.accountDeltas),
      categoryTotalsJson: JSON.stringify(b.categoryTotals),
      updatedAt: ts
    }, headers));
  }

  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, headers.length).clearContent();
  }
  sheet.getRange(2, 1, rollupRows.length, headers.length).setValues(rollupRows);
  invalidateRowIndexCache_(shardCtx.ss, TABS.MONTHLY_ROLLUPS, 'monthKey');

  updateShardStats_('FINANCE_' + validYear, { txCount: txs.length, rowCount: txs.length });

  return {
    year: validYear,
    txCount: txs.length,
    monthsProcessed: 12
  };
}

/**
 * Acción API: FINANCE_DASHBOARD
 * Devuelve KPIs, carryover, serie mensual de 12 meses, saldos de cuentas y resumen de cartera.
 */
function handleFinanceDashboard_(payload) {
  const params = payload || {};
  const year = validateYear_(params.year || new Date().getFullYear());
  const monthParam = (params.month === 'ALL' || params.month === null || params.month === undefined || params.month === '')
    ? null
    : Math.min(12, Math.max(1, parseInt(params.month, 10) || 1));

  const masterSs = getMasterSpreadsheet_();
  const accounts = readAllObjects_(masterSs, TABS.ACCOUNTS).map(deserializeAccount_);
  const categories = readAllObjects_(masterSs, TABS.CATEGORIES).map(deserializeCategory_);
  const shardCtx = getFinanceShard_(year, { autoCreate: false });

  if (!shardCtx) {
    return {
      year: year,
      month: monthParam,
      shardExists: false,
      summary: {
        carryover: 0,
        totalIncome: 0,
        totalExpense: 0,
        netProfit: 0,
        liquidBalance: 0,
        totalBalance: 0,
        txCount: 0,
        pendingInvoicesCount: 0,
        pendingInvoicesTotal: 0
      },
      accountBalances: accounts.map(function (a) { return Object.assign({}, a, { currentBalance: a.initialBalance }); }),
      categoryBreakdown: {},
      monthlySeries: [],
      recentTransactions: []
    };
  }

  // Saldos iniciales del año (openingBalances del shard o initialBalance de la cuenta)
  const openingMap = shardCtx.meta.openingBalances || {};
  const runningBalances = {};
  accounts.forEach(function (acc) {
    runningBalances[acc.id] = openingMap[acc.id] !== undefined
      ? asNumber_(openingMap[acc.id], 0)
      : asNumber_(acc.initialBalance, 0);
  });

  // Leer rollups (si no existen todavía y hay transacciones, reconstruir)
  let rollups = readAllObjects_(shardCtx.ss, TABS.MONTHLY_ROLLUPS, { includeDeleted: true });
  const txs = readAllObjects_(shardCtx.ss, TABS.TRANSACTIONS).map(deserializeTransactionRow_);
  if (rollups.length === 0 && txs.length > 0) {
    rebuildMonthlyRollupsForYear_(year);
    rollups = readAllObjects_(shardCtx.ss, TABS.MONTHLY_ROLLUPS, { includeDeleted: true });
  }

  const rollupByMonth = {};
  rollups.forEach(function (r) {
    rollupByMonth[asNumber_(r.month, 0)] = {
      month: asNumber_(r.month, 0),
      income: asNumber_(r.totalIncome, 0),
      expense: asNumber_(r.totalExpense, 0),
      netProfit: asNumber_(r.netProfit, 0),
      txCount: asNumber_(r.txCount, 0),
      accountDeltas: safeJsonParse_(r.accountDeltasJson, {}),
      categoryTotals: safeJsonParse_(r.categoryTotalsJson, {})
    };
  });

  // Calcular carryover hasta el inicio del mes seleccionado
  const cutoffCarryoverMonth = monthParam ? (monthParam - 1) : 0;
  for (let m = 1; m <= cutoffCarryoverMonth; m++) {
    const rb = rollupByMonth[m];
    if (!rb) continue;
    Object.keys(rb.accountDeltas).forEach(function (accId) {
      runningBalances[accId] = asNumber_(runningBalances[accId], 0) + asNumber_(rb.accountDeltas[accId], 0);
    });
  }

  let carryover = 0;
  accounts.forEach(function (acc) {
    if (acc.isLiquidCash) carryover += asNumber_(runningBalances[acc.id], 0);
  });

  // Acumular periodo seleccionado (1 mes o todo el año)
  const startMonth = monthParam || 1;
  const endMonth = monthParam || 12;
  let totalIncome = 0;
  let totalExpense = 0;
  let periodTxCount = 0;
  const categoryBreakdown = {};

  for (let m = startMonth; m <= endMonth; m++) {
    const rb = rollupByMonth[m];
    if (!rb) continue;
    totalIncome += rb.income;
    totalExpense += rb.expense;
    periodTxCount += rb.txCount;

    Object.keys(rb.accountDeltas).forEach(function (accId) {
      runningBalances[accId] = asNumber_(runningBalances[accId], 0) + asNumber_(rb.accountDeltas[accId], 0);
    });
    Object.keys(rb.categoryTotals).forEach(function (catId) {
      categoryBreakdown[catId] = (categoryBreakdown[catId] || 0) + asNumber_(rb.categoryTotals[catId], 0);
    });
  }

  let liquidBalance = 0;
  let totalBalance = 0;
  const accountBalances = accounts.map(function (acc) {
    const bal = asNumber_(runningBalances[acc.id], 0);
    if (acc.isLiquidCash) liquidBalance += bal;
    totalBalance += bal;
    return Object.assign({}, acc, { balance: bal });
  });

  // Serie mensual de 12 meses para gráficos
  const monthlySeries = [];
  for (let m = 1; m <= 12; m++) {
    const rb = rollupByMonth[m];
    monthlySeries.push({
      month: m,
      income: rb ? rb.income : 0,
      expense: rb ? rb.expense : 0,
      netProfit: rb ? rb.netProfit : 0,
      txCount: rb ? rb.txCount : 0
    });
  }

  // Resumen de cuentas por cobrar del año
  const invoices = readAllObjects_(shardCtx.ss, TABS.INVOICES).map(deserializeInvoiceRow_);
  let pendingInvoicesCount = 0;
  let pendingInvoicesTotal = 0;
  invoices.forEach(function (inv) {
    if (inv.status === 'Pendiente' || inv.status === 'Vencido') {
      pendingInvoicesCount++;
      pendingInvoicesTotal += asNumber_(inv.totalAmount, 0);
    }
  });

  // Transacciones recientes del periodo
  const periodTxs = txs
    .filter(function (t) { return !monthParam || t.month === monthParam; })
    .sort(function (a, b) { return b.date - a.date; });

  return {
    year: year,
    month: monthParam,
    shardExists: true,
    shardMeta: shardCtx.meta,
    summary: {
      carryover: carryover,
      totalIncome: totalIncome,
      totalExpense: totalExpense,
      netProfit: totalIncome - totalExpense,
      liquidBalance: liquidBalance,
      totalBalance: totalBalance,
      txCount: periodTxCount,
      pendingInvoicesCount: pendingInvoicesCount,
      pendingInvoicesTotal: pendingInvoicesTotal
    },
    accountBalances: accountBalances,
    categoryBreakdown: categoryBreakdown,
    categoriesCount: categories.length,
    monthlySeries: monthlySeries,
    recentTransactions: periodTxs.slice(0, 50)
  };
}

/**
 * Acción API: FINANCE_QUERY
 * Búsqueda, filtrado y paginación de transacciones en un año fiscal.
 */
function handleFinanceQuery_(payload) {
  const params = payload || {};
  const year = validateYear_(params.year || new Date().getFullYear());
  const page = Math.max(1, parseInt(params.page, 10) || 1);
  const pageSize = Math.min(CONFIG.MAX_PAGE_SIZE, Math.max(1, parseInt(params.pageSize, 10) || CONFIG.DEFAULT_PAGE_SIZE));

  const shardCtx = getFinanceShard_(year, { autoCreate: false });
  if (!shardCtx) {
    return {
      year: year,
      shardExists: false,
      items: [],
      total: 0,
      page: 1,
      pageSize: pageSize,
      totalPages: 1,
      totals: { income: 0, expense: 0, transfer: 0, net: 0 }
    };
  }

  const monthFilter = params.month && params.month !== 'ALL' ? parseInt(params.month, 10) : null;
  const typeFilter = asString_(params.type).toUpperCase();
  const accountFilter = asString_(params.accountId);
  const categoryFilter = asString_(params.categoryId);
  const clientFilter = asString_(params.clientId);
  const fromDate = asString_(params.fromDate);
  const toDate = asString_(params.toDate);
  const qTokens = normalizeText_(params.q || '').split(' ').filter(Boolean);

  const rawRows = readAllObjects_(shardCtx.ss, TABS.TRANSACTIONS);
  const filtered = [];
  const totals = { income: 0, expense: 0, transfer: 0, net: 0 };

  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    const tx = deserializeTransactionRow_(r);

    if (monthFilter && tx.month !== monthFilter) continue;
    if (typeFilter && typeFilter !== 'ALL' && tx.type !== typeFilter) continue;
    if (accountFilter && tx.sourceAccountId !== accountFilter && tx.destinationAccountId !== accountFilter) continue;
    if (categoryFilter && tx.categoryId !== categoryFilter) continue;
    if (clientFilter && tx.clientId !== clientFilter) continue;
    if (fromDate && tx.isoDate < fromDate) continue;
    if (toDate && tx.isoDate > toDate) continue;

    if (qTokens.length > 0) {
      const sk = normalizeText_(r.searchKey) || normalizeText_(tx.description + ' ' + tx.isoDate);
      let ok = true;
      for (let t = 0; t < qTokens.length; t++) {
        if (sk.indexOf(qTokens[t]) === -1) { ok = false; break; }
      }
      if (!ok) continue;
    }

    if (tx.type === 'INCOME') totals.income += tx.amount;
    else if (tx.type === 'EXPENSE') totals.expense += tx.amount;
    else if (tx.type === 'TRANSFER') totals.transfer += tx.amount;

    filtered.push(tx);
  }

  totals.net = totals.income - totals.expense;
  filtered.sort(function (a, b) { return b.date - a.date; });

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;

  return {
    year: year,
    shardExists: true,
    items: filtered.slice(start, start + pageSize),
    total: total,
    page: safePage,
    pageSize: pageSize,
    totalPages: totalPages,
    totals: totals
  };
}

/**
 * Acción API: FINANCE_UPSERT_TX
 * Guarda una transacción en el shard del año correspondiente (auto-creando año si falta).
 */
function handleFinanceUpsertTx_(payload) {
  const input = (payload && payload.transaction) ? payload.transaction : payload;
  if (!input || typeof input !== 'object') {
    throw createApiError_('VALIDATION_ERROR', 'Objeto transaction obligatorio.');
  }

  const targetDateParts = parseDateParts_(input.date || input.isoDate || new Date());
  const targetYear = targetDateParts.year;
  const previousYear = payload && payload.previousYear ? parseInt(payload.previousYear, 10) : null;

  const shardCtx = getFinanceShard_(targetYear, { autoCreate: true, origin: 'AUTO' });
  let existing = null;
  if (input.id) {
    const all = readAllObjects_(shardCtx.ss, TABS.TRANSACTIONS);
    for (let i = 0; i < all.length; i++) {
      if (asString_(all[i].id) === asString_(input.id)) {
        existing = all[i];
        break;
      }
    }
  }

  const serialized = serializeTransactionRecord_(input, existing);
  const res = upsertObjectRow_(shardCtx.ss, TABS.TRANSACTIONS, 'id', serialized);

  // Si la transacción cambió de año, hacer soft-delete en el año anterior y recalcular rollups
  if (previousYear && previousYear !== targetYear && input.id) {
    const prevShard = getFinanceShard_(previousYear, { autoCreate: false });
    if (prevShard) {
      softDeleteByKey_(prevShard.ss, TABS.TRANSACTIONS, 'id', asString_(input.id));
      rebuildMonthlyRollupsForYear_(previousYear);
    }
  }

  rebuildMonthlyRollupsForYear_(targetYear);

  if (serialized.clientId) {
    recalculateClientFinancials_(serialized.clientId);
  }

  return {
    action: res.action,
    year: targetYear,
    transaction: deserializeTransactionRow_(serialized)
  };
}

/**
 * Acción API: FINANCE_DELETE_TX (soft delete)
 */
function handleFinanceDeleteTx_(payload) {
  const id = asString_(payload && payload.id);
  const year = validateYear_(payload && payload.year);
  if (!id) {
    throw createApiError_('VALIDATION_ERROR', 'id de transacción obligatorio.');
  }

  const shardCtx = getFinanceShard_(year, { autoCreate: false });
  if (!shardCtx) {
    throw createApiError_('SHARD_NOT_FOUND', 'No existe el archivo financiero del año ' + year);
  }

  // Detectar clientId antes de eliminar para recalcular LTV
  let affectedClientId = '';
  const all = readAllObjects_(shardCtx.ss, TABS.TRANSACTIONS);
  for (let i = 0; i < all.length; i++) {
    if (asString_(all[i].id) === id) {
      affectedClientId = asString_(all[i].clientId);
      break;
    }
  }

  const deleted = softDeleteByKey_(shardCtx.ss, TABS.TRANSACTIONS, 'id', id);
  if (deleted) {
    rebuildMonthlyRollupsForYear_(year);
    if (affectedClientId) {
      recalculateClientFinancials_(affectedClientId);
    }
  }

  return { id: id, year: year, deleted: deleted };
}

/**
 * Acción API: INVOICES_QUERY
 */
function handleInvoicesQuery_(payload) {
  const params = payload || {};
  const year = validateYear_(params.year || new Date().getFullYear());
  const statusFilter = asString_(params.status);
  const clientFilter = asString_(params.clientId);
  const payerTypeFilter = asString_(params.payerType).toUpperCase();

  const shardCtx = getFinanceShard_(year, { autoCreate: false });
  if (!shardCtx) {
    return { year: year, shardExists: false, items: [], total: 0 };
  }

  ensureInvoicesSheetSchema_(shardCtx.ss);

  const items = readAllObjects_(shardCtx.ss, TABS.INVOICES)
    .map(deserializeInvoiceRow_)
    .filter(function (inv) {
      if (statusFilter && statusFilter !== 'ALL' && inv.status !== statusFilter) return false;
      if (clientFilter && inv.clientId !== clientFilter) return false;
      if (payerTypeFilter && payerTypeFilter !== 'ALL' && inv.payerType !== payerTypeFilter) return false;
      return true;
    })
    .sort(function (a, b) { return asString_(b.date).localeCompare(asString_(a.date)); });

  return {
    year: year,
    shardExists: true,
    items: items,
    total: items.length
  };
}

/**
 * Acción API: INVOICE_UPSERT
 * Soporta clientes CRM (CLIENT), asesores (ADVISOR) y deudores ocasionales (OCCASIONAL)
 * sin crear ni modificar registros en la base de datos de Clientes para no-clientes.
 */
function handleInvoiceUpsert_(payload) {
  const input = (payload && payload.invoice) ? payload.invoice : payload;
  if (!input || (!asString_(input.clientId) && !asString_(input.payerName))) {
    throw createApiError_('VALIDATION_ERROR', 'El pagador (clientId o payerName) es obligatorio en la factura.');
  }

  const dateParts = parseDateParts_(input.date || new Date());
  const shardCtx = getFinanceShard_(dateParts.year, { autoCreate: true, origin: 'AUTO' });
  ensureInvoicesSheetSchema_(shardCtx.ss);

  let existing = null;
  if (input.id) {
    const all = readAllObjects_(shardCtx.ss, TABS.INVOICES);
    for (let i = 0; i < all.length; i++) {
      if (asString_(all[i].id) === asString_(input.id)) {
        existing = all[i];
        break;
      }
    }
  }

  const serialized = serializeInvoiceRecord_(input, existing);
  const res = upsertObjectRow_(shardCtx.ss, TABS.INVOICES, 'id', serialized);

  if (isCrmClientPayer_(serialized.payerType, serialized.clientId)) {
    recalculateClientFinancials_(serialized.clientId);
  }

  return {
    action: res.action,
    year: dateParts.year,
    invoice: deserializeInvoiceRow_(serialized)
  };
}

/**
 * Acción API: INVOICE_MARK_PAID
 * Marca una factura como Pagado y registra atómicamente el ingreso en Transactions.
 */
function handleInvoiceMarkPaid_(payload) {
  const invoiceId = asString_(payload && payload.invoiceId);
  const invoiceYear = validateYear_(payload && payload.year || new Date().getFullYear());
  const sourceAccountId = asString_(payload && payload.sourceAccountId);
  const categoryId = asString_(payload && payload.categoryId);
  const paymentDate = payload && payload.paymentDate ? payload.paymentDate : new Date();

  if (!invoiceId || !sourceAccountId) {
    throw createApiError_('VALIDATION_ERROR', 'invoiceId y sourceAccountId son obligatorios.');
  }

  const invShard = getFinanceShard_(invoiceYear, { autoCreate: false });
  if (!invShard) {
    throw createApiError_('SHARD_NOT_FOUND', 'Archivo financiero no encontrado para el año ' + invoiceYear);
  }

  ensureInvoicesSheetSchema_(invShard.ss);

  const allInvs = readAllObjects_(invShard.ss, TABS.INVOICES);
  let targetInv = null;
  for (let i = 0; i < allInvs.length; i++) {
    if (asString_(allInvs[i].id) === invoiceId) {
      targetInv = allInvs[i];
      break;
    }
  }
  if (!targetInv) {
    throw createApiError_('NOT_FOUND', 'Factura no encontrada: ' + invoiceId);
  }

  if (asString_(targetInv.status) === 'Pagado' && asString_(targetInv.paymentTxId)) {
    return {
      alreadyPaid: true,
      invoice: deserializeInvoiceRow_(targetInv)
    };
  }

  const invClientId = asString_(targetInv.clientId);
  const invPayerType = normalizeInvoicePayerType_(targetInv.payerType, invClientId);
  const invPayerName = derivePayerNameFallback_(targetInv.payerName, invClientId);
  const isCrmClient = isCrmClientPayer_(invPayerType, invClientId);

  const payParts = parseDateParts_(paymentDate);
  const txShard = getFinanceShard_(payParts.year, { autoCreate: true, origin: 'AUTO' });

  const defaultDesc = invPayerName
    ? ('Pago cuenta de cobro ' + invoiceId + ' · ' + invPayerName)
    : ('Pago cuenta de cobro ' + invoiceId);

  const txSerialized = serializeTransactionRecord_({
    date: payParts.timestamp,
    type: 'INCOME',
    amount: asNumber_(targetInv.totalAmount, 0),
    description: asString_(payload.description) || defaultDesc,
    categoryId: categoryId,
    sourceAccountId: sourceAccountId,
    clientId: isCrmClient ? invClientId : '',
    documentId: invoiceId
  });

  upsertObjectRow_(txShard.ss, TABS.TRANSACTIONS, 'id', txSerialized);
  rebuildMonthlyRollupsForYear_(payParts.year);

  const updatedInv = serializeInvoiceRecord_({
    status: 'Pagado',
    paymentTxId: txSerialized.id
  }, targetInv);
  upsertObjectRow_(invShard.ss, TABS.INVOICES, 'id', updatedInv);

  if (isCrmClient) {
    recalculateClientFinancials_(updatedInv.clientId);
  }

  return {
    alreadyPaid: false,
    invoice: deserializeInvoiceRow_(updatedInv),
    transaction: deserializeTransactionRow_(txSerialized)
  };
}

/**
 * Acción API: COMMISSIONS_REPORT
 * Calcula comisiones en servidor respetando reglas por servicio del Asesor + base por defecto.
 */
function handleCommissionsReport_(payload) {
  const params = payload || {};
  const advisorFilter = asString_(params.advisorId);
  const fromDate = asString_(params.fromDate);
  const toDate = asString_(params.toDate);
  const statusFilter = normalizeText_(params.serviceStatus || '');

  const masterSs = getMasterSpreadsheet_();
  const advisors = readAllObjects_(masterSs, TABS.ADVISORS).map(deserializeAdvisor_);
  const catalog = readAllObjects_(masterSs, TABS.CATALOG_SERVICES).map(deserializeCatalogService_);
  const crmSs = getCrmSpreadsheet_();
  const clients = readAllObjects_(crmSs, TABS.CLIENTS).map(deserializeClientRow_);

  const catalogById = {};
  catalog.forEach(function (srv) { catalogById[srv.id] = srv; });

  const advisorByKey = {};
  advisors.forEach(function (adv) {
    advisorByKey[adv.id] = adv;
    advisorByKey[normalizeText_(adv.name)] = adv;
  });

  const rows = [];
  let grandTotalBase = 0;
  let grandTotalCommission = 0;

  clients.forEach(function (c) {
    if (!c.assignedAdvisor) return;
    if (fromDate && c.entryDate && c.entryDate < fromDate) return;
    if (toDate && c.entryDate && c.entryDate > toDate) return;
    if (statusFilter && statusFilter !== 'all' && normalizeText_(c.serviceStatus) !== statusFilter) return;

    const adv = advisorByKey[c.assignedAdvisor] || advisorByKey[normalizeText_(c.assignedAdvisor)];
    if (advisorFilter && advisorFilter !== 'ALL') {
      const matchesId = adv && adv.id === advisorFilter;
      const matchesRaw = normalizeText_(c.assignedAdvisor) === normalizeText_(advisorFilter);
      if (!matchesId && !matchesRaw) return;
    }

    const baseDefault = adv
      ? adv.defaultCommissionBase
      : { commissionType: 'percentage', commissionValue: asNumber_(c.advisorCommissionPercentage, 0) };

    const rulesByService = {};
    if (adv && Array.isArray(adv.serviceCommissions)) {
      adv.serviceCommissions.forEach(function (r) {
        rulesByService[asString_(r.serviceId)] = r;
      });
    }

    const services = Array.isArray(c.contractedServices) ? c.contractedServices : [];
    const discountMultiplier = 1 - (asNumber_(c.discountPercentage, 0) / 100);
    let clientBaseTotal = 0;
    let clientCommissionTotal = 0;
    const serviceBreakdown = [];

    if (services.length > 0) {
      services.forEach(function (srvId) {
        const srv = catalogById[srvId];
        const rawPrice = srv ? asNumber_(srv.basePrice, 0) : 0;
        const netPrice = Math.max(0, rawPrice * discountMultiplier);
        const rule = rulesByService[srvId] || baseDefault;
        const comm = rule.commissionType === 'fixed'
          ? asNumber_(rule.commissionValue, 0)
          : netPrice * (asNumber_(rule.commissionValue, 0) / 100);

        clientBaseTotal += netPrice;
        clientCommissionTotal += comm;
        serviceBreakdown.push({
          serviceId: srvId,
          serviceName: srv ? srv.name : srvId,
          netPrice: netPrice,
          ruleType: rule.commissionType,
          ruleValue: rule.commissionValue,
          commission: comm
        });
      });
    } else if (asNumber_(c.adminCost, 0) > 0) {
      const netAdmin = Math.max(0, asNumber_(c.adminCost, 0) * discountMultiplier);
      clientBaseTotal = netAdmin;
      clientCommissionTotal = baseDefault.commissionType === 'fixed'
        ? asNumber_(baseDefault.commissionValue, 0)
        : netAdmin * (asNumber_(baseDefault.commissionValue, 0) / 100);
    }

    grandTotalBase += clientBaseTotal;
    grandTotalCommission += clientCommissionTotal;

    rows.push({
      clientId: c.id,
      clientName: c.fullName,
      documentId: c.documentId,
      entryDate: c.entryDate,
      serviceStatus: c.serviceStatus,
      advisorId: adv ? adv.id : c.assignedAdvisor,
      advisorName: adv ? adv.name : c.assignedAdvisor,
      baseAmount: clientBaseTotal,
      commissionAmount: clientCommissionTotal,
      services: serviceBreakdown
    });
  });

  return {
    items: rows,
    totalClients: rows.length,
    grandTotalBase: grandTotalBase,
    grandTotalCommission: grandTotalCommission
  };
}

/**
 * Acción API (ADMIN): FINANCE_REBUILD_ROLLUPS
 */
function handleFinanceRebuildRollups_(payload) {
  const year = validateYear_(payload && payload.year || new Date().getFullYear());
  return rebuildMonthlyRollupsForYear_(year);
}
