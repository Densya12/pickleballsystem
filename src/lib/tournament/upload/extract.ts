import ExcelJS from "exceljs";
import { parse } from "csv-parse/sync";
import { archive, children, descendants, elements, parseWordXml, wordText, xmlText, type XmlNode } from "./archive";
import { tableRows, unstructured, type Cell, type SourceRow } from "./tabular";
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
async function excel(data: Uint8Array): Promise<UploadRow[]> {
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
  return workbook.worksheets.flatMap((sheet) => {
    if (sheet.columnCount > 65 || sheet.rowCount > UPLOAD_LIMITS.sourceRows) throw new RosterFileError("limit");
    const source: SourceRow[] = [];
    sheet.eachRow((row) => {
      const cells = Array.from({length: row.cellCount}, (_,i) => excelCell(row.getCell(i+1).value));
      const merged = Array.from({length: row.cellCount}, (_,i) => row.getCell(i+1).isMerged).some(Boolean);
      source.push({ cells, source: { sheet: sheet.name, row: row.number }, issues: merged ? ["layout"] : [] });
    });
    return tableRows(source);
  });
}
function csv(data: Uint8Array): UploadRow[] {
  let text: string;
  try { text = new TextDecoder("utf-8", {fatal:true}).decode(data); } catch { throw new RosterFileError("encoding"); }
  let count = 0;
  const records = parse(text, {on_record(record) { if (++count > UPLOAD_LIMITS.sourceRows) throw new RosterFileError("limit"); return record; }, bom: true, info: true, skip_empty_lines: true, relax_column_count: true, max_record_size: 16_000 }) as unknown as {record: string[]; info: {lines: number}}[];
  return tableRows(records.map((r) => ({cells: r.record.map((text) => ({text})), source: {row:r.info.lines}})));
}
function word(data: Uint8Array): UploadRow[] {
  const files = archive(data);
  if (!files["word/document.xml"]) throw new RosterFileError("corrupt");
  const text = xmlText(files["word/document.xml"]);
  if ([...text.matchAll(/<w:tr\b/g)].length > UPLOAD_LIMITS.sourceRows || [...text.matchAll(/<w:p\b/g)].length > 1000) throw new RosterFileError("limit");
  const root = parseWordXml(text);
  const body = descendants(root,"w:body");
  if (!body.length) throw new RosterFileError("corrupt");
  const rows: UploadRow[] = []; let table = 0; let paragraph = 0;
  function process(items: XmlNode[]) {
    for (const node of items) {
      if (node["w:tbl"]) {
        table++;
        const tableNumber = table;
        const contents = children(node,"w:tbl");
        const trs = contents.filter((n) => n["w:tr"]);
        rows.push(...tableRows(trs.map((tr,i) => ({
          cells: children(tr,"w:tr").filter((n) => n["w:tc"]).map((cell) => ({text: elements(children(cell,"w:tc"),"w:p").map((p) => wordText(children(p,"w:p"))).join("\n")})),
          source: {table:tableNumber,row:i+1},
          issues: /"w:(?:gridSpan|vMerge|del|ins|drawing|pict|object|tbl)"/.test(JSON.stringify(tr)) ? ["layout"] : [],
        }))));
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
  return rows;
}
export async function extractRoster(filename: string, data: Uint8Array): Promise<UploadRow[]> {
  if (!data.length) throw new RosterFileError("empty");
  if (data.length > UPLOAD_LIMITS.bytes) throw new RosterFileError("size");
  const extension = filename.toLowerCase().split(".").at(-1);
  try {
    let rows: UploadRow[];
    if (extension === "csv") rows = csv(data);
    else if (extension === "xlsx" || extension === "docx") {
      if (data[0] !== 0x50 || data[1] !== 0x4b) throw new RosterFileError("corrupt");
      rows = extension === "xlsx" ? await excel(data) : word(data);
    } else if (extension === "pdf") {
      if (!new TextDecoder().decode(data.subarray(0,5)).startsWith("%PDF-")) throw new RosterFileError("corrupt");
      rows = await (await import("./pdf")).extractPdf(data);
    } else throw new RosterFileError("type");
    if (!rows.length) throw new RosterFileError("empty");
    if (rows.length > UPLOAD_LIMITS.rows || rows.reduce((sum,r) => sum + r.original.length,0) > UPLOAD_LIMITS.text) throw new RosterFileError("limit");
    return rows;
  } catch (error) {
    if (error instanceof RosterFileError) throw error;
    throw new RosterFileError("corrupt");
  }
}
