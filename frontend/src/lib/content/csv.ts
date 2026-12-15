import type { ApiResultImportRow } from "@/lib/api";

/**
 * Small CSV reader for the admin console (timing sheets, bib tag sheets). Handles quoted fields, doubled quotes,
 * commas / semicolons / tabs, CRLF and a UTF-8 BOM. Blank lines are skipped.
 */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  const delimiter = detectDelimiter(src);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"' && field === "") quoted = true;
    else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((v) => v.trim() !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((v) => v.trim() !== "")) rows.push(row);
  return rows.map((r) => r.map((v) => v.trim()));
}

function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const counts = [",", ";", "\t"].map((d) => [d, firstLine.split(d).length - 1] as const);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ",";
}

const norm = (h: string) => h.toLowerCase().replace(/[^a-z]/g, "");

/** Header names timing companies use, mapped to our fields. */
const RESULT_HEADERS: Record<keyof ApiResultImportRow, string[]> = {
  bib: ["bib", "bibno", "bibnumber", "bibnum"],
  registrationNumber: ["registration", "registrationnumber", "registrationno", "regno", "regnumber", "registrationid"],
  status: ["status", "resultstatus", "finishstatus"],
  gunTime: ["guntime", "gun", "grosstime", "officialtime"],
  netTime: ["nettime", "chiptime", "net", "chip"],
  overallRank: ["overallrank", "overall", "rank", "position", "pos", "place"],
  genderRank: ["genderrank", "genderpos", "genderposition", "genderplace", "sexrank"],
  categoryRank: ["categoryrank", "agegrouprank", "catrank", "agerank", "categorypos"],
  ageCategory: ["agecategory", "agegroup", "agecat", "agegroupname"],
};

export const RESULT_TEMPLATE_CSV =
  "bib,registration_number,status,gun_time,net_time,overall_rank,gender_rank,category_rank,age_category\n" +
  "1001,,FINISHED,1:42:10,1:41:55,,,,\n" +
  ",RM27-HM-000123,DNF,,,,,,\n";

export interface ParsedResultSheet {
  rows: ApiResultImportRow[];
  /** Columns that were recognised (for the preview). */
  columns: Array<keyof ApiResultImportRow>;
  error: string | null;
}

/** Turns a timing sheet into import rows. A missing status means FINISHED when a time is present. */
export function resultRowsFromCsv(text: string): ParsedResultSheet {
  const table = parseCsv(text);
  if (table.length < 2) return { rows: [], columns: [], error: "The file needs a header row and at least one result." };
  const header = table[0].map(norm);
  const index = {} as Record<keyof ApiResultImportRow, number>;
  const columns: Array<keyof ApiResultImportRow> = [];
  for (const key of Object.keys(RESULT_HEADERS) as Array<keyof ApiResultImportRow>) {
    const at = header.findIndex((h) => RESULT_HEADERS[key].includes(h));
    index[key] = at;
    if (at >= 0) columns.push(key);
  }
  if (index.bib < 0 && index.registrationNumber < 0) {
    return { rows: [], columns, error: 'No "bib" or "registration_number" column found. Download the template to see the expected columns.' };
  }
  const cell = (r: string[], key: keyof ApiResultImportRow) => (index[key] >= 0 ? (r[index[key]] ?? "").trim() : "");
  const rows = table.slice(1).map((r) => {
    const gunTime = cell(r, "gunTime");
    const netTime = cell(r, "netTime");
    const status = cell(r, "status").toUpperCase() || (gunTime || netTime ? "FINISHED" : "");
    const row: ApiResultImportRow = { status };
    const set = (key: keyof ApiResultImportRow) => {
      const v = cell(r, key);
      if (v) (row as unknown as Record<string, string>)[key] = v;
    };
    (["bib", "registrationNumber", "gunTime", "netTime", "overallRank", "genderRank", "categoryRank", "ageCategory"] as const).forEach(set);
    return row;
  });
  return { rows, columns, error: null };
}

/** Photographer sheet: file name in the first column, bib numbers in the second (or a "bibs" column). */
export function bibRowsFromCsv(text: string): { rows: Array<{ file: string; bibs: string }>; error: string | null } {
  const table = parseCsv(text);
  if (table.length === 0) return { rows: [], error: "The file is empty." };
  const header = table[0].map(norm);
  const fileAt = header.findIndex((h) => ["file", "filename", "photo", "image", "name"].includes(h));
  const bibAt = header.findIndex((h) => ["bib", "bibs", "bibnumbers", "bibnumber", "bibno"].includes(h));
  const hasHeader = fileAt >= 0 || bibAt >= 0;
  const f = fileAt >= 0 ? fileAt : 0;
  const b = bibAt >= 0 ? bibAt : 1;
  const rows = (hasHeader ? table.slice(1) : table)
    .map((r) => ({ file: (r[f] ?? "").trim(), bibs: r.filter((_, i) => i !== f && (bibAt >= 0 ? i === b : i >= 1)).join(" ").trim() }))
    .filter((r) => r.file);
  if (rows.length === 0) return { rows: [], error: "No rows found. Put the photo file name in the first column and the bib numbers in the second." };
  return { rows, error: null };
}
