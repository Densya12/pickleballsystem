import { CalendarIcon, GearIcon, GridIcon, HomeIcon, ListIcon, MonitorIcon, ShuffleIcon, UsersGroupIcon, UsersIcon } from "@/components/ui/icons";

const icons = {
  overview: HomeIcon,
  courts: GridIcon,
  arrivals: UsersIcon,
  standings: ListIcon,
  setup: GearIcon,
  teams: UsersGroupIcon,
  draw: ShuffleIcon,
  board: MonitorIcon,
  details: CalendarIcon,
};

/** The same destination keeps its icon in the event bar, sidebar and overview. */
export function EventIcon({ destination }: { destination: keyof typeof icons }) {
  const Icon = icons[destination];
  return <Icon />;
}
