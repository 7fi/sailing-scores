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

import numpy as np
import pandas as pd
import scipy.sparse as sparse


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
    Every race, laid out as a table with a row per race and a column per finishing position. Races have
    different numbers of boats, so `sailed` marks the cells in use.
    """

    def __init__(self, finishes: pd.DataFrame, number_of_boats: int):
        self.number_of_boats = number_of_boats
        ordered = finishes.sort_values(["race", "finished", "place"], ascending=[True, False, True], kind="stable")
        race = pd.factorize(ordered.race)[0]
        position = ordered.groupby("race").cumcount().to_numpy()
        shape = (race.max() + 1, position.max() + 1)

        self.boat = np.zeros(shape, dtype=np.int64)
        self.boat[race, position] = ordered.boat
        self.sailed = np.zeros(shape, dtype=bool)
        self.sailed[race, position] = True
        self.finished = np.zeros(shape, dtype=bool)
        self.finished[race, position] = ordered.finished

        # Every two boats in every race, as (row, column of the boat ahead, column of the boat behind).
        ahead, behind = np.triu_indices(shape[1], k=1)
        row, pair = np.nonzero(self.sailed[:, behind])
        self.pair_cells = row, ahead[pair], behind[pair]
        # The same two boats often meet several times. `pairs` lists each two once, and `which_pair` says
        # which one each meeting belongs to.
        one, other = self.boat[row, ahead[pair]], self.boat[row, behind[pair]]
        code = np.minimum(one, other) * number_of_boats + np.maximum(one, other)
        unique, self.which_pair = np.unique(code, return_inverse=True)
        self.pairs = unique // number_of_boats, unique % number_of_boats

    def evidence(self, strength: np.ndarray) -> Evidence:
        in_table = np.where(self.sailed, strength[self.boat], -np.inf)
        best = in_table.max(axis=1, keepdims=True)
        worst = np.where(self.sailed, in_table, np.inf).min(axis=1, keepdims=True)
        row, ahead, behind = self.pair_cells
        no_finish = self.sailed & ~self.finished

        # Front to back: only boats that finished are picked.
        pull = np.exp(in_table - best)
        front = _picks(pull, self.finished, np.zeros_like(self.finished))
        front_pair_weight = pull[row, ahead] * pull[row, behind] * front.chances_squared[row, ahead]

        # Back to front: the weakest boat has the strongest pull. The table is turned around so that the
        # first column is still the first pick.
        pull = np.where(self.sailed, np.exp(worst - in_table), 0)
        back = _picks(pull[:, ::-1], self.finished[:, ::-1], no_finish[:, ::-1])
        back_pair_weight = pull[row, ahead] * pull[row, behind] * back.chances_squared[:, ::-1][row, behind]

        surprise_in_table = (front.surprise - back.surprise[:, ::-1]) / 2
        return Evidence(
            fit=(front.fit + back.fit) / 2,
            surprise=np.bincount(self.boat[self.sailed], surprise_in_table[self.sailed], self.number_of_boats),
            pair_weight=np.bincount(self.which_pair, (front_pair_weight + back_pair_weight) / 2),
        )

    def information(self, pair_weight: np.ndarray) -> sparse.csr_matrix:
        """
        The pair weights as a boat-by-boat matrix (minus the second derivative of the fit). Racing only
        tells us about gaps between boats, so every row adds up to zero.
        """
        one, other = self.pairs
        size = (self.number_of_boats, self.number_of_boats)
        between = sparse.coo_matrix((pair_weight, (one, other)), shape=size)
        between = (between + between.T).tocsr()
        return (sparse.diags(np.asarray(between.sum(axis=1)).ravel()) - between).tocsr()


@dataclass
class _Picks:
    fit: float
    surprise: np.ndarray
    chances_squared: np.ndarray


def _picks(pull: np.ndarray, picked_in_turn: np.ndarray, picked_from_all: np.ndarray) -> _Picks:
    """
    One telling of the races, with a column per pick. `pull` is each boat's share of the draw, and zero in
    unused cells. Boats marked `picked_in_turn` are picked from those still left, and boats marked
    `picked_from_all` from the whole fleet.

    For example, A, B and C have pulls of 4, 2 and 1 and finish in that order. B's chance was 2/7 at the
    first pick and 2/3 at the second. That's 0.95 picks expected, and B was picked once, so its surprise is
    0.05. A's is 1 - 4/7 = 0.43, and C's is 1 - 1/7 - 1/3 - 1 = -0.48: together they add up to zero.
    """
    everyone = pull.sum(axis=1, keepdims=True)
    still_left = np.cumsum(pull[:, ::-1], axis=1)[:, ::-1]
    still_left = np.where(picked_in_turn, still_left, 1)  # Only used at a pick.

    # A boat's chance at each pick is pull / still_left, so over all the picks it was there for it's
    # pull times the running total of 1 / still_left.
    picks_from_all = picked_from_all.sum(axis=1, keepdims=True)
    chances = np.cumsum(picked_in_turn / still_left, axis=1) + picks_from_all / everyone
    chances_squared = np.cumsum(picked_in_turn / still_left**2, axis=1) + picks_from_all / everyone**2

    picked = picked_in_turn | picked_from_all
    drawn_from = np.where(picked_in_turn, still_left, everyone)
    return _Picks(
        fit=float(np.log(pull[picked] / drawn_from[picked]).sum()),
        surprise=picked - pull * chances,
        chances_squared=chances_squared,
    )
