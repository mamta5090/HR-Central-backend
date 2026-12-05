/**
 * PDF Parser Service
 * Extracts holiday information from calendar-grid format PDFs.
 *
 * Pattern in extracted text:
 *   January 2026
 *   Mon Tue Wed Thu Fri Sat Sun
 *   1
 *   New Year
 *   2 3 4
 *   5 6 7 8 9 10 11
 *   12 13
 *   Lohri
 *   14
 *   Makar Sankranti / Pongal
 */

/* =========================================================
   TYPES
========================================================= */

export type ExtractedHoliday = {
  name: string;
  date: string; // ISO date string YYYY-MM-DD
  type: "MANDATORY" | "RESTRICTED";
  category: string;
  description: string;
};

/* =========================================================
   CONSTANTS
========================================================= */

const MONTH_NAMES: Record<string, number> = {
  january: 0, february: 1, march: 2, april: 3,
  may: 4, june: 5, july: 6, august: 7,
  september: 8, october: 9, november: 10, december: 11,
};

// Keywords that indicate the next line is NOT a holiday name
const NON_HOLIDAY_PATTERNS = [
  /^(mon|tue|wed|thu|fri|sat|sun)/i,
  /^(january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{4}/i,
  /^\d+\s+\d+/, // multi-date lines like "2 3 4"
  /^\d+$/,       // single date numbers
  /^--\s*\d+/,   // page markers
  /^note:/i,
  /^hrm/i,
  /^official/i,
  /^update/i,
  /^\d{4}\s+full-year/i,
];

const HOLIDAY_KEYWORDS: Record<string, { category: string; type: "MANDATORY" | "RESTRICTED" }> = {
  "republic day": { category: "NATIONAL", type: "MANDATORY" },
  "independence day": { category: "NATIONAL", type: "MANDATORY" },
  "gandhi jayanti": { category: "NATIONAL", type: "MANDATORY" },
  "ambedkar jayanti": { category: "NATIONAL", type: "MANDATORY" },
  "holi": { category: "FESTIVAL", type: "MANDATORY" },
  "diwali": { category: "FESTIVAL", type: "MANDATORY" },
  "good friday": { category: "FESTIVAL", type: "MANDATORY" },
  "christmas": { category: "FESTIVAL", type: "MANDATORY" },
  "eid-ul-fitr": { category: "FESTIVAL", type: "MANDATORY" },
  "eid-ul-adha": { category: "FESTIVAL", type: "MANDATORY" },
  "bakrid": { category: "FESTIVAL", type: "MANDATORY" },
  "muharram": { category: "FESTIVAL", type: "MANDATORY" },
  "dussehra": { category: "FESTIVAL", type: "MANDATORY" },
  "vijayadashami": { category: "FESTIVAL", type: "MANDATORY" },
  "janmashtami": { category: "FESTIVAL", type: "MANDATORY" },
  "ganesh chaturthi": { category: "FESTIVAL", type: "MANDATORY" },
  "mahavir jayanti": { category: "FESTIVAL", type: "MANDATORY" },
  "buddha purnima": { category: "FESTIVAL", type: "MANDATORY" },
  "guru nanak jayanti": { category: "FESTIVAL", type: "MANDATORY" },
  "makar sankranti": { category: "FESTIVAL", type: "MANDATORY" },
  "pongal": { category: "FESTIVAL", type: "MANDATORY" },
  "lohri": { category: "FESTIVAL", type: "MANDATORY" },
  "maha shivaratri": { category: "FESTIVAL", type: "MANDATORY" },
  "ugadi": { category: "FESTIVAL", type: "MANDATORY" },
  "gudi padwa": { category: "FESTIVAL", type: "MANDATORY" },
  "rama navami": { category: "FESTIVAL", type: "MANDATORY" },
  "labour day": { category: "FESTIVAL", type: "MANDATORY" },
  "rath yatra": { category: "FESTIVAL", type: "MANDATORY" },
  "onam": { category: "FESTIVAL", type: "MANDATORY" },
  "milad-un-nabi": { category: "FESTIVAL", type: "MANDATORY" },
  "raksha bandhan": { category: "FESTIVAL", type: "MANDATORY" },
  "sharad navratri": { category: "FESTIVAL", type: "MANDATORY" },
  "karwa chauth": { category: "FESTIVAL", type: "RESTRICTED" },
  "govardhan puja": { category: "FESTIVAL", type: "MANDATORY" },
  "bhai dooj": { category: "FESTIVAL", type: "RESTRICTED" },
  "chhath puja": { category: "FESTIVAL", type: "RESTRICTED" },
  "vasant panchami": { category: "FESTIVAL", type: "RESTRICTED" },
  "guru purnima": { category: "FESTIVAL", type: "RESTRICTED" },
  "new year": { category: "COMPANY", type: "MANDATORY" },
};

/* =========================================================
   HELPERS
========================================================= */

function classifyHoliday(name: string): { category: string; type: "MANDATORY" | "RESTRICTED" } {
  const lower = name.toLowerCase().trim();
  for (const [keyword, classification] of Object.entries(HOLIDAY_KEYWORDS)) {
    if (lower.includes(keyword)) return classification;
  }
  return { category: "FESTIVAL", type: "MANDATORY" };
}

function toISODate(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Check if a line looks like it could be a holiday name
 * (not dates, not headers, not page markers)
 */
function looksLikeHolidayName(line: string): boolean {
  if (line.length === 0) return false;
  // Must not match any non-holiday pattern
  for (const pattern of NON_HOLIDAY_PATTERNS) {
    if (pattern.test(line)) return false;
  }
  // Must contain at least some letters (not just numbers/symbols)
  if (!/[a-zA-Z]/.test(line)) return false;
  return true;
}

/**
 * Extract all date numbers from a line like "2 3 4" or "12 13"
 * Returns [2, 3, 4] or [12, 13]
 */
function extractDateNumbers(line: string): number[] {
  const nums: number[] = [];
  const parts = line.trim().split(/\s+/);
  for (const part of parts) {
    const n = parseInt(part);
    if (!isNaN(n) && n >= 1 && n <= 31 && part === String(n)) {
      nums.push(n);
    }
  }
  return nums;
}

/* =========================================================
   MAIN PARSER
========================================================= */

/**
 * Parse holiday data from text that was extracted in the browser with PDF.js.
 *
 * PDF.js must only run in the browser (it relies on DOM APIs such as
 * `DOMMatrix`, which do not exist in the Node/serverless runtime). The
 * frontend therefore sends the extracted text along with the uploaded file,
 * and this function keeps the existing text-to-holiday business logic.
 */
export function parseHolidayText(textInput: string): ExtractedHoliday[] {
  const text = (textInput || "").replace(/\u0000/g, "").trim();

  if (text.length === 0) {
    throw new Error("Could not extract text from the PDF. The file may be image-based or empty.");
  }

  // Find the year
  const yearMatch = text.match(/\b(20\d{2})\b/);
  if (!yearMatch) {
    throw new Error("Could not determine the year from the PDF.");
  }
  const year = parseInt(yearMatch[1]);

  // Split into lines, remove page markers
  const lines = text
    .split(/\r?\n/)
    .map((l: string) => l.trim())
    .filter((l: string) => l.length > 0 && !/^--\s*\d+\s*of\s*\d+\s*--$/i.test(l));

  const holidays: ExtractedHoliday[] = [];
  let currentMonth: number | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Detect month header
    const monthMatch = line.match(
      /^(january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{4}$/i
    );
    if (monthMatch) {
      currentMonth = MONTH_NAMES[monthMatch[1].toLowerCase()];
      continue;
    }

    if (currentMonth === null) continue;

    // Check if the NEXT line looks like a holiday name
    if (i + 1 >= lines.length) continue;
    const nextLine = lines[i + 1];
    if (!looksLikeHolidayName(nextLine)) continue;

    // Current line should contain date numbers
    const dateNumbers = extractDateNumbers(line);
    if (dateNumbers.length === 0) continue;

    // The holiday is associated with the LAST date on this line
    // (because in the calendar grid, the holiday label appears after the date)
    const holidayDate = dateNumbers[dateNumbers.length - 1];
    const holidayName = nextLine;

    holidays.push({
      name: holidayName,
      date: toISODate(year, currentMonth, holidayDate),
      ...classifyHoliday(holidayName),
      description: "",
    });

    // Skip the holiday name line we just consumed
    i++;
  }

  // Deduplicate
  const seen = new Set<string>();
  const unique: ExtractedHoliday[] = [];
  for (const h of holidays) {
    const key = `${h.date}-${h.name.toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(h);
    }
  }

  if (unique.length === 0) {
    throw new Error(
      "No holiday data could be extracted from the PDF. " +
      "Please ensure the PDF contains a calendar with holiday labels on specific dates."
    );
  }

  unique.sort((a, b) => a.date.localeCompare(b.date));
  return unique;
}
