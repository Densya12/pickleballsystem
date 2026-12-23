"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { BottomSheet } from "./BottomSheet";
import { ListGroup } from "./List";

export type MenuAction = {
  key: string;
  label: string;
  href?: string;
  onSelect?: () => void;
  destructive?: boolean;
  disabled?: boolean;
};

/** Phone action sheet / compact desktop dialog. Navigation/actions retain their normal link/button roles. */
export function ActionMenu({ open, onClose, title, subtitle, details, actions }: {
  open: boolean; onClose: () => void; title: ReactNode; subtitle?: ReactNode; details?: ReactNode; actions: readonly MenuAction[];
}) {
  return <BottomSheet open={open} onClose={onClose} title={title} subtitle={subtitle} className="lg:max-w-[360px]">
    {details}
    <ListGroup>{actions.map((action) => {
      const content = <span className={action.destructive ? "text-danger" : "text-ink"}>{action.label}</span>;
      const select = () => { onClose(); action.onSelect?.(); };
      const style = "flex min-h-13 w-full items-center px-4 py-3 text-left [overflow-wrap:anywhere] hover:bg-info focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-focus disabled:opacity-50";
      return <li key={action.key}>{action.href && !action.disabled
        ? <Link className={style} href={action.href} onClick={select}>{content}</Link>
        : <button className={style} type="button" onClick={select} disabled={action.disabled}>{content}</button>}</li>;
    })}</ListGroup>
  </BottomSheet>;
}
