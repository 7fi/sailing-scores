"""
What strength is made of. For a boat in a fleet race it's

    strength = skipper + crew + team + conference     who they are, drifting slowly over the years
             + singlehanded, in place of the crew     how much better or worse they are alone in the boat
             + this boat this weekend                 how fast they happened to be
             + this team this weekend                 how fast all of their team happened to be
             + home water

Every one of those is an unknown number, tens of thousands in all, and they're worked out together
(solve.py). Two things pin them down: the races (races.py), and the assumptions made here about how big
each part normally is: "a skipper is average, give or take 184 points", or "a skipper is where they were
last season, give or take 30". Give or take 184 means that about two thirds of skippers are within 184
points of average and nearly all within twice that. Few races leave a sailor close to what the
assumptions say; many races overrule them. That's what keeps one good weekend from putting someone at
the top.

Someone who sails singlehanded is the same skipper there as with a crew, give or take. That way each kind of
result says something about the other, and in testing both were predicted better for it.

Conferences rarely race each other, so what places one against another is the few regattas they share.
Solving everything at once lets those results reach everyone who raced everyone who was there.
"""

from dataclasses import dataclass
from functools import cached_property

import numpy as np
import pandas as pd
import scipy.sparse as sparse

from .settings import POINTS, Settings

MANY_HALF_YEARS = 1000


def fleet_racing_model(boats: pd.DataFrame, settings: Settings) -> "Model":
    s = settings
    model = Model(boats)
    model.add_drifting("skipper", boats.skipper, s.skipper_spread, s.skipper_drift)
    model.add_drifting("crew", boats.crew, s.crew_spread, s.crew_drift, how_much=~boats.singlehanded)
    alone = boats.skipper.where(boats.singlehanded, 0)
    model.add_drifting(
        "singlehanded", alone, s.singlehanded_spread, s.singlehanded_drift, how_much=boats.singlehanded
    )
    model.add_drifting("team", boats.team, s.team_spread, s.team_drift)
    model.add_drifting("conference", boats.conference, s.conference_spread, s.conference_drift)
    model.add_one_off("boat_weekend", boats.groupby(["entry", "division"]).ngroup(), s.boat_weekend_spread)
    model.add_one_off("team_weekend", boats.groupby(["regatta", "team"]).ngroup(), s.team_weekend_spread)
    # The same unknown for everyone, and only for boats at home.
    model.add_one_off("home", np.zeros(len(boats)), s.home_spread, how_much=boats.home)
    return model


@dataclass
class Part:
    """One of the parts above. Its unknowns sit next to each other in the list of all unknowns."""

    first: int
    who: np.ndarray

    def latest_unknown(self, who: pd.Series) -> np.ndarray:
        """Where the most recent unknown of each of these is in the list. -1 for anyone not in the model."""
        return self._latest.reindex(who, fill_value=-1).to_numpy(np.int64)

    @cached_property
    def _latest(self) -> pd.Series:
        unknown = pd.Series(self.first + np.arange(len(self.who)), index=self.who)
        return unknown[~unknown.index.duplicated(keep="last")]


class Model:
    """
    A list of unknowns, how each boat's strength adds some of them up, and what's assumed about them. The
    sizes given to add_drifting and add_one_off are in points; everything it works out is in log odds.
    """

    def __init__(self, boats: pd.DataFrame):
        self.half_year, self.team = boats.half_year, boats.team
        self.parts: dict[str, Part] = {}
        self.unknowns = 0
        # For each part, the unknown each boat uses and how much of it.
        self._uses: list[tuple[np.ndarray, np.ndarray]] = []
        # For each part, what's assumed about each of its unknowns: the one it should be close to (-1 if it
        # should be close to zero), and give or take how much.
        self._assumed: list[tuple[np.ndarray, np.ndarray]] = []

    def add_drifting(
        self, name: str, who: pd.Series, spread: float, drift: float, how_much: pd.Series | int = 1
    ) -> None:
        """
        An unknown for each half-year each of them raced, starting near zero and drifting from there. A boat
        that this part isn't about has a `how_much` of 0, and then it doesn't matter who is there.
        """
        # As one number, which sorts by who and then by half-year.
        both = who.to_numpy(np.int64) * MANY_HALF_YEARS + self.half_year.to_numpy()
        steps, unknown = np.unique(both, return_inverse=True)
        who, half_year = np.divmod(steps, MANY_HALF_YEARS)
        position = self.unknowns + np.arange(len(steps))
        raced_before = np.append(False, who[1:] == who[:-1])
        half_years_since = np.append(1, np.diff(half_year)).clip(1)
        close_to = np.where(raced_before, position - 1, -1)
        give_or_take = np.where(raced_before, drift * np.sqrt(half_years_since), spread)
        self._add(name, who, unknown, how_much, close_to, give_or_take)

    def add_one_off(self, name: str, group: pd.Series, spread: float, how_much: pd.Series | int = 1) -> None:
        """One unknown for each group of boats, near zero and with nothing to do with the others."""
        who, unknown = np.unique(group, return_inverse=True)
        self._add(name, who, unknown, how_much, np.full(len(who), -1), np.full(len(who), spread))

    def _add(self, name: str, who, unknown, how_much, close_to, give_or_take) -> None:
        self.parts[name] = Part(self.unknowns, who)
        self._uses.append((self.unknowns + unknown, np.broadcast_to(how_much, len(unknown)).astype(float)))
        self._assumed.append((close_to, give_or_take / POINTS))
        self.unknowns += len(who)

    @cached_property
    def design(self) -> sparse.csr_matrix:
        """`design @ unknowns` is every boat's strength."""
        boats = len(self.half_year)
        return sum(
            sparse.csr_matrix((how_much, (np.arange(boats), unknown)), shape=(boats, self.unknowns))
            for unknown, how_much in self._uses
        )

    @cached_property
    def assumptions(self) -> sparse.csr_matrix:
        """`assumptions @ unknowns` is how far off each assumption is, in units of its give or take."""
        close_to, give_or_take = (np.concatenate(columns) for columns in zip(*self._assumed))
        each, shape = np.arange(self.unknowns), (self.unknowns, self.unknowns)
        linked = close_to >= 0
        itself = sparse.csr_matrix((1 / give_or_take, (each, each)), shape=shape)
        other = sparse.csr_matrix((1 / give_or_take[linked], (each[linked], close_to[linked])), shape=shape)
        return itself - other

    @cached_property
    def arranged(self) -> "Arranged":
        """
        The same model with its unknowns in an order that's quick to solve: team by team, since most sailors
        stay on one, and through the years, since each half-year is only linked to the ones beside it. The
        unknowns that several teams' boats have in common, such as their conference, come last. In any other
        order the solver would find the same values, but slower.
        """
        design = self.design.copy()
        design.eliminate_zeros()  # Parts that a boat has none of.
        boat = np.repeat(np.arange(design.shape[0]), np.diff(design.indptr))
        team, half_year = np.zeros(self.unknowns, np.int64), np.zeros(self.unknowns, np.int64)
        team[design.indices] = self.team.to_numpy()[boat]
        half_year[design.indices] = self.half_year.to_numpy()[boat]
        other_teams = design.indices[team[design.indices] != self.team.to_numpy()[boat]]
        shared = np.zeros(self.unknowns, bool)
        shared[other_teams] = True
        links = np.diff((design.T @ design).tocsr().indptr)
        order = np.lexsort([links, half_year, team, shared])

        position = np.empty(self.unknowns, np.int64)
        position[order] = np.arange(self.unknowns)
        close_to, give_or_take = (np.concatenate(columns)[order] for columns in zip(*self._assumed))
        return Arranged(
            order,
            int(shared.sum()),
            design[:, order].tocsr(),
            self.assumptions[:, order].tocsr(),
            np.where(close_to >= 0, position[close_to], -1),
            1 / give_or_take**2,
        )


@dataclass
class Arranged:
    """A model's tables with its unknowns in another order (see Model.arranged)."""

    order: np.ndarray
    # How many unknowns, at the end, more than one team has in common.
    shared: int
    design: sparse.csr_matrix
    assumptions: sparse.csr_matrix
    # For each unknown, the one it should be close to (or -1, for zero), and how strongly.
    close_to: np.ndarray
    certainty: np.ndarray
