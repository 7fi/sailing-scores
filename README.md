# Sailing Scores

A Nuxt 4 app for scoring college (ICSA) fleet-racing regattas. It's meant as a modern replacement for techscore.

Stack:
- Nuxt 4 with Vue 3
- Tailwind CSS v4 (no component library)
- MySQL 8 with raw SQL through `mysql2`
- Better Auth
- Vitest

## Getting started

```sh
cp .env.example .env      # set NUXT_BETTER_AUTH_SECRET to a long random string
npm install
npm run db:up             # MySQL 8.4 in Docker on :3306
npm run db:migrate        # apply server/db/migrations/*.sql
npm run db:seed           # fictional teams, sailors and three seasons of regattas
npm run dev               # http://localhost:3000
```

| Script | What it does |
|---|---|
| `npm test` | Unit tests: scoring engine, search query builder, format helpers |
| `npm run typecheck` | `nuxt typecheck` |
| `npm run db:reset` | Drops every table, re-migrates and re-seeds (local dev only) |

The seed is deterministic. It holds regattas every weekend, and season rosters built from class year (a sailor is on the roster for the four academic years before graduating). Regatta status depends on today's date (`NUXT_TIMEZONE`, default America/New_York): past regattas are final, and future ones are scheduled. If today falls inside a seeded season, the seed also creates one live regatta that started yesterday. Its divisions have sailed different numbers of races, so the PR 22(c) counting shows up in the UI.

## Pages

| Route | |
|---|---|
| `/` | This weekend's regattas (plus anything in progress) and next weekend's, one table per weekend. On Monday and Tuesday the first section is the weekend just sailed. The full schedule lives on the season page. |
| `/seasons`, `/[season]` | Season list; regattas in one season, under a header row for each Monday–Sunday week (`f25`, `s26`, …; anything else is a 404) |
| `/[season]/[regatta]` | Standings, with per-division points |
| `/[season]/[regatta]/full-scores` | Every race for every boat in one table (a line per division under each team), with codes, penalties and races not yet counted. `?division=A` shows one division ranked by division place. |
| `/[season]/[regatta]/sailors` | Record of participation: skipper and crew per boat, with the races they sailed |
| `/teams`, `/teams/[team]`, `/teams/[team]/roster` | Teams grouped by conference; one team's regattas (grouped by week), and its roster, for a season (`?season=`, default current) |
| `/profile/[sailor]` | A sailor's regattas, with division and overall placement |
| `/venue/[venue]` | Regattas at a venue |
| `/search?q=` | Regattas, teams, sailors and venues (MySQL FULLTEXT) |

Live regatta pages refresh every 60 seconds.

## Layout

```
shared/scoring/      Pure TypeScript scoring engine (no DB) and its tests
shared/types/api.ts  Response shapes shared by server and app
shared/utils/        slug and format helpers
server/db/
  migrations/        Numbered .sql files; migrate.ts records them in schema_migrations
  queries/           All SQL, one module per area; API handlers only call these
  recompute.ts       Loads a regatta, runs the engine, rewrites every derived column and table
  seed.ts            Fake data generator
server/api/          Thin Nitro handlers
server/utils/        mysql2 pool (query / withTransaction), Better Auth, param helpers
app/                 Pages, components and composables
```

### Data model notes
- **Teams vs entries.** A team is the organization (usually a school). An `entry` is that team's boats in one regatta. A team can have several entries, e.g. "Huskies" and "Huskies 2".
- **Rosters.** `roster_entries` records which sailors were on which team each season. `sailors.team_id` is only the current team, so past rosters stay correct after transfers and graduation.
- **Sailors and users.** Sailors are separate from login users. `sailors.user_id` is set once a user claims a sailor record, which keeps RP entry possible for sailors who never sign up.
- **Burgees.** Each team has one PNG burgee in the `burgees` table (one row per team, holding the image). It's served at `/burgees/{team-slug}`, with a plain grey pennant for teams that don't have one yet, and is shown next to the team name almost everywhere. The seed draws simple PNGs (`server/db/burgeePng.ts`); real teams will upload theirs.
- **Races** are stored per division. In combined scoring, one start is every division's race with the same number.
- **Finishes** have one row per boat per race:
  - Inputs: `place`, `code`, `assigned_points`.
  - Derived: `points` and `explanation`.
- **Derived tables.** These are written only by `recomputeRegatta`, inside the same transaction as the change that triggered it:
  - `entry_results` (overall placement)
  - `entry_division_results` (placement per division)
  - `races.counted`
  - `regattas.entry_count` and `regattas.races_counted`
- **Placements.** Lists and profiles read the two results tables. Only the full-scores page reads `finishes`.

### Scoring rules implemented (ICSA Procedural Rules, 8/7/26)
- **PR 22(a)–(b):** low point, so points equal place. A division score is the sum of its race scores. There are no throwouts.
- **Non-finishes:** DNC, DNS, DNF, RET, OCS, BFD, UFD, DSQ, DNE and RAF score fleet size + 1.
  - Standard scoring: fleet size is the number of entries.
  - Combined scoring (PR 21(a)(iii)): fleet size is entries × divisions.
- **Missing boats:** a boat with no finish in a scored race is written back as an explicit DNC.
- **PR 22(c):** the regatta score counts only races every division has completed. Each division counts its first *k* scored races. Extra races are still scored and shown greyed out.
- **PR 23(c)(i):** BKD, RDG and BYE score the boat's average over its other races in the division, rounded with .5 going up. The result is never worse than the actual finish. `assigned_points` overrides the average.
- **PR 33(a):** team penalties (MRP, PFD, LOP, …) add points to one division, 20 by default.
- **PR 22(d) tiebreaks:**
  1. The number of times each team scored better than another tied team.
  2. Race scores sorted best to worst, compared at the first difference.
  3. Score in the last race all the tied teams have a score in.
  4. If they're still tied, the tie stands and the teams share the rank.

  For example, a three-way tie for 3rd that is never broken ranks 3, 3, 3, and the next team is 6th. Each note is stored in `tiebreak_note`.

Interpretations the rule text leaves open:
- After a partial break, the teams still tied move on to the next criterion. They don't restart at step 1.
- For regatta-level ties, races are ordered by number and then division, so the last race is the highest-numbered race in the last division.
- An average leaves out the boat's other averaged scores.
- The PR 22(c)(i) multi-day exception, which allows up to two extra races in a division, is not implemented yet.

## Not built yet (milestone 2)
- Sign-in UI
- Regatta creation
- Finish entry, which calls `recomputeRegatta` inside `withTransaction`
- RP editor, limited to managers of the entry's team and checked against `boat_classes.crew_count`
- Penalty entry
- Sailor claims
- Locking a regatta once it's final

Better Auth is already mounted at `/api/auth/**`, with email and password sign-in, on the same MySQL pool.
