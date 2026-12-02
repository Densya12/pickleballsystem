import ExcelJS from "exceljs";
export const TEMPLATE_HEADERS = ["Team / Barangay","Player 1","Player 2","Player 3","Player 4"];
export async function rosterTemplate(format: "csv" | "xlsx"): Promise<Uint8Array> {
  if (format === "csv") return new TextEncoder().encode("\uFEFF"+TEMPLATE_HEADERS.join(",")+"\r\n");
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Roster");
  sheet.addRow(TEMPLATE_HEADERS);
  sheet.getRow(1).font = {bold:true};
  sheet.columns.forEach((c) => {c.width=24; c.numFmt="@";});
  return new Uint8Array(await workbook.xlsx.writeBuffer());
}
