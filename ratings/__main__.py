"""
Works out the rankings and saves them.

    npm run rankings                       as of today
    npm run rankings -- --day 2026-06-01   as of another day, from only what had happened by then
    npm run rankings -- --dry-run          print the top of each list, save nothing

Uses the same database settings as the db:* scripts, and prints which database that is. It reads results,
teams and sailors, and writes only the ranking tables.
"""

import argparse
import sys
import time
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

import pandas as pd
import pymysql

from .database import connect, database_settings, describe
from .rankings import Rankings, make_rankings
from .results import Results, load_results, load_sailors, read_table
from .save import finishes_last_time, save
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
    args = options.parse_args()
    if args.day > today:
        options.error("--day can't be in the future")

    started = time.monotonic()
    settings = Settings()
    source = database_settings()
    print(f"Database: {describe(source)}")
    db = connect(source)
    results = load_results(db, args.day - timedelta(days=365.25 * settings.years_of_results), args.day)
    sailors = load_sailors(db)
    print(f"{results.boats.regatta.nunique():,} regattas and {len(results.finishes):,} finishes before {args.day}")
    stop_if_results_are_missing(db, results, args.day)

    solution = solve_fleet_racing(results, settings)
    alternatives = solution.alternatives(settings.draws)
    rankings = make_rankings(results, sailors, solution, alternatives, args.day, settings)
    team_races = load_team_races(db, args.day - timedelta(days=365.25 * settings.team_racing_years), args.day)
    if len(team_races):
        team_racing = TeamRacing(team_races, results, sailors, solution, alternatives, args.day, settings)
        rankings.open_team_racing = team_racing.rankings(women_only=False)
        rankings.women_team_racing = team_racing.rankings(women_only=True)
    else:
        print("No team races found, so the team racing lists are left out")

    show(db, rankings)
    warn_about_duplicates(db, rankings)
    if args.dry_run:
        print("Dry run: nothing saved")
    else:
        save(db, args.day, rankings, results, settings)
        print(f"Saved the rankings for {args.day}")
    db.close()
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
    for title, table in vars(rankings).items():
        if table is None:
            continue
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
