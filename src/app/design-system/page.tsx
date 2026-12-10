import { ChromeDemo } from "@/components/ui/ChromeDemo";
import { BuiltDemo } from "./BuiltDemo";
import type { Metadata } from "next";
import { MiniCourt } from "@/components/court/MiniCourt";
import {
  BackLink,
  Button,
  Card,
  EmptyState,
  IconButton,
  Input,
  ListGroup,
  ListRow,
  Notice,
  PageShell,
  RadioGroup,
  RowText,
  Section,
  StatusChip,
  Stepper,
  Toggle,
} from "@/components/ui";
import {
  Skeleton,
  SkeletonCard,
  SkeletonCircle,
  SkeletonCourt,
  SkeletonField,
  SkeletonLine,
  SkeletonRegion,
} from "@/components/ui";
import { BellIcon, GearIcon, PlusIcon, QrIcon, UsersIcon } from "@/components/ui/icons";
import { BrandMark } from "@/components/brand/BrandMark";
import { Wordmark } from "@/components/brand/Wordmark";

export const metadata: Metadata = {
  title: "Design System",
};

/** The v22 type roles (D48), largest first: class, size / line height, what it is for. */
const TYPE_ROLES = [
  ["text-large-title", "34 / 41 bold", "Page title"],
  ["text-title1", "28 / 34 bold", "Stat values"],
  ["text-title2", "22 / 28 bold", "Hero and card titles"],
  ["text-title3", "20 / 25 semibold", "Content sections"],
  ["text-headline", "17 / 22 semibold", "Emphasised rows, buttons"],
  ["text-body", "17 / 22", "Rows, fields, main text"],
  ["text-subhead", "15 / 20", "Row subtitles, status, segmented"],
  ["text-footnote", "13 / 18", "Meta lines, section headers"],
] as const;

/** Display sizes: big tabular numbers only. */
const DISPLAY_ROLES = [
  ["text-display-score", "11", "34 bold · court-card and board scores"],
  ["text-display-court", "3", "64 · the court on You're up"],
  ["text-display-number", "12", "88 · place in line"],
  ["text-display-scorer", "7", "128 bold · the scorer's two buttons"],
] as const;

/** Developer reference for the v22 "Apple feel" foundations (D48) on the v5 colours (D19, D34). Not linked from the app. */
export default function DesignSystemPage() {
  return (
    <PageShell
      top={<BackLink href="/" label="Home" />}
      eyebrow="Ink & Lime · v22"
      title="Design System"
      footer={<Button fullWidth>Main button</Button>}
    >
      <div className="flex flex-col gap-6">
        <Section id="brand" label="Brand">
          {/* D21: the mark and the wordmark at 20, 30 and 40 px, on light and on ink. */}
          <Card className="flex flex-col gap-4">
            <div className="flex items-end gap-3">
              <BrandMark size={96} label="Pilaball" />
              <BrandMark size={32} />
              <BrandMark size={20} />
            </div>
            <div className="flex flex-wrap items-end gap-4" data-testid="wordmarks-light">
              <Wordmark size={20} />
              <Wordmark size={30} />
              <Wordmark size={40} />
            </div>
            <div className="flex flex-wrap items-end gap-4 rounded-control bg-hero p-4" data-testid="wordmarks-dark">
              <Wordmark tone="dark" size={20} />
              <Wordmark tone="dark" size={30} />
              <Wordmark tone="dark" size={40} />
            </div>
          </Card>
        </Section>

        <Section id="type" label="Type scale" footer="Caption 11 (capped at 15 px) is for tab bar labels only: see the tab bars under Navigation. Display sizes are for big tabular numbers.">
          <ListGroup>
            {TYPE_ROLES.map(([role, size, use]) => (
              <li key={role} className="flex flex-col gap-0.5 px-4 py-3">
                <span className={role}>{use}</span>
                <span className="text-footnote text-muted">
                  {role} · {size}
                </span>
              </li>
            ))}
            {DISPLAY_ROLES.map(([role, number, use]) => (
              <li key={role} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-4 py-3 tabular-nums">
                <span className={role}>{number}</span>
                <span className="text-footnote text-muted">
                  {role} · {use}
                </span>
              </li>
            ))}
          </ListGroup>
        </Section>

        <ChromeDemo />

        <BuiltDemo />

        <Section id="buttons" label="Buttons" footer="Every button is a capsule. The main button and md buttons may wrap; compact capsules keep one line.">
          <Card className="flex flex-wrap items-center gap-2">
            <Button size="pill">Ink pill</Button>
            <Button variant="lime" size="pill">
              Done
            </Button>
            <Button variant="lime" size="sm">
              Received
            </Button>
            <Button variant="outline" size="sm">
              Cash
            </Button>
            <Button variant="secondary" size="md">
              <PlusIcon className="size-4" />
              New session
            </Button>
            <Button variant="danger" size="md">
              Leave queue
            </Button>
            <IconButton label="Show QR" look="outline">
              <QrIcon className="size-[18px]" />
            </IconButton>
            <IconButton label="Remind" look="outline" size="sm">
              <BellIcon className="size-4" />
            </IconButton>
          </Card>
          <div className="mt-3 grid max-w-[360px] grid-cols-2 gap-2" data-testid="wrapping-buttons">
            <Button variant="secondary" size="md">
              Choose another match
            </Button>
            <Button variant="lime" size="md">
              Send the final result
            </Button>
          </div>
        </Section>

        <Section id="status" label="Status" footer="A word every time; the colour only helps. Chips for open play, a dot and a word for lists and court cards.">
          <Card className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              {(["unpaid", "resting", "notReady", "toCheck", "paid", "playing", "live", "draft", "ended"] as const).map((kind) => (
                <StatusChip key={kind} kind={kind} />
              ))}
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-2" data-testid="status-dots">
              {(["live", "ready", "finished", "free", "playing", "called", "draft"] as const).map((kind) => (
                <StatusChip key={kind} kind={kind} look="dot" />
              ))}
            </div>
          </Card>
        </Section>

        <Section id="notices" label="Notices">
          <div className="flex flex-col gap-2">
            <Notice kind="success">Saved.</Notice>
            <Notice kind="warning">Offline — will save when signal returns</Notice>
            <Notice kind="error">Something went wrong. Try again.</Notice>
            <Notice kind="info">This is a draft.</Notice>
          </div>
        </Section>

        <Section id="lists" label="Grouped list" footer="Rows are 52 px, 60 with a subtitle. The separator starts at the text, not under the icon.">
          <ListGroup>
            <ListRow href="/design-system">
              <RowText title="Club details" detail="Pasig Pickleball" />
            </ListRow>
            <ListRow trailing={<StatusChip kind="unpaid" />}>
              <RowText title="Mika Torres" detail="Must pay before being called" detailTone="warn" />
            </ListRow>
            <ListRow trailing={<StatusChip kind="live" look="dot" />}>
              <RowText title="Kapatid Cup 2026" detail="Dec 12 · 6 courts" />
            </ListRow>
          </ListGroup>
          <ListGroup className="mt-4" data-testid="icon-list">
            <ListRow href="/design-system" icon={<UsersIcon />} value="32">
              Teams
            </ListRow>
            <ListRow href="/design-system" icon={<GearIcon />} iconTone="ink" value="6 of 6">
              Scorers
            </ListRow>
          </ListGroup>
          <div className="mt-4">
            <EmptyState>Nothing scheduled. Tap New session to plan one.</EmptyState>
          </div>
        </Section>

        <Section id="forms" label="Forms">
          <Card className="flex flex-col gap-4">
            <Input label="Name" placeholder="e.g. Tito Boy" />
            <Input label="City" labelNote="(optional)" error="Up to 60 characters." />
            <RadioGroup legend="Level" name="level" look="chips" defaultValue="intermediate" options={[
              { value: "beginner", label: "Beginner" },
              { value: "intermediate", label: "Intermediate" },
              { value: "advanced", label: "Advanced" },
            ]} />
            <RadioGroup legend="Payment method" name="method" look="segmented" defaultValue="transfer" options={[
              { value: "transfer", label: "Transfer" },
              { value: "cash", label: "Cash" },
            ]} />
            <RadioGroup legend="After each game" name="rotation" defaultValue="all_off" options={[
              { value: "all_off", label: "All off", description: "All four go to the back of the queue" },
              { value: "winners_stay", label: "Winners stay", description: "Up to 2 games in a row" },
            ]} />
            <Stepper label="Courts" name="courts" min={1} max={8} defaultValue={3} decrementLabel="Fewer courts" incrementLabel="More courts" />
            <Toggle label="Pay before queueing" description="Unpaid players are skipped" defaultChecked />
          </Card>
        </Section>

        <Section id="court" label="Mini court">
          <Card className="flex flex-col gap-2">
            <MiniCourt format="doubles" players={[
              { id: "1", name: "Dino Reyes" },
              { id: "2", name: "Carlo Mendoza" },
              { id: "3", name: "Bong Santos" },
              { id: "4", name: "Fe Castillo", notReady: true },
            ]} />
            <MiniCourt format="singles" players={[{ id: "5", name: "Hector Cruz", highlight: true }, { id: "6", name: "Ivy Bautista" }]} />
          </Card>
        </Section>

        <Section id="skeleton" label="Skeleton (loading)">
          <SkeletonRegion className="flex flex-col gap-3">
            <div className="flex items-center gap-3 px-1">
              <SkeletonCircle size={26} />
              <span className="flex-1">
                <SkeletonLine width="55%" />
                <SkeletonLine size="footnote" width="35%" />
              </span>
              <Skeleton width={86} height={40} rounded="full" />
            </div>
            <SkeletonCard padding="p-3.5" className="flex flex-col gap-2.5">
              <div className="flex items-baseline justify-between">
                <SkeletonLine size="headline" width={68} />
                <SkeletonLine size="footnote" width={96} />
              </div>
              <SkeletonCourt />
            </SkeletonCard>
            <SkeletonCard>
              <SkeletonField />
            </SkeletonCard>
          </SkeletonRegion>
        </Section>
      </div>
    </PageShell>
  );
}
