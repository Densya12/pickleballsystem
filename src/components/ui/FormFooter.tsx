import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Notice } from "./Notice";

/**
 * T7 pattern C: a long form's Save, kept at the bottom of the screen while the
 * form scrolls (the same look as PageShell's footer). A network, conflict or
 * "fields need fixing" message sits right above Save, where the eyes are,
 * not at the top of the page. Put it last inside the <form>.
 */
export function FormFooter({ error, children, className }: { error?: string | null; children: ReactNode; className?: string }) {
  return (
    <div
      data-form-footer=""
      className={cn(
        "sticky bottom-0 z-10 -mx-4 mt-2 flex flex-col gap-3 bg-page/95 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur-sm lg:-mx-8 lg:px-8 print:hidden",
        className,
      )}
    >
      {error && (
        <Notice kind="error" data-form-error>
          {error}
        </Notice>
      )}
      {children}
    </div>
  );
}
