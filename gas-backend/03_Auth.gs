/**
 * ============================================================================
 * 03_Auth.gs — Autenticación por tokens con hash SHA-256 con sal y RBAC
 * ============================================================================
 */

const ROLE_WEIGHT_ = {
  VIEWER: 1,
  OPERATOR: 2,
  ADMIN: 3
};

function getAuthCacheEpoch_() {
  return PropertiesService.getScriptProperties().getProperty('AUTH_CACHE_EPOCH') || '1';
}

function bumpAuthCacheEpoch_() {
  const next = String(Date.now());
  PropertiesService.getScriptProperties().setProperty('AUTH_CACHE_EPOCH', next);
}

/**
 * Autentica un token enviado en el cuerpo del POST.
 * Usa caché efímera por huella del token + epoch para invalidación instantánea al revocar.
 */
function authenticateToken_(rawToken) {
  const token = asString_(rawToken);
  if (!token || token.length < 8) {
    throw createApiError_('UNAUTHORIZED', 'Token de acceso requerido o inválido.');
  }

  const cache = CacheService.getScriptCache();
  const fingerprint = bytesToHex_(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'tok:' + token, Utilities.Charset.UTF_8)
  ).slice(0, 32);
  const cacheKey = 'auth_' + getAuthCacheEpoch_() + '_' + fingerprint;

  const cached = cache.get(cacheKey);
  if (cached) {
    const session = safeJsonParse_(cached, null);
    if (session && session.active && !isTokenExpired_(session.expiresAt)) {
      return session;
    }
  }

  const masterSs = getMasterSpreadsheet_();
  const rows = readAllObjects_(masterSs, TABS.USERS_TOKENS, { includeDeleted: true });
  let matched = null;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!asBool_(row.active, false)) continue;
    if (verifySaltedTokenHash_(token, row.tokenHash)) {
      matched = row;
      break;
    }
  }

  if (!matched) {
    throw createApiError_('UNAUTHORIZED', 'Token inválido o revocado.');
  }

  if (isTokenExpired_(matched.expiresAt)) {
    throw createApiError_('TOKEN_EXPIRED', 'El token de acceso ha expirado.');
  }

  const role = asString_(matched.role).toUpperCase();
  const session = {
    tokenId: asString_(matched.tokenId),
    label: asString_(matched.label),
    role: ROLE_WEIGHT_[role] ? role : 'VIEWER',
    active: true,
    expiresAt: asString_(matched.expiresAt)
  };

  cache.put(cacheKey, JSON.stringify(session), CONFIG.CACHE_TTL_TOKEN);
  return session;
}

/**
 * Verifica que la sesión cumpla con el rol mínimo requerido para la acción.
 */
function requireRole_(session, minRole) {
  const required = ROLE_WEIGHT_[minRole] || ROLE_WEIGHT_.ADMIN;
  const current = ROLE_WEIGHT_[session && session.role] || 0;
  if (current < required) {
    throw createApiError_(
      'FORBIDDEN',
      'Permisos insuficientes. Se requiere rol ' + minRole + '.'
    );
  }
}

function isTokenExpired_(expiresAt) {
  const str = asString_(expiresAt);
  if (!str) return false;
  const ts = new Date(str).getTime();
  if (isNaN(ts)) return false;
  return Date.now() > ts;
}

/**
 * Acción API: AUTH_VERIFY
 * Devuelve el perfil de sesión actual y capacidades habilitadas.
 */
function handleAuthVerify_(payload, session) {
  const masterSs = getMasterSpreadsheet_();
  try {
    // Actualiza lastUsedAt sin bloquear si falla
    patchRowFieldByKey_(masterSs, TABS.USERS_TOKENS, 'tokenId', session.tokenId, 'lastUsedAt', nowIso_());
  } catch (_err) {
    // No crítico
  }

  return {
    authenticated: true,
    session: {
      tokenId: session.tokenId,
      label: session.label,
      role: session.role,
      expiresAt: session.expiresAt || null
    },
    apiVersion: CONFIG.API_VERSION,
    serverTime: nowIso_()
  };
}

/**
 * Acción API (ADMIN): TOKENS_LIST
 * Lista metadatos de tokens sin exponer hashes ni secretos.
 */
function handleTokensList_() {
  const masterSs = getMasterSpreadsheet_();
  const rows = readAllObjects_(masterSs, TABS.USERS_TOKENS, { includeDeleted: true });
  return rows.map(function (r) {
    return {
      tokenId: asString_(r.tokenId),
      label: asString_(r.label),
      role: asString_(r.role),
      active: asBool_(r.active, false),
      expiresAt: asString_(r.expiresAt) || null,
      lastUsedAt: asString_(r.lastUsedAt) || null,
      createdAt: asString_(r.createdAt) || null
    };
  });
}

/**
 * Acción API (ADMIN): TOKEN_CREATE
 * Crea un nuevo token aleatorio, guarda únicamente su hash con sal y devuelve
 * el valor sin procesar UNA SOLA VEZ al administrador.
 */
function handleTokenCreate_(payload) {
  const label = asString_(payload && payload.label) || 'Acceso Web';
  const requestedRole = asString_(payload && payload.role).toUpperCase() || 'OPERATOR';
  if (!ROLE_WEIGHT_[requestedRole]) {
    throw createApiError_('VALIDATION_ERROR', 'Rol inválido. Usa ADMIN, OPERATOR o VIEWER.');
  }

  const expiresAt = asString_(payload && payload.expiresAt);
  const tokenId = 'tok_' + Utilities.getUuid().slice(0, 8);
  const rawToken = 'cfb_' + Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 12);
  const tokenHash = hashTokenWithSalt_(rawToken);

  const masterSs = getMasterSpreadsheet_();
  upsertObjectRow_(masterSs, TABS.USERS_TOKENS, 'tokenId', {
    tokenId: tokenId,
    label: label,
    role: requestedRole,
    tokenHash: tokenHash,
    active: true,
    expiresAt: expiresAt,
    lastUsedAt: '',
    createdAt: nowIso_()
  });

  return {
    tokenId: tokenId,
    label: label,
    role: requestedRole,
    expiresAt: expiresAt || null,
    rawToken: rawToken
  };
}

/**
 * Acción API (ADMIN): TOKEN_REVOKE
 */
function handleTokenRevoke_(payload) {
  const tokenId = asString_(payload && payload.tokenId);
  if (!tokenId) {
    throw createApiError_('VALIDATION_ERROR', 'tokenId es obligatorio.');
  }
  const masterSs = getMasterSpreadsheet_();
  const updated = patchRowFieldByKey_(masterSs, TABS.USERS_TOKENS, 'tokenId', tokenId, 'active', false);
  if (!updated) {
    throw createApiError_('NOT_FOUND', 'Token no encontrado.');
  }
  bumpAuthCacheEpoch_();
  return { tokenId: tokenId, active: false };
}
