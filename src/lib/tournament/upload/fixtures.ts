/** Local dummy fixture generators shared by parser and browser tests. */
import ExcelJS from "exceljs";
import { zipSync, strToU8 } from "fflate";
import { PDFDocument, StandardFonts } from "pdf-lib";
const escape = (s:string) => s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
export async function excelFixture(count=32):Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook(); const sheet=workbook.addWorksheet("Confirmed names");
  sheet.addRow(["Team / Barangay","Player 1","Player 2","Player 3","Player 4"]);
  for(let i=1;i<=count;i++) sheet.addRow([`Barangay ${i}`,`José ${i}`,`Ma. Niño ${i}`,"",""]);
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}
export function wordFixture(paragraph=false):Uint8Array {
  const lines=[["Team / Barangay","Player 1","Player 2"],["Barangay Niño","José Dela Cruz","Ana María"],["東京","李小龍","Zoë"]];
  const body=paragraph ? "<w:p><w:r><w:t>Barangay Niño — José Dela Cruz and Ana María</w:t></w:r></w:p>" : `<w:tbl>${lines.map((row) => `<w:tr>${row.map((cell) => `<w:tc><w:p><w:r><w:t>${escape(cell)}</w:t></w:r></w:p></w:tc>`).join("")}</w:tr>`).join("")}</w:tbl>`;
  return zipSync({"[Content_Types].xml":strToU8('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'),"word/document.xml":strToU8(`<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`)});
}
export async function pdfFixture(scanned=false,pages=1):Promise<Uint8Array> {
  const document=await PDFDocument.create(); const font=await document.embedFont(StandardFonts.Helvetica);
  for(let p=0;p<pages;p++) {
    const page=document.addPage([600,800]);
    if(scanned) { page.drawRectangle({x:50,y:50,width:300,height:300}); continue; }
    const lines=[["Team / Barangay","Player 1","Player 2"],["Barangay Niño","José Dela Cruz","Ana María"],["North","Bea","Zoë"]];
    lines.forEach((row,r) => row.forEach((cell,c) => page.drawText(cell,{x:40+c*180,y:740-r*30,size:12,font})));
  }
  return document.save();
}

/*
 * T7 step 13: made-up lists shaped like real organizers' master lists (fake names only).
 * Real lists Kenji collects become fixtures here later, with their names replaced.
 */
/** One player per row: "No. | Team | Player | Contact", the team merged down over its players. */
export async function excelByPlayerFixture(teams=16):Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook(); const sheet=workbook.addWorksheet("Master list");
  sheet.addRow(["DUMMY OPEN 2026 · MASTER LIST"]);
  sheet.addRow([]);
  sheet.addRow(["No.","Team","Player","Contact No."]);
  for(let i=1;i<=teams;i++) {
    const row=sheet.rowCount+1;
    sheet.addRow([i*2-1,`Brgy. Dummy ${i}`,`Ana Dummy ${i}`,"09170000000"]);
    sheet.addRow([i*2,"",`Ben Dummy ${i}`,"09170000000"]);
    sheet.mergeCells(`B${row}:B${row+1}`);
  }
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}
/** One team per row with the organizer's own headings, a numbering column and columns that aren't names. */
export function csvByTeamFixture(teams=8):Uint8Array {
  const lines=["#,Barangay,Captain,Partner,Category,Paid"];
  for(let i=1;i<=teams;i++) lines.push(`${i},Dummy Team ${i},Carla Dummy ${i},Dan Dummy ${i},Open,Yes`);
  return strToU8(lines.join("\r\n"));
}
/** One player per row, First and Last name in separate columns, team written on every row. */
export function csvByPlayerFixture(teams=4):Uint8Array {
  const lines=["Team Name,First Name,Last Name,Email"];
  for(let i=1;i<=teams;i++) for(const p of ["Ella","Fred"]) lines.push(`Dummy Club ${i},${p},Dummy${i},${p.toLowerCase()}${i}@example.com`);
  return strToU8(lines.join("\n"));
}
