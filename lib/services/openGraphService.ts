import { gasClient } from '../api/gasClient';
import type { CodeFakerFetchOgResponse } from '../api/types';

export interface ValidatedPublicUrl {
  valid: true;
  normalizedUrl: string;
  hostname: string;
  domain: string;
  origin: string;
}

export interface InvalidPublicUrl {
  valid: false;
  error: string;
}

export type PublicUrlValidationResult = ValidatedPublicUrl | InvalidPublicUrl;

export interface OpenGraphPreviewResult extends CodeFakerFetchOgResponse {
  warning?: string;
}

const isPrivateOrReservedIpv4 = (hostname: string): boolean => {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (!m) return false;
  const [a, b, c, d] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  if (a > 255 || b > 255 || c > 255 || d > 255) return true;

  if (a === 0) return true;
  if (a === 10) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;
  return false;
};

/**
 * Valida que una URL use exclusivamente http:// o https:// hacia un dominio público
 * (bloquea javascript:, data:, localhost, dominios .local/.internal e IPs privadas).
 */
export function validatePublicHttpUrl(rawInput: string): PublicUrlValidationResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { valid: false, error: 'Ingresa la URL de la aplicación.' };
  }
  if (trimmed.length > 2048 || /[\s\r\n\t]/.test(trimmed)) {
    return { valid: false, error: 'La URL contiene espacios o caracteres inválidos.' };
  }

  // Si el usuario escribió un esquema explícito distinto a http/https (ej. javascript:, data:, file:), rechazar de inmediato
  const explicitScheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(trimmed);
  if (explicitScheme) {
    const scheme = explicitScheme[1].toLowerCase();
    if (scheme !== 'http' && scheme !== 'https') {
      return { valid: false, error: 'Solo se permiten URLs con protocolo http:// o https://.' };
    }
  }

  const candidate = explicitScheme ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { valid: false, error: 'El formato de la URL no es válido.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, error: 'Solo se permiten URLs con protocolo http:// o https://.' };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, error: 'No se permiten credenciales dentro de la URL.' };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.+$/, '');

  // Bloquear IPv6 literales, hosts sin punto o dominios locales/internos
  if (!hostname || hostname.includes(':') || hostname.includes('[') || !hostname.includes('.')) {
    return { valid: false, error: 'Se requiere un dominio público válido (no se permite localhost ni direcciones internas).' };
  }

  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.home.arpa') ||
    hostname === 'metadata.google.internal'
  ) {
    return { valid: false, error: 'No se permiten dominios locales o internos.' };
  }

  if (/^\d+$/.test(hostname) || /^0x[0-9a-f]+$/i.test(hostname) || isPrivateOrReservedIpv4(hostname)) {
    return { valid: false, error: 'No se permiten direcciones IP privadas o reservadas.' };
  }

  const domain = hostname.replace(/^www\./, '');

  return {
    valid: true,
    normalizedUrl: parsed.toString(),
    hostname,
    domain,
    origin: parsed.origin,
  };
}

/**
 * Comprueba de forma segura que una URL externa (enlace o imagen) sea http(s) pública.
 */
export function isSafePublicHttpUrl(url?: string | null): boolean {
  if (!url) return false;
  return validatePublicHttpUrl(url).valid;
}

export function buildFaviconUrl(hostname: string): string {
  if (!hostname) return '';
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=64`;
}

export function normalizeCodeFakerTags(raw: string | string[]): string[] {
  const list = Array.isArray(raw) ? raw : raw.split(',');
  const seen = new Set<string>();
  const out: string[] = [];

  for (const item of list) {
    const clean = String(item ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
    if (!clean) continue;
    const key = clean
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 20) break;
  }

  return out;
}

async function fetchMicrolinkFallback(
  validated: ValidatedPublicUrl,
  timeoutMs = 10000
): Promise<OpenGraphPreviewResult | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const endpoint = `https://api.microlink.io/?url=${encodeURIComponent(validated.normalizedUrl)}`;
    const res = await fetch(endpoint, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    window.clearTimeout(timer);

    if (!res.ok) return null;
    const json = (await res.json()) as {
      status?: string;
      data?: {
        title?: string;
        description?: string;
        image?: { url?: string };
        logo?: { url?: string };
        url?: string;
      };
    };

    if (json.status !== 'success' || !json.data) return null;

    const rawImg = json.data.image?.url || '';
    const rawLogo = json.data.logo?.url || '';
    const safeImage = isSafePublicHttpUrl(rawImg) ? rawImg : '';
    const safeFavicon = isSafePublicHttpUrl(rawLogo) ? rawLogo : buildFaviconUrl(validated.hostname);

    return {
      url: validated.normalizedUrl,
      domain: validated.domain,
      ogTitle: (json.data.title || '').trim().slice(0, 200) || validated.domain,
      ogDescription: (json.data.description || '').trim().slice(0, 500),
      ogImage: safeImage,
      ogFavicon: safeFavicon,
      source: 'microlink',
    };
  } catch {
    window.clearTimeout(timer);
    return null;
  }
}

/**
 * Extractor Open Graph híbrido:
 * 1. Valida protocolo http(s) público (defensa SSRF en cliente).
 * 2. Consulta `CODEFAKER_FETCH_OG` en Google Apps Script si la sesión tiene permiso.
 * 3. Si falla o no trae imagen OG, intenta enriquecimiento vía Microlink (10s).
 * 4. Si ambos fallan, devuelve respaldo limpio con favicon y dominio editable.
 */
export async function fetchOpenGraphPreview(
  rawUrl: string,
  options: { canUseGas?: boolean } = {}
): Promise<OpenGraphPreviewResult> {
  const validated = validatePublicHttpUrl(rawUrl);
  if (!validated.valid) {
    throw new Error(validated.error);
  }

  let gasResult: CodeFakerFetchOgResponse | null = null;
  let gasErrorMessage = '';

  if (options.canUseGas !== false) {
    try {
      const res = await gasClient.codeFakerFetchOg(validated.normalizedUrl);
      gasResult = {
        ...res,
        url: validated.normalizedUrl,
        domain: res.domain || validated.domain,
        ogImage: isSafePublicHttpUrl(res.ogImage) ? res.ogImage : '',
        ogFavicon: isSafePublicHttpUrl(res.ogFavicon) ? res.ogFavicon : buildFaviconUrl(validated.hostname),
        source: 'gas',
      };

      // Si GAS obtuvo título e imagen OG completos, retornamos de inmediato
      if (gasResult.ogTitle && gasResult.ogImage) {
        return gasResult;
      }
    } catch (err) {
      gasErrorMessage = err instanceof Error ? err.message : '';
    }
  }

  // Fallback automático o enriquecimiento con Microlink (timeout 10s)
  const microlinkResult = await fetchMicrolinkFallback(validated, 10000);
  if (microlinkResult) {
    if (gasResult) {
      return {
        url: validated.normalizedUrl,
        domain: gasResult.domain || microlinkResult.domain,
        ogTitle:
          gasResult.ogTitle && gasResult.ogTitle !== validated.domain
            ? gasResult.ogTitle
            : microlinkResult.ogTitle,
        ogDescription: gasResult.ogDescription || microlinkResult.ogDescription,
        ogImage: gasResult.ogImage || microlinkResult.ogImage,
        ogFavicon: gasResult.ogFavicon || microlinkResult.ogFavicon,
        source: gasResult.ogImage ? 'gas' : 'microlink',
      };
    }
    return microlinkResult;
  }

  // Si GAS obtuvo al menos título/descripción sin imagen, conservarlo
  if (gasResult) {
    return gasResult;
  }

  // Último recurso: ficha limpia con favicon + dominio editable
  return {
    url: validated.normalizedUrl,
    domain: validated.domain,
    ogTitle: validated.domain,
    ogDescription: '',
    ogImage: '',
    ogFavicon: buildFaviconUrl(validated.hostname),
    source: 'fallback',
    warning:
      gasErrorMessage ||
      'No se pudieron extraer etiquetas Open Graph automáticamente; puedes completar los campos manualmente.',
  };
}
