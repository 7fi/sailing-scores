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
from datetime import date, datetime
from zoneinfo import ZoneInfo

from .database import Database, database_settings, describe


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
    with Database(source) as db:
        # Loading the libraries takes about as long as connecting, so they're only loaded once that's begun.
        from .job import rank, rank_past_weeks

        if args.since:
            rank_past_weeks(db, args.since, args.day, args.dry_run)
        else:
            rank(db, args.day, args.dry_run)


if __name__ == "__main__":
    main()
