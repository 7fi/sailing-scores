import numpy as np
import pandas as pd

from ..backtest import expected_strength
from ..results import tidy
from ..settings import Settings
from ..solve import solve_fleet_racing
from .league import finish_rows, simulated_season


def skipper_and_team(solution, boats: pd.DataFrame, values: np.ndarray) -> pd.Series:
    """Every skipper's strength including their team's, in points from the average."""
    known = boats.drop_duplicates("skipper").set_index("skipper").team
    skipper = solution.parts["skipper"].latest_unknown(known.index)
    team = solution.parts["team"].latest_unknown(known)
    strength = values[skipper] + values[team]
    return pd.Series(strength - strength.mean(), index=known.index)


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
    made-up league follows exactly; there, 80% ranges hold the truth about 73% of the time.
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
