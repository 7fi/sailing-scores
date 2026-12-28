"""
What the finishing order of a race says about how strong the boats are.

This is the Plackett-Luce model, the usual one for races. Think of the finishing order as a series of
picks: the winner is picked from the whole fleet, second place from everyone left, and so on. Each boat's
chance of being picked is in proportion to exp(strength). With two boats that is exactly Elo's formula.

Told front to back like that, the model is very sure about the winner and less so about the back of the
fleet. Told back to front (who was last, then who was second to last) it's the other way round. We use the
average of the two, so a race counts the same for a boat at either end. This predicted better than either
one alone.

A boat that didn't get a finishing place (OCS, DSQ, DNF...) lost to every boat that did. We don't know
the order among several of them, so each is treated as picked last from the whole fleet.
"""

from dataclasses import dataclass
from functools import cached_property

import numpy as np
import pandas as pd

from .loops import number_pairs, tell_races


@dataclass
class Evidence:
    """What all the races say, given a guess at every boat's strength."""

    # How well the guess explains the finishing orders (log likelihood). Higher is better.
    fit: float
    # Per boat: positive if it did better than the guess says, negative if worse.
    surprise: np.ndarray
    # Per pair of boats in Races.pairs: how much racing each other tells us about the gap between them.
    # Close matches tell us the most.
    pair_weight: np.ndarray


class Races:
    """
    Every race's boats in one long list: race r has `boat[first[r]:first[r + 1]]`. Those that finished come
    first, in finishing order, and there are `finishers[r]` of them.
    """

    def __init__(self, finishes: pd.DataFrame, number_of_boats: int):
        self.number_of_boats = number_of_boats
        race = pd.factorize(finishes.race, sort=True)[0]
        finished = finishes.finished.to_numpy(bool)
        order = np.lexsort([finishes.place, ~finished, race])
        self.boat = finishes.boat.to_numpy(np.int32)[order]
        self.first = np.append(0, np.cumsum(np.bincount(race)))
        self.finishers = np.bincount(race, finished).astype(np.int64)
        # The same two boats often meet several times. `pairs` lists each two once, and `which_pair` says
        # which one each meeting belongs to.
        one, other, self.which_pair = number_pairs(self.first, self.boat, number_of_boats)
        self.pairs = one, other

    @cached_property
    def groups(self) -> tuple[np.ndarray, np.ndarray]:
        """
        Splits the boats into runs of neighbors that only ever met each other: usually a run for each division
        of each regatta, which is how results.py numbers them. Returns the first boat and the first pair of each,
        with the end of the last.
        """
        one, other = self.pairs
        furthest = np.arange(self.number_of_boats)
        np.maximum.at(furthest, one, other)
        ends = np.flatnonzero(np.maximum.accumulate(furthest) == np.arange(self.number_of_boats)) + 1
        first = np.append(0, ends)
        return first, np.searchsorted(one, first)

    def evidence(self, strength: np.ndarray) -> Evidence:
        pairs = len(self.pairs[0])
        return Evidence(*tell_races(self.first, self.finishers, self.boat, self.which_pair, pairs, strength))

    def information(self, pair_weight: np.ndarray) -> np.ndarray:
        """How much each boat's races say about its strength, if the boats it raced are taken as known."""
        one, other = self.pairs
        boats = self.number_of_boats
        return np.bincount(one, pair_weight, boats) + np.bincount(other, pair_weight, boats)
