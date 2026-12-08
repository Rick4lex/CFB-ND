export const PILA_DEFAULT_RANGES: string[] = [
  '00 al 07',
  '08 al 14',
  '15 al 21',
  '22 al 28',
  '29 al 35',
  '36 al 42',
  '43 al 49',
  '50 al 56',
  '57 al 63',
  '64 al 69',
  '70 al 75',
  '76 al 81',
  '82 al 87',
  '88 al 93',
  '94 al 99',
];

export const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export const WEEKDAY_PRESETS: Record<string, [string, string, string, string, string]> = {
  short: ['LUN', 'MAR', 'MIE', 'JUE', 'VIE'],
  accented: ['LUN', 'MAR', 'MIÉ', 'JUE', 'VIE'],
  initial: ['L', 'M', 'M', 'J', 'V'],
  full: ['LUNES', 'MARTES', 'MIÉRCOLES', 'JUEVES', 'VIERNES'],
};

/**
 * Calcula el Domingo de Pascua (algoritmo gregoriano de Meeus/Jones/Butcher).
 */
function getEasterSunday(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3 = Marzo, 4 = Abril
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  result.setDate(result.getDate() + days);
  return result;
}

/**
 * Ley Emiliani (Ley 51 de 1983): si la fecha no cae lunes, se traslada al lunes siguiente.
 */
function toNextMonday(date: Date): Date {
  const dow = date.getDay(); // 0=Dom, 1=Lun, ... 6=Sáb
  if (dow === 1) return date;
  const offset = dow === 0 ? 1 : 8 - dow;
  return addDays(date, offset);
}

/**
 * Retorna los días del mes (1..31) que son festivos oficiales en Colombia para el año y mes (0..11).
 */
export function getColombianHolidaysForMonth(year: number, monthIndex: number): number[] {
  const easter = getEasterSunday(year);

  const allHolidays: Date[] = [
    // Fijos inamovibles
    new Date(year, 0, 1),   // Año Nuevo
    new Date(year, 4, 1),   // Día del Trabajo
    new Date(year, 6, 20),  // Independencia
    new Date(year, 7, 7),   // Batalla de Boyacá
    new Date(year, 11, 8),  // Inmaculada Concepción
    new Date(year, 11, 25), // Navidad

    // Ley Emiliani (trasladables a lunes)
    toNextMonday(new Date(year, 0, 6)),   // Reyes Magos
    toNextMonday(new Date(year, 2, 19)),  // San José
    toNextMonday(new Date(year, 5, 29)),  // San Pedro y San Pablo
    toNextMonday(new Date(year, 7, 15)),  // Asunción de la Virgen
    toNextMonday(new Date(year, 9, 12)),  // Día de la Raza
    toNextMonday(new Date(year, 10, 1)),  // Todos los Santos
    toNextMonday(new Date(year, 10, 11)), // Independencia de Cartagena

    // Basados en Pascua
    addDays(easter, -3),               // Jueves Santo
    addDays(easter, -2),               // Viernes Santo
    toNextMonday(addDays(easter, 39)), // Ascensión del Señor
    toNextMonday(addDays(easter, 60)), // Corpus Christi
    toNextMonday(addDays(easter, 68)), // Sagrado Corazón
  ];

  const days = new Set<number>();
  allHolidays.forEach((d) => {
    if (d.getFullYear() === year && d.getMonth() === monthIndex) {
      days.add(d.getDate());
    }
  });

  return Array.from(days).sort((a, b) => a - b);
}

export interface PilaCalendarCell {
  day: number | null; // null = espacio vacío en la grilla
  isHoliday: boolean;
  businessDayNumber: number | null;
  autoDigits: string;
  digits: string;
  isManualOverride: boolean;
  isHidden?: boolean;
}

export interface BuildPilaGridParams {
  year: number;
  month: number; // 0..11
  holidays: number[];
  startBusinessDay: number; // 2 por defecto (Decreto 1990)
  ranges: string[];
  manualDigits: Record<number, string>;
  hideDaysAfterLastRange: boolean;
}

export interface PilaCalendarGridResult {
  weeks: PilaCalendarCell[][];
  lastPaymentDay: number | null;
  totalBusinessDays: number;
  activeHolidaysInWeekdays: number;
}

/**
 * Construye una grilla de 5 columnas (Lunes a Viernes) con cálculo automático de dígitos PILA.
 */
export function buildPilaCalendarGrid({
  year,
  month,
  holidays,
  startBusinessDay,
  ranges,
  manualDigits,
  hideDaysAfterLastRange,
}: BuildPilaGridParams): PilaCalendarGridResult {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const holidaySet = new Set(holidays);
  const safeStart = Math.max(1, Math.floor(startBusinessDay || 2));

  const weekdayItems: Array<{
    day: number;
    colIndex: number; // 0=Lun .. 4=Vie
    isHoliday: boolean;
    businessDayNumber: number | null;
    autoDigits: string;
    digits: string;
    isManualOverride: boolean;
  }> = [];

  let businessDayCounter = 0;
  let lastPaymentDay: number | null = null;
  let activeHolidaysInWeekdays = 0;

  for (let day = 1; day <= daysInMonth; day += 1) {
    const dow = new Date(year, month, day).getDay(); // 0=Dom, 1=Lun..5=Vie, 6=Sáb
    if (dow === 0 || dow === 6) continue;

    const colIndex = dow - 1;
    const isHoliday = holidaySet.has(day);
    let businessDayNumber: number | null = null;
    let autoDigits = '';

    if (isHoliday) {
      activeHolidaysInWeekdays += 1;
    } else {
      businessDayCounter += 1;
      businessDayNumber = businessDayCounter;
      const rangeIdx = businessDayCounter - safeStart;
      if (rangeIdx >= 0 && rangeIdx < ranges.length) {
        autoDigits = ranges[rangeIdx] || '';
      }
    }

    const hasOverride = Object.prototype.hasOwnProperty.call(manualDigits, day);
    const digits = isHoliday ? '' : hasOverride ? manualDigits[day] : autoDigits;

    if (digits.trim().length > 0) {
      lastPaymentDay = day;
    }

    weekdayItems.push({
      day,
      colIndex,
      isHoliday,
      businessDayNumber,
      autoDigits,
      digits,
      isManualOverride: !isHoliday && hasOverride,
    });
  }

  const weeks: PilaCalendarCell[][] = [];
  let currentWeek: PilaCalendarCell[] = [];

  weekdayItems.forEach((item, idx) => {
    // Iniciar nueva semana si es el primer elemento o si regresó a una columna anterior (lunes siguiente)
    if (idx === 0) {
      for (let pad = 0; pad < item.colIndex; pad += 1) {
        currentWeek.push({
          day: null,
          isHoliday: false,
          businessDayNumber: null,
          autoDigits: '',
          digits: '',
          isManualOverride: false,
        });
      }
    } else if (item.colIndex <= weekdayItems[idx - 1].colIndex) {
      while (currentWeek.length < 5) {
        currentWeek.push({
          day: null,
          isHoliday: false,
          businessDayNumber: null,
          autoDigits: '',
          digits: '',
          isManualOverride: false,
        });
      }
      weeks.push(currentWeek);
      currentWeek = [];
      for (let pad = 0; pad < item.colIndex; pad += 1) {
        currentWeek.push({
          day: null,
          isHoliday: false,
          businessDayNumber: null,
          autoDigits: '',
          digits: '',
          isManualOverride: false,
        });
      }
    }

    const shouldHide =
      hideDaysAfterLastRange &&
      lastPaymentDay !== null &&
      item.day > lastPaymentDay;

    currentWeek.push({
      day: shouldHide ? null : item.day,
      isHoliday: shouldHide ? false : item.isHoliday,
      businessDayNumber: shouldHide ? null : item.businessDayNumber,
      autoDigits: shouldHide ? '' : item.autoDigits,
      digits: shouldHide ? '' : item.digits,
      isManualOverride: shouldHide ? false : item.isManualOverride,
      isHidden: shouldHide,
    });
  });

  if (currentWeek.length > 0) {
    while (currentWeek.length < 5) {
      currentWeek.push({
        day: null,
        isHoliday: false,
        businessDayNumber: null,
        autoDigits: '',
        digits: '',
        isManualOverride: false,
      });
    }
    weeks.push(currentWeek);
  }

  // Filtrar filas completamente vacías (puede ocurrir si hideDaysAfterLastRange oculta la última semana)
  const nonEmptyWeeks = weeks.filter((row) => row.some((cell) => cell.day !== null));

  return {
    weeks: nonEmptyWeeks,
    lastPaymentDay,
    totalBusinessDays: businessDayCounter,
    activeHolidaysInWeekdays,
  };
}
