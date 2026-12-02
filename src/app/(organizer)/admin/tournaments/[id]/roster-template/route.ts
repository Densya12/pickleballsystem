import { uploadAccess } from "@/lib/tournament/upload/access";
import { rosterTemplate } from "@/lib/tournament/upload/templates";
export async function GET(request: Request, {params}: {params:Promise<{id:string}>}) {
  const {id} = await params;
  const denied = await uploadAccess(id);
  if (denied) return denied;
  const format = new URL(request.url).searchParams.get("format");
  if (format !== "xlsx" && format !== "csv") return new Response(null,{status:400});
  const bytes = await rosterTemplate(format);
  return new Response(new Uint8Array(bytes),{headers:{
    "Content-Type":format === "csv" ? "text/csv; charset=utf-8" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition":`attachment; filename="roster-template.${format}"`,"Cache-Control":"no-store","X-Content-Type-Options":"nosniff",
  }});
}
