import type { BrandingElement } from './db';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export function normalizeHex(raw?: string, fallback = '#000000'): string {
  if (!raw) return fallback;
  const cleaned = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split('')
      .map((ch) => ch + ch)
      .join('')
      .toUpperCase();
    return `#${expanded}`;
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  return fallback;
}

export function hexToRgb(hex: string): RgbColor | null {
  const norm = normalizeHex(hex, '');
  if (!norm) return null;
  const intVal = parseInt(norm.slice(1), 16);
  return {
    r: (intVal >> 16) & 255,
    g: (intVal >> 8) & 255,
    b: intVal & 255,
  };
}

export function rgbToHex({ r, g, b }: RgbColor): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function hexToRgbString(hex: string): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return '';
  return `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
}

/**
 * Luminancia relativa WCAG 2.1 (0 = negro puro, 1 = blanco puro)
 */
export function getRelativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel(rgb.r) + 0.7152 * channel(rgb.g) + 0.0722 * channel(rgb.b);
}

/**
 * Relación de contraste WCAG 2.1 entre dos colores HEX (rango 1..21)
 */
export function getContrastRatio(fgHex: string, bgHex: string): number {
  const l1 = getRelativeLuminance(fgHex);
  const l2 = getRelativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export interface ContrastEvaluation {
  ratio: number;
  ratioLabel: string;
  level: 'AAA' | 'AA' | 'AA_LARGE' | 'LOW';
  label: string;
  ok: boolean;
}

export function evaluateContrast(fgHex: string, bgHex: string): ContrastEvaluation {
  const ratio = getContrastRatio(fgHex, bgHex);
  const ratioLabel = `${ratio.toFixed(1)}:1`;
  if (ratio >= 7) {
    return { ratio, ratioLabel, level: 'AAA', label: 'AAA', ok: true };
  }
  if (ratio >= 4.5) {
    return { ratio, ratioLabel, level: 'AA', label: 'AA', ok: true };
  }
  if (ratio >= 3) {
    return { ratio, ratioLabel, level: 'AA_LARGE', label: 'Grande', ok: true };
  }
  return { ratio, ratioLabel, level: 'LOW', label: 'Bajo', ok: false };
}

/**
 * Elige blanco o negro según mejor contraste contra un fondo dado.
 */
export function pickReadableTextColor(bgHex: string, light = '#FFFFFF', dark = '#1F1B18'): string {
  return getContrastRatio(light, bgHex) >= getContrastRatio(dark, bgHex) ? light : dark;
}

/**
 * Comprime una imagen local (File o Blob) a Data URL optimizada para localStorage y Google Sheets.
 */
export function compressImageToDataUrl(
  file: Blob,
  options: { maxDimension?: number; quality?: number; preservePng?: boolean } = {}
): Promise<string> {
  const { maxDimension = 560, quality = 0.78, preservePng = false } = options;

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer el archivo de imagen.'));
    reader.onload = () => {
      const src = reader.result as string;
      const img = new Image();
      img.onerror = () => reject(new Error('El archivo no es una imagen válida.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(src);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);

        const isPng = file.type === 'image/png' || preservePng;
        let out = isPng
          ? canvas.toDataURL('image/png')
          : canvas.toDataURL('image/webp', quality);

        // Si PNG resulta demasiado pesado para Sheets (> 28KB), convertir a WebP con transparencia
        if (out.length > 28000) {
          out = canvas.toDataURL('image/webp', 0.76);
        }
        if (out.length > 34000) {
          out = canvas.toDataURL('image/jpeg', 0.72);
        }
        resolve(out);
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

function colorDistance(a: RgbColor, b: RgbColor): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11);
}

/**
 * Extrae los N colores más representativos y visualmente distintos de una imagen (URL o Data URL).
 */
export function extractDominantColorsFromImage(imageUrl: string, count = 6): Promise<string[]> {
  return new Promise((resolve, reject) => {
    if (!imageUrl) {
      reject(new Error('No hay imagen para analizar.'));
      return;
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onerror = () =>
      reject(new Error('No se pudo cargar la imagen (puede bloquear permisos CORS). Prueba subiendo el archivo local.'));
    img.onload = () => {
      try {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas no disponible.'));
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        // Cuantización rápida en cubetas de 24 niveles por canal
        const buckets = new Map<string, { r: number; g: number; b: number; weight: number }>();
        for (let i = 0; i < data.length; i += 4) {
          const alpha = data[i + 3];
          if (alpha < 128) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];

          const qr = Math.floor(r / 24);
          const qg = Math.floor(g / 24);
          const qb = Math.floor(b / 24);
          const key = `${qr}-${qg}-${qb}`;

          // Dar ligeramente más peso a colores con saturación para evitar que solo salgan grises
          const maxC = Math.max(r, g, b);
          const minC = Math.min(r, g, b);
          const satBoost = 1 + ((maxC - minC) / 255) * 0.65;

          const existing = buckets.get(key);
          if (existing) {
            existing.r += r * satBoost;
            existing.g += g * satBoost;
            existing.b += b * satBoost;
            existing.weight += satBoost;
          } else {
            buckets.set(key, { r: r * satBoost, g: g * satBoost, b: b * satBoost, weight: satBoost });
          }
        }

        const candidates = Array.from(buckets.values())
          .map((bk) => ({
            rgb: {
              r: Math.round(bk.r / bk.weight),
              g: Math.round(bk.g / bk.weight),
              b: Math.round(bk.b / bk.weight),
            },
            weight: bk.weight,
          }))
          .sort((a, b) => b.weight - a.weight);

        const picked: RgbColor[] = [];
        for (const threshold of [42, 28, 16, 6]) {
          for (const cand of candidates) {
            if (picked.length >= count) break;
            if (picked.every((p) => colorDistance(p, cand.rgb) >= threshold)) {
              picked.push(cand.rgb);
            }
          }
          if (picked.length >= count) break;
        }

        if (picked.length === 0) {
          reject(new Error('No se detectaron colores visibles en la imagen.'));
          return;
        }

        resolve(picked.map(rgbToHex));
      } catch {
        reject(new Error('El servidor de la imagen bloqueó la lectura de píxeles (CORS). Sube la imagen local para extraer su paleta.'));
      }
    };
    img.src = imageUrl;
  });
}

export function extractMoodboardHexColors(elements: BrandingElement[]): Array<{ id: string; label: string; hex: string }> {
  return elements
    .filter((el) => el.type === 'color' && el.data?.color1)
    .map((el) => ({
      id: el.id,
      label: el.label || el.id,
      hex: normalizeHex(el.data.color1, '#000000'),
    }));
}

export function buildPaletteTextSummary(
  colors: Array<{ label: string; hex: string }>,
  proposalName = 'Moodboard'
): string {
  const lines = [`Paleta — ${proposalName}`];
  colors.forEach((c) => {
    lines.push(`${c.label}: ${c.hex} (${hexToRgbString(c.hex)})`);
  });
  return lines.join('\n');
}

export function buildPaletteCssSnippet(colors: Array<{ label: string; hex: string }>): string {
  const vars = colors.map((c, i) => {
    const slug =
      c.label
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || `color-${i + 1}`;
    return `  --brand-${slug}: ${c.hex};`;
  });
  return `:root {\n${vars.join('\n')}\n}`;
}
