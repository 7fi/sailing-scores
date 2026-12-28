"""Makes the published lists from the solved model: open and women's teams, skippers, crews, pairs and singlehanded."""

from dataclasses import dataclass
from datetime import date

import numpy as np
import pandas as pd
import scipy.sparse as sparse

from .recipes import RecipeBook, average, lineup_strength, rate
from .results import Results
from .rosters import listed, months_before, regulars, squad, women
from .settings import AVERAGE_SKIPPER, Settings
from .solve import Solution


@dataclass
class Rankings:
    """
    Every table is sorted best first, with the columns that `rate` in recipes.py gives (rating, margin,
    position, best, worst) after these:
    """

    open_teams: pd.DataFrame  # team
    women_teams: pd.DataFrame  # team
    # Everyone who has raced, but no position without enough races. The parts add up to the rating.
    skippers: pd.DataFrame  # sailor, team, races, ..., own_part, team_part
    crews: pd.DataFrame  # sailor, team, races, ..., own_part, team_part, skippers_part
    pairs: pd.DataFrame  # skipper, crew, team, races
    # Like skippers. None if nobody has sailed singlehanded this school year.
    singlehanded: pd.DataFrame | None = None  # sailor, team, races, ..., own_part, team_part
    # Added by team_racing.py, unless there are no team races on record.
    open_team_racing: pd.DataFrame | None = None  # team
    women_team_racing: pd.DataFrame | None = None  # team


def make_rankings(
    results: Results,
    sailors: pd.DataFrame,
    solution: Solution,
    alternatives: np.ndarray,
    day: date,
    settings: Settings,
) -> Rankings:
    """
    `results` are the ones the solution came from. They all ended before `day`.
    `alternatives` are from solution.alternatives(). `sailors` has everyone's gender and grad_year, by id.
    """
    book = RecipeBook(results, solution)
    values = solution.values
    last_12_months = results.boats[results.boats.start_date >= months_before(day, settings.minimum_races_months)]
    squads = {role: squad(results.boats, sailors, role, day) for role in ("skipper", "crew")}
    alone = squad(results.boats, sailors, "singlehanded", day)

    def rated(
        recipe: sparse.csr_matrix,
        average: np.ndarray,
        plus: np.ndarray | float = 0,
        official: np.ndarray | None = None,
    ) -> pd.DataFrame:
        """How far each is above or below this average (a recipe for one thing), plus `plus`."""
        possible = recipe @ alternatives.T - average @ alternatives.T + np.reshape(plus, (-1, 1))
        return rate(recipe @ values - average @ values + plus, possible, settings.range_covers, official)

    # ---------------------------------------------------------------- skippers: themselves + their team
    skippers = listed(squads["skipper"], last_12_months, "skipper")
    recipe = book.skipper_rating(skippers.sailor, skippers.team)
    official = (skippers.races >= settings.minimum_races).to_numpy()
    # Only gaps between ratings mean anything, so everything is measured from the average ranked skipper.
    average_skipper = average(recipe, official)
    skippers = skippers.join(rated(recipe, average_skipper, AVERAGE_SKIPPER, official))
    skippers["own_part"] = book.just("skipper", skippers.sailor) @ values
    skippers["team_part"] = skippers.rating - AVERAGE_SKIPPER - skippers.own_part

    # ---------------------------------------------------------------- crews: see "Crews" in the README
    crews = listed(squads["crew"], last_12_months, "crew")
    recipe = book.crew_rating(crews.sailor, crews.team, last_12_months, settings)
    official = (crews.races >= settings.minimum_races).to_numpy()
    # A crew's rating is points above or below the average ranked crew.
    crews = crews.join(rated(recipe, average(recipe, official), official=official))
    crews["own_part"] = book.just("crew", crews.sailor) @ values
    crews["skippers_part"] = settings.crew_skipper_share * book.usual_skippers(crews.sailor, last_12_months) @ values
    crews["team_part"] = crews.rating - crews.own_part - crews.skippers_part

    # ---------------------------------------------------------------- pairs: the boat they make together
    known = last_12_months[last_12_months.skipper.isin(skippers.sailor) & last_12_months.crew.isin(crews.sailor)]
    pairs = known.groupby(["skipper", "crew"]).agg(team=("team", "last"), races=("races", "sum")).reset_index()
    pairs = pairs[pairs.races >= settings.minimum_races].reset_index(drop=True)
    recipe = book.just("skipper", pairs.skipper) + book.just("crew", pairs.crew) + book.team_strength(pairs.team)
    pairs = pairs.join(rated(recipe, average_skipper, AVERAGE_SKIPPER))

    # ---------------------------------------------------------------- singlehanded: 1500 is the average of this list
    singlehanded = listed(alone, last_12_months, "singlehanded") if len(alone) else None
    if singlehanded is not None:
        recipe = book.singlehanded_rating(singlehanded.sailor, singlehanded.team)
        official = (singlehanded.races >= settings.singlehanded_minimum_races).to_numpy()
        singlehanded = singlehanded.join(rated(recipe, average(recipe, official), AVERAGE_SKIPPER, official))
        own = book.just("skipper", singlehanded.sailor) + book.just("singlehanded", singlehanded.sailor)
        singlehanded["own_part"] = own @ values
        singlehanded["team_part"] = singlehanded.rating - AVERAGE_SKIPPER - singlehanded.own_part

    # ---------------------------------------------------------------- teams: their best skippers and crews
    def rank_teams(skippers: pd.DataFrame, crews: pd.DataFrame) -> pd.DataFrame:
        skippers = regulars(skippers, settings.team_minimum_races)
        crews = regulars(crews, settings.team_minimum_races)
        # Without a skipper there's too little to go on.
        crews = crews[crews.team.isin(skippers.team)]
        teams, recipe, plus = lineup_strength(book, skippers, crews, settings)
        return pd.DataFrame({"team": teams}).join(rated(recipe, average_skipper, plus + AVERAGE_SKIPPER))

    # The women's list is for teams that have sailed a women's regatta in the last 12 months.
    are_women = women(results.boats, sailors)
    race_as_women = last_12_months.team[last_12_months.women & ~last_12_months.singlehanded]
    women_squads = [
        everyone[everyone.sailor.isin(are_women) & everyone.team.isin(race_as_women)] for everyone in squads.values()
    ]
    lists = {
        "open_teams": rank_teams(squads["skipper"], squads["crew"]),
        "women_teams": rank_teams(*women_squads),
        "skippers": skippers,
        "crews": crews,
        "pairs": pairs,
        "singlehanded": singlehanded,
    }
    # Best first, with those who have no position yet after everyone who does.
    for name, table in lists.items():
        if table is not None:
            lists[name] = table.sort_values(["position", "rating"], ascending=[True, False], ignore_index=True)
    return Rankings(**lists)
