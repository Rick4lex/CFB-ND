/**
 * ============================================================================
 * 10_Code.gs — Punto de entrada Web App (doGet / doPost) y Router de acciones
 * ============================================================================
 *
 * Todas las llamadas del frontend deben enviarse por POST con:
 * - Header: Content-Type: text/plain;charset=utf-8 (evita preflight CORS en GAS)
 * - Body JSON: { token: string, action: string, payload?: object, requestId?: string }
 */

const ACTION_REGISTRY_ = {
  // --- Autenticación y tokens ---
  AUTH_VERIFY:           { minRole: 'VIEWER',   useLock: false, handler: handleAuthVerify_ },
  TOKENS_LIST:           { minRole: 'ADMIN',    useLock: false, handler: handleTokensList_ },
  TOKEN_CREATE:          { minRole: 'ADMIN',    useLock: true,  handler: handleTokenCreate_ },
  TOKEN_REVOKE:          { minRole: 'ADMIN',    useLock: true,  handler: handleTokenRevoke_ },

  // --- Gestión de Shards (Multi-archivo / Finanzas anuales) ---
  SHARDS_LIST:           { minRole: 'VIEWER',   useLock: false, handler: handleShardsList_ },
  SHARDS_CREATE_YEAR:    { minRole: 'ADMIN',    useLock: true,  handler: handleShardsCreateYear_ },
  SHARDS_LINK_MANUAL:    { minRole: 'ADMIN',    useLock: true,  handler: handleShardsLinkManual_ },

  // --- Catálogos Maestros (CFBND_MASTER_CONFIG) ---
  MASTERS_GET:           { minRole: 'VIEWER',   useLock: false, handler: handleMastersGet_ },
  MASTER_UPSERT:         { minRole: 'ADMIN',    useLock: true,  handler: handleMasterUpsert_ },
  MASTER_BULK_UPSERT:    { minRole: 'ADMIN',    useLock: true,  handler: handleMasterBulkUpsert_ },
  MASTER_DELETE:         { minRole: 'ADMIN',    useLock: true,  handler: handleMasterDelete_ },
  GLOBAL_CONFIG_UPDATE:  { minRole: 'ADMIN',    useLock: true,  handler: handleGlobalConfigUpdate_ },

  // --- CRM Clientes (CFBND_CRM_DB) ---
  CLIENTS_QUERY:         { minRole: 'VIEWER',   useLock: false, handler: handleClientsQuery_ },
  CLIENTS_LITE:          { minRole: 'VIEWER',   useLock: false, handler: handleClientsLite_ },
  CLIENT_GET_DETAIL:     { minRole: 'VIEWER',   useLock: false, handler: handleClientGetDetail_ },
  CLIENT_UPSERT:         { minRole: 'OPERATOR', useLock: true,  handler: handleClientUpsert_ },
  CLIENTS_BULK_UPSERT:   { minRole: 'OPERATOR', useLock: true,  handler: handleClientsBulkUpsert_ },
  CLIENT_DELETE:         { minRole: 'ADMIN',    useLock: true,  handler: handleClientDelete_ },

  // --- Finanzas Multi-Año, Facturas y Comisiones (CFBND_FINANCE_YYYY) ---
  FINANCE_DASHBOARD:     { minRole: 'VIEWER',   useLock: false, handler: handleFinanceDashboard_ },
  FINANCE_QUERY:         { minRole: 'VIEWER',   useLock: false, handler: handleFinanceQuery_ },
  FINANCE_UPSERT_TX:     { minRole: 'OPERATOR', useLock: true,  handler: handleFinanceUpsertTx_ },
  FINANCE_DELETE_TX:     { minRole: 'OPERATOR', useLock: true,  handler: handleFinanceDeleteTx_ },
  FINANCE_REBUILD_ROLLUPS: { minRole: 'ADMIN',  useLock: true,  handler: handleFinanceRebuildRollups_ },

  INVOICES_QUERY:        { minRole: 'VIEWER',   useLock: false, handler: handleInvoicesQuery_ },
  INVOICE_UPSERT:        { minRole: 'OPERATOR', useLock: true,  handler: handleInvoiceUpsert_ },
  INVOICE_MARK_PAID:     { minRole: 'OPERATOR', useLock: true,  handler: handleInvoiceMarkPaid_ },

  COMMISSIONS_REPORT:         { minRole: 'VIEWER',   useLock: false, handler: handleCommissionsReport_ },

  // --- Portafolio Interno Apps CodeFaker (CFBND_MASTER_CONFIG / CodeFakerApps) ---
  CODEFAKER_APPS_LIST:        { minRole: 'VIEWER',   useLock: false, handler: handleCodeFakerAppsList_ },
  CODEFAKER_APP_UPSERT:       { minRole: 'OPERATOR', useLock: true,  handler: handleCodeFakerAppUpsert_ },
  CODEFAKER_APPS_BULK_UPSERT: { minRole: 'ADMIN',    useLock: true,  handler: handleCodeFakerAppsBulkUpsert_ },
  CODEFAKER_APP_DELETE:       { minRole: 'ADMIN',    useLock: true,  handler: handleCodeFakerAppDelete_ },
  CODEFAKER_FETCH_OG:         { minRole: 'OPERATOR', useLock: false, handler: handleCodeFakerFetchOg_ },

  // --- Blog / Novedades (CFBND_MASTER_CONFIG / BlogPosts) ---
  BLOG_PUBLIC_LIST:           { isPublic: true,      useLock: false, handler: handleBlogPublicList_ },
  BLOG_PUBLIC_GET:            { isPublic: true,      useLock: false, handler: handleBlogPublicGet_ },
  BLOG_ADMIN_LIST:            { minRole: 'VIEWER',   useLock: false, handler: handleBlogAdminList_ },
  BLOG_UPSERT:                { minRole: 'OPERATOR', useLock: true,  handler: handleBlogUpsert_ },
  BLOG_DELETE:                { minRole: 'ADMIN',    useLock: true,  handler: handleBlogDelete_ }
};

/**
 * Health check liviano sin exponer datos internos ni IDs de Drive.
 */
function doGet() {
  return jsonResponse_({
    ok: true,
    service: 'cfbnd-gas-api',
    version: CONFIG.API_VERSION,
    serverTime: nowIso_()
  });
}

/**
 * Router RPC autenticado para todas las lecturas y escrituras desde la web.
 */
function doPost(e) {
  const startedAt = Date.now();
  let requestId = '';
  let actionName = '';
  let lock = null;

  try {
    const body = parseRequestBody_(e);
    requestId = asString_(body.requestId) || Utilities.getUuid().slice(0, 8);
    actionName = asString_(body.action).toUpperCase();

    if (!actionName || !ACTION_REGISTRY_[actionName]) {
      throw createApiError_('UNKNOWN_ACTION', 'Acción no reconocida: ' + actionName);
    }

    const route = ACTION_REGISTRY_[actionName];
    let session = { tokenId: '', label: 'Public Visitor', role: 'PUBLIC' };
    if (!route.isPublic) {
      session = authenticateToken_(body.token);
      requireRole_(session, route.minRole);
    }

    if (route.useLock) {
      lock = LockService.getScriptLock();
      const acquired = lock.tryLock(CONFIG.LOCK_TIMEOUT_MS);
      if (!acquired) {
        throw createApiError_(
          'CONCURRENCY_TIMEOUT',
          'El servidor está procesando otra escritura. Intenta de nuevo en unos segundos.'
        );
      }
    }

    const data = route.handler(body.payload || {}, session);

    return jsonResponse_({
      ok: true,
      data: data,
      meta: {
        requestId: requestId,
        action: actionName,
        role: session.role,
        durationMs: Date.now() - startedAt
      }
    });
  } catch (err) {
    const isControlled = Boolean(err && err.apiCode);
    if (!isControlled) {
      console.error('Unhandled GAS error [' + actionName + ']:', err && err.stack ? err.stack : err);
    }
    return jsonResponse_({
      ok: false,
      error: {
        code: isControlled ? err.apiCode : 'INTERNAL_ERROR',
        message: isControlled ? err.message : 'Error interno procesando la solicitud.'
      },
      meta: {
        requestId: requestId,
        action: actionName,
        durationMs: Date.now() - startedAt
      }
    });
  } finally {
    if (lock) {
      try {
        lock.releaseLock();
      } catch (_ignore) {
        // Ignorar si ya fue liberado
      }
    }
  }
}
