# CrowsNest

A Nuxt 4 app for college (ICSA) sailing results: it scores fleet racing and team racing regattas, and shows techscore's. It's meant as a modern replacement for techscore.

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
npm run db:import         # real techscore results from ../sailing-rating-calculation (or db:seed for fake data)
npm run db:sync           # bring the current season up to date with techscore (optional)
npm run dev               # http://localhost:3000
```

| Script | What it does |
|---|---|
| `npm test` | Unit tests: fleet and team racing scoring, finish and RP validation, search query builder, sync page parsers, reading and matching the schedule, format and wind helpers, sailors' stats, head to head records, expected finishes, seats in cars, attendance counts, what notifications are due and what they and emails say |
| `npm run typecheck` | `nuxt typecheck` |
| `npm run db:import` | Replaces all regatta data with real techscore results (see Importing real results) |
| `npm run db:sync` | Brings regattas up to date with techscore, changing only what changed (see Keeping up with techscore), and every 6 hours reads the season's schedule (see The season's schedule) |
| `npm run db:reset` | Drops every table, re-migrates and re-seeds (local dev only) |
| `npm run db:sync -- --rotations` | Fetches techscore's sail rotations for regattas already stored that have none. Run it after an import. |
| `npm run db:wind` | Fetches the wind of past regattas' days for sailors' stats (see Sailors' stats). Run it once, and after an import; the sync does new regattas. |
| `npm run db:merge` | Merges the sailors listed in `server/db/knownDuplicates.ts`, or two you name (see Merging sailors) |
| `npm run db:user` | Grants site admin or team manager to an existing account (see Accounts) |
| `npm run rankings` | Works out the rankings from the results and saves them (see Rankings). Needs Python. |
| `npm run expected-finish:check` | How well expected finishes would have done at past regattas, in about 5 seconds (see Expected finishes). Only reads. |

The db scripts connect using `DATABASE_URL` if it's set, otherwise the `NUXT_DB_*` variables. Each one prints the database it connected to before doing anything. To seed a hosted database, e.g. Railway's, pass its public URL for that one command:

```sh
DATABASE_URL='mysql://root:PASSWORD@HOST.proxy.rlwy.net:PORT/railway' npm run db:migrate
DATABASE_URL='mysql://root:PASSWORD@HOST.proxy.rlwy.net:PORT/railway' npm run db:seed
```

The seed and the import both empty every table except the auth tables and `site_admins`, so never run either against a database whose data you want to keep.

The seed is deterministic. Venues are 14 real sailing waters (e.g. Charles River Basin, Newport Harbor, Severn River, Lake Mendota), each with coordinates. Each conference's regattas are held at venues in its own region. The seed holds regattas every weekend, and season rosters built from class year (a sailor is on the roster for the four academic years before graduating). Regatta status depends on today's date (`NUXT_TIMEZONE`, default America/New_York): past regattas are final, and future ones are scheduled. If today falls inside a seeded season, the seed also creates one live regatta that started yesterday. Its divisions have sailed different numbers of races, so the PR 22(c) counting shows up in the UI.

## Importing real results

`npm run db:import` loads every fleet-racing regatta that the rating project (`../sailing-rating-calculation`) has scraped from techscore. Pass a folder to read from somewhere else. Team racing isn't in that data and comes from `npm run db:sync` instead (see Team racing). `--dry-run` builds and scores everything in memory without writing, and `--no-burgees` skips the burgee download. Once `npm run db:sync` has run against a database, the import refuses to run there unless you pass `--force`, because it would delete every claim, follow, team manager, scorer and team hub. It needs these files from that folder:

| File | Gives |
|---|---|
| `resultsfr.parquet` | Which regattas to import |
| `pages/{season}/{regatta}-full-scores.html` | The cached techscore full-scores page. Each one has the regatta's details, every boat's score in every race, codes with their points, and team penalties. |
| `racesfr.parquet` | The record of participation: one row per sailor per race |
| `sailor_data2.parquet` | Sailor names, graduation years and genders |
| `whr_sailors.parquet` | Each team's conference (optional) |

The import takes about 75 seconds and needs about 8 GB of heap (the script sets it). It truncates the core tables, inserts in batches and rescores every regatta with `recomputeRegatta`. Code lives in `server/db/import/`:
- `build.ts`: one regatta's entries, races, finishes, penalties and RP, shared with the sync
- `fullScores.ts`: full-scores page parser
- `sailorsPage.ts`: sailors (RP) page parser, used by the sync
- `names.ts`: names and slugs
- `venueLocations.ts`: venue coordinates
- `burgees.ts`: school codes and the burgee download

How the source maps onto this schema:
- **Sailors** get a slug from their techscore link, or from their name when there isn't one. Their original key is kept in `sailors.source_key`. A sailor's team is the last team they sailed for, and rosters come from the RP. Someone new to techscore who a manager had already put on that team's roster (same name, class year at most one apart) isn't added again: the manager's record gets the techscore key.
- **Teams** are keyed by techscore school link. A team's conference comes from `whr_sailors`. If it isn't there, the team gets the conference its opponents most often come from.
- **Venues** stay separate from the teams that host there. Each techscore venue name maps to a best-guess body of water, town and coordinates in `venueLocations.ts`. Site admins can correct a venue's position from its page ("Edit location"). Re-running the import resets those corrections, so copy any lasting fixes into `venueLocations.ts`.
- **Regatta types** add techscore's Fundamental, Regional, Cross Regional, Showcase and Scrimmage.
- **Team penalties** come from the page: 20 points per division by default, e.g. for missing pinnies or late RP.
- **Burgees** are downloaded from techscore, at `scores.collegesailing.org/inc/img/schools/{CODE}.png` (180×120, or the 60×40 `-40.png` if that's all there is). A team's school code comes from the burgee images on its full-scores pages, and failing that from the name-to-code list in `burgees.ts`. Codes are case-sensitive. 196 of the 257 teams get one; the rest, mostly schools that no longer race, keep the placeholder.
- **Codes** keep the points the page shows when they're not fleet + 1, e.g. techscore's average or assigned points on a penalty code.

Every imported regatta is scored by this app's engine and checked against the page. 98.5% of regattas match techscore exactly, and 99.9% of entries get the same place and total. The rest are mostly ties that techscore broke alphabetically.

Some older techscore regattas count every race a division sailed instead of applying PR 22(c). Where divisions sailed different numbers of races and counting every race matches the page better, the import sets `regattas.count_all_races`. That flag applies to 56 regattas.

## Keeping up with techscore

`npm run db:sync` brings the database up to date with techscore. It reads techscore directly (it doesn't need the rating project) and changes only regattas that changed. It's built to run every few minutes on a server (see Running it on a server).

Each run:
1. Reads the current season's page on techscore (`/f26/`), plus the previous season's during the first month of a new one, and techscore's home page for its upcoming schedule.
2. Picks the regattas worth a look, fleet and team racing, with or without divisions, and singlehanded:
   - ones it hasn't stored yet
   - ones whose status on the season page changed
   - ones that started between 3 days ago and tomorrow, or on the upcoming schedule that start by tomorrow (their rotation goes up just before racing)
   - once an hour, the last 14 days'
   - every 6 hours, later upcoming ones
3. Fetches each one's full-scores, sailors and rotations pages with the ETags saved last time. Techscore is a static site, so an unchanged page costs one 304. A run with nothing to do makes 2 requests.
4. For a regatta that changed, rewrites its entries, races, finishes, team penalties and RP in one transaction, rescores it with `recomputeRegatta`, and saves the new ETags in the same transaction. Entries and races keep their ids when they're still on techscore. A regatta without scores yet is stored with its details as scheduled, so it shows on the home page. Once its rotation is posted, the teams listed there become its entries.
5. Stores the wind of regattas that finished in the last two weeks, if it isn't yet (see Sailors' stats). If Open-Meteo doesn't answer, the run says so, goes on, and the next one tries again.

| Option | |
|---|---|
| `--dry-run` | Fetch and score, write nothing |
| `--season f25` | Check these seasons instead of the current one (repeatable) |
| `--all` | Check every regatta in the seasons, not just recent ones (unchanged pages still cost a 304) |
| `--team-racing` | Only look at team racing regattas, for example to add them to past seasons stored without them |
| `--one-division` | Only look at singlehanded and one-division regattas, likewise |
| `--regatta f26/oberg` | Fetch and store these regattas in full, ignoring saved ETags (repeatable) |
| `--rotations` | Only fetch rotations, for every stored regatta that isn't final or has none (every season, or the ones given with `--season`). It can be stopped and run again. |
| `--schedule` | Only read the season's schedule, now (see The season's schedule). With `--dry-run` it says what it would do. |
| `--force` | Believe a schedule sheet that has lost most of its events |

What it changes and what it leaves:
- **Regattas** are matched by `regattas.source_key` (`f26/oberg`). The first sync adopts regattas from an earlier import by season and slug. Regattas created on this site have no source key, and the sync never touches them. A synced regatta's results come from techscore, so it can't be edited here (`lockOpenRegatta` refuses): the next change on techscore would overwrite it. The exception is its rotation, which the sync leaves alone once someone has saved one.
- **Status.** A regatta techscore marks Official or Final is final. Techscore never marks some regattas finished, so one still "In progress" a day after its last day is treated as final.
- **Teams** are matched by `teams.source_key`, the techscore school link. A new team gets the conference its opponents most often sail in, and its burgee is downloaded. Existing teams aren't changed.
- **Sailors** are matched by `sailors.source_key`, as in the import. One merged into another is found in `sailor_merges`, and their results go to the sailor kept. New sailors are added from the sailors page. A sailor's team becomes the one they sailed for most recently.
- **Venues and boat classes** are matched by name. New ones are added, with positions from `venueLocations.ts`. Existing venues keep any position corrected here.
- **Rotations.** The rotation posted on techscore is stored race by race as it appears there, and again when it changes. A rotation someone saved here is used instead of it. Rows are matched to entries by team and boat name; a run says how many it couldn't match. Regattas without a posted rotation have none here either.
- **Notice boards.** The title, description and link of each document on a regatta's techscore notice board (sailing instructions, course diagrams, protest notices) are stored in `regatta_notices`. The files aren't copied: links open techscore's. Techscore still lists every file posted before October 29, 2026 but no longer has any of them, so the sync looks each file up when its board changes, and again while any is missing. One it can't find is shown without a link. To fill in the boards of a season's regattas already stored, or to check all their files again, run `npm run db:sync -- --all` (with `--season` for another season).
- `techscore_sync` holds what the sync last saw of each regatta: the season page status, the ETags, when it was checked, and why it was skipped if it was.

Only one sync runs at a time per database (a MySQL lock), so a slow run and the next one can't overlap. It makes up to 32 requests to techscore at a time (`PARALLEL` in `techscore.ts`) and stores regattas one at a time, in the order listed. The User-Agent is `crowsnest-sync/1.0`. Set `SYNC_USER_AGENT` to change it, for example to add a contact address.

### The season's schedule

Before techscore has a regatta, it's on ICSA's public [schedule](https://docs.google.com/spreadsheets/d/1zxiy7tBJlQI53IMDkWUaqp3_x_27WU6mIlMr_-qPqcc) with what techscore never has: when to report, the drop deadline, and which teams have a berth. Each conference has a sheet of its own too, with its regattas between its own teams. `server/db/schedule/` reads them all, and puts each coming event in `regattas` as scheduled, so everything else on the site can refer to it. The sync reads them every 6 hours, after the results, so nothing about the schedule can hold those up.

**The sheets.** ICSA's `2027 Schedule` and `2027 Sloop/Offshore Schedule` tabs, and MAISA's, MCSA's, NEISA's, PCCSC's, SAISA's and SEISA's. A reader for each layout is in `sheets/`. The tabs are found by name, so next year's are read without a change here. The first reading made 23 requests, one at a time, in under 40 seconds; later ones make 12 or so, because the lists of tabs, and tabs for seasons more than 60 days off, are only read once a day. It asks for nothing more after a minute. A tab that can't be read, or has a column missing, changes nothing. Only what's listed in `event.ts` is kept: names, email addresses and phone numbers of the people to write to are taken out of the notes, and their columns aren't read.

**One regatta from several sheets.** ICSA's word comes first, then the host's conference's, then the others', each filling what the ones before leave empty (`merge.ts`). The teams of a conference come whole from one sheet. ICSA's dates give way when they aren't at a weekend and another sheet's are: they're usually last year's, left standing. A conference's sheet only adds regattas its own teams host, and leaves national championships to ICSA's. Practices, clinics and meetings are left out.

**Whether two are the same** (`match.ts`) goes by the name, host, dates, kind of racing, and whether it's for women. It has to be clearly the best of the possible ones, and within a day (or a few weeks, with the same name and host, when the dates are doubtful). When it's unsure it doesn't guess: showing a regatta twice can be put right, and joining two that differ loses something. `/admin/schedule` lists the pairs that look alike, to join or say they're different, the events that weren't added and why, and codes no team has. What an admin says there is kept.

**When techscore posts it,** techscore wins. The regatta keeps its row, so hub events and anything else that points to it stay, and takes techscore's name, dates, address and results (`takeOver.ts`). Its old address redirects (`regatta_addresses`). The report time and the schedule's teams stay. If it wasn't recognised then, the next reading of the schedule joins the two. A regatta made or edited here is never overwritten; the schedule's facts are attached to it.

**Changes.** What changes on the sheets changes here, and an event that's renamed keeps its regatta. One that's called off or gone from the sheet is hidden from lists (`regattas.hidden_at`), not deleted: its page says so, and so does the hub of a team that has it. A tab that lost more than half its coming events or teams is taken to be broken, changes nothing, and is named in the log and on `/admin/schedule`. If it's right, run `npm run db:sync -- --schedule --force`. A regatta no result came in for is hidden a week after it was due.

How well it does, measured on past sheets against the regattas techscore has. Each match was checked by who the sheet had down and who sailed, and by eye:

| | Events found on techscore | Wrong |
|---|---|---|
| Spring 2026, which the matching was tuned on | 194 of 220 | 0 |
| Fall 2026, before tuning on it / after | 152 of 178 / 161 of 177 | 0 |
| 2025, never tuned on (SAISA, MCSA and PCCSC only: the others don't keep old tabs) | 106 of 121 | 0 |

Most of the rest never got to techscore, or are there as two regattas where the sheet has one. Of the teams ICSA's sheet had down in 2026, 97% sailed, and they were 95% of those that did. For the conferences' own sheets it's 83% to 100%. MAISA and NEISA only have tabs for 2027, so theirs couldn't be checked against results. A regatta's venue isn't on the sheets. It's filled in when the host has held at least three regattas in three years with three quarters of them at one place, which is so for 8 in 10.

Not read: `Team Contact Master` and `Schedule Info`, which are coaches' contact details; the codes on the first are in `codes.ts`. PCCSC's later tabs list sail numbers beside names, and those rows are skipped. MCSA hasn't put up a 2027 tab; its regattas come when it does.

### Singlehanded and one-division regattas

These have one division (`regattas.division_count` is 1), so pages leave out the division and only have a place overall. At a singlehanded one (`regattas.singlehanded`) each boat is one sailor's: `entries.sailor_id` says whose, and pages show the sailor first and their school second. Techscore's scores have the sailor but not the boat's name ("Bears 2"), which comes from its record of participation (`nameSinglehanded`).

A normal run picks up the current season's. To add those of every past season, about 680 regattas:
```sh
npm run db:sync -- --one-division --season f12 $(for y in {13..26}; do echo --season s$y --season f$y; done)
```
It can be stopped and run again. The rankings count the singlehanded and the doublehanded ones from the next run on; for past weeks, see step 3 under Rankings.

### Team racing

Techscore has different pages for team racing, so the sync reads and stores those regattas separately (`teamPages.ts`, `teamRegatta.ts` and `writeTeamRegatta.ts` in `server/db/sync/`). Its pages have the ranking, every race with its places and winner, the penalties, who sailed each race, and the rotation.

A normal run picks up the current season's. To add them to past seasons already stored:
```sh
npm run db:sync -- --team-racing --season s26 --season s25
```

For all of them (techscore's first is from fall 2012), about 670 regattas:
```sh
npm run db:sync -- --team-racing --season f12 $(for y in {13..26}; do echo --season s$y --season f$y; done)
```
It can be stopped and run again: regattas already stored are left alone. The regular sync skips its turn while this runs. About 30 are skipped for having no races on techscore, most of them from spring 2016, which has only their standings.

- **None of it is scored again here.** The ranking, tiebreaks, records and winners are techscore's. They depend on umpires' decisions that its pages only partly show. A record can have half a win in it, or fewer than none, after a penalty.
- **Sail-offs.** Techscore leaves sail-offs out of the teams' records but doesn't mark which rounds they are. `countedRounds` finds them: the fewest rounds that, left out, make every team's races add up to its record. A run says when a regatta's records don't add up either way. Of the 335 regattas checked (eight seasons between s13 and f26), only two from spring 2013 don't; they're shown as published.
- **Race numbers** used twice in a regatta get the next free number the second time.
- **Who sailed.** Techscore says who sailed each race and in which pairs, but not which of the three boats took which place, so sailors have no finishes of their own.
- **Managing.** A regatta copied from techscore has no manage pages. Team racing can also be scored here from the start (see Scoring a team racing regatta).

### Running it on a server

These steps are for a Linux machine with systemd, such as Ubuntu Server. The sync runs as your user from a clone of this repo, and a timer starts it every 5 minutes Friday to Sunday from 8:00 to 22:00 Eastern, and hourly otherwise. Each run takes a few seconds and about 150 MB of memory (mostly Node itself), then exits.

1. Install Node (current LTS) and git:
   ```sh
   curl -fsSL https://deb.nodesource.com/setup_lts.x | sudo -E bash -
   sudo apt-get install -y nodejs git
   ```
2. Clone the repo into your home directory and install it. Include the dev dependencies: the scripts run with `tsx`.
   ```sh
   git clone <this repo's URL> ~/sailing-scores
   cd ~/sailing-scores
   npm ci
   ```
3. Create `~/sailing-scores/.env` pointing at the database the site uses:
   ```sh
   DATABASE_URL='mysql://USER:PASSWORD@HOST:PORT/DATABASE'
   NUXT_TIMEZONE=America/New_York
   ```
   Then `chmod 600 .env`. Check the connection and apply any pending migrations (the sync needs `019_team_racing.sql`):
   ```sh
   npm run db:migrate
   ```
4. Try it by hand. Start with a dry run, then do a real run. The first real run adopts the season's imported regattas and takes a few minutes. Later runs take seconds.
   ```sh
   npm run db:sync -- --dry-run
   npm run db:sync
   ```
5. Install the timer as a user service, and let your user's services run without you being logged in:
   ```sh
   mkdir -p ~/.config/systemd/user
   cp deploy/systemd/sailing-sync.service deploy/systemd/sailing-sync.timer ~/.config/systemd/user/
   sudo loginctl enable-linger "$USER"
   systemctl --user daemon-reload
   systemctl --user enable --now sailing-sync.timer
   ```
   The service expects the clone at `~/sailing-scores` and Node at `/usr/bin/npm`. If yours are elsewhere, edit `WorkingDirectory` and `ExecStart` in the copied `sailing-sync.service`.

Checking on it:

| | |
|---|---|
| `systemctl --user list-timers sailing-sync.timer` | When it last ran and runs next |
| `journalctl --user -u sailing-sync -n 50` | Recent output: one line per run, plus one per regatta that changed |
| `journalctl --user -u sailing-sync -f` | Follow it live on a race day |
| `systemctl --user start sailing-sync` | Run it now |
| `systemctl --user status sailing-sync` | Whether the last run failed (a run exits non-zero if any regatta failed) |

To update the server after changing the code: `cd ~/sailing-scores && git pull && npm ci && npm run db:migrate`. The next timer run uses the new code.

## Pages

| Route | |
|---|---|
| `/` | A one-line description of the site with its totals, then this weekend's regattas (plus anything in progress) and next weekend's, one table per weekend. On Monday and Tuesday the first section is the weekend just sailed. If the first week has no regattas (a weekend off, or the off season), the most recent week that had regattas takes its place. The full schedule lives on the season page. Signed in, the page starts with what's next for them (see Accounts). Whoever follows sailors, with an account or without, gets a "For you" column with them: whoever is racing now, then the latest results. The regattas someone scores are there too, until two weeks after they're over. |
| `/following` | What the sailors you follow are doing, with an account or without (see Follows without an account). A card for each regatta they're sailing in this week or next (who's in the boat, the team's place overall and in the division, every race), then regattas their teams are entered in without having posted sailors, then older regattas. Followed sailors on the same entry share a card. In development `?today=yyyy-mm-dd` shows it as of that day. |
| `/seasons`, `/[season]` | Season list (not in the nav); regattas in one season, under a header row for each Monday–Sunday week (`f25`, `s26`, …; anything else is a 404). In a season with both kinds, `?racing=fleet` or `?racing=team` shows one. While a season is under way, what's sailed and what's coming are apart (`?show=upcoming`). |
| `/[season]/[regatta]` | Standings, with per-division points. For team racing, each team's record and how it did against every other team. While it's being sailed, also what's new (see Live regattas). Before it's sailed, what the season's schedule says: when to report, the format, the drop deadline while it's ahead, notes (without what it costs to enter, `withoutEntryFee`), and who has a berth in each conference, with alternates. Once techscore has the teams, theirs are shown instead. Under that is where each team is likely to finish (see Expected finishes). |
| `/[season]/[regatta]/full-scores` | Every race for every boat in one table (a line per division under each team), with codes, penalties and races not yet counted. `?division=A` shows one division ranked by division place. For team racing, a grid of results for each round, or every race in order with `?view=races`; hovering or tapping a race shows who sailed it. |
| `/[season]/[regatta]/sailors` | Record of participation: skipper and crew per boat, with the races they sailed. Not for singlehanded regattas, where every page has the sailors. For team racing, each team's pairs, with how many races they sailed and won. |
| `/[season]/[regatta]/rotation` | The sail rotation, as posted on techscore or set here: which boat each team sails in each race, one table per division (one when divisions share boats), with each division's next race highlighted. A signed-in sailor sees "Your next boat: 13" at the top and their row highlighted. Until they're on the record of participation (often not before the regatta ends) the site doesn't know which division they sail, so it lists their team's next boat in each. For team racing it lists each race's two teams, with their boats if they're known, and the sailor's next race. |
| `/[season]/[regatta]/notices` | Notice board: the documents the host posted on techscore, with links to them there. Ones techscore no longer has are listed without a link. |
| `/[season]/[regatta]/stats` | For championships, a conference's or the ACCs, and what leads to them: the biggest upset, who finished furthest below where they were expected, the least likely race win, the winner's titles, how the lead went and more, with everyone's expected place (see Regattas over the years). |
| `/[season]/[regatta]/history` | The same event every other time it was sailed: who won, came second and third, where, how many teams, and how strong it was. Each team's record in it is beside that, and picking one there or in the box (`?team=`) shows its place every time. Coming regattas have it too. |
| `/rankings`, `/rankings/skippers`, `…/crews`, `…/pairs`, `…/singlehanded` | The rankings (see Rankings): place, change since the ranking before, rating, and the places it's likely between, as a line around a dot (`likelyLines` in `shared/utils/rankings.ts`). Teams have an open and a women's ranking (`?women=1`), in fleet racing and in team racing (`?racing=team`). `?conference=` shows one conference, with places in it and nationally, `?q=` filters, `?day=` shows a past ranking (picked on the timeline, `RankingTimeline.vue`), and `?all=1` goes past the top 100. `?view=graph` draws the ranking over time instead (`RankingGraph.vue`): a line for everyone up to the day shown, starting with the top 50 (`?top=100` for more), or whoever is looked for and the 10 above and below (`?find=` with a team's or sailor's slug, or a pair's with a slash between). One line stands out and the rest are faint: 1st, until another is pointed at, and a click keeps one to compare others with. It has every ranking of a year, the last of each month in 4 years (`?years=4`) or, for teams, the last of each season since the first (`?years=all`), since more points than that can't be told apart. |
| `/rankings/about` | How the rankings work, who is on them and how accurate they are, in plain words. Its figures come from `ratings/README.md`: change both together. |
| `/teams`, `/teams/[team]` | Teams grouped by conference (by default only teams that sailed in either of the two latest seasons with regattas; `?all=1` shows every team), and one team's regattas, grouped by week, for a season (`?season=`, default current). Above them are the ones coming up that it's scheduled or an alternate for, with report times. |
| `/teams/[team]/roster` | Roster and rankings: the team's skippers, crews and pairs, with class year, what they sailed that season and where they rank in the country, and the team's own place on each ranking over the last 4 years, or since its longest-serving sailor joined if that's earlier (`teamRankingYears`). For a season (`?season=`, default current) with its last rankings, or as of the day of a past ranking (`?day=`), picked on the timeline or on a chart. |
| `/profile/[slug]` | A sailor's public profile: name, team, class year, what they're sailing now, their latest regatta race by race, and their ranking and regattas together. A chart has their rank (or rating, `?chart=rating`) over time, with a bar under it for what each regatta did to the rating, as a skipper, as a crew or singlehanded (`?role=`). Under it is every regatta, with places and rating change, and a box that finds them by name, venue or partner (`?q=`); a click opens one to show who they sailed with and every race. Also the regattas scored and teams managed. Anyone can follow them, here or from search results and team rosters. The slug of an account that has claimed a sailor redirects to the sailor. People who aren't sailors have no public profile (404). |
| `/profile/[slug]/stats` | How they finish: over a career, and by role, division, season, venue, partner and (in team racing) opponent, and by wind with advanced stats on. Fleet racing, singlehanded and team racing are apart (`?racing=`), each with a big tab at the top (`StatsKinds.vue`), over what they add up to. Also how often they finish in each place, what stands out, and who they've raced most. A click on any row, or the menus, narrows it all down (`?season=f25&wind=heavy&partner=…`). See Sailors' stats. |
| `/compare/[one]/[other]` | Two sailors: how often each was ahead in the races both sailed and where, their ratings on one chart (`?role=`), and their stats side by side. It says if they've sailed together. With one name or none it asks who. Every profile has a Compare button, which is "Compare with me" for someone whose account has a sailor. |
| `/profile` | Your own profile: the regattas you score (one season at a time, `?season=`, starting with the latest you score in), the sailor claims and team requests you can decide, and the address of your calendar. Your email and the sailors you follow are only shown here. |
| `/settings` | Your account: edit your name and class year, choose which notifications you get, turn on advanced stats, stop your visits from being counted, change your password, and delete the account. |
| `/championships`, `/championships/[year]` | The ICSA national championships of a school year (`2026-27`; without one, the latest): when and where, who's in and how each got in, and the places still to be decided (see National championships). Linked from the season and regatta pages and from the page of a team that's in one. Site admins can put it right at the bottom. |
| `/venues` | Every venue on a map (opening on the mainland; Hawaii is a pan away), then a table: location, regatta count, the team that has hosted there most, and the last and next regattas |
| `/venue/[venue]` | The venue on a map, conditions now, a 7-day wind forecast for 10:00–16:00 with its upcoming regattas marked, and its regattas, coming ones first |
| `/search?criteria=` | This site's regattas, teams, sailors and venues: the first 10 of each with how many there are, and `?all=sailors` (or another kind) for the rest. Regattas and venues use MySQL FULLTEXT. Teams are also found by abbreviation or full name (`shared/utils/teamNames.ts`: URI, UConn, University of Vermont), here and in every team picker. Sailors are found by the start of any part of their name, with their team if you like ("anderson tufts"), most recent first. |
| `/login`, `/register` | Accounts. The old `/sign-in`, `/sign-up` and `/account` links redirect. |
| `/welcome` | Where registering leads (see After registering). `?as=sailor`, `coach` or `spectator` opens one answer, and `?next=` is where it goes afterwards. |
| `/forgot-password`, `/reset-password` | Ask for a link to set a new password, and the page that link opens (see Email). |
| `/email-confirmed`, `/unsubscribe` | Where the links in emails lead: your address is confirmed (or the link was too old), and stopping one kind of email or all of them, without logging in. |
| `/admin/users`, `/admin/requests`, `/admin/feedback`, `/admin/sailors`, `/admin/seasons`, `/admin/schedule` | Site admins only: every account (filter with `?q=`), with buttons to make or remove site admins and to add or remove team roles; requests to manage a team; messages from the contact page, those waiting or with `?show=done` the done ones; sailors with more than one record, to merge (`?keep=slug&merge=slug` compares two); the seasons; and the last reading of the season's schedule, with what it changed and what it wasn't sure of (see The season's schedule). |
| `/scoring` | How scoring works, in plain words for people new to it: how a regatta works, points, how to read each page, every code, ties, team racing and the conferences. Each term and code has an id to link to (`/scoring#ocs`). The footer links to it, and so do the notes under score tables. What the codes mean comes from `shared/scoring/codes.ts`, which the hints on codes use too; the rest repeats the scoring rules below, so change both together. |
| `/contact` | Report a problem, ask a question or suggest something, with or without an account, and the link to the Discord server (see Messages from the contact page). The footer links to it, and so do error pages and, on phones, the hub's menu. |
| `/privacy` | The privacy policy. A one-line notice links to it on the first visit (dismissed in local storage), and the footer links to it on every page. |
| `/regattas/new` | Create a regatta (team managers and admins) |
| `/[season]/[regatta]/manage`, `…/races`, `…/rotation`, `…/penalties`, `…/rp`, `…/sailors` | Scoring and RP. A singlehanded regatta has a Sailors tab in place of RP. The Manage tab shows for people who can use it. Races lists each boat by its sail in that race, in sail order, with a Finish button that gives it the next place (or type the sail and press Enter). On a phone that table is a button for every boat instead, with the codes above them and the standings a tap away (`RaceKeypad.vue`); both use `useFinishing.ts` for places, codes and undo. Rotation sets the style (standard: up one sail; direct swap: even sails up one, odd sails down one; or none), how many races between moves, each team's first sail, and for a venue with two fleets which one each division starts in and when they switch, with a preview. A regatta copied from techscore can only have its rotation changed; the rest links there. |
| `…/manage/rounds`, `…/team-races`, `…/team-penalties` | The same for a team racing regatta scored here, in place of Races, Rotation and Penalties: who races whom, results race by race, and wins taken off a record. |
| `/hub/[team]` and under it | The team hub: private events, calendar and chat, for teams that turn it on (see Team hub). A 404 for everyone else. The team's name in the header opens it. |
| `/hub/[team]?view=season` | The Plan view, for the team's managers: a season's regattas by weekend (`?season=`), with drop deadlines, lineups, who can sail and what's wrong. `#2027-04-10` opens at a weekend. |
| `/hub/[team]/weekends` | The weekends a sailor can't make. With `?person=`, a manager answers for someone else. |
| `/hub/[team]/attendance` | Who came to practice, by season (`?season=`) or between two dates (`?from=` and `?to=`). Managers get everyone, those who come least first, and one person's practices with `?person=`. A sailor only ever gets their own. |
| `/hub/[team]/manage` | The hub's Manage tab: season roster (copied from the last one, picked from the team's sailors or pasted), team managers, sailor claims and requests to manage the team, and the hub's switch and who gets in. Managers and site admins can open it whether or not the hub is on. `/teams/[team]/manage` redirects here. |

The header's Regattas link opens the current season (the one in progress, else the latest that has started). Maps zoom with ⌘ or Ctrl + scroll, or a trackpad pinch; a plain scroll keeps scrolling the page.

Page state that is worth sharing or keeping on reload lives in the URL: table sorting (`?sort=teams&dir=desc`), filters (`?q=` on teams, rankings, a sailor's regattas and admin users, `?all=1` on teams and rankings, `?conference=`, `?racing=team` and `?women=1` on rankings), the rankings' graph (`?view=graph`, `?years=`, `?top=` and `?find=`), a past ranking (`?day=`, on rankings and a team's roster), a sailor's chart (`?chart=rating` and `?role=`), what a sailor's stats are of (`?racing=`, `?season=`, `?role=`, `?division=`, `?wind=`, `?venue=`, `?partner=`), the search (`?criteria=`), a full-scores division (`?division=`), one team's races in team racing or its places in a regatta's history (`?team=`) and the race open in the races editor (`?race=B3`, or `?race=12` in team racing).

Every page is laid out for phones too. Wide tables drop their less important columns on small screens and move them under the name, and the RP editor turns into one card per entry. In lists of regattas that's who won or is leading (`RegattaLeader.vue`), or who hosts one that has no scores yet, and under the date whether it's upcoming, in progress or final.

**Hints.** Something a person needs to know never sits only in a `title`, which takes a mouse. `Hint.vue` puts it on a small card that opens by pointing, tapping or with the keyboard, and closes on Escape, a tap elsewhere or scrolling. The cards with who sailed a race (`useHoverCard`) open the same ways. A `title` is fine for repeating what's on the screen.

**Link previews.** A link to a page shows a title, a line of text and a picture in messages and posts (Open Graph tags). Regattas have their places, sailors and teams where they rank, and rankings their top five, with a burgee; other pages have the site's description and photo. The texts are in `shared/utils/linkPreview.ts`, and pages add them with `useLinkPreview`. iMessage shows only the title and picture, so a finished regatta's top three are in its title. The address of the picture comes from the request, so there's nothing to set up.

**Live regattas.** The pages of a regatta in progress refresh every 60 seconds, and a refresh that fails leaves the last scores up. They show:
- When the scores last changed, which isn't when the page last asked. It's the latest `computed_at` of the regatta's results: `recomputeRegatta` leaves the rows that come out the same alone, so working out the same scores again doesn't move it.
- What's new since the reader last looked: races, places moved, corrected scores (`shared/utils/liveChanges.ts`). The browser remembers what it last showed (`regattas-seen` in local storage, for 20 regattas and two weeks at most), and the news stays up for the rest of the visit. A regatta that has finished since says so once and is then forgotten, so a finished one has none of this.
- Teams with sailors the reader follows, highlighted in the standings and full scores (`useFollowedBoats`).

Regatta pages also show a line of wind for the regatta's days: the forecast for upcoming regattas, or what it blew for past ones.

### Weather
Weather comes from [Open-Meteo](https://open-meteo.com). It needs no key. What pages show is fetched by the browser through `app/services/weather.ts`, not through this app's API. Only the wind behind sailors' stats is stored (see Sailors' stats), by the same rules, which are in `shared/utils/openMeteo.ts`:

| API | Used for |
|---|---|
| Forecast | Conditions now, the 7-day forecast, and wind for regattas from 80 days ago to 15 days ahead |
| Archive | Wind for older regattas |
| Marine | Water temperature and wave height (empty inland) |

Units are knots and °F, in each place's local time. A day's wind is summarized over the hours 10:00–16:00: the range of hourly speeds, the strongest gust, and a speed-weighted mean direction (`shared/utils/wind.ts`). Weather loads in the browser after the page renders, so a slow or failing Open-Meteo never blocks the page. If it fails, the page says so.

Open-Meteo's free API is for non-commercial use, and its data is CC BY 4.0, so pages that show it link back to it. Maps are Leaflet, loaded only in the browser (`VenueMap.client.vue`), with Esri's Light Gray Canvas tiles and their label layer. They need no key and are credited on the map. OSM's own tile servers don't allow app traffic, and CARTO's basemaps now require an API key.

### Regattas over the years

**Which regattas are the same event** is worked out from all of them (`server/history/editions.ts`), since techscore doesn't say. Championships and the ACCs go by what they are (`shared/championships/part.ts`), because their names change with the sponsor. The rest go by the words in their name, which change too: "Hoyt Trophy" is "Sherman Hoyt Trophy", but "Mrs. Hurst Bowl" isn't "Captain Hurst Bowl". Names that are only alike need the same host, and ones several events a year share ("Central Series 4", "SAISA Open") need the same time of year, number and conference. It joins one from each season at most, and would rather miss a year than join two that aren't the same. The answer is kept in memory and read again every ten minutes (`server/utils/events.ts`), which also decides who gets the Stats and History tabs. Results start in spring 2010, so "first title" on the page always says since when.

**What stood out** at a championship is in `shared/utils/regattaStats.ts`. Each part is left out when there's too little to go by, or nothing much happened (`LEAST`).
- **Expected places** come from the last rankings before the first race. In fleet racing, each skipper's rating says how likely they are to beat each of the others in the races they sailed. That gives an average place in every race, and the teams are put in order of those added up, so it knows who was skipper in each. In team racing it's the order of the teams' own ratings. Over the fleet racing championships and ACCs from fall 2022 to 2026, the winner was among the first three of that order at 96 of 110.
- They need a rating for two thirds of the boats, so there are none before the first rankings (March 2010), or in most conferences' singlehanded championships and the smaller ones' women's team racing. The parts that need no ratings are still there.
- **Nobody sailing alone is singled out for doing worse than expected,** and singlehanded regattas have no list of expected places.

### Expected finishes

Until a regatta starts, its page has the order everyone is likely to finish in, the places each is likely to end up in (8 times in 10), and their chance of a top three. It's worked out when the page is asked for (`server/expectedFinish/model.ts`, with its questions to the database in `queries/expectedFinish.ts`), so it goes by whoever is entered or has a berth right now, and by the last rankings. Nothing is stored.

**Nobody knows yet who will sail,** so a boat is rated by who might be in it:
- **Who's left.** A team's best two skippers and crews, as in the team ranking, after its boats at regattas that come first that weekend, and its earlier boats at this one, have taken theirs. A championship or an ACC comes first, then whichever has the stronger teams, and a JV or first-year regatta last.
- **Who it usually sends.** The ratings of those who sailed for it in the last 300 days, the recent ones and those at regattas about as strong counting the most.

Guessing the names was tried too. It had the right skipper in the right division less than half the time, and didn't make the order any better. In team racing it's the team racing ranking, and for a team not on it, what its fleet racing comes to there on average.

**Which regattas.** Fleet racing in two or more divisions and team racing, with at least 6 boats, two thirds of the berths taken and two thirds of the teams rated. Not first-year regattas, whose sailors have no results yet, nor singlehanded ones, keelboats or match racing. One-division fleets were tried and left out: a third of pairs came out the other way round.

**How well it does,** on regattas from fall 2024 to 2026, predicted on the Tuesday before from only what was known then. The weights were fitted to those before that. "Pairs right" is how often two boats finished in the order it said, where a coin would get 50%:

| | Regattas | Pairs right | By the team ranking alone | Places off | Winner in its top 3 |
|---|---|---|---|---|---|
| Nationals, semifinals and ACCs | 36 | 83.5% | 83.0% | 2.2 | 89% |
| Conference championships | 51 | 85.8% | 85.6% | 1.7 | 90% |
| Cross-regional | 38 | 76.3% | 76.1% | 2.7 | 63% |
| Regional | 64 | 77.7% | 75.8% | 2.4 | 66% |
| Smaller | 346 | 75.5% | 71.9% | 2.5 | 74% |
| **All fleet racing** | **535** | **77.9%** | **75.5%** | **2.4** | **75%** |
| **All team racing** | **108** | **79.5%** | **79.2%** | **1.4** | **88%** |

82% of boats in fleet racing and 85% in team racing finished in their range, and the chances of a top three were about right: boats given 76% on average got one 79% of the time. It's a little too careful in the middle (47% came to 53%). Made 11 weeks earlier it had 76.7% of fleet racing pairs right, and 40 weeks earlier 75.6%, so it's shown however far off the regatta is. The test takes the teams that sailed for the ones on the schedule, which aren't quite the same (see The season's schedule).

```sh
npm run expected-finish:check                 # the table above
npm run expected-finish:check -- --weeks 11   # from that many weeks earlier
npm run expected-finish:check -- --fit        # works out the weights in model.ts again
```

### Sailors' stats

`shared/utils/sailorStats.ts` works out everything on the stats and compare pages, from one query of every race a sailor sailed (`server/db/queries/sailorStats.ts`).

- **Boats beaten** is the main number: the share of the other boats that finished behind them, averaged over races. A 9th of 18 and a 5th of 9 are about as good, where average places aren't. It doesn't know how good the fleet was; the ratings do.
- **What counts.** A penalty or a race not finished (OCS, DSQ, DNF, RAF…) beats nobody. Races they didn't start or were given redress for (DNS, DNC, RDG, BKD, BYE) are left out, as in the rankings. Sail-offs are left out too. The page lists both kinds. In team racing the number is the share of races their team won, since techscore doesn't say which boat took which place.
- **How sure it is.** Every number comes with its number of races and a range that the true one is in 80% of the time. Races at one regatta go well or badly together, so the range depends on regattas as much as races: a weekend of ten races says less than ten weekends' first races. How much results vary was measured on all of them (`REGATTA_SPREAD`, `RACE_SPREAD`). Under 10 races, numbers are fainter.
- **Highlights** (`shared/utils/sailorHighlights.ts`) are the best regatta, by boats beaten, and the most wins at one; the longest run in the top three; the places the middle half of their races ended in; how often a race in the back half is followed by one in the front half; and, with advanced stats on, the average place early and late in a regatta. Each is left out with too few races to say it (`LEAST`). They're about the races picked, as everything on the page is, and a race that isn't picked ends a run.
- **Raced against most** counts races where both had the same job, skipper or crew, so it can be fewer than on the compare page. In combined scoring other divisions are in the same race.
- **No breakdown by class of boat.** Where a venue has two fleets, techscore says "420/FJ" for the whole regatta and not which division sailed which, so it would be wrong.
- **Each breakdown ignores its own filter,** so with `?wind=heavy` the wind table still has the other winds to compare with.
- **Wind** is the day's, not the race's: Open-Meteo's average from 10:00 to 16:00 at the venue, over the regatta's days. Under 6 kt is light and from 12 kt is heavy (`WIND_LIMITS`), which makes about a third of regattas light and a twelfth heavy; model averages are lower than what sailors remember. A regatta with a light and a heavy day is mixed. One with a day missing isn't in any group.

`wind_days` has the wind by place and day, not by regatta, so it survives a re-import, and correcting a venue's position fetches that venue's again. To fill it, once:
```sh
npm run db:wind                      # about 3,600 requests in 20 minutes, newest regattas first
npm run db:wind -- --season f25      # or only some seasons
```
It stays under Open-Meteo's free limits (5,000 requests an hour, 10,000 a day), and can be stopped and run again.

**Head to head** (`shared/utils/headToHead.ts`) counts every race both were in, in different boats: the same race of the same division, or in combined scoring any two divisions, since those start together. A boat with a penalty is behind one that finished. Races either didn't start aren't counted. Team races count when they were on opposite teams.

## Layout

```
shared/scoring/      Pure TypeScript scoring engine (no DB) and its tests; team*.ts are team racing's
shared/championships/  Who gets into the national championships: each year's rules, which regatta is which, and what follows from the results (no DB)
shared/types/api.ts  Response shapes shared by server and app
shared/utils/        slug, format and wind helpers, and the arithmetic of stats and head to head
shared/validation/   Request schemas (zod) and the finish and RP rules, shared by the API and the editors
server/db/
  migrations/        Numbered .sql files; migrate.ts records them in schema_migrations
  queries/           All SQL, one module per area; API handlers only call these
  recompute.ts       Loads a regatta, runs the engine, rewrites every derived column and table
  recomputeTeam.ts   The same for team racing scored here
  seed.ts            Fake data generator
  fakeRotations.ts   Made-up sail rotations for the seed's regattas
  import/            Real techscore results (npm run db:import) and the page parsers the sync shares
  sync/              Keeping up with techscore (npm run db:sync)
  schedule/          The season's schedule from ICSA's and the conferences' sheets, read by the sync
  wind/              The wind of past regattas (npm run db:wind, and the sync's part)
  mergeSailors.ts    Merges two sailors and undoes it; merge.ts is npm run db:merge
  user.ts            Grants admin and team manager roles (npm run db:user)
server/api/          Thin Nitro handlers
server/routes/       Handlers outside /api: burgees, calendars, and unsubscribing
server/middleware/   Regattas' old addresses, which redirect
server/utils/        mysql2 pool (query / withTransaction), Better Auth and session, errors, permission helpers, sending email
server/history/      Which regattas are the same event in other years (see Regattas over the years)
server/expectedFinish/  Where everyone is likely to finish at a coming regatta, and how well that does (see Expected finishes)
server/calendar/     Writing a calendar others can subscribe to, and its private address (see Team hub)
server/email/        How an email is laid out, and the ones about accounts
server/notifications/  The job that sends notifications: its rules, its wording and unsubscribe links (see Notifications)
server/push/         What a notification on a device says, and where they may be sent (see Notifications)
server/plugins/      Starts that job with the server
ratings/             Works out the rankings, in Python (npm run rankings); has its own README
deploy/systemd/      Timers for the sync and the rankings
app/                 Pages, components and composables
app/services/        Every web service call, one module per area (see below)
```

### Services
Pages and components never call `$fetch` or `useFetch` themselves. Every request goes through `app/services/`:

| Module | Covers |
|---|---|
| `weather.ts` | Open-Meteo: forecasts, past wind, water |
| `search.ts` | The search page's results, and finding a sailor to compare with |
| `auth.ts` | Register, log in, log out, change or reset a password, who is logged in |
| `profiles.ts` | Sailors' public profiles, stats and comparisons, your own profile and home feed, what registering asks, the address of your calendar, following (with and without an account) and its page, sailor claims |
| `seasons.ts`, `regattas.ts`, `teams.ts`, `venues.ts` | Public data, plus the team roster and manager editing |
| `championships.ts` | The national championships, and what site admins put right there |
| `rankings.ts` | The rankings, and one sailor's (a team's come with its roster, in `teams.ts`) |
| `scoring.ts` | Running a regatta: details, teams, scorers, races, rotation, penalties, RP |
| `teamScoring.ts` | Running a team racing regatta: rounds and pairings, results, penalties on a record, ties |
| `admin.ts` | Accounts and site admins, and the season's schedule |
| `sailorMerges.ts` | Possible duplicate sailors, merging them and undoing it |
| `hub.ts` | The team hub: channels, messages, events, lineups, weekends, the season's plan, what's left to do, and the live updates |
| `feedback.ts` | Messages from the contact page |
| `notifications.ts` | What you're told about and how, confirming your address, unsubscribe links, notifications on this device |

Reads are `useX()` functions that wrap `useFetch`, so pages still render on the server with the visitor's cookies. Writes are plain functions that return the `$fetch` promise.

### Data model notes
- **Teams vs entries.** A team is the organization (usually a school). An `entry` is that team's boats in one regatta. A team can have several entries, e.g. "Huskies" and "Huskies 2".
- **Singlehanded entries.** At a singlehanded regatta an entry is one sailor's boat, and `entries.sailor_id` says whose. It's null while nobody has said, and for every other regatta. `rp_entries` has them as the skipper of each race sailed, so everything that reads the RP works the same.
- **Transfers.** A profile says "Transferred from" with the colleges a sailor raced for before their current one (`transferredFrom` in `profiles.ts`), worked out from their races, so merging two records is all it takes. A college they raced for again later isn't listed.
- **Regatta strength.** The average rating of the skippers who raced, weighted by races, with its place among the season's regattas and how many of the top 50 skippers were there (`strength.ts`). It uses the first rankings after the regatta, the first that have everyone who sailed it, or the latest ones while it's being sailed. It's on the regatta's page and in the season's list (`?sort=strength`), and kept for ten minutes (`server/utils/strength.ts`). Regattas from before the rankings began (March 2010), keelboats, match races and regattas where fewer than two thirds of the boats have a rated skipper have none.
- **Rosters.** `roster_entries` records which sailors were on which team each season. `sailors.team_id` is only the current team, so past rosters stay correct after transfers and graduation. How managers fill one in is under Rosters.
- **Sailors and users.** Sailors are separate from login users. `sailors.user_id` is set once a user claims a sailor record, which keeps RP entry possible for sailors who never sign up.
- **Profiles.** Every account gets a `profiles` row (created on first use) with its own slug and class year. It's private unless the account has claimed a sailor. Sailor slugs and profile slugs share one namespace under `/profile/`. Once an account has claimed a sailor, the sailor's slug, name and class year are the ones shown and edited.
- **Calendars.** `calendar_feeds` has the key in each person's private calendar address, for those who asked for one (see Team hub).
- **Follows.** A `follows` row is an account following a sailor (registered or not). Only sailors can be followed, and only the follower sees it. For following without an account, see below. `/api/me` lists the slugs you follow, which every Follow button reads. A sailor may be sailing for the team whose roster they're on that season, or for their current team unless they've graduated (`MAY_SAIL_FOR` in `sailorRacing.ts`). The seed and the import delete all follows (sailors get new ids) and give any profile whose slug now belongs to a sailor a new one.
- **Follows without an account.** They're a list of sailor slugs in the browser's local storage (`shared/utils/keptFollows.ts`, `useFollows`), up to 100, shared by its tabs. Pages send it to `/api/following/**` in the body of a request without cookies. That returns public data only, stores nothing, and says which slugs now belong to another record (a merge or a rename) or to nobody, and the browser corrects its list. Logging in or registering adds the list to the account's follows and removes it from the browser; logging out leaves nothing behind. The server can't know the list when it renders a page, so a script in the head marks `<html data-follows>` before the page is drawn, and the `follows:` variant in `main.css` keeps room for what's coming.
- **Name and logo.** The name is `siteName` in `nuxt.config.ts`; `public/hub.webmanifest`, `public/hub-sw.js` and the calendar feed have it written out. The logo is `SiteLogo.vue`, `public/favicon.svg` and `.ico`, and `public/icons` for home screens and notifications. Give a changed icon a new file name, or browsers may keep the old one on apps already installed. The repo, the database and the ids of calendar entries keep the old name, sailing scores.
- **Dark mode.** The navbar's sun/moon button switches it and `useTheme()` keeps the choice in a `theme` cookie, so the server renders the right theme with no flash. `main.css` turns the slate and navy scales round under `html.dark`, so most components need nothing extra. Use `bg-surface` (not `bg-white`) for tables and cards, and `bg-brand` (not `bg-navy-700`) behind white text.
- **Advanced mode.** `useAdvancedMode()` works the same way, with an `advanced` cookie, off to begin with. The site calls it "Advanced stats". It shows what most people don't need: the "Every finish" graph on a regatta's page, and on a sailor's stats the wind table and how they do early and late in a regatta. What a rating is made of isn't part of it: only site admins get that, from `/api/manage/sailors/[slug]/rating-parts`. The switch is on `/settings`, or in the footer when logged out. To hide something else behind it, use `v-if="advanced"`.
- **Burgees.** Each team has one PNG burgee in the `burgees` table (one row per team, holding the image). It's served at `/burgees/{team-slug}`, with a plain grey pennant for teams that don't have one yet, and is shown next to the team name almost everywhere. The import downloads techscore's (see Importing real results). The seed adds none, so seeded teams show the pennant.
- **Venues** have `latitude` and `longitude`. A venue without coordinates gets no map or weather.
- **Races** are stored per division. In combined scoring, one start is every division's race with the same number.
- **Finishes** have one row per boat per race:
  - Inputs: `place`, `code`, `assigned_points`.
  - Derived: `points` and `explanation`.
- **Derived tables.** These are written only by `recomputeRegatta`, inside the same transaction as the change that triggered it:
  - `entry_results` (overall placement)
  - `entry_division_results` (placement per division)
  - `races.counted`
  - `regattas.entry_count` and `regattas.races_counted`
  - in team racing scored here, `team_rounds.counted` for a round that was ended early

  `computed_at` on the results tables is when a row's values last changed, not when they were last worked out.
- **Rotations.** `rotations` (one row per regatta: style and races per set) and `rotation_sails` (each entry's first sail in each division). The sail for any race is computed from these (`shared/scoring/rotation.ts`), not stored, and teams added later get the lowest free numbers. A regatta without a row uses the default: alphabetical order, sails 1 to n, up one sail every two races, with each division numbered on from the last in combined scoring (A 1–9, B 10–18). Finishes are stored by entry, so changing the rotation never changes scores. `rotations.two_fleets` is for a venue with two fleets of boats (FJs and 420s): A division starts in one and B in the other, with first sails for each, and they switch every so many races or after the races listed (the last of each day). A switch counts as a move, and a team goes on in the boat its other division would have moved to. Only with two divisions, and not in combined scoring, where they race each other. `rotations.sail_colors` has the colors the scorer gave the sails, by sail number and not by team, with a list for each fleet when there are two.
- **Posted rotations.** `posted_rotations` and `posted_sails` hold techscore's, with each boat's sail in every race, because real ones don't all follow a rule. Hosts can give sails colors there, and about 1 in 14 rotations has them (1 in 5 in 2026). They are the venue's own: at one venue a sail has the same color at 89% of other regattas within a year, and at different venues at 21%. Changing such a rotation here starts from its colors. `loadRotation` uses a rotation someone saved here first, then techscore's, then the seed's (`rotations.made_up`). With none of them the public page says no rotation has been posted; only the Races and Rotation editors use the default.
- **Team hub.** The `team_hubs` and `hub_*` tables, all private and separate from the ones above (see Team hub).
- **Team racing.** `regattas.scoring` is `team`. `team_rounds` and `team_races` hold the races, `team_race_penalties` the penalties, and `entry_results` each team's `wins`, `losses` and `ties` in place of `points`. Who sailed is in `races` and `rp_entries` like any other regatta's: `races` has a row for each of a team's three boats (A, B and C) in each race sailed, with no finishes. Those letters only tell the boats apart; they aren't divisions.
- **Team racing scored here** fills the same tables the same way, so the public pages and the rankings read both alike. What only a scorer here says is in `024_team_racing_scoring.sql` and `025_team_racing_places.sql`:
  - `team_races.entered`: what was typed in, each boat's place, code and points, and a winner decided by hand. The places, codes, result and the penalties in the race are worked out from it. `team_races.note` is public.
  - `team_rounds.ended`: over before every race was sailed. `counted` then says whether it still counts. A round that isn't `counted` and hasn't `ended` is a sail-off.
  - `team_rounds.places_from`: the first of the places its teams sail for, in a gold or silver group.
  - `regattas.qualifying_places`, `regattas.tie_orders` and `regattas.set_places`: how many teams go on from here, the orders of ties set by hand, and the places set by hand.
- **Wind.** `wind_days` has a row for each place and day regattas were sailed: the range of hourly speeds from 10:00 to 16:00, their average, the strongest gust and the direction (see Sailors' stats).
- **Placements.** Lists and profiles read the two results tables. Only the full-scores page reads `finishes`.
- **The schedule.** `schedule_events` has each event as each sheet lists it, and which regatta it is. `regatta_schedules` has what they say together about a regatta, and `regatta_schedule_teams` who has a berth, is waiting, or is out. `regatta_schedules.owned` means the regatta is only here because of the schedule, which may then change it. Entries are still who sailed: nothing from the schedule goes in `entries`. `server/db/queries/schedule.ts` answers questions about it: `comingForTeam` what's coming up for a team, `teamStandings` its place in given regattas, and `regattaSchedule` everything about one. `schedule_tabs` and `schedule_runs` are the readings' own.
- **Rankings.** `ranking_runs` has a row for each day that rankings were worked out for, and `team_rankings`, `sailor_rankings` and `pair_rankings` hold them. A team has a row for each list it's on, open or women's, fleet or team racing. `rating_changes` has what each regatta did to the rating of everyone who sailed it, saved with the first rankings that counted it. Only `npm run rankings` writes these, and every run is kept. The rankings, team and profile pages read them (`server/db/queries/rankings.ts`).

- **Championship corrections.** Who's in a national championship is worked out on each request and never stored. `championship_corrections` only has what a site admin says about a team or sailor in one: that they're in, or not going, and why. The seed and the import empty it.

### Scoring rules implemented (ICSA Procedural Rules, 8/7/26)
- **PR 22(a)–(b):** low point, so points equal place. A division score is the sum of its race scores. There are no throwouts.
- **Non-finishes:** DNC, DNS, DNF, RET, OCS, BFD, UFD, DSQ, DNE and RAF score fleet size + 1.
  - Standard scoring: fleet size is the number of entries.
  - Combined scoring (PR 21(a)(iii)): fleet size is entries × divisions.
- **Boats behind a penalty (RRS A6.1, A6.2):** when a boat that crossed the line gets one of those codes, everyone behind it is scored a place better. BKD, RDG and BYE move nobody. [Techscore](https://github.com/openwebsolns/techscore/blob/main/lib/regatta/ICSAScorer.php) does the same, and its results show it. `finishes.place` stays the order they crossed the line and `points` has the place scored, so everything but the Races tab reads places through `placeOf()` (`server/db/queries/sailorStats.ts`). Imported finishes have moved up already, and have no place with a code.
- **Missing boats:** a boat with no finish in a scored race is written back as an explicit DNC.
- **PR 22(c):** the regatta score counts only races every division has completed. Each division counts its first *k* scored races. Extra races are still scored and shown greyed out. Regattas with `count_all_races` (some imported older regattas) count every race instead.
- **PR 23(c)(i):** BKD, RDG and BYE score the boat's average over its other races in the division, rounded with .5 going up. `assigned_points` overrides the average. The result is never worse than the actual finish.
- **Assigned points on penalty codes** replace fleet size + 1, and only the boats that then beat it move up. They're never better than the actual finish. The import uses them where techscore gave a penalty other points.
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

### Team racing rules implemented (RRS 2025–2028 Appendix D, and PR 25)

For regattas scored here. One race is `shared/scoring/teamRace.ts`, round robins are `teamSchedule.ts`, and the standings are `teamRanking.ts`.

**One race (RRS D3).** Each boat scores its place, and the lower total wins. On equal points, the team without first place wins.

| Code | Scores |
|---|---|
| DNS, DNF, RET | 6, and the boats behind move up a place |
| OCS (didn't come back) | Place + 10 |
| NSC (didn't sail the course), DSQ | Place + 6 |
| PEN | Place + the points given |
| BKD, RDG | The points given |

More points can be added to any of these, or to a team's total. The scorer can also decide the winner, or a tie, by hand with a note. A race where nobody finished is a tie.

**The record.** Teams rank by races won, or by the share of races won (wins ÷ all races, as techscore has it) if they haven't all sailed the same number. A penalty on the record takes off wins and adds losses (two of each by default, PR 33(b)). Sail-offs aren't in it.

**Which rounds count.** A round still being sailed counts race by race. One ended early counts only if it's the first and at least 80% of its races were sailed (PR 25(c), RRS D4.3(b)). A regatta takes 6 races and 80% of a full round robin (PR 25(a)); the Races tab says when it's short, and finalizing asks first.

**Ties (PR 25(e)).** In order, until the tie is broken:

| Tie | Steps |
|---|---|
| For a trophy (1st to 3rd) or a qualifying place, and the teams have all met | Races between them; sail-off; points in races between them |
| The same, but they haven't all met | Sail-off; points against common opponents; a later sail-off |
| Any other | Races between them; points in races between them; the tie stands |

Races in a sail-off count among the races between the teams, though not in their records. When a step breaks part of a tie, the teams left start again at the top, without another sail-off. While a sail-off is called for but not sailed, the next step decides for the time being and the scorer is told. The scorer can set the order by hand instead, which holds while exactly those teams are tied. The sail-off can be:
- a sail-off round where every two of the tied teams raced, sailed after the last counted round any of them was in
- the races of a round that was cut short and doesn't count (PR 25(d)(ii))

Interpretations the rule text leaves open:
- "Most races won" and "fewest points" between tied teams are plain totals, even if some teams met more often. Points against common opponents are per race, since those teams have rarely raced equally often. A tied race isn't a win.
- A tie is for a qualifying place only if it's across the line (4th and 5th when four go on), or if a sail-off was sailed for it.
- A round is the first if none of its teams raced in an earlier one, so every pool of a regatta that starts in pools is. If nothing else counts, a first round below 80% does.
- A sail-off held although the races between the teams had already decided the tie counts as more races between them. One that only some of the tied teams were in doesn't count for the others.
- In a gold or silver group, teams rank among themselves on their whole record. Teams in no group take the places the groups leave, the best of them first: a team that has won everything stays 1st while four others sail for 2nd to 5th.
- The minimum for a regatta counts pairs of teams that have met, so a second race between two teams doesn't add to the 80%.

**Places set by hand.** A record can't show who won a bracket: at one regatta in 2025 the winner of the final had the worse record. So the scorer can give any team its place, with a reason that's shown to everyone, and the others take the places left. Techscore has the same, and at least 34 of the regattas below used it.

**Checked against techscore.** Each of the 673 team racing regattas copied from techscore was ranked again as if it had been scored here, with every later round for the places the form fills in.

| | Every team in the same place | Teams in the same place |
|---|---|---|
| Since August 2024, when PR 25(e) got its present order | 135 of 140 (96%) | 1,049 of 1,064 (99%) |
| All, since 2012 | 586 of 673 (87%) | 4,828 of 5,064 (95%) |

The five since August 2024:
- Friis 2025 was a bracket, so its places have to be set by hand.
- McCarthy 2025 and Mystic Lake 2025 have ties techscore leaves standing and the rule breaks: by starting again after a partial break, and by common opponents.
- McCarthy 2026 has two teams level that the races between them separate, and Salve 2026 two the other way round from their records, with no reason given.

The other 82 are older: 38 with a tie broken differently (earlier rules could put the sail-off first), 18 with places set by hand, 8 not in order of record, 6 with a record that doesn't follow from the races and penalties, and 12 others, such as those that started in seeded groups.

Techscore itself ranks by the share of races won, then races won between the tied teams, then points between them, in `lib/regatta/ICSATeamRanker.php` of [its source](https://github.com/openwebsolns/techscore). It doesn't start again after a partial break, and treats a tie for a trophy like any other.

## Team hub

A team's private side: chat, events and a calendar. A team manager (or a site admin) turns it on under Team hub on the team's manage page (`/hub/{team}/manage`), which they reach from Manage on the public team page or, for managers, from the team's name in the header. Until then nobody else sees any sign of it, and `/hub/{team}` is a 404. Turning it off hides everything and deletes nothing.

**Who gets in.** The team's managers, plus sailors whose record is linked to an account and who are on the team's roster for the latest season (or one set up for a coming season), or were on the one before and haven't graduated. This is worked out on every request from `team_managers`, `roster_entries` and `sailors`, not stored, so access ends when someone leaves the team. A manager can also remove a sailor from the hub on the Manage tab (`hub_removed_sailors`). Site admins don't get in unless they're on the team. Everyone else gets the same 404 whether the team has a hub or not.

**Chat.** Managers create, rename and archive channels. A channel is for everyone or for chosen people. A manager who isn't in a private channel sees its name and members and can edit it, but can't read it. People edit and delete their own messages; managers can delete anyone's in channels they can read. Archived channels stay readable. The list has the channels with the latest messages first, with what was last said and how much is new.

*Pings.* `@` and someone's name pings them, and `@everyone` all who can read the channel. The server finds them in the text (`shared/utils/pings.ts`): a full name, or a first name only one reader has. Two people with the same full name are both pinged. Someone who can't read the channel isn't, and the name stays plain text. `hub_message_pings` and `hub_messages.pings_everyone` have them. Editing a message changes who it points out, and notifies nobody again.

A regatta has two chats: one for its roster and the team's managers, like any event's, and one for only the sailors going (`hub_channels.sailors_only`). A coach can't read that one, even on the roster, and neither can a manager who isn't one of the sailors going. A captain who sails there can. `isSailorGoing` in `hub.ts` decides it. It's made when one of them first opens the event, unless the team's managers are all captains, and starts once the regatta is published.

**Events.** Managers add practices, meetings and so on, optionally repeated on some weekdays (each copy is its own event). Regattas the team hosts, has a berth in on the season's schedule, or is entered in are added when someone opens the events (this season's and the next's), and show when to report. If the team drops out or the regatta is called off, it stays and says so. Managers add others, like ones the team is an alternate for, with Add regatta. A regatta's name and dates always come from `regattas`; the hub only adds when and where to meet, notes and the roster. Everyone on the team sees every event. Each event has a roster (everyone, or chosen people, with or without accounts) and a chat for the roster and the team's managers. Dates and times are the team's local time, shown without a time zone. That goes for "today", for when a practice has begun, and for when reminders go out. `shared/utils/teamZone.ts` says which zone a team is in: its conference's, with the schools listed that this is wrong for. A new team outside its conference's zone has to be added there.

**Practices.** Two settings apply to practices only, both on for a new one and both changeable later:
- *RSVP* (`hub_events.asks_rsvp`): everyone on the roster has to say going, maybe or not going, and can change it until the practice is over. Coaches (by their role on the Manage tab) count as going until they say otherwise; captains and managers have to answer like everyone else. Answers belong to accounts (`hub_rsvps`), so someone without one shows under No answer. Practices in the next 7 days that you haven't answered are counted on the Events tab. The whole team sees who answered what.
- *Pairs* (`hub_events.has_pairs`): managers put people from the roster into skipper/crew pairs (`hub_pairs`), by typing a name into a box, dragging, or clicking a name and then a box. After a typed name the cursor goes on to the next box. Anyone but those who said they're not going can be placed, and people who said maybe or haven't answered look different. Someone who later says they're not going stays in their pair, crossed out, so the managers see the gap. Each move is saved on its own under a lock on the event, so two managers can work at once. `shared/utils/pairs.ts` has the rules, used by both the page and the server.

**Attendance.** Once a practice has started, a manager marks who was there: there, late, missed or excused (`hub_attendance`). The list starts from the answers (going is there, anything else is missed), so only the exceptions take a tap.
- Nothing is recorded until it's saved, and a practice nobody has marked counts for nobody. So does a person left out of a marked one. Taps that haven't been saved stay on the device.
- What's saved is a list of its own. Someone joining or leaving the roster or the team later doesn't change it.
- Late counts as having come. Excused doesn't count either way: it's left out of the "of 10". Coaches aren't marked.
- `hub_events.attendance_version` goes up with every save. When two managers save at once, the second is told, and keeps their own taps over the other's marks.
- Managers see everyone's. Sailors get only their own from the server, on the practice and on the Attendance tab.

**Reminders.** On a practice that asks for an RSVP, a manager can remind everyone on the roster who hasn't answered, on their devices and by email, as each of them chose. The page says who that won't reach: people without an account, and people who get these neither way (it doesn't say whether they turned them off or never confirmed their address). It only puts rows in `notifications`, so quiet hours, what people turned off and the last check before sending all apply, and someone who answers before it goes out doesn't get it (see Notifications). `hub_reminders` remembers each one: at most 3 per practice, 24 hours apart.

**Cars.** Any event can have them (`hub_events.cars`), off to begin with. Either everyone picks their own seat, or the managers fill the seats; managers can move people either way. Anyone on the roster can add one car of their own and change or remove it. Managers can do that for anyone, or for a rental that's nobody's and may not have a driver yet. The seats are for passengers, and the driver has their own.
- A person has one place per event (`hub_car_people`): a car, or "getting there another way". Everyone else on the roster is listed as without a seat, unless they said they're not going.
- Every change locks the event's row first, so the last seat goes to one person and the other is told it's full.
- A place counts only while its person is on the roster and hasn't said they're not going. Someone who changes their mind gets it back if nobody has changed the cars since.
- A car can't have fewer seats than passengers. Removing one with people in it asks first, and is refused if someone got in meanwhile.
- `hub_cars.leaves_day` counts from the event's first day (-1 is the day before), so moving the event moves its cars.
- Copying an earlier event's cars leaves out the ones already there and those whose owner isn't coming.
- Turning cars off hides them and keeps them. At a coming regatta a manager can add one while they're off, which turns them on.
- While a regatta is being planned (below), only the managers see its cars, and the people in the draft of its lineup can have a seat too. They keep it when it's published.
- Everyone has the same car both ways. `trip` in both tables leaves room for going and coming back to differ.

`shared/utils/cars.ts` has the rules for seats, used by both the page and the server.

**Planning a season.** Managers have a Plan view on the Events page, and a lineup on every regatta's event. It's all private to the team.
- *Lineups* (`hub_lineups`, `hub_lineup_seats`, `server/db/queries/hubLineups.ts`): who skippers and crews in each division for each boat the team has a berth for, and the reserves. How many seats there are comes from the regatta, its boat and the schedule. Where those don't say, a manager can. "Same people as" copies the RP or lineup of an earlier regatta.
- *Prepare everything, then publish it once* (`hub_events.planning`, `hubPublish.ts`). Until a regatta is published, its lineup, roster, cars, notes, chat and meeting time and place are for the managers alone. Sailors see that the regatta is on the calendar with what's public about it, and "Roster not picked yet". `visibleEvents` in `hubEvents.ts` takes the rest out for them, and `isOnRoster` in `hub.ts` counts nobody as on the roster yet. The team's other kinds of events are seen as soon as they're made.
- *After that* the roster, cars, notes and meeting place show right away when they're changed, and only the lineup has a draft: what the team sees is a copy. No sailor's page, calendar or email says anything about changes to it. Publishing puts everyone in the lineup on the roster and takes those it drops off. Publishing an empty lineup takes it down. A regatta can be published without a lineup, with only a roster.
- *Who's told* is whoever has a new place, another place or none any more, and nobody else, not even the rest of the boat. The first time, that includes the people on the roster who aren't in the lineup. It goes with the notifications about rosters. Someone moved twice before it goes out gets one, about where they ended up. Someone taken out before then gets none.
- *Two managers at once.* Every choice is saved by itself under a lock and says what it replaces, so it's refused if someone else changed that seat meanwhile. Publishing, copying and changing the size say which version they saw (`hub_lineups.version`).
- *Two copies of a regatta* that are joined keep both's messages, each in the same kind of chat, and one whole lineup: that of the event that stays, unless nobody is in it (`server/db/schedule/join.ts`).
- *Weekends* (`hub_availability`): sailors tick the weekends they can't make at `/hub/{team}/weekends`, with a reason if they like. Managers can answer for anyone, with an account or not. Only the managers and the sailor get to see answers and reasons. A weekend is a Monday to Sunday week, by its Saturday. Someone who hasn't answered is counted as "no answer", never as free.
- *The Plan view* (`hubSeason.ts`, `shared/utils/planWeekend.ts`) has each weekend to come: its regattas, when to report, the drop deadline, who sails in which boat as the lineups stand, how many of the weekend's seats are filled, and who isn't sailing. A regatta's own page leads back to its weekend there and across to the others. It warns about more seats on one day than sailors who might come, someone down for two regattas at once, someone who can't come or left the team, and a drop deadline within two weeks without a full lineup. Dropping a regatta is done with whoever keeps the schedule, which it links to.

**RP that's missing.** `shared/utils/rpGaps.ts` finds the races a team sailed without a skipper or crew named. The regatta's event shows it to the managers once racing starts, and the regatta's Manage tab shows whoever scores it which teams it's missing for, again before they finalize. It's due before protest time ends on the last day. That has no clock time here, so the event links to the notice on protest time if techscore has one. The RP editor can start "From the lineup". Techscore's RP mostly arrives after the last scores: of the regattas in fall 2026, about 60% had it within a day and 90% within three. So for those the to-do list asks on the last day, then not again until three days after, and the event says when techscore was last read.

**To do.** What's left for a manager is at the top of the Events page (`server/db/queries/hubTodo.ts`): RP that's missing, answers a practice in the next two days still waits for, lineups for the coming week that aren't published, drop deadlines, and sailor claims and requests. Sailors get one line there while they have weekends to answer. Nothing is stored: each line goes away by doing what it says. The home page has one line for each team.

**Live updates.** While a hub page is open, the browser holds one connection to `/api/hub/{team}/stream` (server-sent events). Everything is written with ordinary requests, then announced on the stream (`server/utils/hubStream.ts`). A change to a lineup's draft or to someone's weekends is announced to the managers only (and to the sailor whose weekends they are). Who can read a channel is checked again for every message sent, so an open page stops getting messages as soon as its user loses access. The connection ends every 10 minutes and the browser reconnects, because Railway cuts any request at 15; after each reconnect the page fetches what it missed.

The list of open connections is in the server's memory, so **run one instance of the site**. With more, messages would only arrive live for people on the instance that took them (others would see them on their next reconnect). To scale out, pass the events between instances in `sendToHub`, e.g. with Redis.

Members are told about practices to answer, events that are moved or called off, events they're put on the roster of, their place in a lineup, and chat messages (see Notifications).

**In people's own calendars.** "Add to calendar", on a hub's Events page and on the profile, gives everyone a private address for Google, Apple, Outlook or any other calendar to subscribe to: `/calendar/{token}.ics` (`server/routes/calendar/`, `server/calendar/`, `server/db/queries/calendar.ts`).
- *What's in it* is worked out on every request from what its owner may see at that moment, so leaving the team empties it. Managers get everything the team has. Sailors get what they're on the roster or in the published lineup for, with their seat, and regattas nobody has been picked for yet. A team with its hub off, or that never turned it on, has only its regattas, from the public schedule. A calendar with nothing in it says why in its description, and so does the page.
- *Times.* A practice is a moment, written in UTC. Hub times have no zone, so `shared/utils/teamZone.ts` says which one a team is in, by conference, with the exceptions listed. A new team outside its conference's usual zone has to be added there. A regatta takes whole days, with the time to meet or report in its title, since that's local to the venue.
- *Changes.* Each event keeps its `UID`, and `LAST-MODIFIED` and `SEQUENCE` go up when the event, its regatta or the schedule does. A regatta that's called off, or that the team has dropped out of, is `CANCELLED`. An event that's deleted is gone from the feed, and programs remove it.
- *The token* is a random key from `calendar_feeds` and a signature made with `NUXT_BETTER_AUTH_SECRET`, so the table alone gives nobody's calendar away. "Get a new one" replaces the key, which ends the old address. Changing the secret ends all of them. The handler never throws, because an error that's thrown is logged with its address. A host's own access log may still have it.
- Answers have an `ETag`, and one calendar can be asked for 120 times an hour. Google decides for itself when to look again, usually every several hours, and the page says so.

What sailors someone follows are doing isn't in it: before a regatta only their teams are known, and a team may be at four in one weekend.

**On phones,** where most people open it (below Tailwind's `md`, 48rem), the hub looks like an app. The site's header becomes the team's, and its menu starts with the hub's own links. The tabs are at the bottom of the screen, and a chat fills the screen. Text and buttons are larger there: `text-ui` and the `.hub` block in `main.css`. Use `text-ui` rather than `text-[13px]` in anything the hub shows. Enter makes a new line on a touch screen and sends with a keyboard. A half-written message is kept while someone looks elsewhere in the hub.

**On wide screens** (from Tailwind's `lg`, 64rem) the tabs are a sidebar that stays in view (`HubHeader.vue`, in the `.hub-page` grid in `main.css`). It has the views of the events under Events, and links to the public team page, notifications and your other teams' hubs. It takes 12.5rem from the page, so a hub page that wants two columns side by side waits for `xl`. In between, all of it is one row above the page.

**As an app.** The hub's pages have a web app manifest (`public/hub.webmanifest`, `useHubApp`), so it can be put on a phone's home screen or installed on a computer, as CrowsNest. It starts at `/hub`, which goes on to your team. The whole site is in its scope, so logging in and links to regattas and profiles stay inside the app. Chrome and Edge get an "Install the app" link with the hub's tabs, or in its menu on phones; on iPhones it's Share, then Add to Home Screen. The number of new messages is on its icon, where the phone shows that. It needs a connection: nothing is cached.

Not built yet: notifications about cars, and file attachments (need object storage).

## Notifications

People are told things on their phone or other devices (push), and by email. Each can be turned off for each way, or a way altogether, at `/hub/{team}/notifications` and on `/settings` (`NotificationSettings.vue`).

| Kind | Says | Push at first | Email at first |
|---|---|---|---|
| `pings` | Someone pinged you, or everyone | on | – |
| `messages` | Any other message in a channel you can read | on | – |
| `practices` | A practice asks whether you're going, once more the day before if you haven't answered, and when a manager reminds you | on | on |
| `changes` | An event you're on is moved, has another place or is called off | on | – |
| `rosters` | You were put on the roster of an event or regatta for chosen people, or your place in a published lineup changed | on | on |
| `claims` | Your sailor claim or request to manage a team was decided, or one is waiting for you: claims for the team's managers, requests for them and site admins | on | on |
| `feedback` | For site admins: someone wrote from the contact page. Nobody else sees the switch | on | on |
| `my_results` | A regatta you sailed is final | off | off |
| `followed_results` | A regatta that sailors you follow sailed is final | off | off |

- **Not twice.** What someone's device tells them isn't emailed too, unless they tick Email for it themselves. Once they have no device any more, the emails come again. `notificationChoices` in `shared/utils/notifications.ts` decides, from what they chose (`notification_opt_outs`, one row per person, way and kind) and whether they have a device.
- **One channel** can be made quieter than that under its Details: only pings, or nothing (`hub_channel_mutes`). It can't be made louder.
- **Right away:** chat and `changes`, from the request that made them (`server/utils/push.ts`, `server/utils/eventNews.ts`), at any hour. A change goes to those on the event who didn't say they're not going, except the manager who made it. Only another day, start or place counts, and not while a regatta is being planned or once the event has started.
- **Everything else** is found by a job, for both ways together (see The job).

### On devices

It's web push, which works with the site closed too. It's off on a device until someone turns it on there, in the hub or on `/settings`. It costs nothing and needs no account anywhere, only a pair of keys:

```sh
npx web-push generate-vapid-keys     # once
```

| Variable | |
|---|---|
| `NUXT_PUSH_PUBLIC_KEY`, `NUXT_PUSH_PRIVATE_KEY` | The pair. Without both, the site offers no notifications. Keep them: with other keys, everyone has to turn them on again. |
| `BETTER_AUTH_URL` | The site's own address, which tells the push services who is sending. Apple wants an https one. |

To set it up, run `npm run db:migrate` (`041_push.sql` and `042_pings_and_push.sql`; the version of the site from before works with them), deploy, then set the keys. Browsers only allow notifications on https pages and on `localhost`.

- **Who gets a message** (`server/utils/push.ts`, `server/db/queries/push.ts`): everyone who can read the channel at that moment, by the same rule as the live updates, except the author and people who turned it off. That's per person, for all their devices.
- **Reading it somewhere else.** Whoever has the hub open gets 5 seconds to read the message there first. If they do, their phone stays quiet. That means a chat left open and visible on a computer counts as reading.
- **No quiet hours** for chat and changes. Phones have their own.
- **One notification for each channel,** with its last four messages, and one for each event, with the latest about it (`public/hub-sw.js`). A phone that was off gets the last of each, if it's on again within two days.
- **Tapping one** opens its page in a hub window that's on a list or a chat, or in a new one. A window that may have something half filled in is left alone.
- **A device belongs to its login** (`push_devices.session_id`), so logging out, a new password and deleting the account end its notifications. A login that only runs out doesn't, or someone who hasn't opened the hub for a week would stop hearing from their team. The browser says where it is again each time the site opens (`usePush().keep`), since its address can change.
- **iPhones and iPads** need iOS 16.4 and the hub on the home screen. People have to log in again there.
- **Where they're sent** comes from the browser, so only the browser makers' push services are accepted (`server/push/services.ts`). A new browser with its own service has to be added there.
- **Failures** are tried twice more, 2 and 15 seconds later. A device that's still "gone" then is forgotten. Google's service can say that about a browser that turned them on seconds ago, which is why once isn't enough. Others are in the server's log. A message on its way when the server restarts is lost; it's still in the chat. What the job sends is tried again like an email.

### Email

The site sends email through [Amazon SES](https://aws.amazon.com/ses/), over its HTTPS API because many hosts block SMTP. Everything calls `sendEmail` in `server/utils/email.ts`; `server/email/ses.ts` has what's particular to SES: the request, its signature (with `aws4fetch`) and what the errors mean.

| Variable | |
|---|---|
| `NUXT_EMAIL_ACCESS_KEY_ID`, `NUXT_EMAIL_SECRET_ACCESS_KEY` | An access key of an AWS user that may only send email (below). |
| `NUXT_EMAIL_REGION` | The AWS region where the domain is verified. `us-east-1` if it isn't set. |
| `NUXT_EMAIL_FROM` | Who emails are from, e.g. `CrowsNest <notifications@mail.example.com>`. The domain must be verified in SES. |
| `BETTER_AUTH_URL` | The site's own address. Every link in an email starts with it, never with the request's `Host`, which anyone can make up. |
| `NUXT_BETTER_AUTH_SECRET` | Also signs unsubscribe links and calendar addresses, so changing it breaks the ones already given out. |
| `NUXT_EMAIL_NOTIFICATIONS` | `true` or `false`: whether this server sends notifications. Empty means yes in production and no in development, since a development server may be connected to the real database. |
| `NUXT_EMAIL_API_URL` | Only for testing against a stand-in for SES. |

**Without a key** the site works as it did before there was email. Production has no "Forgot your password?" link and no settings for emails, and `/forgot-password` says that the site can't send email yet. Development prints each email to the console, links included.

**Setting it up:**
1. In the [SES console](https://console.aws.amazon.com/ses/), pick the region at the top, then make an identity for a domain, preferably a subdomain such as `mail.example.com`. Add the 3 CNAME records it shows (DKIM) to the domain's DNS and wait until it says Verified. A DMARC record is worth adding too: `_dmarc.mail.example.com`, TXT, `v=DMARC1; p=none`.
2. Leave open and click tracking off: it sends every link through another address, password links too, and the privacy page says there's none. SES does none by itself, but setting up its Virtual Deliverability Manager turns on "engagement tracking" unless you say no there, and a configuration set can do it too.
3. Ask for production access (Account dashboard), as transactional email. AWS answers within a few days. Until then the account is in the "sandbox": 200 emails a day, one a second, and only to addresses you've verified in SES. Password resets to those work, but don't expect notifications to: the first one to anyone else is refused and holds up the rest.
4. In IAM, make a user without console access and give it this policy and nothing else. Then make an access key for it.
   ```json
   { "Version": "2012-10-17", "Statement": [{ "Effect": "Allow", "Action": "ses:SendEmail", "Resource": "*" }] }
   ```
   To narrow `Resource` down to the domain's identity, wait for production access: in the sandbox SES also checks it against the recipient.
5. Run `npm run db:migrate` against the site's database (`023_notifications.sql`). The version of the site from before works with it.
6. Deploy, with `BETTER_AUTH_URL` set to the site's address.
7. Set the two halves of the key, `NUXT_EMAIL_FROM` and, if it isn't `us-east-1`, `NUXT_EMAIL_REGION`, and restart. If one is missing, the server says which when it starts. The first run of the job records everything there is as already known and sends nothing.

SES costs $0.16 per 1,000 emails on the Essentials plan, which new accounts start on, with nothing to pay when none are sent. The daily quota and the emails a second an account may send are on the Account dashboard, and grow with use. When the quota is used up, or AWS pauses the account, notifications wait for up to two days; a password reset is not tried again. If it only goes too fast, it waits a few seconds and tries again.

An address that doesn't exist, or whose owner marks an email as spam, goes on the account's suppression list, which is on by default. SES then takes emails to it and doesn't send them, so here they look sent. If someone says nothing arrives, look for their address under Suppression list in the console, where it can be removed.

**Accounts.** "Forgot your password?" sends a link that works once, for an hour. The answer is the same whether or not the address has an account. A new password logs out every device, and proves the address. Registering sends a link to confirm the address, which works for a day; nobody has to use it to log in, and it can be sent again from `/settings`. Limits: 3 reset requests a minute from one visitor and 5 emails an hour to one account, and 3 confirmation links an hour.

**Notifications** go only to confirmed addresses, so accounts from before there was email get none until they confirm on `/settings`. Every one ends with a link that stops that kind of email, and has the headers for a mail program's own Unsubscribe button. The link holds a signed token, works for a year and needs no login. Opening it only shows a page, because mail scanners open links; the button on the page does the rest. To see what was sent, and why something wasn't: `SELECT * FROM notifications ORDER BY found_at DESC` (`via`, `status` and `error`).

Everything user-written is escaped in one place, `server/email/letter.ts`. Nothing else makes HTML.

### The job

A job inside the site's server works them out every 5 minutes from what the database says (`server/notifications/job.ts`), because the sync writes results from another machine. Each run:
1. **Finds what's new** and writes a row in `notifications` for each person, way, kind and thing, which is the table's key. A thing is therefore told once, even if a regatta is reopened and finalized again. If that's switched off the row is `skipped`, so turning it back on doesn't bring a backlog.
2. **Sends what's due**, one email or push per person and kind with everything that's waiting (`letters.ts` and `notices.ts` have the words). It checks again that it's still true and that they may still see it: a hub's details go only to people who can open that hub at that moment.

`server/notifications/rules.ts` has the rules:
- **Old news is never sent.** Results count for 7 days after a regatta's last day, and anything else for 2 days. `notification_news` remembers when the job first saw a regatta final, so following someone or linking a sailor doesn't bring results from before, and neither does importing old regattas.
- **Bundling.** News waits until no more has come for a while (an hour for followed sailors, 10 minutes for practices and rosters), so a weekend of finals or 20 repeated practices is one.
- **Practice reminders** aren't sent within 12 hours of the last notification about that practice, whether that was the first one or a manager's reminder.
- **Quiet hours.** Nothing goes out between 22:00 and 8:00 where the person's team is (`NUXT_TIMEZONE` for people on no team), except claims and requests.
- **Failures** are tried 5 times over about 3 hours.
- **Second copies** are rare but possible. SES can't tell that it's been given the same email before. So when its answer never comes, it has an error of its own, or this server stops before noting that an email went out, that email is tried again and may arrive twice.

A MySQL lock keeps two servers from running the job at once.

## Visits

Visits are counted with [PostHog](https://posthog.com), without saying who came. What may be counted is a promise on `/privacy` ("Counting visits") and in the one-line notice, so change those first if you change this.

| Variable | |
|---|---|
| `NUXT_PUBLIC_POSTHOG_KEY` | The project's token (Settings > Project). It's public. Without it nothing is counted and no cookie is set. |
| `NUXT_PUBLIC_POSTHOG_HOST` | `https://us.i.posthog.com`, or `https://eu.i.posthog.com` for a project in the EU. |

In the project's settings, set **IP data capture** to discard, because the privacy page says the address isn't kept. The city and country are still worked out.

- **Who.** The server gives each browser a random number in the `visitor` cookie (`server/middleware/visitor.ts`). It's set by the server because Safari deletes cookies that scripts set after a week. It lasts a year and is never connected to an account.
- **What's sent** is a list in `shared/utils/visits.ts`, and everything else PostHog's script collects is taken out before it leaves the browser. Addresses go without what follows the `?`. In the hub, under `/manage` and in `/admin` only the kind of page is sent (`/hub/:team/chat/:channel`), so a new private page somewhere else has to be added to `isPrivate`.
- **In PostHog** pages are `$pageview` with the address in `$pathname` and the kind of page in `page_kind`, which is the one to group by to see what people use. `countUse` counts what has no page of its own. Autocapture, recordings and person profiles are off in the code, whatever the project's settings say.
- **Who isn't counted:** site admins while they're logged in, browsers that send Global Privacy Control or Do Not Track, and those where someone switched it off on `/privacy` (the cookie then says `off`). Many ad blockers block PostHog, so the real numbers are higher.
- **The old crowsnest** at crowsnest.club knows who people are and sets PostHog's own cookie for the whole domain. This site never reads it, even with the same project: see `persistence` in `useVisits.ts`. In a shared project, filter by `$host`.

## Rankings

`npm run rankings` ranks teams, skippers, crews, skipper-crew pairs and singlehanded sailors by strength from the last 4.5 years of results, with separate team racing lists. It's written in Python and explained in [ratings/README.md](ratings/README.md): how it works, how accurate it is, how to set it up and how to read the code. The site shows whatever has been saved. To start:

1. Apply `020_rankings.sql`, `021_rating_changes.sql` and `022_singlehanded.sql` (`npm run db:migrate`) **before** deploying the site's code: team pages and profiles read their tables, and fail without them.
2. `npm run rankings`. Until then the rankings pages say there are none yet, and profiles leave them out.
3. `npm run rankings -- --since 2010-03-16`, once, to fill in past weeks for the history charts and what past regattas did to each sailor's rating. That's five weeks after the first results: before it, no more than 4 skippers had the races to be ranked, and ratings are measured from the average of those.
4. Turn on the weekly timer.

Merge duplicate sailors first (below): two profiles for one person split their results.

## National championships

`/championships` puts together three things, each in its own file in `shared/championships/`:

- **`rules.ts`: how many places each year had and who they went to**, with a link to where each rule was read. Through fall 2019 every place belonged to a conference and went down the order of finish at its championship. Since fall 2021 each conference's champion has a place (the first two, in fleet racing) and a selection committee gives out the rest, the at-large ones.
- **`part.ts`: which regatta is which**, from its type, scoring and season, who's entered and its name. Techscore's types are often wrong: conference championships are down as national ones or as ordinary regattas. The few regattas nothing tells apart are listed in `EXCEPTIONS`. `part.fixture.txt` has every regatta from spring 2010 to fall 2026 that is one, or is named like one, and the part it played, so a change that breaks an old year fails a test.
- **`build.ts`: what follows from the results.** Once a championship is here, its entries say who was in it, and the conference championships say how. Before that, whoever has earned a place is listed, along with the regattas that decide the others.

It never guesses. A championship without rules here (spring 2010 and 2011, team racing in 2019, fall 2019, spring 2021 apart from singlehanded, and the Kennedy Cup before 2026) shows who was there and where they finished in their conference. Someone the rules and results don't explain is "Not known". When a conference champion isn't in the field, nothing says why.

**Each summer,** add the next school year to `RULES`. If the championship conditions haven't changed it's one line, like 2025's, plus the days the at-large teams come out. Until then the page says that year's rules aren't here yet. New regattas need nothing, unless one has a name `part.ts` can't place.

**Site admins** use the form under the championships to add at-large teams before the championship is on the site, take off a team that turned its place down, or say how someone got in. What they write is public.

## Merging sailors

Techscore starts a new profile when a sailor transfers, and duplicate accounts make second profiles at the same school. In its database the profiles share a `student_profile`, but its public site doesn't show that: each sailor page has its own `id`, and `external_id` is empty on newer ones. So nothing can link them for certain, and an admin decides at `/admin/sailors`.

**Suggestions** (`shared/utils/duplicates.ts`) are records with the same name (ignoring case, accents and punctuation) and the same class year, or one close to it: up to 4 years apart at one school, 1 across schools. Pairs that were at two regattas at once, are of different genders, are both linked to accounts, or raced more than 8 years apart are left out. In the results up to fall 2026, about 700 pairs share a name and class year, while names that match with class years 5 or more apart (chance) come to about 10 to 30 pairs per year of gap, so nearly all of the 700 are one person. "Different people" stops a pair being suggested (`distinct_sailors`).

**Merging** (`server/db/mergeSailors.ts`) moves everything of one record to the other: races, rosters, followers, claims, a linked account, and what team hubs have about them: places on rosters and in lineups, and weekends they can't make. The merged record moves from `sailors` to `sailor_merges`, so nothing else has to know about merges: its address redirects, and the sync gives its new results to the sailor kept. The kept record's name and address stay. The class year is the one on the record raced under last, and the team is the latest. If one of the records is linked to an account, the name and class year its owner set win. Two records that sailed in the same race, or are linked to two accounts, can't be merged.

**Undoing** gives each record its own back. `rp_entries.recorded_as` says which record a race came in under, including races synced after the merge. RP saved by hand on this site after the merge stays with the kept sailor.

`npm run db:merge` does the same from the command line for the pairs in `server/db/knownDuplicates.ts`; it can be run again and skips ones already merged or not in the database. `npm run db:import` makes the merges again after replacing the sailors.

## Rosters
Managers fill in a season's roster on the hub's Manage tab (`server/db/queries/rosters.ts`, `shared/utils/roster.ts`):

- **Copy the last one.** A season with nobody on it offers the last roster there was. People who have graduated or sail for another team now are listed, and not ticked.
- **Pick from the team's sailors**, whoever sailed most recently first, without those who have probably graduated until asked. Someone has left once their class year is over, unless they've been on a roster since (a fifth year), or, without a class year, once four academic years have gone by.
- **Add by name**, one or a pasted list: a name a line, or cells from a spreadsheet with the columns in any order, with a header or without (`shared/utils/rosterPaste.ts`). The list is read in the browser, and only names and class years are sent. Emails are never stored or sent.

Names are looked up before anything is saved, and the manager sees who each one is: a teammate of that name is chosen, anyone else it could be (a nickname, another class year, a namesake on another team) has to be, and the rest are new. A new person gets a sailor's record, on the site for everyone to see like any other. The lookup is done again under a lock when they're saved, so two managers with the same list don't make everyone twice, and the sync gives the record techscore's key when they first race (see Importing real results).

A sailor from another team changes teams when they're put on a current or coming roster, unless their old team has them on one too: then their next race decides. Taking them off again sends them back.

## Accounts and permissions

Registering and logging in use Better Auth (email and password) at `/api/auth/**`, on the same MySQL pool. Anyone can register. What they can then do depends on their roles:

| Who | Can |
|---|---|
| Site admin (`site_admins`) | Everything below, for any team or regatta. Adds seasons, merges sailors, puts right who's in the national championships, decides any sailor claim or request to manage a team, and reopens final regattas. |
| Team manager (`team_managers`: coach, captain or manager) | Edits the team's season rosters and managers, approves claims on the team's sailors, decides requests to manage it, edits RP for the team's entries in any regatta, creates regattas, and scores the ones the team hosts. |
| Regatta scorer (`regatta_scorers`) | Edits that regatta's details, teams, scorers, races and penalties, and finalizes it. Whoever creates a regatta becomes its scorer. |
| Any signed-in user | Edits their own name and class year, deletes their own account, claims one sailor profile ("Link it to your account"), and asks to manage a team (see Asking to manage a team). A manager of the sailor's current team approves the claim, which sets `sailors.user_id`. The number waiting is beside the manager's name in the header (`Me.claimsWaiting`), and the claims are on their profile and the team's Manage tab. |
| Anyone | Follows sailors. Without an account they're kept in the browser. |

**Deleting an account** is at the end of `/settings`, and always asks for the password (`deleteAccount.ts`). What was only about the account goes with it by foreign key. What others rely on stays as if its owner had never had one: results, and the sailor's places in the team's hub, which are kept by `sailor_id`, so the record can be claimed again. Chat messages stay without an author. Answers about practices go, and someone who wasn't going is taken out of that practice's pairs and cars, since without the answer they'd show up in them again. People in a hub without a sailor record, such as coaches, are there by `user_id` and disappear from it. The only site admin can't delete their account; a team's last manager can, after a warning. A column that says who did something is emptied, so it can't also mean that nobody did: `regattas.made_here` is what keeps the sync off a regatta made here.

**After registering** comes one question, `/welcome`: do you sail, coach or run a team, or follow sailors? Each answer is one more screen, every screen can be skipped, and then it's on to wherever they were going (`?next=`), or the home page. It isn't asked again; the profile links to it.
- *Sailors* see the records that could be theirs, by the name on their account (`shared/utils/ownRecord.ts`: middle names, accents, short forms like Matt and Matthew, half of a double last name), and can search for others. Never one that's linked to an account. Picking one makes the claim described above. Of the sailors in college in fall 2026, by their own names, 94% get one suggestion, and for 98% the first is right.
- *Coaches*, captains and team managers pick their team and ask to manage it (see below).
- *Everyone else* follows a few sailors, by name or from a team's roster. Those followed in the browser before are already there.

Sailors and followers are offered the emails about results, which are off until then. The answer is kept in `profiles.started_as`, only for the home page to know what to suggest.

**What's next.** The top of the home page has a line for each thing that's next, and only for those there are (`WhatsNext.vue`, `server/db/queries/next.ts`, `shared/utils/nextUp.ts`):
- *Practice*: the next one they're on the roster for, with the hub's own answer buttons. A manager sees the team's next, with how many are going and how many haven't said.
- *Regatta*: the team's next one, when to report, and whether they're in the lineup or on the roster. A sailor doesn't see one whose roster or lineup is without them. When there are several that weekend, it's one they're known to be in, or the first with a count of the others. While they race it has the team's place.
- *Following*: the next regatta of up to three teams with sailors they follow. Until a team says who sails, they "may sail".
- *Result*: their own last regatta. The rest are on their profile.
- What waits for them: other practices to answer this week, what else there is to do for each team (see To do under Team hub), sailor claims and requests to manage a team. Someone who hasn't finished setting up gets a link to the step that's left.

Practices and rosters are private to the team, so this comes from `/api/me/home`, which is never cached, and not from the lists the page shows everyone.

**Asking to manage a team.** At the bottom of every team's page is “I coach this team” (`AskToManage.vue`, which can go on any page), for coaches, captains and team managers: a role and a note about how to tell. Requests are in `team_requests` (`server/db/queries/teamRequests.ts`), one open per person and team. Site admins decide them at `/admin/requests`, and so can the team's managers on its Manage tab; both have them on their profile and in the count in the header, with what helps to tell whether they're real: the address and whether it's confirmed, how many others on the team have one at the same school, the sailor and teams the account has, how old it is, who manages the team now, and earlier refusals. After a no, someone waits 30 days before asking about that team again. Nobody can have more than 3 open, or ask more than 5 times in 30 days (`REQUEST_LIMITS`). Adding someone by email answers their request too.

**Messages from the contact page.** Anyone can write at `/contact`, and site admins read it at `/admin/feedback` (`feedback`, `server/db/queries/feedback.ts`): a bug, a question or an idea, an address to answer if they give one, and the page they came from, which the form shows and they can leave out. That page comes from the browser's history, or its referrer in a new tab, without the key in a link from an email (`pageBefore` in `shared/utils/feedback.ts`). One waiting counts in the tab and beside Admin in the header. Replying is a `mailto:` link. Once it's done, it can be deleted for good. 5 an hour from one account or IP address and 60 an hour from everyone are taken, and ones with a hidden field filled in are dropped, as if they had arrived. What people write never goes into the logs.

**Coaches.** The roles can do the same, but only a coach of the team or a site admin can make someone a coach, by approving a request or on the Manage tab. A captain sees requests to be a captain or manager, not those to be a coach.

The first admin is granted from the command line, after the person has registered. After that, admins can grant site admin and team roles at `/admin/users`:

```sh
npm run db:user -- admin someone@example.com            # --revoke to remove
npm run db:user -- manager someone@example.com TEAM-SLUG captain
npm run db:user -- list
```

The seed and the import empty `team_managers`, `team_requests`, `regatta_scorers` and `sailor_claims` with the other core tables, and all follows, but leave accounts, profiles and `site_admins` alone. They also empty every team hub, since teams and sailors get new ids. After a reseed or a re-import, grant team managers again.

**Scoring a regatta.** Create it at `/regattas/new`. Its season comes from the start date, so an admin has to add the season first if none covers that date. Then open the regatta's Manage tab:
- **Details:** name, dates, venue, boat, hosts, teams and scorers. Scoring format and division count are fixed once a race is scored.
- **Races:** finishes for one race at a time (every division together in combined scoring). A race is created when it's first saved, and boats left blank score DNC. Each save rescores the regatta in the same transaction (`recomputeRegatta`). The regatta moves from scheduled to in progress when its first race is scored.
- **Rotation:** how teams move between boats, and each team's first sail. Sails can have colors (“1-3” red, “4-6” blue), shown beside the numbers on the public page (`shared/utils/sailColors.ts`).
- **Penalties:** PR 33(a) team penalties.
- **RP:** each entry's skippers and crews per division, with the races they sailed. An empty box or `*` means every race sailed so far: a race sailed after saving isn't filled in by itself, since someone else may have sailed it, and shows up as missing RP. Sailors come from the team's roster for the regatta's season, or from the team's other sailors who haven't graduated: saving puts those on the roster. “Same as last regatta” fills in who sailed most of the races at the team's last regatta with as many divisions, of the same kind (coed or women's, fleet or team racing), leaving out anyone who isn't on the roster now (`shared/utils/lastLineup.ts`). Each race takes at most one skipper and `boat_classes.crew_count` crews, and nobody can sail in two boats in the same race.
- **Sailors**, in place of RP at a singlehanded regatta: whose each boat is, from the team's roster. The RP follows from it: they're down for every race sailed, before and after they were named. Pick Singlehanded under Format when creating the regatta.

**Scoring a team racing regatta.** Pick Team racing under Format when creating it. The format is fixed once there are rounds. Its Manage tabs are Details and RP, and in between:
- **Rounds:** add a round robin of all or some teams, a sail-off, or races one by one. Each team is team 1 about as often as team 2, and two teams that meet again swap. With a number of boat sets (three boats each, two sets a race) the races are split into flights, each race gets its sails and colors, and teams rest between flights where they can. Rounds and races that haven't been sailed can be moved or deleted. A later round for some of the teams is taken to be for the places they hold, such as a final four for 1st to 4th, unless the scorer says otherwise. Moving a race moves its teams: the numbers, flights and boats stay where they are, and a number that has been sailed never changes. A round can be ended early and resumed.
- **Races:** pick a race and enter either team's three places, typed ("125") or tapped; the other team gets the rest. The winner shows straight away. Codes, points, a winner decided by hand and a note are under "Codes, penalties and notes". Below it are the ties that need a sail-off or an order set by hand, and how many teams go on from here. Under the standings, places can be set by hand.
- **Penalties:** wins off and losses added to a team's record. Penalties on a boat are part of the race's result.

RP lists boats A, B and C in place of divisions, and only the races the team sailed. Pairs can change boats every race, so of the PR 14(b) warnings only the ones about sailing for two teams or at two regattas apply. A team that has raced can't be removed until the results of its races are cleared. Finalizing ends any round with races left to sail, and asks first if a tie, a round or the number of races falls short of the rules.

**Finalizing** needs at least one counted race. It locks details, teams, finishes, penalties and RP until an admin reopens the regatta. Scorers can still be changed.

**Unsaved work.** Finishes and RP typed in but not saved are kept in the browser's storage (`useDeviceDrafts`), so changing race, reloading or losing the connection doesn't lose them. A race saved without a connection waits, and is sent when the site can be reached again (`useQueuedDrafts`, with `useRaceDrafts` and `useTeamRaceDrafts` for the two kinds of racing): every 15 seconds, when the browser comes back online, or on Try now. Scoring can carry on meanwhile. If someone else saved the same race in between, it isn't sent, and the scorer is asked to check it. A team race's result is kept by the race's id, since its number can change, and one for a race that was deleted meanwhile is shown until it's discarded. Drafts are per account and are dropped after two weeks.

**RP rules.** `validateRp` has what an RP can't have, such as two skippers in a race. `lineupWarnings` has ICSA's rules on substitutions (PR 14(b)): a skipper can't change division, a crew can once, and nobody sails for two of a college's boats or at two regattas at once. Those only need confirming, because the RP has to say who really sailed. Divisions take turns, so race numbers may overlap by a race or two when someone moves. Of 9,600 real entries since fall 2023, 65 break these rules.

**API.** Everything that depends on who is signed in lives under `/api/me/**`, `/api/manage/**`, `/api/hub/**` and `/api/profiles/**` (a profile shows whether it's yours), and what depends on a list the browser keeps under `/api/following/**`. Those routes are never cached, because the route cache keys on the URL only. Writes there reject requests whose `Origin` is another site. Handlers check permissions in `server/utils/manage.ts` and `server/db/queries/access.ts`. Every write that changes results locks the regatta row (`SELECT … FOR UPDATE`) and refuses once the regatta is final, or if it's copied from techscore. Request bodies are validated with zod (`shared/validation/schemas.ts`). The finish, team race and RP rules live in `shared/validation/` so the editors can show the same messages before saving. Public pages are still cached for 30 seconds in production, so a saved score can take that long to show on the public Standings tab. Regattas and season lists are never older than that. The rest (teams, venues, rankings, search) answers with what it has and gets a new answer ready for the next visitor, so after a quiet spell the first one can see an older page. The manage pages always read fresh data.

Not built yet:
- Creating venues, boat classes and teams from the UI. Site admins can already set a venue's location on its page.
- The PR 22(c)(i) multi-day exception (see above).
