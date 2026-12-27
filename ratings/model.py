"""
What a boat's strength is made of:

    strength = skipper + crew + team + conference     who they are, drifting slowly over the years
             + this boat this weekend                 how fast they happened to be
             + this team this weekend                 how fast all of their team happened to be
             + home water

Every one of those is an unknown number, tens of thousands in all, and they're worked out together
(solve.py). Two things pin them down: the races (races.py), and the assumptions made here about how big
each part normally is. An assumption is a statement like "a skipper is within 184 points of average, give
or take" or "a skipper is within 30 points of where they were last season". Few races leave a sailor
close to what the assumptions say; many races overrule them. That's what keeps one good weekend from
putting someone at the top.

Conferences rarely race each other, so what places one against another is the few regattas they share.
Solving everything at once lets those results reach everyone who raced everyone who was there.
"""
from dataclasses import dataclass

import numpy as np
import pandas as pd
import scipy.sparse as sparse

from .settings import POINTS, Settings


@dataclass
class Part:
    """One of the parts above. Its unknowns sit next to each other in the list of all unknowns."""

    first: int
    who: np.ndarray
    # Parts that drift have an unknown for each half-year someone raced; the others have None.
    half_year: np.ndarray | None

    def latest_unknown(self, who: pd.Series) -> np.ndarray:
        """Where the most recent unknown of each of these is in the list. -1 for anyone not in the model."""
        unknown = pd.Series(self.first + np.arange(len(self.who)), index=self.who)
        latest = unknown[~unknown.index.duplicated(keep="last")]
        return latest.reindex(who).fillna(-1).to_numpy(np.int64)


class Model:
    def __init__(self, boats: pd.DataFrame, settings: Settings):
        self.parts: dict[str, Part] = {}
        self.unknowns = 0
        # Which unknowns each boat's strength adds up, as (unknown for each boat, how much of it).
        self._uses: list[tuple[np.ndarray, np.ndarray]] = []
        # The assumptions, as (unknown, unknown it should be close to or -1 for zero, give or take).
        self._assumptions: list[tuple[np.ndarray, np.ndarray, np.ndarray]] = []

        s = settings
        self._add_drifting("skipper", boats.skipper, boats.half_year, s.skipper_spread, s.skipper_drift)
        self._add_drifting("crew", boats.crew, boats.half_year, s.crew_spread, s.crew_drift)
        self._add_drifting("team", boats.team, boats.half_year, s.team_spread, s.team_drift)
        self._add_drifting("conference", boats.conference, boats.half_year, s.conference_spread, s.conference_drift)
        self._add_one_off("boat_weekend", boats.groupby(["entry", "division"]).ngroup(), s.boat_weekend_spread)
        self._add_one_off("team_weekend", boats.groupby(["regatta", "team"]).ngroup(), s.team_weekend_spread)
        self._add_one_off("home", pd.Series(0, index=boats.index), s.home_spread, how_much=boats.home)

        # As matrices. `design @ unknowns` is every boat's strength. `assumptions @ unknowns` is how far
        # each assumption is off, in units of its give or take, so typically between -1 and 1.
        every_boat = np.arange(len(boats))
        self.design = sum(
            sparse.csr_matrix((how_much, (every_boat, unknown)), shape=(len(boats), self.unknowns))
            for unknown, how_much in self._uses
        )
        unknown, close_to, give_or_take = (np.concatenate(column) for column in zip(*self._assumptions))
        each = np.arange(len(unknown))
        shape = (len(unknown), self.unknowns)
        linked = close_to >= 0
        self.assumptions = (
            sparse.csr_matrix((1 / give_or_take, (each, unknown)), shape=shape)
            - sparse.csr_matrix((1 / give_or_take[linked], (each[linked], close_to[linked])), shape=shape)
        )

    def _add_drifting(self, name: str, who: pd.Series, half_year: pd.Series, spread: float, drift: float) -> None:
        """An unknown for each half-year each of them raced, starting near zero and drifting from there."""
        steps, unknown = np.unique(np.column_stack([who, half_year]), axis=0, return_inverse=True)
        part = Part(self.unknowns, steps[:, 0], steps[:, 1])
        position = part.first + np.arange(len(steps))
        same_as_previous = np.append(False, part.who[1:] == part.who[:-1])
        half_years_since = np.append(1, np.diff(part.half_year))
        self._assumptions.append((
            position,
            np.where(same_as_previous, position - 1, -1),
            np.where(same_as_previous, drift * np.sqrt(np.maximum(half_years_since, 1)), spread) / POINTS,
        ))
        self._add(name, part, unknown.ravel(), np.ones(len(who)))

    def _add_one_off(self, name: str, group: pd.Series, spread: float, how_much: pd.Series | None = None) -> None:
        """One unknown for each group of boats, near zero and with nothing to do with the others."""
        who, unknown = np.unique(group, return_inverse=True)
        part = Part(self.unknowns, who, None)
        position = part.first + np.arange(len(who))
        self._assumptions.append((position, np.full(len(who), -1), np.full(len(who), spread / POINTS)))
        self._add(name, part, unknown, np.ones(len(group)) if how_much is None else how_much.to_numpy(float))

    def _add(self, name: str, part: Part, unknown: np.ndarray, how_much: np.ndarray) -> None:
        self.parts[name] = part
        self.unknowns += len(part.who)
        self._uses.append((part.first + unknown, how_much))
