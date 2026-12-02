"use client";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, buttonClassName, Input, Notice, Section } from "@/components/ui";
import { useT } from "@/lib/i18n/client";
import { checkRoster, type RosterTeam } from "@/lib/tournament/roster";
import { reviewError, UPLOAD_LIMITS, type UploadRow } from "@/lib/tournament/upload/types";
import { importUploadedRosterAction } from "./actions";

const area = "min-h-24 w-full rounded-control border border-field bg-surface px-3.5 py-3 text-body text-ink focus-visible:outline-3 focus-visible:outline-focus";
export function UploadRoster({tournamentId,revision,teams}: {tournamentId:string;revision:number;teams:RosterTeam[]}) {
  const {rosterUpload:u,tournament:t} = useT();
  const router = useRouter(); const prefix = useId();
  const [file,setFile] = useState<File | null>(null);
  const [sourceUrl,setSourceUrl] = useState("");
  const requestRef = useRef<AbortController | null>(null);
  const [rows,setRows] = useState<UploadRow[] | null>(null);
  const [duplicatesReviewed,setDuplicatesReviewed] = useState(false);
  const [extracting,setExtracting] = useState(false);
  const [error,setError] = useState(""); const [pending,start] = useTransition();
  useEffect(() => () => {requestRef.current?.abort();},[]);
  useEffect(() => {
    let active=true;
    const url=file ? URL.createObjectURL(file) : "";
    queueMicrotask(() => {if(active) setSourceUrl(url);});
    return () => {active=false; if(url) URL.revokeObjectURL(url);};
  },[file]);
  const checked = checkRoster(rows?.map((r) => r.entry) ?? [],teams);
  const problem = rows ? reviewError(rows,teams,duplicatesReviewed) : null;
  const duplicates = checked.some((r) => r.duplicate);
  function changeRows(next: UploadRow[]) {
    setRows(next.map((r) => ({...r,reviewed:false})));
    setDuplicatesReviewed(false); setError("");
  }
  function choose(next: File | null) {
    requestRef.current?.abort(); requestRef.current=null; setExtracting(false);
    setSourceUrl(""); setFile(next); setRows(null); setDuplicatesReviewed(false); setError("");
  }
  async function extract() {
    if(!file) return;
    setRows(null); setDuplicatesReviewed(false); setError("");
    if(file.size > UPLOAD_LIMITS.bytes) {setError(u.errors.size); return;}
    const controller = new AbortController(); requestRef.current?.abort(); requestRef.current=controller;
    setExtracting(true);
    try {
      const response = await fetch(`/admin/tournaments/${tournamentId}/roster-file`,{method:"POST",body:file,signal:controller.signal,
        headers:{"Content-Type":"application/octet-stream","X-Roster-Filename":encodeURIComponent(file.name),"X-Roster-Revision":String(revision)}});
      const result = await response.json() as {rows?:UploadRow[];error?:string};
      if(!controller.signal.aborted) {
        if(response.ok && result.rows) setRows(result.rows);
        else setError(result.error ?? u.failed);
      }
    } catch { if(!controller.signal.aborted) setError(u.failed); }
    finally { if(requestRef.current === controller) {setExtracting(false);requestRef.current=null;} }
  }
  return <Section id="upload-roster" label={u.title}>
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">{u.templateHint}</p>
      <div className="flex flex-wrap gap-2">
        <a href={`/admin/tournaments/${tournamentId}/roster-template?format=xlsx`} download className={buttonClassName({variant:"outline",size:"sm"})}>{u.excel}</a>
        <a href={`/admin/tournaments/${tournamentId}/roster-template?format=csv`} download className={buttonClassName({variant:"outline",size:"sm"})}>{u.csv}</a>
      </div>
      <p className="text-xs text-muted">{u.limits}</p><p className="text-xs text-muted">{u.privacy}</p>
      <Input label={u.file} type="file" accept=".xlsx,.csv,.docx,.pdf" disabled={pending} onChange={(e) => choose(e.target.files?.[0] ?? null)} />
      {file && sourceUrl && <a href={sourceUrl} target="_blank" rel="noreferrer" download={file.name.toLowerCase().endsWith(".pdf") ? undefined : file.name} className="min-h-11 break-all py-2 text-sm underline">{u.original}: {file.name}</a>}
      <Button variant="outline" disabled={!file || pending || extracting} onClick={() => void extract()}>{extracting ? u.extracting : u.extract}</Button>
      {error && <Notice kind="error">{error}</Notice>}
      {(error === t.stale || error === t.locked) && <Button variant="outline" onClick={() => router.refresh()}>{t.reload}</Button>}
      {rows !== null && <section aria-label={u.preview} className="flex flex-col gap-4">
        <h3 className="font-display text-lg font-semibold">{u.preview}</h3>
        <p className="text-sm font-semibold" role="status">{u.summary(rows.length,rows.reduce((n,r) => n+r.entry.players.filter((p) => p.trim()).length,0))}</p>
        <p className="text-sm text-muted">{t.importHint}</p>
        {problem === "limit" && <Notice kind="error">{t.limit}</Notice>}
        {problem === "invalid" && <Notice kind="error">{t.importInvalid}</Notice>}
        {problem === "issues" && <Notice kind="warning">{u.reviewRequired}</Notice>}
        <fieldset disabled={pending || extracting} className="flex min-w-0 flex-col gap-4">
          {rows.map((row,i) => <div key={i} role="group" aria-label={t.row(i+1)} className="flex min-w-0 flex-col gap-3 border-b border-hairline pb-4">
            <h4 className="text-sm font-semibold">{t.row(i+1)} · {u.source(row.source) || u.manual}</h4>
            <Input label={t.teamName} value={row.entry.name} onChange={(e) => changeRows(rows.map((r,j) => j===i ? {...r,entry:{...r.entry,name:e.target.value}} : r))}
              error={checked[i].errors.includes("name") ? t.invalidName : undefined} />
            <label htmlFor={`${prefix}-players-${i}`} className="text-sm font-medium text-secondary">{t.players}</label>
            <textarea id={`${prefix}-players-${i}`} className={area} value={row.entry.players.join("\n")} aria-invalid={checked[i].errors.includes("players")}
              aria-describedby={`${prefix}-hint-${i}`} onChange={(e) => changeRows(rows.map((r,j) => j===i ? {...r,entry:{...r.entry,players:e.target.value.split(/\r?\n/)}} : r))} />
            <p id={`${prefix}-hint-${i}`} className="text-xs text-muted">{checked[i].errors.includes("players") ? t.invalidPlayers : t.playersHint}</p>
            <details><summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">{u.sourceText}</summary><pre className="whitespace-pre-wrap break-words text-sm text-muted">{row.original}</pre></details>
            {row.issues.length > 0 && <>
              <Notice kind="warning"><ul>{row.issues.map((issue) => <li key={issue}>{u.issue[issue]}</li>)}</ul></Notice>
              <label className="flex min-h-11 items-start gap-3 text-sm"><input type="checkbox" className="mt-1 size-5 shrink-0 accent-ink" checked={row.reviewed}
                onChange={(e) => setRows(rows.map((r,j) => j===i ? {...r,reviewed:e.target.checked} : r))} />{u.reviewed}</label>
            </>}
            {checked[i].duplicate && <Notice kind="warning">{t.duplicate}</Notice>}
            <Button variant="danger" size="sm" onClick={() => changeRows(rows.filter((_,j) => j!==i))}>{u.remove}</Button>
          </div>)}
          <Button variant="outline" disabled={rows.length >= UPLOAD_LIMITS.rows} onClick={() => changeRows([...rows,{entry:{name:"",players:[]},source:{},original:"",issues:[],reviewed:false}])}>{u.add}</Button>
          {duplicates && <label className="flex min-h-11 items-start gap-3 text-sm"><input type="checkbox" className="mt-1 size-5 shrink-0 accent-ink" checked={duplicatesReviewed} onChange={(e) => setDuplicatesReviewed(e.target.checked)} />{t.reviewed}</label>}
          <Button variant="primary" size="lg" disabled={!!problem} onClick={() => {
            start(async () => {
              try {
                const result=await importUploadedRosterAction(tournamentId,revision,rows,duplicatesReviewed);
                if(result.error) setError(result.error);
              } catch {setError(t.error);}
            });
          }}>{pending ? t.saving : u.save}</Button>
        </fieldset>
      </section>}
    </div>
  </Section>;
}
