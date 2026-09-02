/**
 * PDF Parser Service
 * Extracts holiday information from uploaded PDF files.
 *
 * Supports calendar-grid format PDFs where:
 * - Each month has a header like "January 2026"
 * - Days are laid out in a calendar grid (Mon Tue Wed ...)
 * - Holiday names appear as text labels near date numbers
 *
 * Example extracted text pattern:
 *   January 2026
 *   Mon Tue Wed Thu Fri Sat Sun
 *   1
 *   New Year
 *   2 3 4
 *   5 6 7 8 9 10 11
 *   ...
 *   26
 *   Republic Day
 */

import type { Express } from "express";

/* =========================================================
   TYPES
========================================================= */

export type ExtractedHoliday = {
  name: string;
  date: string; // ISO date string YYYY-MM-DD
  type: "MANDATORY" | "RESTRICTED";
  category: string; // NATIONAL, FESTIVAL, RESTRICTED, COMPANY
  description: string;
};

/* =========================================================
   MONTH DETECTION
========================================================= */

const MONTH_NAMES: Record<string, number> = {
  january: 0, february: 1, march: 2, april: 3,
  may: 4, june: 5, july: 6, august: 7,
  september: 8, october: 9, november: 10, december: 11,
};

const HOLIDAY_KEYWORDS: Record<string, { category: string; type: "MANDATORY" | "RESTRICTED" }> = {
  // National holidays (typically mandatory)
  "republic day": { category: "NATIONAL", type: "MANDATORY" },
  "independence day": { category: "NATIONAL", type: "MANDATORY" },
  "gandhi jayanti": { category: "NATIONAL", type: "MANDATORY" },
  "ambedkar jayanti": { category: "NATIONAL", type: "MANDATORY" },

  // Festival holidays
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
   CLASSIFICATION
========================================================= */

function classifyHoliday(name: string): { category: string; type: "MANDATORY" | "RESTRICTED" } {
  const lower = name.toLowerCase().trim();

  // Check exact and partial matches
  for (const [keyword, classification] of Object.entries(HOLIDAY_KEYWORDS)) {
    if (lower.includes(keyword)) {
      return classification;
    }
  }

  // Default: festival, mandatory
  return { category: "FESTIVAL", type: "MANDATORY" };
}

/* =========================================================
   MAIN PARSER - Calendar Grid Format
========================================================= */

export async function parseHolidayPdf(
  file: Express.Multer.File
): Promise<ExtractedHoliday[]> {
  const { PDFParse } = await import("pdf-parse");

  const parser = new PDFParse({ verbosity: 0, data: file.buffer });
  const result = await parser.getText();
  const text = result.text;

  if (!text || text.trim().length === 0) {
    throw new Error("Could not extract text from the PDF. The file may be image-based or empty.");
  }

  // Find the year from the text
  const yearMatch = text.match(/\b(20\d{2})\b/);
  if (!yearMatch) {
    throw new Error("Could not determine the year from the PDF.");
  }
  const year = parseInt(yearMatch[1]);

  // Split into lines
  const rawLines = text.split(/\r?\n/).map((l: string) => l.trim());

  // Filter out page markers and empty lines
  const lines = rawLines.filter((l: string) =>
    l.length > 0 && !/^--\s*\d+\s*of\s*\d+\s*--$/i.test(l)
  );

  const holidays: ExtractedHoliday[] = [];

  // State machine: track current month
  let currentMonth: number | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const lower = line.toLowerCase();

    // Detect month header: "January 2026", "February 2026", etc.
    const monthMatch = line.match(
      /^(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{4})$/i
    );
    if (monthMatch) {
      currentMonth = MONTH_NAMES[monthMatch[1].toLowerCase()];
      continue;
    }

    // Skip calendar headers
    if (/^mon\s+tue\s+wed\s+thu\s+fri\s+sats?\s+sun$/i.test(lower)) continue;

    // Skip if we don't have a month yet
    if (currentMonth === null) continue;

    // Check if this line is a date number (1-31)
    const dateNum = parseInt(line);
    if (!isNaN(dateNum) && dateNum >= 1 && dateNum <= 31 && line === String(dateNum)) {
      // Look ahead for a holiday name (non-numeric, non-header line)
      if (i + 1 < lines.length) {
        const nextLine = lines[i + 1];
        const nextLower = nextLine.toLowerCase();

        // Skip if next line is a date range, month header, or calendar header
        const nextIsDate = /^\d+\s+\d+/.test(nextLine);
        const nextIsMonthHeader = /^(january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{4}$/i.test(nextLine);
        const nextIsCalendarHeader = /^mon\s+tue/i.test(nextLower);

        if (!nextIsDate && !nextIsMonthHeader && !nextIsCalendarHeader && nextLine.length > 0) {
          // This looks like a holiday name
          const holidayName = nextLine;
          const classification = classifyHoliday(holidayName);

          // Create ISO date
          const dateStr = `${year}-${String(currentMonth + 1).padStart(2, "0")}-${String(dateNum).padStart(2, "0")}`;

          holidays.push({
            name: holidayName,
            date: dateStr,
            type: classification.type,
            category: classification.category,
            description: "",
          });

          // Skip the holiday name line we just processed
          i++;
        }
      }
    }
  }

  // Deduplicate by date + name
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

  // Sort by date
  unique.sort((a, b) => a.date.localeCompare(b.date));

  return unique;
}
