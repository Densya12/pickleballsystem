"use client";

import { useId } from "react";
import { FileIcon } from "./icons";

export function FileField({ label, choose, replace, file, detail, hint, showHint = true, accept, onChange }: {
  label: string;
  choose: string;
  replace: string;
  file: File | null;
  detail?: string;
  hint: string;
  showHint?: boolean;
  accept: string;
  onChange: (file: File) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <input
        id={id}
        type="file"
        accept={accept}
        aria-label={label}
        aria-describedby={`${id}-hint`}
        className="peer sr-only"
        onChange={(event) => {
          const next = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (next) onChange(next);
        }}
      />
      <label htmlFor={id} className="flex min-h-14 cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 rounded-group bg-surface px-4 py-3 peer-focus-visible:outline-3 peer-focus-visible:outline-focus">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-icon bg-chip text-ink">
          <FileIcon className="size-4" />
        </span>
        <span className="min-w-0 flex-[1_1_8rem] [overflow-wrap:anywhere]">
          <span className="block font-medium">{file?.name ?? label}</span>
          {detail && <span className="block text-footnote text-secondary">{detail}</span>}
        </span>
        <span className="ml-auto inline-flex min-h-11 items-center text-subhead font-semibold text-tint">{file ? replace : choose}</span>
      </label>
      <p id={`${id}-hint`} className={showHint ? "text-footnote text-muted" : "sr-only"}>{hint}</p>
    </div>
  );
}
