"""
Works out every unknown in the model at once: the values that best explain the finishing orders while
staying close to the assumptions. Also says how sure we can be of them.
"""
from dataclasses import dataclass

import numpy as np
import pandas as pd
import scipy.sparse as sparse
from scipy.sparse.linalg import LinearOperator, cg

from .model import Model, Part
from .races import Evidence, Races
from .results import Results
from .settings import POINTS, Settings

# Stop once no unknown moves by more than this many points.
CLOSE_ENOUGH = 0.05
MOST_STEPS = 50
# How much of the error each solve may leave. The best values are solved for again from where the last step
# ended, so the leftovers there shrink away. The alternatives get one go each.
STEP_PRECISION = 1e-2
ALTERNATIVE_PRECISION = 1e-4


@dataclass
class Solution:
    """The best value of every unknown, in rating points relative to an average of zero."""

    model: Model
    races: Races
    evidence: Evidence
    values: np.ndarray

    @property
    def parts(self) -> dict[str, Part]:
        return self.model.parts

    def predict(self, boats: pd.DataFrame) -> np.ndarray:
        """
        How strong these boats should be, from who's in them, their team and whether they're at home. Any
        of those the results have never seen counts as average.
        """
        strength = self.values[self.parts["home"].first] * boats.home.to_numpy(float)
        for part in ("skipper", "crew", "team", "conference"):
            unknown = self.parts[part].latest_unknown(boats[part])
            strength += np.where(unknown >= 0, self.values[unknown], 0)
        return strength

    def alternatives(self, how_many: int, seed: int = 1) -> np.ndarray:
        """
        Other sets of values that fit the results about as well, one per row. How much a rating varies
        between them is how unsure we are of it.

        Each one is made by adding luck to the evidence, as much as there really is in it: to every pair of
        boats according to how much their races say, and to every assumption by its give or take. Solving
        again for the difference this makes gives a random draw around the best values, spread just as
        widely as the results allow. (This is a draw from the Laplace approximation of the posterior.)
        """
        random = np.random.default_rng(seed)
        step = _StepFinder(self.model, self.races, self.evidence)
        one, other = self.races.pairs
        draws = np.empty((how_many, self.model.unknowns))
        for draw in draws:
            luck = random.standard_normal(len(one)) * np.sqrt(self.evidence.pair_weight)
            boats = self.races.number_of_boats
            race_luck = np.bincount(one, luck, boats) - np.bincount(other, luck, boats)
            assumption_luck = random.standard_normal(self.model.assumptions.shape[0])
            direction = self.model.design.T @ race_luck + self.model.assumptions.T @ assumption_luck
            draw[:] = step.toward(direction, ALTERNATIVE_PRECISION)
        return self.values + draws * POINTS


def solve(results: Results, settings: Settings) -> Solution:
    """
    Newton's method. At each step, pretend the score below is a parabola with the slope and curvature it has
    here, and jump to its peak. The score has a single peak, so where we start makes no difference.
    """
    model = Model(results.boats, settings)
    races = Races(results.finishes, len(results.boats))

    def score(values: np.ndarray) -> tuple[float, Evidence]:
        """How well these values explain the races, minus how far they stretch the assumptions."""
        evidence = races.evidence(model.design @ values)
        return evidence.fit - ((model.assumptions @ values) ** 2).sum() / 2, evidence

    values = np.zeros(model.unknowns)
    current, evidence = score(values)
    for _ in range(MOST_STEPS):
        uphill = model.design.T @ evidence.surprise - model.assumptions.T @ (model.assumptions @ values)
        step = _StepFinder(model, races, evidence).toward(uphill, STEP_PRECISION)
        # The parabola can be a poor guide far from the peak. If the full step doesn't help, take half of it.
        while (new := score(values + step))[0] < current and np.abs(step).max() * POINTS > CLOSE_ENOUGH:
            step = step / 2
        values = values + step
        current, evidence = new
        if np.abs(step).max() * POINTS <= CLOSE_ENOUGH:
            return Solution(model, races, evidence, values * POINTS)
    raise RuntimeError(f"The ratings didn't settle in {MOST_STEPS} steps")


class _StepFinder:
    """
    Solves `curvature @ step = direction`. The curvature is too big to write out (68,000 by 68,000), but
    multiplying by it is quick, and that's all the conjugate gradient method needs.
    """

    def __init__(self, model: Model, races: Races, evidence: Evidence):
        design, assumptions = model.design, model.assumptions
        information = races.information(evidence.pair_weight)
        # Turned on their sides once, here, rather than at every multiplication.
        design_across, assumptions_across = design.T.tocsr(), assumptions.T.tocsr()
        self.curvature = LinearOperator(
            (model.unknowns, model.unknowns),
            matvec=lambda v: design_across @ (information @ (design @ v)) + assumptions_across @ (assumptions @ v),
            dtype=float,
        )
        # Scaling by the diagonal gets there in far fewer rounds.
        diagonal = design_across.power(2) @ information.diagonal() + assumptions_across.power(2).sum(axis=1).A1
        self.scale = sparse.diags(1 / diagonal)

    def toward(self, direction: np.ndarray, precision: float) -> np.ndarray:
        step, problem = cg(self.curvature, direction, M=self.scale, rtol=precision, maxiter=5000)
        if problem:
            raise RuntimeError("The solver ran out of rounds")
        return step

