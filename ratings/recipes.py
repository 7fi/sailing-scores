"""
How a rating is put together, and how sure we are of it.

Every rating is a sum of some of the model's unknowns. A skipper's is their own part, plus their team's,
plus their conference's. So each list is written as a recipe: a table with a row for each thing on the
list and a column for each unknown, saying how much of it goes in. Applying a recipe to the best values
gives the ratings, and applying it to the alternatives gives the ranges.
"""

import numpy as np
import pandas as pd
import scipy.sparse as sparse

from .results import Results
from .settings import Settings
from .solve import Solution


class RecipeBook:
    """Recipes for the pieces ratings are made of. They can be added together and multiplied by a share."""

    def __init__(self, results: Results, solution: Solution):
        self.solution = solution
        self.conference_of = results.boats.drop_duplicates("team", keep="last").set_index("team").conference

    def just(self, part: str, who: pd.Series) -> sparse.csr_matrix:
        """The latest value of one part ("skipper", "team"...) for each of `who`."""
        column = self.solution.parts[part].latest_unknown(who)
        shape = (len(column), self.solution.model.unknowns)
        return sparse.csr_matrix((np.ones(len(column)), (np.arange(len(column)), column)), shape=shape)

    def team_strength(self, teams: pd.Series) -> sparse.csr_matrix:
        return self.just("team", teams) + self.just("conference", teams.map(self.conference_of))

    def usual_skippers(self, crews: pd.Series, boats: pd.DataFrame) -> sparse.csr_matrix:
        """The average of the skippers each crew sailed with in these boats, by races together."""
        together = boats[boats.crew.isin(crews) & (boats.skipper > 0)]
        share = together.races / together.groupby("crew").races.transform("sum")
        row = pd.Series(np.arange(len(crews)), index=crews)[together.crew].to_numpy()
        return combine(row, share, len(crews)) @ self.just("skipper", together.skipper)

    def skipper_rating(self, skippers: pd.Series, teams: pd.Series) -> sparse.csr_matrix:
        """Themselves and their team."""
        return self.just("skipper", skippers) + self.team_strength(teams)

    def crew_rating(
        self, crews: pd.Series, teams: pd.Series, last_12_months: pd.DataFrame, settings: Settings
    ) -> sparse.csr_matrix:
        """Themselves, a share of their usual skippers and a share of their team: see "Crews" in the README."""
        return (
            self.just("crew", crews)
            + settings.crew_skipper_share * self.usual_skippers(crews, last_12_months)
            + settings.crew_team_share * self.team_strength(teams)
        )


def lineup_strength(
    book: RecipeBook, skippers: pd.DataFrame, crews: pd.DataFrame, settings: Settings
) -> tuple[np.ndarray, sparse.csr_matrix, np.ndarray]:
    """
    Each team with its best skippers and crews sailing: the team, plus the average of its best skippers,
    plus the average of its best crews. `skippers` and `crews` have a `sailor` and a `team`. Nobody sails in
    two seats: someone who does both well enough is one of the skippers.

    Returns the teams, their recipes, and what to add for places nobody can fill.
    """
    teams = np.union1d(skippers.team, crews.team)
    recipe = book.team_strength(pd.Series(teams))
    plus = np.zeros(len(teams))
    seated: list[int] = []
    for role, squad, seats, missing in (
        ("skipper", skippers, settings.team_skippers, settings.missing_skipper),
        ("crew", crews, settings.team_crews, settings.missing_crew),
    ):
        available = squad[~squad.sailor.isin(seated)]
        available = available.assign(own=book.just(role, available.sailor) @ book.solution.values)
        lineup = available.sort_values("own", ascending=False).groupby("team").head(seats)
        row = np.searchsorted(teams, lineup.team)
        recipe = recipe + combine(row, np.full(len(lineup), 1 / seats), len(teams)) @ book.just(role, lineup.sailor)
        plus += missing * (1 - np.bincount(row, minlength=len(teams)) / seats)
        seated.extend(lineup.sailor)
    return teams, recipe, plus


def combine(row: np.ndarray, share: np.ndarray, rows: int) -> sparse.csr_matrix:
    """`combine(...) @ recipe` adds up the lines of a recipe: line i goes into `row[i]`, times `share[i]`."""
    return sparse.csr_matrix((share, (row, np.arange(len(row)))), shape=(rows, len(row)))


def average(recipe: sparse.csr_matrix, official: np.ndarray) -> np.ndarray:
    """
    The average of the official rows. After a long break (COVID) nobody may have raced enough, and then it's
    the average of everyone, or zero if there's no one at all.
    """
    rows = recipe[official] if official.any() else recipe
    return np.asarray(rows.sum(axis=0)) / max(rows.shape[0], 1)


def compared_with(average: np.ndarray, recipe: sparse.csr_matrix) -> sparse.csr_matrix:
    """The recipe for how far each is above or below this average."""
    every_row = sparse.csr_matrix(np.ones((recipe.shape[0], 1)))
    return recipe - every_row @ sparse.csr_matrix(average)


def rate(
    rating: np.ndarray, possible: np.ndarray, range_covers: float, official: np.ndarray | None = None
) -> pd.DataFrame:
    """
    A table with a row for each thing on a list, given its rating and (a column per alternative) what its
    rating could possibly be:

    rating, margin         the true rating is this close, as often as `range_covers` says
    position, best, worst  1 is the highest rating; the true position is from best to worst, as often

    Rows that aren't `official` get no position. None: they all are.
    """
    ends = [(1 - range_covers) / 2, (1 + range_covers) / 2]
    low, high = np.quantile(possible, ends, axis=1)
    table = pd.DataFrame({"rating": rating, "margin": (high - low) / 2})
    everyone = np.full(len(table), True)
    return table.join(places(rating, possible, range_covers, everyone if official is None else official))


def places(rating: np.ndarray, possible: np.ndarray, range_covers: float, official: np.ndarray) -> pd.DataFrame:
    """The position, best and worst of `rate`, for a list with only the `official` rows on it."""
    ends = [(1 - range_covers) / 2, (1 + range_covers) / 2]
    position = positions(rating[official].reshape(-1, 1))[:, 0]
    best, worst = np.quantile(positions(possible[official]), ends, axis=1)
    on_the_list = pd.DataFrame({"position": position, "best": best, "worst": worst}, index=np.flatnonzero(official))
    return on_the_list.round().reindex(range(len(official))).astype("Int64")


def positions(ratings: np.ndarray) -> np.ndarray:
    """In each column, 1 for the highest rating, 2 for the next, and so on."""
    return (-ratings).argsort(axis=0, kind="stable").argsort(axis=0) + 1
