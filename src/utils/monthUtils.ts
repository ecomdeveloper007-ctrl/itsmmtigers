/**
 * Utility functions to dynamically determine current date/month/year in Asia/Kolkata timezone
 * and compute month-to-date (MTD) / weekly / daily date boundaries.
 */

export const IST_TIMEZONE = 'Asia/Kolkata';

export const MONTH_NAMES: string[] = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const MONTH_INDEX_MAP: Record<string, number> = {
  january: 0,
  jan: 0,
  february: 1,
  feb: 1,
  march: 2,
  mar: 2,
  april: 3,
  apr: 3,
  may: 4,
  june: 5,
  jun: 5,
  july: 6,
  jul: 6,
  august: 7,
  aug: 7,
  september: 8,
  sep: 8,
  sept: 8,
  october: 9,
  oct: 9,
  november: 10,
  nov: 10,
  december: 11,
  dec: 11,
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export interface ISTDateParts {
  year: number;
  monthIndex: number; // 0-11
  monthName: string;
  day: number; // 1-31
  isoDate: string; // YYYY-MM-DD
}

/**
 * Extracts calendar year, month, and day in the Asia/Kolkata timezone (India).
 * If a plain YYYY-MM-DD date string is passed, it is treated directly as that calendar date.
 */
export function getISTDateParts(referenceDate?: Date | string | number): ISTDateParts {
  if (typeof referenceDate === 'string') {
    const trimmed = referenceDate.trim();
    const dateOnlyMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (dateOnlyMatch) {
      const year = parseInt(dateOnlyMatch[1], 10);
      const monthIndex = Math.min(Math.max(parseInt(dateOnlyMatch[2], 10) - 1, 0), 11);
      const day = Math.min(Math.max(parseInt(dateOnlyMatch[3], 10), 1), 31);
      return {
        year,
        monthIndex,
        monthName: MONTH_NAMES[monthIndex],
        day,
        isoDate: `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`,
      };
    }
  }

  let dateObj: Date;
  if (referenceDate instanceof Date) {
    dateObj = isNaN(referenceDate.getTime()) ? new Date() : referenceDate;
  } else if (referenceDate !== undefined && referenceDate !== null && referenceDate !== '') {
    const parsed = new Date(referenceDate);
    dateObj = isNaN(parsed.getTime()) ? new Date() : parsed;
  } else {
    dateObj = new Date();
  }

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(dateObj);
  const year = parseInt(parts.find((p) => p.type === 'year')?.value || '', 10);
  const monthNum = parseInt(parts.find((p) => p.type === 'month')?.value || '', 10);
  const day = parseInt(parts.find((p) => p.type === 'day')?.value || '', 10);

  const safeYear = !isNaN(year) ? year : dateObj.getUTCFullYear();
  const monthIndex = !isNaN(monthNum) ? Math.min(Math.max(monthNum - 1, 0), 11) : dateObj.getUTCMonth();
  const safeDay = !isNaN(day) ? Math.min(Math.max(day, 1), 31) : dateObj.getUTCDate();

  return {
    year: safeYear,
    monthIndex,
    monthName: MONTH_NAMES[monthIndex],
    day: safeDay,
    isoDate: `${safeYear}-${pad2(monthIndex + 1)}-${pad2(safeDay)}`,
  };
}

export interface CurrentISTMonthInfo {
  month: string;
  year: number;
  monthIndex: number;
  day: number;
  isoDate: string; // Current date in Asia/Kolkata (YYYY-MM-DD)
  startDate: string; // 1st day of current IST month (YYYY-MM-01)
  endDate: string; // Current date in Asia/Kolkata (MTD end date)
  label: string; // e.g. "01 Dec – 07 Dec 2026"
}

/**
 * Dynamically detects the current running month, year, and Month-to-Date range
 * in Asia/Kolkata timezone (India). Never relies on hardcoded dates.
 */
export function getCurrentISTMonthAndYear(referenceDate?: Date | string | number): CurrentISTMonthInfo {
  const ist = getISTDateParts(referenceDate);
  const startDate = `${ist.year}-${pad2(ist.monthIndex + 1)}-01`;
  const shortMonth = SHORT_MONTHS[ist.monthIndex];
  return {
    month: ist.monthName,
    year: ist.year,
    monthIndex: ist.monthIndex,
    day: ist.day,
    isoDate: ist.isoDate,
    startDate,
    endDate: ist.isoDate,
    label: `01 ${shortMonth} – ${pad2(ist.day)} ${shortMonth} ${ist.year}`,
  };
}

export function isCurrentISTMonth(
  monthName?: string,
  year?: number,
  referenceDate?: Date | string | number
): boolean {
  if (!monthName || !year) return false;
  const idx = MONTH_INDEX_MAP[String(monthName).trim().toLowerCase()];
  if (idx === undefined) return false;
  const current = getISTDateParts(referenceDate);
  return idx === current.monthIndex && Number(year) === current.year;
}

export function isFutureISTMonth(
  monthName?: string,
  year?: number,
  referenceDate?: Date | string | number
): boolean {
  if (!monthName || !year) return false;
  const idx = MONTH_INDEX_MAP[String(monthName).trim().toLowerCase()];
  if (idx === undefined) return false;
  const current = getISTDateParts(referenceDate);
  const numericYear = Number(year);
  return numericYear > current.year || (numericYear === current.year && idx > current.monthIndex);
}

/**
 * Returns true if the given performance record belongs to a future calendar date
 * (after today in Asia/Kolkata) so it is excluded from current month performance totals.
 */
export function isRecordFutureForIST(
  record: any,
  referenceDate?: Date | string | number
): boolean {
  if (!record || typeof record !== 'object') return false;
  const todayISO = getISTDateParts(referenceDate).isoDate;

  // Check explicit daily/record date first
  const rawExplicitDate = record.entryDate || record.date;
  if (typeof rawExplicitDate === 'string' && rawExplicitDate.trim()) {
    const clean = rawExplicitDate.trim().split('T')[0];
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
      return clean > todayISO;
    }
  }

  // For weekly/monthly batches, check startDate / weekStartDate (current running week is allowed)
  const rawStartDate = record.weekStartDate || record.startDate;
  if (typeof rawStartDate === 'string' && rawStartDate.trim()) {
    const clean = rawStartDate.trim().split('T')[0];
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
      return clean > todayISO;
    }
  }

  // Fallback to month/year comparison if no explicit dates exist
  if (record.month && record.year) {
    return isFutureISTMonth(record.month, Number(record.year), referenceDate);
  }

  return false;
}

export interface ParsedDateInfo {
  year: number;
  monthIndex: number;
  monthName: string;
  day: number;
  score: number; // e.g. 20260915 for 15 Sep 2026
}

/**
 * Extracts and parses date information from any performance record or period
 */
export function parseRecordDateInfo(record: any): ParsedDateInfo | null {
  if (!record || typeof record !== 'object') return null;

  // 1. Direct explicit entryDate (e.g. '2026-12-07' or ISO date)
  if (record.entryDate && typeof record.entryDate === 'string') {
    const raw = record.entryDate.trim();
    const parts = raw.split('T')[0].split('-');
    if (parts.length >= 2) {
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10) - 1;
      const d = parts[2] ? parseInt(parts[2], 10) : 1;
      if (!isNaN(y) && y > 2000 && !isNaN(m) && m >= 0 && m <= 11) {
        return {
          year: y,
          monthIndex: m,
          monthName: MONTH_NAMES[m],
          day: isNaN(d) ? 1 : d,
          score: y * 10000 + (m + 1) * 100 + (isNaN(d) ? 1 : d),
        };
      }
    }
  }

  // 2. Specific week date boundaries (e.g. weekEndDate, weekStartDate, endDate, startDate)
  const boundaryDate = record.weekEndDate || record.endDate || record.weekStartDate || record.startDate;
  if (boundaryDate && typeof boundaryDate === 'string' && boundaryDate.includes('-')) {
    const raw = boundaryDate.trim();
    const parts = raw.split('T')[0].split('-');
    if (parts.length >= 2) {
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10) - 1;
      const d = parts[2] ? parseInt(parts[2], 10) : 1;
      if (!isNaN(y) && y > 2000 && !isNaN(m) && m >= 0 && m <= 11) {
        return {
          year: y,
          monthIndex: m,
          monthName: MONTH_NAMES[m],
          day: isNaN(d) ? 1 : d,
          score: y * 10000 + (m + 1) * 100 + (isNaN(d) ? 1 : d),
        };
      }
    }
  }

  // 3. Explicit month and year fields
  if (record.month && record.year) {
    const cleanMonth = String(record.month).trim().toLowerCase();
    const monthIdx = MONTH_INDEX_MAP[cleanMonth];
    const y = Number(record.year);
    if (monthIdx !== undefined && !isNaN(y) && y > 2000) {
      let day = 1;
      const weekVal = record.week || record.weekName;
      if (weekVal) {
        const match = String(weekVal).match(/\d+/);
        if (match) {
          const weekNum = parseInt(match[0], 10);
          day = Math.min(Math.max((weekNum - 1) * 7 + 1, 1), 31);
        }
      }
      return {
        year: y,
        monthIndex: monthIdx,
        monthName: MONTH_NAMES[monthIdx],
        day,
        score: y * 10000 + (monthIdx + 1) * 100 + day,
      };
    }
  }

  // 4. Fallback to createdAt or updatedAt timestamp
  const timestamp = record.createdAt || record.updatedAt;
  if (timestamp && typeof timestamp === 'string' && timestamp.includes('-')) {
    const parts = timestamp.split('T')[0].split('-');
    if (parts.length >= 2) {
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10) - 1;
      const d = parts[2] ? parseInt(parts[2], 10) : 1;
      if (!isNaN(y) && y > 2000 && !isNaN(m) && m >= 0 && m <= 11) {
        return {
          year: y,
          monthIndex: m,
          monthName: MONTH_NAMES[m],
          day: isNaN(d) ? 1 : d,
          score: y * 10000 + (m + 1) * 100 + (isNaN(d) ? 1 : d),
        };
      }
    }
  }

  return null;
}

/**
 * Automatically determine the latest month and year available in a given set of records.
 * Returns null if no valid date information exists.
 */
export function getLatestMonthAndYear(
  records: any[]
): { month: string; year: number } | null {
  if (!records || records.length === 0) return null;

  let best: ParsedDateInfo | null = null;

  for (const rec of records) {
    const info = parseRecordDateInfo(rec);
    if (!info) continue;
    if (!best || info.score > best.score) {
      best = info;
    }
  }

  if (!best) return null;

  return {
    month: best.monthName,
    year: best.year,
  };
}

/**
 * Compute available months and years, always including the current Asia/Kolkata month/year
 * alongside historical months/years so users can switch cleanly between current and past periods.
 */
export function getAvailableMonthsAndYears(
  records: any[] = [],
  periods: any[] = [],
  referenceDate?: Date | string | number
): { availableMonths: string[]; availableYears: number[] } {
  const currentIST = getISTDateParts(referenceDate);
  const yearsInUse = new Set<number>([currentIST.year, currentIST.year - 1]);

  const processItem = (item: any) => {
    const info = parseRecordDateInfo(item);
    if (info) {
      yearsInUse.add(info.year);
    } else if (item?.year && !isNaN(Number(item.year))) {
      yearsInUse.add(Number(item.year));
    }
  };

  records.forEach(processItem);
  periods.forEach(processItem);

  const availableYears = Array.from(yearsInUse).sort((a, b) => b - a);

  return {
    availableMonths: [...MONTH_NAMES],
    availableYears,
  };
}

/**
 * Normalizes a PM entry/period type, defaulting legacy undefined records to 'weekly'.
 */
export function normalizePMEntryType(entryType?: string | null): 'daily' | 'weekly' | 'monthly' {
  const normalized = (entryType || '').trim().toLowerCase();
  if (normalized === 'daily') return 'daily';
  if (normalized === 'monthly') return 'monthly';
  return 'weekly';
}

export function formatLocalISODate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/**
 * Returns today's date in YYYY-MM-DD formatted strictly for Asia/Kolkata timezone (India).
 */
export function getTodayISODate(referenceDate?: Date | string | number): string {
  return getISTDateParts(referenceDate).isoDate;
}

export function parseLocalISODate(dateStr: string): Date | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const clean = dateStr.trim().split('T')[0];
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = parseInt(match[1], 10);
  const monthIdx = parseInt(match[2], 10) - 1;
  const day = parseInt(match[3], 10);
  const dt = new Date(year, monthIdx, day);
  if (
    dt.getFullYear() !== year ||
    dt.getMonth() !== monthIdx ||
    dt.getDate() !== day
  ) {
    return null;
  }
  return dt;
}

export function formatISODateShort(dateStr?: string): string {
  if (!dateStr) return '—';
  const dt = parseLocalISODate(dateStr);
  if (!dt) return dateStr;
  return `${pad2(dt.getDate())} ${SHORT_MONTHS[dt.getMonth()]} ${dt.getFullYear()}`;
}

/**
 * Returns exact calendar 1st and last day boundaries (YYYY-MM-DD) for a month and year.
 */
export function getMonthDateRange(
  monthName: string,
  year: number
): { startDate: string; endDate: string; daysInMonth: number; label: string; monthIndex: number } {
  const currentIST = getISTDateParts();
  const cleanMonth = String(monthName || '').trim().toLowerCase();
  const idx = MONTH_INDEX_MAP[cleanMonth] ?? currentIST.monthIndex;
  const safeYear = Number(year) || currentIST.year;
  const daysInMonth = new Date(safeYear, idx + 1, 0).getDate();
  const startDate = `${safeYear}-${pad2(idx + 1)}-01`;
  const endDate = `${safeYear}-${pad2(idx + 1)}-${pad2(daysInMonth)}`;
  return {
    startDate,
    endDate,
    daysInMonth,
    monthIndex: idx,
    label: `01 ${SHORT_MONTHS[idx]} – ${pad2(daysInMonth)} ${SHORT_MONTHS[idx]} ${safeYear}`,
  };
}

/**
 * Returns Month-to-Date (MTD) range when the selected month/year matches the running Asia/Kolkata month,
 * or full calendar month boundaries when viewing a previous historical month.
 */
export function getEffectiveMonthDateRange(
  monthName: string,
  year: number,
  referenceDate?: Date | string | number
): {
  startDate: string;
  endDate: string;
  fullEndDate: string;
  daysInMonth: number;
  effectiveDays: number;
  monthIndex: number;
  isCurrentMonth: boolean;
  isFutureMonth: boolean;
  rangeLabel: string;
  label: string;
} {
  const full = getMonthDateRange(monthName, year);
  const currentIST = getISTDateParts(referenceDate);
  const isCurrent = full.monthIndex === currentIST.monthIndex && Number(year) === currentIST.year;
  const isFuture =
    Number(year) > currentIST.year ||
    (Number(year) === currentIST.year && full.monthIndex > currentIST.monthIndex);
  const shortMonth = SHORT_MONTHS[full.monthIndex];

  if (isCurrent) {
    const rangeLabel = `01 ${shortMonth} – ${pad2(currentIST.day)} ${shortMonth} ${currentIST.year}`;
    return {
      startDate: full.startDate,
      endDate: currentIST.isoDate,
      fullEndDate: full.endDate,
      daysInMonth: full.daysInMonth,
      effectiveDays: currentIST.day,
      monthIndex: full.monthIndex,
      isCurrentMonth: true,
      isFutureMonth: false,
      rangeLabel,
      label: `${rangeLabel} (MTD)`,
    };
  }

  return {
    startDate: full.startDate,
    endDate: full.endDate,
    fullEndDate: full.endDate,
    daysInMonth: full.daysInMonth,
    effectiveDays: isFuture ? 0 : full.daysInMonth,
    monthIndex: full.monthIndex,
    isCurrentMonth: false,
    isFutureMonth: isFuture,
    rangeLabel: full.label,
    label: full.label,
  };
}

/**
 * Calculates the Monday-Sunday week boundaries containing a YYYY-MM-DD date string.
 */
export function getMondayToSundayWeekRange(dateStr: string): {
  startDate: string;
  endDate: string;
  month: string;
  year: number;
  weekNumber: number;
  weekName: string;
  dateRangeLabel: string;
} {
  const dt = parseLocalISODate(dateStr) || parseLocalISODate(getTodayISODate()) || new Date();
  const dayOfWeek = dt.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat
  const offsetToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

  const monday = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + offsetToMonday);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);

  const month = MONTH_NAMES[dt.getMonth()];
  const year = dt.getFullYear();
  const weekNumber = Math.min(Math.floor((dt.getDate() - 1) / 7) + 1, 5);
  const weekName = `Week ${weekNumber}`;
  const startDate = formatLocalISODate(monday);
  const endDate = formatLocalISODate(sunday);

  const sameMonth = monday.getMonth() === sunday.getMonth();
  const dateRangeLabel = sameMonth
    ? `${SHORT_MONTHS[monday.getMonth()]} ${monday.getDate()}–${sunday.getDate()}, ${sunday.getFullYear()}`
    : `${SHORT_MONTHS[monday.getMonth()]} ${monday.getDate()} – ${SHORT_MONTHS[sunday.getMonth()]} ${sunday.getDate()}, ${sunday.getFullYear()}`;

  return {
    startDate,
    endDate,
    month,
    year,
    weekNumber,
    weekName,
    dateRangeLabel,
  };
}


