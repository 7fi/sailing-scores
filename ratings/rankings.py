"""Makes the published lists from the solved model: open and women's teams, skippers, crews and pairs."""

from dataclasses import dataclass
from datetime import date

import numpy as np
import pandas as pd
import scipy.sparse as sparse

from .recipes import RecipeBook, average, compared_with, lineup_strength, places, rate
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
    # Women with enough races in women's regattas also have a place among each other, by the same rating:
    # women_position, women_best and women_worst.
    skippers: pd.DataFrame  # sailor, team, races, ..., own_part, team_part
    crews: pd.DataFrame  # sailor, team, races, ..., own_part, team_part, skippers_part
    pairs: pd.DataFrame  # skipper, crew, team, races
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
    are_women = women(results.boats, sailors)
    squads = {role: squad(results.boats, sailors, role, day) for role in ("skipper", "crew")}

    def rated(
        recipe: sparse.csr_matrix,
        plus: np.ndarray | float = 0,
        official: np.ndarray | None = None,
        womens: pd.Series | None = None,
    ) -> pd.DataFrame:
        rating = recipe @ values + plus
        possible = recipe @ alternatives.T + np.reshape(plus, (-1, 1))
        table = rate(rating, possible, settings.range_covers, official)
        if womens is None:
            return table
        return table.join(places(rating, possible, settings.range_covers, womens.to_numpy()).add_prefix("women_"))

    # ---------------------------------------------------------------- skippers: themselves + their team
    skippers = listed(squads["skipper"], last_12_months, "skipper")
    own = book.just("skipper", skippers.sailor)
    recipe = own + book.team_strength(skippers.team)
    official = (skippers.races >= settings.minimum_races).to_numpy()
    # Only gaps between ratings mean anything, so everything is measured from the average ranked skipper.
    average_skipper = average(recipe, official)
    womens = skippers.sailor.isin(are_women) & (skippers.womens_races >= settings.minimum_races)
    skippers = skippers.join(rated(compared_with(average_skipper, recipe), AVERAGE_SKIPPER, official, womens))
    skippers["own_part"] = own @ values
    skippers["team_part"] = skippers.rating - AVERAGE_SKIPPER - skippers.own_part

    # ---------------------------------------------------------------- crews: see "Crews" in the README
    crews = listed(squads["crew"], last_12_months, "crew")
    own = book.just("crew", crews.sailor)
    usual_skippers = settings.crew_skipper_share * book.usual_skippers(crews.sailor, last_12_months)
    recipe = own + usual_skippers + settings.crew_team_share * book.team_strength(crews.team)
    official = (crews.races >= settings.minimum_races).to_numpy()
    # A crew's rating is points above or below the average ranked crew.
    womens = crews.sailor.isin(are_women) & (crews.womens_races >= settings.minimum_races)
    recipe = compared_with(average(recipe, official), recipe)
    crews = crews.join(rated(recipe, official=official, womens=womens))
    crews["own_part"] = own @ values
    crews["skippers_part"] = usual_skippers @ values
    crews["team_part"] = crews.rating - crews.own_part - crews.skippers_part

    # ---------------------------------------------------------------- pairs: the boat they make together
    known = last_12_months[last_12_months.skipper.isin(skippers.sailor) & last_12_months.crew.isin(crews.sailor)]
    known = known.assign(womens_races=known.races.where(known.women, 0))
    counts = {"team": ("team", "last"), "races": ("races", "sum"), "womens_races": ("womens_races", "sum")}
    pairs = known.groupby(["skipper", "crew"]).agg(**counts).reset_index()
    pairs = pairs[pairs.races >= settings.minimum_races].reset_index(drop=True)
    recipe = book.just("skipper", pairs.skipper) + book.just("crew", pairs.crew) + book.team_strength(pairs.team)
    both_women = pairs.skipper.isin(are_women) & pairs.crew.isin(are_women)
    womens = both_women & (pairs.womens_races >= settings.minimum_races)
    recipe = compared_with(average_skipper, recipe)
    pairs = pairs.join(rated(recipe, AVERAGE_SKIPPER, womens=womens))

    # ---------------------------------------------------------------- teams: their best skippers and crews
    def rank_teams(skippers: pd.DataFrame, crews: pd.DataFrame) -> pd.DataFrame:
        skippers = regulars(skippers, settings.team_minimum_races)
        crews = regulars(crews, settings.team_minimum_races)
        # Without a skipper there's too little to go on.
        crews = crews[crews.team.isin(skippers.team)]
        teams, recipe, plus = lineup_strength(book, skippers, crews, settings)
        return pd.DataFrame({"team": teams}).join(rated(compared_with(average_skipper, recipe), plus + AVERAGE_SKIPPER))

    # The women's list is for teams that have sailed a women's regatta in the last 12 months.
    race_as_women = last_12_months.team[last_12_months.women]
    women_squads = [
        everyone[everyone.sailor.isin(are_women) & everyone.team.isin(race_as_women)] for everyone in squads.values()
    ]
    lists = {
        "open_teams": rank_teams(squads["skipper"], squads["crew"]),
        "women_teams": rank_teams(*women_squads),
        "skippers": skippers,
        "crews": crews,
        "pairs": pairs,
    }
    # Best first, with those who have no position yet after everyone who does.
    for name, table in lists.items():
        lists[name] = table.sort_values(["position", "rating"], ascending=[True, False], ignore_index=True)
    return Rankings(**lists)
