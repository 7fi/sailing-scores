"""The job itself: reads the results, works out the rankings as of one day or many, and saves them."""

import multiprocessing
import os
import sys
import time
from collections.abc import Iterable
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from dataclasses import dataclass
from datetime import date, timedelta

import pandas as pd

from .changes import new_regattas, rating_changes
from .database import Database
from .processors import processors
from .rankings import Rankings, make_rankings
from .results import Results, load_results, load_sailors, read_table
from .save import counted_already, finishes_last_time, save
from .settings import Settings
from .solve import solve_fleet_racing
from .team_racing import TeamRacing, load_team_races


@dataclass
class Known:
    """Everything the rankings are worked out from."""

    results: Results
    team_races: pd.DataFrame
    sailors: pd.DataFrame
    teams: pd.Series  # Their names, by id.
    # The regattas whose rating changes are saved already, with each day's rankings.
    counted: dict[date, set[int]]

    def before(self, day: date, settings: Settings) -> "Known":
        """What had happened by then, as far back as counts."""
        races = self.team_races
        since = day - timedelta(days=365.25 * settings.team_racing_years)
        races = races[(races.end_date < day) & (races.start_date >= since)].reset_index(drop=True)
        return Known(self.results.before(day, settings.years_of_results), races, self.sailors, self.teams, {})


@dataclass
class Outcome:
    """What one day's rankings came to."""

    rankings: Rankings
    changes: pd.DataFrame
    regattas: int
    finishes: int


def load(db: Database, first: date, last: date, settings: Settings) -> Known:
    """What the rankings need from `first` to `last`, asked for all at once."""
    results = load_results(db, first - timedelta(days=365.25 * settings.years_of_results), last)
    team_races = load_team_races(db, first - timedelta(days=365.25 * settings.team_racing_years), last)
    sailors, counted = load_sailors(db), db.start(counted_already)
    teams = read_table(db, "SELECT id, school_name AS name FROM teams").set_index("id").name
    return Known(results(), team_races(), sailors(), teams, counted.result())


def rank(db: Database, day: date, dry_run: bool) -> None:
    """Work out the rankings as of this day, print them, and save them unless it's a dry run."""
    started = time.monotonic()
    settings = Settings()
    last_time = db.start(finishes_last_time, day)
    known = load(db, day, day, settings)
    regattas, finishes = known.results.boats.regatta.nunique(), len(known.results.finishes)
    print(f"{regattas:,} regattas and {finishes:,} finishes before {day}")
    stop_if_results_are_missing(finishes, last_time.result())
    print(f"Read them in {time.monotonic() - started:.1f} seconds")

    counted = set().union(*(regattas for other, regattas in known.counted.items() if other != day))
    new = new_regattas(known.results.boats, counted, day)
    outcome = work_out(known, day, new, settings)
    show(outcome.rankings, known)
    warn_about_duplicates(outcome.rankings, known)
    if dry_run:
        print("Dry run: nothing saved")
    else:
        save_outcome(db, day, outcome, settings)
        print(f"Saved the rankings for {day}, and what {len(new)} new regattas did to them")
    print(f"Took {time.monotonic() - started:.1f} seconds")


def work_out(known: Known, day: date, new: list[int], settings: Settings) -> Outcome:
    """The rankings as of `day`, from only what had happened by then, and what the new regattas did to them."""
    results, sailors = known.results, known.sailors
    solution = solve_fleet_racing(results, settings)
    alternatives = solution.alternatives(settings.draws)
    from_these = results, sailors, solution, alternatives, day, settings

    def team_racing_lists() -> tuple[pd.DataFrame | None, pd.DataFrame | None]:
        if known.team_races.empty:
            return None, None
        model = TeamRacing(known.team_races, *from_these)
        return model.rankings(women_only=False), model.rankings(women_only=True)

    with ThreadPoolExecutor(1) as another_thread:
        team_racing = another_thread.submit(team_racing_lists)
        rankings = make_rankings(*from_these)
        changes = rating_changes(results, solution, rankings, new, day, settings)
        rankings.open_team_racing, rankings.women_team_racing = team_racing.result()
    return Outcome(rankings, changes, results.boats.regatta.nunique(), len(results.finishes))


def save_outcome(db: Database, day: date, outcome: Outcome, settings: Settings) -> None:
    how_many = outcome.regattas, outcome.finishes
    db.start(save, day, outcome.rankings, outcome.changes, *how_many, settings).result()


# -------------------------------------------------------------------- past weeks


def rank_past_weeks(db: Database, first: date, last: date, dry_run: bool) -> None:
    """The rankings as of every week from `first` to `last`, several weeks at a time."""
    started = time.monotonic()
    settings = Settings()
    finished = read_table(db, "SELECT DISTINCT end_date FROM regattas WHERE status = 'final'").end_date
    days = tuesdays_after(finished, first, last)
    if not days:
        print("No regattas finished in that time")
        return
    before = db.start(finishes_last_time, days[0])
    known = load(db, days[0], days[-1], settings)

    # Each week's new regattas, going by what the weeks before it will have counted.
    new, regattas = {}, known.results.boats.drop_duplicates("regatta")
    for day in days:
        counted = set().union(*(theirs for other, theirs in known.counted.items() if other != day))
        new[day] = new_regattas(regattas, counted, day)
        known.counted[day] = set(new[day])

    # Weeks are worked out side by side, each in a process, since only some of the work on one is in threads. With
    # two threads each, because a process for every processor would need more memory than a small server has.
    at_once = max(1, processors() // 2)
    os.environ["RATINGS_PROCESSORS"] = "2"
    processes = multiprocessing.get_context("spawn")
    last_time = before.result()
    with ProcessPoolExecutor(min(at_once, len(days)), processes, start_process, (known, settings)) as pool:
        for day, outcome in zip(days, pool.map(work_out_week, days, new.values())):
            print(f"\n{outcome.regattas:,} regattas and {outcome.finishes:,} finishes before {day}")
            stop_if_results_are_missing(outcome.finishes, last_time)
            last_time = outcome.finishes
            show(outcome.rankings, known)
            if not dry_run:
                save_outcome(db, day, outcome, settings)
                print(f"Saved the rankings for {day}, and what {len(new[day])} new regattas did to them")
    warn_about_duplicates(outcome.rankings, known)
    print(f"Took {time.monotonic() - started:.0f} seconds for {len(days)} weeks")


def start_process(known: Known, settings: Settings) -> None:
    global KNOWN, SETTINGS
    KNOWN, SETTINGS = known, settings


def work_out_week(day: date, new: list[int]) -> Outcome:
    return work_out(KNOWN.before(day, SETTINGS), day, new, SETTINGS)


def tuesdays_after(finished: Iterable[date], first: date, last: date) -> list[date]:
    """
    The days from `first` to `last` that the weekly job would have run on, leaving out weeks without racing:
    the Tuesday after each day that a regatta finished.
    """
    tuesday = 1  # Monday is 0.
    tuesdays = {day + timedelta(days=(tuesday - day.weekday() - 1) % 7 + 1) for day in finished}
    return sorted(day for day in tuesdays if first <= day <= last)


# -------------------------------------------------------------------- what it prints


def stop_if_results_are_missing(finishes: int, last_time: int | None) -> None:
    """If something went wrong with the database and half the results are gone, don't rank anyone from the rest."""
    if finishes == 0 or (last_time and finishes < last_time / 2):
        sys.exit(f"Stopped: the last rankings came from {last_time or 0:,} finishes. Is the database missing results?")


def show(rankings: Rankings, known: Known, how_many: int = 10) -> None:
    """Print the top of each list."""
    if rankings.open_team_racing is None and rankings.women_team_racing is None:
        print("No team races found, so the team racing lists are left out")
    for title, table in vars(rankings).items():
        if table is None:
            continue
        ranked = table[table.position.notna()]
        print(f"\n{title.replace('_', ' ').capitalize()}: {len(ranked)} ranked, {len(table) - len(ranked)} not yet")
        ranked = ranked.head(how_many)
        top = pd.DataFrame({"position": ranked.position})
        for column in ("sailor", "skipper", "crew", "team"):
            if column in ranked:
                top[column] = ranked[column].map(known.teams if column == "team" else known.sailors.name)
        top["rating"] = [f"{rating:.0f} ±{margin:.0f}" for rating, margin in zip(ranked.rating, ranked.margin)]
        top["likely position"] = ranked.best.astype(str) + "-" + ranked.worst.astype(str)
        print(top.to_string(index=False))


def warn_about_duplicates(rankings: Rankings, known: Known) -> None:
    """
    Techscore sometimes gives one person two profiles. Until they're merged, each is ranked on half their
    races, and a team can count the same person twice.
    """
    for table in (rankings.skippers, rankings.crews, rankings.singlehanded):
        if table is None:
            continue
        name = table.sailor.map(known.sailors.name).str.lower().str.replace(" ", "")
        table = table.assign(name=name, slug=table.sailor.map(known.sailors.slug))
        same = table[table.duplicated(["name", "team"], keep=False)].sort_values("name")
        for (_, _), group in same.groupby(["name", "team"]):
            print(f"Possibly one person: {' and '.join(group.slug)}. If so, merge them at /admin/sailors.")
