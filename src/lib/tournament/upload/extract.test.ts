// @vitest-environment node
import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { strToU8, zipSync } from "fflate";
import { extractRoster } from "./extract";
import { excelFixture, pdfFixture, wordFixture } from "./fixtures";
import { reviewError, UPLOAD_LIMITS, type UploadRow } from "./types";
import { en, fil } from "@/lib/i18n/dictionary";
const csv = (text:string) => strToU8(text);

describe("T1b file extraction",() => {
  it("32 teams / two players each preserve names, sheet/row refs and ignore empty trailing cells",async () => {
    const rows=await extractRoster("roster.xlsx",await excelFixture());
    expect(rows).toHaveLength(32);
    expect(rows.reduce((n,r) => n+r.entry.players.length,0)).toBe(64);
    expect(rows[0]).toMatchObject({entry:{name:"Barangay 1",players:["José 1","Ma. Niño 1"]},source:{sheet:"Confirmed names",row:2},issues:[]});
    expect(reviewError(rows,[],false)).toBeNull();
  });
  it("maps reordered CSV columns, quoting, Unicode, and source lines without changing spelling",async () => {
    const rows=await extractRoster("a.csv",csv('\uFEFFPlayer 2,Team / Barangay,Player 1,Player 3\r\n"Ma. Niño",東京,"李, 小龍",\r\n'));
    expect(rows[0].entry).toEqual({name:"東京",players:["李, 小龍","Ma. Niño"]});
    expect(rows[0].source.row).toBe(2);
  });
  it("keeps internal empty player fields invalid; a Notes column is left out but kept in the source text",async () => {
    const rows=await extractRoster("a.csv",csv('Team,Player 1,Player 2,Player 3,Notes\nNorth,,Bea,,Unknown name'));
    expect(rows[0].entry.players).toEqual(["","Bea"]);
    expect(rows[0].original).toContain("Unknown name");
    expect(reviewError(rows,[],true)).toBe("invalid");
    // T7 step 13: a list without headers is read as team, then players; the organizer checks the columns before the preview.
    expect((await extractRoster("a.csv",csv('North,Ana,Bea')))[0]).toMatchObject({entry:{name:"North",players:["Ana","Bea"]},issues:[]});
  });
  it("Word table names and associations survive Unicode and XML entities",async () => {
    const rows=await extractRoster("roster.docx",wordFixture());
    expect(rows.map((r) => r.entry)).toEqual([{name:"Barangay Niño",players:["José Dela Cruz","Ana María"]},{name:"東京",players:["李小龍","Zoë"]}]);
    expect(rows[0].source).toEqual({table:1,row:2});
    const uncertain=await extractRoster("notes.docx",wordFixture(true));
    expect(uncertain[0].entry).toEqual({name:"",players:[]});
    expect(uncertain[0].original).toContain("José Dela Cruz");
    expect(uncertain[0].issues).toEqual(["unstructured"]);
  });
  it("text PDF preserves table associations and flags positional extraction for review",async () => {
    const rows=await extractRoster("roster.pdf",await pdfFixture());
    expect(rows.map((r) => r.entry)).toEqual([{name:"Barangay Niño",players:["José Dela Cruz","Ana María"]},{name:"North",players:["Bea","Zoë"]}]);
    expect(rows[0].source).toEqual({page:1,row:2});
    expect(rows.every((r) => r.issues.includes("pdfLayout"))).toBe(true);
    expect(reviewError(rows,[],false)).toBe("issues");
    expect(reviewError(rows.map((r) => ({...r,reviewed:true})),[],false)).toBeNull();
  });
  it("scanned or mixed image-only pages fail explicitly instead of silently dropping pages",async () => {
    await expect(extractRoster("scan.pdf",await pdfFixture(true))).rejects.toMatchObject({code:"scanned"});
  });
  it("does not evaluate formulas or silently accept non-text cells",async () => {
    const workbook=new ExcelJS.Workbook(); const sheet=workbook.addWorksheet("A");
    sheet.addRow(["Team","Player 1","Player 2"]); sheet.addRow(["North",{formula:'"José"',result:"José"},123]);
    const rows=await extractRoster("a.xlsx",new Uint8Array(await workbook.xlsx.writeBuffer()));
    expect(rows[0].issues).toEqual(expect.arrayContaining(["formula","nonText"]));
    expect(rows[0].entry.players).toEqual(["","123"]);
    expect(rows[0].original).toContain('="José"');
  });
  it("invalid, encrypted, unsupported and oversize files never produce partial previews",async () => {
    await expect(extractRoster("a.exe",csv("names"))).rejects.toMatchObject({code:"type"});
    await expect(extractRoster("a.xlsx",csv("not a zip"))).rejects.toMatchObject({code:"corrupt"});
    await expect(extractRoster("a.pdf",csv("%PDF-broken"))).rejects.toMatchObject({code:"corrupt"});
    await expect(extractRoster("a.csv",csv('Team,Player 1\n"broken'))).rejects.toMatchObject({code:"corrupt"});
    await expect(extractRoster("a.csv",new Uint8Array([0xff]))).rejects.toMatchObject({code:"encoding"});
    await expect(extractRoster("a.csv",new Uint8Array(UPLOAD_LIMITS.bytes+1))).rejects.toMatchObject({code:"size"});
    await expect(extractRoster("a.pdf",await pdfFixture(false,21))).rejects.toMatchObject({code:"limit"});
    await expect(extractRoster("a.xlsx",await excelFixture(101))).rejects.toMatchObject({code:"limit"});
    await expect(extractRoster("a.csv",csv("Team,Player 1\n"))).rejects.toMatchObject({code:"empty"});
    await expect(extractRoster("a.csv",csv("Team,Player 1\n"+Array(201).fill("A,B").join("\n")))).rejects.toMatchObject({code:"limit"});
  });
  it("rejects DTD/entity XML and oversized ZIP expansion",async () => {
    const file=zipSync({"word/document.xml":strToU8('<!DOCTYPE x [<!ENTITY a "name">]><x>&a;</x>')});
    await expect(extractRoster("a.docx",file)).rejects.toMatchObject({code:"corrupt"});
    const bomb=zipSync({"word/document.xml":new Uint8Array(UPLOAD_LIMITS.expanded+1)});
    await expect(extractRoster("a.docx",bomb)).rejects.toMatchObject({code:"limit"});
  });
  it("a header row with no names is an empty roster, not invented names",async () => {
    await expect(extractRoster("a.csv",csv("Team / Barangay,Player 1,Player 2\r\n"))).rejects.toMatchObject({code:"empty"});
  });
  it("review gate covers duplicates, missing names, limits, and review flags",async () => {
    const rows=(await extractRoster("a.csv",csv("North,Ana,Bea"))).map((r) => ({...r,issues:["layout" as const]}));
    expect(reviewError(rows,[],false)).toBe("issues");
    const reviewed=rows.map((r) => ({...r,reviewed:true}));
    expect(reviewError(reviewed,[{name:"north",players:["Other"]}],false)).toBe("duplicates");
    expect(reviewError(reviewed,[{name:"north",players:["Other"]}],true)).toBeNull();
    expect(reviewError([...reviewed,...reviewed],[],false)).toBe("duplicates");
    expect(reviewError(reviewed,Array(64).fill({name:"Saved",players:["P"]}),true)).toBe("limit");
    expect(reviewError([{...reviewed[0],entry:{name:"",players:[]}}] as UploadRow[],[],true)).toBe("invalid");
  });
});

describe("T8 batch 4: the upload hint states the real limits", () => {
  it("file rows, teams and the 64-team draft cap match the code, in English and Taglish", () => {
    expect(en.rosterUpload.limits).toContain(`${UPLOAD_LIMITS.sourceRows} rows in the file, ${UPLOAD_LIMITS.rows} teams`);
    expect(en.rosterUpload.limits).toContain("A draft holds up to 64 teams");
    expect(fil.rosterUpload.limits).toContain(`${UPLOAD_LIMITS.sourceRows} row sa file, ${UPLOAD_LIMITS.rows} team`);
    expect(fil.rosterUpload.limits).toContain("Hanggang 64 team ang isang draft");
    for (const t of [en, fil]) expect(t.rosterUpload.limits).not.toMatch(/extracted/);
  });
});
