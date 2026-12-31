import ExcelJS from "exceljs";

export interface SheetSpec {
  name: string;
  rows: Array<Record<string, string | number | boolean | null | undefined>>;
}

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Builds an .xlsx workbook using exceljs and downloads it in the browser. */
export async function downloadWorkbook(sheets: SheetSpec[], fileName: string): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  for (const spec of sheets) {
    const sheet = workbook.addWorksheet(spec.name.slice(0, 31));
    const rows = spec.rows.length > 0 ? spec.rows : [{ Note: "No data in this range" }];
    const keys = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
    sheet.columns = keys.map((key) => ({ header: key, key }));
    for (const row of rows) {
      sheet.addRow(row);
    }
    sheet.getRow(1).font = { bold: true };
  }
  const buffer = await workbook.xlsx.writeBuffer();
  triggerDownload(
    new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    fileName,
  );
}

function formatCellValue(val: ExcelJS.CellValue): string | number | null {
  if (val == null) return "";
  if (val instanceof Date) {
    if (isNaN(val.getTime())) return "";
    const y = val.getUTCFullYear();
    const m = String(val.getUTCMonth() + 1).padStart(2, "0");
    const d = String(val.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof val === "number" || typeof val === "string") return val;
  if (typeof val === "boolean") return val ? "true" : "false";
  if (typeof val === "object") {
    if ("text" in val && typeof val.text === "string") return val.text;
    if ("result" in val) return formatCellValue(val.result as ExcelJS.CellValue);
    if ("richText" in val && Array.isArray(val.richText)) {
      return val.richText.map((part) => part.text).join("");
    }
  }
  return String(val);
}

/** Minimal RFC-4180 CSV parser (handles quoted cells, commas in quotes, escaped quotes, CRLF/LF). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && src[i + 1] === "\n") i += 1;
      row.push(field);
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  row.push(field);
  if (row.some((c) => c.trim().length > 0)) rows.push(row);
  return rows;
}

/**
 * Safely reads the first sheet of an uploaded .xlsx or .csv file into plain objects keyed by header name.
 * Replaces the vulnerable npm xlsx@0.18.5 parser.
 */
export async function readSpreadsheetRows(file: File): Promise<Array<Record<string, unknown>>> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".csv") || file.type === "text/csv") {
    const matrix = parseCsv(await file.text());
    if (matrix.length < 2) return [];
    const headers = matrix[0].map((h) => h.trim());
    return matrix.slice(1).map((cols) => {
      const obj: Record<string, unknown> = {};
      headers.forEach((h, idx) => {
        if (h) obj[h] = (cols[idx] ?? "").trim();
      });
      return obj;
    });
  }

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await file.arrayBuffer());
  const sheet = workbook.worksheets[0];
  if (!sheet) return [];

  const headers: string[] = [];
  sheet.getRow(1).eachCell({ includeEmpty: true }, (cell, colNumber) => {
    headers[colNumber] = String(formatCellValue(cell.value) ?? "").trim();
  });

  const out: Array<Record<string, unknown>> = [];
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return;
    const obj: Record<string, unknown> = {};
    let hasValue = false;
    for (let col = 1; col < headers.length; col++) {
      const key = headers[col];
      if (!key) continue;
      const val = formatCellValue(row.getCell(col).value);
      if (val !== "" && val != null) hasValue = true;
      obj[key] = val ?? "";
    }
    if (hasValue) out.push(obj);
  });
  return out;
}
