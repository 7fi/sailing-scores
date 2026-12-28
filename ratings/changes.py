"""
What each regatta did to the rating of everyone who sailed it: how many points higher or lower they're rated
than if they had stayed home.

Leaving a sailor out and solving again would answer that, but there are hundreds of them every weekend. This
takes only the first step the solver would, from the ratings we have toward the ones without them, which gets
nearly all of the way. (The rough answer it uses pretends that the rest of the fleet stays where it is: see
StepFinder.) Tried on 39 sailors against solving again: half were within 0.3 points, and the furthest off said
81 instead of 90.
"""

from datetime import date, timedelta

import numpy as np
import pandas as pd

from .rankings import Rankings
from .recipes import RecipeBook
from .results import Results
from .rosters import months_before
from .settings import POINTS, Settings
from .solve import Solution, StepFinder

# Results sometimes come in late. A regatta that ended longer ago than this, and still hasn't been counted by
# any run, is from before there were rankings.
NEW_FOR = timedelta(days=30)


def new_regattas(results: Results, already_counted: set[int], day: date) -> list[int]:
    """The regattas that count in the rankings for the first time on this day."""
    recent = results.boats[results.boats.end_date >= day - NEW_FOR]
    return [regatta for regatta in recent.regatta.unique() if regatta not in already_counted]


def rating_changes(
    results: Results, solution: Solution, rankings: Rankings, regattas: list[int], day: date, settings: Settings
) -> pd.DataFrame:
    """The change each of these regattas made. Columns: regatta, role, sailor, points."""
    boats, surprise = results.boats, solution.evidence.surprise
    solver = StepFinder(solution.model, solution.races, solution.evidence)
    # How much each boat's races say about its strength.
    information = solution.races.information(solution.evidence.pair_weight).diagonal()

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

    def from_new_skippers(regatta: int, crews: pd.Series) -> np.ndarray:
        """A crew's rating also changes with who they sail with, whatever the results."""
        others = last_12_months[last_12_months.regatta != regatta]
        now, before = book.usual_skippers(crews, last_12_months), book.usual_skippers(crews, others)
        return settings.crew_skipper_share * (now - before) @ solution.values

    changes = []
    for regatta, fleet in boats[boats.regatta.isin(regattas)].groupby("regatta"):
        design = solution.model.design[fleet.index]
        # How far every unknown moves for each unit of surprise in each boat, and with them the boats
        # themselves and every rating.
        moves = solver.rough_answer @ design.T.toarray()
        boat_moves = design @ moves
        for role, (sailors, recipe) in recipes.items():
            rating_moves = recipe @ moves
            row_of = pd.Series(np.arange(len(sailors)), index=sailors)
            new_skippers = from_new_skippers(regatta, sailors) if role == "crew" else np.zeros(len(sailors))
            # Usually one boat each, but some sail in two divisions, or with two crews.
            for sailor, theirs in fleet.groupby("crew" if role == "crew" else "skipper").indices.items():
                if sailor not in row_of:
                    continue
                row, each = row_of[sailor], fleet.index[theirs]
                # Without their races, the same surprise would move them further.
                left = np.eye(len(theirs)) - information[each][:, None] * boat_moves[np.ix_(theirs, theirs)]
                points = rating_moves[row, theirs] @ np.linalg.solve(left, surprise[each]) * POINTS
                changes.append((regatta, role, sailor, points + new_skippers[row]))
    return pd.DataFrame(changes, columns=["regatta", "role", "sailor", "points"])
