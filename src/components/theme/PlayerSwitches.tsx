import { LanguageSwitch } from "@/components/i18n/LanguageSwitch";
import { ThemeToggle } from "./ThemeToggle";

/** Top right of player pages: the theme switch next to EN | TL (D20, D34). */
export function PlayerSwitches({ onHero = false }: { onHero?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <ThemeToggle onHero={onHero} />
      <LanguageSwitch onHero={onHero} />
    </div>
  );
}
