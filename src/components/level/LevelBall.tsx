import { BallShapes } from "@/components/brand/Ball";
import { cn } from "@/lib/cn";

/**
 * The level icon (D25): the brand's lime pickleball when filled, an outline
 * ball when not. Decorative: the level is always given as text too.
 */
export function LevelBall({ filled, className }: { filled: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" className={cn("shrink-0", className)}>
      {filled ? (
        <BallShapes edge />
      ) : (
        // Outline: the form-field border (border-field, >= 3:1 on the surface and the page in both themes).
        <circle cx="12" cy="12" r="10.4" fill="none" style={{ stroke: "var(--border-color-field)" }} strokeWidth="1.6" />
      )}
    </svg>
  );
}
