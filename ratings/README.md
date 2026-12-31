# Ratings

Ranks college sailing's teams, skippers, crews, pairs and singlehanded sailors by how strong they are, from every finish in the last 4.5 years. It reads results from the site's database and saves the rankings back to it, in tables nothing else writes. The site shows them at `/rankings` and on team pages and profiles; `/rankings/about` explains them to visitors, with figures from this page.

```sh
python3.13 -m venv ratings/.venv
ratings/.venv/bin/pip install -r ratings/requirements.txt
npm run db:migrate                     # adds the ranking tables (020_rankings.sql, 021 and 022)

npm run rankings                       # rankings as of today
npm run rankings -- --day 2026-06-01   # as of another day, from only what had happened by then
npm run rankings -- --dry-run          # print the top of each list, save nothing
npm run rankings -- --since 2010-03-16 # every past week since then, for the history charts: about 10 minutes
```

It connects like the `db:*` scripts do, and prints which database that is first. A run takes about 6 seconds and 1 GB of memory. The first one after installing, or after a change to `loops.py`, takes about 10 seconds more, to turn that file into machine code. After pulling a change to `requirements.txt`, run the `pip install` line again.

## How it works

**1. A boat's strength is a sum.** Skipper + crew + team + conference (see Singlehanded below for a boat with no crew), plus how fast that boat and that team happened to be that weekend, plus a bit for sailing at home. Every one of those is an unknown number.

**2. The races say which numbers fit.** 100 points ahead should win 64% of the time, as in chess ratings. The best numbers are the ones that make the finishing orders we saw as likely as possible.

**3. Everyone starts out average, and results move them.** How far a few races can move someone depends on how much sailors really differ, which was measured from the results. One great weekend moves a sailor some of the way; a great season moves them most of it.

**4. It's all solved at once, over again, every time.** Ratings aren't updated race by race, as Elo's are. So when a few SAISA boats beat NEISA boats, everyone they've raced moves too, and results from the past are seen in the light of what we know now. It also means a rating can change without racing.

**5. The rankings are sums of the same numbers.**

| List | Rating | Who's on it |
|---|---|---|
| Skippers | skipper + team + conference | Raced this school year. Ranked with 15 races in 12 months. |
| Crews | see Crews below | The same |
| Pairs | skipper + crew + team + conference | 15 races together in 12 months |
| Singlehanded | skipper + singlehanded + team + conference | Raced singlehanded this school year. Ranked with 10 singlehanded races in 12 months. |
| Teams, open | team + conference + average of its best two skippers + average of its best two crews | Teams with a skipper who has 6 races for them this school year. Only sailors with 6 races count. |
| Teams, women's | The same, with only women | The same, if the team raced a women's regatta in the last 12 months |
| Team racing, open and women's | see Team racing below | Teams with 10 team races in 12 months |

**6. Every rating comes with a range.** The job makes 200 other sets of numbers that fit the results about as well. Where someone lands in the middle 80% of those is their likely position.

### Rules
- OCS, DSQ, DNF and the like count as losing to every boat that finished. DNS, DNC, redress and breakdown scores are left out: they don't say how fast the boat was.
- Only regattas that are final count. In combined scoring, divisions race each other.
- Keelboat regattas, with crews of two or more, don't count. A crew of eight isn't a skipper and a crew: on 2015 to 2019 the boat rated higher won 62% of the time where 72% was expected, and counting them didn't help predict anything else. Match races don't count either, because techscore has only their final standings.
- Until November 1, last spring's races count like this fall's, for sailors who haven't graduated or left for another team. Many teams' best sailors haven't raced yet in September, and without them the team ranking jumped around: over the falls of 2013 to 2019, a top-40 team typically moved 48 points a week, against 18 with this rule. In September the higher-ranked team finished ahead in 75.0% of cases, up from 73.3%; in October, 76.0%, down from 76.7%.
- A team that still has an empty seat gets a stand-in: a skipper 37 points below average, or an average crew. That's how good the sailors who stepped in have been. Nobody fills two seats.
- A sailor missing from the record of participation counts as an unknown person.

### What each regatta did
Profiles show what each regatta did to a sailor's rating, such as +19 or −44. It's how many points higher or lower they were rated than if they had stayed home, worked out the first time the regatta counted. Later rankings leave it as it was.

Ratings don't come from adding these up (see 4), but they explain the line on the chart well. From fall 2022 to 2026, a ranked skipper's rating moved in the same direction as that week's regattas in 93% of weeks when those came to more than 5 points, and by about as much: typically within 6 points. The rest is other people's results.

It's about what was expected of them, so a good place can cost points. In February 2024, a skipper won B division at a 20-boat regatta and lost 22 points: they were rated 480 above the average skipper there, and a 10th and a race without a finish were worse than that promised. For crews it also has who they sailed with, because 12% of their rating comes from their usual skippers.

### Crews
Results can't fully separate what a crew adds, because most sail with a few skippers for one team. What a crew does that shows up in results is small: about 40 points between a typical crew and an average one, against 184 for skippers. Ranking on that alone would overlook good crews who only sail with one great skipper. So a crew's rating is

- their own part,
- plus 12% of their usual skippers' own part (how good those skippers are apart from their team). This was measured: when crews of good skippers sail with someone new, that boat does better by about this much.
- plus 25% of their team's strength. **This share is a judgment.** Results can't settle it. It was set where the list agreed better with a sailor's own ranking of crews they know.

Both are in `settings.py`, and changing them changes only the crew list.

### Singlehanded
Someone alone in a boat is the same skipper as with a crew, give or take. So a singlehanded boat's strength has their skipper part and one more that is only about singlehanded sailing, and each kind of result moves both of a sailor's ratings, its own the most. The two lists are apart: singlehanded races don't get anyone onto the skipper list, and 1500 is the average of those ranked on each.

On 135 singlehanded regattas from 2013 to 2019, the sailor rated higher finished ahead in 69.4% of cases, against 64.6% going only by how good a skipper they were. Regattas with crews were predicted slightly better for it too (69.1% against 68.9%).

### Women's
Teams have a women's ranking, and skippers, crews and pairs don't. A sailor has one rating, from open and women's regattas together, so a women's list of them would be the same list in the same order with others left out. Most women who sail women's regattas race both: on December 26, 2026, 166 of the 184 ranked women skippers who had sailed a women's regatta that year had sailed open ones too.

Ratings from women's regattas alone were tried and are worse, even at predicting women's regattas. Over 148 of them from 2013 to 2019, the boat rated higher finished ahead in 67.8% of cases, against 68.8% with the shared ratings, which did better at 120 of the 148. Keeping the shared ratings but giving women's teams, or sailors when they race women's regattas, an extra part of their own didn't help either (68.7% and 68.8%).

### Team racing
Its own list, which changes nothing in the fleet racing ones. A team starts from its fleet racing strength times a share that the results decide, and moves from there by its team racing results. The share is about 1.5: with three boats each, the stronger team wins more surely than the stronger boat does in a fleet race. On 2019-2022 that predicted 69% of team races, against 66% from team racing results alone.

Only teams have a team racing rating. The database does have who sailed each team race, but three boats win or lose together, and the same three skippers sail 88% of a team's races at a regatta (fall 2024 to 2026), so results would say little about who made the difference. Ratings for them haven't been tried.

## What makes it quick

About 4 of the 6 seconds are spent waiting for the database, which is far away: a question takes a quarter of a second however small it is. So everything is asked for at once, over eight connections, each regatta arrives as one compressed text, and the rankings are saved in one go. If the database were on the same computer, a run would take about 3 seconds.

The rest is the solving, in `solve.py` and `loops.py`:

- **A good rough answer.** The solver improves on a rough answer in rounds, and the better that is, the fewer it needs. What took it longest was how the conferences compare, because so few results connect them. Working those out directly each round cut 24 rounds to 10 for the best numbers, and 58 to 11 for the 200 others.
- **Compiled loops.** The loops that go over every pair of boats are compiled by Numba, and work on eight sets of numbers at a time.
- **Every processor.** The 200 other sets of numbers (see 6) are worked out on all of them at once, as is what each regatta did. They come out the same however many there are. The best numbers have to be found one step after another, so that part runs on one. To use fewer, set `RATINGS_PROCESSORS`.

Past weeks (`--since`) are worked out several at a time, with two processors for each. All of them since 2010 take about 10 minutes and 6 GB of memory on 16 processors. To do only some, give the last day too (`--since 2010-03-16 --day 2022-09-12`); the others stay as they are.

## Is it right?

Both tests predict regattas from only what had happened before them. The settings were chosen on earlier years, so these results had no part in making the ratings.

How often the one rated higher won, for every two that met in a race:

| Fleet racing, 2022-2026 | Regattas | Right | Expected |
|---|---|---|---|
| National championships | 10 | 63.6% | 64.6% |
| National semifinals | 20 | 70.6% | 70.2% |
| Conference championships | 115 | 76.2% | 76.2% |
| Interconference | 129 | 69.2% | 69.3% |
| **All of these** | **274** | **71.3%** | **71.3%** |
| Singlehanded | 84 | 66.8% | 71.5% |

| Team racing, fall 2022 to 2026 | Regattas | Right | Expected |
|---|---|---|---|
| National championships, open | 4 | 74.6% | 70.6% |
| National championships, women's | 4 | 78.3% | 75.8% |
| Conference championships | 48 | 78.5% | 76.4% |
| Others | 228 | 71.4% | 74.9% |
| **All** | **284** | **72.8%** | **75.0%** |

"Expected" is how often the favorites should win if the ratings are neither too sure nor too unsure. Boats at nationals are so evenly matched that about 65% is all that even right ratings would expect to get.

The team ranking before each fleet racing nationals, which doesn't know who will sail, had the winner first in 6 of 10 and in the top three in 9. (The miss: the 2022 open champion was ranked 7th of the 18 there.)

```sh
ratings/.venv/bin/python -m ratings.backtest                 # fleet racing, about 15 seconds
ratings/.venv/bin/python -m ratings.backtest --team-racing   # team racing, about 15 seconds
ratings/.venv/bin/python -m pytest ratings                   # the tests, a few seconds
```

What it's known to get wrong:
- **Sailors with two profiles** are ranked on half their races each, and a team can count one person twice. The job lists the ones it notices. Merge them at `/admin/sailors` before trusting the rankings.
- **Crew ranks are loose.** On December 26, 2026 the top crew's likely position ran from 1 to 26, and the tenth's from 4 to 99.
- **New sailors** come out 1 to 3 percentage points too strong, which is why it takes 15 races to be ranked.
- **Women skippers in open regattas** come out about 2 percentage points too strong.
- **The ranges may be a little narrow.** In made-up leagues, 80% ranges held the truth 78% of the time with two boats to a race and about 72% in fleets of 12. On real regattas they've been right (80.8% of 2,342 regatta totals).
- **Team racing ratings are a little too sure**, because they don't know who will sail.
- **Singlehanded ratings are too sure.** Favorites won 67% of the time where 72% was expected. On 2013 to 2019 it was 69% and 72%.

How all this was arrived at, and what else was tried (Elo, TrueSkill, wind, and more), is in the separate `sailing-rankings` research folder.

## Reading the code

About 2,500 lines, counting the explanations, meant to be read in this order:

| File | |
|---|---|
| `settings.py` | Every number that was chosen, and why |
| `results.py` | Reads results from the database |
| `model.py` | What strength is made of, and what's assumed before seeing results |
| `races.py` | What a finishing order says about strength |
| `solve.py` | Finds the numbers that fit best, and how sure we are of them |
| `loops.py` | The loops that nearly all of the work is in, compiled. Everything else can be followed without it. |
| `rosters.py` | Who is on which list |
| `recipes.py` | How a rating is put together from the numbers |
| `rankings.py` | Makes the fleet racing lists |
| `team_racing.py` | Makes the team racing lists |
| `changes.py` | Works out what each new regatta did to the ratings of those who sailed it |
| `job.py` | The job itself, for one day or for many past weeks |
| `save.py`, `database.py`, `processors.py`, `__main__.py` | Saving, connecting, how many processors to use, and the command |
| `backtest.py` | The accuracy tests above |
| `tests/` | `league.py` makes up a league whose true strengths are known, to check that they're found |

To check one sailor by hand, their row in `sailor_rankings` has what their rating is made of: `own_part`, `team_part` and, for crews, `skippers_part`. They add up to the rating, counting from 0 for crews and 1500 for the others.

The statistics have names, if you want to look them up: a Bayesian hierarchical model with a Plackett-Luce likelihood (the average of the forward and reversed orders), random walks over time, a MAP fit by Newton's method with conjugate gradients, and draws from the Laplace approximation for the ranges.

## Running it every week

On the server that runs the sync (see "Running it on a server" in the main README), set up Python as at the top of this page, then:

```sh
cp deploy/systemd/sailing-rankings.service deploy/systemd/sailing-rankings.timer ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now sailing-rankings.timer
```

It runs on Tuesdays at 6:00 Eastern, when the weekend's late results are usually in. Each run is kept, one per day, so rankings can be looked up as they were. It saves everything or nothing, and stops without saving if the database has less than half the finishes it had for the run before. (`npm run db:import` clears the rankings along with the results, so the first run after it has nothing to compare with.)
