/**
 * ============================================================================
 * 02_Utils.gs — Utilidades de normalización, seguridad, JSON y criptografía
 * ============================================================================
 */

const LEGACY_EMPTY_MARKERS_ = {
  'nan': true,
  'null': true,
  'undefined': true,
  'sin dato': true,
  'sn': true,
  's/n': true,
  'n/a': true
};

/**
 * Construye respuesta JSON estándar para Web App (sin fugas de stack trace).
 */
function jsonResponse_(body) {
  return ContentService
    .createTextOutput(JSON.stringify(body))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Parsea de forma segura el cuerpo de un POST (text/plain o application/json).
 */
function parseRequestBody_(e) {
  if (!e || !e.postData || !e.postData.contents) {
    throw createApiError_('BAD_REQUEST', 'Cuerpo de solicitud vacío.');
  }
  try {
    const parsed = JSON.parse(e.postData.contents);
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('JSON raíz inválido');
    }
    return parsed;
  } catch (_err) {
    throw createApiError_('BAD_REQUEST', 'JSON malformado en el cuerpo de la solicitud.');
  }
}

/**
 * Crea un error tipado controlado para devolver códigos limpios al cliente.
 */
function createApiError_(code, message, details) {
  const err = new Error(message);
  err.apiCode = code || 'INTERNAL_ERROR';
  if (details !== undefined) {
    err.apiDetails = details;
  }
  return err;
}

/**
 * Fecha/hora ISO actual en UTC.
 */
function nowIso_() {
  return new Date().toISOString();
}

/**
 * Normaliza texto para búsquedas sin tildes, en minúsculas y sin espacios dobles.
 */
function normalizeText_(val) {
  if (val === null || val === undefined) return '';
  return String(val)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Construye una clave compuesta de búsqueda (searchKey).
 */
function buildSearchKey_(parts) {
  return parts
    .map(function (p) { return normalizeText_(p); })
    .filter(function (p) { return p.length > 0 && !LEGACY_EMPTY_MARKERS_[p]; })
    .join(' ');
}

/**
 * Convierte marcadores legados ('nan', 'SIN DATO', 'SN') a cadena vacía.
 */
function cleanLegacyValue_(val) {
  if (val === null || val === undefined) return '';
  const str = String(val).trim();
  if (!str) return '';
  if (LEGACY_EMPTY_MARKERS_[str.toLowerCase()]) {
    return '';
  }
  return str;
}

/**
 * Convierte a string de forma segura (evita que IDs/cédulas/teléfonos sean números).
 */
function asString_(val) {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) {
    return Utilities.formatDate(val, CONFIG.TIMEZONE, 'yyyy-MM-dd');
  }
  return String(val).trim();
}

/**
 * Convierte a número finito seguro.
 */
function asNumber_(val, fallback) {
  const def = fallback !== undefined ? fallback : 0;
  if (val === null || val === undefined || val === '') return def;
  const n = Number(val);
  return isFinite(n) ? n : def;
}

/**
 * Convierte a booleano seguro.
 */
function asBool_(val, fallback) {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    const lower = val.trim().toLowerCase();
    if (lower === 'true' || lower === '1' || lower === 'si' || lower === 'sí') return true;
    if (lower === 'false' || lower === '0' || lower === 'no') return false;
  }
  if (typeof val === 'number') return val !== 0;
  return fallback !== undefined ? fallback : false;
}

/**
 * JSON.parse tolerante a fallos.
 */
function safeJsonParse_(raw, fallback) {
  if (raw === null || raw === undefined || raw === '') return fallback;
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(String(raw));
  } catch (_err) {
    return fallback;
  }
}

/**
 * Protección contra inyección de fórmulas en Google Sheets (=, +, -, @, tab, cr).
 * Google Sheets oculta el apóstrofo inicial al mostrar y al leer valores de texto.
 */
function sanitizeSheetText_(val) {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (/^[=+\-@\t\r]/.test(str)) {
    return "'" + str;
  }
  return str;
}

/**
 * Valida que un Spreadsheet ID tenga el formato permitido por Google Drive.
 */
function isValidDriveId_(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_-]{15,120}$/.test(id.trim());
}

/**
 * Extrae { year, month, isoDate, timestamp } desde un timestamp ms, Date o string YYYY-MM-DD.
 */
function parseDateParts_(input) {
  let d;
  if (typeof input === 'number' && isFinite(input)) {
    d = new Date(input);
  } else if (input instanceof Date) {
    d = input;
  } else if (typeof input === 'string' && input.trim()) {
    const trimmed = input.trim();
    const ymd = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
    if (ymd) {
      d = new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]), 12, 0, 0);
    } else {
      d = new Date(trimmed);
    }
  } else {
    d = new Date();
  }

  if (isNaN(d.getTime())) {
    d = new Date();
  }

  const isoDate = Utilities.formatDate(d, CONFIG.TIMEZONE, 'yyyy-MM-dd');
  const parts = isoDate.split('-');
  return {
    year: Number(parts[0]),
    month: Number(parts[1]),
    isoDate: isoDate,
    timestamp: d.getTime()
  };
}

/**
 * Convierte arreglo de bytes a hexadecimal.
 */
function bytesToHex_(bytes) {
  return bytes.map(function (b) {
    const v = b < 0 ? b + 256 : b;
    return (v < 16 ? '0' : '') + v.toString(16);
  }).join('');
}

/**
 * Convierte texto hexadecimal a arreglo de bytes (0..255).
 */
function hexToBytes_(hex) {
  const out = [];
  for (let i = 0; i < hex.length; i += 2) {
    out.push(parseInt(hex.substr(i, 2), 16));
  }
  return out;
}

/**
 * Comparación en tiempo constante para hashes/firmas.
 */
function constantTimeEqual_(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i++) {
    diff |= (sa.charCodeAt(i) ^ sb.charCodeAt(i));
  }
  return diff === 0;
}

/**
 * Hash SHA-256 con sal para almacenar tokens en Users_Tokens sin texto plano.
 */
function hashTokenWithSalt_(rawToken, existingSalt) {
  const salt = existingSalt || Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  const digest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    salt + ':' + rawToken,
    Utilities.Charset.UTF_8
  );
  return salt + ':' + bytesToHex_(digest);
}

/**
 * Verifica un token sin procesar contra el hash guardado (salt:hex).
 */
function verifySaltedTokenHash_(rawToken, storedHash) {
  if (!rawToken || !storedHash) return false;
  const idx = String(storedHash).indexOf(':');
  if (idx <= 0) return false;
  const salt = storedHash.slice(0, idx);
  const candidate = hashTokenWithSalt_(rawToken, salt);
  return constantTimeEqual_(candidate, storedHash);
}

/**
 * Obtiene o inicializa la clave maestra de cifrado de credenciales en ScriptProperties.
 */
function getCredentialSecretKey_() {
  const props = PropertiesService.getScriptProperties();
  let key = props.getProperty('CREDENTIAL_SECRET_KEY');
  if (!key) {
    key = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
    props.setProperty('CREDENTIAL_SECRET_KEY', key);
  }
  return key;
}

/**
 * Genera flujo de bytes SHA-256 en modo contador para cifrar/descifrar credenciales.
 */
function deriveKeystream_(secretKey, nonce, length) {
  const out = [];
  let counter = 0;
  while (out.length < length) {
    const block = Utilities.computeDigest(
      Utilities.DigestAlgorithm.SHA_256,
      secretKey + '|' + nonce + '|' + counter,
      Utilities.Charset.UTF_8
    );
    for (let i = 0; i < block.length && out.length < length; i++) {
      out.push(block[i] < 0 ? block[i] + 256 : block[i]);
    }
    counter++;
  }
  return out;
}

/**
 * Cifra contraseñas de portales (EPS/ARL/etc.) con nonce aleatorio + HMAC-SHA256.
 * Formato: "v1:<nonceHex>:<cipherHex>:<hmacHex>"
 */
function encryptSecret_(plainText) {
  const text = asString_(plainText);
  if (!text) return '';
  if (text.indexOf('v1:') === 0) return text; // Ya cifrado

  const secretKey = getCredentialSecretKey_();
  const nonce = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  const plainBytes = Utilities.newBlob(text).getBytes().map(function (b) {
    return b < 0 ? b + 256 : b;
  });
  const stream = deriveKeystream_(secretKey, nonce, plainBytes.length);
  const cipherBytes = plainBytes.map(function (b, idx) { return b ^ stream[idx]; });
  const cipherHex = bytesToHex_(cipherBytes);
  const mac = bytesToHex_(
    Utilities.computeHmacSha256Signature('v1:' + nonce + ':' + cipherHex, secretKey)
  );
  return 'v1:' + nonce + ':' + cipherHex + ':' + mac;
}

/**
 * Descifra contraseñas almacenadas en Client_Credentials verificando integridad HMAC.
 */
function decryptSecret_(encoded) {
  const str = asString_(encoded);
  if (!str) return '';
  if (str.indexOf('v1:') !== 0) {
    return str; // Compatibilidad con migración heredada antes de cifrar
  }

  const parts = str.split(':');
  if (parts.length !== 4) return '';
  const nonce = parts[1];
  const cipherHex = parts[2];
  const expectedMac = parts[3];

  const secretKey = getCredentialSecretKey_();
  const actualMac = bytesToHex_(
    Utilities.computeHmacSha256Signature('v1:' + nonce + ':' + cipherHex, secretKey)
  );
  if (!constantTimeEqual_(actualMac, expectedMac)) {
    return '';
  }

  const cipherBytes = hexToBytes_(cipherHex);
  const stream = deriveKeystream_(secretKey, nonce, cipherBytes.length);
  const signedBytes = cipherBytes.map(function (b, idx) {
    const v = b ^ stream[idx];
    return v > 127 ? v - 256 : v;
  });
  return Utilities.newBlob(signedBytes).getDataAsString('UTF-8');
}
