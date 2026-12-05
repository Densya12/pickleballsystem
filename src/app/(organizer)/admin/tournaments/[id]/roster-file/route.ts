import { uploadAccess } from "@/lib/tournament/upload/access";
import { extractSource } from "@/lib/tournament/upload/extract";
import { RosterFileError, UPLOAD_LIMITS } from "@/lib/tournament/upload/types";
import { getT } from "@/lib/i18n/server";
export async function POST(request: Request, {params}: {params:Promise<{id:string}>}) {
  const {id} = await params;
  const t = await getT();
  const revisionHeader = request.headers.get("x-roster-revision") ?? "";
  const revision = /^\d+$/.test(revisionHeader) ? Number(revisionHeader) : -1;
  const denied = await uploadAccess(id,revision);
  if (denied) return denied;
  if (request.headers.get("origin") !== new URL(request.url).origin) return Response.json({error:t.rosterUpload.forbidden},{status:403});
  const fail = (error: unknown) => Response.json({error:error instanceof RosterFileError ? t.rosterUpload.errors[error.code] : t.rosterUpload.failed},{status:422,headers:{"Cache-Control":"no-store"}});
  try {
    const filename = decodeURIComponent(request.headers.get("x-roster-filename") ?? "");
    if (!/\.(xlsx|csv|docx|pdf)$/i.test(filename)) throw new RosterFileError("type");
    if (Number(request.headers.get("content-length")) > UPLOAD_LIMITS.bytes) throw new RosterFileError("size");
    const reader = request.body?.getReader();
    if (!reader) throw new RosterFileError("empty");
    const chunks: Uint8Array[] = []; let length = 0;
    try {
      while (true) {
        const {done,value} = await reader.read();
        if (done) break;
        length += value.length;
        if (length > UPLOAD_LIMITS.bytes) throw new RosterFileError("size");
        chunks.push(value);
      }
    } finally { await reader.cancel(); }
    const data = new Uint8Array(length); let offset=0;
    for (const chunk of chunks) {data.set(chunk,offset); offset+=chunk.length;}
    // T7 step 13: the tables as found; the Teams page maps their columns, then previews.
    const {grids,loose} = await extractSource(filename,data);
    const changed = await uploadAccess(id,revision);
    if (changed) return changed;
    return Response.json({grids,loose},{headers:{"Cache-Control":"no-store"}});
  } catch (error) { return fail(error); }
}
