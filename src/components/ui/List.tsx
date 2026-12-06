import Link from "next/link";
import type { ComponentProps, CSSProperties, HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { ChevronRightIcon } from "./icons";

/**
 * An inset grouped list (v22, D48): surface, radius 22. Rows are separated by a line that starts
 * at the row's text (16 px in, or after the icon square), never under the icon.
 */
export function ListGroup({ className, ...props }: HTMLAttributes<HTMLUListElement>) {
  return (
    <ul
      className={cn(
        "overflow-hidden rounded-group bg-surface",
        "[&>li]:relative [&>li+li]:before:pointer-events-none [&>li+li]:before:absolute [&>li+li]:before:top-0 [&>li+li]:before:right-0",
        "[&>li+li]:before:left-[var(--separator-inset,1rem)] [&>li+li]:before:border-t [&>li+li]:before:border-separator [&>li+li]:before:content-['']",
        className,
      )}
      {...props}
    />
  );
}

/** 52 px rows (60 with a subtitle): one line of Body 17 plus 10 px padding, or two lines. */
const row = "flex min-h-13 w-full items-center gap-3 px-4 py-2.5 text-left";
const interactive =
  "hover:bg-info focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus";

/** The separator of a row with an icon square starts at its text: 16 + 30 + 12 px. */
const ICON_INSET = { "--separator-inset": "3.625rem" } as CSSProperties;

export type IconTone = "neutral" | "ink" | "lime" | "danger";
const ICON_TONES: Record<IconTone, string> = {
  neutral: "bg-chip text-secondary",
  ink: "bg-primary text-on-primary",
  lime: "bg-accent text-on-accent",
  danger: "bg-danger-soft text-danger",
};

type RowContent = {
  children: ReactNode;
  /** A 30×30 icon square (radius 8) before the text, Settings-app style. The icon is decorative. */
  icon?: ReactNode;
  iconTone?: IconTone;
  /** A trailing value in muted Body ("Pasig Pickleball", "6 of 6"). */
  value?: ReactNode;
  /** Right side: a chip, a status or a button. */
  trailing?: ReactNode;
  chevron?: boolean;
};

function Inner({ children, icon, iconTone = "neutral", value, trailing, chevron }: RowContent) {
  return (
    <>
      {icon && (
        <span aria-hidden="true" className={cn("flex size-[30px] shrink-0 items-center justify-center rounded-icon [&_svg]:size-[18px]", ICON_TONES[iconTone])}>
          {icon}
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col">{children}</span>
      {value !== undefined && value !== null && <span className="max-w-[45%] shrink-0 text-right text-muted [overflow-wrap:anywhere]">{value}</span>}
      {trailing}
      {chevron && <ChevronRightIcon className="size-4 shrink-0 text-chevron" />}
    </>
  );
}

/** A list row: static, a link (href) or a button (onClick). */
export function ListRow({
  href,
  onClick,
  className,
  style,
  children,
  icon,
  iconTone,
  value,
  trailing,
  chevron,
  ...rest
}: RowContent & {
  href?: ComponentProps<typeof Link>["href"];
  onClick?: () => void;
  className?: string;
} & Omit<HTMLAttributes<HTMLLIElement>, "onClick" | "children">) {
  const content = { icon, iconTone, value, trailing };
  return (
    <li className={className} style={icon ? { ...ICON_INSET, ...style } : style} {...rest}>
      {href !== undefined ? (
        <Link href={href} className={cn(row, interactive)}>
          <Inner {...content} chevron={chevron ?? true}>
            {children}
          </Inner>
        </Link>
      ) : onClick ? (
        <button type="button" onClick={onClick} className={cn(row, interactive)}>
          <Inner {...content} chevron={chevron}>
            {children}
          </Inner>
        </button>
      ) : (
        <div className={row}>
          <Inner {...content} chevron={chevron}>
            {children}
          </Inner>
        </div>
      )}
    </li>
  );
}

/** A row's title (Body 17) and optional subtitle (Subhead 15). */
export function RowText({ title, detail, detailTone = "muted" }: { title: ReactNode; detail?: ReactNode; detailTone?: "muted" | "warn" | "success" }) {
  return (
    <>
      <span className="text-body [overflow-wrap:anywhere]">{title}</span>
      {detail && (
        <span
          className={cn(
            "text-subhead",
            detailTone === "warn" ? "text-warn" : detailTone === "success" ? "text-success" : "text-muted",
          )}
        >
          {detail}
        </span>
      )}
    </>
  );
}

/** A settings-style header above a group: Footnote 13, uppercase, muted ("UPCOMING", "UNPAID"). */
export function SectionLabel({ id, children, className }: { id?: string; children: ReactNode; className?: string }) {
  return (
    <h2 id={id} className={cn("section-label mx-4 mb-1.5", className)}>
      {children}
    </h2>
  );
}

/**
 * A labelled section: header, its content and an optional footer (Footnote 13, muted) that
 * explains the group. `id` is on the section, so "#id" links land on it (T7-03).
 */
export function Section({
  id,
  label,
  footer,
  children,
  className,
}: {
  id: string;
  label: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-label`} className={cn("flex flex-col scroll-mt-4", className)}>
      <SectionLabel id={`${id}-label`}>{label}</SectionLabel>
      {children}
      {footer && <p className="mx-4 mt-1.5 text-footnote text-muted">{footer}</p>}
    </section>
  );
}

/** Empty state: what's missing and the next step. */
export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="rounded-group bg-surface px-4 py-4 text-muted">{children}</p>;
}
