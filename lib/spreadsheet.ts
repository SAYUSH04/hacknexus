import "server-only";
import { inflateRawSync } from "node:zlib";
import { badRequest } from "@/lib/errors";

/** A sheet as plain text: the heading row, then every row that isn't empty. */
export type Table = { headers: string[]; rows: string[][] };

export const MAX_ROWS = 500;
export const MAX_COLUMNS = 80;
const MAX_CELL = 2000;
const MAX_FILE_BYTES = 4 * 1024 * 1024;
/** Most a part of an .xlsx may unpack to, so a tiny "zip bomb" can't fill the memory. */
const MAX_XML_BYTES = 24 * 1024 * 1024;

/** Reads a .csv, .tsv or .xlsx file. The type comes from its contents, not its name. */
export function readTable(data: Buffer): Table {
  if (data.length === 0) throw badRequest("The file is empty.");
  if (data.length > MAX_FILE_BYTES) throw badRequest("Sheets must be under 4 MB.");
  if (data.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) return toTable(readXlsx(data));
  if (data.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]))) {
    throw badRequest("That's an old Excel file (.xls). Save it as .xlsx or .csv and upload that.");
  }
  const text = decodeText(data);
  if (/[\u0000-\u0008]/.test(text) || text.startsWith("%PDF-")) throw badRequest("Upload the responses as an .xlsx or .csv file.");
  if (/^\s*<(!doctype|html)/i.test(text)) throw badRequest("That's a web page, not a sheet. Download the responses as .xlsx or .csv.");
  return toTable(parseCsv(text));
}

function decodeText(data: Buffer) {
  if (data[0] === 0xff && data[1] === 0xfe) return new TextDecoder("utf-16le").decode(data);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(data);
  } catch {
    // Excel on Windows saves plain "CSV" in the old Western encoding.
    return new TextDecoder("windows-1252").decode(data);
  }
}

/** Tidies one cell: no control characters, no spreadsheet errors like #ERROR!, sensible length. */
function clean(v: string | undefined) {
  const s = (v ?? "").replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000B-\u001F\u007F\uFFFE\uFFFF]/g, " ").trim().slice(0, MAX_CELL);
  return /^#(ERROR!|REF!|N\/A|VALUE!|NAME\?|NULL!|DIV\/0!|NUM!)$/.test(s) ? "" : s;
}

function toTable(raw: string[][]): Table {
  const cleaned = raw.map((r) => r.map(clean)).filter((r) => r.some(Boolean));
  const head = cleaned[0];
  if (!head) throw badRequest("The sheet is empty.");
  const width = Math.max(...cleaned.map((r) => r.findLastIndex(Boolean) + 1));
  if (width > MAX_COLUMNS) throw badRequest(`The sheet has ${width} columns. The most is ${MAX_COLUMNS}.`);
  const rows = cleaned.slice(1).map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ""));
  if (rows.length === 0) throw badRequest("The sheet has headings but no answers yet.");
  if (rows.length > MAX_ROWS) throw badRequest(`The sheet has ${rows.length} answers. Import at most ${MAX_ROWS} at a time.`);
  return { headers: Array.from({ length: width }, (_, i) => (head[i] || `Column ${i + 1}`).replace(/\s+/g, " ").slice(0, 200)), rows };
}

/** RFC 4180: quoted cells may hold the separator, line breaks and doubled quotes. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const firstLine = src.slice(0, src.search(/[\r\n]|$/));
  const count = (c: string) => firstLine.split(c).length;
  const sep = [",", ";", "\t"].reduce((a, b) => (count(b) > count(a) ? b : a));
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (src[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell); rows.push(row);
      row = []; cell = "";
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

// ── .xlsx ─────────────────────────────────────────────────────────────

const broken = () => badRequest("That Excel file couldn't be read. Try downloading the responses as .csv instead.");

/** Unpacks the parts of a zip that `want` asks for. */
function unzip(data: Buffer, want: (name: string) => boolean): Map<string, string> {
  const out = new Map<string, string>();
  const end = data.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0) throw broken();
  let at = data.readUInt32LE(end + 16);
  for (let n = data.readUInt16LE(end + 10); n > 0; n--) {
    if (data.readUInt32LE(at) !== 0x02014b50) throw broken();
    const method = data.readUInt16LE(at + 10);
    const size = data.readUInt32LE(at + 20);
    const nameLength = data.readUInt16LE(at + 28);
    const local = data.readUInt32LE(at + 42);
    const name = data.toString("utf8", at + 46, at + 46 + nameLength).replace(/^\//, "");
    at += 46 + nameLength + data.readUInt16LE(at + 30) + data.readUInt16LE(at + 32);
    if (!want(name)) continue;
    const start = local + 30 + data.readUInt16LE(local + 26) + data.readUInt16LE(local + 28);
    const packed = data.subarray(start, start + size);
    if (method !== 0 && method !== 8) throw broken();
    out.set(name, (method === 8 ? inflateRawSync(packed, { maxOutputLength: MAX_XML_BYTES }) : packed).toString("utf8"));
  }
  return out;
}

const unescapeXml = (s: string) =>
  s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(amp|lt|gt|quot|apos));/gi, (_, hex, dec, named) => {
    if (named) return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[(named as string).toLowerCase()]!;
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
const attr = (tag: string, name: string) => {
  const m = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag);
  return m ? unescapeXml(m[1]!) : undefined;
};
/** The text of every <t> in a string item, without the pronunciation hints (<rPh>). */
const textOf = (xml: string) =>
  [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((m) => unescapeXml(m[1]!)).join("");

/** Which cell styles show a number as a date. */
function dateStyles(xml: string): Set<number> {
  const custom = new Map([...xml.matchAll(/<numFmt\s([^>]*)>/g)].map((m) => [Number(attr(m[1]!, "numFmtId")), attr(m[1]!, "formatCode") ?? ""]));
  const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml)?.[1] ?? "";
  const out = new Set<number>();
  [...xfs.matchAll(/<xf\s([^>]*)>/g)].forEach((m, i) => {
    const id = Number(attr(m[1]!, "numFmtId"));
    const code = (custom.get(id) ?? "").replace(/"[^"]*"|\[[^\]]*\]|\\./g, "");
    if ((id >= 14 && id <= 22) || (id >= 45 && id <= 47) || /[ymdhs]/i.test(code)) out.add(i);
  });
  return out;
}

/** Excel counts days from 30 Dec 1899. */
function dateText(serial: number) {
  const iso = new Date(Math.round((serial - 25569) * 86400) * 1000).toISOString();
  return serial % 1 === 0 ? iso.slice(0, 10) : iso.slice(0, 16).replace("T", " ");
}

function readXlsx(data: Buffer): string[][] {
  try {
    const parts = unzip(data, (n) => /^xl\/(workbook|sharedStrings|styles)\.xml$|^xl\/_rels\/workbook\.xml\.rels$/.test(n));
    const sheets = [...(parts.get("xl/workbook.xml") ?? "").matchAll(/<sheet\s([^>]*)>/g)].map((m) => ({ name: attr(m[1]!, "name") ?? "", rel: attr(m[1]!, "r:id") }));
    // A form's answers sit in "Form Responses 1", even when other tabs were added in front.
    const sheet = sheets.find((s) => /^form.?responses/i.test(s.name)) ?? sheets[0];
    const rel = [...(parts.get("xl/_rels/workbook.xml.rels") ?? "").matchAll(/<Relationship\s([^>]*)>/g)].find((m) => attr(m[1]!, "Id") === sheet?.rel);
    const target = rel && attr(rel[1]!, "Target");
    if (!target) throw broken();
    const path = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
    const xml = unzip(data, (n) => n === path).get(path);
    if (!xml) throw broken();

    const strings = [...(parts.get("xl/sharedStrings.xml") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]!));
    const dates = dateStyles(parts.get("xl/styles.xml") ?? "");
    const rows: string[][] = [];
    for (const r of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const row: string[] = [];
      for (const c of (r[1] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const letters = /^[A-Z]{1,3}/.exec(attr(c[1]!, "r") ?? "")?.[0];
        const col = letters ? [...letters].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1 : row.length;
        if (col >= 1000) continue;
        const type = attr(c[1]!, "t");
        const v = /<v(?:\s[^>]*)?>([^<]*)<\/v>/.exec(c[2] ?? "")?.[1];
        const n = Number(v);
        while (row.length <= col) row.push("");
        row[col] =
          type === "inlineStr" ? textOf(c[2] ?? "")
          : v === undefined ? ""
          : type === "s" ? strings[n] ?? ""
          : type === "b" ? (v === "1" ? "Yes" : "No")
          : type === undefined || type === "n"
            ? !Number.isFinite(n) ? v : dates.has(Number(attr(c[1]!, "s") ?? -1)) && n > 0 && n < 2_958_466 ? dateText(n) : Number.isInteger(n) ? n.toFixed(0) : String(n)
            : unescapeXml(v);
      }
      rows.push(row);
      if (rows.length > MAX_ROWS * 4) throw badRequest(`The sheet is too long. Import at most ${MAX_ROWS} answers at a time.`);
    }
    return rows;
  } catch (e) {
    if (e instanceof Error && e.name === "AppError") throw e;
    throw broken();
  }
}

// ── Google Sheets link ────────────────────────────────────────────────

const NOT_SHARED =
  "Google won't let HackNexus open that sheet. In the sheet, choose Share, then General access, then Anyone with the link (Viewer). To keep it private, use File, Download and upload the file instead.";

/**
 * Turns a pasted link into Google's CSV download address. Only the document id
 * and tab number are taken from it, so the server can never be pointed at another site.
 */
export function sheetCsvUrl(link: string): string {
  // Only tests set this, to point at a stand-in for Google.
  const base = process.env.GOOGLE_SHEETS_URL ?? "https://docs.google.com";
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    throw badRequest("Paste the full link to the Google Sheet, starting with https://docs.google.com/spreadsheets/.");
  }
  if (url.hostname === "forms.gle" || (url.hostname === "docs.google.com" && url.pathname.startsWith("/forms/"))) {
    throw badRequest("That's the form itself. Open the form's Responses tab, choose View in Sheets, and paste that sheet's link.");
  }
  const gid = /(?:^|[#?&])gid=(\d{1,12})/.exec(`${url.search}${url.hash}`)?.[1];
  const id = url.protocol === "https:" && url.hostname === "docs.google.com" ? /^\/spreadsheets\/(?:u\/\d+\/)?d\/(e\/)?([\w-]{20,120})(?:\/|$)/.exec(url.pathname) : null;
  if (!id) throw badRequest("Paste the link to the Google Sheet, starting with https://docs.google.com/spreadsheets/.");
  return id[1]
    ? `${base}/spreadsheets/d/e/${id[2]}/pub?output=csv${gid ? `&gid=${gid}` : ""}`
    : `${base}/spreadsheets/d/${id[2]}/export?format=csv${gid ? `&gid=${gid}` : ""}`;
}

export async function fetchSheet(link: string): Promise<Table> {
  const first = sheetCsvUrl(link);
  const firstHost = new URL(first).host;
  const signal = AbortSignal.timeout(15_000);
  let url = first;
  try {
    for (let hop = 0; hop < 5; hop++) {
      const res = await fetch(url, { redirect: "manual", signal, cache: "no-store" });
      const location = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && location) {
        const next = new URL(location, url);
        // Google hands the file over from googleusercontent.com; a private sheet goes to the sign-in page instead.
        if (next.host !== firstHost && !(next.protocol === "https:" && next.hostname.endsWith(".googleusercontent.com"))) throw badRequest(NOT_SHARED);
        url = next.href;
        continue;
      }
      if (res.status === 404 || res.status === 410) throw badRequest("Google can't find that sheet. Check the link.");
      if (res.status === 401 || res.status === 403) throw badRequest(NOT_SHARED);
      if (!res.ok || !res.body) throw badRequest("Google didn't send the sheet. Try again in a minute, or upload the file instead.");
      if (!/text\/csv/i.test(res.headers.get("content-type") ?? "")) throw badRequest(NOT_SHARED);
      const chunks: Uint8Array[] = [];
      let size = 0;
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        size += chunk.length;
        if (size > MAX_FILE_BYTES) throw badRequest("Sheets must be under 4 MB.");
        chunks.push(chunk);
      }
      return readTable(Buffer.concat(chunks));
    }
    throw badRequest(NOT_SHARED);
  } catch (e) {
    if (e instanceof Error && e.name === "AppError") throw e;
    console.error("[sheet] fetch failed", e instanceof Error ? e.message : e);
    throw badRequest("Couldn't reach Google Sheets. Try again, or upload the file instead.");
  }
}
