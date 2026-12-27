"""
Works out every unknown in the model at once: the values that best explain the finishing orders while
staying close to the assumptions. Also says how sure we can be of them.
"""

from dataclasses import dataclass

import numpy as np
import pandas as pd
import scipy.sparse as sparse
from scipy.sparse.linalg import LinearOperator, cg, splu

from .model import Model, Part, fleet_racing_model
from .races import Evidence, Races
from .results import Results
from .settings import POINTS, Settings

# Stop once no unknown moves by more than this many points.
CLOSE_ENOUGH = 0.05
MOST_STEPS = 50
# How much of each answer may be error. A rough one is fine for a step toward the best values, since the next
# step puts it right. The alternatives get one try, and come out about half a point off.
STEP_PRECISION = 1e-2
ALTERNATIVE_PRECISION = 1e-3


@dataclass
class Solution:
    """
    The best value of every unknown, in rating points relative to an average of zero. (Inside Model, Races
    and solve() everything is in log odds instead. See POINTS in settings.py.)
    """

    model: Model
    races: Races
    evidence: Evidence
    values: np.ndarray

    @property
    def parts(self) -> dict[str, Part]:
        return self.model.parts

    def latest(self, part: str, who: pd.Series) -> np.ndarray:
        """The most recent value of each of these. Any that the results have never seen count as average."""
        unknown = self.parts[part].latest_unknown(who)
        return np.where(unknown >= 0, self.values[unknown], 0)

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


def solve_fleet_racing(results: Results, settings: Settings) -> Solution:
    return solve(fleet_racing_model(results.boats, settings), Races(results.finishes, len(results.boats)))


def solve(model: Model, races: Races) -> Solution:
    """
    Newton's method. At each step, pretend the score below is a parabola with the slope and curvature it has
    here, and jump to its peak. The score has a single peak, so where we start makes no difference.
    """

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
    Solves `curvature @ step = direction`. The curvature is too big to write out (67,000 by 67,000), but
    multiplying by it is quick, which is all that the conjugate gradient method needs.

    That takes hundreds of rounds unless it's given a rough answer to improve on each time. Ours comes from
    pretending each boat raced against a fleet that never changes, instead of against boats whose strength
    is unknown too. That version can be solved outright, and is close enough that a few dozen rounds will do.
    """

    def __init__(self, model: Model, races: Races, evidence: Evidence):
        design, assumptions = model.design, model.assumptions
        information = races.information(evidence.pair_weight)
        # Turned on their sides once, here, rather than at every multiplication.
        design_across, assumptions_across = design.T.tocsr(), assumptions.T.tocsr()

        def curvature_times(v: np.ndarray) -> np.ndarray:
            return design_across @ (information @ (design @ v)) + assumptions_across @ (assumptions @ v)

        fixed_fleet = sparse.diags(information.diagonal())
        rough_curvature = design_across @ fixed_fleet @ design + assumptions_across @ assumptions
        # These options tell it that the table is symmetric, which makes it several times faster.
        options = {"permc_spec": "MMD_AT_PLUS_A", "diag_pivot_thresh": 0, "options": {"SymmetricMode": True}}
        rough = splu(rough_curvature.tocsc(), **options)

        size = (model.unknowns, model.unknowns)
        self.curvature = LinearOperator(size, matvec=curvature_times, dtype=float)
        self.rough_answer = LinearOperator(size, matvec=rough.solve, dtype=float)

    def toward(self, direction: np.ndarray, precision: float) -> np.ndarray:
        step, problem = cg(self.curvature, direction, M=self.rough_answer, rtol=precision, maxiter=1000)
        if problem:
            raise RuntimeError("The solver ran out of rounds")
        return step
