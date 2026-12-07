/**
 * ============================================================================
 * 11_CodeFakerService.gs — Catálogo interno Apps CodeFaker + Extractor OG
 * ============================================================================
 *
 * Persiste el portafolio de aplicaciones entregadas en el servicio CodeFaker
 * en la pestaña dedicada `CodeFakerApps` dentro de `CFBND_MASTER_CONFIG`.
 *
 * Características:
 * - Caché dedicada versionada independiente de MASTERS_GET (`cfbnd_codefaker_apps_v1`),
 *   inmune a race conditions entre lecturas concurrentes y escrituras.
 * - Validación y auto-reparación de encabezados (`A1:M1`) antes de leer/escribir.
 * - Operaciones por lotes y borrado lógico sobre `04_SheetEngine.gs` con flush explícito.
 * - Extractor Open Graph en servidor vía `UrlFetchApp` con protección SSRF
 *   (solo http/https, bloqueo de localhost/IPs privadas/metadatos y validación
 *   de redirecciones, leyendo únicamente el bloque <head>).
 */

const CODEFAKER_APPS_CACHE_KEY_ = 'cfbnd_codefaker_apps_v1';
const CODEFAKER_CACHE_VER_KEY_ = 'cfbnd_codefaker_apps_ver_v1';
const CODEFAKER_MAX_HEAD_BYTES_ = 90000;
const CODEFAKER_MAX_REDIRECTS_ = 3;
const CODEFAKER_MAX_BULK_ITEMS_ = 500;

/**
 * Lee la versión actual de caché para evitar que una lectura rezagada
 * sobrescriba la caché con datos obsoletos tras una escritura.
 */
function getCodeFakerCacheVersion_() {
  const cache = CacheService.getScriptCache();
  return cache.get(CODEFAKER_CACHE_VER_KEY_) || '0';
}

/**
 * Invalida la caché del catálogo de Apps CodeFaker y avanza la versión.
 */
function invalidateCodeFakerAppsCache_() {
  const cache = CacheService.getScriptCache();
  cache.remove(CODEFAKER_APPS_CACHE_KEY_);
  cache.put(CODEFAKER_CACHE_VER_KEY_, String(Date.now()) + '_' + Utilities.getUuid().slice(0, 6), 21600);
}

/**
 * Formatea una celda de fecha/timestamp preservando formato ISO completo.
 */
function codeFakerAsIso_(val) {
  if (val === null || val === undefined || val === '') return '';
  if (val instanceof Date || Object.prototype.toString.call(val) === '[object Date]') {
    return isNaN(val.getTime()) ? '' : val.toISOString();
  }
  return String(val).trim();
}

/**
 * Garantiza que la pestaña `CodeFakerApps` exista y tenga exactamente las 13
 * columnas esperadas en la fila 1 (repara mayúsculas/minúsculas o columnas faltantes).
 */
function ensureCodeFakerSheetSchema_(masterSs) {
  const expected = SCHEMAS[TABS.CODEFAKER_APPS];
  const sheet = ensureSheetWithHeaders_(masterSs, TABS.CODEFAKER_APPS, expected);
  const lastCol = Math.max(sheet.getLastColumn(), expected.length);
  const rawHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const currentHeaders = rawHeaders.map(function (h) { return asString_(h); });

  const expectedByLower = {};
  expected.forEach(function (col) {
    expectedByLower[col.toLowerCase()] = col;
  });

  let headersChanged = false;
  const normalizedHeaders = currentHeaders.slice();

  // Normalizar mayúsculas/minúsculas de encabezados existentes conocidos
  for (let i = 0; i < normalizedHeaders.length; i++) {
    const lower = normalizedHeaders[i].toLowerCase();
    if (lower && expectedByLower[lower] && normalizedHeaders[i] !== expectedByLower[lower]) {
      normalizedHeaders[i] = expectedByLower[lower];
      headersChanged = true;
    }
  }

  // Si la fila 1 quedó completamente vacía (ej. celdas con formato pero sin texto), restaurar esquema
  const nonEmptyCount = normalizedHeaders.filter(function (h) { return h.length > 0; }).length;
  if (nonEmptyCount === 0) {
    sheet.getRange(1, 1, 1, expected.length).setValues([expected]);
    sheet.setFrozenRows(1);
    invalidateRowIndexCache_(masterSs, TABS.CODEFAKER_APPS, 'id');
    return sheet;
  }

  // Agregar al final cualquier columna del esquema que faltara en la pestaña
  expected.forEach(function (col) {
    if (normalizedHeaders.indexOf(col) === -1) {
      // Buscar primer hueco vacío dentro de las columnas actuales o añadir al final
      const emptySlot = normalizedHeaders.indexOf('');
      if (emptySlot !== -1) {
        normalizedHeaders[emptySlot] = col;
      } else {
        normalizedHeaders.push(col);
      }
      headersChanged = true;
    }
  });

  if (headersChanged) {
    sheet.getRange(1, 1, 1, normalizedHeaders.length).setValues([normalizedHeaders]);
    sheet.setFrozenRows(1);
    invalidateRowIndexCache_(masterSs, TABS.CODEFAKER_APPS, 'id');
  }

  return sheet;
}

/**
 * Verifica si una dirección IPv4 corresponde a un rango privado, loopback o reservado.
 */
function isPrivateOrReservedIpv4_(hostname) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (!m) return false;
  const a = Number(m[1]);
  const b = Number(m[2]);
  const c = Number(m[3]);
  const d = Number(m[4]);
  if (a > 255 || b > 255 || c > 255 || d > 255) return true;

  if (a === 0) return true;                            // 0.0.0.0/8
  if (a === 10) return true;                           // 10.0.0.0/8 (RFC 1918)
  if (a === 100 && b >= 64 && b <= 127) return true;   // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true;                          // 127.0.0.0/8 (Loopback)
  if (a === 169 && b === 254) return true;             // 169.254.0.0/16 (Link-local / Cloud Metadata)
  if (a === 172 && b >= 16 && b <= 31) return true;    // 172.16.0.0/12 (RFC 1918)
  if (a === 192 && b === 0 && c === 0) return true;    // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return true;    // 192.0.2.0/24
  if (a === 192 && b === 168) return true;             // 192.168.0.0/16 (RFC 1918)
  if (a === 198 && (b === 18 || b === 19)) return true;// 198.18.0.0/15
  if (a >= 224) return true;                           // Multicast y reservado
  return false;
}

/**
 * Valida estrictamente que una URL sea pública http(s) y segura frente a SSRF.
 * Soporta rutas, query strings y fragmentos hash (#/...).
 */
function parseAndValidatePublicUrl_(rawUrl) {
  const cleaned = asString_(rawUrl);
  if (!cleaned) {
    throw createApiError_('VALIDATION_ERROR', 'La URL es obligatoria.');
  }
  if (cleaned.length > 2048 || /[\s\r\n\t]/.test(cleaned)) {
    throw createApiError_('VALIDATION_ERROR', 'La URL contiene caracteres o longitud inválidos.');
  }

  const match = /^(https?):\/\/([^\/?#]+)(.*)$/i.exec(cleaned);
  if (!match) {
    throw createApiError_('VALIDATION_ERROR', 'Solo se permiten URLs válidas con protocolo http:// o https://.');
  }

  const protocol = match[1].toLowerCase();
  const authority = match[2];
  const rest = match[3] || '';

  // Bloquear credenciales embebidas en la URL (user:pass@host)
  if (authority.indexOf('@') !== -1) {
    throw createApiError_('VALIDATION_ERROR', 'No se permiten credenciales incrustadas en la URL.');
  }

  // Bloquear direcciones IPv6 literales para prevenir evasiones de loopback/link-local
  if (authority.indexOf('[') !== -1 || authority.indexOf(']') !== -1) {
    throw createApiError_('VALIDATION_ERROR', 'No se permiten direcciones IPv6 literales.');
  }

  const hostParts = authority.split(':');
  if (hostParts.length > 2) {
    throw createApiError_('VALIDATION_ERROR', 'Formato de host inválido.');
  }
  const hostname = hostParts[0].toLowerCase().replace(/\.+$/, '');
  const port = hostParts.length === 2 ? hostParts[1] : '';

  if (port && (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535)) {
    throw createApiError_('VALIDATION_ERROR', 'Puerto inválido en la URL.');
  }

  if (!hostname || hostname.indexOf('.') === -1) {
    throw createApiError_('VALIDATION_ERROR', 'Se requiere un dominio público válido (no se permite localhost).');
  }

  // Bloquear hosts internos, locales o de metadatos cloud
  if (
    hostname === 'localhost' ||
    /\.localhost$/.test(hostname) ||
    /\.local$/.test(hostname) ||
    /\.internal$/.test(hostname) ||
    /\.home\.arpa$/.test(hostname) ||
    hostname === 'metadata.google.internal' ||
    hostname === 'metadata'
  ) {
    throw createApiError_('VALIDATION_ERROR', 'No se permiten dominios locales o internos.');
  }

  // Bloquear ofuscaciones numéricas/hexadecimales de IPs y rangos IPv4 privados
  if (/^\d+$/.test(hostname) || /^0x[0-9a-f]+$/i.test(hostname) || isPrivateOrReservedIpv4_(hostname)) {
    throw createApiError_('VALIDATION_ERROR', 'No se permiten direcciones IP privadas o reservadas.');
  }

  // Validar caracteres permitidos en hostname
  if (!/^[a-z0-9.-]+$/.test(hostname) || hostname.indexOf('..') !== -1) {
    throw createApiError_('VALIDATION_ERROR', 'El nombre de dominio contiene caracteres inválidos.');
  }

  const origin = protocol + '://' + authority;
  const domain = hostname.replace(/^www\./, '');
  const normalizedUrl = origin + (rest || '');

  return {
    url: normalizedUrl,
    protocol: protocol,
    authority: authority,
    hostname: hostname,
    origin: origin,
    domain: domain
  };
}

/**
 * Resuelve y valida una URL secundaria (og:image, favicon, redirect) contra un origen base.
 * Devuelve '' si no es segura o no es http(s).
 */
function resolveSafePublicUrl_(candidate, baseOrigin) {
  const raw = asString_(candidate);
  if (!raw) return '';
  if (/^(javascript|data|vbscript|file):/i.test(raw)) return '';

  let resolved = raw;
  if (raw.indexOf('//') === 0) {
    resolved = 'https:' + raw;
  } else if (raw.indexOf('/') === 0 && baseOrigin) {
    resolved = baseOrigin + raw;
  } else if (!/^https?:\/\//i.test(raw) && baseOrigin) {
    resolved = baseOrigin + '/' + raw.replace(/^\.?\//, '');
  }

  try {
    return parseAndValidatePublicUrl_(resolved).url;
  } catch (_err) {
    return '';
  }
}

/**
 * Construye el favicon de respaldo para un dominio.
 */
function buildCodeFakerFavicon_(hostname) {
  if (!hostname) return '';
  return 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(hostname) + '&sz=64';
}

/**
 * Normaliza etiquetas: arreglo único sin vacíos (insensible a mayúsculas).
 */
function normalizeCodeFakerTags_(rawTags) {
  let list = [];
  if (Array.isArray(rawTags)) {
    list = rawTags;
  } else if (typeof rawTags === 'string') {
    const trimmed = rawTags.trim();
    if (trimmed.indexOf('[') === 0) {
      const parsed = safeJsonParse_(trimmed, []);
      list = Array.isArray(parsed) ? parsed : [];
    } else if (trimmed) {
      list = trimmed.split(',');
    }
  }

  const seen = {};
  const result = [];
  for (let i = 0; i < list.length && result.length < 20; i++) {
    const tag = String(list[i] === null || list[i] === undefined ? '' : list[i])
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
    if (!tag) continue;
    const key = normalizeText_(tag);
    if (!key || seen[key]) continue;
    seen[key] = true;
    result.push(tag);
  }
  return result;
}

/**
 * Serializa una app CodeFaker al esquema exacto de 13 columnas de `CodeFakerApps`.
 */
function serializeCodeFakerApp_(input, existingRow) {
  const urlInfo = parseAndValidatePublicUrl_(input.url);
  const ts = nowIso_();
  const tags = normalizeCodeFakerTags_(input.tags !== undefined ? input.tags : input.tagsJson);

  const id = asString_(input.id) || ('cfapp_' + Utilities.getUuid().replace(/-/g, '').slice(0, 12));
  const existingCreated = existingRow ? codeFakerAsIso_(existingRow.createdAt) : '';
  const createdAt = existingCreated || codeFakerAsIso_(input.createdAt) || ts;

  const ogImage = resolveSafePublicUrl_(input.ogImage, urlInfo.origin);
  const ogFavicon = resolveSafePublicUrl_(input.ogFavicon, urlInfo.origin) || buildCodeFakerFavicon_(urlInfo.hostname);

  return {
    id: id,
    url: urlInfo.url,
    domain: urlInfo.domain,
    ogTitle: asString_(input.ogTitle).slice(0, 200) || urlInfo.domain,
    ogDescription: asString_(input.ogDescription).slice(0, 500),
    ogImage: ogImage,
    ogFavicon: ogFavicon,
    clientOrProject: asString_(input.clientOrProject).slice(0, 160),
    tagsJson: JSON.stringify(tags),
    notes: asString_(input.notes).slice(0, 2000),
    createdAt: createdAt,
    updatedAt: ts,
    deletedAt: ''
  };
}

/**
 * Deserializa una fila de `CodeFakerApps` al objeto esperado por el frontend.
 */
function deserializeCodeFakerApp_(row) {
  const rawUrl = asString_(row.url);
  let domain = asString_(row.domain);
  if (!domain && rawUrl) {
    try {
      domain = parseAndValidatePublicUrl_(rawUrl).domain;
    } catch (_err) {
      domain = '';
    }
  }
  const tags = normalizeCodeFakerTags_(row.tagsJson !== undefined ? row.tagsJson : row.tags);
  const id = asString_(row.id) || (row._rowNumber ? 'cfapp_row_' + row._rowNumber : '');

  return {
    id: id,
    url: rawUrl,
    domain: domain,
    ogTitle: asString_(row.ogTitle) || domain,
    ogDescription: asString_(row.ogDescription),
    ogImage: asString_(row.ogImage),
    ogFavicon: asString_(row.ogFavicon) || (domain ? buildCodeFakerFavicon_(domain) : ''),
    clientOrProject: asString_(row.clientOrProject),
    tags: tags,
    notes: asString_(row.notes),
    createdAt: codeFakerAsIso_(row.createdAt),
    updatedAt: codeFakerAsIso_(row.updatedAt)
  };
}

/**
 * Acción: CODEFAKER_APPS_LIST (VIEWER)
 * Devuelve todas las apps activas cacheadas, las etiquetas únicas y el total.
 */
function handleCodeFakerAppsList_(payload) {
  const forceRefresh = Boolean(payload && payload.forceRefresh);
  const cache = CacheService.getScriptCache();

  if (!forceRefresh) {
    const cached = cache.get(CODEFAKER_APPS_CACHE_KEY_);
    if (cached) {
      const parsed = safeJsonParse_(cached, null);
      if (parsed && Array.isArray(parsed.apps)) {
        return parsed;
      }
    }
  }

  const versionBeforeRead = getCodeFakerCacheVersion_();
  const masterSs = getMasterSpreadsheet_();
  ensureCodeFakerSheetSchema_(masterSs);
  const rows = readAllObjects_(masterSs, TABS.CODEFAKER_APPS, { attachRowNumber: true });

  const apps = rows
    .map(deserializeCodeFakerApp_)
    .filter(function (a) { return Boolean(a.id && a.url); })
    .sort(function (a, b) {
      const ta = String(a.updatedAt || a.createdAt || '');
      const tb = String(b.updatedAt || b.createdAt || '');
      return tb.localeCompare(ta);
    });

  const tagMap = {};
  apps.forEach(function (app) {
    (app.tags || []).forEach(function (tag) {
      const key = normalizeText_(tag);
      if (key && !tagMap[key]) {
        tagMap[key] = tag;
      }
    });
  });

  const uniqueTags = Object.keys(tagMap)
    .map(function (k) { return tagMap[k]; })
    .sort(function (a, b) { return a.localeCompare(b, 'es', { sensitivity: 'base' }); });

  const response = {
    apps: apps,
    tags: uniqueTags,
    totalCount: apps.length,
    syncedAt: nowIso_()
  };

  // Solo guardar en caché si no ocurrió ninguna escritura concurrente mientras leíamos
  const serialized = JSON.stringify(response);
  if (serialized.length < 90000 && getCodeFakerCacheVersion_() === versionBeforeRead) {
    cache.put(CODEFAKER_APPS_CACHE_KEY_, serialized, CONFIG.CACHE_TTL_CODEFAKER);
  }
  return response;
}

/**
 * Acción: CODEFAKER_APP_UPSERT (OPERATOR, useLock)
 * Crea o actualiza una app por `id` en `CodeFakerApps`.
 */
function handleCodeFakerAppUpsert_(payload) {
  const input = (payload && payload.app && typeof payload.app === 'object') ? payload.app : payload;
  if (!input || typeof input !== 'object') {
    throw createApiError_('VALIDATION_ERROR', 'Datos de aplicación inválidos.');
  }

  const masterSs = getMasterSpreadsheet_();
  ensureCodeFakerSheetSchema_(masterSs);

  let existingRow = null;
  const targetId = asString_(input.id);
  if (targetId) {
    const allRows = readAllObjects_(masterSs, TABS.CODEFAKER_APPS, { includeDeleted: true });
    for (let i = 0; i < allRows.length; i++) {
      if (asString_(allRows[i].id) === targetId) {
        existingRow = allRows[i];
        break;
      }
    }
  }

  const record = serializeCodeFakerApp_(input, existingRow);
  const res = upsertObjectRow_(masterSs, TABS.CODEFAKER_APPS, 'id', record);
  SpreadsheetApp.flush();
  invalidateCodeFakerAppsCache_();

  return {
    action: res.action,
    app: deserializeCodeFakerApp_(record)
  };
}

/**
 * Acción: CODEFAKER_APPS_BULK_UPSERT (ADMIN, useLock)
 * Importa o actualiza múltiples apps en una sola escritura por lotes.
 */
function handleCodeFakerAppsBulkUpsert_(payload) {
  const items = payload && Array.isArray(payload.apps) ? payload.apps : null;
  if (!items || items.length === 0) {
    throw createApiError_('VALIDATION_ERROR', 'Se requiere un arreglo "apps" con al menos un registro.');
  }
  if (items.length > CODEFAKER_MAX_BULK_ITEMS_) {
    throw createApiError_('VALIDATION_ERROR', 'El lote supera el máximo permitido de ' + CODEFAKER_MAX_BULK_ITEMS_ + ' apps.');
  }

  const masterSs = getMasterSpreadsheet_();
  ensureCodeFakerSheetSchema_(masterSs);

  const existingById = {};
  const existingRows = readAllObjects_(masterSs, TABS.CODEFAKER_APPS, { includeDeleted: true });
  existingRows.forEach(function (r) {
    const rid = asString_(r.id);
    if (rid) existingById[rid] = r;
  });

  const validRecords = [];
  let skipped = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item || typeof item !== 'object') {
      skipped++;
      continue;
    }
    try {
      const existing = asString_(item.id) ? existingById[asString_(item.id)] : null;
      validRecords.push(serializeCodeFakerApp_(item, existing));
    } catch (_err) {
      skipped++;
    }
  }

  if (validRecords.length === 0) {
    throw createApiError_('VALIDATION_ERROR', 'Ninguna aplicación del lote contiene una URL http(s) pública válida.');
  }

  const summary = bulkUpsertObjectRows_(masterSs, TABS.CODEFAKER_APPS, 'id', validRecords);
  SpreadsheetApp.flush();
  invalidateCodeFakerAppsCache_();

  return {
    inserted: summary.inserted,
    updated: summary.updated,
    skipped: skipped,
    totalProcessed: validRecords.length
  };
}

/**
 * Acción: CODEFAKER_APP_DELETE (ADMIN, useLock)
 * Realiza borrado lógico (`deletedAt`) de una app por `id`.
 */
function handleCodeFakerAppDelete_(payload) {
  const id = asString_(payload && payload.id);
  if (!id) {
    throw createApiError_('VALIDATION_ERROR', 'El campo "id" es obligatorio para eliminar.');
  }

  const masterSs = getMasterSpreadsheet_();
  ensureCodeFakerSheetSchema_(masterSs);
  const deleted = softDeleteByKey_(masterSs, TABS.CODEFAKER_APPS, 'id', id);
  SpreadsheetApp.flush();
  invalidateCodeFakerAppsCache_();

  return {
    deleted: deleted,
    id: id
  };
}

/**
 * Decodifica entidades HTML comunes de títulos y descripciones Open Graph.
 */
function decodeHtmlEntities_(str) {
  if (!str) return '';
  return String(str)
    .replace(/&#x([0-9a-f]+);/gi, function (_, hex) {
      const code = parseInt(hex, 16);
      return isFinite(code) ? String.fromCharCode(code) : '';
    })
    .replace(/&#(\d+);/g, function (_, dec) {
      const code = parseInt(dec, 10);
      return isFinite(code) ? String.fromCharCode(code) : '';
    })
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extrae atributos clave-valor de una etiqueta HTML (<meta ...> o <link ...>).
 */
function parseHtmlTagAttributes_(tagStr) {
  const attrs = {};
  const attrRegex = /([a-zA-Z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let m;
  while ((m = attrRegex.exec(tagStr)) !== null) {
    const key = m[1].toLowerCase();
    const val = m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : (m[4] || ''));
    attrs[key] = val;
  }
  return attrs;
}

/**
 * Extrae metadatos Open Graph, <title> y favicon leyendo únicamente <head>.
 */
function extractOpenGraphFromHtml_(html, urlInfo) {
  const snippet = String(html || '').slice(0, CODEFAKER_MAX_HEAD_BYTES_);
  const headMatch = /<head\b[^>]*>([\s\S]*?)<\/head>/i.exec(snippet);
  const headHtml = headMatch ? headMatch[1] : snippet.slice(0, 45000);

  const metaValues = {};
  const metaRegex = /<meta\b[^>]*>/gi;
  let m;
  while ((m = metaRegex.exec(headHtml)) !== null) {
    const attrs = parseHtmlTagAttributes_(m[0]);
    const key = (attrs.property || attrs.name || attrs.itemprop || '').toLowerCase().trim();
    const content = attrs.content !== undefined ? attrs.content : '';
    if (key && content && !metaValues[key]) {
      metaValues[key] = decodeHtmlEntities_(content);
    }
  }

  let titleTag = '';
  const titleMatch = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(headHtml);
  if (titleMatch && titleMatch[1]) {
    titleTag = decodeHtmlEntities_(titleMatch[1].replace(/<[^>]+>/g, ''));
  }

  let iconHref = '';
  const linkRegex = /<link\b[^>]*>/gi;
  while ((m = linkRegex.exec(headHtml)) !== null) {
    const attrs = parseHtmlTagAttributes_(m[0]);
    const rel = (attrs.rel || '').toLowerCase();
    if (attrs.href && (rel.indexOf('icon') !== -1 || rel.indexOf('apple-touch-icon') !== -1)) {
      iconHref = decodeHtmlEntities_(attrs.href);
      if (rel.indexOf('apple-touch-icon') !== -1 || rel === 'icon') {
        break;
      }
    }
  }

  const rawTitle = metaValues['og:title'] || metaValues['twitter:title'] || titleTag || urlInfo.domain;
  const rawDescription = metaValues['og:description'] || metaValues['twitter:description'] || metaValues['description'] || '';
  const rawImage = metaValues['og:image:secure_url'] || metaValues['og:image'] || metaValues['twitter:image'] || metaValues['twitter:image:src'] || '';

  return {
    url: urlInfo.url,
    domain: urlInfo.domain,
    ogTitle: rawTitle.slice(0, 200),
    ogDescription: rawDescription.slice(0, 500),
    ogImage: resolveSafePublicUrl_(rawImage, urlInfo.origin),
    ogFavicon: resolveSafePublicUrl_(iconHref, urlInfo.origin) || buildCodeFakerFavicon_(urlInfo.hostname),
    source: 'gas'
  };
}

/**
 * Acción: CODEFAKER_FETCH_OG (OPERATOR)
 * Obtiene la vista previa Open Graph desde el servidor con UrlFetchApp y defensa SSRF.
 */
function handleCodeFakerFetchOg_(payload) {
  let currentUrlInfo = parseAndValidatePublicUrl_(payload && payload.url);
  // Quitar fragmento hash únicamente para la petición HTTP (los navegadores tampoco lo envían)
  let fetchUrl = currentUrlInfo.url.split('#')[0];
  let response = null;

  for (let hop = 0; hop <= CODEFAKER_MAX_REDIRECTS_; hop++) {
    try {
      response = UrlFetchApp.fetch(fetchUrl, {
        method: 'get',
        followRedirects: false,
        muteHttpExceptions: true,
        validateHttpsCertificates: true,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; CFBND-CodeFakerPreview/1.0)',
          'Accept': 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'es-CO,es;q=0.9,en;q=0.8'
        }
      });
    } catch (_err) {
      throw createApiError_('OG_FETCH_FAILED', 'No fue posible conectar con el sitio solicitado desde el servidor.');
    }

    const code = response.getResponseCode();
    if (code >= 300 && code < 400) {
      const headers = response.getHeaders() || {};
      const location = headers.Location || headers.location || '';
      if (!location) break;
      const nextUrl = resolveSafePublicUrl_(location, currentUrlInfo.origin);
      if (!nextUrl) {
        throw createApiError_('VALIDATION_ERROR', 'La redirección apunta a un destino no permitido.');
      }
      currentUrlInfo = parseAndValidatePublicUrl_(nextUrl);
      fetchUrl = currentUrlInfo.url.split('#')[0];
      continue;
    }
    break;
  }

  if (!response) {
    throw createApiError_('OG_FETCH_FAILED', 'Sin respuesta del servidor remoto.');
  }

  const statusCode = response.getResponseCode();
  if (statusCode < 200 || statusCode >= 300) {
    throw createApiError_('OG_FETCH_HTTP_ERROR', 'El sitio respondió con estado HTTP ' + statusCode + '.');
  }

  const headers = response.getHeaders() || {};
  const contentType = String(headers['Content-Type'] || headers['content-type'] || '').toLowerCase();
  if (contentType && contentType.indexOf('text/html') === -1 && contentType.indexOf('application/xhtml') === -1) {
    return {
      url: currentUrlInfo.url,
      domain: currentUrlInfo.domain,
      ogTitle: currentUrlInfo.domain,
      ogDescription: '',
      ogImage: '',
      ogFavicon: buildCodeFakerFavicon_(currentUrlInfo.hostname),
      source: 'gas'
    };
  }

  const html = response.getContentText('UTF-8');
  return extractOpenGraphFromHtml_(html, currentUrlInfo);
}

/**
 * Utilidad ejecutable directamente desde el editor de Google Apps Script ("Ejecutar")
 * para diagnosticar `CodeFakerApps`: valida encabezados, muestra registros actuales
 * (activos y eliminados) y ejecuta una prueba completa de escritura/lectura sin dejar basura.
 */
function testCodeFakerService() {
  const masterSs = getMasterSpreadsheet_();
  const sheet = ensureCodeFakerSheetSchema_(masterSs);
  const headers = getSheetHeaders_(sheet, TABS.CODEFAKER_APPS);
  const rawAll = readAllObjects_(masterSs, TABS.CODEFAKER_APPS, { includeDeleted: true, attachRowNumber: true });
  const activeBefore = handleCodeFakerAppsList_({ forceRefresh: true });

  Logger.log('=== DIAGNÓSTICO 11_CodeFakerService ===');
  Logger.log('Pestaña: ' + sheet.getName() + ' | Filas totales (incl. encabezado): ' + sheet.getLastRow());
  Logger.log('Encabezados (' + headers.length + '): ' + headers.join(', '));
  Logger.log('Registros totales en hoja (incl. deletedAt): ' + rawAll.length);
  Logger.log('Registros activos devueltos por CODEFAKER_APPS_LIST: ' + activeBefore.totalCount);

  rawAll.forEach(function (r) {
    Logger.log(
      ' - Fila ' + r._rowNumber +
      ' | id=' + asString_(r.id) +
      ' | url=' + asString_(r.url) +
      ' | deletedAt=' + asString_(r.deletedAt)
    );
  });

  // Prueba de ciclo completo en fila temporal y limpieza inmediata
  const probeId = 'cfapp_diag_' + Date.now();
  const upsertRes = handleCodeFakerAppUpsert_({
    app: {
      id: probeId,
      url: 'https://example.com/#/diagnostico',
      ogTitle: 'Diagnóstico CodeFaker',
      tags: ['Test']
    }
  });
  const listAfterInsert = handleCodeFakerAppsList_({});
  const foundInList = listAfterInsert.apps.some(function (a) { return a.id === probeId; });

  // Eliminar físicamente únicamente la fila temporal del diagnóstico
  const idxMap = getRowIndexMap_(masterSs, TABS.CODEFAKER_APPS, 'id');
  const probeRow = idxMap[probeId];
  if (probeRow && probeRow > 1) {
    sheet.deleteRow(probeRow);
    SpreadsheetApp.flush();
    invalidateRowIndexCache_(masterSs, TABS.CODEFAKER_APPS, 'id');
    invalidateCodeFakerAppsCache_();
  }

  Logger.log('Prueba Upsert -> ' + upsertRes.action + ' | Visible inmediatamente en LIST -> ' + foundInList);
  return {
    headers: headers,
    totalRowsInSheet: rawAll.length,
    activeCount: activeBefore.totalCount,
    probeRoundTripOk: foundInList
  };
}
