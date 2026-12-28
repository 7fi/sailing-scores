import numpy as np
import pandas as pd
import pytest

from ..backtest import expected_strength
from ..results import tidy
from ..settings import POINTS, Settings
from ..solve import solve_fleet_racing
from .league import finish_rows, simulated_season


def skipper_and_team(solution, boats: pd.DataFrame, values: np.ndarray) -> pd.Series:
    """Every skipper's strength including their team's, in points from the average."""
    known = boats.drop_duplicates("skipper").set_index("skipper").team
    skipper = solution.parts["skipper"].latest_unknown(known.index)
    team = solution.parts["team"].latest_unknown(known)
    strength = values[skipper] + values[team]
    return pd.Series(strength - strength.mean(), index=known.index)


@pytest.fixture(scope="module")
def solved():
    results = tidy(simulated_season(seed=2)[0])
    return solve_fleet_racing(results, Settings())


def curvature(solution) -> np.ndarray:
    """Written out in full, the slow way: minus the second derivative of what solve() maximizes."""
    boats = solution.races.number_of_boats
    one, other = solution.races.pairs
    gaps = np.zeros((len(one), boats))
    gaps[np.arange(len(one)), one], gaps[np.arange(len(one)), other] = 1, -1
    between = gaps.T @ (solution.evidence.pair_weight[:, None] * gaps)
    design, assumptions = solution.model.design.toarray(), solution.model.assumptions.toarray()
    return design.T @ between @ design + assumptions.T @ assumptions


def test_a_step_solves_the_curvature_written_out(solved):
    direction = np.random.default_rng(0).normal(size=solved.model.unknowns)
    step = solved.step_finder.toward(direction, 1e-5, solved.evidence)
    assert step == pytest.approx(np.linalg.solve(curvature(solved), direction), abs=1e-3 * float(np.abs(step).max()))


def test_alternatives_spread_as_the_curvature_says(solved):
    """Their spread around the best values is the inverse of the curvature (the Laplace approximation)."""
    alternatives = solved.alternatives(4000)
    expected = np.sqrt(np.diag(np.linalg.inv(curvature(solved)))) * POINTS
    # With 4000, a spread comes out within about 1% of what it should be, and 5% off is out of the question.
    assert alternatives.std(axis=0) == pytest.approx(expected, rel=0.05)
    assert np.abs(alternatives.mean(axis=0) - solved.values).max() < 5 * expected.max() / np.sqrt(4000)


def test_alternatives_are_the_same_every_time_however_many_processors(solved, monkeypatch):
    many = solved.alternatives(20)
    monkeypatch.setenv("RATINGS_PROCESSORS", "1")
    assert (solved.alternatives(20) == many).all()
    assert (solved.alternatives(20, seed=2) != many).any()


def test_the_rough_answer_is_exact_for_a_fleet_that_never_changes(solved):
    design, assumptions = solved.model.design.toarray(), solved.model.assumptions.toarray()
    information = solved.races.information(solved.evidence.pair_weight)
    fixed = design.T @ (information[:, None] * design) + assumptions.T @ assumptions
    arranged = solved.model.arranged
    some = arranged.design[:11]  # More than fit in one row of eight.
    found = solved.step_finder.with_fixed_fleet(some.T.tocsr(), some)
    assert found == pytest.approx(design[:11] @ np.linalg.solve(fixed, design[:11].T))


def test_finds_the_true_strengths():
    rows, truth = simulated_season(seed=1)
    results = tidy(rows)
    solution = solve_fleet_racing(results, Settings())
    found = skipper_and_team(solution, results.boats, solution.values)
    assert found.corr(truth[found.index]) > 0.95


def test_ranges_hold_the_truth_as_often_as_they_say():
    """
    With two boats to a race, the model describes exactly how these results were made, so the ranges have to
    be right. In bigger fleets it takes the average of two tellings of each race (see races.py), which no
    made-up league follows exactly; there, 80% ranges hold the truth about 72% of the time.
    """
    inside = []
    for seed in range(12):
        rows, truth = simulated_season(seed, boats_in_race=2)
        results = tidy(rows)
        solution = solve_fleet_racing(results, Settings())
        possible = pd.DataFrame(
            [skipper_and_team(solution, results.boats, values) for values in solution.alternatives(100)]
        )
        low, high = possible.quantile(0.1), possible.quantile(0.9)
        actual = truth[possible.columns] - truth[possible.columns].mean()
        inside += [*((actual >= low) & (actual <= high))]
    # About 430 skippers, so 80% give or take a few.
    assert 0.74 < np.mean(inside) < 0.86


def test_more_races_count_for_more():
    """Winning every race over one weekend moves a sailor up less than doing it over four."""
    fleet = [(team, 100 * team, 100 * team + 50) for team in range(1, 7)]

    def winner_after(weekends: int) -> float:
        rows = [row for w in range(weekends) for r in range(12) for row in finish_rows(w + 1, 100 * w + r + 1, fleet)]
        results = tidy(pd.DataFrame(rows))
        solution = solve_fleet_racing(results, Settings())
        return skipper_and_team(solution, results.boats, solution.values)[100]

    assert 0 < winner_after(1) < winner_after(4)


def test_a_boat_that_wins_every_race_does_not_run_away():
    fleet = [(1, 100, 150), (2, 200, 250)]
    results = tidy(pd.DataFrame([row for race in range(1, 200) for row in finish_rows(1, race, fleet)]))
    assert np.abs(solve_fleet_racing(results, Settings()).values).max() < 1000


def test_a_boat_of_strangers_is_predicted_to_be_average():
    rows, _ = simulated_season(seed=2)
    results = tidy(rows)
    solution = solve_fleet_racing(results, Settings())
    strangers = results.boats.head(1).assign(skipper=999_999, crew=999_998, team=999_997, conference=999_996)
    assert expected_strength(solution, strangers).tolist() == [0.0]
