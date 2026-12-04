/**
 * Utility functions to dynamically determine the latest available performance month and year
 * from existing performance and period records.
 */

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

  // 1. Direct explicit entryDate (e.g. '2026-09-15' or ISO date)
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
 * Compute available months and years from records and periods, sorted logically.
 */
export function getAvailableMonthsAndYears(
  records: any[] = [],
  periods: any[] = []
): { availableMonths: string[]; availableYears: number[] } {
  const monthsInUse = new Set<string>();
  const yearsInUse = new Set<number>();

  const processItem = (item: any) => {
    const info = parseRecordDateInfo(item);
    if (info) {
      monthsInUse.add(info.monthName);
      yearsInUse.add(info.year);
    } else {
      if (item?.month && typeof item.month === 'string') {
        const idx = MONTH_INDEX_MAP[item.month.trim().toLowerCase()];
        if (idx !== undefined) {
          monthsInUse.add(MONTH_NAMES[idx]);
        }
      }
      if (item?.year && !isNaN(Number(item.year))) {
        yearsInUse.add(Number(item.year));
      }
    }
  };

  records.forEach(processItem);
  periods.forEach(processItem);

  // If years is empty, provide current year and surrounding
  if (yearsInUse.size === 0) {
    yearsInUse.add(new Date().getFullYear());
  }

  // If there are months in use, sort them in calendar order
  const availableMonths = MONTH_NAMES.filter((m) => monthsInUse.has(m));

  // If no months have data yet, include all 12 calendar months so user can select
  const finalMonths = availableMonths.length > 0 ? availableMonths : [...MONTH_NAMES];

  const availableYears = Array.from(yearsInUse).sort((a, b) => b - a);

  return {
    availableMonths: finalMonths,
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

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatLocalISODate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function getTodayISODate(): string {
  return formatLocalISODate(new Date());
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

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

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
  const cleanMonth = String(monthName || '').trim().toLowerCase();
  const idx = MONTH_INDEX_MAP[cleanMonth] ?? 0;
  const safeYear = Number(year) || new Date().getFullYear();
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
  const dt = parseLocalISODate(dateStr) || new Date();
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

