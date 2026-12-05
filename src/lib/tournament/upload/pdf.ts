import { join } from "node:path";
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist/legacy/build/pdf.mjs";
import { isHeaderRow } from "./layout";
import { unstructured, type Cell, type Extracted, type SourceRow } from "./tabular";
import { RosterFileError, UPLOAD_LIMITS, type UploadRow } from "./types";

// These assets are explicitly included in next.config.ts server traces.
// Turbopack resolves static require.resolve calls to module IDs, not filesystem paths.
const root = join(process.cwd(),"node_modules","pdfjs-dist");
GlobalWorkerOptions.workerSrc = join(root,"legacy/build/pdf.worker.mjs");
type Fragment = {str: string; x: number; y: number; width: number};
export async function extractPdf(data: Uint8Array): Promise<Extracted> {
  const task = getDocument({ data: new Uint8Array(data), useWorkerFetch: false, disableFontFace: true,
    stopAtErrors: true, cMapUrl: join(root,"cmaps/"), cMapPacked: true, standardFontDataUrl: join(root,"standard_fonts/") });
  const timeout = setTimeout(() => { void task.destroy(); }, 15_000);
  try {
    const document = await task.promise;
    if (document.numPages > UPLOAD_LIMITS.pages) throw new RosterFileError("limit");
    const rows: UploadRow[] = [];
    // The header's column positions carry on to the next pages, so a list continued over pages stays one table.
    let anchors: number[] | null = null;
    const table: SourceRow[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent({disableNormalization:true});
      const fragments: Fragment[] = content.items.filter((i) => "str" in i).map((i) => {
        const item = i as {str:string;transform:number[];width:number};
        return {str:item.str,x:item.transform[4],y:item.transform[5],width:item.width};
      }).filter((i) => i.str.trim());
      if (!fragments.length) throw new RosterFileError("scanned");
      if (fragments.reduce((n,f) => n+f.str.length,0) > UPLOAD_LIMITS.text || fragments.length > 10_000) throw new RosterFileError("limit");
      const lines: Fragment[][] = [];
      for (const f of fragments.sort((a,b) => b.y-a.y || a.x-b.x)) {
        const line = lines.find((l) => Math.abs(l[0].y-f.y) < 2);
        if (line) line.push(f); else lines.push([f]);
      }
      for (let i=0;i<lines.length;i++) {
        const line = lines[i].sort((a,b) => a.x-b.x);
        // Join adjacent text runs within a cell; retain visible word gaps, not invented names.
        const groups: Fragment[] = [];
        for (const fragment of line) {
          const prev = groups.at(-1);
          const gap = prev ? fragment.x-(prev.x+prev.width) : 0;
          if (prev && gap < 14) {
            prev.str += (gap > 1 && !prev.str.endsWith(" ") ? " " : "") + fragment.str;
            prev.width = fragment.x+fragment.width-prev.x;
          } else groups.push({...fragment});
        }
        const cells: Cell[] = groups.map((g) => ({text:g.str}));
        const source = {page:pageNumber,row:i+1};
        if (isHeaderRow(cells)) { anchors = groups.map((g) => g.x); table.push({cells,source}); continue; }
        if (anchors) {
          const values = anchors.map(() => ""); const previous: (Fragment | undefined)[] = anchors.map(() => undefined); let uncertain = false;
          for (const f of line) {
            let column = 0;
            for (let c=1;c<anchors.length;c++) if (f.x >= anchors[c]-3) column=c;
            if (f.x < anchors[0]-3) uncertain=true;
            const prev = previous[column];
            const gap = prev && f.x-(prev.x+prev.width) > 1 && !values[column].endsWith(" ") && !f.str.startsWith(" ") ? " " : "";
            values[column] += gap + f.str; previous[column] = f;
          }
          table.push({cells:values.map((text) => ({text})),source,issues:uncertain ? ["pdfLayout","layout"] : ["pdfLayout"]});
        } else rows.push(unstructured(groups.map((g) => g.str).join(" | "),source));
      }
      page.cleanup();
    }
    return { grids: table.length ? [{ source: {}, rows: table }] : [], loose: rows };
  } finally { clearTimeout(timeout); await task.destroy(); }
}
