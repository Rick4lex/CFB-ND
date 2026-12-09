import type { BlogPost } from './types';

export const BLOG_DEFAULT_CATEGORIES = [
  'Normativa',
  'Actualización',
  'SMMLV',
  'Calendario PILA',
  'Independientes',
  'Guías',
] as const;

export function slugifyBlogTitle(raw: string): string {
  const cleaned = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 96);
  return cleaned || 'nuevo-articulo';
}

export function estimateReadTimeMinutes(contentMd: string): number {
  const plain = String(contentMd || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[#>*_`[\]()|!-]/g, ' ')
    .trim();
  if (!plain) return 1;
  const words = plain.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.min(60, Math.ceil(words / 200)));
}

export function formatBlogDate(iso?: string): string {
  if (!iso) return 'Sin fecha';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return parsed.toLocaleDateString('es-CO', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Permite únicamente esquemas seguros en enlaces Markdown (bloquea javascript:, vbscript:, data:).
 */
export function sanitizeMarkdownHref(rawHref?: string): string {
  const val = String(rawHref || '').trim();
  if (!val) return '#';
  if (val.startsWith('#') || val.startsWith('/')) return val;
  if (/^(https?:\/\/|mailto:|tel:)/i.test(val)) return val;
  return '#';
}

const DRIVE_FILE_ID_REGEX = /^[a-zA-Z0-9_-]{15,120}$/;

/**
 * Extrae el FILE_ID de enlaces de Google Drive (file/d/..., open?id=..., uc?id=..., thumbnail?id=..., lh3/d/...).
 */
export function extractGoogleDriveFileId(rawUrl?: string): string | null {
  const val = String(rawUrl || '').trim();
  if (!val) return null;
  try {
    const parsed = new URL(val);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();

    if (host === 'drive.google.com' || host === 'docs.google.com') {
      const pathMatch = /\/(?:file\/)?d\/([a-zA-Z0-9_-]{15,120})/.exec(parsed.pathname);
      if (pathMatch && DRIVE_FILE_ID_REGEX.test(pathMatch[1])) {
        return pathMatch[1];
      }
      const idParam = parsed.searchParams.get('id')?.trim() || '';
      if (DRIVE_FILE_ID_REGEX.test(idParam)) {
        return idParam;
      }
      return null;
    }

    if (host === 'lh3.googleusercontent.com') {
      const lhMatch = /^\/d\/([a-zA-Z0-9_-]{15,120})/.exec(parsed.pathname);
      if (lhMatch && DRIVE_FILE_ID_REGEX.test(lhMatch[1])) {
        return lhMatch[1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Convierte automáticamente un enlace compartido de Google Drive a URL directa renderizable en <img>.
 * Si no es un enlace de Drive, devuelve el valor original sin cambios.
 */
export function normalizeDriveImageUrl(rawUrl?: string, width = 1600): string {
  const val = String(rawUrl || '').trim();
  if (!val) return '';
  try {
    const parsed = new URL(val);
    const host = parsed.hostname.toLowerCase();
    if (host === 'drive.google.com' || host === 'docs.google.com') {
      const fileId = extractGoogleDriveFileId(val);
      if (fileId) {
        return `https://lh3.googleusercontent.com/d/${fileId}=w${width}`;
      }
    }
  } catch {
    return val;
  }
  return val;
}

/**
 * Devuelve una URL secundaria de respaldo (thumbnail de Drive) si la URL primaria de lh3 falla.
 */
export function getDriveImageFallbackUrl(rawUrl?: string, width = 1600): string | null {
  const val = String(rawUrl || '').trim();
  if (!val) return null;
  const fileId = extractGoogleDriveFileId(val);
  if (!fileId) return null;
  const fallback = `https://drive.google.com/thumbnail?id=${fileId}&sz=w${width}`;
  return val === fallback ? null : fallback;
}

/**
 * Permite únicamente URLs http(s) o imágenes raster base64 seguras (bloquea SVG/scripts).
 * Convierte automáticamente enlaces compartidos de Google Drive a enlaces directos de imagen.
 */
export function sanitizeMarkdownImageSrc(rawSrc?: string): string {
  const val = String(rawSrc || '').trim();
  if (!val) return '';
  if (/^https?:\/\/\S+$/i.test(val)) return normalizeDriveImageUrl(val);
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(val)) return val;
  return '';
}

export function buildBlogPublicHashUrl(slug: string): string {
  if (typeof window === 'undefined') return `#/blog/${encodeURIComponent(slug)}`;
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}#/blog/${encodeURIComponent(slug)}`;
}

export function buildBlogWhatsAppShareUrl(title: string, slug: string): string {
  const articleUrl = buildBlogPublicHashUrl(slug);
  const text = `${title}\n${articleUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/**
 * Plantillas iniciales opcionales basadas en las novedades base de CFBra!nd.
 */
export const STARTER_BLOG_TEMPLATES: Array<Partial<BlogPost>> = [
  {
    title: 'Nuevo SMMLV y Auxilio de Transporte: valores base para seguridad social',
    slug: 'nuevo-smmlv-y-auxilio-de-transporte',
    category: 'SMMLV',
    excerpt:
      'Conoce los nuevos valores base para la liquidación de aportes a salud, pensión, ARL y caja de compensación durante el año en curso.',
    tags: ['SMMLV', 'PILA', 'Aportes'],
    author: 'Equipo CFBra!nd',
    featured: true,
    status: 'DRAFT',
    contentMd: `## Valores de referencia para este año

El ajuste anual del **Salario Mínimo Mensual Legal Vigente (SMMLV)** actualiza automáticamente el Ingreso Base de Cotización (IBC) mínimo para trabajadores dependientes e independientes en Colombia.

| Concepto | Porcentaje de aporte | Observación |
| --- | --- | --- |
| Salud (EPS) | 12.5% | En independientes lo asume el cotizante |
| Pensión (AFP) | 16% | Aplica sobre el IBC reportado |
| Riesgos Laborales (ARL) | 0.522% – 6.96% | Según nivel de riesgo (I a V) |
| Caja de Compensación | 0% – 4% | Opcional para independientes (0.6% o 2%) |

> **Recomendación CFBra!nd:** Antes de liquidar tu planilla PILA, valida tu nivel de riesgo ARL y verifica que el IBC no quede por debajo de 1 SMMLV para evitar intereses de mora.

### Pasos para actualizar tu cotización

1. Revisa el monto exacto de tus ingresos mensuales o salario pactado.
2. Calcula tu IBC real en nuestro **Cotizador de Seguridad Social**.
3. Verifica la fecha límite de pago según los dos últimos dígitos de tu documento.

- [x] Validar nuevo valor de SMMLV vigente
- [x] Revisar fechas de vencimiento PILA del mes
- [ ] Confirmar pago oportuno antes del día hábil límite`,
  },
  {
    title: 'Cambios en aportes de independientes: guía práctica para cotizar sin errores',
    slug: 'cambios-en-aportes-de-independientes',
    category: 'Normativa',
    excerpt:
      'Resumen práctico de las resoluciones vigentes sobre el cálculo del 40% del IBC, presunción de costos y novedades en la planilla PILA.',
    tags: ['Independientes', 'Normativa', 'IBC'],
    author: 'Equipo CFBra!nd',
    featured: false,
    status: 'DRAFT',
    contentMd: `## ¿Cómo se calcula hoy el aporte de un independiente?

Para los trabajadores independientes con ingresos mensuales iguales o superiores a 1 SMMLV, el **Ingreso Base de Cotización (IBC)** corresponde al **40% del valor mensualizado de los ingresos netos**, sin que pueda ser inferior a 1 SMMLV ni superior a 25 SMMLV.

### Puntos clave a tener en cuenta

- **Pago mes vencido:** Los aportes se liquidan sobre los ingresos efectivamente percibidos en el mes anterior.
- **Esquema de presunción de costos:** Si eres independiente por cuenta propia, puedes aplicar la tabla de costos de la UGPP según tu actividad económica antes de calcular el 40%.
- **Novedades en planilla:** Reporta oportunamente ingresos, retiros o incapacidades para evitar cobros duplicados o rechazos en EPS.

> **¿Necesitas apoyo con tu afiliación o liquidación?** En CFBra!nd gestionamos tu planilla PILA y tus trámites ante EPS, pensión, ARL y caja de compensación.`,
  },
];
