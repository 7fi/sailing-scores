from dataclasses import replace
from datetime import date, timedelta

import numpy as np
import pandas as pd
import pytest

from ..results import tidy
from ..settings import AVERAGE_SKIPPER, POINTS, Settings
from ..solve import solve_fleet_racing
from ..team_racing import TeamRacing
from .league import FIRST_WEEKEND, simulated_season

SETTINGS = replace(Settings(), draws=30)
DAY = date(2025, 12, 25)
TEAMS = range(1, 13)  # As in simulated_season.


def team_race_rows(strength: pd.Series, regattas: int, seed: int = 0) -> pd.DataFrame:
    """Every team races every other once at each regatta, with Elo's odds."""
    random = np.random.default_rng(seed)
    rows, race = [], 0
    for regatta in range(regattas):
        start = FIRST_WEEKEND + timedelta(days=7 * regatta)
        for one in strength.index:
            for other in strength.index[strength.index > one]:
                race += 1
                one_won = random.random() < 1 / (1 + np.exp((strength[other] - strength[one]) / POINTS))
                for team, won in ((one, one_won), (other, not one_won)):
                    rows.append(
                        {
                            "regatta": regatta,
                            "women": False,
                            "start_date": start,
                            "end_date": start + timedelta(days=1),
                            "half_year": 51,
                            "race": race,
                            "won": won,
                            "entry": 100 * regatta + team,
                            "team": team,
                            "conference": 1,
                            "home": False,
                        }
                    )
    return pd.DataFrame(rows)


@pytest.fixture(scope="module")
def fleet_racing():
    results = tidy(simulated_season(seed=5)[0])
    solution = solve_fleet_racing(results, SETTINGS)
    ids = pd.unique(pd.concat([results.boats.skipper, results.boats.crew]))
    return (
        results,
        pd.DataFrame({"gender": "M", "grad_year": 2028}, index=ids),
        solution,
        solution.alternatives(SETTINGS.draws),
    )


def fleet_strength(fleet_racing) -> pd.Series:
    """What team_racing.py makes of the made-up fleet season."""
    one_race = team_race_rows(pd.Series(0.0, index=TEAMS), regattas=1)
    return TeamRacing(one_race, *fleet_racing, DAY, SETTINGS)._fleet_in(2025, False).best


def test_results_decide_how_much_fleet_racing_counts(fleet_racing):
    strength = fleet_strength(fleet_racing)
    for true_share in (0.0, 1.0):
        races = team_race_rows(true_share * strength, regattas=12)
        model = TeamRacing(races, *fleet_racing, DAY, SETTINGS)
        found = model.solution.values[model.solution.parts["fleet_share"].first] / 100
        assert found == pytest.approx(true_share, abs=0.25)


def test_a_team_can_be_better_at_team_racing_than_its_fleet_racing_says(fleet_racing):
    strength = fleet_strength(fleet_racing)
    worst = strength.idxmin()
    races = team_race_rows(strength.where(strength.index != worst, strength.max() + 100), regattas=12)
    ranked = TeamRacing(races, *fleet_racing, DAY, SETTINGS).rankings(women_only=False)
    assert ranked.position[ranked.team == worst].item() <= 3
    assert ranked.rating.mean() == pytest.approx(AVERAGE_SKIPPER)
    assert ranked.position.tolist() == list(range(1, 13))


def test_only_teams_with_enough_races_are_ranked(fleet_racing):
    races = team_race_rows(pd.Series(0.0, index=TEAMS), regattas=1)  # 11 races each
    assert len(TeamRacing(races, *fleet_racing, DAY, SETTINGS).rankings(women_only=False)) == 12
    assert TeamRacing(races, *fleet_racing, DAY, SETTINGS).rankings(women_only=True) is None
    needs_more = replace(SETTINGS, team_racing_minimum_races=12)
    assert TeamRacing(races, *fleet_racing, DAY, needs_more).rankings(women_only=False) is None
