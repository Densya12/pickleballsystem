import ExcelJS from "exceljs";
import { parse } from "csv-parse/sync";
import { archive, children, descendants, elements, parseWordXml, wordText, xmlText, type XmlNode } from "./archive";
import { applyMapping, detectMapping } from "./layout";
import { unstructured, type Cell, type Extracted, type Grid, type SourceRow } from "./tabular";
import { RosterFileError, UPLOAD_LIMITS, type UploadRow } from "./types";

function excelCell(value: ExcelJS.CellValue): Cell {
  if (value === null || value === undefined) return { text: "" };
  if (typeof value === "string") return { text: value };
  if (typeof value === "object" && "formula" in value) return { text: `=${value.formula}`, issue: "formula" };
  if (typeof value === "object" && "sharedFormula" in value) return { text: `=${value.sharedFormula}`, issue: "formula" };
  if (typeof value === "object" && "richText" in value) return { text: value.richText.map((r) => r.text).join("") };
  if (typeof value === "object" && "text" in value) return { text: value.text };
  if (typeof value === "object" && "error" in value) return {text:value.error,issue:"nonText"};
  return { text: value instanceof Date ? value.toISOString() : String(value), issue: "nonText" };
}
async function excel(data: Uint8Array): Promise<Grid[]> {
  const files = archive(data);
  if (!files["xl/workbook.xml"]) throw new RosterFileError("corrupt");
  let physical = 0;
  for (const [name,bytes] of Object.entries(files)) {
    if (!name.endsWith(".xml")) continue;
    const text = xmlText(bytes);
    if (/^xl\/worksheets\/[^/]+\.xml$/.test(name)) {
      physical += [...text.matchAll(/<(?:\w+:)?row\b/g)].length;
      for (const cell of text.matchAll(/<(?:\w+:)?c\b[^>]*\br=["']([A-Z]+)(\d+)["']/g)) {
        const column = [...cell[1]].reduce((n,c) => n*26+c.charCodeAt(0)-64,0);
        if (column > 65 || +cell[2] > UPLOAD_LIMITS.sourceRows) throw new RosterFileError("limit");
      }
      if (physical > UPLOAD_LIMITS.sourceRows || [...text.matchAll(/<row\b[^>]*\br="(\d+)"/g)].some((m) => +m[1] > UPLOAD_LIMITS.sourceRows)) throw new RosterFileError("limit");
    }
  }
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(new Uint8Array(data).buffer);
  if (workbook.worksheets.length > UPLOAD_LIMITS.sheets) throw new RosterFileError("limit");
  return workbook.worksheets.map((sheet) => {
    if (sheet.columnCount > 65 || sheet.rowCount > UPLOAD_LIMITS.sourceRows) throw new RosterFileError("limit");
    const rows: SourceRow[] = [];
    sheet.eachRow((row) => {
      // A merged cell reads as its first cell's text; the mapping decides if that matters (a team spanning its players is fine).
      const cells = Array.from({length: row.cellCount}, (_,i) => ({...excelCell(row.getCell(i+1).value), ...(row.getCell(i+1).isMerged ? {merged:true} : {})}));
      rows.push({ cells, source: { sheet: sheet.name, row: row.number } });
    });
    return { source: { sheet: sheet.name }, rows };
  });
}
function csv(data: Uint8Array): Grid[] {
  let text: string;
  try { text = new TextDecoder("utf-8", {fatal:true}).decode(data); } catch { throw new RosterFileError("encoding"); }
  let count = 0;
  const records = parse(text, {on_record(record) { if (++count > UPLOAD_LIMITS.sourceRows) throw new RosterFileError("limit"); return record; }, bom: true, info: true, skip_empty_lines: true, relax_column_count: true, max_record_size: 16_000 }) as unknown as {record: string[]; info: {lines: number}}[];
  return [{ source: {}, rows: records.map((r) => ({cells: r.record.map((text) => ({text})), source: {row:r.info.lines}})) }];
}
function word(data: Uint8Array): Extracted {
  const files = archive(data);
  if (!files["word/document.xml"]) throw new RosterFileError("corrupt");
  const text = xmlText(files["word/document.xml"]);
  if ([...text.matchAll(/<w:tr\b/g)].length > UPLOAD_LIMITS.sourceRows || [...text.matchAll(/<w:p\b/g)].length > 1000) throw new RosterFileError("limit");
  const root = parseWordXml(text);
  const body = descendants(root,"w:body");
  if (!body.length) throw new RosterFileError("corrupt");
  const grids: Grid[] = []; const rows: UploadRow[] = []; let table = 0; let paragraph = 0;
  function process(items: XmlNode[]) {
    for (const node of items) {
      if (node["w:tbl"]) {
        table++;
        const tableNumber = table;
        const contents = children(node,"w:tbl");
        const trs = contents.filter((n) => n["w:tr"]);
        grids.push({ source: {table:tableNumber}, rows: trs.map((tr,i) => ({
          // A vertically merged team cell is empty below its first row: the "one player per row" layout continues the team above.
          cells: children(tr,"w:tr").filter((n) => n["w:tc"]).map((cell) => ({text: elements(children(cell,"w:tc"),"w:p").map((p) => wordText(children(p,"w:p"))).join("\n"),
            ...(/"w:(?:gridSpan|vMerge)"/.test(JSON.stringify(cell)) ? {merged:true} : {})})),
          source: {table:tableNumber,row:i+1},
          issues: /"w:(?:del|ins|drawing|pict|object|tbl)"/.test(JSON.stringify(tr)) ? ["layout"] : [],
        })) });
      } else if (node["w:p"]) {
        paragraph++;
        const original = wordText(children(node,"w:p"));
        if (original.trim() || JSON.stringify(node).includes("w:drawing")) rows.push(unstructured(original,{paragraph}));
      } else {
        for (const [key,value] of Object.entries(node)) if (key !== ":@") process(Array.isArray(value) ? value as XmlNode[] : []);
      }
    }
  }
  process(body);
  for (const [part,bytes] of Object.entries(files)) {
    if (!/^word\/(?:header\d+|footer\d+|footnotes|endnotes)\.xml$/.test(part)) continue;
    const original = wordText(parseWordXml(xmlText(bytes)));
    if (original.trim()) rows.push(unstructured(original,{part}));
  }
  return { grids, loose: rows };
}
/** The file's tables and loose text, before any mapping (T7 step 13). Limits and errors as in T1b. */
export async function extractSource(filename: string, data: Uint8Array): Promise<Extracted> {
  if (!data.length) throw new RosterFileError("empty");
  if (data.length > UPLOAD_LIMITS.bytes) throw new RosterFileError("size");
  const extension = filename.toLowerCase().split(".").at(-1);
  try {
    let found: Extracted;
    if (extension === "csv") found = { grids: csv(data), loose: [] };
    else if (extension === "xlsx" || extension === "docx") {
      if (data[0] !== 0x50 || data[1] !== 0x4b) throw new RosterFileError("corrupt");
      found = extension === "xlsx" ? { grids: await excel(data), loose: [] } : word(data);
    } else if (extension === "pdf") {
      if (!new TextDecoder().decode(data.subarray(0,5)).startsWith("%PDF-")) throw new RosterFileError("corrupt");
      found = await (await import("./pdf")).extractPdf(data);
    } else throw new RosterFileError("type");
    const grids = found.grids.filter((g) => g.rows.some((r) => r.cells.some((c) => c.text.trim())));
    const text = [...grids.flatMap((g) => g.rows.flatMap((r) => r.cells.map((c) => c.text))), ...found.loose.map((r) => r.original)].reduce((n,s) => n + s.length, 0);
    if (text > UPLOAD_LIMITS.text) throw new RosterFileError("limit");
    // The default mapping must find something: a header row alone, or nothing at all, is an empty roster.
    const rows = defaultRows({ grids, loose: found.loose });
    if (!rows.length) throw new RosterFileError("empty");
    if (rows.length > UPLOAD_LIMITS.rows) throw new RosterFileError("limit");
    return { grids, loose: found.loose };
  } catch (error) {
    if (error instanceof RosterFileError) throw error;
    throw new RosterFileError("corrupt");
  }
}
/** The preview rows with each table's detected mapping. */
export const defaultRows = ({ grids, loose }: Extracted): UploadRow[] => [...grids.flatMap((g) => applyMapping(g, detectMapping(g))), ...loose];
export async function extractRoster(filename: string, data: Uint8Array): Promise<UploadRow[]> {
  return defaultRows(await extractSource(filename, data));
}
