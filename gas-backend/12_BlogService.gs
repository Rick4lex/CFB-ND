/**
 * ============================================================================
 * 12_BlogService.gs — Blog / Novedades (Markdown en Google Sheets + Caché Pública)
 * ============================================================================
 *
 * Persiste los artículos del blog de novedades en la pestaña `BlogPosts` dentro
 * de `CFBND_MASTER_CONFIG`.
 *
 * Seguridad y rendimiento:
 * - Las acciones públicas (`BLOG_PUBLIC_LIST`, `BLOG_PUBLIC_GET`) nunca requieren
 *   token, pero devuelven EXCLUSIVAMENTE artículos con `status === 'PUBLISHED'` y
 *   sin `deletedAt`.
 * - Caché versionada independiente (`CacheService`) que se invalida al instante
 *   cuando se crea, edita, publica o elimina un artículo desde el panel interno.
 * - Validación estricta de tamaño de celda (límite Google Sheets 50.000 caracteres)
 *   y validación de URL de portada (http/https o Data URL de imagen raster segura).
 */

const BLOG_PUBLIC_CACHE_KEY_ = 'cfbnd_blog_public_v1';
const BLOG_CACHE_VER_KEY_ = 'cfbnd_blog_ver_v1';
const BLOG_MAX_CELL_CHARS_ = 48000;
const BLOG_VALID_STATUSES_ = ['DRAFT', 'PUBLISHED', 'ARCHIVED'];

function getBlogCacheVersion_() {
  const cache = CacheService.getScriptCache();
  return cache.get(BLOG_CACHE_VER_KEY_) || '0';
}

function invalidateBlogCache_() {
  const cache = CacheService.getScriptCache();
  cache.remove(BLOG_PUBLIC_CACHE_KEY_);
  cache.put(BLOG_CACHE_VER_KEY_, String(Date.now()) + '_' + Utilities.getUuid().slice(0, 6), 21600);
}

function blogAsIso_(val) {
  if (val === null || val === undefined || val === '') return '';
  if (val instanceof Date || Object.prototype.toString.call(val) === '[object Date]') {
    return isNaN(val.getTime()) ? '' : val.toISOString();
  }
  return String(val).trim();
}

function blogAsBoolean_(val) {
  if (val === true) return true;
  if (val === false || val === null || val === undefined) return false;
  const s = String(val).trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'si' || s === 'sí' || s === 'yes';
}

/**
 * Garantiza que la pestaña `BlogPosts` exista y tenga las columnas exactas del esquema.
 */
function ensureBlogPostsSheetSchema_(masterSs) {
  const expected = SCHEMAS[TABS.BLOG_POSTS];
  const sheet = ensureSheetWithHeaders_(masterSs, TABS.BLOG_POSTS, expected);
  const lastCol = Math.max(sheet.getLastColumn(), expected.length);
  const rawHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const currentHeaders = rawHeaders.map(function (h) { return asString_(h); });

  const expectedByLower = {};
  expected.forEach(function (col) {
    expectedByLower[col.toLowerCase()] = col;
  });

  let headersChanged = false;
  const normalizedHeaders = currentHeaders.slice();

  for (let i = 0; i < normalizedHeaders.length; i++) {
    const lower = normalizedHeaders[i].toLowerCase();
    if (lower && expectedByLower[lower] && normalizedHeaders[i] !== expectedByLower[lower]) {
      normalizedHeaders[i] = expectedByLower[lower];
      headersChanged = true;
    }
  }

  const nonEmptyCount = normalizedHeaders.filter(function (h) { return h.length > 0; }).length;
  if (nonEmptyCount === 0) {
    sheet.getRange(1, 1, 1, expected.length).setValues([expected]);
    sheet.setFrozenRows(1);
    invalidateRowIndexCache_(masterSs, TABS.BLOG_POSTS, 'id');
    return sheet;
  }

  expected.forEach(function (col) {
    if (normalizedHeaders.indexOf(col) === -1) {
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
    invalidateRowIndexCache_(masterSs, TABS.BLOG_POSTS, 'id');
  }

  return sheet;
}

/**
 * Convierte cualquier título/texto en un slug URL amigable (a-z, 0-9, guiones).
 */
function slugifyBlogText_(raw) {
  const base = asString_(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);
  return base || ('articulo-' + Utilities.getUuid().slice(0, 6));
}

/**
 * Calcula tiempo estimado de lectura en minutos (200 palabras/min).
 */
function estimateBlogReadTime_(contentMd) {
  const plain = String(contentMd || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`[\]()|!-]/g, ' ')
    .trim();
  if (!plain) return 1;
  const words = plain.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.min(60, Math.ceil(words / 200)));
}

/**
 * Valida que la portada sea una URL http(s) o una imagen raster Data URL comprimida.
 */
function sanitizeBlogCoverUrl_(rawUrl) {
  const val = asString_(rawUrl);
  if (!val) return '';
  if (val.length > BLOG_MAX_CELL_CHARS_) {
    throw createApiError_(
      'PAYLOAD_TOO_LARGE',
      'La imagen de portada excede el límite de 48 KB de Google Sheets. Usa una imagen más liviana o una URL externa.'
    );
  }
  if (/^https?:\/\/\S+$/i.test(val)) {
    return val.slice(0, 2048);
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(val)) {
    return val;
  }
  throw createApiError_(
    'VALIDATION_ERROR',
    'La portada debe ser una URL válida (https://...) o una imagen PNG/JPG/WebP cargada desde el editor.'
  );
}

/**
 * Normaliza etiquetas del artículo.
 */
function normalizeBlogTags_(rawTags) {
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
  for (let i = 0; i < list.length && result.length < 12; i++) {
    const tag = String(list[i] === null || list[i] === undefined ? '' : list[i])
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 32);
    if (!tag) continue;
    const key = normalizeText_(tag);
    if (!key || seen[key]) continue;
    seen[key] = true;
    result.push(tag);
  }
  return result;
}

function serializeBlogPost_(input, existingRow, allActiveRows) {
  const title = asString_(input.title).slice(0, 180);
  if (!title) {
    throw createApiError_('VALIDATION_ERROR', 'El título del artículo es obligatorio.');
  }

  const contentMd = String(input.contentMd !== undefined ? input.contentMd : (existingRow ? existingRow.contentMd : '') || '');
  if (contentMd.length > BLOG_MAX_CELL_CHARS_) {
    throw createApiError_(
      'PAYLOAD_TOO_LARGE',
      'El contenido Markdown supera el límite de 48.000 caracteres por celda en Google Sheets.'
    );
  }

  const rawStatus = asString_(input.status || (existingRow ? existingRow.status : 'DRAFT')).toUpperCase();
  const status = BLOG_VALID_STATUSES_.indexOf(rawStatus) !== -1 ? rawStatus : 'DRAFT';

  const id = asString_(input.id) || (existingRow ? asString_(existingRow.id) : '') || ('post_' + Utilities.getUuid().replace(/-/g, '').slice(0, 12));

  // Slug único entre artículos activos
  const baseSlug = slugifyBlogText_(input.slug || title);
  let finalSlug = baseSlug;
  const takenSlugs = {};
  (allActiveRows || []).forEach(function (r) {
    if (asString_(r.id) !== id && asString_(r.slug)) {
      takenSlugs[asString_(r.slug).toLowerCase()] = true;
    }
  });
  let suffix = 2;
  while (takenSlugs[finalSlug.toLowerCase()]) {
    finalSlug = baseSlug.slice(0, 88) + '-' + suffix;
    suffix++;
  }

  const ts = nowIso_();
  const createdAt = (existingRow && blogAsIso_(existingRow.createdAt)) || blogAsIso_(input.createdAt) || ts;

  let publishedAt = blogAsIso_(input.publishedAt) || (existingRow ? blogAsIso_(existingRow.publishedAt) : '');
  if (status === 'PUBLISHED' && !publishedAt) {
    publishedAt = ts;
  }

  const excerptRaw = asString_(input.excerpt);
  const autoExcerpt = contentMd
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`[\]()|!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);
  const excerpt = (excerptRaw || autoExcerpt).slice(0, 360);

  const category = asString_(input.category).slice(0, 60) || 'Normativa';
  const tags = normalizeBlogTags_(input.tags !== undefined ? input.tags : input.tagsJson);
  const coverUrl = sanitizeBlogCoverUrl_(input.coverUrl !== undefined ? input.coverUrl : (existingRow ? existingRow.coverUrl : ''));
  const featured = blogAsBoolean_(input.featured);
  const author = asString_(input.author).slice(0, 80) || 'Equipo CFBra!nd';
  const readTimeMinutes = asNumber_(input.readTimeMinutes, 0) > 0
    ? Math.min(60, Math.round(asNumber_(input.readTimeMinutes, 1)))
    : estimateBlogReadTime_(contentMd);

  return {
    id: id,
    slug: finalSlug,
    title: title,
    excerpt: excerpt,
    category: category,
    tagsJson: JSON.stringify(tags),
    coverUrl: coverUrl,
    contentMd: contentMd,
    status: status,
    featured: featured,
    author: author,
    readTimeMinutes: readTimeMinutes,
    publishedAt: publishedAt,
    createdAt: createdAt,
    updatedAt: ts,
    deletedAt: ''
  };
}

function deserializeBlogPost_(row, includeContent) {
  const statusRaw = asString_(row.status).toUpperCase();
  const status = BLOG_VALID_STATUSES_.indexOf(statusRaw) !== -1 ? statusRaw : 'DRAFT';
  const contentMd = String(row.contentMd || '');

  const post = {
    id: asString_(row.id),
    slug: asString_(row.slug) || slugifyBlogText_(row.title),
    title: asString_(row.title),
    excerpt: asString_(row.excerpt),
    category: asString_(row.category) || 'Normativa',
    tags: normalizeBlogTags_(row.tagsJson !== undefined ? row.tagsJson : row.tags),
    coverUrl: asString_(row.coverUrl),
    status: status,
    featured: blogAsBoolean_(row.featured),
    author: asString_(row.author) || 'Equipo CFBra!nd',
    readTimeMinutes: Math.max(1, asNumber_(row.readTimeMinutes, estimateBlogReadTime_(contentMd))),
    publishedAt: blogAsIso_(row.publishedAt),
    createdAt: blogAsIso_(row.createdAt),
    updatedAt: blogAsIso_(row.updatedAt)
  };

  if (includeContent !== false) {
    post.contentMd = contentMd;
  }
  return post;
}

function sortBlogPostsDesc_(a, b) {
  if (a.featured && !b.featured) return -1;
  if (!a.featured && b.featured) return 1;
  const da = String(a.publishedAt || a.updatedAt || a.createdAt || '');
  const db = String(b.publishedAt || b.updatedAt || b.createdAt || '');
  return db.localeCompare(da);
}

/**
 * Lee todos los artículos publicados (con caché versionada).
 */
function readPublishedBlogBundle_(forceRefresh) {
  const cache = CacheService.getScriptCache();
  if (!forceRefresh) {
    const cached = cache.get(BLOG_PUBLIC_CACHE_KEY_);
    if (cached) {
      const parsed = safeJsonParse_(cached, null);
      if (parsed && Array.isArray(parsed.posts)) {
        return parsed;
      }
    }
  }

  const versionBeforeRead = getBlogCacheVersion_();
  const masterSs = getMasterSpreadsheet_();
  ensureBlogPostsSheetSchema_(masterSs);
  const rows = readAllObjects_(masterSs, TABS.BLOG_POSTS);

  const published = rows
    .map(function (r) { return deserializeBlogPost_(r, true); })
    .filter(function (p) { return Boolean(p.id && p.title && p.status === 'PUBLISHED'); })
    .sort(sortBlogPostsDesc_);

  const catMap = {};
  published.forEach(function (p) {
    const key = normalizeText_(p.category);
    if (key && !catMap[key]) catMap[key] = p.category;
  });
  const categories = Object.keys(catMap)
    .map(function (k) { return catMap[k]; })
    .sort(function (a, b) { return a.localeCompare(b, 'es', { sensitivity: 'base' }); });

  const bundle = {
    posts: published,
    categories: categories,
    totalCount: published.length,
    syncedAt: nowIso_()
  };

  const serialized = JSON.stringify(bundle);
  if (serialized.length < 90000 && getBlogCacheVersion_() === versionBeforeRead) {
    cache.put(BLOG_PUBLIC_CACHE_KEY_, serialized, CONFIG.CACHE_TTL_BLOG);
  }
  return bundle;
}

/**
 * Acción PÚBLICA: BLOG_PUBLIC_LIST (sin token)
 * Devuelve artículos PUBLISHED (opcionalmente filtrados por categoría/límite).
 */
function handleBlogPublicList_(payload) {
  const forceRefresh = Boolean(payload && payload.forceRefresh);
  const categoryFilter = normalizeText_(payload && payload.category);
  const limit = Math.max(0, Math.min(100, asNumber_(payload && payload.limit, 0)));
  const includeContent = Boolean(payload && payload.includeContent);

  const bundle = readPublishedBlogBundle_(forceRefresh);
  let items = bundle.posts.slice();

  if (categoryFilter && categoryFilter !== 'all' && categoryFilter !== 'todas') {
    items = items.filter(function (p) {
      return normalizeText_(p.category) === categoryFilter;
    });
  }

  if (limit > 0) {
    items = items.slice(0, limit);
  }

  if (!includeContent) {
    items = items.map(function (p) {
      const copy = Object.assign({}, p);
      delete copy.contentMd;
      return copy;
    });
  }

  return {
    posts: items,
    items: items,
    categories: bundle.categories,
    totalCount: bundle.totalCount,
    total: bundle.totalCount,
    syncedAt: bundle.syncedAt,
    fetchedAt: bundle.syncedAt
  };
}

/**
 * Acción PÚBLICA: BLOG_PUBLIC_GET (sin token)
 * Devuelve un artículo PUBLISHED por `slug` (o `id`) junto con hasta 3 relacionados.
 */
function handleBlogPublicGet_(payload) {
  const rawSlug = asString_(payload && (payload.slug || payload.id)).toLowerCase();
  if (!rawSlug) {
    throw createApiError_('VALIDATION_ERROR', 'El parámetro "slug" es obligatorio.');
  }

  const bundle = readPublishedBlogBundle_(Boolean(payload && payload.forceRefresh));
  let post = null;
  for (let i = 0; i < bundle.posts.length; i++) {
    const p = bundle.posts[i];
    if (p.slug.toLowerCase() === rawSlug || p.id.toLowerCase() === rawSlug) {
      post = p;
      break;
    }
  }

  if (!post) {
    throw createApiError_('NOT_FOUND', 'No se encontró la publicación solicitada.');
  }

  const related = bundle.posts
    .filter(function (p) { return p.id !== post.id; })
    .sort(function (a, b) {
      const aSame = normalizeText_(a.category) === normalizeText_(post.category) ? 1 : 0;
      const bSame = normalizeText_(b.category) === normalizeText_(post.category) ? 1 : 0;
      if (aSame !== bSame) return bSame - aSame;
      return sortBlogPostsDesc_(a, b);
    })
    .slice(0, 3)
    .map(function (p) {
      const copy = Object.assign({}, p);
      delete copy.contentMd;
      return copy;
    });

  return {
    post: post,
    related: related
  };
}

/**
 * Acción PRIVADA: BLOG_ADMIN_LIST (VIEWER)
 * Devuelve todos los artículos (borradores, publicados y archivados) para el panel editor.
 */
function handleBlogAdminList_() {
  const masterSs = getMasterSpreadsheet_();
  ensureBlogPostsSheetSchema_(masterSs);
  const rows = readAllObjects_(masterSs, TABS.BLOG_POSTS);

  const posts = rows
    .map(function (r) { return deserializeBlogPost_(r, true); })
    .filter(function (p) { return Boolean(p.id && p.title); })
    .sort(function (a, b) {
      const da = String(a.updatedAt || a.publishedAt || a.createdAt || '');
      const db = String(b.updatedAt || b.publishedAt || b.createdAt || '');
      return db.localeCompare(da);
    });

  const counts = { all: posts.length, published: 0, draft: 0, archived: 0 };
  const catMap = {};

  posts.forEach(function (p) {
    if (p.status === 'PUBLISHED') counts.published++;
    else if (p.status === 'ARCHIVED') counts.archived++;
    else counts.draft++;

    const key = normalizeText_(p.category);
    if (key && !catMap[key]) catMap[key] = p.category;
  });

  const categories = Object.keys(catMap)
    .map(function (k) { return catMap[k]; })
    .sort(function (a, b) { return a.localeCompare(b, 'es', { sensitivity: 'base' }); });

  return {
    posts: posts,
    items: posts,
    categories: categories,
    counts: counts,
    syncedAt: nowIso_(),
    fetchedAt: nowIso_()
  };
}

/**
 * Acción PRIVADA: BLOG_UPSERT (OPERATOR, useLock)
 * Crea o actualiza una entrada del blog e invalida la caché pública inmediatamente.
 */
function handleBlogUpsert_(payload) {
  const input = (payload && payload.post && typeof payload.post === 'object') ? payload.post : payload;
  if (!input || typeof input !== 'object') {
    throw createApiError_('VALIDATION_ERROR', 'Datos de artículo inválidos.');
  }

  const masterSs = getMasterSpreadsheet_();
  ensureBlogPostsSheetSchema_(masterSs);

  const activeRows = readAllObjects_(masterSs, TABS.BLOG_POSTS);
  const allRows = readAllObjects_(masterSs, TABS.BLOG_POSTS, { includeDeleted: true });
  let existingRow = null;
  const targetId = asString_(input.id);

  if (targetId) {
    for (let i = 0; i < allRows.length; i++) {
      if (asString_(allRows[i].id) === targetId) {
        existingRow = allRows[i];
        break;
      }
    }
  }

  const record = serializeBlogPost_(input, existingRow, activeRows);
  const res = upsertObjectRow_(masterSs, TABS.BLOG_POSTS, 'id', record);
  SpreadsheetApp.flush();
  invalidateBlogCache_();

  return {
    action: res.action,
    post: deserializeBlogPost_(record, true)
  };
}

/**
 * Acción PRIVADA: BLOG_DELETE (ADMIN, useLock)
 * Borrado lógico (`deletedAt`) por `id` e invalidación inmediata de caché pública.
 */
function handleBlogDelete_(payload) {
  const id = asString_(payload && payload.id);
  if (!id) {
    throw createApiError_('VALIDATION_ERROR', 'El campo "id" es obligatorio para eliminar.');
  }

  const masterSs = getMasterSpreadsheet_();
  ensureBlogPostsSheetSchema_(masterSs);
  const deleted = softDeleteByKey_(masterSs, TABS.BLOG_POSTS, 'id', id);
  SpreadsheetApp.flush();
  invalidateBlogCache_();

  return {
    deleted: deleted,
    id: id
  };
}

/**
 * Utilidad de diagnóstico ejecutable desde el editor de Google Apps Script.
 */
function testBlogService() {
  const masterSs = getMasterSpreadsheet_();
  const sheet = ensureBlogPostsSheetSchema_(masterSs);
  const adminRes = handleBlogAdminList_();
  const pubRes = handleBlogPublicList_({ forceRefresh: true });
  Logger.log('=== DIAGNÓSTICO 12_BlogService ===');
  Logger.log('Pestaña: ' + sheet.getName() + ' | Total posts activos: ' + adminRes.counts.all + ' | Publicados: ' + pubRes.totalCount);
  return {
    sheetName: sheet.getName(),
    counts: adminRes.counts,
    publicTotal: pubRes.totalCount
  };
}
