"""
What each regatta did to the rating of everyone who sailed it: how many points higher or lower they're rated
than if they had stayed home.

Leaving a sailor out and solving again would answer that, but there are hundreds of them every weekend. This
takes only the first step the solver would, from the ratings we have toward the ones without them, which gets
nearly all of the way. (The rough answer it uses pretends that the rest of the fleet stays where it is: see
StepFinder.) Tried on 39 sailors against solving again: half were within 0.3 points, and the furthest off said
81 instead of 90.
"""

from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta

import numpy as np
import pandas as pd
import scipy.sparse as sparse

from .processors import processors
from .rankings import Rankings
from .recipes import RecipeBook
from .results import Results
from .rosters import months_before
from .settings import POINTS, Settings
from .solve import Solution

# Results sometimes come in late. A regatta that ended longer ago than this, and still hasn't been counted by
# any run, is from before there were rankings.
NEW_FOR = timedelta(days=30)


def new_regattas(boats: pd.DataFrame, already_counted: set[int], day: date) -> list[int]:
    """The regattas, of those that these boats sailed, that count in the rankings for the first time on this day."""
    recent = boats[(boats.end_date >= day - NEW_FOR) & (boats.end_date < day)]
    return [regatta for regatta in recent.regatta.unique() if regatta not in already_counted]


def rating_changes(
    results: Results, solution: Solution, rankings: Rankings, regattas: list[int], day: date, settings: Settings
) -> pd.DataFrame:
    """The change each of these regattas made. Columns: regatta, role, sailor, points."""
    boats, surprise = results.boats, solution.evidence.surprise
    # How much each boat's races say about its strength.
    information = solution.races.information(solution.evidence.pair_weight)

    book = RecipeBook(results, solution)
    last_12_months = boats[boats.start_date >= months_before(day, settings.minimum_races_months)]
    skippers, crews = rankings.skippers, rankings.crews
    recipes = {
        "skipper": (skippers.sailor, book.skipper_rating(skippers.sailor, skippers.team)),
        "crew": (crews.sailor, book.crew_rating(crews.sailor, crews.team, last_12_months, settings)),
    }
    # Someone's singlehanded and skipper ratings share a part, so every regatta they steer at changes both.
    if (alone := rankings.singlehanded) is not None:
        recipes["singlehanded"] = (alone.sailor, book.singlehanded_rating(alone.sailor, alone.team))

    sailed_together = last_12_months[["regatta", "skipper", "crew", "races"]]

    def from_new_skippers(regatta: int, crews: pd.Series) -> np.ndarray:
        """A crew's rating also changes with who they sail with, whatever the results."""
        theirs = sailed_together[sailed_together.crew.isin(crews)]
        now, before = book.usual_skippers(crews, theirs), book.usual_skippers(crews, theirs[theirs.regatta != regatta])
        return settings.crew_skipper_share * (now - before) @ solution.values

    row_of = {role: pd.Series(np.arange(len(sailors)), index=sailors) for role, (sailors, _) in recipes.items()}
    steps, arranged = solution.step_finder, solution.model.arranged
    recipe_of = {role: recipe[:, arranged.order].tocsr() for role, (_, recipe) in recipes.items()}

    def changes_from(regatta: int) -> list[tuple]:
        fleet = boats[boats.regatta == regatta]
        design = arranged.design[fleet.index]
        # Usually one boat each, but some sail in two divisions, or with two crews.
        boats_of = {role: fleet.groupby("crew" if role == "crew" else "skipper").indices for role in recipes}
        listed = {
            role: pd.Series([sailor for sailor in theirs if sailor in row_of[role]], dtype=np.int64)
            for role, theirs in boats_of.items()
        }
        ratings = [recipe[row_of[role][listed[role]].to_numpy()] for role, recipe in recipe_of.items()]
        # How far the boats and their sailors' ratings move for each unit of surprise in each boat.
        moves = steps.with_fixed_fleet(design.T.tocsr(), sparse.vstack([design, *ratings]).tocsr())
        ends = np.cumsum([len(fleet), *(len(sailors) for sailors in listed.values())])
        boat_moves, *moves_of = np.split(moves, ends[:-1])
        changes = []
        for (role, sailors), rating_moves in zip(listed.items(), moves_of):
            new_skippers = from_new_skippers(regatta, sailors) if role == "crew" else np.zeros(len(sailors))
            for row, sailor in enumerate(sailors):
                theirs = boats_of[role][sailor]
                each = fleet.index[theirs]
                # Without their races, the same surprise would move them further.
                left = np.eye(len(theirs)) - information[each][:, None] * boat_moves[np.ix_(theirs, theirs)]
                points = rating_moves[row, theirs] @ np.linalg.solve(left, surprise[each]) * POINTS
                changes.append((regatta, role, sailor, points + new_skippers[row]))
        return changes

    with ThreadPoolExecutor(processors()) as pool:
        changes = [change for some in pool.map(changes_from, sorted(regattas)) for change in some]
    return pd.DataFrame(changes, columns=["regatta", "role", "sailor", "points"])
