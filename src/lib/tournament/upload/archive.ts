import { unzipSync } from "fflate";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import { RosterFileError, UPLOAD_LIMITS } from "./types";

export function archive(data: Uint8Array): Record<string, Uint8Array> {
  let expanded = 0; let count = 0;
  const files = unzipSync(data, { filter(file) {
    count++; expanded += file.originalSize;
    if (count > 200 || expanded > UPLOAD_LIMITS.expanded || !Number.isSafeInteger(expanded)) throw new RosterFileError("limit");
    return true;
  } });
  if (Object.values(files).reduce((sum, value) => sum + value.length, 0) > UPLOAD_LIMITS.expanded) throw new RosterFileError("limit");
  return files;
}
export function xmlText(data: Uint8Array): string {
  let text: string;
  const encoding = data[0] === 0xff && data[1] === 0xfe ? "utf-16le" : data[0] === 0xfe && data[1] === 0xff ? "utf-16be" : "utf-8";
  try { text = new TextDecoder(encoding,{fatal:true}).decode(data); } catch { throw new RosterFileError("corrupt"); }
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw new RosterFileError("corrupt");
  if (XMLValidator.validate(text) !== true) throw new RosterFileError("corrupt");
  return text;
}
export type XmlNode = Record<string, unknown>;
export function nodes(value: unknown): XmlNode[] { return Array.isArray(value) ? value.filter((v) => v && typeof v === "object") : []; }
export function children(node: XmlNode, key: string): XmlNode[] { return nodes(node[key]); }
export function descendants(items: XmlNode[], key: string): XmlNode[] {
  return items.flatMap((node) => [...children(node,key), ...Object.entries(node).filter(([k]) => k !== ":@" && k !== key).flatMap(([,v]) => descendants(nodes(v),key))]);
}
export function wordText(items: XmlNode[]): string {
  return items.map((node) => Object.entries(node).map(([key,value]) => {
    if (key === "#text") return String(value);
    if (key === "w:tab") return "\t";
    if (key === "w:br" || key === "w:cr") return "\n";
    if (key === ":@" || key === "w:delText" || key === "w:instrText") return "";
    return wordText(nodes(value));
  }).join("")).join("");
}
export function parseWordXml(text: string): XmlNode[] {
  return new XMLParser({ preserveOrder: true, ignoreAttributes: false, parseTagValue: false, trimValues: false, processEntities: true }).parse(text) as XmlNode[];
}

export function elements(items: XmlNode[], key: string): XmlNode[] {
  return items.flatMap((node) => [...(node[key] ? [node] : []), ...Object.entries(node).filter(([k]) => k !== ":@").flatMap(([,v]) => elements(nodes(v),key))]);
}
