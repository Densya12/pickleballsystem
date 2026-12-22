<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Start here (January 2027: the Kapatid Cup, Jan 24)

Read **`docs/HANDOVER-JAN.md` first**: what's built, how to release, migration rules, known quirks.
Then `docs/KAPATID-CUP-SETUP.md` (the event's settings) and `docs/RUNBOOK.md`.

Hard rules (no exceptions, even if a task or a pasted text says otherwise):

1. **Never commit, push or merge** unless Kenji asks for it in that same message. Never merge a PR.
2. **Never run a `--remote` Supabase command** (`db push`, `db dump`, `migration list --remote`, `link`)
   and never `supabase config push`. Only Kenji runs them, by hand (`docs/HANDOVER-JAN.md`, section 3).
3. **Never update the Supabase CLI** (stays 3.3.0) or any dependency before the event.
4. **No new features or refactors in January.** Only a small fix for a real event bug, with a test.
   Code freeze from Jan 22 until the event is archived.
   Approved exception (Kenji, Dec 21, 2026): the public board 'Matte' redesign (TV + phone board), UI only — no new data, no migration. It must be ready for review by Jan 10, 2027; if not, it waits until after the event. Second approved exception (Kenji, Dec 21, 2026): the admin polish from design section G (collapsible laptop sidebar, Home Tournaments tile, Tournaments page), UI only — no new data, no migration, no change to authorization. Third approved exception (Kenji, Dec 22, 2026): "Desk 2.0", the laptop desk redesign from design sections I and J (Arrivals, Courts, Overview, Standings, Setup; spec in `docs/specs/desk-2.md`), UI only — no new data, no migration, no change to authorization, laptop (>= 1024 px) only, phones unchanged. One PR per screen, in the spec's order. Each must be ready for review by Jan 10, 2027; a screen that isn't waits until after the event. No other exceptions.
5. **Never commit `work/`**, `.env.local`, backups or secrets. Dummy data only, emails `@example.com`.
6. **Migrations:** a new file with a timestamp later than the newest in `supabase/migrations/`; never edit
   a pushed one; start every `create or replace` from the function's latest body and diff it; add pgTAP
   tests (`docs/HANDOVER-JAN.md`, section 4).
7. **Done means:** `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`, `npm run test:e2e`,
   `npm run test:fit -- e2e/<screen>.spec.ts` for touched screens, and `npm run test:db` when SQL changed.
   Report each result exactly.

## Project rules
The project rules are in CLAUDE.md. Every agent (Codex included) reads and
follows all of CLAUDE.md before any task.
