"""
Measures how accurate the ratings are, by making them predict regattas they haven't seen.

    python -m ratings.backtest                                     2022 onward: the accuracy figures we quote
    python -m ratings.backtest --from 2013-01-01 --to 2020-01-01   the years the settings were chosen on

For every national championship, conference championship and interconference regatta in those years, it
works out the ratings from only what had happened by then, and compares them with the results.

To try other settings, use the second form. Choosing settings by how they do from 2022 on would make those
figures meaningless, since the ratings would have been fitted to the very results that test them.
"""
import argparse
import os
from concurrent.futures import ProcessPoolExecutor
from dataclasses import replace
from datetime import date, timedelta

# Each process works on one weekend, so keep each to one processor.
for library in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"):
    os.environ.setdefault(library, "1")

import numpy as np
import pandas as pd

from .database import connect, database_settings, describe
from .rankings import make_rankings
from .results import Results, load_results, load_sailors, read_table
from .settings import POINTS, Settings
from .solve import solve

KINDS = {
    "conference_championship": "Conference championships",
    "intersectional": "Interconference regattas",
    "cross_regional": "Interconference regattas",
    "showcase": "Interconference regattas",
}


def kind_of(regatta: pd.Series) -> str | None:
    if regatta.regatta_type == "championship":
        return "National semifinals" if "semi" in regatta.regatta_name.lower() else "National championships"
    return KINDS.get(regatta.regatta_type)


def frozen_on(regatta: pd.Series) -> date:
    """The day the ratings are from. National championships start midweek, right after the semifinals."""
    if regatta.regatta_type == "championship":
        return regatta.start_date
    days_since_thursday = (regatta.start_date.weekday() - 3) % 7
    return regatta.start_date - timedelta(days=days_since_thursday)


# -------------------------------------------------------------------- one weekend at a time


def start_worker(results: Results, sailors: pd.DataFrame, places: pd.Series, settings: Settings) -> None:
    global RESULTS, SAILORS, PLACES, SETTINGS
    RESULTS, SAILORS, PLACES, SETTINGS = results, sailors, places, settings


def test_weekend(day: date, regattas: list[int]) -> tuple[list[dict], list[dict]]:
    """How well the ratings from `day` predict these regattas."""
    known = RESULTS.before(day, SETTINGS.years_of_results)
    solution = solve(known, SETTINGS)
    races, finals = [], []
    for regatta in regattas:
        actual = RESULTS.only(RESULTS.boats.regatta == regatta)
        about = actual.boats.iloc[0]
        kind = kind_of(about)
        races.append({"kind": kind, "regatta": regatta, **compare_boats(actual, solution.predict(actual.boats))})
        if kind == "National championships":
            # No range is needed here, and the fewest alternatives it can make is one.
            rankings = make_rankings(known, SAILORS, solution, day, replace(SETTINGS, draws=1))
            teams = rankings.women_teams if about.women else rankings.open_teams
            finals.append({"name": about.regatta_name, "year": about.start_date.year, **compare_teams(actual.boats, teams)})
    return races, finals


def compare_boats(actual: Results, predicted: np.ndarray) -> dict:
    """Knowing who's sailing: for every two boats in every race, did the one rated higher finish ahead?"""
    finishes = actual.finishes.assign(
        strength=predicted[actual.finishes.boat], entry=actual.boats.entry.to_numpy()[actual.finishes.boat]
    )
    meetings = finishes.merge(finishes, on="race", suffixes=("", "_other"))
    ahead = meetings.finished & (~meetings.finished_other | (meetings.place < meetings.place_other))
    meetings = meetings[ahead & (meetings.entry != meetings.entry_other)]
    advantage = (meetings.strength - meetings.strength_other) / POINTS
    return {
        "meetings": len(meetings),
        "right": int((advantage > 0).sum()),
        # Punishes being sure and wrong. A coin flip gets 0.693, and lower is better.
        "log_loss": float(np.logaddexp(0, -advantage).sum()),
        # How many the favorite should have won, if the ratings are as sure as they ought to be.
        "expected_right": float((1 / (1 + np.exp(-advantage.abs()))).sum()),
    }


def compare_teams(boats: pd.DataFrame, teams: pd.DataFrame) -> dict:
    """Without knowing who's sailing: the published team ranking against how the regatta finished."""
    entries = boats.drop_duplicates("entry")
    table = pd.DataFrame({"place": entries.entry.map(PLACES), "position": entries.team.map(teams.set_index("team").position)})
    order = table.sort_values("place").position.astype(float).rank()
    return {"agreement": order.corr(table.place.sort_values(), method="spearman"), "winner_was_ranked": int(order.iloc[0]), "teams": len(order)}


# -------------------------------------------------------------------- putting it together


def main() -> None:
    options = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    options.add_argument("--from", dest="first", type=date.fromisoformat, default=date(2022, 1, 1))
    options.add_argument("--to", dest="last", type=date.fromisoformat, default=date.today())
    options.add_argument("--processes", type=int, default=max(1, (os.cpu_count() or 2) - 2))
    options.add_argument("--set", nargs="*", default=[], metavar="NAME=VALUE", help="try another value for a setting")
    args = options.parse_args()
    changes = {name: type(getattr(Settings(), name))(value) for name, value in (change.split("=") for change in args.set)}
    settings = replace(Settings(), **changes)

    source = database_settings()
    print(f"Database: {describe(source)}")
    db = connect(source)
    results = load_results(db, args.first - timedelta(days=365.25 * settings.years_of_results), args.last)
    sailors = load_sailors(db)
    places = read_table(db, "SELECT entry_id, position FROM entry_results").set_index("entry_id").position
    db.close()

    regattas = results.boats.drop_duplicates("regatta")
    regattas = regattas[(regattas.start_date >= args.first) & regattas.apply(kind_of, axis=1).notna()]
    weekends = regattas.groupby(regattas.apply(frozen_on, axis=1)).regatta.apply(list)
    print(f"{len(regattas)} regattas, with ratings from {len(weekends)} different days")

    with ProcessPoolExecutor(args.processes, initializer=start_worker, initargs=(results, sailors, places, settings)) as pool:
        outcomes = list(pool.map(test_weekend, weekends.index, weekends))
    report(pd.DataFrame([row for races, _ in outcomes for row in races]), pd.DataFrame([row for _, finals in outcomes for row in finals]))


def report(races: pd.DataFrame, finals: pd.DataFrame) -> None:
    print("\nKnowing who's sailing: how often the boat rated higher finished ahead")
    everything = races.assign(kind="All of them")
    table = pd.concat([races, everything]).groupby("kind", sort=False).agg(
        regattas=("regatta", "size"), meetings=("meetings", "sum"), right=("right", "sum"),
        expected=("expected_right", "sum"), log_loss=("log_loss", "sum"),
    )
    for column in ("right", "expected", "log_loss"):
        table[column] /= table.meetings
    print(table.to_string(formatters={"right": "{:.2%}".format, "expected": "{:.2%}".format, "log_loss": "{:.4f}".format}))

    if len(finals):
        print("\nWithout knowing who's sailing: the team ranking before each national championship")
        print(finals.sort_values(["year", "name"]).to_string(index=False, float_format="{:.2f}".format))
        first, top_three = (finals.winner_was_ranked == 1).sum(), (finals.winner_was_ranked <= 3).sum()
        print(f"The winner was ranked first in {first} of {len(finals)} and in the top three in {top_three}. Average agreement {finals.agreement.mean():.2f}")


if __name__ == "__main__":
    main()
