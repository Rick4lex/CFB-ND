/**
 * ============================================================================
 * 04_SheetEngine.gs — Motor de lectura/escritura por lotes e índices en caché
 * ============================================================================
 *
 * Principios de rendimiento para alto volumen:
 * - Una sola llamada getValues() por tabla (nunca lectura celda por celda).
 * - Escritura en lote con setValues().
 * - Índice id -> rowIndex cacheado en CacheService para updates O(1).
 * - Coerción segura de tipos + sanitización anti-fórmulas en celdas de texto.
 */

const SHEET_SS_MEMO_ = {};

/**
 * Abre un Spreadsheet con memoización en memoria durante la ejecución actual.
 */
function openSpreadsheetMemo_(spreadsheetId) {
  const id = asString_(spreadsheetId);
  if (!isValidDriveId_(id)) {
    throw createApiError_('INVALID_SPREADSHEET_ID', 'ID de Google Sheet inválido.');
  }
  if (!SHEET_SS_MEMO_[id]) {
    try {
      SHEET_SS_MEMO_[id] = SpreadsheetApp.openById(id);
    } catch (_err) {
      throw createApiError_('SPREADSHEET_ACCESS_ERROR', 'No se pudo abrir el archivo de Google Sheets solicitado.');
    }
  }
  return SHEET_SS_MEMO_[id];
}

/**
 * Garantiza que exista una pestaña con sus encabezados exactos.
 */
function ensureSheetWithHeaders_(ss, tabName, headers) {
  const expectedHeaders = headers || SCHEMAS[tabName];
  if (!expectedHeaders || !expectedHeaders.length) {
    throw createApiError_('INTERNAL_ERROR', 'Esquema no definido para la pestaña ' + tabName);
  }

  let sheet = ss.getSheetByName(tabName);
  if (!sheet) {
    sheet = ss.insertSheet(tabName);
    sheet.getRange(1, 1, 1, expectedHeaders.length).setValues([expectedHeaders]);
    sheet.setFrozenRows(1);
    return sheet;
  }

  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, expectedHeaders.length).setValues([expectedHeaders]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/**
 * Lee los encabezados actuales de una pestaña (o los del esquema si está vacía).
 */
function getSheetHeaders_(sheet, tabName) {
  const lastCol = sheet.getLastColumn();
  if (lastCol === 0 || sheet.getLastRow() === 0) {
    return (SCHEMAS[tabName] || []).slice();
  }
  const raw = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  return raw.map(function (h) { return asString_(h); });
}

/**
 * Lee todas las filas de una pestaña como arreglo de objetos.
 * Por defecto excluye registros con soft-delete (deletedAt !== '').
 */
function readAllObjects_(ss, tabName, options) {
  const opts = options || {};
  const sheet = ss.getSheetByName(tabName);
  if (!sheet) return [];

  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol === 0) return [];

  const matrix = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  const headers = matrix[0].map(function (h) { return asString_(h); });
  const deletedIdx = headers.indexOf('deletedAt');
  const includeDeleted = Boolean(opts.includeDeleted);
  const attachRowNumber = Boolean(opts.attachRowNumber);

  const result = [];
  for (let r = 1; r < matrix.length; r++) {
    const row = matrix[r];
    if (!includeDeleted && deletedIdx !== -1 && asString_(row[deletedIdx]) !== '') {
      continue;
    }
    // Ignorar filas totalmente vacías
    let hasData = false;
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      const colName = headers[c];
      if (!colName) continue;
      const val = row[c];
      if (val !== '' && val !== null && val !== undefined) {
        hasData = true;
      }
      obj[colName] = val;
    }
    if (!hasData) continue;
    if (attachRowNumber) {
      obj._rowNumber = r + 1; // 1-indexed en Sheets
    }
    result.push(obj);
  }
  return result;
}

/**
 * Construye o recupera de caché el índice { keyValue: rowNumber } de una pestaña.
 */
function getRowIndexMap_(ss, tabName, keyField) {
  const cacheKey = 'idx_' + ss.getId().slice(0, 14) + '_' + tabName + '_' + keyField;
  const cache = CacheService.getScriptCache();
  const cached = cache.get(cacheKey);
  if (cached) {
    const parsed = safeJsonParse_(cached, null);
    if (parsed && typeof parsed === 'object') {
      return parsed;
    }
  }

  const sheet = ensureSheetWithHeaders_(ss, tabName);
  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return {};

  const headers = getSheetHeaders_(sheet, tabName);
  const keyColIdx = headers.indexOf(keyField);
  if (keyColIdx === -1) return {};

  const keyValues = sheet.getRange(2, keyColIdx + 1, lastRow - 1, 1).getValues();
  const map = {};
  for (let i = 0; i < keyValues.length; i++) {
    const k = asString_(keyValues[i][0]);
    if (k) {
      map[k] = i + 2;
    }
  }

  // Solo cachear si el JSON cabe holgadamente en el límite de 100KB de CacheService
  const serialized = JSON.stringify(map);
  if (serialized.length < 90000) {
    cache.put(cacheKey, serialized, CONFIG.CACHE_TTL_ROW_INDEX);
  }
  return map;
}

/**
 * Invalida el caché de índice de una pestaña.
 */
function invalidateRowIndexCache_(ss, tabName, keyField) {
  const cacheKey = 'idx_' + ss.getId().slice(0, 14) + '_' + tabName + '_' + keyField;
  CacheService.getScriptCache().remove(cacheKey);
}

/**
 * Convierte un objeto JS a una fila alineada con headers, aplicando sanitización anti-fórmulas.
 */
function objectToSheetRow_(obj, headers) {
  return headers.map(function (col) {
    const val = obj[col];
    if (val === undefined || val === null) return '';
    if (typeof val === 'number' || typeof val === 'boolean') return val;
    if (val instanceof Date) return val.toISOString();
    if (typeof val === 'object') return sanitizeSheetText_(JSON.stringify(val));
    return sanitizeSheetText_(String(val));
  });
}

/**
 * Inserta o actualiza una fila buscando por keyField (usando índice O(1)).
 * Preserva columnas desconocidas si existieran al actualizar.
 */
function upsertObjectRow_(ss, tabName, keyField, record) {
  const sheet = ensureSheetWithHeaders_(ss, tabName);
  const headers = getSheetHeaders_(sheet, tabName);
  const keyVal = asString_(record[keyField]);
  if (!keyVal) {
    throw createApiError_('VALIDATION_ERROR', 'El campo clave "' + keyField + '" es obligatorio.');
  }

  const indexMap = getRowIndexMap_(ss, tabName, keyField);
  let targetRow = indexMap[keyVal];

  // Validación defensiva del índice cacheado contra la celda real
  if (targetRow) {
    const keyColIdx = headers.indexOf(keyField);
    if (targetRow > sheet.getLastRow()) {
      targetRow = null;
    } else {
      const actualKey = asString_(sheet.getRange(targetRow, keyColIdx + 1).getValue());
      if (actualKey !== keyVal) {
        invalidateRowIndexCache_(ss, tabName, keyField);
        const freshMap = getRowIndexMap_(ss, tabName, keyField);
        targetRow = freshMap[keyVal] || null;
      }
    }
  }

  const rowValues = objectToSheetRow_(record, headers);
  if (targetRow) {
    sheet.getRange(targetRow, 1, 1, headers.length).setValues([rowValues]);
    return { action: 'updated', rowNumber: targetRow };
  } else {
    const newRowNumber = sheet.getLastRow() + 1;
    sheet.getRange(newRowNumber, 1, 1, headers.length).setValues([rowValues]);
    invalidateRowIndexCache_(ss, tabName, keyField);
    return { action: 'inserted', rowNumber: newRowNumber };
  }
}

/**
 * Inserta o actualiza múltiples filas en lote (ideal para importaciones masivas).
 */
function bulkUpsertObjectRows_(ss, tabName, keyField, records) {
  if (!records || !records.length) {
    return { inserted: 0, updated: 0 };
  }

  const sheet = ensureSheetWithHeaders_(ss, tabName);
  const headers = getSheetHeaders_(sheet, tabName);
  const keyColIdx = headers.indexOf(keyField);
  if (keyColIdx === -1) {
    throw createApiError_('INTERNAL_ERROR', 'Columna clave no encontrada: ' + keyField);
  }

  const lastRow = sheet.getLastRow();
  const existingMatrix = lastRow > 1
    ? sheet.getRange(2, 1, lastRow - 1, headers.length).getValues()
    : [];

  const posByKey = {};
  for (let i = 0; i < existingMatrix.length; i++) {
    const k = asString_(existingMatrix[i][keyColIdx]);
    if (k) posByKey[k] = i;
  }

  let inserted = 0;
  let updated = 0;
  const rowsToAppend = [];
  let dirtyExisting = false;

  for (let i = 0; i < records.length; i++) {
    const rec = records[i];
    const keyVal = asString_(rec[keyField]);
    if (!keyVal) continue;
    const rowValues = objectToSheetRow_(rec, headers);

    if (posByKey[keyVal] !== undefined) {
      existingMatrix[posByKey[keyVal]] = rowValues;
      dirtyExisting = true;
      updated++;
    } else {
      posByKey[keyVal] = -1; // Evitar duplicados dentro del mismo lote
      rowsToAppend.push(rowValues);
      inserted++;
    }
  }

  if (dirtyExisting && existingMatrix.length > 0) {
    sheet.getRange(2, 1, existingMatrix.length, headers.length).setValues(existingMatrix);
  }
  if (rowsToAppend.length > 0) {
    const startRow = sheet.getLastRow() + 1;
    sheet.getRange(startRow, 1, rowsToAppend.length, headers.length).setValues(rowsToAppend);
  }

  invalidateRowIndexCache_(ss, tabName, keyField);
  return { inserted: inserted, updated: updated };
}

/**
 * Actualiza una sola columna de una fila ubicada por keyField.
 */
function patchRowFieldByKey_(ss, tabName, keyField, keyVal, targetField, newValue) {
  const sheet = ss.getSheetByName(tabName);
  if (!sheet || sheet.getLastRow() <= 1) return false;
  const headers = getSheetHeaders_(sheet, tabName);
  const targetColIdx = headers.indexOf(targetField);
  if (targetColIdx === -1) return false;

  const indexMap = getRowIndexMap_(ss, tabName, keyField);
  const rowNum = indexMap[asString_(keyVal)];
  if (!rowNum || rowNum > sheet.getLastRow()) return false;

  const safeVal = (typeof newValue === 'string') ? sanitizeSheetText_(newValue) : newValue;
  sheet.getRange(rowNum, targetColIdx + 1).setValue(safeVal);
  return true;
}

/**
 * Eliminación lógica (soft delete) marcando deletedAt y updatedAt.
 */
function softDeleteByKey_(ss, tabName, keyField, keyVal) {
  const sheet = ss.getSheetByName(tabName);
  if (!sheet || sheet.getLastRow() <= 1) return false;
  const headers = getSheetHeaders_(sheet, tabName);
  const deletedIdx = headers.indexOf('deletedAt');
  const updatedIdx = headers.indexOf('updatedAt');
  if (deletedIdx === -1) return false;

  const indexMap = getRowIndexMap_(ss, tabName, keyField);
  const rowNum = indexMap[asString_(keyVal)];
  if (!rowNum || rowNum > sheet.getLastRow()) return false;

  const ts = nowIso_();
  sheet.getRange(rowNum, deletedIdx + 1).setValue(ts);
  if (updatedIdx !== -1) {
    sheet.getRange(rowNum, updatedIdx + 1).setValue(ts);
  }
  return true;
}

/**
 * Reemplaza todas las filas hijas que coincidan con parentKeyField === parentKeyVal
 * en una tabla normalizada (ej. Client_Beneficiaries o Client_Credentials).
 */
function replaceChildRowsByParent_(ss, tabName, parentKeyField, parentKeyVal, newRecords) {
  const sheet = ensureSheetWithHeaders_(ss, tabName);
  const headers = getSheetHeaders_(sheet, tabName);
  const parentColIdx = headers.indexOf(parentKeyField);
  if (parentColIdx === -1) {
    throw createApiError_('INTERNAL_ERROR', 'Columna padre no encontrada en ' + tabName);
  }

  const lastRow = sheet.getLastRow();
  const keptRows = [];
  if (lastRow > 1) {
    const existing = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
    const targetParent = asString_(parentKeyVal);
    for (let i = 0; i < existing.length; i++) {
      if (asString_(existing[i][parentColIdx]) !== targetParent) {
        keptRows.push(existing[i]);
      }
    }
  }

  const addedRows = (newRecords || []).map(function (rec) {
    return objectToSheetRow_(rec, headers);
  });
  const finalRows = keptRows.concat(addedRows);

  // Limpiar cuerpo y escribir en lote atómico
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, headers.length).clearContent();
  }
  if (finalRows.length > 0) {
    sheet.getRange(2, 1, finalRows.length, headers.length).setValues(finalRows);
  }
  invalidateRowIndexCache_(ss, tabName, 'id');
}
