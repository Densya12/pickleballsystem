import type { ReactNode } from "react";

/** The content header shared by Home's session sections (D48). */
export function HomeSection({ id, title, action, children }: {
  id: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`}>
      <div className="mb-2 flex items-center justify-between gap-2 px-1">
        <h2 id={`${id}-title`} className="min-w-0 text-title3 [overflow-wrap:anywhere]">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}
