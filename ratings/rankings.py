"""
Turns the solved model into the published lists: open and women's teams, skippers, crews and pairs.

Every rating is a sum of some of the model's unknowns. A skipper's is their own part, plus their team's,
plus their conference's. So each list is written as a recipe: a table with a row for each thing on the
list and a column for each unknown, saying how much of it goes in. Applying the recipe to the best values
gives the ratings, and applying it to the alternatives gives the ranges.
"""
from dataclasses import dataclass
from datetime import date

import numpy as np
import pandas as pd
import scipy.sparse as sparse

from .results import Results
from .settings import AVERAGE_SKIPPER, Settings
from .solve import Solution

SCHOOL_YEAR_STARTS = 8  # August
# Until then, sailors who raced last spring and haven't graduated are listed without having raced this fall.
RETURNING_UNTIL = 11  # November


@dataclass
class Rankings:
    # Columns in all of them: rating, margin, position, best, worst. Sorted best first.
    open_teams: pd.DataFrame  # team
    women_teams: pd.DataFrame  # team
    skippers: pd.DataFrame  # sailor, team, races, own_part, team_part. No position with too few races.
    crews: pd.DataFrame  # The same, and skippers_part.
    pairs: pd.DataFrame  # skipper, crew, team, races


def make_rankings(results: Results, sailors: pd.DataFrame, solution: Solution, day: date, settings: Settings) -> Rankings:
    """
    `results` are the ones the solution came from. `sailors` has everyone's gender and grad_year, by id.
    `day` is the day the rankings are for; results from that day on aren't in them.
    """
    book = _RecipeBook(results, solution)
    alternatives = solution.alternatives(settings.draws)
    squads = {role: _squad(results.boats, sailors, role, day) for role in ("skipper", "crew")}
    last_12_months = results.boats[results.boats.start_date >= _months_before(day, settings.minimum_races_months)]

    def score(recipe: sparse.csr_matrix, official: np.ndarray | None = None, plus: np.ndarray | float = 0) -> pd.DataFrame:
        return _score(recipe, solution.values, alternatives, settings.range_covers, official, plus)

    # ---------------------------------------------------------------- skippers
    skippers = _listed(squads["skipper"], last_12_months, "skipper", day)
    official = (skippers.races >= settings.minimum_races).to_numpy()
    recipe = book.take("skipper", skippers.sailor) + book.team_strength(skippers.team)
    # Only gaps between ratings mean anything, so say what they're measured from: the average ranked skipper.
    average_skipper = recipe[official].mean(axis=0)
    skippers = skippers.join(score(_compared_with(average_skipper, recipe), official))
    skippers["own_part"] = book.take("skipper", skippers.sailor) @ solution.values
    skippers["team_part"] = skippers.rating - skippers.own_part

    # ---------------------------------------------------------------- crews
    crews = _listed(squads["crew"], last_12_months, "crew", day)
    official = (crews.races >= settings.minimum_races).to_numpy()
    own = book.take("crew", crews.sailor)
    team = settings.crew_team_share * book.team_strength(crews.team)
    usual_skippers = settings.crew_skipper_share * book.usual_skippers(crews.sailor, last_12_months)
    recipe = own + team + usual_skippers
    average_crew = recipe[official].mean(axis=0)
    crews = crews.join(score(_compared_with(average_crew, recipe), official))
    crews["own_part"] = own @ solution.values
    crews["skippers_part"] = usual_skippers @ solution.values
    crews["team_part"] = crews.rating - crews.own_part - crews.skippers_part

    # ---------------------------------------------------------------- pairs
    known = last_12_months[(last_12_months.skipper > 0) & (last_12_months.crew > 0)]
    pairs = known.groupby(["skipper", "crew"]).agg(team=("team", "last"), races=("races", "sum")).reset_index()
    pairs = pairs[
        (pairs.races >= settings.minimum_races) & pairs.skipper.isin(skippers.sailor) & pairs.crew.isin(crews.sailor)
    ].reset_index(drop=True)
    recipe = book.take("skipper", pairs.skipper) + book.take("crew", pairs.crew) + book.team_strength(pairs.team)
    pairs = pairs.join(score(_compared_with(average_skipper, recipe)))

    # ---------------------------------------------------------------- teams
    def teams(women_only: bool) -> pd.DataFrame:
        able = {role: squad[squad.sailor.isin(_women(results.boats, sailors))] if women_only else squad for role, squad in squads.items()}
        lineups = {role: _regulars(squad, settings) for role, squad in able.items()}
        table = pd.DataFrame({"team": np.unique(np.concatenate([lineup.team for lineup in lineups.values()]))})
        recipe = book.team_strength(table.team)
        filled_in = np.zeros(len(table))
        for role, seats, missing in (
            ("skipper", settings.team_skippers, settings.missing_skipper),
            ("crew", settings.team_crews, settings.missing_crew),
        ):
            best = lineups[role].assign(own=book.take(role, lineups[role].sailor) @ solution.values)
            best = best.sort_values("own", ascending=False).groupby("team").head(seats)
            row = np.searchsorted(table.team, best.team)
            who_sails = sparse.csr_matrix((np.full(len(best), 1 / seats), (row, np.arange(len(best)))), shape=(len(table), len(best)))
            recipe = recipe + who_sails @ book.take(role, best.sailor)
            filled_in += missing * (seats - np.bincount(row, minlength=len(table))) / seats
        return table.join(score(_compared_with(average_skipper, recipe), plus=filled_in))

    lists = {
        "open_teams": teams(women_only=False),
        "women_teams": teams(women_only=True),
        "skippers": skippers,
        "crews": crews,
        "pairs": pairs,
    }
    for name, table in lists.items():
        if name != "crews":  # Crews are shown as points above or below the average crew.
            table["rating"] += AVERAGE_SKIPPER
        lists[name] = table.sort_values(["position", "rating"], ascending=[True, False]).reset_index(drop=True)
    return Rankings(**lists)


class _RecipeBook:
    """Recipes for the pieces that ratings are put together from."""

    def __init__(self, results: Results, solution: Solution):
        self.parts = solution.parts
        self.unknowns = solution.model.unknowns
        self.conference_of = results.boats.drop_duplicates("team", keep="last").set_index("team").conference

    def take(self, part: str, who: pd.Series) -> sparse.csr_matrix:
        """One of a part's latest unknown for each of `who`."""
        column = self.parts[part].latest_unknown(who)
        return sparse.csr_matrix((np.ones(len(column)), (np.arange(len(column)), column)), shape=(len(column), self.unknowns))

    def team_strength(self, teams: pd.Series) -> sparse.csr_matrix:
        return self.take("team", teams) + self.take("conference", teams.map(self.conference_of))

    def usual_skippers(self, crews: pd.Series, boats: pd.DataFrame) -> sparse.csr_matrix:
        """The average of the skippers each crew sailed with in these boats, by races together."""
        together = boats[boats.crew.isin(crews) & (boats.skipper > 0)]
        row = pd.Series(np.arange(len(crews)), index=crews)[together.crew].to_numpy()
        share = together.races / together.groupby("crew").races.transform("sum")
        average = sparse.csr_matrix((share, (row, np.arange(len(together)))), shape=(len(crews), len(together)))
        return average @ self.take("skipper", together.skipper)


def _compared_with(average: np.ndarray, recipe: sparse.csr_matrix) -> sparse.csr_matrix:
    """The recipe for how far each is above or below this average."""
    every_row = sparse.csr_matrix(np.ones((recipe.shape[0], 1)))
    return recipe - every_row @ sparse.csr_matrix(average)


def _score(
    recipe: sparse.csr_matrix,
    best: np.ndarray,
    alternatives: np.ndarray,
    range_covers: float,
    official: np.ndarray | None,
    plus: np.ndarray | float,
) -> pd.DataFrame:
    """
    Ratings, positions and ranges for everything in a recipe. `plus` is added to the ratings. Only
    `official` rows get a position; None means they all are.
    """
    rating = recipe @ best + plus
    # A row per thing on the list and a column per alternative.
    possible = recipe @ alternatives.T + np.reshape(plus, (-1, 1))
    official = np.ones(len(rating), dtype=bool) if official is None else official
    ends = [(1 - range_covers) / 2, (1 + range_covers) / 2]

    low_rating, high_rating = np.quantile(possible, ends, axis=1)
    table = pd.DataFrame({"rating": rating, "margin": (high_rating - low_rating) / 2})
    best_position, worst_position = np.quantile(_positions(possible[official]), ends, axis=1)
    positions = _positions(rating[official, None])[:, 0]
    for name, column in {"position": positions, "best": best_position, "worst": worst_position}.items():
        table.loc[official, name] = np.round(column)
        table[name] = table[name].astype("Int64")
    return table


def _positions(ratings: np.ndarray) -> np.ndarray:
    """1 for the highest in each column, 2 for the next, and so on."""
    return (-ratings).argsort(axis=0, kind="stable").argsort(axis=0) + 1


# -------------------------------------------------------------------- who is on the lists


def school_year_start(day: date) -> date:
    return date(day.year if day.month >= SCHOOL_YEAR_STARTS else day.year - 1, SCHOOL_YEAR_STARTS, 1)


def _squad(boats: pd.DataFrame, sailors: pd.DataFrame, role: str, day: date) -> pd.DataFrame:
    """
    Everyone who has sailed for each team in this role this school year, then (`returning`) those who last
    did in the spring before and haven't graduated.
    """
    start = school_year_start(day)

    def raced(some: pd.DataFrame) -> pd.DataFrame:
        known = some[some[role] > 0]
        grouped = known.groupby([role, "team"]).agg(races=("races", "sum"), last_raced=("end_date", "max"))
        return grouped.reset_index().rename(columns={role: "sailor"})

    this_year = raced(boats[boats.start_date >= start])
    spring = raced(boats[(boats.start_date >= date(start.year, 1, 1)) & (boats.start_date < start)])
    graduates = spring.sailor.map(sailors.grad_year)
    # The class of 2027 graduates at the end of the school year that starts in 2026.
    returning = spring[~spring.sailor.isin(this_year.sailor) & ~(graduates <= start.year)]
    return pd.concat([this_year.assign(returning=False), returning.assign(returning=True)], ignore_index=True)


def _listed(squad: pd.DataFrame, last_12_months: pd.DataFrame, role: str, day: date) -> pd.DataFrame:
    """Who is on the skipper or crew list, with the team they raced for last and their races in 12 months."""
    if day >= date(school_year_start(day).year, RETURNING_UNTIL, 1):
        squad = squad[~squad.returning]
    latest = squad.sort_values("last_raced", kind="stable").drop_duplicates("sailor", keep="last")
    races = last_12_months.groupby(role).races.sum()
    return latest.assign(races=latest.sailor.map(races).fillna(0).astype(int))[["sailor", "team", "races"]].reset_index(drop=True)


def _regulars(squad: pd.DataFrame, settings: Settings) -> pd.DataFrame:
    """
    The sailors a team can count. Early in the fall a team may not have enough of this year's yet, and then
    its returning ones count too.
    """
    enough = squad[squad.races >= settings.team_minimum_races]
    this_year = enough[~enough.returning]
    ready = this_year.groupby("team").size()
    ready = ready[ready >= settings.team_skippers].index
    return pd.concat([this_year, enough[enough.returning & ~enough.team.isin(ready)]])


def _women(boats: pd.DataFrame, sailors: pd.DataFrame) -> np.ndarray:
    """Women, by their gender on record, or if there is none by having sailed a women's regatta."""
    in_womens_regattas = np.union1d(boats.skipper[boats.women], boats.crew[boats.women])
    gender = sailors.gender
    return np.union1d(sailors.index[gender == "F"], np.setdiff1d(in_womens_regattas, sailors.index[gender == "M"]))


def _months_before(day: date, months: int) -> date:
    return (pd.Timestamp(day) - pd.DateOffset(months=months)).date()
