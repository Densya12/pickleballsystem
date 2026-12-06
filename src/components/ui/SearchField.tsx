"use client";

import { useId, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/cn";
import { SearchIcon } from "./icons";

export type SearchFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "size" | "type"> & { label: string };

/** Capsule search field; its visible placeholder and screen-reader label share the same wording. */
export function SearchField({ label, id, className, placeholder, ...props }: SearchFieldProps) {
  const generated = useId();
  const inputId = id ?? generated;
  return <div className={cn("relative min-w-0", className)}>
    <label htmlFor={inputId} className="sr-only">{label}</label>
    <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-secondary" />
    <input {...props} id={inputId} type="search" placeholder={placeholder ?? label}
      className="min-h-11 w-full rounded-full border border-field bg-surface py-2 pr-4 pl-11 text-body text-ink placeholder:text-placeholder focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-focus disabled:opacity-50" />
  </div>;
}
