"""
Measures how accurate the ratings are, by making them predict regattas they haven't seen.

    python -m ratings.backtest                       fleet racing, 2022 onward: the figures in the README
    python -m ratings.backtest --team-racing         team racing, fall 2022 onward

Each regatta is predicted from only what had happened by the week it was sailed. For fleet racing that's
every national championship, conference championship and interconference regatta, and every singlehanded one.

To try other settings, add for example `--set skipper_spread=150 --from 2013-01-01 --to 2020-01-01` (for
team racing, `--from 2019-01-01 --to 2022-08-01`). Those are the years the settings were chosen on. Don't
choose settings by how they do on later years: the figures above would mean nothing once the ratings had
been fitted to the results that test them.
"""

import argparse
import os
from concurrent.futures import ProcessPoolExecutor
from dataclasses import replace
from datetime import date, timedelta

import numpy as np
import pandas as pd

from .database import Database, database_settings, describe
from .processors import processors
from .rankings import make_rankings
from .results import Results, load_results, load_sailors, read_table
from .settings import POINTS, Settings
from .solve import Solution, solve_fleet_racing
from .team_racing import TeamRacing, load_team_races

FLEET_RACING_KINDS = {
    "conference_championship": "Conference championships",
    "intersectional": "Interconference regattas",
    "cross_regional": "Interconference regattas",
    "showcase": "Interconference regattas",
}


def fleet_racing_kind(regatta: pd.Series) -> str | None:
    if regatta.singlehanded:
        return "Singlehanded"
    if regatta.regatta_type == "championship":
        return "National semifinals" if "semi" in regatta.regatta_name.lower() else "National championships"
    return FLEET_RACING_KINDS.get(regatta.regatta_type)


def team_racing_kind(regatta: pd.Series) -> str:
    kinds = {"championship": "National championships", "conference_championship": "Conference championships"}
    return kinds.get(regatta.regatta_type, "Other regattas") + (", women" if regatta.women else ", open")


def frozen_on(regatta: pd.Series) -> date:
    """The day the ratings are from: the start of a national championship, or the Thursday before a weekend."""
    if regatta.regatta_type == "championship":
        return regatta.start_date
    return regatta.start_date - timedelta(days=(regatta.start_date.weekday() - 3) % 7)


# -------------------------------------------------------------------- predicting one weekend


class Tester:
    """Everything a process needs to predict any weekend."""

    def __init__(
        self, results: Results, sailors: pd.DataFrame, places: pd.Series, team_races: pd.DataFrame, settings: Settings
    ):
        self.results, self.sailors, self.places = results, sailors, places
        self.team_races, self.settings = team_races, settings

    def fleet_racing(self, day: date, regattas: list[int]) -> tuple[list[dict], list[dict]]:
        """How well the ratings from `day` predict these regattas."""
        known = self.results.before(day, self.settings.years_of_results)
        solution = solve_fleet_racing(known, self.settings)
        races, finals = [], []
        for regatta in regattas:
            actual = self.results.only(self.results.boats.regatta == regatta)
            about = actual.boats.iloc[0]
            kind = fleet_racing_kind(about)
            advantages = advantages_in_fleet_races(actual, expected_strength(solution, actual.boats))
            races.append({"kind": kind, **score(advantages)})
            if kind == "National championships":
                rankings = make_rankings(known, self.sailors, solution, solution.alternatives(1), day, self.settings)
                teams = rankings.women_teams if about.women else rankings.open_teams
                compared = self.compare_teams(actual.boats, teams)
                finals.append({"year": about.start_date.year, "name": about.regatta_name, **compared})
        return races, finals

    def compare_teams(self, boats: pd.DataFrame, teams: pd.DataFrame) -> dict:
        """The published team ranking, which doesn't know who's sailing, against how the regatta finished."""
        entries = boats.drop_duplicates("entry")
        position = entries.team.map(teams.set_index("team").position)
        table = pd.DataFrame({"place": entries.entry.map(self.places), "position": position})
        table = table.sort_values("place").astype(float)
        ranked = table.position.rank()
        return {"teams": len(table), "winner_was_ranked": int(ranked.iloc[0]), "agreement": ranked.corr(table.place)}

    def team_racing(self, day: date, regattas: list[int]) -> tuple[list[dict], list[dict]]:
        known = self.results.before(day, self.settings.years_of_results)
        solution = solve_fleet_racing(known, self.settings)
        oldest = day - timedelta(days=365.25 * self.settings.team_racing_years)
        races = self.team_races
        earlier = races[(races.end_date < day) & (races.start_date >= oldest)]
        alternatives = solution.alternatives(1)
        model = TeamRacing(earlier, known, self.sailors, solution, alternatives, day, self.settings)
        found = []
        for _, regatta in races[races.regatta.isin(regattas)].groupby("regatta"):
            strength = pd.Series(model.predict(regatta), index=regatta.race)
            winners, losers = strength[regatta.won.to_numpy()], strength[~regatta.won.to_numpy()]
            found.append({"kind": team_racing_kind(regatta.iloc[0]), **score((winners - losers).to_numpy())})
        return found, []


def expected_strength(solution: Solution, boats: pd.DataFrame) -> np.ndarray:
    """How strong these boats should be, from who's in them, their team and whether they're at home."""
    home = solution.values[solution.parts["home"].first] * boats.home.to_numpy(float)
    alone = solution.latest("singlehanded", boats.skipper) * boats.singlehanded.to_numpy(float)
    return home + alone + sum(solution.latest(part, boats[part]) for part in ("skipper", "crew", "team", "conference"))


def advantages_in_fleet_races(actual: Results, expected: np.ndarray) -> np.ndarray:
    """For every two boats in every race, how much stronger we expected the one that finished ahead to be."""
    boat = actual.finishes.boat
    finishes = actual.finishes.assign(strength=expected[boat], entry=actual.boats.entry.to_numpy()[boat])
    meetings = finishes.merge(finishes, on="race", suffixes=("", "_other"))
    ahead = meetings.finished & (~meetings.finished_other | (meetings.place < meetings.place_other))
    meetings = meetings[ahead & (meetings.entry != meetings.entry_other)]  # In combined scoring, teammates meet.
    return (meetings.strength - meetings.strength_other).to_numpy()


def score(advantage: np.ndarray) -> dict:
    """How good the predictions were, from how many points the winner of each meeting was expected to be ahead."""
    advantage = advantage / POINTS
    return {
        "regattas": 1,
        "meetings": len(advantage),
        "right": (advantage > 0).sum(),
        # How many the favorites should have won, if they're as big favorites as the ratings say.
        "expected": (1 / (1 + np.exp(-np.abs(advantage)))).sum(),
        # Punishes being sure and wrong. A coin flip gets 0.693, and lower is better.
        "log_loss": np.logaddexp(0, -advantage).sum(),
    }


# -------------------------------------------------------------------- all of them


def main() -> None:
    options = argparse.ArgumentParser(
        prog="ratings.backtest", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    options.add_argument("--team-racing", action="store_true")
    options.add_argument("--from", dest="first", type=date.fromisoformat)
    options.add_argument("--to", dest="last", type=date.fromisoformat, default=date.today())
    options.add_argument("--set", nargs="*", default=[], metavar="NAME=VALUE")
    options.add_argument("--processes", type=int, default=max(1, processors() - 2))
    args = options.parse_args()
    first = args.first or (date(2022, 8, 1) if args.team_racing else date(2022, 1, 1))
    changes = dict(change.split("=") for change in args.set)
    settings = replace(
        Settings(), **{name: type(getattr(Settings(), name))(value) for name, value in changes.items()}
    )

    source = database_settings()
    print(f"Database: {describe(source)}")
    with Database(source) as db:
        results = load_results(db, first - timedelta(days=365.25 * settings.years_of_results), args.last)
        team_races = load_team_races(db, first - timedelta(days=365.25 * settings.team_racing_years), args.last)
        sailors = load_sailors(db)
        places = read_table(db, "SELECT entry_id, position FROM entry_results").set_index("entry_id").position
        results, team_races, sailors = results(), team_races(), sailors()
    tester = Tester(results, sailors, places, team_races, settings)

    regattas = (team_races if args.team_racing else results.boats).drop_duplicates("regatta")
    regattas = regattas[regattas.start_date >= first]
    if not args.team_racing:
        regattas = regattas[regattas.apply(fleet_racing_kind, axis=1).notna()]
    weekends = regattas.groupby(regattas.apply(frozen_on, axis=1)).regatta.apply(list)
    print(f"Predicting {len(regattas)} regattas, with ratings from {len(weekends)} different days")
    test = "team_racing" if args.team_racing else "fleet_racing"
    os.environ["RATINGS_PROCESSORS"] = "1"  # Each process predicts a weekend of its own.
    with ProcessPoolExecutor(args.processes, initializer=start_process, initargs=(tester,)) as pool:
        outcomes = list(pool.map(run_test, [test] * len(weekends), weekends.index, weekends))
    report([row for races, _ in outcomes for row in races], [row for _, finals in outcomes for row in finals])


def start_process(tester: Tester) -> None:
    global TESTER
    TESTER = tester


def run_test(test: str, day: date, regattas: list[int]) -> tuple[list[dict], list[dict]]:
    return getattr(TESTER, test)(day, regattas)


def report(races: list[dict], finals: list[dict]) -> None:
    races = pd.DataFrame(races)
    table = pd.concat([races, races.assign(kind="All of them")]).groupby("kind", sort=False).sum()
    for column in ("right", "expected", "log_loss"):
        table[column] /= table.meetings
    percent = "{:.2%}".format
    print("\nHow often the one rated higher won, for every two that met in a race")
    print(table.to_string(formatters={"right": percent, "expected": percent, "log_loss": "{:.4f}".format}))

    if finals:
        table = pd.DataFrame(finals).sort_values(["year", "name"])
        print("\nThe team ranking before each national championship, without knowing who would sail")
        print(table.to_string(index=False, float_format="{:.2f}".format))
        first, top_three = (table.winner_was_ranked == 1).sum(), (table.winner_was_ranked <= 3).sum()
        print(f"The winner was ranked first in {first} of {len(table)} and in the top three in {top_three}.")
        print(f"Average agreement: {table.agreement.mean():.2f}")


if __name__ == "__main__":
    main()
