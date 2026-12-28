"""
Works out every unknown in the model at once: the values that best explain the finishing orders while
staying close to the assumptions. Also says how sure we can be of them.
"""

from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from functools import cached_property

import numpy as np
import pandas as pd
import scipy.sparse as sparse

from . import loops
from .loops import AT_A_TIME
from .model import Model, Part, fleet_racing_model
from .processors import processors
from .races import Evidence, Races
from .results import Results
from .settings import POINTS, Settings

# Stop once no unknown moves by more than this many points.
CLOSE_ENOUGH = 0.05
MOST_STEPS = 50
# How much of each answer may be error. A rough one is fine for a step toward the best values, since the next
# step puts it right. The alternatives get one try.
STEP_PRECISION = 3e-2
ALTERNATIVE_PRECISION = 3e-3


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
        steps = self.step_finder
        steps.short  # Once, before the threads all ask for it.
        blocks = -(-how_many // AT_A_TIME)
        # With a row for each unknown, which is how the ratings read them.
        alternatives = np.empty((self.model.unknowns, blocks * AT_A_TIME), np.float32)

        def fill(block: int) -> None:
            draws = steps.draw(np.random.default_rng([seed, block]), ALTERNATIVE_PRECISION)
            columns = slice(block * AT_A_TIME, (block + 1) * AT_A_TIME)
            alternatives[:, columns] = draws * np.float32(POINTS) + self.values[:, None]

        with ThreadPoolExecutor(processors()) as pool:
            list(pool.map(fill, range(blocks)))
        return alternatives[:, :how_many].T

    @cached_property
    def step_finder(self) -> "StepFinder":
        """For steps from the best values."""
        return StepFinder(self.model, self.races, self.evidence)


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
    steps = StepFinder(model, races, evidence)
    for _ in range(MOST_STEPS):
        uphill = model.design.T @ evidence.surprise - model.assumptions.T @ (model.assumptions @ values)
        step = steps.toward(uphill, STEP_PRECISION, evidence)
        # The parabola can be a poor guide far from the peak. If the full step doesn't help, take half of it.
        while (new := score(values + step))[0] < current and np.abs(step).max() * POINTS > CLOSE_ENOUGH:
            step = step / 2
        values = values + step
        current, evidence = new
        if np.abs(step).max() * POINTS <= CLOSE_ENOUGH:
            return Solution(model, races, evidence, values * POINTS)
    raise RuntimeError(f"The ratings didn't settle in {MOST_STEPS} steps")


class StepFinder:
    """
    Solves `curvature @ step = direction`. The curvature is too big to write out (71,000 by 71,000), but
    multiplying by it is quick, which is all that the conjugate gradient method needs.

    That takes hundreds of rounds unless it's given a rough answer to improve on each time. Ours has two parts.
    The first pretends each boat raced against a fleet that never changes, instead of against boats whose
    strength is unknown too. That version can be solved outright. What it's worst at is how whole conferences
    compare, since most boats only race their own and a fleet that never changes hides that. So the second part
    solves for what teams have in common (their conference, sailing at home) as if all else were known. With
    both, about ten rounds will do.
    """

    def __init__(self, model: Model, races: Races, evidence: Evidence):
        self.model, self.races = model, races
        arranged = model.arranged
        design, assumptions = arranged.design, arranged.assumptions
        fixed_fleet = sparse.diags(races.information(evidence.pair_weight))
        rough_curvature = (design.T @ fixed_fleet @ design + assumptions.T @ assumptions).tocsc()
        self.factors = loops.factor(rough_curvature.indptr, rough_curvature.indices, rough_curvature.data)

        in_common = design[:, model.unknowns - arranged.shared :]
        one, other = races.pairs
        gaps = in_common[one] - in_common[other]
        assumed = assumptions[:, model.unknowns - arranged.shared :]
        corner = gaps.T @ sparse.diags(evidence.pair_weight) @ gaps + assumed.T @ assumed
        self.shared = np.linalg.inv(corner.toarray())
        self.curvature = self._curvature(evidence)

    def _curvature(self, evidence: Evidence) -> tuple:
        arranged = self.model.arranged
        design = arranged.design
        return (
            (design.indptr, design.indices, design.data),
            (*self.races.pairs, evidence.pair_weight),
            self.races.groups,
            (arranged.close_to, arranged.certainty),
        )

    def toward(self, direction: np.ndarray, precision: float, evidence: Evidence) -> np.ndarray:
        """The step from where the evidence is this. The rough answer can be from somewhere else."""
        direction = direction[self.model.arranged.order].astype(np.float32)
        _, factors, shared = self.short
        return self._solve(with_32_bits(self._curvature(evidence)), factors, shared, direction, precision)

    def draw(self, random: np.random.Generator, precision: float) -> np.ndarray:
        """Random steps, a column for each, as far as the results leave room for (see Solution.alternatives)."""
        luck = np.empty((self.model.unknowns, AT_A_TIME), np.float32)
        loops.add_luck(self.curvature, random, luck)
        return self._solve(*self.short, luck, precision)

    def with_fixed_fleet(self, directions: sparse.csr_matrix, wanted: sparse.csr_matrix) -> np.ndarray:
        """
        `wanted @ step` by the first rough answer, with a column for each column of `directions`. Both have the
        unknowns in the order of Model.arranged. A few columns at a time, so that the whole steps, which are
        big, needn't be kept.
        """
        directions = directions.tocsc()
        found = []
        for first in range(0, directions.shape[1], AT_A_TIME):
            some = directions[:, first : first + AT_A_TIME].toarray()
            steps = np.zeros((self.model.unknowns, AT_A_TIME))
            steps[:, : some.shape[1]] = some
            loops.back_substitute(self.factors, steps)
            found.append((wanted @ steps)[:, : some.shape[1]])
        return np.hstack(found)

    @cached_property
    def short(self) -> tuple:
        """Everything with half as many digits, for more speed. That's still more than any step needs."""
        return with_32_bits((self.curvature, self.factors, self.shared))

    def _solve(self, curvature: tuple, factors: tuple, shared: np.ndarray, direction: np.ndarray, precision: float):
        step, rounds = loops.conjugate_gradients(curvature, factors, shared, direction, precision, 1000)
        if not rounds:
            raise RuntimeError("The solver ran out of rounds")
        return self._in_model_order(step)

    def _in_model_order(self, arranged: np.ndarray) -> np.ndarray:
        steps = np.empty_like(arranged)
        steps[self.model.arranged.order] = arranged
        return steps


def with_32_bits(tables):
    if isinstance(tables, tuple):
        return tuple(with_32_bits(table) for table in tables)
    return tables.astype(np.float32) if tables.dtype == np.float64 else tables
