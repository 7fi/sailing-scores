"""
Works out the rankings and saves them.

    npm run rankings                       as of today
    npm run rankings -- --day 2026-06-01   as of another day, from only what had happened by then
    npm run rankings -- --dry-run          print the top of each list, save nothing
    npm run rankings -- --since 2022-08-01 every Tuesday since then that followed a week with racing: past
                                           rankings, for the site to show how they changed

Uses the same database settings as the db:* scripts, and prints which database that is. It reads results,
teams and sailors, and writes only the ranking tables.
"""

import argparse
import sys
import time
from collections.abc import Iterable
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import pandas as pd
import pymysql

from .changes import new_regattas, rating_changes
from .database import connect, database_settings, describe
from .rankings import Rankings, make_rankings
from .results import Results, load_results, load_sailors, read_table
from .save import counted_already, finishes_last_time, save
from .settings import Settings
from .solve import solve_fleet_racing
from .team_racing import TeamRacing, load_team_races


def main() -> None:
    options = argparse.ArgumentParser(
        prog="ratings", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    today = datetime.now(ZoneInfo("America/New_York")).date()
    options.add_argument(
        "--day", type=date.fromisoformat, default=today, help="count regattas that ended before this day"
    )
    options.add_argument("--dry-run", action="store_true", help="save nothing")
    options.add_argument("--since", type=date.fromisoformat, help="every week from this day to --day")
    args = options.parse_args()
    if args.day > today:
        options.error("--day can't be in the future")

    source = database_settings()
    print(f"Database: {describe(source)}")
    db = connect(source)
    days = [args.day]
    if args.since:
        finished = read_table(db, "SELECT DISTINCT end_date FROM regattas WHERE status = 'final'").end_date
        days = tuesdays_after(finished, args.since, args.day)
    for day in days:
        rank(db, day, args.dry_run)
    db.close()


def tuesdays_after(finished: Iterable[date], first: date, last: date) -> list[date]:
    """
    The days from `first` to `last` that the weekly job would have run on, leaving out weeks without racing:
    the Tuesday after each day that a regatta finished.
    """
    tuesday = 1  # Monday is 0.
    tuesdays = {day + timedelta(days=(tuesday - day.weekday() - 1) % 7 + 1) for day in finished}
    return sorted(day for day in tuesdays if first <= day <= last)


def rank(db: pymysql.Connection, day: date, dry_run: bool) -> None:
    """Work out the rankings as of this day, print them, and save them unless it's a dry run."""
    started = time.monotonic()
    settings = Settings()
    results = load_results(db, day - timedelta(days=365.25 * settings.years_of_results), day)
    sailors = load_sailors(db)
    print(f"{results.boats.regatta.nunique():,} regattas and {len(results.finishes):,} finishes before {day}")
    stop_if_results_are_missing(db, results, day)

    solution = solve_fleet_racing(results, settings)
    alternatives = solution.alternatives(settings.draws)
    rankings = make_rankings(results, sailors, solution, alternatives, day, settings)
    team_races = load_team_races(db, day - timedelta(days=365.25 * settings.team_racing_years), day)
    if len(team_races):
        team_racing = TeamRacing(team_races, results, sailors, solution, alternatives, day, settings)
        rankings.open_team_racing = team_racing.rankings(women_only=False)
        rankings.women_team_racing = team_racing.rankings(women_only=True)
    else:
        print("No team races found, so the team racing lists are left out")

    show(db, rankings)
    warn_about_duplicates(db, rankings)
    if dry_run:
        print("Dry run: nothing saved")
    else:
        new = new_regattas(results, counted_already(db, day), day)
        changes = rating_changes(results, solution, rankings, new, day, settings)
        save(db, day, rankings, changes, results, settings)
        print(f"Saved the rankings for {day}, and what {len(new)} new regattas did to them")
    print(f"Took {time.monotonic() - started:.0f} seconds")


def stop_if_results_are_missing(db: pymysql.Connection, results: Results, day: date) -> None:
    """If something went wrong with the database and half the results are gone, don't rank anyone from the rest."""
    before = finishes_last_time(db, day)
    if len(results.finishes) == 0 or (before and len(results.finishes) < before / 2):
        sys.exit(f"Stopped: the last rankings came from {before or 0:,} finishes. Is the database missing results?")


def show(db: pymysql.Connection, rankings: Rankings, how_many: int = 10) -> None:
    """Print the top of each list."""
    teams = read_table(db, "SELECT id, school_name AS name FROM teams").set_index("id").name
    names = read_table(db, "SELECT id, CONCAT(first_name, ' ', last_name) AS name FROM sailors").set_index("id").name
    lists = {title: table for title, table in vars(rankings).items() if table is not None}
    for title in ("skippers", "crews", "pairs"):
        by_women = {f"women_{column}": column for column in ("position", "best", "worst")}
        womens = lists[title].drop(columns=list(by_women.values())).rename(columns=by_women)
        lists[f"women's_{title}"] = womens[womens.position.notna()].sort_values("position")
    for title, table in lists.items():
        ranked = table[table.position.notna()]
        print(f"\n{title.replace('_', ' ').capitalize()}: {len(ranked)} ranked, {len(table) - len(ranked)} not yet")
        top = pd.DataFrame({"position": ranked.position})
        for column in ("sailor", "skipper", "crew", "team"):
            if column in ranked:
                top[column] = ranked[column].map(teams if column == "team" else names)
        top["rating"] = [f"{rating:.0f} ±{margin:.0f}" for rating, margin in zip(ranked.rating, ranked.margin)]
        top["likely position"] = ranked.best.astype(str) + "-" + ranked.worst.astype(str)
        print(top.head(how_many).to_string(index=False))


def warn_about_duplicates(db: pymysql.Connection, rankings: Rankings) -> None:
    """
    Techscore sometimes gives one person two profiles. Until they're merged, each is ranked on half their
    races, and a team can count the same person twice.
    """
    names = read_table(db, "SELECT id, LOWER(CONCAT(first_name, last_name)) AS name, slug FROM sailors")
    names = names.set_index("id")
    for role in ("skippers", "crews"):
        table = getattr(rankings, role)
        table = table.assign(name=table.sailor.map(names.name), slug=table.sailor.map(names.slug))
        same = table[table.duplicated(["name", "team"], keep=False)].sort_values("name")
        for (_, _), group in same.groupby(["name", "team"]):
            print(f"Possibly one person: {' and '.join(group.slug)}. If so, merge them at /admin/sailors.")


if __name__ == "__main__":
    main()
